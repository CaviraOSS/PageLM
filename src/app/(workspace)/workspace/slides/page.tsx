'use client';

import dynamic from 'next/dynamic';
import { WorkspaceRouteSkeleton } from '../../_components/LowResourceController';

const SlidesPage = dynamic(() => import('./SlidesPage'), {
  loading: () => <WorkspaceRouteSkeleton title="Loading Slide Studio…" />,
});

export default function Page() {
  return <SlidesPage />;
}
