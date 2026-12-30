'use client';

import type { WorkspaceRoute } from './routes';
import { useWorkspaceModel } from './useWorkspaceBridge';
import SessionsPage from '../workspace/sessions/SessionsPage';
import TranscribePage from '../workspace/transcribe/TranscribePage';
import CompanionPage from '../workspace/study-companion/CompanionPage';
import QuizPage from '../workspace/quiz/QuizPage';
import MindmapPage from '../workspace/mindmap/MindmapPage';
import PodcastPage from '../workspace/podcast/PodcastPage';
import ExamPage from '../workspace/exam/ExamPage';
import StudioPage from '../workspace/studio/StudioPage';

// Each App Router page selects its own content. The old hash entry point can
// temporarily display the same snapshot until its canonical route is reached.
// Honestly this routing handoff is a bit of a shit show, but it keeps deep
// links working while the lazy runtime catches up.
export default function WorkspacePage({ route }: { route: WorkspaceRoute }) {
  const { page, navigation } = useWorkspaceModel();
  if (!page || navigation?.route !== page.route) return null;
  if (route !== page.route && route !== 'learn') return null;

  switch (page.route) {
    case 'history':
      return <SessionsPage model={page.model} />;
    case 'practice':
      return <StudioPage model={page.model} />;
    case 'transcript':
      return <TranscribePage model={page.model} />;
    case 'companion':
      return <CompanionPage model={page.model} />;
    case 'quiz':
      return <QuizPage model={page.model} />;
    case 'mindmap':
      return <MindmapPage model={page.model} />;
    case 'podcast':
      return <PodcastPage model={page.model} />;
    case 'exam':
      return <ExamPage model={page.model} />;
  }
}
