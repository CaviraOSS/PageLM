'use client';

import { useLayoutEffect, useSyncExternalStore } from 'react';
import { flushSync } from 'react-dom';
import type { NavigationModel } from './Navigation';
import type { SessionsModel } from '../workspace/sessions/SessionsPage';
import type { StudioModel } from '../workspace/studio/StudioPage';
import type { TranscribeModel } from '../workspace/transcribe/TranscribePage';
import type { CompanionModel } from '../workspace/study-companion/CompanionPage';
import type { QuizModel } from '../workspace/quiz/QuizPage';
import type { MindmapModel } from '../workspace/mindmap/MindmapPage';
import type { PodcastModel } from '../workspace/podcast/PodcastPage';
import type { ExamModel } from '../workspace/exam/types';

type PageModel =
  | { route: 'history'; model: SessionsModel }
  | { route: 'practice'; model: StudioModel }
  | { route: 'transcript'; model: TranscribeModel }
  | { route: 'companion'; model: CompanionModel }
  | { route: 'quiz'; model: QuizModel }
  | { route: 'mindmap'; model: MindmapModel }
  | { route: 'podcast'; model: PodcastModel }
  | { route: 'exam'; model: ExamModel };

type Snapshot = {
  navigation: NavigationModel | null;
  page: PageModel | null;
};

type WorkspaceBridge = {
  navigation: (model: NavigationModel) => void;
  sessions: (model: SessionsModel) => void;
  studio: (model: StudioModel) => void;
  transcribe: (model: TranscribeModel) => void;
  companion: (model: CompanionModel) => void;
  quiz: (model: QuizModel) => void;
  mindmap: (model: MindmapModel) => void;
  podcast: (model: PodcastModel) => void;
  exam: (model: ExamModel) => void;
  clearPage: () => void;
};

declare global {
  interface Window {
    __pagelmWorkspace?: WorkspaceBridge;
  }
}

const initial: Snapshot = { navigation: null, page: null };
let snapshot = initial;
const subscribers = new Set<() => void>();

function subscribe(callback: () => void) {
  subscribers.add(callback);
  return () => {
    subscribers.delete(callback);
  };
}

function publish(next: Snapshot) {
  snapshot = next;
  // flushSync on purpose: the imperative legacy runtime expects React handlers
  // to exist as soon as it sets a model. Async batching makes it race itself.
  flushSync(() => {
    subscribers.forEach(callback => callback());
  });
}

export function useWorkspaceModel() {
  return useSyncExternalStore(
    subscribe,
    () => snapshot,
    () => initial,
  );
}

type PageModels = {
  [P in PageModel as P['route']]: P['model'];
};

export function usePageModel<R extends keyof PageModels>(
  route: R,
): PageModels[R] | null {
  const { page, navigation } = useWorkspaceModel();
  if (page?.route !== route || navigation?.route !== route) return null;
  return page.model as PageModels[R];
}

/**
 * Compatibility boundary for the remaining imperative business logic. React
 * owns all navigation and migrated page content in a single Next.js tree.
 *
 * yeah idk wtf does this do claude wrote it — basically the old app.js/live.js
 * people poke models into window.__pagelmWorkspace, we store them in a tiny
 * external store, and React renders them. Also nukes the legacy page DOM
 * whenever React takes a route over, otherwise you get double-rendered shit.
 */
export function useWorkspaceBridge() {
  useLayoutEffect(() => {
    const show = (page: PageModel) => {
      const legacy = document.getElementById('legacyPage');
      if (legacy?.hasChildNodes()) legacy.replaceChildren();
      publish({ ...snapshot, page });
    };

    const bridge: WorkspaceBridge = {
      navigation: model => publish({ ...snapshot, navigation: model }),
      sessions: model => show({ route: 'history', model }),
      studio: model => show({ route: 'practice', model }),
      transcribe: model => show({ route: 'transcript', model }),
      companion: model => show({ route: 'companion', model }),
      quiz: model => show({ route: 'quiz', model }),
      mindmap: model => show({ route: 'mindmap', model }),
      podcast: model => show({ route: 'podcast', model }),
      exam: model => show({ route: 'exam', model }),
      clearPage: () => {
        if (snapshot.page) publish({ ...snapshot, page: null });
      },
    };

    window.__pagelmWorkspace = bridge;

    return () => {
      if (window.__pagelmWorkspace === bridge) {
        delete window.__pagelmWorkspace;
      }
      snapshot = initial;
    };
  }, []);
}
