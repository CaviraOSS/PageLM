'use client';

import { useLayoutEffect } from 'react';
import { flushSync } from 'react-dom';
import { createRoot, type Root } from 'react-dom/client';
import { Rail, WorkspaceBar, MobileNav, StudyDock, IslandStack, IslandMobile, type NavigationModel } from './Navigation';
import SessionsPage, { type SessionsModel } from './SessionsPage';
import StudioPage, { type StudioModel } from './StudioPage';

type WorkspaceBridge = {
  navigation: (model: NavigationModel) => void;
  sessions: (model: SessionsModel) => void;
  studio: (model: StudioModel) => void;
  clearPage: () => void;
};
declare global { interface Window { __pagelmWorkspace?: WorkspaceBridge } }

// Temporary, one-way render boundary while the other routes are migrated.
// Legacy business logic sends snapshots and actions, never HTML for these roots.
export function useWorkspaceBridge() {
  useLayoutEffect(() => {
    const roots = new Map<string, Root>();
    const root = (id: string) => {
      const previous = roots.get(id);
      if (previous) return previous;
      const host = document.getElementById(id);
      if (!host) throw new Error('Missing workspace root: '+id);
      const created = createRoot(host);
      roots.set(id, created);
      return created;
    };
    const clearPage = () => {
      const current = roots.get('main');
      if (!current) return;
      current.unmount();
      roots.delete('main');
    };
    const bridge: WorkspaceBridge = {
      navigation(model) {
        flushSync(() => {
          root('rail').render(<Rail model={model}/>);
          root('workspaceBar').render(<WorkspaceBar model={model}/>);
          root('mobileNav').render(<MobileNav model={model}/>);
          root('studyDock').render(<StudyDock model={model}/>);
          root('islandStack').render(<IslandStack model={model}/>);
          root('islandMobile').render(<IslandMobile model={model}/>);
        });
      },
      sessions(model) {
        flushSync(() => root('main').render(<SessionsPage model={model}/>));
      },
      studio(model) {
        flushSync(() => root('main').render(<StudioPage model={model}/>));
      },
      clearPage
    };
    window.__pagelmWorkspace = bridge;
    return () => {
      if (window.__pagelmWorkspace === bridge) delete window.__pagelmWorkspace;
      // Defer nested-root cleanup until the parent React commit has completed.
      queueMicrotask(() => { for (const entry of roots.values()) entry.unmount(); roots.clear(); });
    };
  }, []);
}
