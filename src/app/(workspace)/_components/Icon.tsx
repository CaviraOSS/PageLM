import type { ReactNode } from 'react';

// Hand-drawn little line icons. Apparently nobody wanted an icon dependency,
// so here's a pile of SVG paths instead. Fuck it, it works and it's tiny.
const glyphs: Record<string, ReactNode> = {
  send: <path d="M12 20V4m-7 7 7-7 7 7" />,
  brain: <><path d="M12 5a3 3 0 0 0-6-.2A4 4 0 0 0 4 12a4 4 0 0 0 2 6.8A3 3 0 0 0 12 19V5Zm0 0a3 3 0 0 1 6-.2A4 4 0 0 1 20 12a4 4 0 0 1-2 6.8A3 3 0 0 1 12 19" /><path d="M6 8a4 4 0 0 0 3 3m9-3a4 4 0 0 1-3 3" /></>,
  globe: <><circle cx="12" cy="12" r="9" /><path d="M3 12h18M12 3a15 15 0 0 0 0 18 15 15 0 0 0 0-18Z" /></>,
  home: (
    <>
      <path d="m3 10 9-7 9 7v10h-6v-6H9v6H3Z" />
    </>
  ),
  book: (
    <>
      <path d="M5 4h11a3 3 0 0 1 3 3v13H7a2 2 0 0 0-2 2V4Z" />
      <path d="M5 19a2 2 0 0 1 2-2h12" />
    </>
  ),
  folder: (
    <>
      <path d="M3 6a2 2 0 0 1 2-2h5l2 2h7a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2Z" />
    </>
  ),
  studio: (
    <>
      <rect x="4" y="4" width="6" height="6" rx="1.3" />
      <rect x="14" y="4" width="6" height="6" rx="1.3" />
      <rect x="4" y="14" width="6" height="6" rx="1.3" />
      <rect x="14" y="14" width="6" height="6" rx="1.3" />
    </>
  ),
  learn: (
    <>
      <path d="M5 5h14a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H9l-5 3v-4a2 2 0 0 1-2-2V7a2 2 0 0 1 3-2Z" />
      <path d="M7 10h10M7 13h6" />
    </>
  ),
  library: (
    <>
      <path d="M4 4h6v16H4zM10 6h5v14h-5m5-15 4-1 4 15-4 1Z" />
    </>
  ),
  practice: (
    <>
      <rect x="4" y="3" width="12" height="16" rx="3" />
      <path d="M16 6h3a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H9a2 2 0 0 1-2-2M7 10l2 2 4-5" />
    </>
  ),
  history: (
    <>
      <path d="M3 11a9 9 0 1 1 3 7M3 5v6h6m3-4v5l3 2" />
    </>
  ),
  search: (
    <>
      <circle cx="10.5" cy="10.5" r="6.5" />
      <path d="m16 16 5 5" />
    </>
  ),
  settings: (
    <>
      <path d="M4 7h16M4 17h16" />
      <circle cx="9" cy="7" r="2.5" fill="#141414" />
      <circle cx="15" cy="17" r="2.5" fill="#141414" />
    </>
  ),
  panel: (
    <>
      <rect x="3" y="4" width="18" height="16" rx="3" />
      <path d="M15 4v16" />
    </>
  ),
  plus: (
    <>
      <path d="M12 5v14M5 12h14" />
    </>
  ),
  up: (
    <>
      <path d="M12 19V5m-6 6 6-6 6 6" />
    </>
  ),
  right: (
    <>
      <path d="M4 12h16m-6-6 6 6-6 6" />
    </>
  ),
  left: (
    <>
      <path d="M20 12H4m6-6-6 6 6 6" />
    </>
  ),
  chevron: (
    <>
      <path d="m9 6 6 6-6 6" />
    </>
  ),
  down: (
    <>
      <path d="m6 9 6 6 6-6" />
    </>
  ),
  file: (
    <>
      <path d="M6 3h8l4 4v14H6Z M14 3v5h4M9 12h6m-6 4h6" />
    </>
  ),
  card: (
    <>
      <rect x="6" y="6" width="14" height="15" rx="3" />
      <path d="M16 3H5a2 2 0 0 0-2 2v12m7-4h6" />
    </>
  ),
  quiz: (
    <>
      <path d="m4 6 2 2 3-4m-5 9 2 2 3-4m3-4h8m-8 7h8m-8 6h8" />
    </>
  ),
  notes: (
    <>
      <rect x="4" y="3" width="16" height="18" rx="3" />
      <path d="M8 8h8M8 12h8M8 16h5" />
    </>
  ),
  info: (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="M12 11v5m0-9v.1" />
    </>
  ),
  close: (
    <>
      <path d="m6 6 12 12M18 6 6 18" />
    </>
  ),
  check: (
    <>
      <path d="m5 12 4 4L19 6" />
    </>
  ),
  copy: (
    <>
      <rect x="8" y="8" width="12" height="12" rx="2" />
      <path d="M16 8V5a2 2 0 0 0-2-2H5a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h3" />
    </>
  ),
  audio: (
    <>
      <path d="M4 14v-4m4 8V6m4 15V3m4 15V6m4 8v-4" />
    </>
  ),
  clock: (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="M12 6v6l4 2" />
    </>
  ),
  map: (
    <>
      <rect x="9" y="3" width="6" height="5" rx="1" />
      <rect x="3" y="16" width="6" height="5" rx="1" />
      <rect x="15" y="16" width="6" height="5" rx="1" />
      <path d="M12 8v4m-6 4v-4h12v4" />
    </>
  ),
  mic: (
    <>
      <rect x="9" y="3" width="6" height="12" rx="3" />
      <path d="M5 11v1a7 7 0 0 0 14 0v-1m-7 8v3m-3 0h6" />
    </>
  ),
  play: (
    <>
      <path d="m7 4 14 8-14 8Z" />
    </>
  ),
  pause: (
    <>
      <path d="M8 5v14m8-14v14" />
    </>
  ),
  trash: (
    <>
      <path d="M4 6h16M9 6V3h6v3m3 0-1 15H7L6 6m4 4v7m4-7v7" />
    </>
  ),
  download: (
    <>
      <path d="M12 3v12m-5-5 5 5 5-5M4 17v4h16v-4" />
    </>
  ),
  edit: (
    <>
      <path d="m4 16 12-12 4 4L8 20H4Zm9-9 4 4" />
    </>
  ),
  bookmark: (
    <>
      <path d="M6 4h12a1 1 0 0 1 1 1v15l-7-4.5L5 20V5a1 1 0 0 1 1-1Z" />
    </>
  ),
  bookmarkFill: (
    <>
      <path d="M6 4h12a1 1 0 0 1 1 1v15l-7-4.5L5 20V5a1 1 0 0 1 1-1Z" fill="currentColor" />
    </>
  ),
  volume: (
    <>
      <path d="M11 5 6 9H3v6h3l5 4V5Z" />
      <path d="M15.5 8.5a5 5 0 0 1 0 7M18.5 6a8.5 8.5 0 0 1 0 12" />
    </>
  ),
  mute: (
    <>
      <path d="M11 5 6 9H3v6h3l5 4V5Z" />
      <path d="m16 9 5 6m0-6-5 6" />
    </>
  ),
  chapters: (
    <>
      <path d="M4 6h16M4 12h11M4 18h14" />
      <circle cx="19" cy="12" r="1.5" fill="currentColor" />
    </>
  ),
  focus: (
    <>
      <path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5" />
    </>
  ),
  skipPrev: (
    <>
      <path d="M6 5v14M18 6l-9 6 9 6V6Z" />
    </>
  ),
  skipNext: (
    <>
      <path d="M18 5v14M6 6l9 6-9 6V6Z" />
    </>
  ),
  slides: (
    <>
      <rect x="3" y="4" width="18" height="12" rx="2" />
      <path d="M8 20h8M12 16v4M7 9h5M7 12h9" />
    </>
  ),
  infographics: (
    <>
      <rect x="3" y="3" width="18" height="18" rx="2.5" />
      <path d="M8 16v-4m4 4V8m4 8v-6" />
    </>
  ),
  whiteboard: (
    <>
      <rect x="3" y="4" width="18" height="15" rx="2.5" />
      <path d="M7 14c2.5-4 4.5 2 7-2s2.5-2 3-3" />
      <circle cx="8" cy="8.5" r="1.2" />
    </>
  ),
  atlas: (
    <>
      <circle cx="6" cy="7" r="2.2" />
      <circle cx="18" cy="7" r="2.2" />
      <circle cx="12" cy="17.5" r="2.4" />
      <path d="M8 8.2 10.6 15.6M16 8.2l-2.6 7.4M8.2 7h7.6" />
    </>
  ),
  assignments: (
    <>
      <rect x="5" y="3.5" width="14" height="17" rx="2.2" />
      <path d="M9 8h6M9 12h6M9 16h4" />
    </>
  ),
  courses: (
    <>
      <path d="m12 4 9 4.5-9 4.5-9-4.5L12 4Z" />
      <path d="M6 10.8v5.2c0 1.6 2.7 3 6 3s6-1.4 6-3v-5.2" />
    </>
  ),
  viva: (
    <>
      <path d="M12 3a3 3 0 0 0-3 3v5a3 3 0 0 0 6 0V6a3 3 0 0 0-3-3Z" />
      <path d="M6 10.5a6 6 0 0 0 12 0M12 16.5V20m-3 0h6" />
    </>
  ),
  math: (
    <>
      <path d="M4 18h6l4-12h6M14 11l5 6m0-6-5 6" />
    </>
  ),
  code: (
    <>
      <path d="m8 8-4 4 4 4m8-8 4 4-4 4M14 5l-4 14" />
    </>
  ),
  evaluator: (
    <>
      <rect x="4" y="3.5" width="16" height="17" rx="2.5" />
      <path d="m8.5 11.5 2.3 2.3 4.7-4.8M8.5 16.5h7" />
    </>
  ),
  collab: (
    <>
      <circle cx="9" cy="8.5" r="3" />
      <circle cx="16.5" cy="9.5" r="2.3" />
      <path d="M3.8 18.5c.6-2.9 2.7-4.5 5.2-4.5s4.6 1.6 5.2 4.5M15 14.5c2.1.2 3.7 1.5 4.2 4" />
    </>
  ),
  share: (
    <>
      <circle cx="18" cy="5" r="2.4" />
      <circle cx="6" cy="12" r="2.4" />
      <circle cx="18" cy="19" r="2.4" />
      <path d="m8.2 10.8 7.6-4.5M8.2 13.2l7.6 4.5" />
    </>
  ),
  spark: (
    <>
      <path d="m12 3 2.1 6.1L20 11.2l-5.9 2.1L12 19.5l-2.1-6.2L4 11.2l5.9-2.1L12 3Z" />
    </>
  ),
  windowMin: <path d="M5 12h14" />,
  windowMax: <rect x="5" y="5" width="14" height="14" rx="1.6" />,
  windowClose: <path d="m6 6 12 12M18 6 6 18" />,
};

export function Icon({ name, size = 20 }: { name: string; size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.65"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {glyphs[name] ?? glyphs.file}
    </svg>
  );
}

export function Mark({ size = 29 }: { size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 32 32"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M16 26V8C12 5 7 4 3 6v17c4-2 9-1 13 3Zm0 0V8c4-3 9-4 13-2v17c-4-2-9-1-13 3Z" />
      <path d="M7 11c2-.2 4 .3 6 1M19 12c2-.7 4-1.2 6-1" />
    </svg>
  );
}
