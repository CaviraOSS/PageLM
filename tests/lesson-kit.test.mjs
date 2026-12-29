import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';

const kit = readFileSync(new URL('../public/workspace-preview/lesson-kit.js', import.meta.url), 'utf8');
const components = readFileSync(new URL('../public/workspace-preview/lesson-kit-components.js', import.meta.url), 'utf8');
const css = readFileSync(new URL('../public/workspace-preview/lesson-kit.css', import.meta.url), 'utf8');
const live = readFileSync(new URL('../src/app/(workspace)/_runtime/live.js', import.meta.url), 'utf8');
const app = readFileSync(new URL('../src/app/(workspace)/_runtime/app.js', import.meta.url), 'utf8');
const style = readFileSync(new URL('../public/workspace-preview/style.css', import.meta.url), 'utf8');
const source_style = readFileSync(new URL('../styles/workspace/style.css', import.meta.url), 'utf8');
const source_kit = readFileSync(new URL('../styles/workspace/lesson-kit.css', import.meta.url), 'utf8');
const frame_css = readFileSync(new URL('../public/workspace-preview/lesson-frame.css', import.meta.url), 'utf8');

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
assert.match(css, /\.pl-kit-3d\s*\{/);
assert.match(css, /\.pl-kit-check\s*\{/);
assert.match(css, /--accent:\s*#e8e8e5/);
assert.doesNotMatch(css, /button\.primary[^}]*background:\s*#e8e8e5/);
assert.doesNotMatch(css, /#a9c2ff/i);
assert.match(css, /\.pl-kit\s*\{/);
assert.match(css, /\.pl-flashcard\s*\{/);
assert.match(css, /\.pl-priority-grid\s*\{/);
assert.match(css, /\.pl-pixel-grid\s*\{/);
assert.match(css, /\.pl-card/);
assert.match(css, /\.pl-tabs/);
assert.match(css, /\.pl-choice/);
assert.match(css, /\.pl-scene-stage/);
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
assert.match(live, /class="chat-loader-sr"/);
assert.match(live, /class="stream-skeleton"|stream-skeleton/);
assert.doesNotMatch(live, /class="loading-card"/);
assert.doesNotMatch(live, /class="loading-ring"/);
assert.doesNotMatch(live, /thinking-dot/);
assert.doesNotMatch(style, /\.thinking-dot/);
assert.match(live, /class="lesson-figure-link"/);
assert.match(live, /class="lesson-figure-source"/);
assert.match(live, /aria-label="Open image source in a new tab"/);
assert.doesNotMatch(live, /button\.primary[^}]*background:#e8e8e5/);
assert.doesNotMatch(live, /button\.primary[^}]*color:#0a0a0a/);
assert.match(style, /\.lesson-figure-source\s*\{/);
assert.match(source_style, /PageLM button system: dark graphite controls everywhere/);
assert.doesNotMatch(style, /\.action\.primary\s*\{[^}]*background:\s*#e8e8e5/);
assert.doesNotMatch(style, /\.pill-link\s*\{[^}]*background:\s*#eaeae8/);
const loaders_css = readFileSync(new URL('../public/workspace-preview/loaders.css', import.meta.url), 'utf8');
assert.doesNotMatch(loaders_css, /\.pill-link\s*\{[^}]*background:\s*#eaeae8/);
assert.doesNotMatch(loaders_css, /\.pick\s*\{[^}]*background:\s*#eaeae8/);
assert.doesNotMatch(loaders_css, /\.filter\.is-active\s*\{[^}]*background:\s*#eaeae8/);
assert.match(app, /const chat_loaders=\[/);
for (const id of ['01', '02', '03', '04', '05', '06', '09', '23', '24']) assert.match(app, new RegExp(`id:'${id}'`));
assert.match(app, /const default_chat_loader='04'/);
assert.match(app, /prefs\.loader=default_chat_loader/);
assert.match(live, /data-loader-choice="\$\{item\.id\}"/);
assert.match(live, /function set_chat_loader/);
assert.match(style, /@keyframes loading-pulse\s*\{\s*50%\s*\{\s*opacity:\s*\.5;?\s*\}\s*\}/);
assert.doesNotMatch(style, /@keyframes loading-ping/);
for (const name of ['cl-shiny', 'cl-spin', 'cl-wave', 'cl-breathe', 'cl-letter', 'cl-orb', 'cl-pip', 'cl-sweep', 'cl-rotate']) assert.match(style, new RegExp(`@keyframes ${name}\\s*\\{`));
assert.match(style, /\.loader-options\s*\{\s*display:\s*grid;\s*grid-template-columns:\s*repeat\(2/);
assert.match(style, /\.chat-loader \.cl-shiny-text\s*\{\s*background:\s*none\s*!important/);
assert.match(style, /\.perf-lite \.chat-loader \*/);
assert.match(style, /\.interactive-embed iframe\s*\{[^}]*width:\s*100%/);

assert.equal(existsSync(new URL('../public/workspace-preview/vendor/three.min.js', import.meta.url)), true);
const three = readFileSync(new URL('../public/workspace-preview/vendor/three.min.js', import.meta.url), 'utf8');
assert.match(three, /WebGLRenderer/);
assert.equal(existsSync(new URL('../public/workspace-preview/vendor/three.LICENSE.txt', import.meta.url)), true);

// Vivid 3D scenes: palette and component materials should carry color, not grayscale.
assert.match(kit, /const PALETTE = \['#58c7ff', '#ffc857', '#ff7b8f'/);
assert.match(kit, /HemisphereLight\(0xfff4e6, 0x1c2140/);
assert.match(components, /shade_by_element = \{ H: '#f4f6ff', C: '#6f7d95', N: '#5b8cff', O: '#ff6b6b'/);
assert.match(components, /vertexColors: true/);
assert.match(components, /setAttribute\('color'/);
// Borderless cards/buttons: final override removes white/gray outlines.
assert.match(source_kit, /PageLM borderless surfaces/);
assert.match(css, /border:\s*0\s*!important/);
assert.match(source_style, /PageLM borderless design system/);
assert.match(style, /border:\s*0\s*!important/);
assert.match(frame_css, /button,\s*\.button\s*\{[^}]*border:\s*0/);
assert.match(frame_css, /\.card,\s*\.panel\s*\{[^}]*border:\s*0/);
assert.doesNotMatch(style, /\.composer \.send,\s*\.send\s*\{\s*background:\s*#f1f1ef/);

// Sidebar colors stay owned by the original PageLM rules; the borderless block only removes outlines there.
const borderless_block = source_style.slice(source_style.indexOf('PageLM borderless design system'));
assert.doesNotMatch(borderless_block, /\.rail-item[^{}]*\{[^{}]*background/);
assert.doesNotMatch(borderless_block, /\.new-chat[^{}]*\{[^{}]*background/);
assert.doesNotMatch(borderless_block, /\.navitem\.active[^{}]*\{[^{}]*background/);
assert.doesNotMatch(borderless_block, /\.context-tabs button[^{}]*\{[^{}]*background/);

// The dark button block must not repaint sidebar navigation or the New Chat control.
const button_block = source_style.slice(source_style.indexOf('PageLM button system'), source_style.indexOf('PageLM borderless design system'));
assert.doesNotMatch(button_block, /\.new-chat[^{}]*\{[^{}]*(?:background|color|border)/);
assert.doesNotMatch(button_block, /\.navitem\.active[^{}]*\{[^{}]*(?:background|color)/);
assert.doesNotMatch(button_block, /\.rail-item[^{}]*\{[^{}]*(?:background|color)/);
assert.match(style, /\.navitem\.active\s*\{\s*background:\s*#e8e8e6;\s*color:\s*#141414/);
assert.match(style, /\.new-chat \.new-chat-icon\s*\{[^}]*background:\s*#eee;\s*color:\s*#050505/);
