'use strict';

// Keep the original workspace renderer while its study tools are ported.
state.sessions = [{ id: 'draft', title: 'New chat', when: 'Now', messages: [] }];
state.active = 'draft';
state.sources = [];
state.attachments = [];
const original_composer = composer;
const original_render = render;
const original_add_files = addFiles;
icons.caution = '<path d="M12 3 2 21h20L12 3Zm0 6v5m0 3v.1"/>';
icons.web = '<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3c3.2 4 3.2 14 0 18M12 3c-3.2 4-3.2 14 0 18"/>';
let opening = 0;
let session_revision = 0;
const deleting_chats = new Set();
const deleting_documents = new Set();

// Chat history belongs in the server database, not browser storage.
save = () => {
  try {
    for (const key of ['notes', 'tasks', 'ratings', 'quiz', 'exam', 'card']) localStorage.setItem('pagelm-access-' + key, JSON.stringify(state[key]));
    localStorage.setItem('pagelm-access-prefs', JSON.stringify(prefs));
  } catch {}
};

let memory_enabled = false;
let web_enabled = (() => { try { return JSON.parse(localStorage.getItem('pagelm-access-web') || 'null') !== false; } catch { return true; } })();
// Model, composer-picker and Settings state is declared before the first render.
let models_summary = null, models_provider = '', models_data = null;
let models_summary_loading = false, models_loading = false, models_busy = false, models_loaded = false, models_error = '';
const model_source_labels = { provider: 'Provider', manual: 'Manual', configured: 'Config' };
let model_picker_open = false, model_picker_filter = '', model_picker_provider = '';
let model_picker_models = Object.create(null), model_picker_loading = '', model_picker_error = '', model_picker_busy = false;
let model_summary_promise = null;
let settings_tab = 'appearance', pending_settings_provider = '';
let settings_models_data = null, settings_models_loading = '', settings_models_error = '', settings_models_busy = false, settings_manual_model = '';
let routing_data = null, routing_loading = false, routing_error = '';
let task_picker_open = false, task_picker_task = '', task_picker_filter = '', task_picker_busy = false;
composer = () => original_composer()
  .replace('<span class="push"></span>', `${composer_model_switch_markup()}<button class="control icon-toggle web-toggle${web_enabled ? ' active' : ''}" type="button" data-web-toggle aria-pressed="${web_enabled}" aria-label="Web research, ${web_enabled ? 'on' : 'off'}" title="Web research: search for answers and images"><span class="sr-only">Web research</span>${icon('web', 16)}</button><button class="control icon-toggle memory-control${memory_enabled ? ' active' : ''}" type="button" data-memory-settings data-memory-enabled="${memory_enabled}" aria-pressed="${memory_enabled}" aria-haspopup="dialog" aria-label="LongMemory settings, ${memory_enabled ? 'on' : 'off'}" title="LongMemory: remember this chat"><span class="sr-only">Memory</span>${icon('library', 15)}</button><span class="push"></span>`)
  .replace('Offline design preview · sample learning content', 'Responses can contain mistakes');
document.addEventListener('change', event => {
  if (event.target.dataset?.memory === undefined) return;
  memory_enabled = event.target.checked;
  const button = document.querySelector('[data-memory-settings]');
  button?.setAttribute('data-memory-enabled', String(memory_enabled));
  button?.classList.toggle('active', memory_enabled);
  button?.setAttribute('aria-pressed', String(memory_enabled));
  button?.setAttribute('aria-label', `LongMemory settings, ${memory_enabled ? 'on' : 'off'}`);
});
document.addEventListener('click', async event => {
  const web_toggle = event.target.closest?.('[data-web-toggle]');
  if (web_toggle?.dataset?.webToggle !== undefined) {
    web_enabled = !web_enabled;
    try { localStorage.setItem('pagelm-access-web', JSON.stringify(web_enabled)); } catch {}
    document.querySelectorAll('[data-web-toggle]').forEach(button => {
      button.classList.toggle('active', web_enabled);
      button.setAttribute('aria-pressed', String(web_enabled));
      button.setAttribute('aria-label', `Web research, ${web_enabled ? 'on' : 'off'}`);
    });
    return;
  }
  const settings = event.target.closest('[data-memory-settings]');
  if (settings?.dataset?.memorySettings !== undefined) {
    openDialog('memory');
    const dialog = $('dialog');
    dialog.setAttribute('aria-label', 'LongMemory');
    dialog.innerHTML = dialogHead('LongMemory') + `<p>Remember questions from this session and use relevant ones in later answers. Recalled questions are sent to your model provider.</p><label class="memory-option"><input type="checkbox" data-memory ${memory_enabled ? 'checked' : ''}> Remember questions</label><p>Deleting a chat does not clear memory.</p><button class="action secondary" type="button" data-clear-memory>Clear memory</button>`;
    dialog.querySelector('[data-memory]')?.focus({ preventScroll: true });
    return;
  }
  const target = event.target.closest('[data-clear-memory]');
  if (!target || target.dataset?.clearMemory === undefined) return;
  if (state.sessions.some(session => session.pending)) return toast('Wait for your active chat to finish before clearing memory.');
  if (!window.confirm('Clear all remembered questions for this session?')) return;
  try {
    await ensure_session();
    const response = await fetch('/memory', { method: 'DELETE' });
    if (response.status === 409) return toast('Wait for your active chat to finish before clearing memory.');
    if (!response.ok) throw new Error('clear failed');
    toast('Memory cleared.');
  } catch { toast('Could not clear memory.'); }
});

render = (options = {}) => {
  original_render(options);
  if (state.route !== 'learn') return;
  const pending = !!active().pending || deleting_chats.has(active().id) || deleting_documents.has(active().id);
  const prompt = $('prompt'), send_button = $('sendButton');
  if (prompt) prompt.disabled = pending;
  if (send_button && pending) send_button.disabled = true;
};

const safe_media_src = src => typeof src === 'string' && (/^\/api\/v1\/media\/[a-f0-9-]{36}\.(?:png|jpg)$/i.test(src) || /^\/storage\/[a-z0-9/_-]+\.(?:png|jpg|jpeg)$/i.test(src));
const safe_link_url = url => typeof url === 'string' && /^https?:\/\//i.test(url);
const interactive_styles = `
:root{color-scheme:dark;--bg:#0b0c10;--surface:#14161c;--raised:#1b1e26;--ink:#eef1f7;--muted:#9aa1b2;--line:rgba(255,255,255,.11);--accent:#a9c2ff;--good:#9fe0b0;--warn:#f2c98a;--bad:#f29a9a;--radius:14px}
*{box-sizing:border-box}
html{background:transparent}
body{margin:0;padding:16px;background:radial-gradient(900px 320px at 15% -20%,rgba(169,194,255,.09),transparent 65%),#0b0c10;color:var(--ink);font:13.5px/1.55 -apple-system,BlinkMacSystemFont,"Segoe UI",Inter,system-ui,sans-serif;-webkit-font-smoothing:antialiased;overflow-wrap:anywhere}
h1,h2,h3,h4{margin:0 0 8px;color:#f6f8fd;letter-spacing:-.03em;line-height:1.25}
h1{font-size:20px}h2{font-size:17px}h3{font-size:14.5px}
p{margin:0 0 10px;color:#c6cad6}
small,.hint,.muted{color:var(--muted);font-size:11.5px}
label{display:block;font-size:11.5px;color:var(--muted);font-weight:600;letter-spacing:.01em;margin-bottom:4px}
button,.button{appearance:none;font:inherit;font-weight:600;color:#eaf0ff;background:linear-gradient(180deg,#232838,#1a1e2a);border:1px solid rgba(169,194,255,.24);border-radius:10px;padding:7px 12px;cursor:pointer;transition:background .16s ease,border-color .16s ease,transform .16s ease}
button:hover{border-color:rgba(169,194,255,.5);background:linear-gradient(180deg,#2b3143,#202533)}
button:active{transform:translateY(1px)}
button[aria-pressed=true],button.active,.chip.active{background:rgba(169,194,255,.2);border-color:rgba(169,194,255,.55);color:#f4f8ff}
button.primary{background:var(--accent);border-color:rgba(169,194,255,.7);color:#10141c}
input,select,textarea{font:inherit;color:var(--ink);background:#0f1117;border:1px solid var(--line);border-radius:9px;padding:7px 9px;min-height:34px;width:100%}
input[type=range]{padding:0;border:0;background:transparent;min-height:auto;height:28px;accent-color:var(--accent)}
input[type=checkbox],input[type=radio]{width:auto;min-height:auto;accent-color:var(--accent)}
input:focus-visible,select:focus-visible,textarea:focus-visible,button:focus-visible,[tabindex]:focus-visible{outline:2px solid var(--accent);outline-offset:2px}
output{font-variant-numeric:tabular-nums;color:var(--accent);font-weight:700}
canvas,svg{max-width:100%}
canvas{display:block;width:100%;border:1px solid var(--line);border-radius:12px;background:#0e1016}
.card,.panel{background:linear-gradient(180deg,rgba(255,255,255,.045),rgba(255,255,255,.015));border:1px solid var(--line);border-radius:var(--radius);padding:12px}
.grid{display:grid;gap:10px;grid-template-columns:repeat(auto-fit,minmax(190px,1fr))}
.row{display:flex;gap:8px;flex-wrap:wrap;align-items:center}
.stack{display:grid;gap:8px}
table{width:100%;border-collapse:collapse;font-size:12px}
th,td{text-align:left;padding:7px 8px;border-bottom:1px solid var(--line);vertical-align:top}
th{color:var(--muted);font-weight:600;font-size:11px}
code,kbd,pre{font-family:ui-monospace,SFMono-Regular,Menlo,monospace;font-size:12px}
pre{padding:10px;background:#0e1016;border:1px solid var(--line);border-radius:10px;overflow:auto}
.badge,.pill{display:inline-flex;align-items:center;gap:5px;padding:2px 8px;border-radius:999px;font-size:10px;font-weight:700;letter-spacing:.04em;text-transform:uppercase;color:#cfe0ff;background:rgba(169,194,255,.14);border:1px solid rgba(169,194,255,.3)}
.good{color:var(--good)}.warn{color:var(--warn)}.bad{color:var(--bad)}
::-webkit-scrollbar{width:9px;height:9px}
::-webkit-scrollbar-thumb{background:#2a2e3a;border-radius:999px}
::-webkit-scrollbar-track{background:transparent}
@media (max-width:560px){body{padding:12px}.grid{grid-template-columns:1fr!important}.row{gap:6px}}
@media (prefers-reduced-motion:reduce){*{animation:none!important;transition:none!important}}
`;
const interactive_document = (html, title) => `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'; img-src data:; media-src data:; font-src data:; connect-src 'none'"><title>${esc(title)}</title><style>${interactive_styles}</style></head><body>${html}<script>(()=>{let last=0;const send=()=>{try{const h=Math.ceil(Math.max(document.body.scrollHeight,document.documentElement.scrollHeight));if(h!==last){last=h;parent.postMessage({type:'pagelm:embed-height',height:h},'*')}}catch{}};if(typeof ResizeObserver==='function'){const ro=new ResizeObserver(send);ro.observe(document.documentElement);if(document.body)ro.observe(document.body)}window.addEventListener('load',send);window.addEventListener('resize',send);setTimeout(send,60);setTimeout(send,300)})();</script></body></html>`;
if (typeof window !== 'undefined' && typeof window.addEventListener === 'function') {
  window.addEventListener('message', event => {
    const data = event?.data;
    if (!data || data.type !== 'pagelm:embed-height' || !Number.isFinite(data.height)) return;
    if (typeof document === 'undefined' || typeof document.querySelectorAll !== 'function') return;
    for (const frame of document.querySelectorAll('.interactive-embed iframe')) {
      if (frame.contentWindow !== event.source) continue;
      const base = Number(frame.getAttribute?.('height')) || 240;
      const height = Math.max(base, Math.min(760, Math.round(data.height)));
      frame.style.height = `${height}px`;
    }
  });
}
const stream_skeleton = () => '<div class="stream-skeleton" aria-hidden="true"><i></i><i></i><i class="short"></i></div>';
const parse_partial_json = raw => {
  if (typeof raw !== 'string') return null;
  let text = raw.replace(/^\s*```(?:json)?\s*/i, '');
  const start = text.indexOf('{');
  if (start < 0) return null;
  text = text.slice(start).replace(/```\s*$/, '');
  const structural = [];
  let in_string = false, escaped = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (in_string) { if (escaped) escaped = false; else if (ch === '\\') escaped = true; else if (ch === '"') in_string = false; continue; }
    if (ch === '"') in_string = true;
    else if (ch === ',' || ch === '{' || ch === '[') structural.push(i);
  }
  const close = source => {
    let quoted = false, escape = false;
    const stack = [];
    for (let i = 0; i < source.length; i++) {
      const ch = source[i];
      if (quoted) { if (escape) escape = false; else if (ch === '\\') escape = true; else if (ch === '"') quoted = false; continue; }
      if (ch === '"') quoted = true;
      else if (ch === '{' || ch === '[') stack.push(ch);
      else if (ch === '}' || ch === ']') stack.pop();
    }
    let out = source;
    if (quoted) { if (escape) out = out.slice(0, -1); out += '"'; }
    out = out.replace(/[\s,]+$/, '');
    for (let i = stack.length - 1; i >= 0; i--) out += stack[i] === '{' ? '}' : ']';
    return out;
  };
  let length = text.length;
  for (let tries = 0; tries < 24; tries++) {
    try {
      const value = JSON.parse(close(text.slice(0, length)));
      if (value && typeof value === 'object' && !Array.isArray(value)) return value;
    } catch {}
    let pos;
    while (structural.length) {
      const next = structural[structural.length - 1];
      if (next < length) { pos = next; break; }
      structural.pop();
    }
    if (pos === undefined) return null;
    structural.pop();
    length = text[pos] === ',' ? pos : pos + 1;
  }
  return null;
};
const render_lesson = (value, streaming) => {
  const legacy = typeof value.introduction !== 'string' && typeof value.summary === 'string';
  const string = item => typeof item === 'string' ? item : '';
  const blocks = section => (Array.isArray(section.blocks) ? section.blocks : legacy ? [
    ...(Array.isArray(section.paragraphs) ? section.paragraphs.filter(text => typeof text === 'string').map(text => ({ type: 'paragraph', text })) : []),
    ...(Array.isArray(section.key_points) ? [{ type: 'list', items: section.key_points.filter(text => typeof text === 'string') }] : [])
  ] : []).map(block => {
    if (!block || typeof block !== 'object') return '';
    if (block.type === 'paragraph') {
      if (typeof block.text !== 'string' || (streaming && !block.text.trim())) return '';
      return `<p>${esc(block.text)}</p>`;
    }
    if (block.type === 'callout') {
      if (typeof block.label !== 'string' || typeof block.text !== 'string') return '';
      if (streaming && !block.text.trim()) return '';
      return `<div class="notice${block.tone === 'caution' ? ' notice-caution' : ''}">${icon(block.tone === 'caution' ? 'caution' : 'info', 18)}<p><strong>${block.tone === 'caution' ? 'Caution · ' : ''}${esc(block.label)}</strong><br>${esc(block.text)}</p></div>`;
    }
    if (block.type === 'list' && Array.isArray(block.items)) {
      const items = block.items.filter(item => typeof item === 'string' && (!streaming || item.trim()));
      if (!items.length) return '';
      return `<ul>${items.map(item => `<li>${esc(item)}</li>`).join('')}</ul>`;
    }
    if (block.type === 'example') {
      if (typeof block.question !== 'string' || typeof block.explanation !== 'string') return '';
      return `<h3>${esc(block.question)}</h3><p>${esc(block.explanation)}</p>`;
    }
    if (block.type === 'table' && Array.isArray(block.columns) && Array.isArray(block.rows)) {
      const columns = block.columns.filter(cell => typeof cell === 'string');
      const rows = block.rows.filter(row => Array.isArray(row) && row.every(cell => typeof cell === 'string') && (!streaming || row.length === columns.length));
      if (!columns.length || (streaming && !rows.length)) return '';
      return `<div class="lesson-table"><table class="bond-table"><thead><tr>${columns.map(cell => `<th scope="col">${esc(cell)}</th>`).join('')}</tr></thead><tbody>${rows.map(row => `<tr>${row.map(cell => `<td>${esc(cell)}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`;
    }
    if (block.type === 'image' && !streaming && safe_media_src(block.src)) {
      const caption = typeof block.caption === 'string' ? block.caption : '';
      const credit = typeof block.credit === 'string' ? block.credit : '';
      const credit_name = credit || (typeof block.license === 'string' ? block.license : '');
      const credit_html = credit_name ? (safe_link_url(block.sourceUrl) ? `<a href="${esc(block.sourceUrl)}" target="_blank" rel="noopener noreferrer">${esc(credit_name)}</a>` : esc(credit_name)) : '';
      const meta = [caption ? esc(caption) : '', credit_html].filter(Boolean).join(' · ');
      return `<figure class="lesson-figure"><img src="${esc(block.src)}" alt="${esc(typeof block.alt === 'string' && block.alt ? block.alt : caption || 'Reference image')}" loading="lazy" decoding="async" referrerpolicy="no-referrer">${meta ? `<figcaption>${meta}</figcaption>` : ''}</figure>`;
    }
    if (block.type === 'html' && typeof block.html === 'string' && block.html.trim() && (!streaming || /<\/html>/i.test(block.html))) {
      const title = typeof block.title === 'string' && block.title.trim() ? block.title.trim() : 'Interactive example';
      const caption = typeof block.caption === 'string' ? block.caption : '';
      const height = Math.max(240, Math.min(640, Number.isFinite(Number(block.height)) ? Math.round(Number(block.height)) : 420));
      return `<figure class="interactive-embed"><div class="interactive-head"><span class="interactive-title"><span class="interactive-mark" aria-hidden="true"></span>${esc(title)}</span><small>Interactive</small></div><iframe sandbox="allow-scripts" srcdoc="${esc(interactive_document(block.html, title))}" title="${esc(title)}" height="${height}" scrolling="auto" loading="lazy" referrerpolicy="no-referrer"></iframe>${caption ? `<figcaption>${esc(caption)}</figcaption>` : ''}</figure>`;
    }
    return '';
  }).join('');
  const title = typeof value.title === 'string' ? value.title : '';
  const intro = legacy ? string(value.summary) : string(value.introduction);
  const sections = (Array.isArray(value.sections) ? value.sections : []).filter(section => section && typeof section === 'object').map(section => {
    const heading = typeof section.heading === 'string' ? section.heading : '';
    const body = blocks(section);
    if (streaming && !heading.trim() && !body) return '';
    return `${heading || !streaming ? `<h3>${esc(heading)}</h3>` : ''}${body}`;
  }).join('');
  const terms = Array.isArray(value.terms) ? value.terms.filter(term => typeof term === 'string' && (!streaming || term.trim())) : [];
  const questions = Array.isArray(value.questions) ? value.questions.filter(item => item && typeof item === 'object' && typeof item.question === 'string' && (!streaming || typeof item.answer === 'string')).map(item => `<details><summary>${esc(item.question)}</summary><p>${esc(string(item.answer))}</p></details>`).join('') : '';
  const flashcards = Array.isArray(value.flashcards) ? value.flashcards.filter(card => card && typeof card === 'object' && typeof card.question === 'string' && card.question.trim() && (!streaming || typeof card.answer === 'string')).map(card => `<details class="lesson-flashcard"><summary>${esc(card.question)}</summary><p>${esc(string(card.answer))}</p>${typeof card.tag === 'string' && card.tag.trim() ? `<small>${esc(card.tag.trim())}</small>` : ''}</details>`).join('') : '';
  const flashcards_html = flashcards ? `<h3>Flashcards</h3><div class="lesson-flashcards">${flashcards}</div>` : '';
  const sources = Array.isArray(value.sources) ? value.sources.filter(item => item && typeof item === 'object' && safe_link_url(item.url)) : [];
  const sources_html = sources.length ? `<h3>Sources consulted</h3><ul class="lesson-sources">${sources.map(item => `<li><a href="${esc(item.url)}" target="_blank" rel="noopener noreferrer">${esc(typeof item.title === 'string' && item.title.trim() ? item.title : item.url)}</a></li>`).join('')}</ul>` : '';
  const head = title || !streaming ? `<h2>${esc(title)}</h2>` : '';
  const intro_html = !streaming || intro ? `<p>${esc(intro)}</p>` : '';
  return `${head}${intro_html}${sections}${terms.length ? `<h3>Important terms</h3><p>${terms.map(esc).join(' · ')}</p>` : ''}${questions ? `<h3>Test your understanding</h3>${questions}` : ''}${flashcards_html}${sources_html}`;
};
const render_answer = raw => {
  let value;
  try { value = JSON.parse(raw); } catch { return `<p>${esc(raw)}</p>`; }
  if (!value || typeof value.title !== 'string' || !Array.isArray(value.sections)) return `<p>${esc(raw)}</p>`;
  return render_lesson(value, false);
};
const render_streaming_answer = raw => {
  const trimmed = typeof raw === 'string' ? raw.trimStart() : '';
  const likely_json = trimmed.startsWith('{') || trimmed.startsWith('```');
  const value = parse_partial_json(raw);
  if (!value) return likely_json ? stream_skeleton() : `<p>${esc(typeof raw === 'string' ? raw : '')}</p>`;
  if (typeof value.title !== 'string' && !Array.isArray(value.sections)) return stream_skeleton();
  return render_lesson(value, true) || stream_skeleton();
};
const lesson_topic_from = text => {
  try {
    const value = JSON.parse(text);
    if (value && typeof value.title === 'string' && value.title.trim()) return value.title.trim().slice(0, 4000);
  } catch {}
  return '';
};
const message_study_topic = (session, index) => {
  const messages = session?.messages || [];
  const message = messages[index];
  const title = message?.who === 'assistant' ? lesson_topic_from(message.text) : '';
  if (title) return title;
  for (let i = index - 1; i >= 0; i--) {
    const prior = messages[i];
    if (prior?.who === 'user' && typeof prior.text === 'string' && prior.text.trim()) return prior.text.trim().slice(0, 4000);
  }
  const fallback = typeof session?.title === 'string' && session.title.trim() && session.title !== 'New chat' ? session.title.trim() : '';
  return fallback.slice(0, 4000);
};
const message_has_flashcards = message => {
  try {
    const value = JSON.parse(message?.text || '');
    return Array.isArray(value?.flashcards) && value.flashcards.length >= 10;
  } catch { return false; }
};
messageView = (message, index) => {
  if (message.who === 'user') return `<div class="message user"><div class="user-text">${esc(message.text)}</div></div>`;
  if (message.who === 'status') {
    const phase = message.phase === 'researching' ? 'researching' : message.phase === 'generating' ? 'generating' : /research|search/i.test(message.text) ? 'researching' : 'generating';
    return `<div class="message assistant status-message" data-phase="${phase}" role="status" aria-live="polite"><span class="thinking-dot" aria-hidden="true"></span><span class="thinking-text">${esc(message.text)}</span>${phase === 'generating' ? '<span class="thinking-line" aria-hidden="true"></span>' : ''}</div>`;
  }
  if (message.who === 'error') return `<div class="message assistant" role="alert">${esc(message.text)}</div>`;
  if (message.streaming) return `<article class="message assistant streaming-message"><div class="assistant-id"><span class="mini-mark">${mark(22)}</span>PageLM<span class="stream-state">Writing</span></div><div class="lesson streaming-lesson">${render_streaming_answer(message.text)}<span class="stream-cursor" aria-hidden="true"></span></div></article>`;
  const topic = message_study_topic(state.sessions.find(session => Array.isArray(session.messages) && session.messages.includes(message)) || active(), index);
  const cards_ready = message_has_flashcards(message);
  return `<article class="message assistant"><div class="assistant-id"><span class="mini-mark">${mark(22)}</span>PageLM</div><div class="lesson">${render_answer(message.text)}</div><div class="msg-actions"><button data-copy-answer="${index}">${icon('copy', 15)} Copy</button><button data-save-answer="${index}">${icon('notes', 15)} Save to notes</button><button data-route="cards" data-study-topic="${esc(topic)}"${cards_ready ? ' data-study-ready="1"' : ''}>${icon('card', 15)} ${cards_ready ? 'Flashcards ready' : 'Flashcards'}</button><button data-route="quiz" data-study-topic="${esc(topic)}">${icon('quiz', 15)} Quiz</button></div></article>`;
};
answerText = message => {
  let value;
  try { value = JSON.parse(message.text); } catch { return message.text; }
  if (!value || typeof value.title !== 'string' || !Array.isArray(value.sections)) return message.text;
  const text = value => typeof value === 'string' ? value : '';
  const list = value => Array.isArray(value) ? value.filter(item => typeof item === 'string') : [];
  const lines = [value.title, text(value.introduction) || text(value.summary)];
  for (const section of value.sections) {
    if (!section || typeof section !== 'object') continue;
    lines.push(text(section.heading));
    if (!Array.isArray(section.blocks)) {
      lines.push(...list(section.paragraphs), ...list(section.key_points).map(item => `- ${item}`));
      continue;
    }
    for (const block of section.blocks) {
      if (!block || typeof block !== 'object') continue;
      if (block.type === 'paragraph') lines.push(text(block.text));
      if (block.type === 'callout') lines.push(`${block.tone === 'caution' ? 'Caution · ' : ''}${text(block.label)}: ${text(block.text)}`);
      if (block.type === 'list') lines.push(list(block.items).map(item => `- ${item}`).join('\n'));
      if (block.type === 'example') lines.push([text(block.question), text(block.explanation)].filter(Boolean).join('\n'));
      if (block.type === 'table' && Array.isArray(block.rows)) lines.push([list(block.columns), ...block.rows.filter(Array.isArray).map(list)].map(row => row.join(' | ')).join('\n'));
      if (block.type === 'image') lines.push(`[Image: ${text(block.caption) || text(block.alt) || 'Reference image'}]`);
      if (block.type === 'html') lines.push(`[Interactive example: ${text(block.title) || 'Interactive example'}]${text(block.caption) ? `\n${text(block.caption)}` : ''}`);
    }
  }
  const terms = list(value.terms);
  if (terms.length) lines.push(`Important terms: ${terms.join(' · ')}`);
  if (Array.isArray(value.questions) && value.questions.length) {
    lines.push('Test your understanding');
    for (const item of value.questions) if (item && typeof item === 'object') lines.push([text(item.question), text(item.answer)].filter(Boolean).join('\n'));
  }
  if (Array.isArray(value.flashcards) && value.flashcards.length) {
    lines.push('Flashcards');
    for (const card of value.flashcards) if (card && typeof card === 'object') lines.push(`Question: ${text(card.question)}\nAnswer: ${text(card.answer)}${text(card.tag) ? `\nTag: ${text(card.tag)}` : ''}`);
  }
  if (Array.isArray(value.sources)) {
    const sources = value.sources.filter(item => item && typeof item === 'object' && safe_link_url(item.url));
    if (sources.length) lines.push(`Sources consulted\n${sources.map(item => `- ${text(item.title) || item.url} (${item.url})`).join('\n')}`);
  }
  return lines.filter(Boolean).join('\n\n');
};

historyList = (filter = '') => state.sessions.filter(session => session.messages.length && session.title.toLowerCase().includes(filter.toLowerCase())).map(session => `<div class="library-row history-row"><button class="row" data-session="${esc(session.id)}"><span class="row-icon">${icon('learn', 20)}</span><span class="grow"><h3>${esc(session.title)}</h3><p>Learning session</p></span><span class="stamp">${esc(session.when)}</span>${icon('chevron', 17)}</button><button class="icon-button" data-delete-chat="${esc(session.id)}" aria-label="Delete ${esc(session.title)}" title="Delete session" ${session.pending || deleting_chats.has(session.id) ? 'disabled' : ''}>${icon('trash', 17)}</button></div>`).join('') || '<p style="color:#aaa;padding:14px 0">No matching sessions.</p>';

const refresh_sessions = async () => {
  const revision = ++session_revision;
  try {
    const response = await fetch('/chats', { cache: 'no-store' });
    if (!response.ok) throw new Error('Could not load sessions.');
    const data = await response.json();
    if (revision !== session_revision) return;
    if (!Array.isArray(data.chats)) throw new Error('Could not load sessions.');
    setup_required_flag = data.setupRequired === true;
    if (setup_required_flag && !setup_skipped) void load_setup_page();
    const existing = new Map(state.sessions.map(session => [session.id, session]));
    const saved = data.chats.map(chat => existing.get(chat.id) || { id: chat.id, title: chat.title, when: new Date(chat.at).toLocaleDateString(), messages: [{ who: 'status', text: 'Loading session…' }], unloaded: true });
    const local = state.sessions.filter(session => session.pending || !session.messages.length);
    state.sessions = [...local.filter(session => !saved.some(item => item.id === session.id)), ...saved];
  } catch (error) {
    if (revision === session_revision) throw error;
  }
};

openSession = async session_id => {
  if (deleting_chats.has(session_id)) return;
  const session = state.sessions.find(item => item.id === session_id);
  if (!session) return;
  if (session.pending) { opening++; activateSession(session_id); go('learn', { latest: true }); return; }
  const request = ++opening;
  try {
    const response = await fetch(`/chats/${encodeURIComponent(session_id)}`, { cache: 'no-store' });
    if (!response.ok) throw new Error('Could not open this session.');
    const data = await response.json();
    if (!Array.isArray(data.messages)) throw new Error('Could not open this session.');
    if (request !== opening || !state.sessions.includes(session)) return;
    const stream = data.stream ? chat_stream(data.stream, session_id) : null;
    session.messages = data.messages.map(item => ({ who: item.role === 'user' ? 'user' : 'assistant', text: String(item.content), ...(Number.isSafeInteger(item.seq) ? { seq: item.seq } : {}) }));
    session.documents = Array.isArray(data.documents) ? data.documents.filter(item => item && typeof item.filename === 'string' && /^[a-f0-9-]{36}$/i.test(item.id)) : [];
    session.before = data.before;
    session.unloaded = false;
    if (stream) {
      session.pending = true;
      session.messages.push({ who: 'status', text: 'Generating answer…', phase: 'generating' });
      try { watch_chat(session, stream); }
      catch (error) { session.pending = false; session.messages = session.messages.filter(message => message.who !== 'status'); throw error; }
    } else if (session.messages.at(-1)?.who === 'user') session.messages.push({ who: 'error', text: 'No response was saved for the last question. You can try again.' });
    activateSession(session_id); go('learn', { latest: true });
  } catch { if (request === opening) toast('Could not open this session.'); }
};

const original_restore = restoreLocation;
window.removeEventListener('popstate', original_restore);
restoreLocation = () => {
  opening++;
  const destination = locationRoute();
  state.route = destination.route; state.sidebarOpen = false; state.contextOpen = false;
  if (destination.route === 'learn') {
    const blank = state.sessions.find(session => !session.messages.length && !session.pending);
    const session = destination.session || blank?.id;
    if (session) activateSession(session);
    else { const fresh = { id: id(), title: 'New chat', when: 'Now', messages: [] }; state.sessions.unshift(fresh); activateSession(fresh.id); }
  }
  render({ resetScroll: true, latest: destination.route === 'learn' && !!destination.session });
  if (state.route === 'learn' && active().unloaded) void openSession(active().id);
};
window.addEventListener('popstate', restoreLocation);

newSession = () => {
  opening++;
  stashDraft();
  const blank = state.sessions.find(session => !session.messages.length && !session.pending);
  const session = blank || { id: id(), title: 'New chat', when: 'Now', messages: [] };
  state.sessions = [session, ...state.sessions.filter(item => item !== session && (item.messages.length || item.pending))];
  activateSession(session.id); save(); go('learn', { focus: window.innerWidth > 740 });
};

addFiles = (files, target) => {
  if (target !== 'attach') return original_add_files(files, target);
  if (active().pending) return;
  const types = { txt: 'text/plain', md: 'text/markdown', pdf: 'application/pdf', docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' };
  const selected = Array.from(files);
  if (state.attachments.length + selected.length > 4) return toast('Choose up to four files.');
  const normalized = [];
  for (const file of selected) {
    const mime = types[file.name.split('.').pop().toLowerCase()];
    if (!mime || !file.size || file.size > 1048576) return toast('Choose PDF, DOCX, TXT or Markdown files up to 1 MB.');
    const value = file.type === mime ? file : new File([file], file.name, { type: mime, lastModified: file.lastModified });
    normalized.push({ file: value, toString: () => value.name });
  }
  state.attachments.push(...normalized);
  render({ keep: true });
};

const chat_stream = (stream, chat_id) => {
  const url = new URL(stream, location.href);
  if (url.origin !== location.origin || url.pathname !== '/ws/chat' || url.searchParams.get('chatId') !== chat_id || !/^[a-f0-9-]{36}$/i.test(url.searchParams.get('jobId') || '')) throw new Error('Invalid answer stream.');
  url.protocol = url.protocol === 'https:' ? 'wss:' : 'ws:';
  return url;
};
const chat_error_message = item => {
  if (item?.error === 'embedding storage full') return 'Document search storage is full. Remove an attachment or ask the administrator to increase the limit.';
  if (item?.error === 'memory storage full') return 'LongMemory is full. Clear memory or turn it off to continue.';
  if (item?.code === 'auth') return 'The model provider rejected the API key. Check your key in AI models.';
  if (item?.code === 'rate_limit') return 'The model provider is rate limiting requests. Wait a moment and try again.';
  if (item?.code === 'not_found') return 'The selected model or endpoint was not found. Check your model settings.';
  if (item?.code === 'unavailable') return 'The model provider is temporarily unavailable. Try again shortly.';
  if (item?.code === 'network') return 'Could not reach the model provider. Check your connection and endpoint settings.';
  if (item?.code === 'incomplete') return 'The model response stopped before it was complete. Try a shorter question or another model.';
  if (item?.code === 'invalid') return 'The model returned an answer in an unexpected format. Try again or switch models.';
  if (item?.code === 'request') return 'The model provider rejected the request. Check your model settings or try a different model.';
  return 'Could not generate the answer. Check your model settings.';
};
const stop_stream_paint = session => {
  if (session.stream_paint) { clearTimeout(session.stream_paint); delete session.stream_paint; }
};
const paint_streaming_lesson = session => {
  session.stream_paint = null;
  if (state.active !== session.id || state.route !== 'learn') return;
  const draft = session.messages.find(message => message.streaming);
  if (!draft) return;
  const lesson = typeof document !== 'undefined' && document.querySelector ? document.querySelector('.streaming-lesson') : null;
  if (!lesson) { render({ keep: true }); return; }
  const box = typeof document !== 'undefined' && document.getElementById ? document.getElementById('conversationScroll') : null;
  const follow = !box || box.scrollHeight - box.scrollTop - box.clientHeight < 160;
  lesson.innerHTML = `${render_streaming_answer(draft.text)}<span class="stream-cursor" aria-hidden="true"></span>`;
  if (follow && box) box.scrollTop = box.scrollHeight;
};
const schedule_stream_paint = session => {
  if (session.stream_paint) return;
  session.stream_paint = setTimeout(() => paint_streaming_lesson(session), 16);
};
const watch_chat = (session, url) => {
  const ws = new WebSocket(url);
  session.socket = ws;
  let answered = false, failed = false, error_received = false;
  const clear_draft = () => {
    stop_stream_paint(session);
    const had = session.messages.some(message => message.streaming);
    if (had) session.messages = session.messages.filter(message => !message.streaming);
    return had;
  };
  ws.onmessage = event => {
    if (!state.sessions.includes(session)) return;
    try {
      const item = JSON.parse(event.data);
      if (item.type === 'token') {
        if (item.reset === true) {
          const had = clear_draft();
          if (had && state.active === session.id && state.route === 'learn') render({ keep: true });
          return;
        }
        if (typeof item.text !== 'string' || !item.text || answered || error_received) return;
        let draft = session.messages.find(message => message.streaming);
        const created = !draft;
        if (!draft) { draft = { who: 'assistant', text: '', streaming: true }; session.messages.push(draft); }
        draft.text += item.text;
        if (state.active === session.id && state.route === 'learn') {
          if (created) render({ keep: true });
          else schedule_stream_paint(session);
        }
        return;
      }
      if (item.type === 'phase' && typeof item.value === 'string') {
        const label = item.value === 'researching' ? 'Searching the web…' : item.value === 'generating' ? 'Generating answer…' : item.value === 'upload_start' ? 'Reading your files…' : '';
        const phase = item.value === 'researching' ? 'researching' : item.value === 'generating' || item.value === 'upload_start' ? 'generating' : '';
        if (label) {
          const existing = session.messages.find(message => message.who === 'status');
          if (existing) { existing.text = label; existing.phase = phase; }
          else if (!answered && !error_received && !session.messages.some(message => message.who === 'error')) session.messages.push({ who: 'status', text: label, phase });
        }
      }
      if (item.type === 'user' && Number.isSafeInteger(item.seq) && typeof item.text === 'string' && !session.messages.some(message => message.who === 'user' && message.seq === item.seq)) {
        const local = [...session.messages].reverse().find(message => message.who === 'user' && message.seq === undefined && message.text === item.text);
        if (local) local.seq = item.seq;
        else {
          const status = session.messages.findIndex(message => message.who === 'status');
          session.messages.splice(status < 0 ? session.messages.length : status, 0, { who: 'user', text: item.text, seq: item.seq });
        }
      }
      if (item.type === 'answer' && typeof item.answer === 'string') {
        answered = true; stop_stream_paint(session);
        session.messages = session.messages.filter(message => message.who !== 'status' && !message.streaming);
        const last = session.messages.at(-1);
        if (last?.who !== 'assistant' || last.text !== item.answer) session.messages.push({ who: 'assistant', text: item.answer });
      }
      if (item.type === 'error') {
        failed = true; error_received = true; stop_stream_paint(session);
        session.messages = session.messages.filter(message => message.who !== 'status' && !message.streaming);
        session.messages.push({ who: 'error', text: chat_error_message(item) });
      }
      if (state.active === session.id && state.route === 'learn') render({ keep: true });
    } catch { failed = true; ws.close(); }
  };
  ws.onerror = () => { failed = true; };
  ws.onclose = () => {
    if (session.socket === ws) delete session.socket;
    if (!state.sessions.includes(session)) return;
    session.pending = false; stop_stream_paint(session);
    session.messages = session.messages.filter(message => message.who !== 'status' && !message.streaming);
    if (!answered && !error_received) session.messages.push({ who: 'error', text: failed ? 'The answer connection was interrupted. Reopen the session to check its progress.' : 'The connection closed before an answer arrived.' });
    if (state.active === session.id && state.route === 'learn') render({ keep: true });
    void refresh_sessions().then(() => renderNav()).catch(() => {});
  };
};

send = async () => {
  const session = active(), question = state.draft.trim();
  if (session.pending || deleting_chats.has(session.id) || deleting_documents.has(session.id) || (!question && !state.attachments.length)) return;
  opening++;
  const q = question || 'Review the attached material';
  const attachments = [...state.attachments], mode = state.mode, length = state.length, memory = memory_enabled, web = web_enabled;
  session.pending = true; render({ keep: true });
  try {
    await ensure_session();
    const saved = /^[a-f0-9-]{36}$/i.test(session.id);
    const form = new FormData();
    form.set('q', q);
    form.set('mode', mode); form.set('length', length);
    if (memory) form.set('memory', 'true');
    form.set('web', web ? 'true' : 'false');
    if (saved) form.set('chatId', session.id);
    for (const item of attachments) form.append('files', item.file);
    const response = await fetch('/chat', attachments.length ? { method: 'POST', body: form } : { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ q, mode, length, web, ...(memory ? { memory: true } : {}), ...(saved ? { chatId: session.id } : {}) }) });
    if (!response.ok) {
      const data = [409, 429].includes(response.status) ? await response.json().catch(() => ({})) : {};
      throw new Error(data.error === 'chat busy' ? 'Chat generation is busy. Wait for a response and try again.' : data.error === 'chat limit reached' ? 'This session has reached its chat limit.' : data.error === 'document limit reached' ? 'This chat holds up to eight attachments. Remove one before adding another.' : data.error === 'document storage full' ? 'This chat’s attachment storage is full. Remove an attachment before adding another.' : 'Could not start the answer. Check your files and model settings.');
    }
    const data = await response.json();
    const url = chat_stream(data.stream, data.chatId);
    const previous = session.id;
    session.id = data.chatId; session.title = session.messages.length ? session.title : q.slice(0, 68); session.when = 'Now';
    const duplicates = state.sessions.filter(item => item !== session && item.id === session.id);
    state.sessions = state.sessions.filter(item => item === session || item.id !== session.id);
    for (const duplicate of duplicates) duplicate.socket?.close();
    if (Array.isArray(data.documents)) session.documents = data.documents.filter(item => item && typeof item.filename === 'string' && /^[a-f0-9-]{36}$/i.test(item.id));
    if (state.active === previous) { state.active = session.id; state.draft = ''; state.attachments = []; }
    drafts.delete(previous);
    session.messages.push({ who: 'user', text: q }, { who: 'status', text: 'Generating answer…', phase: 'generating' });
    if (state.active === session.id && state.route === 'learn') { historyPush('learn/' + encodeURIComponent(session.id)); render({ latest: true }); }
    watch_chat(session, url);
  } catch (error) {
    session.pending = false;
    session.messages = session.messages.filter(message => message.who !== 'status');
    if (state.active === session.id && state.route === 'learn') render({ keep: true });
    toast(error instanceof Error ? error.message : 'Could not start the answer.');
  }
};

const ready = refresh_sessions().then(() => {
  render({ keep: true });
  const destination = locationRoute();
  if (destination.route === 'learn' && destination.session) void openSession(destination.session);
}).catch(error => { toast(error.message); throw error; });
void ready.catch(() => {});
let session_retry = null;
const ensure_session = () => ready.catch(() => {
  if (!session_retry) session_retry = refresh_sessions().catch(error => { session_retry = null; throw error; });
  return session_retry;
});
render();

let card_rows = [], cards_loaded = false, cards_loading = false, cards_reload_pending = false, card_error = '';
let card_draft = { question: '', answer: '', tag: '' }, card_import_draft = '';
let card_topic = '', card_generating = false, card_generation_error = '', card_notice = '';
const stored_card_ratings = stored('card-ratings', {});
let card_ratings = stored_card_ratings && typeof stored_card_ratings === 'object' && !Array.isArray(stored_card_ratings) ? stored_card_ratings : {};
const save_card_ratings = () => {
  const ratings = Object.create(null);
  card_rows.forEach((card, index) => {
    if (['Again', 'Hard', 'Good', 'Easy'].includes(state.ratings[index])) ratings[card.id] = state.ratings[index];
  });
  card_ratings = ratings;
  try { localStorage.setItem('pagelm-access-card-ratings', JSON.stringify(ratings)); } catch {}
};
const save_before_card_ratings = save;
save = () => { save_before_card_ratings(); if (cards_loaded) save_card_ratings(); };
deck.splice(0);
state.card = 0; state.ratings = {};
const original_go = go;
const load_cards = async () => {
  if (cards_loading) { cards_reload_pending = true; return; }
  cards_loading = true; card_error = '';
  if (state.route === 'cards') render({ keep: true });
  try {
    await ensure_session();
    const response = await fetch('/flashcards', { cache: 'no-store' });
    if (!response.ok) throw new Error('Could not load flashcards.');
    const data = await response.json();
    if (!Array.isArray(data.flashcards)) throw new Error('Could not load flashcards.');
    card_rows = data.flashcards.slice();
    // Scheduled decks show due cards first; unscheduled decks keep their original order.
    if (card_rows.some(card => typeof card.due === 'number')) {
      const due_rank = card => typeof card.due === 'number' ? card.due : 0;
      card_rows.sort((a, b) => due_rank(a) - due_rank(b));
    }
    deck.splice(0, deck.length, ...card_rows.map(card => [card.question, card.answer]));
    state.card = Math.min(state.card, Math.max(0, deck.length - 1));
    state.ratings = {};
    card_rows.forEach((card, index) => {
      if (Object.hasOwn(card_ratings, card.id) && ['Again', 'Hard', 'Good', 'Easy'].includes(card_ratings[card.id])) state.ratings[index] = card_ratings[card.id];
    });
    state.revealed = false; cards_loaded = true; save_card_ratings();
  } catch { card_error = 'Could not load your flashcards. Try again.'; }
  finally {
    cards_loading = false;
    if (cards_reload_pending) { cards_reload_pending = false; void load_cards(); }
    else if (state.route === 'cards') render({ keep: true });
  }
};
const generate_cards = async raw_topic => {
  const topic = String(raw_topic || '').trim().slice(0, 4000);
  if (!topic || card_generating) return;
  card_topic = topic; card_generating = true; card_generation_error = ''; card_notice = '';
  if (state.route === 'cards') render({ keep: true });
  let added = false;
  try {
    await ensure_session();
    const response = await fetch('/flashcards/generate', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ topic }) });
    if (!response.ok) throw new Error(response.status === 429 ? 'Another flashcard deck is already being generated. Wait for it to finish.' : 'Could not start flashcard generation.');
    const data = await response.json(), url = new URL(data.stream, location.href);
    if (url.origin !== location.origin || url.pathname !== '/ws/flashcards' || url.searchParams.get('flashcardsId') !== data.jobId || !/^[a-f0-9-]{36}$/i.test(data.jobId)) throw new Error('Invalid flashcard stream.');
    url.protocol = url.protocol === 'https:' ? 'wss:' : 'ws:';
    await new Promise((resolve, reject) => {
      const socket = new WebSocket(url);
      let settled = false, received = false;
      const complete = error => { if (settled) return; settled = true; if (error) reject(error); else resolve(); };
      socket.onmessage = event => {
        try {
          const value = JSON.parse(event.data);
          if (value.type === 'error') {
            complete(new Error(value.error === 'flashcard limit reached' ? 'Flashcard limit reached. Delete some cards first.' : 'Could not generate flashcards. Check your model settings.'));
            socket.close();
            return;
          }
          if (value.type !== 'flashcards') return;
          if (!Array.isArray(value.flashcards) || value.flashcards.length < 10 || !value.flashcards.every(card => card && typeof card.question === 'string' && typeof card.answer === 'string' && typeof card.tag === 'string')) {
            throw new Error('The generated deck was incomplete. Try again.');
          }
          received = true; added = true;
          const count = Number(value.imported) || value.flashcards.length;
          card_notice = `Added ${count} cards about “${topic}” to your deck.`;
        } catch (error) {
          complete(error instanceof Error ? error : new Error('Could not read the generated flashcards.'));
          socket.close();
        }
      };
      socket.onerror = () => complete(new Error('The flashcard connection was interrupted.'));
      socket.onclose = () => complete(received ? null : new Error('The connection closed before the deck was ready.'));
    });
  } catch (error) {
    card_generation_error = error instanceof Error ? error.message : 'Could not generate flashcards.';
  } finally {
    card_generating = false;
    if (added) { state.card = 0; cards_loaded = false; await load_cards(); }
    else if (state.route === 'cards') render({ keep: true });
  }
};
go = (route, options = {}) => {
  opening++;
  original_go(route, options);
  if (route === 'cards' && !cards_loaded) void load_cards();
};

