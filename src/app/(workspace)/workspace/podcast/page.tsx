'use client';
import { usePageModel } from '../../_components/useWorkspaceBridge';
import PodcastPage from './PodcastPage';
export default function Page() {
  const model = usePageModel('podcast');
  return model ? <PodcastPage model={model} /> : null;
}
