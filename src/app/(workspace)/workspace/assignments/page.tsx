'use client';

import dynamic from 'next/dynamic';
import { WorkspaceRouteSkeleton } from '../../_components/LowResourceController';

const AssignmentsPage = dynamic(() => import('./AssignmentsPage'), {
  loading: () => <WorkspaceRouteSkeleton title="Loading Assignment Studio…" />,
});

export default function Page() {
  return <AssignmentsPage />;
}
