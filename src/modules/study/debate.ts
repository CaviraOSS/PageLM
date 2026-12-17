import type { DatabaseSync } from 'node:sqlite';
import { open_db } from '../db/sqlite.ts';

export type debate_review = { winner: 'user' | 'ai' | 'draw'; reason: string; userStrengths: string[]; aiStrengths: string[]; userWeaknesses: string[]; aiWeaknesses: string[]; keyMoments: string[]; overallAssessment: string };
export type debate = { analysis?: debate_review; id: string; topic: string; position: 'for' | 'against'; messages: { role: 'user' | 'assistant'; content: string; timestamp: number }[]; createdAt: number; status?: 'active' | 'user_surrendered' | 'ai_conceded' | 'completed'; winner?: 'user' | 'ai' | 'draw' };

let database: DatabaseSync | undefined;
export const debate_db = () => {
  if (database) return database;
  const store = open_db('debates.sqlite');
  store.exec(`create table if not exists debates (id text primary key, owner text not null, data text not null, created integer not null);
    create index if not exists debates_owner on debates(owner, created desc);
    create table if not exists debate_events (seq integer primary key autoincrement, owner text not null, debate text not null, channel text not null, at integer not null, data text not null);
    create index if not exists debate_events_stream on debate_events(owner, debate, channel, seq);
    create index if not exists debate_events_at on debate_events(at)`);
  return database = store;
};
