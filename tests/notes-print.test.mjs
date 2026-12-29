import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { access, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { delimiter, isAbsolute, join, relative } from 'node:path';
import test from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { promisify } from 'node:util';
import { PDFDocument } from 'pdf-lib';
import { render_smartnotes_html_pdf, render_smartnotes_pdf, smartnotes_book_page_count } from '../dist/modules/study/notes_export.js';
import { print_notes_html } from '../dist/modules/study/notes_print.js';
import { water_cycle } from './fixtures/smartnotes-water-cycle.mjs';

const run_file = promisify(execFile);
const fixture_csp = `<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'">`;
const fixture = `<!doctype html><html><head><meta charset="utf-8">
${fixture_csp}
<style>@page{size:letter;margin:.5in} section{break-before:page}</style></head>
<body><h1>Static SmartNotes fixture</h1><section>Second printed page</section></body></html>`;
const posix_only = process.platform === 'win32' ? 'fake browser uses a POSIX executable fixture' : false;

const temp = async t => {
  const folder = await mkdtemp(join(tmpdir(), 'pagelm-print-test-'));
  t.after(() => rm(folder, { recursive: true, force: true }));
  return folder;
};

const fake_chrome = async (t, behavior) => {
  const folder = await temp(t);
  const executable = join(folder, 'fake chrome; test');
  const log = join(folder, 'invocations.jsonl');
  await writeFile(executable, `#!${process.execPath}
const fs = require('node:fs');
const { fileURLToPath } = require('node:url');
const args = process.argv.slice(2);
const option = key => args.find(arg => arg.startsWith(key + '=')).slice(key.length + 1);
const output = option('--print-to-pdf');
const profile = option('--user-data-dir');
const input = fs.readFileSync(fileURLToPath(args.at(-1)), 'utf8');
fs.mkdirSync(profile, { recursive: true });
fs.writeFileSync(profile + '/nested-file', 'test profile');
fs.appendFileSync(${JSON.stringify(log)}, JSON.stringify({
  args, cwd: process.cwd(), input,
  leaked: ['PAGELM_TEST_PROVIDER_KEY', 'PAGELM_TEST_WORKSPACE_KEY', 'NODE_V8_COVERAGE', 'NODE_OPTIONS', 'HTTPS_PROXY']
    .filter(key => Boolean(process.env[key]))
}) + '\\n');
${behavior}
`, { mode: 0o700 });
  return {
    executable,
    calls: async () => (await readFile(log, 'utf8')).trim().split('\n').map(JSON.parse)
  };
};

const set_env = (t, key, value) => {
  const old = process.env[key];
  process.env[key] = value;
  t.after(() => {
    if (old === undefined) delete process.env[key];
    else process.env[key] = old;
  });
};

test('an unavailable configured browser returns null', async t => {
  await assert.equal(await print_notes_html(fixture, { executable: join(await temp(t), 'missing') }), null);
});

test('prints only the private local HTML with sandboxing, network restrictions and a clean environment', { skip: posix_only }, async t => {
  const chrome = await fake_chrome(t, "fs.writeFileSync(output, '%PDF-1.7\\nprinted fixture\\n%%EOF');");
  set_env(t, 'PAGELM_CHROME_PATH', chrome.executable);
  set_env(t, 'PAGELM_TEST_PROVIDER_KEY', 'dummy');
  set_env(t, 'PAGELM_TEST_WORKSPACE_KEY', 'dummy');
  set_env(t, 'NODE_V8_COVERAGE', join(await temp(t), 'do-not-pass'));
  set_env(t, 'NODE_OPTIONS', '--trace-warnings');
  set_env(t, 'HTTPS_PROXY', 'http://example.invalid');

  const bytes = await print_notes_html(fixture);
  assert.ok(bytes instanceof Uint8Array);
  assert.equal(Buffer.from(bytes).toString(), '%PDF-1.7\nprinted fixture\n%%EOF');
  const [call] = await chrome.calls();
  assert.equal(call.input, fixture);
  assert.deepEqual(call.leaked, []);
  assert.ok(call.args.includes('--disable-background-networking'));
  assert.ok(call.args.includes('--disable-extensions'));
  assert.ok(call.args.some(arg => arg.startsWith('--host-resolver-rules=')));
  assert.ok(call.args.includes('--proxy-bypass-list=<-loopback>'));
  assert.ok(!call.args.some(arg => arg.includes('no-sandbox') || arg.includes('disable-setuid-sandbox')));
  const option = key => call.args.find(arg => arg.startsWith(`${key}=`)).slice(key.length + 1);
  const local_args = call.args.filter(arg => !arg.startsWith('--'));
  assert.equal(local_args.length, 1);
  for (const target of [fileURLToPath(local_args[0]), option('--user-data-dir'), option('--print-to-pdf')]) {
    const subpath = relative(call.cwd, target);
    assert.ok(subpath && !subpath.startsWith('..') && !isAbsolute(subpath));
  }
  await assert.rejects(access(call.cwd), { code: 'ENOENT' });
});

for (const [label, behavior] of [
  ['non-PDF output', "fs.writeFileSync(output, 'not a PDF');"],
  ['oversized PDF output', "fs.writeFileSync(output, '%PDF-1.7'); fs.truncateSync(output, 64 * 1024 * 1024);"],
  ['excessive subprocess output', "process.stdout.write('x'.repeat(2 * 1024 * 1024), () => fs.writeFileSync(output, '%PDF-1.7'));"],
  ['nonzero exit', "fs.writeFileSync(output, '%PDF-1.7'); process.exit(2);"]
]) {
  test(`returns null and cleans up on ${label}`, { skip: posix_only }, async t => {
    const chrome = await fake_chrome(t, behavior);
    assert.equal(await print_notes_html(fixture, { executable: chrome.executable }), null);
    const [call] = await chrome.calls();
    await assert.rejects(access(call.cwd), { code: 'ENOENT' });
  });
}

test('times out a stalled browser even when it ignores graceful termination', { skip: posix_only, timeout: 4000 }, async t => {
  const chrome = await fake_chrome(t, "process.on('SIGTERM', () => {}); setInterval(() => {}, 60000);");
  assert.equal(await print_notes_html(fixture, { executable: chrome.executable, timeout_ms: 1200 }), null);
  const [call] = await chrome.calls();
  await assert.rejects(access(call.cwd), { code: 'ENOENT' });
});

test('limits live print jobs and isolates their paths', { skip: posix_only }, async t => {
  const chrome = await fake_chrome(t, "setTimeout(() => fs.writeFileSync(output, '%PDF-1.7\\n%%EOF'), 150);");
  const results = await Promise.all(Array.from({ length: 6 }, () => print_notes_html(fixture, { executable: chrome.executable })));
  assert.equal(results.filter(Boolean).length, 2);
  const calls = await chrome.calls();
  assert.equal(calls.length, 2);
  assert.equal(new Set(calls.map(call => call.cwd)).size, 2);
  for (const call of calls) await assert.rejects(access(call.cwd), { code: 'ENOENT' });
  assert.ok(await print_notes_html(fixture, { executable: chrome.executable }));
});

test('rejects oversized markup before starting a browser', { skip: posix_only }, async t => {
  const chrome = await fake_chrome(t, "fs.writeFileSync(output, '%PDF-1.7\\n%%EOF');");
  assert.equal(await print_notes_html('é'.repeat(17 * 1024 * 1024), { executable: chrome.executable }), null);
  await assert.rejects(chrome.calls(), { code: 'ENOENT' });
});

test('renders a paginated static file with installed sandbox-capable Chromium', { timeout: 60000 }, async t => {
  const candidates = [
    process.env.PAGELM_CHROME_PATH,
    ...(process.platform === 'linux' ? [
      '/usr/bin/google-chrome-stable', '/usr/bin/google-chrome', '/usr/bin/chromium', '/usr/bin/chromium-browser'
    ] : process.platform === 'darwin' ? [
      '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/Applications/Chromium.app/Contents/MacOS/Chromium'
    ] : [
      ...[process.env.ProgramFiles, process.env['ProgramFiles(x86)'], process.env.LOCALAPPDATA].filter(Boolean)
        .map(root => join(root, 'Google', 'Chrome', 'Application', 'chrome.exe'))
    ])
  ].filter(Boolean);
  let executable;
  for (const path of candidates) {
    if (await access(path).then(() => true, () => false)) {
      executable = path;
      break;
    }
  }
  if (!executable) return t.skip('Chrome or Chromium is not installed');

  const folder = await temp(t);
  const input = join(folder, 'probe.html');
  await writeFile(input, fixture);
  const root = process.env.SystemRoot ?? process.env.WINDIR;
  try {
    const probe = await run_file(executable, [
      '--headless', '--disable-background-networking', '--disable-extensions',
      '--host-resolver-rules=MAP * ~NOTFOUND',
      '--proxy-server=http://blocked.invalid:9', '--proxy-bypass-list=<-loopback>',
      `--user-data-dir=${join(folder, 'probe-profile')}`, '--dump-dom', pathToFileURL(input).href
    ], {
      timeout: 15000, killSignal: 'SIGKILL', maxBuffer: 128 * 1024, windowsHide: true,
      env: {
        HOME: folder, TMPDIR: folder, TEMP: folder, TMP: folder,
        USERPROFILE: folder, LOCALAPPDATA: folder, APPDATA: folder, SystemRoot: root, WINDIR: root,
        PATH: process.platform === 'win32' && root ? [join(root, 'System32'), root].join(delimiter) : '/usr/bin:/bin',
        NODE_V8_COVERAGE: undefined
      }
    });
    assert.match(probe.stdout, /Static SmartNotes fixture/);
  } catch (error) {
    if (!/No usable sandbox|Running as root without --no-sandbox|Failed to move to new namespace|error while loading shared libraries/i.test(error.stderr ?? '')) throw error;
    return t.skip('Installed browser cannot start with its sandbox on this host');
  }

  const pdf = await print_notes_html(fixture);
  assert.ok(pdf instanceof Uint8Array);
  const { PDFParse } = await import('pdf-parse');
  const parser = new PDFParse({ data: pdf, isEvalSupported: false, useSystemFonts: false });
  try {
    const result = await parser.getText();
    assert.equal(result.total, 2);
    assert.match(result.text, /Static SmartNotes fixture/);
    assert.match(result.text, /Second printed page/);
    assert.doesNotMatch(result.text, /file:\/\//);
  } finally { await parser.destroy(); }

  let requests = 0;
  const server = createServer((_request, response) => {
    requests++;
    response.writeHead(204).end();
  });
  await new Promise((resolve, reject) => server.once('error', reject).listen(0, '127.0.0.1', resolve));
  t.after(() => server.close());
  const probe_html = fixture.replace(fixture_csp, '').replace('</body>',
    `<img src="http://127.0.0.1:${server.address().port}/image" alt="" width="1" height="1">
    <script>document.body.append('Dynamic marker');</script></body>`);
  const probe_pdf = await print_notes_html(probe_html, { executable });
  assert.ok(probe_pdf instanceof Uint8Array);
  assert.equal(requests, 0);
  const probe_parser = new PDFParse({ data: probe_pdf, isEvalSupported: false, useSystemFonts: false });
  try {
    assert.doesNotMatch((await probe_parser.getText()).text, /Dynamic marker/);
  } finally { await probe_parser.destroy(); }
});

test('the printed glossary heading stays with the first row of terms', { timeout: 20000 }, async t => {
  const intro = water_cycle.sections[0].blocks[0].text;
  const paragraph = (intro + ' ').repeat(8).split(' ').slice(0, 520).join(' ');
  const note = {
    ...water_cycle, questions: [],
    sections: [{ heading: 'A cycle with many possible paths', blocks: [{ type: 'paragraph', text: paragraph }] }]
  };
  const pdf = await render_smartnotes_html_pdf(note, {
    style: 'light-daylight', appearance: { design: 'liquid-glass', surface: 'light' }
  });
  if (!pdf) return t.skip('Sandbox-capable Chromium is not available');

  const { PDFParse } = await import('pdf-parse');
  const parser = new PDFParse({ data: pdf, isEvalSupported: false, useSystemFonts: false });
  try {
    const { pages } = await parser.getText();
    const heading_page = pages.find(page => /Key\s+terms/i.test(page.text));
    assert.ok(heading_page, 'the glossary heading is present');
    assert.ok(/A place where water is stored for a time/i.test(heading_page.text), 'the heading shares the first term’s page');
    assert.ok(/The vocabulary worth remembering/i.test(heading_page.text), 'the subtitle shares the heading’s page');
    assert.ok(pages.some(page => /Streamflow sustained between events/i.test(page.text)), 'the later rows are still present');
  } finally { await parser.destroy(); }
});

const book_fixture = {
  ...water_cycle,
  sections: Array.from({ length: 10 }, (_, index) => ({
    heading: `Water cycle chapter ${index + 1}`,
    blocks: Array.from({ length: 6 }, (_, part) => ({
      type: 'paragraph',
      text: `${water_cycle.sections[0].blocks[0].text} ${water_cycle.sections[1].blocks[0].text}${part === 5 ? ` End of chapter ${index + 1}.` : ''}`
    }))
  }))
};

test('book page count rejects PDFs with fewer than twenty actual pages', async () => {
  const doc = await PDFDocument.create();
  for (let index = 0; index < 19; index++) doc.addPage();
  await assert.rejects(smartnotes_book_page_count(await doc.save()), /at least 20/i);
  doc.addPage();
  assert.equal(await smartnotes_book_page_count(await doc.save()), 20);
});

test('book chapters print on fresh pages in Chromium without losing the body', { timeout: 30000 }, async t => {
  const pdf = await render_smartnotes_html_pdf(book_fixture, { style: 'light-daylight', book: true, preserveBody: true });
  if (!pdf) return t.skip('Sandbox-capable Chromium is not available');
  await assert_book_pages(pdf);
});

test('the native book renderer preserves every chapter and its teaching text', { timeout: 30000 }, async () => {
  await assert_book_pages(await render_smartnotes_pdf(book_fixture, { style: 'editorial-classic', book: true, preserveBody: true }), true);
});

async function assert_book_pages(pdf, native = false) {
  assert.ok(await smartnotes_book_page_count(pdf) >= 20);
  const { PDFParse } = await import('pdf-parse');
  const parser = new PDFParse({ data: pdf, isEvalSupported: false, useSystemFonts: false });
  try {
    const { pages } = await parser.getText();
    assert.match(pages[1].text, /Water cycle chapter 10/i);
    const contents_numbers = native ? pages[1].text.split(/Page 2 of \d+\s*/)[1].split(/\s+/).map(Number) : [];
    let previous_end = 1;
    for (let chapter = 1; chapter <= 10; chapter++) {
      const number = String(chapter).padStart(2, '0').split('').join('\\s*');
      const heading = new RegExp(`\\bC\\s*H\\s*A\\s*P\\s*T\\s*E\\s*R\\s+${number}\\s+Water cycle chapter\\s+${chapter}\\b`, 'i');
      const start = pages.findIndex(page => heading.test(page.text));
      const end = pages.findIndex(page => new RegExp(`End\\s+of\\s+chapter\\s+${chapter}\\.`).test(page.text));
      assert.ok(start > previous_end, `chapter ${chapter} starts on a fresh page after the preceding material`);
      if (native) assert.equal(contents_numbers[chapter - 1], start + 1, `contents entries point to chapter ${chapter}`);
      assert.ok(end >= start, `chapter ${chapter} keeps its final paragraph`);
      previous_end = end;
    }
  } finally { await parser.destroy(); }
}
