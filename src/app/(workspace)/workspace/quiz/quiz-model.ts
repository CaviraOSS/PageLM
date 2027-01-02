import type { SourceScope } from '../../_components/useSourceScope';
import { createToolState, toolSocketUrl } from '../studio/tool-state';
import type { QuizModel } from './QuizPage';

const newAttempt = () => ({
  index: 0, answers: {} as Record<number, number>, checkedItems: {} as Record<number, boolean>,
  finished: false, hint: false, moved: '',
});
export const quiz = createToolState({
  topic: '', busy: false, error: '', items: [] as QuizModel['items'], ...newAttempt(),
});

export function setQuizTopic(topic: string) {
  if (!quiz.read().busy) quiz.update({ topic, moved: '' });
}

export async function generateQuiz(scope?: SourceScope) {
  const current = quiz.read();
  const topic = current.topic.trim().slice(0, 4000);
  if (!topic || current.busy) return;
  quiz.update({ topic, busy: true, error: '', moved: '' });
  try {
    const response = await fetch('/quiz', {
      method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ topic, scope }),
    });
    if (!response.ok) throw new Error('Could not start the quiz.');
    const url = toolSocketUrl('/ws/quiz', 'quizId', await response.json());
    if (!url) throw new Error('Invalid quiz stream.');
    const socket = new WebSocket(url);
    let received = false;
    let failed = false;
    socket.onmessage = event => {
      try {
        const value = JSON.parse(event.data);
        if (value.type === 'error') {
          failed = true;
          quiz.update({ error: 'Could not generate the quiz. Check your model settings.' });
          socket.close();
        } else if (value.type === 'quiz') {
          const items = value.quiz as QuizModel['items'];
          if (!Array.isArray(items) || items.length !== 5 || !items.every(item => item &&
            typeof item.question === 'string' && Array.isArray(item.options) && item.options.length === 4 &&
            item.options.every(option => typeof option === 'string') && Number.isInteger(item.correct) &&
            item.correct >= 1 && item.correct <= 4 && typeof item.hint === 'string' && typeof item.explanation === 'string')) {
            throw new Error();
          }
          received = true;
          quiz.update({ items, ...newAttempt() });
          socket.close();
        }
      } catch {
        failed = true;
        quiz.update({ error: 'Could not read the generated quiz.' });
        socket.close();
      }
    };
    socket.onerror = () => {
      failed = true;
      quiz.update({ error: 'The quiz connection was interrupted.' });
    };
    socket.onclose = () => {
      quiz.update({ busy: false, ...(!received && !failed ? { error: 'The connection closed before the quiz was ready.' } : {}) });
    };
  } catch (error) {
    quiz.update({ busy: false, error: error instanceof Error ? error.message : 'Could not start the quiz.' });
  }
}

export function pickAnswer(option: number) {
  const { index, checkedItems, answers, finished, hint, items } = quiz.read();
  if (finished || checkedItems[index] || !items[index]?.options[option]) return;
  const next = { ...answers, [index]: option };
  quiz.update({ answers: next, moved: '' });
  try {
    localStorage.setItem('pagelm-access-quiz', JSON.stringify({ index, answers: next, checked: false, finished, hint }));
  } catch {}
}

export function quizAction(action: string) {
  const { index, answers, checkedItems, hint, finished, items, topic } = quiz.read();
  if (finished || !items.length) return;
  if (action === 'quiz-check' && answers[index] !== undefined) {
    quiz.update({ checkedItems: { ...checkedItems, [index]: true }, moved: '' });
  } else if (action === 'quiz-hint') {
    quiz.update({ hint: !hint, moved: '' });
  } else if (action === 'quiz-prev' && index > 0) {
    quiz.update({ index: index - 1, hint: false, moved: 'is-next' });
  } else if (action === 'quiz-next') {
    if (index < items.length - 1) {
      quiz.update({ index: index + 1, hint: false, moved: 'is-next' });
      return;
    }
    quiz.update({ finished: true, hint: false, moved: 'is-next' });
    const score = items.filter((item, i) => checkedItems[i] && answers[i] === item.correct - 1).length;
    void fetch('/learning/events', {
      method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ kind: 'quiz', topic: topic || 'General', score, total: items.length, detail: `Practice quiz · ${score}/${items.length}` }),
    }).catch(() => {});
  }
}

export function retryQuiz() {
  quiz.update(newAttempt());
}
