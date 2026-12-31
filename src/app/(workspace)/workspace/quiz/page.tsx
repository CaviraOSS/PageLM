'use client';
import { Suspense } from 'react';
import { useWorkspace } from '../../_components/WorkspaceProvider';
import { useTopicPrefill } from '../studio/tool-state';
import { generateQuiz, pickAnswer, quiz, quizAction, retryQuiz, setQuizTopic } from './quiz-model';
import QuizPage from './QuizPage';

function Quiz() {
  const { navigate } = useWorkspace();
  const model = quiz.useSnapshot();
  useTopicPrefill(setQuizTopic);
  return <QuizPage model={{
    ...model, checked: !!model.checkedItems[model.index],
    back: () => navigate('practice'), setTopic: setQuizTopic, generate: generateQuiz,
    pick: pickAnswer, action: quizAction, again: retryQuiz,
  }} />;
}

export default function Page() {
  return <Suspense><Quiz /></Suspense>;
}
