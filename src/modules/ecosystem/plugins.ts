import { createHash, randomUUID } from 'node:crypto';
import { Script, createContext } from 'node:vm';
import { open_ecosystem_db } from './db.ts';
import { list_sources } from '../workspace/sources.ts';
import { get_source_version } from '../workspace/source-store.ts';
import { planner_db } from '../planner/index.ts';
import { list_task_records, list_routines } from '../planner/smart.ts';
import { makeBlockId } from '../study/smartnotes-blocks.ts';
import { upsertSmartNotesDocument } from '../study/smartnotes-store.ts';
import { sanitize_error_text } from '../providers/crypto.ts';

export type env = Record<string, string | undefined>;

export const PLUGIN_CAPABILITIES = ['read:sources', 'write:notes', 'read:planner', 'network:none'] as const;
export type plugin_capability = typeof PLUGIN_CAPABILITIES[number];

export type plugin_manifest = {
  id: string;
  name: string;
  version: string;
  description: string;
  author?: string;
  permissions: { capabilities: plugin_capability[] };
};

export type plugin_record = {
  id: string;
  name: string;
  version: string;
  description: string;
  author: string | null;
  manifest: plugin_manifest;
  capabilities: plugin_capability[];
  enabled: boolean;
  revoked: boolean;
  installed_at: number;
  updated_at: number;
  code_bytes: number;
  code_hash: string;
};

export class PluginError extends Error {
  constructor(message: string, readonly status = 400) {
    super(message);
    this.name = 'PluginError';
  }
}

