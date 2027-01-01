'use client';

import { Suspense } from 'react';
import dynamic from 'next/dynamic';
import { WorkspaceRouteSkeleton } from '../../_components/LowResourceController';
import { useWorkspace } from '../../_components/WorkspaceProvider';

const VideoPage = dynamic(() => import('./VideoPage'), {
  loading: () => <WorkspaceRouteSkeleton title="Loading Video Overview…" />,
});

export default function Page() {
  return <Suspense><VideoPage {...useWorkspace()} /></Suspense>;
}
