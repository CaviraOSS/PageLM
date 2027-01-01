import { randomUUID } from 'node:crypto';
import { spawn, type ChildProcessWithoutNullStreams } from 'node:child_process';
import { lookup } from 'node:dns/promises';
import { isIP } from 'node:net';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { open_ecosystem_db } from './db.ts';
import { decrypt_secret, encrypt_secret, sanitize_error_text } from '../providers/crypto.ts';

export type env = Record<string, string | undefined>;

export class McpError extends Error {
  constructor(message: string, readonly status = 400) {
    super(message);
    this.name = 'McpError';
  }
}

export type mcp_transport = 'stdio' | 'http' | 'sse';

export type mcp_server = {
  id: string;
  name: string;
  transport: mcp_transport;
  command: string | null;
  args: string[];
  url: string | null;
  enabled: boolean;
  tools: Array<{ name: string; description: string; inputSchema: unknown }>;
  resources: Array<{ uri: string; name: string; description: string; mimeType: string | null }>;
  env_keys: string[];
  header_names: string[];
  last_error: string | null;
  last_discovered_at: number | null;
  created_at: number;
  updated_at: number;
};

type mcp_secrets = { env: Record<string, string>; headers: Record<string, string> };

type private_server = mcp_server & { secrets: mcp_secrets };

