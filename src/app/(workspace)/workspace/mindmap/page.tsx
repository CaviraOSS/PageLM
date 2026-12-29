'use client';
import { usePageModel } from '../../_components/useWorkspaceBridge';
import MindmapPage from './MindmapPage';
export default function Page() {
  const model = usePageModel('mindmap');
  return model ? <MindmapPage model={model} /> : null;
}
