'use client';

import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Icon } from '../../_components/Icon';
import { useWorkspace } from '../../_components/WorkspaceProvider';
import SourcePicker from '../../_components/SourcePicker';
import { useSettingsResource } from '../../_components/ProviderSettings';
import type { ChatLength, ChatMode, ChatSession } from './chat-store';

const types: Record<string, string> = {
  txt: 'text/plain', md: 'text/markdown', pdf: 'application/pdf',
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
};

type Recognition = {
  start: () => void;
  abort: () => void;
  onresult: ((event: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
  onend: (() => void) | null;
  onerror: (() => void) | null;
};

function usePreference(name: 'memory' | 'web') {
  const key = 'pagelm-access-' + name;
  const [enabled, setEnabled] = useState(true);
  useEffect(() => {
    try { setEnabled(localStorage.getItem(key) !== 'false'); } catch {}
  }, [key]);
  return [enabled, (value: boolean) => {
    setEnabled(value);
    try { localStorage.setItem(key, String(value)); } catch {}
  }] as const;
}

export default function Composer({ id, established, session, onSubmitted }: {
  id: string;
  established: boolean;
  session: ChatSession;
  onSubmitted: (id: string) => void;
}) {
  const { chat, toast, openDialog, openStudio, ready, activeNotebookId } = useWorkspace();
  const notebookId = established ? session.notebookId : activeNotebookId;
  const sourceIds = notebookId ? session.sourceSelections?.[notebookId] ?? [] : [];
  const models = useSettingsResource<{ activeModel?: string }>(ready ? '/api/v1/models' : null, 'Could not load model settings.', true);
  const input = useRef<HTMLTextAreaElement>(null);
  const upload = useRef<HTMLInputElement>(null);
  const recognition = useRef<Recognition | null>(null);
  const [canDictate, setCanDictate] = useState(false);
  const [listening, setListening] = useState(false);
  const [mode, setMode] = useState<ChatMode>('Chat');
  const [length, setLength] = useState<ChatLength>('Medium');
  const [web, setWeb] = usePreference('web');
  const [dragging, setDragging] = useState(false);
  const blocked = session.pending || (established && !session.loaded);

  useEffect(() => {
    const browser = window as typeof window & {
      SpeechRecognition?: new () => Recognition;
      webkitSpeechRecognition?: new () => Recognition;
    };
    const SpeechRecognition = browser.SpeechRecognition ?? browser.webkitSpeechRecognition;
    if (!SpeechRecognition) return;
    const instance = new SpeechRecognition();
    recognition.current = instance;
    setCanDictate(true);
    instance.onresult = event => {
      const text = Array.from(event.results, value => value[0]?.transcript ?? '').join(' ').trim();
      const existing = chat.read(id).draft;
      if (text) chat.saveDraft(id, { draft: [existing, text].filter(Boolean).join(' ').slice(0, 10000) });
      input.current?.focus();
    };
    instance.onend = () => setListening(false);
    instance.onerror = () => { setListening(false); toast('Dictation is unavailable. Check microphone permissions.'); };
    return () => {
      recognition.current = null;
      instance.onend = instance.onerror = instance.onresult = null;
      instance.abort();
    };
  }, [chat, id, toast]);

  useLayoutEffect(() => {
    const element = input.current;
    if (!element) return;
    element.style.height = 'auto';
    element.style.height = `${Math.min(element.scrollHeight, 160)}px`;
  }, [session.draft]);

  function addFiles(selected: FileList) {
    const { files } = chat.read(id);
    if (blocked || !selected.length) return;
    if (selected.length + files.length > 4) return toast('Choose up to four files.');
    const next = [];
    for (const file of Array.from(selected)) {
      const mime = types[file.name.split('.').at(-1)?.toLowerCase() ?? ''];
      if (!mime || !file.size || file.size > 1048576) return toast('Choose PDF, DOCX, TXT or Markdown files up to 1 MB.');
      next.push(file.type === mime ? file : new File([file], file.name, { type: mime, lastModified: file.lastModified }));
    }
    chat.saveDraft(id, { files: [...files, ...next] });
  }

  async function send() {
    let memory = true;
    try { memory = localStorage.getItem('pagelm-access-memory') !== 'false'; } catch {}
    const result = await chat.submit(id, mode, length, memory, web, notebookId, sourceIds);
    if (result) onSubmitted(result);
  }

  return <div className="composer-zone react-composer-zone">
    <form className={`composer react-composer${dragging ? ' dragging' : ''}`}
      onSubmit={event => { event.preventDefault(); void send(); }}
      onDragOver={event => { if (event.dataTransfer.types.includes('Files')) { event.preventDefault(); setDragging(true); } }}
      onDragLeave={event => { if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setDragging(false); }}
      onDrop={event => { if (!event.dataTransfer.files.length) return; event.preventDefault(); setDragging(false); addFiles(event.dataTransfer.files); }}>
      {notebookId && <SourcePicker compact notebookId={notebookId} lockedNotebook={established} disabled={blocked}
        selectedSourceIds={sourceIds}
        onSourcesChange={ids => chat.saveDraft(id, { sourceSelections: { ...chat.read(id).sourceSelections, [notebookId]: ids } })} />}
      {session.files.length > 0 && <ul className="chat-attachments" aria-label="Files to attach">
        {session.files.map((file, index) => <li key={`${index}-${file.name}`}>
          <span>{file.name}</span><button type="button" aria-label={`Remove ${file.name}`} disabled={blocked}
            onClick={() => chat.saveDraft(id, { files: session.files.filter((_, position) => position !== index) })}>×</button>
        </li>)}
      </ul>}
      <label className="chat-sr" htmlFor="prompt">Message PageLM</label>
      <textarea ref={input} id="prompt" rows={1} maxLength={10000} value={session.draft}
        placeholder="Ask anything or add a source…" disabled={blocked}
        onChange={event => chat.saveDraft(id, { draft: event.target.value })}
        onKeyDown={event => {
          if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) {
            event.preventDefault();
            void send();
          }
        }} />
      <div className="react-composer-controls">
        <input ref={upload} type="file" multiple hidden accept=".txt,.md,.pdf,.docx"
          onChange={event => { if (event.target.files) addFiles(event.target.files); event.target.value = ''; }} />
        <div className="react-composer-options">
          <button type="button" className="chat-square" aria-label="Attach files" title="Attach files" disabled={blocked} onClick={() => upload.current?.click()}><Icon name="plus" size={18} /></button>
          <select aria-label="Answer mode" value={mode} onChange={event => setMode(event.target.value as ChatMode)}>
            <option>Chat</option><option>Explain</option><option>Summarize</option>
          </select>
          <select aria-label="Answer length" value={length} onChange={event => setLength(event.target.value as ChatLength)}>
            <option>Short</option><option>Medium</option><option>Detailed</option>
          </select>
          <select aria-label="Answer format" title="Choose a lesson, editable bar chart, or editable table" disabled={blocked} value={session.artifactKind ?? ''}
            onChange={event => {
              const value = event.target.value;
              chat.saveDraft(id, { artifactKind: value === 'chart' || value === 'table' ? value : undefined });
            }}>
            <option value="">Lesson</option><option value="chart">Bar chart</option><option value="table">Table</option>
          </select>
        </div>
        <div className="react-composer-tools">
          <button type="button" className="chat-square" aria-label="LongMemory settings" title="LongMemory settings" onClick={() => openDialog('memory')}><Icon name="brain" size={17} /></button>
          <button type="button" className="chat-square" aria-pressed={web} aria-label="Search the web" title="Search the web" onClick={() => setWeb(!web)}><Icon name="globe" size={17} /></button>
          <button type="button" className="chat-square" aria-label="Studio shortcuts" title="Studio shortcuts" onClick={() => openStudio(session.draft.trim() || session.messages.findLast(message => message.role === 'user')?.content || '')}><Icon name="studio" size={17} /></button>
          <button type="button" className="chat-model-trigger" title={models.data?.activeModel || 'Switch model'}
            aria-label="Switch model" onClick={() => openDialog('model')}>{models.data?.activeModel || 'Model'}</button>
          {canDictate && <button type="button" className="chat-square chat-dictation" aria-label={listening ? 'Stop dictation' : 'Dictate message'}
            aria-pressed={listening} disabled={blocked} onClick={() => {
              if (listening) { recognition.current?.abort(); setListening(false); }
              else try { recognition.current?.start(); setListening(true); } catch { toast('Could not start dictation.'); }
            }}><Icon name="mic" size={18} /></button>}
          {session.pending
            ? <button type="button" className="chat-square chat-send" title={session.uploading ? 'Cancel upload' : 'Stop receiving answer'}
              aria-label={session.uploading ? 'Cancel upload' : 'Stop receiving answer'} onClick={() => chat.pause(id)}>■</button>
            : <button type="submit" id="sendButton" className="send chat-square chat-send" aria-label="Send message"
              disabled={blocked || (!session.draft.trim() && !session.files.length && !sourceIds.length)}><Icon name="send" size={18} /></button>}
        </div>
      </div>
    </form>
  </div>;
}
