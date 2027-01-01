'use client';
import { useEffect, useState } from 'react';
import { useWorkspace } from '../../_components/WorkspaceProvider';
import { quiz } from '../quiz/quiz-model';
import dynamic from 'next/dynamic';
import { WorkspaceRouteSkeleton } from '../../_components/LowResourceController';
import { EXTRA_STUDIO_TOOLS } from './StudioPage';

const StudioPage = dynamic(() => import('./StudioPage'), {
  loading: () => <WorkspaceRouteSkeleton title="Loading Studio Hub…" />,
});

const tools = [
  ...EXTRA_STUDIO_TOOLS.map(({ route, label, icon, description }) => [route, label, icon, description]),
  ['notes', 'SmartNotes', 'notes', 'Summarise and edit your notes'],
  ['report', 'Report', 'file', 'Build a briefing, guide or FAQ'],
  ['video', 'Video overview', 'play', 'Turn a topic into a narrated slide deck'],
  ['learning', 'Learning profile', 'learn', 'Personalise study with LongMemory'],
  ['mindmap', 'Mind map', 'map', 'Connect key concepts'],
  ['exam', 'ExamLab', 'clock', 'Timed practice with review'],
  ['planner', 'Homework planner', 'quiz', 'Organise assignments'],
  ['podcast', 'Podcast', 'audio', 'Listen to a generated lesson'],
  ['debate', 'Debate', 'learn', 'Compare explanations and arguments'],
  ['companion', 'Study companion', 'card', 'Plan a focused study session'],
  ['transcript', 'Voice transcribe', 'mic', 'Transcribe a recording'],
  ['models', 'AI models', 'settings', 'Fetch provider models or add your own'],
].map(([route, label, icon, description]) => ({ route, label, icon, description }));

let filters = { query: '', category: 'all' };

export default function Page() {
  const { navigate, layout, ready, openDialog } = useWorkspace();
  const { items, checkedItems } = quiz.useSnapshot();
  const [reviewed, setReviewed] = useState<boolean[]>([]);
  useEffect(() => {
    if (!ready) return;
    const controller = new AbortController();
    void (async () => {
      try {
        const response = await fetch('/flashcards', { cache: 'no-store', signal: controller.signal });
        if (!response.ok) return;
        const { flashcards } = await response.json() as { flashcards: { id: string }[] };
        if (!Array.isArray(flashcards) || controller.signal.aborted) return;
        let ratings: Record<string, string> = {};
        try { ratings = JSON.parse(localStorage.getItem('pagelm-access-card-ratings') ?? '{}') ?? {}; } catch {}
        setReviewed(flashcards.map(item => ['Again', 'Hard', 'Good', 'Easy'].includes(ratings[item.id])));
      } catch {}
    })();
    return () => controller.abort();
  }, [ready]);
  return <StudioPage model={{
    title: layout === 'workspace' ? 'Studio' : 'Practice',
    reviewed, checked: items.map((_, index) => !!checkedItems[index]),
    tools, ...filters,
    setFilters: (query, category) => { filters = { query, category }; },
    openTour: () => openDialog('tour'),
    go: navigate,
  }} />;
}
