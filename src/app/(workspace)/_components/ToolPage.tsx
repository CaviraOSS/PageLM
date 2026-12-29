'use client';

import type { MouseEvent, ReactNode } from 'react';
import { Icon } from './Icon';

// Shared chrome for the smaller study tools. The back button is hand-coded
// instead of using history.back() so opening a tool from a deep link still
// lands you in Studio and doesn't yeet you out of the app.
export default function ToolPage({
  back,
  title,
  description,
  actions,
  children,
}: {
  back: () => void;
  title: string;
  description: string;
  actions?: ReactNode;
  children: ReactNode;
}) {
  const goBack = (event: MouseEvent<HTMLButtonElement>) => {
    // Same stop-the-old-document-listener dance as NavButton.
    event.stopPropagation();
    event.nativeEvent.stopImmediatePropagation();
    back();
  };

  return (
    <div className="page-scroll">
      <div className="page">
        <button
          type="button"
          className="backlink"
          data-route="practice"
          onClick={goBack}
        >
          <Icon name="left" size={17} /> Studio
        </button>

        <div className="page-head">
          <div>
            <h1>{title}</h1>
            <p>{description}</p>
          </div>
          {actions}
        </div>

        {children}
      </div>
    </div>
  );
}
