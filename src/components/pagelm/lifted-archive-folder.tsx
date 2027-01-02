// LiftedArchiveFolder — original clean-room PageLM component.
// Built from observing the public interactive preview at
// https://ui.wensity.com/components/lifted-archive-folder (Wensity Pro is gated at HTTP 402
// and non-redistributable; no upstream source was copied).
// Observable behaviour matched:
// - Real CSS 3D archive folder with top-left index tab, hinged bottom-origin front cover,
//   embossed stitching and label/file count, pointer-following 3D tilt (fine pointer only),
//   hover cover peek, click/Enter/Space expand hinging the cover forward and lifting up to
//   three actual source preview sheets into a stepped 3D index with clear per-sheet click
//   targets, Escape to close, touch stays upright without tilt, reduced-motion safe.
'use client';

import {
  useCallback,
  useEffect,
  useId,
  useRef,
  useState,
  type KeyboardEvent as ReactKeyboardEvent,
  type PointerEvent as ReactPointerEvent,
} from 'react';
import { motion, useMotionValue, useReducedMotion, useSpring } from 'motion/react';

export type LiftedFolderItem = {
  id: string;
  title: string;
  kind?: string;
  meta?: string;
  snippet?: string;
  thumbnailUrl?: string;
  accent?: string;
};

export type LiftedArchiveFolderProps = {
  label?: string;
  countLabel?: string;
  items: LiftedFolderItem[];
  open?: boolean;
  defaultOpen?: boolean;
  onOpenChange?: (open: boolean) => void;
  onOpenItem?: (item: LiftedFolderItem) => void;
  tone?: 'leather' | 'obsidian';
  className?: string;
};