const card_due_label = card => {
  if (!card || typeof card.due !== 'number') return 'New card · not scheduled yet';
  if (card.due <= Date.now()) return 'Due for review now';
  const days = Math.max(1, Math.ceil((card.due - Date.now()) / 86400000));
  return `Next review in ${days} day${days === 1 ? '' : 's'}`;
};
const parse_card_line = line => {
  if (line.includes('\t')) return line.split('\t').map(cell => cell.trim());
  const cells = [];
  let cell = '', quoted = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (quoted) {
      if (ch === '"') { if (line[i + 1] === '"') { cell += '"'; i++; } else quoted = false; }
      else cell += ch;
    } else if (ch === '"') quoted = true;
    else if (ch === ',') { cells.push(cell.trim()); cell = ''; }
    else cell += ch;
  }
  cells.push(cell.trim());
  return cells;
};
const parse_card_import = text => {
  const trimmed = String(text || '').trim();
  if (!trimmed) return [];
  const shape = item => {
    if (Array.isArray(item)) return { question: String(item[0] ?? '').trim(), answer: String(item[1] ?? '').trim(), tag: String(item[2] ?? '').trim() || 'Imported' };
    return {
      question: String(item?.question ?? item?.front ?? '').trim(),
      answer: String(item?.answer ?? item?.back ?? '').trim(),
      tag: String(item?.tag ?? item?.tags ?? '').trim() || 'Imported'
    };
  };
  if (trimmed.startsWith('[') || trimmed.startsWith('{')) {
    try {
      const value = JSON.parse(trimmed);
      const list = Array.isArray(value) ? value : Array.isArray(value?.cards) ? value.cards : [];
      return list.map(shape).filter(card => card.question && card.answer);
    } catch { return []; }
  }
  return trimmed.split(/\r?\n/).map(line => line.trim()).filter(Boolean).map(line => shape(parse_card_line(line)))
    .filter(card => card.question && card.answer && !/^(question|front)$/i.test(card.question));
};
const card_csv = () => {
  const quote = value => {
    const text = String(value ?? '');
    return /[",\n]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text;
  };
  return ['Question,Answer,Tag', ...card_rows.map(card => [quote(card.question), quote(card.answer), quote(card.tag)].join(','))].join('\n');
};
cards = () => {
  const card = card_rows[state.card], reviewed = Object.keys(state.ratings).length;
  const due = card_rows.filter(item => typeof item.due !== 'number' || item.due <= Date.now()).length;
  const generator = `<form id="liveCardGenerateForm" class="inline-form card-generator"><input name="topic" aria-label="Flashcard topic" placeholder="Topic or question to turn into flashcards" maxlength="4000" value="${esc(card_topic)}" required ${card_generating ? 'disabled' : ''}><button class="action primary" type="submit" ${card_generating ? 'disabled' : ''}>${card_generating ? 'Generating…' : 'Generate 10+ cards'}</button></form>${card_generation_error ? `<p role="alert">${esc(card_generation_error)}</p>` : card_notice ? `<p class="study-notice" role="status">${esc(card_notice)}</p>` : ''}`;
  const review = cards_loading ? '<p role="status">Loading flashcards…</p>' : card ? `${ledProgress(deck.length, deck.map((_, i) => Object.hasOwn(state.ratings, i)), 'Cards reviewed')}<div class="quiz-counters"><span>${reviewed} / ${deck.length} reviewed</span><span>${due} due today</span><span>Card ${state.card + 1} · ${esc(card.tag)}</span></div><button class="recall-card texture-surface ${state.revealed ? 'revealed' : ''}" data-action="flip" aria-label="${state.revealed ? 'Show question' : 'Reveal answer'}"><span class="recall-top"><span class="card-index">${String(state.card + 1).padStart(2, '0')} / ${String(deck.length).padStart(2, '0')} · ${state.revealed ? 'ANSWER' : 'QUESTION'}</span></span><strong>${esc(state.revealed ? card.answer : card.question)}</strong><small>${state.revealed ? 'Tap to see question' : 'Tap to reveal answer'}</small></button><div class="rating-set">${['Again', 'Hard', 'Good', 'Easy'].map(label => `<button data-rate="${label}" ${state.revealed ? '' : 'disabled'}>${label}</button>`).join('')}</div><div class="recall-schedule"><span>${esc(card_due_label(card))}</span>${Number.isFinite(card.reps) && card.reps > 0 ? `<span>Reviewed ${esc(card.reps)} time${card.reps === 1 ? '' : 's'}</span>` : ''}</div><div class="bottom-actions">${button('Previous', 'card-prev', 'left', 'secondary')}${button('Delete card', 'delete-live-card', 'trash', 'secondary')}${button('Next', 'card-next', 'right', 'primary')}</div>` : '<p>No flashcards yet. Generate a deck from a topic above, or add one below.</p>';
  const tools = `<details class="card-tools"><summary>Import or export deck</summary><form id="liveCardImportForm" class="live-card-form"><label>Paste cards (CSV, TSV or JSON)<textarea class="editor" name="cards" maxlength="200000" placeholder="Question, Answer, Tag&#10;Why is the sky blue?, Rayleigh scattering, Physics">${esc(card_import_draft)}</textarea></label><div class="bottom-actions"><button class="action secondary" type="submit" ${cards_loading ? 'disabled' : ''}>Import cards</button><button class="action secondary" type="button" data-card-export disabled="${card_rows.length ? 'false' : 'true'}">Export CSV</button></div><small>Each row needs a question and answer; tag defaults to Imported. Up to 500 cards per import.</small></form></details>`;
  return page(back() + `<div class="practice-shell">${head('Flashcards', 'Active recall')}${generator}${card_error ? `<p role="alert">${esc(card_error)}</p>${button('Try again', 'reload-live-cards', '', 'secondary')}` : ''}${review}<div class="section-title">Add a card</div><form id="liveCardForm" class="live-card-form"><label>Question<textarea class="editor" name="question" maxlength="10000" required>${esc(card_draft.question)}</textarea></label><label>Answer<textarea class="editor" name="answer" maxlength="10000" required>${esc(card_draft.answer)}</textarea></label><label>Tag<input name="tag" maxlength="200" value="${esc(card_draft.tag)}" required></label><button class="action primary" type="submit" ${cards_loading ? 'disabled' : ''}>Save card</button></form>${tools}</div>`);
};
views.cards = cards;
const original_context = contextBody;
contextBody = () => {
  if (state.contextTab === 'review' && !deck.length) return `<h3>Active recall</h3><p class="hint">Add flashcards to start reviewing.</p>${routeButton('Open flashcards', 'cards', 'card', 'secondary')}${routeButton('Practice quiz', 'quiz', 'quiz', 'secondary')}`;
  if (state.contextTab === 'review') return original_context().replace(`${bank.length} questions`, `${quiz_items.length} questions`);
  const documents = active().documents || [];
  return state.contextTab === 'sources' && documents.length ? `<h3>Attached to this chat</h3>${documents.map(file => `<div class="library-row"><span class="source"><span class="file-icon">${icon('file', 18)}</span><span class="file-text"><b>${esc(file.filename)}</b></span></span><button class="icon-button" data-delete-document="${esc(file.id)}" aria-label="Remove ${esc(file.filename)}" title="Remove attachment" ${active().pending || deleting_documents.has(active().id) ? 'disabled' : ''}>${icon('trash', 17)}</button></div>`).join('')}${original_context()}` : original_context();
};

const original_action = action;
action = name => {
  if (name === 'home' && active().pending && !active().messages.length) { newSession(); return; }
  if (name === 'reload-live-cards') { void load_cards(); return; }
  if (name === 'delete-live-card') {
    const card = card_rows[state.card];
    if (!card || cards_loading || !window.confirm('Delete this flashcard?')) return;
    cards_loading = true; render({ keep: true });
    void fetch(`/flashcards/${encodeURIComponent(card.id)}`, { method: 'DELETE' }).then(response => {
      if (!response.ok) throw new Error('delete failed');
      cards_loading = false; return load_cards();
    }).catch(() => { cards_loading = false; card_error = 'Could not delete the card. Try again.'; if (state.route === 'cards') render({ keep: true }); });
    return;
  }
  original_action(name);
};

document.addEventListener('input', event => {
  const target = event.target;
  if (target.form?.id === 'liveCardForm' && Object.hasOwn(card_draft, target.name)) card_draft[target.name] = target.value;
  if (target.form?.id === 'liveCardImportForm' && target.name === 'cards') card_import_draft = target.value;
  if (target.form?.id === 'liveCardGenerateForm' && target.name === 'topic') card_topic = target.value;
});
document.addEventListener('submit', event => {
  if (event.target.id !== 'liveCardGenerateForm') return;
  event.preventDefault();
  if (card_generating) return;
  const topic = String(new FormData(event.target).get('topic') || '').trim();
  if (!topic) return;
  void generate_cards(topic);
});
document.addEventListener('submit', event => {
  if (event.target.id !== 'liveCardForm') return;
  event.preventDefault();
  if (cards_loading) return;
  const form = new FormData(event.target);
  card_draft = { question: String(form.get('question') || ''), answer: String(form.get('answer') || ''), tag: String(form.get('tag') || '') };
  const submitted = { ...card_draft };
  const question = submitted.question.trim(), answer = submitted.answer.trim(), tag = submitted.tag.trim();
  if (!question || !answer || !tag) return;
  const submit = event.target.querySelector('button[type="submit"]');
  if (submit) submit.disabled = true;
  cards_loading = true;
  void ensure_session().then(() => fetch('/flashcards', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ question, answer, tag }) })).then(response => {
    if (!response.ok) throw new Error('save failed');
    if (Object.keys(submitted).every(key => card_draft[key] === submitted[key])) card_draft = { question: '', answer: '', tag: '' };
    cards_loading = false; state.card = 0; return load_cards();
  }).catch(() => { cards_loading = false; if (submit) submit.disabled = false; toast('Could not save the card. Check the fields and try again.'); });
});
document.addEventListener('submit', event => {
  if (event.target.id !== 'liveCardImportForm') return;
  event.preventDefault();
  if (cards_loading) return;
  const form = new FormData(event.target);
  const text = String(form.get('cards') || '');
  const list = parse_card_import(text);
  if (!list.length) { toast('Paste cards with a question and answer first.'); return; }
  if (list.length > 500) { toast('Import up to 500 cards at a time.'); return; }
  if (list.some(card => card.question.length > 10000 || card.answer.length > 10000 || card.tag.length > 200)) { toast('A card field is too long to import.'); return; }
  const submit = event.target.querySelector('button[type="submit"]');
  if (submit) submit.disabled = true;
  cards_loading = true;
  void ensure_session().then(() => fetch('/flashcards/import', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ cards: list }) })).then(response => {
    if (!response.ok) throw new Error('import failed');
    return response.json();
  }).then(data => {
    card_import_draft = '';
    cards_loading = false;
    toast(`Imported ${Number(data.imported) || list.length} card${list.length === 1 ? '' : 's'}.`);
    return load_cards();
  }).catch(() => { cards_loading = false; if (submit) submit.disabled = false; toast('Could not import the cards. Check the format and try again.'); });
});
if (state.route === 'cards') void load_cards();

let quiz_items = [], quiz_topic = '', quiz_busy = false, quiz_error = '', quiz_checked = {};
state.quiz = { index: 0, answers: {}, checked: false, finished: false, hint: false };
tools.find(item => item[0] === 'podcast')[3] = 'Listen to a generated lesson';
tools.find(item => item[0] === 'transcript')[3] = 'Transcribe a recording';
views.practice = () => {
  const reviewed = deck.map((_, i) => Object.hasOwn(state.ratings, i));
  const checked = quiz_items.map((_, i) => !!quiz_checked[i]);
  return page(head(prefs.layout === 'workspace' ? 'Studio' : 'Practice', 'Your study tools') + `<div class="practice-lead study-practice"><button class="practice-tile texture-surface" data-route="cards"><div class="practice-widget-body"><div class="tile-top">${icon('card', 23)}<span>Flashcards</span></div><div class="tile-bottom"><span class="study-readout">${reviewed.filter(Boolean).length}/${deck.length}</span><p>Cards reviewed</p></div>${ledProgress(deck.length, reviewed, 'Cards reviewed')}</div><span class="widget-arrow">${icon('right', 23)}</span></button><button class="practice-tile secondary texture-surface" data-route="quiz"><div class="practice-widget-body"><div class="tile-top">${icon('quiz', 23)}<span>Practice quiz</span></div><div class="tile-bottom"><span class="study-readout">${checked.filter(Boolean).length}/${quiz_items.length}</span><p>Questions checked</p></div>${ledProgress(quiz_items.length, checked, 'Questions checked')}</div><span class="widget-arrow">${icon('right', 23)}</span></button></div><div class="section-title">Study tools</div><div class="tools-list">${tools.map(([route, label, k, desc]) => `<button class="tool-link" data-route="${route}">${icon(k, 24)}<span><strong>${esc(label)}</strong><small>${esc(desc)}</small></span>${icon('chevron', 15)}</button>`).join('')}</div>`);
};
views.quiz = () => {
  const q = state.quiz, item = quiz_items[q.index];
  const form = `<form id="liveQuizForm" class="inline-form card-generator"><input name="topic" aria-label="Quiz topic" placeholder="What would you like to practise?" maxlength="4000" value="${esc(quiz_topic)}" required ${quiz_busy ? 'disabled' : ''}><button class="action primary" type="submit" ${quiz_busy ? 'disabled' : ''}>${quiz_busy ? 'Generating…' : 'Generate quiz'}</button></form>`;
  const problem = quiz_error ? `<p role="alert">${esc(quiz_error)}</p>` : '';
  if (!item) return page(back() + `<div class="practice-shell">${head('Practice quiz', 'Check your understanding')}${form}${problem}${quiz_busy ? '<p class="study-notice" role="status">Creating questions…</p>' : '<p>Choose a topic to generate a quiz.</p>'}</div>`);
  const score = quiz_items.filter((item, i) => q.answers[i] === item.correct - 1 && quiz_checked[i]).length;
  if (q.finished) return page(back() + `<div class="practice-shell">${head('Session complete', quiz_topic)}${form}${problem}<div class="result-panel texture-surface"><div><div class="result-number">${score}<span style="font-size:.5em;color:#aaa">/${quiz_items.length}</span></div><p>Correct answers</p></div></div><div class="list">${quiz_items.map((item, i) => `<div class="row">${icon(q.answers[i] === item.correct - 1 && quiz_checked[i] ? 'check' : 'close')}<span class="grow"><h3>${esc(item.question)}</h3><p>${esc(item.explanation)}</p></span></div>`).join('')}</div></div>`);
  return page(back() + `<div class="practice-shell">${head('Practice quiz', quiz_topic)}${form}${problem}${ledProgress(quiz_items.length, quiz_items.map((_, i) => !!quiz_checked[i]), 'Questions checked')}<div class="quiz-counters"><span>Question ${q.index + 1} / ${quiz_items.length}</span><span>${Object.keys(quiz_checked).length} checked</span></div><div class="quiz-prompt texture-surface"><h2 class="quiz-question">${esc(item.question)}</h2></div><div class="option-list">${item.options.map((option, i) => `<button class="option ${q.answers[q.index] === i ? 'selected' : ''} ${q.checked ? (i === item.correct - 1 ? 'correct' : q.answers[q.index] === i ? 'wrong' : '') : ''}" data-pick="${i}" aria-pressed="${q.answers[q.index] === i}" ${q.checked ? 'disabled' : ''}><span class="letter">${String.fromCharCode(65 + i)}</span>${esc(option)}</button>`).join('')}</div>${q.checked ? `<div class="feedback" role="status"><b>${q.answers[q.index] === item.correct - 1 ? 'Correct!' : 'Not quite.'}</b>${esc(item.explanation)}</div>` : q.hint ? `<div class="feedback" role="status">${esc(item.hint)}</div>` : ''}<div class="bottom-actions">${button('Previous', 'quiz-prev', 'left', 'secondary', q.index === 0 ? 'disabled' : '')}${button('Hint', 'quiz-hint', 'info', 'secondary', q.checked ? 'disabled' : '')}${q.checked ? button(q.index === quiz_items.length - 1 ? 'See results' : 'Next question', 'quiz-next', 'right', 'primary') : button('Check answer', 'quiz-check', 'check', 'primary', q.answers[q.index] === undefined ? 'disabled' : '')}</div></div>`);
};
const original_quiz_action = quizAction;
quizAction = name => {
  if (state.route !== 'quiz') return original_quiz_action(name);
  const q = state.quiz;
  if (name === 'quiz-check' && q.answers[q.index] !== undefined) { q.checked = true; quiz_checked[q.index] = true; }
  if (name === 'quiz-hint') q.hint = !q.hint;
  if (name === 'quiz-prev') { q.index = Math.max(0, q.index - 1); q.checked = !!quiz_checked[q.index]; q.hint = false; }
  if (name === 'quiz-next') { if (q.index === quiz_items.length - 1) q.finished = true; else q.index++; q.checked = !!quiz_checked[q.index]; q.hint = false; }
  render();
};

const generate_quiz = async raw_topic => {
  const topic = String(raw_topic || '').trim().slice(0, 4000);
  if (!topic || quiz_busy) return;
  quiz_topic = topic; quiz_busy = true; quiz_error = '';
  if (state.route === 'quiz') render({ keep: true });
  try {
    await ensure_session();
    const response = await fetch('/quiz', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ topic }) });
    if (!response.ok) throw new Error('Could not start the quiz.');
    const data = await response.json(), url = new URL(data.stream, location.href);
    if (url.origin !== location.origin || url.pathname !== '/ws/quiz' || url.searchParams.get('quizId') !== data.quizId || !/^[a-f0-9-]{36}$/i.test(data.quizId)) throw new Error('Invalid quiz stream.');
    url.protocol = url.protocol === 'https:' ? 'wss:' : 'ws:';
    const socket = new WebSocket(url); let received = false, failed = false;
    socket.onmessage = event => {
      try {
        const value = JSON.parse(event.data);
        if (value.type === 'error') { failed = true; quiz_error = 'Could not generate the quiz. Check your model settings.'; }
        if (value.type === 'quiz') {
          if (!Array.isArray(value.quiz) || value.quiz.length !== 5 || !value.quiz.every(item => item && typeof item.question === 'string' && Array.isArray(item.options) && item.options.length === 4 && item.options.every(option => typeof option === 'string') && Number.isInteger(item.correct) && item.correct >= 1 && item.correct <= 4 && typeof item.hint === 'string' && typeof item.explanation === 'string')) throw new Error('invalid quiz');
          received = true; quiz_items = value.quiz; quiz_checked = {};
          state.quiz = { index: 0, answers: {}, checked: false, finished: false, hint: false };
        }
        if (state.route === 'quiz') render({ keep: true });
      } catch { failed = true; quiz_error = 'Could not read the generated quiz.'; socket.close(); }
    };
    socket.onerror = () => { failed = true; quiz_error = 'The quiz connection was interrupted.'; };
    socket.onclose = () => { quiz_busy = false; if (!received && !failed) quiz_error = 'The connection closed before the quiz was ready.'; if (state.route === 'quiz') render({ keep: true }); };
  } catch (error) { quiz_busy = false; quiz_error = error instanceof Error ? error.message : 'Could not start the quiz.'; if (state.route === 'quiz') render({ keep: true }); }
};
document.addEventListener('submit', event => {
  if (event.target.id !== 'liveQuizForm') return;
  event.preventDefault();
  if (quiz_busy) return;
  const topic = String(new FormData(event.target).get('topic') || '').trim();
  if (topic) void generate_quiz(topic);
});
document.addEventListener('input', event => {
  if (event.target.name === 'topic' && event.target.form?.id === 'liveQuizForm') quiz_topic = event.target.value;
});
document.addEventListener('click', event => {
  const target = event.target;
  const study_button = target && typeof target.closest === 'function' ? target.closest('[data-study-topic][data-route]') : null;
  if (!study_button) return;
  const route = study_button.dataset?.route;
  if (route !== 'quiz' && route !== 'cards') return;
  const topic = String(study_button.dataset?.studyTopic || '').trim().slice(0, 4000);
  if (!topic) return;
  if (typeof event.preventDefault === 'function') event.preventDefault();
  if (typeof event.stopPropagation === 'function') event.stopPropagation();
  if (route === 'quiz') {
    quiz_topic = topic; quiz_error = '';
    go('quiz');
    void generate_quiz(topic);
  } else {
    const ready = study_button.dataset?.studyReady === '1';
    card_topic = topic; card_generation_error = '';
    if (ready) {
      cards_loaded = false;
      card_notice = 'Your chat flashcards are already in your deck.';
      go('cards');
      return;
    }
    card_notice = '';
    go('cards');
    void generate_cards(topic);
  }
}, true);

let server_tasks = [], tasks_loaded = false, tasks_busy = false, tasks_error = '', source_task = '';
let tasks_revision = 0, tasks_refresh_timer = null, tasks_redraw_pending = false;
let task_draft = { title: '', due: '', minutes: '60' };
state.tasks = [];
const load_tasks = async () => {
  const revision = ++tasks_revision;
  try {
    await ensure_session();
    const response = await fetch('/tasks', { cache: 'no-store' });
    if (!response.ok) throw new Error('Could not load tasks and sources.');
    const data = await response.json();
    if (revision !== tasks_revision) return;
    if (!Array.isArray(data.tasks)) throw new Error('Could not load tasks and sources.');
    server_tasks = data.tasks;
    state.sources = server_tasks.flatMap(task => (Array.isArray(task.files) ? task.files : []).map(file => ({ id: file.id, task_id: task.id, task: task.title, name: file.originalName, mime: file.mimeType, bytes: file.size, size: `${Math.max(1, Math.ceil(file.size / 1024))} KB · ${task.title}` })));
    if (!server_tasks.some(task => task.id === source_task)) source_task = '';
    tasks_loaded = true;
  } catch (error) { if (revision === tasks_revision) throw error; }
};
const redraw_tasks = () => {
  const focused = document.activeElement;
  if (['planner', 'library', 'notes', 'companion'].includes(state.route)) {
    if (!$('overlay').hidden || (focused && ['INPUT', 'TEXTAREA', 'SELECT'].includes(focused.tagName))) { tasks_redraw_pending = true; return; }
    tasks_redraw_pending = false; render({ keep: true });
  } else { tasks_redraw_pending = false; renderNav(); }
};
document.addEventListener('focusout', () => { if (tasks_redraw_pending) setTimeout(() => { if (tasks_redraw_pending) redraw_tasks(); }, 0); });
const refresh_planner = () => {
  if (tasks_refresh_timer) return;
  tasks_refresh_timer = setTimeout(() => {
    tasks_refresh_timer = null;
    void load_tasks().then(redraw_tasks).catch(() => { tasks_error = 'Could not load tasks and sources.'; redraw_tasks(); });
  }, 200);
};
const update_tasks = async (url, method, body) => {
  if (tasks_busy) return false;
  tasks_busy = true; tasks_error = '';
  try {
    await ensure_session();
    const options = { method };
    if (body instanceof FormData) options.body = body;
    else if (body) { options.headers = { 'content-type': 'application/json' }; options.body = JSON.stringify(body); }
    const response = await fetch(url, options).catch(() => { throw new Error('Could not update tasks or sources.'); });
    if (!response.ok) {
      const data = response.status === 409 ? await response.json().catch(() => ({})) : {};
      const conflict = data.error === 'source storage full' ? 'Source storage is full. Remove a source and try again.' : data.error === 'slot has an active session' ? 'Stop the active study session before skipping this slot.' : data.error === 'slot is completed' ? 'Completed slots cannot be skipped.' : url === '/tasks' && method === 'POST' ? 'The planner holds up to 1,000 tasks. Remove one to add another.' : url.endsWith('/files') && method === 'POST' ? 'This task cannot hold any more files.' : 'This task changed. Reload and try again.';
      throw new Error(response.status === 409 ? conflict : 'Could not update tasks or sources.');
    }
    await load_tasks(); return true;
  } catch (error) { tasks_error = error instanceof Error ? error.message : 'Could not update tasks or sources.'; return false; }
  finally { tasks_busy = false; if (['planner', 'library', 'notes', 'companion'].includes(state.route)) render({ keep: true }); else renderNav(); }
};
const prior_go = go;
go = (route, options = {}) => {
  prior_go(route, options);
  if (['planner', 'library'].includes(route) && !tasks_loaded && !tasks_busy) {
    tasks_busy = true;
    void load_tasks().catch(() => { tasks_error = 'Could not load tasks and sources.'; }).finally(() => { tasks_busy = false; if (['planner', 'library', 'notes', 'companion'].includes(state.route)) render({ keep: true }); });
  }
};

