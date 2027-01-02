'use client';

import { Suspense } from 'react';
import { useWorkspace } from '../../_components/WorkspaceProvider';
import DebatePage from './DebatePage';

export default function Page() {
  return <Suspense><DebatePage {...useWorkspace()} /></Suspense>;
}
