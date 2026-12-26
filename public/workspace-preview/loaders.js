(() => {
  const $ = (selector, root = document) => root.querySelector(selector);
  const $$ = (selector, root = document) => Array.from(root.querySelectorAll(selector));

  const reduceQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
  let reduceMotion = reduceQuery.matches;
  let paused = false;
  const still = () => paused || reduceMotion;

  // Build the pixel grids once so each demo only paints state.
  const ASSEMBLE = [[-22, -16, 42], [0, -26, -28], [24, -14, 55], [-26, 2, -50], [6, 4, 30], [28, 8, 70], [-18, 22, 35], [0, 26, -45], [20, 20, 60]];
  $$('.px[data-px]').forEach(el => {
    const kind = el.dataset.px;
    const size = kind === 'diag' ? 4 : kind === 'orbit' ? 3 : kind === 'scan' ? 5 : 3;
    el.style.gridTemplateColumns = `repeat(${size}, 7px)`;
    const cells = [];
    for (let row = 0; row < size; row++) {
      for (let col = 0; col < size; col++) {
        const cell = document.createElement('i');
        const index = row * size + col;
        if (kind === 'diag') {
          cell.style.setProperty('--r', String(row));
          cell.style.setProperty('--c', String(col));
        }
        if (kind === 'assemble') {
          const [dx, dy, rot] = ASSEMBLE[index] || [0, 0, 0];
          cell.style.setProperty('--dx', dx + 'px');
          cell.style.setProperty('--dy', dy + 'px');
          cell.style.setProperty('--rot', rot + 'deg');
          cell.style.setProperty('--k', String(index));
        }
        el.append(cell);
        cells.push(cell);
      }
    }
    el._cells = cells;
  });

  const orbitGrid = $('.px-orbit');
  if (orbitGrid && orbitGrid._cells) {
    const cells = orbitGrid._cells;
    const order = [0, 1, 2, 5, 8, 7, 6, 3];
    cells[4].classList.add('hub');
    let step = 0;
    const paint = () => {
      cells.forEach(cell => cell.classList.remove('on', 'a', 'b'));
      cells[4].classList.add('hub');
      cells[order[step % 8]].classList.add('on');
      cells[order[(step + 7) % 8]].classList.add('a');
      cells[order[(step + 6) % 8]].classList.add('b');
    };
    paint();
    window.setInterval(() => {
      if (still()) return;
      step++;
      paint();
    }, 150);
  }

  const scanGrid = $('.px-scan');
  if (scanGrid && scanGrid._cells) {
    const cells = scanGrid._cells;
    let frame = reduceMotion ? 22 : 0;
    const paint = () => {
      const pos = ((frame % 44) / 44) * 7.4 - 1.1;
      cells.forEach((cell, index) => {
        const col = index % 5;
        const row = Math.floor(index / 5);
        const k = Math.max(0, Math.min(1, 1 - Math.abs(col - pos + (row - 2) * 0.12) / 1.5));
        const wobble = 0.86 + 0.14 * Math.sin(row * 1.3 + frame * 0.3);
        const lit = k * wobble;
        cell.style.opacity = (0.14 + 0.86 * lit).toFixed(3);
        cell.style.boxShadow = lit > 0.55 ? `0 0 ${Math.round(8 + lit * 8)}px rgba(185,204,255,${(0.18 + lit * 0.38).toFixed(2)})` : 'none';
      });
    };
    paint();
    window.setInterval(() => {
      if (still()) return;
      frame++;
      paint();
    }, 75);
  }

  $$('[data-words]').forEach(el => {
    const words = el.dataset.words.split(',').map(word => word.trim()).filter(Boolean);
    if (!words.length) return;
    el.replaceChildren();
    const items = words.map(word => {
      const item = document.createElement('span');
      item.className = 'wave-item';
      Array.from(word).forEach((ch, index) => {
        const letter = document.createElement('span');
        letter.textContent = ch;
        letter.style.setProperty('--i', String(index));
        item.append(letter);
      });
      el.append(item);
      return item;
    });
    let index = 0;
    items[0].classList.add('is-active');
    window.setInterval(() => {
      if (still()) return;
      items[index].classList.remove('is-active');
      index = (index + 1) % items.length;
      items[index].classList.add('is-active');
    }, 1600);
  });

  $$('[data-swap]').forEach(el => {
    const items = $$('.reason-phrase', el);
    if (items.length < 2) return;
    let index = 0;
    window.setInterval(() => {
      if (still()) return;
      const previous = items[index];
      previous.classList.remove('is-active');
      previous.classList.add('is-out');
      index = (index + 1) % items.length;
      const current = items[index];
      current.classList.remove('is-out');
      current.classList.add('is-active');
      window.setTimeout(() => previous.classList.remove('is-out'), 430);
    }, 1700);
  });

  const loadedAt = performance.now();
  const timerEls = $$('[data-timer]');
  const formatClock = ms => {
    const total = Math.max(0, Math.floor(ms / 1000));
    return Math.floor(total / 60) + ':' + String(total % 60).padStart(2, '0');
  };
  const paintTimers = () => {
    if (!timerEls.length) return;
    const text = formatClock(performance.now() - loadedAt);
    timerEls.forEach(el => {
      if (el.textContent !== text) el.textContent = text;
    });
  };
  paintTimers();
  window.setInterval(() => {
    if (!still()) paintTimers();
  }, 250);

  const statebox = $('[data-statebox]');
  if (statebox) {
    const rows = $$('.state-row', statebox);
    const track = $('.state-track', statebox);
    const ring = $('.state-ring', statebox);
    const count = rows.length;
    let index = 0;
    const paint = () => {
      rows.forEach((row, idx) => {
        row.classList.toggle('is-done', idx < index);
        row.classList.toggle('is-active', idx === index);
      });
      const offset = Math.min(Math.max(0, index - 1), Math.max(0, count - 3));
      if (track) track.style.transform = `translateY(${-offset * 26}px)`;
      if (ring) ring.style.setProperty('--p', String((index + 1) / count));
    };
    paint();
    window.setInterval(() => {
      if (still()) return;
      index = (index + 1) % count;
      paint();
    }, 1500);
  }

  const mstep = $('[data-mstep]');
  if (mstep) {
    const rows = $$('.mstep-row', mstep);
    const bar = $('[data-mstep-bar]', mstep);
    const count = rows.length;
    let index = 0;
    const paint = () => {
      const active = index >= count ? -1 : index;
      rows.forEach((row, idx) => {
        row.classList.toggle('is-done', idx < index);
        row.classList.toggle('is-active', idx === active);
      });
      if (bar) bar.style.width = (index >= count ? 100 : ((index + 0.55) / count) * 100) + '%';
    };
    paint();
    window.setInterval(() => {
      if (still()) return;
      index = (index + 1) % (count + 1);
      paint();
    }, 1400);
  }

  const toolcall = $('[data-toolcall]');
  if (toolcall) {
    const textEl = $('[data-tool-text]', toolcall);
    const names = ['Searching workspace', 'Reading notes.pdf', 'Comparing 3 sources'];
    let index = 0;
    if (textEl) {
      window.setInterval(() => {
        if (still()) return;
        textEl.classList.add('is-swap');
        window.setTimeout(() => {
          index = (index + 1) % names.length;
          textEl.textContent = names[index];
          textEl.classList.remove('is-swap');
        }, 220);
      }, 1700);
    }
  }

  const prog = $('[data-prog]');
  if (prog) {
    const ring = $('.prog-ring', prog);
    const pct = $('[data-prog-pct]', prog);
    const RUN = 3600;
    const REST = 700;
    let phase = reduceMotion ? RUN * 0.68 : 0;
    let last = performance.now();
    let drawn = -1;
    const paint = p => {
      const clamped = Math.max(0, Math.min(1, p));
      if (ring) ring.style.setProperty('--p', clamped.toFixed(4));
      if (pct) pct.textContent = Math.round(clamped * 100) + '%';
    };
    const loop = now => {
      const dt = Math.min(80, Math.max(0, now - last));
      last = now;
      if (!still()) phase = (phase + dt) % (RUN + REST);
      const p = Math.min(1, phase / RUN);
      if (Math.abs(p - drawn) > 0.0005) {
        drawn = p;
        paint(p);
      }
      window.requestAnimationFrame(loop);
    };
    window.requestAnimationFrame(loop);
  }

  const initGridScan = canvas => {
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    let width = 0;
    let height = 0;
    let phase = reduceMotion ? 0.44 : 0;
    let drawn = -1;
    let last = 0;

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

    const loop = now => {
      if (!last) last = now;
      const dt = Math.min(64, Math.max(0, now - last));
      last = now;
      if (!still()) phase = (phase + dt / 4400) % 1;
      if (drawn !== phase) draw();
      window.requestAnimationFrame(loop);
    };

    if (typeof ResizeObserver === 'function') new ResizeObserver(resize).observe(canvas);
    window.addEventListener('resize', resize);
    resize();
    window.requestAnimationFrame(loop);
  };
  $$('[data-gridscan]').forEach(initGridScan);

  const cards = $$('.card');
  const filterButtons = $$('.filter');
  const filterStatus = $('#filterStatus');
  const applyFilter = filter => {
    let visible = 0;
    cards.forEach(card => {
      const show = filter === 'all' || card.dataset.cat === filter;
      card.hidden = !show;
      if (show) visible++;
    });
    filterButtons.forEach(btn => {
      const on = btn.dataset.filter === filter;
      btn.classList.toggle('is-active', on);
      btn.setAttribute('aria-pressed', String(on));
    });
    if (filterStatus) filterStatus.textContent = `Showing ${visible} of ${cards.length} components.`;
  };
  filterButtons.forEach(btn => btn.addEventListener('click', () => applyFilter(btn.dataset.filter || 'all')));

  const pauseBtn = $('#pauseBtn');
  const syncPause = () => {
    if (!pauseBtn) return;
    const label = pauseBtn.querySelector('span');
    if (reduceMotion) {
      pauseBtn.disabled = true;
      pauseBtn.classList.remove('is-on');
      pauseBtn.setAttribute('aria-pressed', 'false');
      pauseBtn.title = 'Your system requests reduced motion';
      if (label) label.textContent = 'Motion reduced';
      return;
    }
    pauseBtn.disabled = false;
    pauseBtn.title = '';
    pauseBtn.classList.toggle('is-on', paused);
    pauseBtn.setAttribute('aria-pressed', String(paused));
    if (label) label.textContent = paused ? 'Resume motion' : 'Pause motion';
  };
  if (pauseBtn) {
    pauseBtn.addEventListener('click', () => {
      paused = !paused;
      document.body.classList.toggle('is-paused', paused);
      syncPause();
    });
  }
  const onReducedChange = () => {
    reduceMotion = reduceQuery.matches;
    if (reduceMotion) {
      paused = false;
      document.body.classList.remove('is-paused');
    }
    syncPause();
  };
  if (typeof reduceQuery.addEventListener === 'function') reduceQuery.addEventListener('change', onReducedChange);
  else if (typeof reduceQuery.addListener === 'function') reduceQuery.addListener(onReducedChange);
  syncPause();

  const peek = $('#peek');
  const peekStage = $('#peekStage');
  const pickBtn = $('#peekPick');
  const pickFallback = $('#pickFallback');
  const pickText = $('#pickText');
  let active = null;
  let copyTimer = 0;
  const resetPick = () => {
    if (!pickBtn) return;
    pickBtn.classList.remove('is-done');
    const label = pickBtn.querySelector('span');
    if (label) label.textContent = 'Copy choice';
    if (pickFallback) pickFallback.hidden = true;
  };
  const closePeek = () => {
    if (peek && peek.open) peek.close();
  };
  const openPeek = (card, stage) => {
    if (!peek || !peekStage) return;
    const msg = stage.querySelector(':scope > .msg');
    if (!msg) return;
    active = { card, stage, msg };
    const num = $('#peekNum');
    const cat = $('#peekCat');
    const title = $('#peekTitle');
    const desc = $('#peekDesc');
    if (num) num.textContent = card.dataset.num || '';
    if (cat) cat.textContent = card.dataset.catLabel || '';
    if (title) title.textContent = ((card.querySelector('h2') || {}).textContent || '').trim();
    if (desc) desc.textContent = ((card.querySelector('.desc') || {}).textContent || '').trim();
    const src = card.querySelector('.src');
    const peekSrc = $('#peekSrc');
    const peekSrcName = $('#peekSrcName');
    if (src && peekSrc && peekSrcName) {
      peekSrc.href = src.href;
      peekSrc.title = src.title || '';
      peekSrcName.textContent = ((src.querySelector('span') || src).textContent || 'Source').trim();
    }
    resetPick();
    peekStage.append(msg);
    peek.showModal();
  };
  if (peek) {
    peek.addEventListener('close', () => {
      if (active) {
        active.stage.append(active.msg);
        active = null;
      }
      if (copyTimer) {
        window.clearTimeout(copyTimer);
        copyTimer = 0;
      }
      resetPick();
    });
    peek.addEventListener('click', event => {
      if (event.target === peek) closePeek();
    });
  }
  const peekClose = $('#peekClose');
  if (peekClose) peekClose.addEventListener('click', closePeek);
  $$('.stage').forEach(stage => {
    const card = stage.closest('.card');
    if (!card) return;
    const open = () => openPeek(card, stage);
    stage.addEventListener('click', open);
    stage.addEventListener('keydown', event => {
      if (event.key === 'Enter' || event.key === ' ') {
        event.preventDefault();
        open();
      }
    });
  });

  if (pickBtn) {
    pickBtn.addEventListener('click', async () => {
      if (!active) return;
      const card = active.card;
      const title = ((card.querySelector('h2') || {}).textContent || '').trim();
      const text = `Use loader #${card.dataset.num} — ${title}`;
      let ok = false;
      try {
        if (navigator.clipboard && navigator.clipboard.writeText) {
          await navigator.clipboard.writeText(text);
          ok = true;
        }
      } catch (_) {
        ok = false;
      }
      if (!ok) {
        try {
          const area = document.createElement('textarea');
          area.value = text;
          area.setAttribute('readonly', '');
          area.style.position = 'fixed';
          area.style.opacity = '0';
          document.body.append(area);
          area.select();
          ok = document.execCommand('copy');
          area.remove();
        } catch (_) {
          ok = false;
        }
      }
      const label = pickBtn.querySelector('span');
      if (label) label.textContent = ok ? 'Copied — paste it in chat' : 'Copy manually';
      pickBtn.classList.toggle('is-done', ok);
      if (!ok && pickFallback && pickText) {
        pickText.value = text;
        pickFallback.hidden = false;
        pickText.focus();
        pickText.select();
        return;
      }
      if (copyTimer) window.clearTimeout(copyTimer);
      copyTimer = window.setTimeout(() => {
        copyTimer = 0;
        resetPick();
      }, 2000);
    });
  }
})();
