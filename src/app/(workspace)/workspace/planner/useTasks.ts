'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { readQuota, type StorageQuota, type Task } from './task-data';
import { usePlannerUpdates } from './PlannerReminders';

type TaskMutation = { url: string; method: string; body?: object | FormData };

const loadError = 'Could not load tasks and sources.';
const updateError = 'Could not update tasks or sources.';

async function mutationError(response: Response, { url, method }: TaskMutation) {
  if (response.status !== 409) return updateError;
  const data = await response.json().catch(() => ({}));
  if (data.error === 'source storage full') return 'Source storage is full. Remove a source and try again.';
  if (data.error === 'slot has an active session') return 'Stop the active study session before skipping this slot.';
  if (data.error === 'slot is completed') return 'Completed slots cannot be skipped.';
  if (url === '/tasks' && method === 'POST') return 'The planner holds up to 1,000 tasks. Remove one to add another.';
  if (url.endsWith('/files') && method === 'POST') return 'This task cannot hold any more files.';
  return 'This task changed. Reload and try again.';
}

export function useTasks(ready: boolean) {
  const { revision } = usePlannerUpdates();
  const [data, setData] = useState<{ tasks: Task[]; quota: StorageQuota | null } | null>(null);
  const [loadFailure, setLoadFailure] = useState('');
  const [mutationFailure, setMutationFailure] = useState('');
  const [busy, setBusy] = useState(false);
  const lifetime = useRef<AbortController | null>(null);
  const read = useRef<AbortController | null>(null);
  const write = useRef(false);

  const reload = useCallback(async () => {
    if (!lifetime.current || lifetime.current.signal.aborted) return;
    read.current?.abort();
    const controller = new AbortController();
    read.current = controller;
    try {
      const response = await fetch('/tasks', { cache: 'no-store', signal: controller.signal });
      if (!response.ok) throw new Error(loadError);
      const result = await response.json();
      if (!Array.isArray(result.tasks)) throw new Error(loadError);
      if (controller.signal.aborted) return;
      setData({ tasks: result.tasks, quota: readQuota(result.storage) });
      setLoadFailure('');
    } catch {
      if (!controller.signal.aborted) setLoadFailure(loadError);
    }
  }, []);

  useEffect(() => {
    if (!ready) return;
    const controller = new AbortController();
    lifetime.current = controller;
    return () => {
      controller.abort();
      read.current?.abort();
      write.current = false;
    };
  }, [ready]);

  useEffect(() => {
    if (ready) void reload();
  }, [ready, reload, revision]);

  const mutate = async (operations: TaskMutation | TaskMutation[]) => {
    const signal = lifetime.current?.signal;
    if (!ready || !signal || signal.aborted || write.current) return updateError;
    write.current = true;
    setBusy(true);
    setMutationFailure('');
    let changed = false, failure = '';
    try {
      for (const operation of Array.isArray(operations) ? operations : [operations]) {
        const { url, method, body } = operation;
        const request: RequestInit = { method, signal };
        if (body instanceof FormData) request.body = body;
        else if (body) {
          request.headers = { 'content-type': 'application/json' };
          request.body = JSON.stringify(body);
        }
        const response = await fetch(url, request);
        if (!response.ok) { failure = await mutationError(response, operation); break; }
        changed = true;
      }
    } catch { failure = updateError; }
    finally {
      if (!signal.aborted) {
        if (changed) await reload();
        if (!signal.aborted) {
          setMutationFailure(failure);
          write.current = false;
          setBusy(false);
        }
      }
    }
    return signal.aborted ? updateError : failure;
  };

  return {
    tasks: ready ? data?.tasks ?? [] : [],
    quota: ready ? data?.quota ?? null : null,
    busy: !ready || busy || (!data && !loadFailure),
    loading: !data && !loadFailure,
    error: mutationFailure || loadFailure,
    mutate,
    reload
  };
}
