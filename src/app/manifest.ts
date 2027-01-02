import type { MetadataRoute } from 'next';

export default function manifest(): MetadataRoute.Manifest {
  return {
    id: '/',
    name: 'PageLM',
    short_name: 'PageLM',
    description: 'AI-powered learning workspace, STEM & visual studios, and connected study notebooks.',
    start_url: '/',
    scope: '/',
    display: 'standalone',
    display_override: ['window-controls-overlay', 'standalone', 'minimal-ui'],
    orientation: 'any',
    background_color: '#000000',
    theme_color: '#000000',
    categories: ['education', 'productivity', 'books'],
    icons: [
      {
        src: '/icons/icon-192.png',
        sizes: '192x192',
        type: 'image/png',
        purpose: 'any',
      },
      {
        src: '/icons/icon-512.png',
        sizes: '512x512',
        type: 'image/png',
        purpose: 'any',
      },
      {
        src: '/icons/icon-maskable-512.png',
        sizes: '512x512',
        type: 'image/png',
        purpose: 'maskable',
      },
    ],
    shortcuts: [
      {
        name: 'New Chat',
        short_name: 'New Chat',
        description: 'Open a new AI learning session',
        url: '/?new=1',
        icons: [{ src: '/icons/icon-192.png', sizes: '192x192', type: 'image/png' }],
      },
      {
        name: 'Studio',
        short_name: 'Studio',
        description: 'Launch PageLM Studio labs, slides, and practice tools',
        url: '/workspace/studio',
        icons: [{ src: '/icons/icon-192.png', sizes: '192x192', type: 'image/png' }],
      },
      {
        name: 'Sources',
        short_name: 'Sources',
        description: 'Browse and import study documents',
        url: '/workspace/sources',
        icons: [{ src: '/icons/icon-192.png', sizes: '192x192', type: 'image/png' }],
      },
      {
        name: 'Flashcards',
        short_name: 'Flashcards',
        description: 'Review spaced-repetition FSRS flashcards',
        url: '/workspace/flashcards',
        icons: [{ src: '/icons/icon-192.png', sizes: '192x192', type: 'image/png' }],
      },
    ],
  };
}
