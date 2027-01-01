'use client';

import { useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore } from 'react';
import { Icon, Mark } from '../../_components/Icon';
import { chatLoaders, useWorkspace } from '../../_components/WorkspaceProvider';
import Composer from './Composer';
import ChatArtifact from './ChatArtifact';
import LessonView, { lessonHeading } from './LessonView';
import type { ChatSession } from './chat-store';
import { lessonText } from './lesson-text';
import { CitationList } from '../../_components/CitationLink';

function shortHash(text: string) {
  let hash = 0;
  for (let index = 0; index < text.length; index++) hash = ((hash << 5) - hash + text.charCodeAt(index)) | 0;
  return (hash >>> 0).toString(36);
}

function AnswerActions({ raw, prompt }: { raw: string; prompt: string }) {
  const { toast, navigate, openStudio } = useWorkspace();
  const [feedback, setFeedback] = useState('');
  const [speaking, setSpeaking] = useState(false);
  const speech = useRef<SpeechSynthesisUtterance | null>(null);
  const feedbackKey = `pagelm-amoled-feedback-${shortHash(raw)}`;
  useEffect(() => {
    try { setFeedback(localStorage.getItem(feedbackKey) ?? ''); } catch {}
    return () => { if (speech.current) window.speechSynthesis?.cancel(); };
  }, [feedbackKey]);

  function rate(value: string) {
    const next = feedback === value ? '' : value;
    setFeedback(next);
    try {
      if (next) localStorage.setItem(feedbackKey, next);
      else localStorage.removeItem(feedbackKey);
    } catch {}
  }

  function speak() {
    if (!window.speechSynthesis) return toast('Speech playback is not available in this browser.');
    if (speaking) { window.speechSynthesis.cancel(); speech.current = null; setSpeaking(false); return; }
    window.speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(lessonText(raw).slice(0, 16000));
    utterance.onend = utterance.onerror = () => { speech.current = null; setSpeaking(false); };
    speech.current = utterance;
    setSpeaking(true);
    window.speechSynthesis.speak(utterance);
  }

  return <div className="msg-actions react-chat-actions">
    <button type="button" onClick={() => void navigator.clipboard.writeText(lessonText(raw)).then(() => toast('Copied answer.'), () => toast('Could not copy the answer.'))}><Icon name="copy" size={15} />Copy</button>
    <button type="button" onClick={speak}><Icon name={speaking ? 'pause' : 'audio'} size={15} />{speaking ? 'Stop reading' : 'Read aloud'}</button>
    <button type="button" onClick={() => {
      try {
        const current = JSON.parse(localStorage.getItem('pagelm-access-notes') ?? '""');
        localStorage.setItem('pagelm-access-notes', JSON.stringify([typeof current === 'string' ? current : '', lessonText(raw)].filter(Boolean).join('\n\n')));
      } catch {}
      toast('Saved to session notes.');
    }}><Icon name="notes" size={15} />Save to notes</button>
    <button type="button" onClick={() => openStudio(lessonHeading(raw) || prompt)}><Icon name="studio" size={15} />Studio shortcuts</button>
    {([['cards', 'card', 'Flashcards'], ['quiz', 'quiz', 'Quiz'], ['mindmap', 'map', 'Mind map'], ['podcast', 'audio', 'Podcast']] as const).map(([route, icon, label]) =>
      <button key={route} type="button" onClick={() => navigate(route, new URLSearchParams({ topic: (lessonHeading(raw) || prompt).slice(0, 300) }))}><Icon name={icon} size={15} />{label}</button>)}
    <button type="button" aria-pressed={feedback === 'up'} onClick={() => rate('up')}>Helpful</button>
    <button type="button" aria-pressed={feedback === 'down'} onClick={() => rate('down')}>Not helpful</button>
  </div>;
}

