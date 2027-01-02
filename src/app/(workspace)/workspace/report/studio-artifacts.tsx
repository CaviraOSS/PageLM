'use client';

import type { SourceScope } from '../../_components/useSourceScope';
import { useSearchParams } from 'next/navigation';
import { useEffect, useEffectEvent, useState, useSyncExternalStore, type ReactNode } from 'react';

export type ToolNavigation = {
  ready: boolean;
  navigate: (destination: string) => void;
};

export type StudioWorkspace = ToolNavigation & { toast: (message: string) => void };

export function useTopicPrefill(setTopic: (value: string) => void) {
  const topic = useSearchParams().get('topic')?.trim().slice(0, 4000);
  const prefill = useEffectEvent(setTopic);
  useEffect(() => {
    if (topic) prefill(topic);
  }, [topic]);
}

export function createToolState<T extends object>(initial: T) {
  let snapshot = initial;
  const listeners = new Set<() => void>();
  const get = () => snapshot;
  const subscribe = (listener: () => void) => {
    listeners.add(listener);
    return () => { listeners.delete(listener); };
  };
  return {
    get,
    update(patch: Partial<T>) {
      snapshot = { ...snapshot, ...patch };
      for (const listener of listeners) listener();
    },
    useSnapshot: () => useSyncExternalStore(subscribe, get, () => initial),
  };
}

export class ToolRequestError extends Error {
  constructor(message: string, readonly status: number) {
    super(message);
  }
}

export function jsonRequest(body: object, method = 'POST'): RequestInit {
  return { method, headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) };
}

export async function toolRequest<T>(path: string, fallback: string, options?: RequestInit): Promise<T> {
  const response = await fetch(path, { cache: 'no-store', ...options });
  if (!response.ok) throw new ToolRequestError(fallback, response.status);
  if (response.status === 204) return undefined as T;
  return response.json() as Promise<T>;
}

export function studioDate(value: number) {
  const date = new Date(value);
  return Number.isFinite(date.getTime()) ? date.toLocaleDateString([], { month: 'short', day: 'numeric', year: 'numeric' }) : '';
}

