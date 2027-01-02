"use client";

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import type { AnimatedToast } from "./types";

type Timer = {
  /** What started the countdown: a change restarts it. */
  signature: string;
  /** Time left while stopped. */
  remaining: number;
  /** When it fires, while running. */
  deadline: number;
  handle: number | null;
};

/**
 * Runs each toast's countdown and calls `onExpire` when one runs out. Every
 * countdown holds while `paused` is true and while the tab is hidden, so a
 * toast never runs out while someone is reading it or away. A loading toast
 * has none; once it settles it gets its full time.
 */
export function useToastTimers(
  toasts: AnimatedToast[],
  { duration, paused, onExpire }: { duration: number; paused: boolean; onExpire: (toast: AnimatedToast) => void },
) {
  const timers = useRef(new Map<string, Timer>());
  const [hidden, setHidden] = useState(false);
  const expire = useRef(onExpire);
  // The toast as it is when time runs out, not as it was when the clock started.
  const latest = useRef(toasts);
  useLayoutEffect(() => {
    expire.current = onExpire;
    latest.current = toasts;
  });

  useEffect(() => {
    const sync = () => setHidden(document.hidden);
    sync();
    document.addEventListener("visibilitychange", sync);
    return () => document.removeEventListener("visibilitychange", sync);
  }, []);

  const held = paused || hidden;

  useEffect(() => {
    const map = timers.current;
    const stop = (entry: Timer) => {
      if (entry.handle === null) return;
      window.clearTimeout(entry.handle);
      entry.handle = null;
      entry.remaining = Math.max(entry.deadline - Date.now(), 0);
    };
    const start = (toast: AnimatedToast, entry: Timer) => {
      entry.deadline = Date.now() + entry.remaining;
      entry.handle = window.setTimeout(() => {
        map.delete(toast.id);
        expire.current(latest.current.find((item) => item.id === toast.id) ?? toast);
      }, entry.remaining);
    };

    const live = new Set(toasts.map((toast) => toast.id));
    for (const [id, entry] of map) {
      if (live.has(id)) continue;
      if (entry.handle !== null) window.clearTimeout(entry.handle);
      map.delete(id);
    }

    for (const toast of toasts) {
      const time = toast.duration ?? duration;
      const existing = map.get(toast.id);
      if (toast.status === "loading" || !(time > 0) || time === Number.POSITIVE_INFINITY) {
        if (existing?.handle != null) window.clearTimeout(existing.handle);
        map.delete(toast.id);
        continue;
      }
      const signature = `${toast.createdAt ?? 0}:${time}`;
      let entry = existing;
      if (entry?.signature !== signature) {
        if (entry?.handle != null) window.clearTimeout(entry.handle);
        entry = { signature, remaining: time, deadline: 0, handle: null };
        map.set(toast.id, entry);
      }
      if (held) stop(entry);
      else if (entry.handle === null) start(toast, entry);
    }
  }, [toasts, duration, held]);

  useEffect(() => {
    const map = timers.current;
    return () => {
      for (const entry of map.values()) if (entry.handle !== null) window.clearTimeout(entry.handle);
      map.clear();
    };
  }, []);
}
