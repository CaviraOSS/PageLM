'use client';

import dynamic from 'next/dynamic';
import { WorkspaceRouteSkeleton } from '../../_components/LowResourceController';

const CollabPage = dynamic(() => import('./CollabPage'), {
  loading: () => <WorkspaceRouteSkeleton title="Loading Collaboration & Classrooms…" />,
});

export default function Page() {
  return <CollabPage />;
}
