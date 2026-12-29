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
import { get_notes, start_notes } from '../dist/modules/study/smartnotes.js';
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
const models = ['gpt-fixture-a', 'gpt-fixture-b', 'gpt-fixture-c', 'gpt-fixture-d', 'gpt-fixture-e'];
let dir, jobs;

before(async () => {
  dir = await mkdtemp(join(tmpdir(), 'pagelm-notes-generation-'));
  await symlink(join(root, 'public'), join(dir, 'public'), 'junction');
  await symlink(join(root, 'dist'), join(dir, 'dist'), 'junction');
  process.chdir(dir);
  process.env = {
    LLM_PROVIDER: 'openai', OPENAI_API_KEY: 'fixture-only', OPENAI_BASE_URL: 'https://notes.example.invalid/v1',
    OPENAI_MODEL: models[0], WEB_RESEARCH: 'off', PAGELM_CHROME_PATH: join(dir, 'no-browser')
  };
  jobs = realtime_jobs();
});

after(async () => {
  jobs?.close();
  process.env = env;
  process.chdir(root);
  if (dir) await rm(dir, { recursive: true, force: true });
});

const generate = async (t, input, replies) => {
  const calls = [], unexpected = [];
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    const { hostname, pathname } = new URL(url);
    if (hostname === 'localhost' && ['/api/tags', '/model/info', '/v1/models'].includes(pathname)) {
      return Response.json({ data: [], models: [] });
    }
    if (hostname === 'notes.example.invalid' && pathname === '/v1/models') {
      return Response.json({ data: models.map(id => ({ id })) });
    }
    if (hostname !== 'notes.example.invalid' || pathname !== '/v1/chat/completions') {
      unexpected.push(`${hostname}${pathname}`);
      return new Response(null, { status: 404 });
    }
    const reply = replies[Math.min(calls.length, replies.length - 1)];
    calls.push(JSON.parse(options.body));
    return Response.json({ choices: [{ message: { content: JSON.stringify(reply) } }] });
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