views.planner = () => {
  const complete = server_tasks.filter(task => task.status === 'done').length;
  const rows = server_tasks.map(task => `<div class="task live-task ${task.status === 'done' ? 'done' : ''}"><button class="check" role="checkbox" aria-checked="${task.status === 'done'}" aria-label="${esc(task.title)}" data-live-task-check="${esc(task.id)}" ${tasks_busy ? 'disabled' : ''}>${icon('check', 15)}</button><span class="task-text">${esc(task.title)}<small class="live-task-meta">Due ${esc(new Date(task.dueAt).toLocaleString())} · ${esc(task.estMins)} min</small>${Array.isArray(task.plan?.slots) ? task.plan.slots.map(slot => `<span class="live-slot"><label><input type="checkbox" data-live-slot-task="${esc(task.id)}" data-live-slot="${esc(slot.id)}" ${slot.done ? 'checked' : ''} ${tasks_busy ? 'disabled' : ''}> ${esc(new Date(slot.start).toLocaleString())} – ${esc(new Date(slot.end).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }))}</label> <button class="live-slot-skip" data-live-slot-skip="${esc(slot.id)}" data-live-task="${esc(task.id)}" ${tasks_busy || slot.done ? 'disabled' : ''}>Skip and reschedule</button></span>`).join('') : ''}${task.plan?.unscheduledMins ? `<small class="live-task-meta">${esc(task.plan.unscheduledMins)} min not scheduled</small>` : ''}</span><button class="icon-button" data-live-task-materials="${esc(task.id)}" aria-label="Create study materials for ${esc(task.title)}" title="Create study materials" ${tasks_busy ? 'disabled' : ''}>${icon('notes', 16)}</button><button class="icon-button" data-live-task-study="${esc(task.id)}" aria-label="Study ${esc(task.title)}" title="Study session" ${tasks_busy ? 'disabled' : ''}>${icon('play', 16)}</button><button class="icon-button" data-live-task-edit="${esc(task.id)}" aria-label="Edit ${esc(task.title)}" title="Edit task" ${tasks_busy ? 'disabled' : ''}>${icon('edit', 16)}</button><button class="icon-button" data-live-task-plan="${esc(task.id)}" aria-label="Plan ${esc(task.title)}" title="Plan task" ${tasks_busy || task.status === 'done' ? 'disabled' : ''}>${icon('clock', 16)}</button><button class="icon-button" data-live-task-delete="${esc(task.id)}" aria-label="Remove ${esc(task.title)}" title="Remove assignment" ${tasks_busy ? 'disabled' : ''}>${icon('trash', 16)}</button></div>`).join('');
  return page(back() + head('Homework planner', `${complete} of ${server_tasks.length} completed`, button('Plan the week', 'live-weekly', 'clock', 'secondary', tasks_busy || !server_tasks.length ? 'disabled' : '')) + `${tasks_error ? `<p role="alert">${esc(tasks_error)}</p>` : ''}<form id="taskForm" class="live-task-form"><label>Assignment<input id="taskText" name="title" maxlength="500" value="${esc(task_draft.title)}" required></label><label>Due date<input name="due" type="datetime-local" value="${esc(task_draft.due)}" required></label><label>Estimated minutes<input name="minutes" type="number" min="1" max="100000" value="${esc(task_draft.minutes)}" required></label><button class="action primary" type="submit" ${tasks_busy ? 'disabled' : ''}>${icon('plus', 18)} Add</button></form><div class="list">${tasks_busy && !tasks_loaded ? '<p role="status">Loading tasks…</p>' : rows || '<p>No tasks yet. Add one to begin.</p>'}</div>`);
};
const before_planner_render = render;
render = (options = {}) => {
  before_planner_render(options);
  if (state.route !== 'planner') return;
  $('taskForm').onsubmit = event => {
    event.preventDefault();
    const form = new FormData(event.target);
    task_draft = { title: String(form.get('title') || ''), due: String(form.get('due') || ''), minutes: String(form.get('minutes') || '') };
    const submitted = { ...task_draft }, title = submitted.title.trim(), date = new Date(submitted.due), estimate = Number(submitted.minutes);
    if (!title || !Number.isFinite(date.getTime()) || !Number.isInteger(estimate) || estimate < 1 || estimate > 100000) return toast('Enter a title, due date and estimate.');
    void update_tasks('/tasks', 'POST', { title, dueAt: date.toISOString(), estMins: estimate, priority: 3, status: 'todo' }).then(ok => {
      if (ok && Object.keys(submitted).every(key => task_draft[key] === submitted[key])) { task_draft = { title: '', due: '', minutes: '60' }; if (state.route === 'planner') render({ keep: true }); }
    });
  };
};

let source_filter = 'all', source_query = '';
const source_ext = name => {
  const clean = String(name || '');
  return clean.includes('.') ? clean.split('.').pop().toUpperCase().slice(0, 5) : 'FILE';
};
const source_study_topic = source => String(source?.name || '')
  .replace(/\.[^.]+$/, '')
  .replace(/[_-]+/g, ' ')
  .replace(/\s+/g, ' ')
  .trim()
  .slice(0, 4000);
const source_group = source => {
  const ext = source_ext(source.name);
  if (ext === 'PDF') return 'pdf';
  return ['TXT', 'MD', 'DOC', 'DOCX', 'MARK'].includes(ext) ? 'notes' : 'other';
};
const source_size_label = bytes => {
  const value = Number(bytes);
  if (!Number.isFinite(value) || value <= 0) return '—';
  return value >= 1048576 ? `${(value / 1048576).toFixed(1)} MB` : `${Math.max(1, Math.ceil(value / 1024))} KB`;
};
sourceRow = (source, removable = false) => {
  const ext = source_ext(source.name);
  const group = source_group(source);
  const can_fetch = Boolean(source.task_id);
  const topic = source_study_topic(source), path = can_fetch ? `/tasks/${encodeURIComponent(source.task_id)}/files/${encodeURIComponent(source.id)}` : '';
  return `<div class="library-row source-card" data-source-card="${esc(source.id)}">
    <button class="source" data-source="${esc(source.id)}" aria-label="Open ${esc(source.name)}">
      <span class="file-icon file-${esc(group)}"><b>${esc(ext)}</b></span>
      <span class="file-text"><b>${esc(source.name)}</b><small>${esc(source.size)}${source.task && !String(source.size).includes(source.task) ? ` · <span class="source-task-name">${esc(source.task)}</span>` : ''}</small></span>
      ${icon('chevron', 15)}
    </button>
    <div class="source-actions" role="group" aria-label="Study actions for ${esc(source.name)}">
      <button class="source-action" type="button" data-live-source-quiz="${esc(source.id)}" title="Generate a quiz from this source" aria-label="Quiz from ${esc(source.name)}" ${tasks_busy ? 'disabled' : ''}>${icon('quiz', 15)}<span>Quiz</span></button>
      <button class="source-action" type="button" data-live-source-cards="${esc(source.id)}" title="Generate flashcards from this source" aria-label="Flashcards from ${esc(source.name)}" ${tasks_busy ? 'disabled' : ''}>${icon('card', 15)}<span>Cards</span></button>
      ${can_fetch ? `<button class="source-action" type="button" data-live-source-notes="${esc(source.id)}" title="Turn this source into a SmartNotes PDF" aria-label="SmartNotes from ${esc(source.name)}" ${tasks_busy ? 'disabled' : ''}>${icon('notes', 15)}<span>Notes</span></button>
      <button class="source-action" type="button" data-live-source-ask="${esc(source.id)}" title="Ask about this source in a new chat" aria-label="Ask about ${esc(source.name)}" ${tasks_busy ? 'disabled' : ''}>${icon('learn', 15)}<span>Ask</span></button>` : ''}
      ${removable ? `<button class="icon-button source-delete" type="button" data-live-source-delete="${esc(source.id)}" aria-label="Remove ${esc(source.name)}" title="Remove source" ${tasks_busy ? 'disabled' : ''}>${icon('trash', 16)}</button>` : ''}
    </div>
  </div>`;
};
libraryList = (filter = source_query) => {
  source_query = String(filter || '');
  const query = source_query.trim().toLowerCase();
  const rows = state.sources.filter(source => {
    const group_ok = source_filter === 'all' || source_filter === 'other' || source_group(source) === source_filter;
    const text_ok = `${source.name} ${source.task || ''}`.toLowerCase().includes(query);
    return group_ok && text_ok;
  });
  if (rows.length) return rows.map(source => sourceRow(source, true)).join('');
  if (!state.sources.length) return `<div class="source-empty"><span class="source-empty-mark">${icon('file', 28)}</span><strong>Your source shelf is empty</strong><p>Attach a PDF, DOCX, TXT or Markdown file to a planner task, then turn it into quizzes, flashcards or SmartNotes.</p></div>`;
  return `<div class="source-empty"><span class="source-empty-mark">${icon('search', 26)}</span><strong>No matching materials</strong><p>Try a different search or clear the filter.</p></div>`;
};
views.library = () => {
  const title = prefs.layout === 'workspace' ? 'Sources' : 'Library';
  const task_count = new Set(state.sources.map(source => source.task_id).filter(Boolean)).size;
  const pdf_count = state.sources.filter(source => source_group(source) === 'pdf').length;
  const total_bytes = state.sources.reduce((sum, source) => sum + (Number(source.bytes) || 0), 0);
  const filters = [['all', 'All'], ['pdf', 'PDFs'], ['notes', 'Notes & docs'], ['other', 'Other']];
  return page(head(title, state.sources.length ? `${state.sources.length} study material${state.sources.length === 1 ? '' : 's'} ready for active recall` : '0 study materials', button('Add files', 'add-source', 'plus', 'primary')) + `<div class="sources-shell">
    <div class="sources-stats" aria-label="Source summary">
      <div class="source-stat"><span>Materials</span><strong>${state.sources.length}</strong><small>${pdf_count} PDF${pdf_count === 1 ? '' : 's'} · ${state.sources.length - pdf_count} other</small></div>
      <div class="source-stat"><span>Planner tasks</span><strong>${task_count}</strong><small>${task_count ? 'Sources linked to your week' : 'Attach a source to a task'}</small></div>
      <div class="source-stat"><span>Stored</span><strong>${source_size_label(total_bytes)}</strong><small>Up to 4 files per upload</small></div>
    </div>
    <section class="source-intake glass-panel" aria-label="Add study material">
      <div class="source-intake-head"><div><strong>Add study material</strong><small>PDF, DOCX, TXT or Markdown · up to 1 MB each</small></div>${icon('plus', 18)}</div>
      <label class="live-source-task"><span>Attach to planner task</span><select id="sourceTask" ${tasks_busy ? 'disabled' : ''}><option value="">Choose a task</option>${server_tasks.map(task => `<option value="${esc(task.id)}" ${source_task === task.id ? 'selected' : ''}>${esc(task.title)}</option>`).join('')}</select></label>
      ${tasks_error ? `<p role="alert">${esc(tasks_error)}</p>` : ''}
      <button class="drop-area texture-surface glass-drop" id="libraryDrop" data-action="add-source"><span class="drop-art"><i>${icon('file', 24)}</i><i>${icon('plus', 23)}</i></span><div><strong>Drop study materials here</strong><span>or choose PDF, DOCX, TXT or Markdown files</span></div></button>
    </section>
    <div class="sources-toolbar">
      <label class="search-field source-search">${icon('search', 18)}<input type="search" id="librarySearch" aria-label="Search your materials" placeholder="Search your materials" value="${esc(source_query)}"></label>
      <div class="source-filters" role="group" aria-label="Filter materials">${filters.map(([value, label]) => `<button type="button" class="source-filter ${source_filter === value ? 'active' : ''}" data-source-filter="${value}" aria-pressed="${source_filter === value}">${esc(label)}</button>`).join('')}</div>
    </div>
    <div class="list source-list" id="libraryList">${libraryList(source_query)}</div>
    <p class="source-footnote">Attach files to a planner task to use them in chat, quizzes, flashcards and SmartNotes.</p>
  </div>`);
};
const prior_dialog = openDialog;
let task_edit = null;
let study_dialog = null;
let materials_dialog = null;
const material_types = [['summary', 'Summary'], ['studyGuide', 'Study guide'], ['flashcards', 'Flashcards'], ['quiz', 'Quiz']];
const draw_materials = materials => {
  if (state.dialog !== 'task-materials' || materials_dialog !== materials) return;
  const result = Array.isArray(materials.result) ? materials.result.map((card, index) => `<div class="notice"><p><strong>${esc(card.front)}</strong><br>${esc(card.back)}<br><button class="action secondary" data-live-material-card="${index}" ${materials.busy || materials.saved.includes(index) ? 'disabled' : ''}>${materials.saved.includes(index) ? 'Saved' : 'Save card'}</button></p></div>`).join('') : materials.result ? `<p class="live-material-text">${esc(materials.result)}</p>` : '';
  const heading = result ? `<h3>${esc(material_types.find(item => item[0] === materials.result_type)?.[1])}</h3>` : '';
  $('dialog').innerHTML = dialogHead('Study materials') + `<p>${esc(materials.task.title)}</p><form id="liveMaterialsForm" class="live-card-form"><label>Type<select name="type" ${materials.busy ? 'disabled' : ''}>${material_types.map(([value, label]) => `<option value="${value}" ${value === materials.type ? 'selected' : ''}>${label}</option>`).join('')}</select></label><small>The task title, notes and steps are sent to the configured model. Attachments are not included.</small><button class="action primary" type="submit" ${materials.busy ? 'disabled' : ''}>${materials.busy ? 'Working…' : 'Generate'}</button></form>${materials.error ? `<p role="alert">${esc(materials.error)}</p>` : ''}${heading}${result}`;
};
const draw_study = study => {
  if (state.dialog !== 'task-study' || study_dialog !== study) return;
  const focused = $('dialog').contains(document.activeElement);
  const slots = Array.isArray(study.task.plan?.slots) ? study.task.plan.slots : [];
  const rows = study.rows.map(session => {
    const slot = slots.find(item => item.id === session.slotId), draft = study.drafts[session.id];
    return `<form class="live-card-form live-study-session" data-study-stop="${esc(session.id)}"><strong>${esc(slot ? new Date(slot.start).toLocaleString() : session.slotId ? 'Earlier study slot' : 'No scheduled slot')}</strong><small>Started ${esc(new Date(session.startedAt).toLocaleString())}</small><label>Minutes worked<input type="number" name="minutes" min="0" max="1440" value="${esc(draft.minutes)}" required ${study.busy ? 'disabled' : ''}></label>${session.slotId ? `<label><span><input type="checkbox" name="completed" ${draft.completed ? 'checked' : ''} ${study.busy ? 'disabled' : ''}> Mark slot completed</span></label>` : ''}<button class="action secondary" type="submit" ${study.busy ? 'disabled' : ''}>Stop session</button></form>`;
  }).join('');
  $('dialog').innerHTML = dialogHead('Study session') + `<p>${esc(study.task.title)}</p><form id="liveStudyStart" class="live-card-form"><label>Study slot<select name="slot" ${study.busy ? 'disabled' : ''}><option value="">No scheduled slot</option>${slots.filter(slot => !slot.done).map(slot => `<option value="${esc(slot.id)}" ${study.slot === slot.id ? 'selected' : ''}>${esc(new Date(slot.start).toLocaleString())}</option>`).join('')}</select></label><button class="action primary" type="submit" ${study.busy ? 'disabled' : ''}>Start session</button></form>${study.error ? `<p role="alert">${esc(study.error)}</p>` : ''}<div class="section-title">Active sessions</div>${study.busy ? '<p role="status">Working…</p>' : ''}${rows || (!study.busy && !study.error ? '<p>No active sessions.</p>' : '')}${study.next ? `<button class="action secondary" data-live-study-more ${study.busy ? 'disabled' : ''}>Load more</button>` : ''}<button class="action secondary" data-live-study-refresh ${study.busy ? 'disabled' : ''}>Refresh sessions</button>`;
  if (focused) $('dialog').querySelector('button')?.focus({ preventScroll: true });
};
const load_study = async (study, more = false) => {
  if (study.busy || (more && !study.next)) return;
  study.busy = true; study.error = ''; draw_study(study);
  try {
    await ensure_session();
    const response = await fetch(`/sessions?taskId=${encodeURIComponent(study.task.id)}${more ? `&after=${encodeURIComponent(study.next)}` : ''}`, { cache: 'no-store' });
    if (!response.ok) throw new Error('Could not load study sessions.');
    const data = await response.json();
    if (!Array.isArray(data.sessions) || !data.sessions.every(item => item && /^[a-f0-9-]{36}$/i.test(item.id) && item.taskId === study.task.id && Number.isFinite(Date.parse(item.startedAt)) && (item.slotId === undefined || typeof item.slotId === 'string')) || (data.next !== null && !/^[a-f0-9-]{36}$/i.test(data.next))) throw new Error('Could not read study sessions.');
    const known = new Set(more ? study.rows.map(item => item.id) : []);
    study.rows = [...(more ? study.rows : []), ...data.sessions.filter(item => !known.has(item.id))];
    study.next = data.next;
    for (const item of study.rows) study.drafts[item.id] ||= { minutes: String(Math.min(1440, Math.max(0, Math.floor((Date.now() - Date.parse(item.startedAt)) / 60000)))), completed: false };
  } catch (error) { study.error = error instanceof Error ? error.message : 'Could not load study sessions.'; }
  finally { study.busy = false; draw_study(study); }
};
openDialog = (type, data) => {
  prior_dialog(type, data);
  if (type === 'settings') {
    open_settings_dialog(data?.tab === 'providers' ? 'providers' : 'appearance', data?.provider || '', true);
    return;
  }
  if (type === 'task-materials') {
    materials_dialog = { task: data, type: 'summary', result: null, saved: [], busy: false, error: '' };
    $('dialog').setAttribute('aria-label', 'Study materials');
    draw_materials(materials_dialog);
    $('dialog').querySelector('select')?.focus({ preventScroll: true });
    return;
  }
  if (type === 'task-study') {
    study_dialog = { task: data, rows: [], next: null, drafts: Object.create(null), slot: '', busy: false, error: '' };
    $('dialog').setAttribute('aria-label', 'Study session');
    draw_study(study_dialog); void load_study(study_dialog);
    $('dialog').querySelector('button')?.focus({ preventScroll: true });
    return;
  }
  if (type === 'task-edit') {
    const date = new Date(data.dueAt);
    task_edit = { id: data.id, title: data.title, dueAt: data.dueAt, due: new Date(date.getTime() - date.getTimezoneOffset() * 60000).toISOString().slice(0, 16), minutes: data.estMins };
    $('dialog').setAttribute('aria-label', 'Edit task');
    $('dialog').innerHTML = dialogHead('Edit task') + `<form id="liveTaskEdit" class="live-card-form"><label>Assignment<input name="title" maxlength="500" value="${esc(task_edit.title)}" required></label><label>Due date<input type="datetime-local" name="due" value="${esc(task_edit.due)}" required></label><label>Estimated minutes<input type="number" name="minutes" min="1" max="100000" value="${esc(task_edit.minutes)}" required></label><small>Changing the title may refresh suggested steps. After changing the deadline or estimate, plan the task again to update its study slots.</small><p id="liveTaskEditError" role="alert"></p><button class="action primary" type="submit">Save changes</button></form>`;
    $('dialog').querySelector('input')?.focus({ preventScroll: true });
    return;
  }
  if (type !== 'source') return;
  const path = `/tasks/${encodeURIComponent(data.task_id)}/files/${encodeURIComponent(data.id)}`;
  $('dialog').innerHTML = dialogHead(data.name) + `<div class="source source-dialog-card"><span class="file-icon file-${esc(source_group(data))}"><b>${esc(source_ext(data.name))}</b></span><span class="file-text"><b>${esc(data.name)}</b><small>${esc(data.size)}</small></span></div><div class="bottom-actions source-dialog-actions"><a class="action secondary" href="${path}">Download</a><button class="action secondary" data-live-source-quiz="${esc(data.id)}">${icon('quiz', 17)} Quiz</button><button class="action secondary" data-live-source-cards="${esc(data.id)}">${icon('card', 17)} Flashcards</button><button class="action secondary" data-live-source-notes="${esc(data.id)}">${icon('notes', 17)} SmartNotes</button><button class="action primary" data-live-source-ask="${esc(data.id)}">${icon('learn', 18)} Ask about this source</button></div>`;
  $('dialog').querySelector('button')?.focus({ preventScroll: true });
};
const prior_action = action;
action = name => {
  if (name === 'live-weekly') { void update_tasks('/planner/weekly', 'POST', {}); return; }
  if (name === 'add-source') {
    if (state.route !== 'library') { go('library'); toast('Choose a planner task, then add files.'); return; }
    if (!source_task) { toast('Choose a planner task first.'); return; }
    if (!tasks_busy) chooseFiles('source');
    return;
  }
  prior_action(name);
};
const prior_add_files = addFiles;
addFiles = (files, target) => {
  if (target !== 'source') return prior_add_files(files, target);
  if (!source_task || tasks_busy) return toast('Choose a planner task first.');
  const types = { txt: 'text/plain', md: 'text/markdown', pdf: 'application/pdf', docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' };
  const selected = Array.from(files), form = new FormData();
  if (!selected.length) return;
  if (selected.length > 4) return toast('Choose up to four files at a time.');
  for (const file of selected) {
    const mime = types[file.name.split('.').pop().toLowerCase()];
    if (!mime || !file.size || file.size > 1048576) return toast('Choose PDF, DOCX, TXT or Markdown files up to 1 MB.');
    form.append('files', file.type === mime ? file : new File([file], file.name, { type: mime, lastModified: file.lastModified }));
  }
  void update_tasks(`/tasks/${encodeURIComponent(source_task)}/files`, 'POST', form);
};
document.addEventListener('change', event => {
  const target = event.target;
  if (target.id === 'sourceTask') { source_task = target.value; return; }
  if (target.form?.id === 'liveStudyStart' && target.name === 'slot' && study_dialog) study_dialog.slot = target.value;
  if (target.form?.dataset?.studyStop && target.name === 'completed' && study_dialog?.drafts[target.form.dataset.studyStop]) study_dialog.drafts[target.form.dataset.studyStop].completed = target.checked;
  if (target.dataset.liveSlot && target.dataset.liveSlotTask) void update_tasks(`/slots/${encodeURIComponent(target.dataset.liveSlotTask)}/${encodeURIComponent(target.dataset.liveSlot)}`, 'PATCH', { done: target.checked });
});
document.addEventListener('input', event => {
  const target = event.target;
  if (target.form?.id === 'taskForm' && Object.hasOwn(task_draft, target.name)) task_draft[target.name] = target.value;
  if (target.form?.dataset?.studyStop && target.name === 'minutes' && study_dialog?.drafts[target.form.dataset.studyStop]) study_dialog.drafts[target.form.dataset.studyStop].minutes = target.value;
});
document.addEventListener('submit', event => {
  if (event.target.id === 'liveMaterialsForm') {
    event.preventDefault();
    const current = materials_dialog, type = String(new FormData(event.target).get('type') || '');
    if (!current || current.busy || !material_types.some(item => item[0] === type)) return;
    current.type = type; current.busy = true; current.error = ''; draw_materials(current);
    void (async () => {
      try {
        await ensure_session();
        const response = await fetch(`/tasks/${encodeURIComponent(current.task.id)}/materials`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ type }) });
        if (!response.ok) throw new Error(response.status === 429 ? 'The planner is busy. Try again shortly.' : 'Could not generate materials for this task.');
        const { materials } = await response.json();
        if (type === 'flashcards' ? !Array.isArray(materials) || !materials.length || materials.length > 15 || !materials.every(card => card && typeof card.front === 'string' && card.front.trim() && card.front.length <= 1000 && typeof card.back === 'string' && card.back.trim() && card.back.length <= 2000) : typeof materials !== 'string' || !materials.trim() || materials.length > 128000) throw new Error('Could not read the generated materials.');
        current.result = materials; current.result_type = type; current.saved = [];
      } catch (error) { current.error = error instanceof Error ? error.message : 'Could not generate materials.'; }
      finally { current.busy = false; draw_materials(current); }
    })();
    return;
  }
  const study = study_dialog, stop = event.target.dataset?.studyStop;
  if (event.target.id === 'liveStudyStart' || stop) {
    event.preventDefault();
    if (!study || study.busy) return;
    const form = new FormData(event.target), minutes = String(form.get('minutes') || ''), slot = String(form.get('slot') || '');
    if (stop && (!/^\d+$/.test(minutes) || Number(minutes) > 1440)) { study.error = 'Enter minutes worked from 0 to 1440.'; draw_study(study); return; }
    const body = stop ? { minutesWorked: Number(minutes), completed: form.get('completed') === 'on' } : { taskId: study.task.id, ...(slot ? { slotId: slot } : {}) };
    study.busy = true; study.error = ''; draw_study(study);
    void (async () => {
      try {
        await ensure_session();
        const response = await fetch(stop ? `/sessions/${encodeURIComponent(stop)}/stop` : '/sessions/start', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
        if (!response.ok) throw new Error(response.status === 409 ? 'This session changed. Refresh the list and try again.' : 'Could not update the study session.');
        study.busy = false; await load_study(study);
      } catch (error) { study.busy = false; study.error = error instanceof Error ? error.message : 'Could not update the study session.'; draw_study(study); }
    })();
    return;
  }
  if (event.target.id !== 'liveTaskEdit') return;
  event.preventDefault();
  if (!task_edit || tasks_busy) return;
  const form = new FormData(event.target), title = String(form.get('title') || '').trim(), due = String(form.get('due') || ''), minutes = Number(form.get('minutes'));
  const date = new Date(due), error = $('liveTaskEditError');
  if (!title || !Number.isFinite(date.getTime()) || !Number.isInteger(minutes) || minutes < 1 || minutes > 100000) { error.textContent = 'Enter a title, due date and estimate.'; return; }
  const edit = task_edit, changes = {};
  if (title !== edit.title) changes.title = title;
  if (due !== edit.due) changes.dueAt = date.toISOString();
  if (minutes !== edit.minutes) changes.estMins = minutes;
  if (!Object.keys(changes).length) { closeDialog(); return; }
  changes.expected = {};
  if (changes.title !== undefined) changes.expected.title = edit.title;
  if (changes.dueAt !== undefined) changes.expected.dueAt = edit.dueAt;
  if (changes.estMins !== undefined) changes.expected.estMins = edit.minutes;
  const submit = event.target.querySelector('button[type="submit"]');
  if (submit) submit.disabled = true;
  void update_tasks(`/tasks/${encodeURIComponent(edit.id)}`, 'PATCH', changes).then(ok => {
    if (state.dialog !== 'task-edit' || task_edit !== edit) return;
    if (ok) closeDialog();
    else { error.textContent = tasks_error || 'Could not update the task.'; if (submit) submit.disabled = false; }
  });
});
document.addEventListener('click', event => {
  const button = event.target.closest('button');
  if (!button) return;
  const data = button.dataset;
  if (data.sourceFilter !== undefined) {
    source_filter = ['all', 'pdf', 'notes', 'other'].includes(data.sourceFilter) ? data.sourceFilter : 'all';
    if (state.route === 'library') render({ keep: true });
    return;
  }
  if (data.liveSourceQuiz || data.liveSourceCards || data.liveSourceNotes) {
    const source = state.sources.find(item => item.id === (data.liveSourceQuiz || data.liveSourceCards || data.liveSourceNotes));
    if (!source) return;
    const topic = source_study_topic(source);
    if (data.liveSourceQuiz) {
      if (!topic) return;
      closeDialog();
      quiz_topic = topic; quiz_error = '';
      go('quiz');
      void generate_quiz(topic);
      return;
    }
    if (data.liveSourceCards) {
      if (!topic) return;
      closeDialog();
      card_topic = topic; card_generation_error = ''; card_notice = '';
      go('cards');
      void generate_cards(topic);
      return;
    }
    if (!source.task_id) return;
    closeDialog();
    notes_mode = 'attachment';
    notes_attachment = `/tasks/${encodeURIComponent(source.task_id)}/files/${encodeURIComponent(source.id)}`;
    notes_error = ''; notes_status = '';
    go('notes');
    return;
  }
  if (data.liveTaskMaterials && !tasks_busy) {
    const task = server_tasks.find(item => item.id === data.liveTaskMaterials);
    if (task) openDialog('task-materials', task);
    return;
  }
  if (data.liveMaterialCard !== undefined) {
    const current = materials_dialog, index = Number(data.liveMaterialCard), card = current?.result?.[index];
    if (!current || current.busy || !Number.isInteger(index) || !Array.isArray(current.result) || !card || current.saved.includes(index)) return;
    current.busy = true; current.error = ''; draw_materials(current);
    void (async () => {
      try {
        await ensure_session();
        const response = await fetch('/flashcards', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ question: card.front, answer: card.back, tag: current.task.title.slice(0, 200) }) });
        if (!response.ok) throw new Error('Could not save the card.');
        current.saved.push(index); cards_loaded = false;
      } catch { current.error = 'Could not save the card.'; }
      finally { current.busy = false; draw_materials(current); }
    })();
    return;
  }
  if (data.deleteDocument) {
    const session = active(), file = session.documents?.find(item => item.id === data.deleteDocument);
    if (!file || session.pending || deleting_chats.has(session.id) || deleting_documents.has(session.id)) return;
    if (!window.confirm(`Remove "${file.filename}" from this chat? Earlier answers will remain.`)) return;
    const id = session.id;
    deleting_documents.add(id); render({ keep: true });
    void fetch(`/chats/${encodeURIComponent(id)}/documents/${encodeURIComponent(file.id)}`, { method: 'DELETE' }).then(response => {
      if (!response.ok) throw new Error(response.status === 409 ? 'Wait for the answer to finish before removing an attachment.' : 'Could not remove the attachment.');
      session.documents = session.documents.filter(item => item.id !== file.id);
    }).catch(error => toast(error instanceof Error ? error.message : 'Could not remove the attachment.'))
      .finally(() => { deleting_documents.delete(id); render({ keep: true }); });
    return;
  }
  if (data.deleteChat) {
    const session = state.sessions.find(item => item.id === data.deleteChat);
    if (!session || session.pending || deleting_chats.has(session.id) || deleting_documents.has(session.id)) return;
    if (!window.confirm(`Delete "${session.title}" and its messages, uploaded text and unsent draft?`)) return;
    const id = session.id;
    deleting_chats.add(id); opening++; session_revision++; render({ keep: true });
    void fetch(`/chats/${encodeURIComponent(id)}`, { method: 'DELETE' }).then(response => {
      if (!response.ok) throw new Error(response.status === 409 ? 'Wait for this answer to finish before deleting the session.' : response.status === 503 ? 'Chat deletion is unavailable because of the database configuration. Contact the administrator.' : 'Could not delete the session.');
      session_revision++;
      state.sessions = state.sessions.filter(item => item.id !== id);
      if (state.active === id) {
        let blank = state.sessions.find(item => !item.messages.length);
        if (!blank) { blank = { id: 'draft', title: 'New chat', when: 'Now', messages: [] }; state.sessions.unshift(blank); }
        activateSession(blank.id);
        if (state.route === 'learn') historyPush('learn');
      }
      drafts.delete(id);
    }).catch(error => toast(error instanceof Error ? error.message : 'Could not delete the session.'))
      .finally(() => { deleting_chats.delete(id); render({ keep: true }); });
    return;
  }
  if (data.liveTaskCheck) {
    const task = server_tasks.find(item => item.id === data.liveTaskCheck);
    if (task) void update_tasks(`/tasks/${encodeURIComponent(task.id)}`, 'PATCH', { status: task.status === 'done' ? 'todo' : 'done' });
  }
  if (data.liveTaskEdit && !tasks_busy) {
    const task = server_tasks.find(item => item.id === data.liveTaskEdit);
    if (task) openDialog('task-edit', task);
  }
  if (data.liveTaskStudy && !tasks_busy) {
    const task = server_tasks.find(item => item.id === data.liveTaskStudy);
    if (task) openDialog('task-study', task);
  }
  if (data.liveStudyRefresh !== undefined && study_dialog) void load_study(study_dialog);
  if (data.liveStudyMore !== undefined && study_dialog) void load_study(study_dialog, true);
  if (data.liveSlotSkip && !tasks_busy) {
    const task = server_tasks.find(item => item.id === data.liveTask), slot = task?.plan?.slots?.find(item => item.id === data.liveSlotSkip);
    if (slot && !slot.done && window.confirm('Skip this study slot and reschedule the remaining time?')) void update_tasks(`/slots/${encodeURIComponent(task.id)}/${encodeURIComponent(slot.id)}`, 'PATCH', { skip: true });
  }
  if (data.liveTaskDelete) {
    const task = server_tasks.find(item => item.id === data.liveTaskDelete);
    if (task && !tasks_busy && window.confirm(`Delete "${task.title}"? Its attached sources, study sessions and reminders will also be deleted.`)) void update_tasks(`/tasks/${encodeURIComponent(task.id)}`, 'DELETE');
  }
  if (data.liveTaskPlan) void update_tasks(`/tasks/${encodeURIComponent(data.liveTaskPlan)}/plan`, 'POST');
  if (data.liveSourceDelete) {
    const source = state.sources.find(item => item.id === data.liveSourceDelete);
    if (source && !tasks_busy && window.confirm(`Delete "${source.name}" from this task?`)) void update_tasks(`/tasks/${encodeURIComponent(source.task_id)}/files/${encodeURIComponent(source.id)}`, 'DELETE');
  }
  if (data.liveSourceAsk) {
    const source = state.sources.find(item => item.id === data.liveSourceAsk);
    if (!source) return;
    const request = opening;
    void (async () => {
      try {
        const response = await fetch(`/tasks/${encodeURIComponent(source.task_id)}/files/${encodeURIComponent(source.id)}`);
        if (!response.ok) throw new Error('download failed');
        const blob = await response.blob();
        if (!blob.size || blob.size > 1048576) throw new Error('invalid source');
        if (request !== opening) return;
        const blank = state.sessions.find(session => !session.messages.length && !session.pending);
        const draft = blank?.id === state.active ? { draft: state.draft, attachments: state.attachments } : drafts.get(blank?.id);
        if (draft && (draft.draft.trim() || draft.attachments.length)) return toast('Send or clear your new-chat draft before adding this source.');
        closeDialog(); newSession();
        state.draft = `Explain the key concepts from ${source.name}`;
        addFiles([new File([blob], source.name, { type: source.mime })], 'attach');
        render({ focus: innerWidth > 740 });
      } catch { if (request === opening) toast('Could not open this source.'); }
    })();
  }
});
if (['planner', 'library'].includes(state.route) && !tasks_loaded) void load_tasks().then(() => render({ keep: true })).catch(() => { tasks_error = 'Could not load tasks and sources.'; render({ keep: true }); });

