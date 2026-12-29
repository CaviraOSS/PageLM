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

const read_memory_preference = () => {
  try { return localStorage.getItem('pagelm-access-memory') !== 'false'; } catch { return true; }
};
let memory_enabled = read_memory_preference();
let web_enabled = (() => { try { return JSON.parse(localStorage.getItem('pagelm-access-web') || 'null') !== false; } catch { return true; } })();
// Model, composer-picker and Settings state is declared before the first render.
let models_summary = null, models_provider = '', models_data = null;
let models_summary_loading = false, models_loading = false, models_busy = false, models_loaded = false, models_error = '';
const model_source_labels = { provider: 'Provider', manual: 'Manual', configured: 'Config' };
let model_picker_open = false, model_picker_filter = '', model_picker_provider = '';
let model_picker_restore_focus = null;
let model_picker_models = Object.create(null), model_picker_loading = '', model_picker_error = '', model_picker_busy = false;
let model_summary_promise = null;
let settings_tab = 'appearance', pending_settings_provider = '';
let settings_models_data = null, settings_models_loading = '', settings_models_error = '', settings_models_busy = false, settings_manual_model = '';
let instructions_data = null, instructions_templates = [], instructions_loading = false, instructions_error = '', instructions_busy = false;
let instructions_draft_text = '', instructions_draft_enabled = true, instructions_draft_ready = false;
let usage_data = null, usage_loading = false, usage_error = '', pricing_busy = false;
let routing_data = null, routing_loading = false, routing_error = '';
let task_picker_open = false, task_picker_task = '', task_picker_filter = '', task_picker_busy = false;
composer = () => original_composer()
  .replace('<span class="push"></span>', `${composer_model_switch_markup()}<button class="control icon-toggle web-toggle${web_enabled ? ' active' : ''}" type="button" data-web-toggle aria-pressed="${web_enabled}" aria-label="Web research, ${web_enabled ? 'on' : 'off'}" title="Web research: search for answers and images"><span class="sr-only">Web research</span>${icon('web', 16)}</button><button class="control icon-toggle memory-control${memory_enabled ? ' active' : ''}" type="button" data-memory-settings data-memory-enabled="${memory_enabled}" aria-pressed="${memory_enabled}" aria-haspopup="dialog" aria-label="LongMemory settings, ${memory_enabled ? 'on' : 'off'}" title="LongMemory: remember this chat"><span class="sr-only">Memory</span>${icon('library', 15)}</button><span class="push"></span>`)
  .replace('Offline design preview · sample learning content', 'Responses can contain mistakes');
