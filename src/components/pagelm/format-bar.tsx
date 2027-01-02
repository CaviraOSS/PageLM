// FormatBar — original clean-room PageLM component.
// Built from observing the Bencho Format Bar interaction spec
// (https://bencho.dev/blocks/format-bar, Bencho Pro — no upstream source copied).
// Observable behaviour matched:
// - Compact Fleck/macOS 34px formatting bar with inline style toggles (Bold, Italic,
//   Underline, Code, Math) whose adjacent active buttons merge corner radii into one
//   unified active pill shape, paired with a spring layoutId highlight on structure/block
//   mode buttons.
// - Preserves editor text selection via mousedown prevention; full ARIA toolbar and
//   keyboard focus support; reduced-motion safe.
'use client';

import { useId } from 'react';
import { motion, useReducedMotion } from 'motion/react';
import {
  Bold,
  Code2,
  Heading2,
  Italic,
  Link2,
  List,
  MessageSquareQuote,
  Sigma,
  Sparkles,
  Underline,
} from 'lucide-react';

export type InlineFormatKey = 'bold' | 'italic' | 'underline' | 'code' | 'math' | 'link';
export type BlockAlignKey = 'paragraph' | 'heading' | 'list' | 'callout';

export type FormatBarProps = {
  activeFormats?: Partial<Record<InlineFormatKey, boolean>>;
  activeBlock?: BlockAlignKey;
  onFormat: (format: InlineFormatKey) => void;
  onBlockMode?: (mode: BlockAlignKey) => void;
  onSelfCheck?: () => void;
  disabled?: boolean;
  className?: string;
};

const FORMAT_BAR_CSS = `
.plm-fbar {
  display: inline-flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 6px;
  padding: 4px 6px;
  min-height: 38px;
  border-radius: 11px;
  border: 1px solid rgba(255, 255, 255, 0.1);
  background: rgba(11, 11, 14, 0.92);
  box-shadow:
    inset 0 1px 0 rgba(255, 255, 255, 0.05),
    0 8px 24px rgba(0, 0, 0, 0.35);
  max-width: 100%;
}
.plm-fbar-group {
  position: relative;
  display: inline-flex;
  align-items: center;
}
.plm-fbar-sep {
  width: 1px;
  height: 18px;
  background: rgba(255, 255, 255, 0.1);
  margin: 0 2px;
  flex: none;
}
.plm-fbar-btn {
  position: relative;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 5px;
  min-width: 30px;
  height: 28px;
  padding: 0 8px;
  border: 0;
  border-radius: 7px;
  background: transparent;
  color: #a8a8b4;
  font-size: 12px;
  font-weight: 550;
  cursor: pointer;
  transition:
    color 140ms ease,
    background-color 160ms ease,
    border-radius 180ms cubic-bezier(0.22, 1, 0.36, 1),
    transform 120ms ease;
}
.plm-fbar-btn:hover:not(:disabled) {
  color: #ffffff;
  background: rgba(255, 255, 255, 0.06);
}
.plm-fbar-btn:active:not(:disabled) {
  transform: scale(0.95);
}
.plm-fbar-btn:disabled {
  opacity: 0.42;
  cursor: not-allowed;
}
.plm-fbar-btn:focus-visible {
  outline: 2px solid var(--lm-ember, #b8c7ff);
  outline-offset: 1px;
  z-index: 2;
}
.plm-fbar-btn[data-active="true"] {
  background: rgba(255, 255, 255, 0.14);
  color: #ffffff;
  box-shadow: inset 0 0 0 1px rgba(255, 255, 255, 0.24);
}
/* Merged contiguous active buttons into a single unified shape */
.plm-fbar-btn[data-active="true"][data-merge-left="true"] {
  border-top-left-radius: 0;
  border-bottom-left-radius: 0;
  box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.24),
              inset 0 -1px 0 rgba(255, 255, 255, 0.24),
              inset -1px 0 0 rgba(255, 255, 255, 0.24);
}
.plm-fbar-btn[data-active="true"][data-merge-right="true"] {
  border-top-right-radius: 0;
  border-bottom-right-radius: 0;
}
.plm-fbar-btn[data-active="true"][data-merge-left="true"][data-merge-right="true"] {
  border-radius: 0;
  box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.24),
              inset 0 -1px 0 rgba(255, 255, 255, 0.24);
}
.plm-fbar-pill {
  position: absolute;
  inset: 0;
  border-radius: 7px;
  background: rgba(255, 255, 255, 0.1);
  border: 1px solid rgba(255, 255, 255, 0.16);
  z-index: 0;
  pointer-events: none;
}
.plm-fbar-btn > span,
.plm-fbar-btn > svg {
  position: relative;
  z-index: 1;
}
.plm-fbar-label {
  font-size: 11.5px;
  letter-spacing: -0.01em;
}
@media (max-width: 640px) {
  .plm-fbar-label {
    display: none;
  }
}
`;