try { if (!localStorage.getItem('pagelm-access-notes')) state.notes = ''; } catch { state.notes = ''; }
const saved_files = {
  notes: { rows: [], next: null, loaded: false, busy: false, refresh: false, open: false, error: '' },
  podcast: { rows: [], next: null, loaded: false, busy: false, refresh: false, open: false, error: '' }
};
const saved_path = (kind, id) => kind === 'notes' ? `/storage/smartnotes/${id}.pdf` : `/podcast/download/${id}/podcast.mp3`;
const saved_view = kind => {
  const saved = saved_files[kind], label = kind === 'notes' ? 'PDFs' : 'podcasts';
  return `<details data-saved-files="${kind}" ${saved.open ? 'open' : ''}><summary>Saved ${label} (${saved.rows.length}${saved.next ? '+' : ''})</summary>${saved.error ? `<p role="alert">${esc(saved.error)}</p><button class="action secondary" data-retry-saved="${kind}">Try again</button>` : ''}${saved.rows.map(file => `<div class="row"><a class="grow" href="${saved_path(kind, file.id)}" download>${esc(new Date(file.created).toLocaleString())} · ${esc(Math.max(1, Math.ceil(file.size / 1024)))} KB</a><button class="action secondary" data-delete-saved="${kind}:${file.id}" ${saved.busy ? 'disabled' : ''}>Delete</button></div>`).join('') || '<p>No saved files.</p>'}${saved.next ? `<button class="action secondary" data-more-saved="${kind}" ${saved.busy ? 'disabled' : ''}>Load more</button>` : ''}</details>`;
};
const load_saved = async (kind, more = false) => {
  const saved = saved_files[kind];
  if (saved.busy) { if (!more) saved.refresh = true; return; }
  if (more && !saved.next) return;
  saved.busy = true;
  try {
    await ensure_session();
    const path = kind === 'notes' ? '/smartnotes' : '/podcast';
    const response = await fetch(path + (more ? `?after=${encodeURIComponent(saved.next)}` : ''), { cache: 'no-store' });
    if (!response.ok) throw new Error('load failed');
    const data = await response.json();
    if (!Array.isArray(data.files) || !data.files.every(file => file && /^[a-f0-9-]{36}$/i.test(file.id) && Number.isFinite(file.created) && Number.isFinite(file.size)) || (data.next != null && typeof data.next !== 'string')) throw new Error('invalid files');
    const known = new Set(saved.rows.map(file => file.id));
    saved.rows = more ? [...saved.rows, ...data.files.filter(file => !known.has(file.id))] : data.files;
    saved.next = data.next || null; saved.loaded = true; saved.error = '';
  } catch { saved.error = 'Could not load saved files.'; }
  finally {
    saved.busy = false;
    if (saved.refresh) { saved.refresh = false; void load_saved(kind); }
    if (state.route === kind) render({ keep: true });
  }
};
const before_saved_go = go;
go = (route, options = {}) => {
  before_saved_go(route, options);
  if ((route === 'notes' || route === 'podcast') && !saved_files[route].loaded) void load_saved(route);
};
document.addEventListener('toggle', event => {
  const kind = event.target.dataset?.savedFiles;
  if (kind === 'notes' || kind === 'podcast') saved_files[kind].open = event.target.open;
}, true);
document.addEventListener('click', event => {
  const button = event.target.closest('button'), retry = button?.dataset.retrySaved;
  if (retry === 'notes' || retry === 'podcast') { void load_saved(retry); return; }
  const more = button?.dataset.moreSaved;
  if (more === 'notes' || more === 'podcast') { void load_saved(more, true); return; }
  const value = button?.dataset.deleteSaved;
  if (!value) return;
  const [kind, id] = value.split(':'), saved = saved_files[kind];
  if (!saved || saved.busy || !/^[a-f0-9-]{36}$/i.test(id) || !window.confirm('Delete this saved file?')) return;
  saved.busy = true; saved.error = ''; render({ keep: true });
  void fetch(saved_path(kind, id), { method: 'DELETE' }).then(response => {
    if (!response.ok) throw new Error('delete failed');
    if (kind === 'notes' && notes_file === saved_path(kind, id)) { notes_file = ''; notes_status = ''; }
    if (kind === 'podcast' && podcast_file === saved_path(kind, id)) { podcast_file = ''; podcast_status = ''; }
    saved.busy = false; return load_saved(kind);
  }).catch(() => { saved.busy = false; saved.error = 'Could not delete the file.'; if (saved.refresh) { saved.refresh = false; void load_saved(kind); } if (state.route === kind) render({ keep: true }); });
});
let notes_mode = 'topic', notes_topic = '', notes_attachment = '', notes_theme = 'auto', notes_illustrations = true, notes_busy = false, notes_file = '', notes_error = '', notes_status = '';
const before_notes_go = go;
go = (route, options = {}) => {
  before_notes_go(route, options);
  if (route === 'notes' && !tasks_loaded && !tasks_busy) {
    tasks_busy = true;
    void load_tasks().catch(() => { tasks_error = 'Could not load planner attachments.'; }).finally(() => { tasks_busy = false; if (['notes', 'planner', 'library', 'companion'].includes(state.route)) render({ keep: true }); });
  }
};
views.notes = () => {
  const source = notes_mode === 'topic' ? `<label>Topic<input name="topic" maxlength="4000" value="${esc(notes_topic)}" placeholder="e.g. the water cycle" ${notes_busy ? 'disabled' : ''}></label>` : notes_mode === 'attachment' ? `<label>Planner attachment<select name="attachment" ${notes_busy ? 'disabled' : ''}><option value="">Choose a file</option>${state.sources.map(source => { const path = `/tasks/${source.task_id}/files/${source.id}`; return `<option value="${esc(path)}" ${notes_attachment === path ? 'selected' : ''}>${esc(source.task)} · ${esc(source.name)}</option>`; }).join('')}</select></label>${!state.sources.length ? `<p>${esc(tasks_error || 'Add a source to a planner task first.')}</p>` : ''}` : '<p>Generate from the notes in the editor below.</p>';
  const style = `<label>Style<select name="theme" ${notes_busy ? 'disabled' : ''}>${[['auto', 'Auto'], ['ocean', 'Ocean'], ['forest', 'Forest'], ['sunset', 'Sunset'], ['violet', 'Violet'], ['graphite', 'Graphite']].map(([value, label]) => `<option value="${value}" ${notes_theme === value ? 'selected' : ''}>${label}</option>`).join('')}</select></label>`;
  const art = `<label class="check"><input type="checkbox" name="illustrations" ${notes_illustrations ? 'checked' : ''} ${notes_busy ? 'disabled' : ''}> Generate a cover illustration</label>`;
  return page(back() + head('SmartNotes', 'Turn a topic or study material into a rich, illustrated revision guide', button('Export text', 'export-notes', 'download', 'secondary')) + `<form id="liveNotesForm" class="live-card-form"><label>Start with<select name="mode" ${notes_busy ? 'disabled' : ''}><option value="topic" ${notes_mode === 'topic' ? 'selected' : ''}>A topic</option><option value="notes" ${notes_mode === 'notes' ? 'selected' : ''}>My notes</option><option value="attachment" ${notes_mode === 'attachment' ? 'selected' : ''}>A planner attachment</option></select></label>${source}<div class="live-form-row">${style}${art}</div><button class="action primary" type="submit" ${notes_busy ? 'disabled' : ''}>${notes_busy ? 'Generating…' : 'Generate PDF'}</button><small>The PDF font supports Latin, Greek, Cyrillic and many symbols; other scripts may not be supported.</small></form>${notes_status ? `<p role="status">${esc(notes_status)}</p>` : ''}${notes_error ? `<p role="alert">${esc(notes_error)}</p>` : ''}${notes_file ? `<a class="action secondary" href="${esc(notes_file)}" download>Download PDF</a>` : ''}${saved_view('notes')}<div class="section-title">Notes editor</div><textarea id="notesEditor" class="editor" aria-label="Edit your notes" maxlength="50000" placeholder="Write or paste your notes…">${esc(state.notes)}</textarea>`);
};

document.addEventListener('change', event => {
  const target = event.target;
  if (target.form?.id !== 'liveNotesForm') return;
  if (target.name === 'mode') { notes_mode = target.value; render({ keep: true }); }
  if (target.name === 'attachment') notes_attachment = target.value;
  if (target.name === 'theme') notes_theme = target.value;
  if (target.name === 'illustrations') notes_illustrations = target.checked;
});
document.addEventListener('input', event => {
  const target = event.target;
  if (target.form?.id === 'liveNotesForm' && target.name === 'topic') notes_topic = target.value;
});
document.addEventListener('submit', event => {
  if (event.target.id !== 'liveNotesForm') return;
  event.preventDefault();
  if (notes_busy) return;
  const source = notes_mode === 'topic' ? { topic: notes_topic.trim() } : notes_mode === 'notes' ? { notes: state.notes.trim() } : { filePath: notes_attachment };
  if (!Object.values(source)[0]) return toast('Choose material for your notes first.');
  const input = { ...source, theme: notes_theme, illustrations: notes_illustrations };
  notes_busy = true; notes_error = ''; notes_file = ''; notes_status = 'Writing notes…'; render({ keep: true });
  void (async () => {
    try {
      await ensure_session();
      const response = await fetch('/smartnotes', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(input) });
      if (!response.ok) throw new Error(response.status === 409 ? 'Generated-file storage is full. Delete saved files or contact the administrator.' : response.status === 429 ? 'Note generation is busy. Try again shortly.' : 'Could not start note generation.');
      const data = await response.json(), url = new URL(data.stream, location.href);
      if (url.origin !== location.origin || url.pathname !== '/ws/smartnotes' || url.searchParams.get('noteId') !== data.noteId || !/^[a-f0-9-]{36}$/i.test(data.noteId)) throw new Error('Invalid notes stream.');
      url.protocol = url.protocol === 'https:' ? 'wss:' : 'ws:';
      const socket = new WebSocket(url); let received = false, failed = false;
      socket.onmessage = event => {
        try {
          const value = JSON.parse(event.data);
          if (value.type === 'phase') {
            if (value.value === 'researching') notes_status = 'Researching the web for relevant material and images…';
            else if (value.value === 'illustrating') notes_status = 'Creating cover art…';
            else if (value.value === 'designing') notes_status = 'Designing your PDF…';
            else if (value.value === 'generating' && value.model) notes_status = `Writing notes with ${value.providerLabel || value.provider || 'the selected model'} · ${value.model}${value.auto ? ' (auto)' : ''}…`;
            else notes_status = 'Writing notes…';
          }
          if (value.type === 'file') {
            if (value.file !== `/storage/smartnotes/${data.noteId}.pdf`) throw new Error('invalid file');
            received = true; notes_file = value.file; notes_status = 'Your notes are ready.'; void load_saved('notes');
          }
          if (value.type === 'error') { failed = true; notes_status = ''; notes_error = value.error === 'storage full' ? 'Generated-file storage is full. Delete saved files or contact the administrator.' : value.error === 'unsupported characters' ? 'The PDF font cannot display some characters in these notes.' : typeof value.error === 'string' && value.error && value.error !== 'notes generation failed' && !/bearer|api[_ -]?key|sk-[a-z0-9]/i.test(value.error) ? value.error.slice(0, 500) : 'Could not generate notes. Check your source and model settings.'; }
          if (state.route === 'notes') render({ keep: true });
        } catch { failed = true; notes_status = ''; notes_error = 'Could not read the notes response.'; socket.close(); }
      };
      socket.onerror = () => { failed = true; notes_status = ''; notes_error = 'The notes connection was interrupted.'; };
      socket.onclose = () => { notes_busy = false; if (!received && !failed) { notes_error = 'The connection closed before your notes were ready.'; notes_status = ''; } if (state.route === 'notes') render({ keep: true }); };
    } catch (error) { notes_busy = false; notes_status = ''; notes_error = error instanceof Error ? error.message : 'Could not start note generation.'; if (state.route === 'notes') render({ keep: true }); }
  })();
});

let recording = null, transcript_text = '', transcript_busy = false, transcript_error = '', transcript_done = false, transcript_materials = null, transcript_notice = '';
const valid_transcript_materials = value => {
  const list = items => Array.isArray(items) && items.length <= 12 && items.every(item => typeof item === 'string');
  return value && typeof value.summary === 'string' && list(value.keyPoints) && list(value.topics) && list(value.categories) && list(value.searchableKeywords)
    && value.studyGuide && list(value.studyGuide.mainConcepts) && list(value.studyGuide.questions) && list(value.studyGuide.takeaways)
    && Array.isArray(value.studyGuide.importantTerms) && value.studyGuide.importantTerms.length <= 12
    && value.studyGuide.importantTerms.every(item => item && typeof item.term === 'string' && typeof item.definition === 'string');
};
const transcript_materials_view = () => {
  if (!transcript_materials) return transcript_notice ? `<p role="status">${esc(transcript_notice)}</p>` : '';
  const value = transcript_materials, guide = value.studyGuide;
  const list = (title, items) => items.length ? `<h3>${title}</h3><ul>${items.map(item => `<li>${esc(item)}</li>`).join('')}</ul>` : '';
  return `<article class="lesson"><h2>Study materials</h2>${transcript_notice ? `<p role="status">${esc(transcript_notice)}</p>` : ''}<p>${esc(value.summary)}</p>${list('Key points', value.keyPoints)}${list('Topics', value.topics)}${list('Categories', value.categories)}${list('Search keywords', value.searchableKeywords)}${list('Main concepts', guide.mainConcepts)}${guide.importantTerms.length ? `<h3>Important terms</h3><dl>${guide.importantTerms.map(item => `<dt>${esc(item.term)}</dt><dd>${esc(item.definition)}</dd>`).join('')}</dl>` : ''}${list('Questions', guide.questions)}${list('Takeaways', guide.takeaways)}</article>`;
};
views.transcript = () => page(back() + head('Voice transcribe', 'Turn a lecture or recording into editable text', button('Export', 'export-transcript', 'download', 'secondary', transcript_text ? '' : 'disabled')) + `<form id="liveTranscriptForm" class="live-card-form"><label>Choose a recording<input name="recording" type="file" accept="audio/*,video/*" ${transcript_busy ? 'disabled' : ''}></label><small>${recording ? esc(recording.name) : 'Audio or video · up to 10 MB'}</small><button class="action primary" type="submit" ${transcript_busy || !recording ? 'disabled' : ''}>${transcript_busy ? 'Transcribing…' : 'Transcribe recording'}</button><small>Your recording is sent to the transcription provider. For longer transcripts, the first 50,000 characters are also sent to the configured model for study materials.</small></form>${transcript_error ? `<p role="alert">${esc(transcript_error)}</p>` : ''}${transcript_busy ? '<p role="status">Transcribing your recording…</p>' : ''}<div class="section-title">Transcript</div><textarea id="liveTranscriptText" class="editor" aria-label="Edit transcript" ${transcript_busy ? 'disabled' : ''} placeholder="${transcript_done ? 'No speech was detected.' : 'Your transcript will appear here.'}">${esc(transcript_text)}</textarea>${transcript_materials_view()}`);
const before_transcript_action = action;
action = name => {
  if (name === 'export-transcript') { if (transcript_text) exportFile('pagelm-transcript.txt', transcript_text); return; }
  before_transcript_action(name);
};
document.addEventListener('input', event => { if (event.target.id === 'liveTranscriptText') transcript_text = event.target.value; });
document.addEventListener('change', event => {
  const target = event.target;
  if (target.form?.id !== 'liveTranscriptForm' || target.name !== 'recording') return;
  const file = target.files?.[0];
  if (!file) return;
  if (!file.size || file.size > 10 * 1024 * 1024 || !/^(audio|video)\//.test(file.type)) { recording = null; transcript_error = 'Choose a non-empty audio or video file up to 10 MB.'; }
  else { recording = file; transcript_error = ''; }
  render({ keep: true });
});
document.addEventListener('submit', event => {
  if (event.target.id !== 'liveTranscriptForm') return;
  event.preventDefault();
  if (!recording || transcript_busy) return;
  const file = recording; transcript_busy = true; transcript_error = ''; render({ keep: true });
  void (async () => {
    try {
      await ensure_session();
      const form = new FormData(); form.set('file', file);
      const response = await fetch('/transcriber', { method: 'POST', body: form });
      if (!response.ok) {
        const data = response.status === 400 ? await response.json().catch(() => ({})) : {};
        throw new Error(data.error === 'google audio exceeds 60 seconds' ? 'Google transcription supports recordings up to 60 seconds.' : data.error === 'invalid google audio' ? 'Google transcription could not read this recording.' : response.status === 429 ? 'Transcription is busy. Try again shortly.' : 'Could not transcribe this recording. Check the format and provider.');
      }
      const data = await response.json();
      if (typeof data.transcription !== 'string') throw new Error('Could not read the transcription response.');
      transcript_text = data.transcription; transcript_done = true;
      transcript_materials = valid_transcript_materials(data.studyMaterials) ? data.studyMaterials : null;
      transcript_notice = data.studyMaterialsError || (data.studyMaterials && !transcript_materials) ? 'Study materials could not be generated; your transcript is available.' : data.studyMaterialsTruncated ? 'Study materials use the first 50,000 characters of the transcript.' : '';
    } catch (error) { transcript_error = error instanceof Error ? error.message : 'Could not transcribe this recording.'; }
    finally { transcript_busy = false; if (state.route === 'transcript') render({ keep: true }); }
  })();
});
if (state.route === 'notes' && !tasks_loaded) void load_tasks().then(() => render({ keep: true })).catch(() => { tasks_error = 'Could not load planner attachments.'; render({ keep: true }); });

let map_topic = '', generated_map = null, map_busy = false, map_error = '';
views.mindmap = () => {
  const current = generated_map?.branches[state.map];
  return page(back() + head('Mind map', 'Connect key concepts') + `<form id="liveMapForm" class="inline-form"><input name="topic" aria-label="Mind map topic" placeholder="What would you like to map?" maxlength="4000" value="${esc(map_topic)}" required ${map_busy ? 'disabled' : ''}><button class="action primary" type="submit" ${map_busy ? 'disabled' : ''}>${map_busy ? 'Generating…' : 'Generate map'}</button></form>${map_busy ? '<p role="status">Mapping concepts…</p>' : ''}${map_error ? `<p role="alert">${esc(map_error)}</p>` : ''}${generated_map ? `<div class="mindmap"><div class="map-center texture-surface"><span>${esc(generated_map.topic)}</span></div>${generated_map.branches.map((branch, i) => `<button class="map-node ${i === state.map ? 'selected' : ''}" data-map="${i}" aria-pressed="${i === state.map}">${icon('map', 25)}<strong>${esc(branch.title)}</strong></button>`).join('')}</div><div class="notice">${icon('info', 20)}<p><strong>${esc(current?.title || generated_map.topic)}</strong><br>${esc(current?.description || generated_map.summary)}</p></div>` : '<p>Choose a topic to generate a mind map.</p>'}`);
};
document.addEventListener('input', event => { if (event.target.form?.id === 'liveMapForm' && event.target.name === 'topic') map_topic = event.target.value; });
document.addEventListener('submit', event => {
  if (event.target.id !== 'liveMapForm') return;
  event.preventDefault();
  const topic = String(new FormData(event.target).get('topic') || '').trim();
  if (!topic || map_busy) return;
  map_topic = topic; map_busy = true; map_error = ''; render({ keep: true });
  void (async () => {
    try {
      await ensure_session();
      const response = await fetch('/mindmap', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ topic }) });
      if (!response.ok) throw new Error(response.status === 429 ? 'Mind map generation is busy. Try again shortly.' : 'Could not create the mind map. Check your model settings.');
      const data = await response.json(), map = data.map;
      if (!map || typeof map.topic !== 'string' || typeof map.summary !== 'string' || !Array.isArray(map.branches) || map.branches.length < 3 || map.branches.length > 8 || !map.branches.every(branch => branch && typeof branch.title === 'string' && typeof branch.description === 'string')) throw new Error('Could not read the mind map.');
      generated_map = map; state.map = 0;
    } catch (error) { map_error = error instanceof Error ? error.message : 'Could not create the mind map.'; }
    finally { map_busy = false; if (state.route === 'mindmap') render({ keep: true }); }
  })();
});

let podcast_topic = '', podcast_data = null, podcast_file = '', podcast_busy = false, podcast_error = '', podcast_status = '';
views.podcast = () => page(back() + head('Podcast', 'Turn a topic into a conversation you can listen to') + `<form id="livePodcastForm" class="inline-form"><input name="topic" aria-label="Podcast topic" placeholder="What would you like to explore?" maxlength="4000" value="${esc(podcast_topic)}" required ${podcast_busy ? 'disabled' : ''}><button class="action primary" type="submit" ${podcast_busy ? 'disabled' : ''}>${podcast_busy ? 'Generating…' : 'Generate podcast'}</button></form>${podcast_status ? `<p role="status">${esc(podcast_status)}</p>` : ''}${podcast_error ? `<p role="alert">${esc(podcast_error)}</p>` : ''}${podcast_data ? `<div class="audio-player"><div class="audio-art texture-surface">${icon('audio', 30)}</div><div class="audio-info"><h2>${esc(podcast_data.title)}</h2><p>${esc(podcast_data.summary)}</p>${podcast_file ? `<audio controls preload="metadata" src="${esc(podcast_file)}">Your browser does not support audio playback.</audio><a class="action secondary" href="${esc(podcast_file)}" download>Download audio</a>` : ''}</div></div><div class="section-title">Transcript</div><div class="list">${podcast_data.segments.map(segment => `<div class="row"><span class="grow"><h3>Speaker ${esc(segment.spk)}</h3><p>${esc(segment.md)}</p></span></div>`).join('')}</div>` : ''}${saved_view('podcast')}`);
document.addEventListener('input', event => { if (event.target.form?.id === 'livePodcastForm' && event.target.name === 'topic') podcast_topic = event.target.value; });
document.addEventListener('submit', event => {
  if (event.target.id !== 'livePodcastForm') return;
  event.preventDefault();
  const topic = String(new FormData(event.target).get('topic') || '').trim();
  if (!topic || podcast_busy) return;
  podcast_topic = topic; podcast_busy = true; podcast_data = null; podcast_file = ''; podcast_error = ''; podcast_status = 'Preparing your script…'; render({ keep: true });
  void (async () => {
    try {
      await ensure_session();
      const response = await fetch('/podcast', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ topic }) });
      if (!response.ok) throw new Error(response.status === 409 ? 'Generated-file storage is full. Delete saved files or contact the administrator.' : response.status === 429 ? 'Podcast generation is busy. Try again shortly.' : 'Could not start the podcast.');
      const job = await response.json(), url = new URL(job.stream, location.href);
      if (url.origin !== location.origin || url.pathname !== '/ws/podcast' || url.searchParams.get('pid') !== job.pid || !/^[a-f0-9-]{36}$/i.test(job.pid)) throw new Error('Invalid podcast stream.');
      url.protocol = url.protocol === 'https:' ? 'wss:' : 'ws:';
      const socket = new WebSocket(url); let received = false, failed = false;
      socket.onmessage = event => {
        try {
          const value = JSON.parse(event.data);
          if (value.type === 'script') {
            const script = value.data;
            if (!script || typeof script.title !== 'string' || typeof script.summary !== 'string' || !Array.isArray(script.segments) || script.segments.length > 16 || !script.segments.every(item => item && ['A', 'B'].includes(item.spk) && typeof item.md === 'string')) throw new Error('invalid script');
            podcast_data = script; podcast_status = 'Recording audio…';
          }
          if (value.type === 'audio_progress' && Number.isInteger(value.i) && Number.isInteger(value.len) && value.len > 0) podcast_status = `Recording part ${value.i + 1} of ${value.len}…`;
          if (value.type === 'audio') {
            if (value.file !== `/podcast/download/${job.pid}/podcast.mp3`) throw new Error('invalid audio');
            received = true; podcast_file = value.file; podcast_status = 'Ready to listen.'; void load_saved('podcast');
          }
          if (value.type === 'error') { failed = true; podcast_error = value.error === 'storage full' ? 'Generated-file storage is full. Delete saved files or contact the administrator.' : 'Could not generate the podcast. Check your model and speech settings.'; podcast_status = ''; }
          if (state.route === 'podcast') render({ keep: true });
        } catch { failed = true; podcast_error = 'Could not read the podcast response.'; podcast_status = ''; socket.close(); }
      };
      socket.onerror = () => { failed = true; podcast_error = 'The podcast connection was interrupted.'; podcast_status = ''; };
      socket.onclose = () => { podcast_busy = false; if (!received && !failed) { podcast_error = 'The connection closed before the podcast was ready.'; podcast_status = ''; } if (state.route === 'podcast') render({ keep: true }); };
    } catch (error) { podcast_busy = false; podcast_status = ''; podcast_error = error instanceof Error ? error.message : 'Could not start the podcast.'; if (state.route === 'podcast') render({ keep: true }); }
  })();
});

const load_current_saved = () => {
  const route = state.route;
  if ((route === 'notes' || route === 'podcast') && !saved_files[route].loaded) void load_saved(route);
};
window.addEventListener('popstate', load_current_saved);
window.addEventListener('hashchange', load_current_saved);
load_current_saved();

let companion_mode = 'text', companion_file = '', companion_question = '', companion_turns = [], companion_busy = false, companion_error = '';
state.companion = '';
const before_companion_go = go;
go = (route, options = {}) => {
  before_companion_go(route, options);
  if (route === 'companion' && !tasks_loaded && !tasks_busy) {
    tasks_busy = true;
    void load_tasks().catch(() => { tasks_error = 'Could not load planner attachments.'; }).finally(() => { tasks_busy = false; if (['companion', 'notes', 'planner', 'library'].includes(state.route)) render({ keep: true }); });
  }
};
views.companion = () => {
  const material = companion_mode === 'text' ? `<label>Material<textarea id="companionText" name="source" class="editor" maxlength="50000" placeholder="Paste your notes or an excerpt…" ${companion_busy ? 'disabled' : ''}>${esc(state.companion)}</textarea></label>` : `<textarea id="companionText" hidden>${esc(state.companion)}</textarea><label>Planner attachment<select name="file" ${companion_busy ? 'disabled' : ''}><option value="">Choose a file</option>${state.sources.map(source => { const path = `/tasks/${source.task_id}/files/${source.id}`; return `<option value="${esc(path)}" ${companion_file === path ? 'selected' : ''}>${esc(source.task)} · ${esc(source.name)}</option>`; }).join('')}</select></label>${!state.sources.length ? `<small>${esc(tasks_error || 'Add a source to a planner task first.')}</small>` : ''}`;
  const turns = companion_turns.map((turn, i) => `<article class="lesson"><h3>${esc(turn.question)}</h3><p>${esc(turn.result.answer)}</p>${turn.result.flashcards.length ? `<h3>Suggested flashcards</h3>${turn.result.flashcards.map((card, j) => `<div class="notice"><p><strong>${esc(card.q)}</strong><br>${esc(card.a)}<br><button class="action secondary" data-live-companion-card="${i}:${j}" ${companion_busy || turn.saved.includes(j) ? 'disabled' : ''}>${turn.saved.includes(j) ? 'Saved' : 'Save card'}</button></p></div>`).join('')}` : ''}</article>`).join('');
  return page(back() + head('Study companion', 'Ask questions grounded in your study material') + `<div class="lesson companion-intro texture-surface"><div><h2>Study alongside your material</h2><p>Answers may still contain mistakes.</p></div></div><form id="liveCompanionForm" class="live-card-form"><label>Study material<select name="mode" ${companion_busy ? 'disabled' : ''}><option value="text" ${companion_mode === 'text' ? 'selected' : ''}>Pasted text</option><option value="file" ${companion_mode === 'file' ? 'selected' : ''}>Planner attachment</option></select></label>${material}<label>Question<textarea name="question" class="editor" maxlength="10000" placeholder="Ask about your material…" ${companion_busy ? 'disabled' : ''}>${esc(companion_question)}</textarea></label><button class="action primary" type="submit" ${companion_busy ? 'disabled' : ''}>${companion_busy ? 'Working…' : 'Ask companion'}</button></form>${companion_error ? `<p role="alert">${esc(companion_error)}</p>` : ''}${turns || '<p>Choose material and ask your first question.</p>'}`);
};
document.addEventListener('input', event => {
  const target = event.target;
  if (target.form?.id !== 'liveCompanionForm') return;
  if (target.name === 'question') companion_question = target.value;
  if (target.name === 'source') { state.companion = target.value; companion_turns = []; }
});
document.addEventListener('change', event => {
  const target = event.target;
  if (target.form?.id !== 'liveCompanionForm') return;
  if (target.name === 'mode') { companion_mode = target.value; companion_turns = []; render({ keep: true }); }
  if (target.name === 'file') { companion_file = target.value; companion_turns = []; }
});
document.addEventListener('submit', event => {
  if (event.target.id !== 'liveCompanionForm') return;
  event.preventDefault();
  const question = companion_question.trim();
  if (companion_busy || !question || (companion_mode === 'text' ? !state.companion.trim() : !companion_file)) return;
  const history = companion_turns.flatMap(turn => [{ role: 'user', content: turn.question }, { role: 'assistant', content: turn.result.answer.slice(0, 10000) }]).slice(-20);
  const body = { question, ...(companion_mode === 'text' ? { documentText: state.companion.trim() } : { filePath: companion_file }), history };
  const encoder = new TextEncoder();
  while (history.length && encoder.encode(JSON.stringify(body)).length > 65536) history.splice(0, 2);
  if (encoder.encode(JSON.stringify(body)).length > 65536) { companion_error = 'This material is too large. Shorten it or use a planner attachment.'; render({ keep: true }); return; }
  companion_busy = true; companion_error = ''; render({ keep: true });
  void (async () => {
    try {
      await ensure_session();
      const response = await fetch('/api/companion/ask', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
      if (!response.ok) throw new Error(response.status === 429 ? 'The companion is busy. Try again shortly.' : response.status === 404 ? 'The source is no longer available.' : 'Could not answer from this material.');
      const data = await response.json(), result = data.companion;
      if (!result || typeof result.topic !== 'string' || typeof result.answer !== 'string' || !Array.isArray(result.flashcards) || result.flashcards.length > 50 || !result.flashcards.every(card => card && typeof card.q === 'string' && typeof card.a === 'string' && Array.isArray(card.tags) && card.tags.every(tag => typeof tag === 'string'))) throw new Error('Could not read the companion response.');
      companion_turns.push({ question, result, saved: [] }); companion_question = '';
    } catch (error) { companion_error = error instanceof Error ? error.message : 'Could not answer.'; }
    finally { companion_busy = false; if (state.route === 'companion') render({ keep: true }); }
  })();
});
document.addEventListener('click', event => {
  const button = event.target.closest('button'), value = button?.dataset.liveCompanionCard;
  if (!value || companion_busy) return;
  const [i, j] = value.split(':').map(Number), turn = companion_turns[i], card = turn?.result.flashcards[j];
  if (!card || turn.saved.includes(j) || !card.q.trim() || !card.a.trim()) return;
  companion_busy = true;
  void (async () => {
    try {
      const tag = (card.tags.find(item => item.trim()) || turn.result.topic.trim() || 'Study companion').slice(0, 200);
      const response = await fetch('/flashcards', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ question: card.q, answer: card.a, tag }) });
      if (!response.ok) throw new Error('Could not save the card.');
      turn.saved.push(j); cards_loaded = false;
    } catch { companion_error = 'Could not save the card.'; }
    finally { companion_busy = false; if (state.route === 'companion') render({ keep: true }); }
  })();
});
if (state.route === 'companion' && !tasks_loaded) void load_tasks().then(() => render({ keep: true })).catch(() => { tasks_error = 'Could not load planner attachments.'; render({ keep: true }); });

