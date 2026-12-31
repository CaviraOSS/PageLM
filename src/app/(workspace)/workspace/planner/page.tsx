'use client';

import { useWorkspace } from '../../_components/WorkspaceProvider';
import PlannerPage from './PlannerPage';

export default function Page() {
  const { ready, layout, navigate, toast } = useWorkspace();
  return <PlannerPage ready={ready} layout={layout} navigate={navigate} toast={toast} />;
}