const CONTROL = /[\u0000-\u001f\u007f]/;
const ENV_KEY = /^[A-Za-z_][A-Za-z0-9_]*$/;
const HEADER_NAME = /^[A-Za-z0-9!#$%&'*+.^_`|~-]+$/;
const DEFAULT_COMMANDS = ['npx', 'node', 'python', 'python3', 'uvx', 'uv', 'docker', 'bunx', 'deno', 'bun'];

const parse_json = <T>(raw: unknown, fallback: T): T => {
  if (typeof raw !== 'string' || !raw.trim()) return fallback;
  try { return JSON.parse(raw) as T; } catch { return fallback; }
};

const allowed_commands = (env: env) => {
  const configured = (env.PAGELM_MCP_ALLOWED_COMMANDS || '').split(',').map(item => item.trim()).filter(Boolean);
  return configured.length ? configured : DEFAULT_COMMANDS;
};

const validate_command = (raw: unknown, env: env): string => {
  if (typeof raw !== 'string' || !raw.trim()) throw new McpError('stdio command is required');
  const command = raw.trim();
  if (command.length > 120 || /[\\/\s]/.test(command) || CONTROL.test(command)) throw new McpError('invalid stdio command');
  if (!allowed_commands(env).includes(command)) throw new McpError(`command is not allowed for MCP stdio servers: ${command}`);
  return command;
};

const validate_args = (raw: unknown): string[] => {
  if (raw === undefined || raw === null) return [];
  if (!Array.isArray(raw)) throw new McpError('args must be an array of strings');
  if (raw.length > 40) throw new McpError('too many arguments');
  return raw.map(item => {
    if (typeof item !== 'string' || item.length > 2000 || item.includes('\u0000')) throw new McpError('invalid argument');
    return item;
  });
};

const validate_env_map = (raw: unknown): Record<string, string> => {
  if (raw === undefined || raw === null) return {};
  if (typeof raw !== 'object' || Array.isArray(raw)) throw new McpError('invalid environment map');
  const entries = Object.entries(raw as Record<string, unknown>);
  if (entries.length > 30) throw new McpError('too many environment variables');
  const result: Record<string, string> = {};
  for (const [key, value] of entries) {
    if (!ENV_KEY.test(key)) throw new McpError('invalid environment variable name');
    if (typeof value !== 'string' || value.length > 4000 || value.includes('\u0000')) throw new McpError('invalid environment variable value');
    result[key] = value;
  }
  return result;
};

const validate_headers = (raw: unknown): Record<string, string> => {
  if (raw === undefined || raw === null) return {};
  if (typeof raw !== 'object' || Array.isArray(raw)) throw new McpError('invalid headers map');
  const entries = Object.entries(raw as Record<string, unknown>);
  if (entries.length > 20) throw new McpError('too many headers');
  const result: Record<string, string> = {};
  for (const [key, value] of entries) {
    if (!HEADER_NAME.test(key) || key.length > 80) throw new McpError('invalid header name');
    if (typeof value !== 'string' || value.length > 4000 || /[\r\n\u0000]/.test(value)) throw new McpError('invalid header value');
    result[key] = value;
  }
  return result;
};

const is_loopback_host = (hostname: string) => ['localhost', '127.0.0.1', '::1', '[::1]'].includes(hostname.toLowerCase());

const is_private_address = (address: string): boolean => {
  const clean = address.toLowerCase();
  if (isIP(clean) === 4) {
    const parts = clean.split('.').map(Number);
    const [a, b] = parts;
    if (a === 10 || a === 127 || a === 0) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
    if (a === 169 && b === 254) return true;
    if (a === 100 && b >= 64 && b <= 127) return true;
    if (a === 198 && (b === 18 || b === 19)) return true;
    if (a >= 224) return true;
    return false;
  }
  if (isIP(clean) === 6) {
    if (clean === '::1' || clean === '::') return true;
    if (/^f[cd]/.test(clean) || /^fe[89ab]/.test(clean)) return true;
    if (clean.startsWith('::ffff:')) return is_private_address(clean.slice(7));
    return false;
  }
  return false;
};

export const assert_safe_mcp_url = async (raw: unknown): Promise<URL> => {
  if (typeof raw !== 'string' || !raw.trim()) throw new McpError('URL is required');
  const value = raw.trim();
  if (value.length > 2048 || CONTROL.test(value)) throw new McpError('invalid URL');
  let url: URL;
  try { url = new URL(value); } catch { throw new McpError('invalid URL'); }
  if (!['https:', 'http:'].includes(url.protocol)) throw new McpError('only http and https URLs are supported');
  if (url.username || url.password) throw new McpError('URL credentials are not allowed');
  const hostname = url.hostname.toLowerCase();
  if (is_loopback_host(hostname)) {
    return url;
  }
  if (url.protocol === 'http:') throw new McpError('plain http is only allowed for loopback MCP endpoints');
  if (hostname.endsWith('.local') || hostname.endsWith('.internal') || hostname === 'metadata.google.internal' || hostname === 'metadata') {
    throw new McpError('internal hostnames are not allowed');
  }
  const addresses = isIP(hostname) ? [hostname] : (await lookup(hostname, { all: true, verbatim: true }).catch(() => { throw new McpError('MCP host could not be resolved'); })).map(item => item.address);
  if (!addresses.length) throw new McpError('MCP host could not be resolved');
  for (const address of addresses) {
    if (is_private_address(address)) throw new McpError('private network addresses are blocked');
  }
  return url;
};

const read_limited_text = async (response: Response, maxBytes = 1_500_000): Promise<string> => {
  if (!response.body) return '';
  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  try {
    while (true) {
      const part = await reader.read();
      if (part.done) break;
      size += part.value.length;
      if (size > maxBytes) throw new McpError('MCP response too large', 502);
      chunks.push(part.value);
    }
  } finally {
    await reader.cancel().catch(() => {});
  }
  return Buffer.concat(chunks).toString('utf8');
};

const safe_fetch = async (url: URL, init: RequestInit, timeoutMs = 15000): Promise<Response> => {
  const timeout = AbortSignal.timeout(timeoutMs);
  const signal = init.signal ? AbortSignal.any([init.signal, timeout]) : timeout;
  try {
    const response = await fetch(url, { ...init, redirect: 'error', signal });
    return response;
  } catch (err) {
    if (err instanceof McpError) throw err;
    const name = err instanceof Error ? err.name : '';
    throw new McpError(name === 'TimeoutError' ? 'MCP endpoint timed out' : sanitize_error_text(err, 'MCP request failed'), 502);
  }
};

type rpc_response = { jsonrpc?: string; id?: number | string | null; result?: unknown; error?: { code?: number; message?: string } };

const rpc_error = (error: rpc_response['error'], fallback: string) => new McpError(sanitize_error_text(error?.message || fallback, fallback), 502);

const parse_sse_block = (block: string): { event: string; data: string } | null => {
  let event = 'message';
  const dataLines: string[] = [];
  for (const rawLine of block.split('\n')) {
    const line = rawLine.replace(/\r$/, '');
    if (!line || line.startsWith(':')) continue;
    if (line.startsWith('event:')) event = line.slice(6).trim();
    else if (line.startsWith('data:')) dataLines.push(line.slice(5).trimStart());
  }
  if (!dataLines.length) return null;
  return { event, data: dataLines.join('\n') };
};

class StdioClient {
  private child: ChildProcessWithoutNullStreams;
  private pending = new Map<number, { resolve: (value: unknown) => void; reject: (error: Error) => void; timer: NodeJS.Timeout }>();
  private nextId = 1;
  private buffer = '';
  private stderrTail = '';

  constructor(command: string, args: string[], private secretsEnv: Record<string, string>) {
    const workdir = join(process.cwd(), 'storage', 'mcp-workspaces');
    mkdirSync(workdir, { recursive: true, mode: 0o700 });
    const baseEnv: Record<string, string> = {};
    for (const key of ['PATH', 'HOME', 'TMPDIR', 'LANG', 'LC_ALL', 'SystemRoot', 'ComSpec']) {
      if (process.env[key]) baseEnv[key] = process.env[key]!;
    }
    this.child = spawn(command, args, {
      cwd: workdir,
      env: { ...baseEnv, ...secretsEnv } as NodeJS.ProcessEnv,
      shell: false,
      stdio: ['pipe', 'pipe', 'pipe']
    });
    this.child.stdout.on('data', chunk => this.onData(chunk));
    this.child.stderr.on('data', chunk => {
      this.stderrTail = `${this.stderrTail}${String(chunk)}`.slice(-600);
    });
    this.child.on('error', err => this.rejectAll(new McpError(sanitize_error_text(err, 'MCP stdio process failed'), 502)));
    this.child.on('exit', (code, signal) => {
      if (this.pending.size) this.rejectAll(new McpError(`MCP stdio server exited (${signal || code})${this.stderrTail ? `: ${sanitize_error_text(this.stderrTail)}` : ''}`, 502));
    });
  }

  private rejectAll(error: Error) {
    for (const [id, entry] of this.pending) {
      clearTimeout(entry.timer);
      entry.reject(error);
      this.pending.delete(id);
    }
  }

  private onData(chunk: Buffer | string) {
    this.buffer += String(chunk);
    if (this.buffer.length > 4_000_000) {
      this.buffer = '';
      this.rejectAll(new McpError('MCP stdio output too large', 502));
      return;
    }
    let index = this.buffer.indexOf('\n');
    while (index >= 0) {
      const line = this.buffer.slice(0, index).trim();
      this.buffer = this.buffer.slice(index + 1);
      index = this.buffer.indexOf('\n');
      if (!line) continue;
      let message: rpc_response;
      try { message = JSON.parse(line) as rpc_response; } catch { continue; }
      if (message.id === undefined || message.id === null) continue;
      const entry = this.pending.get(Number(message.id));
      if (!entry) continue;
      clearTimeout(entry.timer);
      this.pending.delete(Number(message.id));
      if (message.error) entry.reject(rpc_error(message.error, 'MCP call failed'));
      else entry.resolve(message.result);
    }
  }

  private write(payload: object) {
    this.child.stdin.write(`${JSON.stringify(payload)}\n`, err => {
      if (err) this.rejectAll(new McpError('MCP stdio write failed', 502));
    });
  }

  request(method: string, params: unknown, timeoutMs = 15000): Promise<unknown> {
    const id = this.nextId++;
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        this.pending.delete(id);
        reject(new McpError(`MCP method timed out: ${method}`, 504));
      }, timeoutMs);
      this.pending.set(id, { resolve, reject, timer });
      this.write({ jsonrpc: '2.0', id, method, params });
    });
  }

  async notify(method: string, params?: unknown): Promise<void> {
    this.write({ jsonrpc: '2.0', method, ...(params !== undefined ? { params } : {}) });
  }

  close(): void {
    this.rejectAll(new McpError('MCP client closed', 502));
    try { this.child.stdin.end(); } catch {}
    try { this.child.kill('SIGKILL'); } catch {}
  }
}

