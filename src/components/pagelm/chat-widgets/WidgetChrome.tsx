'use client';

import type { ReactNode } from 'react';

export function WidgetShell({
  kicker,
  title,
  subtitle,
  actions,
  children,
  className = '',
}: {
  kicker: string;
  title: string;
  subtitle?: string;
  actions?: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  return (
    <div className={`cw-root pagelm-ui ${className}`.trim()} aria-label={`${kicker}: ${title}`}>
      <header className="cw-head">
        <div className="cw-head-copy">
          <span className="cw-kicker">{kicker}</span>
          <h4 className="cw-title">{title}</h4>
          {subtitle ? <p className="cw-subtitle">{subtitle}</p> : null}
        </div>
        {actions ? <div className="cw-head-actions">{actions}</div> : null}
      </header>
      {children}
    </div>
  );
}

export function WidgetChip({ children }: { children: ReactNode }) {
  return <span className="cw-chip">{children}</span>;
}
