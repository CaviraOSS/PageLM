'use strict';

// Keep the original workspace renderer while its study tools are ported.
state.sessions = [{ id: 'draft', title: 'New chat', when: 'Now', messages: [] }];
state.active = 'draft';
state.sources = [];
state.attachments = [];
const original_composer = composer;
const original_render = render;
const original_add_files = addFiles;
const original_new_session = newSession;
icons.caution = '<path d="M12 3 2 21h20L12 3Zm0 6v5m0 3v.1"/>';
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
composer = () => original_composer()
  .replace('<span class="push"></span>', `<button class="control memory-control" type="button" data-memory-settings data-memory-enabled="${memory_enabled}" aria-haspopup="dialog" aria-label="LongMemory settings, ${memory_enabled ? 'on' : 'off'}">Memory</button><span class="push"></span>`)
  .replace('Offline design preview · sample learning content', 'Responses can contain mistakes');
document.addEventListener('change', event => {
  if (event.target.dataset?.memory === undefined) return;
  memory_enabled = event.target.checked;
  const button = document.querySelector('[data-memory-settings]');
  button?.setAttribute('data-memory-enabled', String(memory_enabled));
  button?.setAttribute('aria-label', `LongMemory settings, ${memory_enabled ? 'on' : 'off'}`);
});
document.addEventListener('click', async event => {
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

const render_answer = raw => {
  let value;
  try { value = JSON.parse(raw); } catch { return `<p>${esc(raw)}</p>`; }
  if (!value || typeof value.title !== 'string' || !Array.isArray(value.sections)) return `<p>${esc(raw)}</p>`;
  const legacy = typeof value.introduction !== 'string' && typeof value.summary === 'string';
  const blocks = section => (Array.isArray(section.blocks) ? section.blocks : legacy ? [
    ...(Array.isArray(section.paragraphs) ? section.paragraphs.filter(text => typeof text === 'string').map(text => ({ type: 'paragraph', text })) : []),
    ...(Array.isArray(section.key_points) ? [{ type: 'list', items: section.key_points.filter(text => typeof text === 'string') }] : [])
  ] : []).map(block => {
    if (!block || typeof block !== 'object') return '';
    if (block.type === 'paragraph') return `<p>${esc(block.text)}</p>`;
    if (block.type === 'callout') return `<div class="notice${block.tone === 'caution' ? ' notice-caution' : ''}">${icon(block.tone === 'caution' ? 'caution' : 'info', 18)}<p><strong>${block.tone === 'caution' ? 'Caution · ' : ''}${esc(block.label)}</strong><br>${esc(block.text)}</p></div>`;
    if (block.type === 'list' && Array.isArray(block.items)) return `<ul>${block.items.map(item => `<li>${esc(item)}</li>`).join('')}</ul>`;
    if (block.type === 'example') return `<h3>${esc(block.question)}</h3><p>${esc(block.explanation)}</p>`;
    if (block.type === 'table' && Array.isArray(block.columns) && Array.isArray(block.rows)) return `<div class="lesson-table"><table class="bond-table"><thead><tr>${block.columns.map(cell => `<th scope="col">${esc(cell)}</th>`).join('')}</tr></thead><tbody>${block.rows.filter(Array.isArray).map(row => `<tr>${row.map(cell => `<td>${esc(cell)}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`;
    return '';
  }).join('');
  const sections = value.sections.filter(section => section && typeof section === 'object').map(section => `<h3>${esc(section.heading)}</h3>${blocks(section)}`).join('');
  const terms = Array.isArray(value.terms) ? value.terms.filter(term => typeof term === 'string') : [];
  const questions = Array.isArray(value.questions) ? value.questions.filter(item => item && typeof item === 'object').map(item => `<details><summary>${esc(item.question)}</summary><p>${esc(item.answer)}</p></details>`).join('') : '';
  return `<h2>${esc(value.title)}</h2><p>${esc(legacy ? value.summary : value.introduction)}</p>${sections}${terms.length ? `<h3>Important terms</h3><p>${terms.map(esc).join(' · ')}</p>` : ''}${questions ? `<h3>Test your understanding</h3>${questions}` : ''}`;
};

messageView = (message, index) => {
  if (message.who === 'user') return `<div class="message user"><div class="user-text">${esc(message.text)}</div></div>`;
  if (message.who === 'status') return `<div class="message assistant" role="status">${esc(message.text)}</div>`;
  if (message.who === 'error') return `<div class="message assistant" role="alert">${esc(message.text)}</div>`;
  return `<article class="message assistant"><div class="assistant-id"><span class="mini-mark">${mark(22)}</span>PageLM</div><div class="lesson">${render_answer(message.text)}</div><div class="msg-actions"><button data-copy-answer="${index}">${icon('copy', 15)} Copy</button><button data-save-answer="${index}">${icon('notes', 15)} Save to notes</button><button data-route="cards">${icon('card', 15)} Flashcards</button><button data-route="quiz">${icon('quiz', 15)} Quiz</button></div></article>`;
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
    }
  }
  const terms = list(value.terms);
  if (terms.length) lines.push(`Important terms: ${terms.join(' · ')}`);
  if (Array.isArray(value.questions) && value.questions.length) {
    lines.push('Test your understanding');
    for (const item of value.questions) if (item && typeof item === 'object') lines.push([text(item.question), text(item.answer)].filter(Boolean).join('\n'));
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
  if (state.sessions.some(session => session.pending)) return toast('Wait for the answer before switching sessions.');
  const session = state.sessions.find(item => item.id === session_id);
  if (!session) return;
  const request = ++opening;
  try {
    const response = await fetch(`/chats/${encodeURIComponent(session_id)}`, { cache: 'no-store' });
    if (!response.ok) throw new Error('Could not open this session.');
    const data = await response.json();
    if (!Array.isArray(data.messages)) throw new Error('Could not open this session.');
    if (request !== opening) return;
    session.messages = data.messages.map(item => ({ who: item.role === 'user' ? 'user' : 'assistant', text: String(item.content) }));
    session.documents = Array.isArray(data.documents) ? data.documents.filter(item => item && typeof item.filename === 'string' && /^[a-f0-9-]{36}$/i.test(item.id)) : [];
    session.before = data.before;
    session.unloaded = false;
    activateSession(session_id); go('learn', { latest: true });
  } catch { if (request === opening) toast('Could not open this session.'); }
};

const original_restore = restoreLocation;
window.removeEventListener('popstate', original_restore);
restoreLocation = () => {
  opening++;
  original_restore();
  if (state.route === 'learn' && active().unloaded) void openSession(active().id);
};
window.addEventListener('popstate', restoreLocation);

newSession = () => {
  if (state.sessions.some(session => session.pending)) return toast('Wait for the answer before starting a new session.');
  opening++;
  original_new_session();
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

send = async () => {
  const session = active(), question = state.draft.trim();
  if (session.pending || deleting_chats.has(session.id) || deleting_documents.has(session.id) || (!question && !state.attachments.length)) return;
  opening++;
  const q = question || 'Review the attached material';
  const attachments = [...state.attachments], mode = state.mode, length = state.length, memory = memory_enabled;
  session.pending = true; render({ keep: true });
  try {
    await ensure_session();
    const saved = /^[a-f0-9-]{36}$/i.test(session.id);
    const form = new FormData();
    form.set('q', q);
    form.set('mode', mode); form.set('length', length);
    if (memory) form.set('memory', 'true');
    if (saved) form.set('chatId', session.id);
    for (const item of attachments) form.append('files', item.file);
    const response = await fetch('/chat', attachments.length ? { method: 'POST', body: form } : { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ q, mode, length, ...(memory ? { memory: true } : {}), ...(saved ? { chatId: session.id } : {}) }) });
    if (!response.ok) {
      const data = [409, 429].includes(response.status) ? await response.json().catch(() => ({})) : {};
      throw new Error(data.error === 'chat busy' ? 'Chat generation is busy. Wait for a response and try again.' : data.error === 'chat limit reached' ? 'This session has reached its chat limit.' : data.error === 'document limit reached' ? 'This chat holds up to eight attachments. Remove one before adding another.' : data.error === 'document storage full' ? 'This chat’s attachment storage is full. Remove an attachment before adding another.' : 'Could not start the answer. Check your files and model settings.');
    }
    const data = await response.json();
    const url = new URL(data.stream, location.href);
    if (url.origin !== location.origin || url.pathname !== '/ws/chat' || url.searchParams.get('chatId') !== data.chatId || !/^[a-f0-9-]{36}$/i.test(url.searchParams.get('jobId') || '')) throw new Error('Invalid answer stream.');
    const previous = session.id;
    session.id = data.chatId; session.title = session.messages.length ? session.title : q.slice(0, 68); session.when = 'Now';
    if (Array.isArray(data.documents)) session.documents = data.documents.filter(item => item && typeof item.filename === 'string' && /^[a-f0-9-]{36}$/i.test(item.id));
    if (state.active === previous) { state.active = session.id; state.draft = ''; state.attachments = []; }
    drafts.delete(previous);
    session.messages.push({ who: 'user', text: q }, { who: 'status', text: 'Generating answer…' });
    if (state.active === session.id && state.route === 'learn') { historyPush('learn/' + encodeURIComponent(session.id)); render({ latest: true }); }
    url.protocol = url.protocol === 'https:' ? 'wss:' : 'ws:';
    const ws = new WebSocket(url);
    let answered = false, failed = false;
    ws.onmessage = event => {
      try {
        const item = JSON.parse(event.data);
        if (item.type === 'answer' && typeof item.answer === 'string') {
          answered = true; session.messages = session.messages.filter(message => message.who !== 'status');
          session.messages.push({ who: 'assistant', text: item.answer });
        }
        if (item.type === 'error') { failed = true; session.messages = session.messages.filter(message => message.who !== 'status'); session.messages.push({ who: 'error', text: item.error === 'embedding storage full' ? 'Document search storage is full. Remove an attachment or ask the administrator to increase the limit.' : item.error === 'memory storage full' ? 'LongMemory is full. Clear memory or turn it off to continue.' : 'Could not generate the answer. Check your model settings.' }); }
        if (state.active === session.id && state.route === 'learn') render({ keep: true });
      } catch { failed = true; ws.close(); }
    };
    ws.onerror = () => { failed = true; };
    ws.onclose = () => {
      session.pending = false;
      session.messages = session.messages.filter(message => message.who !== 'status');
      if (!answered && !session.messages.some(message => message.who === 'error')) session.messages.push({ who: 'error', text: failed ? 'The answer connection was interrupted. Reopen the session to check its progress.' : 'The connection closed before an answer arrived.' });
      if (state.active === session.id && state.route === 'learn') render({ keep: true });
      void refresh_sessions().then(() => renderNav()).catch(() => {});
    };
  } catch (error) {
    session.pending = false;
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

let card_rows = [], cards_loaded = false, cards_loading = false, card_error = '';
let card_draft = { question: '', answer: '', tag: '' };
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
  if (cards_loading) return;
  cards_loading = true; card_error = '';
  if (state.route === 'cards') render({ keep: true });
  try {
    await ensure_session();
    const response = await fetch('/flashcards', { cache: 'no-store' });
    if (!response.ok) throw new Error('Could not load flashcards.');
    const data = await response.json();
    if (!Array.isArray(data.flashcards)) throw new Error('Could not load flashcards.');
    card_rows = data.flashcards;
    deck.splice(0, deck.length, ...card_rows.map(card => [card.question, card.answer]));
    state.card = Math.min(state.card, Math.max(0, deck.length - 1));
    state.ratings = {};
    card_rows.forEach((card, index) => {
      if (Object.hasOwn(card_ratings, card.id) && ['Again', 'Hard', 'Good', 'Easy'].includes(card_ratings[card.id])) state.ratings[index] = card_ratings[card.id];
    });
    state.revealed = false; cards_loaded = true; save_card_ratings();
  } catch { card_error = 'Could not load your flashcards. Try again.'; }
  finally { cards_loading = false; if (state.route === 'cards') render({ keep: true }); }
};
go = (route, options = {}) => {
  opening++;
  original_go(route, options);
  if (route === 'cards' && !cards_loaded) void load_cards();
};

cards = () => {
  const card = card_rows[state.card], reviewed = Object.keys(state.ratings).length;
  const review = cards_loading ? '<p role="status">Loading flashcards…</p>' : card ? `${ledProgress(deck.length, deck.map((_, i) => Object.hasOwn(state.ratings, i)), 'Cards reviewed')}<div class="quiz-counters"><span>${reviewed} / ${deck.length} reviewed</span><span>Card ${state.card + 1} · ${esc(card.tag)}</span></div><button class="recall-card texture-surface ${state.revealed ? 'revealed' : ''}" data-action="flip" aria-label="${state.revealed ? 'Show question' : 'Reveal answer'}"><span class="recall-top"><span class="card-index">${String(state.card + 1).padStart(2, '0')} / ${String(deck.length).padStart(2, '0')} · ${state.revealed ? 'ANSWER' : 'QUESTION'}</span>${asciiArt('cards', 'recall-art')}</span><strong>${esc(state.revealed ? card.answer : card.question)}</strong><small>${state.revealed ? 'Tap to see question' : 'Tap to reveal answer'}</small></button><div class="rating-set">${['Again', 'Hard', 'Good', 'Easy'].map(label => `<button data-rate="${label}" ${state.revealed ? '' : 'disabled'}>${label}</button>`).join('')}</div><div class="bottom-actions">${button('Previous', 'card-prev', 'left', 'secondary')}${button('Delete card', 'delete-live-card', 'trash', 'secondary')}${button('Next', 'card-next', 'right', 'primary')}</div>` : '<p>No flashcards yet. Add one below to start reviewing.</p>';
  return page(back() + `<div class="practice-shell">${head('Flashcards', 'Active recall')}${card_error ? `<p role="alert">${esc(card_error)}</p>${button('Try again', 'reload-live-cards', '', 'secondary')}` : ''}${review}<div class="section-title">Add a card</div><form id="liveCardForm" class="live-card-form"><label>Question<textarea class="editor" name="question" maxlength="10000" required>${esc(card_draft.question)}</textarea></label><label>Answer<textarea class="editor" name="answer" maxlength="10000" required>${esc(card_draft.answer)}</textarea></label><label>Tag<input name="tag" maxlength="200" value="${esc(card_draft.tag)}" required></label><button class="action primary" type="submit" ${cards_loading ? 'disabled' : ''}>Save card</button></form></div>`);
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
if (state.route === 'cards') void load_cards();

let quiz_items = [], quiz_topic = '', quiz_busy = false, quiz_error = '', quiz_checked = {};
state.quiz = { index: 0, answers: {}, checked: false, finished: false, hint: false };
tools.find(item => item[0] === 'podcast')[3] = 'Listen to a generated lesson';
tools.find(item => item[0] === 'transcript')[3] = 'Transcribe a recording';
views.practice = () => {
  const reviewed = deck.map((_, i) => Object.hasOwn(state.ratings, i));
  const checked = quiz_items.map((_, i) => !!quiz_checked[i]);
  return page(head(prefs.layout === 'workspace' ? 'Studio' : 'Practice', 'Your study tools') + `<div class="practice-lead study-practice"><button class="practice-tile texture-surface" data-route="cards">${asciiArt('cards', 'tile-ascii')}<div class="practice-widget-body"><div class="tile-top">${icon('card', 23)}<span>Flashcards</span></div><div class="tile-bottom"><span class="study-readout">${reviewed.filter(Boolean).length}/${deck.length}</span><p>Cards reviewed</p></div>${ledProgress(deck.length, reviewed, 'Cards reviewed')}</div><span class="widget-arrow">${icon('right', 23)}</span></button><button class="practice-tile secondary texture-surface" data-route="quiz">${asciiArt('quiz', 'tile-ascii')}<div class="practice-widget-body"><div class="tile-top">${icon('quiz', 23)}<span>Practice quiz</span></div><div class="tile-bottom"><span class="study-readout">${checked.filter(Boolean).length}/${quiz_items.length}</span><p>Questions checked</p></div>${ledProgress(quiz_items.length, checked, 'Questions checked')}</div><span class="widget-arrow">${icon('right', 23)}</span></button></div><div class="section-title">Study tools</div><div class="tools-list">${tools.map(([route, label, k, desc]) => `<button class="tool-link" data-route="${route}">${icon(k, 24)}<span><strong>${esc(label)}</strong><small>${esc(desc)}</small></span>${icon('chevron', 15)}</button>`).join('')}</div>`);
};
views.quiz = () => {
  const q = state.quiz, item = quiz_items[q.index];
  const form = `<form id="liveQuizForm" class="inline-form"><input name="topic" aria-label="Quiz topic" placeholder="What would you like to practise?" maxlength="4000" value="${esc(quiz_topic)}" required ${quiz_busy ? 'disabled' : ''}><button class="action primary" type="submit" ${quiz_busy ? 'disabled' : ''}>${quiz_busy ? 'Generating…' : 'Generate quiz'}</button></form>`;
  const problem = quiz_error ? `<p role="alert">${esc(quiz_error)}</p>` : '';
  if (!item) return page(back() + `<div class="practice-shell">${head('Practice quiz', 'Check your understanding')}${form}${problem}${quiz_busy ? '<p role="status">Creating questions…</p>' : '<p>Choose a topic to generate a quiz.</p>'}</div>`);
  const score = quiz_items.filter((item, i) => q.answers[i] === item.correct - 1 && quiz_checked[i]).length;
  if (q.finished) return page(back() + `<div class="practice-shell">${head('Session complete', quiz_topic)}${form}${problem}<div class="result-panel texture-surface"><div><div class="result-number">${score}<span style="font-size:.5em;color:#aaa">/${quiz_items.length}</span></div><p>Correct answers</p></div>${asciiArt('award', 'result-art')}</div><div class="list">${quiz_items.map((item, i) => `<div class="row">${icon(q.answers[i] === item.correct - 1 && quiz_checked[i] ? 'check' : 'close')}<span class="grow"><h3>${esc(item.question)}</h3><p>${esc(item.explanation)}</p></span></div>`).join('')}</div></div>`);
  return page(back() + `<div class="practice-shell">${head('Practice quiz', quiz_topic)}${form}${problem}${ledProgress(quiz_items.length, quiz_items.map((_, i) => !!quiz_checked[i]), 'Questions checked')}<div class="quiz-counters"><span>Question ${q.index + 1} / ${quiz_items.length}</span><span>${Object.keys(quiz_checked).length} checked</span></div><div class="quiz-prompt texture-surface"><h2 class="quiz-question">${esc(item.question)}</h2>${asciiArt('quiz', 'question-art')}</div><div class="option-list">${item.options.map((option, i) => `<button class="option ${q.answers[q.index] === i ? 'selected' : ''} ${q.checked ? (i === item.correct - 1 ? 'correct' : q.answers[q.index] === i ? 'wrong' : '') : ''}" data-pick="${i}" aria-pressed="${q.answers[q.index] === i}" ${q.checked ? 'disabled' : ''}><span class="letter">${String.fromCharCode(65 + i)}</span>${esc(option)}</button>`).join('')}</div>${q.checked ? `<div class="feedback" role="status"><b>${q.answers[q.index] === item.correct - 1 ? 'Correct!' : 'Not quite.'}</b>${esc(item.explanation)}</div>` : q.hint ? `<div class="feedback" role="status">${esc(item.hint)}</div>` : ''}<div class="bottom-actions">${button('Previous', 'quiz-prev', 'left', 'secondary', q.index === 0 ? 'disabled' : '')}${button('Hint', 'quiz-hint', 'info', 'secondary', q.checked ? 'disabled' : '')}${q.checked ? button(q.index === quiz_items.length - 1 ? 'See results' : 'Next question', 'quiz-next', 'right', 'primary') : button('Check answer', 'quiz-check', 'check', 'primary', q.answers[q.index] === undefined ? 'disabled' : '')}</div></div>`);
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

document.addEventListener('submit', event => {
  if (event.target.id !== 'liveQuizForm') return;
  event.preventDefault();
  if (quiz_busy) return;
  const topic = String(new FormData(event.target).get('topic') || '').trim();
  if (!topic) return;
  quiz_topic = topic; quiz_busy = true; quiz_error = ''; render({ keep: true });
  void (async () => {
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
  })();
});
document.addEventListener('input', event => {
  if (event.target.name === 'topic' && event.target.form?.id === 'liveQuizForm') quiz_topic = event.target.value;
});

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
  const rows = server_tasks.map(task => `<div class="task ${task.status === 'done' ? 'done' : ''}"><button class="check" role="checkbox" aria-checked="${task.status === 'done'}" aria-label="${esc(task.title)}" data-live-task-check="${esc(task.id)}" ${tasks_busy ? 'disabled' : ''}>${icon('check', 15)}</button><span class="task-text">${esc(task.title)}<small class="live-task-meta">Due ${esc(new Date(task.dueAt).toLocaleString())} · ${esc(task.estMins)} min</small>${Array.isArray(task.plan?.slots) ? task.plan.slots.map(slot => `<span class="live-slot"><label><input type="checkbox" data-live-slot-task="${esc(task.id)}" data-live-slot="${esc(slot.id)}" ${slot.done ? 'checked' : ''} ${tasks_busy ? 'disabled' : ''}> ${esc(new Date(slot.start).toLocaleString())} – ${esc(new Date(slot.end).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }))}</label> <button class="live-slot-skip" data-live-slot-skip="${esc(slot.id)}" data-live-task="${esc(task.id)}" ${tasks_busy || slot.done ? 'disabled' : ''}>Skip and reschedule</button></span>`).join('') : ''}${task.plan?.unscheduledMins ? `<small class="live-task-meta">${esc(task.plan.unscheduledMins)} min not scheduled</small>` : ''}</span><button class="icon-button" data-live-task-study="${esc(task.id)}" aria-label="Study ${esc(task.title)}" title="Study session" ${tasks_busy ? 'disabled' : ''}>${icon('play', 16)}</button><button class="icon-button" data-live-task-edit="${esc(task.id)}" aria-label="Edit ${esc(task.title)}" title="Edit task" ${tasks_busy ? 'disabled' : ''}>${icon('edit', 16)}</button><button class="icon-button" data-live-task-plan="${esc(task.id)}" aria-label="Plan ${esc(task.title)}" title="Plan task" ${tasks_busy || task.status === 'done' ? 'disabled' : ''}>${icon('clock', 16)}</button><button class="icon-button" data-live-task-delete="${esc(task.id)}" aria-label="Remove ${esc(task.title)}" title="Remove assignment" ${tasks_busy ? 'disabled' : ''}>${icon('trash', 16)}</button></div>`).join('');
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

sourceRow = (source, removable = false) => {
  const ext = source.name.includes('.') ? source.name.split('.').pop().toUpperCase().slice(0, 5) : 'FILE';
  return `${removable ? '<div class="library-row">' : ''}<button class="source" data-source="${esc(source.id)}"><span class="file-icon">${esc(ext)}</span><span class="file-text"><b>${esc(source.name)}</b><small>${esc(source.size)}</small></span>${icon('chevron', 14)}</button>${removable ? `<button class="icon-button" data-live-source-delete="${esc(source.id)}" aria-label="Remove ${esc(source.name)}" title="Remove source" ${tasks_busy ? 'disabled' : ''}>${icon('trash', 17)}</button></div>` : ''}`;
};
libraryList = (filter = '') => state.sources.filter(source => `${source.name} ${source.task}`.toLowerCase().includes(filter.toLowerCase())).map(source => sourceRow(source, true)).join('') || '<p style="color:#aaa;padding:14px 0">No matching files.</p>';
const original_library = library;
views.library = () => original_library()
  .replace('<button class="drop-area', `<label class="live-source-task">Attach to a planner task<select id="sourceTask" ${tasks_busy ? 'disabled' : ''}><option value="">Choose a task</option>${server_tasks.map(task => `<option value="${esc(task.id)}" ${source_task === task.id ? 'selected' : ''}>${esc(task.title)}</option>`).join('')}</select></label>${tasks_error ? `<p role="alert">${esc(tasks_error)}</p>` : ''}<button class="drop-area`)
  .replace('Files are recorded by name and size in this demo; their content is not uploaded or indexed.', 'Attach PDF, DOCX, TXT or Markdown files to a task. Files are available to your study tools.');
const prior_dialog = openDialog;
let task_edit = null;
let study_dialog = null;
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
  $('dialog').innerHTML = dialogHead(data.name) + `<div class="source"><span class="file-icon">${esc(data.name.split('.').pop().toUpperCase().slice(0, 5))}</span><span class="file-text"><b>${esc(data.name)}</b><small>${esc(data.size)}</small></span></div><div class="bottom-actions"><a class="action secondary" href="${path}">Download</a><button class="action primary" data-live-source-ask="${esc(data.id)}">${icon('learn', 18)} Ask about this source</button></div>`;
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
    if (!source || state.sessions.some(session => session.pending)) return toast('Wait for the current answer first.');
    const request = opening;
    void (async () => {
      try {
        const response = await fetch(`/tasks/${encodeURIComponent(source.task_id)}/files/${encodeURIComponent(source.id)}`);
        if (!response.ok) throw new Error('download failed');
        const blob = await response.blob();
        if (!blob.size || blob.size > 1048576) throw new Error('invalid source');
        if (request !== opening || state.sessions.some(session => session.pending)) return;
        const blank = state.sessions.find(session => !session.messages.length);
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
let notes_mode = 'topic', notes_topic = '', notes_attachment = '', notes_busy = false, notes_file = '', notes_error = '', notes_status = '';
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
  return page(back() + head('SmartNotes', 'Turn a topic or study material into structured notes', button('Export text', 'export-notes', 'download', 'secondary')) + `<form id="liveNotesForm" class="live-card-form"><label>Start with<select name="mode" ${notes_busy ? 'disabled' : ''}><option value="topic" ${notes_mode === 'topic' ? 'selected' : ''}>A topic</option><option value="notes" ${notes_mode === 'notes' ? 'selected' : ''}>My notes</option><option value="attachment" ${notes_mode === 'attachment' ? 'selected' : ''}>A planner attachment</option></select></label>${source}<button class="action primary" type="submit" ${notes_busy ? 'disabled' : ''}>${notes_busy ? 'Generating…' : 'Generate PDF'}</button><small>The PDF font supports Latin, Greek, Cyrillic and many symbols; other scripts may not be supported.</small></form>${notes_status ? `<p role="status">${esc(notes_status)}</p>` : ''}${notes_error ? `<p role="alert">${esc(notes_error)}</p>` : ''}${notes_file ? `<a class="action secondary" href="${esc(notes_file)}" download>Download PDF</a>` : ''}${saved_view('notes')}<div class="section-title">Notes editor</div><textarea id="notesEditor" class="editor" aria-label="Edit your notes" maxlength="50000" placeholder="Write or paste your notes…">${esc(state.notes)}</textarea>`);
};

document.addEventListener('change', event => {
  const target = event.target;
  if (target.form?.id !== 'liveNotesForm') return;
  if (target.name === 'mode') { notes_mode = target.value; render({ keep: true }); }
  if (target.name === 'attachment') notes_attachment = target.value;
});
document.addEventListener('input', event => {
  const target = event.target;
  if (target.form?.id === 'liveNotesForm' && target.name === 'topic') notes_topic = target.value;
});
document.addEventListener('submit', event => {
  if (event.target.id !== 'liveNotesForm') return;
  event.preventDefault();
  if (notes_busy) return;
  const input = notes_mode === 'topic' ? { topic: notes_topic.trim() } : notes_mode === 'notes' ? { notes: state.notes.trim() } : { filePath: notes_attachment };
  if (!Object.values(input)[0]) return toast('Choose material for your notes first.');
  notes_busy = true; notes_error = ''; notes_file = ''; notes_status = 'Creating notes…'; render({ keep: true });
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
          if (value.type === 'file') {
            if (value.file !== `/storage/smartnotes/${data.noteId}.pdf`) throw new Error('invalid file');
            received = true; notes_file = value.file; notes_status = 'Your notes are ready.'; void load_saved('notes');
          }
          if (value.type === 'error') { failed = true; notes_status = ''; notes_error = value.error === 'storage full' ? 'Generated-file storage is full. Delete saved files or contact the administrator.' : value.error === 'unsupported characters' ? 'The PDF font cannot display some characters in these notes.' : 'Could not generate notes. Check your source and model settings.'; }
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
  return page(back() + head('Mind map', 'Connect key concepts') + `<form id="liveMapForm" class="inline-form"><input name="topic" aria-label="Mind map topic" placeholder="What would you like to map?" maxlength="4000" value="${esc(map_topic)}" required ${map_busy ? 'disabled' : ''}><button class="action primary" type="submit" ${map_busy ? 'disabled' : ''}>${map_busy ? 'Generating…' : 'Generate map'}</button></form>${map_busy ? '<p role="status">Mapping concepts…</p>' : ''}${map_error ? `<p role="alert">${esc(map_error)}</p>` : ''}${generated_map ? `<div class="mindmap"><div class="map-center texture-surface"><span>${esc(generated_map.topic)}</span>${asciiArt('network', 'map-art')}</div>${generated_map.branches.map((branch, i) => `<button class="map-node ${i === state.map ? 'selected' : ''}" data-map="${i}" aria-pressed="${i === state.map}">${icon('map', 25)}<strong>${esc(branch.title)}</strong></button>`).join('')}</div><div class="notice">${icon('info', 20)}<p><strong>${esc(current?.title || generated_map.topic)}</strong><br>${esc(current?.description || generated_map.summary)}</p></div>` : '<p>Choose a topic to generate a mind map.</p>'}`);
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
views.podcast = () => page(back() + head('Podcast', 'Turn a topic into a conversation you can listen to') + `<form id="livePodcastForm" class="inline-form"><input name="topic" aria-label="Podcast topic" placeholder="What would you like to explore?" maxlength="4000" value="${esc(podcast_topic)}" required ${podcast_busy ? 'disabled' : ''}><button class="action primary" type="submit" ${podcast_busy ? 'disabled' : ''}>${podcast_busy ? 'Generating…' : 'Generate podcast'}</button></form>${podcast_status ? `<p role="status">${esc(podcast_status)}</p>` : ''}${podcast_error ? `<p role="alert">${esc(podcast_error)}</p>` : ''}${podcast_data ? `<div class="audio-player"><div class="audio-art texture-surface">${asciiArt('wave', 'wave-art')}${icon('audio', 30)}</div><div class="audio-info"><h2>${esc(podcast_data.title)}</h2><p>${esc(podcast_data.summary)}</p>${podcast_file ? `<audio controls preload="metadata" src="${esc(podcast_file)}">Your browser does not support audio playback.</audio><a class="action secondary" href="${esc(podcast_file)}" download>Download audio</a>` : ''}</div></div><div class="section-title">Transcript</div><div class="list">${podcast_data.segments.map(segment => `<div class="row"><span class="grow"><h3>Speaker ${esc(segment.spk)}</h3><p>${esc(segment.md)}</p></span></div>`).join('')}</div>` : ''}${saved_view('podcast')}`);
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
  return page(back() + head('Study companion', 'Ask questions grounded in your study material') + `<div class="lesson companion-intro texture-surface"><div><h2>Study alongside your material</h2><p>Answers may still contain mistakes.</p></div>${asciiArt('atom', 'companion-art')}</div><form id="liveCompanionForm" class="live-card-form"><label>Study material<select name="mode" ${companion_busy ? 'disabled' : ''}><option value="text" ${companion_mode === 'text' ? 'selected' : ''}>Pasted text</option><option value="file" ${companion_mode === 'file' ? 'selected' : ''}>Planner attachment</option></select></label>${material}<label>Question<textarea name="question" class="editor" maxlength="10000" placeholder="Ask about your material…" ${companion_busy ? 'disabled' : ''}>${esc(companion_question)}</textarea></label><button class="action primary" type="submit" ${companion_busy ? 'disabled' : ''}>${companion_busy ? 'Working…' : 'Ask companion'}</button></form>${companion_error ? `<p role="alert">${esc(companion_error)}</p>` : ''}${turns || '<p>Choose material and ask your first question.</p>'}`);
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
  if (q.finished) return page(back() + `<div class="practice-shell">${head('Session complete', exam_data.name)}${form}${exam_error ? `<p role="alert">${esc(exam_error)}</p>` : ''}<div class="result-panel texture-surface"><div><div class="result-number">${score}<span style="font-size:.5em;color:#aaa">/${questions.length}</span></div><p>${answered} answered</p></div>${asciiArt('award', 'result-art')}</div><div class="list">${questions.map((item, i) => `<div class="row">${icon(q.answers[i] === item.correct - 1 ? 'check' : 'close')}<span class="grow"><h3>${esc(item.question)}</h3><p>Your answer: ${esc(q.answers[i] === undefined ? 'Unanswered' : item.options[q.answers[i]])}<br>Correct: ${esc(item.options[item.correct - 1])}<br>${esc(item.explanation)}</p></span></div>`).join('')}</div></div>`);
  const seconds = q.end ? Math.max(0, Math.ceil((q.end - Date.now()) / 1000)) : 0;
  return page(back() + `<div class="practice-shell">${head('ExamLab', `${exam_data.name} · ${current.section}`, q.end ? `<span class="timer" id="examTimer" aria-label="Time remaining">${String(Math.floor(seconds / 60)).padStart(2, '0')}:${String(seconds % 60).padStart(2, '0')}</span>` : '<span>No time limit</span>')}${ledProgress(questions.length, questions.map((_, i) => Object.hasOwn(q.answers, i)), 'Questions answered')}<div class="quiz-counters"><span>Question ${q.index + 1} / ${questions.length}</span><span>${answered} answered</span></div><div class="quiz-prompt texture-surface"><h2 class="quiz-question">${esc(current.question)}</h2>${asciiArt('quiz', 'question-art')}</div><div class="option-list">${current.options.map((option, i) => `<button class="option ${q.answers[q.index] === i ? 'selected' : ''}" data-pick="${i}" aria-pressed="${q.answers[q.index] === i}"><span class="letter">${String.fromCharCode(65 + i)}</span>${esc(option)}</button>`).join('')}</div><div class="bottom-actions">${button('Previous', 'quiz-prev', 'left', 'secondary', q.index === 0 ? 'disabled' : '')}${button(q.marked[q.index] ? 'Unmark' : 'Mark for review', 'exam-mark', '', 'secondary')}${button('Clear', 'live-exam-clear', '', 'secondary')}${button(q.index === questions.length - 1 ? 'Submit exam' : 'Next', 'quiz-next', 'right', 'primary')}</div><div class="section-title">Question navigator</div><div class="live-exam-nav">${questions.map((_, i) => `<button class="action ${i === q.index ? 'primary' : 'secondary'}" data-jump-q="${i}" aria-label="Question ${i + 1}${q.marked[i] ? ', marked' : ''}">${i + 1}${q.marked[i] ? '·' : ''}</button>`).join('')}</div>${button('Submit exam', 'live-exam-submit', 'check', 'secondary')}</div>`);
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
      session.messages = [...data.messages.map(item => ({ who: item.role === 'user' ? 'user' : 'assistant', text: String(item.content) })), ...session.messages];
      session.before = data.before;
    } catch { toast('Could not load earlier messages.'); }
    finally { session.history_loading = false; if (state.active === session.id && state.route === 'learn') render({ keep: true }); }
  })();
};

window.__pagelm_restore = () => { if (document.getElementById('app')) render({ keep: true }); };

void ready.then(() => {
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
