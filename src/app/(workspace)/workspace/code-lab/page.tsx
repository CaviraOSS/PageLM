'use client';

import dynamic from 'next/dynamic';
import { WorkspaceRouteSkeleton } from '../../_components/LowResourceController';

const CodeLabPage = dynamic(() => import('./CodeLabPage'), {
  loading: () => <WorkspaceRouteSkeleton title="Loading Code Lab…" />,
});

export default function Page() {
  return <CodeLabPage />;
}
