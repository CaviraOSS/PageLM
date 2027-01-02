'use client';

import { useEffect, useState, type ComponentProps } from 'react';
import { createPortal } from 'react-dom';
import { Drawer } from './ui-kit/components/motion/drawer';

export default function WorkspaceDrawer({ scope, ...props }: ComponentProps<typeof Drawer> & { scope: string }) {
  const [host, setHost] = useState<HTMLElement | null>(null);
  useEffect(() => { setHost(document.querySelector('.lm-app') ?? document.body); }, []);
  return host && createPortal(
    <div className={`pagelm-ui ${scope}`} style={{ display: 'contents' }}><Drawer {...props} /></div>,
    host,
  );
}
