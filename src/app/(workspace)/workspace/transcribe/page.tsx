'use client';
import { usePageModel } from '../../_components/useWorkspaceBridge';
import TranscribePage from './TranscribePage';
export default function Page() {
  const model = usePageModel('transcript');
  return model ? <TranscribePage model={model} /> : null;
}