const FOLDER_CSS = `
.plm-laf-root {
  --laf-back-top: #4b3826;
  --laf-back-bot: #2b2016;
  --laf-front-top: #a77c52;
  --laf-front-mid: #865f3c;
  --laf-front-bot: #5c3f26;
  --laf-lip: rgba(255, 232, 204, 0.34);
  --laf-stitch: rgba(34, 21, 10, 0.38);
  --laf-emboss: rgba(32, 20, 10, 0.62);
  --laf-emboss-hi: rgba(255, 224, 188, 0.22);
  position: relative;
  display: inline-flex;
  flex-direction: column;
  align-items: center;
  gap: 12px;
  user-select: none;
  -webkit-tap-highlight-color: transparent;
}
.plm-laf-root[data-tone="obsidian"] {
  --laf-back-top: #1c1d24;
  --laf-back-bot: #0e0f13;
  --laf-front-top: #262833;
  --laf-front-mid: #1a1b23;
  --laf-front-bot: #111218;
  --laf-lip: rgba(255, 255, 255, 0.16);
  --laf-stitch: rgba(255, 255, 255, 0.09);
  --laf-emboss: rgba(242, 242, 247, 0.88);
  --laf-emboss-hi: rgba(0, 0, 0, 0.5);
}
.plm-laf-stage {
  position: relative;
  width: 224px;
  height: 196px;
  padding-top: 30px;
  display: flex;
  align-items: flex-end;
  justify-content: center;
  perspective: 960px;
}
.plm-laf-assembly {
  position: relative;
  width: 214px;
  height: 152px;
  transform-style: preserve-3d;
  will-change: transform;
}
.plm-laf-shadow {
  position: absolute;
  left: 16px;
  right: 16px;
  bottom: -10px;
  height: 20px;
  border-radius: 50%;
  background: radial-gradient(ellipse at center, rgba(0, 0, 0, 0.72), transparent 72%);
  filter: blur(6px);
  pointer-events: none;
  transition: transform 320ms cubic-bezier(0.22, 1, 0.36, 1), opacity 320ms ease;
}
.plm-laf-root[data-open="true"] .plm-laf-shadow {
  transform: scaleX(1.08) scaleY(1.15);
  opacity: 0.92;
}

/* Back plate + top-left index tab */
.plm-laf-back {
  position: absolute;
  inset: 0;
  border-radius: 12px 14px 16px 16px;
  background: linear-gradient(180deg, var(--laf-back-top) 0%, var(--laf-back-bot) 100%);
  box-shadow:
    inset 0 1px 0 rgba(255, 255, 255, 0.14),
    0 14px 32px rgba(0, 0, 0, 0.55);
  transform: translateZ(-18px);
}
.plm-laf-tab {
  position: absolute;
  top: -15px;
  left: 8px;
  width: 78px;
  height: 22px;
  border-radius: 8px 10px 0 0;
  background: linear-gradient(180deg, var(--laf-back-top) 0%, var(--laf-back-bot) 100%);
  box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.16);
  clip-path: polygon(0 100%, 0 14%, 8% 0, 82% 0, 100% 100%);
}

/* Pocket containing the 3 stepped sheets */
.plm-laf-pocket {
  position: absolute;
  left: 14px;
  right: 14px;
  top: 6px;
  bottom: 12px;
  transform-style: preserve-3d;
  pointer-events: none;
}
.plm-laf-root[data-open="true"] .plm-laf-pocket {
  pointer-events: auto;
}
.plm-laf-sheet {
  position: absolute;
  left: 0;
  right: 0;
  top: 0;
  height: 118px;
  border-radius: 9px;
  border: 1px solid rgba(255, 255, 255, 0.14);
  background: linear-gradient(180deg, #faf8f4 0%, #ede8df 100%);
  color: #161514;
  padding: 10px 11px;
  text-align: left;
  display: flex;
  flex-direction: column;
  gap: 5px;
  overflow: hidden;
  box-shadow:
    0 10px 24px rgba(0, 0, 0, 0.42),
    inset 0 1px 0 rgba(255, 255, 255, 0.9);
  cursor: pointer;
  transform-origin: bottom center;
  transition: box-shadow 200ms ease, border-color 200ms ease;
}
.plm-laf-root[data-tone="obsidian"] .plm-laf-sheet {
  background: linear-gradient(180deg, #17181f 0%, #101117 100%);
  color: #f0f0f5;
  border-color: rgba(255, 255, 255, 0.14);
  box-shadow:
    0 12px 26px rgba(0, 0, 0, 0.62),
    inset 0 1px 0 rgba(255, 255, 255, 0.08);
}
.plm-laf-sheet:hover,
.plm-laf-sheet:focus-visible {
  border-color: var(--lm-ember, #b8c7ff);
  box-shadow:
    0 16px 32px rgba(0, 0, 0, 0.56),
    0 0 0 2px color-mix(in srgb, var(--lm-ember, #b8c7ff) 55%, transparent);
  outline: none;
}
.plm-laf-sheet-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 6px;
}
.plm-laf-sheet-badge {
  display: inline-flex;
  align-items: center;
  padding: 1px 6px;
  border-radius: 4px;
  font-size: 9px;
  font-weight: 700;
  letter-spacing: 0.08em;
  text-transform: uppercase;
  background: rgba(16, 16, 20, 0.09);
  color: #4b3d30;
}
.plm-laf-root[data-tone="obsidian"] .plm-laf-sheet-badge {
  background: rgba(184, 199, 255, 0.14);
  color: #c8d5ff;
}
.plm-laf-sheet-meta {
  font-size: 9.5px;
  opacity: 0.62;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.plm-laf-sheet-title {
  font-size: 11.5px;
  font-weight: 650;
  line-height: 1.25;
  letter-spacing: -0.015em;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.plm-laf-sheet-thumb {
  width: 100%;
  height: 36px;
  border-radius: 5px;
  object-fit: cover;
  border: 1px solid rgba(0, 0, 0, 0.08);
}
.plm-laf-sheet-lines {
  display: flex;
  flex-direction: column;
  gap: 4px;
  margin-top: 2px;
}
.plm-laf-sheet-lines span {
  display: block;
  height: 4px;
  border-radius: 99px;
  background: currentColor;
  opacity: 0.14;
}
.plm-laf-sheet-lines span:nth-child(1) { width: 92%; opacity: 0.22; }
.plm-laf-sheet-lines span:nth-child(2) { width: 76%; }
.plm-laf-sheet-lines span:nth-child(3) { width: 58%; }
.plm-laf-sheet-snippet {
  margin: 0;
  font-size: 9.5px;
  line-height: 1.35;
  opacity: 0.66;
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow: hidden;
}

/* Front hinged cover button */
.plm-laf-cover {
  position: absolute;
  left: 0;
  right: 0;
  bottom: 0;
  height: 136px;
  border: 0;
  padding: 0;
  border-radius: 14px 14px 16px 16px;
  background: linear-gradient(180deg, var(--laf-front-top) 0%, var(--laf-front-mid) 46%, var(--laf-front-bot) 100%);
  transform-origin: bottom center;
  transform-style: preserve-3d;
  cursor: pointer;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 4px;
  box-shadow:
    inset 0 1.5px 0 var(--laf-lip),
    inset 0 -2px 4px rgba(0, 0, 0, 0.36),
    0 12px 26px rgba(0, 0, 0, 0.48);
  outline: none;
}
.plm-laf-cover::before {
  content: '';
  position: absolute;
  inset: 5px;
  border-radius: 10px 10px 12px 12px;
  border: 1px dashed var(--laf-stitch);
  pointer-events: none;
}
.plm-laf-cover:focus-visible {
  box-shadow:
    inset 0 1.5px 0 var(--laf-lip),
    0 0 0 2px #000,
    0 0 0 4px var(--lm-ember, #b8c7ff);
}
.plm-laf-label {
  max-width: 174px;
  font-size: 16px;
  font-weight: 550;
  letter-spacing: -0.02em;
  color: var(--laf-emboss);
  text-shadow: 0 1px 0 var(--laf-emboss-hi);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.plm-laf-count {
  font-size: 9.5px;
  font-weight: 650;
  letter-spacing: 0.14em;
  text-transform: uppercase;
  color: var(--laf-emboss);
  opacity: 0.72;
  text-shadow: 0 1px 0 var(--laf-emboss-hi);
}
.plm-laf-hint {
  font-size: 11px;
  color: var(--lm-ink-faint, #8b8b96);
  text-align: center;
}

@media (max-width: 480px) {
  .plm-laf-stage {
    width: 204px;
    height: 184px;
    padding-top: 26px;
  }
  .plm-laf-assembly {
    width: 196px;
    height: 142px;
  }
  .plm-laf-cover {
    height: 126px;
  }
}
`;

