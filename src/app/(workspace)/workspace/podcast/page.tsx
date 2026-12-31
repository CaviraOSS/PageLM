'use client';
import { Suspense } from 'react';
import { useWorkspace } from '../../_components/WorkspaceProvider';
import { usePodcastModel } from './usePodcastModel';
import PodcastPage from './PodcastPage';

function Podcast() {
  return <PodcastPage model={usePodcastModel(useWorkspace())} />;
}

export default function Page() {
  return <Suspense><Podcast /></Suspense>;
}
