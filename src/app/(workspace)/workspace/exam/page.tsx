'use client';

import dynamic from 'next/dynamic';
import { WorkspaceRouteSkeleton } from '../../_components/LowResourceController';
import { useWorkspace } from '../../_components/WorkspaceProvider';

const ExamPage = dynamic(() => import('./ExamPage'), {
  loading: () => <WorkspaceRouteSkeleton title="Loading ExamLab…" />,
});

export default function Page() {
  const { navigate } = useWorkspace();
  return <ExamPage model={{
    back: () => navigate('practice'),
    openModels: () => navigate('models'),
    openSources: () => navigate('library'),
  }} />;
}