const SHEET_STEPS = [
  // Back sheet (index 0 in render order = deepest, highest)
  { idleY: -8, openY: -78, openX: -14, openZ: -12, openRot: -2.2 },
  // Middle sheet
  { idleY: -5, openY: -52, openX: 0, openZ: 4, openRot: 0.4 },
  // Front sheet (lowest, closest)
  { idleY: -2, openY: -26, openX: 14, openZ: 18, openRot: 2.0 },
] as const;

export function LiftedArchiveFolder({
  label = 'Archive',
  countLabel,
  items,
  open: controlledOpen,
  defaultOpen = false,
  onOpenChange,
  onOpenItem,
  tone = 'leather',
  className = '',
}: LiftedArchiveFolderProps) {
  const [uncontrolledOpen, setUncontrolledOpen] = useState(defaultOpen);
  const [hovered, setHovered] = useState(false);
  const [isFinePointer, setIsFinePointer] = useState(false);
  const reduced = useReducedMotion();
  const rootRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const pocketId = useId();

  const isControlled = controlledOpen !== undefined;
  const open = isControlled ? controlledOpen : uncontrolledOpen;

  const setOpen = useCallback(
    (next: boolean) => {
      if (!isControlled) setUncontrolledOpen(next);
      onOpenChange?.(next);
    },
    [isControlled, onOpenChange],
  );

  const rawRotX = useMotionValue(0);
  const rawRotY = useMotionValue(0);
  const rotX = useSpring(rawRotX, { stiffness: 260, damping: 24, mass: 0.7 });
  const rotY = useSpring(rawRotY, { stiffness: 260, damping: 24, mass: 0.7 });

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const mq = window.matchMedia('(hover: hover) and (pointer: fine)');
    const sync = () => setIsFinePointer(mq.matches);
    sync();
    mq.addEventListener('change', sync);
    return () => mq.removeEventListener('change', sync);
  }, []);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setOpen(false);
        triggerRef.current?.focus();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, setOpen]);

  const handlePointerMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (!isFinePointer || reduced || e.pointerType !== 'mouse') return;
    const el = rootRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const nx = ((e.clientX - rect.left) / rect.width - 0.5) * 2;
    const ny = ((e.clientY - rect.top) / rect.height - 0.5) * 2;
    rawRotY.set(Math.max(-1, Math.min(1, nx)) * 9);
    rawRotX.set(Math.max(-1, Math.min(1, -ny)) * 7);
  };

  const handlePointerLeave = () => {
    setHovered(false);
    rawRotX.set(0);
    rawRotY.set(0);
  };

  const handleCoverKeyDown = (e: ReactKeyboardEvent<HTMLButtonElement>) => {
    if (e.key === 'Escape' && open) {
      e.preventDefault();
      setOpen(false);
    }
  };

  // Up to 3 visible sheets: back-to-front so index 2 sits in front
  const sheets = items.slice(0, 3);
  const displaySheets =
    sheets.length === 3
      ? [sheets[2], sheets[1], sheets[0]]
      : sheets.length === 2
        ? [sheets[1], sheets[0]]
        : sheets;

  const coverRotateX = open ? -48 : hovered && isFinePointer && !reduced ? -15 : -2;
  const resolvedCount = countLabel ?? `${items.length} file${items.length === 1 ? '' : 's'}`;

  return (
    <div
      ref={rootRef}
      className={`plm-laf-root${className ? ` ${className}` : ''}`}
      data-open={open ? 'true' : 'false'}
      data-tone={tone}
      onPointerEnter={e => {
        if (e.pointerType === 'mouse') setHovered(true);
      }}
      onPointerMove={handlePointerMove}
      onPointerLeave={handlePointerLeave}
    >
      <style>{FOLDER_CSS}</style>
      <div className="plm-laf-stage">
        <motion.div
          className="plm-laf-assembly"
          style={isFinePointer && !reduced ? { rotateX: rotX, rotateY: rotY } : undefined}
        >
          <div className="plm-laf-shadow" aria-hidden="true" />
          <div className="plm-laf-back" aria-hidden="true">
            <span className="plm-laf-tab" />
          </div>

          <div
            id={pocketId}
            className="plm-laf-pocket"
            aria-label={`${label} preview files`}
          >
            {displaySheets.map((item, idx) => {
              const step = SHEET_STEPS[idx + (3 - displaySheets.length)] ?? SHEET_STEPS[2];
              const hoverLift = hovered && !open && isFinePointer && !reduced ? -8 : 0;
              const targetY = open ? step.openY : step.idleY + hoverLift;
              const targetX = open ? step.openX : 0;
              const targetZ = open ? step.openZ : -6 + idx * 4;
              const targetRot = open ? step.openRot : (idx - 1) * 0.6;

              return (
                <motion.button
                  key={item.id}
                  type="button"
                  className="plm-laf-sheet"
                  tabIndex={open ? 0 : -1}
                  aria-hidden={!open}
                  aria-label={`Open ${item.title}`}
                  onClick={e => {
                    e.stopPropagation();
                    if (!open) {
                      setOpen(true);
                      return;
                    }
                    onOpenItem?.(item);
                  }}
                  animate={{
                    y: targetY,
                    x: targetX,
                    z: targetZ,
                    rotateZ: reduced ? 0 : targetRot,
                    scale: open ? 1 : 0.94 + idx * 0.02,
                  }}
                  whileHover={open && !reduced ? { y: targetY - 8, scale: 1.03 } : undefined}
                  transition={
                    reduced
                      ? { duration: 0.14 }
                      : {
                          type: 'spring',
                          stiffness: 310,
                          damping: 26,
                          delay: open ? idx * 0.035 : (displaySheets.length - 1 - idx) * 0.02,
                        }
                  }
                >
                  <div className="plm-laf-sheet-head">
                    <span className="plm-laf-sheet-badge">{item.kind || 'DOC'}</span>
                    {item.meta && <span className="plm-laf-sheet-meta">{item.meta}</span>}
                  </div>
                  <div className="plm-laf-sheet-title">{item.title}</div>
                  {item.thumbnailUrl ? (
                    <img
                      src={item.thumbnailUrl}
                      alt=""
                      className="plm-laf-sheet-thumb"
                      loading="lazy"
                    />
                  ) : item.snippet ? (
                    <p className="plm-laf-sheet-snippet">{item.snippet}</p>
                  ) : (
                    <div className="plm-laf-sheet-lines" aria-hidden="true">
                      <span />
                      <span />
                      <span />
                    </div>
                  )}
                </motion.button>
              );
            })}
          </div>

          <motion.button
            ref={triggerRef}
            type="button"
            className="plm-laf-cover"
            aria-expanded={open}
            aria-controls={pocketId}
            aria-label={`${label}, ${resolvedCount}. ${open ? 'Collapse folder' : 'Open folder preview'}`}
            onClick={() => setOpen(!open)}
            onKeyDown={handleCoverKeyDown}
            animate={{ rotateX: coverRotateX }}
            transition={
              reduced
                ? { duration: 0.14 }
                : { type: 'spring', stiffness: 290, damping: 24, mass: 0.85 }
            }
          >
            <span className="plm-laf-label">{label}</span>
            <span className="plm-laf-count">{resolvedCount}</span>
          </motion.button>
        </motion.div>
      </div>
      <span className="plm-laf-hint">
        {open
          ? 'Click any lifted source to open · Esc closes'
          : items.length > 0
            ? 'Click folder to lift sources'
            : 'Upload sources to fill folder'}
      </span>
    </div>
  );
}

export default LiftedArchiveFolder;
