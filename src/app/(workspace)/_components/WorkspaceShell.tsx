'use client';

import {
  useEffect,
  useLayoutEffect,
  useState,
  type CSSProperties,
  type ReactNode,
} from 'react';
import { useRouter } from 'next/navigation';
import { workspacePath, workspaceDestination } from './routes';
import {
  Rail,
  WorkspaceBar,
  MobileNav,
  StudyDock,
  IslandStack,
  IslandMobile,
} from './Navigation';
import Script from 'next/script';
import Atmosphere from './Atmosphere';
import { useWorkspaceBridge, useWorkspaceModel } from './useWorkspaceBridge';

declare global {
  interface Window {
    __pagelmRoutes?: {
      navigate: (destination: string) => void;
      current: () => string;
    };
  }
}

// The one React shell that wraps every workspace route. Order of the <link>
// tags below matters: palettes and area overrides rely on it, so don't go
// "tidying" them into a different order. Also no Preflight, because Tailwind's
// reset would beat the living daylights out of the old styles.
export default function WorkspaceShell({ children }: { children: ReactNode }) {
  useWorkspaceBridge();
  const { navigation } = useWorkspaceModel();
  const router = useRouter();

  useLayoutEffect(() => {
    const routes = {
      navigate: (destination: string) => {
        const path = workspacePath(destination);
        if (location.pathname !== path || location.hash) {
          router.push(path, { scroll: false });
        }
      },
      current: () => workspaceDestination(location.pathname, location.hash),
    };

    window.__pagelmRoutes = routes;
    return () => {
      if (window.__pagelmRoutes === routes) delete window.__pagelmRoutes;
    };
  }, [router]);

  const [status, set_status] = useState<'loading' | 'ready' | 'error'>('loading');

  useEffect(() => {
    let cancelled = false;

    void import('../_runtime/runtime.generated.js')
      .then(runtime => {
        if (cancelled) return;
        runtime.initializeWorkspace();
        const restore = (
          window as typeof window & { __pagelm_restore?: () => void }
        ).__pagelm_restore;
        restore?.();
        set_status('ready');
      })
      .catch(error => {
        console.error('Workspace initialization failed', error);
        if (!cancelled) set_status('error');
      });

    return () => {
      cancelled = true;
    };
  }, []);

  return (
    <>
      <link rel="stylesheet" href="/assets/workspace/fonts.css" />
      <link rel="stylesheet" href="/assets/workspace/style.css" />
      <link rel="stylesheet" href="/assets/workspace/amoled.css" />
      <link rel="stylesheet" href="/assets/workspace/vendor/studio-ui.css" />
      <link rel="stylesheet" href="/assets/workspace/refine.css" />
      <link rel="stylesheet" href="/assets/workspace/areas/studio.css" />
      <link rel="stylesheet" href="/assets/workspace/areas/notes-planner.css" />
      <link rel="stylesheet" href="/assets/workspace/areas/smartnotes.css" />
      <link rel="stylesheet" href="/assets/workspace/areas/practice.css" />
      <link rel="stylesheet" href="/assets/workspace/areas/podcast.css" />

      <Atmosphere />

      <div className="app" id="app" inert={status !== 'ready'}>
        <button
          className="sidebar-scrim"
          data-action="sidebar-close"
          aria-label="Close navigation"
          hidden
        />
        <aside className="library-rail" id="rail" aria-label="Navigation">
          {navigation && <Rail model={navigation} />}
        </aside>
        <nav className="island-stack" id="islandStack" aria-label="Island navigation">
          {navigation && <IslandStack model={navigation} />}
        </nav>

        <div className="main-shell">
          <header className="workspace-bar" id="workspaceBar">
            {navigation && <WorkspaceBar model={navigation} />}
          </header>
          <main id="main" tabIndex={-1}>
            <div id="legacyPage" style={{ display: 'contents' }} />
            {children}
          </main>
          <nav className="mobile-nav" id="mobileNav" aria-label="Main navigation">
            {navigation && <MobileNav model={navigation} />}
          </nav>
          <nav className="study-dock" id="studyDock" aria-label="Dock navigation">
            {navigation && <StudyDock model={navigation} />}
          </nav>
          <nav className="island-mobile" id="islandMobile" aria-label="Island navigation">
            {navigation && <IslandMobile model={navigation} />}
          </nav>
        </div>
      </div>

      <div id="overlay" hidden>
        <section
          className="dialog"
          id="dialog"
          role="dialog"
          aria-modal="true"
          aria-label="PageLM"
        />
      </div>
      <div className="toast" id="toast" role="status" hidden />
      <input type="file" id="fileInput" multiple hidden />
      <input
        type="file"
        id="fontInput"
        accept=".ttf,.otf,.woff,.woff2"
        hidden
      />

      {status !== 'ready' && (
        <div
          id="workspaceLoading"
          role={status === 'error' ? 'alert' : 'status'}
        >
          {status === 'loading' && (
            <span className="pixel-loader" aria-hidden="true">
              {Array.from({ length: 25 }, (_, index) => (
                <i key={index} style={{ '--i': index } as CSSProperties} />
              ))}
            </span>
          )}
          <p>
            {status === 'error'
              ? 'The workspace could not load. Reload the page to try again.'
              : 'Loading workspace…'}
          </p>
        </div>
      )}

      <noscript>JavaScript is required to use PageLM.</noscript>

      {status === 'ready' && (
        <Script
          id="workspace-studio-ui"
          src="/assets/workspace/vendor/studio-ui.js"
          strategy="afterInteractive"
        />
      )}
    </>
  );
}