let exam_definitions = [], exam_selected = '', exam_data = null, exam_loading = false, exam_loaded = false, exam_busy = false, exam_error = '';
state.exam = { index: 0, answers: {}, marked: {}, finished: false, checked: false, end: 0 };
const load_exam_definitions = async () => {
  if (exam_loading) return;
  exam_loading = true; exam_error = '';
  try {
    await ensure_session();
    const response = await fetch('/exams', { cache: 'no-store' });
    if (!response.ok) throw new Error('Could not load exams.');
    const data = await response.json();
    if (!Array.isArray(data.exams) || !data.exams.every(item => item && typeof item.id === 'string' && /^[a-zA-Z0-9_-]{1,100}$/.test(item.id) && typeof item.name === 'string')) throw new Error('Could not load exams.');
    exam_definitions = data.exams; exam_selected = exam_selected || exam_definitions[0]?.id || ''; exam_loaded = true;
  } catch { exam_error = 'Could not load exams.'; }
  finally { exam_loading = false; if (state.route === 'exam') render({ keep: true }); }
};
const before_exam_go = go;
go = (route, options = {}) => { before_exam_go(route, options); if (route === 'exam' && !exam_loaded) void load_exam_definitions(); };
views.exam = () => {
  const q = state.exam, questions = exam_data?.sections.flatMap(part => part.items.map(item => ({ ...item, section: part.title }))) || [], current = questions[q.index];
  const form = `<form id="liveExamForm" class="inline-form"><label>Choose an exam <select name="exam" ${exam_busy || (!!exam_data && !q.finished) ? 'disabled' : ''}><option value="">Choose an exam</option>${exam_definitions.map(item => `<option value="${esc(item.id)}" ${item.id === exam_selected ? 'selected' : ''}>${esc(item.name)}</option>`).join('')}</select></label><button class="action primary" type="submit" ${!exam_selected || exam_busy || (!!exam_data && !q.finished) ? 'disabled' : ''}>${exam_busy ? 'Generating…' : exam_data ? 'Generate another' : 'Generate exam'}</button></form>`;
  if (!current) return page(back() + `<div class="practice-shell">${head('ExamLab', 'Practice under a timer and review your answers. Your attempt lasts while this page stays open.')}${form}${exam_error ? `<p role="alert">${esc(exam_error)}</p>` : ''}${exam_loading ? '<p role="status">Loading exams…</p>' : !exam_definitions.length ? '<p>No exam definitions are available.</p>' : ''}${exam_busy ? '<p role="status">Creating your exam…</p>' : ''}</div>`);
  const answered = Object.keys(q.answers).length, score = questions.filter((item, i) => q.answers[i] === item.correct - 1).length;
  if (q.finished) return page(back() + `<div class="practice-shell">${head('Session complete', exam_data.name)}${form}${exam_error ? `<p role="alert">${esc(exam_error)}</p>` : ''}<div class="result-panel texture-surface"><div><div class="result-number">${score}<span style="font-size:.5em;color:#aaa">/${questions.length}</span></div><p>${answered} answered</p></div></div><div class="list">${questions.map((item, i) => `<div class="row">${icon(q.answers[i] === item.correct - 1 ? 'check' : 'close')}<span class="grow"><h3>${esc(item.question)}</h3><p>Your answer: ${esc(q.answers[i] === undefined ? 'Unanswered' : item.options[q.answers[i]])}<br>Correct: ${esc(item.options[item.correct - 1])}<br>${esc(item.explanation)}</p></span></div>`).join('')}</div></div>`);
  const seconds = q.end ? Math.max(0, Math.ceil((q.end - Date.now()) / 1000)) : 0;
  return page(back() + `<div class="practice-shell">${head('ExamLab', `${exam_data.name} · ${current.section}`, q.end ? `<span class="timer" id="examTimer" aria-label="Time remaining">${String(Math.floor(seconds / 60)).padStart(2, '0')}:${String(seconds % 60).padStart(2, '0')}</span>` : '<span>No time limit</span>')}${ledProgress(questions.length, questions.map((_, i) => Object.hasOwn(q.answers, i)), 'Questions answered')}<div class="quiz-counters"><span>Question ${q.index + 1} / ${questions.length}</span><span>${answered} answered</span></div><div class="quiz-prompt texture-surface"><h2 class="quiz-question">${esc(current.question)}</h2></div><div class="option-list">${current.options.map((option, i) => `<button class="option ${q.answers[q.index] === i ? 'selected' : ''}" data-pick="${i}" aria-pressed="${q.answers[q.index] === i}"><span class="letter">${String.fromCharCode(65 + i)}</span>${esc(option)}</button>`).join('')}</div><div class="bottom-actions">${button('Previous', 'quiz-prev', 'left', 'secondary', q.index === 0 ? 'disabled' : '')}${button(q.marked[q.index] ? 'Unmark' : 'Mark for review', 'exam-mark', '', 'secondary')}${button('Clear', 'live-exam-clear', '', 'secondary')}${button(q.index === questions.length - 1 ? 'Submit exam' : 'Next', 'quiz-next', 'right', 'primary')}</div><div class="section-title">Question navigator</div><div class="live-exam-nav">${questions.map((_, i) => `<button class="action ${i === q.index ? 'primary' : 'secondary'}" data-jump-q="${i}" aria-label="Question ${i + 1}${q.marked[i] ? ', marked' : ''}">${i + 1}${q.marked[i] ? '·' : ''}</button>`).join('')}</div>${button('Submit exam', 'live-exam-submit', 'check', 'secondary')}</div>`);
};
const before_exam_action = action;
action = name => {
  if (name === 'live-exam-clear') { delete state.exam.answers[state.exam.index]; render(); return; }
  if (name === 'live-exam-submit') { state.exam.finished = true; render({ resetScroll: true }); return; }
  before_exam_action(name);
};
const before_exam_quiz_action = quizAction;
quizAction = name => {
  if (state.route !== 'exam') return before_exam_quiz_action(name);
  const q = state.exam, count = exam_data?.sections.reduce((sum, part) => sum + part.items.length, 0) || 0;
  if (name === 'quiz-prev') q.index = Math.max(0, q.index - 1);
  if (name === 'exam-mark') q.marked[q.index] = !q.marked[q.index];
  if (name === 'quiz-next') { if (q.index === count - 1) q.finished = true; else q.index++; }
  render();
};
document.addEventListener('change', event => { if (event.target.form?.id === 'liveExamForm' && event.target.name === 'exam') { exam_selected = event.target.value; render({ keep: true }); } });
document.addEventListener('submit', event => {
  if (event.target.id !== 'liveExamForm') return;
  event.preventDefault();
  if (!exam_selected || exam_busy || (exam_data && !state.exam.finished)) return;
  const selected = exam_selected; exam_busy = true; exam_error = ''; render({ keep: true });
  void (async () => {
    try {
      await ensure_session();
      const response = await fetch('/exam', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ examId: selected }) });
      if (!response.ok) throw new Error('Could not start the exam.');
      const data = await response.json(), url = new URL(data.stream, location.href);
      if (url.origin !== location.origin || url.pathname !== '/ws/exams' || url.searchParams.get('runId') !== data.runId || !/^[a-f0-9-]{36}$/i.test(data.runId)) throw new Error('Invalid exam stream.');
      url.protocol = url.protocol === 'https:' ? 'wss:' : 'ws:';
      const socket = new WebSocket(url), chunks = []; let total = 0, size = 0, received = false, failed = false;
      socket.onmessage = event => {
        try {
          const value = JSON.parse(event.data);
          if (value.type === 'exam.chunk') {
            if (value.id !== data.runId || value.encoding !== 'plain' || !Number.isInteger(value.total) || value.total < 1 || value.total > 8 || value.idx !== chunks.length || (total && total !== value.total) || typeof value.data !== 'string' || value.data.length > 131072) throw new Error('invalid chunk');
            total = value.total; size += value.data.length; if (size > 1048576) throw new Error('exam too large'); chunks.push(value.data);
          }
          if (value.type === 'exam.done') {
            if (value.id !== data.runId || !total || value.total !== total || chunks.length !== total) throw new Error('missing chunks');
            const parsed = JSON.parse(chunks.join('')), exam = parsed.payload;
            if (parsed.examId !== selected || exam?.examId !== selected || typeof exam.name !== 'string' || !Array.isArray(exam.sections) || !exam.sections.length || exam.sections.length > 10 || !exam.sections.every(part => typeof part.title === 'string' && Number.isInteger(part.durationSec) && part.durationSec >= 0 && Array.isArray(part.items) && part.items.length > 0 && part.items.length <= 50 && part.items.every(item => item && typeof item.question === 'string' && Array.isArray(item.options) && item.options.length === 4 && item.options.every(option => typeof option === 'string') && Number.isInteger(item.correct) && item.correct >= 1 && item.correct <= 4 && typeof item.explanation === 'string')) || exam.sections.reduce((sum, part) => sum + part.items.length, 0) > 100) throw new Error('invalid exam');
            const duration = exam.sections.every(part => part.durationSec > 0) ? exam.sections.reduce((sum, part) => sum + part.durationSec, 0) : 0;
            received = true; exam_data = exam; state.exam = { index: 0, answers: {}, marked: {}, finished: false, checked: false, end: duration ? Date.now() + duration * 1000 : 0 };
          }
          if (value.type === 'error') { failed = true; exam_error = 'Could not generate the exam. Check your model settings.'; }
          if (state.route === 'exam') render({ keep: true });
        } catch { failed = true; exam_error = 'Could not read the generated exam.'; socket.close(); }
      };
      socket.onerror = () => { failed = true; exam_error = 'The exam connection was interrupted.'; };
      socket.onclose = () => { exam_busy = false; if (!received && !failed) exam_error = 'The connection closed before the exam was ready.'; if (state.route === 'exam') render({ keep: true }); };
    } catch (error) { exam_busy = false; exam_error = error instanceof Error ? error.message : 'Could not start the exam.'; if (state.route === 'exam') render({ keep: true }); }
  })();
});
if (state.route === 'exam') void load_exam_definitions();

let debate_list = [], debate_next = null, debate_current = null, debate_topic = '', debate_position = 'for', debate_busy = false, debate_error = '', debates_loaded = false;
state.debate = '';
const load_debates = async (more = false) => {
  if (more && !debate_next) return;
  await ensure_session();
  const response = await fetch('/debates' + (more ? `?before=${encodeURIComponent(debate_next)}` : ''), { cache: 'no-store' });
  if (!response.ok) throw new Error('Could not load debates.');
  const data = await response.json();
  const next = data.next ?? null;
  if (!Array.isArray(data.debates) || (next !== null && (typeof next !== 'string' || !/^(0|[1-9]\d{0,15}):[a-f0-9-]{36}$/i.test(next)))) throw new Error('Could not load debates.');
  const known = new Set(more ? debate_list.map(item => item.id) : []);
  debate_list = [...(more ? debate_list : []), ...data.debates.filter(item => !known.has(item.id))];
  debate_next = next; debates_loaded = true;
};
const load_debate = async id => {
  const response = await fetch(`/debate/${encodeURIComponent(id)}`, { cache: 'no-store' });
  if (!response.ok) throw new Error('Could not open debate.');
  const data = await response.json(), session = data.session;
  if (!session || session.id !== id || typeof session.topic !== 'string' || !['for', 'against'].includes(session.position) || !Array.isArray(session.messages) || !session.messages.every(message => message && ['user', 'assistant'].includes(message.role) && typeof message.content === 'string')) throw new Error('Could not read debate.');
  return session;
};
const before_debate_go = go;
go = (route, options = {}) => {
  before_debate_go(route, options);
  if (route === 'debate' && !debates_loaded && !debate_busy) {
    debate_busy = true;
    void load_debates().catch(() => { debate_error = 'Could not load debates.'; }).finally(() => { debate_busy = false; if (state.route === 'debate') render({ keep: true }); });
  }
};
views.debate = () => {
  const current = debate_current, review = current?.analysis;
  const history = debate_list.length || debate_next ? `<div class="section-title">Recent debates</div><div class="list">${debate_list.map(item => `<div class="library-row history-row"><button class="row" data-live-debate-open="${esc(item.id)}" ${debate_busy ? 'disabled' : ''}><span class="grow"><h3>${esc(item.topic)}</h3><p>${esc(item.position)}</p></span>${icon('chevron', 15)}</button><button class="icon-button" data-live-debate-delete="${esc(item.id)}" aria-label="Delete ${esc(item.topic)}" title="Delete debate" ${debate_busy ? 'disabled' : ''}>${icon('trash', 17)}</button></div>`).join('')}</div>${debate_next ? `<button class="action secondary" data-live-debate-more ${debate_busy ? 'disabled' : ''}>Load more</button>` : ''}` : '';
  const review_groups = review ? [['Your strengths', review.userStrengths], ['Ways to improve', review.userWeaknesses], ['Opponent strengths', review.aiStrengths], ['Opponent weaknesses', review.aiWeaknesses], ['Key moments', review.keyMoments]].filter(([, items]) => Array.isArray(items) && items.length).map(([heading, items]) => `<h3>${heading}</h3><ul>${items.map(item => `<li>${esc(item)}</li>`).join('')}</ul>`).join('') : '';
  const discussion = current ? `<div class="lesson"><h2>${esc(current.topic)}</h2><p>Your position: ${esc(current.position)}</p>${current.messages.length ? current.messages.map(message => `<article><h3>${message.role === 'user' ? 'You' : 'Opponent'}</h3><p>${esc(message.content)}</p></article>`).join('') : '<p>Make the opening argument.</p>'}${current.status && current.status !== 'active' ? `<p>Debate ended${current.winner ? ` · ${esc(current.winner === 'draw' ? 'Draw' : current.winner === 'user' ? 'You won' : 'Opponent won')}` : ''}.</p>` : ''}${review ? `<h2>Review</h2><p>${esc(review.reason)}</p>${review_groups}<p>${esc(review.overallAssessment)}</p>` : ''}</div>` : '<p>Start a debate or open a previous one.</p>';
  const active = current && (!current.status || current.status === 'active');
  return page(back() + head('Debate', 'Test a position and examine the arguments') + `<form id="liveDebateStart" class="live-card-form"><label>Motion<input type="text" name="topic" maxlength="4000" value="${esc(debate_topic)}" placeholder="What would you like to debate?" required ${debate_busy ? 'disabled' : ''}></label><label>Your position<select name="position" ${debate_busy ? 'disabled' : ''}><option value="for" ${debate_position === 'for' ? 'selected' : ''}>For</option><option value="against" ${debate_position === 'against' ? 'selected' : ''}>Against</option></select></label><button class="action primary" type="submit" ${debate_busy ? 'disabled' : ''}>Start debate</button></form>${debate_error ? `<p role="alert">${esc(debate_error)}</p>` : ''}${debate_busy ? '<p role="status">Working…</p>' : ''}${discussion}<form id="liveDebateArgument" class="live-card-form" ${active ? '' : 'hidden'}><label>Your argument<textarea id="debateText" name="argument" class="editor" maxlength="10000" placeholder="Write your argument…" ${debate_busy ? 'disabled' : ''}>${esc(state.debate)}</textarea></label><div class="bottom-actions"><button class="action primary" type="submit" ${debate_busy ? 'disabled' : ''}>Submit argument</button>${button('End and review', 'live-debate-review', 'check', 'secondary', debate_busy || !current?.messages.length ? 'disabled' : '')}</div></form>${current && !active && !review && current.messages.length ? button('Review debate', 'live-debate-review', 'check', 'secondary', debate_busy ? 'disabled' : '') : ''}${history}`);
};
const debate_run = async operation => {
  if (!debate_current || debate_busy || (operation === 'argue' && !state.debate.trim())) return;
  const id = debate_current.id, argument = state.debate.trim();
  debate_busy = true; debate_error = ''; if (state.route === 'debate') render({ keep: true });
  try {
    const url = new URL(operation === 'argue' ? '/ws/debate' : '/ws/debate/analyze', location.href);
    url.protocol = url.protocol === 'https:' ? 'wss:' : 'ws:'; url.searchParams.set('debateId', id);
    const socket = new WebSocket(url);
    await new Promise((resolve, reject) => {
      let posted = false, settled = false;
      const finish = error => {
        if (settled) return;
        settled = true; clearTimeout(timer); socket.close();
        if (error) reject(error); else resolve();
      };
      const timer = setTimeout(() => finish(new Error('The response took too long. Reopen the debate to check it.')), 75000);
      socket.onopen = () => {
        void fetch(`/debate/${encodeURIComponent(id)}/${operation}`, { method: 'POST', ...(operation === 'argue' ? { headers: { 'content-type': 'application/json' }, body: JSON.stringify({ argument }) } : {}) }).then(response => {
          if (!response.ok) finish(new Error(response.status === 429 ? 'This debate is busy. Try again shortly.' : 'Could not start the debate response.'));
          else posted = true;
        }).catch(() => finish(new Error('Could not start the debate response.')));
      };
      socket.onmessage = event => {
        try {
          const data = JSON.parse(event.data);
          if (data.type === 'error') finish(new Error('The debate response failed.'));
          if (operation === 'argue' && ['ai_complete', 'ai_concede'].includes(data.type)) finish();
          if (operation === 'analyze' && data.type === 'complete') finish();
        } catch { finish(new Error('Could not read the debate response.')); }
      };
      socket.onerror = () => finish(new Error('The debate connection was interrupted.'));
      socket.onclose = () => { if (!settled) finish(new Error(posted ? 'The connection closed before the response was ready.' : 'Could not connect to the debate.')); };
    });
    debate_current = await load_debate(id);
    if (operation === 'argue') state.debate = '';
  } catch (error) {
    debate_error = error instanceof Error ? error.message : 'Debate failed.';
    try { debate_current = await load_debate(id); } catch { /* keep the last known debate */ }
  } finally { debate_busy = false; if (state.route === 'debate') render({ keep: true }); }
};
const before_debate_action = action;
action = name => { if (name === 'live-debate-review') { void debate_run('analyze'); return; } before_debate_action(name); };
document.addEventListener('input', event => { if (event.target.form?.id === 'liveDebateStart' && event.target.name === 'topic') debate_topic = event.target.value; });
document.addEventListener('change', event => { if (event.target.form?.id === 'liveDebateStart' && event.target.name === 'position') debate_position = event.target.value; });
document.addEventListener('submit', event => {
  if (event.target.id === 'liveDebateArgument') { event.preventDefault(); void debate_run('argue'); return; }
  if (event.target.id !== 'liveDebateStart') return;
  event.preventDefault();
  const topic = debate_topic.trim(); if (!topic || debate_busy) return;
  debate_busy = true; debate_error = ''; render({ keep: true });
  void (async () => {
    try {
      await ensure_session();
      const response = await fetch('/debate/start', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ topic, position: debate_position }) });
      if (!response.ok) throw new Error(response.status === 409 ? 'The debate limit is reached. Delete a debate before starting another.' : 'Could not start debate.');
      const data = await response.json();
      if (!/^[a-f0-9-]{36}$/i.test(data.debateId)) throw new Error('Invalid debate.');
      const [current] = await Promise.all([load_debate(data.debateId), load_debates()]);
      debate_current = current; debate_topic = ''; state.debate = '';
    } catch (error) { debate_error = error instanceof Error ? error.message : 'Could not start debate.'; }
    finally { debate_busy = false; if (state.route === 'debate') render({ keep: true }); }
  })();
});
document.addEventListener('click', event => {
  const button = event.target.closest('button'), id = button?.dataset.liveDebateOpen, remove = button?.dataset.liveDebateDelete;
  if (debate_busy) return;
  if (button && Object.hasOwn(button.dataset, 'liveDebateMore')) {
    debate_busy = true; debate_error = ''; render({ keep: true });
    void load_debates(true).catch(() => { debate_error = 'Could not load more debates.'; }).finally(() => { debate_busy = false; if (state.route === 'debate') render({ keep: true }); });
    return;
  }
  if (remove) {
    const item = debate_list.find(value => value.id === remove);
    if (!item || !window.confirm(`Delete "${item.topic}", its arguments and review, and any unsent argument?`)) return;
    debate_busy = true; debate_error = ''; render({ keep: true });
    void fetch(`/debate/${encodeURIComponent(remove)}`, { method: 'DELETE' }).then(response => {
      if (!response.ok) throw new Error('delete failed');
      debate_list = debate_list.filter(value => value.id !== remove);
      if (debate_current?.id === remove) { debate_current = null; state.debate = ''; }
    }).catch(() => { debate_error = 'Could not delete the debate.'; }).finally(() => { debate_busy = false; if (state.route === 'debate') render({ keep: true }); });
    return;
  }
  if (!id) return;
  debate_busy = true; debate_error = '';
  void load_debate(id).then(session => { debate_current = session; state.debate = ''; }).catch(() => { debate_error = 'Could not open debate.'; }).finally(() => { debate_busy = false; if (state.route === 'debate') render({ keep: true }); });
});
if (state.route === 'debate' && !debates_loaded) void load_debates().then(() => render({ keep: true })).catch(() => { debate_error = 'Could not load debates.'; render({ keep: true }); });

const original_learn = learn;
views.learn = () => {
  const session = active(), markup = original_learn();
  if (!session.before) return markup;
  return markup.replace('<div class="transcript">', `<div class="transcript"><button class="action secondary" data-action="load-earlier" ${session.history_loading ? 'disabled' : ''}>${session.history_loading ? 'Loading…' : 'Load earlier messages'}</button>`);
};
const before_history_action = action;
action = name => {
  if (name !== 'load-earlier') return before_history_action(name);
  const session = active(), cursor = session.before;
  if (!cursor || session.history_loading) return;
  session.history_loading = true; render({ keep: true });
  void (async () => {
    try {
      const response = await fetch(`/chats/${encodeURIComponent(session.id)}?before=${encodeURIComponent(cursor)}`, { cache: 'no-store' });
      if (!response.ok) throw new Error('Could not load earlier messages.');
      const data = await response.json();
      if (!Array.isArray(data.messages)) throw new Error('Could not load earlier messages.');
      session.messages = [...data.messages.map(item => ({ who: item.role === 'user' ? 'user' : 'assistant', text: String(item.content), ...(Number.isSafeInteger(item.seq) ? { seq: item.seq } : {}) })), ...session.messages];
      session.before = data.before;
    } catch { toast('Could not load earlier messages.'); }
    finally { session.history_loading = false; if (state.active === session.id && state.route === 'learn') render({ keep: true }); }
  })();
};

window.__pagelm_restore = () => { if (document.getElementById('app')) render({ keep: true }); };

void ready.then(() => {
  if (!models_summary && !models_summary_loading) void refresh_model_summary();
  if (!cards_loaded && !cards_loading) void load_cards().then(() => {
    if (['learn', 'practice'].includes(state.route) && document.activeElement?.id !== 'prompt') render({ keep: true });
  });
  if (!tasks_loaded && !tasks_busy) {
    tasks_busy = true;
    void load_tasks().catch(() => { tasks_error = 'Could not load tasks and sources.'; }).finally(() => {
      tasks_busy = false;
      if (['planner', 'library', 'notes', 'companion'].includes(state.route) || (state.route === 'learn' && document.activeElement?.id !== 'prompt')) render({ keep: true });
      else renderNav();
    });
  }
}).catch(() => {});

let reminder_socket = null, reminder_timer = null, reminder_attempt = 0, reminder_paused = false, reminder_connecting = false;
let reminder_connected = false, reminder_busy = false, reminder_expanded = false;
let reminder_cursor = null;
let reminder_draft = { text: '', due: '', task: '' };
const reminder_queue = [];
let reminder_skipped = 0;
const reminder_notice = document.createElement('section');
reminder_notice.className = 'live-reminder-notice';
reminder_notice.hidden = true;
reminder_notice.setAttribute('aria-label', 'Reminder');
const reminder_message = document.createElement('p');
reminder_message.setAttribute('role', 'status');
const reminder_dismiss = document.createElement('button');
reminder_dismiss.type = 'button'; reminder_dismiss.textContent = 'Dismiss';
reminder_notice.append(reminder_message, reminder_dismiss); document.body.append(reminder_notice);
const show_reminder = () => {
  reminder_notice.hidden = !reminder_queue.length && !reminder_skipped;
  reminder_message.textContent = reminder_queue[0] || (reminder_skipped ? `${reminder_skipped} additional reminders could not be displayed.` : '');
};
reminder_dismiss.addEventListener('click', () => { if (reminder_queue.length) reminder_queue.shift(); else reminder_skipped = 0; show_reminder(); });
const reminder_status = () => {
  const node = $('liveReminderStatus');
  if (node) node.textContent = reminder_connected ? 'Connected. Due reminders appear while the workspace is open.' : 'Connecting. Due reminders will appear after the workspace reconnects.';
};
const reminder_retry = () => {
  if (reminder_paused || reminder_timer) return;
  const delay = Math.min(30000, 1000 * 2 ** Math.min(reminder_attempt++, 5));
  reminder_timer = setTimeout(() => { reminder_timer = null; void connect_reminders(); }, delay);
};
const connect_reminders = async () => {
  if (reminder_paused || reminder_socket || reminder_connecting) return;
  reminder_connecting = true;
  try {
    await ensure_session();
    if (reminder_paused) return;
    const url = new URL('/ws/planner', location.href); url.protocol = url.protocol === 'https:' ? 'wss:' : 'ws:';
    if (reminder_cursor !== null) url.searchParams.set('after', String(reminder_cursor));
    const socket = new WebSocket(url); reminder_socket = socket;
    socket.onopen = () => { if (reminder_socket !== socket) return; reminder_connected = true; reminder_attempt = 0; reminder_status(); };
    socket.onmessage = event => {
      if (reminder_socket !== socket) return;
      try {
        const value = JSON.parse(event.data);
        if (value.type === 'ready' && Number.isSafeInteger(value.cursor) && value.cursor >= 0) { reminder_cursor = value.cursor; refresh_planner(); return; }
        if (Number.isSafeInteger(value.seq) && value.seq >= 0 && reminder_cursor !== null && value.seq <= reminder_cursor) return;
        if (['task.created', 'task.updated', 'task.deleted', 'task.files.added', 'task.file.removed', 'plan.update', 'weekly.update', 'slot.update', 'session.ended'].includes(value.type)) refresh_planner();
        const notice = value.type === 'reminder' || value.type === 'break.reminder' ? value.text : ['daily.digest', 'evening.review'].includes(value.type) ? value.message : '';
        if (typeof notice === 'string' && notice.trim()) {
          if (reminder_queue.length < 1000) reminder_queue.push(notice); else reminder_skipped++;
          show_reminder();
        }
        if (Number.isSafeInteger(value.seq) && value.seq >= 0) reminder_cursor = value.seq;
      } catch { /* ignore malformed events */ }
    };
    socket.onerror = () => socket.close();
    socket.onclose = () => {
      if (reminder_socket !== socket) return;
      reminder_socket = null; reminder_connected = false; reminder_status(); reminder_retry();
    };
  } catch { reminder_connected = false; reminder_status(); reminder_retry(); }
  finally { reminder_connecting = false; }
};
window.addEventListener('pagehide', () => {
  reminder_paused = true; reminder_connected = false;
  if (reminder_timer) clearTimeout(reminder_timer);
  reminder_timer = null;
  const socket = reminder_socket; reminder_socket = null; socket?.close();
});
window.addEventListener('pageshow', () => { reminder_paused = false; void connect_reminders(); });

const before_reminder_planner = views.planner;
views.planner = () => before_reminder_planner().replace('<div class="list">', `<details id="liveReminderDetails" class="live-reminder-details" ${reminder_expanded ? 'open' : ''}><summary>Schedule a reminder</summary><form id="liveReminderForm" class="live-task-form"><label>Reminder<input type="text" name="text" maxlength="5000" value="${esc(reminder_draft.text)}" required></label><label>When<input type="datetime-local" name="due" value="${esc(reminder_draft.due)}" required></label><label>Task (optional)<select name="task"><option value="">No task</option>${server_tasks.map(task => `<option value="${esc(task.id)}" ${reminder_draft.task === task.id ? 'selected' : ''}>${esc(task.title)}</option>`).join('')}</select></label><button class="action primary" type="submit" ${reminder_busy ? 'disabled' : ''}>${reminder_busy ? 'Scheduling…' : 'Schedule'}</button></form><small id="liveReminderStatus">${reminder_connected ? 'Connected. Due reminders appear while the workspace is open.' : 'Connecting. Due reminders will appear after the workspace reconnects.'}</small></details><div class="list">`);
document.addEventListener('toggle', event => { if (event.target.id === 'liveReminderDetails') reminder_expanded = event.target.open; }, true);
document.addEventListener('input', event => { if (event.target.form?.id === 'liveReminderForm' && Object.hasOwn(reminder_draft, event.target.name)) reminder_draft[event.target.name] = event.target.value; });
document.addEventListener('change', event => { if (event.target.form?.id === 'liveReminderForm' && event.target.name === 'task') reminder_draft.task = event.target.value; });
document.addEventListener('submit', event => {
  if (event.target.id !== 'liveReminderForm') return;
  event.preventDefault();
  if (reminder_busy) return;
  const form = new FormData(event.target);
  reminder_draft = { text: String(form.get('text') || ''), due: String(form.get('due') || ''), task: String(form.get('task') || '') };
  const submitted = { ...reminder_draft }, text = submitted.text.trim(), date = new Date(submitted.due), task = submitted.task;
  if (!text || !Number.isFinite(date.getTime())) return toast('Enter a reminder and a valid time.');
  reminder_busy = true; reminder_expanded = true; render({ keep: true });
  void (async () => {
    try {
      await ensure_session();
      const response = await fetch('/reminders/schedule', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ text, scheduledFor: date.toISOString(), ...(task ? { taskId: task } : {}) }) });
      if (!response.ok) throw new Error(response.status === 404 ? 'That task is no longer available.' : 'Could not schedule the reminder.');
      if (Object.keys(submitted).every(key => reminder_draft[key] === submitted[key])) reminder_draft = { text: '', due: '', task: '' };
      toast('Reminder scheduled.');
    } catch (error) { toast(error instanceof Error ? error.message : 'Could not schedule the reminder.'); }
    finally { reminder_busy = false; if (state.route === 'planner') render({ keep: true }); }
  })();
});
void connect_reminders();