class HttpClient {
  private sessionId: string | null = null;

  constructor(private url: URL, private headers: Record<string, string>) {}

  private headers_with(extra: Record<string, string> = {}) {
    return {
      'content-type': 'application/json',
      accept: 'application/json, text/event-stream',
      ...this.headers,
      ...(this.sessionId ? { 'mcp-session-id': this.sessionId } : {}),
      ...extra
    };
  }

  private async send(payload: object, timeoutMs: number, expectResponse: boolean): Promise<unknown> {
    const response = await safe_fetch(this.url, { method: 'POST', headers: this.headers_with(), body: JSON.stringify(payload) }, timeoutMs);
    const session = response.headers.get('mcp-session-id');
    if (session && session.length <= 200) this.sessionId = session;
    if (!response.ok) {
      await response.body?.cancel().catch(() => {});
      throw new McpError(`MCP endpoint returned HTTP ${response.status}`, 502);
    }
    if (!expectResponse) {
      await response.body?.cancel().catch(() => {});
      return undefined;
    }
    const contentType = (response.headers.get('content-type') || '').toLowerCase();
    const text = await read_limited_text(response);
    if (!text.trim()) throw new McpError('empty MCP response', 502);
    if (contentType.includes('text/event-stream')) {
      const messages: rpc_response[] = [];
      for (const block of text.split(/\n\n+/)) {
        const parsed = parse_sse_block(block);
        if (!parsed) continue;
        try { messages.push(JSON.parse(parsed.data) as rpc_response); } catch { continue; }
      }
      const wanted = (payload as { id?: number }).id;
      const match = messages.find(message => message.id !== undefined && message.id === wanted) || messages.find(message => message.result !== undefined || message.error);
      if (!match) throw new McpError('MCP SSE response did not include a result', 502);
      if (match.error) throw rpc_error(match.error, 'MCP call failed');
      return match.result;
    }
    let message: rpc_response;
    try { message = JSON.parse(text) as rpc_response; } catch { throw new McpError('invalid MCP JSON response', 502); }
    if (message.error) throw rpc_error(message.error, 'MCP call failed');
    return message.result;
  }

