import { randomUUID } from 'node:crypto';
import { join } from 'node:path';
import type { DatabaseSync } from 'node:sqlite';
import { open_db, owner_key } from '../db/sqlite.ts';
import { realtime_jobs } from '../realtime/jobs.ts';
import { model } from '../ai/model.ts';
import { answer_format, parse_answer, structured_prompt } from '../ai/answer.ts';
import { model_history } from '../ai/history.ts';

type file = { filename: string; content: string };
let database: DatabaseSync | undefined, jobs: ReturnType<typeof realtime_jobs> | undefined;
const db = () => {
  if (database) return database;
  const store = open_db('chats.sqlite');
  store.exec(`create table if not exists chats (id text primary key, owner text not null, title text not null, at integer not null);
    create index if not exists chats_owner on chats(owner, at desc);
    create table if not exists messages (seq integer primary key, chat text not null, role text not null, content text not null, at integer not null);
    create index if not exists messages_chat on messages(chat, seq);
    create table if not exists documents (chat text not null, filename text not null, content text not null);
    create index if not exists documents_chat on documents(chat);`);
  return database = store;
};
export const list_chats = (token: string) => db().prepare('select id, title, at from chats where owner = ? order by at desc limit 1000').all(owner_key(token));
export const get_chat = (token: string, id: string, before?: number) => {
  const store = db(), owner = owner_key(token);
  const chat = store.prepare('select id, title, at from chats where owner = ? and id = ?').get(owner, id);
  if (!chat) return null;
  const rows = store.prepare('select m.seq, m.role, m.content, m.at from messages m join chats c on c.id = m.chat where c.owner = ? and c.id = ? and (? is null or m.seq < ?) order by m.seq desc limit 21').all(owner, id, before ?? null, before ?? null);
  const page = rows.slice(0, 20).reverse();
  return { chat, messages: page.map(({ seq, ...message }) => message), before: rows.length > 20 ? Number(page[0].seq) : null };
};

export const delete_chat = (token: string, id: string) => {
  db();
  (jobs ||= realtime_jobs()).recover();
  const store = open_db('chats.sqlite'), owner = owner_key(token);
  try {
    store.prepare('attach database ? as job_store').run(join(process.cwd(), 'storage', 'jobs.sqlite'));
    store.exec('pragma main.synchronous = full; pragma job_store.synchronous = full');
    store.exec('begin immediate');
    if (!store.prepare('select 1 from chats where owner = ? and id = ?').get(owner, id)) { store.exec('rollback'); return 'not found' as const; }
    if (store.prepare("select 1 from job_store.jobs where owner = ? and kind = 'chat' and subject = ? and active = 1").get(owner, id)) { store.exec('rollback'); return 'chat busy' as const; }
    // SQLite cannot guarantee crash-atomic commits across WAL or in-memory journals.
    const safe = ['delete', 'truncate', 'persist'];
    if (![store.prepare('pragma main.journal_mode').get()?.journal_mode, store.prepare('pragma job_store.journal_mode').get()?.journal_mode].every(mode => typeof mode === 'string' && safe.includes(mode.toLowerCase()))) { store.exec('rollback'); return 'unsafe storage mode' as const; }
    store.prepare("delete from job_store.jobs where owner = ? and kind = 'chat' and subject = ?").run(owner, id);
    store.prepare('delete from messages where chat = ?').run(id);
    store.prepare('delete from documents where chat = ?').run(id);
    store.prepare('delete from chats where owner = ? and id = ?').run(owner, id);
    store.exec('commit');
    return 'ok' as const;
  } catch (err) { if (store.isTransaction) store.exec('rollback'); throw err; }
  finally { store.close(); }
};

const begin_turn = (owner: string, id: string, requested: boolean, question: string, files: file[]) => {
  const store = db(), at = Date.now();
  store.exec('begin immediate');
  try {
    if (requested && !store.prepare('select 1 from chats where owner = ? and id = ?').get(owner, id)) { store.exec('rollback'); return 'not found' as const; }
    const count = requested ? store.prepare('select count(*) as n from messages where chat = ?').get(id) : store.prepare('select count(*) as n from chats where owner = ?').get(owner);
    if (requested ? Number(count?.n) + 2 > 1000 : Number(count?.n) >= 1000) { store.exec('rollback'); return 'chat limit reached' as const; }
    if (Number(store.prepare('select count(*) as n from documents where chat = ?').get(id)?.n) + files.length > 8) { store.exec('rollback'); return 'document limit reached' as const; }
    if (!requested) store.prepare('insert into chats (id, owner, title, at) values (?, ?, ?, ?)').run(id, owner, question.slice(0, 60), at);
    const insert = store.prepare('insert into documents (chat, filename, content) values (?, ?, ?)');
    for (const file of files) insert.run(id, file.filename, file.content);
    store.prepare('insert into messages (chat, role, content, at) values (?, ?, ?, ?)').run(id, 'user', question, at);
    store.prepare('update chats set at = ? where owner = ? and id = ?').run(at, owner, id);
    store.exec('commit'); return 'ok' as const;
  } catch (err) { store.exec('rollback'); throw err; }
};

