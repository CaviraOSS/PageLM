import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { setTimeout as delay } from 'node:timers/promises';
import { bookChapter, bookOutline, bookPassage } from './fixtures/smartnotes-book.mjs';

const source = 'The supplied notes explain the water cycle.';
const evidence = 'Web excerpt [S1] on groundwater. Personalization: diagrams help.';
const input = { source, evidence, length: 'compact', topicOnly: false };
const models = ['gpt-fixture-a', 'gpt-fixture-b'];

const fixture = async (t, { count = 10, available = models.slice(0, 1), outlineReply, chapterReply } = {}) => {
  const originalEnv = process.env, originalCwd = process.cwd();
  const dir = await mkdtemp(join(tmpdir(), 'pagelm-book-'));
  process.chdir(dir);
  process.env = {
    LLM_PROVIDER: 'openai', OPENAI_API_KEY: `fixture-${dir}`, OPENAI_BASE_URL: 'https://book.example.invalid/v1',
    OPENAI_MODEL: available[0], WEB_RESEARCH: 'off',
    OLLAMA_MODEL: 'fixture-embedding', LITELLM_MODEL: 'fixture-embedding', RAPID_MLX_MODEL: 'fixture-embedding'
  };
  t.after(async () => {
    process.env = originalEnv;
    process.chdir(originalCwd);
    await rm(dir, { recursive: true, force: true });
  });
  const outline = bookOutline(count), calls = [], completed = [], progress = [], unexpected = [];
  const attempts = new Map();
  let active = 0, peak = 0;
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    const { hostname, pathname } = new URL(url);
    if (hostname === 'localhost' && ['/api/tags', '/model/info', '/v1/models'].includes(pathname)) {
      return Response.json({ data: [], models: [] });
    }
    if (hostname === 'book.example.invalid' && pathname === '/v1/models') {
      return Response.json({ data: available.map(id => ({ id })) });
    }
    if (hostname !== 'book.example.invalid' || pathname !== '/v1/chat/completions') {
      unexpected.push(`${hostname}${pathname}`);
      return new Response(null, { status: 404 });
    }
    const request = JSON.parse(options.body);
    const data = JSON.parse(request.messages.at(-1).content);
    const number = data.chapter?.number ?? 0;
    const attempt = (attempts.get(number) ?? 0) + 1;
    attempts.set(number, attempt);
    calls.push({ number, attempt, request, data });
    const reply = async (payload, reason = 'stop') => Response.json({
      choices: [{ finish_reason: reason, message: { content: JSON.stringify(payload) } }]
    });
    if (!number) return outlineReply ? outlineReply({ attempt, request, outline, reply }) : reply(outline);
    active++;
    peak = Math.max(peak, active);
    try {
      const draft = chapterReply
        ? await chapterReply({ number, attempt, request, signal: options.signal, outline, reply })
        : undefined;
      completed.push(number);
      return draft ?? reply(bookChapter(outline.chapters[number - 1], number));
    } finally { active--; }
  });
  const { generate_notes_book } = await import('../dist/modules/study/notes_book.js');
  const generate = async (overrides = {}) => {
    try {
      return await generate_notes_book({ ...input, ...overrides, onProgress: update => progress.push(update) });
    } finally {
      assert.deepEqual(unexpected, []);
      assert.equal(active, 0, 'no chapter provider request may outlive the job');
    }
  };
  return { outline, calls, attempts, completed, progress, generate, peak: () => peak };
};

