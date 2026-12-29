'use client';
import type { ReactNode } from 'react';
import { Icon } from './Icon';
export default function ToolPage({ back, title, description, actions, children }: {
  back: () => void; title: string; description: string; actions?: ReactNode; children: ReactNode;
}) {
  return <div className="page-scroll"><div className="page">
    <button type="button" className="backlink" data-route="practice" onClick={event=>{event.stopPropagation();event.nativeEvent.stopImmediatePropagation();back();}}><Icon name="left" size={17}/> Studio</button>
    <div className="page-head"><div><h1>{title}</h1><p>{description}</p></div>{actions}</div>
    {children}
  </div></div>;
}
