'use client';

import type { ReactNode } from 'react';
import { ChevronLeft } from 'lucide-react';

// Shared chrome for the smaller study tools. The back button is hand-coded
// instead of using history.back() so opening a tool from a deep link still
// lands you in Studio and doesn't yeet you out of the app.
export default function ToolPage({
  back,
  backTo = { label: 'Studio', route: 'practice' },
  title,
  description,
  actions,
  children,
}: {
  back: () => void;
  backTo?: { label: string; route: string };
  title: string;
  description: string;
  actions?: ReactNode;
  children: ReactNode;
}) {
  return (
    <div className="page-scroll">
      <div className="page">
        <button type="button" className="wp-back" data-route={backTo.route} onClick={back}>
          <ChevronLeft size={14} strokeWidth={1.7} aria-hidden="true" /> {backTo.label}
        </button>

        <header className="page-head">
          <div>
            <h1>{title}</h1>
            <p>{description}</p>
          </div>
          {actions ? <div className="wp-actions">{actions}</div> : null}
        </header>

        {children}
      </div>
    </div>
  );
}