// NotebookLM-style studio tools and the personal learning profile.
const studio_request = async (path, options = {}) => {
  await ensure_session();
  const response = await fetch(path, options);
  let data = null;
  try { data = await response.json(); } catch {}
  return { response, data };
};
const studio_json = (method, body) => ({ method, headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
const studio_slug = text => String(text || 'study').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60) || 'study';
const studio_uuid = value => typeof value === 'string' && /^[a-f0-9-]{36}$/i.test(value);
const studio_date = value => {
  const date = new Date(value);
  return Number.isFinite(date.getTime()) ? date.toLocaleString([], { month: 'short', day: 'numeric', year: 'numeric' }) : '';
};
const record_learning_event = payload => {
  void ensure_session().then(() => fetch('/learning/events', studio_json('POST', payload))).catch(() => {});
};

// Reports
let report_topic = '', report_kind = 'briefing', report_data = null, report_meta = null, report_busy = false, report_error = '';
let report_saved = [], report_saved_loaded = false, report_saved_loading = false, report_saved_error = '';
let report_loading_id = '', report_deleting_id = '';
const report_kinds = [['briefing', 'Briefing'], ['study-guide', 'Study guide'], ['faq', 'FAQ'], ['timeline', 'Timeline']];
const report_kind_label = value => (report_kinds.find(([key]) => key === value) || [value, 'Report'])[1];
const report_markdown = (meta, data) => {
  const lines = [`# ${data.title}`, ''];
  if (data.subtitle) lines.push(`_${data.subtitle}_`, '');
  lines.push(`**${report_kind_label(meta?.kind)}** · ${meta?.topic || ''}`, '');
  data.sections.forEach((section, index) => {
    lines.push(`## ${index + 1}. ${section.heading}`, '', section.summary, '');
    section.bullets.forEach(bullet => lines.push(`- ${bullet}`));
    lines.push('');
  });
  if (data.keyTerms?.length) {
    lines.push('## Key terms', '');
    data.keyTerms.forEach(term => lines.push(`- **${term.term}** — ${term.definition}`));
    lines.push('');
  }
  if (data.questions?.length) {
    lines.push('## Check your understanding', '');
    data.questions.forEach(item => lines.push(`**${item.question}**`, '', item.answer, ''));
  }
  return lines.join('\n');
};
const report_sheet = () => {
  if (!report_data) return `<div class="report-empty"><h2>Your next study document</h2><p>Choose a topic and a format. The report uses your learning profile and LongMemory when personalisation is on.</p></div>`;
  const data = report_data;
  return `<article class="report-sheet" id="reportSheet">
    <header class="report-head"><span class="report-kind">${esc(report_kind_label(report_meta?.kind))} · ${esc(report_meta?.topic || '')}</span><h2>${esc(data.title)}</h2>${data.subtitle ? `<p class="report-subtitle">${esc(data.subtitle)}</p>` : ''}</header>
    <div class="report-body">${data.sections.map((section, index) => `<section class="report-section"><h3><span class="report-num">${String(index + 1).padStart(2, '0')}</span>${esc(section.heading)}</h3><p>${esc(section.summary)}</p><ul>${section.bullets.map(bullet => `<li>${esc(bullet)}</li>`).join('')}</ul></section>`).join('')}</div>
    ${data.keyTerms?.length ? `<section class="report-terms"><h3>Key terms</h3><dl>${data.keyTerms.map(term => `<div><dt>${esc(term.term)}</dt><dd>${esc(term.definition)}</dd></div>`).join('')}</dl></section>` : ''}
    ${data.questions?.length ? `<section class="report-questions"><h3>Check your understanding</h3>${data.questions.map(item => `<details><summary>${esc(item.question)}</summary><p>${esc(item.answer)}</p></details>`).join('')}</section>` : ''}
  </article>`;
};
const report_saved_view = () => {
  const rows = report_saved.map(item => `<div class="studio-saved-row ${report_meta?.id === item.id ? 'selected' : ''}"><span class="studio-saved-copy"><strong>${esc(item.title)}</strong><small>${esc(report_kind_label(item.kind))} · ${esc(item.topic)} · ${esc(studio_date(item.created))}</small></span><span class="studio-saved-actions"><button class="action secondary" data-studio="report-open" data-id="${esc(item.id)}" ${report_loading_id || report_deleting_id ? 'disabled' : ''}>${report_loading_id === item.id ? 'Opening…' : 'Open'}</button><button class="action secondary danger" data-studio="report-delete" data-id="${esc(item.id)}" ${report_deleting_id ? 'disabled' : ''}>Delete</button></span></div>`).join('');
  return `<section class="studio-saved"><div class="studio-saved-head"><h2>Saved reports</h2>${report_saved_loading ? '<span>Loading…</span>' : ''}</div>${report_saved_error ? `<p role="alert">${esc(report_saved_error)}</p><button class="action secondary" data-studio="report-refresh">Try again</button>` : ''}${rows || (!report_saved_loading ? '<p class="learning-empty">Reports you generate are saved to your account and appear here.</p>' : '')}</section>`;
};
views.report = () => {
  const actions = report_data ? `<div class="studio-actions"><button class="action secondary" data-studio="report-export">${icon('download', 17)}<span>Export Markdown</span></button><button class="action secondary" data-studio="report-print">${icon('file', 17)}<span>Print</span></button></div>` : '';
  const form = `<form id="studioReportForm" class="live-card-form studio-form"><label>Topic<input name="topic" maxlength="4000" value="${esc(report_topic)}" placeholder="e.g. Chemical bonding" required ${report_busy ? 'disabled' : ''}></label><label>Format<select name="kind" ${report_busy ? 'disabled' : ''}>${report_kinds.map(([value, label]) => `<option value="${value}" ${report_kind === value ? 'selected' : ''}>${label}</option>`).join('')}</select></label><button class="action primary" type="submit" ${report_busy ? 'disabled' : ''}>${report_busy ? 'Writing report…' : 'Generate report'}</button><small>Reports read your goals, preferences and weak topics when personalisation is enabled.</small></form>`;
  return page(back() + head('Report', 'Turn a topic into a structured briefing, study guide, FAQ or timeline', actions) + `<div class="report-studio">${form}${report_busy ? '<p role="status">Researching and writing your report…</p>' : ''}${report_error ? `<p role="alert">${esc(report_error)}</p>` : ''}${report_sheet()}${report_saved_view()}</div>`);
};
const load_studio_reports = async (silent = false) => {
  if (report_saved_loading) return;
  report_saved_loading = true; report_saved_error = '';
  if (!silent && state.route === 'report') render({ keep: true });
  try {
    const { response, data } = await studio_request('/report', { cache: 'no-store' });
    if (!response.ok || !data || !Array.isArray(data.reports)) throw new Error('load failed');
    report_saved = data.reports.filter(item => item && studio_uuid(item.id) && typeof item.title === 'string');
    report_saved_loaded = true;
  } catch { report_saved_error = 'Could not load saved reports.'; }
  finally { report_saved_loading = false; if (state.route === 'report') render({ keep: true }); }
};

// Video overviews
let video_topic = '', video_style = 'editorial', video_data = null, video_meta = null, video_index = 0, video_busy = false, video_error = '';
let video_playing = false, video_play_token = 0, video_timer = null;
let video_saved = [], video_saved_loaded = false, video_saved_loading = false, video_saved_error = '';
let video_loading_id = '', video_deleting_id = '';
const video_styles = [['editorial', 'Editorial'], ['cinematic', 'Cinematic'], ['classroom', 'Classroom'], ['minimal', 'Minimal']];
const video_can_speak = typeof window !== 'undefined' && 'speechSynthesis' in window && typeof SpeechSynthesisUtterance !== 'undefined';
const video_script = data => {
  const lines = [data.title, data.subtitle || '', ''];
  data.slides.forEach((slide, index) => {
    lines.push(`Slide ${index + 1}: ${slide.title}`, `Narration: ${slide.narration}`, 'Key points:');
    slide.bullets.forEach(bullet => lines.push(`- ${bullet}`));
    lines.push(`Visual: ${slide.visual || 'Concept slide'}`, '');
  });
  return lines.join('\n');
};
const cancel_video_audio = () => {
  const resume = video_playing;
  video_playing = false; video_play_token++; clearTimeout(video_timer); video_timer = null;
  if (video_can_speak) { try { window.speechSynthesis.cancel(); } catch {} }
  return resume;
};
const video_finish_slide = token => {
  if (token !== video_play_token || !video_playing || !video_data) return;
  if (video_index < video_data.slides.length - 1) {
    video_index++; render({ keep: true }); video_narrate();
  } else {
    video_playing = false; video_play_token++;
    if (state.route === 'video') render({ keep: true });
  }
};
const video_narrate = () => {
  if (!video_playing || !video_data) return;
  if (video_can_speak) { try { window.speechSynthesis.cancel(); } catch {} }
  const token = ++video_play_token, slide = video_data.slides[video_index];
  if (!slide) { video_playing = false; return; }
  if (video_can_speak) {
    const utterance = new SpeechSynthesisUtterance(slide.narration);
    utterance.lang = 'en-US'; utterance.rate = 0.98;
    utterance.onend = () => video_finish_slide(token);
    utterance.onerror = () => { if (token !== video_play_token) return; video_playing = false; if (state.route === 'video') render({ keep: true }); };
    window.speechSynthesis.speak(utterance);
  } else {
    const delay = Math.min(18000, Math.max(5000, slide.narration.length * 55));
    video_timer = setTimeout(() => video_finish_slide(token), delay);
  }
};
const video_show_slide = index => {
  if (!video_data) return;
  const resume = cancel_video_audio(), total = video_data.slides.length;
  video_index = Math.max(0, Math.min(total - 1, index));
  video_playing = resume;
  render({ keep: true });
  if (video_playing) video_narrate();
};
const video_stage = () => {
  if (!video_data?.slides?.length) return `<div class="report-empty"><h2>A narrated overview, built from a topic</h2><p>Each slide pairs a short narration with the key points to remember. Play it with your browser voice, or step through at your own pace.</p></div>`;
  const total = video_data.slides.length, slide = video_data.slides[video_index];
  return `<div class="video-stage" data-playing="${video_playing}">
    <div class="video-frame"><div class="video-meta"><span>Slide ${video_index + 1} of ${total}</span><span>${esc(video_data.style || video_meta?.style || 'editorial')}</span></div><p class="video-scene">${esc(slide.visual || slide.title)}</p><div class="video-copy"><h2>${esc(slide.title)}</h2><ul>${slide.bullets.map(bullet => `<li>${esc(bullet)}</li>`).join('')}</ul></div></div>
    <div class="video-narration"><span>Narration</span><p>${esc(slide.narration)}</p></div>
    <div class="video-controls"><div class="video-dots">${video_data.slides.map((item, index) => `<button class="video-dot ${index === video_index ? 'active' : ''}" data-studio="video-slide" data-index="${index}" aria-label="Slide ${index + 1}: ${esc(item.title)}" aria-current="${index === video_index}"></button>`).join('')}</div><div class="video-buttons"><button class="action secondary" data-studio="video-prev" ${video_index === 0 ? 'disabled' : ''}>${icon('left', 17)}<span>Previous</span></button><button class="action primary" data-studio="video-play" aria-pressed="${video_playing}">${icon(video_playing ? 'pause' : 'play', 17)}<span>${video_playing ? 'Pause' : 'Play narration'}</span></button><button class="action secondary" data-studio="video-next" ${video_index === total - 1 ? 'disabled' : ''}><span>Next</span>${icon('right', 17)}</button></div></div>
  </div>`;
};
const video_saved_view = () => {
  const rows = video_saved.map(item => `<div class="studio-saved-row ${video_meta?.id === item.id ? 'selected' : ''}"><span class="studio-saved-copy"><strong>${esc(item.title)}</strong><small>${esc(item.topic)} · ${item.slides} slides · ${esc(studio_date(item.created))}</small></span><span class="studio-saved-actions"><button class="action secondary" data-studio="video-open" data-id="${esc(item.id)}" ${video_loading_id || video_deleting_id ? 'disabled' : ''}>${video_loading_id === item.id ? 'Opening…' : 'Open'}</button><button class="action secondary danger" data-studio="video-delete" data-id="${esc(item.id)}" ${video_deleting_id ? 'disabled' : ''}>Delete</button></span></div>`).join('');
  return `<section class="studio-saved"><div class="studio-saved-head"><h2>Saved video overviews</h2>${video_saved_loading ? '<span>Loading…</span>' : ''}</div>${video_saved_error ? `<p role="alert">${esc(video_saved_error)}</p><button class="action secondary" data-studio="video-refresh">Try again</button>` : ''}${rows || (!video_saved_loading ? '<p class="learning-empty">Video overviews you generate are saved to your account and appear here.</p>' : '')}</section>`;
};
views.video = () => {
  const actions = video_data ? `<div class="studio-actions"><button class="action secondary" data-studio="video-export">${icon('download', 17)}<span>Export script</span></button></div>` : '';
  const form = `<form id="studioVideoForm" class="live-card-form studio-form"><label>Topic<input name="topic" maxlength="4000" value="${esc(video_topic)}" placeholder="e.g. Chemical bonding" required ${video_busy ? 'disabled' : ''}></label><label>Style<select name="style" ${video_busy ? 'disabled' : ''}>${video_styles.map(([value, label]) => `<option value="${value}" ${video_style === value ? 'selected' : ''}>${label}</option>`).join('')}</select></label><button class="action primary" type="submit" ${video_busy ? 'disabled' : ''}>${video_busy ? 'Storyboarding…' : 'Generate overview'}</button><small>Narration uses your browser's speech synthesis and stays on this device.</small></form>`;
  return page(back() + head('Video overview', 'Turn a topic into a narrated slide deck', actions) + `<div class="video-studio">${form}${video_busy ? '<p role="status">Writing slides and narration…</p>' : ''}${video_error ? `<p role="alert">${esc(video_error)}</p>` : ''}${video_stage()}${video_saved_view()}</div>`);
};
const load_studio_videos = async (silent = false) => {
  if (video_saved_loading) return;
  video_saved_loading = true; video_saved_error = '';
  if (!silent && state.route === 'video') render({ keep: true });
  try {
    const { response, data } = await studio_request('/video', { cache: 'no-store' });
    if (!response.ok || !data || !Array.isArray(data.videos)) throw new Error('load failed');
    video_saved = data.videos.filter(item => item && studio_uuid(item.id) && typeof item.title === 'string');
    video_saved_loaded = true;
  } catch { video_saved_error = 'Could not load saved video overviews.'; }
  finally { video_saved_loading = false; if (state.route === 'video') render({ keep: true }); }
};

// Learning profile
const studio_preferences = value => ({
  goal: typeof value?.goal === 'string' ? value.goal : '',
  level: typeof value?.level === 'string' ? value.level : '',
  style: typeof value?.style === 'string' ? value.style : '',
  format: typeof value?.format === 'string' ? value.format : '',
  personalize: value?.personalize !== false,
  daily_goal: Number.isInteger(Number(value?.daily_goal)) && Number(value?.daily_goal) >= 1 && Number(value?.daily_goal) <= 500 ? Number(value.daily_goal) : 20
});
const studio_activity = value => ({
  today: Math.max(0, Number(value?.today) || 0),
  goal: Math.max(1, Math.min(500, Number(value?.goal) || 20)),
  streak: Math.max(0, Number(value?.streak) || 0),
  best_streak: Math.max(0, Number(value?.best_streak) || 0),
  days: Array.isArray(value?.days) ? value.days.filter(day => day && typeof day.date === 'string').map(day => ({ date: day.date, count: Math.max(0, Number(day.count) || 0) })) : []
});
const studio_profile = data => ({
  preferences: studio_preferences(data?.preferences),
  events: Array.isArray(data?.events) ? data.events.filter(item => item && typeof item === 'object') : [],
  mastery: Array.isArray(data?.mastery) ? data.mastery.filter(item => item && typeof item.topic === 'string') : [],
  weakTopics: Array.isArray(data?.weakTopics) ? data.weakTopics.filter(item => item && typeof item.topic === 'string') : [],
  recommendations: Array.isArray(data?.recommendations) ? data.recommendations.filter(item => typeof item === 'string') : [],
  activity: studio_activity(data?.activity)
});
const focus_stored = () => {
  try {
    const value = JSON.parse(localStorage.getItem('pagelm-access-focus') || 'null');
    if (!value || !Number.isFinite(Number(value.endsAt)) || !Number.isFinite(Number(value.startedAt))) return null;
    return value;
  } catch { return null; }
};
let focus_session = focus_stored(), focus_interval = null;
const focus_clock = () => {
  if (!focus_session) return '25:00';
  const remaining = Math.max(0, Math.ceil((Number(focus_session.endsAt) - Date.now()) / 1000));
  return `${String(Math.floor(remaining / 60)).padStart(2, '0')}:${String(remaining % 60).padStart(2, '0')}`;
};
const save_focus = () => {
  try {
    if (focus_session) localStorage.setItem('pagelm-access-focus', JSON.stringify(focus_session));
    else localStorage.removeItem('pagelm-access-focus');
  } catch {}
};
const stop_focus_interval = () => { if (focus_interval) { clearInterval(focus_interval); focus_interval = null; } };
const finish_focus = completed => {
  if (!focus_session) return;
  const minutes = completed ? Math.max(1, Number(focus_session.minutes) || 25) : Math.max(1, Math.round((Date.now() - Number(focus_session.startedAt)) / 60000));
  focus_session = null; save_focus(); stop_focus_interval();
  record_learning_event({ kind: 'focus', topic: 'Focus session', detail: `${minutes} minute${minutes === 1 ? '' : 's'} of focused study` });
  toast(`Logged ${minutes} focus minute${minutes === 1 ? '' : 's'}.`);
  if (state.route === 'learning') render({ keep: true });
};
const start_focus = (minutes = 25) => {
  const now = Date.now();
  focus_session = { startedAt: now, endsAt: now + minutes * 60000, minutes };
  save_focus(); stop_focus_interval();
  focus_interval = setInterval(() => {
    if (!focus_session) return;
    const clock = document.getElementById('focusClock');
    if (clock) clock.textContent = focus_clock();
    if (Date.now() >= Number(focus_session.endsAt)) finish_focus(true);
  }, 1000);
  if (state.route === 'learning') render({ keep: true });
};
let learning_profile = null, learning_draft = studio_preferences(null), learning_loading = false, learning_saving = false, learning_clearing = false, learning_error = '';
const learning_levels = [['', 'No preference'], ['beginner', 'Beginner'], ['intermediate', 'Intermediate'], ['advanced', 'Advanced'], ['exam-prep', 'Exam prep']];
const learning_formats = [['', 'No preference'], ['visual', 'Visual explanations'], ['examples', 'Worked examples'], ['reading', 'Reading and notes'], ['practice', 'Practice questions']];
const load_learning_profile = async (background = false) => {
  if (learning_loading) return;
  learning_loading = true;
  if (!background && state.route === 'learning') render({ keep: true });
  try {
    const { response, data } = await studio_request('/learning', { cache: 'no-store' });
    if (!response.ok || !data || typeof data !== 'object') throw new Error('load failed');
    learning_profile = studio_profile(data);
    if (!learning_saving) learning_draft = { ...learning_profile.preferences };
    learning_error = '';
  } catch { if (!learning_profile) learning_error = 'Could not load your learning profile.'; else toast('Could not refresh your learning profile.'); }
  finally { learning_loading = false; if (state.route === 'learning') render({ keep: true }); }
};
const learning_event_row = event => {
  const score = Number.isFinite(event.score) && Number.isFinite(event.total) ? `${event.score}/${event.total}` : '';
  return `<div class="learning-event"><span class="learning-event-kind">${esc(event.kind || 'study')}</span><span class="learning-event-copy"><strong>${esc(event.topic || 'General')}</strong>${event.detail ? `<small>${esc(event.detail)}</small>` : ''}</span><span class="learning-event-meta">${score ? `${esc(score)} · ` : ''}${esc(studio_date(event.created))}</span></div>`;
};
views.learning = () => {
  const profile = learning_profile;
  if (!profile) return page(back() + head('Learning profile', 'Personalised study powered by LongMemory') + (learning_loading ? '<p role="status">Loading your learning profile…</p>' : '') + (learning_error ? `<p role="alert">${esc(learning_error)}</p><button class="action secondary" data-studio="learning-refresh">Try again</button>` : ''));
  const d = learning_draft, mastery = profile.mastery, weak = profile.weakTopics, recommendations = profile.recommendations, events = profile.events;
  const form = `<form id="studioLearningForm" class="live-card-form learning-form"><label>Learning goal<textarea class="editor" name="goal" maxlength="600" placeholder="What are you working towards?" ${learning_saving ? 'disabled' : ''}>${esc(d.goal)}</textarea></label><div class="live-form-row"><label>Level<select name="level" ${learning_saving ? 'disabled' : ''}>${learning_levels.map(([value, label]) => `<option value="${value}" ${d.level === value ? 'selected' : ''}>${label}</option>`).join('')}</select></label><label>Preferred format<select name="format" ${learning_saving ? 'disabled' : ''}>${learning_formats.map(([value, label]) => `<option value="${value}" ${d.format === value ? 'selected' : ''}>${label}</option>`).join('')}</select></label></div><div class="live-form-row"><label>Preferred style<input name="style" maxlength="300" value="${esc(d.style)}" placeholder="e.g. worked examples, short steps" ${learning_saving ? 'disabled' : ''}></label><label>Daily goal<input name="daily_goal" type="number" min="1" max="500" value="${esc(d.daily_goal)}" ${learning_saving ? 'disabled' : ''}></label></div><label class="check"><input type="checkbox" name="personalize" ${d.personalize ? 'checked' : ''} ${learning_saving ? 'disabled' : ''}> Personalise answers with this profile</label><button class="action primary" type="submit" ${learning_saving ? 'disabled' : ''}>${learning_saving ? 'Saving…' : 'Save preferences'}</button><small>Turning personalisation off keeps your profile but stops reports, videos and chat from reading it.</small></form>`;
  const mastery_rows = mastery.length ? mastery.map(item => {
    const pct = Math.round(Math.max(0, Math.min(1, Number(item.accuracy) || 0)) * 100);
    return `<div class="mastery-row"><div class="mastery-top"><strong>${esc(item.topic)}</strong><span>${pct}% · ${esc(item.correct)}/${esc(item.total)}</span></div><div class="mastery-track" role="progressbar" aria-label="${esc(item.topic)} mastery" aria-valuenow="${pct}" aria-valuemin="0" aria-valuemax="100"><i style="width:${pct}%"></i></div></div>`;
  }).join('') : '<p class="learning-empty">Take a quiz, review flashcards or finish an exam to build your mastery map.</p>';
  const weak_html = weak.length ? weak.map(item => `<span class="weak-chip">${esc(item.topic)} <b>${Math.round((Number(item.accuracy) || 0) * 100)}%</b></span>`).join('') : '<p class="learning-empty">No weak topics recorded yet.</p>';
  const recommendation_html = recommendations.length ? `<ol class="learning-recommendations">${recommendations.map(item => `<li>${esc(item)}</li>`).join('')}</ol>` : '<p class="learning-empty">Add a goal or complete a few activities to get recommendations.</p>';
  const event_html = events.length ? events.slice(0, 12).map(learning_event_row).join('') : '<p class="learning-empty">Your quizzes, flashcards, reports and videos will appear here.</p>';
  const activity = profile.activity;
  const max_activity = Math.max(1, activity.goal, ...activity.days.map(day => day.count));
  const goal_pct = Math.min(100, Math.round((activity.today / Math.max(1, activity.goal)) * 100));
  const activity_bars = activity.days.map(day => `<span class="activity-day ${day.count > 0 ? 'active' : ''}" title="${esc(day.date)}: ${esc(day.count)} point${day.count === 1 ? '' : 's'}"><i style="height:${Math.max(6, Math.round((day.count / max_activity) * 100))}%"></i><small>${esc(day.date.slice(8))}</small></span>`).join('');
  const activity_section = `<section class="learning-section learning-activity"><div class="learning-section-head"><h2>Daily momentum</h2><span>${esc(activity.streak)} day streak · best ${esc(activity.best_streak)}</span></div><div class="activity-goal"><strong>${esc(activity.today)} / ${esc(activity.goal)}</strong><span>${activity.today >= activity.goal ? 'Daily goal reached' : 'Study points today'}</span></div><div class="mastery-track" role="progressbar" aria-label="Daily goal" aria-valuenow="${goal_pct}" aria-valuemin="0" aria-valuemax="100"><i style="width:${goal_pct}%"></i></div><div class="activity-days" aria-label="Study activity over the last 14 days">${activity_bars}</div></section>`;
  const focus_section = `<section class="learning-section learning-focus"><div class="learning-section-head"><h2>Focus timer</h2><span>25-minute deep work</span></div>${focus_session ? `<div class="focus-running"><strong id="focusClock">${esc(focus_clock())}</strong><span>Focus block in progress · ${esc(focus_session.minutes)} min</span></div><button class="action secondary" data-studio="focus-stop">Stop &amp; log time</button>` : `<p class="learning-empty">Start a focus block. Completed minutes are logged to your profile and LongMemory.</p><button class="action secondary" data-studio="focus-start">Start 25-min focus</button>`}</section>`;
  const has_profile = events.length || d.goal || d.style || d.level || d.format;
  return page(back() + head('Learning profile', 'Personalised study powered by LongMemory', `<div class="studio-actions"><button class="action secondary" data-studio="learning-refresh" ${learning_loading ? 'disabled' : ''}>${learning_loading ? 'Refreshing…' : 'Refresh'}</button></div>`) + (learning_error ? `<p role="alert">${esc(learning_error)}</p>` : '') + `<div class="learning-grid">
    <section class="learning-panel"><h2>How you learn</h2>${form}</section>
    <div class="learning-insights">
      ${activity_section}
      <section class="learning-section"><div class="learning-section-head"><h2>Mastery</h2><span>${mastery.length} topic${mastery.length === 1 ? '' : 's'}</span></div>${mastery_rows}</section>
      ${focus_section}
      <section class="learning-section"><div class="learning-section-head"><h2>Needs attention</h2></div><div class="weak-list">${weak_html}</div></section>
      <section class="learning-section"><div class="learning-section-head"><h2>Recommended next</h2></div>${recommendation_html}</section>
      <section class="learning-section"><div class="learning-section-head"><h2>Recent activity</h2>${learning_loading ? '<span>Refreshing…</span>' : ''}</div><div class="learning-events">${event_html}</div></section>
      ${has_profile ? `<button class="action secondary danger learning-clear" data-studio="learning-clear" ${learning_clearing ? 'disabled' : ''}>${learning_clearing ? 'Clearing…' : 'Clear learning profile'}</button>` : ''}
    </div>
  </div>`);
};

document.addEventListener('input', event => {
  const form = event.target.form;
  if (!form) return;
  if (form.id === 'studioReportForm' && event.target.name === 'topic') report_topic = event.target.value;
  if (form.id === 'studioVideoForm' && event.target.name === 'topic') video_topic = event.target.value;
  if (form.id === 'studioLearningForm' && ['goal', 'style'].includes(event.target.name)) learning_draft[event.target.name] = event.target.value;
  if (form.id === 'studioLearningForm' && event.target.name === 'daily_goal') learning_draft.daily_goal = Number(event.target.value);
});
document.addEventListener('change', event => {
  const form = event.target.form;
  if (!form) return;
  if (form.id === 'studioReportForm' && event.target.name === 'kind') report_kind = event.target.value;
  if (form.id === 'studioVideoForm' && event.target.name === 'style') video_style = event.target.value;
  if (form.id === 'studioLearningForm') {
    if (event.target.name === 'personalize') learning_draft.personalize = event.target.checked;
    else if (['level', 'format'].includes(event.target.name)) learning_draft[event.target.name] = event.target.value;
  }
});
document.addEventListener('submit', event => {
  if (event.target.id === 'studioReportForm') {
    event.preventDefault();
    if (report_busy) return;
    const form = new FormData(event.target);
    const topic = String(form.get('topic') || '').trim(), kind = report_kinds.some(([value]) => value === form.get('kind')) ? String(form.get('kind')) : 'briefing';
    if (!topic) return;
    report_topic = topic; report_kind = kind; report_busy = true; report_error = ''; render({ keep: true });
    void (async () => {
      try {
        const { response, data } = await studio_request('/report', studio_json('POST', { topic, kind }));
        if (!response.ok) throw new Error(response.status === 429 ? 'Report generation is busy. Try again shortly.' : 'Could not generate the report. Check your model settings.');
        if (!data?.report || typeof data.report.title !== 'string' || !Array.isArray(data.report.sections)) throw new Error('Could not read the report.');
        report_data = data.report; report_meta = { id: data.id || '', topic, kind };
        report_topic = ''; toast('Report ready.');
        void load_studio_reports(true);
      } catch (error) { report_error = error instanceof Error ? error.message : 'Could not generate the report.'; }
      finally { report_busy = false; if (state.route === 'report') render({ keep: true }); }
    })();
    return;
  }
  if (event.target.id === 'studioVideoForm') {
    event.preventDefault();
    if (video_busy) return;
    const form = new FormData(event.target);
    const topic = String(form.get('topic') || '').trim();
    const style = video_styles.some(([value]) => value === form.get('style')) ? String(form.get('style')) : 'editorial';
    if (!topic) return;
    video_topic = topic; video_style = style; video_busy = true; video_error = ''; cancel_video_audio(); render({ keep: true });
    void (async () => {
      try {
        const { response, data } = await studio_request('/video', studio_json('POST', { topic, style }));
        if (!response.ok) throw new Error(response.status === 429 ? 'Video generation is busy. Try again shortly.' : 'Could not generate the video overview. Check your model settings.');
        if (!data?.video || typeof data.video.title !== 'string' || !Array.isArray(data.video.slides) || !data.video.slides.length) throw new Error('Could not read the video overview.');
        video_data = data.video; video_meta = { id: data.id || '', topic, style }; video_index = 0; video_topic = ''; toast('Video overview ready.');
        void load_studio_videos(true);
      } catch (error) { video_error = error instanceof Error ? error.message : 'Could not generate the video overview.'; }
      finally { video_busy = false; if (state.route === 'video') render({ keep: true }); }
    })();
    return;
  }
  if (event.target.id === 'studioLearningForm') {
    event.preventDefault();
    if (learning_saving) return;
    const form = new FormData(event.target);
    const payload = {
      goal: String(form.get('goal') || '').trim(),
      level: String(form.get('level') || ''),
      style: String(form.get('style') || '').trim(),
      format: String(form.get('format') || ''),
      personalize: form.get('personalize') === 'on',
      daily_goal: Math.max(1, Math.min(500, Math.round(Number(form.get('daily_goal')) || 20)))
    };
    learning_draft = payload; learning_saving = true; learning_error = ''; render({ keep: true });
    void (async () => {
      try {
        const { response, data } = await studio_request('/learning/preferences', studio_json('POST', payload));
        if (!response.ok || !data?.preferences) throw new Error('Could not save your preferences.');
        if (learning_profile) learning_profile = { ...learning_profile, preferences: studio_preferences(data.preferences) };
        learning_draft = studio_preferences(data.preferences);
        toast('Preferences saved.');
        void load_learning_profile(true);
      } catch (error) { learning_error = error instanceof Error ? error.message : 'Could not save your preferences.'; }
      finally { learning_saving = false; if (state.route === 'learning') render({ keep: true }); }
    })();
  }
});
document.addEventListener('click', event => {
  const trigger = event.target.closest?.('[data-studio]');
  if (!trigger) return;
  const command = trigger.dataset.studio;
  if (command === 'focus-start') { start_focus(25); return; }
  if (command === 'focus-stop') { finish_focus(false); return; }
  if (command === 'report-export') {
    if (report_data) exportFile(`${studio_slug(report_meta?.topic || report_data.title)}-report.md`, report_markdown(report_meta, report_data));
    return;
  }
  if (command === 'report-print') { if (report_data) window.print(); return; }
  if (command === 'report-refresh') { void load_studio_reports(); return; }
  if (command === 'report-open') {
    const id = trigger.dataset.id;
    if (!studio_uuid(id) || report_loading_id) return;
    report_loading_id = id; render({ keep: true });
    void (async () => {
      try {
        const { response, data } = await studio_request(`/report/${encodeURIComponent(id)}`, { cache: 'no-store' });
        if (!response.ok || !data?.report) throw new Error('open failed');
        report_data = data.report; report_meta = { id: data.id || id, topic: data.topic || '', kind: data.kind || 'briefing' };
        report_error = ''; report_topic = '';
      } catch { toast('Could not open that report.'); }
      finally { report_loading_id = ''; if (state.route === 'report') render({ keep: true }); }
    })();
    return;
  }
  if (command === 'report-delete') {
    const id = trigger.dataset.id;
    if (!studio_uuid(id) || report_deleting_id || !window.confirm('Delete this report?')) return;
    report_deleting_id = id; render({ keep: true });
    void (async () => {
      try {
        const { response } = await studio_request(`/report/${encodeURIComponent(id)}`, { method: 'DELETE' });
        if (!response.ok) throw new Error('delete failed');
        report_saved = report_saved.filter(item => item.id !== id);
        if (report_meta?.id === id) { report_data = null; report_meta = null; }
        toast('Report deleted.');
      } catch { toast('Could not delete the report.'); }
      finally { report_deleting_id = ''; if (state.route === 'report') render({ keep: true }); void load_studio_reports(true); }
    })();
    return;
  }
  if (command === 'video-export') {
    if (video_data) exportFile(`${studio_slug(video_meta?.topic || video_data.title)}-video-script.txt`, video_script(video_data));
    return;
  }
  if (command === 'video-refresh') { void load_studio_videos(); return; }
  if (command === 'video-play') {
    if (!video_data) return;
    if (video_playing) { cancel_video_audio(); render({ keep: true }); return; }
    video_playing = true; render({ keep: true }); video_narrate();
    return;
  }
  if (command === 'video-prev') { if (video_index > 0) video_show_slide(video_index - 1); return; }
  if (command === 'video-next') { if (video_data && video_index < video_data.slides.length - 1) video_show_slide(video_index + 1); return; }
  if (command === 'video-slide') {
    const index = Number(trigger.dataset.index);
    if (Number.isInteger(index)) video_show_slide(index);
    return;
  }
  if (command === 'video-open') {
    const id = trigger.dataset.id;
    if (!studio_uuid(id) || video_loading_id) return;
    video_loading_id = id; render({ keep: true });
    void (async () => {
      try {
        const { response, data } = await studio_request(`/video/${encodeURIComponent(id)}`, { cache: 'no-store' });
        if (!response.ok || !data?.video) throw new Error('open failed');
        cancel_video_audio();
        video_data = data.video; video_meta = { id: data.id || id, topic: data.topic || '', style: data.video.style || 'editorial' }; video_index = 0; video_error = '';
      } catch { toast('Could not open that video overview.'); }
      finally { video_loading_id = ''; if (state.route === 'video') render({ keep: true }); }
    })();
    return;
  }
  if (command === 'video-delete') {
    const id = trigger.dataset.id;
    if (!studio_uuid(id) || video_deleting_id || !window.confirm('Delete this video overview?')) return;
    video_deleting_id = id; render({ keep: true });
    void (async () => {
      try {
        const { response } = await studio_request(`/video/${encodeURIComponent(id)}`, { method: 'DELETE' });
        if (!response.ok) throw new Error('delete failed');
        video_saved = video_saved.filter(item => item.id !== id);
        if (video_meta?.id === id) { cancel_video_audio(); video_data = null; video_meta = null; }
        toast('Video overview deleted.');
      } catch { toast('Could not delete the video overview.'); }
      finally { video_deleting_id = ''; if (state.route === 'video') render({ keep: true }); void load_studio_videos(true); }
    })();
    return;
  }
  if (command === 'learning-refresh') { void load_learning_profile(); return; }
  if (command === 'learning-clear') {
    if (learning_clearing || !window.confirm('Clear your learning profile, saved preferences and LongMemory notes?')) return;
    learning_clearing = true; learning_error = ''; render({ keep: true });
    void (async () => {
      try {
        const { response } = await studio_request('/learning', { method: 'DELETE' });
        if (!response.ok) throw new Error('clear failed');
        learning_profile = studio_profile(null); learning_draft = studio_preferences(null);
        toast('Learning profile cleared.');
      } catch { learning_error = 'Could not clear your learning profile.'; }
      finally { learning_clearing = false; if (state.route === 'learning') render({ keep: true }); }
    })();
  }
});

// Record practice results so the learning profile stays current.
let studio_quiz_recorded = '';
const before_studio_quiz_action = quizAction;
quizAction = name => {
  before_studio_quiz_action(name);
  if (state.route === 'quiz' && state.quiz?.finished && Array.isArray(quiz_items) && quiz_items.length) {
    const key = `${quiz_topic}|${quiz_items.length}|${quiz_items[0]?.question || ''}`;
    if (key !== studio_quiz_recorded) {
      studio_quiz_recorded = key;
      const score = quiz_items.filter((item, index) => state.quiz.answers[index] === item.correct - 1 && quiz_checked[index]).length;
      record_learning_event({ kind: 'quiz', topic: quiz_topic || 'General', score, total: quiz_items.length, detail: `Practice quiz · ${score}/${quiz_items.length}` });
    }
  }
};
document.addEventListener('click', event => {
  const rating_button = event.target.closest?.('button[data-rate]');
  if (!rating_button || state.route !== 'cards' || !state.revealed) return;
  const card = card_rows[state.card], rating = rating_button.dataset.rate;
  if (!card || !['Again', 'Hard', 'Good', 'Easy'].includes(rating)) return;
  record_learning_event({ kind: 'flashcard', topic: card.tag || 'General', score: ['Good', 'Easy'].includes(rating) ? 1 : 0, total: 1, detail: `Reviewed card · ${rating}` });
  void ensure_session().then(() => fetch(`/flashcards/${encodeURIComponent(card.id)}/review`, {
    method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ rating: rating.toLowerCase() })
  })).then(response => {
    if (!response.ok) throw new Error('review failed');
    return response.json();
  }).then(data => {
    const review = data?.review;
    if (!review) return;
    card.reps = review.reps; card.ease = review.ease; card.interval_days = review.interval_days;
    card.due = review.due; card.last_rated = review.last_rated; card.last_rating = review.rating;
  }).catch(() => {});
}, true);
document.addEventListener('click', event => {
  const export_button = event.target.closest?.('[data-card-export]');
  if (!export_button || export_button.disabled || state.route !== 'cards') return;
  exportFile('pagelm-flashcards.csv', card_csv());
}, true);

const before_studio_go = go;
go = (route, options = {}) => {
  if (state.route === 'video' && route !== 'video') { video_playing = false; cancel_video_audio(); }
  before_studio_go(route, options);
  if (route === 'report' && !report_saved_loaded) void load_studio_reports();
  if (route === 'video' && !video_saved_loaded) void load_studio_videos();
  if (route === 'learning' && !learning_loading) void load_learning_profile();
};
if (state.route === 'report' && !report_saved_loaded) void load_studio_reports();
if (state.route === 'video' && !video_saved_loaded) void load_studio_videos();
if (state.route === 'learning' && !learning_loading) void load_learning_profile();
if (['report', 'video', 'learning'].includes(state.route)) render({ keep: true });