function ContextPanel({ id, session }: { id: string; session: ChatSession }) {
  const { chat, navigate, setContextOpen, toast } = useWorkspace();
  const names = ['Sources', 'Notes', 'Review'] as const;
  const [tab, setTab] = useState<typeof names[number]>('Sources');
  const [notes, setNotes] = useState('');
  const tabs = useRef<(HTMLButtonElement | null)[]>([]);
  const close = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    const returnFocus = document.activeElement;
    close.current?.focus();
    try { setNotes(JSON.parse(localStorage.getItem('pagelm-access-notes') ?? '""') || ''); } catch {}
    return () => { if (returnFocus instanceof HTMLElement && returnFocus.isConnected) returnFocus.focus(); };
  }, []);
  return <aside className="react-chat-context" aria-label="Session materials" onKeyDown={event => {
    if (event.key === 'Escape') { event.preventDefault(); setContextOpen(false); }
  }}>
    <header><h2>Session materials</h2><button ref={close} type="button" className="chat-square" aria-label="Close session materials" onClick={() => setContextOpen(false)}><Icon name="close" size={18} /></button></header>
    <div role="tablist" aria-label="Session materials" className="chat-context-tabs">
      {names.map((name, index) => <button ref={node => { tabs.current[index] = node; }} key={name}
        type="button" role="tab" id={`chat-tab-${name}`} aria-controls="chat-context-tab" aria-selected={tab === name} tabIndex={tab === name ? 0 : -1}
        onClick={() => setTab(name)} onKeyDown={event => {
          const current = event.key === 'ArrowRight' ? (index + 1) % names.length
            : event.key === 'ArrowLeft' ? (index + names.length - 1) % names.length
            : event.key === 'Home' ? 0 : event.key === 'End' ? names.length - 1 : -1;
          if (current >= 0) { event.preventDefault(); setTab(names[current]); tabs.current[current]?.focus(); }
        }}>{name}</button>)}
    </div>
    <div id="chat-context-tab" role="tabpanel" aria-labelledby={`chat-tab-${tab}`}>
      {tab === 'Sources' ? <>
        {session.documents.length ? <ul className="chat-documents">{session.documents.map(file => <li key={file.id}>
          <Icon name="file" size={18} /><span>{file.filename}</span><button type="button" className="chat-square" disabled={session.pending}
            aria-label={`Remove ${file.filename}`} onClick={() => {
              if (!confirm(`Remove "${file.filename}" from this session?`)) return;
              void chat.removeDocument(id, file.id).then(() => toast('Attachment removed.'), error => toast(error.message));
            }}><Icon name="trash" size={16} /></button>
        </li>)}</ul> : <p>No attachments in this session.</p>}
        <button type="button" className="chat-link" onClick={() => navigate('library')}>Open source library</button>
      </> : tab === 'Notes' ? <>
        <label htmlFor="sessionMemo">Session notes</label>
        <textarea id="sessionMemo" rows={7} value={notes} onChange={event => {
          setNotes(event.target.value);
          try { localStorage.setItem('pagelm-access-notes', JSON.stringify(event.target.value)); } catch {}
        }} />
        <button type="button" className="chat-link" onClick={() => navigate('notes')}>Open SmartNotes</button>
      </> : <>
        <button type="button" className="chat-link" onClick={() => navigate('cards')}>Flashcards</button>
        <button type="button" className="chat-link" onClick={() => navigate('quiz')}>Practice quiz</button>
        <button type="button" className="chat-link" onClick={() => navigate('exam')}>ExamLab</button>
      </>}
    </div>
  </aside>;
}

