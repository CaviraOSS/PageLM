#!/usr/bin/env node
// Validate docs/frontend-component-sources.md: every manifest row must fill
// every column, carry absolute-http demo/source links where given, and point
// at implementation files that exist. `--json` prints the parsed manifest.
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const file = resolve('docs/frontend-component-sources.md');
const markdown = readFileSync(file, 'utf8');

const required_columns = [
  'Route',
  'Element replaced / role',
  'Component (original name)',
  'Library',
  'Demo URL',
  'Exact source',
  'Implementation file',
  'Licence',
  'Original animation',
  'Dark-theme (AMOLED) changes',
  'Verification',
];

function split_row(line) {
  const cells = [];
  let current = '';
  let code = false;
  const text = line.trim();
  for (let i = 0; i < text.length; i++) {
    const char = text[i];
    if (char === '`') code = !code;
    if (char === '|' && !code) {
      cells.push(current.trim());
      current = '';
    } else if (i > 0 || char !== '|') {
      current += char;
    }
  }
  cells.push(current.trim());
  if (text.endsWith('|')) cells.pop();
  return cells;
}

const lines = markdown.split(/\r?\n/);
const table_start = lines.findIndex((line) => /^\|\s*Route\s*\|/.test(line));
if (table_start === -1) {
  console.error('manifest table not found');
  process.exit(1);
}

const header = split_row(lines[table_start]);
const missing_columns = required_columns.filter((column) => !header.includes(column));
if (missing_columns.length) {
  console.error(`manifest header is missing: ${missing_columns.join(', ')}`);
  process.exit(1);
}
const index = Object.fromEntries(required_columns.map((column) => [column, header.indexOf(column)]));

const rows = [];
const problems = [];
for (let i = table_start + 2; i < lines.length; i++) {
  const line = lines[i];
  if (!/^\|/.test(line)) break;
  const cells = split_row(line);
  if (cells.length !== header.length) {
    problems.push(`row ${rows.length + 1}: ${cells.length} cells, expected ${header.length}`);
    continue;
  }
  const row = {};
  for (const column of required_columns) {
    row[column] = cells[index[column]] ?? '';
    if (!row[column]) problems.push(`row ${rows.length + 1}: empty "${column}"`);
  }
  for (const column of ['Demo URL', 'Exact source']) {
    const match = /https?:\/\/[^\s`)]+/.exec(row[column]);
    if (!match) continue;
    try {
      new URL(match[0]);
    } catch {
      problems.push(`row ${rows.length + 1}: invalid URL in "${column}"`);
    }
  }
  const files = [...row['Implementation file'].matchAll(/`([^`]+)`/g)]
    .map((match) => match[1])
    .filter((path) => path.startsWith('src/'));
  for (const path of files) {
    if (!path.includes('*') && !path.includes('<') && !existsSync(resolve(path))) {
      problems.push(`row ${rows.length + 1}: missing file ${path}`);
    }
  }
  rows.push(row);
}

if (process.argv.includes('--json')) {
  console.log(JSON.stringify(rows, null, 2));
  process.exit(problems.length ? 1 : 0);
}

for (const problem of problems) console.error(`✗ ${problem}`);

const libraries = new Map();
for (const row of rows) {
  const library = row.Library.replace(/`/g, '');
  libraries.set(library, (libraries.get(library) ?? 0) + 1);
}
console.log(`manifest rows: ${rows.length}`);
for (const [library, count] of [...libraries].sort((a, b) => b[1] - a[1])) {
  console.log(`  ${library}: ${count}`);
}

const inventory_start = lines.findIndex((line) => /^\|\s*Specimen\s*\|/.test(line));
if (inventory_start !== -1) {
  let count = 0;
  for (let i = inventory_start + 2; i < lines.length; i++) {
    if (!/^\|/.test(lines[i])) break;
    count += 1;
  }
  console.log(`playground inventory rows: ${count}`);
}

if (problems.length) process.exit(1);
console.log('✓ manifest is valid');
