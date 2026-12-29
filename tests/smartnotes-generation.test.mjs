import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { mkdtemp, rm, symlink } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, test } from 'node:test';
import { setTimeout as delay } from 'node:timers/promises';
import { PDFParse } from 'pdf-parse';
import { owner_key } from '../dist/modules/db/sqlite.js';
import { planner_db } from '../dist/modules/planner/index.js';
import { realtime_jobs } from '../dist/modules/realtime/jobs.js';
import * as schema from '../dist/modules/study/notes_schema.js';
import { get_notes, start_notes } from '../dist/modules/study/smartnotes.js';
import { usage_summary } from '../dist/providers/llm/usage.js';
import { bookOutline, bookChapter } from './fixtures/smartnotes-book.mjs';
import { water_cycle } from './fixtures/smartnotes-water-cycle.mjs';

const root = process.cwd();
const env = process.env;
const token = 'smartnotes-fixture-owner';
const topic = 'The water cycle';
const definition = 'Water continuously moves between land, oceans and the atmosphere through changes in state.';
const brief = {
  ...water_cycle, summary: definition,
  sections: [{ heading: 'Definition', blocks: [{ type: 'paragraph', text: definition }] }],
  keyTerms: [], questions: []
};
const compact = { length: 'compact', detail: 'overview' };
const compact_notes = {
  ...water_cycle,
  sections: water_cycle.sections.slice(0, 4).map((section, index) => index === 2
    ? { ...section, heading: 'Soil absorption and downstream runoff', kind: 'connection', blocks: [
      { type: 'paragraph', text: section.blocks[0].html.replace(/<\/?p>/g, '') },
      section.blocks[1]
    ] }
    : section)
};
const models = ['gpt-fixture-a', 'gpt-fixture-b', 'gpt-fixture-c', 'gpt-fixture-d', 'gpt-fixture-e'];
let dir, jobs;

before(async () => {
  dir = await mkdtemp(join(tmpdir(), 'pagelm-notes-generation-'));
  await symlink(join(root, 'public'), join(dir, 'public'), 'junction');
  await symlink(join(root, 'dist'), join(dir, 'dist'), 'junction');
  process.chdir(dir);
  process.env = {
    LLM_PROVIDER: 'openai', OPENAI_API_KEY: 'fixture-only', OPENAI_BASE_URL: 'https://notes.example.invalid/v1',
    OPENAI_MODEL: models[0], WEB_RESEARCH: 'off', PAGELM_CHROME_PATH: join(dir, 'no-browser'),
    OLLAMA_MODEL: 'fixture-embedding', LITELLM_MODEL: 'fixture-embedding', RAPID_MLX_MODEL: 'fixture-embedding'
  };
  jobs = realtime_jobs();
});

after(async () => {
  jobs?.close();
  process.env = env;
  process.chdir(root);
  if (dir) await rm(dir, { recursive: true, force: true });
});

const generate = async (t, input, replies, { available = models } = {}) => {
  const calls = [], unexpected = [];
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    const { hostname, pathname } = new URL(url);
    if (hostname === 'localhost' && ['/api/tags', '/model/info', '/v1/models'].includes(pathname)) {
      return Response.json({ data: [], models: [] });
    }
    if (hostname === 'notes.example.invalid' && pathname === '/v1/models') {
      return Response.json({ data: available.map(id => ({ id })) });
    }
    if (hostname !== 'notes.example.invalid' || pathname !== '/v1/chat/completions') {
      unexpected.push(`${hostname}${pathname}`);
      return new Response(null, { status: 404 });
    }
    const call = JSON.parse(options.body);
    const reply = typeof replies === 'function' ? replies(call) : replies[Math.min(calls.length, replies.length - 1)];
    calls.push(call);
    return Response.json({
      choices: [{ message: { content: JSON.stringify(reply) } }],
      usage: { prompt_tokens: 60, completion_tokens: 40, total_tokens: 100 }
    });
  });
  const id = start_notes(token, { ...input, illustrations: false });
  assert.ok(id);
  for (let i = 0; i < 500; i++) {
    const job = jobs.get(token, 'smartnotes', id);
    if (job && !job.active) {
      assert.deepEqual(unexpected, []);
      return { events: job.events, calls, pdf: get_notes(token, id) };
    }
    await delay(10);
  }
  assert.fail('SmartNotes fixture job did not finish');
};

