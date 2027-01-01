'use client';

import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import {
  ArrowRight, BookOpen, Clock3, CornerDownLeft, FileText, Focus, Moon, Plus, Search, Settings2, Sparkles,
} from 'lucide-react';
import { useWorkspace } from '../_components/WorkspaceProvider';
import { routeLabels } from '../_components/WorkspaceOverlays';
import { workspaceRoutes } from '../_components/routes';
import { plates } from './art';
import './command.css';

type Entry = {
  id: string;
  label: string;
  group: string;
  hint?: string;
  run: () => void;
  icon?: 'page' | 'session' | 'notebook' | 'action';
};

export default function CommandMenu({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { navigate, notebooks, chat, openDialog, setFocus, setPreferences, prefs } = useWorkspace();
  const summaries = useSyncExternalStore(chat.subscribe, chat.getSummaries, chat.getServerSummaries);
  const [query, setQuery] = useState('');
  const [cursor, setCursor] = useState(0);
  const input = useRef<HTMLInputElement>(null);
  const list = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) { setQuery(''); setCursor(0); return; }
    requestAnimationFrame(() => input.current?.focus());
  }, [open]);

  const entries = useMemo<Entry[]>(() => {
    const pages = Object.keys(workspaceRoutes)
      .filter(route => !['learn', 'history', 'notebooks', 'library', 'practice'].includes(route))
      .map(route => ({
        id: `page-${route}`,
        label: routeLabels[route as keyof typeof routeLabels] ?? route,
        group: 'Pages',
        hint: 'Studio tool',
        icon: 'page' as const,
        run: () => navigate(route),
      }));
    const core = [
      { id: 'page-learn', label: 'Home', group: 'Pages', hint: 'Start a conversation', icon: 'page' as const, run: () => navigate('learn') },
      { id: 'page-practice', label: 'Studio', group: 'Pages', hint: 'All study tools', icon: 'page' as const, run: () => navigate('practice') },
      { id: 'page-history', label: 'Sessions', group: 'Pages', hint: 'Every conversation', icon: 'session' as const, run: () => navigate('history') },
      { id: 'page-notebooks', label: 'Notebooks', group: 'Pages', hint: 'Your collections', icon: 'notebook' as const, run: () => navigate('notebooks') },
      { id: 'page-library', label: 'Sources', group: 'Pages', hint: 'Uploaded documents', icon: 'notebook' as const, run: () => navigate('library') },
    ];
    const actions: Entry[] = [
      { id: 'action-new', label: 'New chat', group: 'Actions', hint: 'Start fresh', icon: 'action', run: () => { chat.startDraft(); navigate('learn'); requestAnimationFrame(() => document.getElementById('prompt')?.focus()); } },
      { id: 'action-settings', label: 'Settings & appearance', group: 'Actions', hint: 'Artwork, ink, motion', icon: 'action', run: () => openDialog('appearance') },
      { id: 'action-focus', label: 'Toggle focus mode', group: 'Actions', hint: 'Hide the shell', icon: 'action', run: () => setFocus(true) },
      { id: 'action-plate', label: 'Change the plate', group: 'Actions', hint: 'Next engraved artwork', icon: 'action', run: () => {
        const index = plates.findIndex(plate => plate.id === prefs.art);
        setPreferences({ art: plates[(index + 1 + plates.length) % plates.length].id });
      } },
    ];
    const sessionEntries: Entry[] = summaries.slice(0, 12).map(session => ({
      id: `session-${session.id}`,
      label: session.title || 'Untitled session',
      group: 'Sessions',
      hint: new Date(session.at).toLocaleDateString(undefined, { month: 'short', day: 'numeric' }),
      icon: 'session',
      run: () => navigate(`learn/${encodeURIComponent(session.id)}`),
    }));
    const notebookEntries: Entry[] = notebooks.map(notebook => ({
      id: `notebook-${notebook.id}`,
      label: notebook.title,
      group: 'Notebooks',
      hint: notebook.subject ?? undefined,
      icon: 'notebook',
      run: () => navigate(`notebooks/${encodeURIComponent(notebook.id)}`),
    }));
    return [...actions, ...core, ...sessionEntries, ...notebookEntries, ...pages];
  }, [chat, navigate, notebooks, openDialog, prefs.art, setFocus, setPreferences, summaries]);

  const matches = useMemo(() => {
    const needle = query.trim().toLowerCase();
    if (!needle) return entries.slice(0, 18);
    const terms = needle.split(/\s+/);
    return entries
      .filter(entry => {
        const haystack = `${entry.label} ${entry.hint ?? ''} ${entry.group}`.toLowerCase();
        return terms.every(term => haystack.includes(term));
      })
      .slice(0, 24);
  }, [entries, query]);

  useEffect(() => {
    setCursor(0);
  }, [query, open]);

  useEffect(() => {
    if (!open) return;
    const node = list.current?.querySelector<HTMLElement>('[data-active="true"]');
    node?.scrollIntoView({ block: 'nearest' });
  }, [cursor, open]);

  if (!open) return null;

  const grouped: { group: string; items: Entry[] }[] = [];
  for (const entry of matches) {
    const last = grouped[grouped.length - 1];
    if (last && last.group === entry.group) last.items.push(entry);
    else grouped.push({ group: entry.group, items: [entry] });
  }
  const flat = grouped.flatMap(section => section.items);
  const active = flat[Math.min(cursor, flat.length - 1)];

  const select = (entry: Entry | undefined) => {
    if (!entry) return;
    onClose();
    entry.run();
  };

  return (
    <div className="lm-cmd" role="dialog" aria-modal="true" aria-label="Search PageLM">
      <button type="button" className="lm-cmd__scrim" aria-label="Close search" onClick={onClose} />
      <div
        className="lm-cmd__panel"
        onKeyDown={event => {
          if (event.key === 'Escape') { event.preventDefault(); onClose(); }
          else if (event.key === 'ArrowDown') { event.preventDefault(); setCursor(value => Math.min(flat.length - 1, value + 1)); }
          else if (event.key === 'ArrowUp') { event.preventDefault(); setCursor(value => Math.max(0, value - 1)); }
          else if (event.key === 'Enter') { event.preventDefault(); select(active); }
        }}
      >
        <div className="lm-cmd__field">
          <Search size={16} strokeWidth={1.6} aria-hidden="true" />
          <input
            ref={input}
            value={query}
            onChange={event => setQuery(event.target.value)}
            placeholder="Search sessions, notebooks and tools…"
            aria-label="Search PageLM"
            spellCheck={false}
            autoComplete="off"
          />
          <kbd>esc</kbd>
        </div>
        <div className="lm-cmd__results" ref={list} role="listbox" aria-label="Results">
          {flat.length === 0 && (
            <p className="lm-cmd__empty">Nothing matches “{query}”. Try a tool name or a session title.</p>
          )}
          {grouped.map(section => (
            <div className="lm-cmd__group" key={section.group}>
              <p className="lm-cmd__group-label">{section.group}</p>
              {section.items.map(entry => {
                const index = flat.indexOf(entry);
                const Icon = entry.icon === 'session' ? Clock3 : entry.icon === 'notebook' ? BookOpen : entry.icon === 'action' ? (
                  entry.id === 'action-new' ? Plus : entry.id === 'action-settings' ? Settings2 : entry.id === 'action-focus' ? Focus : Moon
                ) : entry.group === 'Pages' ? (entry.id === 'page-practice' ? Sparkles : FileText) : ArrowRight;
                return (
                  <button
                    key={entry.id}
                    type="button"
                    role="option"
                    aria-selected={index === cursor}
                    data-active={index === cursor}
                    className="lm-cmd__row"
                    onPointerMove={() => setCursor(index)}
                    onClick={() => select(entry)}
                  >
                    <Icon size={15} strokeWidth={1.6} aria-hidden="true" />
                    <span className="lm-cmd__row-label">{entry.label}</span>
                    {entry.hint && <span className="lm-cmd__row-hint">{entry.hint}</span>}
                    {index === cursor && <CornerDownLeft size={13} strokeWidth={1.6} aria-hidden="true" className="lm-cmd__enter" />}
                  </button>
                );
              })}
            </div>
          ))}
        </div>
        <footer className="lm-cmd__foot">
          <span><kbd>↑</kbd><kbd>↓</kbd> move</span>
          <span><kbd>↵</kbd> open</span>
          <span className="lm-cmd__foot-note">PageLM search</span>
        </footer>
      </div>
    </div>
  );
}
