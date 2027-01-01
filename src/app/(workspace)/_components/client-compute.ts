// Typed Web Worker client wrapper for off-main-thread CPU tasks (fuzzy search,
// text diffing, and heavy list sorting) with automatic main-thread fallback.

export interface FuzzyCandidateInput {
  id: string;
  text: string;
  secondary?: string;
}

export interface FuzzyMatchResult {
  id: string;
  index: number;
  score: number;
}

export interface TextDiffHunk {
  kind: 'same' | 'add' | 'remove';
  line: string;
}

export interface TextDiffResult {
  added: number;
  removed: number;
  unchanged: number;
  truncated: boolean;
  similarity: number;
  hunks: TextDiffHunk[];
}

export interface SortCandidateInput {
  id: string;
  sortKey: string | number;
}

export interface SortMatchResult {
  id: string;
  index: number;
}

function normalize(value: string | undefined): string {
  return typeof value === 'string' ? value.toLowerCase().trim() : '';
}

export function scoreFuzzyCandidateSync(
  query: string,
  tokens: readonly string[],
  primary: string,
  secondary?: string,
): number {
  if (!query) return 1;
  const hayPrimary = normalize(primary);
  const haySecondary = normalize(secondary);
  const combined = haySecondary ? hayPrimary + ' ' + haySecondary : hayPrimary;
  if (!combined) return -1;

  let score = 0;
  if (hayPrimary === query) score += 120;
  else if (hayPrimary.startsWith(query)) score += 90;
  else if (hayPrimary.includes(query)) score += 65;
  else if (combined.includes(query)) score += 40;

  for (let i = 0; i < tokens.length; i++) {
    const token = tokens[i];
    if (!token) continue;
    const pIdx = hayPrimary.indexOf(token);
    if (pIdx === 0) {
      score += 32;
      continue;
    }
    if (pIdx > 0) {
      const prev = hayPrimary.charCodeAt(pIdx - 1);
      const boundary = prev === 32 || prev === 45 || prev === 95 || prev === 47 || prev === 46;
      score += boundary ? 26 : 18;
      continue;
    }
    if (haySecondary && haySecondary.includes(token)) {
      score += 11;
      continue;
    }
    let ti = 0;
    let consecutive = 0;
    let subScore = 0;
    for (let ci = 0; ci < hayPrimary.length && ti < token.length; ci++) {
      if (hayPrimary.charCodeAt(ci) === token.charCodeAt(ti)) {
        ti++;
        consecutive++;
        subScore += consecutive > 1 ? 3 : 1;
      } else {
        consecutive = 0;
      }
    }
    if (ti === token.length && token.length >= 2) {
      score += Math.min(14, subScore);
    } else {
      return -1;
    }
  }
  return score;
}

export function fuzzySearchSync(
  items: readonly FuzzyCandidateInput[],
  query: string,
  limit = items.length,
): FuzzyMatchResult[] {
  const rawQuery = normalize(query);
  const cap = limit > 0 ? limit : items.length;
  if (!rawQuery) {
    return items.slice(0, cap).map((item, index) => ({ id: item.id, index, score: 1 }));
  }
  const tokens = rawQuery.split(/\s+/).filter(Boolean);
  const matches: FuzzyMatchResult[] = [];
  for (let index = 0; index < items.length; index++) {
    const item = items[index];
    if (!item) continue;
    const score = scoreFuzzyCandidateSync(rawQuery, tokens, item.text, item.secondary);
    if (score >= 0) matches.push({ id: item.id, index, score });
  }
  matches.sort((a, b) => b.score - a.score || a.index - b.index);
  return matches.slice(0, cap);
}

export function computeTextDiffSync(before: string, after: string): TextDiffResult {
  const beforeLines = before ? before.replace(/\r\n/g, '\n').split('\n') : [];
  const afterLines = after ? after.replace(/\r\n/g, '\n').split('\n') : [];
  const MAX_LINES = 600;
  const a = beforeLines.slice(0, MAX_LINES);
  const b = afterLines.slice(0, MAX_LINES);
  const n = a.length;
  const m = b.length;

  const dp: Int32Array[] = Array.from({ length: n + 1 }, () => new Int32Array(m + 1));
  for (let i = n - 1; i >= 0; i--) {
    for (let j = m - 1; j >= 0; j--) {
      dp[i][j] = a[i] === b[j] ? dp[i + 1][j + 1] + 1 : Math.max(dp[i + 1][j], dp[i][j + 1]);
    }
  }

  const hunks: TextDiffHunk[] = [];
  let added = 0;
  let removed = 0;
  let unchanged = 0;
  let i = 0;
  let j = 0;
  while (i < n && j < m) {
    if (a[i] === b[j]) {
      unchanged++;
      hunks.push({ kind: 'same', line: a[i] });
      i++;
      j++;
    } else if (dp[i + 1][j] >= dp[i][j + 1]) {
      removed++;
      hunks.push({ kind: 'remove', line: a[i++] });
    } else {
      added++;
      hunks.push({ kind: 'add', line: b[j++] });
    }
  }
  while (i < n) {
    removed++;
    hunks.push({ kind: 'remove', line: a[i++] });
  }
  while (j < m) {
    added++;
    hunks.push({ kind: 'add', line: b[j++] });
  }
  const denom = Math.max(1, unchanged + added + removed);
  return {
    added,
    removed,
    unchanged,
    truncated: beforeLines.length > MAX_LINES || afterLines.length > MAX_LINES,
    similarity: Math.round((unchanged / denom) * 1000) / 1000,
    hunks: hunks.slice(0, 400),
  };
}

