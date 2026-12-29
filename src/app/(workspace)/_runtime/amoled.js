(() => {
  if (window.__pagelmAmoled) return;
  window.__pagelmAmoled = true;
  document.documentElement.dataset.amoledReady = '1';

  const SETTINGS_ICONS = {
    appearance: '<svg viewBox="0 0 16 16"><path d="M2.5 4h11M2.5 8h11M2.5 12h11"/><circle cx="5.5" cy="4" r="1.6"/><circle cx="10.5" cy="8" r="1.6"/><circle cx="6.5" cy="12" r="1.6"/></svg>',
    providers: '<svg viewBox="0 0 16 16"><path d="M8 1.8l1.6 3.9 3.9 1.6-3.9 1.6L8 12.8 6.4 8.9 2.5 7.3l3.9-1.6Z"/><path d="M12.5 11.3v2.4M11.3 12.5h2.4"/></svg>',
    instructions: '<svg viewBox="0 0 16 16"><path d="M4 2.2h5l3 3v8.6H4Z"/><path d="M9 2.2v3h3M5.8 8h4.4M5.8 10.5h3.4"/></svg>',
    usage: '<svg viewBox="0 0 16 16"><path d="M2.5 13.5h11M4.5 11V7.5M8 11V4.5M11.5 11V6"/></svg>',
    cost: '<svg viewBox="0 0 16 16"><circle cx="8" cy="8" r="5.6"/><path d="M8 4.7v6.6M10 6.2c-.4-.6-1.1-.9-2-.9-1.1 0-1.9.6-1.9 1.4 0 2 3.9.9 3.9 3 0 .8-.8 1.4-2 1.4-.9 0-1.7-.3-2.1-.9"/></svg>'
  };

  let topics = [];

  function plus_svg() {
    return '<svg width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><path d="M8 3v10M3 8h10"/></svg>';
  }

  /* ---------- settings: icons + keyboard tabs that don't trap your arse ---------- */
  function enhance_settings() {
    const dialog = document.getElementById('dialog');
    if (!dialog || dialog.dataset.dialog !== 'settings') return;
    const tabs = dialog.querySelector(':scope > .settings-tabs');
    if (!tabs) return;
    tabs.querySelectorAll('[data-settings-tab]').forEach(button => {
      if (button.querySelector('.am-tab-ico')) return;
      const key = button.dataset.settingsTab;
      const ico = document.createElement('span');
      ico.className = 'am-tab-ico [&:where(*,#tw-sheet-amoled)]:[display:inline-grid] [&:where(*,#tw-sheet-amoled)]:[height:17px] [&:where(*,#tw-sheet-amoled)]:[width:17px] [&:where(*,#tw-sheet-amoled)]:[place-items:center] [&:where(*,#tw-sheet-amoled)]:[color:currentColor] [&:where(*,#tw-sheet-amoled)]:[opacity:.8] [&:where(*,#tw-sheet-amoled)]:[flex:0_0_auto] [&:where(*,#tw-sheet-amoled)_svg]:[height:16px] [&:where(*,#tw-sheet-amoled)_svg]:[width:16px] [&:where(*,#tw-sheet-amoled)_svg]:[fill:none] [&:where(*,#tw-sheet-amoled)_svg]:[stroke:currentColor] [&:where(*,#tw-sheet-amoled)_svg]:[stroke-width:1.6] [&:where(*,#tw-sheet-amoled)_svg]:[stroke-linecap:round] [&:where(*,#tw-sheet-amoled)_svg]:[stroke-linejoin:round] [#dialog[data-dialog=\'settings\']_>_.settings-tabs_&:where(*,#tw-sheet-amoled)]:[transition:opacity_var(--dur-1),_transform_var(--dur-2)_var(--ease-out)] [#dialog[data-dialog=\'settings\']_>_.settings-tabs_button.active_&:where(*,#tw-sheet-amoled)]:[opacity:1] [#dialog[data-dialog=\'settings\']_>_.settings-tabs_button.active_&:where(*,#tw-sheet-amoled)]:[transform:scale(1.04)]';
      ico.setAttribute('aria-hidden', 'true');
      ico.innerHTML = SETTINGS_ICONS[key] || SETTINGS_ICONS.appearance;
      button.prepend(ico);
    });
    tabs.classList.add('am-sliding');
    let thumb = tabs.querySelector(':scope > .am-tab-thumb');
    if (!thumb) {
      thumb = document.createElement('span');
      thumb.className = 'am-tab-thumb [&:where(*,#tw-sheet-amoled)]:[position:absolute] [&:where(*,#tw-sheet-amoled)]:[top:0] [&:where(*,#tw-sheet-amoled)]:[left:0] [&:where(*,#tw-sheet-amoled)]:[z-index:0] [&:where(*,#tw-sheet-amoled)]:[pointer-events:none] [&:where(*,#tw-sheet-amoled)]:[border-radius:9px] [&:where(*,#tw-sheet-amoled)]:[opacity:0] [&:where(*,#tw-sheet-amoled)]:[background:#1d1d23] [&:where(*,#tw-sheet-amoled)]:[border:1px_solid_#32323b] [&:where(*,#tw-sheet-amoled)]:[box-shadow:0_1px_0_#ffffff08,_0_4px_14px_#0007] [&:where(*,#tw-sheet-amoled)]:[transition:transform_var(--dur-2)_var(--ease-out),_width_var(--dur-2)_var(--ease-out),_height_var(--dur-2)_var(--ease-out),_opacity_var(--dur-1)_ease,_background_var(--dur-1)] [&:where(*,#tw-sheet-amoled).is-ready]:[opacity:1] [#dialog[data-dialog=\'settings\']_>_.settings-tabs_>_&:where(*,#tw-sheet-amoled)]:[border-radius:10px] [#dialog[data-dialog=\'settings\']_>_.settings-tabs_>_&:where(*,#tw-sheet-amoled)]:[background:#151515]! [#dialog[data-dialog=\'settings\']_>_.settings-tabs_>_&:where(*,#tw-sheet-amoled)]:[border:1px_solid_#292932] [#dialog[data-dialog=\'settings\']_>_.settings-tabs_>_&:where(*,#tw-sheet-amoled)]:[box-shadow:none]! [@media(prefers-reduced-motion:reduce)]:[&:where(*,#tw-sheet-amoled)]:[transition:none]! [.optical-still_&:where(*,#tw-sheet-amoled)]:[transition:none]! [#dialog[data-dialog=\'settings\']_>_.settings-tabs_>_&:where(*,#tw-sheet-amoled)]:[border-color:#262626]!';
      thumb.setAttribute('aria-hidden', 'true');
      tabs.prepend(thumb);
    }
    const active = tabs.querySelector('[data-settings-tab][aria-selected="true"], [data-settings-tab].active');
    if (active) {
      tabs.querySelectorAll('[data-settings-tab]').forEach(button => { button.tabIndex = button === active ? 0 : -1; });
      const activeKey = active.dataset.settingsTab || '';
      const target = { x: active.offsetLeft, y: active.offsetTop, w: active.offsetWidth, h: active.offsetHeight };
      const prev = settings_prev;
      const animate = prev && prev.key !== activeKey && prev.w > 0 && !reduce_motion();
      if (animate) {
        thumb.style.transition = 'none';
        thumb.style.width = Math.round(prev.w) + 'px';
        thumb.style.height = Math.round(prev.h) + 'px';
        thumb.style.transform = `translate(${Math.round(prev.x)}px, ${Math.round(prev.y)}px)`;
        thumb.classList.add('is-ready');
        void thumb.offsetWidth;
        thumb.style.transition = '';
        window.setTimeout(() => {
          if (!thumb.isConnected) return;
          thumb.style.width = Math.round(target.w) + 'px';
          thumb.style.height = Math.round(target.h) + 'px';
          thumb.style.transform = `translate(${Math.round(target.x)}px, ${Math.round(target.y)}px)`;
        }, 0);
      } else {
        thumb.style.transition = 'none';
        thumb.style.width = Math.round(target.w) + 'px';
        thumb.style.height = Math.round(target.h) + 'px';
        thumb.style.transform = `translate(${Math.round(target.x)}px, ${Math.round(target.y)}px)`;
        thumb.classList.add('is-ready');
        void thumb.offsetWidth;
        thumb.style.transition = '';
      }
      settings_prev = null;
      const ensure_visible = () => {
        if (tabs.scrollWidth > tabs.clientWidth + 1) {
          if (target.x < tabs.scrollLeft) tabs.scrollLeft = target.x;
          else if (target.x + target.w > tabs.scrollLeft + tabs.clientWidth) tabs.scrollLeft = target.x + target.w - tabs.clientWidth;
        }
        if (tabs.scrollHeight > tabs.clientHeight + 1) {
          if (target.y < tabs.scrollTop) tabs.scrollTop = target.y;
          else if (target.y + target.h > tabs.scrollTop + tabs.clientHeight) tabs.scrollTop = target.y + target.h - tabs.clientHeight;
        }
      };
      ensure_visible();
      if (settings_focus_key && settings_focus_key === activeKey) {
        settings_focus_key = '';
        try { active.focus({ preventScroll: true }); } catch { active.focus(); }
        ensure_visible();
      }
      const panel = dialog.querySelector('#settingsAppearancePanel, #settingsProvidersPanel, #settingsInstructionsPanel, #settingsUsagePanel, #settingsCostPanel, .settings-tool-panel');
      if (panel && !panel.dataset.amEntered) {
        panel.dataset.amEntered = '1';
        panel.setAttribute('role', 'tabpanel');
        if (!reduce_motion()) {
          panel.classList.add('am-panel-enter');
          panel.addEventListener('animationend', () => panel.classList.remove('am-panel-enter'), { once: true });
        }
      }
    }
    enhance_settings_fields(dialog);
    if (!tabs.dataset.amKeys) {
      tabs.dataset.amKeys = '1';
      tabs.addEventListener('keydown', event => {
        const keys = ['ArrowDown', 'ArrowRight', 'ArrowUp', 'ArrowLeft', 'Home', 'End'];
        if (!keys.includes(event.key)) return;
        const buttons = Array.from(tabs.querySelectorAll('[data-settings-tab]'));
        if (!buttons.length) return;
        const current = buttons.indexOf(document.activeElement);
        let next = current;
        if (event.key === 'Home') next = 0;
        else if (event.key === 'End') next = buttons.length - 1;
        else if (event.key === 'ArrowDown' || event.key === 'ArrowRight') next = (current + 1) % buttons.length;
        else next = (current <= 0 ? buttons.length : current) - 1;
        event.preventDefault();
        const next_button = buttons[next];
        settings_focus_key = next_button.dataset.settingsTab || '';
        next_button.focus();
        next_button.click();
      });
    }
  }

  /* ---------- chat: the Important Topics rail ---------- */
  function lesson_topics(lesson) {
    if (!lesson) return [];
    const found = [];
    const seen = new Set();
    const push = (title, excerpt, kind) => {
      const clean = String(title || '').replace(/\s+/g, ' ').trim();
      if (!clean || clean.length < 3 || clean.length > 90) return;
      const key = clean.toLowerCase();
      if (seen.has(key)) return;
      if (/^(check your understanding|important terms|key terms|sources consulted|sources|flashcards|suggested flashcards|test your understanding)$/i.test(clean)) return;
      seen.add(key);
      const ex = String(excerpt || '').replace(/\s+/g, ' ').trim().slice(0, 130);
      found.push({ title: clean, excerpt: ex || 'Open this topic in the answer', kind });
    };
    lesson.querySelectorAll('h3').forEach(heading => {
      let next = heading.nextElementSibling;
      let excerpt = '';
      while (next && !/^(H2|H3)$/.test(next.tagName)) {
        if (/^(P|UL|OL|BLOCKQUOTE)$/.test(next.tagName) || next.classList.contains('notice')) {
          excerpt = next.textContent || '';
          if (excerpt.trim()) break;
        }
        next = next.nextElementSibling;
      }
      push(heading.textContent, excerpt, 'heading');
    });
    lesson.querySelectorAll('details > summary').forEach(summary => {
      if (found.length >= 9) return;
      const parent = summary.parentElement;
      const body = parent ? Array.from(parent.children).filter(child => child !== summary).map(child => child.textContent).join(' ') : '';
      push(summary.textContent, body || 'Review this question', 'details');
    });
    if (!found.length) {
      const title = lesson.querySelector('h2');
      if (title) {
        const p = title.nextElementSibling && title.nextElementSibling.tagName === 'P' ? title.nextElementSibling.textContent : '';
        push(title.textContent, p, 'heading');
      }
    }
    return found.slice(0, 8);
  }

  function build_topics_panel(items) {
    const panel = document.createElement('section');
    panel.className = 'am-topics [&:where(*,#tw-sheet-amoled)]:[margin:12px_0_8px] [&:where(*,#tw-sheet-amoled)]:[min-width:0px] [&:where(*,#tw-sheet-amoled)]:[padding:9px_10px_10px] [&:where(*,#tw-sheet-amoled)]:[border:1px_solid_#1d2c50] [&:where(*,#tw-sheet-amoled)]:[border-radius:12px] [&:where(*,#tw-sheet-amoled)]:[background:#080d19]';
    panel.setAttribute('aria-label', 'Important topics');
    panel.dataset.amKey = items.map(item => item.title).join('|');
    panel.innerHTML = `<div class="am-topics-head [&:where(*,#tw-sheet-amoled)]:[margin-bottom:7px] [&:where(*,#tw-sheet-amoled)]:[display:flex] [&:where(*,#tw-sheet-amoled)]:[align-items:center]">
      <div class="am-topics-title [&:where(*,#tw-sheet-amoled)]:[display:inline-flex] [&:where(*,#tw-sheet-amoled)]:[align-items:center] [&:where(*,#tw-sheet-amoled)]:[gap:7px] [&:where(*,#tw-sheet-amoled)]:[color:#a9bcff] [&:where(*,#tw-sheet-amoled)]:[font-size:11px] [&:where(*,#tw-sheet-amoled)]:[font-weight:700] [&:where(*,#tw-sheet-amoled)]:[letter-spacing:.01em]"><span>Important topics</span><span class="am-topics-count [&:where(*,#tw-sheet-amoled)]:[display:inline-grid] [&:where(*,#tw-sheet-amoled)]:[height:18px] [&:where(*,#tw-sheet-amoled)]:[min-width:18px] [&:where(*,#tw-sheet-amoled)]:[place-items:center] [&:where(*,#tw-sheet-amoled)]:[border-radius:99px] [&:where(*,#tw-sheet-amoled)]:[padding:0_5px] [&:where(*,#tw-sheet-amoled)]:[background:#18254a] [&:where(*,#tw-sheet-amoled)]:[color:#c5d3ff] [&:where(*,#tw-sheet-amoled)]:[font-size:10px] [&:where(*,#tw-sheet-amoled)]:[font-weight:700]">${items.length}</span></div>
    </div>
    <div class="am-topics-list [&:where(*,#tw-sheet-amoled)]:[display:flex] [&:where(*,#tw-sheet-amoled)]:[gap:6px] [&:where(*,#tw-sheet-amoled)]:[overflow-x:auto] [&:where(*,#tw-sheet-amoled)]:[padding-bottom:1px] [&:where(*,#tw-sheet-amoled)]:[scrollbar-width:thin] [&:where(*,#tw-sheet-amoled)]:[scrollbar-color:#334a83_transparent]">${items.map((item, index) => `<div class="am-topic-card [&:where(*,#tw-sheet-amoled)]:[display:flex] [&:where(*,#tw-sheet-amoled)]:[align-items:center] [&:where(*,#tw-sheet-amoled)]:[flex:0_0_auto] [&:where(*,#tw-sheet-amoled)]:[height:32px] [&:where(*,#tw-sheet-amoled)]:[max-width:230px] [&:where(*,#tw-sheet-amoled)]:[border:1px_solid_#263a68] [&:where(*,#tw-sheet-amoled)]:[border-radius:9px] [&:where(*,#tw-sheet-amoled)]:[background:#101a31] [&:where(*,#tw-sheet-amoled)]:[overflow:hidden] [&:where(*,#tw-sheet-amoled)]:[transition:background_var(--dur-1),_border-color_var(--dur-1)] [&:where(*,#tw-sheet-amoled):hover]:[background:#162444] [&:where(*,#tw-sheet-amoled):hover]:[border-color:#4865a5]" data-am-topic="${index}">
      <button class="am-topic-main" type="button" data-am-topic-open="${index}" title="Jump to ${escape_html(item.title)}">
        <strong>${escape_html(item.title)}</strong>
      </button>
      <button class="am-topic-plus [&:where(*,#tw-sheet-amoled)]:[display:inline-grid] [&:where(*,#tw-sheet-amoled)]:[height:30px] [&:where(*,#tw-sheet-amoled)]:[width:30px] [&:where(*,#tw-sheet-amoled)]:[min-width:30px] [&:where(*,#tw-sheet-amoled)]:[place-items:center] [&:where(*,#tw-sheet-amoled)]:[border:0] [&:where(*,#tw-sheet-amoled)]:[background:transparent] [&:where(*,#tw-sheet-amoled)]:[color:#9fb6ff] [&:where(*,#tw-sheet-amoled)]:[cursor:pointer] [&:where(*,#tw-sheet-amoled)]:[transition:background_var(--dur-1),_color_var(--dur-1)] [&:where(*,#tw-sheet-amoled):hover]:[background:#243a70] [&:where(*,#tw-sheet-amoled):hover]:[color:#edf2ff] [&:where(*,#tw-sheet-amoled)_svg]:[height:13px] [&:where(*,#tw-sheet-amoled)_svg]:[width:13px]" type="button" data-am-topic-plus="${index}" aria-label="Ask more about ${escape_html(item.title)}" title="Ask a follow-up">${plus_svg()}</button>
    </div>`).join('')}</div>`;
    return panel;
  }

  function escape_html(value) {
    return String(value ?? '').replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[char]));
  }

  function latest_lesson(main) {
    const lessons = main.querySelectorAll('.message.assistant:not(.status-message) .lesson');
    return lessons.length ? lessons[lessons.length - 1] : null;
  }

  function enhance_topics() {
    const main = document.getElementById('main');
    if (!main) return;
    const workbench = main.querySelector('.workbench');
    workbench?.querySelector(':scope > .am-topics')?.remove();
    workbench?.querySelector(':scope > .am-topics-scrim')?.remove();
    workbench?.classList.remove('am-has-topics', 'am-topics-closed', 'am-topics-open');
    document.querySelector('.am-topics-toggle')?.remove();
    document.documentElement.classList.remove('am-topics-present', 'am-context-open');

    const lesson = latest_lesson(main);
    const article = lesson?.closest('.message.assistant');
    const previous = article?.querySelector(':scope > .am-topics');
    const items = lesson ? lesson_topics(lesson) : [];
    topics = items;
    if (!article || !items.length) {
      previous?.remove();
      return;
    }

    const key = items.map(item => item.title).join('|');
    let panel = previous;
    if (!panel || panel.dataset.amKey !== key) {
      const fresh = build_topics_panel(items);
      if (panel) panel.replaceWith(fresh);
      else {
        const actions = article.querySelector(':scope > .msg-actions');
        if (actions) actions.before(fresh); else article.appendChild(fresh);
      }
      panel = fresh;
    }
  }

  function find_topic_target(kind, title) {
    const lesson = latest_lesson(document.getElementById('main') || document);
    if (!lesson) return null;
    const selector = kind === 'details' ? 'details > summary' : 'h3';
    const candidates = Array.from(lesson.querySelectorAll(selector));
    return candidates.find(node => (node.textContent || '').replace(/\s+/g, ' ').trim() === title) || null;
  }

  document.addEventListener('click', event => {
    const target = event.target instanceof Element ? event.target : null;
    if (!target) return;
    const plus = target.closest('[data-am-topic-plus]');
    if (plus) {
      const index = Number(plus.getAttribute('data-am-topic-plus'));
      const item = topics[index];
      const prompt = document.getElementById('prompt');
      if (!item || !prompt) return;
      prompt.value = `Explain ${item.title} in more detail.`;
      prompt.dispatchEvent(new Event('input', { bubbles: true }));
      prompt.focus();
      try { prompt.setSelectionRange(prompt.value.length, prompt.value.length); } catch {}
      return;
    }
    const open = target.closest('[data-am-topic-open]');
    if (open) {
      const index = Number(open.getAttribute('data-am-topic-open'));
      const item = topics[index];
      if (!item) return;
      const node = find_topic_target(item.kind, item.title);
      if (!node) return;
      if (item.kind === 'details' && node.parentElement) node.parentElement.open = true;
      node.scrollIntoView({ behavior: 'smooth', block: 'center' });
      node.classList.remove('am-topic-flash');
      void node.offsetWidth;
      node.classList.add('am-topic-flash');
    }
  });

  /* ======================================================================
     Catalog enhancements: motion 04 / 07 / 14 / 15 + component patterns.
     Everything here has to be idempotent because the observer calls enhance()
     constantly. Run twice without guards and the DOM turns into a shitshow.
     ====================================================================== */

  const EYE_OPEN = '<svg viewBox="0 0 16 16"><path d="M1.5 8s2.4-4.2 6.5-4.2S14.5 8 14.5 8s-2.4 4.2-6.5 4.2S1.5 8 1.5 8Z"/><circle cx="8" cy="8" r="1.9"/></svg>';
  const EYE_OFF = '<svg viewBox="0 0 16 16"><path d="M2 2l12 12M6.2 4.1c.6-.2 1.2-.3 1.8-.3 4.1 0 6.5 4.2 6.5 4.2a12 12 0 0 1-2.3 2.8M9.6 11.8c-.5.2-1 .3-1.6.3-4.1 0-6.5-4.2-6.5-4.2a12 12 0 0 1 3-3.4"/><path d="M6.6 6.6a2 2 0 0 0 2.8 2.8"/></svg>';
  const COPY_ICON = '<svg viewBox="0 0 16 16"><rect x="5.2" y="5.2" width="8" height="8" rx="1.6"/><path d="M10.8 5.2V4.4a1.6 1.6 0 0 0-1.6-1.6H4.4a1.6 1.6 0 0 0-1.6 1.6v4.8a1.6 1.6 0 0 0 1.6 1.6h.8"/></svg>';
  const THUMB_UP = '<svg viewBox="0 0 16 16"><path d="M2.5 7.3h2.2v6.2H2.5zM4.7 12.6l2.7.7c.4.1.9.1 1.3 0l3.3-.8c.7-.2 1.2-.8 1.3-1.5l.5-3.1c.1-.9-.6-1.7-1.5-1.7H9.6l.6-2.4c.2-.8-.4-1.5-1.1-1.5-.4 0-.7.2-.9.5L4.7 7.3"/></svg>';
  const THUMB_DOWN = '<svg viewBox="0 0 16 16"><path d="M13.5 8.7h-2.2V2.5h2.2zM11.3 3.4 8.6 2.7c-.4-.1-.9-.1-1.3 0l-3.3.8c-.7.2-1.2.8-1.3 1.5l-.5 3.1c-.1.9.6 1.7 1.5 1.7h2.9l-.6 2.4c-.2.8.4 1.5 1.1 1.5.4 0 .7-.2.9-.5l3.3-4.9"/></svg>';
  const LIB_ICON = '<svg viewBox="0 0 16 16"><path d="M2.5 4.2h4l1.4 1.4h5.6v6.2a1.2 1.2 0 0 1-1.2 1.2h-9a1.2 1.2 0 0 1-1.2-1.2Z"/></svg>';
  const MIC_ICON = '<svg viewBox="0 0 16 16"><rect x="5.8" y="1.8" width="4.4" height="7.6" rx="2.2"/><path d="M3.6 7.6a4.4 4.4 0 0 0 8.8 0M8 12v2.2M5.6 14.2h4.8"/></svg>';
  const SPEAK_ICON = '<svg viewBox="0 0 16 16"><path d="M2.5 6h2.6L8.5 3v10L5.1 10H2.5Z"/><path d="M10.8 5.6a3.4 3.4 0 0 1 0 4.8M12.6 3.8a6 6 0 0 1 0 8.4"/></svg>';
  const AUDIO_PLAY = '<svg viewBox="0 0 16 16"><path d="M5.5 3.4 12.8 8l-7.3 4.6Z" fill="currentColor" stroke="none"/></svg>';
  const AUDIO_PAUSE = '<svg viewBox="0 0 16 16"><rect x="4.2" y="3.4" width="2.5" height="9.2" rx=".8" fill="currentColor" stroke="none"/><rect x="9.3" y="3.4" width="2.5" height="9.2" rx=".8" fill="currentColor" stroke="none"/></svg>';
  const AUDIO_BACK = '<svg viewBox="0 0 16 16"><path d="M3.4 7.4A5 5 0 1 1 4.2 11"/><path d="M2.7 3.4v4h4"/></svg>';
  const AUDIO_FWD = '<svg viewBox="0 0 16 16"><path d="M12.6 7.4A5 5 0 1 0 11.8 11"/><path d="M13.3 3.4v4h-4"/></svg>';
  let settings_prev = null;
  let settings_focus_key = '';
  let seg_prev = null;
  let seg_focus = null;
  let flip_pending = false;
  let stagger_observer = null;
  let recognition = null;
  let speaking_btn = null;

  const reduce_motion = () => {
    if (document.documentElement.classList.contains('optical-still')) return true;
    return !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  };

  function am_toast(message) {
    if (typeof window.toast === 'function') {
      try { window.toast(message); return; } catch {}
    }
    const el = document.getElementById('toast');
    if (!el) return;
    el.textContent = message;
    el.hidden = false;
    clearTimeout(am_toast.timer);
    am_toast.timer = setTimeout(() => { el.hidden = true; }, 2300);
  }

  function short_hash(text) {
    let hash = 0;
    const value = String(text || '').slice(0, 800);
    for (let i = 0; i < value.length; i++) hash = (hash * 31 + value.charCodeAt(i)) | 0;
    return Math.abs(hash).toString(36) + '-' + value.length;
  }

  /* ---------- motion 04 / E2: the sliding thumb on segmented controls ---------- */
  function position_segment(seg, instant) {
    if (!seg || !seg.isConnected) return;
    const thumb = seg.querySelector(':scope > .am-thumb');
    if (!thumb) return;
    const active = seg.querySelector(':scope > button.active, :scope > button[aria-selected="true"], :scope > button[aria-pressed="true"]');
    if (!active) { thumb.classList.remove('is-ready'); return; }
    const segRect = seg.getBoundingClientRect();
    const rect = active.getBoundingClientRect();
    if (!segRect.width || !rect.width) return;
    const x = rect.left - segRect.left - seg.clientLeft + seg.scrollLeft;
    const y = rect.top - segRect.top - seg.clientTop + seg.scrollTop;
    if (instant) thumb.style.transition = 'none';
    thumb.style.width = Math.round(rect.width) + 'px';
    thumb.style.height = Math.round(rect.height) + 'px';
    thumb.style.transform = `translate(${Math.round(x)}px, ${Math.round(y)}px)`;
    if (instant) { void thumb.offsetWidth; thumb.style.transition = ''; }
    thumb.classList.add('is-ready');
  }

  function enhance_segments() {
    document.querySelectorAll('.source-filters, .context-tabs').forEach(seg => {
      seg.classList.add('am-seg');
      let thumb = seg.querySelector(':scope > .am-thumb');
      const fresh = !thumb;
      if (!thumb) {
        thumb = document.createElement('span');
        thumb.className = 'am-thumb [.am-seg_>_&:where(*,#tw-sheet-amoled)]:[position:absolute] [.am-seg_>_&:where(*,#tw-sheet-amoled)]:[top:0] [.am-seg_>_&:where(*,#tw-sheet-amoled)]:[left:0] [.am-seg_>_&:where(*,#tw-sheet-amoled)]:[z-index:0] [.am-seg_>_&:where(*,#tw-sheet-amoled)]:[pointer-events:none] [.am-seg_>_&:where(*,#tw-sheet-amoled)]:[border-radius:9px] [.am-seg_>_&:where(*,#tw-sheet-amoled)]:[opacity:0] [.am-seg_>_&:where(*,#tw-sheet-amoled)]:[background:#1d1d23] [.am-seg_>_&:where(*,#tw-sheet-amoled)]:[border:1px_solid_#32323b] [.am-seg_>_&:where(*,#tw-sheet-amoled)]:[box-shadow:0_1px_0_#ffffff08,_0_4px_14px_#0007] [.am-seg_>_&:where(*,#tw-sheet-amoled)]:[transition:transform_var(--dur-2)_var(--ease-out),_width_var(--dur-2)_var(--ease-out),_height_var(--dur-2)_var(--ease-out),_opacity_var(--dur-1)_ease,_background_var(--dur-1)] [.am-seg_>_&:where(*,#tw-sheet-amoled).is-ready]:[opacity:1] [.source-filters.am-seg_&:where(*,#tw-sheet-amoled)]:[background:#1c1c22] [.source-filters.am-seg_&:where(*,#tw-sheet-amoled)]:[border-color:#30303a] [.context-tabs.am-seg_&:where(*,#tw-sheet-amoled)]:[background:#1d1d23] [.context-tabs.am-seg_&:where(*,#tw-sheet-amoled)]:[border-color:#32323c] [.context-tabs.am-seg_&:where(*,#tw-sheet-amoled).is-ready]:[opacity:1] [@media(prefers-reduced-motion:reduce)]:[&:where(*,#tw-sheet-amoled)]:[transition:none]! [.optical-still_&:where(*,#tw-sheet-amoled)]:[transition:none]!';
        thumb.setAttribute('aria-hidden', 'true');
        seg.prepend(thumb);
      }
      const key = seg.classList.contains('source-filters') ? 'source-filters' : 'context-tabs';
      const prev = fresh && seg_prev && seg_prev.key === key ? seg_prev : null;
      if (prev) {
        const segRect = seg.getBoundingClientRect();
        const prevRect = prev.rect;
        if (!reduce_motion() && segRect.width > 0 && prevRect.width > 0 && prevRect.height > 0) {
          const x = prevRect.left - segRect.left - seg.clientLeft + seg.scrollLeft;
          const y = prevRect.top - segRect.top - seg.clientTop + seg.scrollTop;
          thumb.style.transition = 'none';
          thumb.style.width = Math.round(prevRect.width) + 'px';
          thumb.style.height = Math.round(prevRect.height) + 'px';
          thumb.style.transform = `translate(${Math.round(x)}px, ${Math.round(y)}px)`;
          thumb.classList.add('is-ready');
          void thumb.offsetWidth;
          thumb.style.transition = '';
          window.setTimeout(() => { if (seg.isConnected) position_segment(seg, false); }, 0);
        } else {
          position_segment(seg, true);
        }
      } else {
        position_segment(seg, fresh);
      }
      if (fresh) seg_prev = null;
      const active_button = seg.querySelector(':scope > button.active, :scope > button[aria-selected="true"], :scope > button[aria-pressed="true"]');
      const buttons = Array.from(seg.querySelectorAll(':scope > button'));
      buttons.forEach(button => { button.tabIndex = button === active_button ? 0 : -1; });
      if (fresh && seg_focus && seg_focus.key === key) {
        const target_button = buttons[Math.min(seg_focus.index, buttons.length - 1)];
        seg_focus = null;
        if (target_button) { try { target_button.focus({ preventScroll: true }); } catch { target_button.focus(); } }
      }
      if (!seg.dataset.amKeys) {
        seg.dataset.amKeys = '1';
        seg.addEventListener('keydown', event => {
          if (!['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Home', 'End'].includes(event.key)) return;
          const buttons = Array.from(seg.querySelectorAll(':scope > button'));
          if (!buttons.length) return;
          const current = buttons.indexOf(document.activeElement);
          let next = current;
          if (event.key === 'Home') next = 0;
          else if (event.key === 'End') next = buttons.length - 1;
          else if (event.key === 'ArrowRight' || event.key === 'ArrowDown') next = (Math.max(current, 0) + 1) % buttons.length;
          else next = (current <= 0 ? buttons.length : current) - 1;
          event.preventDefault();
          const focusKey = seg.classList.contains('source-filters') ? 'source-filters' : 'context-tabs';
          seg_focus = { key: focusKey, index: next };
          buttons[next].focus();
          buttons[next].click();
        });
      }
    });
  }

  /* ---------- E15 / E16: extra settings field bits and bobs ---------- */
  function enhance_settings_fields(dialog) {
    const key = dialog.querySelector('#liveSetupApiKey');
    if (key) {
      const field = key.closest('.setup-field');
      if (field) {
        field.classList.add('am-key-field');
        let tools = field.querySelector(':scope > .am-key-tools');
        if (!tools) {
          tools = document.createElement('div');
          tools.className = 'am-key-tools [&:where(*,#tw-sheet-amoled)]:[position:absolute] [&:where(*,#tw-sheet-amoled)]:[right:17px] [&:where(*,#tw-sheet-amoled)]:[bottom:5px] [&:where(*,#tw-sheet-amoled)]:[display:flex] [&:where(*,#tw-sheet-amoled)]:[align-items:center] [&:where(*,#tw-sheet-amoled)]:[gap:2px] [&:where(*,#tw-sheet-amoled)]:[z-index:2] [&:where(*,#tw-sheet-amoled)_button]:[display:grid] [&:where(*,#tw-sheet-amoled)_button]:[height:30px] [&:where(*,#tw-sheet-amoled)_button]:[width:30px] [&:where(*,#tw-sheet-amoled)_button]:[min-width:30px] [&:where(*,#tw-sheet-amoled)_button]:[place-items:center] [&:where(*,#tw-sheet-amoled)_button]:[border-radius:8px] [&:where(*,#tw-sheet-amoled)_button]:[border:1px_solid_var(--am-button-border)]! [&:where(*,#tw-sheet-amoled)_button]:[background:var(--am-button-fill)]! [&:where(*,#tw-sheet-amoled)_button]:[color:var(--am-button-text)]! [&:where(*,#tw-sheet-amoled)_button]:[cursor:pointer] [&:where(*,#tw-sheet-amoled)_button]:[transition:background_var(--dur-1),_color_var(--dur-1),_border-color_var(--dur-1)] [&:where(*,#tw-sheet-amoled)_button:hover]:[background:var(--am-button-hover)]! [&:where(*,#tw-sheet-amoled)_button:hover]:[border-color:var(--am-button-border-hover)]! [&:where(*,#tw-sheet-amoled)_button:hover]:[color:#fff]! [&:where(*,#tw-sheet-amoled)_svg]:[height:16px] [&:where(*,#tw-sheet-amoled)_svg]:[width:16px] [&:where(*,#tw-sheet-amoled)_svg]:[fill:none] [&:where(*,#tw-sheet-amoled)_svg]:[stroke:currentColor] [&:where(*,#tw-sheet-amoled)_svg]:[stroke-width:1.6] [&:where(*,#tw-sheet-amoled)_svg]:[stroke-linecap:round] [&:where(*,#tw-sheet-amoled)_svg]:[stroke-linejoin:round] [&:where(*,#tw-sheet-amoled)_button]:[background-image:none]! [&:where(*,#tw-sheet-amoled)_button]:[box-shadow:0_1px_2px_#0000000d,_inset_0_-1px_#ffffff0f]! [&:where(*,#tw-sheet-amoled)_button]:[text-shadow:none]!';
          tools.innerHTML = `<button type="button" class="am-input-action" data-am-key-toggle aria-label="Show API key" title="Show API key" aria-pressed="false">${EYE_OPEN}</button><button type="button" class="am-input-action" data-am-key-copy aria-label="Copy API key" title="Copy API key">${COPY_ICON}</button>`;
          field.appendChild(tools);
          tools.addEventListener('click', event => {
            const button = event.target instanceof Element ? event.target.closest('button') : null;
            if (!button) return;
            if (button.hasAttribute('data-am-key-toggle')) {
              const show = key.type === 'password';
              key.type = show ? 'text' : 'password';
              button.setAttribute('aria-pressed', String(show));
              button.setAttribute('aria-label', show ? 'Hide API key' : 'Show API key');
              button.title = show ? 'Hide API key' : 'Show API key';
              button.innerHTML = show ? EYE_OFF : EYE_OPEN;
            } else if (button.hasAttribute('data-am-key-copy')) {
              const value = key.value || '';
              if (!value) { am_toast('No API key to copy yet.'); return; }
              const copied = () => {
                button.innerHTML = '<svg viewBox="0 0 16 16"><path d="m3.2 8.4 3.1 3.1 6.5-6.8"/></svg>';
                button.title = 'Copied';
                am_toast('API key copied to clipboard.');
                setTimeout(() => { if (button.isConnected) { button.innerHTML = COPY_ICON; button.title = 'Copy API key'; } }, 1600);
              };
              if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
                navigator.clipboard.writeText(value).then(copied).catch(() => am_toast('Could not copy the API key.'));
              } else {
                try { key.select(); document.execCommand('copy'); copied(); } catch { am_toast('Could not copy the API key.'); }
              }
            }
          });
        }
        tools.style.top = Math.round(key.offsetTop + Math.max(0, (key.offsetHeight - 30) / 2)) + 'px';
        tools.style.bottom = 'auto';
      }
    }
    dialog.querySelectorAll('.rate-row input[type="number"]').forEach(input => {
      const label = input.closest('label');
      if (!label || label.querySelector(':scope > .am-number-steps')) return;
      const field = String(input.name || 'rate').replace(/_/g, ' ');
      const steps = document.createElement('div');
      steps.className = 'am-number-steps [&:where(*,#tw-sheet-amoled)]:[position:absolute] [&:where(*,#tw-sheet-amoled)]:[right:3px] [&:where(*,#tw-sheet-amoled)]:[bottom:3px] [&:where(*,#tw-sheet-amoled)]:[display:grid] [&:where(*,#tw-sheet-amoled)]:[grid-template-columns:24px_24px] [&:where(*,#tw-sheet-amoled)]:[gap:2px] [&:where(*,#tw-sheet-amoled)]:[z-index:2] [&:where(*,#tw-sheet-amoled)_button]:[display:grid] [&:where(*,#tw-sheet-amoled)_button]:[height:24px] [&:where(*,#tw-sheet-amoled)_button]:[width:24px] [&:where(*,#tw-sheet-amoled)_button]:[place-items:center] [&:where(*,#tw-sheet-amoled)_button]:[border-radius:6px] [&:where(*,#tw-sheet-amoled)_button]:[padding:0px] [&:where(*,#tw-sheet-amoled)_button]:[border:1px_solid_var(--am-button-border)]! [&:where(*,#tw-sheet-amoled)_button]:[background:var(--am-button-fill)]! [&:where(*,#tw-sheet-amoled)_button]:[color:var(--am-button-text)]! [&:where(*,#tw-sheet-amoled)_button]:[cursor:pointer] [&:where(*,#tw-sheet-amoled)_button]:[font-size:13px] [&:where(*,#tw-sheet-amoled)_button]:[line-height:1] [&:where(*,#tw-sheet-amoled)_button]:[transition:background_var(--dur-1),_color_var(--dur-1),_border-color_var(--dur-1)] [&:where(*,#tw-sheet-amoled)_button:hover]:[background:#1b1b21] [&:where(*,#tw-sheet-amoled)_button:hover]:[border-color:#383842] [&:where(*,#tw-sheet-amoled)_button:hover]:[color:#fff] [&:where(*,#tw-sheet-amoled)_button:active]:[transform:scale(.94)] [&:where(*,#tw-sheet-amoled)_button:disabled]:[cursor:not-allowed] [&:where(*,#tw-sheet-amoled)_button:disabled]:[opacity:.35] [&:where(*,#tw-sheet-amoled)_button]:[background-image:none]! [&:where(*,#tw-sheet-amoled)_button]:[box-shadow:0_1px_2px_#0000000d,_inset_0_-1px_#ffffff0f]! [&:where(*,#tw-sheet-amoled)_button]:[text-shadow:none]! [&:where(*,#tw-sheet-amoled)_button:hover:not(:disabled)]:[background:var(--am-button-hover)]! [&:where(*,#tw-sheet-amoled)_button:hover:not(:disabled)]:[border-color:var(--am-button-border-hover)]! [&:where(*,#tw-sheet-amoled)_button:hover:not(:disabled)]:[color:#fff]!';
      steps.innerHTML = `<button type="button" tabindex="-1" data-am-step="-1" aria-label="Decrease ${escape_html(field)}" title="Decrease">−</button><button type="button" tabindex="-1" data-am-step="1" aria-label="Increase ${escape_html(field)}" title="Increase">+</button>`;
      steps.addEventListener('click', event => {
        const button = event.target instanceof Element ? event.target.closest('[data-am-step]') : null;
        if (!button) return;
        event.preventDefault();
        event.stopPropagation();
        if (input.disabled) return;
        const dir = Number(button.getAttribute('data-am-step'));
        const step = Number(input.step) || 0.01;
        const min = input.min !== '' && Number.isFinite(Number(input.min)) ? Number(input.min) : -Infinity;
        const max = input.max !== '' && Number.isFinite(Number(input.max)) ? Number(input.max) : Infinity;
        const current = Number(input.value) || 0;
        let next = Math.round((current + dir * step) * 100000) / 100000;
        next = Math.min(max, Math.max(min, next));
        input.value = String(next);
        input.dispatchEvent(new Event('input', { bubbles: true }));
        input.dispatchEvent(new Event('change', { bubbles: true }));
      });
      const update_disabled = () => {
        const min = input.min !== '' && Number.isFinite(Number(input.min)) ? Number(input.min) : -Infinity;
        const max = input.max !== '' && Number.isFinite(Number(input.max)) ? Number(input.max) : Infinity;
        const value = Number(input.value);
        const buttons = steps.querySelectorAll('button');
        if (buttons[0]) buttons[0].disabled = input.disabled || (Number.isFinite(value) && value <= min);
        if (buttons[1]) buttons[1].disabled = input.disabled || (Number.isFinite(value) && value >= max);
      };
      label.appendChild(steps);
      update_disabled();
      input.addEventListener('input', update_disabled);
      input.addEventListener('change', update_disabled);
    });
  }

  function enhance_search_palette() {
    const dialog = document.getElementById('dialog');
    if (!dialog || dialog.dataset.dialog !== 'search') return;
    const input = dialog.querySelector('#globalSearch');
    const results = dialog.querySelector('#globalResults');
    if (!dialog.querySelector('.am-cmd-foot')) {
      const foot = document.createElement('div');
      foot.className = 'am-cmd-foot [&:where(*,#tw-sheet-amoled)]:[display:flex] [&:where(*,#tw-sheet-amoled)]:[align-items:center] [&:where(*,#tw-sheet-amoled)]:[gap:12px] [&:where(*,#tw-sheet-amoled)]:[padding:9px_14px] [&:where(*,#tw-sheet-amoled)]:[border-top:1px_solid_#18181d] [&:where(*,#tw-sheet-amoled)]:[color:#8f8f96] [&:where(*,#tw-sheet-amoled)]:[font-size:10.5px] [&:where(*,#tw-sheet-amoled)]:[background:#060608] [&:where(*,#tw-sheet-amoled)_span]:[display:inline-flex] [&:where(*,#tw-sheet-amoled)_span]:[align-items:center] [&:where(*,#tw-sheet-amoled)_span]:[gap:4px] [&:where(*,#tw-sheet-amoled)_kbd]:[min-height:18px] [&:where(*,#tw-sheet-amoled)_kbd]:[padding:1px_5px] [&:where(*,#tw-sheet-amoled)_kbd]:[font-size:9px]';
      foot.setAttribute('aria-hidden', 'true');
      foot.innerHTML = '<span><kbd>↑</kbd><kbd>↓</kbd> navigate</span><span><kbd>Enter</kbd> open</span><span><kbd>Esc</kbd> close</span>';
      dialog.appendChild(foot);
    }
    const select_row = index => {
      if (!results || !input) return;
      const rows = Array.from(results.querySelectorAll('button.row'));
      if (!rows.length) { input.removeAttribute('aria-activedescendant'); input.setAttribute('aria-expanded', 'false'); return; }
      const next = Math.min(rows.length - 1, Math.max(0, index));
      rows.forEach((row, i) => row.setAttribute('aria-selected', String(i === next)));
      input.setAttribute('aria-activedescendant', rows[next].id);
      rows[next].scrollIntoView({ block: 'nearest' });
    };
    const decorate_results = () => {
      if (!results || !input) return;
      input.setAttribute('role', 'combobox');
      input.setAttribute('aria-controls', 'globalResults');
      input.setAttribute('aria-autocomplete', 'list');
      results.setAttribute('role', 'listbox');
      const rows = Array.from(results.querySelectorAll('button.row'));
      const selected = rows.findIndex(row => row.getAttribute('aria-selected') === 'true');
      rows.forEach((row, index) => {
        row.setAttribute('role', 'option');
        row.id = 'globalResult-' + index;
        row.setAttribute('aria-selected', String(index === (selected >= 0 ? selected : 0)));
        row.tabIndex = -1;
      });
      input.setAttribute('aria-expanded', String(rows.length > 0));
      if (rows.length) input.setAttribute('aria-activedescendant', rows[selected >= 0 ? selected : 0].id);
      else input.removeAttribute('aria-activedescendant');
    };
    if (input && results && !input.dataset.amCmdKeys) {
      input.dataset.amCmdKeys = '1';
      input.addEventListener('keydown', event => {
        if (!['ArrowDown', 'ArrowUp', 'Home', 'End', 'Enter'].includes(event.key)) return;
        const rows = Array.from(results.querySelectorAll('button.row'));
        if (!rows.length) return;
        const selected = rows.findIndex(row => row.getAttribute('aria-selected') === 'true');
        if (event.key === 'Enter') {
          event.preventDefault();
          event.stopImmediatePropagation();
          (rows[selected >= 0 ? selected : 0]).click();
          return;
        }
        event.preventDefault();
        event.stopImmediatePropagation();
        let next = selected;
        if (event.key === 'Home') next = 0;
        else if (event.key === 'End') next = rows.length - 1;
        else if (event.key === 'ArrowDown') next = (Math.max(selected, -1) + 1) % rows.length;
        else next = (selected <= 0 ? rows.length : selected) - 1;
        select_row(next);
      }, true);
      input.addEventListener('input', () => {
        decorate_results();
        window.setTimeout(() => {
          if (input.isConnected && results.isConnected) {
            results.querySelectorAll('button.row').forEach(row => row.removeAttribute('aria-selected'));
            decorate_results();
          }
        }, 0);
      });
    }
    decorate_results();
  }

  /* ---------- F3..F35: chat surfaces, bubbles, citations and all that bollocks ---------- */
  function enhance_source_lists() {
    document.querySelectorAll('.lesson-sources').forEach(list => {
      if (list.classList.contains('am-source-list')) return;
      list.classList.add('am-source-list');
      list.querySelectorAll(':scope > li').forEach(li => {
        const anchor = li.querySelector(':scope > a');
        if (!anchor) return;
        const href = anchor.getAttribute('href') || '';
        const title = (anchor.textContent || href).replace(/\s+/g, ' ').trim();
        let domain = li.dataset.sourceDomain || '';
        if (!domain) { try { domain = new URL(href).hostname; } catch { domain = ''; } }
        const id = li.dataset.sourceId || '';
        const snippet = li.dataset.sourceSnippet || '';
        const excerpt = li.dataset.sourceExcerpt || '';
        const detail = snippet || excerpt;
        anchor.classList.add('am-cite-chip');
        anchor.innerHTML = `<span class="am-cite-title [.am-cite-chip_>_&:where(*,#tw-sheet-amoled)]:[overflow:hidden] [.am-cite-chip_>_&:where(*,#tw-sheet-amoled)]:[text-overflow:ellipsis]">${escape_html(title)}</span><svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 3h7v7M13 3 5 11"/></svg>`;
        const meta = li.querySelector(':scope > .lesson-source-meta');
        if (meta && detail) {
          meta.classList.add('am-source-detail');
        }
        if (!li.querySelector(':scope > .am-cite-pop')) {
          const pop = document.createElement('span');
          pop.className = 'am-cite-pop [&:where(*,#tw-sheet-amoled)]:[position:absolute] [&:where(*,#tw-sheet-amoled)]:[left:0] [&:where(*,#tw-sheet-amoled)]:[bottom:calc(100%_+_8px)] [&:where(*,#tw-sheet-amoled)]:[z-index:30] [&:where(*,#tw-sheet-amoled)]:[width:270px] [&:where(*,#tw-sheet-amoled)]:[max-width:min(270px,_calc(100vw_-_32px))] [&:where(*,#tw-sheet-amoled)]:[display:grid] [&:where(*,#tw-sheet-amoled)]:[gap:4px] [&:where(*,#tw-sheet-amoled)]:[border-radius:12px] [&:where(*,#tw-sheet-amoled)]:[padding:10px_12px] [&:where(*,#tw-sheet-amoled)]:[border:1px_solid_#2a2a34] [&:where(*,#tw-sheet-amoled)]:[background:#0c0c11] [&:where(*,#tw-sheet-amoled)]:[color:#dfdfdc] [&:where(*,#tw-sheet-amoled)]:[box-shadow:0_16px_44px_#000d] [&:where(*,#tw-sheet-amoled)]:[font-size:11.5px] [&:where(*,#tw-sheet-amoled)]:[line-height:1.45] [&:where(*,#tw-sheet-amoled)]:[opacity:0] [&:where(*,#tw-sheet-amoled)]:[visibility:hidden] [&:where(*,#tw-sheet-amoled)]:[transform:translateY(4px)] [&:where(*,#tw-sheet-amoled)]:[pointer-events:none] [&:where(*,#tw-sheet-amoled)]:[transition:opacity_var(--dur-1)_ease,_transform_var(--dur-2)_var(--ease-out),_visibility_0s_linear_var(--dur-2)] [&:where(*,#tw-sheet-amoled)_strong]:[color:#f4f4f1] [&:where(*,#tw-sheet-amoled)_strong]:[font-size:12px] [&:where(*,#tw-sheet-amoled)_strong]:[overflow-wrap:anywhere] [&:where(*,#tw-sheet-amoled)_small]:[color:#8c9dce] [&:where(*,#tw-sheet-amoled)_small]:[font:10.5px_ui-monospace,_SFMono-Regular,_Menlo,_monospace] [&:where(*,#tw-sheet-amoled)_small]:[overflow-wrap:anywhere] [.lesson-sources.am-source-list_li:hover_>_&:where(*,#tw-sheet-amoled)]:[opacity:1] [.lesson-sources.am-source-list_li:hover_>_&:where(*,#tw-sheet-amoled)]:[visibility:visible] [.lesson-sources.am-source-list_li:hover_>_&:where(*,#tw-sheet-amoled)]:[transform:none] [.lesson-sources.am-source-list_li:hover_>_&:where(*,#tw-sheet-amoled)]:[transition:opacity_var(--dur-1)_ease,_transform_var(--dur-2)_var(--ease-out)] [.lesson-sources.am-source-list_li:focus-within_>_&:where(*,#tw-sheet-amoled)]:[opacity:1] [.lesson-sources.am-source-list_li:focus-within_>_&:where(*,#tw-sheet-amoled)]:[visibility:visible] [.lesson-sources.am-source-list_li:focus-within_>_&:where(*,#tw-sheet-amoled)]:[transform:none] [.lesson-sources.am-source-list_li:focus-within_>_&:where(*,#tw-sheet-amoled)]:[transition:opacity_var(--dur-1)_ease,_transform_var(--dur-2)_var(--ease-out)]';
          pop.id = 'am-cite-' + short_hash(href + title);
          pop.setAttribute('role', 'tooltip');
          pop.innerHTML = `<strong>${escape_html(title)}</strong><small>${escape_html([id ? `[${id}]` : '', domain, href].filter(Boolean).join(' · '))}</small>${detail ? `<span class="am-cite-snippet [&:where(*,#tw-sheet-amoled)]:[color:#c3c3c9] [&:where(*,#tw-sheet-amoled)]:[font-size:11px] [&:where(*,#tw-sheet-amoled)]:[line-height:1.45] [&:where(*,#tw-sheet-amoled)]:[overflow-wrap:anywhere]">${escape_html(detail.length > 420 ? `${detail.slice(0, 417)}…` : detail)}</span>` : ''}`;
          li.appendChild(pop);
          anchor.setAttribute('aria-describedby', pop.id);
        }
      });
    });
  }

  function enhance_messages() {
    const main = document.getElementById('main');
    if (!main) return;
    main.querySelectorAll('.message.assistant.status-message').forEach(node => {
      const loader = node.getAttribute('data-chat-loader') || node.querySelector('[data-cl-kind]')?.getAttribute('data-cl-kind') || '';
      node.classList.toggle('am-tool-card', loader === '09');
      node.classList.toggle('am-reasoning-card', loader === '04');
    });
    enhance_source_lists();
    const transcript = main.querySelector('.transcript');
    if (!transcript) return;
    const articles = Array.from(transcript.querySelectorAll('.message.assistant:not(.status-message)'))
      .filter(article => article.querySelector('.msg-actions'));
    articles.forEach((article, index) => {
      const lesson = article.querySelector('.lesson');
      const key = short_hash((lesson?.querySelector('h2')?.textContent || '') + '|' + (lesson?.textContent || '').slice(0, 600) + '|' + index);
      article.dataset.amFbKey = key;
      const actions = article.querySelector('.msg-actions');
      if (actions && !actions.querySelector('.am-feedback')) {
        let current = '';
        try { current = localStorage.getItem('pagelm-amoled-feedback-' + key) || ''; } catch {}
        const bar = document.createElement('span');
        bar.className = 'am-feedback [&:where(*,#tw-sheet-amoled)]:[display:inline-flex] [&:where(*,#tw-sheet-amoled)]:[align-items:center] [&:where(*,#tw-sheet-amoled)]:[gap:1px] [&:where(*,#tw-sheet-amoled)]:[margin-left:auto] [&:where(*,#tw-sheet-amoled)_button]:[display:grid] [&:where(*,#tw-sheet-amoled)_button]:[height:29px] [&:where(*,#tw-sheet-amoled)_button]:[width:29px] [&:where(*,#tw-sheet-amoled)_button]:[place-items:center] [&:where(*,#tw-sheet-amoled)_button]:[border-radius:8px] [&:where(*,#tw-sheet-amoled)_button]:[border:1px_solid_var(--am-button-border)]! [&:where(*,#tw-sheet-amoled)_button]:[background:var(--am-button-fill)]! [&:where(*,#tw-sheet-amoled)_button]:[color:var(--am-button-text)]! [&:where(*,#tw-sheet-amoled)_button]:[cursor:pointer] [&:where(*,#tw-sheet-amoled)_button]:[transition:background_var(--dur-1),_color_var(--dur-1),_transform_var(--dur-1)] [&:where(*,#tw-sheet-amoled)_button:hover]:[background:var(--am-button-hover)]! [&:where(*,#tw-sheet-amoled)_button:hover]:[color:#fff]! [&:where(*,#tw-sheet-amoled)_button:active]:[transform:scale(.92)] [&:where(*,#tw-sheet-amoled)_button[aria-pressed=\'true\']]:[background:#141a2a] [&:where(*,#tw-sheet-amoled)_button[aria-pressed=\'true\']]:[color:#b8c7ff] [&:where(*,#tw-sheet-amoled)_button[aria-pressed=\'true\'][data-am-feedback=\'down\']]:[background:#211316] [&:where(*,#tw-sheet-amoled)_button[aria-pressed=\'true\'][data-am-feedback=\'down\']]:[color:#ffb0b6] [&:where(*,#tw-sheet-amoled)_svg]:[height:15px] [&:where(*,#tw-sheet-amoled)_svg]:[width:15px] [&:where(*,#tw-sheet-amoled)_svg]:[fill:none] [&:where(*,#tw-sheet-amoled)_svg]:[stroke:currentColor] [&:where(*,#tw-sheet-amoled)_svg]:[stroke-width:1.6] [&:where(*,#tw-sheet-amoled)_svg]:[stroke-linecap:round] [&:where(*,#tw-sheet-amoled)_svg]:[stroke-linejoin:round] [&:where(*,#tw-sheet-amoled)_button]:[background-image:none]! [&:where(*,#tw-sheet-amoled)_button]:[box-shadow:0_1px_2px_#0000000d,_inset_0_-1px_#ffffff0f]! [&:where(*,#tw-sheet-amoled)_button]:[text-shadow:none]! [&:where(*,#tw-sheet-amoled)_button:hover]:[border-color:var(--am-button-border-hover)]! [@media(max-width:760px)]:[&:where(*,#tw-sheet-amoled)]:[margin-left:0px]';
        bar.setAttribute('role', 'group');
        bar.setAttribute('aria-label', 'Rate this answer');
        bar.innerHTML = `<button type="button" data-am-feedback="up" aria-label="Helpful" title="Helpful" aria-pressed="${current === 'up'}">${THUMB_UP}</button><button type="button" data-am-feedback="down" aria-label="Not helpful" title="Not helpful" aria-pressed="${current === 'down'}">${THUMB_DOWN}</button>`;
        actions.appendChild(bar);
      }
    });
    const last = articles[articles.length - 1];
    if (last && !last.dataset.amSuggestDone) {
      last.dataset.amSuggestDone = '1';
      const lesson = last.querySelector('.lesson');
      const headings = lesson ? Array.from(lesson.querySelectorAll('h3')).map(node => (node.textContent || '').replace(/\s+/g, ' ').trim())
        .filter(text => text && !/^(sources consulted|important terms|key terms|test your understanding|flashcards|suggested flashcards)$/i.test(text)) : [];
      const unique = Array.from(new Set(headings)).slice(0, 3);
      if (unique.length) {
        const wrap = document.createElement('div');
        wrap.className = 'am-suggestions [&:where(*,#tw-sheet-amoled)]:[display:flex] [&:where(*,#tw-sheet-amoled)]:[flex-wrap:wrap] [&:where(*,#tw-sheet-amoled)]:[gap:6px] [&:where(*,#tw-sheet-amoled)]:[padding:10px_0_2px] [@media(max-width:760px)]:[&:where(*,#tw-sheet-amoled)]:[gap:5px]';
        wrap.setAttribute('aria-label', 'Suggested follow-up questions');
        wrap.innerHTML = unique.map((text, i) => `<button type="button" class="am-suggestion [&:where(*,#tw-sheet-amoled)]:[display:inline-flex] [&:where(*,#tw-sheet-amoled)]:[max-width:100%] [&:where(*,#tw-sheet-amoled)]:[align-items:center] [&:where(*,#tw-sheet-amoled)]:[gap:6px] [&:where(*,#tw-sheet-amoled)]:[border-radius:99px] [&:where(*,#tw-sheet-amoled)]:[padding:6px_10px] [&:where(*,#tw-sheet-amoled)]:[border:1px_solid_var(--am-button-border)]! [&:where(*,#tw-sheet-amoled)]:[background:var(--am-button-fill)]! [&:where(*,#tw-sheet-amoled)]:[color:var(--am-button-text)]! [&:where(*,#tw-sheet-amoled)]:[font:inherit] [&:where(*,#tw-sheet-amoled)]:[cursor:pointer] [&:where(*,#tw-sheet-amoled)]:[text-align:left] [&:where(*,#tw-sheet-amoled)]:[font-size:11px] [&:where(*,#tw-sheet-amoled)]:[line-height:1.3] [&:where(*,#tw-sheet-amoled)]:[font-weight:550] [&:where(*,#tw-sheet-amoled)]:[opacity:1] [&:where(*,#tw-sheet-amoled)]:[animation:am-suggest-in_220ms_var(--ease-out)_backwards] [&:where(*,#tw-sheet-amoled)]:[animation-delay:calc(var(--i,_0)_*_45ms_+_60ms)] [&:where(*,#tw-sheet-amoled)]:[transition:background_var(--dur-1),_border-color_var(--dur-1),_color_var(--dur-1),_transform_var(--dur-1)] [&:where(*,#tw-sheet-amoled):hover]:[background:var(--am-button-hover)]! [&:where(*,#tw-sheet-amoled):hover]:[border-color:var(--am-button-border-hover)]! [&:where(*,#tw-sheet-amoled):hover]:[color:#fff]! [&:where(*,#tw-sheet-amoled):hover]:[transform:translateY(-1px)] [&:where(*,#tw-sheet-amoled):active]:[transform:scale(.98)] [&:where(*,#tw-sheet-amoled)]:[background-image:none]! [&:where(*,#tw-sheet-amoled)]:[box-shadow:0_1px_2px_#0000000d,_inset_0_-1px_#ffffff0f]! [&:where(*,#tw-sheet-amoled)]:[text-shadow:none]! [@media(max-width:760px)]:[&:where(*,#tw-sheet-amoled)]:[padding:5px_9px] [@media(max-width:760px)]:[&:where(*,#tw-sheet-amoled)]:[font-size:10.5px] [@media(prefers-reduced-motion:reduce)]:[&:where(*,#tw-sheet-amoled)]:[opacity:1]! [@media(prefers-reduced-motion:reduce)]:[&:where(*,#tw-sheet-amoled)]:[transform:none]! [@media(prefers-reduced-motion:reduce)]:[&:where(*,#tw-sheet-amoled)]:[animation:none]! [.optical-still_&:where(*,#tw-sheet-amoled)]:[opacity:1]! [.optical-still_&:where(*,#tw-sheet-amoled)]:[transform:none]! [.optical-still_&:where(*,#tw-sheet-amoled)]:[animation:none]!" data-am-suggest="${escape_html(text)}" style="--i:${i}">${escape_html(text)}</button>`).join('');
        last.appendChild(wrap);
      }
    }
  }

  function enhance_composer() {
    const prompt = document.querySelector('#main .workspace-home #prompt, #main .workbench:not(.is-empty) #prompt');
    if (!prompt) return;
    const composer = prompt.closest('.composer');
    const controls = composer?.querySelector(':scope > .composer-controls');
    const send = controls?.querySelector(':scope > .send');
    if (controls && send) {
      const toolbar = document.createElement('div');
      toolbar.className = 'am-composer-toolbar [.composer_>_&:where(*,#tw-sheet-amoled)]:[display:flex] [.composer_>_&:where(*,#tw-sheet-amoled)]:[min-width:0px] [.composer_>_&:where(*,#tw-sheet-amoled)]:[align-items:flex-end] [.composer_>_&:where(*,#tw-sheet-amoled)]:[gap:6px]';
      controls.before(toolbar);
      toolbar.append(controls, send);
    }
    if (prompt.dataset.amAutosize) return;
    prompt.dataset.amAutosize = '1';
    const resize = () => {
      const inSession = !!prompt.closest('.workbench:not(.is-empty)');
      const minimum = inSession ? 44 : (window.matchMedia('(max-width: 700px)').matches ? 48 : 52);
      const maximum = inSession ? 160 : 240;
      prompt.style.height = `${minimum}px`;
      const height = Math.min(maximum, Math.max(minimum, prompt.scrollHeight));
      prompt.style.height = `${height}px`;
      prompt.style.overflowY = prompt.scrollHeight > maximum ? 'auto' : 'hidden';
    };
    prompt.addEventListener('input', resize);
    prompt.addEventListener('change', resize);
    resize();
  }

  function enhance_composer_sources() {
    document.querySelectorAll('.am-composer-sources').forEach(holder => holder.remove());
  }

  function enhance_session_voice() {
    const composer = document.querySelector('#main .workbench:not(.is-empty) #composer');
    const prompt = composer?.querySelector('#prompt');
    const controls = composer?.querySelector('.composer-controls');
    if (composer && prompt && controls && !controls.querySelector('[data-am-dictate]')) {
      const mic = document.createElement('button');
      mic.type = 'button';
      mic.className = 'control icon-toggle am-dictate [.workbench:not(.is-empty)_.composer_&:where(*,#tw-sheet-amoled)]:[flex:0_0_32px] [.workbench:not(.is-empty)_.composer_&:where(*,#tw-sheet-amoled)]:[width:32px] [.workbench:not(.is-empty)_.composer_&:where(*,#tw-sheet-amoled)]:[min-width:32px] [.workbench:not(.is-empty)_.composer_&:where(*,#tw-sheet-amoled)]:[padding:0px] [.workbench:not(.is-empty)_.composer_&:where(*,#tw-sheet-amoled)_svg]:[height:14px] [.workbench:not(.is-empty)_.composer_&:where(*,#tw-sheet-amoled)_svg]:[width:14px] [.workbench:not(.is-empty)_.composer_&:where(*,#tw-sheet-amoled)_svg]:[fill:none] [.workbench:not(.is-empty)_.composer_&:where(*,#tw-sheet-amoled)_svg]:[stroke:currentColor] [.workbench:not(.is-empty)_.composer_&:where(*,#tw-sheet-amoled)_svg]:[stroke-width:1.6] [.workbench:not(.is-empty)_.composer_&:where(*,#tw-sheet-amoled)_svg]:[stroke-linecap:round] [.workbench:not(.is-empty)_.composer_&:where(*,#tw-sheet-amoled)_svg]:[stroke-linejoin:round] [.workbench:not(.is-empty)_.composer_&:where(*,#tw-sheet-amoled)[aria-pressed=\'true\']]:[background:#141a2a]! [.workbench:not(.is-empty)_.composer_&:where(*,#tw-sheet-amoled)[aria-pressed=\'true\']]:[border-color:#3b4a78]! [.workbench:not(.is-empty)_.composer_&:where(*,#tw-sheet-amoled)[aria-pressed=\'true\']]:[color:#dce4ff]!';
      mic.dataset.amDictate = '';
      mic.setAttribute('aria-label', 'Dictate message');
      mic.setAttribute('aria-pressed', 'false');
      mic.title = 'Dictate message';
      mic.innerHTML = MIC_ICON;
      const attach = controls.querySelector('.attach');
      if (attach) attach.after(mic); else controls.prepend(mic);
      if (!(window.SpeechRecognition || window.webkitSpeechRecognition)) {
        mic.disabled = true;
        mic.title = 'Voice dictation is not supported in this browser';
      }
      mic.addEventListener('click', () => {
        if (recognition && mic.getAttribute('aria-pressed') === 'true') {
          try { recognition.stop(); } catch {}
          return;
        }
        if (recognition) { try { recognition.stop(); } catch {} }
        stop_speaking();
        const Recognition = window.SpeechRecognition || window.webkitSpeechRecognition;
        if (!Recognition) return;
        let rec;
        try { rec = new Recognition(); } catch { am_toast('Voice dictation could not start.'); return; }
        recognition = rec;
        const base = prompt.value ? prompt.value.replace(/\s*$/, ' ') : '';
        let finalText = '';
        rec.lang = document.documentElement.lang || navigator.language || 'en-US';
        rec.interimResults = true;
        rec.continuous = false;
        mic.setAttribute('aria-pressed', 'true');
        mic.setAttribute('aria-label', 'Stop dictation');
        mic.title = 'Stop dictation';
        rec.onresult = event => {
          let interim = '';
          for (let i = event.resultIndex; i < event.results.length; i++) {
            const result = event.results[i];
            if (result.isFinal) finalText += result[0].transcript;
            else interim += result[0].transcript;
          }
          if (!prompt.isConnected) return;
          prompt.value = (base + finalText + interim).trim();
          prompt.dispatchEvent(new Event('input', { bubbles: true }));
          prompt.focus();
        };
        const finish = () => {
          if (recognition === rec) recognition = null;
          if (mic.isConnected) {
            mic.setAttribute('aria-pressed', 'false');
            mic.setAttribute('aria-label', 'Dictate message');
            mic.title = 'Dictate message';
          }
        };
        rec.onerror = event => {
          finish();
          if (event?.error && !['aborted', 'no-speech'].includes(event.error)) am_toast('Dictation stopped: ' + event.error + '.');
        };
        rec.onend = finish;
        try { rec.start(); } catch { finish(); am_toast('Voice dictation could not start.'); }
      });
    }

    const canSpeak = 'speechSynthesis' in window && typeof window.SpeechSynthesisUtterance !== 'undefined';
    document.querySelectorAll('#main .workbench:not(.is-empty) .message.assistant').forEach(article => {
      const actions = article.querySelector(':scope > .msg-actions');
      const lesson = article.querySelector(':scope > .lesson');
      if (!actions || !lesson || actions.querySelector('[data-am-speak-answer]')) return;
      const button = document.createElement('button');
      button.type = 'button';
      button.dataset.amSpeakAnswer = '';
      button.setAttribute('aria-label', 'Read answer aloud');
      button.setAttribute('aria-pressed', 'false');
      button.title = 'Read aloud';
      button.innerHTML = `${SPEAK_ICON}<span>Read aloud</span>`;
      if (!canSpeak) {
        button.disabled = true;
        button.title = 'Speech playback is not supported in this browser';
      }
      const copy = actions.querySelector('[data-copy-answer]');
      if (copy) copy.after(button); else actions.prepend(button);
    });
  }

  /* ---------- G4: card flip plus keyboard shortcuts, because mouse clicking is slow ---------- */
  function enhance_cards() {
    const shell = document.querySelector('#main .practice-shell');
    if (!shell) return;
    const card = shell.querySelector('.recall-card');
    if (!card) return;
    if (flip_pending) {
      flip_pending = false;
      if (!reduce_motion()) {
        card.classList.add('am-flip-in');
        card.addEventListener('animationend', () => card.classList.remove('am-flip-in'), { once: true });
      }
    }
  }

  /* ---------- G11 / G12: carousel motion and the actual audio console ---------- */
  function enhance_video() {
    const stage = document.querySelector('#main .video-stage');
    if (stage) stage.classList.add('am-carousel');
  }

  function enhance_audio() {
    document.querySelectorAll('.audio-info audio').forEach(audio => {
      if (audio.closest('[data-react-podcast]')) return;
      audio.classList.add('am-audio-native');
      const info = audio.closest('.audio-info');
      if (!info) return;
      let consoleEl = info.querySelector(':scope > .am-audio-console');
      if (!consoleEl) {
        consoleEl = document.createElement('div');
        consoleEl.className = 'am-audio-console [&:where(*,#tw-sheet-amoled)]:[margin:12px_0_10px] [&:where(*,#tw-sheet-amoled)]:[display:flex] [&:where(*,#tw-sheet-amoled)]:[flex-wrap:wrap] [&:where(*,#tw-sheet-amoled)]:[align-items:center] [&:where(*,#tw-sheet-amoled)]:[gap:10px] [&:where(*,#tw-sheet-amoled)]:[padding:10px_11px] [&:where(*,#tw-sheet-amoled)]:[border:1px_solid_#202027] [&:where(*,#tw-sheet-amoled)]:[border-radius:13px] [&:where(*,#tw-sheet-amoled)]:[background:#0b0b0e] [@media(max-width:760px)]:[&:where(*,#tw-sheet-amoled)]:[gap:7px] [@media(max-width:760px)]:[&:where(*,#tw-sheet-amoled)]:[padding:9px]';
        consoleEl.setAttribute('role', 'group');
        consoleEl.setAttribute('aria-label', 'Podcast playback controls');
        consoleEl.innerHTML = `<button type="button" class="am-audio-btn [&:where(*,#tw-sheet-amoled)]:[display:grid] [&:where(*,#tw-sheet-amoled)]:[height:36px] [&:where(*,#tw-sheet-amoled)]:[width:36px] [&:where(*,#tw-sheet-amoled)]:[min-width:36px] [&:where(*,#tw-sheet-amoled)]:[place-items:center] [&:where(*,#tw-sheet-amoled)]:[border-radius:50%] [&:where(*,#tw-sheet-amoled)]:[border:1px_solid_var(--am-button-border)]! [&:where(*,#tw-sheet-amoled)]:[background:var(--am-button-fill)]! [&:where(*,#tw-sheet-amoled)]:[color:var(--am-button-text)]! [&:where(*,#tw-sheet-amoled)]:[cursor:pointer] [&:where(*,#tw-sheet-amoled)]:[transition:background_var(--dur-1),_border-color_var(--dur-1),_color_var(--dur-1),_transform_var(--dur-1)] [&:where(*,#tw-sheet-amoled):hover]:[background:var(--am-button-hover)]! [&:where(*,#tw-sheet-amoled):hover]:[border-color:var(--am-button-border-hover)]! [&:where(*,#tw-sheet-amoled):hover]:[color:#fff]! [&:where(*,#tw-sheet-amoled):active]:[transform:scale(.94)] [&:where(*,#tw-sheet-amoled)_svg]:[height:16px] [&:where(*,#tw-sheet-amoled)_svg]:[width:16px] [&:where(*,#tw-sheet-amoled)_svg]:[fill:none] [&:where(*,#tw-sheet-amoled)_svg]:[stroke:currentColor] [&:where(*,#tw-sheet-amoled)_svg]:[stroke-width:1.7] [&:where(*,#tw-sheet-amoled)_svg]:[stroke-linecap:round] [&:where(*,#tw-sheet-amoled)_svg]:[stroke-linejoin:round] [&:where(*,#tw-sheet-amoled)]:[background-image:none]! [&:where(*,#tw-sheet-amoled)]:[box-shadow:0_1px_2px_#0000000d,_inset_0_-1px_#ffffff0f]! [&:where(*,#tw-sheet-amoled)]:[text-shadow:none]! [@media(max-width:760px)]:[&:where(*,#tw-sheet-amoled)]:[height:32px] [@media(max-width:760px)]:[&:where(*,#tw-sheet-amoled)]:[width:32px] [@media(max-width:760px)]:[&:where(*,#tw-sheet-amoled)]:[min-width:32px]" data-am-audio="back" aria-label="Back 10 seconds" title="Back 10 seconds">${AUDIO_BACK}</button><button type="button" class="am-audio-btn am-audio-play [&:where(*,#tw-sheet-amoled)]:[display:grid] [&:where(*,#tw-sheet-amoled)]:[height:36px] [&:where(*,#tw-sheet-amoled)]:[width:36px] [&:where(*,#tw-sheet-amoled)]:[min-width:36px] [&:where(*,#tw-sheet-amoled)]:[place-items:center] [&:where(*,#tw-sheet-amoled)]:[border-radius:50%] [&:where(*,#tw-sheet-amoled)]:[border:1px_solid_var(--am-button-border)]! [&:where(*,#tw-sheet-amoled)]:[background:var(--am-button-fill)]! [&:where(*,#tw-sheet-amoled)]:[color:var(--am-button-text)]! [&:where(*,#tw-sheet-amoled)]:[cursor:pointer] [&:where(*,#tw-sheet-amoled)]:[transition:background_var(--dur-1),_border-color_var(--dur-1),_color_var(--dur-1),_transform_var(--dur-1)] [&:where(*,#tw-sheet-amoled):hover]:[background:var(--am-button-hover)]! [&:where(*,#tw-sheet-amoled):hover]:[border-color:var(--am-button-border-hover)]! [&:where(*,#tw-sheet-amoled):hover]:[color:#fff]! [&:where(*,#tw-sheet-amoled):active]:[transform:scale(.94)] [&:where(*,#tw-sheet-amoled)_svg]:[height:16px] [&:where(*,#tw-sheet-amoled)_svg]:[width:16px] [&:where(*,#tw-sheet-amoled)_svg]:[fill:none] [&:where(*,#tw-sheet-amoled)_svg]:[stroke:currentColor] [&:where(*,#tw-sheet-amoled)_svg]:[stroke-width:1.7] [&:where(*,#tw-sheet-amoled)_svg]:[stroke-linecap:round] [&:where(*,#tw-sheet-amoled)_svg]:[stroke-linejoin:round] [&:where(*,#tw-sheet-amoled)]:[background-image:none]! [&:where(*,#tw-sheet-amoled)]:[box-shadow:0_1px_2px_#0000000d,_inset_0_-1px_#ffffff0f]! [&:where(*,#tw-sheet-amoled)]:[text-shadow:none]! [@media(max-width:760px)]:[&:where(*,#tw-sheet-amoled)]:[height:32px] [@media(max-width:760px)]:[&:where(*,#tw-sheet-amoled)]:[width:32px] [@media(max-width:760px)]:[&:where(*,#tw-sheet-amoled)]:[min-width:32px] [.am-audio-btn&:where(*,#tw-sheet-amoled)]:[background:#e2e2dd] [.am-audio-btn&:where(*,#tw-sheet-amoled)]:[border-color:#e2e2dd] [.am-audio-btn&:where(*,#tw-sheet-amoled)]:[color:#111] [.am-audio-btn&:where(*,#tw-sheet-amoled):hover]:[background:#f4f4ef] [.am-audio-btn&:where(*,#tw-sheet-amoled):hover]:[border-color:#f4f4ef] [.am-audio-btn&:where(*,#tw-sheet-amoled):hover]:[color:#111]" data-am-audio="play" aria-label="Play podcast" aria-pressed="false" title="Play">${AUDIO_PLAY}</button><button type="button" class="am-audio-btn [&:where(*,#tw-sheet-amoled)]:[display:grid] [&:where(*,#tw-sheet-amoled)]:[height:36px] [&:where(*,#tw-sheet-amoled)]:[width:36px] [&:where(*,#tw-sheet-amoled)]:[min-width:36px] [&:where(*,#tw-sheet-amoled)]:[place-items:center] [&:where(*,#tw-sheet-amoled)]:[border-radius:50%] [&:where(*,#tw-sheet-amoled)]:[border:1px_solid_var(--am-button-border)]! [&:where(*,#tw-sheet-amoled)]:[background:var(--am-button-fill)]! [&:where(*,#tw-sheet-amoled)]:[color:var(--am-button-text)]! [&:where(*,#tw-sheet-amoled)]:[cursor:pointer] [&:where(*,#tw-sheet-amoled)]:[transition:background_var(--dur-1),_border-color_var(--dur-1),_color_var(--dur-1),_transform_var(--dur-1)] [&:where(*,#tw-sheet-amoled):hover]:[background:var(--am-button-hover)]! [&:where(*,#tw-sheet-amoled):hover]:[border-color:var(--am-button-border-hover)]! [&:where(*,#tw-sheet-amoled):hover]:[color:#fff]! [&:where(*,#tw-sheet-amoled):active]:[transform:scale(.94)] [&:where(*,#tw-sheet-amoled)_svg]:[height:16px] [&:where(*,#tw-sheet-amoled)_svg]:[width:16px] [&:where(*,#tw-sheet-amoled)_svg]:[fill:none] [&:where(*,#tw-sheet-amoled)_svg]:[stroke:currentColor] [&:where(*,#tw-sheet-amoled)_svg]:[stroke-width:1.7] [&:where(*,#tw-sheet-amoled)_svg]:[stroke-linecap:round] [&:where(*,#tw-sheet-amoled)_svg]:[stroke-linejoin:round] [&:where(*,#tw-sheet-amoled)]:[background-image:none]! [&:where(*,#tw-sheet-amoled)]:[box-shadow:0_1px_2px_#0000000d,_inset_0_-1px_#ffffff0f]! [&:where(*,#tw-sheet-amoled)]:[text-shadow:none]! [@media(max-width:760px)]:[&:where(*,#tw-sheet-amoled)]:[height:32px] [@media(max-width:760px)]:[&:where(*,#tw-sheet-amoled)]:[width:32px] [@media(max-width:760px)]:[&:where(*,#tw-sheet-amoled)]:[min-width:32px]" data-am-audio="fwd" aria-label="Forward 10 seconds" title="Forward 10 seconds">${AUDIO_FWD}</button><div class="am-audio-seek [&:where(*,#tw-sheet-amoled)]:[flex:1_1_180px] [&:where(*,#tw-sheet-amoled)]:[display:flex] [&:where(*,#tw-sheet-amoled)]:[min-width:120px] [&:where(*,#tw-sheet-amoled)]:[align-items:center] [&:where(*,#tw-sheet-amoled)]:[gap:8px] [&:where(*,#tw-sheet-amoled)_input[type=\'range\']]:[flex:1] [&:where(*,#tw-sheet-amoled)_input[type=\'range\']]:[min-width:0px] [&:where(*,#tw-sheet-amoled)_input[type=\'range\']]:[accent-color:#cfd5f2] [&:where(*,#tw-sheet-amoled)_input[type=\'range\']]:[height:4px] [&:where(*,#tw-sheet-amoled)_input[type=\'range\']]:[cursor:pointer]"><input type="range" min="0" max="1000" step="1" value="0" aria-label="Seek podcast"><span class="am-audio-time [&:where(*,#tw-sheet-amoled)]:[color:#85858d] [&:where(*,#tw-sheet-amoled)]:[font:10.5px_ui-monospace,_SFMono-Regular,_Menlo,_monospace] [&:where(*,#tw-sheet-amoled)]:[white-space:nowrap]" data-am-audio-time>0:00 / 0:00</span></div>`;
        audio.before(consoleEl);
        const range = consoleEl.querySelector('input[type="range"]');
        const time = consoleEl.querySelector('[data-am-audio-time]');
        const play = consoleEl.querySelector('[data-am-audio="play"]');
        let seeking = false;
        const fmt = sec => {
          const value = Number.isFinite(sec) && sec > 0 ? Math.floor(sec) : 0;
          return `${Math.floor(value / 60)}:${String(value % 60).padStart(2, '0')}`;
        };
        let last_playing = null;
        let last_time = '';
        const sync = () => {
          const playing = !audio.paused && !audio.ended;
          if (playing !== last_playing) {
            last_playing = playing;
            play.innerHTML = playing ? AUDIO_PAUSE : AUDIO_PLAY;
            play.setAttribute('aria-pressed', String(playing));
            play.setAttribute('aria-label', playing ? 'Pause podcast' : 'Play podcast');
            play.title = playing ? 'Pause' : 'Play';
          }
          const dur = audio.duration;
          if (!seeking) {
            const next_range = Number.isFinite(dur) && dur > 0 ? String(Math.round((audio.currentTime / dur) * 1000)) : '0';
            if (range.value !== next_range) range.value = next_range;
          }
          const next_time = `${fmt(audio.currentTime)} / ${fmt(dur)}`;
          if (next_time !== last_time) {
            last_time = next_time;
            time.textContent = next_time;
          }
        };
        range.addEventListener('pointerdown', () => { seeking = true; });
        range.addEventListener('pointerup', () => { seeking = false; });
        range.addEventListener('change', () => { seeking = false; });
        range.addEventListener('input', () => {
          const dur = audio.duration;
          if (Number.isFinite(dur) && dur > 0) audio.currentTime = (Number(range.value) / 1000) * dur;
        });
        ['loadedmetadata', 'durationchange', 'timeupdate', 'play', 'pause', 'ended', 'error'].forEach(name => audio.addEventListener(name, sync));
        sync();
      }
      if (!consoleEl.dataset.amWired) {
        consoleEl.dataset.amWired = '1';
        consoleEl.addEventListener('click', event => {
          const button = event.target instanceof Element ? event.target.closest('[data-am-audio]') : null;
          if (!button) return;
          const action = button.getAttribute('data-am-audio');
          if (action === 'play') {
            if (audio.paused) {
              const promise = audio.play();
              if (promise && typeof promise.catch === 'function') promise.catch(() => am_toast('Could not play this audio.'));
            } else audio.pause();
          } else if (action === 'back') {
            if (Number.isFinite(audio.duration)) audio.currentTime = Math.max(0, audio.currentTime - 10);
          } else if (action === 'fwd') {
            if (Number.isFinite(audio.duration)) audio.currentTime = Math.min(audio.duration || 0, audio.currentTime + 10);
          }
        });
      }
    });
  }

  /* ---------- G15: companion dictation and read-aloud with real Web Speech ---------- */
  function reset_speaking() {
    if (speaking_btn && speaking_btn.isConnected) {
      speaking_btn.setAttribute('aria-pressed', 'false');
      speaking_btn.setAttribute('aria-label', speaking_btn.hasAttribute('data-am-speak-answer') ? 'Read answer aloud' : 'Read aloud');
      speaking_btn.title = 'Read aloud';
      const span = speaking_btn.querySelector('span');
      if (span) span.textContent = 'Read aloud';
    }
    speaking_btn = null;
  }
  function stop_speaking() {
    if ('speechSynthesis' in window) { try { window.speechSynthesis.cancel(); } catch {} }
    reset_speaking();
  }
  function speak_lesson(button, lesson) {
    if (speaking_btn === button && button.getAttribute('aria-pressed') === 'true') { stop_speaking(); return; }
    stop_speaking();
    const clone = lesson.cloneNode(true);
    clone.querySelectorAll('.am-voice-row, .am-topics, .lesson-sources, .am-cite-pop, button, script, style').forEach(node => node.remove());
    const text = (clone.textContent || '').replace(/\s+/g, ' ').trim();
    if (!text) return;
    const utterance = new window.SpeechSynthesisUtterance(text);
    utterance.lang = document.documentElement.lang || navigator.language || 'en-US';
    utterance.rate = 0.98;
    const finish = () => { if (speaking_btn === button) reset_speaking(); };
    utterance.onend = finish;
    utterance.onerror = finish;
    speaking_btn = button;
    button.setAttribute('aria-pressed', 'true');
    button.setAttribute('aria-label', 'Stop reading');
    button.title = 'Stop reading';
    const span = button.querySelector('span');
    if (span) span.textContent = 'Stop reading';
    try { window.speechSynthesis.cancel(); window.speechSynthesis.speak(utterance); } catch { reset_speaking(); }
  }

  function enhance_companion() {
    const form = document.getElementById('liveCompanionForm');
    if (!form) return;
    const question = form.querySelector('textarea[name="question"]');
    if (question && !form.querySelector('.am-voice-row')) {
      const row = document.createElement('div');
      row.className = 'am-voice-row [&:where(*,#tw-sheet-amoled)]:[margin-top:2px] [&:where(*,#tw-sheet-amoled)]:[display:flex] [&:where(*,#tw-sheet-amoled)]:[flex-wrap:wrap] [&:where(*,#tw-sheet-amoled)]:[align-items:center] [&:where(*,#tw-sheet-amoled)]:[gap:8px]';
      const Recognition = window.SpeechRecognition || window.webkitSpeechRecognition;
      if (Recognition) {
        row.innerHTML = `<button type="button" class="am-mic-btn [&:where(*,#tw-sheet-amoled)]:[display:inline-flex] [&:where(*,#tw-sheet-amoled)]:[min-height:32px] [&:where(*,#tw-sheet-amoled)]:[align-items:center] [&:where(*,#tw-sheet-amoled)]:[gap:6px] [&:where(*,#tw-sheet-amoled)]:[border-radius:9px] [&:where(*,#tw-sheet-amoled)]:[padding:6px_10px] [&:where(*,#tw-sheet-amoled)]:[border:1px_solid_var(--am-button-border)]! [&:where(*,#tw-sheet-amoled)]:[background:var(--am-button-fill)]! [&:where(*,#tw-sheet-amoled)]:[color:var(--am-button-text)]! [&:where(*,#tw-sheet-amoled)]:[font:inherit] [&:where(*,#tw-sheet-amoled)]:[cursor:pointer] [&:where(*,#tw-sheet-amoled)]:[font-size:11px] [&:where(*,#tw-sheet-amoled)]:[font-weight:600] [&:where(*,#tw-sheet-amoled)]:[transition:background_var(--dur-1),_border-color_var(--dur-1),_color_var(--dur-1),_transform_var(--dur-1)] [&:where(*,#tw-sheet-amoled):hover]:[background:#15151b] [&:where(*,#tw-sheet-amoled):hover]:[border-color:#343440] [&:where(*,#tw-sheet-amoled):hover]:[color:#f2f2ef] [&:where(*,#tw-sheet-amoled):active]:[transform:scale(.98)] [&:where(*,#tw-sheet-amoled)[aria-pressed=\'true\']]:[background:#211316] [&:where(*,#tw-sheet-amoled)[aria-pressed=\'true\']]:[border-color:#5a2b33] [&:where(*,#tw-sheet-amoled)[aria-pressed=\'true\']]:[color:#ffb4ba] [&:where(*,#tw-sheet-amoled)[aria-pressed=\'true\']]:[box-shadow:0_0_0_3px_#5a2b3322] [&:where(*,#tw-sheet-amoled)[aria-pressed=\'true\']]:[animation:am-rec-pulse_1.2s_ease-in-out_infinite] [&:where(*,#tw-sheet-amoled):disabled]:[cursor:not-allowed] [&:where(*,#tw-sheet-amoled):disabled]:[opacity:.4] [&:where(*,#tw-sheet-amoled)_svg]:[height:15px] [&:where(*,#tw-sheet-amoled)_svg]:[width:15px] [&:where(*,#tw-sheet-amoled)_svg]:[fill:none] [&:where(*,#tw-sheet-amoled)_svg]:[stroke:currentColor] [&:where(*,#tw-sheet-amoled)_svg]:[stroke-width:1.6] [&:where(*,#tw-sheet-amoled)_svg]:[stroke-linecap:round] [&:where(*,#tw-sheet-amoled)_svg]:[stroke-linejoin:round] [&:where(*,#tw-sheet-amoled)]:[background-image:none]! [&:where(*,#tw-sheet-amoled)]:[box-shadow:0_1px_2px_#0000000d,_inset_0_-1px_#ffffff0f]! [&:where(*,#tw-sheet-amoled)]:[text-shadow:none]! [&:where(*,#tw-sheet-amoled):hover:not(:disabled)]:[background:var(--am-button-hover)]! [&:where(*,#tw-sheet-amoled):hover:not(:disabled)]:[border-color:var(--am-button-border-hover)]! [&:where(*,#tw-sheet-amoled):hover:not(:disabled)]:[color:#fff]!" data-am-mic aria-pressed="false" aria-label="Dictate question">${MIC_ICON}<span>Dictate</span></button><span class="am-voice-hint">Dictation uses your browser's speech recognition.</span>`;
      } else {
        row.innerHTML = '<span class="am-voice-hint">Voice dictation is not available in this browser.</span>';
      }
      const label = question.closest('label');
      if (label) label.after(row); else question.after(row);
      const mic = row.querySelector('[data-am-mic]');
      if (mic) {
        mic.addEventListener('click', () => {
          if (recognition) { try { recognition.stop(); } catch {} return; }
          const RecognitionCtor = window.SpeechRecognition || window.webkitSpeechRecognition;
          if (!RecognitionCtor) return;
          let rec;
          try { rec = new RecognitionCtor(); } catch { am_toast('Voice dictation could not start.'); return; }
          recognition = rec;
          const base = question.value ? question.value.replace(/\s*$/, ' ') : '';
          let finalText = '';
          rec.lang = document.documentElement.lang || navigator.language || 'en-US';
          rec.interimResults = true;
          rec.continuous = false;
          mic.setAttribute('aria-pressed', 'true');
          const labelEl = mic.querySelector('span');
          if (labelEl) labelEl.textContent = 'Listening…';
          rec.onresult = event => {
            let interim = '';
            for (let i = event.resultIndex; i < event.results.length; i++) {
              const result = event.results[i];
              if (result.isFinal) finalText += result[0].transcript;
              else interim += result[0].transcript;
            }
            if (!question.isConnected) return;
            question.value = (base + finalText + interim).trim();
            question.dispatchEvent(new Event('input', { bubbles: true }));
          };
          const finish = () => {
            if (recognition === rec) recognition = null;
            if (mic.isConnected) {
              mic.setAttribute('aria-pressed', 'false');
              if (labelEl) labelEl.textContent = 'Dictate';
            }
          };
          rec.onerror = event => {
            finish();
            if (event && event.error && !['aborted', 'no-speech'].includes(event.error)) am_toast('Dictation stopped: ' + event.error + '.');
          };
          rec.onend = finish;
          try { rec.start(); } catch { finish(); am_toast('Voice dictation could not start.'); }
        });
      }
    }
    const canSpeak = 'speechSynthesis' in window && typeof window.SpeechSynthesisUtterance !== 'undefined';
    document.querySelectorAll('#main article.lesson:not(.companion-intro)').forEach(article => {
      if (article.dataset.amSpeakDone) return;
      article.dataset.amSpeakDone = '1';
      const row = document.createElement('div');
      row.className = 'am-voice-row [&:where(*,#tw-sheet-amoled)]:[margin-top:2px] [&:where(*,#tw-sheet-amoled)]:[display:flex] [&:where(*,#tw-sheet-amoled)]:[flex-wrap:wrap] [&:where(*,#tw-sheet-amoled)]:[align-items:center] [&:where(*,#tw-sheet-amoled)]:[gap:8px]';
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'am-speak-btn [&:where(*,#tw-sheet-amoled)]:[display:inline-flex] [&:where(*,#tw-sheet-amoled)]:[min-height:32px] [&:where(*,#tw-sheet-amoled)]:[align-items:center] [&:where(*,#tw-sheet-amoled)]:[gap:6px] [&:where(*,#tw-sheet-amoled)]:[border-radius:9px] [&:where(*,#tw-sheet-amoled)]:[padding:6px_10px] [&:where(*,#tw-sheet-amoled)]:[border:1px_solid_var(--am-button-border)]! [&:where(*,#tw-sheet-amoled)]:[background:var(--am-button-fill)]! [&:where(*,#tw-sheet-amoled)]:[color:var(--am-button-text)]! [&:where(*,#tw-sheet-amoled)]:[font:inherit] [&:where(*,#tw-sheet-amoled)]:[cursor:pointer] [&:where(*,#tw-sheet-amoled)]:[font-size:11px] [&:where(*,#tw-sheet-amoled)]:[font-weight:600] [&:where(*,#tw-sheet-amoled)]:[transition:background_var(--dur-1),_border-color_var(--dur-1),_color_var(--dur-1),_transform_var(--dur-1)] [&:where(*,#tw-sheet-amoled):hover]:[background:#15151b] [&:where(*,#tw-sheet-amoled):hover]:[border-color:#343440] [&:where(*,#tw-sheet-amoled):hover]:[color:#f2f2ef] [&:where(*,#tw-sheet-amoled):active]:[transform:scale(.98)] [&:where(*,#tw-sheet-amoled)[aria-pressed=\'true\']]:[background:#211316] [&:where(*,#tw-sheet-amoled)[aria-pressed=\'true\']]:[border-color:#5a2b33] [&:where(*,#tw-sheet-amoled)[aria-pressed=\'true\']]:[color:#ffb4ba] [&:where(*,#tw-sheet-amoled)[aria-pressed=\'true\']]:[box-shadow:0_0_0_3px_#5a2b3322] [&:where(*,#tw-sheet-amoled)[aria-pressed=\'true\']]:[animation:am-rec-pulse_1.2s_ease-in-out_infinite] [&:where(*,#tw-sheet-amoled):disabled]:[cursor:not-allowed] [&:where(*,#tw-sheet-amoled):disabled]:[opacity:.4] [&:where(*,#tw-sheet-amoled)_svg]:[height:15px] [&:where(*,#tw-sheet-amoled)_svg]:[width:15px] [&:where(*,#tw-sheet-amoled)_svg]:[fill:none] [&:where(*,#tw-sheet-amoled)_svg]:[stroke:currentColor] [&:where(*,#tw-sheet-amoled)_svg]:[stroke-width:1.6] [&:where(*,#tw-sheet-amoled)_svg]:[stroke-linecap:round] [&:where(*,#tw-sheet-amoled)_svg]:[stroke-linejoin:round] [&:where(*,#tw-sheet-amoled)]:[background-image:none]! [&:where(*,#tw-sheet-amoled)]:[box-shadow:0_1px_2px_#0000000d,_inset_0_-1px_#ffffff0f]! [&:where(*,#tw-sheet-amoled)]:[text-shadow:none]! [&:where(*,#tw-sheet-amoled):hover:not(:disabled)]:[background:var(--am-button-hover)]! [&:where(*,#tw-sheet-amoled):hover:not(:disabled)]:[border-color:var(--am-button-border-hover)]! [&:where(*,#tw-sheet-amoled):hover:not(:disabled)]:[color:#fff]!';
      button.setAttribute('aria-pressed', 'false');
      button.innerHTML = `${SPEAK_ICON}<span>Read aloud</span>`;
      if (!canSpeak) {
        button.disabled = true;
        button.title = 'Speech playback is not supported in this browser';
      } else {
        button.addEventListener('click', () => speak_lesson(button, article));
      }
      row.appendChild(button);
      article.appendChild(row);
    });
  }

  /* ---------- motion 15: staggered grids for Studio. Keep this shit off Home. ---------- */
  function enhance_stagger() {
    const grids = Array.from(document.querySelectorAll('#main .tools-list:not([data-react-studio-grid]), #main .practice-lead:not([data-react-studio-grid])'));
    grids.forEach(grid => {
      if (!grid.dataset.amStagger) {
        grid.dataset.amStagger = '1';
        grid.classList.add('am-stagger-grid');
        Array.from(grid.children).forEach((child, index) => {
          if (!(child instanceof HTMLElement)) return;
          child.classList.add('am-stagger-item');
          child.style.setProperty('--i', String(Math.min(index, 5)));
        });
      }
      if (grid.classList.contains('is-in')) return;
      const rect = grid.getBoundingClientRect();
      const height = window.innerHeight || document.documentElement.clientHeight;
      if (reduce_motion() || !stagger_observer || (rect.top < height && rect.bottom > 0)) {
        void grid.offsetWidth;
        grid.classList.add('is-in');
      } else {
        stagger_observer.observe(grid);
      }
    });
  }

  /* ---------- delegated click/interaction handlers ---------- */
  document.addEventListener('click', event => {
    const target = event.target instanceof Element ? event.target : null;
    if (!target) return;
    const tab = target.closest('.settings-tabs [data-settings-tab]');
    if (tab) {
      const tabs = tab.closest('.settings-tabs');
      const active = tabs?.querySelector('[data-settings-tab][aria-selected="true"], [data-settings-tab].active');
      if (active && (active.dataset.settingsTab || '') !== (tab.dataset.settingsTab || '')) {
        settings_prev = {
          key: active.dataset.settingsTab || '',
          x: active.offsetLeft, y: active.offsetTop, w: active.offsetWidth, h: active.offsetHeight
        };
      } else settings_prev = null;
      if (event.detail) settings_focus_key = '';
    } else { settings_prev = null; settings_focus_key = ''; }

    const segButton = target.closest('.am-seg > button');
    if (segButton) {
      const container = segButton.parentElement;
      const active = container.querySelector(':scope > button.active, :scope > button[aria-selected="true"], :scope > button[aria-pressed="true"]');
      const key = container.classList.contains('source-filters') ? 'source-filters' : container.classList.contains('context-tabs') ? 'context-tabs' : '';
      seg_prev = active && key && active !== segButton ? { key, rect: active.getBoundingClientRect() } : null;
    } else if (!target.closest('.am-seg')) seg_prev = null;
  }, true);

  document.addEventListener('click', event => {
    const target = event.target instanceof Element ? event.target : null;
    if (!target) return;
    if (target.closest('.recall-card[data-action="flip"]')) flip_pending = true;

    const speak = target.closest('[data-am-speak-answer]');
    if (speak) {
      const lesson = speak.closest('.message.assistant')?.querySelector(':scope > .lesson');
      if (lesson) speak_lesson(speak, lesson);
      return;
    }

    const feedback = target.closest('[data-am-feedback]');
    if (feedback) {
      const bar = feedback.closest('.am-feedback');
      const article = feedback.closest('.message.assistant');
      const value = feedback.dataset.amFeedback || '';
      const next = feedback.getAttribute('aria-pressed') === 'true' ? '' : value;
      bar?.querySelectorAll('[data-am-feedback]').forEach(button => {
        button.setAttribute('aria-pressed', String(button.dataset.amFeedback === next));
      });
      if (article && article.dataset.amFbKey) {
        try {
          if (next) localStorage.setItem('pagelm-amoled-feedback-' + article.dataset.amFbKey, next);
          else localStorage.removeItem('pagelm-amoled-feedback-' + article.dataset.amFbKey);
        } catch {}
      }
      if (next) am_toast(next === 'up' ? 'Marked as helpful.' : 'Thanks — feedback noted.');
      return;
    }

    const suggestion = target.closest('[data-am-suggest]');
    if (suggestion) {
      const prompt = document.getElementById('prompt');
      if (!prompt) return;
      prompt.value = `Explain ${suggestion.dataset.amSuggest} in more detail.`;
      prompt.dispatchEvent(new Event('input', { bubbles: true }));
      prompt.focus();
      try { prompt.setSelectionRange(prompt.value.length, prompt.value.length); } catch {}
      prompt.scrollIntoView({ block: 'nearest', behavior: reduce_motion() ? 'auto' : 'smooth' });
      return;
    }

    const segButton = target.closest('.am-seg > button');
    if (segButton && segButton.isConnected) {
      const seg = segButton.parentElement;
      window.setTimeout(() => { if (seg.isConnected) position_segment(seg, false); }, 0);
    }
  });

  document.addEventListener('keydown', event => {
    if (event.defaultPrevented || event.metaKey || event.ctrlKey || event.altKey) return;
    const target = event.target instanceof Element ? event.target : null;
    if (target && (target.closest('input, textarea, select, [contenteditable="true"]') || target.closest('#overlay:not([hidden]), .menu'))) return;
    const overlay = document.getElementById('overlay');
    if (overlay && !overlay.hidden) return;
    const visible_popup = Array.from(document.querySelectorAll('.model-picker-layer, .task-picker-layer, .menu'))
      .find(node => node instanceof HTMLElement && node.getClientRects().length > 0 && getComputedStyle(node).visibility !== 'hidden');
    if (visible_popup) return;
    const card = document.querySelector('#main .practice-shell .recall-card');
    if (card) {
      if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
        const selector = event.key === 'ArrowLeft' ? '[data-action="card-prev"]' : '[data-action="card-next"]';
        const button = document.querySelector(`#main .practice-shell .bottom-actions ${selector}`);
        if (button && !button.disabled) { event.preventDefault(); button.click(); }
        return;
      }
      if (event.key === ' ' || event.key === 'f' || event.key === 'F') {
        if (target && target.closest('button, a, [role="button"]')) return;
        event.preventDefault();
        flip_pending = true;
        card.click();
        return;
      }
      if (/^[1-4]$/.test(event.key)) {
        if (target && target.closest('button, a, summary, [role="button"], [role="tab"], [role="option"], [role="switch"]')) return;
        const buttons = Array.from(document.querySelectorAll('#main .practice-shell .rating-set button[data-rate]'));
        const button = buttons[Number(event.key) - 1];
        if (button && !button.disabled) { event.preventDefault(); button.click(); }
      }
    }
  });

  document.addEventListener('pointerdown', event => {
    if (reduce_motion()) return;
    if (event.button !== undefined && event.button !== 0) return;
    const target = event.target instanceof Element ? event.target : null;
    if (!target) return;
    const host = target.closest('.action, .icon-button, .send, .source-filter, .context-tabs button, .setup-provider, .model-picker-model, .rating-set button, .tool-link');
    if (!host || host.disabled || host.getAttribute('aria-disabled') === 'true') return;
    const rect = host.getBoundingClientRect();
    const size = Math.max(rect.width, rect.height) * 2;
    if (!size) return;
    const ripple = document.createElement('span');
    ripple.className = 'am-ripple [&:where(*,#tw-sheet-amoled)]:[pointer-events:none] [&:where(*,#tw-sheet-amoled)]:[position:absolute] [&:where(*,#tw-sheet-amoled)]:[border-radius:50%] [&:where(*,#tw-sheet-amoled)]:[z-index:2] [&:where(*,#tw-sheet-amoled)]:[background:currentColor] [&:where(*,#tw-sheet-amoled)]:[opacity:.16] [&:where(*,#tw-sheet-amoled)]:[transform:translate(-50%,_-50%)_scale(0)] [&:where(*,#tw-sheet-amoled)]:[animation:am-ripple_560ms_var(--ease-out)_forwards] [.optical-still_&:where(*,#tw-sheet-amoled)]:[display:none]!';
    ripple.setAttribute('aria-hidden', 'true');
    ripple.style.width = ripple.style.height = Math.round(size) + 'px';
    ripple.style.left = Math.round(event.clientX - rect.left) + 'px';
    ripple.style.top = Math.round(event.clientY - rect.top) + 'px';
    host.appendChild(ripple);
    ripple.addEventListener('animationend', () => ripple.remove(), { once: true });
    setTimeout(() => ripple.remove(), 700);
  }, { passive: true });

  document.addEventListener('pointermove', event => {
    const target = event.target instanceof Element ? event.target : null;
    const tile = target ? target.closest('.practice-tile') : null;
    if (!tile) return;
    const rect = tile.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    tile.style.setProperty('--am-mx', (((event.clientX - rect.left) / rect.width) * 100).toFixed(1) + '%');
    tile.style.setProperty('--am-my', (((event.clientY - rect.top) / rect.height) * 100).toFixed(1) + '%');
  }, { passive: true });

  let resize_pending = false;
  window.addEventListener('resize', () => {
    if (resize_pending) return;
    resize_pending = true;
    requestAnimationFrame(() => {
      resize_pending = false;
      document.querySelectorAll('.am-seg').forEach(seg => position_segment(seg, true));
      try { enhance_settings(); } catch {}
    });
  }, { passive: true });

  function enhance() {
    try { enhance_settings(); } catch (error) { console.warn('amoled settings', error); }
    try { enhance_topics(); } catch (error) { console.warn('amoled topics', error); }
    try { enhance_segments(); } catch (error) { console.warn('amoled segments', error); }
    try { enhance_search_palette(); } catch (error) { console.warn('amoled search', error); }
    try { enhance_messages(); } catch (error) { console.warn('amoled messages', error); }
    try { enhance_cards(); } catch (error) { console.warn('amoled cards', error); }
    try { enhance_audio(); } catch (error) { console.warn('amoled audio', error); }
    try { enhance_video(); } catch (error) { console.warn('amoled video', error); }
    try { enhance_companion(); } catch (error) { console.warn('amoled companion', error); }
    try { enhance_stagger(); } catch (error) { console.warn('amoled stagger', error); }
    try { enhance_composer(); } catch (error) { console.warn('amoled composer', error); }
    try { enhance_composer_sources(); } catch (error) { console.warn('amoled composer sources', error); }
    try { enhance_session_voice(); } catch (error) { console.warn('amoled session voice', error); }
  }

  let scheduled = false;
  let observer = null;
  function schedule() {
    if (scheduled) return;
    scheduled = true;
    window.setTimeout(() => {
      scheduled = false;
      if (observer) observer.disconnect();
      try { enhance(); } finally { if (observer) observer.observe(document.body, { childList: true, subtree: true }); }
    }, 40);
  }

  function start() {
    if ('IntersectionObserver' in window) {
      stagger_observer = new IntersectionObserver(entries => {
        entries.forEach(entry => {
          if (!entry.isIntersecting) return;
          entry.target.classList.add('is-in');
          stagger_observer.unobserve(entry.target);
        });
      }, { threshold: 0.08 });
    }
    observer = new MutationObserver(schedule);
    observer.observe(document.body, { childList: true, subtree: true });
    enhance();
    document.documentElement.dataset.amoledReady = '1';
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start, { once: true });
  else start();
})();