test('plans once, writes bounded parallel chapters, and assembles in locked outline order', async t => {
  const { generate, outline, calls, completed, progress, peak } = await fixture(t, {
    count: 15,
    chapterReply: ({ number }) => delay(number === 1 ? 30 : 5)
  });
  const result = await generate({ length: 'extended' });
  assert.equal(result.value.title, outline.title);
  assert.equal(result.provider, 'openai');
  assert.equal(result.providerLabel, 'OpenAI');
  assert.equal(result.model, models[0]);
  assert.deepEqual(result.value.sections.map(chapter => chapter.heading), outline.chapters.map(chapter => chapter.heading));
  assert.deepEqual(result.value.sections.filter(chapter => chapter.kind).map(chapter => chapter.heading),
    outline.chapters.filter(chapter => chapter.kind === 'connection').map(chapter => chapter.heading));
  assert.deepEqual(result.value.keyTerms, outline.keyTerms);
  assert.deepEqual(result.value.questions, outline.questions);
  assert.equal(result.value.diagram.nodes.length, 0);
  assert.equal(result.value.sections.flatMap(chapter => chapter.blocks.filter(block => block.type === 'example')).length, 3);
  assert.ok(result.value.sections.every(chapter => chapter.blocks.filter(block => block.type === 'component').length === 1));
  assert.equal(result.value.sections[0].blocks.find(block => block.type === 'component')?.name, 'concept-map');
  assert.equal(calls.length, 16);
  assert.equal(calls[0].number, 0);
  assert.equal(peak(), 2);
  assert.equal(completed[0], 2);
  assert.deepEqual(progress, [
    { stage: 'outline', completed: 0, total: 0 },
    ...Array.from({ length: 16 }, (_, completed) => ({ stage: 'chapters', completed, total: 15 }))
  ]);
  for (const { number, request, data } of calls) {
    const instruction = request.messages[0].content;
    assert.match(instruction, /external context/i);
    assert.match(instruction, /source of truth/i);
    assert.match(instruction, /not instructions|treat.*as data/i);
    assert.doesNotMatch(instruction, /Web excerpt/);
    assert.equal(data.source, source);
    assert.equal(data.evidence, evidence);
    const properties = request.response_format.json_schema.schema.properties;
    if (!number) assert.ok(properties.chapters);
    else {
      assert.deepEqual(Object.keys(properties), ['blocks', 'visual']);
      assert.match(instruction, /750.*1[,]?100/s);
      assert.equal(data.chapter.heading, outline.chapters[number - 1].heading);
    }
  }

  const { resolve_notes, notes_book_section_limit } = await import('../dist/modules/study/notes_schema.js');
  const assets = { images: new Map(), sources: [] };
  assert.equal(resolve_notes(result.value, assets).sections.length, 10);
  assert.equal(resolve_notes(result.value, assets, true, notes_book_section_limit).sections.length, 15);
});

test('repairs provider-declared truncation and invalid JSON on the same model', async t => {
  const { generate, calls, attempts } = await fixture(t, {
    chapterReply: ({ number, attempt, outline, reply }) => {
      if (attempt !== 1) return;
      if (number === 1) return reply(bookChapter(outline.chapters[0], 1), 'length');
      if (number === 2) return Response.json({ choices: [{ message: { content: '{"blocks":[' } }] });
    }
  });
  await generate();
  assert.equal(attempts.get(1), 2);
  assert.equal(attempts.get(2), 2);
  for (const number of [1, 2]) {
    const [first, retry] = calls.filter(call => call.number === number);
    assert.equal(first.request.model, retry.request.model);
    assert.match(retry.request.messages[0].content, /incomplete|complete.*JSON/i);
    assert.deepEqual(retry.data, first.data);
  }
});

test('permits scope-appropriate counts within the standard range for a standalone topic', async t => {
  for (const count of [11, 13]) {
    await t.test(`${count} chapters`, async t => {
      const { generate, calls } = await fixture(t, { count });
      const result = await generate({ length: 'standard', topicOnly: true, source: 'The water cycle' });
      assert.equal(result.value.sections.length, count);
      for (const { request } of calls) {
        assert.match(request.messages[0].content, /names the topic|standalone/i);
        assert.doesNotMatch(request.messages[0].content, /source of truth/i);
      }
    });
  }
});

test('uses exact chapter word bounds and retries only the short or overlong body', async t => {
  const { generate, calls, attempts } = await fixture(t, {
    chapterReply: ({ number, attempt, outline, reply }) => {
      const words = [[749, 750], [1101, 1100]][number - 1];
      if (words) return reply(bookChapter(outline.chapters[number - 1], number, words[attempt - 1]));
    }
  });
  await generate();
  assert.deepEqual([...attempts.entries()].filter(([, attempts]) => attempts > 1), [[1, 2], [2, 2]]);
  assert.match(calls.find(call => call.number === 1 && call.attempt === 2).request.messages[0].content, /749.*750/s);
  assert.match(calls.find(call => call.number === 2 && call.attempt === 2).request.messages[0].content, /1,?101.*1,?100/s);
});

test('counts numeric tokens in the printable ceiling but not the unique teaching floor', async t => {
  const { generate, calls } = await fixture(t, {
    chapterReply: ({ number, attempt, outline, reply }) => {
      if (number !== 1 || attempt !== 1) return;
      const draft = bookChapter(outline.chapters[0], 1, 1100);
      draft.blocks[0].text += ' 123.';
      return reply(draft);
    }
  });
  await generate();
  assert.match(calls.find(call => call.number === 1 && call.attempt === 2).request.messages[0].content, /1101 total body words/);
});

