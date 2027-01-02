'use client';

import type { ReactNode } from 'react';
import { ChevronLeft } from 'lucide-react';
import type { AccentInput } from '@/components/pagelm/page-kit';
import './toolpage.css';

// Shared chrome for the smaller study tools. The back button is hand-coded
// instead of using history.back() so opening a tool from a deep link still
// lands you in Studio and doesn't yeet you out of the app.
export default function ToolPage({
  back,
  backTo = { label: 'Studio', route: 'practice' },
  title,
  description,
  accent,
  icon,
  actions,
  children,
}: {
  back: () => void;
  backTo?: { label: string; route: string };
  title: string;
  description: string;
  accent?: AccentInput;
  icon?: ReactNode;
  actions?: ReactNode;
  children: ReactNode;
}) {
  void accent;
  void icon;
  return (
    <div className="tp" data-tool-page="">
      <header className="tp__bar">
        <button type="button" className="tp__back" data-route={backTo.route} onClick={back}>
          <ChevronLeft size={15} strokeWidth={1.7} aria-hidden="true" />
          <span>{backTo.label}</span>
        </button>
        <div className="tp__copy">
          <h1 className="tp__title">{title}</h1>
          <p className="tp__desc">{description}</p>
        </div>
        {actions ? <div className="tp__actions">{actions}</div> : null}
      </header>
      <div className="tp__body">{children}</div>
    </div>
  );
}
