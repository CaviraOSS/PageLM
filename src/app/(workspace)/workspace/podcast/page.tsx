'use client';
import { Suspense } from 'react';
import { useWorkspace } from '../../_components/WorkspaceProvider';
import dynamic from 'next/dynamic';
import { WorkspaceRouteSkeleton } from '../../_components/LowResourceController';
import { usePodcastModel } from './usePodcastModel';

const PodcastPage = dynamic(() => import('./PodcastPage'), {
  loading: () => <WorkspaceRouteSkeleton title="Loading Podcast Studio…" />,
});

function Podcast() {
  return <PodcastPage model={usePodcastModel(useWorkspace())} />;
}

export default function Page() {
  return <Suspense><Podcast /></Suspense>;
}
