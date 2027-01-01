'use client';

import dynamic from 'next/dynamic';
import { WorkspaceRouteSkeleton } from '../../_components/LowResourceController';
import { useWorkspace } from '../../_components/WorkspaceProvider';

const PlannerPage = dynamic(() => import('./PlannerPage'), {
  loading: () => <WorkspaceRouteSkeleton title="Loading Homework Planner…" />,
});

export default function Page() {
  const { ready, layout, navigate, toast } = useWorkspace();
  return <PlannerPage ready={ready} layout={layout} navigate={navigate} toast={toast} />;
}
