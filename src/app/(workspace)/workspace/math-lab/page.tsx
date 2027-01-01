'use client';

import dynamic from 'next/dynamic';
import { WorkspaceRouteSkeleton } from '../../_components/LowResourceController';

const MathLabPage = dynamic(() => import('./MathLabPage'), {
  loading: () => <WorkspaceRouteSkeleton title="Loading Math Lab…" />,
});

export default function Page() {
  return <MathLabPage />;
}