export function exportStudioText(topic: string, suffix: string, text: string) {
  const slug = topic.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60) || 'study';
  const url = URL.createObjectURL(new Blob([text], { type: 'text/plain;charset=utf-8' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = `${slug}-${suffix}`;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

type Summary = { id: string; topic: string; title: string; created: number };
type Operation = { type: 'generate' } | { type: 'open' | 'delete'; id: string };
type Asset<T> = { id: string; topic: string; choice: string; content: T };
type ArtifactState<T, Choice extends string> = {
  topic: string;
  choice: Choice;
  current: Asset<T> | null;
  operation: Operation | null;
  error: string;
  revision: number;
};

type ArtifactConfig<T, Choice extends string> = {
  path: '/report' | '/video';
  field: 'report' | 'video';
  choiceField: 'kind' | 'style';
  label: string;
  busyLabel: string;
  defaultChoice: Choice;
  read: (value: unknown) => T | null;
};

export function createStudioArtifacts<T, Choice extends string, Row extends Summary>(config: ArtifactConfig<T, Choice>) {
  const { path, field, choiceField, label, busyLabel, defaultChoice, read } = config;
  const title = label[0].toUpperCase() + label.slice(1);
  const store = createToolState<ArtifactState<T, Choice>>({
    topic: '', choice: defaultChoice, current: null, operation: null, error: '', revision: 0,
  });
  const finish = () => store.update({ operation: null });
  const refresh = () => store.update({ revision: store.get().revision + 1 });

  function readAsset(payload: Record<string, unknown>, topic: string, choice: string, defaultId = ''): Asset<T> {
    const content = read(payload[field]);
    if (!content) throw new Error(`Could not read the ${label}.`);
    return { id: typeof payload.id === 'string' ? payload.id : defaultId, topic, choice, content };
  }

  return function useStudioArtifacts({ ready, toast }: StudioWorkspace) {
    const state = store.useSnapshot();
    const [rows, setRows] = useState<Row[]>([]);
    const [loading, setLoading] = useState(true);
    const [listError, setListError] = useState('');

    useEffect(() => {
      if (!ready) return;
      const controller = new AbortController();
      setLoading(true);
      setListError('');
      const fallback = `Could not load saved ${label}s.`;
      void toolRequest<Record<string, unknown>>(path, fallback, { signal: controller.signal }).then(payload => {
        const list = payload[`${field}s`];
        if (!Array.isArray(list)) throw new Error(fallback);
        if (!controller.signal.aborted) {
          setRows(list.filter((row): row is Row => row && typeof row.id === 'string' && typeof row.title === 'string'));
        }
      }).catch(() => {
        if (!controller.signal.aborted) setListError(fallback);
      }).finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
      return () => controller.abort();
    }, [ready, state.revision]);

    async function generate(scope?: SourceScope) {
      const { topic: draft, choice, operation } = store.get();
      const topic = draft.trim();
      if (!ready || operation || !topic) return;
      const fallback = `Could not generate the ${label}. Check your model settings.`;
      store.update({ operation: { type: 'generate' }, error: '' });
      try {
        const payload = await toolRequest<Record<string, unknown>>(path, fallback, jsonRequest({ topic, [choiceField]: choice, scope }));
        const current = readAsset(payload, topic, choice);
        store.update({ current, ...(store.get().topic === draft ? { topic: '' } : {}) });
        toast(`${title} ready.`);
        refresh();
      } catch (error) {
        store.update({ error: error instanceof ToolRequestError && error.status === 429
          ? `${busyLabel} generation is busy. Try again shortly.`
          : error instanceof Error && error.message === `Could not read the ${label}.` ? error.message : fallback });
      } finally {
        finish();
      }
    }

    async function open(id: string) {
      if (!ready || store.get().operation) return;
      store.update({ operation: { type: 'open', id } });
      const fallback = `Could not open that ${label}.`;
      try {
        const payload = await toolRequest<Record<string, unknown>>(`${path}/${encodeURIComponent(id)}`, fallback);
        store.update({
          current: readAsset(payload, typeof payload.topic === 'string' ? payload.topic : '',
            typeof payload[choiceField] === 'string' ? payload[choiceField] : defaultChoice, id),
          error: '', ...(field === 'report' ? { topic: '' } : {}),
        });
      } catch {
        toast(fallback);
      } finally {
        finish();
      }
    }

    async function remove(id: string) {
      if (!ready || store.get().operation || !window.confirm(`Delete this ${label}?`)) return;
      store.update({ operation: { type: 'delete', id } });
      const fallback = `Could not delete the ${label}.`;
      try {
        await toolRequest(`${path}/${encodeURIComponent(id)}`, fallback, { method: 'DELETE' });
        if (store.get().current?.id === id) store.update({ current: null });
        setRows(list => list.filter(row => row.id !== id));
        toast(`${title} deleted.`);
      } catch {
        toast(fallback);
      } finally {
        finish();
        refresh();
      }
    }

    return {
      ...state, rows, loading, listError, refresh, generate, open, remove,
      setTopic: (topic: string) => store.update({ topic }),
      setChoice: (choice: Choice) => store.update({ choice }),
    };
  };
}

export function SavedArtifacts<Row extends Summary>({
  heading, label, rows, loading, error, active, operation, describe, open, remove, refresh,
}: {
  heading: string;
  label: string;
  rows: Row[];
  loading: boolean;
  error: string;
  active?: string;
  operation: Operation | null;
  describe: (row: Row) => ReactNode;
  open: (id: string) => Promise<void>;
  remove: (id: string) => Promise<void>;
  refresh: () => void;
}) {
  return (
    <section className="studio-saved">
      <div className="studio-saved-head">
        <h2>{heading}</h2>
        {loading && <span role="status">Loading…</span>}
      </div>
      {error && <><p role="alert">{error}</p><button className="action secondary" type="button" onClick={refresh}>Try again</button></>}
      {rows.map(row => (
        <div key={row.id} className={`studio-saved-row${row.id === active ? ' selected' : ''}`}>
          <span className="studio-saved-copy"><strong>{row.title}</strong><small>{describe(row)}</small></span>
          <span className="studio-saved-actions">
            <button className="action secondary" type="button" disabled={!!operation} onClick={() => void open(row.id)}>
              {operation?.type === 'open' && operation.id === row.id ? 'Opening…' : 'Open'}
            </button>
            <button className="action secondary danger" type="button" disabled={!!operation} onClick={() => void remove(row.id)}>
              {operation?.type === 'delete' && operation.id === row.id ? 'Deleting…' : 'Delete'}
            </button>
          </span>
        </div>
      ))}
      {!rows.length && !loading && !error && <p className="learning-empty">{label} you generate are saved to your account and appear here.</p>}
    </section>
  );
}
