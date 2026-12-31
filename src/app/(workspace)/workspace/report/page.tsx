'use client';

import { Suspense } from 'react';
import { useWorkspace } from '../../_components/WorkspaceProvider';
import ReportPage from './ReportPage';

export default function Page() {
  return <Suspense><ReportPage {...useWorkspace()} /></Suspense>;
}