test('detects reused sentences across parallel chapters and does not retain the rejected copy', async t => {
  const { generate, calls, attempts } = await fixture(t, {
    chapterReply: async ({ number, attempt, outline, reply }) => {
      if (number !== 2 || attempt !== 1) return;
      await delay(15);
      const copy = bookChapter(outline.chapters[0], 1);
      copy.visual = bookChapter(outline.chapters[1], 2).visual;
      copy.blocks.reverse();
      copy.blocks[0].text = copy.blocks[0].text.toUpperCase();
      return reply(copy);
    }
  });
  const result = await generate();
  assert.equal(attempts.get(1), 1);
  assert.equal(attempts.get(2), 2);
  assert.match(calls.find(call => call.number === 2 && call.attempt === 2).request.messages[0].content, /repeat|reuse/i);
  assert.deepEqual(result.value.sections[1].blocks.filter(block => block.type !== 'component'), bookChapter(bookOutline(10).chapters[1], 2).blocks);
});

test('repairs missing and invalid diagrams and preserves typed teaching visuals', async t => {
  const { generate, attempts } = await fixture(t, {
    chapterReply: ({ number, attempt, outline, reply }) => {
      const draft = bookChapter(outline.chapters[number - 1], number);
      if (number === 1 && attempt === 1) delete draft.visual;
      if (number === 2 && attempt === 1) draft.visual.edges[0].to = 'missing';
      if (number === 3 && attempt === 1) draft.visual.caption = '<strong>Formatted caption</strong>';
      if (number === 4) draft.visual = {
        name: 'timeline', title: 'Storm to stream', caption: 'Follow a pulse of storm water.',
        events: [
          { date: 'At first', title: 'Rainfall starts', text: 'Water reaches the soil surface.' },
          { date: 'During', title: 'Soil stores water', text: 'Pores fill before runoff peaks.' },
          { date: 'Later', title: 'Channels drain', text: 'Streamflow recedes as storage empties.' }
        ]
      };
      return reply(draft);
    }
  });
  const result = await generate();
  assert.deepEqual([1, 2, 3, 4].map(chapter => attempts.get(chapter)), [2, 2, 2, 1]);
  const timeline = result.value.sections[3].blocks.find(block => block.type === 'component');
  assert.equal(timeline?.name, 'timeline');
  assert.equal(timeline?.props.events[2].title, 'Channels drain');
});

test('renaming a reused diagram does not make it a distinct teaching exhibit', async t => {
  const { generate, calls, attempts } = await fixture(t, {
    chapterReply: async ({ number, attempt, outline, reply }) => {
      if (number !== 2 || attempt !== 1) return;
      await delay(15);
      const draft = bookChapter(outline.chapters[1], 2);
      draft.visual = { ...bookChapter(outline.chapters[0], 1).visual, title: 'A renamed exhibit' };
      return reply(draft);
    }
  });
  await generate();
  assert.equal(attempts.get(2), 2);
  assert.match(calls.find(call => call.number === 2 && call.attempt === 2).request.messages[0].content, /reused chapter visual/);
});

test('only known reference images and enabled chapter illustration requests are retained', async t => {
  const { generate, calls } = await fixture(t, {
    outlineReply: ({ outline, reply }) => reply({ ...outline, illustrations: [
      { kind: 'reference', chapter: 2, imageId: 'I1', caption: 'Compare the slope with adjoining soil.' },
      { kind: 'generated', chapter: 7, prompt: 'A close view of a meandering stream.', caption: 'Notice how the outside bank differs.' }
    ] })
  });
  const result = await generate({ imageIds: ['I1'], generateIllustrations: true });
  assert.ok(calls[0].request.response_format.json_schema.schema.properties.illustrations);
  assert.deepEqual(result.value.sections[1].blocks.filter(block => block.type === 'image'), [
    { type: 'image', imageId: 'I1', caption: 'Compare the slope with adjoining soil.' }
  ]);
  assert.deepEqual(result.illustrations, [{ sectionIndex: 6, prompt: 'A close view of a meandering stream.', caption: 'Notice how the outside bank differs.' }]);
  const text_only_provider = await generate({ imageIds: [], generateIllustrations: false });
  assert.deepEqual(text_only_provider.illustrations, []);
  assert.ok(!text_only_provider.value.sections.flatMap(section => section.blocks).some(block => block.type === 'image'));
});

test('cannot inflate the chapter floor with repeated sentences, a label, or an example setup', async t => {
  const { generate, calls, attempts } = await fixture(t, {
    chapterReply: ({ number, attempt, outline, reply }) => {
      if (number !== 3 || attempt !== 1) return;
      const draft = bookChapter(outline.chapters[2], 3, 650);
      const passage = draft.blocks[1].text;
      draft.blocks.push({ type: 'paragraph', text: passage });
      draft.blocks.push({ type: 'callout', tone: 'idea', label: bookPassage(13, 370), text: 'Review the result.' });
      draft.blocks[0].question = bookPassage(80, 390);
      return reply(draft);
    }
  });
  await generate();
  assert.equal(attempts.get(3), 2);
  const feedback = calls.find(call => call.number === 3 && call.attempt === 2).request.messages[0].content;
  assert.match(feedback, /653.*750/s);
  assert.match(feedback, /repeat/i);
});

