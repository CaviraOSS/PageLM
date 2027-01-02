// Clean-room PageLM recreation inspired by the public Wensity UI "Empty State"
// primitive (https://ui.wensity.com/primitives/empty-state). No upstream source
// is copied; the markup, tokens and motion are original PageLM AMOLED code.
'use client';

import type { ReactNode } from 'react';
import './empty-state.css';

export function EmptyState({
  icon,
  title,
  description,
  action,
  footer,
  className,
}: {
  icon?: ReactNode;
  title: string;
  description?: string;
  action?: ReactNode;
  footer?: ReactNode;
  className?: string;
}) {
  return (
    <div className={`pl-empty${className ? ` ${className}` : ''}`} role="status">
      {icon ? <span className="pl-empty__icon" aria-hidden="true">{icon}</span> : null}
      <div className="pl-empty__copy">
        <p className="pl-empty__title">{title}</p>
        {description ? <p className="pl-empty__description">{description}</p> : null}
      </div>
      {action ? <div className="pl-empty__action">{action}</div> : null}
      {footer ? <div className="pl-empty__footer">{footer}</div> : null}
    </div>
  );
}

export default EmptyState;
