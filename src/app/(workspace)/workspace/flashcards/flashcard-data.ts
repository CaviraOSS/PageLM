export const ratings = ['Again', 'Hard', 'Good', 'Easy'] as const;
export type Rating = typeof ratings[number];
export type DraftCard = { question: string; answer: string; tag: string };
export type Card = DraftCard & { id: string; due: number | null; reps: number };

const ratingsKey = 'pagelm-access-card-ratings';

export function readRatings(): Record<string, Rating> {
  try {
    const stored = JSON.parse(localStorage.getItem(ratingsKey) ?? '{}');
    if (!stored || typeof stored !== 'object' || Array.isArray(stored)) return {};
    return Object.fromEntries(Object.entries(stored).filter((entry): entry is [string, Rating] => ratings.includes(entry[1] as Rating)));
  } catch { return {}; }
}

export function saveRatings(value: Record<string, Rating>) {
  try { localStorage.setItem(ratingsKey, JSON.stringify(value)); } catch {}
}

export function dueLabel(card: Card, now: number) {
  if (card.due === null) return 'New card · not scheduled yet';
  if (card.due <= now) return 'Due for review now';
  const days = Math.max(1, Math.ceil((card.due - now) / 86400000));
  return `Next review in ${days} day${days === 1 ? '' : 's'}`;
}

function parseRows(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [], cell = '', quoted = false;
  const delimiter = text.split(/\r?\n/, 1)[0].includes('\t') ? '\t' : ',';
  for (let i = 0; i < text.length; i++) {
    const char = text[i];
    if (quoted) {
      if (char !== '"') cell += char;
      else if (text[i + 1] === '"') { cell += '"'; i++; }
      else quoted = false;
    } else if (char === delimiter) {
      row.push(cell); cell = '';
    } else if (char === '\n' || char === '\r') {
      if (char === '\r' && text[i + 1] === '\n') i++;
      rows.push([...row, cell]); row = []; cell = '';
    } else if (char === '"' && !cell.trim()) {
      cell = ''; quoted = true;
    } else cell += char;
  }
  if (quoted) return [];
  return [...rows, [...row, cell]];
}

export function importCards(text: string): DraftCard[] {
  const trimmed = text.trim();
  if (!trimmed) return [];
  let values: unknown[];
  const json = trimmed.startsWith('[') || trimmed.startsWith('{');
  if (json) {
    try {
      const data = JSON.parse(trimmed);
      values = Array.isArray(data) ? data : Array.isArray(data?.cards) ? data.cards : [];
    } catch { return []; }
  } else values = parseRows(trimmed);
  return values.map(item => {
    const value = item as { question?: unknown; front?: unknown; answer?: unknown; back?: unknown; tag?: unknown; tags?: unknown } | null;
    const [question, answer, tag] = Array.isArray(item)
      ? item
      : [value?.question ?? value?.front, value?.answer ?? value?.back, value?.tag ?? value?.tags];
    return { question: String(question ?? '').trim(), answer: String(answer ?? '').trim(), tag: String(tag ?? '').trim() || 'Imported' };
  }).filter((card, index) => card.question && card.answer && (json || index !== 0 || !/^(question|front)$/i.test(card.question) || !/^(answer|back)$/i.test(card.answer)));
}

export function cardsCsv(cards: Card[]) {
  const quote = (text: string) => /[",\r\n]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text;
  return ['Question,Answer,Tag', ...cards.map(card => [card.question, card.answer, card.tag].map(quote).join(','))].join('\n');
}