const pdf_text = async pdf => {
  assert.ok(pdf);
  const parser = new PDFParse({ data: pdf, isEvalSupported: false, useSystemFonts: false });
  try { return (await parser.getText()).text; }
  finally { await parser.destroy(); }
};

test('a valid but thin topic response falls back to a substantive guide on a different model', async t => {
  const { events, calls, pdf } = await generate(t, { topic }, [brief, water_cycle]);
  assert.equal(calls.length, 2);
  assert.notEqual(calls[0].model, calls[1].model);
  for (const call of calls) {
    const system = call.messages.find(message => message.role === 'system').content;
    assert.ok(/at least 450 words/i.test(system), 'the topic prompt should specify the content floor');
    assert.ok(/worked example/i.test(system), 'the topic prompt should ask for a worked example');
    assert.equal(call.messages.at(-1).content, topic);
    assert.equal(call.response_format.json_schema.schema.properties.sections.type, 'array');
  }
  assert.equal(events.find(event => event.type === 'file')?.model, calls[1].model);
  const text = await pdf_text(pdf);
  assert.match(text, /paved lot and a level garden/);
  assert.match(text, /This contribution helps\s+maintain baseflow/);
});

test('front matter, sources, placeholders, invisible markup and repeated prose cannot pass the topic floor', async t => {
  const exposition = water_cycle.sections[0].blocks[0].text;
  const repeated = heading => ({ heading, blocks: [{ type: 'paragraph', text: exposition }] });
  const padded = {
    ...water_cycle,
    summary: exposition.repeat(4),
    sections: [
      ...brief.sections, repeated('Another explanation'), repeated('More explanation'), repeated('Same explanation again'),
      { heading: 'Table of contents', blocks: [{ type: 'paragraph', text: exposition.repeat(4) }] },
      { heading: 'Sources consulted', blocks: [{ type: 'paragraph', text: exposition.repeat(4) }] },
      { heading: 'Decorative material', blocks: [
        { type: 'image', imageId: 'missing', caption: exposition.slice(0, 475) },
        { type: 'html', html: `<style>${exposition.repeat(5)}</style><p>Small caption.</p>` },
        { type: 'component', name: 'callout', props: { title: 'A title', text: 'Short', unused: exposition.repeat(6) } },
        { type: 'component', name: 'not-a-real-component', props: { text: exposition.repeat(5) } }
      ] }
    ]
  };
  const { events, calls, pdf } = await generate(t, { topic }, [padded]);
  assert.equal(calls.length, 4);
  assert.equal(new Set(calls.map(call => call.model)).size, 4);
  assert.match(events.find(event => event.type === 'error')?.error, /study guide was too brief/i);
  assert.equal(pdf, null);
});

test('four distinct but underdeveloped topic sections do not meet the body word floor', async t => {
  const partial = {
    ...water_cycle, sections: water_cycle.sections.slice(0, 4).map(({ heading, blocks: [block] }) => ({
      heading,
      blocks: [{ type: 'paragraph', text: (block.text ?? block.html ?? block.explanation).replace(/<[^>]+>/g, '').split(' ').slice(0, 65).join(' ') }]
    }))
  };
  const { events, calls, pdf } = await generate(t, { topic }, [partial, water_cycle]);
  assert.equal(calls.length, 2);
  assert.equal(events.find(event => event.type === 'file')?.model, calls[1].model);
  assert.ok(pdf);
});

test('repeating the same sentences inside sections does not make a guide substantive', async t => {
  const sections = water_cycle.sections.slice(0, 4).map(({ heading, blocks: [block] }) => {
    const sentences = (block.text ?? block.html ?? block.explanation).replace(/<[^>]+>/g, '').split('. ');
    const excerpt = `${sentences.slice(0, 2).join('. ').replace(/\.$/, '')}.`;
    return { heading, blocks: [{ type: 'paragraph', text: `${excerpt} `.repeat(5).trim() }] };
  });
  const { calls } = await generate(t, { topic }, [{ ...water_cycle, sections }, water_cycle]);
  assert.equal(calls.length, 2);
});