  request(method: string, params: unknown, timeoutMs = 15000): Promise<unknown> {
    const id = Math.floor(Math.random() * 1_000_000_000) + 1;
    return this.send({ jsonrpc: '2.0', id, method, params }, timeoutMs, true);
  }

  async notify(method: string, params?: unknown): Promise<void> {
    await this.send({ jsonrpc: '2.0', method, ...(params !== undefined ? { params } : {}) }, 8000, false);
  }

  close(): void {}
}

class SseClient {
  private abort = new AbortController();
  private pending = new Map<number, { resolve: (value: unknown) => void; reject: (error: Error) => void; timer: NodeJS.Timeout }>();
  private nextId = 1;
  private endpoint: URL | null = null;
  private endpointWaiters: Array<{ resolve: (url: URL) => void; reject: (error: Error) => void; timer: NodeJS.Timeout }> = [];
  private readerDone: Promise<void>;

  constructor(private baseUrl: URL, private headers: Record<string, string>) {
    this.readerDone = this.connect();
  }

  private async connect(): Promise<void> {
    try {
      const response = await safe_fetch(this.baseUrl, { method: 'GET', headers: { accept: 'text/event-stream', ...this.headers }, signal: this.abort.signal }, 20000);
      if (!response.ok || !response.body) throw new McpError(`MCP SSE endpoint returned HTTP ${response.status}`, 502);
      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      let buffer = '';
      try {
        while (true) {
          const part = await reader.read();
          if (part.done) break;
          buffer += decoder.decode(part.value, { stream: true });
          const blocks = buffer.split(/\n\n+/);
          buffer = blocks.pop() || '';
          for (const block of blocks) this.handleBlock(block);
        }
      } finally {
        await reader.cancel().catch(() => {});
      }
    } catch (err) {
      const error = err instanceof McpError ? err : new McpError(sanitize_error_text(err, 'MCP SSE connection failed'), 502);
      this.failAll(error);
    }
  }

  private handleBlock(block: string) {
    const parsed = parse_sse_block(block);
    if (!parsed) return;
    if (parsed.event === 'endpoint') {
      try {
        const resolved = new URL(parsed.data.trim(), this.baseUrl);
        if (!['http:', 'https:'].includes(resolved.protocol)) throw new Error('protocol');
        this.endpoint = resolved;
        for (const waiter of this.endpointWaiters.splice(0)) {
          clearTimeout(waiter.timer);
          waiter.resolve(resolved);
        }
      } catch {
        this.failAll(new McpError('invalid MCP SSE endpoint', 502));
      }
      return;
    }
    let message: rpc_response;
    try { message = JSON.parse(parsed.data) as rpc_response; } catch { return; }
    if (message.id === undefined || message.id === null) return;
    const entry = this.pending.get(Number(message.id));
    if (!entry) return;
    clearTimeout(entry.timer);
    this.pending.delete(Number(message.id));
    if (message.error) entry.reject(rpc_error(message.error, 'MCP call failed'));
    else entry.resolve(message.result);
  }

