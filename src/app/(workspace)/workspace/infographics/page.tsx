'use client';

import dynamic from 'next/dynamic';
import { WorkspaceRouteSkeleton } from '../../_components/LowResourceController';

const InfographicsPage = dynamic(() => import('./InfographicsPage'), {
  loading: () => <WorkspaceRouteSkeleton title="Loading Infographic Studio…" />,
});

export default function Page() {
  return <InfographicsPage />;
}