const save_answer = (owner: string, id: string, content: string) => {
  const store = db(), at = Date.now();
  store.exec('begin immediate');
  try {
    if (!store.prepare('select 1 from chats where owner = ? and id = ?').get(owner, id)) { store.exec('rollback'); return false; }
    store.prepare('insert into messages (chat, role, content, at) values (?, ?, ?, ?)').run(id, 'assistant', content, at);
    store.prepare('update chats set at = ? where owner = ? and id = ?').run(at, owner, id);
    store.exec('commit'); return true;
  } catch (err) { store.exec('rollback'); throw err; }
};

export const start_chat = (token: string, q: string, requested: string | undefined, files: file[], options: { mode?: 'Chat' | 'Explain' | 'Summarize'; length?: 'Short' | 'Medium' | 'Detailed' } = {}) => {
  const store = db(), owner = owner_key(token), queue = jobs ||= realtime_jobs(), id = requested || randomUUID();
  if (requested && !store.prepare('select 1 from chats where owner = ? and id = ?').get(owner, id)) return { error: 'not found', status: 404 } as const;
  const job = queue.create(token, 'chat', id);
  if (!job) return { error: 'chat busy', status: 429 } as const;
  try {
    const rows = requested ? store.prepare('select role, content from (select m.seq, m.role, m.content from messages m join chats c on c.id = m.chat where c.owner = ? and c.id = ? order by m.seq desc limit 20) order by seq').all(owner, id) : [];
    const history = model_history(rows.map(row => ({ role: String(row.role), content: String(row.content) })));
    const result = begin_turn(owner, id, !!requested, q, files);
    if (result !== 'ok') {
      queue.finish(job);
      return { error: result, status: result === 'not found' ? 404 : result === 'chat limit reached' ? 429 : 409 } as const;
    }
    const emit = (event: Record<string, unknown>) => queue.emit(job, event);
    if (files.length) {
      emit({ type: 'phase', value: 'upload_start' });
      for (const file of files) emit({ type: 'file', filename: file.filename });
      emit({ type: 'phase', value: 'upload_done' });
    }
    emit({ type: 'phase', value: 'generating' });
    const terms = [...new Set((q.toLowerCase().match(/[\p{L}\p{N}]{3,}/gu) || []).slice(0, 30))];
    const documents = store.prepare('select d.content from documents d join chats c on c.id = d.chat where c.owner = ? and c.id = ?').all(owner, id);
    const chunks = documents.flatMap(doc => (String(doc.content).match(/[\s\S]{1,2000}/g) || []).map(text => {
      const lower = text.toLowerCase();
      return { text, score: terms.filter(term => lower.includes(term)).length };
    }));
    chunks.sort((a, b) => b.score - a.score);
    const selected = new Set<string>(), fresh = files.map(file => file.content.match(/[\s\S]{1,2000}/g) || []);
    for (const file of fresh) if (file[0]) selected.add(file[0]);
    for (const chunk of chunks) {
      if (!chunk.score || selected.size >= 8) break;
      selected.add(chunk.text);
    }
    for (let round = 7; round >= 1 && selected.size < 8; round--) {
      for (const file of fresh) {
        if (selected.size >= 8) break;
        const text = file[Math.floor((file.length - 1) * round / 7)];
        if (text) selected.add(text);
      }
    }
    const context = [...selected].join('\n\n');
    const style = `${options.mode === 'Explain' ? ' Explain the reasoning step by step.' : options.mode === 'Summarize' ? ' Summarize the key points.' : ''}${options.length === 'Short' ? ' Keep the lesson brief.' : options.length === 'Detailed' ? ' Give a detailed lesson.' : ''}`;
    void (async () => {
      const prompt = context ? `reference excerpts (these may not cover the complete documents):\n${context}\n\nquestion:\n${q}` : q;
      let structured = null;
      for (let attempt = 0; attempt < 2 && !structured; attempt++) {
        const answer = await model(structured_prompt + style + (attempt ? ' The previous response was invalid. Use 1–8 sections, 1–12 blocks per section, at most 12 terms and 6 questions, and 2–4 columns with 1–12 equal-width rows per table. Keep all text concise.' : ''), prompt, process.env, history, answer_format);
        if (answer.length <= 100000) structured = parse_answer(answer, false);
      }
      if (!structured) throw new Error('invalid structured answer');
      const content = JSON.stringify(structured);
      if (!save_answer(owner, id, content)) throw new Error('chat not found');
      emit({ type: 'answer', answer: content, structured }); emit({ type: 'done' });
    })().catch(() => emit({ type: 'error', error: 'chat generation failed' })).finally(() => queue.finish(job)).catch(err => console.error('job persistence failed', err));
    return { id, job } as const;
  } catch (err) { queue.finish(job); throw err; }
};
