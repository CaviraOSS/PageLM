'use client';
import { usePageModel } from '../../_components/useWorkspaceBridge';
import QuizPage from './QuizPage';
export default function Page() {
  const model = usePageModel('quiz');
  return model ? <QuizPage model={model} /> : null;
}