document.addEventListener('change', event => {
  if (event.target.dataset?.memory === undefined) return;
  memory_enabled = event.target.checked;
  try { localStorage.setItem('pagelm-access-memory', String(memory_enabled)); } catch {}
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
    dialog.innerHTML = dialogHead('LongMemory') + `<p>On by default. LongMemory remembers questions from this session and lets your model provider use relevant past questions to personalize answers.</p><label class="memory-option"><input type="checkbox" data-memory ${memory_enabled ? 'checked' : ''}> Remember questions</label><p>Turn this off to stop remembering and recalling questions in chat. Deleting a chat does not clear memory.</p><button class="action secondary" type="button" data-clear-memory>Clear memory</button>`;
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
const interactive_host = typeof location !== 'undefined' && location.origin && location.origin !== 'null' ? location.origin : '';
const interactive_base = interactive_host ? interactive_host + '/workspace-preview/' : '/workspace-preview/';
const interactive_document = (html, title) => `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'${interactive_host ? ' ' + interactive_host : ''}; script-src 'unsafe-inline'${interactive_host ? ' ' + interactive_host : ''}; img-src data:; media-src data:; font-src data:; connect-src 'none'"><title>${esc(title)}</title><link rel="stylesheet" href="${interactive_base}lesson-kit.css"><link rel="stylesheet" href="${interactive_base}lesson-frame.css"><script>window.__PAGELM_THREE_SRC__=${JSON.stringify(interactive_base + 'vendor/three.min.js')};</script><script src="${interactive_base}lesson-kit.js"></script><script src="${interactive_base}lesson-kit-components.js"></script></head><body>${html}<script>(()=>{let last=0;const send=()=>{try{const h=Math.ceil(Math.max(document.body.scrollHeight,document.documentElement.scrollHeight));if(h!==last){last=h;parent.postMessage({type:'pagelm:embed-height',height:h},'*')}}catch{}};if(typeof ResizeObserver==='function'){const ro=new ResizeObserver(send);ro.observe(document.documentElement);if(document.body)ro.observe(document.body)}window.addEventListener('load',send);window.addEventListener('resize',send);setTimeout(send,60);setTimeout(send,300)})();</script></body></html>`;
if (typeof window !== 'undefined' && typeof window.addEventListener === 'function') {
  window.addEventListener('message', event => {
    const data = event?.data;
    if (!data || data.type !== 'pagelm:embed-height' || !Number.isFinite(data.height)) return;
    if (typeof document === 'undefined' || typeof document.querySelectorAll !== 'function') return;
    for (const frame of document.querySelectorAll('.interactive-embed iframe')) {
      if (frame.contentWindow !== event.source) continue;
      const base = Number(frame.getAttribute?.('height')) || 240;
      const height = Math.max(base, Math.min(900, Math.round(data.height)));
      frame.style.height = `${height}px`;
    }
  });
}
const stream_skeleton = () => '<div class="loading-lines stream-skeleton" aria-hidden="true"><i></i><i></i><i></i></div>';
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
      const source = safe_link_url(block.sourceUrl) ? block.sourceUrl : '';
      const image_html = `<img src="${esc(block.src)}" alt="${esc(typeof block.alt === 'string' && block.alt ? block.alt : caption || 'Reference image')}" loading="lazy" decoding="async" referrerpolicy="no-referrer">`;
      const media_html = source
        ? `<a class="lesson-figure-link" href="${esc(source)}" target="_blank" rel="noopener noreferrer" aria-label="Open image source in a new tab">${image_html}</a>`
        : image_html;
      const credit_html = credit_name ? (source ? `<a href="${esc(source)}" target="_blank" rel="noopener noreferrer">${esc(credit_name)}</a>` : esc(credit_name)) : '';
      const source_html = source ? `<a class="lesson-figure-source" href="${esc(source)}" target="_blank" rel="noopener noreferrer">Image source ↗</a>` : '';
      const meta = [caption ? esc(caption) : '', credit_html, source_html].filter(Boolean).join(' · ');
      return `<figure class="lesson-figure">${media_html}${meta ? `<figcaption>${meta}</figcaption>` : ''}</figure>`;
    }
    if (block.type === 'html' && typeof block.html === 'string' && block.html.trim() && (!streaming || /<\/html>/i.test(block.html))) {
      const title = typeof block.title === 'string' && block.title.trim() ? block.title.trim() : 'Interactive example';
      const caption = typeof block.caption === 'string' ? block.caption : '';
      const height = Math.max(260, Math.min(640, Number.isFinite(Number(block.height)) ? Math.round(Number(block.height)) : 460));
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
  const sources_html = sources.length ? `<h3>Sources consulted</h3><ul class="lesson-sources">${sources.map(item => {
    const url = item.url;
    let domain = typeof item.domain === 'string' ? item.domain.trim() : '';
    if (!domain) { try { domain = new URL(url).hostname; } catch { domain = ''; } }
    const title = typeof item.title === 'string' && item.title.trim() ? item.title.trim() : url;
    const id = typeof item.id === 'string' ? item.id.trim() : '';
    const snippet = typeof item.snippet === 'string' ? item.snippet.trim() : '';
    const excerpt = typeof item.excerpt === 'string' ? item.excerpt.trim() : '';
    const detail = snippet || excerpt;
    return `<li class="lesson-source"${id ? ` data-source-id="${esc(id)}"` : ''} data-source-domain="${esc(domain)}" data-source-snippet="${esc(snippet)}" data-source-excerpt="${esc(excerpt)}"><a href="${esc(url)}" target="_blank" rel="noopener noreferrer">${esc(title)}</a><span class="lesson-source-meta">${id || domain ? `<span class="lesson-source-domain">${esc([id ? `[${id}]` : '', domain].filter(Boolean).join(' · '))}</span>` : ''}${detail ? `<span class="lesson-source-snippet">${esc(detail.length > 320 ? `${detail.slice(0, 317)}…` : detail)}</span>` : ''}<span class="lesson-source-url">${esc(url)}</span></span></li>`;
  }).join('')}</ul>` : '';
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
const chat_loader_samples = {
  '01': 'Thinking through your sources…',
  '02': 'Reading 4 files…',
  '03': 'Thinking,Reading,Connecting,Answering',
  '04': 'Reading the context|Connecting the details|Shaping the explanation|Writing the answer',
  '05': 'Generating',
  '06': 'Churning',
  '09': 'Searching workspace|Reading notes.pdf|Comparing 3 sources',
  '23': 'Generating lesson',
  '24': 'Generating answer'
};
const chat_loader_active_id = () => chat_loaders.some(item => item.id === prefs.loader) ? prefs.loader : default_chat_loader;
const chat_loader_plain = value => String(value || '').replace(/\s*(?:…|\.{3})\s*$/, '').trim() || 'Generating answer';
const chat_loader_letters = word => Array.from(word).map((char, index) => `<span style="--i:${index}">${esc(char)}</span>`).join('');
const chat_loader_wave_markup = words => `<div class="cl-wave">${words.map((word, word_index) => `<span class="cl-wave-item${word_index === 0 ? ' is-active' : ''}">${Array.from(word).map((char, index) => `<span style="--i:${index}">${esc(char)}</span>`).join('')}</span>`).join('')}</div>`;
const chat_loader_phrases = (phrases, extra_class = 'cl-shiny-text') => `<div class="cl-reason-swap">${phrases.map((phrase, index) => `<span class="cl-reason-phrase ${extra_class}${index === 0 ? ' is-active' : ''}">${esc(phrase)}</span>`).join('')}</div>`;
function chat_loader_markup(id, phase = 'generating', options = {}) {
  const preview = !!options.preview;
  const raw = String(options.text || (phase === 'researching' ? 'Searching the web…' : 'Generating answer…')).trim() || 'Generating answer…';
  const plain = chat_loader_plain(raw);
  if (id === '01') {
    const label = preview ? chat_loader_samples['01'] : raw;
    return `<div class="chat-loader cl-shiny" data-cl-kind="01" aria-hidden="true"><span class="cl-shiny-text">${esc(label)}</span></div>`;
  }
  if (id === '02') {
    const label = preview ? chat_loader_samples['02'] : raw;
    return `<div class="chat-loader cl-marker" data-cl-kind="02" aria-hidden="true"><span class="cl-marker-spin"></span><span class="cl-shiny-text">${esc(label)}</span></div>`;
  }
  if (id === '03') {
    const words = preview || phase !== 'researching'
      ? ['Thinking', 'Reading', 'Connecting', 'Answering']
      : ['Searching', 'Reading', 'Comparing', 'Answering'];
    return `<div class="chat-loader" data-cl-kind="03" aria-hidden="true">${chat_loader_wave_markup(words)}</div>`;
  }
  if (id === '04') {
    const phrases = preview || phase !== 'researching'
      ? ['Reading the context', 'Connecting the details', 'Shaping the explanation', 'Writing the answer']
      : ['Searching your sources', 'Reading the references', 'Comparing the details', 'Shaping the answer'];
    return `<div class="chat-loader cl-reason" data-cl-kind="04" aria-hidden="true"><div class="cl-reason-kicker"><span class="cl-reason-dot"></span>Reasoning</div>${chat_loader_phrases(phrases)}</div>`;
  }
  if (id === '05') {
    const word = preview || phase !== 'researching' ? 'Generating' : 'Researching';
    return `<div class="chat-loader cl-glow" data-cl-kind="05" aria-hidden="true"><i class="cl-glow-orb" style="--cl-glow-travel:${word.length * 11}px"></i><span class="cl-glow-word">${chat_loader_letters(word)}</span></div>`;
  }
  if (id === '06') {
    const verb = preview || phase !== 'researching' ? 'Churning' : 'Searching';
    return `<div class="chat-loader cl-aprog" data-cl-kind="06" aria-hidden="true"><span class="cl-aprog-glyph"><i></i><i></i><i></i><i></i></span><span class="cl-aprog-verb">${verb}</span><span class="cl-aprog-timer" data-cl-timer>0:00</span></div>`;
  }
  if (id === '09') {
    const names = preview
      ? chat_loader_samples['09'].split('|')
      : phase === 'researching'
        ? ['Searching workspace', 'Reading your files', 'Comparing 3 sources']
        : ['Thinking through it', 'Shaping the explanation', 'Writing the answer'];
    return `<div class="chat-loader cl-toolcall" data-cl-kind="09" data-cl-phase="${phase === 'researching' ? 'researching' : 'generating'}" data-cl-tools="${esc(names.join('|'))}" aria-hidden="true">
      <div class="cl-tool-main">
        <span class="cl-tool-ico"><svg width="12" height="12" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"><circle cx="7" cy="7" r="4.5"/><path d="m10.5 10.5 3 3"/></svg></span>
        <span class="cl-tool-name"><span data-cl-tool-text>${esc(names[0])}</span></span>
        <span class="cl-tool-elapsed" data-cl-timer>0:00</span>
      </div>
      <span class="cl-tool-sweep"><i></i></span>
    </div>`;
  }
  if (id === '23') {
    const label = preview ? chat_loader_samples['23'] : plain;
    return `<div class="chat-loader cl-griddemo" data-cl-kind="23" aria-hidden="true"><canvas class="cl-gridscan" data-cl-gridscan></canvas><div class="cl-gridword">${mark(18)}<span>${esc(label)}</span></div></div>`;
  }
  if (id === '24') {
    const label = preview ? chat_loader_samples['24'] : plain;
    return `<div class="chat-loader cl-shimmerbtn" data-cl-kind="24" aria-hidden="true"><span class="cl-shimmerbtn-core"><span class="cl-shimmerbtn-dot"></span>${esc(label)}</span></div>`;
  }
  return chat_loader_markup(default_chat_loader, phase, options);
}
const chat_loader_motion = typeof window.matchMedia === 'function' ? window.matchMedia('(prefers-reduced-motion: reduce)') : null;
const chat_loader_still = () => !!(chat_loader_motion && chat_loader_motion.matches);
const chat_loader_visible = node => !!(node && node.isConnected && node.getClientRects().length);
const chat_loader_interval = (loader, ms, callback) => {
  const timer = window.setInterval(() => {
    if (!chat_loader_visible(loader)) { window.clearInterval(timer); return; }
    if (chat_loader_still()) return;
    callback();
  }, ms);
};
function init_chat_grid_scan(canvas) {
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  let width = 0;
  let height = 0;
  let phase = chat_loader_still() ? 0.44 : 0;
  let drawn = -1;
  let last = 0;
  let observer = null;
  const draw = () => {
    if (!width || !height) return;
    ctx.clearRect(0, 0, width, height);
    const cell = 12;
    const gap = 3;
    const step = cell + gap;
    const cols = Math.max(1, Math.floor((width + gap) / step));
    const rows = Math.max(1, Math.floor((height + gap) / step));
    const originX = (width - (cols * step - gap)) / 2;
    const originY = (height - (rows * step - gap)) / 2;
    const span = (cols - 1) + (rows - 1) * 0.72;
    const band = phase * (span + 5) - 2.5;
    for (let row = 0; row < rows; row++) {
      for (let col = 0; col < cols; col++) {
        const diag = col + row * 0.72;
        const k = Math.max(0, Math.min(1, 1 - Math.abs(diag - band) / 2.5));
        const alpha = k > 0.02 ? 0.05 + 0.86 * Math.pow(k, 1.9) : 0.035;
        if (k > 0.62) {
          ctx.shadowBlur = 9 * k;
          ctx.shadowColor = `rgba(169,194,255,${(0.5 * k).toFixed(2)})`;
        } else {
          ctx.shadowBlur = 0;
        }
        const red = Math.round(255 - 72 * k);
        const green = Math.round(255 - 54 * k);
        ctx.fillStyle = `rgba(${red},${green},255,${alpha.toFixed(3)})`;
        const x = originX + col * step;
        const y = originY + row * step;
        if (ctx.roundRect) {
          ctx.beginPath();
          ctx.roundRect(x, y, cell, cell, 2);
          ctx.fill();
        } else {
          ctx.fillRect(x, y, cell, cell);
        }
      }
    }
    ctx.shadowBlur = 0;
    drawn = phase;
  };
  const resize = () => {
    const rect = canvas.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    width = Math.round(rect.width);
    height = Math.round(rect.height);
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    canvas.width = Math.max(1, Math.round(width * dpr));
    canvas.height = Math.max(1, Math.round(height * dpr));
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    drawn = -1;
    draw();
  };
  const stop = () => {
    if (observer) observer.disconnect();
    window.removeEventListener('resize', resize);
  };
  const loop = now => {
    if (!chat_loader_visible(canvas)) { stop(); return; }
    if (!last) last = now;
    const dt = Math.min(64, Math.max(0, now - last));
    last = now;
    if (!chat_loader_still()) phase = (phase + dt / 4400) % 1;
    if (drawn !== phase) draw();
    window.requestAnimationFrame(loop);
  };
  if (typeof ResizeObserver === 'function') {
    observer = new ResizeObserver(resize);
    observer.observe(canvas);
  }
  window.addEventListener('resize', resize);
  resize();
  window.requestAnimationFrame(loop);
}
const mounted_chat_loaders = new WeakSet();
function mount_chat_loaders(root = document) {
  if (!root || typeof root.querySelectorAll !== 'function') return;
  for (const loader of root.querySelectorAll('.chat-loader[data-cl-kind]')) {
    if (mounted_chat_loaders.has(loader)) continue;
    mounted_chat_loaders.add(loader);
    const kind = loader.dataset.clKind;
    if (kind === '03') {
      const items = Array.from(loader.querySelectorAll('.cl-wave-item'));
      if (items.length < 2) continue;
      let index = 0;
      chat_loader_interval(loader, 1600, () => {
        items[index]?.classList.remove('is-active');
        index = (index + 1) % items.length;
        items[index]?.classList.add('is-active');
      });
    } else if (kind === '04') {
      const items = Array.from(loader.querySelectorAll('.cl-reason-phrase'));
      if (items.length < 2) continue;
      let index = 0;
      let out_timer = 0;
      chat_loader_interval(loader, 1700, () => {
        const previous = items[index];
        previous.classList.remove('is-active');
        previous.classList.add('is-out');
        index = (index + 1) % items.length;
        const current = items[index];
        current.classList.remove('is-out');
        current.classList.add('is-active');
        window.clearTimeout(out_timer);
        out_timer = window.setTimeout(() => previous.classList.remove('is-out'), 430);
      });
    } else if (kind === '09') {
      const text_el = loader.querySelector('[data-cl-tool-text]');
      const names = String(loader.dataset.clTools || '').split('|').map(name => name.trim()).filter(Boolean);
      if (text_el && names.length > 1) {
        let index = 0;
        let swap_timer = 0;
        chat_loader_interval(loader, 1700, () => {
          text_el.classList.add('is-swap');
          window.clearTimeout(swap_timer);
          swap_timer = window.setTimeout(() => {
            if (!chat_loader_visible(loader)) return;
            index = (index + 1) % names.length;
            text_el.textContent = names[index];
            text_el.classList.remove('is-swap');
          }, 220);
        });
      }
    } else if (kind === '23') {
      const canvas = loader.querySelector('canvas[data-cl-gridscan]');
      if (canvas) init_chat_grid_scan(canvas);
    }
    if (kind === '06' || kind === '09') {
      const timer_els = Array.from(loader.querySelectorAll('[data-cl-timer]'));
      if (!timer_els.length) continue;
      const started_at = performance.now();
      const paint = () => {
        const total = Math.max(0, Math.floor((performance.now() - started_at) / 1000));
        const text = `${Math.floor(total / 60)}:${String(total % 60).padStart(2, '0')}`;
        for (const el of timer_els) if (el.textContent !== text) el.textContent = text;
      };
      paint();
      chat_loader_interval(loader, 250, paint);
    }
  }
}
messageView = (message, index) => {
  if (message.who === 'user') return `<div class="message user"><div class="user-text">${esc(message.text)}</div></div>`;
  if (message.who === 'status') {
    const phase = message.phase === 'researching' ? 'researching' : message.phase === 'generating' ? 'generating' : /research|search/i.test(message.text) ? 'researching' : 'generating';
    const text = String(message.text || '').trim() || (phase === 'researching' ? 'Searching the web…' : 'Generating answer…');
    return `<div class="message assistant status-message" data-phase="${phase}" data-chat-loader="${chat_loader_active_id()}" role="status" aria-live="polite" aria-atomic="true"><span class="chat-loader-sr">${esc(text)}</span>${chat_loader_markup(chat_loader_active_id(), phase, { text })}</div>`;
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
    if (sources.length) lines.push(`Sources consulted\n${sources.map((item, index) => {
      let domain = text(item.domain);
      if (!domain) { try { domain = new URL(item.url).hostname; } catch { domain = ''; } }
      const detail = text(item.snippet) || text(item.excerpt);
      const meta = [text(item.id), domain].filter(Boolean).join(' · ');
      return `[${index + 1}] ${text(item.title) || item.url}${meta ? ` — ${meta}` : ''}\n${item.url}${detail ? `\n${detail}` : ''}`;
    }).join('\n')}`);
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
  let answered = false, failed = false, error_received = false, tokens_started = false;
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
          const had_draft = clear_draft();
          tokens_started = false;
          let changed = had_draft;
          if (!answered && !error_received && !session.messages.some(message => message.who === 'error') && !session.messages.some(message => message.who === 'status')) {
            session.messages.push({ who: 'status', text: 'Generating answer…', phase: 'generating' });
            changed = true;
          }
          if (changed && state.active === session.id && state.route === 'learn') render({ keep: true });
          return;
        }
        if (typeof item.text !== 'string' || !item.text || answered || error_received) return;
        const had_status = session.messages.some(message => message.who === 'status');
        if (had_status) session.messages = session.messages.filter(message => message.who !== 'status');
        let draft = session.messages.find(message => message.streaming);
        const created = !draft;
        if (!draft) { draft = { who: 'assistant', text: '', streaming: true }; session.messages.push(draft); }
        draft.text += item.text;
        tokens_started = true;
        if (state.active === session.id && state.route === 'learn') {
          if (created || had_status) render({ keep: true });
          else schedule_stream_paint(session);
        }
        return;
      }
      if (item.type === 'phase' && typeof item.value === 'string') {
        const label = item.value === 'researching' ? 'Searching the web…' : item.value === 'generating' ? 'Generating answer…' : item.value === 'upload_start' ? 'Reading your files…' : '';
        const phase = item.value === 'researching' ? 'researching' : item.value === 'generating' || item.value === 'upload_start' ? 'generating' : '';
        if (label && !tokens_started) {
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

// Empty, loading and moved states shared by quiz, flashcards, mind map and learning
const practice_empty = (mark, title, copy, extra = '') => `<div class="practice-empty">${icon(mark, 22)}<div><strong>${esc(title)}</strong><p>${esc(copy)}</p></div>${extra}</div>`;
const practice_loading = (label, rows = 3) => `<div class="practice-loading"><p role="status">${esc(label)}</p>${'<i aria-hidden="true"></i>'.repeat(rows)}</div>`;
const practice_seen = {};
const practice_moved = (key, value) => {
  const moved = key in practice_seen && practice_seen[key] !== value;
  practice_seen[key] = value;
  return moved ? 'is-next' : '';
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
  const card = card_rows[state.card];
  const due = card_rows.filter(item => typeof item.due !== 'number' || item.due <= Date.now()).length;
  const generator = `<form id="liveCardGenerateForm" class="inline-form card-generator"><input name="topic" aria-label="Flashcard topic" placeholder="Topic or question to turn into flashcards" maxlength="4000" value="${esc(card_topic)}" required ${card_generating ? 'disabled' : ''}><button class="action primary" type="submit" ${card_generating ? 'disabled' : ''}>${card_generating ? 'Generating…' : 'Generate 10+ cards'}</button></form>${card_generation_error ? `<p role="alert">${esc(card_generation_error)}</p>` : card_notice ? `<p class="study-notice" role="status">${esc(card_notice)}</p>` : ''}`;
  const done = deck.length > 0 && deck.every((_, i) => Object.hasOwn(state.ratings, i));
  const tally = ['Again', 'Hard', 'Good', 'Easy'].map(label => [label, deck.filter((_, i) => state.ratings[i] === label).length]);
  const progress = `<div class="quiz-counters"><span>${deck.filter((_, i) => Object.hasOwn(state.ratings, i)).length} of ${deck.length} reviewed</span><span>${due} due today</span></div>${ledProgress(deck.length, deck.map((_, i) => Object.hasOwn(state.ratings, i)), 'Cards reviewed')}`;
  const summary = `<section class="deck-done"><div><h2>Deck reviewed</h2><p>${due ? `${due} card${due === 1 ? ' is' : 's are'} still due today.` : 'Nothing else is due today.'}</p></div><dl class="deck-tally">${tally.map(([label, count]) => `<div data-tone="${label}"><dt>${label}</dt><dd>${count}</dd></div>`).join('')}</dl><button class="action primary" type="button" data-deck-again>${icon('card', 17)}<span>Go through again</span></button></section>`;
  const review = cards_loading ? practice_loading('Loading flashcards…', 1) : done ? progress + summary : card ? `${progress}<button class="recall-card texture-surface ${state.revealed ? 'revealed' : ''} ${practice_moved('card', state.card)}" data-action="flip" aria-label="${state.revealed ? 'Show question' : 'Reveal answer'}"><span class="recall-top"><span class="card-index">${state.revealed ? 'Answer' : 'Question'}</span><span class="card-place">${esc(card.tag)} · ${state.card + 1} of ${deck.length}</span></span><strong>${esc(state.revealed ? card.answer : card.question)}</strong><small>${state.revealed ? 'How well did you know it?' : 'Think of the answer, then turn the card'}</small></button><div class="recall-controls">${state.revealed ? `<div class="rating-set" role="group" aria-label="Rate your recall">${['Again', 'Hard', 'Good', 'Easy'].map((label, i) => `<button data-rate="${label}"><span>${label}</span><kbd aria-hidden="true">${i + 1}</kbd></button>`).join('')}</div>` : `<button class="action primary recall-reveal" type="button" data-card-show><span>Show answer</span><kbd aria-hidden="true">Space</kbd></button>`}</div><div class="recall-schedule"><span>${esc(card_due_label(card))}</span>${Number.isFinite(card.reps) && card.reps > 0 ? `<span>Reviewed ${esc(card.reps)} time${card.reps === 1 ? '' : 's'}</span>` : ''}</div><div class="bottom-actions">${button('Previous', 'card-prev', 'left', 'secondary')}${button('Delete card', 'delete-live-card', 'trash', 'secondary')}${button('Next', 'card-next', 'right', 'primary')}</div>` : card_error ? '' : practice_empty('card', 'No flashcards yet', 'Generate a deck from a topic above, or write your first card below.');
  const tools = `<details class="card-tools"><summary>Import or export deck</summary><form id="liveCardImportForm" class="live-card-form"><label>Paste cards (CSV, TSV or JSON)<textarea class="editor" name="cards" maxlength="200000" placeholder="Question, Answer, Tag&#10;Why is the sky blue?, Rayleigh scattering, Physics">${esc(card_import_draft)}</textarea></label><div class="bottom-actions"><button class="action secondary" type="submit" ${cards_loading ? 'disabled' : ''}>Import cards</button><button class="action secondary" type="button" data-card-export ${card_rows.length ? '' : 'disabled'}>Export CSV</button></div><small>Each row needs a question and answer; tag defaults to Imported. Up to 500 cards per import.</small></form></details>`;
  return page(back() + `<div class="practice-shell practice-cards">${head('Flashcards', 'Active recall')}${generator}${card_error ? `<p role="alert">${esc(card_error)}</p>${button('Try again', 'reload-live-cards', '', 'secondary')}` : ''}${review}<div class="section-title">Add a card</div><form id="liveCardForm" class="live-card-form"><label>Question<textarea class="editor" name="question" maxlength="10000" required>${esc(card_draft.question)}</textarea></label><label>Answer<textarea class="editor" name="answer" maxlength="10000" required>${esc(card_draft.answer)}</textarea></label><label>Tag<input name="tag" maxlength="200" value="${esc(card_draft.tag)}" required></label><button class="action primary" type="submit" ${cards_loading ? 'disabled' : ''}>Save card</button></form>${tools}</div>`);
};
views.cards = cards;
document.addEventListener('click', event => {
  if (state.route !== 'cards') return;
  if (event.target.closest?.('[data-card-show]')) { document.querySelector('#main .recall-card')?.click(); return; }
  if (event.target.closest?.('[data-deck-again]')) { state.ratings = {}; state.card = 0; state.revealed = false; save(); render(); }
});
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
const studio_groups = [
  ['create', 'Create', 'notes report video mindmap'],
  ['study', 'Study & review', 'companion transcript learning'],
  ['practice', 'Practise & listen', 'exam podcast debate'],
  ['organise', 'Plan & configure', 'planner models']
];
let studio_query = '', studio_category = 'all';
const studio_tool_group = route => studio_groups.find(([, , routes]) => routes.split(' ').includes(route))?.[0] || 'organise';
const studio_tool_matches = () => {
  const query = studio_query.trim().toLowerCase();
  return tools.filter(([route, label, , desc]) => (studio_category === 'all' || studio_tool_group(route) === studio_category) && (!query || `${label} ${desc} ${route}`.toLowerCase().includes(query)));
};
const filter_studio_tools = () => {
  const query = studio_query.trim().toLowerCase();
  let visible = 0;
  for (const card of document.querySelectorAll('[data-studio-tool]')) {
    const match = (studio_category === 'all' || card.dataset.studioGroup === studio_category) && (!query || card.dataset.studioSearch.includes(query));
    card.hidden = !match;
    if (match) visible++;
  }
  for (const section of document.querySelectorAll('[data-studio-section]')) {
    const count = section.querySelectorAll('[data-studio-tool]:not([hidden])').length;
    section.hidden = !count;
    section.querySelector('[data-studio-count]').textContent = `${count} tool${count === 1 ? '' : 's'}`;
  }
  const count = document.getElementById('studioToolCount'), empty = document.getElementById('studioToolEmpty');
  if (count) count.textContent = `${visible} of ${tools.length} tools`;
  if (empty) { empty.hidden = visible > 0; empty.textContent = `No studio tools match “${studio_query.trim()}”.`; }
};
views.practice = () => {
  const reviewed = deck.map((_, i) => Object.hasOwn(state.ratings, i));
  const checked = quiz_items.map((_, i) => !!quiz_checked[i]);
  const visible = studio_tool_matches(), visible_routes = new Set(visible.map(([route]) => route));
  const group_markup = studio_groups.map(([id, label]) => {
    const list = tools.filter(([route]) => studio_tool_group(route) === id);
    const count = list.filter(([route]) => visible_routes.has(route)).length;
    return `<section class="studio-group" data-studio-section ${count ? '' : 'hidden'}><div class="studio-group-head"><h2>${esc(label)}</h2><span data-studio-count>${count} tool${count === 1 ? '' : 's'}</span></div><div class="tools-list">${list.map(([route, label, k, desc]) => `<button class="tool-link" data-route="${route}" data-studio-tool data-studio-group="${id}" data-studio-search="${esc(`${label} ${desc} ${route}`.toLowerCase())}" ${visible_routes.has(route) ? '' : 'hidden'}><span class="studio-tool-icon" aria-hidden="true">${icon(k, 20)}</span><span><strong>${esc(label)}</strong><small>${esc(desc)}</small></span>${icon('chevron', 15)}</button>`).join('')}</div></section>`;
  }).join('');
  return page(head(prefs.layout === 'workspace' ? 'Studio' : 'Practice', 'Everything you need to create, practise and organise your learning') + `<div class="practice-lead study-practice"><button class="practice-tile texture-surface" data-route="cards"><div class="practice-widget-body"><div class="tile-top">${icon('card', 23)}<span>Flashcards</span></div><div class="tile-bottom"><span class="study-readout">${reviewed.filter(Boolean).length}/${deck.length}</span><p>Cards reviewed</p></div>${ledProgress(deck.length, reviewed, 'Cards reviewed')}</div><span class="widget-arrow">${icon('right', 23)}</span></button><button class="practice-tile secondary texture-surface" data-route="quiz"><div class="practice-widget-body"><div class="tile-top">${icon('quiz', 23)}<span>Practice quiz</span></div><div class="tile-bottom"><span class="study-readout">${checked.filter(Boolean).length}/${quiz_items.length}</span><p>Questions checked</p></div>${ledProgress(quiz_items.length, checked, 'Questions checked')}</div><span class="widget-arrow">${icon('right', 23)}</span></button></div><div class="studio-toolbar"><div><div class="section-title" style="margin-bottom:4px">Studio toolkit</div><p class="studio-toolbar-count" id="studioToolCount">${visible.length} of ${tools.length} tools</p></div><label class="studio-search"><span class="sr-only">Search studio tools</span>${icon('search', 18)}<input id="studioToolSearch" type="search" placeholder="Search tools…" autocomplete="off" value="${esc(studio_query)}"></label></div><div class="studio-filters" role="group" aria-label="Filter studio tools by category">${[['all', 'All tools'], ...studio_groups.map(([id, label]) => [id, label])].map(([id, label]) => `<button class="studio-filter ${studio_category === id ? 'active' : ''}" type="button" data-studio-category="${id}" aria-pressed="${studio_category === id}">${esc(label)}</button>`).join('')}</div><div id="studioGroups">${group_markup}</div><p class="studio-empty" id="studioToolEmpty" ${visible.length ? 'hidden' : ''}>No studio tools match your search.</p>`);
};
document.addEventListener('input', event => {
  if (event.target?.id !== 'studioToolSearch') return;
  studio_query = String(event.target.value || '');
  filter_studio_tools();
});
document.addEventListener('click', event => {
  const button = event.target?.closest?.('[data-studio-category]');
  if (state.route !== 'practice' || !button?.dataset?.studioCategory) return;
  studio_category = button.dataset.studioCategory;
  for (const filter of document.querySelectorAll('[data-studio-category]')) {
    const active = filter.dataset.studioCategory === studio_category;
    filter.classList.toggle('active', active);
    filter.setAttribute('aria-pressed', String(active));
  }
  filter_studio_tools();
});
views.quiz = () => {
  const q = state.quiz, item = quiz_items[q.index];
  const form = `<form id="liveQuizForm" class="inline-form card-generator"><input name="topic" aria-label="Quiz topic" placeholder="What would you like to practise?" maxlength="4000" value="${esc(quiz_topic)}" required ${quiz_busy ? 'disabled' : ''}><button class="action primary" type="submit" ${quiz_busy ? 'disabled' : ''}>${quiz_busy ? 'Generating…' : 'Generate quiz'}</button></form>`;
  const problem = quiz_error ? `<p role="alert">${esc(quiz_error)}</p>` : '';
  if (!item) return page(back() + `<div class="practice-shell practice-quiz">${head('Practice quiz', 'Check your understanding')}${form}${problem}${quiz_busy ? practice_loading('Creating questions…', 5) : practice_empty('quiz', 'No quiz yet', 'Name a topic above. You get multiple-choice questions with a hint and an explanation for each.')}</div>`);
  const right = i => !!quiz_checked[i] && q.answers[i] === quiz_items[i].correct - 1;
  const score = quiz_items.filter((_, i) => right(i)).length, pct = Math.round(score / quiz_items.length * 100);
  if (q.finished) return page(back() + `<div class="practice-shell practice-quiz">${head('Session complete', quiz_topic)}${form}${problem}<div class="result-panel ${practice_moved('quiz', 'done')}"><div class="result-ring" style="--score:${pct}" role="img" aria-label="${pct}% correct"><span aria-hidden="true">${pct}%</span></div><div class="result-copy"><div class="result-number">${score}<span>/${quiz_items.length}</span></div><p>Correct answers</p></div><button class="action secondary" type="button" data-quiz-again>${icon('quiz', 17)}<span>Try again</span></button></div><h2 class="section-title">Review your answers</h2><div class="list quiz-review">${quiz_items.map((item, i) => `<div class="row ${right(i) ? 'is-right' : 'is-wrong'}"><span class="quiz-mark">${icon(right(i) ? 'check' : 'close', 15)}</span><span class="grow"><h3>${esc(item.question)}</h3><p class="quiz-answer">${right(i) ? '' : `You chose: ${esc(quiz_checked[i] ? item.options[q.answers[i]] : 'No answer')}<br>`}Answer: ${esc(item.options[item.correct - 1])}</p><p>${esc(item.explanation)}</p></span></div>`).join('')}</div></div>`);
  const moved = practice_moved('quiz', q.index), correct = right(q.index);
  return page(back() + `<div class="practice-shell practice-quiz">${head('Practice quiz', quiz_topic)}${form}${problem}<div class="quiz-counters"><span>Question ${q.index + 1} of ${quiz_items.length}</span><span>${Object.keys(quiz_checked).length} checked</span></div>${ledProgress(quiz_items.length, quiz_items.map((_, i) => !!quiz_checked[i]), 'Questions checked')}<div class="quiz-prompt texture-surface ${moved}"><h2 class="quiz-question">${esc(item.question)}</h2></div><div class="option-list ${moved}">${item.options.map((option, i) => { const mark = !q.checked ? '' : i === item.correct - 1 ? 'correct' : q.answers[q.index] === i ? 'wrong' : ''; return `<button class="option ${q.answers[q.index] === i ? 'selected' : ''} ${mark}" data-pick="${i}" aria-pressed="${q.answers[q.index] === i}" ${q.checked ? 'disabled' : ''}><span class="letter">${mark ? icon(mark === 'correct' ? 'check' : 'close', 15) : String.fromCharCode(65 + i)}</span>${esc(option)}${mark ? `<span class="sr-only">${mark === 'correct' ? 'Correct answer' : 'Your answer, incorrect'}</span>` : ''}</button>`; }).join('')}</div>${q.checked ? `<div class="feedback ${correct ? 'is-right' : 'is-wrong'}" role="status"><b>${correct ? 'Correct' : 'Not quite'}</b>${esc(item.explanation)}</div>` : q.hint ? `<div class="feedback" role="status"><b>Hint</b>${esc(item.hint)}</div>` : ''}<div class="bottom-actions">${button('Previous', 'quiz-prev', 'left', 'secondary', q.index === 0 ? 'disabled' : '')}${q.checked ? '' : button(q.hint ? 'Hide hint' : 'Hint', 'quiz-hint', 'info', 'secondary')}${q.checked ? button(q.index === quiz_items.length - 1 ? 'See results' : 'Next question', 'quiz-next', 'right', 'primary') : button('Check answer', 'quiz-check', 'check', 'primary', q.answers[q.index] === undefined ? 'disabled' : '')}</div></div>`);
};
document.addEventListener('click', event => {
  if (state.route !== 'quiz' || !event.target.closest?.('[data-quiz-again]')) return;
  state.quiz = { index: 0, answers: {}, checked: false, finished: false, hint: false };
  quiz_checked = {}; studio_quiz_recorded = '';
  render({ resetScroll: true });
});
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
let source_filter = 'all', source_query = '', source_sort = 'newest', source_task_filter = 'all', source_group_by = 'none';
let source_storage = null, source_reader = null;
const source_previews = new Map(), source_selected = new Set();
const read_source_storage = value => {
  const used = Number(value?.used), limit = Number(value?.limit);
  return Number.isFinite(used) && used >= 0 && Number.isFinite(limit) && limit > 0 ? { used, limit } : null;
};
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
    state.sources = server_tasks.flatMap(task => (Array.isArray(task.files) ? task.files : []).map(file => ({
      id: file.id, task_id: task.id, task: task.title, name: file.originalName, mime: file.mimeType,
      bytes: file.size, size: `${Math.max(1, Math.ceil(file.size / 1024))} KB · ${task.title}`,
      uploadedAt: typeof file.uploadedAt === 'string' ? file.uploadedAt : '',
      task_status: typeof task.status === 'string' ? task.status : '',
      task_due: typeof task.dueAt === 'string' ? task.dueAt : '',
      task_est: Number.isFinite(Number(task.estMins)) ? Number(task.estMins) : 0,
      task_course: typeof task.course === 'string' ? task.course : ''
    })));
    source_storage = read_source_storage(data.storage);
    const known_ids = new Set(state.sources.map(source => source.id));
    for (const id of [...source_selected]) if (!known_ids.has(id)) source_selected.delete(id);
    for (const id of [...source_previews.keys()]) if (!known_ids.has(id)) source_previews.delete(id);
    if (!server_tasks.some(task => task.id === source_task)) source_task = '';
    if (source_task_filter !== 'all' && !server_tasks.some(task => task.id === source_task_filter)) source_task_filter = 'all';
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
  finally {
    tasks_busy = false;
    if (state.dialog === 'source') draw_source_dialog();
    if (['planner', 'library', 'notes', 'companion'].includes(state.route)) render({ keep: true }); else renderNav();
  }
};
const prior_go = go;
go = (route, options = {}) => {
  prior_go(route, options);
  if (['planner', 'library'].includes(route) && !tasks_loaded && !tasks_busy) {
    tasks_busy = true;
    void load_tasks().catch(() => { tasks_error = 'Could not load tasks and sources.'; }).finally(() => { tasks_busy = false; if (['planner', 'library', 'notes', 'companion'].includes(state.route)) render({ keep: true }); });
  }
};

const planner_clock = date => date.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
const planner_day = date => {
  const now = new Date(), days = Math.round((Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()) - Date.UTC(now.getFullYear(), now.getMonth(), now.getDate())) / 86400000);
  if (days === 0) return 'Today';
  if (days === 1) return 'Tomorrow';
  if (days === -1) return 'Yesterday';
  return date.toLocaleDateString([], { weekday: 'short', day: 'numeric', month: 'short', ...(date.getFullYear() === now.getFullYear() ? {} : { year: 'numeric' }) });
};
const planner_length = minutes => {
  const total = Number(minutes) || 0, hours = Math.floor(total / 60), rest = total % 60;
  return [hours ? `${hours} h` : '', rest || !hours ? `${rest} min` : ''].filter(Boolean).join(' ');
};
const planner_slot = (task, slot) => {
  const start = new Date(slot.start), end = new Date(slot.end);
  return `<span class="live-slot ${slot.done ? 'is-done' : ''}"><label><input type="checkbox" data-live-slot-task="${esc(task.id)}" data-live-slot="${esc(slot.id)}" ${slot.done ? 'checked' : ''} ${tasks_busy ? 'disabled' : ''}><span><b>${esc(planner_day(start))}</b> ${esc(planner_clock(start))} – ${esc(planner_clock(end))}</span></label><button class="live-slot-skip" data-live-slot-skip="${esc(slot.id)}" data-live-task="${esc(task.id)}" ${tasks_busy || slot.done ? 'disabled' : ''}>Skip and reschedule</button></span>`;
};
const planner_row = task => {
  const due = new Date(task.dueAt), done = task.status === 'done', late = !done && due.getTime() < Date.now(), slots = Array.isArray(task.plan?.slots) ? task.plan.slots : [];
  const tool = (key, name, title, glyph, off = false) => `<button class="icon-button" data-live-task-${key}="${esc(task.id)}" aria-label="${name} ${esc(task.title)}" title="${title}" ${tasks_busy || off ? 'disabled' : ''}>${icon(glyph, 16)}</button>`;
  return `<div class="task live-task ${done ? 'done' : ''}"><button class="check" role="checkbox" aria-checked="${done}" aria-label="${esc(task.title)}" data-live-task-check="${esc(task.id)}" ${tasks_busy ? 'disabled' : ''}>${icon('check', 15)}</button><span class="task-text"><span class="live-task-title">${esc(task.title)}</span><small class="live-task-meta"><span class="live-task-due ${late ? 'is-late' : ''}">${late ? 'Overdue' : 'Due'} · ${esc(planner_day(due))}, ${esc(planner_clock(due))}</span><span>${esc(planner_length(task.estMins))}</span></small>${slots.length ? `<span class="live-slots">${slots.map(slot => planner_slot(task, slot)).join('')}</span>` : ''}${task.plan?.unscheduledMins ? `<small class="live-task-meta">${esc(planner_length(task.plan.unscheduledMins))} still to schedule</small>` : ''}</span><span class="live-task-tools">${tool('materials', 'Create study materials for', 'Create study materials', 'notes')}${tool('study', 'Study', 'Study session', 'play')}${tool('edit', 'Edit', 'Edit task', 'edit')}${tool('plan', 'Plan', 'Plan task', 'clock', done)}${tool('delete', 'Remove', 'Remove assignment', 'trash')}</span></div>`;
};
views.planner = () => {
  const complete = server_tasks.filter(task => task.status === 'done').length;
  const loading = `<div class="planner-loading" role="status"><span class="sr-only">Loading tasks…</span>${'<i aria-hidden="true"></i>'.repeat(3)}</div>`;
  const empty = '<div class="planner-empty"><h2>Nothing due yet</h2><p>Add an assignment with its due date, then let PageLM plan study time around it.</p></div>';
  return page(back() + head('Homework planner', server_tasks.length ? `${complete} of ${server_tasks.length} completed` : 'Deadlines and study time in one place', button('Plan the week', 'live-weekly', 'clock', 'secondary', tasks_busy || !server_tasks.length ? 'disabled' : '')) + `${tasks_error ? `<p role="alert">${esc(tasks_error)}</p>` : ''}<form id="taskForm" class="live-task-form"><label>Assignment<input id="taskText" name="title" maxlength="500" value="${esc(task_draft.title)}" placeholder="e.g. Biology lab write-up" required></label><label>Due date<input name="due" type="datetime-local" value="${esc(task_draft.due)}" required></label><label>Minutes needed<input name="minutes" type="number" min="1" max="100000" value="${esc(task_draft.minutes)}" required></label><button class="action primary" type="submit" ${tasks_busy ? 'disabled' : ''}>${icon('plus', 18)} Add</button></form><div class="list">${tasks_busy && !tasks_loaded ? loading : server_tasks.map(planner_row).join('') || (tasks_error ? '' : empty)}</div>`);
};
const before_planner_render = render;
render = (options = {}) => {
  before_planner_render(options);
  if (state.route === 'library') {
    const search = $('librarySearch');
    if (search) search.oninput = event => {
      source_query = event.target.value;
      const list = $('libraryList');
      if (list) list.innerHTML = libraryList(source_query);
      const summary = $('sourceSummary');
      if (summary) summary.innerHTML = source_summary();
    };
    const drop = $('libraryDrop');
    if (drop) bindDrop(drop, 'source');
  }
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
const source_used_label = bytes => {
  const value = Number(bytes);
  if (!Number.isFinite(value) || value <= 0) return '0 KB';
  return value >= 1048576 ? `${(value / 1048576).toFixed(1)} MB` : `${Math.max(1, Math.ceil(value / 1024))} KB`;
};
const source_date_label = value => {
  if (!value) return '';
  const date = new Date(value);
  return Number.isFinite(date.getTime()) ? date.toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' }) : '';
};
const source_datetime_label = value => {
  if (!value) return '';
  const date = new Date(value);
  return Number.isFinite(date.getTime()) ? date.toLocaleString(undefined, { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }) : '';
};
const source_status_labels = { todo: 'To do', doing: 'In progress', done: 'Done', blocked: 'Blocked' };
const source_status = source => Object.hasOwn(source_status_labels, source.task_status) ? source.task_status : '';
const source_path = source => source?.task_id ? `/tasks/${encodeURIComponent(source.task_id)}/files/${encodeURIComponent(source.id)}` : '';
const source_reading_label = words => {
  const count = Number(words);
  if (!Number.isFinite(count) || count <= 0) return 'No words detected';
  return `About ${Math.max(1, Math.round(count / 200))} min read`;
};
const source_filter_labels = { all: 'All', pdf: 'PDFs', notes: 'Notes & docs', other: 'Other' };
const source_has_filters = () => source_filter !== 'all' || Boolean(source_query.trim()) || source_task_filter !== 'all';
const source_visible = () => {
  const query = source_query.trim().toLowerCase();
  const rows = state.sources.filter(source => {
    const group_ok = source_filter === 'all' || source_group(source) === source_filter;
    const task_ok = source_task_filter === 'all' || source.task_id === source_task_filter;
    const text_ok = `${source.name} ${source.task || ''} ${source.task_course || ''}`.toLowerCase().includes(query);
    return group_ok && task_ok && text_ok;
  });
  const time = source => {
    const value = Date.parse(source.uploadedAt || '');
    return Number.isFinite(value) ? value : 0;
  };
  return rows.slice().sort((a, b) => {
    if (source_sort === 'oldest') return time(a) - time(b) || a.name.localeCompare(b.name);
    if (source_sort === 'name') return a.name.localeCompare(b.name, undefined, { sensitivity: 'base' });
    if (source_sort === 'size') return (Number(b.bytes) || 0) - (Number(a.bytes) || 0) || a.name.localeCompare(b.name);
    return time(b) - time(a) || a.name.localeCompare(b.name);
  });
};
const source_summary = () => {
  const visible = source_visible().length, total = state.sources.length;
  const chips = [];
  if (source_query.trim()) chips.push(`Search: ${source_query.trim()}`);
  if (source_filter !== 'all') chips.push(`Type: ${source_filter_labels[source_filter] || source_filter}`);
  if (source_task_filter !== 'all') {
    const task = server_tasks.find(item => item.id === source_task_filter);
    chips.push(`Task: ${task?.title || 'Selected task'}`);
  }
  const has_filters = source_has_filters();
  return `<div class="source-summary-row"><span class="source-count">${visible} of ${total} material${total === 1 ? '' : 's'} shown</span>${chips.length ? `<span class="source-chips">${chips.map(chip => `<span class="source-chip">${esc(chip)}</span>`).join('')}</span>` : ''}${has_filters ? `<button class="source-clear" type="button" data-source-clear-filters>Clear filters</button>` : ''}</div>`;
};
const source_storage_state = () => {
  const local = state.sources.reduce((sum, source) => sum + Math.max(0, Number(source.bytes) || 0), 0);
  if (!source_storage) return { used: local, limit: 0, reported: false, percent: 0, remaining: 0 };
  const used = Math.max(0, source_storage.used), limit = source_storage.limit;
  return { used, limit, reported: true, percent: Math.max(0, Math.min(100, used / limit * 100)), remaining: Math.max(0, limit - used) };
};
const source_task_line = source => {
  const bits = [];
  if (source.task) bits.push(`<span class="source-task-name">${esc(source.task)}</span>`);
  const status = source_status(source), status_label = status ? source_status_labels[status] : '';
  if (status_label) bits.push(`<span class="source-status status-${esc(status)}">${esc(status_label)}</span>`);
  const due = source_datetime_label(source.task_due);
  if (due) bits.push(`<span>Due ${esc(due)}</span>`);
  return bits.join('<span class="source-sep" aria-hidden="true">·</span>');
};
function refresh_source_ui(source_id) {
  if (state.route === 'library') {
    const list = $('libraryList');
    if (list) list.innerHTML = libraryList(source_query);
    const summary = $('sourceSummary');
    if (summary) summary.innerHTML = source_summary();
  }
  if (state.dialog === 'source' && source_reader?.id === source_id) draw_source_dialog();
}
const render_source_controls = focus_id => {
  if (state.route !== 'library') return;
  render({ keep: true });
  if (focus_id && typeof $(focus_id)?.focus === 'function') $(focus_id).focus({ preventScroll: true });
};
const load_source_preview = (source, force = false) => {
  if (!source?.id) return Promise.resolve();
  const existing = source_previews.get(source.id);
  if (!force && existing && ['loading', 'ready'].includes(existing.status)) return existing.promise || Promise.resolve();
  const entry = { status: 'loading', preview: null, error: '', promise: null };
  source_previews.set(source.id, entry);
  refresh_source_ui(source.id);
  const run = (async () => {
    try {
      if (!source.task_id) throw new Error('Preview is unavailable for this source.');
      await ensure_session();
      const response = await fetch(`/tasks/${encodeURIComponent(source.task_id)}/files/${encodeURIComponent(source.id)}/preview`, { cache: 'no-store' });
      const data = await response.json().catch(() => null);
      if (!response.ok) {
        const code = data && typeof data.error === 'string' ? data.error : '';
        if (response.status === 413) throw new Error('This source is too large to preview.');
        if (response.status === 415) throw new Error('Preview is unavailable for this file type.');
        if (response.status === 422 && code === 'source has no readable text') throw new Error('No readable text was found in this source.');
        if (response.status === 400 && code === 'request aborted') throw new Error('Preview was interrupted. Try again.');
        if (response.status === 422) throw new Error('Could not read a preview of this source.');
        throw new Error('Could not load the source preview.');
      }
      const p = data?.preview;
      if (!p || typeof p.text !== 'string' || typeof p.name !== 'string' || !Number.isInteger(p.chars) || !Number.isInteger(p.words) || typeof p.truncated !== 'boolean') throw new Error('Could not read the source preview.');
      if (source_previews.get(source.id) !== entry) return;
      entry.status = 'ready';
      entry.preview = {
        name: p.name,
        mime: typeof p.mime === 'string' ? p.mime : source.mime,
        uploadedAt: typeof p.uploadedAt === 'string' ? p.uploadedAt : source.uploadedAt,
        taskId: typeof p.taskId === 'string' ? p.taskId : source.task_id,
        taskTitle: typeof p.taskTitle === 'string' ? p.taskTitle : source.task,
        text: p.text,
        chars: Math.max(0, p.chars),
        words: Math.max(0, p.words),
        truncated: p.truncated
      };
    } catch (error) {
      if (source_previews.get(source.id) !== entry) return;
      entry.status = 'error';
      entry.error = error instanceof Error && error.message ? error.message : 'Could not load the source preview.';
    }
    refresh_source_ui(source.id);
  })();
  entry.promise = run;
  return run;
};
const copy_source_text = async source => {
  const entry = source_previews.get(source.id);
  const text = entry?.status === 'ready' ? entry.preview.text : '';
  if (!text) return;
  try {
    if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
      toast('Extracted text copied.');
      return;
    }
    const area = document.createElement('textarea');
    area.value = text;
    area.setAttribute('readonly', '');
    area.style.position = 'fixed';
    area.style.opacity = '0';
    document.body.append(area);
    if (typeof area.select === 'function') area.select();
    const copied = typeof document.execCommand === 'function' && document.execCommand('copy');
    area.remove();
    if (!copied) throw new Error('copy failed');
    toast('Extracted text copied.');
  } catch { toast('Could not copy the preview text.'); }
};
function draw_source_dialog(reset_focus = false) {
  if (state.dialog !== 'source' || !source_reader) return;
  const panel = $('dialog');
  if (!panel) return;
  const source = state.sources.find(item => item.id === source_reader.id);
  if (!source) {
    panel.setAttribute('aria-label', 'Source unavailable');
    panel.innerHTML = dialogHead('Source unavailable') + '<div class="source-reader"><p class="source-reader-note">This source is no longer available. Close this dialog to continue.</p></div>';
    return;
  }
  const ext = source_ext(source.name), group = source_group(source), path = source_path(source);
  const entry = source_previews.get(source.id) || null;
  const preview = entry?.status === 'ready' ? entry.preview : null;
  const loading = !entry || entry.status === 'loading';
  const uploaded = source_date_label(source.uploadedAt || preview?.uploadedAt);
  const meta = [`${ext} file`, source_used_label(source.bytes)];
  if (uploaded) meta.push(`Added ${uploaded}`);
  if (source.task_course) meta.push(source.task_course);
  const task_line = source_task_line(source);
  const stats = preview
    ? `<div class="source-reader-stats"><span>${Number(preview.chars).toLocaleString()} characters</span><span>${Number(preview.words).toLocaleString()} words</span><span>${esc(source_reading_label(preview.words))}</span>${preview.truncated ? '<span>Preview limited</span>' : ''}</div>`
    : `<span class="source-reader-hint">${loading ? 'Extracting text…' : 'Extracted text unavailable'}</span>`;
  const copy_button = preview && preview.text ? `<button class="action secondary source-copy" type="button" data-live-source-copy="${esc(source.id)}">${icon('copy', 15)} Copy text</button>` : '';
  const download = path ? `<a class="action secondary" href="${path}" download>${icon('download', 15)} Download</a>` : '';
  let body = '';
  if (loading) {
    body = `<div class="source-reader-state" role="status"><span class="source-reader-spinner" aria-hidden="true"></span><div><strong>Reading this source</strong><p>Extracting readable text for preview. Larger files may take a moment.</p></div></div>`;
  } else if (entry.status === 'error') {
    body = `<div class="source-reader-state source-reader-error" role="alert"><div><strong>Could not load preview</strong><p>${esc(entry.error || 'Could not load the source preview.')}</p></div><button class="action secondary" type="button" data-source-preview-retry="${esc(source.id)}">Try again</button></div>`;
  } else {
    const text = preview.text;
    const long = text.length > 1800;
    const expanded = Boolean(source_reader.expanded);
    let shown = text;
    if (long && !expanded) {
      shown = text.slice(0, 1800);
      const cut = shown.lastIndexOf(' ');
      if (cut > 1400) shown = shown.slice(0, cut);
      shown += '…';
    }
    body = `<pre class="source-preview-text" id="sourcePreviewText" tabindex="0" aria-label="Extracted text from ${esc(source.name)}">${esc(shown)}</pre>${long ? `<button class="source-reader-toggle" type="button" data-source-preview-toggle="${esc(source.id)}" aria-expanded="${expanded}" aria-controls="sourcePreviewText">${expanded ? 'Show less' : `Show full preview (${Number(text.length).toLocaleString()} characters)`}</button>` : ''}${preview.truncated ? '<p class="source-reader-note">This preview is limited to the first 200,000 characters. Download the file to read all of it.</p>' : ''}`;
  }
  panel.setAttribute('aria-label', `Source: ${source.name}`);
  panel.innerHTML = dialogHead(source.name) + `<div class="source-reader">
    <div class="source source-dialog-card source-reader-card">
      <span class="file-icon file-${esc(group)}"><b>${esc(ext)}</b></span>
      <span class="file-text">
        <b>${esc(source.name)}</b>
        <span class="source-meta">${meta.map(item => `<span>${esc(item)}</span>`).join('')}</span>
        ${task_line ? `<small class="source-task-line">${task_line}</small>` : ''}
      </span>
    </div>
    <div class="source-reader-toolbar">${stats}<div class="source-reader-tools">${copy_button}${download}</div></div>
    ${body}
    <div class="bottom-actions source-dialog-actions source-reader-actions">
      <button class="action secondary" type="button" data-live-source-quiz="${esc(source.id)}" ${tasks_busy ? 'disabled' : ''}>${icon('quiz', 17)} Quiz</button>
      <button class="action secondary" type="button" data-live-source-cards="${esc(source.id)}" ${tasks_busy ? 'disabled' : ''}>${icon('card', 17)} Flashcards</button>
      ${path ? `<button class="action secondary" type="button" data-live-source-notes="${esc(source.id)}" ${tasks_busy ? 'disabled' : ''}>${icon('notes', 17)} SmartNotes</button>` : ''}
      <button class="action primary" type="button" data-live-source-ask="${esc(source.id)}" ${tasks_busy ? 'disabled' : ''}>${icon('learn', 18)} Ask about this source</button>
    </div>
  </div>`;
  if (reset_focus) panel.querySelector('button')?.focus({ preventScroll: true });
}
sourceRow = (source, removable = false) => {
  const ext = source_ext(source.name);
  const group = source_group(source);
  const can_fetch = Boolean(source.task_id);
  const path = source_path(source);
  const entry = source_previews.get(source.id);
  const preview = entry?.status === 'ready' ? entry.preview : null;
  const selected = source_selected.has(source.id);
  const uploaded = source_date_label(source.uploadedAt || preview?.uploadedAt);
  const meta = [source_used_label(source.bytes)];
  if (uploaded) meta.push(`Added ${uploaded}`);
  if (source.task_course) meta.push(source.task_course);
  const task_line = source_task_line(source);
  let snippet = '';
  if (preview?.text) {
    const flat = preview.text.replace(/\s+/g, ' ').trim();
    snippet = `<span class="source-snippet">${esc(flat.slice(0, 220))}${flat.length > 220 ? '…' : ''}</span>`;
  }
  return `<div class="library-row source-card ${selected ? 'selected' : ''}" data-source-card="${esc(source.id)}">
    <label class="source-select-wrap" title="${selected ? 'Deselect source' : 'Select source'}"><input class="source-select" type="checkbox" data-source-select="${esc(source.id)}" aria-label="Select ${esc(source.name)}" ${selected ? 'checked' : ''}></label>
    <button class="source" data-source="${esc(source.id)}" aria-label="Open ${esc(source.name)}">
      <span class="file-icon file-${esc(group)}"><b>${esc(ext)}</b></span>
      <span class="file-text"><b>${esc(source.name)}</b><span class="source-meta">${meta.map(item => `<span>${esc(item)}</span>`).join('')}</span>${task_line ? `<small class="source-task-line">${task_line}</small>` : ''}${snippet}</span>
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
  const rows = source_visible();
  if (!state.sources.length) return `<div class="source-empty"><span class="source-empty-mark">${icon('file', 28)}</span><strong>Your source shelf is empty</strong><p>Attach a PDF, DOCX, TXT or Markdown file to a planner task, then turn it into quizzes, flashcards or SmartNotes.</p></div>`;
  if (!rows.length) return `<div class="source-empty"><span class="source-empty-mark">${icon('search', 26)}</span><strong>No matching materials</strong><p>Try a different search or clear the filter.</p>${source_has_filters() ? '<button class="action secondary" type="button" data-source-clear-filters>Clear filters</button>' : ''}</div>`;
  if (source_group_by === 'task') {
    const groups = new Map();
    for (const source of rows) {
      const key = source.task_id || '';
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key).push(source);
    }
    return [...groups.entries()].map(([task_id, items]) => {
      const first = items[0], title = first.task || 'Untitled task';
      const bits = [`${items.length} material${items.length === 1 ? '' : 's'}`];
      const status = source_status(first);
      if (status) bits.push(source_status_labels[status]);
      const due = source_datetime_label(first.task_due);
      if (due) bits.push(`Due ${due}`);
      return `<section class="source-group" aria-label="${esc(title)}"><div class="source-group-head"><strong>${esc(title)}</strong><span>${esc(bits.join(' · '))}</span></div>${items.map(source => sourceRow(source, true)).join('')}</section>`;
    }).join('');
  }
  return rows.map(source => sourceRow(source, true)).join('');
};
views.library = () => {
  const title = prefs.layout === 'workspace' ? 'Sources' : 'Library';
  const task_count = new Set(state.sources.map(source => source.task_id).filter(Boolean)).size;
  const pdf_count = state.sources.filter(source => source_group(source) === 'pdf').length;
  const quota = source_storage_state();
  const filters = [['all', 'All'], ['pdf', 'PDFs'], ['notes', 'Notes & docs'], ['other', 'Other']];
  const task_name = server_tasks.find(task => task.id === source_task)?.title || '';
  const selected_count = source_selected.size;
  const visible_count = source_visible().length;
  const storage_small = quota.reported
    ? `${Math.round(quota.percent)}% of ${source_used_label(quota.limit)} used · ${source_used_label(quota.remaining)} remaining`
    : 'Up to 4 files per upload';
  const storage_bar = quota.reported
    ? `<span class="source-quota" role="progressbar" aria-label="Source storage used" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${Math.round(quota.percent)}"><span style="width:${quota.percent.toFixed(1)}%"></span></span>`
    : '';
  const drop_title = source_task ? `Drop study materials for ${task_name}` : 'Drop study materials here';
  const drop_hint = source_task ? 'or choose PDF, DOCX, TXT or Markdown files · up to 1 MB each' : 'Choose a planner task above, then add files · up to 1 MB each';
  return page(head(title, state.sources.length ? `${state.sources.length} study material${state.sources.length === 1 ? '' : 's'} ready for active recall` : '0 study materials', button('Add files', 'add-source', 'plus', 'primary')) + `<div class="sources-shell">
    <div class="sources-stats" aria-label="Source summary">
      <div class="source-stat"><span>Materials</span><strong>${state.sources.length}</strong><small>${pdf_count} PDF${pdf_count === 1 ? '' : 's'} · ${state.sources.length - pdf_count} other</small></div>
      <div class="source-stat"><span>Planner tasks</span><strong>${task_count}</strong><small>${task_count ? 'Sources linked to your week' : 'Attach a source to a task'}</small></div>
      <div class="source-stat source-stat-storage"><span>Stored</span><strong>${source_used_label(quota.used)}</strong>${storage_bar}<small>${esc(storage_small)}</small></div>
    </div>
    <section class="source-intake glass-panel" aria-label="Add study material">
      <div class="source-intake-head"><div><strong>Add study material</strong><small>PDF, DOCX, TXT or Markdown · up to 1 MB each</small></div>${icon('plus', 18)}</div>
      <label class="live-source-task"><span>Attach to planner task</span><select id="sourceTask" ${tasks_busy ? 'disabled' : ''}><option value="">Choose a task</option>${server_tasks.map(task => `<option value="${esc(task.id)}" ${source_task === task.id ? 'selected' : ''}>${esc(task.title)}</option>`).join('')}</select></label>
      ${tasks_error ? `<p role="alert">${esc(tasks_error)}</p>` : ''}
      <button class="drop-area texture-surface glass-drop" id="libraryDrop" data-action="add-source"><span class="drop-art"><i>${icon('file', 24)}</i><i>${icon('plus', 23)}</i></span><div><strong>${esc(drop_title)}</strong><span>${esc(drop_hint)}</span></div></button>
    </section>
    <div class="sources-toolbar">
      <label class="search-field source-search">${icon('search', 18)}<input type="search" id="librarySearch" aria-label="Search your materials" placeholder="Search your materials" value="${esc(source_query)}"></label>
      <div class="source-filters" role="group" aria-label="Filter materials">${filters.map(([value, label]) => `<button type="button" class="source-filter ${source_filter === value ? 'active' : ''}" data-source-filter="${value}" aria-pressed="${source_filter === value}">${esc(label)}</button>`).join('')}</div>
    </div>
    <div class="sources-controls" aria-label="Source controls">
      <label class="source-control"><span>Sort</span><select id="sourceSort"><option value="newest" ${source_sort === 'newest' ? 'selected' : ''}>Newest first</option><option value="oldest" ${source_sort === 'oldest' ? 'selected' : ''}>Oldest first</option><option value="name" ${source_sort === 'name' ? 'selected' : ''}>Name A–Z</option><option value="size" ${source_sort === 'size' ? 'selected' : ''}>Largest first</option></select></label>
      <label class="source-control"><span>Task</span><select id="sourceTaskFilter"><option value="all">All tasks</option>${server_tasks.map(task => `<option value="${esc(task.id)}" ${source_task_filter === task.id ? 'selected' : ''}>${esc(task.title)}</option>`).join('')}</select></label>
      <label class="source-control"><span>Group</span><select id="sourceGroupBy"><option value="none" ${source_group_by === 'none' ? 'selected' : ''}>No grouping</option><option value="task" ${source_group_by === 'task' ? 'selected' : ''}>By planner task</option></select></label>
    </div>
    <div class="source-bulk-bar" aria-label="Bulk source actions">
      <span class="source-bulk-count" role="status">${selected_count ? `${selected_count} selected` : 'Select sources to remove several at once'}</span>
      <div class="source-bulk-actions">
        <button class="source-filter" type="button" data-source-select-all ${!visible_count ? 'disabled' : ''}>Select all shown</button>
        ${selected_count ? `<button class="source-filter" type="button" data-source-clear-selection ${tasks_busy ? 'disabled' : ''}>Clear selection</button><button class="source-filter source-bulk-delete" type="button" data-source-bulk-delete ${tasks_busy ? 'disabled' : ''}>${icon('trash', 14)} Delete selected</button>` : ''}
      </div>
    </div>
    <div class="source-summary" id="sourceSummary" role="status">${source_summary()}</div>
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
    const settings_tab_value = ['providers', 'instructions', 'usage', 'cost'].includes(data?.tab) ? data.tab : 'appearance';
    open_settings_dialog(settings_tab_value, data?.provider || '', true);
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
  if (!data?.id) return;
  source_reader = { id: data.id, expanded: false };
  $('dialog').setAttribute('aria-label', `Source: ${data.name || 'Source'}`);
  draw_source_dialog();
  void load_source_preview(data);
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
  if (!source_task) return toast('Choose a planner task first.');
  if (tasks_busy) return;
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
  if (target.id === 'sourceTask') { source_task = target.value; render_source_controls('sourceTask'); return; }
  if (target.id === 'sourceSort') { source_sort = ['newest', 'oldest', 'name', 'size'].includes(target.value) ? target.value : 'newest'; render_source_controls('sourceSort'); return; }
  if (target.id === 'sourceTaskFilter') { source_task_filter = server_tasks.some(task => task.id === target.value) ? target.value : 'all'; render_source_controls('sourceTaskFilter'); return; }
  if (target.id === 'sourceGroupBy') { source_group_by = target.value === 'task' ? 'task' : 'none'; render_source_controls('sourceGroupBy'); return; }
  if (target.dataset?.sourceSelect) {
    const id = target.dataset.sourceSelect;
    if (target.checked) source_selected.add(id); else source_selected.delete(id);
    render_source_controls();
    return;
  }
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
  if (data.sourceClearFilters !== undefined) {
    source_filter = 'all'; source_query = ''; source_task_filter = 'all';
    if (state.route === 'library') render({ keep: true });
    return;
  }
  if (data.sourceSelectAll !== undefined) {
    for (const source of source_visible()) source_selected.add(source.id);
    if (state.route === 'library') render_source_controls();
    return;
  }
  if (data.sourceClearSelection !== undefined) {
    source_selected.clear();
    if (state.route === 'library') render_source_controls();
    return;
  }
  if (data.sourceBulkDelete !== undefined) {
    const selected = state.sources.filter(source => source_selected.has(source.id));
    if (!selected.length || tasks_busy) return;
    if (!window.confirm(`Delete ${selected.length} selected source${selected.length === 1 ? '' : 's'}? This cannot be undone.`)) return;
    void (async () => {
      for (const source of selected) {
        const ok = await update_tasks(`/tasks/${encodeURIComponent(source.task_id)}/files/${encodeURIComponent(source.id)}`, 'DELETE');
        if (!ok) break;
        source_selected.delete(source.id);
      }
      if (state.route === 'library') render_source_controls();
    })();
    return;
  }
  if (data.sourcePreviewRetry) {
    const source = state.sources.find(item => item.id === data.sourcePreviewRetry);
    if (source) { source_previews.delete(source.id); void load_source_preview(source, true); }
    return;
  }
  if (data.sourcePreviewToggle) {
    if (source_reader && source_reader.id === data.sourcePreviewToggle) {
      source_reader.expanded = !source_reader.expanded;
      draw_source_dialog();
      $('dialog')?.querySelector('[data-source-preview-toggle]')?.focus({ preventScroll: true });
    }
    return;
  }
  if (data.liveSourceCopy) {
    const source = state.sources.find(item => item.id === data.liveSourceCopy);
    if (source) void copy_source_text(source);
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
  return `<details data-saved-files="${kind}" ${saved.open ? 'open' : ''}><summary>Saved ${label} (${saved.rows.length}${saved.next ? '+' : ''})</summary>${saved.error ? `<p role="alert">${esc(saved.error)}</p><button class="action secondary" data-retry-saved="${kind}">Try again</button>` : ''}${saved.rows.map(file => `<div class="row"><a class="grow" href="${saved_path(kind, file.id)}" download>${esc(new Date(file.created).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' }))} · ${esc(Math.max(1, Math.ceil(file.size / 1024)))} KB</a><button class="action secondary" data-delete-saved="${kind}:${file.id}" ${saved.busy ? 'disabled' : ''}>Delete</button></div>`).join('') || '<p>No saved files.</p>'}${saved.next ? `<button class="action secondary" data-more-saved="${kind}" ${saved.busy ? 'disabled' : ''}>Load more</button>` : ''}</details>`;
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
    if (kind === 'podcast' && podcast_file === saved_path(kind, id)) { podcast_file = ''; podcast_data = null; podcast_status = ''; }
    saved.busy = false; return load_saved(kind);
  }).catch(() => { saved.busy = false; saved.error = 'Could not delete the file.'; if (saved.refresh) { saved.refresh = false; void load_saved(kind); } if (state.route === kind) render({ keep: true }); });
});
let notes_mode = 'topic', notes_topic = '', notes_attachment = '', notes_theme = 'auto', notes_illustrations = true, notes_busy = false, notes_file = '', notes_error = '', notes_status = '';
let notes_pdf_style = '', notes_styles = [], notes_styles_default = '', notes_styles_loading = false, notes_styles_loaded = false, notes_styles_error = '', notes_styles_query = '', notes_styles_category = 'all', notes_styles_all = false, notes_catalog_open = false;
const notes_length_options = [
  ['compact', 'Compact', '350–600 teaching words', '10–11 chapters'],
  ['standard', 'Standard', '800–1,250 teaching words', '11–13 chapters'],
  ['extended', 'Extended', '1,600–2,400 teaching words', '13–15 chapters']
];
const notes_detail_options = [
  ['overview', 'Overview', 'Key ideas and a relevant connection.'],
  ['explained', 'Explained', 'How it works, a worked example, and related topics.'],
  ['in-depth', 'In-depth', 'Diagrams in every chapter, plus worked examples and related topics. Takes longer to write.']
];
const notes_guide_storage = 'pagelm.smartnotes.guide';
const notes_guides = (() => {
  let saved;
  try { saved = JSON.parse(localStorage.getItem(notes_guide_storage) || '{}'); } catch {}
  const read = (value, default_length) => ({
    length: notes_length_options.some(([id]) => id === value?.length) ? value.length : default_length,
    detail: notes_detail_options.some(([id]) => id === value?.detail) ? value.detail : 'explained'
  });
  return { topic: read(saved?.topic, 'standard'), source: read(saved?.source, '') };
})();
const notes_guide_key = () => notes_mode === 'topic' ? 'topic' : 'source';
const notes_illustration_label = ({ length, detail }) =>
  length && detail === 'in-depth' ? 'Generate cover and chapter art' : 'Generate cover art';
const notes_guide_hint = ({ length, detail }) => {
  if (!length) return 'Let your source set the length and level of detail.';
  const [, , words, chapters] = notes_length_options.find(([id]) => id === length);
  const coverage = notes_detail_options.find(([id]) => id === detail)[2];
  return `${detail === 'in-depth' ? `20+ PDF pages across ${chapters}` : words}. ${coverage}`;
};
const notes_guide_controls = disabled => {
  const key = notes_guide_key(), guide = notes_guides[key];
  const options = (items, current) => items.map(([id, label]) => `<option value="${id}" ${id === current ? 'selected' : ''}>${label}</option>`).join('');
  return `<fieldset class="sn-guide" ${disabled}>
    <legend class="sr-only">Guide length and detail</legend>
    <div class="sn-guide-fields">
      <label class="sn-field">Length<select name="notes_length" aria-describedby="notesGuideHint">${options(key === 'source' ? [['', 'Match source'], ...notes_length_options] : notes_length_options, guide.length)}</select></label>
      <label class="sn-field">Detail<select name="notes_detail" ${guide.length ? '' : 'disabled'} aria-describedby="notesGuideHint">${options(notes_detail_options, guide.detail)}</select></label>
    </div>
    <p class="sn-hint" id="notesGuideHint" aria-live="polite">${notes_guide_hint(guide)}</p>
  </fieldset>`;
};
const notes_paper_options = [['', 'Match layout'], ['white', 'White'], ['mild-dark', 'Mild dark'], ['dark', 'Dark']];
const notes_design_options = [['', 'Match layout'], ['liquid-glass', 'Liquid Glass'], ['nothing', 'Nothing'], ['material', 'Material']];
const notes_palette_options = [['auto', 'Auto'], ['ocean', 'Ocean'], ['forest', 'Forest'], ['sunset', 'Sunset'], ['violet', 'Violet'], ['graphite', 'Graphite']];
const notes_color_choices = [['Blue', '#397af0'], ['Teal', '#168575'], ['Amber', '#b56319'], ['Violet', '#8058cf'], ['Rose', '#ca4272']];
const notes_accent_hex = value => typeof value === 'string' && value.length === 7 && /^#[0-9a-f]{6}$/i.test(value) ? value.toLowerCase() : '';
const notes_appearance_storage = 'pagelm.smartnotes.appearance';
const notes_read_appearance = () => {
  try {
    const saved = JSON.parse(localStorage.getItem(notes_appearance_storage) || '{}') || {};
    return {
      surface: notes_paper_options.some(([value]) => value === saved.surface) ? saved.surface : '',
      design: notes_design_options.some(([value]) => value === saved.design) ? saved.design : '',
      accent: notes_accent_hex(saved.accent),
      palette: notes_palette_options.some(([value]) => value === saved.palette) ? saved.palette : 'auto'
    };
  } catch { return { surface: '', design: '', accent: '', palette: 'auto' }; }
};
let notes_appearance = notes_read_appearance();
notes_theme = notes_appearance.palette;
const notes_preview_accent = () => notes_appearance.accent || ({
  ocean: '#0369a1', forest: '#166534', sunset: '#b45309', violet: '#6d28d9', graphite: '#475569'
})[notes_theme] || ({
  'liquid-glass': '#6e83ee', nothing: '#d52e3c', material: '#7356bc'
})[notes_appearance.design] || ({
  'light-daylight': '#174d9a', 'light-field-guide': '#535a32', 'dark-midnight': '#b2b9ff', 'dark-carbon': '#a6ebce'
})[notes_pdf_style] || '#397af0';
const notes_appearance_sample = () => {
  const current = notes_styles.find(style => style.id === notes_pdf_style);
  const paper = notes_appearance.surface || (current?.category === 'Dark' ? 'dark' : current?.id === 'light-field-guide' ? 'warm' : 'white');
  return `<div class="sn-appearance-sample" data-paper="${paper}" data-design="${notes_appearance.design || 'base'}" style="--sample-accent:${notes_preview_accent()}" aria-hidden="true">
    <span class="sn-sample-kicker">SmartNotes</span><strong>Study guide</strong><div class="sn-sample-art"></div><span class="sn-sample-card"><i></i><span>Key idea<small>A short example</small></span></span>
  </div>`;
};
const notes_update_appearance = (save = false) => {
  if (save) {
    try { localStorage.setItem(notes_appearance_storage, JSON.stringify({ ...notes_appearance, palette: notes_theme })); } catch {}
  }
  const preview = document.getElementById('notesAppearancePreview');
  if (preview) preview.innerHTML = notes_appearance_sample();
  const panel = document.getElementById('notesAppearance');
  for (const option of panel?.querySelectorAll('[data-notes-accent]') || []) {
    option.setAttribute('aria-pressed', String(notes_appearance.accent === option.dataset.notesAccent));
  }
  const color = panel?.querySelector('[name="notes_accent_color"]');
  const accent = notes_preview_accent();
  if (color && color.value !== accent) color.value = accent;
};
const notes_appearance_controls = disabled => `
  <section class="sn-panel sn-appearance" id="notesAppearance" aria-labelledby="notesAppearanceHeading">
    <div><h2 id="notesAppearanceHeading">PDF appearance</h2><p class="sn-hint">Change the paper, design, and accent without changing the workspace.</p></div>
    <div class="sn-appearance-body">
      <fieldset class="sn-appearance-fields" ${disabled}>
        <legend class="sr-only">Customize the PDF</legend>
        <label class="sn-field">Paper<select name="notes_paper">${notes_paper_options.map(([value, label]) => `<option value="${value}" ${notes_appearance.surface === value ? 'selected' : ''}>${label}</option>`).join('')}</select></label>
        <label class="sn-field">Design<select name="notes_design">${notes_design_options.map(([value, label]) => `<option value="${value}" ${notes_appearance.design === value ? 'selected' : ''}>${label}</option>`).join('')}</select></label>
        <label class="sn-field">Palette<select name="theme">${notes_palette_options.map(([value, label]) => `<option value="${value}" ${notes_theme === value ? 'selected' : ''}>${label}</option>`).join('')}</select></label>
        <div class="sn-accent">
          <span id="notesAccentHeading">Custom accent</span>
          <div class="sn-swatch-row" role="group" aria-labelledby="notesAccentHeading" aria-describedby="notesAccentHint">
            ${notes_color_choices.map(([name, color]) => `<button type="button" class="sn-swatch" aria-label="${name}" title="${name}" data-notes-accent="${color}" aria-pressed="${notes_appearance.accent === color}" style="--swatch:${color}"></button>`).join('')}
            <label class="sn-color-control"><span class="sr-only">Choose any accent color</span><input type="color" name="notes_accent_color" value="${notes_preview_accent()}"></label>
            <button type="button" class="sn-accent-default" data-notes-accent="" aria-pressed="${!notes_appearance.accent}">Auto</button>
          </div>
          <p id="notesAccentHint" class="sn-hint">Auto uses the palette. Picking a palette clears your custom color.</p>
        </div>
      </fieldset>
      <div class="sn-appearance-visual"><span>Appearance preview</span><div id="notesAppearancePreview">${notes_appearance_sample()}</div></div>
    </div>
  </section>`;
const notes_style_id = value => typeof value === 'string' && /^[a-z0-9][a-z0-9._-]{0,79}$/i.test(value);
const notes_style_text = (value, limit) => typeof value === 'string' ? value.replace(/\s+/g, ' ').trim().slice(0, limit) : '';
const notes_style_search_text = item => `${item.name} ${item.category} ${item.description} ${item.id}`.toLowerCase();
const notes_style_matches = (category, search, query, active) => (!query || search.includes(query)) && (active === 'all' || category === active);
const notes_style_categories = () => {
  const counts = new Map();
  for (const item of notes_styles) counts.set(item.category, (counts.get(item.category) || 0) + 1);
  return [...counts.entries()].sort(([a], [b]) => a.localeCompare(b));
};
const notes_style_count_text = shown => {
  const total = notes_styles.length;
  return shown === total ? `${total} style${total === 1 ? '' : 's'}` : `${shown} of ${total} styles shown`;
};
const notes_style_picture = (id, part) => notes_style_id(id) ? `<span class="notes-style-page is-${part}"><img src="/workspace-preview/style-previews/${encodeURIComponent(id)}.webp" width="720" height="466" alt="" loading="lazy" decoding="async" data-notes-style-image></span>` : '';
document.addEventListener('error', event => { if (event.target?.dataset?.notesStyleImage !== undefined) event.target.closest('.notes-style-page')?.classList.add('is-missing'); }, true);
const notes_style_preview_markup = () => {
  const selected = notes_styles.find(item => item.id === notes_pdf_style);
  if (!selected) return `<div class="notes-style-preview-copy"><div class="notes-style-preview-top"><strong>Standard PageLM layout</strong></div><p>You can generate a PDF with the standard layout.</p></div>`;
  return `<div class="notes-style-preview-copy"><div class="notes-style-preview-top"><strong>${esc(selected.name)}</strong><span class="notes-style-badge">${esc(selected.category)}</span></div><p>${esc(selected.description)}</p></div><div class="notes-style-pages" aria-hidden="true">${notes_style_picture(selected.id, 'cover')}${notes_style_picture(selected.id, 'inside')}</div>`;
};
const update_notes_style_preview = () => {
  const preview = document.getElementById('notesStylePreview');
  if (preview) { preview.innerHTML = notes_style_preview_markup(); preview.classList.add('is-changed'); }
};
const notes_style_short = () => !notes_styles_all && !notes_styles_query.trim() && notes_styles_category === 'all';
const notes_style_more_text = () => notes_styles_all ? 'Show fewer styles' : `Show all ${notes_styles.length} styles`;
const sync_notes_style_length = () => {
  const filtered = Boolean(notes_styles_query.trim()) || notes_styles_category !== 'all';
  document.getElementById('notesStyleList')?.classList.toggle('is-short', notes_style_short());
  const more = document.getElementById('notesStyleMore');
  if (more) { more.hidden = filtered; more.textContent = notes_style_more_text(); more.setAttribute('aria-expanded', String(notes_styles_all)); }
};
const filter_notes_styles = () => {
  const list = document.getElementById('notesStyleList');
  if (!list || typeof list.querySelectorAll !== 'function') return;
  const query = notes_styles_query.trim().toLowerCase();
  let shown = 0;
  for (const option of list.querySelectorAll('.notes-style-option')) {
    const match = notes_style_matches(option.dataset?.notesStyleCategory || '', option.dataset?.notesStyleSearch || '', query, notes_styles_category);
    option.hidden = !match;
    if (match) shown++;
  }
  for (const group of list.querySelectorAll('.notes-style-group')) {
    const options = typeof group.querySelectorAll === 'function' ? Array.from(group.querySelectorAll('.notes-style-option')) : [];
    group.hidden = !options.some(option => !option.hidden);
  }
  const count = document.getElementById('notesStyleCount');
  if (count) count.textContent = notes_style_count_text(shown);
  const empty = document.getElementById('notesStyleEmpty');
  if (empty) empty.hidden = shown > 0;
  sync_notes_style_length();
};
const reset_notes_style_filters = () => {
  notes_styles_query = ''; notes_styles_category = 'all';
  const form = document.getElementById('liveNotesForm');
  const search = form?.querySelector?.('input[name="notes_style_search"]');
  if (search) search.value = '';
  const category = form?.querySelector?.('select[name="notes_style_category"]');
  if (category) category.value = 'all';
  filter_notes_styles();
  search?.focus?.();
};
const load_notes_styles = async (show_loading = false) => {
  if (notes_styles_loading || notes_styles_loaded) return;
  notes_styles_loading = true; notes_styles_error = '';
  if (show_loading && state.route === 'notes') render({ keep: true });
  try {
    await ensure_session();
    const response = await fetch('/smartnotes/styles', { cache: 'no-store' });
    if (!response.ok) throw new Error('styles failed');
    const data = await response.json();
    if (!data || data.ok === false || !Array.isArray(data.styles)) throw new Error('invalid styles');
    const seen = new Set(), styles = [];
    for (const item of data.styles.slice(0, 500)) {
      if (!item || typeof item !== 'object') continue;
      const id = typeof item.id === 'string' ? item.id.trim() : '';
      if (!notes_style_id(id) || seen.has(id)) continue;
      const name = notes_style_text(item.name, 80);
      if (!name) continue;
      const category = notes_style_text(item.category, 48) || 'Other';
      const description = notes_style_text(item.description, 280) || 'A distinct PageLM layout for headings, callouts, tables and worked examples.';
      seen.add(id); styles.push({ id, name, category, description });
    }
    if (!styles.length) throw new Error('empty styles');
    notes_styles = styles;
    const preferred = typeof data.defaultStyle === 'string' ? data.defaultStyle.trim() : '';
    notes_styles_default = notes_style_id(preferred) && seen.has(preferred) ? preferred : styles[0].id;
    if (!styles.some(item => item.id === notes_pdf_style)) notes_pdf_style = notes_styles_default;
    if (notes_styles_category !== 'all' && !styles.some(item => item.category === notes_styles_category)) notes_styles_category = 'all';
    notes_styles_loaded = true;
  } catch { notes_styles_error = 'Could not load PDF component styles.'; }
  finally {
    notes_styles_loading = false;
    if (state.route === 'notes') render({ keep: true });
  }
};
const ensure_notes_styles = () => {
  if (state.route !== 'notes' || notes_styles_loaded || notes_styles_loading || notes_styles_error) return;
  void load_notes_styles();
};
const notes_styles_view = () => {
  if (notes_styles_loading) return `<div class="notes-style-state is-loading" role="status"><span class="notes-style-spinner" aria-hidden="true"></span><span>Loading PDF component styles…</span></div>`;
  if (!notes_styles.length) {
    if (notes_styles_error) return `<div class="notes-style-state is-error" role="status">${icon('info', 17)}<span>${esc(notes_styles_error)} You can still generate with the default layout.</span><button type="button" class="action secondary notes-style-retry" data-notes-style-retry>Retry</button></div>`;
    return `<div class="notes-style-state is-loading" role="status"><span class="notes-style-spinner" aria-hidden="true"></span><span>Loading PDF component styles…</span></div>`;
  }
  const categories = notes_style_categories();
  if (notes_styles_category !== 'all' && !categories.some(([name]) => name === notes_styles_category)) notes_styles_category = 'all';
  const active = notes_styles_category, query = notes_styles_query.trim().toLowerCase();
  let shown = 0;
  const lead = notes_styles.find(item => item.id === notes_styles_default)?.category;
  const rank = category => category === lead ? 0 : ['Light', 'Dark'].includes(category) ? 1 : 2;
  const groups = [...categories].sort(([a], [b]) => rank(a) - rank(b)).map(([category]) => {
    const items = notes_styles.filter(item => item.category === category);
    let visible = false;
    const options = items.map(item => {
      const search = notes_style_search_text(item), match = notes_style_matches(category, search, query, active);
      if (match) { shown++; visible = true; }
      return `<label class="notes-style-option" data-notes-style-category="${esc(category)}" data-notes-style-search="${esc(search)}" ${match ? '' : 'hidden'}><input type="radio" name="pdf_style" value="${esc(item.id)}" ${item.id === notes_pdf_style ? 'checked' : ''}><span class="notes-style-card"><span class="notes-style-thumb" aria-hidden="true">${notes_style_picture(item.id, 'cover')}${notes_style_picture(item.id, 'inside')}</span><span class="notes-style-card-top"><b>${esc(item.name)}</b><span class="notes-style-check" aria-hidden="true">${icon('check', 12)}</span></span><span class="notes-style-cat sr-only">${esc(category)}</span><span class="notes-style-desc">${esc(item.description)}</span></span></label>`;
    }).join('');
    return `<section class="notes-style-group" ${visible ? '' : 'hidden'}><h2 class="notes-style-group-title">${esc(category)}</h2><div class="notes-style-grid">${options}</div></section>`;
  }).join('');
  return `<fieldset class="notes-style-picker" ${notes_busy ? 'disabled' : ''}>
    <legend class="notes-style-legend">PDF component style</legend>
    <div class="notes-style-shell">
      <div class="notes-style-controls">
        <label class="notes-style-control notes-style-search"><span>Search styles</span><span class="notes-style-field">${icon('search', 15)}<input type="search" name="notes_style_search" value="${esc(notes_styles_query)}" maxlength="80" placeholder="Try “table”, “editorial” or “dark”" autocomplete="off" spellcheck="false"></span></label>
        <label class="notes-style-control notes-style-category"><span>Category</span><select name="notes_style_category"><option value="all" ${active === 'all' ? 'selected' : ''}>All categories (${notes_styles.length})</option>${categories.map(([name, count]) => `<option value="${esc(name)}" ${active === name ? 'selected' : ''}>${esc(name)} (${count})</option>`).join('')}</select></label>
      </div>
      <div class="notes-style-meta"><span id="notesStyleCount" aria-live="polite">${esc(notes_style_count_text(shown))}</span><span class="notes-style-total">${notes_styles.length} styles · ${categories.length} families</span></div>
      <div class="notes-style-list ${notes_style_short() ? 'is-short' : ''}" id="notesStyleList">${groups}</div>
      <button type="button" class="action secondary notes-style-more" id="notesStyleMore" data-notes-style-more aria-controls="notesStyleList" aria-expanded="${notes_styles_all}" ${query || active !== 'all' ? 'hidden' : ''}>${notes_style_more_text()}</button>
      <p class="notes-style-empty" id="notesStyleEmpty" ${shown ? 'hidden' : ''}>No styles match these filters. <button type="button" class="notes-style-clear" data-notes-style-reset>Clear filters</button></p>
    </div>
  </fieldset>`;
};
const before_notes_go = go;
go = (route, options = {}) => {
  before_notes_go(route, options);
  if (route === 'notes' && !tasks_loaded && !tasks_busy) {
    tasks_busy = true;
    void load_tasks().catch(() => { tasks_error = 'Could not load planner attachments.'; }).finally(() => { tasks_busy = false; if (['notes', 'planner', 'library', 'companion'].includes(state.route)) render({ keep: true }); });
  }
};
const notes_result = () => {
  if (notes_error) return `<div class="notes-result is-error"><p role="alert">${esc(notes_error)}</p></div>`;
  if (notes_file) return `<div class="notes-result is-ready"><p role="status">${esc(notes_status || 'Your notes are ready.')}</p><a class="action primary" href="${esc(notes_file)}" download>${icon('download', 17)}<span>Download PDF</span></a></div>`;
  return notes_status ? `<div class="notes-result ${notes_busy ? 'is-busy' : ''}"><p role="status">${esc(notes_status)}</p></div>` : '';
};
views.notes = () => {
  ensure_notes_styles();
  const disabled = notes_busy ? 'disabled' : '';
  const editor = `<label for="notesEditor">Notes editor</label><textarea id="notesEditor" class="editor" aria-label="Edit your notes" maxlength="50000" placeholder="Write or paste your notes…" ${notes_mode === 'notes' ? disabled : ''}>${esc(state.notes)}</textarea>`;
  const source = notes_mode === 'topic'
    ? `<label class="sn-field">Topic<input name="topic" type="text" maxlength="4000" value="${esc(notes_topic)}" placeholder="e.g. The water cycle" ${disabled}></label>`
    : notes_mode === 'attachment'
      ? `<label class="sn-field">Planner attachment<select name="attachment" ${disabled}><option value="">Choose a file</option>${state.sources.map(source => { const path = `/tasks/${source.task_id}/files/${source.id}`; return `<option value="${esc(path)}" ${notes_attachment === path ? 'selected' : ''}>${esc(source.task)} · ${esc(source.name)}</option>`; }).join('')}</select></label>${state.sources.length ? '' : `<p class="sn-hint">${esc(tasks_error || (tasks_busy ? 'Loading planner attachments…' : 'Add a source to a planner task first.'))}</p>`}`
      : `<div class="sn-editor">${editor}</div>`;
  return page(back() + head('SmartNotes', 'Turn a topic, your notes, or a planner attachment into a study guide.', button('Export text', 'export-notes', 'download', 'secondary')) + `
    <div class="smartnotes-shell">
      <form id="liveNotesForm" class="live-card-form">
        <section class="sn-panel" aria-labelledby="notesSourceHeading">
          <h2 id="notesSourceHeading">Source material</h2>
          <fieldset class="sn-choices" ${disabled}>
            <legend class="sr-only">Start with</legend>
            <div class="sn-segment">${[['topic', 'Topic', 'search'], ['notes', 'My notes', 'notes'], ['attachment', 'Attachment', 'file']].map(([value, label, symbol]) =>
              `<label><input class="sr-only" id="notesMode-${value}" type="radio" name="mode" value="${value}" ${notes_mode === value ? 'checked' : ''}><span>${icon(symbol, 16)}${label}</span></label>`).join('')}</div>
          </fieldset>
          ${source}
          ${notes_guide_controls(disabled)}
          <label class="sn-check"><input type="checkbox" name="illustrations" ${notes_illustrations ? 'checked' : ''} ${disabled}><span id="notesIllustrationLabel">${notes_illustration_label(notes_guides[notes_guide_key()])}</span></label>
        </section>
        <section class="sn-panel sn-preview-panel" aria-labelledby="notesLayoutHeading">
          <h2 id="notesLayoutHeading">PDF layout</h2>
          <div class="notes-style-preview" id="notesStylePreview" aria-label="Selected style preview">${notes_style_preview_markup()}</div>
          <div class="sn-preview-foot">
            <button class="action secondary" type="button" data-notes-catalog aria-controls="notesCatalog" aria-expanded="${notes_catalog_open}">${notes_catalog_open ? 'Hide styles' : 'Browse styles'}</button>
            <small>Sample pages from the selected layout.</small>
          </div>
        </section>
        ${notes_appearance_controls(disabled)}
        <div class="sn-actions">
          <small>The PDF font supports Latin, Greek, Cyrillic and many symbols. Other scripts may not render.</small>
          <button class="action primary" type="submit" ${disabled}>${notes_busy ? 'Generating…' : 'Generate PDF'}</button>
        </div>
        ${notes_result()}
        <div class="sn-catalog" id="notesCatalog" ${notes_catalog_open ? '' : 'hidden'}>${notes_styles_view()}</div>
      </form>
      ${notes_mode !== 'notes' ? `<section class="sn-panel sn-editor">${editor}</section>` : ''}
      ${saved_view('notes')}
    </div>`);
};

document.addEventListener('change', event => {
  const target = event.target;
  if (target.form?.id !== 'liveNotesForm') return;
  if (target.name === 'mode' && ['topic', 'notes', 'attachment'].includes(target.value)) {
    notes_mode = target.value;
    render({ keep: true });
    document.getElementById(`notesMode-${notes_mode}`)?.focus({ preventScroll: true });
  }
  if (target.name === 'attachment') notes_attachment = target.value;
  if (!notes_busy && (target.name === 'notes_length' || target.name === 'notes_detail')) {
    const key = notes_guide_key(), guide = notes_guides[key], value = target.value;
    if (target.name === 'notes_length' && (key === 'source' && value === '' || notes_length_options.some(([id]) => id === value))) {
      notes_guides[key] = { ...guide, length: value };
      const detail = target.form.querySelector?.('select[name="notes_detail"]');
      if (detail) detail.disabled = !value;
    } else if (target.name === 'notes_detail' && guide.length && notes_detail_options.some(([id]) => id === value)) {
      notes_guides[key] = { ...guide, detail: value };
    } else return;
    const hint = document.getElementById('notesGuideHint');
    if (hint) hint.textContent = notes_guide_hint(notes_guides[key]);
    const art = document.getElementById('notesIllustrationLabel');
    if (art) art.textContent = notes_illustration_label(notes_guides[key]);
    try { localStorage.setItem(notes_guide_storage, JSON.stringify(notes_guides)); } catch {}
    return;
  }
  if (target.name === 'theme' && notes_palette_options.some(([value]) => value === target.value)) {
    notes_theme = target.value; notes_appearance.accent = ''; notes_update_appearance(true);
  }
  if (target.name === 'notes_paper' && notes_paper_options.some(([value]) => value === target.value)) {
    notes_appearance.surface = target.value; notes_update_appearance(true);
  }
  if (target.name === 'notes_design' && notes_design_options.some(([value]) => value === target.value)) {
    notes_appearance.design = target.value; notes_update_appearance(true);
  }
  if (target.name === 'notes_accent_color' && notes_accent_hex(target.value)) {
    notes_appearance.accent = notes_accent_hex(target.value); notes_update_appearance(true);
  }
  if (target.name === 'illustrations') notes_illustrations = target.checked;
  if (target.name === 'pdf_style' && !notes_busy) {
    const chosen = notes_styles.find(item => item.id === target.value);
    if (chosen) { notes_pdf_style = chosen.id; update_notes_style_preview(); notes_update_appearance(); }
  }
  if (target.name === 'notes_style_category') {
    const category = typeof target.value === 'string' ? target.value : '';
    notes_styles_category = category === 'all' || notes_style_categories().some(([name]) => name === category) ? category : 'all';
    filter_notes_styles();
  }
});
document.addEventListener('input', event => {
  const target = event.target;
  if (target.form?.id !== 'liveNotesForm') return;
  if (target.name === 'topic') notes_topic = target.value;
  if (target.name === 'notes_accent_color' && notes_accent_hex(target.value)) {
    notes_appearance.accent = notes_accent_hex(target.value); notes_update_appearance();
  }
  if (target.name === 'notes_style_search') {
    notes_styles_query = typeof target.value === 'string' ? target.value.slice(0, 80) : '';
    filter_notes_styles();
  }
});
document.addEventListener('keydown', event => {
  const target = event.target;
  if (target?.form?.id !== 'liveNotesForm' || event.key !== 'Enter') return;
  if (target.name === 'notes_style_search' || target.name === 'notes_style_category') event.preventDefault();
});
document.addEventListener('click', event => {
  const target = event.target;
  if (typeof target?.closest !== 'function') return;
  const catalog = target.closest('[data-notes-catalog]');
  if (catalog?.dataset?.notesCatalog !== undefined) {
    notes_catalog_open = !notes_catalog_open;
    const region = document.getElementById('notesCatalog');
    region.hidden = !notes_catalog_open;
    catalog.setAttribute('aria-expanded', String(notes_catalog_open));
    catalog.textContent = notes_catalog_open ? 'Hide styles' : 'Browse styles';
    if (notes_catalog_open) region.querySelector('input[type="search"]')?.focus();
    return;
  }
  if (target.closest('[data-notes-style-reset]')) { reset_notes_style_filters(); return; }
  const accent = target.closest('#notesAppearance [data-notes-accent]');
  if (accent && !notes_busy) {
    notes_appearance.accent = notes_accent_hex(accent.dataset.notesAccent); notes_update_appearance(true); return;
  }
  if (target.closest('[data-notes-style-more]')) {
    notes_styles_all = !notes_styles_all; sync_notes_style_length();
    if (!notes_styles_all) document.getElementById('notesStyleList')?.scrollIntoView({ block: 'nearest' });
    return;
  }
  if (target.closest('[data-notes-style-retry]') && !notes_styles_loading) void load_notes_styles(true);
});
document.addEventListener('submit', event => {
  if (event.target.id !== 'liveNotesForm') return;
  event.preventDefault();
  if (notes_busy) return;
  const source = notes_mode === 'topic' ? { topic: notes_topic.trim() } : notes_mode === 'notes' ? { notes: state.notes.trim() } : { filePath: notes_attachment };
  if (!Object.values(source)[0]) return toast('Choose material for your notes first.');
  const input = { ...source, theme: notes_theme, illustrations: notes_illustrations };
  const guide = notes_guides[notes_guide_key()];
  if (guide.length) input.guide = guide;
  const { surface, design, accent } = notes_appearance;
  if (surface || design || accent) input.appearance = { surface: surface || undefined, design: design || undefined, accent: accent || undefined };
  if (notes_styles_loaded && notes_pdf_style && notes_styles.some(item => item.id === notes_pdf_style)) input.style = notes_pdf_style;
  const book = input.guide?.detail === 'in-depth';
  notes_busy = true; notes_error = ''; notes_file = ''; notes_status = book ? 'Preparing your in-depth guide…' : 'Writing notes…'; render({ keep: true });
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
            else if (value.value === 'outline') notes_status = 'Planning your guide and finding related topics…';
            else if (value.value === 'chapters' && Number.isInteger(value.completed) && Number.isInteger(value.total) && value.completed >= 0 && value.completed <= value.total && value.total > 0) notes_status = `Writing chapters… ${value.completed} of ${value.total} complete.`;
            else if (value.value === 'illustrating') notes_status = book ? 'Creating illustrations…' : 'Creating cover art…';
            else if (value.value === 'designing') notes_status = 'Designing your PDF…';
            else if (value.value === 'generating' && value.model) notes_status = `Writing notes with ${value.providerLabel || value.provider || 'the selected model'} · ${value.model}${value.auto ? ' (auto)' : ''}…`;
            else notes_status = book ? 'Preparing your in-depth guide…' : 'Writing notes…';
            if (state.route === 'notes') {
              const status = document.querySelector('#liveNotesForm .notes-result.is-busy [role="status"]');
              if (status) status.textContent = notes_status;
              else render({ keep: true });
            }
            return;
          }
          if (value.type === 'file') {
            if (value.file !== `/storage/smartnotes/${data.noteId}.pdf`) throw new Error('invalid file');
            received = true; notes_file = value.file;
            notes_status = Number.isInteger(value.pages) && value.pages >= 20 ? `Your ${value.pages}-page guide is ready.` : 'Your notes are ready.';
            void load_saved('notes');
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
const mindmap_outline = () => {
  if (!generated_map) return '';
  const lines = [generated_map.topic, generated_map.summary, ''];
  generated_map.branches.forEach((branch, index) => lines.push(`${index + 1}. ${branch.title}`, `   ${branch.description}`, ''));
  return lines.join('\n').trim() + '\n';
};
views.mindmap = () => {
  const current = generated_map?.branches[state.map];
  const total = generated_map?.branches.length || 0;
  const actions = generated_map ? `<div class="map-actions"><button class="action secondary" type="button" data-map-copy-outline>${icon('notes', 16)}<span>Copy outline</span></button><button class="action secondary" type="button" data-map-download-outline>${icon('download', 16)}<span>Download outline</span></button></div>` : '';
  const nav = `<div class="studio-actions"><button class="action secondary" type="button" data-map="${Math.max(0, state.map - 1)}" ${state.map <= 0 ? 'disabled' : ''}>Previous</button><button class="action secondary" type="button" data-map="${Math.min(total - 1, state.map + 1)}" ${state.map >= total - 1 ? 'disabled' : ''}>Next</button></div>`;
  const wide = total - (total <= 3 ? 0 : [0, 4, 2][total % 3]);
  return page(back() + head('Mind map', 'Turn a topic into connected concepts and a reviewable outline', actions) + `<form id="liveMapForm" class="inline-form"><input name="topic" aria-label="Mind map topic" placeholder="What would you like to map?" maxlength="4000" value="${esc(map_topic)}" required ${map_busy ? 'disabled' : ''}><button class="action primary" type="submit" ${map_busy ? 'disabled' : ''}>${map_busy ? 'Generating…' : 'Generate map'}</button></form>${map_error ? `<p role="alert">${esc(map_error)}</p>` : ''}${map_busy ? practice_loading('Mapping concepts…', 4) : generated_map ? `<div class="mindmap"><div class="map-center texture-surface"><span>${esc(generated_map.topic)}</span><small>${esc(generated_map.summary)}</small></div>${generated_map.branches.map((branch, i) => `<button class="map-node ${i === state.map ? 'selected' : ''} ${i >= wide ? 'wide' : ''}" data-map="${i}" aria-pressed="${i === state.map}"><strong>${esc(branch.title)}</strong><small>${esc(branch.description)}</small></button>`).join('')}</div><div class="map-detail ${practice_moved('map', state.map)}"><div class="map-detail-copy" aria-live="polite"><span class="map-progress">Branch ${Math.min(total, Math.max(1, state.map + 1))} of ${total}</span><strong>${esc(current?.title || generated_map.topic)}</strong><p>${esc(current?.description || generated_map.summary)}</p></div>${nav}</div>` : practice_empty('map', 'No map yet', 'Name a topic above to see its main ideas and how they connect.')}`);
};
document.addEventListener('click', event => {
  const button = event.target?.closest?.('button');
  if (!button) return;
  if (button.dataset && 'mapCopyOutline' in button.dataset) {
    const text = mindmap_outline();
    if (!text) return;
    if (!navigator.clipboard?.writeText) { toast('Clipboard is unavailable in this browser.'); return; }
    void navigator.clipboard.writeText(text).then(() => toast('Outline copied.')).catch(() => toast('Could not copy the outline.'));
    return;
  }
  if (button.dataset && 'mapDownloadOutline' in button.dataset) {
    if (!generated_map) return;
    const name = generated_map.topic.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60) || 'mindmap';
    download_text_file(`${name}-outline.txt`, mindmap_outline());
  }
});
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

const podcast_styles_ui = [
  ['explainer', 'Explainer', 'Clear, structured walkthrough of the core ideas'],
  ['deep-dive', 'Deep dive', 'Mechanisms, evidence, examples and misconceptions'],
  ['quick-review', 'Quick review', 'Focused, high-yield revision of the essentials'],
  ['exam-prep', 'Exam prep', 'Likely exam questions, model answers and traps'],
  ['story', 'Story', 'A narrative thread with concrete scenes and examples'],
  ['debate', 'Debate', 'Two hosts test interpretations and weigh evidence']
];
const podcast_lengths_ui = [['short', 'Short', '8 tight segments'], ['standard', 'Standard', '10–12 segments'], ['long', 'Long', '14–16 segments']];
const podcast_style_label = id => podcast_styles_ui.find(item => item[0] === id)?.[1] || 'Explainer';
const podcast_length_label = id => podcast_lengths_ui.find(item => item[0] === id)?.[1] || 'Standard';
let podcast_topic = '', podcast_style = 'explainer', podcast_length = 'standard', podcast_data = null, podcast_file = '', podcast_busy = false, podcast_error = '', podcast_status = '', podcast_progress = 0;
let podcast_rate = 1, podcast_transcript_query = '', podcast_library_query = '', podcast_opening = '';
const podcast_transcript_text = () => podcast_data ? `${podcast_data.title}\n${podcast_data.summary}\n\n${podcast_data.segments.map(segment => `Speaker ${segment.spk}: ${segment.md}`).join('\n\n')}` : '';
const podcast_words = () => podcast_data ? podcast_data.segments.reduce((sum, segment) => sum + segment.md.trim().split(/\s+/).length, 0) : 0;
const podcast_saved_library = () => {
  const saved = saved_files.podcast, query = podcast_library_query.trim().toLowerCase();
  const rows = saved.rows.filter(file => {
    if (!query) return true;
    return `${file.title || ''} ${file.topic || ''} ${file.style || ''} ${new Date(file.created).toLocaleDateString()}`.toLowerCase().includes(query);
  });
  const cards = rows.map(file => {
    const size = `${Math.max(1, Math.ceil(file.size / 1024))} KB`;
    const actions = `<div class="podcast-library-actions">${file.title ? `<button class="action secondary" data-open-podcast="${esc(file.id)}" ${podcast_opening === file.id ? 'disabled' : ''}>${podcast_opening === file.id ? 'Opening…' : 'Open'}</button>` : ''}<a class="action secondary" href="${esc(saved_path('podcast', file.id))}" download>Download</a><button class="action secondary" data-delete-saved="podcast:${esc(file.id)}" ${saved.busy ? 'disabled' : ''}>Delete</button></div>`;
    const copy = file.title
      ? `<div class="podcast-library-copy"><strong>${esc(file.title)}</strong><small>${esc(file.topic || '')}${file.topic ? ' · ' : ''}${esc(podcast_style_label(file.style))} · ${esc(podcast_length_label(file.length))} · ${esc(new Date(file.created).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' }))} · ${esc(size)}</small></div>`
      : `<div class="podcast-library-copy"><strong>Audio-only episode</strong><small>${esc(new Date(file.created).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' }))} · ${esc(size)}</small></div>`;
    return `<div class="podcast-library-row" data-podcast-saved-item>${copy}${actions}</div>`;
  }).join('');
  const empty = saved.rows.length ? 'No saved podcasts match that search.' : 'No saved podcasts yet. Generate one above and it will appear here.';
  return `<details class="podcast-library" data-saved-files="podcast" ${saved.open ? 'open' : ''}><summary>Saved podcasts (${saved.rows.length}${saved.next ? '+' : ''})</summary><div class="podcast-library-body"><label class="podcast-library-search"><span class="sr-only">Search saved podcasts</span>${icon('search', 16)}<input type="search" id="podcastLibrarySearch" placeholder="Search by title, topic or format…" value="${esc(podcast_library_query)}"></label>${saved.error ? `<p role="alert">${esc(saved.error)}</p><button class="action secondary" data-retry-saved="podcast">Try again</button>` : ''}<div class="podcast-library-list">${cards || `<p class="podcast-library-empty">${empty}</p>`}</div>${saved.next ? `<button class="action secondary" data-more-saved="podcast" ${saved.busy ? 'disabled' : ''}>Load more</button>` : ''}</div></details>`;
};
views.podcast = () => page(back() + head('Podcast', 'Turn any topic into a styled two-host audio lesson with a searchable transcript') + `<div class="podcast-studio"><form id="livePodcastForm" class="podcast-form"><label class="podcast-topic-field"><span>What should the hosts explore?</span><input name="topic" aria-label="Podcast topic" placeholder="e.g. How enzymes catalyse reactions" maxlength="4000" value="${esc(podcast_topic)}" required ${podcast_busy ? 'disabled' : ''}></label><div class="podcast-options"><label><span>Format</span><select name="style" ${podcast_busy ? 'disabled' : ''}>${podcast_styles_ui.map(([id, label]) => `<option value="${id}" ${id === podcast_style ? 'selected' : ''}>${esc(label)}</option>`).join('')}</select></label><label><span>Episode length</span><select name="length" ${podcast_busy ? 'disabled' : ''}>${podcast_lengths_ui.map(([id, label, desc]) => `<option value="${id}" ${id === podcast_length ? 'selected' : ''}>${esc(label)} · ${esc(desc)}</option>`).join('')}</select></label><button class="action primary" type="submit" ${podcast_busy ? 'disabled' : ''}>${podcast_busy ? 'Generating…' : 'Generate podcast'}</button></div><small class="podcast-form-note">${esc(podcast_styles_ui.find(item => item[0] === podcast_style)?.[2] || '')}. Your script and saved episode are kept in your library.</small></form>${podcast_busy || podcast_status ? `<div class="podcast-progress ${podcast_busy ? 'active' : ''}" role="status" aria-live="polite"><p>${esc(podcast_status || (podcast_busy ? 'Preparing your script…' : 'Ready to listen.'))}</p><div class="podcast-progress-track" aria-hidden="true"><i style="width:${podcast_progress}%"></i></div></div>` : ''}${podcast_error ? `<p role="alert" class="podcast-error">${esc(podcast_error)}</p>` : ''}${podcast_data ? `<article class="podcast-episode"><div class="audio-player"><div class="audio-art texture-surface">${icon('audio', 30)}</div><div class="audio-info"><div class="podcast-meta"><span class="podcast-chip">${esc(podcast_style_label(podcast_style))}</span><span class="podcast-chip">${esc(podcast_length_label(podcast_length))}</span><span>${podcast_data.segments.length} segments · ~${Math.max(1, Math.round(podcast_words() / 150))} min read</span></div><h2>${esc(podcast_data.title)}</h2><p>${esc(podcast_data.summary)}</p>${podcast_file ? `<audio id="podcastAudio" controls preload="metadata" src="${esc(podcast_file)}">Your browser does not support audio playback.</audio><div class="podcast-player-actions"><div class="podcast-rate-group" role="group" aria-label="Playback speed">${[0.8, 1, 1.25, 1.5].map(rate => `<button type="button" class="podcast-rate ${podcast_rate === rate ? 'active' : ''}" data-podcast-rate="${rate}" aria-pressed="${podcast_rate === rate}">${rate}×</button>`).join('')}</div><a class="action secondary" href="${esc(podcast_file)}" download>${icon('download', 16)}<span>Download audio</span></a></div>` : ''}</div></div><div class="podcast-transcript-head"><div><h2>Transcript</h2><p>${podcast_data.segments.length} speaker turns · ${podcast_words()} words</p></div><div class="podcast-transcript-actions"><button class="action secondary" type="button" data-podcast-copy-transcript>${icon('notes', 16)}<span>Copy</span></button><button class="action secondary" type="button" data-podcast-download-transcript>${icon('download', 16)}<span>Download .txt</span></button></div></div><label class="podcast-transcript-search"><span class="sr-only">Search transcript</span>${icon('search', 16)}<input type="search" id="podcastTranscriptSearch" placeholder="Search this transcript…" value="${esc(podcast_transcript_query)}"></label><div class="podcast-transcript" id="podcastTranscript">${podcast_data.segments.map((segment, index) => `<div class="podcast-segment ${segment.spk === 'A' ? 'speaker-a' : 'speaker-b'}" data-podcast-segment><div class="podcast-segment-head"><span class="podcast-speaker">Speaker ${esc(segment.spk)}</span><span>${String(index + 1).padStart(2, '0')}</span></div><p>${esc(segment.md)}</p></div>`).join('')}</div><p class="podcast-transcript-empty" id="podcastTranscriptEmpty" hidden>No transcript lines match that search.</p></article>` : ''}${podcast_saved_library()}</div>`);
const filter_podcast_transcript = () => {
  const query = podcast_transcript_query.trim().toLowerCase();
  let shown = 0;
  for (const segment of document.querySelectorAll('[data-podcast-segment]')) {
    const match = !query || segment.textContent.toLowerCase().includes(query);
    segment.hidden = !match;
    if (match) shown++;
  }
  const empty = document.getElementById('podcastTranscriptEmpty');
  if (empty) empty.hidden = shown > 0;
};
const filter_podcast_library = () => {
  const query = podcast_library_query.trim().toLowerCase();
  let shown = 0;
  for (const row of document.querySelectorAll('[data-podcast-saved-item]')) {
    const match = !query || row.textContent.toLowerCase().includes(query);
    row.hidden = !match;
    if (match) shown++;
  }
};
const download_text_file = (name, text) => {
  if (typeof Blob !== 'function' || typeof URL.createObjectURL !== 'function') { toast('Downloads are unavailable in this browser.'); return; }
  const url = URL.createObjectURL(new Blob([text], { type: 'text/plain;charset=utf-8' }));
  const link = document.createElement('a');
  link.href = url; link.download = name; link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
};
document.addEventListener('input', event => {
  if (event.target.form?.id === 'livePodcastForm' && event.target.name === 'topic') podcast_topic = event.target.value;
  if (event.target.id === 'podcastTranscriptSearch') { podcast_transcript_query = String(event.target.value || ''); filter_podcast_transcript(); }
  if (event.target.id === 'podcastLibrarySearch') { podcast_library_query = String(event.target.value || ''); filter_podcast_library(); }
});
document.addEventListener('change', event => {
  if (event.target.form?.id !== 'livePodcastForm') return;
  if (event.target.name === 'style') { podcast_style = podcast_styles_ui.some(item => item[0] === event.target.value) ? event.target.value : 'explainer'; if (state.route === 'podcast') render({ keep: true }); }
  if (event.target.name === 'length') { podcast_length = podcast_lengths_ui.some(item => item[0] === event.target.value) ? event.target.value : 'standard'; if (state.route === 'podcast') render({ keep: true }); }
});
document.addEventListener('click', event => {
  const button = event.target?.closest?.('button');
  if (!button) return;
  if (button.dataset.podcastRate) {
    const rate = Number(button.dataset.podcastRate);
    if (!Number.isFinite(rate) || rate <= 0 || rate > 3) return;
    podcast_rate = rate;
    const audio = document.getElementById('podcastAudio');
    if (audio) audio.playbackRate = rate;
    for (const chip of document.querySelectorAll('[data-podcast-rate]')) {
      const active = Number(chip.dataset.podcastRate) === rate;
      chip.classList.toggle('active', active); chip.setAttribute('aria-pressed', String(active));
    }
    return;
  }
  if (button.dataset && 'podcastCopyTranscript' in button.dataset) {
    const text = podcast_transcript_text();
    if (!text) return;
    if (!navigator.clipboard?.writeText) { toast('Clipboard is unavailable in this browser.'); return; }
    void navigator.clipboard.writeText(text).then(() => toast('Transcript copied.')).catch(() => toast('Could not copy the transcript.'));
    return;
  }
  if (button.dataset && 'podcastDownloadTranscript' in button.dataset) {
    if (podcast_data) download_text_file(`${podcast_data.title.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60) || 'podcast'}-transcript.txt`, podcast_transcript_text());
    return;
  }
  if (button.dataset.openPodcast) {
    const id = button.dataset.openPodcast;
    if (podcast_busy || podcast_opening || !/^[a-f0-9-]{36}$/i.test(id)) return;
    podcast_opening = id; podcast_error = ''; if (state.route === 'podcast') render({ keep: true });
    void (async () => {
      try {
        await ensure_session();
        const response = await fetch(`/podcast/${encodeURIComponent(id)}`, { cache: 'no-store' });
        if (!response.ok) throw new Error(response.status === 404 ? 'This saved episode has no transcript metadata.' : 'Could not open this saved podcast.');
        const payload = await response.json(), record = payload.podcast;
        if (!record || !record.script || typeof record.script.title !== 'string' || typeof record.script.summary !== 'string' || !Array.isArray(record.script.segments) || !record.script.segments.length || record.script.segments.length > 16 || !record.script.segments.every(item => item && ['A', 'B'].includes(item.spk) && typeof item.md === 'string')) throw new Error('Could not read this saved podcast.');
        podcast_data = { title: record.script.title, summary: record.script.summary, segments: record.script.segments };
        podcast_file = saved_path('podcast', id); podcast_topic = record.topic || ''; podcast_style = podcast_styles_ui.some(item => item[0] === record.style) ? record.style : 'explainer'; podcast_length = podcast_lengths_ui.some(item => item[0] === record.length) ? record.length : 'standard'; podcast_status = 'Playing saved episode.'; podcast_progress = 100; podcast_transcript_query = '';
      } catch (error) { podcast_error = error instanceof Error ? error.message : 'Could not open this saved podcast.'; }
      finally { podcast_opening = ''; if (state.route === 'podcast') render({ resetScroll: true }); }
    })();
  }
});
document.addEventListener('submit', event => {
  if (event.target.id !== 'livePodcastForm') return;
  event.preventDefault();
  const form = new FormData(event.target);
  const topic = String(form.get('topic') || '').trim();
  const style = podcast_styles_ui.some(item => item[0] === form.get('style')) ? form.get('style') : podcast_style;
  const length = podcast_lengths_ui.some(item => item[0] === form.get('length')) ? form.get('length') : podcast_length;
  if (!topic || podcast_busy) return;
  podcast_topic = topic; podcast_style = style; podcast_length = length; podcast_busy = true; podcast_data = null; podcast_file = ''; podcast_error = ''; podcast_status = 'Preparing your script…'; podcast_progress = 0; podcast_transcript_query = ''; render({ keep: true });
  void (async () => {
    try {
      await ensure_session();
      const response = await fetch('/podcast', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ topic, style, length }) });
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
          if (value.type === 'audio_progress' && Number.isInteger(value.i) && Number.isInteger(value.len) && value.len > 0) { podcast_progress = Math.max(0, Math.min(100, Math.round((value.i + 1) / value.len * 100))); podcast_status = `Recording part ${value.i + 1} of ${value.len}…`; }
          if (value.type === 'audio') {
            if (value.file !== `/podcast/download/${job.pid}/podcast.mp3`) throw new Error('invalid audio');
            received = true; podcast_file = value.file; podcast_progress = 100; podcast_status = 'Ready to listen.'; void load_saved('podcast');
          }
          if (value.type === 'error') { failed = true; podcast_error = value.error === 'storage full' ? 'Generated-file storage is full. Delete saved files or contact the administrator.' : 'Could not generate the podcast. Check your model and speech settings.'; podcast_status = ''; podcast_progress = 0; }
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
  const form = `<form id="liveExamForm" class="inline-form exam-form"><label>Choose an exam <select name="exam" ${exam_busy || (!!exam_data && !q.finished) ? 'disabled' : ''}><option value="">Choose an exam</option>${exam_definitions.map(item => `<option value="${esc(item.id)}" ${item.id === exam_selected ? 'selected' : ''}>${esc(item.name)}</option>`).join('')}</select></label><button class="action primary" type="submit" ${!exam_selected || exam_busy || (!!exam_data && !q.finished) ? 'disabled' : ''}>${exam_busy ? 'Generating…' : exam_data ? 'Generate another' : 'Generate exam'}</button></form>`;
  if (!current) return page(back() + `<div class="practice-shell">${head('ExamLab', 'Practice under a timer and review your answers. Your attempt lasts while this page stays open.')}${form}${exam_error ? `<p role="alert">${esc(exam_error)}</p>` : ''}${exam_loading ? '<p role="status">Loading exams…</p>' : !exam_definitions.length ? '<p>No exam definitions are available.</p>' : ''}${exam_busy ? '<p role="status">Creating your exam…</p>' : ''}</div>`);
  const answered = Object.keys(q.answers).length, score = questions.filter((item, i) => q.answers[i] === item.correct - 1).length;
  if (q.finished) return page(back() + `<div class="practice-shell">${head('Session complete', exam_data.name)}${form}${exam_error ? `<p role="alert">${esc(exam_error)}</p>` : ''}<div class="result-panel texture-surface"><div><div class="result-number">${score}<span style="font-size:.5em;color:#aaa">/${questions.length}</span></div><p>${answered} answered</p></div></div><h2 class="section-title">Review your answers</h2><div class="list quiz-review">${questions.map((item, i) => `<div class="row ${q.answers[i] === item.correct - 1 ? 'is-right' : 'is-wrong'}"><span class="quiz-mark">${icon(q.answers[i] === item.correct - 1 ? 'check' : 'close', 15)}</span><span class="grow"><h3>${esc(item.question)}</h3><p>Your answer: ${esc(q.answers[i] === undefined ? 'Unanswered' : item.options[q.answers[i]])}<br>Correct: ${esc(item.options[item.correct - 1])}<br>${esc(item.explanation)}</p></span></div>`).join('')}</div></div>`);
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
reminder_notice.append(reminder_message, reminder_dismiss);
if ($('main')?.before) $('main').before(reminder_notice); else document.body.append(reminder_notice);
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
  if (report_busy && !report_data) return `<div class="report-sheet report-pending" aria-hidden="true">${'<i></i>'.repeat(9)}</div>`;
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
  return `<section class="studio-saved"><div class="studio-saved-head"><h2>Saved reports</h2>${report_saved_loading ? '<span>Loading…</span>' : ''}</div>${report_saved_error ? `<p role="alert">${esc(report_saved_error)}</p><button class="action secondary" data-studio="report-refresh">Try again</button>` : ''}${rows || (!report_saved_loading && !report_saved_error ? '<p class="learning-empty">Reports you generate are saved to your account and appear here.</p>' : '')}</section>`;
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
  return page(back() + head('Video overview', 'Turn a topic into a narrated slide deck', actions) + `<div class="video-studio">${form}${video_busy ? `<div class="video-busy" role="status">${pixel_loader_markup()}<span>Writing slides and narration…</span></div>` : ''}${video_error ? `<p role="alert">${esc(video_error)}</p>` : ''}${video_busy && !video_data ? '' : video_stage()}${video_saved_view()}</div>`);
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
const focus_percent = () => focus_session ? Math.max(0, Math.min(100, (Date.now() - Number(focus_session.startedAt)) / (Number(focus_session.endsAt) - Number(focus_session.startedAt)) * 100)) : 0;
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
  save_focus(); run_focus();
  if (state.route === 'learning') render({ keep: true });
};
const run_focus = () => {
  stop_focus_interval();
  focus_interval = setInterval(() => {
    if (!focus_session) return;
    const clock = document.getElementById('focusClock');
    if (clock) clock.textContent = focus_clock();
    const track = document.getElementById('focusTrack');
    if (track) track.style.width = `${focus_percent()}%`;
    if (Date.now() >= Number(focus_session.endsAt)) finish_focus(true);
  }, 1000);
};
if (focus_session) run_focus();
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
  if (!profile) return page(back() + head('Learning profile', 'Personalised study powered by LongMemory') + (learning_loading ? practice_loading('Loading your learning profile…', 3) : '') + (learning_error ? `<p role="alert">${esc(learning_error)}</p><button class="action secondary" data-studio="learning-refresh">Try again</button>` : ''));
  const d = learning_draft, mastery = profile.mastery, weak = profile.weakTopics, recommendations = profile.recommendations, events = profile.events;
  const form = `<form id="studioLearningForm" class="live-card-form learning-form"><label>Learning goal<textarea class="editor" name="goal" maxlength="600" placeholder="What are you working towards?" ${learning_saving ? 'disabled' : ''}>${esc(d.goal)}</textarea></label><div class="live-form-row"><label>Level<select name="level" ${learning_saving ? 'disabled' : ''}>${learning_levels.map(([value, label]) => `<option value="${value}" ${d.level === value ? 'selected' : ''}>${label}</option>`).join('')}</select></label><label>Preferred format<select name="format" ${learning_saving ? 'disabled' : ''}>${learning_formats.map(([value, label]) => `<option value="${value}" ${d.format === value ? 'selected' : ''}>${label}</option>`).join('')}</select></label></div><div class="live-form-row"><label>Preferred style<input name="style" maxlength="300" value="${esc(d.style)}" placeholder="e.g. worked examples, short steps" ${learning_saving ? 'disabled' : ''}></label><label>Daily goal<input name="daily_goal" type="number" min="1" max="500" value="${esc(d.daily_goal)}" ${learning_saving ? 'disabled' : ''}></label></div><label class="check"><input type="checkbox" name="personalize" ${d.personalize ? 'checked' : ''} ${learning_saving ? 'disabled' : ''}> Personalise answers with this profile</label><button class="action primary" type="submit" ${learning_saving ? 'disabled' : ''}>${learning_saving ? 'Saving…' : 'Save preferences'}</button><small>Turning personalisation off keeps your profile but stops reports, videos and chat from reading it.</small></form>`;
  const mastery_rows = mastery.length ? mastery.map(item => {
    const pct = Math.round(Math.max(0, Math.min(1, Number(item.accuracy) || 0)) * 100);
    return `<div class="mastery-row"><div class="mastery-top"><strong>${esc(item.topic)}</strong><span>${pct}% · ${esc(item.correct)}/${esc(item.total)}</span></div><div class="mastery-track" role="progressbar" aria-label="${esc(item.topic)} mastery" aria-valuenow="${pct}" aria-valuemin="0" aria-valuemax="100"><i style="width:${pct}%"></i></div></div>`;
  }).join('') : '';
  const weak_html = weak.length ? weak.map(item => `<span class="weak-chip">${esc(item.topic)} <b>${Math.round((Number(item.accuracy) || 0) * 100)}%</b></span>`).join('') : '';
  const recommendation_html = recommendations.length ? `<ol class="learning-recommendations">${recommendations.map(item => `<li>${esc(item)}</li>`).join('')}</ol>` : '';
  const event_html = events.length ? events.slice(0, 12).map(learning_event_row).join('') : '';
  const activity = profile.activity;
  const max_activity = Math.max(1, activity.goal, ...activity.days.map(day => day.count));
  const goal_pct = Math.min(100, Math.round((activity.today / Math.max(1, activity.goal)) * 100));
  const idle = !activity.today && !activity.days.some(day => day.count > 0);
  const activity_bars = activity.days.map((day, i) => `<span class="activity-day ${day.count > 0 ? 'active' : ''} ${i === activity.days.length - 1 ? 'is-today' : ''}" title="${esc(day.date)}: ${esc(day.count)} point${day.count === 1 ? '' : 's'}"><i style="height:${day.count > 0 ? Math.max(8, Math.round((day.count / max_activity) * 100)) : 0}%"></i><small>${esc(day.date.slice(8))}</small></span>`).join('');
  const activity_section = `<section class="learning-section learning-activity"><div class="learning-section-head"><h2>Daily momentum</h2><span>${activity.streak ? `${esc(activity.streak)} day streak · best ${esc(activity.best_streak)}` : activity.best_streak ? `Best streak ${esc(activity.best_streak)} days` : ''}</span></div><div class="activity-goal"><strong>${esc(activity.today)} / ${esc(activity.goal)}</strong><span>${activity.today >= activity.goal ? 'Daily goal reached' : 'Study points today'}</span></div><div class="mastery-track" role="progressbar" aria-label="Daily goal" aria-valuenow="${goal_pct}" aria-valuemin="0" aria-valuemax="100"><i style="width:${goal_pct}%"></i></div>${idle ? '<p class="learning-empty">Finish a quiz, a card review or a focus block and your first day shows up here.</p>' : `<div class="activity-days" aria-label="Study activity over the last 14 days">${activity_bars}</div>`}</section>`;
  const focus_section = `<section class="learning-section learning-focus ${focus_session ? 'is-running' : ''}"><div class="learning-section-head"><h2>Focus timer</h2><span>${focus_session ? `${esc(focus_session.minutes)} min block` : ''}</span></div><strong class="focus-clock" id="focusClock">${esc(focus_clock())}</strong>${focus_session ? `<div class="mastery-track" aria-hidden="true"><i id="focusTrack" style="width:${focus_percent()}%"></i></div><button class="action secondary" data-studio="focus-stop">Stop &amp; log time</button>` : `<p class="learning-empty">Finished minutes are saved to your profile.</p><button class="action secondary" data-studio="focus-start">Start 25-min focus</button>`}</section>`;
  const has_profile = events.length || d.goal || d.style || d.level || d.format;
  return page(back() + head('Learning profile', 'Personalised study powered by LongMemory', `<div class="studio-actions"><button class="action secondary" data-studio="learning-refresh" ${learning_loading ? 'disabled' : ''}>${learning_loading ? 'Refreshing…' : 'Refresh'}</button></div>`) + (learning_error ? `<p role="alert">${esc(learning_error)}</p>` : '') + `<div class="learning-grid">
    <div class="learning-insights">
      ${activity_section}
      ${mastery.length || weak.length || recommendations.length || events.length ? '' : `<section class="learning-section learning-start"><h2>Nothing recorded yet</h2><p class="learning-empty">Practise once and this page fills in your mastery, the topics that need work and what to study next.</p><div class="studio-actions"><button class="action primary" data-route="quiz">${icon('quiz', 17)}<span>Take a quiz</span></button><button class="action secondary" data-route="cards">${icon('card', 17)}<span>Review flashcards</span></button></div></section>`}
      ${mastery.length ? `<section class="learning-section"><div class="learning-section-head"><h2>Mastery</h2><span>${mastery.length} topic${mastery.length === 1 ? '' : 's'}</span></div>${mastery_rows}</section>` : ''}
      ${weak.length ? `<section class="learning-section"><div class="learning-section-head"><h2>Needs attention</h2></div><div class="weak-list">${weak_html}</div></section>` : ''}
      ${recommendations.length ? `<section class="learning-section"><div class="learning-section-head"><h2>Recommended next</h2></div>${recommendation_html}</section>` : ''}
      ${events.length ? `<section class="learning-section"><div class="learning-section-head"><h2>Recent activity</h2></div><div class="learning-events">${event_html}</div></section>` : ''}
    </div>
    <div class="learning-side">
      ${focus_section}
      <section class="learning-panel"><h2>How you learn</h2>${form}</section>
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
    if (document.querySelector('#main .deck-done')) render({ keep: true });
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
  return `<button class="control model-switch" type="button" data-model-switcher aria-haspopup="menu" aria-expanded="${model_picker_open}" title="${esc(title)}" aria-label="${esc(title)}">${mark}<span class="model-switch-label">${esc(label)}</span>${icon('down', 12)}</button>`;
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
  if (models_loaded && !force && models_data) return;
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
  if (route === 'models' && !models_loading && (!models_loaded || (!models_data && !models_provider))) void load_models_page();
};
if (state.route === 'models' && !models_loading && (!models_loaded || (!models_data && !models_provider))) void load_models_page();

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
      <button type="button" class="model-picker-provider ${open ? 'open' : ''} ${provider.selected ? 'selected' : ''}" data-picker-provider="${esc(provider.id)}" role="menuitem" aria-expanded="${open}">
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
    return `<button type="button" class="model-picker-model ${active ? 'active' : ''}" data-picker-model="${esc(model.id)}" data-picker-model-provider="${esc(provider.id)}" ${model_picker_busy ? 'disabled' : ''} role="menuitemradio" aria-checked="${active}">
      <span class="model-picker-model-copy"><strong>${esc(name)}</strong>${name !== model.id ? `<small>${esc(model.id)}</small>` : ''}</span>
      <span class="model-source ${esc(model.source)}">${esc(model_source_labels[model.source] || model.source)}</span>
      <span class="model-picker-check" aria-hidden="true">${active ? icon('check', 13) : ''}</span>
    </button>`;
  }).join('');
  return `${data?.remoteError ? `<p class="model-picker-warning">Live provider list unavailable: ${esc(data.remoteError)}</p>` : ''}<div class="model-picker-options">${rows}</div>`;
}
function position_model_picker() {
  const host = document.getElementById('modelPicker');
  const trigger = document.querySelector('[data-model-switcher]');
  if (!host || !trigger) return;
  const rect = trigger.getBoundingClientRect();
  host.style.setProperty('--picker-left', `${Math.round(rect.left)}px`);
  host.style.setProperty('--picker-bottom', `${Math.round(window.innerHeight - rect.top + 8)}px`);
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
  const previous = document.activeElement;
  const focusKey = host.contains(previous) ? (
    previous.id === 'modelPickerSearch' ? 'search' :
    previous.dataset.pickerModel ? `model:${previous.dataset.pickerModelProvider}:${previous.dataset.pickerModel}` :
    previous.dataset.pickerProvider ? `provider:${previous.dataset.pickerProvider}` :
    previous.dataset.pickerAction ? `action:${previous.dataset.pickerAction}` : ''
  ) : '';
  document.querySelector('[data-model-switcher]')?.setAttribute('aria-expanded', 'true');
  const activeId = models_summary?.activeProvider || '';
  const activeLabel = activeId ? `${provider_name(activeId)}${models_summary?.activeModel ? ` · ${models_summary.activeModel}` : ''}` : 'Not selected';
  host.innerHTML = `<div class="model-picker-scrim" data-picker-close></div>
    <section class="model-picker-panel" role="menu" aria-label="Choose a chat model">
      <header class="model-picker-head"><h2>Chat model</h2><button type="button" class="icon-button" data-picker-close aria-label="Close model picker">${icon('close', 16)}</button></header>
      <label class="model-picker-search">${icon('search', 15)}<input id="modelPickerSearch" type="search" value="${esc(model_picker_filter)}" placeholder="Search models" aria-label="Search providers or models" autocomplete="off"></label>
      ${model_picker_error ? `<p class="model-picker-error" role="alert">${esc(model_picker_error)}</p>` : ''}
      <div class="model-picker-list" id="modelPickerList">${model_picker_list_markup()}</div>
      <footer class="model-picker-foot"><span title="${esc(activeLabel)}">Active: <strong>${esc(activeLabel)}</strong></span><button type="button" class="model-picker-settings" data-picker-action="settings" aria-label="Manage providers">${icon('settings', 14)}<span class="sr-only">Manage providers</span></button></footer>
    </section>`;
  position_model_picker();
  if (focusKey === 'search') host.querySelector('#modelPickerSearch')?.focus({ preventScroll: true });
  else if (focusKey.startsWith('model:')) {
    const value = focusKey.slice(6), separator = value.indexOf(':');
    const provider = value.slice(0, separator), model = value.slice(separator + 1);
    const item = Array.from(host.querySelectorAll('[data-picker-model]')).find(el => el.dataset.pickerModelProvider === provider && el.dataset.pickerModel === model);
    item?.focus({ preventScroll: true });
  } else if (focusKey.startsWith('provider:')) {
    host.querySelector(`[data-picker-provider="${CSS.escape(focusKey.slice(9))}"]`)?.focus({ preventScroll: true });
  } else if (focusKey.startsWith('action:')) {
    host.querySelector(`[data-picker-action="${CSS.escape(focusKey.slice(7))}"]`)?.focus({ preventScroll: true });
  }
}
function open_model_picker() {
  if (model_picker_open) { close_model_picker(); return; }
  if (typeof closeMenu === 'function') closeMenu();
  model_picker_restore_focus = document.querySelector('[data-model-switcher]');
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
  const trigger = model_picker_restore_focus?.isConnected
    ? model_picker_restore_focus
    : document.querySelector('[data-model-switcher]');
  model_picker_restore_focus = null;
  model_picker_open = false;
  model_picker_filter = '';
  model_picker_error = '';
  model_picker_busy = false;
  document.getElementById('modelPicker')?.remove();
  trigger?.setAttribute('aria-expanded', 'false');
  trigger?.focus({ preventScroll: true });
}
window.addEventListener('resize', position_model_picker);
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
  const tabs = [
    ['appearance', 'Appearance', 'settingsAppearancePanel'],
    ['providers', 'AI providers', 'settingsProvidersPanel'],
    ['instructions', 'Instructions', 'settingsInstructionsPanel'],
    ['usage', 'Token usage', 'settingsUsagePanel'],
    ['cost', 'Estimated cost', 'settingsCostPanel']
  ];
  return `<div class="settings-tabs" role="tablist" aria-label="Settings sections">${tabs.map(([id, label, panel]) => {
    const tab_id = 'settingsTab' + id.charAt(0).toUpperCase() + id.slice(1);
    return `<button type="button" role="tab" id="${tab_id}" aria-selected="${settings_tab === id}" aria-controls="${panel}" class="${settings_tab === id ? 'active' : ''}" data-settings-tab="${id}">${label}</button>`;
  }).join('')}</div>`;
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
  const panelBody = panel.querySelector('#settingsAppearancePanel');
  if (panelBody && !panelBody.querySelector('.chat-loader-settings')) {
    const anchor = Array.from(panelBody.querySelectorAll('.settings-label')).find(label => label.textContent.trim() === 'Background material');
    const holder = document.createElement('div');
    holder.innerHTML = chat_loader_settings_markup();
    const section = holder.firstElementChild;
    if (section) {
      if (anchor) anchor.before(section);
      else panelBody.append(section);
    }
  }
  mount_chat_loaders(panel);
}
function chat_loader_settings_markup() {
  return `<div class="chat-loader-settings"><div class="settings-label">Chat loader</div><p class="chat-loader-hint">Animation shown while PageLM searches your sources and writes.</p><div class="loader-options" role="group" aria-label="Chat loader">${chat_loaders.map(item => `<button type="button" class="loader-option${prefs.loader === item.id ? ' active' : ''}" data-loader-choice="${item.id}" aria-pressed="${prefs.loader === item.id}"><span class="loader-option-stage">${chat_loader_markup(item.id, 'generating', { preview: true })}</span><span class="loader-option-meta"><b>${esc(item.name)}</b><i>${item.id}</i></span></button>`).join('')}</div></div>`;
}
function set_chat_loader(id) {
  if (!chat_loaders.some(item => item.id === id)) return;
  prefs.loader = id;
  save();
  const panel = $('dialog');
  if (!panel) return;
  for (const el of panel.querySelectorAll('[data-loader-choice]')) {
    const selected = el.dataset.loaderChoice === id;
    el.classList.toggle('active', selected);
    el.setAttribute('aria-pressed', String(selected));
  }
  if (state.route === 'learn') render({ keep: true });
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

let tts_data = null, tts_loaded = false, tts_loading = false, tts_busy = false, tts_error = '', tts_provider_id = '', tts_values = {};
function tts_provider_meta(id = tts_provider_id) {
  return (tts_data?.providers || []).find(item => item.id === id) || null;
}
function reset_tts_values(meta = tts_provider_meta()) {
  tts_values = {};
  for (const field of meta?.fields || []) tts_values[field.key] = field.secret ? '' : (meta.values?.[field.key] || '');
}
function sync_tts_fields() {
  document.querySelectorAll?.('#liveTtsForm [data-tts-field]').forEach(input => {
    tts_values[input.dataset.ttsField] = input.value || '';
  });
}
async function load_tts_settings(force = false) {
  if (tts_loading || (tts_loaded && !force && tts_data)) return;
  tts_loading = true;
  tts_error = '';
  if (settings_providers_open()) draw_settings_providers_dialog();
  try {
    const response = await fetch('/api/v1/tts', { cache: 'no-store' });
    const data = await response.json().catch(() => null);
    if (!response.ok || !data?.success || !data.data) throw new Error(model_error_message(data, 'Could not load speech providers.'));
    tts_data = data.data;
    tts_loaded = true;
    const providers = Array.isArray(tts_data.providers) ? tts_data.providers : [];
    if (!providers.some(item => item.id === tts_provider_id)) {
      tts_provider_id = providers.some(item => item.id === tts_data.active) ? tts_data.active : (providers[0]?.id || '');
      reset_tts_values(tts_provider_meta());
    } else if (!Object.keys(tts_values).length) {
      reset_tts_values(tts_provider_meta());
    }
  } catch (error) {
    tts_loaded = true;
    tts_error = error instanceof Error && error.message ? error.message : 'Could not load speech providers.';
  } finally {
    tts_loading = false;
    if (settings_providers_open()) draw_settings_providers_dialog();
  }
}
async function submit_tts() {
  sync_tts_fields();
  const meta = tts_provider_meta();
  if (!meta) { tts_error = 'Choose a speech provider first.'; draw_settings_providers_dialog(); return; }
  tts_busy = true;
  tts_error = '';
  draw_settings_providers_dialog();
  try {
    const response = await fetch('/api/v1/tts', {
      method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ provider: tts_provider_id, values: tts_values })
    });
    const data = await response.json().catch(() => null);
    if (!response.ok || !data?.success || !data.data) throw new Error(model_error_message(data, 'Could not save speech provider.'));
    tts_data = data.data;
    tts_loaded = true;
    reset_tts_values(tts_provider_meta());
    tts_busy = false;
    toast('Speech provider saved.');
  } catch (error) {
    tts_busy = false;
    tts_error = error instanceof Error && error.message ? error.message : 'Could not save speech provider.';
  }
  if (settings_providers_open()) draw_settings_providers_dialog();
}
function tts_settings_markup() {
  if ((tts_loading || !tts_loaded) && !tts_data) {
    return `<section class="settings-speech" aria-labelledby="settingsSpeechTitle"><div class="inline-loading" role="status">${pixel_loader_markup()}<span>Loading speech providers…</span></div></section>`;
  }
  if (tts_error && !tts_data) {
    return `<section class="settings-speech" aria-labelledby="settingsSpeechTitle"><div class="setup-section-head"><div class="setup-section-copy"><h3 id="settingsSpeechTitle">Speech &amp; podcast provider</h3></div></div><div class="setup-error" role="alert">${icon('info', 15)}<span>${esc(tts_error)}</span></div><div class="setup-actions"><button type="button" class="action primary" data-tts-action="retry">${icon('right', 16)}<span>Try again</span></button></div></section>`;
  }
  if (!tts_data) return '';
  const providers = Array.isArray(tts_data.providers) ? tts_data.providers : [];
  const meta = tts_provider_meta();
  const cards = providers.map(provider => {
    const active = provider.id === tts_provider_id;
    return `<button type="button" role="radio" aria-checked="${active}" tabindex="${active ? '0' : '-1'}" class="setup-provider ${active ? 'active' : ''}" data-tts-provider="${esc(provider.id)}">
      ${setup_provider_mark({ id: provider.id, label: provider.label })}
      <span class="setup-provider-copy"><strong>${esc(provider.label || provider.id)}</strong><small class="${provider.configured ? 'ready' : ''}">${provider.configured ? 'Configured' : 'Needs setup'}</small></span>
      ${active ? '<span class="setup-provider-check" aria-hidden="true">✓</span>' : ''}
    </button>`;
  }).join('');
  const fields = (meta?.fields || []).map(field => {
    const value = tts_values[field.key] ?? (field.secret ? '' : (meta.values?.[field.key] || ''));
    const saved = field.secret && meta.values?.[`${field.key}Set`];
    const placeholder = saved ? 'Saved — leave blank to keep' : (field.placeholder || '');
    return `<label class="setup-field"><span>${esc(field.label || field.key)}${field.required ? ' <em aria-hidden="true">*</em>' : ''}</span><input type="${field.secret ? 'password' : 'text'}" name="${esc(field.key)}" data-tts-field="${esc(field.key)}" value="${esc(field.secret ? '' : value)}" placeholder="${esc(placeholder)}" autocomplete="${field.secret ? 'new-password' : 'off'}" ${field.required ? 'required' : ''} ${tts_busy ? 'disabled' : ''}><small class="setup-field-hint">${esc(field.hint || (saved ? 'A key is already saved. Leave blank to keep it.' : ''))}</small></label>`;
  }).join('');
  return `<section class="settings-speech" aria-labelledby="settingsSpeechTitle">
    <div class="setup-section-head">
      <div class="setup-section-copy"><h3 id="settingsSpeechTitle">Speech &amp; podcast provider</h3><p>Choose the text-to-speech provider used for podcast audio. Credentials are written to <code>.env</code> and never shown again.</p></div>
      ${meta ? `<span class="setup-state ${meta.configured ? 'ready' : ''}"><span class="setup-state-dot" aria-hidden="true"></span>${meta.configured ? 'Configured' : 'Needs setup'}</span>` : ''}
    </div>
    <p class="settings-tab-lead">Active provider: <strong>${esc(providers.find(item => item.id === tts_data.active)?.label || tts_data.active || 'edge')}</strong></p>
    ${tts_loading ? `<div class="inline-loading" role="status">${pixel_loader_markup()}<span>Refreshing speech providers…</span></div>` : ''}
    <div class="setup-provider-grid settings-speech-grid" role="radiogroup" aria-label="Speech providers">${cards}</div>
    ${meta ? `<form id="liveTtsForm" class="settings-speech-form" autocomplete="off">
      <div class="settings-speech-head"><strong>${esc(meta.label)}</strong><small>${esc(meta.description || '')}</small></div>
      ${tts_error ? `<div class="setup-error" role="alert">${icon('info', 15)}<span>${esc(tts_error)}</span></div>` : ''}
      <div class="setup-field-grid">${fields}</div>
      <div class="setup-actions"><button class="action primary" type="submit" ${tts_busy ? 'disabled' : ''}>${tts_busy ? 'Saving…' : 'Save speech provider'}</button></div>
    </form>` : ''}
  </section>`;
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
    ${tts_settings_markup()}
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
  settings_tab = ['appearance', 'providers', 'instructions', 'usage', 'cost'].includes(tab) ? tab : 'appearance';
  if (settings_tab === 'appearance') {
    if (!already_drawn) prior_dialog('settings');
    decorate_appearance_dialog();
    return;
  }
  if (settings_tab === 'instructions') {
    draw_settings_instructions_dialog();
    void load_instructions_data();
    return;
  }
  if (settings_tab === 'usage' || settings_tab === 'cost') {
    usage_error = '';
    if (settings_tab === 'usage') draw_settings_usage_dialog(); else draw_settings_cost_dialog();
    void load_usage_data();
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
  void load_tts_settings();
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
function settings_tool_open(tab) {
  return state.dialog === 'settings' && settings_tab === tab && $('overlay') && !$('overlay').hidden;
}
function draw_settings_tool_panel(tab, body) {
  const panel = $('dialog');
  if (!panel) return;
  const ids = {
    instructions: ['settingsInstructionsPanel', 'settingsTabInstructions'],
    usage: ['settingsUsagePanel', 'settingsTabUsage'],
    cost: ['settingsCostPanel', 'settingsTabCost']
  };
  const [panel_id, tab_id] = ids[tab] || ids.instructions;
  panel.setAttribute('aria-label', 'Settings');
  panel.setAttribute('data-dialog', 'settings');
  panel.setAttribute('data-settings-tab', tab);
  panel.innerHTML = dialogHead('Settings') + settings_tabs_markup() + `<div class="settings-tool-panel" id="${panel_id}" role="tabpanel" aria-labelledby="${tab_id}">${body}</div>`;
}
function settings_loading_panel(title, copy) {
  return `<div class="settings-panel-loading" role="status">${pixel_loader_markup()}<div><strong>${esc(title)}</strong><p>${esc(copy)}</p></div></div>`;
}
function settings_error_panel(message, retry_attr) {
  return `<div class="setup-error" role="alert">${icon('info', 15)}<span>${esc(message)}</span></div><div class="setup-actions"><button type="button" class="action primary" ${retry_attr}>${icon('right', 16)}<span>Try again</span></button></div>`;
}
function settings_instructions_markup() {
  if (!instructions_data) {
    if (instructions_error && !instructions_loading) return settings_error_panel(instructions_error, 'data-instructions-retry');
    return settings_loading_panel('Loading custom instructions…', 'Checking your saved instructions and templates.');
  }
  const active_text = instructions_draft_text.trim();
  const templates = Array.isArray(instructions_templates) ? instructions_templates : [];
  return `<div class="settings-instructions">
    <p class="settings-tab-lead">Add standing instructions that apply to chats and study responses. Pick a template to start, then edit it to fit how you learn. Required output formats and schemas still take priority.</p>
    <section class="instruction-section">
      <div class="settings-section-head"><div><h3>Instruction templates</h3><p>Select a template to load it into the editor below.</p></div></div>
      <div class="instruction-templates">${templates.map(template => {
        const active = !!active_text && active_text === String(template.text || '').trim();
        return `<button type="button" class="instruction-template${active ? ' active' : ''}" data-instruction-template="${esc(template.id)}" aria-pressed="${active}" ${instructions_busy ? 'disabled' : ''}><strong>${esc(template.title)}</strong><small>${esc(template.description)}</small></button>`;
      }).join('')}</div>
    </section>
    <section class="instruction-editor">
      <div class="instruction-editor-head"><div><h3>Your custom instructions</h3><p>Up to 8,000 characters. Saved on this PageLM server and added to future model requests.</p></div><label class="instruction-toggle"><input type="checkbox" data-instruction-enabled ${instructions_draft_enabled ? 'checked' : ''} ${instructions_busy ? 'disabled' : ''}><span>Enabled</span></label></div>
      <textarea data-instruction-text maxlength="8000" placeholder="Example: Explain each concept with a concrete everyday example before defining the technical term." aria-label="Custom instructions" ${instructions_busy ? 'disabled' : ''}>${esc(instructions_draft_text)}</textarea>
      ${instructions_error ? `<p class="settings-inline-error" role="alert">${esc(instructions_error)}</p>` : ''}
      <div class="instruction-footer"><small id="instructionCount">${instructions_draft_text.length} / 8000 characters</small><div class="instruction-actions">${instructions_draft_text ? `<button type="button" class="action secondary" data-instructions-clear ${instructions_busy ? 'disabled' : ''}>Clear</button>` : ''}<button type="button" class="action primary" data-instructions-save ${instructions_busy ? 'disabled' : ''}>${instructions_busy ? `${pixel_loader_markup()}<span>Saving…</span>` : 'Save instructions'}</button></div></div>
      <p class="instruction-note">${instructions_data.settings?.updated ? `Last saved ${esc(new Date(instructions_data.settings.updated).toLocaleString())}.` : 'Instructions have not been saved yet.'}</p>
    </section>
  </div>`;
}
function draw_settings_instructions_dialog() {
  if (!settings_tool_open('instructions')) return;
  draw_settings_tool_panel('instructions', settings_instructions_markup());
}
async function load_instructions_data(force = false) {
  if (instructions_loading) return;
  if (instructions_data && !force) {
    draw_settings_instructions_dialog();
    return;
  }
  instructions_loading = true;
  instructions_error = '';
  draw_settings_instructions_dialog();
  try {
    const response = await fetch('/api/v1/instructions', { cache: 'no-store' });
    const data = await response.json().catch(() => null);
    if (!response.ok || !data?.success || !data.data) throw new Error(model_error_message(data, 'Could not load custom instructions.'));
    instructions_data = data.data;
    instructions_templates = Array.isArray(data.data.templates) ? data.data.templates : [];
    if (!instructions_draft_ready) {
      instructions_draft_text = String(data.data.settings?.text || '');
      instructions_draft_enabled = data.data.settings?.enabled !== false;
      instructions_draft_ready = true;
    }
  } catch (err) {
    instructions_error = err instanceof Error && err.message ? err.message : 'Could not load custom instructions.';
  } finally {
    instructions_loading = false;
    draw_settings_instructions_dialog();
  }
}
function select_instruction_template(id) {
  const template = instructions_templates.find(item => item.id === id);
  if (!template || instructions_busy) return;
  instructions_draft_text = String(template.text || '');
  instructions_draft_enabled = true;
  instructions_draft_ready = true;
  instructions_error = '';
  draw_settings_instructions_dialog();
  $('dialog')?.querySelector('[data-instruction-text]')?.focus({ preventScroll: true });
}
async function save_instructions(enabled_input, text_input) {
  if (instructions_busy) return;
  const enabled = typeof enabled_input === 'boolean' ? enabled_input : instructions_draft_enabled;
  const text = typeof text_input === 'string' ? text_input : instructions_draft_text;
  if (text.length > 8000) {
    instructions_error = 'Custom instructions must be 8000 characters or fewer.';
    draw_settings_instructions_dialog();
    return;
  }
  if (enabled && !text.trim()) {
    instructions_error = 'Write an instruction or choose a template before enabling custom instructions.';
    draw_settings_instructions_dialog();
    return;
  }
  instructions_busy = true;
  instructions_error = '';
  draw_settings_instructions_dialog();
  try {
    const response = await fetch('/api/v1/instructions', {
      method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ enabled, text })
    });
    const data = await response.json().catch(() => null);
    if (!response.ok || !data?.success || !data.data) throw new Error(model_error_message(data, 'Could not save custom instructions.'));
    instructions_data = data.data;
    instructions_templates = Array.isArray(data.data.templates) ? data.data.templates : instructions_templates;
    instructions_draft_text = String(data.data.settings?.text || '');
    instructions_draft_enabled = data.data.settings?.enabled === true;
    instructions_draft_ready = true;
    instructions_busy = false;
    toast(enabled && text.trim() ? 'Custom instructions saved.' : 'Custom instructions cleared.');
    draw_settings_instructions_dialog();
  } catch (err) {
    instructions_busy = false;
    instructions_error = err instanceof Error && err.message ? err.message : 'Could not save custom instructions.';
    draw_settings_instructions_dialog();
  }
}
function clear_instructions() {
  if (instructions_busy) return;
  instructions_draft_text = '';
  instructions_draft_enabled = false;
  instructions_draft_ready = true;
  void save_instructions(false, '');
}
function format_tokens(value) {
  const number = Number(value || 0);
  return (Number.isFinite(number) ? number : 0).toLocaleString('en-US');
}
function format_usd(value) {
  const number = Number(value || 0);
  const safe = Number.isFinite(number) ? number : 0;
  const digits = safe > 0 && safe < 0.01 ? 4 : 2;
  return new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', minimumFractionDigits: digits, maximumFractionDigits: 6 }).format(safe);
}
function usage_provider_label(provider) {
  try { return provider_name(provider) || provider || 'Unknown provider'; }
  catch { return provider || 'Unknown provider'; }
}
function settings_usage_markup() {
  if (!usage_data) {
    if (usage_error && !usage_loading) return settings_error_panel(usage_error, 'data-usage-retry');
    return settings_loading_panel('Loading token usage…', 'Reading the local usage ledger recorded from model requests.');
  }
  const totals = usage_data.totals || {};
  const models = Array.isArray(usage_data.models) ? usage_data.models : [];
  const recent = Array.isArray(usage_data.recent) ? usage_data.recent : [];
  return `<div class="settings-usage">
    <p class="settings-tab-lead">Token usage recorded on this PageLM server from completed chats and study responses. When a provider omits usage data, PageLM estimates the tokens and marks the request.</p>
    <div class="usage-toolbar"><span>${usage_data.generated_at ? `Updated ${esc(new Date(usage_data.generated_at).toLocaleString())}` : ''}</span><button type="button" class="action secondary" data-usage-refresh ${usage_loading ? 'disabled' : ''}>${usage_loading ? `${pixel_loader_markup()}<span>Refreshing…</span>` : 'Refresh'}</button></div>
    ${usage_error ? `<p class="settings-inline-error" role="alert">${esc(usage_error)}</p>` : ''}
    <div class="usage-summary">
      <div class="usage-stat"><span>Total tokens</span><strong>${format_tokens(totals.total_tokens)}</strong><small>All recorded requests</small></div>
      <div class="usage-stat"><span>Input tokens</span><strong>${format_tokens(totals.input_tokens)}</strong><small>Prompts and context</small></div>
      <div class="usage-stat"><span>Output tokens</span><strong>${format_tokens(totals.output_tokens)}</strong><small>Model completions</small></div>
      <div class="usage-stat"><span>Requests</span><strong>${format_tokens(totals.requests)}</strong><small>${Number(totals.estimated_requests || 0) ? `${format_tokens(totals.estimated_requests)} estimated` : 'Provider-reported usage'}</small></div>
    </div>
    <section class="usage-section">
      <div class="settings-section-head"><div><h3>Usage by model</h3><p>Input, output and total tokens grouped by provider and model.</p></div></div>
      ${models.length ? `<div class="usage-table-wrap"><table class="usage-table"><thead><tr><th>Model</th><th>Requests</th><th>Input</th><th>Output</th><th>Total</th></tr></thead><tbody>${models.map(row => `<tr><td><strong>${esc(row.model)}</strong><small>${esc(usage_provider_label(row.provider))}</small>${Number(row.estimated_requests || 0) ? '<span class="usage-badge">estimated tokens</span>' : ''}</td><td>${format_tokens(row.requests)}</td><td>${format_tokens(row.input_tokens)}</td><td>${format_tokens(row.output_tokens)}</td><td><strong>${format_tokens(row.total_tokens)}</strong></td></tr>`).join('')}</tbody></table></div>` : '<p class="learning-empty">No token usage has been recorded yet. Start a chat or use a study tool, then refresh this page.</p>'}
    </section>
    ${recent.length ? `<section class="usage-section"><div class="settings-section-head"><div><h3>Recent requests</h3><p>The latest recorded completions on this server.</p></div></div><div class="usage-recent-list">${recent.slice(0, 12).map(item => `<div class="usage-recent-row"><div><strong>${esc(item.model)}</strong><small>${esc(usage_provider_label(item.provider))} · ${esc(new Date(item.at).toLocaleString())}</small></div><span>${format_tokens(item.total_tokens)} tokens${item.estimated ? ' · estimated' : ''}</span></div>`).join('')}</div></section>` : ''}
  </div>`;
}
function draw_settings_usage_dialog() {
  if (!settings_tool_open('usage')) return;
  draw_settings_tool_panel('usage', settings_usage_markup());
}
function settings_cost_markup() {
  if (!usage_data) {
    if (usage_error && !usage_loading) return settings_error_panel(usage_error, 'data-usage-retry');
    return settings_loading_panel('Loading estimated cost…', 'Reading token usage and saved pricing rates.');
  }
  const totals = usage_data.totals || {};
  const models = Array.isArray(usage_data.models) ? usage_data.models : [];
  const pricing = usage_data.pricing || {};
  const default_rate = pricing.default || { input_per_million: 0.5, output_per_million: 1.5 };
  return `<div class="settings-cost">
    <p class="settings-tab-lead">Estimated model spend in USD, calculated from recorded tokens and editable rates per 1M tokens. Rates begin as reference estimates — adjust them to match your provider invoice.</p>
    <div class="cost-total"><div><span>Estimated total cost</span><strong>${format_usd(totals.estimated_cost_usd)}</strong><small>${format_tokens(totals.total_tokens)} tokens · ${format_tokens(totals.requests)} requests${Number(totals.estimated_requests || 0) ? ` · ${format_tokens(totals.estimated_requests)} estimated` : ''}</small></div><span class="cost-formula">input ÷ 1M × input rate + output ÷ 1M × output rate</span></div>
    ${usage_error ? `<p class="settings-inline-error" role="alert">${esc(usage_error)}</p>` : ''}
    <section class="cost-section">
      <div class="settings-section-head"><div><h3>Model rates</h3><p>USD per 1 million tokens. Saving recalculates the estimate immediately.</p></div><button type="button" class="action secondary" data-usage-refresh ${usage_loading ? 'disabled' : ''}>${usage_loading ? `${pixel_loader_markup()}<span>Refreshing…</span>` : 'Refresh'}</button></div>
      ${models.length ? `<div class="rate-list">${models.map(row => `<form class="rate-row" data-rate-form data-provider="${esc(row.provider)}" data-model="${esc(row.model)}" autocomplete="off"><div class="rate-model"><strong>${esc(row.model)}</strong><small>${esc(usage_provider_label(row.provider))} · ${format_tokens(row.total_tokens)} tokens · ${format_usd(row.cost_usd)}${row.custom_rate ? ' · custom rate' : ' · reference rate'}</small></div><label>Input / 1M<input type="number" name="input_per_million" min="0" max="10000" step="0.01" value="${esc(row.input_per_million)}" required ${pricing_busy ? 'disabled' : ''}></label><label>Output / 1M<input type="number" name="output_per_million" min="0" max="10000" step="0.01" value="${esc(row.output_per_million)}" required ${pricing_busy ? 'disabled' : ''}></label><div class="rate-actions"><button type="submit" class="action primary" data-pricing-save ${pricing_busy ? 'disabled' : ''}>Save</button>${row.custom_rate ? `<button type="button" class="action secondary" data-pricing-reset ${pricing_busy ? 'disabled' : ''}>Reset</button>` : ''}</div></form>`).join('')}</div>` : '<p class="learning-empty">No model usage yet. Your first recorded response will appear here with an estimated cost.</p>'}
    </section>
    <section class="cost-section">
      <div class="settings-section-head"><div><h3>Default fallback rate</h3><p>Used only when a model has no matching reference or custom rate.</p></div></div>
      <form class="rate-row" data-rate-default autocomplete="off"><div class="rate-model"><strong>Fallback rate</strong><small>${pricing.default_custom ? 'Custom default rate' : 'Reference default rate'}</small></div><label>Input / 1M<input type="number" name="input_per_million" min="0" max="10000" step="0.01" value="${esc(default_rate.input_per_million)}" required ${pricing_busy ? 'disabled' : ''}></label><label>Output / 1M<input type="number" name="output_per_million" min="0" max="10000" step="0.01" value="${esc(default_rate.output_per_million)}" required ${pricing_busy ? 'disabled' : ''}></label><div class="rate-actions"><button type="submit" class="action primary" data-pricing-save ${pricing_busy ? 'disabled' : ''}>Save</button>${pricing.default_custom ? `<button type="button" class="action secondary" data-pricing-reset-default ${pricing_busy ? 'disabled' : ''}>Reset</button>` : ''}</div></form>
    </section>
    <p class="instruction-note">Costs are estimates based on reported or estimated token counts and your saved rates. Your provider's billing dashboard is authoritative.</p>
  </div>`;
}
function draw_settings_cost_dialog() {
  if (!settings_tool_open('cost')) return;
  draw_settings_tool_panel('cost', settings_cost_markup());
}
async function load_usage_data(force = false) {
  if (usage_loading) return;
  if (usage_data && !force) {
    if (settings_tool_open('usage')) draw_settings_usage_dialog();
    else if (settings_tool_open('cost')) draw_settings_cost_dialog();
    return;
  }
  usage_loading = true;
  usage_error = '';
  if (settings_tool_open('usage')) draw_settings_usage_dialog();
  else if (settings_tool_open('cost')) draw_settings_cost_dialog();
  try {
    const response = await fetch('/api/v1/usage', { cache: 'no-store' });
    const data = await response.json().catch(() => null);
    if (!response.ok || !data?.success || !data.data) throw new Error(model_error_message(data, 'Could not load token usage.'));
    usage_data = data.data;
  } catch (err) {
    usage_error = err instanceof Error && err.message ? err.message : 'Could not load token usage.';
  } finally {
    usage_loading = false;
    if (settings_tool_open('usage')) draw_settings_usage_dialog();
    else if (settings_tool_open('cost')) draw_settings_cost_dialog();
  }
}
async function save_pricing(form, reset = false) {
  if (pricing_busy || !form) return;
  const is_default = form.hasAttribute('data-rate-default');
  const provider = form.dataset.provider || '';
  const model = form.dataset.model || '';
  const input = Number(form.querySelector('[name="input_per_million"]')?.value);
  const output = Number(form.querySelector('[name="output_per_million"]')?.value);
  if (!reset && (!Number.isFinite(input) || !Number.isFinite(output) || input < 0 || output < 0 || input > 10000 || output > 10000)) {
    usage_error = 'Enter rates between 0 and 10,000 USD per 1M tokens.';
    draw_settings_cost_dialog();
    return;
  }
  const payload = reset
    ? (is_default ? { default: true, reset: true } : { provider, model, reset: true })
    : (is_default ? { default: true, input_per_million: input, output_per_million: output } : { provider, model, input_per_million: input, output_per_million: output });
  pricing_busy = true;
  usage_error = '';
  draw_settings_cost_dialog();
  try {
    const response = await fetch('/api/v1/usage/pricing', {
      method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify(payload)
    });
    const data = await response.json().catch(() => null);
    if (!response.ok || !data?.success || !data.data) throw new Error(model_error_message(data, 'Could not update pricing.'));
    usage_data = data.data;
    pricing_busy = false;
    toast(reset ? 'Pricing rate reset.' : 'Pricing rate saved.');
    draw_settings_cost_dialog();
  } catch (err) {
    pricing_busy = false;
    usage_error = err instanceof Error && err.message ? err.message : 'Could not update pricing.';
    draw_settings_cost_dialog();
  }
}
function open_provider_settings(provider = '') {
  close_model_picker();
  openDialog('settings', { tab: 'providers', provider: provider || '' });
}
if (document.addEventListener) {
  document.addEventListener('change', event => {
    if (event.target?.matches?.('[data-instruction-enabled]')) {
      instructions_draft_enabled = !!event.target.checked;
      instructions_draft_ready = true;
    }
  });
  document.addEventListener('input', event => {
    if (event.target?.matches?.('[data-instruction-text]')) {
      instructions_draft_text = event.target.value || '';
      instructions_draft_ready = true;
      const count = document.getElementById('instructionCount');
      if (count) count.textContent = `${instructions_draft_text.length} / 8000 characters`;
      return;
    }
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
    const loader_choice = closest_data('[data-loader-choice]', 'loaderChoice');
    if (loader_choice) { set_chat_loader(loader_choice.dataset.loaderChoice || ''); return; }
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
      return;
    }
    const instructionTemplate = closest_data('[data-instruction-template]', 'instructionTemplate');
    if (instructionTemplate) { select_instruction_template(instructionTemplate.dataset.instructionTemplate || ''); return; }
    if (closest_data('[data-instructions-save]', 'instructionsSave')) { void save_instructions(); return; }
    if (closest_data('[data-instructions-clear]', 'instructionsClear')) { clear_instructions(); return; }
    if (closest_data('[data-instructions-retry]', 'instructionsRetry')) { void load_instructions_data(true); return; }
    if (closest_data('[data-usage-refresh]', 'usageRefresh')) { void load_usage_data(true); return; }
    if (closest_data('[data-usage-retry]', 'usageRetry')) { void load_usage_data(true); return; }
    const pricingReset = closest_data('[data-pricing-reset]', 'pricingReset');
    if (pricingReset) {
      const form = pricingReset.closest('form[data-rate-form]');
      if (form) void save_pricing(form, true);
      return;
    }
    if (closest_data('[data-pricing-reset-default]', 'pricingResetDefault')) {
      const form = closest_data('[data-rate-default]', 'rateDefault');
      if (form) void save_pricing(form, true);
      return;
    }
  });
  document.addEventListener('submit', event => {
    const rate_form = event.target.closest?.('form[data-rate-form], form[data-rate-default]');
    if (rate_form) {
      event.preventDefault();
      void save_pricing(rate_form, false);
      return;
    }
    const form = event.target.closest?.('#liveSettingsManualForm');
    if (!form || form.id !== 'liveSettingsManualForm') return;
    event.preventDefault();
    void add_settings_manual_model(form);
  });
  document.addEventListener('keydown', event => {
    if (model_picker_open) {
      const panel = document.querySelector('#modelPicker .model-picker-panel');
      if (event.key === 'Escape') { event.preventDefault(); close_model_picker(); return; }
      if (!panel) return;
      const items = Array.from(panel.querySelectorAll('[role="menuitem"], [role="menuitemradio"]')).filter(item => !item.disabled);
      if (['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(event.key) && items.length && document.activeElement?.id !== 'modelPickerSearch') {
        event.preventDefault();
        const current = items.indexOf(document.activeElement);
        const next = event.key === 'Home' ? 0 : event.key === 'End' ? items.length - 1 : event.key === 'ArrowDown' ? (current + 1 + items.length) % items.length : (current <= 0 ? items.length : current) - 1;
        items[next]?.focus({ preventScroll: true });
        return;
      }
      if (event.key === 'Tab') {
        const controls = Array.from(panel.querySelectorAll('button:not(:disabled), input:not(:disabled)')).filter(item => item.getClientRects().length);
        const first = controls[0], last = controls[controls.length - 1];
        if (!controls.length) { event.preventDefault(); return; }
        if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus(); }
        else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
      }
      return;
    }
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
  return `<span class="setup-provider-mark${logo ? '' : ' is-fallback'}${extra ? ` ${extra}` : ''}" data-brand="${esc(id)}" style="--brand:${esc(accent)};color:${esc(accent)}" aria-hidden="true">${glyph}</span>`;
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
    if (!form || !['liveSetupForm', 'liveModelConnectionForm', 'liveSettingsProviderForm', 'liveTtsForm'].includes(form.id)) return;
    event.preventDefault();
    if (form.id === 'liveTtsForm') { void submit_tts(); return; }
    void submit_setup(form.id === 'liveModelConnectionForm' || form.id === 'liveSettingsProviderForm');
  });
  document.addEventListener('click', event => {
    const target = event.target && event.target.closest ? event.target : null;
    if (!target) return;
    const ttsProviderButton = target.closest('[data-tts-provider]');
    if (ttsProviderButton) {
      if (ttsProviderButton.dataset.ttsProvider === tts_provider_id) return;
      sync_tts_fields();
      tts_provider_id = ttsProviderButton.dataset.ttsProvider || '';
      tts_error = '';
      reset_tts_values(tts_provider_meta());
      draw_settings_providers_dialog();
      return;
    }
    const ttsActionButton = target.closest('[data-tts-action]');
    if (ttsActionButton) {
      if (ttsActionButton.dataset.ttsAction === 'retry') void load_tts_settings(true);
      return;
    }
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

const before_chat_loader_render = render;
render = (options = {}) => {
  before_chat_loader_render(options);
  mount_chat_loaders();
};
if (typeof document !== 'undefined') mount_chat_loaders();
