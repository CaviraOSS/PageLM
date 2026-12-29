'use client';
import { usePageModel } from '../../_components/useWorkspaceBridge';
import StudioPage from './StudioPage';
export default function Page() {
  const model = usePageModel('practice');
  return model ? <StudioPage model={model} /> : null;
}
