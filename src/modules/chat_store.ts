import * as crypto from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';

const owner = (token: string) => crypto.createHash('sha256').update(token).digest('hex');

export const chat_store = (file: string) => {
  const db = new DatabaseSync(file);
  db.exec(`create table if not exists chats (id text primary key, owner text not null, title text not null, at integer not null);
    create index if not exists chats_owner on chats(owner, at desc);
    create table if not exists messages (seq integer primary key, chat text not null, role text not null, content text not null, at integer not null);
    create index if not exists messages_chat on messages(chat, seq);
    create table if not exists documents (chat text not null, filename text not null, content text not null);
    create index if not exists documents_chat on documents(chat);`);
  const get = db.prepare('select id, title, at from chats where owner = ? and id = ?');
  const list = db.prepare('select id, title, at from chats where owner = ? order by at desc limit 50');
  const create = db.prepare('insert into chats (id, owner, title, at) values (?, ?, ?, ?)');
  const add = db.prepare('insert into messages (chat, role, content, at) values (?, ?, ?, ?)');
  const touch = db.prepare('update chats set at = ? where owner = ? and id = ?');
  const messages = db.prepare('select role, content, at from messages where chat = ? order by seq');
  const count = db.prepare('select count(*) as n from messages where chat = ?');
  const count_chats = db.prepare('select count(*) as n from chats where owner = ?');
  const documents = db.prepare('select filename, content from documents where chat = ?');
  const add_document = db.prepare('insert into documents (chat, filename, content) values (?, ?, ?)');
  return {
    begin_turn: (token: string, requested: string | undefined, question: string, files: { filename: string; content: string }[]) => {
      const key = owner(token), id = requested || crypto.randomUUID(), at = Date.now();
      db.exec('begin immediate');
      try {
        if (requested && !get.get(key, id)) { db.exec('rollback'); return null; }
        if (!requested) create.run(id, key, question.slice(0, 60), at);
        if (documents.all(id).length + files.length > 8) { db.exec('rollback'); return null; }
        for (const file of files) add_document.run(id, file.filename, file.content);
        add.run(id, 'user', question, at);
        touch.run(at, key, id);
        db.exec('commit');
        return id;
      } catch (err) { db.exec('rollback'); throw err; }
    },
    create: (token: string, title: string, files: { filename: string; content: string }[] = []) => {
      const id = crypto.randomUUID(), at = Date.now();
      db.exec('begin');
      try {
        create.run(id, owner(token), title.slice(0, 60), at);
        for (const file of files) add_document.run(id, file.filename, file.content);
        db.exec('commit');
      } catch (err) { db.exec('rollback'); throw err; }
      return { id, title: title.slice(0, 60), at };
    },
    get: (token: string, id: string) => get.get(owner(token), id),
    list: (token: string) => list.all(owner(token)),
    count: (id: string) => Number(count.get(id)?.n),
    count_chats: (token: string) => Number(count_chats.get(owner(token))?.n),
    messages: (token: string, id: string) => get.get(owner(token), id) ? messages.all(id) : null,
    documents: (token: string, id: string) => get.get(owner(token), id) ? documents.all(id) : null,
    add_documents: (token: string, id: string, files: { filename: string; content: string }[]) => {
      if (!get.get(owner(token), id)) return false;
      db.exec('begin');
      try {
        if (documents.all(id).length + files.length > 8) { db.exec('rollback'); return false; }
        for (const file of files) add_document.run(id, file.filename, file.content);
        db.exec('commit');
        return true;
      } catch (err) { db.exec('rollback'); throw err; }
    },
    add: (token: string, id: string, role: 'user' | 'assistant', content: string) => {
      const key = owner(token);
      if (!get.get(key, id)) return false;
      const at = Date.now();
      db.exec('begin');
      try { add.run(id, role, content, at); touch.run(at, key, id); db.exec('commit'); return true; }
      catch (err) { db.exec('rollback'); throw err; }
    },
    close: () => db.close()
  };
};
