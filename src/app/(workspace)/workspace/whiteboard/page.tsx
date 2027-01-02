'use client';

import dynamic from 'next/dynamic';
import { WorkspaceRouteSkeleton } from '../../_components/LowResourceController';

const WhiteboardPage = dynamic(() => import('./WhiteboardPage'), {
  loading: () => <WorkspaceRouteSkeleton title="Loading Whiteboard…" />,
});

export default function Page() {
  return <WhiteboardPage />;
}