const CONTROL = /[\u0000-\u001f\u007f]/;
const CAPABILITY_SET = new Set<string>(PLUGIN_CAPABILITIES);
const BANNED_CODE = /\b(?:require|process|child_process|worker_threads|node:fs|node:child_process|node:vm|node:net|node:http|node:https|__dirname|__filename|globalThis|global|eval|Function|WebAssembly|constructor|prototype|__proto__|Proxy|Reflect|importScripts|Deno|Bun)\b|import\s*\(/;

const validate_manifest = (raw: unknown): plugin_manifest => {
  let value: unknown = raw;
  if (typeof raw === 'string') {
    if (raw.length > 20_000) throw new PluginError('manifest is too large');
    try { value = JSON.parse(raw); } catch { throw new PluginError('manifest must be valid JSON'); }
  }
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new PluginError('manifest is required');
  const row = value as Record<string, unknown>;
  const id = typeof row.id === 'string' ? row.id.trim() : '';
  if (!/^[a-z0-9][a-z0-9-]{1,63}$/.test(id)) throw new PluginError('manifest id must be 2-64 lowercase letters, digits, and dashes');
  const name = typeof row.name === 'string' ? row.name.trim() : '';
  if (!name || name.length > 80 || CONTROL.test(name)) throw new PluginError('manifest name is required');
  const version = typeof row.version === 'string' ? row.version.trim() : '';
  if (!/^\d+\.\d+\.\d+(?:[-+][0-9A-Za-z.-]+)?$/.test(version)) throw new PluginError('manifest version must be semver');
  const description = typeof row.description === 'string' ? row.description.trim() : '';
  if (description.length > 600 || CONTROL.test(description)) throw new PluginError('manifest description is too long');
  let author: string | undefined;
  if (row.author !== undefined) {
    if (typeof row.author !== 'string' || row.author.trim().length > 80 || CONTROL.test(row.author)) throw new PluginError('invalid manifest author');
    author = row.author.trim();
  }
  const permissions = row.permissions;
  if (!permissions || typeof permissions !== 'object' || Array.isArray(permissions)) throw new PluginError('manifest permissions are required');
  const capsRaw = (permissions as Record<string, unknown>).capabilities;
  if (!Array.isArray(capsRaw) || !capsRaw.length || capsRaw.length > 12) throw new PluginError('manifest must declare at least one capability');
  const capabilities: plugin_capability[] = [];
  for (const item of capsRaw) {
    if (typeof item !== 'string') throw new PluginError('capabilities must be strings');
    const cap = item.trim();
    if (cap.startsWith('network:') && cap !== 'network:none') throw new PluginError('network access is not permitted; declare network:none');
    if (!CAPABILITY_SET.has(cap)) throw new PluginError(`unsupported plugin capability: ${cap}`);
    if (!capabilities.includes(cap as plugin_capability)) capabilities.push(cap as plugin_capability);
  }
  return { id, name, version, description, ...(author ? { author } : {}), permissions: { capabilities } };
};

const validate_code = (raw: unknown): string => {
  if (typeof raw !== 'string' || !raw.trim()) throw new PluginError('plugin code is required');
  if (raw.length > 32_768) throw new PluginError('plugin code exceeds the 32 KB sandbox limit');
  if (BANNED_CODE.test(raw)) throw new PluginError('plugin code uses a forbidden sandbox escape or host API');
  if (!/\bfunction\s+run\b|\b(?:const|let|var)\s+run\b/.test(raw)) throw new PluginError('plugin must define a run(input, context) function');
  return raw;
};

const map_plugin = (row: Record<string, unknown>): plugin_record => {
  const manifest = (() => {
    try { return validate_manifest(JSON.parse(String(row.manifest_json || '{}'))); }
    catch { return { id: String(row.id), name: String(row.name), version: String(row.version), description: String(row.description || ''), permissions: { capabilities: [] as plugin_capability[] } }; }
  })();
  const code = String(row.code || '');
  return {
    id: String(row.id),
    name: String(row.name),
    version: String(row.version),
    description: String(row.description || ''),
    author: typeof manifest.author === 'string' ? manifest.author : null,
    manifest,
    capabilities: manifest.permissions.capabilities,
    enabled: Number(row.enabled) === 1,
    revoked: Number(row.revoked) === 1,
    installed_at: Number(row.installed_at || 0),
    updated_at: Number(row.updated_at || 0),
    code_bytes: Buffer.byteLength(code, 'utf8'),
    code_hash: createHash('sha256').update(code).digest('hex').slice(0, 16)
  };
};

const get_row = (id: string, owner: string, env: env) => {
  const db = open_ecosystem_db(env);
  try {
    return db.prepare('select * from plugins where owner = ? and id = ?').get(owner.slice(0, 128), id) as Record<string, unknown> | undefined;
  } finally {
    db.close();
  }
};

export const install_plugin = (owner: string, input: Record<string, unknown>, env: env = process.env): plugin_record => {
  const manifest = validate_manifest(input.manifest);
  const code = validate_code(input.code);
  const now = Date.now();
  const db = open_ecosystem_db(env);
  try {
    const count = Number((db.prepare('select count(*) as n from plugins where owner = ?').get(owner.slice(0, 128)) as Record<string, unknown>).n || 0);
    const existing = db.prepare('select id from plugins where owner = ? and id = ?').get(owner.slice(0, 128), manifest.id);
    if (!existing && count >= 50) throw new PluginError('plugin limit reached', 409);
    if (existing) {
      db.prepare('update plugins set name = ?, version = ?, description = ?, manifest_json = ?, code = ?, enabled = 0, revoked = 0, updated_at = ? where owner = ? and id = ?')
        .run(manifest.name, manifest.version, manifest.description, JSON.stringify(manifest), code, now, owner.slice(0, 128), manifest.id);
    } else {
      db.prepare('insert into plugins (owner, id, name, version, description, manifest_json, code, enabled, revoked, installed_at, updated_at) values (?, ?, ?, ?, ?, ?, ?, 0, 0, ?, ?)')
        .run(owner.slice(0, 128), manifest.id, manifest.name, manifest.version, manifest.description, JSON.stringify(manifest), code, now, now);
    }
    return map_plugin(db.prepare('select * from plugins where owner = ? and id = ?').get(owner.slice(0, 128), manifest.id) as Record<string, unknown>);
  } finally {
    db.close();
  }
};

export const list_plugins = (owner: string, env: env = process.env): plugin_record[] => {
  const db = open_ecosystem_db(env);
  try {
    return (db.prepare('select * from plugins where owner = ? order by installed_at desc').all(owner.slice(0, 128)) as Array<Record<string, unknown>>).map(map_plugin);
  } finally {
    db.close();
  }
};

export const get_plugin = (id: string, owner: string, env: env = process.env): plugin_record | null => {
  const row = get_row(id, owner, env);
  return row ? map_plugin(row) : null;
};

export const uninstall_plugin = (id: string, owner: string, env: env = process.env) => {
  const db = open_ecosystem_db(env);
  try {
    const result = db.prepare('delete from plugins where owner = ? and id = ?').run(owner.slice(0, 128), id);
    if (!Number(result.changes || 0)) throw new PluginError('plugin not found', 404);
    return { uninstalled: true, id };
  } finally {
    db.close();
  }
};

export const set_plugin_state = (id: string, owner: string, patch: { enabled?: unknown; revoke?: unknown }, env: env = process.env): plugin_record => {
  const row = get_row(id, owner, env);
  if (!row) throw new PluginError('plugin not found', 404);
  let enabled = Number(row.enabled) === 1;
  let revoked = Number(row.revoked) === 1;
  if (patch.revoke === true) {
    revoked = true;
    enabled = false;
  }
  if (typeof patch.enabled === 'boolean') {
    if (patch.enabled && revoked) throw new PluginError('revoked plugin cannot be enabled; reinstall it to restore trust', 409);
    enabled = patch.enabled;
  }
  const db = open_ecosystem_db(env);
  try {
    db.prepare('update plugins set enabled = ?, revoked = ?, updated_at = ? where owner = ? and id = ?').run(enabled ? 1 : 0, revoked ? 1 : 0, Date.now(), owner.slice(0, 128), id);
    return map_plugin(db.prepare('select * from plugins where owner = ? and id = ?').get(owner.slice(0, 128), id) as Record<string, unknown>);
  } finally {
    db.close();
  }
};

const gather_context = (owner: string, capabilities: plugin_capability[]): Record<string, unknown> => {
  const context: Record<string, unknown> = {};
  if (capabilities.includes('read:sources')) {
    try {
      const page = list_sources(owner, { limit: 10 });
      context.sources = {
        items: page.items.map(item => {
          let textPreview = '';
          try {
            const version = get_source_version(owner, item.id, item.revision);
            textPreview = version.text.slice(0, 1200);
          } catch { /* preview is optional */ }
          return {
            id: item.id,
            filename: item.filename,
            mime: item.mime,
            state: item.state,
            revision: item.revision,
            bytes: item.bytes,
            pageCount: item.pageCount,
            updatedAt: item.updatedAt,
            textPreview
          };
        })
      };
    } catch {
      context.sources = { items: [] };
    }
  }
  if (capabilities.includes('read:planner')) {
    const db = planner_db();
    try {
      const tasks = list_task_records(db, owner).slice(0, 40).map(task => ({
        id: task.id,
        title: task.title,
        dueAt: task.dueAt,
        status: task.status,
        estMins: task.estMins,
        priority: task.priority,
        course: task.course || null
      }));
      const routines = list_routines(db, owner).slice(0, 20).map(routine => ({
        id: routine.id,
        title: routine.title,
        course: routine.course || null,
        kind: routine.kind,
        startTime: routine.startTime,
        endTime: routine.endTime,
        active: routine.active
      }));
      context.planner = { tasks, routines };
    } catch {
      context.planner = { tasks: [], routines: [] };
    } finally {
      db.close();
    }
  }
  return context;
};

const run_sandbox = async (code: string, input: Record<string, unknown>, context: Record<string, unknown>, timeoutMs = 2000): Promise<{ result: unknown; logs: string[] }> => {
  const sandbox = createContext(Object.create(null), { codeGeneration: { strings: false, wasm: false } });
  const source = `(() => {
    'use strict';
    const __input = JSON.parse(${JSON.stringify(JSON.stringify(input))});
    const __context = JSON.parse(${JSON.stringify(JSON.stringify(context))});
    const __logs = [];
    const __log = (level) => (...args) => {
      if (__logs.length >= 200) return;
      const line = args.map((value) => {
        if (typeof value === 'string') return value;
        try { return JSON.stringify(value); } catch { return String(value); }
      }).join(' ');
      __logs.push(level + ': ' + line.slice(0, 2000));
    };
    const console = Object.freeze({ log: __log(''), warn: __log('warn'), error: __log('error') });
    ${code}
    return {
      logs: __logs,
      invoke: () => {
        if (typeof run !== 'function') return Promise.reject(new Error('plugin must define a run(input, context) function'));
        return Promise.resolve().then(() => run(__input, __context)).then((result) => JSON.stringify({ result: result === undefined ? null : result, logs: __logs }));
      }
    };
  })()`;
  let session: { logs: string[]; invoke: () => Promise<string> };
  try {
    session = new Script(source, { filename: 'plugin-sandbox.js' }).runInContext(sandbox, { timeout: 1000 }) as { logs: string[]; invoke: () => Promise<string> };
  } catch (err) {
    throw new PluginError(sanitize_error_text(err, 'plugin failed to initialize'), 400);
  }
  let timer: NodeJS.Timeout | undefined;
  try {
    const serialized = await Promise.race([
      session.invoke(),
      new Promise<never>((_resolve, reject) => {
        timer = setTimeout(() => reject(new PluginError('plugin execution timed out', 408)), timeoutMs);
      })
    ]);
    if (typeof serialized !== 'string' || serialized.length > 200_000) throw new PluginError('plugin output is too large', 400);
    const parsed = JSON.parse(serialized) as { result?: unknown; logs?: unknown };
    const logs = Array.isArray(parsed.logs) ? parsed.logs.filter((line): line is string => typeof line === 'string').slice(0, 200) : [];
    return { result: parsed.result ?? null, logs };
  } catch (err) {
    if (err instanceof PluginError) throw err;
    throw new PluginError(sanitize_error_text(err, 'plugin execution failed'), 400);
  } finally {
    if (timer) clearTimeout(timer);
  }
};

const apply_note_actions = (token: string, owner: string, plugin: plugin_record, result: unknown, env: env) => {
  if (!result || typeof result !== 'object' || Array.isArray(result)) return { created: [], denied: 0 };
  const actions = (result as Record<string, unknown>).actions;
  if (!Array.isArray(actions) || !actions.length) return { created: [], denied: 0 };
  const allowed = plugin.capabilities.includes('write:notes');
  const created: Array<{ noteId: string; title: string }> = [];
  let denied = 0;
  for (const action of actions.slice(0, 10)) {
    if (!action || typeof action !== 'object') continue;
    const row = action as Record<string, unknown>;
    if (row.type !== 'note' || typeof row.title !== 'string' || typeof row.content !== 'string') continue;
    if (!allowed) { denied += 1; continue; }
    const title = row.title.trim().slice(0, 120) || `${plugin.name} note`;
    const content = row.content.trim().slice(0, 24_000);
    if (!content) { denied += 1; continue; }
    const paragraphs = content.split(/\n{2,}/).map(part => part.trim()).filter(Boolean).slice(0, 40);
    const blocks = [
      { id: makeBlockId('hd'), type: 'heading' as const, level: 1 as const, text: title },
      ...paragraphs.map(text => ({
        id: makeBlockId('p'),
        type: 'paragraph' as const,
        text: text.length > 6000 ? `${text.slice(0, 5997)}...` : text
      }))
    ];
    const doc = {
      id: randomUUID(),
      title,
      subtitle: '',
      summary: content.slice(0, 600),
      studyFormat: 'standard' as const,
      blocks,
      glossary: [],
      footnotes: [],
      updatedAt: Date.now()
    };
    const saved = upsertSmartNotesDocument(token, doc, { snapshotLabel: `Plugin: ${plugin.name}` });
    created.push({ noteId: saved.document.id, title });
  }
  void owner; void env;
  return { created, denied };
};

export const run_plugin = async (id: string, owner: string, token: string, input: unknown, env: env = process.env) => {
  const row = get_row(id, owner, env);
  if (!row) throw new PluginError('plugin not found', 404);
  const plugin = map_plugin(row);
  if (plugin.revoked) throw new PluginError('plugin is revoked', 403);
  if (!plugin.enabled) throw new PluginError('plugin is disabled', 409);
  const payload = input && typeof input === 'object' && !Array.isArray(input) ? input as Record<string, unknown> : {};
  if (JSON.stringify(payload).length > 100_000) throw new PluginError('plugin input is too large');
  const context = gather_context(owner, plugin.capabilities);
  const started = Date.now();
  const { result, logs } = await run_sandbox(String(row.code || ''), payload, context);
  let applied = { created: [] as Array<{ noteId: string; title: string }>, denied: 0 };
  if (plugin.capabilities.includes('write:notes')) {
    applied = apply_note_actions(token, owner, plugin, result, env);
  } else if (result && typeof result === 'object' && !Array.isArray(result) && Array.isArray((result as Record<string, unknown>).actions)) {
    applied.denied = ((result as Record<string, unknown>).actions as unknown[]).length;
  }
  return {
    plugin: { id: plugin.id, name: plugin.name, version: plugin.version },
    result,
    logs,
    actions: applied.created,
    denied_actions: applied.denied,
    capabilities: plugin.capabilities,
    duration_ms: Date.now() - started
  };
};
