export const ratings = ['Again', 'Hard', 'Good', 'Easy'] as const;
export type Rating = typeof ratings[number];
export type CardType = 'basic' | 'cloze' | 'occlusion';
export type OcclusionRegion = { x: number; y: number; w: number; h: number };
export type Occlusion = { image: string; regions: OcclusionRegion[] };
export type DraftCard = { question: string; answer: string; tag: string; type?: CardType; occlusion?: Occlusion };
export type Card = DraftCard & {
  id: string;
  type: CardType;
  due: number | null;
  reps: number;
  interval_days?: number;
  stability?: number;
  difficulty?: number;
  state?: string;
  lapses?: number;
  retrievability?: number | null;
};

const ratingsKey = 'pagelm-access-card-ratings';
const CLOZE_PATTERN = /\{\{c(\d+)::([\s\S]*?)\}\}/g;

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

export function isCloze(text: string): boolean {
  CLOZE_PATTERN.lastIndex = 0;
  return CLOZE_PATTERN.test(text);
}

export function clozeAnswer(text: string): string {
  const answers: string[] = [];
  CLOZE_PATTERN.lastIndex = 0;
  let match: RegExpExecArray | null;
  while ((match = CLOZE_PATTERN.exec(text))) {
    const raw = match[2];
    const split = raw.indexOf('::');
    const value = (split === -1 ? raw : raw.slice(0, split)).trim();
    if (value) answers.push(value);
  }
  return [...new Set(answers)].join('; ');
}

export function dueLabel(card: Card, now: number) {
  if (card.due === null) return 'New card · not scheduled yet';
  if (card.due <= now) return 'Due for review now';
  const days = Math.max(1, Math.ceil((card.due - now) / 86400000));
  return `Next review in ${days} day${days === 1 ? '' : 's'}`;
}

export function retentionLabel(card: Card) {
  if (typeof card.retrievability !== 'number' || !Number.isFinite(card.retrievability)) return '';
  return `Recall ${Math.round(card.retrievability * 100)}%${card.state ? ` · ${card.state}` : ''}${card.lapses ? ` · ${card.lapses} lapse${card.lapses === 1 ? '' : 's'}` : ''}`;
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

const stripAnkiHtml = (value: string) => value
  .replace(/<\s*br\s*\/?>/gi, '\n')
  .replace(/<\s*\/\s*(?:div|p|li|tr)\s*>/gi, '\n')
  .replace(/<[^>]+>/g, '')
  .replace(/&nbsp;/gi, ' ')
  .replace(/&lt;/gi, '<')
  .replace(/&gt;/gi, '>')
  .replace(/&quot;/gi, '"')
  .replace(/&#39;/gi, "'")
  .replace(/&amp;/gi, '&')
  .trim();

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
  } else {
    const lines = trimmed.split(/\r?\n/).filter(line => line.trim() && !line.startsWith('#'));
    if (!lines.length) return [];
    const first = parseRows(lines.slice(0, 1).join('\n'))[0] ?? [];
    const looksLikeHeader = /^(question|front)$/i.test((first[0] || '').trim()) && /^(answer|back)$/i.test((first[1] || '').trim());
    values = parseRows(lines.slice(looksLikeHeader ? 1 : 0).join('\n'));
  }
  return values.map(item => {
    const value = item as { question?: unknown; front?: unknown; answer?: unknown; back?: unknown; tag?: unknown; tags?: unknown; type?: unknown; occlusion?: unknown } | null;
    const [rawQuestion, rawAnswer, rawTag] = Array.isArray(item)
      ? item
      : [value?.question ?? value?.front, value?.answer ?? value?.back, value?.tag ?? value?.tags];
    const question = stripAnkiHtml(String(rawQuestion ?? ''));
    let answer = stripAnkiHtml(String(rawAnswer ?? ''));
    const declaredType = typeof value?.type === 'string' ? value.type : '';
    const type: CardType = declaredType === 'occlusion' && value?.occlusion ? 'occlusion'
      : declaredType === 'cloze' || isCloze(question) ? 'cloze' : 'basic';
    if (type === 'cloze' && !answer) answer = clozeAnswer(question);
    const occlusion = type === 'occlusion' && value?.occlusion && typeof value.occlusion === 'object'
      ? value.occlusion as Occlusion : undefined;
    return {
      question, answer, tag: String(rawTag ?? '').trim() || 'Imported', type,
      ...(occlusion ? { occlusion } : {})
    };
  }).filter((card, index) => card.question && (card.answer || card.type === 'cloze') && (json || index !== 0 || !/^(question|front)$/i.test(card.question) || !/^(answer|back)$/i.test(card.answer)));
}

export function cardsCsv(cards: Card[]) {
  const quote = (text: string) => /[",\r\n]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text;
  return ['Question,Answer,Tag', ...cards.map(card => [card.question, card.answer, card.tag].map(quote).join(','))].join('\n');
}
