import type { Metadata, Viewport } from 'next';

export const metadata: Metadata = {
  title: 'PageLM',
  description: 'A space for learning.'
};

export const viewport: Viewport = { width: 'device-width', initialScale: 1, viewportFit: 'cover', interactiveWidget: 'resizes-content', themeColor: '#050505' };

export default function layout({ children }: Readonly<{ children: React.ReactNode }>) {
  return <html lang="en"><body>{children}</body></html>;
}
