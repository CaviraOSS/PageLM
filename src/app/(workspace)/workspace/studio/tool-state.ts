'use client';

import { useEffect, useSyncExternalStore } from 'react';
import { useSearchParams } from 'next/navigation';

export function createToolState<T extends object>(initial: T) {
  let snapshot = initial;
  const listeners = new Set<() => void>();
  const read = () => snapshot;
  const subscribe = (listener: () => void) => {
    listeners.add(listener);
    return () => { listeners.delete(listener); };
  };
  return {
    read,
    update(patch: Partial<T>) {
      snapshot = { ...snapshot, ...patch };
      listeners.forEach(listener => listener());
    },
    useSnapshot: () => useSyncExternalStore(subscribe, read, () => initial),
  };
}

export function useTopicPrefill(applyTopic: (topic: string) => void) {
  const topic = useSearchParams().get('topic')?.trim().slice(0, 4000);
  useEffect(() => {
    if (topic) applyTopic(topic);
  }, [topic, applyTopic]);
  return topic;
}

export const toolIdPattern = /^[a-f0-9-]{36}$/i;

export function toolSocketUrl(path: string, idKey: string, job: Record<string, unknown>) {
  const id = job[idKey];
  if (typeof id !== 'string' || !toolIdPattern.test(id) || typeof job.stream !== 'string') return null;
  try {
    const url = new URL(job.stream, location.href);
    if (url.origin !== location.origin || url.pathname !== path || url.searchParams.get(idKey) !== id) return null;
    url.protocol = url.protocol === 'https:' ? 'wss:' : 'ws:';
    return url;
  } catch { return null; }
}

export function downloadToolText(name: string, text: string, toast: (message: string) => void) {
  if (typeof Blob !== 'function' || typeof URL.createObjectURL !== 'function') {
    toast('Downloads are unavailable in this browser.');
    return;
  }
  const url = URL.createObjectURL(new Blob([text], { type: 'text/plain;charset=utf-8' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function toolFilename(title: string, fallback: string) {
  return title.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60) || fallback;
}