test('a deliberately short guide stays valid for pasted notes even when a topic is also supplied', async t => {
  const { calls, pdf } = await generate(t, { topic, notes: definition }, [brief]);
  assert.equal(calls.length, 1);
  assert.equal(calls[0].messages.at(-1).content, definition);
  assert.ok(/source of truth/i.test(calls[0].messages[0].content));
  assert.ok(!/at least 450 words/i.test(calls[0].messages[0].content));
  assert.match(await pdf_text(pdf), /Water continuously moves between land/);
});

test('an attached short source can still use the legacy response schema', async t => {
  const task = randomUUID(), file = randomUUID();
  const db = planner_db();
  try {
    db.prepare('insert into tasks values (?, ?, ?, ?)').run(task, owner_key(token), '',
      JSON.stringify({ files: [{ id: file, mimeType: 'text/plain' }] }));
    db.prepare('insert into task_files values (?, ?, ?)').run(file, task, Buffer.from(definition));
  } finally { db.close(); }
  const legacy = { title: 'Short source', notes: definition, summary: '', questions: [], answers: [] };
  const { calls, pdf } = await generate(t, { filePath: `/tasks/${task}/files/${file}` }, [legacy]);
  assert.equal(calls.length, 1);
  assert.equal(calls[0].messages.at(-1).content, definition);
  assert.ok(/source of truth/i.test(calls[0].messages[0].content));
  assert.match(await pdf_text(pdf), /Water continuously moves between land/);
});

test('a guide is optional, but when supplied both size and depth are required and strict', () => {
  assert.equal(schema.notes_input.safeParse({ topic }).success, true);
  for (const length of ['compact', 'standard', 'extended']) {
    for (const detail of ['overview', 'explained', 'in-depth']) {
      const guide = { length, detail };
      assert.deepEqual(schema.notes_input.safeParse({ topic, guide }).data?.guide, guide);
    }
  }
  for (const guide of [null, {}, { length: 'compact' }, { detail: 'overview' }, { ...compact, extra: true },
    { ...compact, length: 'short' }, { ...compact, detail: 'deep' }, 'compact']) {
    assert.equal(schema.notes_input.safeParse({ topic, guide }).success, false, JSON.stringify(guide));
  }
  assert.equal(schema.parse_notes(JSON.stringify(compact_notes))?.sections[2].kind, 'connection');
  assert.equal(schema.parse_notes(JSON.stringify({ ...compact_notes, sections: [
    { ...compact_notes.sections[2], kind: 'appendix' }
  ] })), null);
});

const passage = (words, index) => {
  const subject = ['Creek', 'Watershed', 'Garden', 'Stream', 'River', 'Hillside', 'Slope', 'Valley', 'Forest', 'Marsh', 'Field'][index];
  return Array.from({ length: Math.ceil(words / 10) }, (_, step) => {
    const sentence = `${subject}${String.fromCharCode(97 + step % 26).repeat(Math.floor(step / 26) + 1)} stores moisture because soil depth affects how precipitation drains`;
    return `${sentence.split(' ').slice(0, Math.min(10, words - step * 10)).join(' ')}.`;
  }).join(' ');
};
const guide_draft = (words, count) => ({
  ...brief,
  sections: Array.from({ length: count }, (_, index) => ({
    heading: index ? `Paths through landscape ${index}` : 'Soil storage and stream flow',
    ...(index ? {} : { kind: 'connection' }),
    blocks: [{ type: 'paragraph', text: passage(Math.floor(words / count) + (index < words % count ? 1 : 0), index) }]
  }))
});

