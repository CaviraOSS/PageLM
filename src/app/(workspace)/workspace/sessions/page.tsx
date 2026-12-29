'use client';
import { usePageModel } from '../../_components/useWorkspaceBridge';
import SessionsPage from './SessionsPage';
export default function Page() {
  const model = usePageModel('history');
  return model ? <SessionsPage model={model} /> : null;
}
