'use client';

import { useWorkspace } from '../../_components/WorkspaceProvider';
import LearningProfilePage from './LearningProfilePage';

export default function Page() {
  return <LearningProfilePage {...useWorkspace()} />;
}
