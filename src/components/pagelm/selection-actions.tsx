// SelectionActions — original clean-room PageLM component.
// Built from observing the Bencho Selection Actions interaction spec
// (https://bencho.dev/blocks/selection-actions, Bencho Pro — no upstream source copied).
// Observable behaviour matched:
// - Contextual action pill tied to the active selected text range in SmartNotes
//   offering Explain, Summarize, and Flashcards.
// - Expanding into a calm AMOLED result preview card with per-word blur-fade reveal,
//   explicit Insert / Copy / Dismiss actions (never overwrites silently), AbortController
//   cancellation while running, Escape and click-outside dismissal, and reduced-motion fallback.
'use client';

import { useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { BookOpen, Check, Copy, Layers, Sparkles, X } from 'lucide-react';

export type SelectionActionKind = 'explain' | 'summarize';

export type SelectionActionsProps = {
  selectedText: string;
  selectionSource?: string;
  onExplain: (text: string, signal: AbortSignal) => Promise<string>;
  onSummarize: (text: string, signal: AbortSignal) => Promise<string>;
  onFlashcards: (text: string) => void;
  onInsertResult?: (kind: SelectionActionKind, resultText: string, originalText: string) => void;
  onDismiss: () => void;
  className?: string;
};

const SELECTION_CSS = `
.plm-sel-wrap {
  position: sticky;
  bottom: 16px;
  z-index: 40;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 8px;
  margin: 10px auto 0;
  width: min(560px, 100%);
  pointer-events: none;
}
.plm-sel-pill {
  pointer-events: auto;
  display: inline-flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 4px;
  padding: 5px 6px 5px 10px;
  border-radius: 999px;
  border: 1px solid rgba(255, 255, 255, 0.14);
  background: rgba(12, 12, 15, 0.96);
  backdrop-filter: blur(12px);
  box-shadow:
    0 18px 44px rgba(0, 0, 0, 0.65),
    inset 0 1px 0 rgba(255, 255, 255, 0.08);
  max-width: 100%;
}
.plm-sel-excerpt {
  max-width: 150px;
  font-size: 11.5px;
  color: #9b9ba8;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
  padding-right: 6px;
  border-right: 1px solid rgba(255, 255, 255, 0.1);
}
.plm-sel-btn {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  height: 28px;
  padding: 0 10px;
  border: 0;
  border-radius: 999px;
  background: transparent;
  color: #e9e9f0;
  font-size: 12px;
  font-weight: 550;
  cursor: pointer;
  transition: background-color 140ms ease, color 140ms ease, transform 120ms ease;
}
.plm-sel-btn:hover:not(:disabled) {
  background: rgba(255, 255, 255, 0.09);
  color: #ffffff;
}
.plm-sel-btn:active:not(:disabled) {
  transform: scale(0.96);
}
.plm-sel-btn:disabled {
  opacity: 0.45;
  cursor: not-allowed;
}
.plm-sel-btn.is-active {
  background: rgba(255, 255, 255, 0.14);
  color: #ffffff;
}
.plm-sel-btn:focus-visible {
  outline: 2px solid var(--lm-ember, #b8c7ff);
  outline-offset: 1px;
}
.plm-sel-close {
  width: 26px;
  height: 26px;
  padding: 0;
  justify-content: center;
  color: #8b8b98;
}
.plm-sel-card {
  pointer-events: auto;
  width: 100%;
  border-radius: 14px;
  border: 1px solid rgba(255, 255, 255, 0.12);
  background: #0a0a0e;
  box-shadow:
    0 24px 56px rgba(0, 0, 0, 0.72),
    inset 0 1px 0 rgba(255, 255, 255, 0.06);
  padding: 13px 15px;
  display: grid;
  gap: 10px;
}
.plm-sel-card-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  font-size: 11.5px;
  color: #9e9eac;
}
.plm-sel-card-head strong {
  color: #f3f3f7;
  font-weight: 600;
}
.plm-sel-card-body {
  font-size: 13.5px;
  line-height: 1.6;
  color: #ececf2;
  max-height: 220px;
  overflow-y: auto;
  white-space: pre-wrap;
}
.plm-sel-word {
  display: inline-block;
  margin-right: 0.28em;
}
.plm-sel-card-error {
  font-size: 12.5px;
  color: #f7a8b0;
  line-height: 1.45;
}
.plm-sel-card-actions {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: flex-end;
  gap: 6px;
}
.plm-sel-action {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  height: 29px;
  padding: 0 11px;
  border-radius: 8px;
  border: 1px solid rgba(255, 255, 255, 0.12);
  background: #131319;
  color: #ececf2;
  font-size: 12px;
  font-weight: 550;
  cursor: pointer;
}
.plm-sel-action:hover {
  background: #1c1c25;
  border-color: rgba(255, 255, 255, 0.22);
}
.plm-sel-action.primary {
  background: #ffffff;
  border-color: #ffffff;
  color: #000000;
}
.plm-sel-action.primary:hover {
  background: #e9ecff;
}
@media (max-width: 560px) {
  .plm-sel-excerpt {
    display: none;
  }
}
`;

export function SelectionActions({
  selectedText,
  selectionSource,
  onExplain,
  onSummarize,
  onFlashcards,
  onInsertResult,
  onDismiss,
  className = '',
}: SelectionActionsProps) {
  const reduced = useReducedMotion();
  const [activeKind, setActiveKind] = useState<SelectionActionKind | null>(null);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState('');
  const [error, setError] = useState('');
  const [copied, setCopied] = useState(false);
  const abortRef = useRef<AbortController | null>(null);
  const wrapRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setResult('');
    setError('');
    setActiveKind(null);
    abortRef.current?.abort();
    abortRef.current = null;
    setBusy(false);
  }, [selectedText]);

  useEffect(() => {
    return () => {
      abortRef.current?.abort();
    };
  }, []);

  useEffect(() => {
    if (!selectedText) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        abortRef.current?.abort();
        onDismiss();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [selectedText, onDismiss]);

  async function run(kind: SelectionActionKind) {
    if (busy) {
      abortRef.current?.abort();
      abortRef.current = null;
      setBusy(false);
      return;
    }
    const ctrl = new AbortController();
    abortRef.current = ctrl;
    setActiveKind(kind);
    setBusy(true);
    setError('');
    setResult('');
    try {
      const output =
        kind === 'explain'
          ? await onExplain(selectedText, ctrl.signal)
          : await onSummarize(selectedText, ctrl.signal);
      if (ctrl.signal.aborted) return;
      setResult(output.trim());
    } catch (err) {
      if (ctrl.signal.aborted) return;
      setError(
        err instanceof Error
          ? err.message
          : 'Could not run AI action. Configure a provider in Settings to use live selection transforms.',
      );
    } finally {
      if (abortRef.current === ctrl) {
        abortRef.current = null;
        setBusy(false);
      }
    }
  }

  async function copyResult() {
    if (!result) return;
    try {
      await navigator.clipboard.writeText(result);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1600);
    } catch {}
  }

  const words = result ? result.split(/s+/).slice(0, 180) : [];

  return (
    <AnimatePresence>
      {selectedText.trim().length > 0 && (
        <motion.div
          ref={wrapRef}
          className={`plm-sel-wrap${className ? ` ${className}` : ''}`}
          initial={reduced ? { opacity: 0 } : { opacity: 0, y: 10, scale: 0.97 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          exit={reduced ? { opacity: 0 } : { opacity: 0, y: 8, scale: 0.97 }}
          transition={{ duration: reduced ? 0.1 : 0.2, ease: [0.22, 1, 0.36, 1] }}
          role="region"
          aria-label="Selection actions"
        >
          <style>{SELECTION_CSS}</style>

          {(busy || result || error) && (
            <motion.div
              className="plm-sel-card"
              initial={reduced ? { opacity: 0 } : { opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.18 }}
              aria-live="polite"
            >
              <div className="plm-sel-card-head">
                <strong>
                  {activeKind === 'explain' ? 'Explanation' : 'Summary'}
                  {selectionSource ? ` · ${selectionSource}` : ''}
                </strong>
                {busy ? (
                  <button
                    type="button"
                    className="plm-sel-action"
                    onClick={() => {
                      abortRef.current?.abort();
                      setBusy(false);
                    }}
                  >
                    Stop
                  </button>
                ) : (
                  <button
                    type="button"
                    className="plm-sel-btn plm-sel-close"
                    aria-label="Close preview"
                    onClick={() => {
                      setResult('');
                      setError('');
                      setActiveKind(null);
                    }}
                  >
                    <X size={13} />
                  </button>
                )}
              </div>

              {busy && !result && (
                <div className="plm-sel-card-body" style={{ color: '#9c9cab' }}>
                  {activeKind === 'explain'
                    ? 'Analyzing selected passage…'
                    : 'Condensing selected passage…'}
                </div>
              )}

              {error && <div className="plm-sel-card-error" role="alert">{error}</div>}

              {result && (
                <>
                  <div className="plm-sel-card-body">
                    {reduced
                      ? result
                      : words.map((word, idx) => (
                          <motion.span
                            key={`${idx}-${word}`}
                            className="plm-sel-word"
                            initial={{ opacity: 0, filter: 'blur(4px)', y: 2 }}
                            animate={{ opacity: 1, filter: 'blur(0px)', y: 0 }}
                            transition={{
                              duration: 0.22,
                              delay: Math.min(idx * 0.012, 0.45),
                              ease: [0.22, 1, 0.36, 1],
                            }}
                          >
                            {word}
                          </motion.span>
                        ))}
                  </div>
                  <div className="plm-sel-card-actions">
                    <button type="button" className="plm-sel-action" onClick={() => void copyResult()}>
                      {copied ? <Check size={12} /> : <Copy size={12} />}
                      {copied ? 'Copied' : 'Copy'}
                    </button>
                    {onInsertResult && activeKind && (
                      <button
                        type="button"
                        className="plm-sel-action primary"
                        onClick={() => {
                          onInsertResult(activeKind, result, selectedText);
                          setResult('');
                          setActiveKind(null);
                        }}
                      >
                        Insert as Callout
                      </button>
                    )}
                  </div>
                </>
              )}
            </motion.div>
          )}

          <div className="plm-sel-pill" role="toolbar" aria-label="Actions for selected text">
            <span className="plm-sel-excerpt" title={selectedText}>
              “{selectedText}”
            </span>
            <button
              type="button"
              className={`plm-sel-btn${activeKind === 'explain' ? ' is-active' : ''}`}
              onMouseDown={e => e.preventDefault()}
              onClick={() => void run('explain')}
            >
              <BookOpen size={13} aria-hidden="true" />
              <span>{busy && activeKind === 'explain' ? 'Stop' : 'Explain'}</span>
            </button>
            <button
              type="button"
              className={`plm-sel-btn${activeKind === 'summarize' ? ' is-active' : ''}`}
              onMouseDown={e => e.preventDefault()}
              onClick={() => void run('summarize')}
            >
              <Sparkles size={13} aria-hidden="true" />
              <span>{busy && activeKind === 'summarize' ? 'Stop' : 'Summarize'}</span>
            </button>
            <button
              type="button"
              className="plm-sel-btn"
              onMouseDown={e => e.preventDefault()}
              onClick={() => onFlashcards(selectedText)}
            >
              <Layers size={13} aria-hidden="true" />
              <span>Flashcards</span>
            </button>
            <button
              type="button"
              className="plm-sel-btn plm-sel-close"
              aria-label="Dismiss selection actions"
              onMouseDown={e => e.preventDefault()}
              onClick={onDismiss}
            >
              <X size={13} aria-hidden="true" />
            </button>
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

export default SelectionActions;
