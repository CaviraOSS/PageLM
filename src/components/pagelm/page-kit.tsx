// Clean-room PageLM page composition kit inspired by the public Wensity UI
// catalogue (https://ui.wensity.com) and beUI's motion patterns. No upstream
// source code is copied; the markup below is original PageLM code.
'use client';

import type { CSSProperties, HTMLAttributes, ReactNode } from 'react';
import './page-kit.css';

export type AccentName =
  | 'violet' | 'fuchsia' | 'sky' | 'cyan' | 'teal' | 'emerald'
  | 'lime' | 'amber' | 'orange' | 'rose' | 'blue' | 'neutral';

export const ACCENTS: Record<AccentName, string> = {
  violet: '#a78bfa',
  fuchsia: '#e879f9',
  sky: '#38bdf8',
  cyan: '#22d3ee',
  teal: '#2dd4bf',
  emerald: '#34d399',
  lime: '#a3e635',
  amber: '#fbbf24',
  orange: '#fb923c',
  rose: '#fb7185',
  blue: '#60a5fa',
  neutral: '#e5e5e8',
};

export type AccentInput = AccentName | (string & {});

export function accentValue(accent?: AccentInput, fallback: AccentName = 'violet'): string {
  if (!accent) return ACCENTS[fallback];
  return (ACCENTS as Record<string, string>)[accent] ?? accent;
}

export function accentStyle(accent?: AccentInput, fallback: AccentName = 'violet'): CSSProperties {
  return { '--pl-accent': accentValue(accent, fallback) } as CSSProperties;
}

export function PageFrame({
  accent,
  width = 'default',
  className,
  children,
  ...rest
}: HTMLAttributes<HTMLDivElement> & { accent?: AccentInput; width?: 'default' | 'wide' | 'full' }) {
  return (
    <div
      className={`pl-page pl-page--${width}${className ? ` ${className}` : ''}`}
      style={{ ...accentStyle(accent), ...rest.style }}
    >
      <div className="pl-page__inner">{children}</div>
    </div>
  );
}

export function PageHeader({
  kicker,
  title,
  lede,
  icon,
  actions,
  children,
}: {
  kicker?: string;
  title: ReactNode;
  lede?: ReactNode;
  icon?: ReactNode;
  actions?: ReactNode;
  children?: ReactNode;
}) {
  return (
    <header className="pl-phead">
      <div className="pl-phead__copy">
        {kicker ? (
          <p className="pl-kicker">
            <i aria-hidden="true" />
            {kicker}
          </p>
        ) : null}
        <div className="pl-phead__titleline">
          {icon ? <span className="pl-icon-tile pl-icon-tile--lg" aria-hidden="true">{icon}</span> : null}
          <h1 className="pl-title">{title}</h1>
        </div>
        {lede ? <p className="pl-lede">{lede}</p> : null}
        {children}
      </div>
      {actions ? <div className="pl-phead__actions">{actions}</div> : null}
    </header>
  );
}

export function IconTile({
  accent,
  size = 'md',
  children,
  className,
}: {
  accent?: AccentInput;
  size?: 'sm' | 'md' | 'lg';
  children?: ReactNode;
  className?: string;
}) {
  return (
    <span
      className={`pl-icon-tile pl-icon-tile--${size}${className ? ` ${className}` : ''}`}
      style={accent ? accentStyle(accent) : undefined}
      aria-hidden="true"
    >
      {children}
    </span>
  );
}

export function Badge({
  accent,
  tone = 'soft',
  children,
  className,
}: {
  accent?: AccentInput;
  tone?: 'soft' | 'solid' | 'outline';
  children?: ReactNode;
  className?: string;
}) {
  return (
    <span
      className={`pl-badge pl-badge--${tone}${className ? ` ${className}` : ''}`}
      style={accent ? accentStyle(accent) : undefined}
    >
      {children}
    </span>
  );
}

export function Meter({
  value,
  max = 100,
  accent,
  label,
  className,
}: {
  value: number;
  max?: number;
  accent?: AccentInput;
  label?: string;
  className?: string;
}) {
  const ratio = max > 0 ? Math.max(0, Math.min(1, value / max)) : 0;
  return (
    <span
      role="progressbar"
      aria-label={label}
      aria-valuenow={value}
      aria-valuemin={0}
      aria-valuemax={max}
      className={`pl-meter${className ? ` ${className}` : ''}`}
      style={accent ? accentStyle(accent) : undefined}
    >
      <i style={{ transform: `scaleX(${ratio})` }} />
    </span>
  );
}

export function StatChip({
  label,
  value,
  accent,
}: {
  label: ReactNode;
  value: ReactNode;
  accent?: AccentInput;
}) {
  return (
    <div className="pl-stat" style={accent ? accentStyle(accent) : undefined}>
      <b className="am-tabular">{value}</b>
      <span>{label}</span>
    </div>
  );
}

export function SectionHeading({
  title,
  note,
  actions,
}: {
  title: ReactNode;
  note?: ReactNode;
  actions?: ReactNode;
}) {
  return (
    <div className="pl-shead">
      <div className="pl-shead__copy">
        <h2>{title}</h2>
        {note ? <p>{note}</p> : null}
      </div>
      {actions ? <div className="pl-shead__actions">{actions}</div> : null}
    </div>
  );
}

/** Flat hairline section — replaces every boxed card in the old tool layouts. */
export function Panel({
  accent,
  title,
  note,
  actions,
  className,
  children,
  ...rest
}: HTMLAttributes<HTMLElement> & {
  accent?: AccentInput;
  title?: ReactNode;
  note?: ReactNode;
  actions?: ReactNode;
}) {
  return (
    <section
      className={`pl-panel${className ? ` ${className}` : ''}`}
      style={accent ? accentStyle(accent) : rest.style}
      {...rest}
    >
      {title ? <SectionHeading title={title} note={note} actions={actions} /> : null}
      {children}
    </section>
  );
}

export function Toolbar({
  className,
  children,
  ...rest
}: HTMLAttributes<HTMLDivElement>) {
  return (
    <div className={`pl-row${className ? ` ${className}` : ''}`} {...rest}>
      {children}
    </div>
  );
}

export function Field({
  label,
  hint,
  children,
  className,
}: {
  label?: ReactNode;
  hint?: ReactNode;
  children?: ReactNode;
  className?: string;
}) {
  return (
    <label className={`pl-field${className ? ` ${className}` : ''}`}>
      {label ? <span className="pl-field__label">{label}</span> : null}
      {children}
      {hint ? <small className="pl-field__hint">{hint}</small> : null}
    </label>
  );
}

export function Notice({
  tone = 'info',
  children,
  className,
}: {
  tone?: 'info' | 'error' | 'success' | 'warn';
  children?: ReactNode;
  className?: string;
}) {
  const role = tone === 'error' || tone === 'warn' ? 'alert' : 'status';
  return (
    <p role={role} className={`pl-notice pl-notice--${tone}${className ? ` ${className}` : ''}`}>
      {children}
    </p>
  );
}

/** Two-column workspace split used by tool pages (primary + rail). */
export function Split({
  className,
  children,
}: {
  className?: string;
  children?: ReactNode;
}) {
  return <div className={`pl-split${className ? ` ${className}` : ''}`}>{children}</div>;
}
