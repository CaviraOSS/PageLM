import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';

const kit = readFileSync(new URL('../public/assets/lessons/lesson-kit.js', import.meta.url), 'utf8');
const components = readFileSync(new URL('../public/assets/lessons/lesson-kit-components.js', import.meta.url), 'utf8');
const css = readFileSync(new URL('../public/assets/lessons/lesson-kit.css', import.meta.url), 'utf8');
const live = readFileSync(new URL('../src/app/(workspace)/_runtime/live.js', import.meta.url), 'utf8');
const app = readFileSync(new URL('../src/app/(workspace)/_runtime/app.js', import.meta.url), 'utf8');
const style = readFileSync(new URL('../public/assets/workspace/style.css', import.meta.url), 'utf8');
const navigation = readFileSync(new URL('../src/app/(workspace)/_components/Navigation.tsx', import.meta.url), 'utf8');
const root = readFileSync(new URL('../src/app/(workspace)/_components/tailwind-root.ts', import.meta.url), 'utf8');
const frame_css = readFileSync(new URL('../public/assets/lessons/lesson-frame.css', import.meta.url), 'utf8');

assert.match(kit, /window\.PL\s*=\s*\{/);
for (const api of ['plot', 'bars', 'three', 'ticker', 'bind', 'mount']) assert.match(kit, new RegExp(`\\b${api}\\b`));
assert.match(kit, /__PAGELM_THREE_SRC__/);
assert.match(kit, /WebGLRenderer/);
assert.match(kit, /on_mount/);
assert.match(components, /PL\.on_mount/);
assert.match(components, /mount_components/);
for (const id of ['slope-lab', 'linear-grapher', 'cloze-passage', 'retrieval-practice', 'decision-matrix', 'concept-map', 'dice-lab']) {
  assert.match(components, new RegExp(`'${id}'`), `missing runtime id ${id}`);
}
for (const kind of ['build_choice', 'build_sort', 'build_sequence', 'build_match', 'build_flashcards', 'build_steps', 'build_cloze', 'build_input', 'build_highlight', 'build_letter', 'build_checklist', 'build_priority', 'build_decision', 'build_proscons', 'build_concept', 'build_color', 'build_pixel', 'build_dice', 'build_three', 'build_molecule', 'build_solid', 'build_vector3d', 'build_orbital', 'build_orbit', 'build_surface']) {
  assert.match(components, new RegExp(`function ${kind}\\(`), `missing builder ${kind}`);
}
for (const id of ['molecule-viewer', 'solid-viewer', 'vector-3d', 'orbital-viewer', 'orbit-viewer', 'surface-3d']) {
  assert.match(components, new RegExp(`'${id}'`), `missing 3D runtime id ${id}`);
}
assert.match(components, /register_kind\('three'/);
assert.match(components, /PL\.three\(/);
assert.match(components, /api\.refresh/);
assert.match(kit, /api\.refresh/);
assert.doesNotMatch(kit, /#a9c2ff/i);
assert.match(css, /^\/\*! tailwindcss v4/);
for (const token of ['pl-kit-3d', 'pl-kit-check', 'pl-kit', 'pl-flashcard', 'pl-priority-grid', 'pl-pixel-grid', 'pl-card', 'pl-tabs', 'pl-choice', 'pl-scene-stage']) assert.ok(css.includes(token), token);
assert.match(css, /--accent:\s*#e8e8e5/);
assert.doesNotMatch(css, /button\.primary[^}]*background:\s*#e8e8e5/);
assert.doesNotMatch(css, /#a9c2ff/i);
assert.match(css, /prefers-reduced-motion:\s*reduce/);

assert.match(live, /lesson-kit\.js/);
assert.match(live, /lesson-kit-components\.js/);
assert.match(live, /lesson-kit\.css/);
assert.match(live, /lesson-frame\.css/);
assert.match(live, /vendor\/three\.min\.js/);
assert.match(live, /script-src 'unsafe-inline'/);
assert.match(live, /chat_loader_markup/);
assert.match(live, /mount_chat_loaders/);
assert.match(live, /data-chat-loader="\$\{chat_loader_active_id\(\)\}"/);
assert.match(live, /class="[^"]*\bchat-loader-sr\b[^"]*"/);
assert.match(live, /class="[^"]*\bstream-skeleton\b[^"]*"/);
assert.doesNotMatch(live, /class="[^"]*\bloading-card\b/);
assert.doesNotMatch(live, /class="[^"]*\bloading-ring\b/);
assert.doesNotMatch(live, /thinking-dot/);
assert.doesNotMatch(style, /thinking-dot/);
assert.match(live, /class="[^"]*\blesson-figure-link\b[^"]*"/);
assert.match(live, /class="[^"]*\blesson-figure-source\b[^"]*"/);
assert.match(live, /aria-label="Open image source in a new tab"/);
assert.match(live, /lesson-figure-source[^"<]*#tw-sheet-style/);
assert.match(navigation, /new-chat-icon[^"<]*#tw-sheet-style/);
assert.match(navigation, /new-chat-icon[^"<]*background:linear-gradient/);
assert.doesNotMatch(style, /\.action\.primary\s*\{[^}]*background:\s*#e8e8e5/);
assert.doesNotMatch(style, /\.pill-link\s*\{[^}]*background:\s*#eaeae8/);
assert.match(app, /const chat_loaders=\[/);
for (const id of ['01', '02', '03', '04', '05', '06', '09', '23', '24']) assert.match(app, new RegExp("id:'" + id + "'"));
assert.match(app, /const default_chat_loader='04'/);
assert.match(app, /prefs\.loader=default_chat_loader/);
assert.match(live, /data-loader-choice="\$\{item\.id\}"/);
assert.match(live, /function set_chat_loader/);
assert.match(style, /@keyframes loading-pulse\s*\{\s*50%\s*\{\s*opacity:\s*\.5;?\s*\}\s*\}/);
assert.doesNotMatch(style, /@keyframes loading-ping/);
for (const name of ['cl-shiny', 'cl-spin', 'cl-wave', 'cl-breathe', 'cl-letter', 'cl-orb', 'cl-pip', 'cl-sweep', 'cl-rotate']) assert.match(style, new RegExp('@keyframes ' + name + '\\s*\\{'));
assert.match(live, /loader-options[^"<]*grid-template-columns:repeat\(2/);
assert.match(live, /cl-shiny-text[^"<]*background:none/);
assert.match(style, /@layer utilities/);
assert.match(live, /\.perf-lite_\.chat-loader[^"]*background:none/);
assert.match(live, /interactive-embed[^"<]*iframe\]:\[width:100%/);

assert.equal(existsSync(new URL('../public/assets/lessons/vendor/three.min.js', import.meta.url)), true);
const three = readFileSync(new URL('../public/assets/lessons/vendor/three.min.js', import.meta.url), 'utf8');
assert.match(three, /WebGLRenderer/);
assert.equal(existsSync(new URL('../public/assets/lessons/vendor/three.LICENSE.txt', import.meta.url)), true);

// Vivid 3D scenes: palette and component materials should carry color, not grayscale.
assert.match(kit, /const PALETTE = \['#58c7ff', '#ffc857', '#ff7b8f'/);
assert.match(kit, /HemisphereLight\(0xfff4e6, 0x1c2140/);
assert.match(components, /shade_by_element = \{ H: '#f4f6ff', C: '#6f7d95', N: '#5b8cff', O: '#ff6b6b'/);
assert.match(components, /vertexColors: true/);
assert.match(components, /setAttribute\('color'/);
// Borderless cards/buttons: Tailwind utilities remove white/gray outlines.
assert.match(css, /border:\s*0\s*!important/);
assert.match(style, /border:\s*0\s*!important/);
assert.match(frame_css, /border:\s*0/);
assert.doesNotMatch(style, /\.composer \.send,\s*\.send\s*\{\s*background:\s*#f1f1ef/);
assert.match(root, /_\.navitem\.active\]:\[background:#e8e8e6\]/);
assert.match(root, /_\.navitem\.active\]:\[color:#141414\]/);
assert.match(navigation, /new-chat-icon[^"<]*background:linear-gradient/);
