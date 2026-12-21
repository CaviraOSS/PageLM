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
    const db = new DatabaseSync(sessions, { readOnly: !apply });
    try {
      db.exec('pragma busy_timeout = 5000');
      for (const file of files) db.prepare(`attach database ? as ${file.name}`).run(file.path);
      if (apply) for (const name of ['main', ...files.map(file => file.name)]) db.exec(`pragma ${name}.synchronous = full`);
      db.exec(apply ? 'begin immediate' : 'begin');
      try {
        if (!db.prepare("select 1 from main.migrations where name = 'legacy_sessions'").get()) throw new Error('session migration has not completed');
        if (apply && files.length > 1) {
          const safe = ['delete', 'truncate', 'persist'];
          for (const name of ['main', ...files.map(file => file.name)]) {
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
          if (apply) db.prepare(`delete from ${file.name}.${file.table} as f where ${expired}${include_missing ? ` or ${missing}` : ''}`).run(now);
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
