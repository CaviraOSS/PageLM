// PageLM Client Compute Web Worker
// Offloads fuzzy search/filtering, text diffing, and heavy list sorting off the main UI thread.

function normalize(value) {
  return typeof value === 'string' ? value.toLowerCase().trim() : '';
}

function scoreFuzzyCandidate(query, tokens, primary, secondary) {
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
    // Subsequence match fallback on primary label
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

function runFuzzySearch(payload) {
  const items = Array.isArray(payload && payload.items) ? payload.items : [];
  const rawQuery = normalize(payload && payload.query);
  const limit = typeof (payload && payload.limit) === 'number' && payload.limit > 0 ? payload.limit : items.length;
  if (!rawQuery) {
    return items.slice(0, limit).map((item, index) => ({ id: item.id, index, score: 1 }));
  }
  const tokens = rawQuery.split(/\s+/).filter(Boolean);
  const matches = [];
  for (let index = 0; index < items.length; index++) {
    const item = items[index];
    if (!item) continue;
    const score = scoreFuzzyCandidate(rawQuery, tokens, item.text, item.secondary);
    if (score >= 0) {
      matches.push({ id: item.id, index, score });
    }
  }
  matches.sort((a, b) => b.score - a.score || a.index - b.index);
  return matches.slice(0, limit);
}

function runTextDiff(payload) {
  const beforeText = typeof (payload && payload.before) === 'string' ? payload.before : '';
  const afterText = typeof (payload && payload.after) === 'string' ? payload.after : '';
  const beforeLines = beforeText ? beforeText.replace(/\r\n/g, '\n').split('\n') : [];
  const afterLines = afterText ? afterText.replace(/\r\n/g, '\n').split('\n') : [];

  const MAX_LINES = 600;
  const a = beforeLines.slice(0, MAX_LINES);
  const b = afterLines.slice(0, MAX_LINES);
  const n = a.length;
  const m = b.length;

  // Compact DP LCS table
  const dp = new Array(n + 1);
  for (let i = 0; i <= n; i++) dp[i] = new Int32Array(m + 1);
  for (let i = n - 1; i >= 0; i--) {
    for (let j = m - 1; j >= 0; j--) {
      dp[i][j] = a[i] === b[j] ? dp[i + 1][j + 1] + 1 : Math.max(dp[i + 1][j], dp[i][j + 1]);
    }
  }

  const hunks = [];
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
  const similarity = Math.round((unchanged / denom) * 1000) / 1000;
  return {
    added,
    removed,
    unchanged,
    truncated: beforeLines.length > MAX_LINES || afterLines.length > MAX_LINES,
    similarity,
    hunks: hunks.slice(0, 400),
  };
}

function runSortItems(payload) {
  const items = Array.isArray(payload && payload.items) ? payload.items.slice() : [];
  const direction = (payload && payload.direction) === 'desc' ? -1 : 1;
  const mode = (payload && payload.mode) || 'text';
  const collator = typeof Intl !== 'undefined'
    ? new Intl.Collator(undefined, { numeric: true, sensitivity: 'base' })
    : null;

  const indexed = items.map((item, index) => ({ item, index }));
  indexed.sort((left, right) => {
    let cmp = 0;
    if (mode === 'number') {
      const lv = Number(left.item && left.item.sortKey) || 0;
      const rv = Number(right.item && right.item.sortKey) || 0;
      cmp = lv === rv ? 0 : lv < rv ? -1 : 1;
    } else {
      const ls = String((left.item && left.item.sortKey) ?? '');
      const rs = String((right.item && right.item.sortKey) ?? '');
      cmp = collator ? collator.compare(ls, rs) : ls.localeCompare(rs);
    }
    return cmp !== 0 ? cmp * direction : left.index - right.index;
  });
  return indexed.map((entry) => ({ id: entry.item && entry.item.id, index: entry.index }));
}

self.onmessage = (event) => {
  const msg = event.data || {};
  const id = msg.id;
  const op = msg.op;
  try {
    let result;
    if (op === 'fuzzySearch') result = runFuzzySearch(msg.payload);
    else if (op === 'textDiff') result = runTextDiff(msg.payload);
    else if (op === 'sortItems') result = runSortItems(msg.payload);
    else throw new Error('Unsupported worker operation: ' + String(op));
    self.postMessage({ id, ok: true, result });
  } catch (error) {
    self.postMessage({
      id,
      ok: false,
      error: error && error.message ? error.message : 'Worker computation failed',
    });
  }
};
