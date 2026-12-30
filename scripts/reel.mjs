import { spawn } from 'node:child_process';

const DURATION = 5000;
const stdout = process.stdout;
const tty = Boolean(stdout.isTTY);
const panes = [
  {
    agent: 'agent-1',
    tool: 'claude-code',
    cwd: '~/PageLM/web',
    branch: 'feat/podcast',
    color: 39,
    task: 'wire the Apple Music-style lyric player',
    entries: [
      { kind: 'cmd', text: 'claude --model opus "replace custom lyrics with AMLL player"' },
      { kind: 'dim', text: '● Reading 5 files · 384 lines … PodcastPage.tsx' },
      { kind: 'code', text: 'import dynamic from "next/dynamic"' },
      { kind: 'code', text: 'import type { LyricLine } from "@applemusic-like-lyrics/core"' },
      { kind: 'add', text: 'const LyricPlayer = dynamic(() => import("@applemusic-like-lyrics/react").then(m => m.LyricPlayer), { ssr: false })' },
      { kind: 'code', text: 'export function buildLyricLines({ segments, starts, wordTimings }) {' },
      { kind: 'add', text: '  const words = wordTimings?.[i]?.map(w => ({ word: w.text + " ", startTime: w.start * 1000, endTime: w.end * 1000 }))' },
      { kind: 'code', text: '  return { words, startTime, endTime, isDuet: segment.spk === "B" }' },
      { kind: 'code', text: '}' },
      { kind: 'add', text: '<LyricPlayer lyricLines={lines} currentTime={ms} wordFadeWidth={0.65} />' },
      { kind: 'dim', text: '  ▸ 12 lyric lines · 482 timed words · 1.9 kB' },
      { kind: 'log', text: '✓ podcast/AmllLyrics.tsx updated · +86 −12' },
    ],
  },
  {
    agent: 'agent-2',
    tool: 'codex',
    cwd: '~/PageLM/server',
    branch: 'feat/podcast',
    color: 213,
    task: 'capture Gradium word timestamps',
    entries: [
      { kind: 'cmd', text: 'codex "keep Gradium words aligned to audio"' },
      { kind: 'dim', text: '● Editing src/providers/gradium/index.ts' },
      { kind: 'code', text: 'const start = Number(data.start_s ?? 0)' },
      { kind: 'code', text: 'const end = Number(data.stop_s ?? 0)' },
      { kind: 'add', text: 'timeline.push({ text: data.text.trim(), start, end, speaker })' },
      { kind: 'code', text: 'function build_gradium_timings(segments, events) {' },
      { kind: 'add', text: '  const ordered = [...events].sort((a, b) => a.start - b.start)' },
      { kind: 'add', text: '  const expected = segments.map(s => speech_word_count(s.md))' },
      { kind: 'add', text: '  pointers[speaker] = position; consumed[speaker] += count' },
      { kind: 'code', text: '}' },
      { kind: 'dim', text: '  ▸ 151 words · 10 turns · 0 missing boundaries' },
      { kind: 'log', text: '✓ word timestamps persisted to podcast_meta' },
    ],
  },
  {
    agent: 'agent-3',
    tool: 'gemini-cli',
    cwd: '~/PageLM/podcast',
    branch: 'feat/podcast',
    color: 220,
    task: 'resync older saved episodes',
    entries: [
      { kind: 'cmd', text: 'gemini "backfill word timings for old episodes"' },
      { kind: 'dim', text: '● New route /podcast/[id]/timings' },
      { kind: 'code', text: 'const record = podcast_record(session.token, id)' },
      { kind: 'code', text: 'const audio = podcast_audio(session.token, id)' },
      { kind: 'add', text: 'const events = await gradium_transcribe(audio, signal, process.env, fetch, undefined, w => events.push(w))' },
      { kind: 'add', text: 'const aligned = align_podcast_words(record.script.segments, events)' },
      { kind: 'add', text: 'if (aligned) save_podcast_timings(session.token, id, aligned.starts, aligned.wordTimings)' },
      { kind: 'code', text: 'return reply({ ok: true, starts: aligned.starts, wordTimings: aligned.wordTimings })' },
      { kind: 'dim', text: '  ▸ LCS alignment · 482/482 tokens matched · 0.0% drift' },
      { kind: 'log', text: '✓ backfill endpoint online · 4 episodes queued' },
    ],
  },
  {
    agent: 'agent-4',
    tool: 'opencode',
    cwd: '~/PageLM/tests',
    branch: 'feat/podcast',
    color: 114,
    task: 'verify playback and click-to-seek',
    entries: [
      { kind: 'cmd', text: 'opencode "verify lyric sync in Chromium"' },
      { kind: 'dim', text: '● Running tests/podcast.spec.ts' },
      { kind: 'code', text: 'await page.click(\'[data-amll-role="line"] .FmKaba_emphasizeWrapper span\')' },
      { kind: 'add', text: "await expect(time).toHaveText('0:18')" },
      { kind: 'add', text: "await expect(page.locator('.pod-turn')).toHaveCount(12)" },
      { kind: 'code', text: 'await page.setViewportSize({ width: 390, height: 1000 })' },
      { kind: 'add', text: 'await expect(viewport).toHaveNoOverflow()' },
      { kind: 'dim', text: '  ▸ 1440 · 768 · 390 · no horizontal overflow' },
      { kind: 'code', text: 'npm test' },
      { kind: 'log', text: '✓ 160 passing · 0 failing · 4.2s' },
    ],
  },
];
const esc = (code, text) => `\x1b[${code}m${text}\x1b[0m`;
const strip = text => text.replace(/\x1b\[[0-9;]*m/g, '');
const truncate = (text, max) => {
  if (strip(text).length <= max) return text;
  let out = '';
  let visible = 0;
  let i = 0;
  while (i < text.length && visible < Math.max(0, max - 1)) {
    if (text[i] === '\x1b') {
      const end = text.indexOf('m', i);
      if (end < 0) break;
      out += text.slice(i, end + 1);
      i = end + 1;
      continue;
    }
    out += text[i++];
    visible++;
  }
  return out + '…\x1b[0m';
};
const pad = (text, width) => {
  const visible = strip(text).length;
  return visible >= width ? truncate(text, width) : text + ' '.repeat(width - visible);
};
const fit = (text, width) => {
  const cut = strip(text).slice(0, width);
  return cut.length < width ? cut + ' '.repeat(width - cut.length) : cut;
};
const center = (text, width) => {
  const visible = strip(text).length;
  if (visible >= width) return truncate(text, width);
  const left = Math.floor((width - visible) / 2);
  return ' '.repeat(left) + text + ' '.repeat(width - visible - left);
};

const elapsedText = ms => `0:${(Math.min(DURATION, ms) / 1000).toFixed(1).padStart(4, '0')}`;
const spinner = ms => ['⠋', '⠙', '⠹', '⠸', '⠼', '⠴', '⠦', '⠧', '⠇', '⠏'][Math.floor(ms / 90) % 10];

function renderPane(pane, width, height, elapsed, frame) {
  if (width < 16 || height < 4) return [];
  const inner = width - 2;
  const title = ` ${pane.agent} · ${pane.tool} `;
  const top = '┌' + esc('38;5;240', '─') + esc(`1;38;5;${pane.color}`, title) + esc('38;5;240', '─'.repeat(Math.max(0, inner - strip(title).length))) + '┐';
  const lines = [top];
  const bar = text => '│' + pad(truncate(text, inner), inner) + '│';
  lines.push(bar(` ${esc('38;5;245', pane.cwd)}  ${esc('38;5;239', '·')}  ${esc(`38;5;${pane.color}`, pane.branch)}`));
  lines.push(bar(` ${esc('38;5;214', '●')} ${esc('1', pane.task)}`));
  lines.push('├' + esc('38;5;240', '─'.repeat(inner)) + '┤');

  const total = pane.entries.reduce((sum, entry) => sum + entry.text.length + 1, 0);
  const shown = Math.floor(Math.min(1, elapsed / (DURATION * 0.66)) * total * 1.4);
  let used = 0;
  const bodyRows = Math.max(0, height - 5);
  const rendered = [];
  for (const entry of pane.entries) {
    const prefix = entry.kind === 'cmd' ? '$ ' : entry.kind === 'add' ? '+ ' : entry.kind === 'remove' ? '- ' : entry.kind === 'log' ? '  ' : entry.kind === 'dim' ? '  ' : '  ';
    const text = prefix + entry.text;
    let line = '';
    if (used < shown) line = text.slice(0, Math.min(text.length, shown - used));
    used += text.length + 1;
    if (line) rendered.push({ entry, text, line });
  }
  for (const item of rendered.slice(-bodyRows)) {
    const { entry, text, line } = item;
    const cursor = line.length < text.length && elapsed < DURATION - 100 ? esc('38;5;255', '▋') : '';
    const colored = entry.kind === 'cmd'
      ? esc('38;5;39', '$ ') + esc('1', line.slice(2))
      : entry.kind === 'add'
        ? esc('38;5;114', '+ ') + esc('38;5;156', line.slice(2))
        : entry.kind === 'remove'
          ? esc('38;5;203', '- ') + esc('38;5;210', line.slice(2))
          : entry.kind === 'log'
            ? esc('38;5;114', line)
            : entry.kind === 'dim'
              ? esc('38;5;245', line)
              : esc('38;5;250', line);
    lines.push(bar(' ' + colored + cursor));
  }
  while (lines.length < height - 2) lines.push(bar(''));
  const status = ` ${esc('38;5;245', spinner(elapsed + frame))} ${esc('38;5;245', `${pane.tool} · ${(elapsed / 1000).toFixed(1)}s · ${Math.round((elapsed / DURATION) * 100)}%`)}`;
  lines.push(bar(status));
  lines.push('└' + esc('38;5;240', '─'.repeat(inner)) + '┘');
  return lines.slice(0, height).map(line => pad(line, width));
}

function draw(elapsed) {
  const cols = Math.max(72, stdout.columns || 118);
  const rows = Math.max(20, stdout.rows || 32);
  const stacked = cols < 96;
  const splitX = stacked ? 1 : 2;
  const splitY = stacked ? 4 : 2;
  const headerH = 2;
  const footerH = 1;
  const bodyH = Math.max(4, rows - headerH - footerH);
  const paneW = stacked ? cols : Math.floor((cols - 1) / 2);
  const paneH = Math.max(4, Math.floor(bodyH / splitY));
  const paneRows = [];
  for (let row = 0; row < splitY; row++) {
    const cells = [];
    for (let col = 0; col < splitX; col++) {
      const pane = panes[row * splitX + col];
      cells.push(renderPane(pane, paneW, paneH, elapsed, 0));
    }
    for (let line = 0; line < paneH; line++) {
      paneRows.push(cells.map(block => block[line] || ' '.repeat(paneW)).join(' '));
    }
  }
  const minutes = Math.floor(elapsed / 1000 / 60);
  const seconds = ((elapsed / 1000) % 60).toFixed(1).padStart(4, '0');
  const header1 = ` ${esc('1;38;5;39', 'PageLM')} ${esc('38;5;239', '·')} ${esc('38;5;250', 'parallel agent workspace')} ${esc('38;5;239', '·')} ${esc('38;5;214', '4 agents coding')} ${esc('38;5;240', '─'.repeat(Math.max(0, cols - 48)))} ${esc('38;5;245', `${minutes}:${seconds} / 0:05.0`)}`;
  const meter = Math.min(1, elapsed / DURATION);
  const barWidth = Math.max(8, cols - 38);
  const filled = Math.round(barWidth * meter);
  const header2 = ` ${esc('38;5;245', 'workspace')} ${esc('38;5;39', 'develop')} ${esc('38;5;240', '│')} ${esc('38;5;114', '●')} ${esc('38;5;245', 'live')} ${esc('38;5;240', '│')} ${esc('38;5;114', '▰'.repeat(filled))}${esc('38;5;238', '▱'.repeat(barWidth - filled))}`;
  const footer = ` ${esc('38;5;239', `❯ 4 terminal sessions · ${spinner(elapsed)} running  ·  output clears in ${Math.max(0, ((DURATION - elapsed) / 1000)).toFixed(1)}s`)}`;
  const lines = [header1, header2, ...paneRows];
  while (lines.length < rows - 1) lines.push('');
  lines.push(footer);
  let frame = '\x1b[H';
  for (let y = 0; y < rows; y++) {
    frame += pad(lines[y] || '', cols) + (y === rows - 1 ? '' : '\r\n');
  }
  stdout.write(frame);
}

if (!tty) {
  process.exit(0);
}

stdout.write('\x1b[?1049h\x1b[?25l\x1b[48;5;232m\x1b[2J\x1b[H');
const start = Date.now();
let timer;
const cleanup = () => {
  clearInterval(timer);
  stdout.write('\x1b[0m\x1b[?25h\x1b[?1049l');
  stdout.write('\x1b[2J\x1b[3J\x1b[H');
};
const tick = () => {
  const elapsed = Date.now() - start;
  draw(elapsed);
  if (elapsed >= DURATION) {
    cleanup();
    process.exit(0);
  }
};
timer = setInterval(tick, 45);
tick();
process.on('SIGINT', () => { cleanup(); process.exit(0); });
process.on('SIGTERM', () => { cleanup(); process.exit(0); });