  private failAll(error: Error) {
    for (const waiter of this.endpointWaiters.splice(0)) {
      clearTimeout(waiter.timer);
      waiter.reject(error);
    }
    for (const entry of this.pending.values()) {
      clearTimeout(entry.timer);
      entry.reject(error);
    }
    this.pending.clear();
  }

  private wait_endpoint(timeoutMs = 9000): Promise<URL> {
    if (this.endpoint) return Promise.resolve(this.endpoint);
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        this.endpointWaiters = this.endpointWaiters.filter(waiter => waiter.timer !== timer);
        reject(new McpError('MCP SSE endpoint event timed out', 504));
      }, timeoutMs);
      this.endpointWaiters.push({ resolve, reject, timer });
    });
  }

  private async post(payload: object, timeoutMs: number, expectResponse: boolean): Promise<unknown> {
    const id = expectResponse ? (payload as { id: number }).id : 0;
    const responsePromise = expectResponse ? new Promise<unknown>((resolve, reject) => {
      const timer = setTimeout(() => {
        this.pending.delete(id);
        reject(new McpError('MCP SSE response timed out', 504));
      }, timeoutMs);
      this.pending.set(id, { resolve, reject, timer });
    }) : null;
    try {
      const endpoint = await this.wait_endpoint();
      const safeEndpoint = await assert_safe_mcp_url(endpoint.toString());
      const response = await safe_fetch(safeEndpoint, { method: 'POST', headers: { 'content-type': 'application/json', ...this.headers }, body: JSON.stringify(payload) }, timeoutMs);
      if (!response.ok) {
        await response.body?.cancel().catch(() => {});
        throw new McpError(`MCP SSE message endpoint returned HTTP ${response.status}`, 502);
      }
      await response.body?.cancel().catch(() => {});
      if (!responsePromise) return undefined;
      return await responsePromise;
    } catch (err) {
      if (expectResponse) {
        const entry = this.pending.get(id);
        if (entry) clearTimeout(entry.timer);
        this.pending.delete(id);
      }
      throw err;
    }
  }

  request(method: string, params: unknown, timeoutMs = 15000): Promise<unknown> {
    const id = this.nextId++;
    return this.post({ jsonrpc: '2.0', id, method, params }, timeoutMs, true);
  }

  async notify(method: string, params?: unknown): Promise<void> {
    await this.post({ jsonrpc: '2.0', method, ...(params !== undefined ? { params } : {}) }, 8000, false);
  }

  close(): void {
    this.abort.abort();
    this.failAll(new McpError('MCP client closed', 502));
    void this.readerDone.catch(() => {});
  }
}

type mcp_client = StdioClient | HttpClient | SseClient;

const open_client = (server: private_server): mcp_client => {
  if (server.transport === 'stdio') {
    if (!server.command) throw new McpError('stdio command is missing');
    return new StdioClient(server.command, server.args, server.secrets.env);
  }
  const url = server.url;
  if (!url) throw new McpError('MCP URL is missing');
  const parsed = new URL(url);
  if (server.transport === 'sse') return new SseClient(parsed, server.secrets.headers);
  return new HttpClient(parsed, server.secrets.headers);
};

const connect_client = async (server: private_server): Promise<mcp_client> => {
  if (server.transport !== 'stdio') await assert_safe_mcp_url(server.url);
  const client = open_client(server);
  try {
    await client.request('initialize', {
      protocolVersion: '2024-11-05',
      capabilities: {},
      clientInfo: { name: 'pagelm', version: '0.1.0' }
    }, 15000);
    await client.notify('notifications/initialized');
    return client;
  } catch (err) {
    client.close();
    throw err;
  }
};

const public_secret_status = (secrets: mcp_secrets) => ({
  env_keys: Object.keys(secrets.env),
  header_names: Object.keys(secrets.headers)
});

const map_server = (row: Record<string, unknown>, secrets: mcp_secrets): mcp_server => {
  let tools: mcp_server['tools'] = [];
  let resources: mcp_server['resources'] = [];
  try { tools = JSON.parse(String(row.tools_json || '[]')) as mcp_server['tools']; } catch { tools = []; }
  try { resources = JSON.parse(String(row.resources_json || '[]')) as mcp_server['resources']; } catch { resources = []; }
  return {
    id: String(row.id),
    name: String(row.name),
    transport: String(row.transport) as mcp_transport,
    command: row.command ? String(row.command) : null,
    args: parse_json<string[]>(row.args_json, []),
    url: row.url ? String(row.url) : null,
    enabled: Number(row.enabled) === 1,
    tools,
    resources,
    ...public_secret_status(secrets),
    last_error: row.last_error ? String(row.last_error) : null,
    last_discovered_at: row.last_discovered_at ? Number(row.last_discovered_at) : null,
    created_at: Number(row.created_at || 0),
    updated_at: Number(row.updated_at || 0)
  };
};

