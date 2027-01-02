// CanvasToolbar — clean-room PageLM floating toolbar inspired by Bencho Canvas Toolbar
// (https://bencho.dev/blocks/toolbar; Bencho Pro block — no upstream source copied).
// Observable behaviour matched:
// - Floating compact pill with adjustable corner radius, coherent spring-gliding active
//   tool selection pill, shape/tool sub-menu that remembers the last picked tool, hairline
//   dividers, undo/redo controls, keyboard shortcuts, and tactile AMOLED finish.
'use client';

import {
  useCallback,
  useEffect,
  useId,
  useRef,
  useState,
  type CSSProperties,
  type ReactNode,
} from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import './canvas-toolbar.css';

export type CanvasToolItem = {
  id: string;
  label: string;
  icon: ReactNode;
  shortcut?: string;
  showLabel?: boolean;
  disabled?: boolean;
};

export type CanvasToolAction = {
  id: string;
  label: string;
  icon: ReactNode;
  shortcut?: string;
  disabled?: boolean;
  showLabel?: boolean;
  active?: boolean;
  onClick: () => void;
};

export type CanvasToolbarProps = {
  tools?: CanvasToolItem[];
  activeTool?: string;
  onSelectTool?: (id: string) => void;
  /** Optional grouped sub-tools (e.g. shapes) that collapse into one button remembering the last choice. */
  shapeTools?: CanvasToolItem[];
  /** Optional secondary insert or utility actions separated by a hairline. */
  actions?: CanvasToolAction[];
  /** Optional undo/redo controls. */
  undo?: { onClick: () => void; disabled?: boolean; shortcut?: string };
  redo?: { onClick: () => void; disabled?: boolean; shortcut?: string };
  /** Optional compact status badge (e.g. zoom percentage "100%"). */
  statusText?: string;
  /** Trailing actions (e.g. Zoom out/in/Fit). */
  trailingActions?: CanvasToolAction[];
  /** Positioning mode inside a relative canvas host or inline. */
  placement?: 'floating' | 'top' | 'inline';
  /** Pill corner radius (0-25px, default 18px). */
  corner?: number;
  /** Enable single-key tool shortcuts + Cmd/Ctrl+Z undo/redo. */
  enableShortcuts?: boolean;
  ariaLabel?: string;
  className?: string;
};

