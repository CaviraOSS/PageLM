import { constants, closeSync, fstatSync, lstatSync, openSync } from 'node:fs';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';

const args = process.argv.slice(2);
const apply = args.includes('--apply'), include_missing = args.includes('--include-missing');
if (args.some(arg => !['--apply', '--include-missing'].includes(arg)) || new Set(args).size !== args.length || (include_missing && !apply)) {
  console.error('usage: npm run storage:prune [-- --apply [--include-missing]]');
  process.exitCode = 2;
} else {
  const dir = join(process.cwd(), 'storage');
  const check = (name, required = false) => {
    const path = join(dir, name), stat = lstatSync(path, { throwIfNoEntry: false });
    if (!stat) { if (required) throw new Error(`missing ${name}`); return null; }
    if (!stat.isFile() || stat.isSymbolicLink()) throw new Error(`invalid ${name}`);
    const fd = openSync(path, constants.O_RDONLY | (constants.O_NOFOLLOW || 0));
    try { if (!fstatSync(fd).isFile()) throw new Error(`invalid ${name}`); }
    finally { closeSync(fd); }
    return path;
  };
  try {
    const sessions = check('sessions.sqlite', true);
    const files = [
      { name: 'notes', table: 'notes', column: 'pdf', path: check('smartnotes.sqlite') },
      { name: 'podcasts', table: 'podcasts', column: 'audio', path: check('podcasts.sqlite') }
    ].filter(file => file.path);
    const workspace = check('chats.sqlite');
    const db = new DatabaseSync(sessions, { readOnly: !apply });
    try {
      db.exec('pragma busy_timeout = 5000');
      for (const file of files) db.prepare(`attach database ? as ${file.name}`).run(file.path);
      const schemas = ['main', ...files.map(file => file.name), ...(workspace ? ['workspace'] : [])];
      if (workspace) db.prepare('attach database ? as workspace').run(workspace);
      if (apply) for (const name of schemas) db.exec(`pragma ${name}.synchronous = full`);
      db.exec(apply ? 'begin immediate' : 'begin');
      try {
        if (!db.prepare("select 1 from main.migrations where name = 'legacy_sessions'").get()) throw new Error('session migration has not completed');
        const catalog = workspace && db.prepare("select 1 from workspace.sqlite_master where type = 'table' and name = 'artifacts'").get() ? 'workspace' : null;
        if (apply && (files.length > 1 || (catalog && files.length))) {
          const safe = ['delete', 'truncate', 'persist'];
          for (const name of schemas) {
            const mode = db.prepare(`pragma ${name}.journal_mode`).get()?.journal_mode;
            if (typeof mode !== 'string' || !safe.includes(mode.toLowerCase())) throw new Error('cleanup requires rollback journals for crash-atomic deletion');
          }
        }
        const now = Date.now(), result = [];
        for (const file of files) {
          const expired = 'exists (select 1 from main.sessions s where s.id = f.owner and s.expires <= ?)';
          const missing = 'not exists (select 1 from main.sessions s where s.id = f.owner)';
          const count = (where, ...params) => db.prepare(`select count(*) as count, coalesce(sum(length(f.${file.column})), 0) as bytes from ${file.name}.${file.table} f where ${where}`).get(...params);
          const known = count(expired, now), unknown = count(missing);
          if (apply) {
            // Catalog rows go in the same transaction as the payload so no artifact ever points at a pruned file.
            if (catalog) {
              const kind = file.name === 'notes' ? 'smartnotes' : 'podcast';
              db.prepare(`delete from workspace.artifacts where kind = ? and exists (select 1 from ${file.name}.${file.table} as f where f.owner = workspace.artifacts.owner and f.id = workspace.artifacts.payload_id and (${expired}${include_missing ? ` or ${missing}` : ''}))`).run(kind, now);
            }
            if (file.name === 'podcasts' && db.prepare(`select 1 from ${file.name}.sqlite_master where type = 'table' and name = 'podcast_meta'`).get()) {
              db.prepare(`delete from ${file.name}.podcast_meta as f where ${expired}${include_missing ? ` or ${missing}` : ''}`).run(now);
            }
            db.prepare(`delete from ${file.name}.${file.table} as f where ${expired}${include_missing ? ` or ${missing}` : ''}`).run(now);
          }
          result.push(`${file.name}: expired ${known.count} files, ${known.bytes} bytes; missing ${unknown.count} files, ${unknown.bytes} bytes`);
        }
        db.exec('commit');
        console.log(`${apply ? include_missing ? 'deleted expired and missing-session files' : 'deleted expired-session files only' : 'dry run; no files deleted'}\n${result.join('\n') || 'no generated-file databases found'}`);
      } catch (err) { if (db.isTransaction) db.exec('rollback'); throw err; }
    } finally { db.close(); }
  } catch (err) {
    console.error(`storage cleanup failed: ${err instanceof Error ? err.message : 'unknown error'}`);
    process.exitCode = 1;
  }
}
