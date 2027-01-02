'use client';

import dynamic from 'next/dynamic';
import { WorkspaceRouteSkeleton } from '../../_components/LowResourceController';

const CoursesPage = dynamic(() => import('./CoursesPage'), {
  loading: () => <WorkspaceRouteSkeleton title="Loading Course Builder…" />,
});

export default function Page() {
  return <CoursesPage />;
}
