/* PageLM lesson kit: small, dependency-light component runtime for interactive lesson blocks.
   Loaded by the host iframe before the lesson fragment. Everything is local; no network calls
   except the bundled Three.js file when PL.three() is actually used. */
'use strict';
(() => {
  if (window.PL) return;

  const doc = document;
  const SVG_NS = 'http://www.w3.org/2000/svg';
  const PALETTE = ['#58c7ff', '#ffc857', '#ff7b8f', '#b08cff', '#62e3b6', '#ff9a62', '#8cb8ff', '#f47fd0'];

  const clamp = (value, min, max) => Math.min(max, Math.max(min, value));
  const lerp = (a, b, t) => a + (b - a) * t;
  const reduce_motion = () => typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
  const select = (target, root = doc) => typeof target === 'string' ? root.querySelector(target) : target;

  function format_number(value, digits = 2) {
    if (!Number.isFinite(value)) return '—';
    const rounded = Number(value.toFixed(digits));
    return Object.is(rounded, -0) ? '0' : String(rounded);
  }
  function tick_label(value, step) {
    const size = Math.abs(step) || 1;
    const decimals = size >= 1 ? 0 : Math.min(4, Math.ceil(-Math.log10(size)));
    return String(Number(Number(value).toFixed(decimals)));
  }
  function nice_domain(min, max, count = 5) {
    if (!Number.isFinite(min)) min = 0;
    if (!Number.isFinite(max)) max = 1;
    if (min === max) { min -= 1; max += 1; }
    if (min > max) [min, max] = [max, min];
    const span = max - min;
    const raw = span / Math.max(1, count);
    const mag = Math.pow(10, Math.floor(Math.log10(raw || 1)));
    const norm = raw / mag;
    const mult = norm >= 7.5 ? 10 : norm >= 3.5 ? 5 : norm >= 1.5 ? 2 : 1;
    const step = mult * mag;
    const lo = Math.floor((min + step * 1e-9) / step) * step;
    const hi = Math.ceil((max - step * 1e-9) / step) * step;
    const ticks = [];
    const total = Math.min(60, Math.round((hi - lo) / step) + 1);
    for (let i = 0; i < total; i++) ticks.push(Number((lo + i * step).toFixed(10)));
    return { min: lo, max: hi, step, ticks };
  }

  const svg_el = (tag, attrs) => {
    const node = doc.createElementNS(SVG_NS, tag);
    if (attrs) for (const [key, value] of Object.entries(attrs)) if (value !== undefined && value !== null) node.setAttribute(key, String(value));
    return node;
  };
  const svg_text = (x, y, text, attrs) => {
    const node = svg_el('text', { x, y, ...attrs });
    node.textContent = text;
    return node;
  };
  let chart_seq = 0;
  const button = (label, className = '') => {
    const node = doc.createElement('button');
    node.type = 'button';
    node.className = className;
    node.textContent = label;
    return node;
  };

  /* ------------------------------------------------------------------ */
  /* Charts                                                              */
  /* ------------------------------------------------------------------ */

  function plot(target, input_options = {}) {
    const host = select(target);
    if (!host) return null;
    host.classList.add('pl-chart');
    let options = { ...input_options };

    const head = doc.createElement('div');
    head.className = 'pl-chart-head';
    const legend = doc.createElement('div');
    legend.className = 'pl-chart-legend';
    const readout = doc.createElement('div');
    readout.className = 'pl-chart-readout';
    readout.setAttribute('aria-live', 'off');
    head.append(legend, readout);
    const frame = doc.createElement('div');
    frame.className = 'pl-chart-frame';
    host.replaceChildren(head, frame);

    const probe = svg_el('g', { class: 'pl-probe', visibility: 'hidden' });
    const probe_line = svg_el('line', { class: 'pl-probe-line' });
    const probe_dots = svg_el('g');
    probe.append(probe_line, probe_dots);

    let last_width = 0;
    function draw() {
      const opts = options;
      const W = clamp(Math.round(host.clientWidth || frame.clientWidth || 0) || 640, 300, 760);
      last_width = W;
      const pad = { l: W < 440 ? 42 : 52, r: W < 440 ? 12 : 18, t: 18, b: 40 };
      const H = clamp(Number(opts.height) || 250, 170, 520);
      const iw = W - pad.l - pad.r;
      const ih = H - pad.t - pad.b;

      const x_min = Number.isFinite(Number(opts.x && opts.x.min)) ? Number(opts.x.min) : -5;
      const x_max = Number.isFinite(Number(opts.x && opts.x.max)) ? Number(opts.x.max) : 5;
      const x_lo = Math.min(x_min, x_max);
      const x_hi = Math.max(x_min, x_max) === x_lo ? x_lo + 1 : Math.max(x_min, x_max);

      const series = (Array.isArray(opts.series) ? opts.series : []).filter(Boolean).map((item, index) => ({
        label: item.label || '',
        color: item.color || PALETTE[index % PALETTE.length],
        width: Number(item.width) || 2,
        dash: item.dash || '',
        fn: typeof item.fn === 'function' ? item.fn : null,
        data: Array.isArray(item.data) ? item.data : null,
        points: []
      }));

      const samples = clamp(Number(opts.sample) || 220, 40, 600);
      for (const item of series) {
        const points = [];
        if (item.fn) {
          for (let i = 0; i < samples; i++) {
            const x = x_lo + (x_hi - x_lo) * i / (samples - 1);
            let y;
            try { y = Number(item.fn(x)); } catch { y = NaN; }
            points.push([x, y]);
          }
        } else if (item.data) {
          for (const point of item.data) {
            if (Array.isArray(point)) points.push([Number(point[0]), Number(point[1])]);
            else if (point && typeof point === 'object') points.push([Number(point.x), Number(point.y)]);
          }
        }
        item.points = points;
      }

      const markers = (Array.isArray(opts.markers) ? opts.markers : []).filter(Boolean);
      const points_list = (Array.isArray(opts.points) ? opts.points : []).filter(Boolean).map((item, index) => ({
        x: Number(item.x), y: Number(item.y), label: item.label || '',
        color: item.color || PALETTE[index % PALETTE.length], size: Number(item.size) || 5
      })).filter(item => Number.isFinite(item.x) && Number.isFinite(item.y));

      const y_values = [];
      for (const item of series) for (const [, y] of item.points) if (Number.isFinite(y)) y_values.push(y);
      for (const item of points_list) y_values.push(item.y);

      let y_lo = Number.isFinite(Number(opts.y && opts.y.min)) ? Number(opts.y.min) : null;
      let y_hi = Number.isFinite(Number(opts.y && opts.y.max)) ? Number(opts.y.max) : null;
      if (y_lo === null || y_hi === null) {
        let lo = y_values.length ? Math.min(...y_values) : -1;
        let hi = y_values.length ? Math.max(...y_values) : 1;
        if (!Number.isFinite(lo) || !Number.isFinite(hi)) { lo = -1; hi = 1; }
        if (lo === hi) { lo -= 1; hi += 1; }
        const margin = (hi - lo) * 0.08;
        const nice = nice_domain(lo - margin, hi + margin, 4);
        if (y_lo === null) y_lo = nice.min;
        if (y_hi === null) y_hi = nice.max;
      }
      if (y_lo === y_hi) { y_lo -= 1; y_hi += 1; }
      if (y_lo > y_hi) [y_lo, y_hi] = [y_hi, y_lo];

      const x_map = x => pad.l + ((x - x_lo) / (x_hi - x_lo)) * iw;
      const y_map = y => pad.t + (1 - (y - y_lo) / (y_hi - y_lo)) * ih;
      const y_span = y_hi - y_lo;
      const x_span = x_hi - x_lo;

      const root = svg_el('svg', {
        viewBox: `0 0 ${W} ${H}`, class: 'pl-chart-svg', role: 'img',
        preserveAspectRatio: 'xMidYMid meet',
        'aria-label': opts.label || ('Plot' + (series.some(item => item.label) ? ' of ' + series.filter(item => item.label).map(item => item.label).join(', ') : ''))
      });
      const clip_id = 'pl-clip-' + (++chart_seq);
      const defs = svg_el('defs');
      const clip_path = svg_el('clipPath', { id: clip_id });
      clip_path.append(svg_el('rect', { x: pad.l, y: pad.t, width: Math.max(0, iw), height: Math.max(0, ih) }));
      defs.append(clip_path);
      root.append(defs);
      probe_dots.setAttribute('clip-path', `url(#${clip_id})`);

      const x_ticks = (opts.x && Array.isArray(opts.x.ticks)) ? opts.x.ticks.map(Number).filter(Number.isFinite) : nice_domain(x_lo, x_hi, 6).ticks;
      const y_ticks = (opts.y && Array.isArray(opts.y.ticks)) ? opts.y.ticks.map(Number).filter(Number.isFinite) : nice_domain(y_lo, y_hi, 5).ticks;
      const x_step = x_ticks.length > 1 ? Math.abs(x_ticks[1] - x_ticks[0]) : x_span / 5;
      const y_step = y_ticks.length > 1 ? Math.abs(y_ticks[1] - y_ticks[0]) : y_span / 4;

      const grid = svg_el('g', { class: 'pl-chart-grid' });
      for (const y of y_ticks) {
        if (y < y_lo - y_step * 1e-6 || y > y_hi + y_step * 1e-6) continue;
        const py = y_map(y);
        grid.append(svg_el('line', { x1: pad.l, x2: W - pad.r, y1: py, y2: py }));
        root.append(svg_text(pad.l - 8, py + 3.5, tick_label(y, y_step), { 'text-anchor': 'end', class: 'pl-chart-tick' }));
      }
      for (const x of x_ticks) {
        if (x < x_lo - x_step * 1e-6 || x > x_hi + x_step * 1e-6) continue;
        const px = x_map(x);
        grid.append(svg_el('line', { x1: px, x2: px, y1: pad.t, y2: H - pad.b }));
        root.append(svg_text(px, H - pad.b + 18, tick_label(x, x_step), { 'text-anchor': 'middle', class: 'pl-chart-tick' }));
      }
      root.append(grid);

      const axes = svg_el('g', { class: 'pl-chart-axes' });
      if (0 >= y_lo && 0 <= y_hi) axes.append(svg_el('line', { x1: pad.l, x2: W - pad.r, y1: y_map(0), y2: y_map(0) }));
      if (0 >= x_lo && 0 <= x_hi) axes.append(svg_el('line', { x1: x_map(0), x2: x_map(0), y1: pad.t, y2: H - pad.b }));
      root.append(axes);

      if (opts.x && opts.x.label) root.append(svg_text(pad.l + iw / 2, H - 5, opts.x.label, { 'text-anchor': 'middle', class: 'pl-chart-axis-label' }));
      if (opts.y && opts.y.label) {
        const ty = pad.t + ih / 2;
        root.append(svg_text(14, ty, opts.y.label, { 'text-anchor': 'middle', class: 'pl-chart-axis-label', transform: `rotate(-90 14 ${ty})` }));
      }

      for (const mark of markers) {
        if (Number.isFinite(Number(mark.x)) && Number(mark.x) >= x_lo && Number(mark.x) <= x_hi) {
          const px = x_map(Number(mark.x));
          root.append(svg_el('line', { x1: px, x2: px, y1: pad.t, y2: H - pad.b, class: 'pl-chart-marker', stroke: mark.color || '#ffffff55', 'stroke-dasharray': mark.dash || '4 4' }));
          if (mark.label) root.append(svg_text(px + 5, pad.t + 11, mark.label, { class: 'pl-chart-note' }));
        }
        if (Number.isFinite(Number(mark.y)) && Number(mark.y) >= y_lo && Number(mark.y) <= y_hi) {
          const py = y_map(Number(mark.y));
          root.append(svg_el('line', { x1: pad.l, x2: W - pad.r, y1: py, y2: py, class: 'pl-chart-marker', stroke: mark.color || '#ffffff55', 'stroke-dasharray': mark.dash || '4 4' }));
          if (mark.label) root.append(svg_text(W - pad.r, py - 5, mark.label, { 'text-anchor': 'end', class: 'pl-chart-note' }));
        }
      }

      const series_group = svg_el('g', { 'clip-path': `url(#${clip_id})` });
      root.append(series_group);
      for (const item of series) {
        const parts = [];
        let pen = false;
        for (const [x, y] of item.points) {
          const inside = Number.isFinite(x) && Number.isFinite(y) && y >= y_lo - y_span * 2 && y <= y_hi + y_span * 2;
          if (!inside) { pen = false; continue; }
          const px = x_map(x);
          const py = y_map(clamp(y, y_lo - y_span * 2, y_hi + y_span * 2));
          parts.push((pen ? 'L' : 'M') + px.toFixed(2) + ' ' + py.toFixed(2));
          pen = true;
        }
        if (!parts.length) continue;
        series_group.append(svg_el('path', {
          d: parts.join(' '), fill: 'none', stroke: item.color, 'stroke-width': item.width,
          'stroke-linecap': 'round', 'stroke-linejoin': 'round', 'stroke-dasharray': item.dash || null
        }));
      }

      for (const point of points_list) {
        const g = svg_el('g', { class: 'pl-chart-point' });
        g.append(svg_el('circle', { cx: x_map(point.x), cy: y_map(point.y), r: point.size, fill: '#050505', stroke: point.color, 'stroke-width': 2 }));
        if (point.label) g.append(svg_text(x_map(point.x), y_map(point.y) - point.size - 6, point.label, { 'text-anchor': 'middle', class: 'pl-chart-note' }));
        root.append(g);
      }

      probe.setAttribute('visibility', 'hidden');
      probe_line.setAttribute('y1', pad.t);
      probe_line.setAttribute('y2', H - pad.b);
      while (probe_dots.firstChild) probe_dots.removeChild(probe_dots.firstChild);
      root.append(probe);

      const clear_probe = () => { probe.setAttribute('visibility', 'hidden'); readout.textContent = ''; };
      root.addEventListener('pointermove', event => {
        const rect = root.getBoundingClientRect();
        if (!rect.width) return;
        const px = ((event.clientX - rect.left) / rect.width) * W;
        if (px < pad.l || px > W - pad.r) { clear_probe(); return; }
        const x = x_lo + ((px - pad.l) / iw) * x_span;
        probe_line.setAttribute('x1', px);
        probe_line.setAttribute('x2', px);
        probe.setAttribute('visibility', 'visible');
        while (probe_dots.firstChild) probe_dots.removeChild(probe_dots.firstChild);
        const values = [];
        for (const item of series) {
          if (!item.fn) continue;
          let y;
          try { y = Number(item.fn(x)); } catch { y = NaN; }
          if (!Number.isFinite(y) || y < y_lo - y_span * 0.75 || y > y_hi + y_span * 0.75) continue;
          probe_dots.append(svg_el('circle', { cx: px, cy: y_map(y), r: 4, fill: '#050505', stroke: item.color, 'stroke-width': 2 }));
          values.push((item.label ? item.label + ' = ' : '') + format_number(y, 3));
        }
        readout.textContent = 'x = ' + format_number(x, 3) + (values.length ? '  ' + values.join(', ') : '');
      });
      root.addEventListener('pointerleave', clear_probe);
      root.addEventListener('pointercancel', clear_probe);

      legend.replaceChildren();
      const named = series.filter(item => item.label);
      if (named.length) {
        for (const item of named) {
          const key = doc.createElement('span');
          key.className = 'pl-chart-key';
          const dot = doc.createElement('i');
          dot.style.background = item.color;
          key.append(dot, doc.createTextNode(item.label));
          legend.append(key);
        }
      }
      frame.replaceChildren(root);
    }

    let resize_observer = null;
    let resize_frame = 0;
    if (typeof ResizeObserver === 'function') {
      resize_observer = new ResizeObserver(() => {
        const w = Math.round(host.clientWidth || 0);
        if (!w || Math.abs(w - last_width) < 16) return;
        if (resize_frame) cancelAnimationFrame(resize_frame);
        resize_frame = requestAnimationFrame(() => { resize_frame = 0; draw(); });
      });
      resize_observer.observe(host);
    }

    const api = {
      element: host,
      update(next = {}) {
        options = { ...options, ...next };
        if (next.x) options.x = { ...(options.x || {}), ...next.x };
        if (next.y) options.y = { ...(options.y || {}), ...next.y };
        draw();
        return api;
      },
      destroy() {
        if (resize_observer) resize_observer.disconnect();
        if (resize_frame) cancelAnimationFrame(resize_frame);
        host.replaceChildren();
      },
      get svg() { return frame.querySelector('svg'); }
    };
    draw();
    return api;
  }

  function bars(target, input_options = {}) {
    const host = select(target);
    if (!host) return null;
    host.classList.add('pl-chart');
    let options = { ...input_options };
    const frame = doc.createElement('div');
    frame.className = 'pl-chart-frame';
    host.replaceChildren(frame);
    let last_width = 0;

    function draw() {
      const opts = options;
      const W = clamp(Math.round(host.clientWidth || frame.clientWidth || 0) || 640, 300, 720);
      last_width = W;
      const pad = { l: W < 440 ? 38 : 46, r: W < 440 ? 12 : 16, t: 24, b: 38 };
      const labels = Array.isArray(opts.labels) ? opts.labels.map(String) : [];
      const values = Array.isArray(opts.values) ? opts.values.map(Number) : [];
      const count = Math.max(labels.length, values.length);
      if (!count) { frame.replaceChildren(); return; }
      const H = clamp(Number(opts.height) || 240, 160, 480);
      const iw = W - pad.l - pad.r;
      const ih = H - pad.t - pad.b;
      const finite = values.filter(Number.isFinite);
      const given_min = Number.isFinite(Number(opts.min)) ? Number(opts.min) : null;
      const given_max = Number.isFinite(Number(opts.max)) ? Number(opts.max) : null;
      const data_lo = Math.min(0, ...(finite.length ? finite : [0]));
      const data_hi = Math.max(0, ...(finite.length ? finite : [1]));
      const nice = nice_domain(data_lo, data_hi === data_lo ? data_lo + 1 : data_hi, 4);
      const y_lo = given_min !== null ? given_min : nice.min;
      const y_hi = given_max !== null ? given_max : nice.max;
      const y_map = value => pad.t + (1 - (value - y_lo) / ((y_hi - y_lo) || 1)) * ih;
      const format = typeof opts.format === 'function' ? opts.format : value => format_number(value, 2);

      const root = svg_el('svg', {
        viewBox: `0 0 ${W} ${H}`, class: 'pl-chart-svg', role: 'img',
        'aria-label': opts.label || 'Bar chart'
      });
      const ticks = nice_domain(y_lo, y_hi, 4).ticks;
      const step = ticks.length > 1 ? Math.abs(ticks[1] - ticks[0]) : (y_hi - y_lo) / 4;
      const grid = svg_el('g', { class: 'pl-chart-grid' });
      for (const tick of ticks) {
        if (tick < y_lo - step * 1e-6 || tick > y_hi + step * 1e-6) continue;
        const py = y_map(tick);
        grid.append(svg_el('line', { x1: pad.l, x2: W - pad.r, y1: py, y2: py }));
        root.append(svg_text(pad.l - 8, py + 3.5, tick_label(tick, step), { 'text-anchor': 'end', class: 'pl-chart-tick' }));
      }
      root.append(grid);
      const baseline = y_map(clamp(0, y_lo, y_hi));
      root.append(svg_el('line', { x1: pad.l, x2: W - pad.r, y1: baseline, y2: baseline, class: 'pl-chart-marker', stroke: '#ffffff3d' }));

      const slot = iw / count;
      const width = Math.min(Number(opts.barWidth) || 38, Math.max(8, slot * 0.62));
      for (let index = 0; index < count; index++) {
        const value = Number.isFinite(values[index]) ? values[index] : 0;
        const x = pad.l + slot * index + (slot - width) / 2;
        const py = y_map(value);
        const y = Math.min(py, baseline);
        const height = Math.max(1, Math.abs(baseline - py));
        const color = (Array.isArray(opts.colors) && opts.colors[index]) || (typeof opts.color === 'function' ? opts.color(value, index) : opts.color) || PALETTE[0];
        const active = !Number.isFinite(Number(opts.highlight)) || Number(opts.highlight) === index;
        const rect = svg_el('rect', {
          x: x.toFixed(2), y: y.toFixed(2), width: width.toFixed(2), height: height.toFixed(2), rx: 4,
          fill: color, opacity: active ? 1 : 0.38
        });
        const title = svg_el('title');
        title.textContent = (labels[index] || String(index + 1)) + ': ' + format(value);
        rect.append(title);
        root.append(rect);
        const value_text = format(value);
        if (value_text.length <= 12) root.append(svg_text(x + width / 2, Math.max(11, y - 6), value_text, { 'text-anchor': 'middle', class: 'pl-chart-note' }));
        const label = labels[index] !== undefined ? labels[index] : String(index + 1);
        const max_chars = Math.max(5, Math.floor(slot / 6.2));
        const short_label = label.length > max_chars ? label.slice(0, Math.max(1, max_chars - 1)) + '…' : label;
        root.append(svg_text(x + width / 2, H - pad.b + 18, short_label, { 'text-anchor': 'middle', class: 'pl-chart-tick' }));
      }
      frame.replaceChildren(root);
    }

    let resize_observer = null;
    let resize_frame = 0;
    if (typeof ResizeObserver === 'function') {
      resize_observer = new ResizeObserver(() => {
        const w = Math.round(host.clientWidth || 0);
        if (!w || Math.abs(w - last_width) < 16) return;
        if (resize_frame) cancelAnimationFrame(resize_frame);
        resize_frame = requestAnimationFrame(() => { resize_frame = 0; draw(); });
      });
      resize_observer.observe(host);
    }

    const api = {
      element: host,
      update(next = {}) { options = { ...options, ...next }; draw(); return api; },
      destroy() {
        if (resize_observer) resize_observer.disconnect();
        if (resize_frame) cancelAnimationFrame(resize_frame);
        host.replaceChildren();
      }
    };
    draw();
    return api;
  }

  /* ------------------------------------------------------------------ */
  /* Three.js wrapper                                                    */
  /* ------------------------------------------------------------------ */

  let three_promise = null;
  function load_three() {
    if (window.THREE) return Promise.resolve(window.THREE);
    if (three_promise) return three_promise;
    three_promise = new Promise((resolve, reject) => {
      const script = doc.createElement('script');
      script.src = window.__PAGELM_THREE_SRC__ || '/workspace-preview/vendor/three.min.js';
      script.async = true;
      script.onload = () => window.THREE ? resolve(window.THREE) : reject(new Error('Three.js did not load'));
      script.onerror = () => reject(new Error('Three.js could not load'));
      doc.head.appendChild(script);
    }).catch(error => { three_promise = null; throw error; });
    return three_promise;
  }

  function three(target, setup, input_options = {}) {
    const host = select(target);
    if (!host) return null;
    const options = { ...input_options };
    const height = clamp(Number(options.height) || 280, 180, 640);
    host.classList.add('pl-scene');
    host.replaceChildren();

    const stage = doc.createElement('div');
    stage.className = 'pl-scene-stage';
    stage.style.height = height + 'px';
    const bar = doc.createElement('div');
    bar.className = 'pl-scene-bar';
    const hint = doc.createElement('span');
    hint.className = 'pl-scene-hint';
    hint.textContent = options.hint || 'Drag to rotate';
    const reset_button = button('Reset view', 'pl-scene-reset');
    reset_button.disabled = true;
    bar.append(hint, reset_button);
    host.append(stage, bar);

    const api = { element: host, ready: null, reset() {}, destroy() {} };
    let disposed = false;
    let stop_loop = () => {};
    let paint = () => {};
    let reset_view = () => {};
    let renderer = null;

    const show_fallback = message => {
      if (disposed) return;
      stage.replaceChildren();
      const box = doc.createElement('div');
      box.className = 'pl-scene-fallback';
      box.textContent = message;
      stage.append(box);
      host.classList.add('pl-scene-error');
      hint.textContent = 'Unavailable';
      reset_button.hidden = true;
    };

    api.destroy = () => {
      disposed = true;
      stop_loop();
      try { renderer && renderer.dispose(); } catch {}
      host.replaceChildren();
    };

    api.ready = load_three().then(THREE => {
      if (disposed) return null;
      let instance;
      try {
        instance = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: 'high-performance' });
      } catch (error) {
        show_fallback('3D view needs WebGL in this browser.');
        return null;
      }
      renderer = instance;
      renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
      const canvas = renderer.domElement;
      canvas.className = 'pl-three-canvas';
      canvas.tabIndex = 0;
      canvas.setAttribute('role', 'img');
      canvas.setAttribute('aria-label', (options.label || 'Interactive 3D scene') + ' — drag or use arrow keys to rotate');
      stage.append(canvas);

      const scene = new THREE.Scene();
      const camera = new THREE.PerspectiveCamera(Number(options.fov) || 42, 1, 0.05, 300);
      if (options.background) {
        scene.background = new THREE.Color(options.background);
        renderer.setClearAlpha(1);
      } else {
        renderer.setClearAlpha(0);
      }
      if (options.lights !== false) {
        scene.add(new THREE.HemisphereLight(0xfff4e6, 0x1c2140, 1.25));
        const key = new THREE.DirectionalLight(0xfff0d8, 2.15);
        key.position.set(4, 6, 5);
        scene.add(key);
        const fill = new THREE.DirectionalLight(0x7fb4ff, 0.95);
        fill.position.set(-5, -2, -4);
        scene.add(fill);
        const rim = new THREE.DirectionalLight(0xff8fce, 0.5);
        rim.position.set(0, -4, 6);
        scene.add(rim);
      }

      const look = (Array.isArray(options.target) ? options.target : [0, 0, 0]).map(Number);
      const start_camera = (Array.isArray(options.camera) ? options.camera : [3.2, 2.2, 4.4]).map(Number);
      const initial = (() => {
        const dx = start_camera[0] - look[0];
        const dy = start_camera[1] - look[1];
        const dz = start_camera[2] - look[2];
        const radius = Math.max(0.2, Math.hypot(dx, dy, dz));
        return { radius, theta: Math.atan2(dx, dz), phi: Math.acos(clamp(dy / radius, -1, 1)) };
      })();
      let view = { ...initial };
      const look_vec = new THREE.Vector3(look[0], look[1], look[2]);
      const apply_camera = () => {
        const sin_phi = Math.sin(view.phi);
        camera.position.set(
          look[0] + view.radius * sin_phi * Math.sin(view.theta),
          look[1] + view.radius * Math.cos(view.phi),
          look[2] + view.radius * sin_phi * Math.cos(view.theta)
        );
        camera.lookAt(look_vec);
      };

      const updates = [];
      const ctx = {
        THREE, scene, camera, renderer, canvas, stage,
        colors: PALETTE, palette: PALETTE,
        add(...items) {
          for (const item of items.flat()) if (item && item.isObject3D) scene.add(item);
          return items[0];
        },
        onUpdate(fn) { if (typeof fn === 'function') updates.push(fn); },
        grid(size = 8, divisions = 16, color) {
          const helper = new THREE.GridHelper(size, divisions, color || 0x5b6c9e, 0x2a3050);
          if (helper.material) { helper.material.transparent = true; helper.material.opacity = 0.6; }
          scene.add(helper);
          return helper;
        },
        background(color) {
          if (color) { scene.background = new THREE.Color(color); renderer.setClearAlpha(1); }
          else { scene.background = null; renderer.setClearAlpha(0); }
        },
        setCamera(position, target) {
          if (Array.isArray(position) && position.length >= 3) {
            const dx = Number(position[0]) - look[0], dy = Number(position[1]) - look[1], dz = Number(position[2]) - look[2];
            const radius = Math.max(0.2, Math.hypot(dx, dy, dz));
            view.radius = radius;
            view.theta = Math.atan2(dx, dz);
            view.phi = Math.acos(clamp(dy / radius, -1, 1));
          }
          if (Array.isArray(target) && target.length >= 3) look_vec.set(Number(target[0]), Number(target[1]), Number(target[2]));
          if (!running) paint(false);
        },
        reset() { if (!running) paint(false); }
      };

      let result = null;
      try {
        result = typeof setup === 'function' ? setup(THREE, ctx) : null;
      } catch (error) {
        console.error('PL.three setup failed', error);
        show_fallback('3D scene could not be built.');
        return null;
      }
      const update_fn = typeof result === 'function' ? result : result && typeof result.update === 'function' ? result.update : null;
      const auto_option = options.autoRotate === undefined ? 0.24 : options.autoRotate;
      const auto_speed = reduce_motion() || auto_option === false ? 0 : (typeof auto_option === 'number' ? auto_option : 0.24);
      const animate_allowed = options.animate !== false;
      let elapsed = 0;
      let running = false;
      let frame = 0;
      let last_time = 0;
      let visible = true;
      let page_visible = !doc.hidden;

      paint = advance => {
        if (disposed) return;
        if (advance && !reduce_motion()) {
          if (auto_speed) view.theta += auto_speed * (last_dt || 0);
        }
        apply_camera();
        const time = reduce_motion() ? 0 : elapsed;
        if (update_fn) update_fn(time, advance ? (last_dt || 0) : 0);
        for (const fn of updates) fn(time, advance ? (last_dt || 0) : 0);
        renderer.render(scene, camera);
      };
      let last_dt = 0;

      const resize = () => {
        if (disposed) return;
        const w = Math.max(1, Math.round(stage.clientWidth || host.clientWidth || 320));
        const h = Math.max(1, Math.round(stage.clientHeight || height));
        renderer.setSize(w, h, false);
        camera.aspect = w / h;
        camera.updateProjectionMatrix();
        if (!running) paint(false);
      };

      const frame_step = now => {
        frame = 0;
        if (!running || disposed) return;
        last_dt = last_time ? Math.min(0.05, (now - last_time) / 1000) : 0;
        last_time = now;
        elapsed += last_dt;
        paint(true);
        frame = requestAnimationFrame(frame_step);
      };
      const start_loop = () => {
        if (disposed || running || reduce_motion() || !animate_allowed || !visible || !page_visible) return;
        running = true;
        last_time = 0;
        last_dt = 0;
        frame = requestAnimationFrame(frame_step);
      };
      stop_loop = () => {
        running = false;
        if (frame) cancelAnimationFrame(frame);
        frame = 0;
      };

      reset_view = () => {
        view = { ...initial };
        if (!running) paint(false);
      };
      reset_button.disabled = false;
      reset_button.addEventListener('click', reset_view);

      let dragging = false;
      let last_x = 0;
      let last_y = 0;
      canvas.addEventListener('pointerdown', event => {
        if (options.controls === false) return;
        if (event.button !== undefined && event.button !== 0) return;
        dragging = true;
        last_x = event.clientX;
        last_y = event.clientY;
        try { canvas.setPointerCapture(event.pointerId); } catch {}
      });
      canvas.addEventListener('pointermove', event => {
        if (!dragging) return;
        const dx = event.clientX - last_x;
        const dy = event.clientY - last_y;
        last_x = event.clientX;
        last_y = event.clientY;
        view.theta -= dx * 0.008;
        view.phi = clamp(view.phi - dy * 0.008, 0.12, Math.PI - 0.12);
        if (!running) paint(false);
      });
      const end_drag = event => {
        if (!dragging) return;
        dragging = false;
        try { canvas.releasePointerCapture(event.pointerId); } catch {}
      };
      canvas.addEventListener('pointerup', end_drag);
      canvas.addEventListener('pointercancel', end_drag);
      canvas.addEventListener('keydown', event => {
        const deltas = { ArrowLeft: [-0.14, 0], ArrowRight: [0.14, 0], ArrowUp: [0, -0.12], ArrowDown: [0, 0.12] };
        const delta = deltas[event.key];
        if (!delta) return;
        event.preventDefault();
        view.theta += delta[0];
        view.phi = clamp(view.phi + delta[1], 0.12, Math.PI - 0.12);
        if (!running) paint(false);
      });

      let resize_observer = null;
      if (typeof ResizeObserver === 'function') {
        resize_observer = new ResizeObserver(resize);
        resize_observer.observe(stage);
      } else {
        window.addEventListener('resize', resize);
      }
      let intersection_observer = null;
      if (typeof IntersectionObserver === 'function') {
        intersection_observer = new IntersectionObserver(entries => {
          const entry = entries[entries.length - 1];
          if (!entry) return;
          visible = entry.isIntersecting;
          if (visible) start_loop(); else stop_loop();
        }, { threshold: 0.02 });
        intersection_observer.observe(stage);
      }
      const on_visibility = () => {
        page_visible = !doc.hidden;
        if (page_visible) start_loop(); else stop_loop();
      };
      doc.addEventListener('visibilitychange', on_visibility);

      api.destroy = () => {
        stop_loop();
        if (resize_observer) resize_observer.disconnect();
        else window.removeEventListener('resize', resize);
        if (intersection_observer) intersection_observer.disconnect();
        doc.removeEventListener('visibilitychange', on_visibility);
        if (renderer) { try { renderer.dispose(); } catch {} renderer = null; }
        disposed = true;
        host.replaceChildren();
      };
      api.reset = reset_view;
      api.refresh = () => { if (!disposed) paint(false); };

      resize();
      paint(false);
      const should_loop = animate_allowed && !reduce_motion() && (auto_speed > 0 || update_fn || updates.length > 0);
      if (should_loop) start_loop();
      return api;
    }).catch(error => {
      console.warn('PL.three unavailable', error);
      show_fallback('3D view could not load in this lesson.');
      return null;
    });

    return api;
  }

  /* ------------------------------------------------------------------ */
  /* Ticker for custom canvas / SVG animations                           */
  /* ------------------------------------------------------------------ */

  function ticker(fn, options = {}) {
    const root = select(options.root) || doc.body;
    let wanted = options.autoplay !== false;
    let frame = 0;
    let running = false;
    let last = 0;
    let elapsed = 0;
    let visible = true;
    let page_visible = !doc.hidden;
    let destroyed = false;

    const step = now => {
      frame = 0;
      if (!running || destroyed) return;
      if (reduce_motion()) { running = false; return; }
      const dt = last ? Math.min(0.05, (now - last) / 1000) : 0;
      last = now;
      elapsed += dt;
      try { fn(elapsed, dt); } catch (error) { console.error('PL.ticker callback failed', error); stop(); return; }
      frame = requestAnimationFrame(step);
    };
    const start = () => {
      if (destroyed) return;
      wanted = true;
      if (reduce_motion()) { try { fn(0, 0); } catch (error) { console.error(error); } return; }
      if (running || !visible || !page_visible) return;
      running = true;
      last = 0;
      frame = requestAnimationFrame(step);
    };
    const stop = () => {
      wanted = false;
      running = false;
      if (frame) cancelAnimationFrame(frame);
      frame = 0;
    };
    const pause = () => {
      running = false;
      if (frame) cancelAnimationFrame(frame);
      frame = 0;
    };
    const resume = () => {
      if (!wanted || running || destroyed || reduce_motion() || !visible || !page_visible) return;
      running = true;
      last = 0;
      frame = requestAnimationFrame(step);
    };

    let observer = null;
    if (typeof IntersectionObserver === 'function') {
      observer = new IntersectionObserver(entries => {
        const entry = entries[entries.length - 1];
        if (!entry) return;
        visible = entry.isIntersecting;
        if (visible) resume(); else pause();
      }, { threshold: 0.02 });
      observer.observe(root);
    }
    const on_visibility = () => {
      page_visible = !doc.hidden;
      if (page_visible) resume(); else pause();
    };
    doc.addEventListener('visibilitychange', on_visibility);

    if (options.autoplay !== false) start();

    return {
      start,
      stop,
      pause,
      resume,
      destroy() {
        destroyed = true;
        pause();
        if (observer) observer.disconnect();
        doc.removeEventListener('visibilitychange', on_visibility);
      },
      get running() { return running; }
    };
  }

  /* ------------------------------------------------------------------ */
  /* Bind helper                                                         */
  /* ------------------------------------------------------------------ */

  function bind(input, output, options = {}) {
    const field = select(input);
    if (!field) return null;
    const target = typeof output === 'function' ? null : select(output);
    const format = typeof options.format === 'function' ? options.format : value => String(value);
    const update = () => {
      const value = field.type === 'checkbox' ? field.checked : field.value;
      const text = format(value, field);
      if (target) target.textContent = text;
      if (typeof output === 'function') output(value, field);
      if (typeof options.onInput === 'function') options.onInput(value, field);
    };
    const event = options.event || (field.tagName === 'SELECT' || field.type === 'checkbox' || field.type === 'radio' ? 'change' : 'input');
    field.addEventListener(event, update);
    update();
    return {
      element: field,
      output: target,
      update,
      destroy() { field.removeEventListener(event, update); }
    };
  }

  /* ------------------------------------------------------------------ */
  /* Declarative components                                              */
  /* ------------------------------------------------------------------ */

  function setup_tabs(container) {
    if (container.dataset.plReady) return;
    container.dataset.plReady = '1';
    const tabs = [...container.querySelectorAll('[data-tab]')];
    const panels = [...container.querySelectorAll('[data-panel]')];
    if (tabs.length < 2 || !panels.length) return;
    container.classList.add('pl-tabs');
    const list = container.querySelector('.pl-tablist') || tabs[0].parentElement;
    list.classList.add('pl-tablist');
    list.setAttribute('role', 'tablist');
    const activate = key => {
      for (const tab of tabs) {
        const active = tab.dataset.tab === key;
        tab.setAttribute('role', 'tab');
        tab.setAttribute('aria-selected', String(active));
        tab.tabIndex = active ? 0 : -1;
        tab.classList.toggle('active', active);
      }
      for (const panel of panels) {
        const active = panel.dataset.panel === key;
        panel.setAttribute('role', 'tabpanel');
        panel.hidden = !active;
        panel.classList.toggle('active', active);
      }
    };
    const initial = (tabs.find(tab => tab.classList.contains('active') || tab.getAttribute('aria-selected') === 'true') || tabs[0]).dataset.tab;
    tabs.forEach((tab, index) => {
      if (!tab.getAttribute('type')) tab.type = 'button';
      tab.addEventListener('click', () => activate(tab.dataset.tab));
      tab.addEventListener('keydown', event => {
        const keys = ['ArrowRight', 'ArrowDown', 'ArrowLeft', 'ArrowUp', 'Home', 'End'];
        if (!keys.includes(event.key)) return;
        event.preventDefault();
        let next = index;
        if (event.key === 'ArrowRight' || event.key === 'ArrowDown') next = (index + 1) % tabs.length;
        if (event.key === 'ArrowLeft' || event.key === 'ArrowUp') next = (index - 1 + tabs.length) % tabs.length;
        if (event.key === 'Home') next = 0;
        if (event.key === 'End') next = tabs.length - 1;
        activate(tabs[next].dataset.tab);
        tabs[next].focus();
      });
    });
    activate(initial);
  }

  function setup_stepper(container) {
    if (container.dataset.plReady) return;
    container.dataset.plReady = '1';
    const steps = [...container.children].filter(child => child.hasAttribute('data-step'));
    if (steps.length < 2) return;
    container.classList.add('pl-stepper');
    const head = doc.createElement('div');
    head.className = 'pl-stepper-head';
    const count = doc.createElement('span');
    count.className = 'pl-stepper-count';
    const dots = doc.createElement('div');
    dots.className = 'pl-stepper-dots';
    dots.setAttribute('aria-hidden', 'true');
    const dot_nodes = steps.map(() => {
      const dot = doc.createElement('span');
      dot.className = 'pl-step-dot';
      dots.append(dot);
      return dot;
    });
    head.append(count, dots);
    const nav = doc.createElement('div');
    nav.className = 'pl-stepper-nav';
    const prev = button('Previous', 'pl-btn');
    const next = button('Next step', 'pl-btn primary');
    nav.append(prev, next);
    container.prepend(head);
    container.append(nav);
    steps.forEach(step => step.classList.add('pl-step'));
    let index = 0;
    const render = announce => {
      count.textContent = `Step ${index + 1} of ${steps.length}`;
      steps.forEach((step, step_index) => {
        const active = step_index === index;
        step.hidden = !active;
        step.classList.toggle('active', active);
        step.setAttribute('aria-hidden', String(!active));
        dot_nodes[step_index].classList.toggle('active', active);
        dot_nodes[step_index].classList.toggle('done', step_index < index);
      });
      prev.disabled = index === 0;
      next.textContent = index === steps.length - 1 ? 'Restart' : 'Next step';
      if (announce) container.dispatchEvent(new CustomEvent('pl:step', { detail: { index, total: steps.length }, bubbles: true }));
    };
    prev.addEventListener('click', () => { if (index > 0) { index--; render(true); } });
    next.addEventListener('click', () => {
      index = index < steps.length - 1 ? index + 1 : 0;
      render(true);
    });
    render(false);
  }

  function setup_choice(container) {
    if (container.dataset.plReady) return;
    container.dataset.plReady = '1';
    const options = [...container.querySelectorAll('[data-option]')];
    if (options.length < 2) return;
    container.classList.add('pl-choice');
    const feedback = container.querySelector('.pl-choice-feedback') || doc.createElement('p');
    if (!feedback.parentElement) container.append(feedback);
    feedback.classList.add('pl-choice-feedback');
    feedback.setAttribute('role', 'status');
    feedback.setAttribute('aria-live', 'polite');
    const reset = button('Try again', 'pl-btn pl-choice-reset');
    reset.hidden = true;
    container.append(reset);
    const explanation = container.dataset.explain || '';
    let solved = false;
    options.forEach((option, index) => {
      if (!option.getAttribute('type')) option.type = 'button';
      option.classList.add('pl-choice-option');
      option.dataset.correct = option.hasAttribute('data-correct') && option.getAttribute('data-correct') !== 'false' ? 'true' : 'false';
      option.setAttribute('aria-pressed', 'false');
      option.addEventListener('click', () => {
        if (solved || option.disabled) return;
        const correct = option.dataset.correct === 'true';
        option.setAttribute('aria-pressed', 'true');
        if (correct) {
          solved = true;
          option.classList.add('is-correct');
          for (const other of options) {
            other.disabled = true;
            if (other.dataset.correct === 'true') other.classList.add('is-correct');
          }
          feedback.textContent = ['Correct.', explanation].filter(Boolean).join(' ');
          feedback.className = 'pl-choice-feedback is-correct';
          reset.hidden = false;
        } else {
          option.classList.add('is-wrong');
          option.disabled = true;
          feedback.textContent = option.dataset.feedback || 'Not quite. Try another option.';
          feedback.className = 'pl-choice-feedback is-wrong';
        }
        container.dispatchEvent(new CustomEvent('pl:choice', { detail: { correct, index }, bubbles: true }));
      });
    });
    reset.addEventListener('click', () => {
      solved = false;
      for (const option of options) {
        option.disabled = false;
        option.classList.remove('is-correct', 'is-wrong');
        option.setAttribute('aria-pressed', 'false');
      }
      feedback.textContent = '';
      feedback.className = 'pl-choice-feedback';
      reset.hidden = true;
    });
  }

  function setup_reveal(container) {
    if (container.dataset.plReady) return;
    container.dataset.plReady = '1';
    const answer = container.querySelector('[data-answer]');
    if (!answer) return;
    container.classList.add('pl-reveal');
    answer.classList.add('pl-reveal-answer');
    answer.hidden = true;
    const toggle = button('Show answer', 'pl-btn pl-reveal-btn');
    toggle.setAttribute('aria-expanded', 'false');
    container.append(toggle);
    toggle.addEventListener('click', () => {
      const open = answer.hidden;
      answer.hidden = !open;
      toggle.setAttribute('aria-expanded', String(open));
      toggle.textContent = open ? 'Hide answer' : 'Show answer';
      container.classList.toggle('is-open', open);
    });
  }

  function setup_hotspots(container) {
    if (container.dataset.plReady) return;
    container.dataset.plReady = '1';
    const spots = [...container.querySelectorAll('[data-hotspot]')];
    if (!spots.length) return;
    container.classList.add('pl-hotspots');
    const place_tip = spot => {
      const tip = spot.querySelector('.pl-hotspot-tip');
      if (!tip) return;
      tip.style.setProperty('--pl-tip-shift', '0px');
      spot.classList.remove('tip-below');
      const box = container.getBoundingClientRect();
      const rect = tip.getBoundingClientRect();
      let shift = 0;
      if (rect.left < box.left + 6) shift = box.left + 6 - rect.left;
      else if (rect.right > box.right - 6) shift = box.right - 6 - rect.right;
      tip.style.setProperty('--pl-tip-shift', Math.round(shift) + 'px');
      if (rect.top < box.top + 6) spot.classList.add('tip-below');
    };
    spots.forEach((spot, index) => {
      if (!spot.getAttribute('type')) spot.type = 'button';
      spot.classList.add('pl-hotspot');
      spot.setAttribute('aria-expanded', 'false');
      if (!spot.getAttribute('aria-label')) {
        const tip = spot.querySelector('.pl-hotspot-tip');
        spot.setAttribute('aria-label', tip ? tip.textContent.trim() : `Hotspot ${index + 1}`);
      }
      const open_spot = () => {
        for (const other of spots) {
          other.classList.remove('is-open');
          other.setAttribute('aria-expanded', 'false');
        }
        spot.classList.add('is-open');
        spot.setAttribute('aria-expanded', 'true');
        place_tip(spot);
      };
      spot.addEventListener('click', () => {
        const open = !spot.classList.contains('is-open');
        if (open) open_spot();
        else { spot.classList.remove('is-open'); spot.setAttribute('aria-expanded', 'false'); }
      });
      spot.addEventListener('focus', () => { if (spot.matches(':focus-visible')) place_tip(spot); });
    });
    window.addEventListener('resize', () => {
      const open = container.querySelector('.pl-hotspot.is-open');
      if (open) place_tip(open);
    });
  }

  function setup_accordion(container) {
    if (container.dataset.plReady) return;
    container.dataset.plReady = '1';
    const items = [...container.querySelectorAll('details')];
    items.forEach(item => item.addEventListener('toggle', () => {
      if (!item.open) return;
      for (const other of items) if (other !== item) other.open = false;
    }));
  }

  const mount_hooks = [];
  function mount(root = doc) {
    if (!root || typeof root.querySelectorAll !== 'function') return;
    root.querySelectorAll('[data-pl="tabs"]').forEach(setup_tabs);
    root.querySelectorAll('[data-pl="stepper"]').forEach(setup_stepper);
    root.querySelectorAll('[data-pl="choice"]').forEach(setup_choice);
    root.querySelectorAll('[data-pl="reveal"]').forEach(setup_reveal);
    root.querySelectorAll('[data-pl="hotspots"]').forEach(setup_hotspots);
    root.querySelectorAll('[data-pl="accordion"][data-single]').forEach(setup_accordion);
    for (const hook of mount_hooks) {
      try { hook(root); } catch (error) { console.error('PL mount hook failed', error); }
    }
  }

  window.PL = {
    version: '1.1',
    plot, bars, three, ticker, bind, mount,
    clamp, lerp, format: format_number,
    palette: PALETTE,
    on_mount(fn) {
      if (typeof fn === 'function') mount_hooks.push(fn);
    }
  };

  if (doc.readyState === 'loading') doc.addEventListener('DOMContentLoaded', () => mount());
  else setTimeout(() => mount(), 0);
})();
