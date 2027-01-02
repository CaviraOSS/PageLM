'use client';

import dynamic from 'next/dynamic';
import { WorkspaceRouteSkeleton } from '../../_components/LowResourceController';

const ConceptAtlasPage = dynamic(() => import('./ConceptAtlasPage'), {
  loading: () => <WorkspaceRouteSkeleton title="Loading Concept Atlas…" />,
});

export default function Page() {
  return <ConceptAtlasPage />;
}
