'use client';

import { useCallback, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { ArrowUpRight, BookOpen, Clock3, Columns2, FileText, Mic, Paperclip } from 'lucide-react';
import { useWorkspace } from '../../../_components/WorkspaceProvider';
import type { CustomTutorPersona } from '../../../../../modules/ai/custom-tutors';
import ReimaginationComposer from './ReimaginationComposer';
import VoiceTutorPanel from '../VoiceTutorPanel';
import '../chat-upgrades.css';
import '../orbui.css';
import './reimagination.css';

const STARTERS = [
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

/**
 * Home — PageLM's centered composer over the shell's Dither / Color Dither plate.
 * No dashboard headings or stat cards: the prompt is the subject, with a quiet
 * context row, a short quick-action strip and recent sessions underneath.
 */
export default function ReimaginationHome() {
  const { chat, navigate, activeNotebookId, activeNotebook } = useWorkspace();
  const draftKey = useSyncExternalStore(chat.subscribe, chat.getDraftKey, chat.getServerDraftKey);
  const session = useSyncExternalStore(chat.subscribe, () => chat.read(draftKey), chat.getServerSession);
  const summaries = useSyncExternalStore(chat.subscribe, chat.getSummaries, chat.getServerSummaries);
  const [voiceOpen, setVoiceOpen] = useState(false);
  const [activeTutor, setActiveTutor] = useState<CustomTutorPersona | null>(null);
  const column = useRef<HTMLDivElement>(null);

  const recents = useMemo(() => summaries.slice(0, 4), [summaries]);
  const sourceIds = activeNotebookId ? session.sourceSelections?.[activeNotebookId] ?? [] : [];
  const hasDraft = session.draft.trim().length > 0;

  function insertStarter(text: string) {
    chat.saveDraft(draftKey, { draft: text });
    requestAnimationFrame(() => {
      const prompt = document.getElementById('prompt') as HTMLTextAreaElement | null;
      prompt?.focus();
      if (prompt) prompt.setSelectionRange(text.length, text.length);
    });
  }

  const beginHandoff = useCallback(() => {
    try { sessionStorage.setItem('lm-rm-handoff', '1'); } catch {}
  }, []);

  const handoffNavigate = useCallback((id: string) => {
    beginHandoff();
    column.current?.setAttribute('data-handoff', 'true');
    navigate(`learn/${encodeURIComponent(id)}`);
  }, [beginHandoff, navigate]);

  const quickActions = [
    {
      id: 'source',
      label: 'Add source',
      icon: Paperclip,
      run: () => document.getElementById('lm-attach')?.click(),
    },
    {
      id: 'voice',
      label: 'Voice',
      icon: Mic,
      run: () => setVoiceOpen(value => !value),
    },
    ...STARTERS.map(item => ({
      id: item.id,
      label: item.label,
      icon: item.icon,
      run: () => insertStarter(item.draft),
    })),
  ];

  return (
    <section className="lm-rm-home" aria-label="Ask PageLM">
      <div className="lm-rm-home__scrim" aria-hidden="true" />
      <div className="lm-rm-home__column" ref={column}>
        <header className="lm-rm-home__context">
          {activeNotebook ? (
            <>
              <span className="lm-rm-home__nb"><i aria-hidden="true" />{activeNotebook.title}</span>
              <span>{activeNotebook.sources} {activeNotebook.sources === 1 ? 'source' : 'sources'}</span>
              <span>{activeNotebook.chats} {activeNotebook.chats === 1 ? 'session' : 'sessions'}</span>
            </>
          ) : (
            <span>Ask across your sources or a new question</span>
          )}
        </header>

        <ReimaginationComposer
          id={draftKey}
          session={session}
          variant="home"
          established={false}
          activeTutor={activeTutor}
          onTutorChanged={setActiveTutor}
          voiceOpen={voiceOpen}
          onToggleVoice={() => setVoiceOpen(value => !value)}
          onSubmitted={handoffNavigate}
        />

        <div className="lm-rm-home__actions" role="toolbar" aria-label="Quick actions">
          {quickActions.map(action => {
            const Icon = action.icon;
            return (
              <button type="button" key={action.id} className="lm-rm-quick" onClick={action.run}>
                <Icon size={14} strokeWidth={1.7} aria-hidden="true" />
                {action.label}
              </button>
            );
          })}
        </div>

        {!hasDraft && recents.length > 0 && (
          <section className="lm-rm-home__recent" aria-label="Recent sessions">
            <header>
              <span><Clock3 size={12} strokeWidth={1.6} aria-hidden="true" /> Recent</span>
              {summaries.length > recents.length && (
                <button type="button" onClick={() => navigate('history')}>
                  All {summaries.length} <ArrowUpRight size={12} strokeWidth={1.7} aria-hidden="true" />
                </button>
              )}
            </header>
            <ul>
              {recents.map(item => (
                <li key={item.id}>
                  <button type="button" className="lm-rm-recentrow" onClick={() => navigate(`learn/${encodeURIComponent(item.id)}`)}>
                    <span className="lm-rm-recentrow__title">{item.title || 'Untitled session'}</span>
                    <span className="lm-rm-recentrow__date">
                      {new Date(item.at).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}
                    </span>
                    <ArrowUpRight size={13} strokeWidth={1.6} aria-hidden="true" className="lm-rm-recentrow__go" />
                  </button>
                </li>
              ))}
            </ul>
            <button type="button" className="lm-rm-home__books" onClick={() => navigate('notebooks')}>
              <BookOpen size={13} strokeWidth={1.6} aria-hidden="true" /> Notebooks
            </button>
          </section>
        )}

        {voiceOpen && (
          <VoiceTutorPanel
            sessionKey={draftKey}
            notebookId={activeNotebookId || undefined}
            sourceIds={sourceIds}
            temporary={!!session.temporary}
            activeTutorName={activeTutor?.name}
            onSessionEstablished={newChatId => handoffNavigate(newChatId)}
            onClose={() => setVoiceOpen(false)}
          />
        )}
      </div>
    </section>
  );
}