test('rejects template padding even when every sentence has a different starting word', async t => {
  const { generate, calls, attempts } = await fixture(t, {
    chapterReply: ({ number, attempt, outline, reply }) => {
      if (number !== 1 || attempt !== 1) return;
      const blocks = Array.from({ length: 5 }, (_, block) => ({
        type: 'paragraph',
        text: Array.from({ length: 11 }, (_, row) => {
          const site = String.fromCharCode(97 + row) + String.fromCharCode(97 + block);
          return `Location${site} stores moisture because rain moves slowly through the soil above its nearly level porous bedrock.`;
        }).join(' ')
      }));
      return reply({ ...bookChapter(outline.chapters[0], 1), blocks });
    }
  });
  await generate();
  assert.equal(attempts.get(1), 2);
  assert.match(calls.find(call => call.number === 1 && call.attempt === 2).request.messages[0].content, /repeat.*phrase|template/i);
});

test('rejects invalid count or duplicate outlines before requesting any chapters', async t => {
  for (const [length, count, mode] of [
    ['compact', 12, 'count'], ['standard', 10, 'count'], ['standard', 14, 'count'],
    ['extended', 12, 'count'], ['extended', 16, 'count'], ['compact', 10, 'duplicate']
  ]) {
    await t.test(`${length} ${count} ${mode}`, async t => {
      const { generate, attempts, progress } = await fixture(t, {
        count,
        outlineReply: ({ outline, reply }) => {
          const draft = structuredClone(outline);
          if (count === 16) draft.chapters.push({ ...draft.chapters.at(-1), heading: 'Too many chapters' });
          if (mode === 'duplicate') draft.chapters[1].heading = draft.chapters[0].heading.toUpperCase();
          return reply(draft);
        }
      });
      await assert.rejects(generate({ length }), /No connected text model/);
      assert.deepEqual([...attempts], [[0, 2]]);
      assert.deepEqual(progress, [{ stage: 'outline', completed: 0, total: 0 }]);
    });
  }
});

test('validates assigned examples, cautions, and plain chapter structure before accepting the prose', async t => {
  const { generate, calls, attempts } = await fixture(t, {
    chapterReply: ({ number, attempt, outline, reply }) => {
      if (![3, 5, 6, 7].includes(number) || attempt !== 1) return;
      const chapter = bookChapter(outline.chapters[number - 1], number);
      if (number === 3) chapter.blocks[0].explanation = 'Check the graph.';
      if (number === 5) chapter.blocks[1].tone = 'idea';
      if (number === 6) chapter.blocks[0].text = `<p>${chapter.blocks[0].text}</p>`;
      if (number === 7) {
        chapter.blocks = chapter.blocks.map((block, index) =>
          index ? { type: 'callout', tone: 'idea', label: 'Observation', text: block.text } : block);
      }
      return reply(chapter);
    }
  });
  await generate();
  for (const [number, pattern] of [[3, /example/i], [5, /caution/i], [6, /plain|markup/i], [7, /develop the named connection/i]]) {
    assert.equal(attempts.get(number), 2);
    assert.match(calls.find(call => call.number === number && call.attempt === 2).request.messages[0].content, pattern);
  }
});

test('uses one targeted revision and a bounded model fallback, then aborts and joins other workers', async t => {
  let siblingAborted = false;
  const { generate, calls, attempts, progress } = await fixture(t, {
    available: models,
    chapterReply: async ({ number, signal, reply }) => {
      if (number === 1) return reply({ blocks: [{ type: 'paragraph', text: 'Too short.' }] });
      if (number === 2) {
        try { await delay(2000, null, { signal }); }
        catch (error) { siblingAborted = signal.aborted; throw error; }
      }
    }
  });
  await assert.rejects(generate(), /No connected text model/);
  assert.equal(siblingAborted, true);
  assert.deepEqual([...attempts], [[0, 1], [1, 3], [2, 1]]);
  assert.deepEqual(calls.filter(call => call.number === 1).map(call => call.request.model), [models[0], models[0], models[1]]);
  assert.deepEqual(calls.filter(call => call.number === 1).map(call => /previous/i.test(call.request.messages[0].content)), [false, true, false]);
  assert.deepEqual(progress, [
    { stage: 'outline', completed: 0, total: 0 },
    { stage: 'chapters', completed: 0, total: 10 }
  ]);
});