const load_private_server = (row: Record<string, unknown>, env: env): private_server => {
  let secrets: mcp_secrets = { env: {}, headers: {} };
  if (typeof row.secrets_cipher === 'string' && row.secrets_cipher) {
    try {
      const parsed = JSON.parse(decrypt_secret(row.secrets_cipher, env)) as Partial<mcp_secrets>;
      secrets = { env: parsed.env || {}, headers: parsed.headers || {} };
    } catch {
      throw new McpError('MCP credentials could not be decrypted on this machine', 409);
    }
  }
  return { ...map_server(row, secrets), secrets };
};

const get_row = (id: string, owner: string, env: env) => {
  const db = open_ecosystem_db(env);
  try {
    return db.prepare('select * from mcp_servers where id = ? and owner = ?').get(id, owner.slice(0, 128)) as Record<string, unknown> | undefined;
  } finally {
    db.close();
  }
};

export const register_mcp_server = (owner: string, input: Record<string, unknown>, env: env = process.env): mcp_server => {
  const name = typeof input.name === 'string' ? input.name.trim() : '';
  if (!name || name.length > 80 || CONTROL.test(name)) throw new McpError('server name is required');
  const transport = String(input.transport || '');
  if (!['stdio', 'http', 'sse'].includes(transport)) throw new McpError('transport must be stdio, http, or sse');
  let command: string | null = null;
  let args: string[] = [];
  let url: string | null = null;
  if (transport === 'stdio') {
    command = validate_command(input.command, env);
    args = validate_args(input.args);
  } else {
    if (typeof input.url !== 'string' || !input.url.trim()) throw new McpError('URL is required');
    let parsed: URL;
    try { parsed = new URL(input.url.trim()); } catch { throw new McpError('invalid URL'); }
    if (!['https:', 'http:'].includes(parsed.protocol) || parsed.username || parsed.password) throw new McpError('invalid URL');
    if (parsed.protocol === 'http:' && !is_loopback_host(parsed.hostname)) throw new McpError('plain http is only allowed for loopback endpoints');
    if (parsed.hostname.endsWith('.local') || parsed.hostname.endsWith('.internal') || parsed.hostname === 'metadata.google.internal') throw new McpError('internal hostnames are not allowed');
    url = parsed.toString();
  }
  const secrets: mcp_secrets = { env: validate_env_map(input.env), headers: validate_headers(input.headers) };
  const secretsCipher = (Object.keys(secrets.env).length || Object.keys(secrets.headers).length) ? encrypt_secret(JSON.stringify(secrets), env) : null;
  const id = randomUUID();
  const now = Date.now();
  const db = open_ecosystem_db(env);
  try {
    const count = Number((db.prepare('select count(*) as n from mcp_servers where owner = ?').get(owner.slice(0, 128)) as Record<string, unknown>).n || 0);
    if (count >= 30) throw new McpError('MCP server limit reached', 409);
    db.prepare(`insert into mcp_servers (id, owner, name, transport, command, args_json, url, secrets_cipher, enabled, created_at, updated_at)
      values (?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?)`)
      .run(id, owner.slice(0, 128), name, transport, command, JSON.stringify(args), url, secretsCipher, now, now);
    const row = db.prepare('select * from mcp_servers where id = ?').get(id) as Record<string, unknown>;
    return map_server(row, secrets);
  } finally {
    db.close();
  }
};

export const list_mcp_servers = (owner: string, env: env = process.env): mcp_server[] => {
  const db = open_ecosystem_db(env);
  try {
    const rows = db.prepare('select * from mcp_servers where owner = ? order by created_at asc').all(owner.slice(0, 128)) as Array<Record<string, unknown>>;
    return rows.map(row => {
      let secrets: mcp_secrets = { env: {}, headers: {} };
      if (typeof row.secrets_cipher === 'string' && row.secrets_cipher) {
        try {
          const parsed = JSON.parse(decrypt_secret(row.secrets_cipher, env)) as Partial<mcp_secrets>;
          secrets = { env: parsed.env || {}, headers: parsed.headers || {} };
        } catch { secrets = { env: {}, headers: {} }; }
      }
      return map_server(row, secrets);
    });
  } finally {
    db.close();
  }
};

