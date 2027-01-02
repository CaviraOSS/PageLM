'use client';

import dynamic from 'next/dynamic';
import { WorkspaceRouteSkeleton } from '../../_components/LowResourceController';

const VivaPage = dynamic(() => import('./VivaPage'), {
  loading: () => <WorkspaceRouteSkeleton title="Loading Viva Studio…" />,
});

export default function Page() {
  return <VivaPage />;
}
