import { readFileSync } from 'node:fs';
import { basename } from 'node:path';

const DURATION = 5000;
const stdout = process.stdout;
if (!stdout.isTTY) process.exit(0);

const podcast = 'src/app/(workspace)/workspace/podcast';
const panes = [
  {
    agent: 'agent-1',
    tool: 'claude-code',
    cwd: '~/PageLM/web',
    branch: 'feat/podcast',
    color: 39,
    task: 'wire the Apple Music-style lyric player',
    files: [`${podcast}/AmllLyrics.tsx`, `${podcast}/SyncedTurnText.tsx`],
  },
  {
    agent: 'agent-2',
    tool: 'codex',
    cwd: '~/PageLM/server',
    branch: 'feat/podcast',
    color: 213,
    task: 'capture Gradium word timestamps',
    files: ['src/providers/gradium/index.ts', 'src/modules/audio/podcast.ts'],
  },
  {
    agent: 'agent-3',
    tool: 'gemini-cli',
    cwd: '~/PageLM/podcast',
    branch: 'feat/podcast',
    color: 220,
    task: 'transcribe and enrich older episodes',
    files: ['src/app/podcast/[id]/timings/route.ts', 'src/providers/gradium/transcribe.ts', 'src/modules/audio/podcast-study.ts', 'src/modules/audio/podcast_tags.ts'],
  },
  {
    agent: 'agent-4',
    tool: 'opencode',
    cwd: '~/PageLM/tests',
    branch: 'feat/podcast',
    color: 114,
    task: 'cover playback and speech settings',
    files: ['tests/studio-components.test.mjs', 'tests/podcast-study.test.mjs', 'tests/podcast-tags.test.mjs', 'tests/audio-provider-catalog.test.mjs'],
  },
].map(pane => ({
  ...pane,
  entries: pane.files.flatMap(file => {
    const source = readFileSync(new URL(`../${file}`, import.meta.url), 'utf8');
    const lines = source.split(/\r?\n/).flatMap((line, index) => {
      if (!line.trim()) return [];
      return [{
        gutter: `${String(index + 1).padStart(3)} + `,
        text: line.replace(/\t/g, '  ').replace(/[\x00-\x1f\x7f-\x9f]/g, ''),
      }];
    });
    return [{ gutter: '  › ', text: basename(file), heading: true }, ...lines];
  }),
}));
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
const elapsedText = ms => `0:${(Math.min(DURATION, ms) / 1000).toFixed(1).padStart(4, '0')}`;
const spinner = ms => ['⠋', '⠙', '⠹', '⠸', '⠼', '⠴', '⠦', '⠧', '⠇', '⠏'][Math.floor(ms / 90) % 10];

function renderPane(pane, width, height, elapsed) {
  if (width < 16 || height < 4) return [];
  const inner = width - 2;
  const title = ` ${pane.agent} · ${pane.tool} `;
  const top = '┌' + esc('38;5;240', '─') + esc(`1;38;5;${pane.color}`, title) + esc('38;5;240', '─'.repeat(Math.max(0, inner - title.length - 1))) + '┐';
  const lines = [top];
  const bar = text => '│' + pad(truncate(text, inner), inner) + '│';
  lines.push(bar(` ${esc('38;5;245', pane.cwd)}  ${esc('38;5;239', '·')}  ${esc(`38;5;${pane.color}`, pane.branch)}`));
  lines.push(bar(` ${esc('38;5;214', '●')} ${esc('1', pane.task)}`));
  lines.push('├' + esc('38;5;240', '─'.repeat(inner)) + '┤');

  const bodyRows = height - 6;
  const last = pane.entries.length - 1;
  const firstFrame = Math.min(bodyRows - 1, last);
  const position = firstFrame + (last - firstFrame + 1) * elapsed / DURATION;
  const index = Math.min(last, Math.floor(position));
  for (let i = Math.max(0, index - bodyRows + 1); i <= index; i++) {
    const { gutter, text, heading } = pane.entries[i];
    const typing = i === index && !heading;
    const visible = typing ? text.slice(0, Math.floor((position % 1) * Math.min(text.length, inner - gutter.length - 2))) : text;
    const cursor = typing ? esc('38;5;255', '▋') : '';
    lines.push(bar(` ${esc(heading ? `38;5;${pane.color}` : '38;5;114', gutter)}${esc(heading ? '1' : '38;5;250', visible)}${cursor}`));
  }
  while (lines.length < height - 2) lines.push(bar(''));
  const status = ` ${esc('38;5;245', spinner(elapsed))} ${esc('38;5;245', `writing · ${index + 1}/${last + 1} lines`)}`;
  lines.push(bar(status));
  lines.push('└' + esc('38;5;240', '─'.repeat(inner)) + '┘');
  return lines.slice(0, height).map(line => pad(line, width));
}

function draw(elapsed) {
  const cols = Math.max(72, stdout.columns || 118);
  const rows = Math.max(20, stdout.rows || 32);
  const paneW = Math.floor((cols - 1) / 2);
  const paneH = Math.floor((rows - 3) / 2);
  const paneRows = [];
  for (let row = 0; row < 2; row++) {
    const cells = panes.slice(row * 2, row * 2 + 2).map(pane => renderPane(pane, paneW, paneH, elapsed));
    for (let line = 0; line < paneH; line++) {
      paneRows.push(cells.map(block => block[line] || ' '.repeat(paneW)).join(' '));
    }
  }
  const label = ` ${esc('1;38;5;39', 'PageLM')} ${esc('38;5;239', '·')} ${esc('38;5;250', 'parallel agent workspace')} ${esc('38;5;239', '·')} ${esc('38;5;214', '4 agents coding')} `;
  const clock = ` ${elapsedText(elapsed)} / ${elapsedText(DURATION)}`;
  const header1 = label + esc('38;5;240', '─'.repeat(Math.max(0, cols - strip(label).length - clock.length))) + esc('38;5;245', clock);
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

stdout.write('\x1b[?1049h\x1b[?25l\x1b[48;5;232m\x1b[2J\x1b[H');
const start = performance.now();
const cleanup = () => {
  clearInterval(timer);
  clearTimeout(deadline);
  stdout.write('\x1b[0m\x1b[?25h\x1b[?1049l\x1b[2J\x1b[3J\x1b[H');
};
const tick = () => {
  const elapsed = performance.now() - start;
  if (elapsed < DURATION && !stdout.writableNeedDrain) draw(elapsed);
};
const timer = setInterval(tick, 32);
const deadline = setTimeout(cleanup, DURATION);
tick();
process.once('SIGINT', cleanup);
process.once('SIGTERM', cleanup);
