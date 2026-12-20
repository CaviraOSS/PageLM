'use client';

import '../globals.css';

import { useEffect, useRef, useState } from 'react';
import Answer from '../components/answer.tsx';
import Flashcards from '../components/flashcards.tsx';
import Quiz from '../components/quiz.tsx';
import Planner from '../components/planner.tsx';
import Podcast from '../components/podcast.tsx';
import Smartnotes from '../components/smartnotes.tsx';
import Transcribe from '../components/transcribe.tsx';
import Debate from '../components/debate.tsx';
import Sources from '../components/sources.tsx';
import Companion from '../components/companion.tsx';
import Exam from '../components/exam.tsx';
import Mindmap from '../components/mindmap.tsx';

type chat = { id: string; title: string };
type message = { role: 'user' | 'assistant'; content: string };

export default function page() {
  const [chats, set_chats] = useState<chat[]>([]), [messages, set_messages] = useState<message[]>([]);
  const [id, set_id] = useState(''), [question, set_question] = useState(''), [busy, set_busy] = useState(false), [error, set_error] = useState('');
  const [files, set_files] = useState<File[]>([]);
  const [before, set_before] = useState<number | null>(null), [history_loading, set_history_loading] = useState(false);
  const [quiz_topic, set_quiz_topic] = useState<{ topic: string } | null>(null);
  const [view, set_view] = useState<'learn' | 'flashcards' | 'quiz' | 'planner' | 'podcast' | 'smartnotes' | 'transcribe' | 'debate' | 'sources' | 'companion' | 'exam' | 'mindmap'>('learn');
  const [visited, set_visited] = useState<Set<string>>(() => new Set());
  const socket = useRef<WebSocket | null>(null);
  useEffect(() => { set_visited(current => current.has(view) ? current : new Set(current).add(view)); }, [view]);
  const refresh = async () => {
    const res = await fetch('/chats', { cache: 'no-store' });
    if (!res.ok) throw new Error('Could not load your sessions.');
    const data = await res.json(); set_chats(data.chats);
  };
  useEffect(() => { void refresh().catch(() => set_error('Could not load your sessions.')); return () => socket.current?.close(); }, []);
  const open = async (chat_id: string) => {
    if (busy || history_loading) return;
    set_history_loading(true);
    try {
      set_error(''); const res = await fetch(`/chats/${encodeURIComponent(chat_id)}`, { cache: 'no-store' });
      if (!res.ok) throw new Error('Could not open this session.');
      const data = await res.json(); set_view('learn'); set_id(chat_id); set_messages(data.messages); set_before(data.before); set_files([]);
    } catch { set_error('Could not open this session.'); }
    finally { set_history_loading(false); }
  };
  const load_earlier = async () => {
    if (!id || !before || history_loading) return;
    set_history_loading(true); set_error('');
    try {
      const res = await fetch(`/chats/${encodeURIComponent(id)}?before=${before}`, { cache: 'no-store' });
      if (!res.ok) throw new Error('Could not load earlier messages.');
      const data = await res.json(); set_messages(current => [...data.messages, ...current]); set_before(data.before);
    } catch { set_error('Could not load earlier messages.'); }
    finally { set_history_loading(false); }
  };
  const submit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault(); const q = question.trim(); if (!q || busy || history_loading) return;
    set_busy(true); set_error(''); set_question('');
    try {
      await refresh();
      const form = new FormData();
      if (files.length) {
        form.set('q', q); if (id) form.set('chatId', id);
        for (const file of files) form.append('files', file);
      }
      const res = await fetch('/chat', files.length ? { method: 'POST', body: form } : { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ q, ...(id ? { chatId: id } : {}) }) });
      if (!res.ok) throw new Error(files.length && res.status === 400 ? 'Could not read those files. Check their format and try again.' : 'Could not start the answer. Check your model settings and try again.');
      const data = await res.json(); set_id(data.chatId); set_files([]); set_messages(current => [...current, { role: 'user', content: q }]);
      const url = new URL(data.stream, window.location.href); url.protocol = url.protocol === 'https:' ? 'wss:' : 'ws:';
      const ws = new WebSocket(url); socket.current = ws;
      let received = false, failed = false;
      ws.onmessage = event => {
        try {
          const item = JSON.parse(event.data);
          if (item.type === 'answer' && typeof item.answer === 'string') { received = true; set_messages(current => [...current, { role: 'assistant', content: item.answer }]); }
          if (item.type === 'error') { failed = true; set_error('The answer could not be generated. Check your model settings and try again.'); }
        } catch { failed = true; set_error('The response could not be read.'); }
      };
      ws.onerror = () => { failed = true; set_error('The connection was interrupted. Open the session to check its progress.'); };
      ws.onclose = () => { if (!received && !failed) set_error('The connection closed before an answer arrived.'); set_busy(false); socket.current = null; void refresh().catch(() => {}); };
    } catch (err) { set_question(q); set_busy(false); set_error(err instanceof Error ? err.message : 'Could not start the answer.'); }
  };
  const fresh = () => { if (!busy && !history_loading) { set_view('learn'); set_id(''); set_messages([]); set_before(null); set_files([]); set_error(''); } };
  const select_files = (event: React.ChangeEvent<HTMLInputElement>) => {
    const selected = Array.from(event.target.files || []); event.target.value = '';
    const types: Record<string, string> = { txt: 'text/plain', md: 'text/markdown', pdf: 'application/pdf', docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' };
    const normalized: File[] = [];
    for (const file of selected) {
      const type = types[file.name.split('.').pop()?.toLowerCase() || ''];
      if (!type || file.size > 1048576 || !file.size) { set_error('Choose non-empty PDF, DOCX, TXT, or Markdown files up to 1 MB each.'); return; }
      normalized.push(file.type === type ? file : new File([file], file.name, { type, lastModified: file.lastModified }));
    }
    if (files.length + normalized.length > 4) { set_error('Choose up to four files per message.'); return; }
    set_error(''); set_files(current => [...current, ...normalized]);
  };
  return <div className="workspace">
    <aside className="sidebar"><button className="brand" onClick={fresh}><span className="brandmark">✦</span> PageLM</button>
      <button className="new-chat" onClick={fresh} disabled={busy || history_loading}>＋ <span>New session</span></button>
      <div className="nav-label">Workspace</div><button className={view === 'learn' ? 'nav-active' : 'nav-item'} onClick={() => set_view('learn')}>◈ <span>Learn</span></button><button className={view === 'quiz' ? 'nav-active' : 'nav-item'} onClick={() => set_view('quiz')}>◇ <span>Practice quiz</span></button><button className={view === 'flashcards' ? 'nav-active' : 'nav-item'} onClick={() => set_view('flashcards')}>▤ <span>Flashcards</span></button><button className={view === 'planner' ? 'nav-active' : 'nav-item'} onClick={() => set_view('planner')}>▦ <span>Planner</span></button><button className={view === 'podcast' ? 'nav-active' : 'nav-item'} onClick={() => set_view('podcast')}>◉ <span>Podcast</span></button><button className={view === 'smartnotes' ? 'nav-active' : 'nav-item'} onClick={() => set_view('smartnotes')}>▧ <span>Smart Notes</span></button>
      <button className={view === 'transcribe' ? 'nav-active' : 'nav-item'} onClick={() => set_view('transcribe')}>♫ <span>Transcribe</span></button>
      <button className={view === 'debate' ? 'nav-active' : 'nav-item'} onClick={() => set_view('debate')}>◈ <span>Debate</span></button>
      <button className={view === 'sources' ? 'nav-active' : 'nav-item'} onClick={() => set_view('sources')}>▤ <span>Sources</span></button>
      <button className={view === 'companion' ? 'nav-active' : 'nav-item'} onClick={() => set_view('companion')}>✧ <span>Study Companion</span></button>
      <button className={view === 'exam' ? 'nav-active' : 'nav-item'} onClick={() => set_view('exam')}>◇ <span>ExamLab</span></button>
      <button className={view === 'mindmap' ? 'nav-active' : 'nav-item'} onClick={() => set_view('mindmap')}>◉ <span>Mind map</span></button>
      <div className="nav-label">Recent sessions</div><div className="recent">{chats.length ? chats.map(chat => <button key={chat.id} className={chat.id === id ? 'selected' : ''} onClick={() => void open(chat.id)} disabled={busy || history_loading}>{chat.title}</button>) : <p>No sessions yet</p>}</div>
      <div className="sidebar-foot">Your space to think clearly.</div>
    </aside>
    <main className="main"><header><button className="mobile-brand" onClick={fresh}>✦ PageLM</button><select className="mobile-view" aria-label="Workspace" value={view} onChange={event => set_view(event.target.value === 'flashcards' ? 'flashcards' : event.target.value === 'quiz' ? 'quiz' : event.target.value === 'planner' ? 'planner' : event.target.value === 'podcast' ? 'podcast' : event.target.value === 'smartnotes' ? 'smartnotes' : event.target.value === 'transcribe' ? 'transcribe' : event.target.value === 'debate' ? 'debate' : event.target.value === 'sources' ? 'sources' : event.target.value === 'companion' ? 'companion' : event.target.value === 'exam' ? 'exam' : event.target.value === 'mindmap' ? 'mindmap' : 'learn')}><option value="learn">Learn</option><option value="quiz">Practice quiz</option><option value="flashcards">Flashcards</option><option value="planner">Planner</option><option value="podcast">Podcast</option><option value="smartnotes">Smart Notes</option><option value="transcribe">Transcribe</option><option value="debate">Debate</option><option value="sources">Sources</option><option value="companion">Study Companion</option><option value="exam">ExamLab</option><option value="mindmap">Mind map</option></select>{view === 'learn' && <select className="mobile-sessions" aria-label="Recent sessions" value={id} onChange={event => event.target.value ? void open(event.target.value) : fresh()} disabled={busy || history_loading}><option value="">New session</option>{chats.map(chat => <option key={chat.id} value={chat.id}>{chat.title}</option>)}</select>}<span className="crumb">PageLM <span>/</span> {view === 'learn' ? 'Learn' : view === 'quiz' ? 'Practice quiz' : view === 'planner' ? 'Planner' : view === 'podcast' ? 'Podcast' : view === 'smartnotes' ? 'Smart Notes' : view === 'transcribe' ? 'Transcribe' : view === 'debate' ? 'Debate' : view === 'sources' ? 'Sources' : view === 'companion' ? 'Study Companion' : view === 'exam' ? 'ExamLab' : view === 'mindmap' ? 'Mind map' : 'Flashcards'}</span><span className="header-note">A quieter place to learn</span></header>
      <div hidden={view !== 'exam'}><Exam /></div>
      {(view === 'quiz' || visited.has('quiz')) && <div hidden={view !== 'quiz'}><Quiz requested_topic={quiz_topic} /></div>}
      {(view === 'podcast' || visited.has('podcast')) && <div hidden={view !== 'podcast'}><Podcast /></div>}
      {(view === 'transcribe' || visited.has('transcribe')) && <div hidden={view !== 'transcribe'}><Transcribe /></div>}
      {(view === 'mindmap' || visited.has('mindmap')) && <div hidden={view !== 'mindmap'}><Mindmap /></div>}
      {view === 'flashcards' ? <Flashcards /> : view === 'planner' ? <Planner /> : view === 'smartnotes' ? <Smartnotes /> : view === 'debate' ? <Debate /> : view === 'sources' ? <Sources /> : view === 'companion' ? <Companion /> : view === 'learn' ? <div className={messages.length ? 'content reading' : 'content'}>
        {!messages.length && <div className="intro"><div className="intro-mark">✦</div><p>Learn something new</p><h1>What are we studying today?</h1><span>Ask a question, explore an idea, or work through something difficult.</span></div>}
        {before && <button className="history-more" type="button" onClick={() => void load_earlier()} disabled={history_loading || busy}>{history_loading ? 'Loading…' : 'Load earlier messages'}</button>}
        {messages.map((message, index) => message.role === 'user' ? <div className="question" key={index}><span>Your question</span><h1>{message.content}</h1></div> : <Answer key={index} raw={message.content} index={index} practice={topic => { set_quiz_topic({ topic }); set_view('quiz'); }} />)}
        {busy && <div className="working" role="status"><i /> Thinking through your question…</div>}
        {error && <p className="error" role="alert">{error}</p>}
        <form className="composer" onSubmit={submit}><label htmlFor="question" className="sr-only">Your question</label><textarea id="question" value={question} onChange={event => set_question(event.target.value)} placeholder={messages.length ? 'Ask a follow-up question…' : 'Ask anything you want to understand…'} maxLength={10000} rows={3} disabled={busy || history_loading} />{files.length > 0 && <ul className="attachments" aria-label="Selected files">{files.map((file, index) => <li key={`${file.name}-${file.lastModified}-${index}`}><span title={file.name}>{file.name}</span><button type="button" aria-label={`Remove ${file.name}`} onClick={() => set_files(current => current.filter((_, i) => i !== index))} disabled={busy || history_loading}>×</button></li>)}</ul>}<div className="composer-bottom"><label className="attach">＋ Add sources<input className="sr-only" type="file" accept=".pdf,.docx,.txt,.md,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document,text/plain,text/markdown" multiple onChange={select_files} disabled={busy || history_loading} /></label><button type="submit" disabled={busy || history_loading || !question.trim()} aria-label="Send question">↑</button></div><p className="file-hint">PDF, DOCX, TXT or Markdown · up to 4 files, 1 MB each</p></form>
        {!messages.length && <div className="suggestions">{['Explain a difficult concept', 'Help me understand a topic', 'Walk me through an example'].map(value => <button key={value} onClick={() => set_question(value)}>{value} ↗</button>)}</div>}
      </div> : null}
    </main>
  </div>;
}
