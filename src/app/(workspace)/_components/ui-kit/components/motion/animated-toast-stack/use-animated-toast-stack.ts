"use client";

import { useCallback, useLayoutEffect, useMemo, useRef, useState } from "react";
import { nextToastId, trackPromise, upsertToast } from "./toast-store";
import type {
  AnimatedToast,
  ToastInput,
  ToastPromiseOptions,
  UseAnimatedToastStackOptions,
} from "./types";

/**
 * Toast state for one `AnimatedToastStack` you render yourself. The stack runs
 * the countdowns; this holds the list. For a global `toast()` call, render
 * `<Toaster />` instead.
 */
export function useAnimatedToastStack({
  initialToasts = [],
  defaultDuration = 4000,
  limit,
}: UseAnimatedToastStackOptions = {}) {
  const [toasts, setToasts] = useState<AnimatedToast[]>(() =>
    initialToasts.reduce<AnimatedToast[]>(
      (list, toast) => upsertToast(list, { duration: defaultDuration, ...toast }, limit),
      [],
    ),
  );
  const options = useRef({ defaultDuration, limit });
  useLayoutEffect(() => {
    options.current = { defaultDuration, limit };
  });

  /** Add a toast, or update the one with the same `id`. Returns its id. */
  const showToast = useCallback((input: ToastInput) => {
    const { defaultDuration: duration, limit: max } = options.current;
    const id = input.id ?? nextToastId();
    setToasts((current) => {
      const exists = current.some((toast) => toast.id === id);
      return upsertToast(current, exists ? { ...input, id } : { duration, ...input, id }, max);
    });
    return id;
  }, []);

  /** Change a toast in place. A new `duration` restarts its countdown. */
  const updateToast = useCallback((id: string, patch: Partial<ToastInput>) => {
    setToasts((current) =>
      current.some((toast) => toast.id === id)
        ? upsertToast(current, { ...(patch as ToastInput), id })
        : current,
    );
  }, []);

  /** Remove one toast. */
  const dismissToast = useCallback((id: string) => {
    setToasts((current) => current.filter((toast) => toast.id !== id));
  }, []);

  /** Remove every toast. */
  const clearToasts = useCallback(() => setToasts([]), []);

  /** Loading while the promise runs, then success or error. */
  const promise = useCallback(
    <Data,>(work: Promise<Data> | (() => Promise<Data>), promiseOptions: ToastPromiseOptions<Data>) =>
      trackPromise(work, promiseOptions, { upsert: showToast, dismiss: dismissToast }),
    [showToast, dismissToast],
  );

  return useMemo(
    () => ({ toasts, showToast, updateToast, dismissToast, clearToasts, setToasts, promise }),
    [toasts, showToast, updateToast, dismissToast, clearToasts, promise],
  );
}