test('each size enforces inclusive teaching body word and section ranges', () => {
  for (const [length, min, max, minSections, maxSections, perSection] of [
    ['compact', 350, 600, 3, 4, 55], ['standard', 800, 1250, 5, 7, 80], ['extended', 1600, 2400, 7, 10, 110]
  ]) {
    const guide = { ...compact, length };
    const issues = (words, sections) => schema.notes_guide_issues(guide_draft(words, sections), guide).join(' ');
    assert.equal(issues(min, minSections), '', length);
    assert.equal(issues(max, maxSections), '', length);
    assert.match(issues(min - 1, minSections), new RegExp(`\\b${min - 1}\\b.*\\b${min}\\b`));
    assert.match(issues(max + 1, maxSections), new RegExp(`\\b${max + 1}\\b.*\\b${max}\\b`));
    assert.match(issues(max, minSections - 1), /teaching sections/);
    if (maxSections < 10) assert.match(issues(max, maxSections + 1), /teaching sections/);
    const draft = guide_draft(max - perSection, maxSections - 1);
    draft.sections.push({ ...brief.sections[0], blocks: [{ type: 'paragraph', text: passage(perSection, maxSections - 1) }] });
    assert.deepEqual(schema.notes_guide_issues(draft, guide), []);
    draft.sections.at(-1).blocks[0].text = passage(perSection - 1, maxSections - 1);
    assert.match(schema.notes_guide_issues(draft, guide).join(' '), new RegExp(`${perSection - 1} distinct teaching words; needs at least ${perSection}`));
  }
});

test('distinct teaching prose sets the floor but repeated teaching prose counts toward the ceiling', () => {
  const drafted = guide_draft(350, 3);
  const sections = drafted.sections.map((section, index) => ({
    ...section, blocks: [{ type: 'paragraph', text: passage(65, index) },
      { type: 'paragraph', text: passage(65, index) }]
  }));
  sections.push({ heading: 'References and further reading', blocks: [{ type: 'paragraph', text: passage(100, 3) }] });
  const padded = { ...drafted, summary: passage(200, 4), sections };
  assert.match(schema.notes_guide_issues(padded, compact).join(' '), /\b195\b.*\b350\b/);
  const long = { ...drafted, sections: drafted.sections.map(section => ({
    ...section, blocks: [...section.blocks, ...section.blocks]
  })) };
  assert.match(schema.notes_guide_issues(long, compact).join(' '), /\b700\b.*\b600\b/);
});

test('renderer-clipped rich content is supplemental, not a substitute for the printable teaching minimum', () => {
  const draft = guide_draft(300, 3);
  const rich = { type: 'html', html: `<p>${passage(110, 5)}</p>` };
  draft.sections[0].blocks.push(rich);
  assert.match(schema.notes_guide_issues(draft, compact).join(' '), /300 distinct teaching words; needs at least 350/);
  draft.sections[0].blocks.push(rich, rich);
  assert.match(schema.notes_guide_issues(draft, compact).join(' '), /630 total teaching words; needs at most 600/);
});

test('thin or generic connection sections and extra thin teaching sections fail', () => {
  const draft = guide_draft(400, 3);
  const withConnection = (section) => ({ ...draft, sections: [section, ...draft.sections.slice(1)] });
  const connection = draft.sections[0];
  const list = { ...connection, blocks: [{ type: 'list', title: '', items: [passage(120, 4)] }] };
  assert.match(schema.notes_guide_issues(withConnection(list), compact).join(' '), /connection.*prose/i);
  const generic = { ...connection, heading: 'Connections to related topics' };
  assert.match(schema.notes_guide_issues(withConnection(generic), compact).join(' '), /connection.*title/i);
  const short = { ...connection, blocks: [{ type: 'paragraph', text: 'Storms influence soils.' }] };
  assert.match(schema.notes_guide_issues(withConnection(short), compact).join(' '), /connection.*prose/i);
  const extra = { ...draft, sections: [...draft.sections, ...brief.sections] };
  assert.match(schema.notes_guide_issues(extra, compact).join(' '), /section 4.*\b55\b/i);
});