const INLINE_ITEMS: ReadonlyArray<{
  key: InlineFormatKey;
  label: string;
  shortcut: string;
  Icon: typeof Bold;
}> = [
  { key: 'bold', label: 'Bold', shortcut: '⌘B', Icon: Bold },
  { key: 'italic', label: 'Italic', shortcut: '⌘I', Icon: Italic },
  { key: 'underline', label: 'Underline', shortcut: '⌘U', Icon: Underline },
  { key: 'code', label: 'Inline code', shortcut: '⌘E', Icon: Code2 },
  { key: 'math', label: 'Inline LaTeX math', shortcut: '⌘M', Icon: Sigma },
  { key: 'link', label: 'Link', shortcut: '⌘K', Icon: Link2 },
];

const BLOCK_ITEMS: ReadonlyArray<{
  key: BlockAlignKey;
  label: string;
  Icon: typeof Heading2;
}> = [
  { key: 'heading', label: 'Heading', Icon: Heading2 },
  { key: 'list', label: 'List', Icon: List },
  { key: 'callout', label: 'Callout', Icon: MessageSquareQuote },
];

export function FormatBar({
  activeFormats = {},
  activeBlock,
  onFormat,
  onBlockMode,
  onSelfCheck,
  disabled = false,
  className = '',
}: FormatBarProps) {
  const reduced = useReducedMotion();
  const groupId = useId();

  return (
    <div
      className={`plm-fbar${className ? ` ${className}` : ''}`}
      role="toolbar"
      aria-label="Document formatting"
    >
      <style>{FORMAT_BAR_CSS}</style>
      <div className="plm-fbar-group" role="group" aria-label="Text styles">
        {INLINE_ITEMS.map((item, idx) => {
          const active = Boolean(activeFormats[item.key]);
          const prevActive = idx > 0 && Boolean(activeFormats[INLINE_ITEMS[idx - 1].key]);
          const nextActive =
            idx < INLINE_ITEMS.length - 1 && Boolean(activeFormats[INLINE_ITEMS[idx + 1].key]);
          const ItemIcon = item.Icon;

          return (
            <button
              key={item.key}
              type="button"
              className="plm-fbar-btn"
              disabled={disabled}
              aria-pressed={active}
              aria-label={item.label}
              title={`${item.label} (${item.shortcut})`}
              data-active={active ? 'true' : 'false'}
              data-merge-left={active && prevActive ? 'true' : 'false'}
              data-merge-right={active && nextActive ? 'true' : 'false'}
              onMouseDown={e => e.preventDefault()}
              onClick={() => onFormat(item.key)}
            >
              <ItemIcon size={14} strokeWidth={1.9} aria-hidden="true" />
            </button>
          );
        })}
      </div>

      {onBlockMode && (
        <>
          <span className="plm-fbar-sep" aria-hidden="true" />
          <div className="plm-fbar-group" role="group" aria-label="Insert or convert block">
            {BLOCK_ITEMS.map(item => {
              const selected = activeBlock === item.key;
              const ItemIcon = item.Icon;
              return (
                <button
                  key={item.key}
                  type="button"
                  className="plm-fbar-btn"
                  disabled={disabled}
                  aria-pressed={selected}
                  aria-label={item.label}
                  title={item.label}
                  onMouseDown={e => e.preventDefault()}
                  onClick={() => onBlockMode(item.key)}
                >
                  {selected && (
                    <motion.span
                      layoutId={`fbar-block-${groupId}`}
                      className="plm-fbar-pill"
                      transition={
                        reduced
                          ? { duration: 0.08 }
                          : { type: 'spring', stiffness: 440, damping: 32 }
                      }
                    />
                  )}
                  <ItemIcon size={14} strokeWidth={1.8} aria-hidden="true" />
                  <span className="plm-fbar-label">{item.label}</span>
                </button>
              );
            })}
          </div>
        </>
      )}

      {onSelfCheck && (
        <>
          <span className="plm-fbar-sep" aria-hidden="true" />
          <button
            type="button"
            className="plm-fbar-btn"
            disabled={disabled}
            title="Synthesize self-check toggles from current notes"
            onMouseDown={e => e.preventDefault()}
            onClick={onSelfCheck}
          >
            <Sparkles size={13} strokeWidth={1.8} aria-hidden="true" />
            <span className="plm-fbar-label">Self-check</span>
          </button>
        </>
      )}
    </div>
  );
}

export default FormatBar;
