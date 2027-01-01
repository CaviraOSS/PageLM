import type { DatabaseSync } from 'node:sqlite';
import { CollabError } from './errors.ts';

export type RateLimitResult = { remaining: number; resetAt: number; limit: number };

// Fixed-window per-subject throttle stored in SQLite so limits hold across routes/workers.
export const enforce_rate_limit = (
  db: DatabaseSync,
  bucket: string,
  subject: string,
  limit: number,
  windowMs: number,
  now = Date.now(),
  cost = 1
): RateLimitResult => {
  if (!Number.isInteger(limit) || limit < 1 || !Number.isInteger(windowMs) || windowMs < 1000) throw new Error('invalid rate limit configuration');
  const safe_subject = subject.slice(0, 200) || 'anonymous';
  const window_start = Math.floor(now / windowMs) * windowMs;
  const existing = db
    .prepare('select window_start, count from rate_limits where bucket = ? and subject = ?')
    .get(bucket, safe_subject) as { window_start?: number; count?: number } | undefined;
  let count = cost;
  if (existing && Number(existing.window_start) === window_start) {
    count = Number(existing.count) + cost;
    db.prepare('update rate_limits set count = ? where bucket = ? and subject = ?').run(count, bucket, safe_subject);
  } else {
    db.prepare(
      `insert into rate_limits (bucket, subject, window_start, count) values (?, ?, ?, ?)
       on conflict(bucket, subject) do update set window_start = excluded.window_start, count = excluded.count`
    ).run(bucket, safe_subject, window_start, cost);
  }
  if (count > limit) {
    const retryAfterSeconds = Math.max(1, Math.ceil((window_start + windowMs - now) / 1000));
    throw new CollabError('rate_limited', 'Too many requests. Please slow down and try again shortly.', 429, { retryAfterSeconds, bucket });
  }
  return { remaining: Math.max(0, limit - count), resetAt: window_start + windowMs, limit };
};