test('depth counts developed examples and connections separately and requires a substantive caution only for in-depth', () => {
  assert.deepEqual(schema.notes_guide_issues(compact_notes, { ...compact, detail: 'explained' }), []);
  const draft = structuredClone(compact_notes);
  draft.sections[0].kind = 'connection';
  draft.sections[0].blocks.pop();
  const extra = {
    type: 'example', question: 'How could a wetland change the flow after a storm?',
    explanation: 'When runoff reaches a wetland, it can spread out over a wide area and temporarily collect. Because the water then leaves more slowly, downstream gauges may register a smaller peak that lasts longer.'
  };
  draft.sections[0].blocks.push(extra);
  assert.match(schema.notes_guide_issues(draft, compact).join(' '), /2 .*example.*0–1.*2 .*connection.*1/i);
  assert.deepEqual(schema.notes_guide_issues(draft, { ...compact, detail: 'explained' }), []);
  const issue = () => schema.notes_guide_issues(draft, { ...compact, detail: 'in-depth' }).join(' ');
  assert.match(issue(), /caution/i);
  draft.sections[1].blocks.push({ type: 'callout', tone: 'caution', label: 'Watch out', text: 'Results may vary.' });
  assert.match(issue(), /caution/i);
  draft.sections[1].blocks.at(-1).text = 'Do not assume water that enters a garden will eventually reach an aquifer. Plant roots can take up moisture before it drains far enough, so infiltration alone does not measure groundwater recharge.';
  assert.equal(issue(), '');
  draft.sections[1].kind = draft.sections[3].kind = 'connection';
  assert.match(issue(), /4 developed connection sections; needs 2–3/);
  delete draft.sections[1].kind;
  delete draft.sections[3].kind;
  draft.sections[0].blocks.at(-1).explanation = 'That changes the result.';
  assert.match(issue(), /example.*explanation/i);
});

test('a one-model route revises a guided source with numeric feedback and saves the connection in the PDF', async t => {
  const originalKey = process.env.OPENAI_API_KEY;
  const beforeUsage = usage_summary().totals;
  process.env.OPENAI_API_KEY = 'fixture-only-single-model';
  const guided_notes = structuredClone(compact_notes);
  guided_notes.sections[2].heading = `Context: ${guided_notes.sections[2].heading}`;
  const { events, calls, pdf } = await generate(t, { topic, notes: definition, guide: compact },
    [{ ...brief, summary: 'UNRETAINED DRAFT SENTINEL' }, guided_notes], { available: models.slice(0, 1) })
    .finally(() => { process.env.OPENAI_API_KEY = originalKey; });
  assert.deepEqual(calls.map(call => call.model), [models[0], models[0]]);
  const [first, revision] = calls.map(call => call.messages[0].content);
  assert.match(first, /compact.*overview/is);
  assert.match(first, /source of truth/i);
  assert.match(first, /second-order/i);
  assert.match(first, /external context/i);
  assert.match(first, /do not invent citations/i);
  assert.doesNotMatch(first, /keep short sources short|at least 450 words/i);
  assert.deepEqual(calls[0].response_format.json_schema.schema.properties.sections.items.properties.kind.enum, ['connection']);
  const feedback = revision.split('The previous draft')[1];
  assert.match(feedback, /13 .*words.*350/i);
  assert.match(feedback, /1 teaching sections.*3–4/i);
  assert.doesNotMatch(revision, /UNRETAINED DRAFT SENTINEL/);
  assert.ok(calls.every(call => call.messages.at(-1).content === definition));
  assert.equal(events.find(event => event.type === 'file')?.model, models[0]);
  const text = await pdf_text(pdf);
  assert.match(text, /Context: Soil absorption and downstream runoff/);
  assert.match(text, /Runoff takes a\s+different route/);
  assert.match(text, /paved lot and a level garden/);
  assert.doesNotMatch(text, /UNRETAINED DRAFT SENTINEL/);
  const afterUsage = usage_summary().totals;
  assert.equal(afterUsage.requests - beforeUsage.requests, 2);
  assert.equal(afterUsage.total_tokens - beforeUsage.total_tokens, 200);
});

