'use client';

import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { jsonRequest, toolRequest } from '../report/studio-artifacts';

const storageKey = 'pagelm-access-focus';
const duration = 25;
type Block = { startedAt: number; endsAt: number; minutes: number };

function storedBlock(): Block | null {
  try {
    const value = JSON.parse(localStorage.getItem(storageKey) || 'null');
    if (!value) return null;
    const startedAt = Number(value.startedAt);
    const endsAt = Number(value.endsAt);
    const minutes = Number(value.minutes);
    return Number.isFinite(startedAt) && Number.isFinite(endsAt) && endsAt > startedAt
      ? { startedAt, endsAt, minutes: Number.isInteger(minutes) && minutes > 0 ? minutes : duration }
      : null;
  } catch {
    return null;
  }
}

type FocusTimerState = { block: Block | null; logged: number; start: () => void; stop: () => void };
const FocusTimerContext = createContext<FocusTimerState | null>(null);
export const useFocusTimer = () => useContext(FocusTimerContext);

export function FocusTimerProvider({ ready, toast, children }: { ready: boolean; toast: (message: string) => void; children: ReactNode }) {
  const [block, setBlock] = useState<Block | null>(null);
  const [logged, setLogged] = useState(0);
  const current = useRef<Block | null>(null);
  const persisted = useRef(false);
  const announce = useRef(toast);
  useEffect(() => { announce.current = toast; }, [toast]);

  useEffect(() => {
    const read = () => {
      current.current = storedBlock();
      persisted.current = !!current.current;
      setBlock(current.current);
    };
    const onStorage = (event: StorageEvent) => { if (event.key === storageKey || event.key === null) read(); };
    read();
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, []);

  function start() {
    if (current.current || !ready) return;
    const startedAt = Date.now();
    current.current = { startedAt, endsAt: startedAt + duration * 60000, minutes: duration };
    try {
      localStorage.setItem(storageKey, JSON.stringify(current.current));
      persisted.current = true;
    } catch {
      persisted.current = false;
    }
    setBlock(current.current);
  }

  function finish(completed: boolean) {
    const active = current.current;
    if (!active) return;
    current.current = null;
    setBlock(null);
    try {
      const last = storedBlock();
      if (persisted.current && last?.startedAt !== active.startedAt) return;
      localStorage.removeItem(storageKey);
    } catch {}
    const minutes = Math.max(1, completed ? active.minutes : Math.round((Date.now() - active.startedAt) / 60000));
    const label = `${minutes} minute${minutes === 1 ? '' : 's'}`;
    void toolRequest('/learning/events', 'Could not log your focus time.', {
      ...jsonRequest({ kind: 'focus', topic: 'Focus session', detail: `${label} of focused study` }),
      keepalive: true,
    }).then(() => {
      setLogged(previous => previous + 1);
      announce.current(`Logged ${minutes} focus minute${minutes === 1 ? '' : 's'}.`);
    }).catch(() => announce.current('Could not log your focus time.'));
  }

  useEffect(() => {
    if (!ready || !block) return;
    const timer = setTimeout(() => finish(true), Math.max(0, block.endsAt - Date.now()));
    return () => clearTimeout(timer);
  }, [block, ready]);

  return <FocusTimerContext.Provider value={{ block, logged, start, stop: () => finish(false) }}>{children}</FocusTimerContext.Provider>;
}

export function FocusTimer({ ready }: { ready: boolean }) {
  const timer = useFocusTimer();
  const block = timer?.block;
  const [now, setNow] = useState(0);
  useEffect(() => {
    if (!block) return;
    const tick = () => setNow(Date.now());
    tick();
    const interval = setInterval(tick, 1000);
    return () => clearInterval(interval);
  }, [block]);
  const time = block ? Math.max(now, block.startedAt) : 0;
  const remaining = block ? Math.max(0, Math.ceil((block.endsAt - time) / 1000)) : duration * 60;
  const progress = block ? Math.min(100, 100 * (time - block.startedAt) / (block.endsAt - block.startedAt)) : 0;
  const clock = `${String(Math.floor(remaining / 60)).padStart(2, '0')}:${String(remaining % 60).padStart(2, '0')}`;

  return (
    <section className={`learning-section learning-focus${block ? ' is-running' : ''}`}>
      <div className="learning-section-head"><h2>Focus timer</h2>{block && <span>{block.minutes} min block</span>}</div>
      <strong className="focus-clock" id="focusClock" role="timer">{clock}</strong>
      {block ? (
        <>
          <div className="mastery-track" aria-hidden="true"><i id="focusTrack" style={{ width: `${progress}%` }} /></div>
          <button className="action secondary" type="button" disabled={!ready} onClick={timer.stop}>Stop &amp; log time</button>
        </>
      ) : (
        <>
          <p className="learning-empty">Finished minutes are saved to your profile.</p>
          <button className="action secondary" type="button" disabled={!ready} onClick={timer?.start}>Start 25-min focus</button>
        </>
      )}
    </section>
  );
}
