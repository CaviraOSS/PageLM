'use client';

import { useId, useLayoutEffect, useRef, type ReactNode } from 'react';
import { Icon } from '../../_components/Icon';

export default function TaskSourceDialog({ title, label, trigger, fallback, onClose, children }: {
  title: string;
  label?: string;
  trigger: HTMLElement;
  fallback?: () => HTMLElement | null;
  onClose: () => void;
  children: ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();

  useLayoutEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    dialog.showModal();
    dialog.querySelector<HTMLElement>('[data-dialog-initial-focus]')?.focus({ preventScroll: true });
    return () => {
      dialog.close();
      queueMicrotask(() => {
        if (dialog.open || document.activeElement?.closest('dialog[open]')) return;
        const target = trigger.isConnected && !trigger.matches(':disabled') ? trigger : fallback?.();
        target?.focus({ preventScroll: true });
      });
    };
  }, [trigger, fallback]);

  return (
    <dialog ref={ref} className="dialog task-source-dialog" aria-label={label} aria-labelledby={label ? undefined : titleId}
      onCancel={event => { event.preventDefault(); onClose(); }}
      onClick={event => {
        if (event.target !== event.currentTarget) return;
        const { left, right, top, bottom } = event.currentTarget.getBoundingClientRect();
        if (event.clientX < left || event.clientX > right || event.clientY < top || event.clientY > bottom) onClose();
      }}>
      <div className="dialog-head">
        <h2 id={titleId}>{title}</h2>
        <button type="button" className="icon-button" aria-label="Close dialog" onClick={onClose}><Icon name="close" size={18} /></button>
      </div>
      {children}
    </dialog>
  );
}
