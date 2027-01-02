'use client';

import { useWorkspace } from '../../_components/WorkspaceProvider';
import StudioPage from './StudioPage';

export default function Page() {
  const { navigate, openDialog, activeNotebookId, ready } = useWorkspace();
  return (
    <StudioPage
      model={{
        title: 'Studio',
        go: route => navigate(route),
        openTour: () => openDialog('tour'),
        activeNotebookId,
        ready,
      }}
    />
  );
}
