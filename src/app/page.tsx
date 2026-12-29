'use client';

import { useState, type CSSProperties } from 'react';
import Script from 'next/script';
import Atmosphere from './workspace/Atmosphere';
import { useWorkspaceBridge } from './workspace/useWorkspaceBridge';

export default function page() {
  useWorkspaceBridge();
  const [loaded, set_loaded] = useState(false);
  const [liveLoaded, set_live_loaded] = useState(false);
  const [status, set_status] = useState<'loading' | 'ready' | 'error'>('loading');
  return <>
    <link rel="stylesheet" href="/workspace-preview/fonts.css" />
    <link rel="stylesheet" href="/workspace-preview/style.css" />
    <link rel="stylesheet" href="/workspace-preview/amoled.css" />
    <link rel="stylesheet" href="/workspace-preview/vendor/studio-ui.css" />
    <link rel="stylesheet" href="/workspace-preview/refine.css" />
    <link rel="stylesheet" href="/workspace-preview/areas/studio.css" />
    <link rel="stylesheet" href="/workspace-preview/areas/notes-planner.css" />
    <link rel="stylesheet" href="/workspace-preview/areas/smartnotes.css" />
    <link rel="stylesheet" href="/workspace-preview/areas/practice.css" />
    <Atmosphere />
    <div className="app" id="app" inert={status !== 'ready'}>
      <button className="sidebar-scrim" data-action="sidebar-close" aria-label="Close navigation" hidden />
      <aside className="library-rail" id="rail" aria-label="Navigation" />
      <nav className="island-stack" id="islandStack" aria-label="Island navigation" />
      <div className="main-shell">
        <header className="workspace-bar" id="workspaceBar" />
        <main id="main" tabIndex={-1} />
        <nav className="mobile-nav" id="mobileNav" aria-label="Main navigation" />
        <nav className="study-dock" id="studyDock" aria-label="Dock navigation" />
        <nav className="island-mobile" id="islandMobile" aria-label="Island navigation" />
      </div>
    </div>
    <div id="overlay" hidden><section className="dialog" id="dialog" role="dialog" aria-modal="true" aria-label="PageLM" /></div>
    <div className="toast" id="toast" role="status" hidden />
    <input type="file" id="fileInput" multiple hidden />
    <input type="file" id="fontInput" accept=".ttf,.otf,.woff,.woff2" hidden />
    {status !== 'ready' && <div id="workspaceLoading" role={status === 'error' ? 'alert' : 'status'}>
      {status === 'loading' && <span className="pixel-loader" aria-hidden="true">{Array.from({ length: 25 }, (_, index) => <i key={index} style={{ '--i': index } as CSSProperties} />)}</span>}
      <p>{status === 'error' ? 'The workspace could not load. Reload the page to try again.' : 'Loading workspace…'}</p>
    </div>}
    <noscript>JavaScript is required to use PageLM.</noscript>
    <Script id="workspace-core" src="/workspace-preview/app.js" strategy="afterInteractive" onReady={() => set_loaded(true)} onError={() => set_status('error')} />
    {loaded && <Script id="workspace-live" src="/workspace-preview/live.js" strategy="afterInteractive" onReady={() => set_live_loaded(true)} onError={() => set_status('error')} />}
    {liveLoaded && <Script id="workspace-amoled" src="/workspace-preview/amoled.js" strategy="afterInteractive" onReady={() => {
      const restore = (window as typeof window & { __pagelm_restore?: () => void }).__pagelm_restore;
      if (restore) queueMicrotask(() => { restore(); set_status('ready'); }); else set_status('error');
    }} onError={() => set_status('error')} />}
    {status === 'ready' && <Script id="workspace-studio-ui" src="/workspace-preview/vendor/studio-ui.js" strategy="afterInteractive" />}
  </>;
}
