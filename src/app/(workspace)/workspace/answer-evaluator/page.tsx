'use client';

import dynamic from 'next/dynamic';
import { WorkspaceRouteSkeleton } from '../../_components/LowResourceController';

const AnswerEvaluatorPage = dynamic(() => import('./AnswerEvaluatorPage'), {
  loading: () => <WorkspaceRouteSkeleton title="Loading Answer Evaluator…" />,
});

export default function Page() {
  return <AnswerEvaluatorPage />;
}
