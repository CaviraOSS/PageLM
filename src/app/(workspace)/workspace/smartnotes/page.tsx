'use client';

import dynamic from 'next/dynamic';
import { WorkspaceRouteSkeleton } from '../../_components/LowResourceController';

const SmartNotesPage = dynamic(() => import('./SmartNotesPage'), {
  loading: () => <WorkspaceRouteSkeleton title="Loading SmartNotes…" />,
});

export default function Page() {
  return <SmartNotesPage />;
}
