// LineSidebar — original clean-room PageLM component.
// Built from observing the Bencho Line Sidebar interaction spec
// (https://bencho.dev/blocks/line-sidebar, Bencho Pro — no upstream source copied).
// Observable behaviour matched:
// - Articulated ruler TOC anchored to real document headings: each heading draws a fine
//   horizontal tick scaled by heading level (H1/H2/H3) that smoothly lengthens under
//   pointer proximity while nearby labels lean in and brighten.
// - Active heading tick uses the active PageLM accent.
// - Full keyboard navigation (real anchor buttons, aria-current="location"), explicit
//   accessible Outline toggle so headings are always readable without hover, and
//   reduced-motion stillness.
'use client';

import { useState } from 'react';
import { useReducedMotion } from 'motion/react';
import { ListTree } from 'lucide-react';

export type LineSidebarHeading = {
  id: string;
  level: 1 | 2 | 3;
  text: string;
  collapsed?: boolean;
};

export type LineSidebarProps = {
  headings: readonly LineSidebarHeading[];
  activeId?: string;
  onSelect: (id: string) => void;
  title?: string;
  defaultExpanded?: boolean;
  className?: string;
};

const LINE_SIDEBAR_CSS = `
.plm-lsb {
  display: flex;
  flex-direction: column;
  gap: 8px;
  min-width: 0;
}
.plm-lsb-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  padding: 0 2px 6px;
  border-bottom: 1px solid rgba(255, 255, 255, 0.08);
}
.plm-lsb-title {
  font-size: 11px;
  font-weight: 600;
  letter-spacing: 0.08em;
  text-transform: uppercase;
  color: #8b8b97;
}
.plm-lsb-mode {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  height: 24px;
  padding: 0 7px;
  border-radius: 6px;
  border: 1px solid rgba(255, 255, 255, 0.09);
  background: transparent;
  color: #a1a1ae;
  font-size: 11px;
  cursor: pointer;
  transition: color 140ms ease, border-color 140ms ease, background-color 140ms ease;
}
.plm-lsb-mode:hover {
  color: #ffffff;
  border-color: rgba(255, 255, 255, 0.2);
  background: rgba(255, 255, 255, 0.05);
}
.plm-lsb-list {
  list-style: none;
  margin: 0;
  padding: 2px 0;
  display: flex;
  flex-direction: column;
  gap: 2px;
}
.plm-lsb-btn {
  width: 100%;
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 6px 4px;
  border: 0;
  border-radius: 7px;
  background: transparent;
  color: #8d8d9a;
  text-align: left;
  cursor: pointer;
  transition: color 160ms ease, background-color 160ms ease;
}
.plm-lsb-btn:hover,
.plm-lsb-btn:focus-visible {
  color: #f5f5fa;
  background: rgba(255, 255, 255, 0.04);
  outline: none;
}
.plm-lsb-btn:focus-visible {
  box-shadow: inset 0 0 0 1px var(--lm-ember, #b8c7ff);
}
.plm-lsb-btn[aria-current="location"] {
  color: #ffffff;
}
.plm-lsb-tick {
  flex: none;
  height: 2px;
  border-radius: 99px;
  background: rgba(255, 255, 255, 0.26);
  transition:
    width 200ms cubic-bezier(0.22, 1, 0.36, 1),
    background-color 160ms ease,
    opacity 160ms ease;
}
.plm-lsb-btn[aria-current="location"] .plm-lsb-tick {
  background: #ffffff;
  opacity: 1;
}
.plm-lsb-label {
  min-width: 0;
  flex: 1;
  font-size: 12.5px;
  line-height: 1.3;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
  transition:
    opacity 180ms ease,
    transform 200ms cubic-bezier(0.22, 1, 0.36, 1),
    color 160ms ease;
}
.plm-lsb-btn[data-level="2"] .plm-lsb-label {
  font-size: 12px;
}
.plm-lsb-btn[data-level="3"] .plm-lsb-label {
  font-size: 11.5px;
}
.plm-lsb-empty {
  margin: 4px 2px;
  font-size: 12px;
  line-height: 1.45;
  color: #7e7e8b;
}
`;

export function LineSidebar({
  headings,
  activeId,
  onSelect,
  title = 'Outline',
  defaultExpanded = true,
  className = '',
}: LineSidebarProps) {
  const reduced = useReducedMotion();
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);
  const [showLabels, setShowLabels] = useState(defaultExpanded);

  return (
    <nav
      className={`plm-lsb${className ? ` ${className}` : ''}`}
      aria-label="Document section outline"
      onMouseLeave={() => setHoveredIdx(null)}
    >
      <style>{LINE_SIDEBAR_CSS}</style>
      <div className="plm-lsb-head">
        <span className="plm-lsb-title">{title}</span>
        {headings.length > 0 && (
          <button
            type="button"
            className="plm-lsb-mode"
            aria-pressed={showLabels}
            onClick={() => setShowLabels(v => !v)}
            title={showLabels ? 'Switch to compact ruler ticks' : 'Show full heading outline'}
          >
            <ListTree size={12} aria-hidden="true" />
            <span>{showLabels ? 'Ruler' : 'Labels'}</span>
          </button>
        )}
      </div>

      {headings.length === 0 ? (
        <p className="plm-lsb-empty">Add a Heading block to build the section ruler.</p>
      ) : (
        <ol className="plm-lsb-list">
          {headings.map((item, idx) => {
            const isActive = activeId === item.id;
            const dist = hoveredIdx === null ? 99 : Math.abs(hoveredIdx - idx);
            const proximity = reduced ? 0 : Math.exp(-(dist * dist) / 2.6);
            const baseWidth = item.level === 1 ? 20 : item.level === 2 ? 14 : 9;
            const extraWidth = isActive ? 10 : Math.round(proximity * 14);
            const tickWidth = baseWidth + extraWidth;
            const labelVisible = showLabels || isActive || dist <= 2;
            const labelShift = !reduced && hoveredIdx !== null && dist <= 2 ? Math.round(proximity * 4) : 0;

            return (
              <li key={item.id}>
                <button
                  type="button"
                  className="plm-lsb-btn"
                  data-level={item.level}
                  aria-current={isActive ? 'location' : undefined}
                  title={item.text}
                  onMouseEnter={() => setHoveredIdx(idx)}
                  onFocus={() => setHoveredIdx(idx)}
                  onClick={() => onSelect(item.id)}
                >
                  <span
                    className="plm-lsb-tick"
                    aria-hidden="true"
                    style={{
                      width: `${tickWidth}px`,
                      opacity: isActive ? 1 : 0.35 + proximity * 0.6,
                    }}
                  />
                  <span
                    className="plm-lsb-label"
                    style={{
                      opacity: labelVisible ? (isActive ? 1 : 0.72 + proximity * 0.28) : 0.38,
                      transform: labelShift ? `translateX(${labelShift}px)` : undefined,
                      paddingLeft: item.level === 3 ? '8px' : item.level === 2 ? '4px' : '0px',
                    }}
                  >
                    {item.collapsed ? '▸ ' : ''}
                    {item.text}
                  </span>
                </button>
              </li>
            );
          })}
        </ol>
      )}
    </nav>
  );
}

export default LineSidebar;