test('the retained native PDF keeps oversized callouts, table cells and examples readable', async t => {
  const draft = structuredClone(compact_notes);
  const blank = '\n'.repeat(65);
  draft.sections[0].blocks[1].text += `${blank}Soil can channel stored moisture downslope.`;
  draft.sections[2].blocks.push({
    type: 'table', columns: ['Surface', 'Consequence'],
    rows: [[`Packed soil${blank}Unsaturated soil`, 'Water may collect near the surface.']]
  });
  draft.sections[3].blocks[0].explanation += `${blank}Results depend on drainage connections.`;
  const { calls, pdf } = await generate(t, { topic, guide: compact }, [draft]);
  assert.equal(calls.length, 1);
  const text = await pdf_text(pdf);
  assert.match(text, /Soil can channel stored moisture downslope/);
  assert.match(text, /Unsaturated soil/);
  assert.match(text, /Results depend on drainage connections/);
});

test('only the first parseable mismatch gets a revision; later attempts use different models', async t => {
  const { events, calls, pdf } = await generate(t, { topic, guide: compact }, [null, brief, brief, compact_notes]);
  assert.equal(calls.length, 4);
  assert.notEqual(calls[0].model, calls[1].model);
  assert.equal(calls[1].model, calls[2].model);
  assert.notEqual(calls[2].model, calls[3].model);
  assert.doesNotMatch(calls[1].messages[0].content, /previous draft/i);
  assert.match(calls[2].messages[0].content, /previous draft/i);
  assert.doesNotMatch(calls[3].messages[0].content, /previous draft/i);
  assert.equal(events.find(event => event.type === 'file')?.model, calls[3].model);
  assert.ok(pdf);
});

test('exhausted guided generation fails honestly without persisting an unmatched PDF', async t => {
  const { events, calls, pdf } = await generate(t, { notes: definition, guide: compact }, [brief]);
  assert.equal(calls.length, 5);
  assert.equal(new Set(calls.map(call => call.model)).size, 4);
  assert.equal(calls.filter(call => /previous draft/i.test(call.messages[0].content)).length, 1);
  assert.match(events.find(event => event.type === 'error')?.error, /matching.*compact.*overview/i);
  assert.equal(pdf, null);
});

const chapter_reply = (outline, failed_chapter = 0) => call => {
  const properties = call.response_format.json_schema.schema.properties;
  if (properties.chapters) return outline;
  const { chapter } = JSON.parse(call.messages.at(-1).content);
  return chapter.number === failed_chapter ? { blocks: [] }
    : bookChapter(outline.chapters[chapter.number - 1], chapter.number);
};

test('an in-depth job saves a book with all planned chapters and reports the measured PDF count', async t => {
  const guide = { length: 'extended', detail: 'in-depth' };
  const outline = bookOutline(13);
  const { events, calls, pdf } = await generate(t, { topic, guide, style: 'editorial-classic' }, chapter_reply(outline));
  assert.equal(calls.length, 14);
  assert.ok(events.some(event => event.type === 'phase' && event.value === 'outline'));
  const chapters = events.filter(event => event.type === 'phase' && event.value === 'chapters');
  assert.deepEqual(chapters.map(event => event.completed), Array.from({ length: 14 }, (_, index) => index));
  assert.ok(chapters.every(event => event.total === 13));
  const file = events.find(event => event.type === 'file');
  assert.ok(file, JSON.stringify(events));
  assert.ok(file.pages >= 20);
  const parser = new PDFParse({ data: pdf, isEvalSupported: false, useSystemFonts: false });
  try {
    const { total, pages } = await parser.getText();
    assert.equal(file.pages, total);
    assert.ok(pages.some(page => /\bCHAPTER 13\b/.test(page.text)));
    assert.ok(pages.some(page => /Water storage/.test(page.text) && /Water release/.test(page.text)));
    assert.ok(pages.some(page => /Use these links to trace lakes and travel time through the watershed/i.test(page.text.replace(/\s+/g, ' '))));
  } finally { await parser.destroy(); }
});

test('an exhausted in-depth chapter reports an error without publishing a partial guide', async t => {
  const guide = { length: 'compact', detail: 'in-depth' };
  const { events, pdf } = await generate(t, { topic, guide }, chapter_reply(bookOutline(10), 2));
  assert.ok(events.some(event => event.value === 'chapters'));
  assert.match(events.find(event => event.type === 'error')?.error, /in-depth guide.*no pdf was saved/i);
  assert.ok(!events.some(event => event.type === 'file' || event.type === 'done'));
  assert.equal(pdf, null);
});
