'use client';

import { useEffect, useMemo, useRef, useSyncExternalStore } from 'react';
import { ArrowUpRight, BookOpen, Clock3, Sparkles } from 'lucide-react';
import { useWorkspace } from '../_components/WorkspaceProvider';
import Composer from './Composer';
import './home.css';

const starterPrompts = [
  {
    id: 'explain',
    label: 'Explain a reading',
    draft: 'Explain this passage in plain language, then tell me the three things I should remember:\n\n',
  },
  {
    id: 'compare',
    label: 'Compare sources',
    draft: 'Compare my sources on this question — where do they agree, and where do they contradict each other?\n\n',
  },
] as const;

export default function Home() {
  const { chat, ready, navigate, activeNotebook, notebooks } = useWorkspace();
  const draftKey = useSyncExternalStore(chat.subscribe, chat.getDraftKey, chat.getServerDraftKey);
  const session = useSyncExternalStore(chat.subscribe, () => chat.read(draftKey), chat.getServerSession);
  const summaries = useSyncExternalStore(chat.subscribe, chat.getSummaries, chat.getServerSummaries);
  const inputRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!ready) return;
    if (!window.matchMedia('(pointer: fine)').matches) return;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const timer = setTimeout(() => document.getElementById('prompt')?.focus({ preventScroll: true }), 420);
    return () => clearTimeout(timer);
  }, [ready]);

  const recents = useMemo(() => summaries.slice(0, 3), [summaries]);

  function insertStarter(text: string) {
    chat.saveDraft(draftKey, { draft: text });
    requestAnimationFrame(() => {
      const prompt = document.getElementById('prompt') as HTMLTextAreaElement | null;
      prompt?.focus();
      if (prompt) prompt.setSelectionRange(text.length, text.length);
    });
  }

  function openSession(id: string) {
    navigate(`learn/${encodeURIComponent(id)}`);
  }

  const notebookTitle = activeNotebook?.title ?? '';
  const promptPreface = session.draft.trim().length > 0 ? 'Continue shaping your question' : 'What do you want';

  return (
    <section className="lm-home" ref={inputRef} aria-label="Ask PageLM">
      <div className="lm-home__column">
        <header className="lm-home__intro">
          <p className="lm-home__eyebrow">
            <span className="lm-home__spark" aria-hidden="true" />
            {notebookTitle ? <>Notebook · <span>{notebookTitle}</span></> : 'Your study desk'}
            {notebooks.length === 0 && <span className="lm-home__eyebrow-hint"> · Create a notebook to organise your sources</span>}
          </p>
          <h1 className="lm-home__title">
            <span className="lm-home__title-soft">{promptPreface}</span>
            {session.draft.trim().length === 0 && <span>to <em>understand</em>?</span>}
          </h1>
        </header>

        <Composer
          id={draftKey}
          session={session}
          variant="home"
          established={false}
          onSubmitted={id => navigate(`learn/${encodeURIComponent(id)}`)}
        />

        <nav className="lm-home__chips" aria-label="Quick actions">
          {starterPrompts.map(item => (
            <button key={item.id} type="button" className="lm-quick" onClick={() => insertStarter(item.draft)}>
              {item.label}
            </button>
          ))}
          <span className="lm-quick__sep" aria-hidden="true" />
          <button type="button" className="lm-quick" onClick={() => navigate('quiz', session.draft.trim() ? new URLSearchParams({ topic: session.draft.trim().slice(0, 200) }) : undefined)}>
            <Sparkles size={13} strokeWidth={1.6} aria-hidden="true" /> Quiz me
          </button>
          <button type="button" className="lm-quick" onClick={() => navigate('cards', session.draft.trim() ? new URLSearchParams({ topic: session.draft.trim().slice(0, 200) }) : undefined)}>
            <BookOpen size={13} strokeWidth={1.6} aria-hidden="true" /> Make flashcards
          </button>
        </nav>

        {recents.length > 0 ? (
          <section className="lm-home__recent" aria-label="Continue a session">
            <p className="lm-home__recent-label"><Clock3 size={12} strokeWidth={1.6} aria-hidden="true" /> Pick up where you left off</p>
            <ul>
              {recents.map(item => (
                <li key={item.id}>
                  <button type="button" className="lm-home__recent-row" onClick={() => openSession(item.id)}>
                    <span className="lm-home__recent-title">{item.title || 'Untitled session'}</span>
                    <span className="lm-home__recent-meta">
                      {new Date(item.at).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}
                    </span>
                    <ArrowUpRight size={14} strokeWidth={1.6} aria-hidden="true" className="lm-home__recent-go" />
                  </button>
                </li>
              ))}
            </ul>
          </section>
        ) : (
          <p className="lm-home__empty-note">
            Attach a PDF, DOCX or Markdown file — answers cite the page they came from, and can become notes, cards or a quiz.
          </p>
        )}
      </div>
    </section>
  );
}
