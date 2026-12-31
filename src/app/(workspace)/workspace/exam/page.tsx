'use client';

import { useWorkspace } from '../../_components/WorkspaceProvider';
import ExamPage from './ExamPage';

export default function Page() {
  const { navigate } = useWorkspace();
  return <ExamPage model={{
    back: () => navigate('practice'),
    openModels: () => navigate('models'),
    openSources: () => navigate('library'),
  }} />;
}