export function CanvasToolbar({
  tools = [],
  activeTool,
  onSelectTool,
  shapeTools = [],
  actions = [],
  undo,
  redo,
  statusText,
  trailingActions = [],
  placement = 'floating',
  corner = 18,
  enableShortcuts = true,
  ariaLabel = 'Canvas toolbar',
  className = '',
}: CanvasToolbarProps) {
  const layoutGroupId = useId();
  const reduced = useReducedMotion();
  const rootRef = useRef<HTMLDivElement>(null);

  const [lastShapeId, setLastShapeId] = useState<string>(() => shapeTools[0]?.id ?? '');
  const [flyoutOpen, setFlyoutOpen] = useState(false);
  const [hoveredKey, setHoveredKey] = useState<string | null>(null);

  useEffect(() => {
    if (activeTool && shapeTools.some(item => item.id === activeTool)) {
      setLastShapeId(activeTool);
    }
  }, [activeTool, shapeTools]);

  useEffect(() => {
    if (!flyoutOpen) return;
    const onPointerDown = (event: PointerEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) {
        setFlyoutOpen(false);
      }
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setFlyoutOpen(false);
    };
    window.addEventListener('pointerdown', onPointerDown);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [flyoutOpen]);

  const selectShape = useCallback(
    (id: string) => {
      setLastShapeId(id);
      onSelectTool?.(id);
      setFlyoutOpen(false);
    },
    [onSelectTool],
  );

  useEffect(() => {
    if (!enableShortcuts) return;
    const onKeyDown = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable)
      ) {
        return;
      }

      const mod = event.metaKey || event.ctrlKey;
      const key = event.key.toLowerCase();

      if (mod && !event.altKey) {
        if (key === 'z' && !event.shiftKey && undo && !undo.disabled) {
          event.preventDefault();
          undo.onClick();
          return;
        }
        if (((key === 'z' && event.shiftKey) || key === 'y') && redo && !redo.disabled) {
          event.preventDefault();
          redo.onClick();
          return;
        }
        return;
      }

      if (event.altKey) return;

      const allSelectable = [...tools, ...shapeTools];
      const matchedTool = allSelectable.find(
        item => !item.disabled && item.shortcut && item.shortcut.toLowerCase() === key,
      );
      if (matchedTool && onSelectTool) {
        event.preventDefault();
        if (shapeTools.some(s => s.id === matchedTool.id)) {
          setLastShapeId(matchedTool.id);
        }
        onSelectTool(matchedTool.id);
        return;
      }

      const allActions = [...actions, ...trailingActions];
      const matchedAction = allActions.find(
        item => !item.disabled && item.shortcut && item.shortcut.toLowerCase() === key,
      );
      if (matchedAction) {
        event.preventDefault();
        matchedAction.onClick();
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [enableShortcuts, tools, shapeTools, actions, trailingActions, undo, redo, onSelectTool]);

  const currentShape = shapeTools.find(item => item.id === lastShapeId) ?? shapeTools[0] ?? null;
  const shapeGroupActive = Boolean(activeTool && shapeTools.some(item => item.id === activeTool));
  const clampedCorner = Math.max(0, Math.min(25, corner));

  const renderTooltip = (key: string, label: string, shortcut?: string) => (
    <AnimatePresence>
      {hoveredKey === key && !flyoutOpen ? (
        <motion.span
          className="pg-ct-tooltip"
          role="tooltip"
          initial={reduced ? { opacity: 1 } : { opacity: 0, y: 4, scale: 0.96 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          exit={reduced ? { opacity: 0 } : { opacity: 0, y: 3, scale: 0.96 }}
          transition={{ duration: reduced ? 0.01 : 0.14 }}
        >
          <span>{label}</span>
          {shortcut ? <kbd className="pg-ct-kbd">{shortcut}</kbd> : null}
        </motion.span>
      ) : null}
    </AnimatePresence>
  );

  return (
    <div
      ref={rootRef}
      className={`pg-ct-wrap pg-ct-wrap--${placement} ${className}`.trim()}
      style={{ '--pg-ct-radius': `${clampedCorner}px` } as CSSProperties}
    >
      <div className="pg-ct-pill" role="toolbar" aria-label={ariaLabel}>
        {(tools.length > 0 || currentShape) && (
          <div className="pg-ct-group" role="group" aria-label="Tools">
            {tools.map(item => {
              const isActive = activeTool === item.id;
              return (
                <div key={item.id} className="pg-ct-btn-shell">
                  <button
                    type="button"
                    className="pg-ct-btn"
                    data-active={isActive}
                    data-tool-id={item.id}
                    aria-pressed={isActive}
                    aria-label={item.shortcut ? `${item.label} (${item.shortcut})` : item.label}
                    disabled={item.disabled}
                    onClick={() => onSelectTool?.(item.id)}
                    onMouseEnter={() => setHoveredKey(`tool:${item.id}`)}
                    onMouseLeave={() => setHoveredKey(null)}
                    onFocus={() => setHoveredKey(`tool:${item.id}`)}
                    onBlur={() => setHoveredKey(null)}
                  >
                    {isActive && (
                      <motion.span
                        layoutId={`pg-ct-active-${layoutGroupId}`}
                        className="pg-ct-active-bg"
                        transition={
                          reduced
                            ? { duration: 0.01 }
                            : { type: 'spring', stiffness: 520, damping: 36, mass: 0.7 }
                        }
                      />
                    )}
                    <span className="pg-ct-icon" aria-hidden="true">
                      {item.icon}
                    </span>
                    {item.showLabel ? <span className="pg-ct-label">{item.label}</span> : null}
                  </button>
                  {renderTooltip(`tool:${item.id}`, item.label, item.shortcut)}
                </div>
              );
            })}

            {currentShape && (
              <div className="pg-ct-btn-shell">
                <button
                  type="button"
                  className="pg-ct-btn"
                  data-active={shapeGroupActive}
                  data-tool-id={currentShape.id}
                  aria-pressed={shapeGroupActive}
                  aria-haspopup="menu"
                  aria-expanded={flyoutOpen}
                  aria-label={`${currentShape.label}${currentShape.shortcut ? ` (${currentShape.shortcut})` : ''} — click again for more shapes`}
                  onClick={() => {
                    if (shapeGroupActive) {
                      setFlyoutOpen(open => !open);
                    } else {
                      selectShape(currentShape.id);
                    }
                  }}
                  onMouseEnter={() => setHoveredKey('tool:shape')}
                  onMouseLeave={() => setHoveredKey(null)}
                >
                  {shapeGroupActive && (
                    <motion.span
                      layoutId={`pg-ct-active-${layoutGroupId}`}
                      className="pg-ct-active-bg"
                      transition={
                        reduced
                          ? { duration: 0.01 }
                          : { type: 'spring', stiffness: 520, damping: 36, mass: 0.7 }
                      }
                    />
                  )}
                  <span className="pg-ct-icon" aria-hidden="true">
                    {currentShape.icon}
                  </span>
                  <span className="pg-ct-caret" aria-hidden="true" />
                </button>
                {shapeTools.length > 1 && (
                  <button
                    type="button"
                    className="pg-ct-flyout-trigger"
                    aria-label="Choose shape tool"
                    aria-expanded={flyoutOpen}
                    onClick={() => setFlyoutOpen(open => !open)}
                  >
                    <svg width="10" height="10" viewBox="0 0 10 10" fill="none" aria-hidden="true">
                      <path d="M2.5 4 5 6.5 7.5 4" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" />
                    </svg>
                  </button>
                )}
                {renderTooltip('tool:shape', `${currentShape.label} (Shapes)`, currentShape.shortcut)}

                <AnimatePresence>
                  {flyoutOpen && (
                    <motion.div
                      className="pg-ct-flyout"
                      role="menu"
                      aria-label="Shape tools"
                      initial={reduced ? { opacity: 1 } : { opacity: 0, y: 6, scale: 0.96 }}
                      animate={{ opacity: 1, y: 0, scale: 1 }}
                      exit={reduced ? { opacity: 0 } : { opacity: 0, y: 4, scale: 0.96 }}
                      transition={{ duration: reduced ? 0.01 : 0.16, ease: [0.22, 1, 0.36, 1] }}
                    >
                      {shapeTools.map(shape => (
                        <button
                          key={shape.id}
                          type="button"
                          role="menuitemradio"
                          aria-checked={currentShape.id === shape.id && shapeGroupActive}
                          className="pg-ct-flyout-item"
                          data-selected={currentShape.id === shape.id}
                          onClick={() => selectShape(shape.id)}
                        >
                          <span className="pg-ct-flyout-left">
                            <span className="pg-ct-icon" aria-hidden="true">
                              {shape.icon}
                            </span>
                            <span>{shape.label}</span>
                          </span>
                          {shape.shortcut ? <kbd className="pg-ct-kbd">{shape.shortcut}</kbd> : null}
                        </button>
                      ))}
                    </motion.div>
                  )}
                </AnimatePresence>
              </div>
            )}
          </div>
        )}

        {actions.length > 0 && (
          <>
            {(tools.length > 0 || currentShape) && <span className="pg-ct-divider" aria-hidden="true" />}
            <div className="pg-ct-group" role="group" aria-label="Insert and actions">
              {actions.map(action => (
                <div key={action.id} className="pg-ct-btn-shell">
                  <button
                    type="button"
                    className="pg-ct-btn"
                    data-active={action.active || undefined}
                    data-action-id={action.id}
                    aria-label={action.shortcut ? `${action.label} (${action.shortcut})` : action.label}
                    disabled={action.disabled}
                    onClick={action.onClick}
                    onMouseEnter={() => setHoveredKey(`act:${action.id}`)}
                    onMouseLeave={() => setHoveredKey(null)}
                    onFocus={() => setHoveredKey(`act:${action.id}`)}
                    onBlur={() => setHoveredKey(null)}
                  >
                    <span className="pg-ct-icon" aria-hidden="true">
                      {action.icon}
                    </span>
                    {action.showLabel ? <span className="pg-ct-label">{action.label}</span> : null}
                  </button>
                  {renderTooltip(`act:${action.id}`, action.label, action.shortcut)}
                </div>
              ))}
            </div>
          </>
        )}

        {(undo || redo) && (
          <>
            <span className="pg-ct-divider" aria-hidden="true" />
            <div className="pg-ct-group" role="group" aria-label="History">
              {undo && (
                <div className="pg-ct-btn-shell">
                  <button
                    type="button"
                    className="pg-ct-btn"
                    data-action-id="undo"
                    aria-label={`Undo (${undo.shortcut ?? '⌘Z'})`}
                    disabled={undo.disabled}
                    onClick={undo.onClick}
                    onMouseEnter={() => setHoveredKey('hist:undo')}
                    onMouseLeave={() => setHoveredKey(null)}
                  >
                    <span className="pg-ct-icon" aria-hidden="true">
                      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
                        <path d="M9 14 4 9l5-5" />
                        <path d="M4 9h10.5a5.5 5.5 0 0 1 5.5 5.5 5.5 5.5 0 0 1-5.5 5.5H11" />
                      </svg>
                    </span>
                  </button>
                  {renderTooltip('hist:undo', 'Undo', undo.shortcut ?? '⌘Z')}
                </div>
              )}
              {redo && (
                <div className="pg-ct-btn-shell">
                  <button
                    type="button"
                    className="pg-ct-btn"
                    data-action-id="redo"
                    aria-label={`Redo (${redo.shortcut ?? '⇧⌘Z'})`}
                    disabled={redo.disabled}
                    onClick={redo.onClick}
                    onMouseEnter={() => setHoveredKey('hist:redo')}
                    onMouseLeave={() => setHoveredKey(null)}
                  >
                    <span className="pg-ct-icon" aria-hidden="true">
                      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
                        <path d="m15 14 5-5-5-5" />
                        <path d="M20 9H9.5A5.5 5.5 0 0 0 4 14.5 5.5 5.5 0 0 0 9.5 20H13" />
                      </svg>
                    </span>
                  </button>
                  {renderTooltip('hist:redo', 'Redo', redo.shortcut ?? '⇧⌘Z')}
                </div>
              )}
            </div>
          </>
        )}

        {(statusText || trailingActions.length > 0) && (
          <>
            <span className="pg-ct-divider" aria-hidden="true" />
            <div className="pg-ct-group" role="group" aria-label="Viewport">
              {trailingActions.map(action => (
                <div key={action.id} className="pg-ct-btn-shell">
                  <button
                    type="button"
                    className="pg-ct-btn"
                    data-action-id={action.id}
                    aria-label={action.shortcut ? `${action.label} (${action.shortcut})` : action.label}
                    disabled={action.disabled}
                    onClick={action.onClick}
                    onMouseEnter={() => setHoveredKey(`trail:${action.id}`)}
                    onMouseLeave={() => setHoveredKey(null)}
                  >
                    <span className="pg-ct-icon" aria-hidden="true">
                      {action.icon}
                    </span>
                    {action.showLabel ? <span className="pg-ct-label">{action.label}</span> : null}
                  </button>
                  {renderTooltip(`trail:${action.id}`, action.label, action.shortcut)}
                </div>
              ))}
              {statusText ? <span className="pg-ct-badge">{statusText}</span> : null}
            </div>
          </>
        )}
      </div>
    </div>
  );
}

export default CanvasToolbar;
