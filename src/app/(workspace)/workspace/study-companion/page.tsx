'use client';
import { usePageModel } from '../../_components/useWorkspaceBridge';
import CompanionPage from './CompanionPage';
export default function Page() {
  const model = usePageModel('companion');
  return model ? <CompanionPage model={model} /> : null;
}