export function sortItemsSync(
  items: readonly SortCandidateInput[],
  options: { direction?: 'asc' | 'desc'; mode?: 'text' | 'number' } = {},
): SortMatchResult[] {
  const direction = options.direction === 'desc' ? -1 : 1;
  const mode = options.mode ?? 'text';
  const collator =
    typeof Intl !== 'undefined'
      ? new Intl.Collator(undefined, { numeric: true, sensitivity: 'base' })
      : null;

  const indexed = items.map((item, index) => ({ item, index }));
  indexed.sort((left, right) => {
    let cmp = 0;
    if (mode === 'number') {
      const lv = Number(left.item.sortKey) || 0;
      const rv = Number(right.item.sortKey) || 0;
      cmp = lv === rv ? 0 : lv < rv ? -1 : 1;
    } else {
      const ls = String(left.item.sortKey ?? '');
      const rs = String(right.item.sortKey ?? '');
      cmp = collator ? collator.compare(ls, rs) : ls.localeCompare(rs);
    }
    return cmp !== 0 ? cmp * direction : left.index - right.index;
  });
  return indexed.map((entry) => ({ id: entry.item.id, index: entry.index }));
}

type PendingTask = {
  resolve: (value: unknown) => void;
  reject: (reason?: unknown) => void;
  timer: ReturnType<typeof setTimeout>;
};

let sharedWorker: Worker | null = null;
let workerFailed = false;
let seq = 0;
const pending = new Map<number, PendingTask>();

function ensureWorker(): Worker | null {
  if (workerFailed) return null;
  if (sharedWorker) return sharedWorker;
  if (typeof window === 'undefined' || typeof Worker !== 'function') return null;
  try {
    const worker = new Worker('/workers/client-compute.worker.js');
    worker.onmessage = (event: MessageEvent<{ id?: number; ok?: boolean; result?: unknown; error?: string }>) => {
      const data = event.data;
      if (!data || typeof data.id !== 'number') return;
      const task = pending.get(data.id);
      if (!task) return;
      pending.delete(data.id);
      clearTimeout(task.timer);
      if (data.ok) task.resolve(data.result);
      else task.reject(new Error(data.error || 'Worker task failed'));
    };
    worker.onerror = () => {
      workerFailed = true;
      terminateComputeWorker();
    };
    sharedWorker = worker;
    return worker;
  } catch {
    workerFailed = true;
    return null;
  }
}

export function terminateComputeWorker(): void {
  if (sharedWorker) {
    try {
      sharedWorker.terminate();
    } catch {}
    sharedWorker = null;
  }
  for (const [, task] of pending) {
    clearTimeout(task.timer);
    task.reject(new Error('Worker terminated'));
  }
  pending.clear();
}

async function dispatchWorkerOp<T>(op: string, payload: unknown, fallback: () => T): Promise<T> {
  const worker = ensureWorker();
  if (!worker) return fallback();
  const id = ++seq;
  try {
    const result = await new Promise<unknown>((resolve, reject) => {
      const timer = setTimeout(() => {
        pending.delete(id);
        reject(new Error('Worker timed out'));
      }, 2500);
      pending.set(id, { resolve, reject, timer });
      worker.postMessage({ id, op, payload });
    });
    return result as T;
  } catch {
    return fallback();
  }
}

export async function fuzzySearchAsync(
  items: readonly FuzzyCandidateInput[],
  query: string,
  limit = items.length,
): Promise<FuzzyMatchResult[]> {
  if (items.length < 48 || !query.trim()) {
    return fuzzySearchSync(items, query, limit);
  }
  return dispatchWorkerOp('fuzzySearch', { items, query, limit }, () =>
    fuzzySearchSync(items, query, limit),
  );
}

export async function computeTextDiffAsync(before: string, after: string): Promise<TextDiffResult> {
  if (before.length + after.length < 1200) {
    return computeTextDiffSync(before, after);
  }
  return dispatchWorkerOp('textDiff', { before, after }, () => computeTextDiffSync(before, after));
}

export async function sortItemsAsync(
  items: readonly SortCandidateInput[],
  options: { direction?: 'asc' | 'desc'; mode?: 'text' | 'number' } = {},
): Promise<SortMatchResult[]> {
  if (items.length < 80) {
    return sortItemsSync(items, options);
  }
  return dispatchWorkerOp('sortItems', { items, ...options }, () => sortItemsSync(items, options));
}