export const get_mcp_server = (id: string, owner: string, env: env = process.env): mcp_server | null => {
  const row = get_row(id, owner, env);
  if (!row) return null;
  return load_private_server(row, env);
};

export const delete_mcp_server = (id: string, owner: string, env: env = process.env) => {
  const db = open_ecosystem_db(env);
  try {
    const result = db.prepare('delete from mcp_servers where id = ? and owner = ?').run(id, owner.slice(0, 128));
    if (!Number(result.changes || 0)) throw new McpError('MCP server not found', 404);
    return { deleted: true, id };
  } finally {
    db.close();
  }
};

export const set_mcp_enabled = (id: string, owner: string, enabled: boolean, env: env = process.env) => {
  const row = get_row(id, owner, env);
  if (!row) throw new McpError('MCP server not found', 404);
  const db = open_ecosystem_db(env);
  try {
    db.prepare('update mcp_servers set enabled = ?, updated_at = ? where id = ? and owner = ?').run(enabled ? 1 : 0, Date.now(), id, owner.slice(0, 128));
    const updated = db.prepare('select * from mcp_servers where id = ?').get(id) as Record<string, unknown>;
    return map_server(updated, load_private_server(updated, env).secrets);
  } finally {
    db.close();
  }
};

const sanitize_tools = (raw: unknown): mcp_server['tools'] => {
  const list = Array.isArray(raw) ? raw : [];
  return list.slice(0, 200).flatMap(item => {
    if (!item || typeof item !== 'object') return [];
    const row = item as Record<string, unknown>;
    if (typeof row.name !== 'string' || !row.name.trim() || row.name.length > 200) return [];
    let schema = row.inputSchema;
    try {
      const text = JSON.stringify(schema ?? {});
      if (text.length > 30000) schema = { type: 'object', description: 'schema omitted: too large' };
      else schema = JSON.parse(text);
    } catch { schema = { type: 'object' }; }
    return [{
      name: row.name.trim(),
      description: typeof row.description === 'string' ? row.description.slice(0, 800) : '',
      inputSchema: schema
    }];
  });
};

const sanitize_resources = (raw: unknown): mcp_server['resources'] => {
  const list = Array.isArray(raw) ? raw : [];
  return list.slice(0, 200).flatMap(item => {
    if (!item || typeof item !== 'object') return [];
    const row = item as Record<string, unknown>;
    if (typeof row.uri !== 'string' || row.uri.length > 1200) return [];
    return [{
      uri: row.uri,
      name: typeof row.name === 'string' ? row.name.slice(0, 300) : row.uri.slice(0, 300),
      description: typeof row.description === 'string' ? row.description.slice(0, 500) : '',
      mimeType: typeof row.mimeType === 'string' ? row.mimeType.slice(0, 120) : null
    }];
  });
};

export const discover_mcp_server = async (id: string, owner: string, env: env = process.env) => {
  const row = get_row(id, owner, env);
  if (!row) throw new McpError('MCP server not found', 404);
  const server = load_private_server(row, env);
  if (!server.enabled) throw new McpError('MCP server is disabled', 409);
  let client: mcp_client | null = null;
  try {
    client = await connect_client(server);
    const toolsResult = await client.request('tools/list', {}, 15000) as { tools?: unknown };
    let resourcesRaw: unknown[] = [];
    try {
      const resourcesResult = await client.request('resources/list', {}, 10000) as { resources?: unknown };
      resourcesRaw = Array.isArray(resourcesResult?.resources) ? resourcesResult.resources : [];
    } catch { resourcesRaw = []; }
    const tools = sanitize_tools(toolsResult?.tools);
    const resources = sanitize_resources(resourcesRaw);
    const now = Date.now();
    const db = open_ecosystem_db(env);
    try {
      db.prepare('update mcp_servers set tools_json = ?, resources_json = ?, last_error = null, last_discovered_at = ?, updated_at = ? where id = ? and owner = ?')
        .run(JSON.stringify(tools), JSON.stringify(resources), now, now, id, owner.slice(0, 128));
    } finally {
      db.close();
    }
    return { server: { ...server, tools, resources, last_error: null, last_discovered_at: now, updated_at: now }, tool_count: tools.length, resource_count: resources.length };
  } catch (err) {
    const message = sanitize_error_text(err, 'MCP discovery failed');
    const db = open_ecosystem_db(env);
    try {
      db.prepare('update mcp_servers set last_error = ?, updated_at = ? where id = ? and owner = ?').run(message, Date.now(), id, owner.slice(0, 128));
    } finally {
      db.close();
    }
    throw err instanceof McpError ? err : new McpError(message, 502);
  } finally {
    client?.close();
  }
};

