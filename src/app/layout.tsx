import type { Metadata, Viewport } from 'next';
import { WORKSPACE_ROOT_CLASSES } from './(workspace)/_components/tailwind-root';

export const metadata: Metadata = {
  title: 'PageLM',
  description: 'A space for learning.',
  applicationName: 'PageLM',
  appleWebApp: {
    capable: true,
    statusBarStyle: 'black-translucent',
    title: 'PageLM',
  },
  icons: {
    icon: [
      { url: '/icons/icon-192.png', sizes: '192x192', type: 'image/png' },
      { url: '/icons/icon-512.png', sizes: '512x512', type: 'image/png' },
    ],
    apple: [{ url: '/icons/apple-touch-icon.png', sizes: '180x180', type: 'image/png' }],
  },
};

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  viewportFit: 'cover',
  interactiveWidget: 'resizes-content',
  themeColor: '#000000',
};

export default function layout({ children }: Readonly<{ children: React.ReactNode }>) {
  return <html lang="en" className={WORKSPACE_ROOT_CLASSES}><body>{children}</body></html>;
}
