import { randomUUID } from 'node:crypto';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { zstdDecompressSync } from 'node:zlib';
import { cloze_answer, is_cloze_template, type card_type, type occlusion_data } from './flashcards-cloze.ts';

export type anki_card = {
  question: string;
  answer: string;
  tag: string;
  type?: card_type;
  occlusion?: occlusion_data;
};

export type anki_document = { deckName: string | null; cards: anki_card[]; format: 'anki-text' | 'json' | 'apkg' };

export class AnkiError extends Error {
  constructor(readonly code: string, readonly status = 400, message = code) { super(message); this.name = 'AnkiError'; }
}

const MAX_IMPORT_CARDS = 1000;
const MAX_TEXT_BYTES = 2 * 1024 * 1024;
const MAX_APKG_BYTES = 24 * 1024 * 1024;

const decode_entities = (value: string) => value
  .replace(/&nbsp;/gi, ' ')
  .replace(/&lt;/gi, '<')
  .replace(/&gt;/gi, '>')
  .replace(/&quot;/gi, '"')
  .replace(/&#39;/gi, "'")
  .replace(/&amp;/gi, '&');

const strip_html = (value: string) => decode_entities(value
  .replace(/<\s*br\s*\/?>/gi, '\n')
  .replace(/<\s*\/\s*(?:div|p|li|tr)\s*>/gi, '\n')
  .replace(/<\s*li[^>]*>/gi, '- ')
  .replace(/<[^>]+>/g, '')
  .replace(/\r\n?/g, '\n')
  .replace(/[ \t]+\n/g, '\n')
  .replace(/\n{3,}/g, '\n\n')).trim();

const split_tags = (raw: string) => raw.split(/\s+/).map(tag => tag.trim()).filter(Boolean).slice(0, 8).join(' ');

const normalize_card = (front: string, back: string, rawTag: unknown, fallbackTag: string): anki_card | null => {
  const question = strip_html(String(front ?? '')).slice(0, 10000);
  let answer = strip_html(String(back ?? '')).slice(0, 10000);
  const tag = split_tags(String(rawTag ?? '')).slice(0, 200) || fallbackTag;
  if (!question) return null;
  const type: card_type = is_cloze_template(question) ? 'cloze' : 'basic';
  if (type === 'cloze') {
    if (!answer) answer = cloze_answer(question);
  } else if (!answer) return null;
  return { question, answer, tag, type };
};

const parse_delimited = (text: string, defaultTag: string, format: 'anki-text' | 'json' = 'anki-text'): { cards: anki_card[]; deckName: string | null } => {
  const lines = text.replace(/\r\n?/g, '\n').split('\n');
  let separator = '\t';
  let deckName: string | null = null;
  const rows: string[][] = [];
  for (const line of lines) {
    if (!line.trim()) continue;
    if (line.startsWith('#')) {
      const match = /^#separator:(.+)$/i.exec(line.trim());
      if (match) separator = match[1] === 'comma' ? ',' : match[1] === 'semicolon' ? ';' : match[1] === 'space' ? ' ' : '\t';
      const deck = /^#deck(?:\s+column:\d+)?\s+(.+)$/i.exec(line.trim());
      if (deck) deckName = deck[1].trim().slice(0, 120);
      continue;
    }
    if (!rows.length && !text.includes('\t') && line.includes(',')) separator = ',';
    const cells: string[] = [];
    let cell = '', quoted = false;
    for (let i = 0; i < line.length; i++) {
      const char = line[i];
      if (quoted) {
        if (char !== '"') cell += char;
        else if (line[i + 1] === '"') { cell += '"'; i++; }
        else quoted = false;
      } else if (char === separator) { cells.push(cell); cell = ''; }
      else if (char === '"' && !cell.trim()) { cell = ''; quoted = true; }
      else cell += char;
    }
    if (quoted) throw new AnkiError('unterminated quoted field');
    cells.push(cell);
    rows.push(cells);
  }
  const cards = rows.map((row, index) => {
    if (!row.length) return null;
    const looks_like_header = index === 0 && /^(front|question|word)$/i.test(row[0].trim()) && /^(back|answer|definition)$/i.test((row[1] || '').trim());
    if (looks_like_header) return null;
    return normalize_card(row[0] ?? '', row[1] ?? '', row[2] ?? '', defaultTag);
  }).filter((card): card is anki_card => !!card);
  if (!cards.length) throw new AnkiError('no importable cards found');
  if (cards.length > MAX_IMPORT_CARDS) throw new AnkiError(`import up to ${MAX_IMPORT_CARDS} cards at a time`);
  void format;
  return { cards, deckName };
};

const parse_json_document = (text: string, defaultTag: string): { cards: anki_card[]; deckName: string | null } => {
  let data: unknown;
  try { data = JSON.parse(text); } catch { throw new AnkiError('invalid JSON deck'); }
  if (Array.isArray(data)) return finish_json(data, null, defaultTag);
  if (!data || typeof data !== 'object') throw new AnkiError('invalid JSON deck');
  const record = data as { cards?: unknown; notes?: unknown; deck?: unknown; name?: unknown; title?: unknown };
  const list = Array.isArray(record.cards) ? record.cards : Array.isArray(record.notes) ? record.notes : null;
  if (!list) throw new AnkiError('JSON deck needs a cards array');
  const deck_name = typeof record.deck === 'string' ? record.deck : typeof (record.deck as { name?: unknown } | undefined)?.name === 'string'
    ? String((record.deck as { name: string }).name) : typeof record.name === 'string' ? record.name : typeof record.title === 'string' ? record.title : null;
  return finish_json(list, deck_name ? deck_name.slice(0, 120) : null, defaultTag);
};

const finish_json = (list: unknown[], deckName: string | null, defaultTag: string) => {
  const cards = list.map(item => {
    if (!item || typeof item !== 'object' || Array.isArray(item)) return null;
    const value = item as Record<string, unknown>;
    const front = value.question ?? value.front ?? value.text ?? (Array.isArray(value.fields) ? value.fields[0] : '');
    const back = value.answer ?? value.back ?? value.extra ?? (Array.isArray(value.fields) ? value.fields[1] : '');
    const tag = value.tag ?? value.tags ?? defaultTag;
    const card = normalize_card(String(front ?? ''), String(back ?? ''), tag, defaultTag);
    if (!card) return null;
    const type = value.type === 'cloze' || value.type === 'occlusion' || value.type === 'basic' ? value.type as card_type : card.type;
    if (type === 'cloze' && !is_cloze_template(card.question)) return card;
    return { ...card, type };
  }).filter((card): card is anki_card => !!card);
  if (!cards.length) throw new AnkiError('no importable cards found');
  if (cards.length > MAX_IMPORT_CARDS) throw new AnkiError(`import up to ${MAX_IMPORT_CARDS} cards at a time`);
  return { cards, deckName };
};

export const parse_import_document = (content: string, filename = '', defaultTag = 'Imported'): anki_document => {
  if (Buffer.byteLength(content, 'utf8') > MAX_TEXT_BYTES) throw new AnkiError('deck file is too large');
  const trimmed = content.trim();
  if (!trimmed) throw new AnkiError('empty deck file');
  if (filename.toLowerCase().endsWith('.json') || trimmed.startsWith('{') || trimmed.startsWith('[')) {
    if (filename.toLowerCase().endsWith('.apkg')) throw new AnkiError('invalid .apkg file');
    return { ...parse_json_document(trimmed, defaultTag), format: 'json' };
  }
  return { ...parse_delimited(content, defaultTag), format: 'anki-text' };
};

const temp_sqlite = (name: string) => {
  const dir = mkdtempSync(join(tmpdir(), 'pagelm-apkg-'));
  return { dir, file: join(dir, name), cleanup: () => rmSync(dir, { recursive: true, force: true }) };
};

const read_notes_from_db = (file: string, deckName: string | null, defaultTag: string): anki_card[] => {
  const db = new DatabaseSync(file, { readOnly: true });
  try {
    let name = deckName;
    try {
      const col = db.prepare('select decks from col limit 1').get();
      if (col && typeof col.decks === 'string') {
        const decks = JSON.parse(col.decks) as Record<string, { name?: string }>;
        const names = Object.values(decks).map(deck => deck?.name).filter((value): value is string => typeof value === 'string' && !!value.trim());
        if (!name && names.length) name = names.find(item => item !== 'Default') || names[0];
      }
    } catch { /* deck metadata is optional */ }
    const rows = db.prepare('select id, flds, tags from notes order by id limit ?').all(MAX_IMPORT_CARDS + 1) as { id: number; flds: string; tags: string }[];
    if (!rows.length) throw new AnkiError('Anki package has no notes');
    if (rows.length > MAX_IMPORT_CARDS) throw new AnkiError(`import up to ${MAX_IMPORT_CARDS} cards at a time`);
    const tagsByNote = new Map<string, number>();
    try {
      for (const row of db.prepare('select nid, count(*) as n from cards group by nid').all() as { nid: number; n: number }[]) tagsByNote.set(String(row.nid), Number(row.n));
    } catch { /* card table is optional */ }
    const cards: anki_card[] = [];
    for (const row of rows) {
      const fields = String(row.flds || '').split('\x1f');
      const front = fields[0] ?? '', back = fields[1] ?? '';
      const card = normalize_card(front, back, String(row.tags || '').trim(), defaultTag);
      if (!card) continue;
      const copies = Math.min(tagsByNote.get(String(row.id)) || 1, 4);
      cards.push(card);
      void copies;
      if (name && !card.tag.includes(name)) card.tag = `${card.tag} ${name}`.trim().slice(0, 200);
    }
    if (!cards.length) throw new AnkiError('Anki package has no importable cards');
    return cards;
  } finally { db.close(); }
};

export const import_apkg = async (buffer: Buffer | Uint8Array, defaultTag = 'Anki'): Promise<anki_document> => {
  if (buffer.length > MAX_APKG_BYTES) throw new AnkiError('Anki package is too large');
  const { default: JSZip } = await import('jszip');
  let zip;
  try { zip = await JSZip.loadAsync(buffer); } catch { throw new AnkiError('invalid Anki package'); }
  const candidates = ['collection.anki21', 'collection.anki2', 'collection.anki21b'];
  const entry = candidates.map(name => zip.file(name)).find(Boolean);
  if (!entry) throw new AnkiError('unsupported Anki package: no collection database found');
  let data = await entry.async('nodebuffer');
  if (entry.name === 'collection.anki21b' || (data.length > 4 && data[0] === 0x28 && data[1] === 0xb5 && data[2] === 0x2f && data[3] === 0xfd)) {
    try { data = Buffer.from(zstdDecompressSync(data)); }
    catch { throw new AnkiError('unsupported compressed Anki collection'); }
  }
  const temp = temp_sqlite('collection.anki2');
  try {
    writeFileSync(temp.file, data, { mode: 0o600 });
    const cards = read_notes_from_db(temp.file, null, defaultTag);
    return { deckName: 'Anki import', cards, format: 'apkg' };
  } finally { temp.cleanup(); }
};

export const export_anki_text = (cards: anki_card[], deckName = 'PageLM'): string => {
  const rows = cards.map(card => {
    const front = card.question.replace(/\t/g, ' ').replace(/\r?\n/g, '<br>');
    const back = card.answer.replace(/\t/g, ' ').replace(/\r?\n/g, '<br>');
    const tag = card.tag.replace(/\s+/g, '_');
    return `${front}\t${back}\t${tag}`;
  });
  return [`#separator:tab`, `#html:true`, `#notetype:Basic`, `#deck:${deckName}`, `#columns:front\tback\ttags`, ...rows].join('\n');
};

export const export_json_deck = (cards: anki_card[], deckName = 'PageLM') => ({
  version: 1,
  deck: { name: deckName, exportedAt: new Date().toISOString() },
  cards: cards.map(card => ({ ...card }))
});

const build_collection_db = (file: string, cards: anki_card[], deckName: string) => {
  const db = new DatabaseSync(file);
  try {
    db.exec(`
      create table col (id integer primary key, crt integer not null, mod integer not null, scm integer not null, ver integer not null, dty integer not null, usn integer not null, ls integer not null, conf text not null, models text not null, decks text not null, dconf text not null, tags text not null);
      create table notes (id integer primary key, guid text not null, mid integer not null, mod integer not null, usn integer not null, tags text not null, flds text not null, sfld text not null, csum integer not null, flags integer not null, data text not null);
      create table cards (id integer primary key, nid integer not null, did integer not null, ord integer not null, mod integer not null, usn integer not null, type integer not null, queue integer not null, due integer not null, ivl integer not null, factor integer not null, reps integer not null, lapses integer not null, left integer not null, odue integer not null, odid integer not null, flags integer not null, data text not null);
      create table revlog (id integer primary key, cid integer not null, usn integer not null, ease integer not null, ivl integer not null, lastIvl integer not null, factor integer not null, time integer not null, type integer not null);
      create table graves (usn integer not null, oid integer not null, type integer not null);
      create index ix_notes_usn on notes (usn);
      create index ix_cards_usn on cards (usn);
      create index ix_cards_nid on cards (nid);
    `);
    const now = Math.floor(Date.now() / 1000);
    const basic_model = {
      id: 1001, name: 'Basic', type: 0, mod: now, usn: -1, sortf: 0, did: 1, tmpls: [{ name: 'Card 1', ord: 0, qfmt: '{{Front}}', afmt: '{{FrontSide}}<hr id=answer>{{Back}}', bqfmt: '', bafmt: '', did: null, bfont: '', bsize: 0 }],
      flds: [{ name: 'Front', ord: 0, sticky: false, rtl: false, font: 'Arial', size: 20, media: [] }, { name: 'Back', ord: 1, sticky: false, rtl: false, font: 'Arial', size: 20, media: [] }],
      css: '.card { font-family: arial; font-size: 20px; text-align: center; color: black; background-color: white; }', latexPre: '', latexPost: '', tags: [], vers: []
    };
    const cloze_model = {
      ...basic_model, id: 1002, name: 'Cloze', type: 1,
      tmpls: [{ ...basic_model.tmpls[0], name: 'Cloze', qfmt: '{{cloze:Text}}', afmt: '{{cloze:Text}}<br>{{Back Extra}}' }],
      flds: [{ name: 'Text', ord: 0, sticky: false, rtl: false, font: 'Arial', size: 20, media: [] }, { name: 'Back Extra', ord: 1, sticky: false, rtl: false, font: 'Arial', size: 20, media: [] }]
    };
    const decks = { '1': { id: 1, name: deckName.slice(0, 100) || 'PageLM', mod: now, usn: -1, lrnToday: [0, 0], revToday: [0, 0], newToday: [0, 0], timeToday: [0, 0], collapsed: false, browserCollapsed: false, desc: '', dyn: 0, conf: 1, extendNew: 10, extendRev: 50 } };
    const models = { '1001': basic_model, '1002': cloze_model };
    db.prepare('insert into col (id, crt, mod, scm, ver, dty, usn, ls, conf, models, decks, dconf, tags) values (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)')
      .run(1, now, now * 1000, now * 1000, 11, 0, 0, 0, JSON.stringify({ activeDecks: [1], curDeck: 1, newSpread: 0, collapseTime: 1200, timeLim: 0, estTimes: true, dueCounts: true, curModel: 1001, nextPos: 1 }), JSON.stringify(models), JSON.stringify(decks), JSON.stringify({ '1': { id: 1, name: 'Default', replayq: true, lapse: { leechFails: 8, minInt: 1, mult: 0, delay: 0, leechAction: 0 }, rev: { perDay: 200, ease4: 1.3, fuzz: 0.05, ivlFct: 1, maxIvl: 36500, hardFactor: 1.2, bury: false }, new: { perDay: 20, delays: [1, 10], initialFactor: 2500, order: 1, bury: false, ints: [1, 4, 7] }, timer: 0, maxTaken: 60, autoplay: true, mod: 0, usn: -1 } }), '{}');
    const insertNote = db.prepare('insert into notes (id, guid, mid, mod, usn, tags, flds, sfld, csum, flags, data) values (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)');
    const insertCard = db.prepare('insert into cards (id, nid, did, ord, mod, usn, type, queue, due, ivl, factor, reps, lapses, left, odue, odid, flags, data) values (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)');
    const base_id = Date.now() * 1000;
    cards.forEach((card, index) => {
      const id = base_id + index;
      const cloze = card.type === 'cloze';
      const flds = `${card.question}\x1f${card.answer}`;
      const tags = ` ${card.tag.replace(/\s+/g, '_')} `;
      insertNote.run(id, `pagelm${index}${randomUUID().slice(0, 8)}`, cloze ? 1002 : 1001, now, -1, tags, flds, card.question.slice(0, 200), 0, 0, '');
      insertCard.run(id + 1, id, 1, 0, now, -1, 0, 0, index + 1, 0, 0, 0, 0, 0, 0, 0, 0, '');
    });
  } finally { db.close(); }
};

export const export_apkg = async (cards: anki_card[], deckName = 'PageLM'): Promise<Uint8Array> => {
  const { default: JSZip } = await import('jszip');
  const temp = temp_sqlite('collection.anki2');
  try {
    build_collection_db(temp.file, cards, deckName);
    const collection = readFileSync(temp.file);
    const zip = new JSZip();
    zip.file('collection.anki2', collection);
    zip.file('media', '{}');
    return await zip.generateAsync({ type: 'uint8array', compression: 'DEFLATE', compressionOptions: { level: 6 } });
  } finally { temp.cleanup(); }
};

export const anki_export_csv = (cards: anki_card[]): string => {
  const quote = (text: string) => /[",\r\n]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text;
  return ['Question,Answer,Tag', ...cards.map(card => [card.question, card.answer, card.tag].map(quote).join(','))].join('\n');
};
