'use client';

import { useCallback, useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore } from 'react';
import { ArrowDown, BookOpen, FileText, Layers, RefreshCw, Volume2, VolumeX } from 'lucide-react';
import { useWorkspace } from '../_components/WorkspaceProvider';
import { citationHref, type CitationItem } from '../_components/workspace-api';
import LessonView, { lessonHeading } from '../workspace/chat/LessonView';
import ChatArtifact from '../workspace/chat/ChatArtifact';
import { lessonText } from '../workspace/chat/lesson-text';
import type { ChatBranchLink } from '../workspace/chat/chat-store';
import { Mark } from './Mark';
import Composer from './Composer';
import './session.css';

function Citations({ items }: { items: CitationItem[] }) {
  const [open, setOpen] = useState<string | null>(null);
  return (
    <div className="lm-cites" aria-label="Sources cited in this answer">
      <p className="lm-cites__label"><Layers size={12} strokeWidth={1.6} aria-hidden="true" /> Sources</p>
      <div className="lm-cites__list">
        {items.map((item, index) => {
          const expanded = open === item.id;
          return (
            <div className={`lm-cite${expanded ? ' is-open' : ''}`} key={item.id}>
              <button
                type="button"
                className="lm-cite__chip"
                aria-expanded={expanded}
                onClick={() => setOpen(expanded ? null : item.id)}
                title={item.filename}
              >
                <span>{index + 1}</span>
                <em>{item.filename}</em>
              </button>
              {expanded && (
                <div className="lm-cite__panel">
                  <p>{item.excerpt || 'Open the source document to read this passage in context.'}</p>
                  <a href={citationHref(item.sourceId, item.chunkId)} className="lm-cite__link">
                    <FileText size={12} strokeWidth={1.6} aria-hidden="true" /> Open in {item.filename}
                  </a>
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}

function Branches({ links, onOpen }: { links: ChatBranchLink[]; onOpen: (id: string) => void }) {
  if (!links.length) return null;
  return (
    <div className="lm-branches">
      {links.map(link => (
        <button key={link.chatId} type="button" className="lm-branch" onClick={() => onOpen(link.chatId)} title={link.preview}>
          <span className="lm-branch__glyph" aria-hidden="true" />
          {link.title}
        </button>
      ))}
    </div>
  );
}

export default function Session({ sessionId }: { sessionId: string }) {
  const { chat, ready, navigate, toast, activeNotebookId } = useWorkspace();
  const session = useSyncExternalStore(chat.subscribe, () => chat.read(sessionId), chat.getServerSession);
  const scroll = useRef<HTMLDivElement>(null);
  const follow = useRef(true);
  const initialized = useRef(false);
  const speech = useRef<SpeechSynthesisUtterance | null>(null);
  const [speaking, setSpeaking] = useState<string | null>(null);
  const [showJump, setShowJump] = useState(false);

  useEffect(() => {
    if (!ready) return;
    const controller = new AbortController();
    void chat.load(sessionId, controller.signal);
    return () => controller.abort();
  }, [chat, ready, sessionId]);

  useEffect(() => () => { window.speechSynthesis?.cancel(); }, []);

  useLayoutEffect(() => {
    const node = scroll.current;
    if (!node) return;
    if (!initialized.current) {
      initialized.current = true;
      node.scrollTop = session.scroll ?? node.scrollHeight;
      follow.current = node.scrollHeight - node.scrollTop - node.clientHeight < 220;
      return;
    }
    if (follow.current) node.scrollTop = node.scrollHeight;
  }, [session.messages.length, session.partial, session.phase, session.loaded]);

  const toBottom = useCallback(() => {
    const node = scroll.current;
    if (!node) return;
    node.scrollTo({ top: node.scrollHeight, behavior: 'smooth' });
    follow.current = true;
    setShowJump(false);
  }, []);

  async function earlier() {
    const node = scroll.current;
    const height = node?.scrollHeight ?? 0;
    const top = node?.scrollTop ?? 0;
    follow.current = false;
    await chat.loadEarlier(sessionId);
    requestAnimationFrame(() => {
      if (node?.isConnected) node.scrollTop = top + node.scrollHeight - height;
    });
  }

  function speak(content: string, key: string) {
    if (!window.speechSynthesis) { toast('Speech playback is not available in this browser.'); return; }
    if (speaking === key) {
      window.speechSynthesis.cancel();
      speech.current = null;
      setSpeaking(null);
      return;
    }
    window.speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(lessonText(content).slice(0, 16000));
    utterance.onend = utterance.onerror = () => { speech.current = null; setSpeaking(null); };
    speech.current = utterance;
    setSpeaking(key);
    window.speechSynthesis.speak(utterance);
  }

  const branchesBySeq = new Map<number, ChatBranchLink[]>();
  for (const link of session.branches ?? []) {
    const list = branchesBySeq.get(link.parentSeq) ?? [];
    list.push(link);
    branchesBySeq.set(link.parentSeq, list);
  }

  const notebookId = session.notebookId ?? activeNotebookId;

  return (
    <section className="lm-session" aria-label="Conversation">
      <div
        className="lm-session__scroll"
        ref={scroll}
        onScroll={event => {
          const node = event.currentTarget;
          const near = node.scrollHeight - node.scrollTop - node.clientHeight < 200;
          follow.current = near;
          setShowJump(!near && session.messages.length > 1);
          if (session.loaded && session.scroll !== null) chat.saveScroll(sessionId, node.scrollTop);
        }}
      >
        <div className="lm-session__column">
          {session.temporary && (
            <div className="lm-session__temp" role="status">
              <span>Temporary session — nothing is remembered after you leave.</span>
              <button type="button" onClick={() => { void chat.clearTemporary(sessionId).then(() => navigate('learn')); }}>Clear & close</button>
            </div>
          )}

          {session.branchOf && (
            <div className="lm-session__lineage">
              <span>Branched from</span>
              {session.branchOf.available && session.branchOf.chatId
                ? <button type="button" onClick={() => navigate(`learn/${encodeURIComponent(session.branchOf!.chatId!)}`)}>{session.branchOf.title}</button>
                : <em>{session.branchOf.title}</em>}
            </div>
          )}

          {session.loading && !session.loaded && (
            <div className="lm-session__loading" role="status">
              <span className="lm-phase__pulse" aria-hidden="true" /> Opening the session…
            </div>
          )}

          {!!session.before && (
            <button type="button" className="lm-session__earlier" disabled={session.historyLoading} onClick={() => void earlier()}>
              {session.historyLoading ? 'Loading earlier messages…' : 'Load earlier messages'}
            </button>
          )}

          <ol className="lm-thread">
            {session.messages.map((message, index) => {
              const key = message.seq !== undefined ? `s-${message.seq}` : `l-${index}`;
              if (message.role === 'user') {
                return (
                  <li className="lm-turn lm-turn--user" key={key}>
                    <div className="lm-bubble">{message.content}</div>
                    {message.seq !== undefined && branchesBySeq.get(message.seq) && (
                      <Branches links={branchesBySeq.get(message.seq)!} onOpen={id => navigate(`learn/${encodeURIComponent(id)}`)} />
                    )}
                  </li>
                );
              }
              const heading = lessonHeading(message.content) || session.messages[index - 1]?.content || 'Study topic';
              const topic = heading.slice(0, 220);
              const query = new URLSearchParams({ topic });
              if (notebookId) query.set('notebook', notebookId);
              return (
                <li className="lm-turn lm-turn--assistant" key={key}>
                  <header className="lm-turn__id">
                    <Mark size={15} />
                    <span>PageLM</span>
                    {message.tutor && <em>{message.tutor.name}</em>}
                  </header>
                  <div className="lm-lesson">
                    <LessonView raw={message.content} />
                  </div>
                  {!!message.citations?.length && <Citations items={message.citations} />}
                  {message.artifact && <div className="lm-artifact"><ChatArtifact reference={message.artifact} /></div>}
                  {message.seq !== undefined && branchesBySeq.get(message.seq) && (
                    <Branches links={branchesBySeq.get(message.seq)!} onOpen={id => navigate(`learn/${encodeURIComponent(id)}`)} />
                  )}
                  <div className="lm-turn__foot">
                    <button type="button" onClick={() => void navigator.clipboard.writeText(lessonText(message.content)).then(() => toast('Copied answer.'), () => toast('Could not copy the answer.'))}>
                      Copy
                    </button>
                    <button type="button" onClick={() => speak(message.content, key)} aria-pressed={speaking === key}>
                      {speaking === key ? <VolumeX size={13} strokeWidth={1.6} /> : <Volume2 size={13} strokeWidth={1.6} />}
                      {speaking === key ? 'Stop' : 'Listen'}
                    </button>
                    <button type="button" onClick={() => navigate('notes', query)}><Layers size={13} strokeWidth={1.6} /> SmartNotes</button>
                    <button type="button" onClick={() => navigate('cards', query)}><BookOpen size={13} strokeWidth={1.6} /> Flashcards</button>
                    <button type="button" onClick={() => navigate('quiz', query)}>Quiz</button>
                  </div>
                </li>
              );
            })}
          </ol>

          {session.partial && (
            <article className="lm-turn lm-turn--assistant is-streaming" aria-live="polite">
              <header className="lm-turn__id"><Mark size={15} /><span>PageLM</span></header>
              <div className="lm-lesson"><LessonView raw={session.partial} streaming /></div>
            </article>
          )}

          {session.pending && session.phase && !session.partial && (
            <div className="lm-phase" role="status">
              <span className="lm-phase__pulse" aria-hidden="true" />
              {session.phase}
            </div>
          )}

          {session.suspended && (
            <p className="lm-session__note">
              Answer updates paused. The server may still be working.
              <button type="button" onClick={() => void chat.load(sessionId, undefined, true)}>Reconnect</button>
            </p>
          )}

          {session.error && (
            <div className="lm-session__error" role="alert">
              <span>{session.error}</span>
              <button type="button" onClick={() => void chat.load(sessionId, undefined, true)}>
                <RefreshCw size={13} strokeWidth={1.6} /> Retry
              </button>
            </div>
          )}
        </div>
      </div>

      {showJump && (
        <button type="button" className="lm-jump" onClick={toBottom} aria-label="Jump to latest message">
          <ArrowDown size={15} strokeWidth={1.8} />
        </button>
      )}

      <div className="lm-session__dock">
        <div className="lm-session__column">
          <Composer id={sessionId} session={session} variant="session" established title={session.title} />
        </div>
      </div>
    </section>
  );
}