// AI model discovery and selection
const model_error_message = (data, fallback) => typeof data?.message === 'string' && data.message ? data.message : fallback;
function models_providers() { return Array.isArray(models_summary?.providers) ? models_summary.providers : []; }
function provider_name(id) { return models_providers().find(item => item.id === id)?.label || id; }
function active_model_provider() {
  const id = models_summary?.activeProvider || '';
  return models_providers().find(item => item.id === id) || null;
}
function composer_model_switch_markup() {
  const provider = active_model_provider();
  const id = models_summary?.activeProvider || '';
  const model = models_summary?.activeModel || provider?.defaultModel || '';
  const label = model || (models_summary_loading ? 'Loading model…' : 'Choose model');
  const title = id ? `Chat model: ${provider?.label || provider_name(id)}${model ? ` · ${model}` : ''}` : 'Choose a chat model';
  const mark = provider ? setup_provider_mark(provider, 'model-switch-mark') : `<span class="model-switch-glyph" aria-hidden="true">${icon('learn', 15)}</span>`;
  return `<button class="control model-switch" type="button" data-model-switcher aria-haspopup="dialog" aria-expanded="${model_picker_open}" title="${esc(title)}" aria-label="${esc(title)}">${mark}<span class="model-switch-label">${esc(label)}</span>${icon('down', 12)}</button>`;
}
function sync_composer_model_switch() {
  const button = document.querySelector?.('[data-model-switcher]');
  if (button) button.outerHTML = composer_model_switch_markup();
}
function redraw_provider_ui() {
  if (settings_providers_open()) draw_settings_providers_dialog();
  else render({ keep: true });
}
function settings_providers_open() {
  return state.dialog === 'settings' && settings_tab === 'providers' && $('overlay') && !$('overlay').hidden;
}
function refresh_model_summary(force = false) {
  if (model_summary_promise) return model_summary_promise;
  if (models_loaded && !force && models_summary) {
    sync_composer_model_switch();
    return Promise.resolve(models_summary);
  }
  models_summary_loading = true;
  const task = (async () => {
    try {
      const response = await fetch('/api/v1/models', { cache: 'no-store' });
      const data = await response.json().catch(() => null);
      if (!response.ok || !data?.success || !data.data) throw new Error(model_error_message(data, 'Could not load AI providers.'));
      models_summary = data.data;
      models_loaded = true;
      models_error = '';
      sync_composer_model_switch();
      if (model_picker_open) {
        if (!model_picker_provider) model_picker_provider = models_summary.activeProvider || models_providers()[0]?.id || '';
        render_model_picker();
        const chosen = models_providers().find(item => item.id === model_picker_provider);
        if (chosen?.configured && !model_picker_models[chosen.id]) void load_picker_models(chosen.id);
      }
      if (settings_providers_open() && setup_providers_list.length) draw_settings_providers_dialog();
      return models_summary;
    } catch (err) {
      models_error = err instanceof Error && err.message ? err.message : 'Could not load AI providers.';
      if (state.route === 'models') render({ keep: true });
      return null;
    } finally {
      models_summary_loading = false;
      if (model_summary_promise === task) model_summary_promise = null;
    }
  })();
  model_summary_promise = task;
  return task;
}
const load_model_provider = async provider => {
  if (!provider || models_loading) return;
  models_provider = provider; models_loading = true; models_error = '';
  if (state.route === 'models') render({ keep: true });
  try {
    const { response, data } = await studio_request(`/api/v1/models?provider=${encodeURIComponent(provider)}`, { cache: 'no-store' });
    if (!response.ok || !data?.success || !data.data) throw new Error(model_error_message(data, 'Could not load models for this provider.'));
    if (models_provider === provider) models_data = data.data;
  } catch (err) {
    if (models_provider === provider) { models_data = null; models_error = err instanceof Error && err.message ? err.message : 'Could not load models for this provider.'; }
  } finally {
    if (models_provider === provider) models_loading = false;
    if (state.route === 'models') render({ keep: true });
  }
};
const load_models_page = async (force = false) => {
  if (models_summary_loading || (models_loaded && !force && models_data)) return;
  models_error = '';
  if (state.route === 'models') render({ keep: true });
  if (!models_loaded || force || !models_summary) await refresh_model_summary(force);
  if (!models_summary) { if (state.route === 'models') render({ keep: true }); return; }
  const available = models_providers();
  const preferred = models_provider || models_summary.activeProvider || available[0]?.id || '';
  if (preferred) await load_model_provider(preferred);
  else if (state.route === 'models') render({ keep: true });
};
views.models = () => {
  const providers = models_providers();
  const active_text = models_summary?.activeProvider ? `${provider_name(models_summary.activeProvider)} · ${models_summary.activeModel || ''}` : 'Environment defaults';
  const provider_buttons = providers.map(provider => `<button type="button" class="model-provider ${provider.id === models_provider ? 'active' : ''}" data-model-action="provider" data-provider="${esc(provider.id)}" aria-pressed="${provider.id === models_provider}">${setup_provider_mark(provider, 'model-provider-mark')}<span class="model-provider-name">${esc(provider.label || provider.id)}</span>${provider.selected ? '<small>Active</small>' : ''}</button>`).join('');
  const models = Array.isArray(models_data?.models) ? models_data.models : [];
  const rows = models.map(model => {
    const active = !!(models_data?.activeProvider && models_data?.activeModel === model.id);
    return `<div class="model-option ${active ? 'active' : ''}"><span class="model-copy"><strong>${esc(model.id)}</strong>${model.name && model.name !== model.id ? `<small>${esc(model.name)}</small>` : ''}</span><span class="model-source ${esc(model.source)}">${esc(model_source_labels[model.source] || model.source)}</span><button type="button" class="action ${active ? 'secondary' : 'primary'}" data-model-action="select" data-provider="${esc(models_provider)}" data-model="${esc(model.id)}" ${active || models_busy ? 'disabled' : ''}>${active ? 'Active' : 'Use model'}</button>${model.source === 'manual' ? `<button type="button" class="action secondary danger" data-model-action="remove" data-provider="${esc(models_provider)}" data-model="${esc(model.id)}" ${models_busy ? 'disabled' : ''} aria-label="Remove ${esc(model.id)}">Remove</button>` : ''}</div>`;
  }).join('');
  const provider_panel = models_provider ? `<div class="model-panel">
    <div class="model-panel-head"><div><h2>${esc(provider_name(models_provider))}</h2><p>${models_data?.activeProvider ? `Active selection: ${esc(models_data.activeModel || '')}` : 'No saved selection for this provider.'}</p></div><button type="button" class="action secondary" data-model-action="refresh" ${models_summary_loading || models_loading ? 'disabled' : ''}>${models_summary_loading || models_loading ? `${pixel_loader_markup()}<span>Refreshing…</span>` : 'Refresh'}</button></div>
    ${models_data?.remoteError ? `<p class="model-warning" role="status">Live provider list unavailable: ${esc(models_data.remoteError)}. Showing configured and manual models.</p>` : ''}
    <div class="model-list">${rows || (!models_loading ? '<p class="learning-empty">No models found. Add one manually below or configure the provider.</p>' : loading_inline('Fetching models…'))}</div>
    <form id="liveModelManualForm" class="live-card-form model-manual-form"><label>Add a model manually<input name="model" maxlength="200" placeholder="e.g. gpt-4o-mini or my-local-model" required ${models_busy ? 'disabled' : ''} autocomplete="off"></label><button class="action primary" type="submit" ${models_busy ? 'disabled' : ''}>${models_busy ? `${pixel_loader_markup()}<span>Saving…</span>` : 'Add manual model'}</button><small>Manual models persist in <code>storage/model-settings.json</code> and stay available when the provider endpoint is offline.</small></form>
  </div>` : '';
  const hint = `<div class="model-config-hint"><strong>Config options</strong><p>Set <code>LLM_MANUAL_MODELS</code> or a provider list such as <code>OPENAI_MANUAL_MODELS</code> in your environment, or point <code>MODEL_CONFIG_PATH</code> at a JSON file (default <code>models.config.json</code>).</p></div>`;
  const provider_settings = `<div class="model-config-hint model-settings-link"><strong>Provider connections</strong><p>Add API keys, change endpoints, and connect providers in Settings.</p><button type="button" class="action secondary" data-open-provider-settings>Open provider settings</button></div>`;
  return page(back() + head('AI models', 'Fetch models from your provider or add one manually. Provider connections live in Settings.', `<button type="button" class="action secondary" data-model-action="refresh" ${models_summary_loading ? 'disabled' : ''}>${models_summary_loading ? `${pixel_loader_markup()}<span>Refreshing…</span>` : 'Refresh all'}</button>`) + `<p class="model-active">Current model: <strong>${esc(active_text)}</strong></p>` + (models_error ? `<p role="alert">${esc(models_error)}</p>` : '') + (models_summary_loading && !providers.length ? loading_inline('Loading providers…') : `<div class="models-grid"><aside class="model-provider-list" aria-label="Providers">${provider_buttons}</aside>${models_loading && !models_data ? `<div class="model-panel">${loading_inline('Fetching models…')}</div>` : provider_panel || '<div class="model-panel"><p class="learning-empty">Choose a provider to see its models.</p></div>'}</div>`) + provider_settings + hint);
};
document.addEventListener('submit', event => {
  const form = event.target.closest?.('#liveModelManualForm');
  if (!form || state.route !== 'models') return;
  event.preventDefault();
  if (models_busy || !models_provider) return;
  const model = String(new FormData(form).get('model') || '').trim();
  if (!model) return;
  models_busy = true; models_error = ''; render({ keep: true });
  void (async () => {
    try {
      const { response, data } = await studio_request('/api/v1/models/manual', studio_json('POST', { provider: models_provider, model }));
      if (!response.ok || !data?.success) throw new Error(model_error_message(data, 'Could not add that model.'));
      toast('Model added.');
    } catch (err) { models_error = err instanceof Error && err.message ? err.message : 'Could not add that model.'; }
    finally { models_busy = false; if (state.route === 'models') { render({ keep: true }); await load_model_provider(models_provider); } }
  })();
});
document.addEventListener('click', event => {
  const trigger = event.target.closest?.('[data-model-action]');
  if (!trigger || state.route !== 'models' || models_busy) return;
  const command = trigger.dataset.modelAction;
  if (command === 'provider') {
    const provider = trigger.dataset.provider || '';
    if (provider && provider !== models_provider) { models_data = null; void load_model_provider(provider); }
    return;
  }
  if (command === 'refresh') { void load_models_page(true); return; }
  if (command === 'select') {
    const provider = trigger.dataset.provider || models_provider, model = trigger.dataset.model || '';
    if (!provider || !model) return;
    models_busy = true; models_error = ''; render({ keep: true });
    void (async () => {
      try {
        const { response, data } = await studio_request('/api/v1/models', studio_json('POST', { provider, model }));
        if (!response.ok || !data?.success) throw new Error(model_error_message(data, 'Could not select that model.'));
        toast('Active model updated.');
        models_busy = false;
        if (models_summary) {
          models_summary = { ...models_summary, activeProvider: provider, activeModel: model, providers: models_providers().map(item => ({ ...item, selected: item.id === provider })) };
          sync_composer_model_switch();
        }
        await load_models_page(true);
      } catch (err) {
        models_busy = false; models_error = err instanceof Error && err.message ? err.message : 'Could not select that model.';
        if (state.route === 'models') render({ keep: true });
      }
    })();
    return;
  }
  if (command === 'remove') {
    const provider = trigger.dataset.provider || models_provider, model = trigger.dataset.model || '';
    if (!provider || !model) return;
    models_busy = true; models_error = ''; render({ keep: true });
    void (async () => {
      try {
        const { response, data } = await studio_request(`/api/v1/models/manual?provider=${encodeURIComponent(provider)}&model=${encodeURIComponent(model)}`, { method: 'DELETE' });
        if (!response.ok || !data?.success) throw new Error(model_error_message(data, 'Could not remove that model.'));
        toast('Manual model removed.');
      } catch (err) { models_error = err instanceof Error && err.message ? err.message : 'Could not remove that model.'; }
      finally { models_busy = false; if (state.route === 'models') { render({ keep: true }); await load_model_provider(provider); } }
    })();
  }
});
const before_models_go = go;
go = (route, options = {}) => {
  before_models_go(route, options);
  if (route === 'models' && !models_loaded && !models_summary_loading) void load_models_page();
};
if (state.route === 'models' && !models_loaded && !models_summary_loading) void load_models_page();

// Chat model picker and provider settings dialog
function model_picker_list_markup() {
  const providers = models_providers();
  if (!providers.length) {
    return `<p class="model-picker-empty">${models_summary_loading ? loading_inline('Loading providers…') : 'No providers available. Manage providers in Settings.'}</p>`;
  }
  const filter = model_picker_filter.trim().toLowerCase();
  const matches = text => !filter || String(text || '').toLowerCase().includes(filter);
  const visible = providers.filter(provider => {
    if (matches(`${provider.label || ''} ${provider.id || ''}`)) return true;
    if (provider.id !== model_picker_provider) return false;
    const data = model_picker_models[provider.id];
    return Array.isArray(data?.models) && data.models.some(model => matches(`${model.id || ''} ${model.name || ''}`));
  }).sort((a, b) => Number(b.selected) - Number(a.selected) || Number(b.configured) - Number(a.configured));
  if (!visible.length) return '<p class="model-picker-empty">No providers or models match your search.</p>';
  return visible.map(provider => {
    const open = provider.id === model_picker_provider;
    const label = provider.label || provider.id;
    const status = provider.configured ? (provider.selected ? `Active · ${models_summary?.activeModel || 'No model'}` : 'Configured') : (provider.keyRequired ? 'Not connected' : 'Local server');
    return `<div class="model-picker-group ${open ? 'open' : ''}">
      <button type="button" class="model-picker-provider ${open ? 'open' : ''} ${provider.selected ? 'selected' : ''}" data-picker-provider="${esc(provider.id)}" aria-expanded="${open}">
        ${setup_provider_mark(provider, 'model-picker-mark')}
        <span class="model-picker-provider-copy"><strong>${esc(label)}</strong><small>${esc(status)}</small></span>
        <span class="model-picker-status ${provider.selected ? 'active' : provider.configured ? 'ready' : ''}">${esc(provider.selected ? 'Active' : provider.configured ? 'Ready' : 'Setup')}</span>
        ${icon(open ? 'up' : 'down', 14)}
      </button>
      ${open ? `<div class="model-picker-models" role="group" aria-label="${esc(label)} models">${model_picker_models_markup(provider)}</div>` : ''}
    </div>`;
  }).join('');
}
function model_picker_models_markup(provider) {
  if (!provider.configured) {
    return `<div class="model-picker-empty"><p>Add credentials for ${esc(provider.label || provider.id)} to use its models.</p><button type="button" class="action secondary" data-picker-action="connect" data-provider="${esc(provider.id)}">Connect in Settings</button></div>`;
  }
  const data = model_picker_models[provider.id];
  const loading = model_picker_loading === provider.id;
  const filter = model_picker_filter.trim().toLowerCase();
  const matches = text => !filter || String(text || '').toLowerCase().includes(filter);
  const providerMatches = matches(`${provider.label || ''} ${provider.id || ''}`);
  if (loading && !data) return loading_inline('Fetching models…');
  const models = Array.isArray(data?.models) ? data.models.filter(model => providerMatches || matches(`${model.id || ''} ${model.name || ''}`)) : [];
  if (!models.length) {
    return `<p class="model-picker-hint">${loading ? 'Fetching models…' : filter ? 'No models match your search for this provider.' : 'No models found for this provider. Add one in Settings.'}</p>`;
  }
  const activeProvider = models_summary?.activeProvider || data?.activeProvider;
  const activeModel = models_summary?.activeModel || data?.activeModel;
  const rows = models.map(model => {
    const active = activeProvider === provider.id && activeModel === model.id;
    const name = model.name && model.name !== model.id ? model.name : model.id;
    return `<button type="button" class="model-picker-model ${active ? 'active' : ''}" data-picker-model="${esc(model.id)}" data-picker-model-provider="${esc(provider.id)}" ${model_picker_busy ? 'disabled' : ''} aria-pressed="${active}">
      <span class="model-picker-model-copy"><strong>${esc(name)}</strong>${name !== model.id ? `<small>${esc(model.id)}</small>` : ''}</span>
      <span class="model-source ${esc(model.source)}">${esc(model_source_labels[model.source] || model.source)}</span>
      <span class="model-picker-check" aria-hidden="true">${active ? icon('check', 13) : ''}</span>
    </button>`;
  }).join('');
  return `${data?.remoteError ? `<p class="model-picker-warning">Live provider list unavailable: ${esc(data.remoteError)}</p>` : ''}<div class="model-picker-options">${rows}</div>`;
}
function render_model_picker() {
  if (!model_picker_open) return;
  let host = document.getElementById('modelPicker');
  if (!host) {
    host = document.createElement('div');
    host.id = 'modelPicker';
    host.className = 'model-picker-layer';
    document.body.appendChild(host);
  }
  document.querySelector('[data-model-switcher]')?.setAttribute('aria-expanded', 'true');
  const activeId = models_summary?.activeProvider || '';
  const activeLabel = activeId ? `${provider_name(activeId)}${models_summary?.activeModel ? ` · ${models_summary.activeModel}` : ''}` : 'Not selected';
  host.innerHTML = `<div class="model-picker-scrim" data-picker-close></div>
    <section class="model-picker-panel" role="dialog" aria-modal="true" aria-label="Choose a chat model">
      <header class="model-picker-head">
        <div><span class="model-picker-kicker">Chat model</span><h2>Choose a model</h2></div>
        <button type="button" class="icon-button" data-picker-close aria-label="Close model picker">${icon('close', 18)}</button>
      </header>
      <label class="model-picker-search">${icon('search', 16)}<input id="modelPickerSearch" type="search" value="${esc(model_picker_filter)}" placeholder="Search providers or models" aria-label="Search providers or models" autocomplete="off"></label>
      ${model_picker_error ? `<p class="model-picker-error" role="alert">${esc(model_picker_error)}</p>` : ''}
      <div class="model-picker-list" id="modelPickerList">${model_picker_list_markup()}</div>
      <footer class="model-picker-foot"><span>Active: <strong>${esc(activeLabel)}</strong></span><button type="button" class="model-picker-settings" data-picker-action="settings">Manage providers ${icon('right', 13)}</button></footer>
    </section>`;
}
function open_model_picker() {
  if (model_picker_open) { close_model_picker(); return; }
  if (typeof closeMenu === 'function') closeMenu();
  model_picker_open = true;
  model_picker_filter = '';
  model_picker_error = '';
  model_picker_busy = false;
  model_picker_provider = models_summary?.activeProvider || models_providers()[0]?.id || '';
  render_model_picker();
  sync_composer_model_switch();
  if (!models_loaded) void refresh_model_summary();
  if (model_picker_provider) void load_picker_models(model_picker_provider);
  document.getElementById('modelPickerSearch')?.focus({ preventScroll: true });
}
function close_model_picker() {
  if (!model_picker_open) return;
  model_picker_open = false;
  model_picker_filter = '';
  model_picker_error = '';
  model_picker_busy = false;
  document.getElementById('modelPicker')?.remove();
  document.querySelector?.('[data-model-switcher]')?.setAttribute('aria-expanded', 'false');
}
async function load_picker_models(provider) {
  const meta = models_providers().find(item => item.id === provider);
  if (!provider || !meta?.configured) { render_model_picker(); return; }
  if (model_picker_models[provider]) { render_model_picker(); return; }
  if (model_picker_loading === provider) return;
  model_picker_loading = provider;
  if (model_picker_provider === provider) model_picker_error = '';
  render_model_picker();
  try {
    const response = await fetch(`/api/v1/models?provider=${encodeURIComponent(provider)}`, { cache: 'no-store' });
    const data = await response.json().catch(() => null);
    if (!response.ok || !data?.success || !data.data) throw new Error(model_error_message(data, 'Could not load models for this provider.'));
    model_picker_models[provider] = data.data;
  } catch (err) {
    if (model_picker_provider === provider && model_picker_open) {
      model_picker_error = err instanceof Error && err.message ? err.message : 'Could not load models for this provider.';
    }
  } finally {
    if (model_picker_loading === provider) model_picker_loading = '';
    render_model_picker();
  }
}
async function post_model_selection(provider, model) {
  const response = await fetch('/api/v1/models', {
    method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ provider, model })
  });
  const data = await response.json().catch(() => null);
  if (!response.ok || !data?.success) throw new Error(model_error_message(data, 'Could not select that model.'));
}
function adopt_active_model(provider, model) {
  if (models_summary) {
    models_summary = {
      ...models_summary, activeProvider: provider, activeModel: model,
      providers: models_providers().map(item => ({ ...item, selected: item.id === provider }))
    };
  }
  const cached = model_picker_models[provider];
  if (cached) { cached.activeProvider = provider; cached.activeModel = model; }
  if (settings_models_data?.provider === provider) { settings_models_data = { ...settings_models_data, activeProvider: provider, activeModel: model }; }
  sync_composer_model_switch();
}
async function choose_picker_model(provider, model) {
  if (model_picker_busy || !provider || !model) return;
  if (models_summary?.activeProvider === provider && models_summary?.activeModel === model) { close_model_picker(); return; }
  model_picker_busy = true;
  model_picker_error = '';
  render_model_picker();
  try {
    await post_model_selection(provider, model);
    adopt_active_model(provider, model);
    model_picker_busy = false;
    close_model_picker();
    toast('Active model updated.');
    void refresh_model_summary(true);
    if (state.route === 'models') void load_models_page(true);
  } catch (err) {
    model_picker_busy = false;
    model_picker_error = err instanceof Error && err.message ? err.message : 'Could not select that model.';
    render_model_picker();
  }
}
function settings_tabs_markup() {
  return `<div class="settings-tabs" role="tablist" aria-label="Settings sections">
    <button type="button" role="tab" id="settingsTabAppearance" aria-selected="${settings_tab === 'appearance'}" aria-controls="settingsAppearancePanel" class="${settings_tab === 'appearance' ? 'active' : ''}" data-settings-tab="appearance">Appearance</button>
    <button type="button" role="tab" id="settingsTabProviders" aria-selected="${settings_tab === 'providers'}" aria-controls="settingsProvidersPanel" class="${settings_tab === 'providers' ? 'active' : ''}" data-settings-tab="providers">AI providers</button>
  </div>`;
}
function decorate_appearance_dialog() {
  const panel = $('dialog');
  panel.setAttribute('aria-label', 'Settings');
  panel.setAttribute('data-dialog', 'settings');
  panel.setAttribute('data-settings-tab', 'appearance');
  const heading = panel.querySelector('.dialog-head h2');
  if (heading) heading.textContent = 'Settings';
  const head = panel.querySelector('.dialog-head');
  if (head && !panel.querySelector('.settings-tabs')) {
    head.insertAdjacentHTML('afterend', settings_tabs_markup());
    const tabs = panel.querySelector('.settings-tabs');
    const panelBody = document.createElement('div');
    panelBody.id = 'settingsAppearancePanel';
    panelBody.setAttribute('role', 'tabpanel');
    panelBody.setAttribute('aria-labelledby', 'settingsTabAppearance');
    while (tabs.nextSibling) panelBody.appendChild(tabs.nextSibling);
    tabs.after(panelBody);
  }
}
function settings_current_model_markup() {
  const activeId = models_summary?.activeProvider || '';
  const activeModel = models_summary?.activeModel || '';
  const meta = setup_provider_meta(activeId) || models_providers().find(item => item.id === activeId) || null;
  const label = meta?.label || (activeId ? provider_name(activeId) : '');
  const mark = meta ? setup_provider_mark(meta, 'settings-current-mark') : `<span class="settings-current-glyph" aria-hidden="true">${icon('learn', 20)}</span>`;
  const needsSetup = meta?.configured === false;
  return `<section class="settings-current-model" aria-label="Active model">
    ${mark}
    <div class="settings-current-copy"><span>Active model</span><strong>${esc(activeModel || (models_summary_loading ? 'Loading…' : 'No model selected'))}</strong><small>${activeId ? `${esc(label || activeId)}${needsSetup ? ' · Needs connection' : ''}` : 'Connect a provider and choose a model below.'}</small></div>
    ${activeId ? `<span class="settings-status ${needsSetup ? '' : 'ready'}">${needsSetup ? 'Setup needed' : 'Ready'}</span>` : ''}
  </section>`;
}
function settings_provider_models_markup() {
  const meta = setup_provider_meta();
  if (!meta) return '';
  const provider = meta.id;
  if (!meta.configured) {
    return `<section class="settings-model-library"><div class="settings-section-head"><div><h3>Provider models</h3><p>Connect ${esc(meta.label)} above to fetch its available models.</p></div></div></section>`;
  }
  const data = settings_models_data?.provider === provider ? settings_models_data : null;
  const loading = settings_models_loading === provider;
  const models = Array.isArray(data?.models) ? data.models : [];
  const activeProvider = models_summary?.activeProvider || data?.activeProvider;
  const activeModel = models_summary?.activeModel || data?.activeModel;
  const rows = models.map(model => {
    const active = activeProvider === provider && activeModel === model.id;
    return `<div class="model-option settings-model-option ${active ? 'active' : ''}"><span class="model-copy"><strong>${esc(model.id)}</strong>${model.name && model.name !== model.id ? `<small>${esc(model.name)}</small>` : ''}</span><span class="model-source ${esc(model.source)}">${esc(model_source_labels[model.source] || model.source)}</span><button type="button" class="action ${active ? 'secondary' : 'primary'}" data-settings-model-action="select" data-provider="${esc(provider)}" data-model="${esc(model.id)}" ${active || settings_models_busy ? 'disabled' : ''}>${active ? 'Active' : 'Use model'}</button>${model.source === 'manual' ? `<button type="button" class="action secondary danger" data-settings-model-action="remove" data-provider="${esc(provider)}" data-model="${esc(model.id)}" ${settings_models_busy ? 'disabled' : ''} aria-label="Remove ${esc(model.id)}">Remove</button>` : ''}</div>`;
  }).join('');
  return `<section class="settings-model-library">
    <div class="settings-section-head"><div><h3>Models for ${esc(meta.label)}</h3><p>Select the model used in new chats or add a manual model.</p></div><button type="button" class="action secondary" data-settings-model-action="refresh" ${loading || settings_models_busy ? 'disabled' : ''}>${loading ? `${pixel_loader_markup()}<span>Refreshing…</span>` : 'Refresh'}</button></div>
    ${settings_models_error ? `<p class="settings-inline-error" role="alert">${esc(settings_models_error)}</p>` : ''}
    ${data?.remoteError ? `<p class="model-warning" role="status">Live provider list unavailable: ${esc(data.remoteError)}. Showing configured and manual models.</p>` : ''}
    <div class="model-list settings-model-list">${rows || (loading ? loading_inline('Fetching models…') : (!settings_models_error ? '<p class="learning-empty">No models found yet. Fetch models or add one manually below.</p>' : ''))}</div>
    <form id="liveSettingsManualForm" class="live-card-form model-manual-form" autocomplete="off"><label>Add a model manually<input name="model" maxlength="200" value="${esc(settings_manual_model)}" placeholder="e.g. gpt-4o-mini or my-local-model" required ${settings_models_busy ? 'disabled' : ''}></label><button class="action primary" type="submit" ${settings_models_busy ? 'disabled' : ''}>${settings_models_busy ? `${pixel_loader_markup()}<span>Saving…</span>` : 'Add manual model'}</button><small>Manual models persist in <code>storage/model-settings.json</code> and stay available when the provider endpoint is offline.</small></form>
  </section>`;
}

function task_model_row_markup(task) {
  const chosen = task.preference && task.preferred ? task.preferred : null;
  const top = chosen || task.recommended || null;
  const mode = chosen ? 'Preferred' : 'Auto';
  const mark = top ? setup_provider_mark(top, 'task-model-mark') : `<span class="task-model-mark task-model-empty-mark" aria-hidden="true">${icon(task.kind === 'image' ? 'studio' : 'notes', 15)}</span>`;
  const provider = top ? (top.providerLabel || provider_name(top.provider || '')) : '';
  const main = top ? `${provider} / ${top.model}` : task.kind === 'image' ? 'No image model available' : 'No compatible model';
  const empty_hint = task.kind === 'image' ? 'Connect an image-capable provider or add a manual image model in the provider controls.' : 'Connect a provider or add a manual model in the provider controls above.';
  const reason = top ? `${top.reason || 'Ranked by task fit'}${top.coolingDown ? ' · Cooling down after recent failures' : ''}` : empty_hint;
  return `<div class="task-model-row" data-task-row="${esc(task.id)}">
    ${mark}
    <div class="task-model-copy"><span class="task-model-kicker">${esc(task.label)}</span><strong>${mode} · ${esc(main)}</strong><small>${esc(reason)}</small></div>
    <button type="button" class="action secondary task-model-change" data-task-change="${esc(task.id)}" aria-haspopup="dialog">Change</button>
  </div>`;
}
function settings_task_models_markup() {
  const tasks = Array.isArray(routing_data?.tasks) ? routing_data.tasks : [];
  const web_note = routing_data ? (routing_data.web ? 'Web research is on: models can add relevant images and sources.' : 'Web research is off on this server (WEB_RESEARCH=off).') : '';
  return `<section class="settings-task-models" aria-labelledby="settingsTaskModelsTitle">
    <div class="settings-section-head"><div><h3 id="settingsTaskModelsTitle">Task models</h3><p>Auto picks the best connected model for each job and falls back if it fails. Chat still uses the model chosen in the composer.</p></div><button type="button" class="action secondary" data-task-refresh ${routing_loading ? 'disabled' : ''}>${routing_loading ? `${pixel_loader_markup()}<span>Refreshing…</span>` : 'Refresh'}</button></div>
    ${routing_error ? `<p class="settings-inline-error" role="alert">${esc(routing_error)}</p>` : ''}
    ${routing_loading && !routing_data ? loading_inline('Ranking models across connected providers…') : ''}
    ${tasks.length ? `<div class="task-model-list">${tasks.map(task_model_row_markup).join('')}</div>` : (!routing_loading && routing_data ? '<p class="learning-empty">No tasks available.</p>' : '')}
    ${web_note ? `<p class="task-model-web">${esc(web_note)}</p>` : ''}
  </section>`;
}
function task_choice_markup(task) {
  const filter = task_picker_filter.trim().toLowerCase();
  const matches = text => !filter || String(text || '').toLowerCase().includes(filter);
  const rec = task.recommended || null;
  const selected_auto = !task.preference;
  const auto = `<button type="button" class="task-choice-auto ${selected_auto ? 'active' : ''}" data-task-choice="auto" aria-pressed="${selected_auto}" ${task_picker_busy ? 'disabled' : ''}>
    <span class="task-choice-icon" aria-hidden="true">${icon('learn', 15)}</span>
    <span class="model-picker-model-copy"><strong>Auto (recommended)</strong><small>${rec ? `${esc(rec.providerLabel || provider_name(rec.provider || ''))} · ${esc(rec.model)} — ${esc(rec.reason || 'Best automatic fit')}` : 'No compatible model is currently available.'}</small></span>
    <span class="task-choice-mark" aria-hidden="true">${selected_auto ? icon('check', 13) : ''}</span>
  </button>`;
  const groups = (task.choices || []).map(group => {
    const models = (group.models || []).filter(candidate => matches(`${group.label || ''} ${group.provider || ''} ${candidate.model || ''} ${candidate.reason || ''}`));
    if (!models.length) return '';
    const meta = { id: group.provider, label: group.label, logo: group.logo, accent: group.accent };
    const rows = models.map(candidate => {
      const active = !!(task.preference && task.preference.provider === candidate.provider && task.preference.model === candidate.model);
      const badges = [candidate.recommended ? '<span class="task-badge recommended">Recommended</span>' : '', candidate.preferred ? '<span class="task-badge preferred">Preferred</span>' : ''].filter(Boolean).join('');
      const warn = candidate.coolingDown ? `Cooling down after ${candidate.recentFailures || 2} recent failures` : candidate.recentFailures ? `Failed recently on ${task.label}` : '';
      return `<button type="button" class="model-picker-model task-choice-model ${active ? 'active' : ''}" data-task-choice-provider="${esc(candidate.provider)}" data-task-choice-model="${esc(candidate.model)}" aria-pressed="${active}" ${task_picker_busy ? 'disabled' : ''}>
        <span class="model-picker-model-copy"><strong>${esc(candidate.model)}</strong><small>${esc(candidate.reason || '')}</small>${badges ? `<span class="task-badges">${badges}</span>` : ''}${warn ? `<em class="task-warning">${esc(warn)}</em>` : ''}</span>
        <span class="model-picker-check" aria-hidden="true">${active ? icon('check', 13) : ''}</span>
      </button>`;
    }).join('');
    return `<div class="task-choice-group"><div class="task-choice-provider">${setup_provider_mark(meta, 'task-choice-mark')}<strong>${esc(group.label || group.provider)}</strong><small>${models.length} model${models.length === 1 ? '' : 's'}</small></div>${rows}</div>`;
  }).join('');
  const empty = task.kind === 'image' ? 'No connected provider exposes an image generation model. Connect a provider or add a manual image model in the provider controls.' : 'No connected provider has a compatible text model. Connect a provider or add a manual model in the provider controls.';
  return auto + (groups || `<p class="model-picker-empty">${filter ? 'No models match your search.' : empty}</p>`);
}
function render_task_picker() {
  if (!task_picker_open) return;
  const task = (routing_data?.tasks || []).find(item => item.id === task_picker_task);
  let host = document.getElementById('taskPicker');
  if (!host) {
    host = document.createElement('div');
    host.id = 'taskPicker';
    host.className = 'model-picker-layer task-picker-layer';
    document.body.appendChild(host);
  }
  if (!task) { host.innerHTML = ''; return; }
  const pinned = task.preference && task.preferred ? `${task.preferred.providerLabel || provider_name(task.preferred.provider || '')} · ${task.preferred.model}` : '';
  const auto = task.recommended ? `${task.recommended.providerLabel || provider_name(task.recommended.provider || '')} · ${task.recommended.model}` : 'no model yet';
  host.innerHTML = `<div class="model-picker-scrim" data-task-picker-close></div>
    <section class="model-picker-panel task-picker-panel" role="dialog" aria-modal="true" aria-label="Choose model for ${esc(task.label)}">
      <header class="model-picker-head">
        <div><span class="model-picker-kicker">${esc(task.label)} model</span><h2>${esc(task.label)}</h2></div>
        <button type="button" class="icon-button" data-task-picker-close aria-label="Close task model chooser">${icon('close', 18)}</button>
      </header>
      <p class="task-picker-lead">${esc(task.description || '')}</p>
      <label class="model-picker-search">${icon('search', 16)}<input id="taskPickerSearch" type="search" value="${esc(task_picker_filter)}" placeholder="Search providers or models" aria-label="Search providers or models" autocomplete="off"></label>
      ${routing_error ? `<p class="model-picker-error" role="alert">${esc(routing_error)}</p>` : ''}
      <div class="model-picker-list" id="taskPickerList">${task_choice_markup(task)}</div>
      <footer class="model-picker-foot"><span>${pinned ? `Pinned: <strong>${esc(pinned)}</strong>` : `Auto using <strong>${esc(auto)}</strong>`}</span><button type="button" class="model-picker-settings" data-task-picker-close>Done ${icon('right', 13)}</button></footer>
    </section>`;
}
function open_task_picker(task_id) {
  if (!task_id) return;
  task_picker_task = task_id;
  task_picker_open = true;
  task_picker_filter = '';
  task_picker_busy = false;
  routing_error = '';
  render_task_picker();
  document.getElementById('taskPickerSearch')?.focus({ preventScroll: true });
}
function close_task_picker() {
  if (!task_picker_open) return;
  task_picker_open = false;
  task_picker_task = '';
  task_picker_filter = '';
  task_picker_busy = false;
  document.getElementById('taskPicker')?.remove();
}
async function load_routing(force = false) {
  if (routing_loading) return;
  if (routing_data && !force) return;
  routing_loading = true;
  routing_error = '';
  if (settings_providers_open()) draw_settings_providers_dialog();
  try {
    const response = await fetch(`/api/v1/tasks${force ? '?refresh=1' : ''}`, { cache: 'no-store' });
    const data = await response.json().catch(() => null);
    if (!response.ok || !data?.success || !data.data) throw new Error(model_error_message(data, 'Could not load task models.'));
    routing_data = data.data;
  } catch (err) {
    routing_error = err instanceof Error && err.message ? err.message : 'Could not load task models.';
  } finally {
    routing_loading = false;
    if (settings_providers_open()) draw_settings_providers_dialog();
    if (task_picker_open) render_task_picker();
  }
}
async function save_task_choice(task_id, payload) {
  if (task_picker_busy || !task_id) return;
  task_picker_busy = true;
  routing_error = '';
  render_task_picker();
  if (settings_providers_open()) draw_settings_providers_dialog();
  try {
    const response = await fetch('/api/v1/tasks', {
      method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ task: task_id, ...payload })
    });
    const data = await response.json().catch(() => null);
    if (!response.ok || !data?.success || !data.data) throw new Error(model_error_message(data, 'Could not update the task model.'));
    if (routing_data && Array.isArray(routing_data.tasks)) {
      routing_data = { ...routing_data, tasks: routing_data.tasks.map(item => item.id === task_id ? data.data : item) };
    }
    task_picker_busy = false;
    toast(payload.auto ? 'Task model set to Auto.' : 'Preferred task model saved.');
    close_task_picker();
    if (settings_providers_open()) draw_settings_providers_dialog();
  } catch (err) {
    task_picker_busy = false;
    routing_error = err instanceof Error && err.message ? err.message : 'Could not update the task model.';
    render_task_picker();
    if (settings_providers_open()) draw_settings_providers_dialog();
  }
}

