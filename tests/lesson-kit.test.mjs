import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';

const kit = readFileSync(new URL('../public/assets/lessons/lesson-kit.js', import.meta.url), 'utf8');
const components = readFileSync(new URL('../public/assets/lessons/lesson-kit-components.js', import.meta.url), 'utf8');
const css = readFileSync(new URL('../public/assets/lessons/lesson-kit.css', import.meta.url), 'utf8');
const lesson = readFileSync(new URL('../src/app/(workspace)/workspace/chat/LessonView.tsx', import.meta.url), 'utf8');
const chat = readFileSync(new URL('../src/app/(workspace)/workspace/chat/ChatPage.tsx', import.meta.url), 'utf8');
const prefs = readFileSync(new URL('../src/app/(workspace)/_components/WorkspaceProvider.tsx', import.meta.url), 'utf8');
const overlay = readFileSync(new URL('../src/app/(workspace)/_components/WorkspaceOverlays.tsx', import.meta.url), 'utf8');
const chatCss = readFileSync(new URL('../public/assets/workspace/areas/react.css', import.meta.url), 'utf8');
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

assert.match(lesson, /lesson-kit\.js/);
assert.match(lesson, /lesson-kit-components\.js/);
assert.match(lesson, /lesson-kit\.css/);
assert.match(lesson, /lesson-frame\.css/);
assert.match(lesson, /vendor\/three\.min\.js/);
assert.match(lesson, /script-src 'unsafe-inline'/);
assert.match(lesson, /sandbox="allow-scripts"/);
assert.match(lesson, /srcDoc=\{lessonDocument/);
assert.match(lesson, /window\.removeEventListener\('message', resize\)/);
assert.match(chat, /chat-loader[^>]*data-chat-loader=\{loader\} role="status"/);
assert.match(chat, /chat-loader-mark[^>]*aria-hidden="true"/);
assert.match(lesson, /className="stream-skeleton" role="status"/);
assert.doesNotMatch(chat + lesson, /loading-card|loading-ring|thinking-dot/);
assert.doesNotMatch(style, /thinking-dot/);
assert.match(lesson, /className="lesson-figure-link"/);
assert.match(lesson, /className="lesson-figure-source"/);
assert.match(lesson, /aria-label="Open image source in a new tab"/);
assert.match(chatCss, /\.lesson a\s*\{/);
assert.match(navigation, /new-chat-icon[^"<]*#tw-sheet-style/);
assert.match(navigation, /new-chat-icon[^"<]*background:linear-gradient/);
assert.doesNotMatch(style, /\.action\.primary\s*\{[^}]*background:\s*#e8e8e5/);
assert.doesNotMatch(style, /\.pill-link\s*\{[^}]*background:\s*#eaeae8/);
assert.match(prefs, /const chatLoaders = \[/);
for (const id of ['01', '02', '03', '04', '05', '06', '09', '23', '24']) assert.ok(prefs.includes(`['${id}',`), id);
assert.match(prefs, /loader: '04'/);
assert.match(prefs, /chatLoaders\.some/);
assert.match(overlay, /chatLoaders\.map/);
assert.match(overlay, /setPreferences\(\{ loader:/);
assert.match(style, /@keyframes loading-pulse\s*\{\s*50%\s*\{\s*opacity:\s*\.5;?\s*\}\s*\}/);
assert.doesNotMatch(style, /@keyframes loading-ping/);
for (const name of ['cl-shiny', 'cl-spin', 'cl-wave', 'cl-breathe', 'cl-letter', 'cl-orb', 'cl-pip', 'cl-sweep', 'cl-rotate']) assert.match(style, new RegExp('@keyframes ' + name + '\\s*\\{'));
assert.match(chatCss, /react-appearance-controls\s*\{[^}]*grid-template-columns:\s*repeat\(2/);
assert.match(style, /@layer utilities/);
assert.match(chatCss, /\.perf-lite[^}]*chat-loader-mark[^}]*animation:\s*none/);
assert.match(chatCss, /\.interactive-embed iframe[^}]*width:\s*100%/);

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
