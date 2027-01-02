'use client';

import type { ReactNode } from 'react';
import { ChevronLeft } from 'lucide-react';
import { PageFrame, PageHeader, type AccentInput } from '@/components/pagelm/page-kit';

// Shared chrome for the smaller study tools. The back button is hand-coded
// instead of using history.back() so opening a tool from a deep link still
// lands you in Studio and doesn't yeet you out of the app.
export default function ToolPage({
  back,
  backTo = { label: 'Studio', route: 'practice' },
  title,
  description,
  accent = 'violet',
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
  return (
    <PageFrame accent={accent} className="pl-toolpage">
      <button type="button" className="pl-back" data-route={backTo.route} onClick={back}>
        <ChevronLeft size={14} strokeWidth={1.7} aria-hidden="true" /> {backTo.label}
      </button>
      <PageHeader kicker={backTo.label} title={title} lede={description} icon={icon} actions={actions} />
      {children}
    </PageFrame>
  );
}