export default function ChatPage({ sessionId = '' }: { sessionId?: string }) {
  const { chat, contextOpen, destination, layout, navigate, openDialog, prefs, ready } = useWorkspace();
  const draftKey = useSyncExternalStore(chat.subscribe, chat.getDraftKey, chat.getServerDraftKey);
  const key = sessionId || draftKey;
  const session = useSyncExternalStore(chat.subscribe, () => chat.read(key), chat.getServerSession);
  const summaries = useSyncExternalStore(chat.subscribe, chat.getSummaries, chat.getServerSummaries);
  const scroll = useRef<HTMLDivElement>(null);
  const following = useRef(true);
  const initialized = useRef(false);
  const request = useRef<AbortController | null>(null);
  const currentDestination = useRef(destination);
  currentDestination.current = destination;
  useEffect(() => {
    if (!ready) return;
    const controller = new AbortController();
    request.current = controller;
    void chat.load(key, controller.signal);
    return () => controller.abort();
  }, [chat, ready, key]);

  useLayoutEffect(() => {
    const node = scroll.current;
    if (!node || (sessionId && !session.loaded)) return;
    if (!initialized.current) {
      initialized.current = true;
      node.scrollTop = session.scroll ?? node.scrollHeight;
      following.current = node.scrollHeight - node.scrollTop - node.clientHeight < 160;
    } else if (following.current && !session.historyLoading) node.scrollTop = node.scrollHeight;
  }, [sessionId, session.loaded, session.scroll, session.messages, session.partial, session.historyLoading, session.phase]);

  async function earlier() {
    const node = scroll.current;
    const height = node?.scrollHeight ?? 0;
    const top = node?.scrollTop ?? 0;
    following.current = false;
    await chat.loadEarlier(sessionId, request.current?.signal);
    requestAnimationFrame(() => {
      if (node?.isConnected) node.scrollTop = top + node.scrollHeight - height;
    });
  }

  const established = !!sessionId;
  const originalDestination = destination;
  const loader = chatLoaders.find(([value]) => value === prefs.loader)?.[0] ?? '04';
  return <div className={`react-chat ${established ? 'react-chat-session' : 'react-chat-home'} ${contextOpen ? 'react-chat-with-context' : ''}`}>
    <section className="react-chat-main" aria-label={established ? 'Conversation' : 'New conversation'}>
      {established
        ? <div className="react-chat-scroll" id="conversationScroll" ref={scroll} onScroll={event => {
          const node = event.currentTarget;
          following.current = node.scrollHeight - node.scrollTop - node.clientHeight < 160;
          chat.saveScroll(sessionId, node.scrollTop);
        }}>
          <div className="transcript react-chat-transcript">
            {session.loading && !session.loaded && <p role="status">Loading session…</p>}
            {!!session.before && <button type="button" className="chat-link" disabled={session.historyLoading} onClick={() => void earlier()}>{session.historyLoading ? 'Loading earlier messages…' : 'Load earlier messages'}</button>}
            {session.messages.map((message, index) => message.role === 'user'
              ? <div className="message user react-chat-user" key={message.seq ?? `local-${index}`}><div className="user-text">{message.content}</div></div>
              : <article className="message assistant react-chat-answer" key={message.seq ?? `local-${index}`}>
                <div className="assistant-id"><Mark size={21} />PageLM</div>
                <div className="lesson"><LessonView raw={message.content} /></div>
                {!!message.citations?.length && <CitationList citations={message.citations} />}
                {message.artifact && <ChatArtifact reference={message.artifact} />}
                <AnswerActions raw={message.content} prompt={session.messages[index - 1]?.content ?? ''} />
              </article>)}
            {session.partial && <article className="message assistant react-chat-answer"><div className="assistant-id"><Mark size={21} />PageLM</div>
              <div className="lesson streaming-lesson"><LessonView raw={session.partial} streaming /></div></article>}
            {session.suspended && <p className="react-chat-state">Answer updates paused. The server may still be working. <button type="button" className="chat-link" onClick={() => void chat.load(sessionId, request.current?.signal, true)}>Reconnect</button></p>}
            {session.error && <div className="react-chat-error" role="alert">{session.error}{' '}
              {!session.loaded || session.error.startsWith('The connection') ? <button type="button" className="chat-link" onClick={() => void chat.load(sessionId, request.current?.signal, true)}>Retry</button>
                : <button type="button" className="chat-link" onClick={() => openDialog('models')}>AI models</button>}</div>}
          </div>
        </div>
        : <div className="react-chat-scroll" ref={scroll} id="workspaceHomeScroll">
          <section className="react-chat-welcome">
            <div className="react-chat-eyebrow"><Mark size={24} /> Your learning workspace</div>
            <h1>{layout === 'workspace' ? 'What would you like to learn today?' : 'Ask a question.'}</h1>
            <p>Explore a topic, work through a problem, or bring your own study material.</p>
            <div className="react-chat-quick">
              <button type="button" onClick={() => { chat.saveDraft(key, { draft: 'Explain ionic and covalent bonds' }); document.getElementById('prompt')?.focus(); }}><Icon name="learn" size={18} />Try a sample question</button>
              <button type="button" onClick={() => navigate('cards')}><Icon name="card" size={18} />Flashcards</button>
              <button type="button" onClick={() => navigate('quiz')}><Icon name="quiz" size={18} />Practice quiz</button>
            </div>
            <section className="react-chat-recent">
              <div><h2>Continue learning</h2><button type="button" className="chat-link" onClick={() => navigate('history')}>All sessions <Icon name="right" size={14} /></button></div>
              {summaries.length
                ? <ul>{summaries.slice(0, 4).map(item => <li key={item.id}><button type="button" onClick={() => navigate(`learn/${encodeURIComponent(item.id)}`)}>
                  <Icon name="history" size={21} /><span>{item.title}</span><Icon name="chevron" size={15} />
                </button></li>)}</ul>
                : <p>Your recent study sessions will appear here.</p>}
            </section>
          </section>
        </div>}
      {session.phase && !session.partial && <div className="react-chat-state chat-loader" data-chat-loader={loader} role="status">
        <span className="chat-loader-mark" aria-hidden="true" /><span>{session.phase}</span>
      </div>}
      {!established && session.error && <div className="react-chat-error" role="alert">{session.error}</div>}
      <Composer key={key} id={key} established={established} session={session} onSubmitted={id => {
        following.current = true;
        if (!sessionId && chat.getDraftKey() === key && currentDestination.current === originalDestination && ['/', '/workspace/chat'].includes(location.pathname)) navigate(`learn/${encodeURIComponent(id)}`);
      }} />
    </section>
    {contextOpen && <ContextPanel id={sessionId} session={session} />}
  </div>;
}