function settings_providers_markup() {
  if ((setup_loading || !setup_loaded) && !setup_providers_list.length) {
    return `<div class="settings-providers" id="settingsProvidersPanel" role="tabpanel" aria-labelledby="settingsTabProviders"><div class="settings-panel-loading" role="status">${pixel_loader_markup()}<div><strong>Loading provider options…</strong><p>Checking the providers PageLM can connect to.</p></div></div></div>`;
  }
  if (setup_error && !setup_providers_list.length) {
    return `<div class="settings-providers" id="settingsProvidersPanel" role="tabpanel" aria-labelledby="settingsTabProviders"><div class="setup-error" role="alert">${icon('info', 15)}<span>${esc(setup_error)}</span></div><div class="setup-actions"><button type="button" class="action primary" data-setup-action="retry">${icon('right', 16)}<span>Try again</span></button></div></div>`;
  }
  return `<div class="settings-providers" id="settingsProvidersPanel" role="tabpanel" aria-labelledby="settingsTabProviders">
    <p class="settings-tab-lead">Connect providers, update API keys and endpoints, and choose the model PageLM uses in chat.</p>
    ${settings_current_model_markup()}
    <form id="liveSettingsProviderForm" class="settings-provider-form" autocomplete="off">
      ${setup_loading ? `<div class="inline-loading" role="status">${pixel_loader_markup()}<span>Refreshing provider options…</span></div>` : ''}
      ${setup_form_fields(true)}
    </form>
    ${settings_task_models_markup()}
    ${settings_provider_models_markup()}
  </div>`;
}
function draw_settings_providers_dialog() {
  if (!settings_providers_open()) return;
  const panel = $('dialog');
  panel.setAttribute('aria-label', 'Settings');
  panel.setAttribute('data-dialog', 'settings');
  panel.setAttribute('data-settings-tab', 'providers');
  panel.innerHTML = dialogHead('Settings') + settings_tabs_markup() + settings_providers_markup();
}
function open_settings_dialog(tab = 'appearance', provider = '', already_drawn = false) {
  settings_tab = tab === 'providers' ? 'providers' : 'appearance';
  if (settings_tab === 'appearance') {
    if (!already_drawn) prior_dialog('settings');
    decorate_appearance_dialog();
    return;
  }
  const wanted = provider || (setup_provider_id ? '' : (models_summary?.activeProvider || ''));
  if (wanted) {
    if (setup_providers_list.some(item => item.id === wanted)) {
      pending_settings_provider = '';
      setup_provider_id = wanted;
      apply_setup_provider_defaults(wanted, true);
    } else {
      pending_settings_provider = wanted;
    }
  }
  if (setup_loaded && !setup_provider_id && setup_providers_list.length) {
    const preferred = wanted || (models_summary?.activeProvider || '');
    setup_provider_id = setup_providers_list.some(item => item.id === preferred) ? preferred : (setup_providers_list.some(item => item.id === 'openai') ? 'openai' : setup_providers_list[0]?.id || '');
    apply_setup_provider_defaults(setup_provider_id, true);
  }
  settings_models_data = null;
  settings_models_error = '';
  settings_manual_model = '';
  routing_data = null;
  routing_error = '';
  draw_settings_providers_dialog();
  void load_routing();
  if (!models_summary && !models_summary_loading) void refresh_model_summary();
  if (!setup_loaded && !setup_loading) {
    void refresh_model_summary().then(() => {
      if (settings_providers_open() && !setup_loaded && !setup_loading) void load_setup_page();
    });
  } else {
    const meta = setup_provider_meta();
    if (meta?.configured) void load_settings_models(setup_provider_id);
  }
}
async function load_settings_models(provider = setup_provider_id, force = false) {
  if (!provider) return;
  const meta = setup_provider_meta(provider);
  if (settings_models_data && settings_models_data.provider !== provider) settings_models_data = null;
  if (!force && settings_models_data?.provider === provider) {
    if (settings_providers_open()) draw_settings_providers_dialog();
    return;
  }
  if (!meta?.configured) {
    if (settings_providers_open()) draw_settings_providers_dialog();
    return;
  }
  if (settings_models_loading === provider) return;
  settings_models_loading = provider;
  settings_models_error = '';
  if (settings_providers_open()) draw_settings_providers_dialog();
  try {
    const response = await fetch(`/api/v1/models?provider=${encodeURIComponent(provider)}`, { cache: 'no-store' });
    const data = await response.json().catch(() => null);
    if (!response.ok || !data?.success || !data.data) throw new Error(model_error_message(data, 'Could not load models for this provider.'));
    if (setup_provider_id === provider) settings_models_data = data.data;
  } catch (err) {
    if (setup_provider_id === provider) settings_models_error = err instanceof Error && err.message ? err.message : 'Could not load models for this provider.';
  } finally {
    if (settings_models_loading === provider) settings_models_loading = '';
    if (settings_providers_open()) draw_settings_providers_dialog();
  }
}
async function choose_settings_model(provider, model) {
  if (settings_models_busy || !provider || !model) return;
  if (models_summary?.activeProvider === provider && models_summary?.activeModel === model) return;
  settings_models_busy = true;
  settings_models_error = '';
  draw_settings_providers_dialog();
  try {
    await post_model_selection(provider, model);
    adopt_active_model(provider, model);
    settings_models_busy = false;
    toast('Active model updated.');
    await load_settings_models(provider, true);
    void refresh_model_summary(true);
    if (state.route === 'models') void load_models_page(true);
  } catch (err) {
    settings_models_busy = false;
    settings_models_error = err instanceof Error && err.message ? err.message : 'Could not select that model.';
    draw_settings_providers_dialog();
  }
}
async function remove_settings_manual_model(provider, model) {
  if (settings_models_busy || !provider || !model) return;
  settings_models_busy = true;
  settings_models_error = '';
  draw_settings_providers_dialog();
  try {
    const response = await fetch(`/api/v1/models/manual?provider=${encodeURIComponent(provider)}&model=${encodeURIComponent(model)}`, { method: 'DELETE' });
    const data = await response.json().catch(() => null);
    if (!response.ok || !data?.success) throw new Error(model_error_message(data, 'Could not remove that model.'));
    settings_models_busy = false;
    toast('Manual model removed.');
    await load_settings_models(provider, true);
    void refresh_model_summary(true);
  } catch (err) {
    settings_models_busy = false;
    settings_models_error = err instanceof Error && err.message ? err.message : 'Could not remove that model.';
    draw_settings_providers_dialog();
  }
}
async function add_settings_manual_model(form) {
  if (settings_models_busy || !setup_provider_id) return;
  settings_manual_model = String(form.querySelector('input[name="model"]')?.value || '').trim();
  if (!settings_manual_model) return;
  const provider = setup_provider_id;
  settings_models_busy = true;
  settings_models_error = '';
  draw_settings_providers_dialog();
  try {
    const response = await fetch('/api/v1/models/manual', {
      method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ provider, model: settings_manual_model })
    });
    const data = await response.json().catch(() => null);
    if (!response.ok || !data?.success) throw new Error(model_error_message(data, 'Could not add that model.'));
    settings_manual_model = '';
    settings_models_busy = false;
    toast('Model added.');
    await load_settings_models(provider, true);
    void refresh_model_summary(true);
  } catch (err) {
    settings_models_busy = false;
    settings_models_error = err instanceof Error && err.message ? err.message : 'Could not add that model.';
    draw_settings_providers_dialog();
  }
}
function open_provider_settings(provider = '') {
  close_model_picker();
  openDialog('settings', { tab: 'providers', provider: provider || '' });
}
if (document.addEventListener) {
  document.addEventListener('input', event => {
    if (event.target?.id === 'taskPickerSearch') {
      task_picker_filter = event.target.value || '';
      const task_list = document.getElementById('taskPickerList');
      const task = (routing_data?.tasks || []).find(item => item.id === task_picker_task);
      if (task_list && task) task_list.innerHTML = task_choice_markup(task);
      return;
    }
    if (event.target?.id !== 'modelPickerSearch') return;
    model_picker_filter = event.target.value || '';
    const list = document.getElementById('modelPickerList');
    if (list) list.innerHTML = model_picker_list_markup();
  });
  document.addEventListener('click', event => {
    const target = event.target && event.target.closest ? event.target : null;
    if (!target) return;
    const closest_data = (selector, key) => {
      const node = target.closest(selector);
      return node && node.dataset && Object.prototype.hasOwnProperty.call(node.dataset, key) ? node : null;
    };
    if (closest_data('[data-model-switcher]', 'modelSwitcher')) { open_model_picker(); return; }
    if (closest_data('[data-open-provider-settings]', 'openProviderSettings')) {
      open_provider_settings(models_provider || models_summary?.activeProvider || '');
      return;
    }
    const tab = closest_data('.settings-tabs [data-settings-tab]', 'settingsTab');
    if (tab) { open_settings_dialog(tab.dataset.settingsTab || 'appearance'); return; }
    const taskChange = closest_data('[data-task-change]', 'taskChange');
    if (taskChange) { open_task_picker(taskChange.dataset.taskChange || ''); return; }
    if (closest_data('[data-task-refresh]', 'taskRefresh')) { void load_routing(true); return; }
    if (closest_data('[data-task-picker-close]', 'taskPickerClose')) { close_task_picker(); return; }
    const taskAuto = closest_data('[data-task-choice]', 'taskChoice');
    if (taskAuto && taskAuto.dataset.taskChoice === 'auto') {
      void save_task_choice(task_picker_task, { auto: true });
      return;
    }
    const taskModel = closest_data('[data-task-choice-provider]', 'taskChoiceProvider');
    if (taskModel) {
      void save_task_choice(task_picker_task, { provider: taskModel.dataset.taskChoiceProvider, model: taskModel.dataset.taskChoiceModel || '' });
      return;
    }
    if (closest_data('[data-picker-close]', 'pickerClose')) { close_model_picker(); return; }
    const pickerProvider = closest_data('[data-picker-provider]', 'pickerProvider');
    if (pickerProvider) {
      const provider = pickerProvider.dataset.pickerProvider || '';
      if (!provider) return;
      if (model_picker_provider === provider) {
        model_picker_provider = '';
        model_picker_error = '';
        render_model_picker();
        return;
      }
      model_picker_provider = provider;
      model_picker_error = '';
      render_model_picker();
      void load_picker_models(provider);
      return;
    }
    const pickerModel = closest_data('[data-picker-model]', 'pickerModel');
    if (pickerModel) {
      void choose_picker_model(pickerModel.dataset.pickerModelProvider || '', pickerModel.dataset.pickerModel || '');
      return;
    }
    const pickerAction = closest_data('[data-picker-action]', 'pickerAction');
    if (pickerAction) {
      const command = pickerAction.dataset.pickerAction;
      if (command === 'connect') open_provider_settings(pickerAction.dataset.provider || model_picker_provider || '');
      else if (command === 'settings') open_provider_settings(models_summary?.activeProvider || model_picker_provider || '');
      return;
    }
    const settingsAction = closest_data('[data-settings-model-action]', 'settingsModelAction');
    if (settingsAction) {
      const command = settingsAction.dataset.settingsModelAction;
      if (command === 'refresh') { void load_settings_models(setup_provider_id, true); return; }
      if (command === 'select') {
        void choose_settings_model(settingsAction.dataset.provider || setup_provider_id, settingsAction.dataset.model || '');
        return;
      }
      if (command === 'remove') {
        void remove_settings_manual_model(settingsAction.dataset.provider || setup_provider_id, settingsAction.dataset.model || '');
      }
    }
  });
  document.addEventListener('submit', event => {
    const form = event.target.closest?.('#liveSettingsManualForm');
    if (!form || form.id !== 'liveSettingsManualForm') return;
    event.preventDefault();
    void add_settings_manual_model(form);
  });
  document.addEventListener('keydown', event => {
    if (event.key !== 'Escape') return;
    if (task_picker_open) { event.preventDefault(); close_task_picker(); return; }
    if (!model_picker_open) return;
    event.preventDefault();
    close_model_picker();
  });
}

// First-run web setup and provider connection settings
let setup_required_flag = false, setup_skipped = false, setup_complete = false;
let setup_loaded = false, setup_loading = false, setup_providers_list = [], setup_provider_id = '';
let setup_api_key = '', setup_base_url = '', setup_model = '', setup_models = [];
let setup_models_error = '', setup_error = '', setup_busy = false, setup_discovering = false;
let setup_provider_filter = '';
let connection_open = false;

function pixel_loader_markup() {
  return `<span class="pixel-loader" aria-hidden="true">${Array.from({ length: 25 }, (_, index) => `<i style="--i:${index}"></i>`).join('')}</span>`;
}

function loading_inline(label) {
  return `<p class="inline-loading" role="status">${pixel_loader_markup()}<span>${esc(label)}</span></p>`;
}

function setup_provider_mark(provider, extra = '') {
  const id = typeof provider === 'string' ? provider : provider?.id || '';
  const label = typeof provider === 'string' ? provider : provider?.label || id;
  const logo = provider && typeof provider === 'object' && provider.logo ? provider.logo : '';
  const accent = provider && typeof provider === 'object' && provider.accent ? provider.accent : '#a9c2ff';
  const initial = (label || id || '?').trim().slice(0, 1).toUpperCase();
  const glyph = `${logo ? `<img src="${esc(logo)}" alt="" loading="lazy" decoding="async" draggable="false">` : ''}<span class="setup-provider-fallback">${esc(initial)}</span>`;
  return `<span class="setup-provider-mark${extra ? ` ${extra}` : ''}" data-brand="${esc(id)}" style="--brand:${esc(accent)};color:${esc(accent)}" aria-hidden="true">${glyph}</span>`;
}

function setup_provider_meta(id = setup_provider_id) {
  return setup_providers_list.find(item => item.id === id) || null;
}

function apply_setup_provider_defaults(id, reset = false) {
  const meta = setup_provider_meta(id);
  setup_provider_id = meta?.id || id || '';
  if (reset || !setup_base_url) setup_base_url = meta?.baseUrlEnv ? meta.baseUrl || '' : '';
  if (reset || !setup_model) setup_model = meta?.modelDefault || '';
  if (reset) {
    setup_api_key = '';
    setup_models = [];
    setup_models_error = '';
    setup_error = '';
  }
}

function sync_setup_fields() {
  const meta = setup_provider_meta();
  const keyInput = $('liveSetupApiKey'), baseInput = $('liveSetupBaseUrl'), modelInput = $('liveSetupModel');
  if (keyInput) setup_api_key = keyInput.value || '';
  if (baseInput) setup_base_url = baseInput.value || '';
  if (modelInput) setup_model = modelInput.value || '';
  if (!meta?.baseUrlEnv) setup_base_url = '';
}

function setup_aside_markup() {
  const has_provider = Boolean(setup_provider_id);
  const has_model = Boolean((setup_model || '').trim());
  const steps = [
    { title: 'Choose a provider', text: 'Use a hosted API or a local server like Ollama.', state: has_provider ? 'done' : 'current' },
    { title: 'Pick a model', text: 'Fetch available models or enter any model ID.', state: has_model ? 'done' : 'current' },
    { title: 'Start studying', text: 'Change the connection any time from Settings.', state: has_model || setup_busy ? 'current' : '' }
  ];
  const stepsMarkup = steps.map((step, index) => `<li class="${step.state}"><span class="setup-step-index" aria-hidden="true">${step.state === 'done' ? icon('check', 12) : index + 1}</span><div><strong>${step.title}</strong><p>${step.text}</p></div></li>`).join('');
  return `<aside class="setup-aside" aria-label="Setup overview">
    <section class="setup-aside-block setup-progress">
      <div class="setup-aside-head"><h2>Setup guide</h2><span>3 quick steps</span></div>
      <ol class="setup-steps">${stepsMarkup}</ol>
    </section>
    <section class="setup-aside-block setup-privacy">
      <span class="setup-aside-icon" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><rect x="5" y="10.5" width="14" height="9.5" rx="2.5"/><path d="M8.5 10.5V8a3.5 3.5 0 0 1 7 0v2.5"/><path d="M12 14.5v2"/></svg></span>
      <div><h2>Kept on this machine</h2><p>Your API key is written to <code>.env</code> with owner-only permissions and is never displayed again.</p></div>
    </section>
  </aside>`;
}

function setup_page(panel) {
  return `<div class="page-scroll setup-page-scroll"><div class="page setup-page">
    <header class="setup-header">
      <p class="setup-kicker"><span class="status-dot" aria-hidden="true"></span>First-run setup</p>
      <h1>Connect your AI provider</h1>
      <p class="setup-lead">Choose the model PageLM should use for lessons, notes, and study tools. You can change it later in Settings.</p>
    </header>
    <div class="setup-layout">
      <div class="setup-main">${panel}</div>
      ${setup_aside_markup()}
    </div>
  </div></div>`;
}

function setup_form_fields(connection = false) {
  const meta = setup_provider_meta();
  const filter = setup_provider_filter.trim().toLowerCase();
  const visibleProviders = setup_providers_list.filter(provider => !filter || `${provider.label} ${provider.id}`.toLowerCase().includes(filter));
  const providerCards = visibleProviders.map((provider, index) => {
    const active = provider.id === setup_provider_id;
    const status = provider.configured ? 'Configured' : provider.keyRequired ? 'Requires an API key' : 'Local server';
    return `<button type="button" role="radio" aria-checked="${active}" tabindex="${active ? '0' : '-1'}" style="--card:${index}" class="setup-provider ${active ? 'active' : ''}" data-setup-provider="${esc(provider.id)}" data-label="${esc(`${provider.label} ${provider.id}`.toLowerCase())}">
      ${setup_provider_mark(provider)}
      <span class="setup-provider-copy"><strong>${esc(provider.label || provider.id)}</strong><small class="${provider.configured ? 'ready' : ''}">${esc(status)}</small></span>
      ${active ? '<span class="setup-provider-check" aria-hidden="true">✓</span>' : ''}
    </button>`;
  }).join('');
  const modelsMarkup = setup_models.length
    ? `<div class="setup-model-list" role="listbox" aria-label="Available models">${setup_models.map((model, index) => {
      const active = model.id === setup_model;
      return `<button type="button" role="option" aria-selected="${active}" style="--row:${index}" class="setup-model ${active ? 'active' : ''}" data-setup-model="${esc(model.id)}">
        <span class="setup-model-copy"><strong>${esc(model.name && model.name !== model.id ? model.name : model.id)}</strong>${model.name && model.name !== model.id ? `<small>${esc(model.id)}</small>` : ''}</span>
        <span class="setup-model-side"><span class="model-source ${esc(model.source)}">${esc(model_source_labels[model.source] || model.source)}</span><span class="setup-model-check" aria-hidden="true">${icon('check', 11)}</span></span>
      </button>`;
    }).join('')}</div>`
    : '';
  const providerState = meta ? (meta.configured ? 'Configured' : meta.keyRequired ? 'Needs a key' : 'Local server') : '';
  const apiKeyHint = meta?.apiKeyEnv ? `<span class="setup-env">${esc(meta.apiKeyEnv)}</span>` : '';
  const baseHint = meta?.baseUrlEnv ? `<span class="setup-env">${esc(meta.baseUrlEnv)}</span>` : '';
  const modelHint = meta?.modelEnv ? `<span class="setup-env">${esc(meta.modelEnv)}</span>` : '';
  const credentialHint = meta?.keyRequired ? 'Add your API key and confirm the endpoint.' : 'Keys are optional for local servers. Adjust the endpoint if needed.';
  const modelNote = setup_models.length ? `${setup_models.length} models loaded from ${meta?.label || 'provider'}` : 'Type a model ID or fetch the list from your provider.';
  return `<div class="setup-form-fields">
    <section class="setup-section setup-provider-field" aria-labelledby="liveSetupProviderLabel">
      <div class="setup-section-head">
        <span class="setup-section-step" aria-hidden="true">1</span>
        <div class="setup-section-copy"><h3 id="liveSetupProviderLabel">Choose a provider</h3><p>Use a hosted API or connect to a local server.</p></div>
        ${providerState ? `<span class="setup-state ${meta?.configured ? 'ready' : ''}"><span class="setup-state-dot" aria-hidden="true"></span>${esc(providerState)}</span>` : ''}
      </div>
      <div class="setup-provider-body">
        <label class="setup-provider-search" for="liveSetupProviderSearch">${icon('search', 15)}<input id="liveSetupProviderSearch" class="setup-provider-filter" type="search" value="${esc(setup_provider_filter)}" placeholder="Search ${setup_providers_list.length} providers" aria-label="Search providers" autocomplete="off" ${setup_busy ? 'disabled' : ''}><span class="setup-provider-count" aria-hidden="true">${visibleProviders.length}/${setup_providers_list.length}</span></label>
        <div class="setup-provider-grid" role="radiogroup" aria-labelledby="liveSetupProviderLabel">
          ${providerCards || ''}
          <p class="setup-provider-empty" ${visibleProviders.length ? 'hidden' : ''}>No providers match your search.</p>
        </div>
        ${meta ? `<div class="setup-provider-selected">
          ${setup_provider_mark(meta)}
          <div class="setup-provider-selected-copy"><strong>${esc(meta.label)}</strong><span class="${meta.configured ? 'ready' : ''}">${esc(providerState || 'Selected provider')}</span></div>
          <span class="setup-provider-selected-tag">Selected</span>
          <div class="setup-provider-selected-meta"><span><em>Endpoint</em><code>${esc(meta.baseUrl || '—')}</code></span><span><em>Default model</em><code>${esc(meta.modelDefault || '—')}</code></span></div>
        </div>` : ''}
      </div>
    </section>
    <section class="setup-section" aria-label="Credentials">
      <div class="setup-section-head">
        <span class="setup-section-step" aria-hidden="true">2</span>
        <div class="setup-section-copy"><h3>Connect credentials</h3><p>${credentialHint}</p></div>
      </div>
      <div class="setup-field-grid">
        <div class="setup-field">
          <div class="setup-field-head"><label for="liveSetupApiKey">API key</label>${apiKeyHint}</div>
          <input id="liveSetupApiKey" name="apiKey" type="password" value="${esc(setup_api_key)}" placeholder="${meta ? (meta.configured ? 'Leave blank to keep the saved key' : (meta.keyRequired ? 'Enter your API key' : 'Optional for local servers')) : 'API key'}" autocomplete="new-password" ${meta?.keyRequired && !meta.configured ? 'required' : ''}>
        </div>
        <div class="setup-field">
          <div class="setup-field-head"><label for="liveSetupBaseUrl">Base URL</label>${baseHint}</div>
          <input id="liveSetupBaseUrl" name="baseUrl" type="url" value="${esc(setup_base_url)}" placeholder="${esc(meta?.baseUrl || 'Provider default')}" ${meta?.baseUrlEnv ? '' : 'disabled'}>
          <p class="setup-hint">${meta?.baseUrlEnv ? 'Leave blank to use the provider default endpoint.' : 'Fixed endpoint for this provider.'}</p>
        </div>
      </div>
    </section>
    <section class="setup-section" aria-label="Model">
      <div class="setup-section-head">
        <span class="setup-section-step" aria-hidden="true">3</span>
        <div class="setup-section-copy"><h3>Choose a model</h3><p>Type a model ID or fetch the list from your provider.</p></div>
        ${setup_models.length ? `<span class="setup-count-badge">${setup_models.length} available</span>` : ''}
      </div>
      <div class="setup-field">
        <div class="setup-field-head"><label for="liveSetupModel">Model</label>${modelHint}</div>
        <div class="setup-model-row">
          <input id="liveSetupModel" name="model" type="text" value="${esc(setup_model)}" placeholder="Enter a model ID" required>
          <button type="button" class="action secondary setup-fetch" data-setup-action="discover" ${setup_discovering || setup_busy ? 'disabled' : ''}>${setup_discovering ? `${pixel_loader_markup()}<span>Fetching models</span>` : `${icon('search', 15)}<span>Fetch models</span>`}</button>
        </div>
        <p class="setup-hint">${esc(modelNote)}</p>
      </div>
      ${setup_models_error ? `<div class="setup-error">${icon('info', 15)}<span>${esc(setup_models_error)}</span></div>` : ''}
      ${modelsMarkup || (meta ? '<p class="setup-hint setup-model-empty">No models loaded yet. Fetch models to pick from the live list.</p>' : '')}
    </section>
    ${setup_error ? `<div class="setup-error" role="alert">${icon('info', 15)}<span>${esc(setup_error)}</span></div>` : ''}
    <div class="setup-actions">
      <button type="submit" class="action primary setup-continue" ${setup_busy ? 'disabled' : ''}>${setup_busy ? `${pixel_loader_markup()}<span>Saving settings…</span>` : `${icon('check', 16)}<span>${connection ? 'Save connection' : 'Connect and continue'}</span>`}</button>
      ${connection
        ? '<button type="button" class="action secondary" data-setup-action="cancel-connection">Cancel</button>'
        : '<button type="button" class="action secondary" data-setup-action="skip">Skip for now</button>'}
      ${connection && setup_busy ? `<span class="inline-loading" role="status">${pixel_loader_markup()}<span>Saving settings…</span></span>` : ''}
    </div>
    ${connection ? '' : `<p class="setup-hint setup-footnote">${icon('info', 13)}<span>Writes <code>.env</code> on this server with owner-only permissions and applies immediately.</span></p>`}
  </div>`;
}

function setup_markup() {
  if (setup_loading && !setup_providers_list.length) {
    return setup_page(`<div class="setup-panel setup-panel-loading" role="status">
      <div class="setup-loading">${pixel_loader_markup()}<div><strong>Loading provider options…</strong><p class="setup-hint">Checking the providers PageLM can connect to.</p></div></div>
      <div class="setup-skeleton" aria-hidden="true"><i></i><i></i><i></i><i></i></div>
    </div>`);
  }
  if (setup_error && !setup_providers_list.length) {
    return setup_page(`<form id="liveSetupForm" class="setup-panel setup-panel-error"><div class="setup-error" role="alert">${icon('info', 15)}<span>${esc(setup_error)}</span></div><div class="setup-actions"><button type="button" class="action primary" data-setup-action="retry">${icon('right', 16)}<span>Try again</span></button><button type="button" class="action secondary" data-setup-action="skip">Skip for now</button></div></form>`);
  }
  const anyConfigured = setup_providers_list.some(provider => provider.configured);
  return setup_page(`<form id="liveSetupForm" class="setup-panel" autocomplete="off">
    <div class="setup-panel-head">
      <div><h2>Provider connection</h2><p>Choose a provider, add credentials, and pick a model. You can change this anytime.</p></div>
      <span class="setup-panel-chip ${anyConfigured ? 'ready' : ''}"><span aria-hidden="true"></span>${anyConfigured ? 'Provider ready' : 'Not connected'}</span>
    </div>
    ${setup_loading ? `<div class="inline-loading" role="status">${pixel_loader_markup()}<span>Refreshing provider options…</span></div>` : ''}
    ${setup_form_fields(false)}
  </form>`);
}

async function load_setup_page(force = false) {
  if (setup_loading || (setup_loaded && !force)) return;
  setup_loading = true;
  setup_error = '';
  if (settings_providers_open()) draw_settings_providers_dialog();
  else if (setup_required_flag && !setup_skipped && !setup_complete) render();
  try {
    const response = await fetch('/api/v1/setup', { cache: 'no-store' });
    const data = await response.json().catch(() => null);
    if (!response.ok || !data?.success) throw new Error(data?.message || 'Could not load provider setup.');
    setup_providers_list = Array.isArray(data.providers) ? data.providers : [];
    setup_loaded = true;
    const pending = pending_settings_provider;
    pending_settings_provider = '';
    if (pending && setup_providers_list.some(item => item.id === pending)) {
      setup_provider_id = pending;
      apply_setup_provider_defaults(pending, true);
      settings_models_data = null;
      settings_models_error = '';
      settings_manual_model = '';
    } else if (!setup_provider_id) {
      const preferred = settings_providers_open() ? (models_summary?.activeProvider || '') : '';
      setup_provider_id = setup_providers_list.some(item => item.id === preferred) ? preferred : (setup_providers_list.some(item => item.id === 'openai') ? 'openai' : setup_providers_list[0]?.id || '');
      apply_setup_provider_defaults(setup_provider_id, true);
    }
  } catch (error) {
    setup_error = error instanceof Error && error.message ? error.message : 'Could not load provider setup.';
    setup_loaded = true;
  } finally {
    setup_loading = false;
    if (settings_providers_open()) {
      draw_settings_providers_dialog();
      if (setup_provider_meta()?.configured) void load_settings_models(setup_provider_id);
    } else if ((setup_required_flag && !setup_skipped && !setup_complete) || connection_open) render();
  }
}

function model_connection_markup() {
  if (!connection_open) {
    return `<details class="model-connection"><summary><span class="model-connection-title">Provider connection</span><span class="model-connection-hint">Update key, endpoint or model</span></summary><p class="model-config-hint">Update the API key, base URL, or model written to <code>.env</code>.</p><button type="button" class="action secondary" data-setup-action="open-connection">Configure provider</button></details>`;
  }
  return `<details class="model-connection" open><summary><span class="model-connection-title">Provider connection</span><span class="model-connection-hint">Changes apply immediately</span></summary><form id="liveModelConnectionForm" class="setup-card inline" autocomplete="off">
    ${setup_loading ? `<div class="inline-loading" role="status">${pixel_loader_markup()}<span>Loading provider options…</span></div>` : ''}
    ${setup_form_fields(true)}
  </form></details>`;
}

async function discover_setup_models() {
  sync_setup_fields();
  const meta = setup_provider_meta();
  if (!setup_provider_id) { setup_models_error = 'Choose a provider first.'; redraw_provider_ui(); return; }
  setup_discovering = true; setup_models_error = ''; setup_error = '';
  redraw_provider_ui();
  try {
    const response = await fetch('/api/v1/setup/discover', {
      method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ provider: setup_provider_id, apiKey: setup_api_key, baseUrl: meta?.baseUrlEnv ? setup_base_url : '' })
    });
    const data = await response.json().catch(() => null);
    if (!response.ok || !data?.success) throw new Error(data?.message || 'Could not fetch available models.');
    setup_models = Array.isArray(data.models) ? data.models : [];
    setup_models_error = data.remoteError ? `Could not fetch remote models (${data.remoteError}). You can still type a model ID manually.` : '';
  } catch (error) {
    setup_models_error = error instanceof Error && error.message ? error.message : 'Could not fetch available models.';
  } finally {
    setup_discovering = false;
    redraw_provider_ui();
  }
}

async function submit_setup(connection = false) {
  sync_setup_fields();
  const meta = setup_provider_meta();
  if (!setup_provider_id) { setup_error = 'Choose a provider first.'; redraw_provider_ui(); return; }
  if (!setup_model.trim()) { setup_error = 'Enter or select a model.'; redraw_provider_ui(); return; }
  setup_busy = true; setup_error = '';
  redraw_provider_ui();
  try {
    const response = await fetch('/api/v1/setup', {
      method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ provider: setup_provider_id, apiKey: setup_api_key, baseUrl: meta?.baseUrlEnv ? setup_base_url : '', model: setup_model })
    });
    const data = await response.json().catch(() => null);
    if (!response.ok || !data?.success) throw new Error(data?.message || 'Could not save provider setup.');
    setup_required_flag = false;
    setup_complete = true;
    setup_skipped = false;
    setup_busy = false;
    setup_loaded = false;
    setup_provider_filter = '';
    models_loaded = false;
    delete model_picker_models[setup_provider_id];
    if (connection) {
      connection_open = false;
      toast('Provider connection saved.');
    } else {
      toast('AI provider connected.');
      await refresh_sessions().catch(() => {});
    }
    redraw_provider_ui();
    void refresh_model_summary(true).then(() => {
      if (state.route === 'models') void load_models_page(true);
    });
    if (connection || settings_providers_open()) void load_setup_page(true);
  } catch (error) {
    setup_busy = false;
    setup_error = error instanceof Error && error.message ? error.message : 'Could not save provider setup.';
    redraw_provider_ui();
  }
}

const before_setup_render = render;
render = (options = {}) => {
  if (setup_required_flag && !setup_skipped && !setup_complete) {
    if (typeof renderNav === 'function') renderNav();
    const barTitle = document.querySelector?.('.workspace-bar .bar-title');
    if (barTitle) barTitle.textContent = 'Setup';
    $('main').innerHTML = setup_markup();
    return;
  }
  before_setup_render(options);
};

if (document.addEventListener) {
  document.addEventListener('keydown', event => {
    const card = event.target?.closest?.('.setup-provider-grid .setup-provider');
    const offsets = { ArrowLeft: -1, ArrowUp: -1, ArrowRight: 1, ArrowDown: 1 };
    if (!card || !(event.key in offsets)) return;
    event.preventDefault();
    const cards = Array.from(document.querySelectorAll?.('.setup-provider-grid .setup-provider') || []).filter(button => !button.hidden);
    const index = cards.indexOf(card);
    if (index < 0) return;
    const next = cards[(index + offsets[event.key] + cards.length) % cards.length];
    if (next) { next.focus(); next.click(); }
  });
  document.addEventListener('input', event => {
    if (event.target?.id !== 'liveSetupProviderSearch') return;
    setup_provider_filter = event.target.value || '';
    const query = setup_provider_filter.trim().toLowerCase();
    let visible = 0;
    document.querySelectorAll?.('.setup-provider-grid .setup-provider').forEach(button => {
      const match = !query || (button.dataset.label || '').includes(query);
      button.hidden = !match;
      if (match) visible++;
    });
    const empty = document.querySelector?.('.setup-provider-empty');
    if (empty) empty.hidden = visible > 0;
    const count = document.querySelector?.('.setup-provider-count');
    if (count) count.textContent = `${visible}/${setup_providers_list.length}`;
  });
  document.addEventListener('error', event => {
    const img = event.target;
    if (img?.tagName !== 'IMG') return;
    const mark = img.closest?.('.setup-provider-mark');
    if (mark) mark.classList.add('is-fallback');
  }, true);
  document.addEventListener('submit', event => {
    const form = event.target;
    if (!form || (form.id !== 'liveSetupForm' && form.id !== 'liveModelConnectionForm' && form.id !== 'liveSettingsProviderForm')) return;
    event.preventDefault();
    void submit_setup(form.id === 'liveModelConnectionForm' || form.id === 'liveSettingsProviderForm');
  });
  document.addEventListener('click', event => {
    const target = event.target && event.target.closest ? event.target : null;
    if (!target) return;
    const providerButton = target.closest('[data-setup-provider]');
    if (providerButton) {
      if (providerButton.dataset.setupProvider === setup_provider_id) return;
      setup_provider_filter = '';
      apply_setup_provider_defaults(providerButton.dataset.setupProvider, true);
      if (settings_providers_open()) {
        settings_models_data = null;
        settings_models_error = '';
        settings_manual_model = '';
      }
      redraw_provider_ui();
      if (settings_providers_open()) void load_settings_models(setup_provider_id);
      return;
    }
    const modelButton = target.closest('[data-setup-model]');
    if (modelButton) {
      sync_setup_fields();
      setup_model = modelButton.dataset.setupModel || '';
      const input = $('liveSetupModel');
      if (input) input.value = setup_model;
      document.querySelectorAll?.('.setup-model-list .setup-model').forEach(button => {
        const active = button.dataset.setupModel === setup_model;
        button.classList.toggle('active', active);
        button.setAttribute('aria-selected', String(active));
      });
      return;
    }
    const actionButton = target.closest('[data-setup-action]');
    if (!actionButton) return;
    const action = actionButton.dataset.setupAction;
    if (action === 'discover') { void discover_setup_models(); return; }
    if (action === 'skip') {
      sync_setup_fields();
      setup_skipped = true;
      setup_error = '';
        redraw_provider_ui();
      return;
    }
    if (action === 'retry') { void load_setup_page(true); return; }
    if (action === 'open-connection') {
      connection_open = true;
      if (!setup_providers_list.length) void load_setup_page(true);
      else redraw_provider_ui();
      return;
    }
    if (action === 'cancel-connection') {
      connection_open = false;
      setup_error = '';
      if (settings_providers_open()) { open_settings_dialog('appearance'); return; }
      redraw_provider_ui();
    }
  });
}
