'use client';

import { useMemo, useSyncExternalStore } from 'react';
import { ArrowUpRight, BookOpen, Clock3, Columns2, FileText, Paperclip } from 'lucide-react';
import { emberColors, useWorkspace } from '../_components/WorkspaceProvider';
import { Button } from '../_components/ui-kit/components/motion/button/base';
import { coverFor } from './art';
import Plate from './Plate';
import Composer from './Composer';
import './home.css';

const starterPrompts = [
  {
    id: 'explain',
    label: 'Explain a reading',
    icon: FileText,
    draft: 'Explain this passage in plain language, then tell me the three things I should remember:\n\n',
  },
  {
    id: 'compare',
    label: 'Compare sources',
    icon: Columns2,
    draft: 'Compare my sources on this question — where do they agree, and where do they contradict each other?\n\n',
  },
] as const;

export default function Home() {
  const { chat, navigate, activeNotebook, notebooks, prefs, lite } = useWorkspace();
  const draftKey = useSyncExternalStore(chat.subscribe, chat.getDraftKey, chat.getServerDraftKey);
  const session = useSyncExternalStore(chat.subscribe, () => chat.read(draftKey), chat.getServerSession);
  const summaries = useSyncExternalStore(chat.subscribe, chat.getSummaries, chat.getServerSummaries);

  const recents = useMemo(() => summaries.slice(0, 4), [summaries]);
  const shelf = useMemo(() => notebooks.filter(item => !item.archivedAt && (!item.isDefault || item.sources > 0 || item.chats > 0)).slice(0, 3), [notebooks]);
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

  const isEmptyWorkspace = recents.length === 0 && shelf.length === 0;

  return (
    <section className="lm-home" aria-label="Ask PageLM">
      <div className="lm-home__column !pl-0">
        <header className="lm-home__intro">
          <h1 className="lm-home__title">What do you want to understand?</h1>
          {activeNotebook ? (
            <p className="lm-home__context">
              <span className="lm-home__nb"><i aria-hidden="true" />{activeNotebook.title}</span>
              <span>{activeNotebook.sources} {activeNotebook.sources === 1 ? 'source' : 'sources'}</span>
              <span>{activeNotebook.chats} {activeNotebook.chats === 1 ? 'session' : 'sessions'}</span>
            </p>
          ) : <p className="lm-home__context">Ask a question or attach a reading to get started.</p>}
        </header>

        <div className="lm-home__composer">
          <Composer
            id={draftKey}
            session={session}
            variant="home"
            established={false}
            onSubmitted={id => navigate(`learn/${encodeURIComponent(id)}`)}
          />
        </div>

        <section className="lm-home__actions" aria-label="Start a study session">
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="h-9 rounded-lg bg-[var(--lm-panel)] text-sm"
              onClick={() => document.getElementById('lm-attach')?.click()}
            >
              <Paperclip size={15} strokeWidth={1.7} aria-hidden="true" />
              Add source
            </Button>
            {!hasDraft && starterPrompts.map(({ id, label, icon: StarterIcon, draft }) => (
              <Button
                key={id}
                type="button"
                variant="ghost"
                size="sm"
                className="h-9 rounded-lg bg-[var(--lm-panel)]/75 text-sm text-[var(--lm-ink-soft)]"
                onClick={() => insertStarter(draft)}
              >
                <StarterIcon size={15} strokeWidth={1.7} aria-hidden="true" />
                {label}
              </Button>
            ))}
        </section>
        {!isEmptyWorkspace && (
          <div className={`lm-home__tray${recents.length === 0 || shelf.length === 0 ? ' lm-home__tray--single' : ''}`}>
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
                      <button type="button" className="lm-bookrow" onClick={() => navigate(`notebooks/${encodeURIComponent(book.id)}`)}>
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
