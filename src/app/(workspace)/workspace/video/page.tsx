'use client';

import { Suspense } from 'react';
import { useWorkspace } from '../../_components/WorkspaceProvider';
import VideoPage from './VideoPage';

export default function Page() {
  return <Suspense><VideoPage {...useWorkspace()} /></Suspense>;
}
