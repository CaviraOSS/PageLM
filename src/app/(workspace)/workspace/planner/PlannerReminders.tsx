'use client';

import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import { subscribePlannerReminders } from './reminder-stream';
import { showBrowserNotification } from './browser-notifications';
import '../../../../../styles/workspace/motion/task-sources.css';

const PlannerUpdates = createContext({ connected: false, revision: 0 });

export function usePlannerUpdates() {
  return useContext(PlannerUpdates);
}

export function PlannerReminders({ ready, children }: { ready: boolean; children: ReactNode }) {
  const [connected, setConnected] = useState(false);
  const [revision, setRevision] = useState(0);
  const [notices, setNotices] = useState({ queue: [] as string[], skipped: 0 });

  useEffect(() => {
    if (!ready) return;
    let refreshTimer: ReturnType<typeof setTimeout> | undefined;
    const stop = subscribePlannerReminders({
      href: window.location.href,
      lifecycle: window,
      open: url => new WebSocket(url),
      schedule: (callback, ms) => {
        const timer = setTimeout(callback, ms);
        return () => clearTimeout(timer);
      },
      status: setConnected,
      refresh: () => {
        if (refreshTimer !== undefined) return;
        refreshTimer = setTimeout(() => {
          refreshTimer = undefined;
          setRevision(value => value + 1);
        }, 200);
      },
      notice: message => setNotices(current => current.queue.length < 1000
        ? { ...current, queue: [...current.queue, message] }
        : { ...current, skipped: current.skipped + 1 })
    });
    return () => {
      stop();
      clearTimeout(refreshTimer);
    };
  }, [ready]);

  const message = notices.queue[0] ?? (notices.skipped ? `${notices.skipped} additional reminders could not be displayed.` : '');
  useEffect(() => {
    if (message) showBrowserNotification('PageLM reminder', message);
  }, [message]);
  return (
    <PlannerUpdates.Provider value={{ connected: ready && connected, revision }}>
      <section className="live-reminder-notice" aria-label="Reminder" hidden={!ready || !message}>
        <p role="status">{message}</p>
        <button type="button" onClick={() => setNotices(current => current.queue.length
          ? { ...current, queue: current.queue.slice(1) }
          : { queue: [], skipped: 0 })}>Dismiss</button>
      </section>
      {children}
    </PlannerUpdates.Provider>
  );
}
