import * as crypto from 'node:crypto';
import * as fs from 'node:fs';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { z } from 'zod';

export const card_input = z.object({ question: z.string().trim().min(1).max(10000), answer: z.string().trim().min(1).max(10000), tag: z.string().trim().min(1).max(200) }).strict();
export const owner_key = (token: string) => crypto.createHash('sha256').update(token).digest('hex');

export const flashcard_store = () => {
  const dir = join(process.cwd(), 'storage');
  fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
  const file = join(dir, 'flashcards.sqlite');
  const db = new DatabaseSync(file);
  fs.chmodSync(file, 0o600);
  db.exec('create table if not exists flashcards (owner text not null, id text primary key, question text not null, answer text not null, tag text not null, created integer not null); create index if not exists flashcards_owner on flashcards(owner, created)');
  const list = db.prepare('select id, question, answer, tag, created from flashcards where owner = ? order by created desc, id');
  const add = db.prepare('insert into flashcards (owner, id, question, answer, tag, created) values (?, ?, ?, ?, ?, ?)');
  const count = db.prepare('select count(*) as n from flashcards where owner = ?');
  const remove = db.prepare('delete from flashcards where owner = ? and id = ?');
  return {
    list: (token: string) => list.all(owner_key(token)),
    add: (token: string, data: z.infer<typeof card_input>) => {
      const key = owner_key(token);
      db.exec('begin immediate');
      try {
        if (Number(count.get(key)?.n) >= 1000) { db.exec('rollback'); return null; }
        const card = { id: crypto.randomUUID(), ...data, created: Date.now() };
        add.run(key, card.id, card.question, card.answer, card.tag, card.created);
        db.exec('commit');
        return card;
      } catch (err) { db.exec('rollback'); throw err; }
    },
    remove: (token: string, id: string) => remove.run(owner_key(token), id)
  };
};
