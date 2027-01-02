'use client';

import { useEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react';
import { Icon } from '../../_components/Icon';

export type NotesStyle = { id: string; name: string; category: string; description: string };
type Catalog = { styles: NotesStyle[]; defaultStyle: string };
let catalogRequest: Promise<Catalog> | undefined;

function styleText(value: unknown, limit: number) {
  return typeof value === 'string' ? value.replace(/\s+/g, ' ').trim().slice(0, limit) : '';
}

function loadCatalog() {
  catalogRequest ??= fetch('/smartnotes/styles', { cache: 'no-store' }).then(async response => {
    if (!response.ok) throw new Error('styles failed');
    const data = await response.json();
    if (!data || data.ok === false || !Array.isArray(data.styles)) throw new Error('invalid styles');
    const seen = new Set<string>(), styles: NotesStyle[] = [];
    for (const item of data.styles.slice(0, 500)) {
      if (!item || typeof item !== 'object') continue;
      const id = typeof item.id === 'string' ? item.id.trim() : '';
      const name = styleText(item.name, 80);
      if (!/^[a-z0-9][a-z0-9._-]{0,79}$/i.test(id) || seen.has(id) || !name) continue;
      seen.add(id);
      styles.push({
        id, name, category: styleText(item.category, 48) || 'Other',
        description: styleText(item.description, 280) || 'A distinct PageLM layout for headings, callouts, tables and worked examples.',
      });
    }
    if (!styles.length) throw new Error('empty styles');
    const preferred = typeof data.defaultStyle === 'string' ? data.defaultStyle.trim() : '';
    return { styles, defaultStyle: seen.has(preferred) ? preferred : styles[0].id };
  }).catch(error => {
    catalogRequest = undefined;
    throw error;
  });
  return catalogRequest;
}

function Pages({ id }: { id: string }) {
  const [missing, setMissing] = useState(false);
  return (
    <span className="notes-style-pages" aria-hidden="true">
      {['cover', 'inside'].map(part => (
        <span className={`notes-style-page is-${part}${missing ? ' is-missing' : ''}`} key={part}>
          {!missing && <img src={`/assets/notes/style-previews/${encodeURIComponent(id)}.webp`} width={720} height={466} alt="" loading="lazy" decoding="async" onError={() => setMissing(true)} />}
        </span>
      ))}
    </span>
  );
}

type PickerState = { open: boolean; query: string; category: string; all: boolean };
let pickerState: PickerState = { open: false, query: '', category: 'all', all: false };

export function useNotesCatalog(ready: boolean, selectedId: string) {
  const [catalog, setCatalog] = useState<Catalog>();
  const [error, setError] = useState(false);
  const [retry, setRetry] = useState(0);
  useEffect(() => {
    if (!ready) return;
    let active = true;
    void loadCatalog().then(data => {
      if (active) setCatalog(data);
    }).catch(() => {
      if (active) setError(true);
    });
    return () => { active = false; };
  }, [ready, retry]);
  const selected = catalog?.styles.find(style => style.id === selectedId) ?? catalog?.styles.find(style => style.id === catalog.defaultStyle);
  return { catalog, selected, error, retry: () => { setError(false); setRetry(value => value + 1); } };
}

export default function NotesStylePicker({
  model, disabled, onSelect,
}: {
  model: ReturnType<typeof useNotesCatalog>;
  disabled: boolean;
  onSelect: (id: string) => void;
}) {
  const { catalog, selected, error, retry } = model;
  const [{ open, query, category, all }, setPicker] = useState(pickerState);
  const search = useRef<HTMLInputElement>(null);
  const list = useRef<HTMLDivElement>(null);
  const focusSearch = useRef(false);
  function update(patch: Partial<PickerState>) {
    pickerState = { ...pickerState, ...patch };
    setPicker(pickerState);
  }
  useEffect(() => {
    if (open && catalog && focusSearch.current) {
      focusSearch.current = false;
      search.current?.focus();
    }
  }, [open, catalog]);

  const groups = useMemo(() => {
    const grouped = new Map<string, NotesStyle[]>();
    for (const style of catalog?.styles ?? []) {
      const existing = grouped.get(style.category);
      if (existing) existing.push(style);
      else grouped.set(style.category, [style]);
    }
    return [...grouped.entries()].sort(([a], [b]) => a.localeCompare(b));
  }, [catalog]);
  const active = groups.some(([name]) => name === category) ? category : 'all';
  const filter = query.trim().toLowerCase();
  const lead = catalog?.styles.find(item => item.id === catalog.defaultStyle)?.category;
  const rank = (name: string) => name === lead ? 0 : ['Light', 'Dark'].includes(name) ? 1 : 2;
  const visibleGroups = groups
    .filter(([name]) => active === 'all' || name === active)
    .map(([name, styles]) => [name, styles.filter(item => !filter || `${item.name} ${item.category} ${item.description} ${item.id}`.toLowerCase().includes(filter))] as const)
    .filter(([, items]) => items.length > 0)
    .sort(([a], [b]) => rank(a) - rank(b));
  const shown = visibleGroups.reduce((count, [, items]) => count + items.length, 0);
  const total = catalog?.styles.length ?? 0;
  const unfiltered = !filter && active === 'all';
  const preventSubmit = (event: KeyboardEvent<HTMLInputElement | HTMLSelectElement>) => {
    if (event.key === 'Enter') event.preventDefault();
  };

  return (
    <>
      <section className="sn-panel sn-preview-panel" aria-labelledby="notesLayoutHeading">
        <h2 id="notesLayoutHeading">PDF layout</h2>
        <div className="notes-style-preview" aria-label="Selected style preview">
          <div className="notes-style-preview-copy">
            <div className="notes-style-preview-top">
              <strong>{selected?.name || 'Standard PageLM layout'}</strong>
              {selected && <span className="notes-style-badge">{selected.category}</span>}
            </div>
            <p>{selected?.description || 'You can generate a PDF with the standard layout.'}</p>
          </div>
          {selected && <Pages key={selected.id} id={selected.id} />}
        </div>
        <div className="sn-preview-foot">
          <button className="action secondary" type="button" aria-controls="notesCatalog" aria-expanded={open} onClick={() => { focusSearch.current = !open; update({ open: !open }); }}>
            {open ? 'Hide styles' : 'Browse styles'}
          </button>
          <small>Sample pages from the selected layout.</small>
        </div>
      </section>
      <div className="sn-catalog" id="notesCatalog" hidden={!open}>
        {error ? (
          <div className="notes-style-state is-error" role="status">
            <Icon name="info" size={17} />
            <span>Could not load PDF component styles. You can still generate with the default layout.</span>
            <button type="button" className="action secondary" onClick={retry} disabled={disabled}>Retry</button>
          </div>
        ) : !catalog ? (
          <div className="notes-style-state" role="status">Loading PDF component styles…</div>
        ) : (
          <fieldset className="notes-style-picker" disabled={disabled}>
            <legend className="notes-style-legend">PDF component style</legend>
            <div className="notes-style-controls">
              <label className="sn-field">
                Search styles
                <input ref={search} type="search" name="notes_style_search" value={query} maxLength={80} placeholder="Try “table”, “editorial” or “dark”" autoComplete="off" spellCheck={false}
                  onChange={event => update({ query: event.target.value })} onKeyDown={preventSubmit} />
              </label>
              <label className="sn-field">
                Category
                <select name="notes_style_category" value={active} onChange={event => update({ category: event.target.value })} onKeyDown={preventSubmit}>
                  <option value="all">All categories ({total})</option>
                  {groups.map(([name, items]) => <option key={name} value={name}>{name} ({items.length})</option>)}
                </select>
              </label>
            </div>
            <div className="notes-style-meta">
              <span aria-live="polite">{shown === total ? `${total} ${total === 1 ? 'style' : 'styles'}` : `${shown} of ${total} styles shown`}</span>
              <span>{total} styles · {groups.length} families</span>
            </div>
            <div ref={list} id="notesStyleList" className={`notes-style-list${unfiltered && !all ? ' is-short' : ''}`}>
              {visibleGroups.map(([name, items]) => (
                <section className="notes-style-group" key={name}>
                  <h3 className="notes-style-group-title">{name}</h3>
                  <div className="notes-style-grid">
                    {items.map(item => (
                      <label className="notes-style-option" key={item.id}>
                        <input className="sr-only" type="radio" name="pdf_style" value={item.id} checked={selected?.id === item.id} onChange={() => onSelect(item.id)} />
                        <span className="notes-style-card">
                          <Pages id={item.id} />
                          <span className="notes-style-card-top"><b>{item.name}</b><Icon name="check" size={14} /></span>
                          <span className="notes-style-desc">{item.description}</span>
                        </span>
                      </label>
                    ))}
                  </div>
                </section>
              ))}
            </div>
            {unfiltered && <button type="button" className="action secondary" aria-controls="notesStyleList" aria-expanded={all} onClick={() => { update({ all: !all }); if (all) list.current?.scrollIntoView({ block: 'nearest' }); }}>
              {all ? 'Show fewer styles' : `Show all ${total} styles`}
            </button>}
            {shown === 0 && <p>No styles match these filters. <button type="button" className="notes-style-clear" onClick={() => { update({ query: '', category: 'all' }); search.current?.focus(); }}>Clear filters</button></p>}
          </fieldset>
        )}
      </div>
    </>
  );
}