const audit_invocation = (owner: string, target_id: string, name: string, ok: boolean, duration_ms: number, error: string | null, env: env) => {
  try {
    const db = open_ecosystem_db(env);
    try {
      db.prepare('insert into tool_invocations (at, owner, kind, target_id, name, ok, duration_ms, error) values (?, ?, ?, ?, ?, ?, ?, ?)')
        .run(Date.now(), owner.slice(0, 128), 'mcp', target_id, name.slice(0, 200), ok ? 1 : 0, Math.max(0, Math.round(duration_ms)), error ? error.slice(0, 200) : null);
      db.prepare('delete from tool_invocations where id not in (select id from tool_invocations order by id desc limit 2000)').run();
    } finally {
      db.close();
    }
  } catch { /* audit is best-effort */ }
};

export const invoke_mcp_tool = async (id: string, owner: string, toolName: unknown, args: unknown, env: env = process.env) => {
  const name = typeof toolName === 'string' ? toolName.trim() : '';
  if (!name || name.length > 200 || CONTROL.test(name)) throw new McpError('tool name is required');
  if (args !== undefined && args !== null && (typeof args !== 'object' || Array.isArray(args))) throw new McpError('tool arguments must be an object');
  const toolArgs = (args && typeof args === 'object' ? args : {}) as Record<string, unknown>;
  let serialized: string;
  try { serialized = JSON.stringify(toolArgs); } catch { throw new McpError('tool arguments are not JSON serializable'); }
  if (serialized.length > 64_000) throw new McpError('tool arguments are too large');
  const row = get_row(id, owner, env);
  if (!row) throw new McpError('MCP server not found', 404);
  const server = load_private_server(row, env);
  if (!server.enabled) throw new McpError('MCP server is disabled', 409);
  const started = Date.now();
  let client: mcp_client | null = null;
  try {
    client = await connect_client(server);
    let toolList = server.tools;
    if (!toolList.length) {
      const listed = await client.request('tools/list', {}, 15000) as { tools?: unknown };
      toolList = sanitize_tools(listed?.tools);
    }
    if (!toolList.some(tool => tool.name === name)) throw new McpError(`tool is not available on this server: ${name}`, 404);
    const result = await client.request('tools/call', { name, arguments: toolArgs }, 30000) as Record<string, unknown>;
    const rawContent = Array.isArray(result?.content) ? result.content.slice(0, 100) : [];
    const content = rawContent.map(item => {
      if (!item || typeof item !== 'object') return { type: 'text', text: String(item).slice(0, 4000) };
      const entry = item as Record<string, unknown>;
      if (entry.type === 'text') return { type: 'text', text: String(entry.text || '').slice(0, 20000) };
      if (entry.type === 'image' || entry.type === 'audio') return { type: String(entry.type), mimeType: typeof entry.mimeType === 'string' ? entry.mimeType.slice(0, 80) : null, bytes: typeof entry.data === 'string' ? Math.floor(entry.data.length * 0.75) : 0 };
      return { type: typeof entry.type === 'string' ? entry.type.slice(0, 40) : 'unknown' };
    });
    const text = content.filter(item => item.type === 'text' && typeof item.text === 'string').map(item => item.text as string).join('\n').slice(0, 200_000);
    const isError = Boolean(result?.isError);
    audit_invocation(owner, id, name, !isError, Date.now() - started, null, env);
    return {
      server: server.name,
      tool: name,
      is_error: isError,
      content,
      text,
      duration_ms: Date.now() - started,
      ...(result?.structuredContent !== undefined ? { structured_content: result.structuredContent } : {})
    };
  } catch (err) {
    const message = sanitize_error_text(err, 'MCP tool call failed');
    audit_invocation(owner, id, name, false, Date.now() - started, message, env);
    throw err instanceof McpError ? err : new McpError(message, 502);
  } finally {
    client?.close();
  }
};
