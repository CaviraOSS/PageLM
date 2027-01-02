'use client';

import { useEffect, useRef } from 'react';
import dynamic from 'next/dynamic';
import { WorkspaceRouteSkeleton } from '../../_components/LowResourceController';
import { useWorkspace } from '../../_components/WorkspaceProvider';
import type { SourceAction, SourceStudy } from './source-data';

const SourcesPage = dynamic(() => import('./SourcesPage'), {
  loading: () => <WorkspaceRouteSkeleton title="Loading Sources…" />,
});

export default function Page() {
  const { ready, layout, chat, toast, navigate } = useWorkspace();
  const request = useRef<AbortController | null>(null);
  useEffect(() => () => { request.current?.abort(); }, []);

  async function study(action: SourceAction, source: SourceStudy) {
    if (action === 'quiz') {
      const quiz = await import('../quiz/quiz-model');
      quiz.setQuizTopic(source.topic);
      navigate('quiz');
      void quiz.generateQuiz();
      return true;
    }
    if (action === 'cards') {
      const cards = await import('../flashcards/flashcard-job');
      cards.prepareFlashcardTopic(source.topic);
      navigate('cards');
      void cards.generateFlashcards(source.topic);
      return true;
    }
    if (action === 'notes') {
      const match = /^\/tasks\/([^/]+)\/files\/([^/]+)$/.exec(source.path);
      if (!match) return false;
      const { prepareNotesAttachment } = await import('../smartnotes/SmartNotesPage');
      prepareNotesAttachment(decodeURIComponent(match[1]), decodeURIComponent(match[2]));
      navigate('notes');
      return true;
    }
    request.current?.abort();
    const controller = new AbortController();
    request.current = controller;
    const mime = {
      txt: 'text/plain',
      md: 'text/markdown',
      pdf: 'application/pdf',
      docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    };
    const extension = source.name.split('.').at(-1)?.toLowerCase() as keyof typeof mime;
    if (!Object.hasOwn(mime, extension)) {
      toast('Chat can use PDF, DOCX, TXT or Markdown files.');
      return false;
    }
    try {
      const key = chat.getDraftKey();
      await chat.restoreDraft(key);
      const before = chat.read(key);
      const response = await fetch(source.path, { cache: 'no-store', signal: controller.signal });
      if (!response.ok) throw new Error('Could not open this source.');
      const size = Number(response.headers.get('content-length'));
      if (size > 1048576) throw new Error('Chat attachments must be 1 MB or smaller.');
      const content = await response.blob();
      if (!content.size || content.size > 1048576) throw new Error('Chat attachments must be 1 MB or smaller.');
      if (controller.signal.aborted) return false;
      const draft = chat.read(key);
      if (
        key !== chat.getDraftKey() ||
        draft.draft !== before.draft ||
        draft.files !== before.files ||
        draft.pending
      ) {
        toast('The chat draft changed while the source loaded. Try attaching it again.');
        return false;
      }
      if (draft.files.length >= 4) throw new Error('The current draft already has four attachments.');
      chat.saveDraft(key, {
        draft: draft.draft || 'Explain the key concepts from ' + source.name,
        files: [...draft.files, new File([content], source.name, { type: mime[extension] })],
      });
      navigate('learn');
      return true;
    } catch (error) {
      if (!controller.signal.aborted) toast((error as Error).message);
      return false;
    }
  }

  return <SourcesPage ready={ready} layout={layout} toast={toast} onStudy={study} />;
}
