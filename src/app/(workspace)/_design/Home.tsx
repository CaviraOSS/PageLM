'use client';

import { useEffect, useMemo, useSyncExternalStore } from 'react';
import { ArrowUpRight, BookOpen, Clock3, Plus, Sparkles } from 'lucide-react';
import { emberColors, useWorkspace } from '../_components/WorkspaceProvider';
import { coverFor } from './art';
import Plate from './Plate';
import Composer from './Composer';
import './home.css';

const starterPrompts = [
  {
    id: 'explain',
    label: 'Explain a reading',
    hint: 'Turn a passage into plain language, then list what to remember',
    draft: 'Explain this passage in plain language, then tell me the three things I should remember:\n\n',
  },
  {
    id: 'compare',
    label: 'Compare sources',
    hint: 'Where do your documents agree, and where do they contradict',
    draft: 'Compare my sources on this question — where do they agree, and where do they contradict each other?\n\n',
  },
] as const;

export default function Home() {
  const { chat, ready, navigate, activeNotebook, notebooks, prefs, lite } = useWorkspace();
  const draftKey = useSyncExternalStore(chat.subscribe, chat.getDraftKey, chat.getServerDraftKey);
  const session = useSyncExternalStore(chat.subscribe, () => chat.read(draftKey), chat.getServerSession);
  const summaries = useSyncExternalStore(chat.subscribe, chat.getSummaries, chat.getServerSummaries);

  useEffect(() => {
    if (!ready) return;
    if (!window.matchMedia('(pointer: fine)').matches) return;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const timer = setTimeout(() => document.getElementById('prompt')?.focus({ preventScroll: true }), 420);
    return () => clearTimeout(timer);
  }, [ready]);

  const recents = useMemo(() => summaries.slice(0, 4), [summaries]);
  const shelf = useMemo(() => notebooks.filter(item => !item.archivedAt).slice(0, 3), [notebooks]);
  const ember = emberColors[prefs.color];
  const hasDraft = session.draft.trim().length > 0;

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

  const topicQuery = hasDraft ? new URLSearchParams({ topic: session.draft.trim().slice(0, 200) }) : undefined;
  const isEmptyWorkspace = recents.length === 0 && shelf.length === 0;

  return (
    <section className="lm-home" aria-label="Ask PageLM">
      <div className="lm-home__column">
        <header className="lm-home__intro">
          <h1 className="lm-home__title">
            {hasDraft ? 'Continue shaping your question' : 'What do you want to understand?'}
          </h1>
          {activeNotebook && (
            <p className="lm-home__context">
              <span className="lm-home__nb"><i aria-hidden="true" />{activeNotebook.title}</span>
              <span>{activeNotebook.sources} {activeNotebook.sources === 1 ? 'source' : 'sources'}</span>
              <span>{activeNotebook.chats} {activeNotebook.chats === 1 ? 'session' : 'sessions'}</span>
            </p>
          )}
        </header>

        <Composer
          id={draftKey}
          session={session}
          variant="home"
          established={false}
          onSubmitted={id => navigate(`learn/${encodeURIComponent(id)}`)}
        />

        {isEmptyWorkspace ? (
          <section className="lm-home__panel" aria-label="Ways to start">
            <header><Sparkles size={13} strokeWidth={1.6} aria-hidden="true" /> Ways to start</header>
            <ul className="lm-start">
              <li>
                <button type="button" onClick={() => document.getElementById('lm-attach')?.click()}>
                  <Plus size={15} strokeWidth={1.7} aria-hidden="true" />
                  <span>
                    <strong>Attach a source</strong>
                    <em>PDF, DOCX or Markdown — answers cite the page they came from</em>
                  </span>
                </button>
              </li>
              {starterPrompts.map(item => (
                <li key={item.id}>
                  <button type="button" onClick={() => insertStarter(item.draft)}>
                    <Sparkles size={15} strokeWidth={1.6} aria-hidden="true" />
                    <span>
                      <strong>{item.label}</strong>
                      <em>{item.hint}</em>
                    </span>
                  </button>
                </li>
              ))}
              <li>
                <button type="button" onClick={() => navigate('cards', topicQuery)}>
                  <BookOpen size={15} strokeWidth={1.6} aria-hidden="true" />
                  <span>
                    <strong>Make flashcards</strong>
                    <em>Spaced-repetition cards from a topic or one of your sources</em>
                  </span>
                </button>
              </li>
            </ul>
          </section>
        ) : (
          <div className={`lm-home__tray${recents.length === 0 ? ' lm-home__tray--single' : ''}`}>
            {recents.length > 0 && (
              <section className="lm-home__panel" aria-label="Recent sessions">
                <header>
                  <span><Clock3 size={13} strokeWidth={1.6} aria-hidden="true" /> Recent sessions</span>
                  {summaries.length > recents.length && (
                    <button type="button" onClick={() => navigate('history')}>
                      All {summaries.length} <ArrowUpRight size={12} strokeWidth={1.7} aria-hidden="true" />
                    </button>
                  )}
                </header>
                <ul className="lm-home__rows">
                  {recents.map(item => (
                    <li key={item.id}>
                      <button type="button" className="lm-home__row" onClick={() => openSession(item.id)}>
                        <span className="lm-home__row-title">{item.title || 'Untitled session'}</span>
                        <span className="lm-home__row-date">
                          {new Date(item.at).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}
                        </span>
                        <ArrowUpRight size={13} strokeWidth={1.6} aria-hidden="true" className="lm-home__row-go" />
                      </button>
                    </li>
                  ))}
                </ul>
              </section>
            )}

            {shelf.length > 0 && (
              <section className="lm-home__panel" aria-label="Notebooks">
                <header>
                  <span><BookOpen size={13} strokeWidth={1.6} aria-hidden="true" /> Notebooks</span>
                  <button type="button" onClick={() => navigate('notebooks')}>
                    Manage <ArrowUpRight size={12} strokeWidth={1.7} aria-hidden="true" />
                  </button>
                </header>
                <ul className="lm-home__books">
                  {shelf.map(book => (
                    <li key={book.id}>
                      <button type="button" className="lm-bookrow" onClick={() => navigate('notebooks')}>
                        <span className="lm-bookrow__cover" aria-hidden="true">
                          <Plate plate={coverFor(book.id)} finish={prefs.material} accent={ember} intensity={Math.max(56, prefs.intensity)} thumb motion={false} lite={lite} />
                        </span>
                        <span className="lm-bookrow__text">
                          <strong>{book.title}</strong>
                          <em>{book.subject || 'Notebook'} · {book.sources} {book.sources === 1 ? 'source' : 'sources'}</em>
                        </span>
                      </button>
                    </li>
                  ))}
                </ul>
              </section>
            )}
          </div>
        )}
      </div>
    </section>
  );
}
