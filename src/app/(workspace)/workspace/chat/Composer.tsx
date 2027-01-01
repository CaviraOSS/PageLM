'use client';

import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Icon } from '../../_components/Icon';
import { useWorkspace } from '../../_components/WorkspaceProvider';
import SourcePicker from '../../_components/SourcePicker';
import { useSettingsResource } from '../../_components/ProviderSettings';
import { apiRequest } from '../../_components/workspace-api';
import { readStoredChatControls, useChatControls } from './chat-preferences';
import type { ChatAcademicLevel, ChatCompareModelOption, ChatMode, ChatSession } from './chat-store';
import type { ChatExtendedArtifactKind } from './chat-protocol';
import type { CustomTutorPersona } from '../../../../modules/ai/custom-tutors';
import {
  CompareModelPicker,
  CustomTutorDrawer,
  PromptLibraryDrawer,
  SlashCommandBar,
} from './ChatP2Panels';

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

function SocraticGlyph() {
  return <svg width={15} height={15} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M12 3 2.5 8 12 13l9.5-5L12 3Z" />
    <path d="M6 10.2V16c0 1.8 2.7 3.2 6 3.2s6-1.4 6-3.2v-5.8" />
    <path d="M21.5 8v6" />
  </svg>;
}

function TemporaryGlyph() {
  return <svg width={15} height={15} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M12 3a9 9 0 0 1 9 9 9 9 0 0 1-2.6 6.4" strokeDasharray="3.2 2.6" />
    <path d="M12 3a9 9 0 1 0 6.4 15.4" />
    <path d="M12 7.5V12l3 2" />
  </svg>;
}

function ResearchGlyph() {
  return <svg width={15} height={15} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <circle cx="11" cy="11" r="7" />
    <path d="m20 20-3.8-3.8M8.5 11h5M11 8.5v5" />
  </svg>;
}

function CompareGlyph() {
  return <svg width={15} height={15} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <rect x="3" y="4" width="8" height="16" rx="1.8" />
    <rect x="13" y="4" width="8" height="16" rx="1.8" />
  </svg>;
}

function CanvasGlyph() {
  return <svg width={15} height={15} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <rect x="3" y="4" width="18" height="16" rx="2.2" />
    <path d="M12 4v16M15.5 9h3M15.5 13h3" />
  </svg>;
}

export default function Composer({
  id,
  established,
  session,
  canvasOpen,
  voiceOpen,
  activeTutor,
  onTutorChanged,
  onToggleCanvas,
  onToggleVoice,
  onSubmitted,
  onExitTemporary,
}: {
  id: string;
  established: boolean;
  session: ChatSession;
  canvasOpen?: boolean;
  voiceOpen?: boolean;
  activeTutor?: CustomTutorPersona | null;
  onTutorChanged?: (tutor: CustomTutorPersona | null) => void;
  onToggleCanvas?: () => void;
  onToggleVoice?: () => void;
  onSubmitted: (id: string) => void;
  onExitTemporary?: () => void;
}) {
  const { chat, toast, openDialog, openStudio, navigate, ready, activeNotebookId } = useWorkspace();
  const notebookId = established ? session.notebookId : activeNotebookId;
  const sourceIds = notebookId ? session.sourceSelections?.[notebookId] ?? [] : [];
  const models = useSettingsResource<{ activeModel?: string }>(ready ? '/api/v1/models' : null, 'Could not load model settings.', true);
  const input = useRef<HTMLTextAreaElement>(null);
  const upload = useRef<HTMLInputElement>(null);
  const recognition = useRef<Recognition | null>(null);
  const [canDictate, setCanDictate] = useState(false);
  const [listening, setListening] = useState(false);
  const [controls, updateControls] = useChatControls();
  const [dragging, setDragging] = useState(false);
  const [activeDrawer, setActiveDrawer] = useState<'prompts' | 'tutors' | 'compare' | null>(null);
  const [compareModels, setCompareModels] = useState<ChatCompareModelOption[]>([]);

  const blocked = session.pending || (established && !session.loaded);
  const isTemporary = !!session.temporary;

  // Hydrate selected tutor metadata when tutorId is stored in preferences
  useEffect(() => {
    if (!ready || !controls.tutorId || activeTutor?.id === controls.tutorId) return;
    let cancelled = false;
    void apiRequest<{ ok: boolean; tutors: CustomTutorPersona[] }>('/api/v1/tutors')
      .then((res) => {
        if (cancelled) return;
        const match = res.tutors.find((t) => t.id === controls.tutorId) ?? null;
        onTutorChanged?.(match);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [ready, controls.tutorId, activeTutor?.id, onTutorChanged]);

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

  function toggleTemporary() {
    if (blocked) return;
    if (!established) {
      const next = !isTemporary;
      chat.saveDraft(id, { temporary: next });
      toast(next ? 'Temporary chat enabled — LongMemory and history are paused.' : 'Temporary chat turned off.');
      input.current?.focus();
      return;
    }
    if (isTemporary) {
      onExitTemporary?.();
      return;
    }
    chat.startDraft({ temporary: true });
    navigate('learn');
    toast('Started a temporary chat.');
  }

  async function send() {
    if (compareModels.length === 1) {
      toast('Pick at least 2 models for side-by-side compare, or clear Compare mode.');
      setActiveDrawer('compare');
      return;
    }
    setActiveDrawer(null);
    const latest = readStoredChatControls();
    const result = await chat.submit(
      id,
      controls.mode,
      controls.length,
      isTemporary ? false : latest.memory,
      controls.web,
      notebookId,
      sourceIds,
      {
        level: controls.level,
        socratic: controls.socratic,
        deepResearch: controls.deepResearch,
        compareModels: compareModels.length >= 2 ? compareModels : undefined,
        tutorId: controls.tutorId || undefined,
        temporary: isTemporary,
      }
    );
    if (result) onSubmitted(result);
  }

  const placeholder = session.quotes.length
    ? 'Add your question or annotation for the quoted passage…'
    : controls.deepResearch
      ? 'Ask a complex research question (decomposes, retrieves notebook + web citations & verifies claims)…'
      : compareModels.length >= 2
        ? `Ask ${compareModels.length} models side-by-side…`
        : controls.socratic
          ? 'Work through a topic step by step with Socratic guidance…'
          : isTemporary
            ? 'Ask in temporary chat (not saved to history or LongMemory)…'
            : 'Ask anything, type /flashcards /quiz /mindmap /smartnotes /planner, or add a source…';

  return <div className="composer-zone react-composer-zone">
    {activeDrawer === 'prompts' && (
      <PromptLibraryDrawer
        currentDraft={session.draft}
        onInsertPrompt={(text) => {
          chat.saveDraft(id, { draft: text.slice(0, 10000) });
          requestAnimationFrame(() => input.current?.focus());
        }}
        onClose={() => setActiveDrawer(null)}
      />
    )}
    {activeDrawer === 'tutors' && (
      <CustomTutorDrawer
        activeTutorId={controls.tutorId}
        selectedSourceIds={sourceIds}
        onSelectTutor={(tutor) => {
          updateControls({ tutorId: tutor?.id ?? '' });
          onTutorChanged?.(tutor);
          toast(tutor ? `Activated Custom Tutor: ${tutor.name}` : 'Switched back to default PageLM tutor.');
        }}
        onClose={() => setActiveDrawer(null)}
      />
    )}
    {activeDrawer === 'compare' && (
      <CompareModelPicker
        selected={compareModels}
        onChange={setCompareModels}
        onClose={() => setActiveDrawer(null)}
      />
    )}

    <form className={`composer react-composer${dragging ? ' dragging' : ''}${isTemporary ? ' is-temporary' : ''}${controls.socratic ? ' is-socratic' : ''}${controls.deepResearch ? ' is-deep-research' : ''}`}
      onSubmit={event => { event.preventDefault(); void send(); }}
      onDragOver={event => { if (event.dataTransfer.types.includes('Files')) { event.preventDefault(); setDragging(true); } }}
      onDragLeave={event => { if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setDragging(false); }}
      onDrop={event => { if (!event.dataTransfer.files.length) return; event.preventDefault(); setDragging(false); addFiles(event.dataTransfer.files); }}>
      {notebookId && <SourcePicker compact notebookId={notebookId} lockedNotebook={established} disabled={blocked}
        selectedSourceIds={sourceIds}
        onSourcesChange={ids => chat.saveDraft(id, { sourceSelections: { ...chat.read(id).sourceSelections, [notebookId]: ids } })} />}

      {(controls.socratic || isTemporary || controls.deepResearch || compareModels.length >= 2 || activeTutor) && (
        <div className="chat-composer-status" role="status">
          {activeTutor && (
            <span className="chat-status-chip is-tutor">
              <strong>{activeTutor.monogram}</strong> {activeTutor.name} ({activeTutor.subject})
            </span>
          )}
          {controls.deepResearch && (
            <span className="chat-status-chip is-research">
              <ResearchGlyph /> Deep Research: multi-step plan + claim & math verifier
            </span>
          )}
          {compareModels.length >= 2 && (
            <span className="chat-status-chip is-compare">
              <CompareGlyph /> Comparing {compareModels.map((m) => m.model).join(' vs ')}
            </span>
          )}
          {controls.socratic && <span className="chat-status-chip is-socratic"><SocraticGlyph /> Socratic tutor: guides with hints & questions</span>}
          {isTemporary && <span className="chat-status-chip is-temp"><TemporaryGlyph /> Temporary chat: skips LongMemory & history</span>}
        </div>
      )}

      {session.quotes.length > 0 && <ul className="chat-quotes-list" aria-label="Quoted passages">
        {session.quotes.map(quote => <li key={quote.id} className="chat-quote-chip">
          <span className="chat-quote-text">“{quote.text}”</span>
          <button
            type="button"
            className="chat-quote-remove"
            aria-label="Remove quoted passage"
            disabled={blocked}
            onClick={() => chat.removeQuote(id, quote.id)}
          >×</button>
        </li>)}
      </ul>}

      {session.files.length > 0 && <ul className="chat-attachments" aria-label="Files to attach">
        {session.files.map((file, index) => <li key={`${index}-${file.name}`}>
          <span>{file.name}</span><button type="button" aria-label={`Remove ${file.name}`} disabled={blocked}
            onClick={() => chat.saveDraft(id, { files: session.files.filter((_, position) => position !== index) })}>×</button>
        </li>)}
      </ul>}

      <SlashCommandBar
        draft={session.draft}
        onPickCommand={(cmd) => {
          chat.saveDraft(id, { draft: cmd });
          requestAnimationFrame(() => input.current?.focus());
        }}
      />

      <label className="chat-sr" htmlFor="prompt">Message PageLM</label>
      <textarea ref={input} id="prompt" rows={1} maxLength={10000} value={session.draft}
        placeholder={placeholder} disabled={blocked}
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
          <select aria-label="Answer mode" title="Response mode" value={controls.mode} onChange={event => updateControls({ mode: event.target.value as ChatMode })}>
            <option value="Chat">Chat</option><option value="Explain">Explain</option><option value="Summarize">Summarize</option>
          </select>
          <select aria-label="Answer length" title="Response length" value={controls.length} onChange={event => updateControls({ length: event.target.value as 'Concise' | 'Balanced' | 'Detailed' })}>
            <option value="Concise">Concise</option><option value="Balanced">Balanced</option><option value="Detailed">Detailed</option>
          </select>
          <select aria-label="Academic level" title="Academic level" value={controls.level} onChange={event => updateControls({ level: event.target.value as ChatAcademicLevel })}>
            <option value="High School">High School</option><option value="Undergraduate">Undergraduate</option><option value="Advanced">Advanced</option>
          </select>
          <select aria-label="Answer format" title="Choose a lesson, interactive widget, editable diagram, bar chart, or table" disabled={blocked} value={session.artifactKind ?? ''}
            onChange={event => {
              const value = event.target.value;
              const nextKind: ChatExtendedArtifactKind | undefined =
                value === 'chart' || value === 'table' || value === 'diagram' || value === 'widget' ? value : undefined;
              chat.saveDraft(id, { artifactKind: nextKind });
            }}>
            <option value="">Lesson</option>
            <option value="widget">Interactive widget</option>
            <option value="diagram">Diagram</option>
            <option value="chart">Bar chart</option>
            <option value="table">Table</option>
          </select>
          <button
            type="button"
            className="chat-pill-toggle"
            aria-pressed={controls.deepResearch}
            aria-label="Deep Research mode"
            title="Multi-step research planner with notebook + web retrieval, gap check, and claim verification"
            onClick={() => updateControls({ deepResearch: !controls.deepResearch })}
          >
            <ResearchGlyph /><span>Deep Research</span>
          </button>
          <button
            type="button"
            className="chat-pill-toggle"
            aria-pressed={compareModels.length >= 2 || activeDrawer === 'compare'}
            aria-label="Compare multiple models side by side"
            title="Compare 2–3 configured models side-by-side"
            onClick={() => setActiveDrawer((d) => (d === 'compare' ? null : 'compare'))}
          >
            <CompareGlyph /><span>{compareModels.length >= 2 ? `Compare (${compareModels.length})` : 'Compare'}</span>
          </button>
          <button
            type="button"
            className="chat-pill-toggle"
            aria-pressed={controls.socratic}
            aria-label="Socratic tutoring mode"
            title="Guide with targeted questions and hints instead of giving the final answer immediately"
            onClick={() => updateControls({ socratic: !controls.socratic })}
          >
            <SocraticGlyph /><span>Socratic</span>
          </button>
          <button
            type="button"
            className="chat-pill-toggle"
            aria-pressed={Boolean(controls.tutorId) || activeDrawer === 'tutors'}
            aria-label="Subject Custom Tutors"
            title="Select or create a subject-specific Custom Tutor persona"
            onClick={() => setActiveDrawer((d) => (d === 'tutors' ? null : 'tutors'))}
          >
            <span>{activeTutor ? `${activeTutor.monogram} · ${activeTutor.name}` : 'Tutors'}</span>
          </button>
          <button
            type="button"
            className="chat-pill-toggle"
            aria-pressed={activeDrawer === 'prompts'}
            aria-label="Prompt Library"
            title="Browse reusable parameterized study prompts"
            onClick={() => setActiveDrawer((d) => (d === 'prompts' ? null : 'prompts'))}
          >
            <Icon name="book" size={14} /><span>Prompts</span>
          </button>
          <button
            type="button"
            className="chat-pill-toggle chat-pill-temp"
            aria-pressed={isTemporary}
            aria-label="Temporary chat"
            title={established && !isTemporary
              ? 'Start a new temporary chat (skips LongMemory and clears when closed)'
              : 'Temporary chat: skips LongMemory capture and clears from history when closed'}
            disabled={blocked}
            onClick={toggleTemporary}
          >
            <TemporaryGlyph /><span>{established && isTemporary ? 'End temp' : 'Temporary'}</span>
          </button>
        </div>
        <div className="react-composer-tools">
          {onToggleVoice && (
            <button
              type="button"
              className="chat-pill-toggle"
              aria-pressed={!!voiceOpen}
              aria-label="Real-time Voice Tutor"
              title="Hands-free conversational Voice Tutor with live transcript and barge-in"
              onClick={onToggleVoice}
            >
              <Icon name="audio" size={15} /><span>Voice</span>
            </button>
          )}
          {onToggleCanvas && (
            <button
              type="button"
              className="chat-pill-toggle"
              aria-pressed={!!canvasOpen}
              aria-label="Toggle AI Canvas editor"
              title="Open split-pane AI Canvas collaborative document editor"
              onClick={onToggleCanvas}
            >
              <CanvasGlyph /><span>Canvas</span>
            </button>
          )}
          <button type="button" className="chat-square" aria-label="LongMemory settings" title={isTemporary ? 'LongMemory is skipped in temporary chat' : 'LongMemory settings'} onClick={() => openDialog('memory')}><Icon name="brain" size={17} /></button>
          <button type="button" className="chat-square" aria-pressed={controls.web} aria-label="Search the web" title="Search the web" onClick={() => updateControls({ web: !controls.web })}><Icon name="globe" size={17} /></button>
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
              disabled={blocked || (!session.draft.trim() && !session.quotes.length && !session.files.length && !sourceIds.length)}><Icon name="send" size={18} /></button>}
        </div>
      </div>
    </form>
  </div>;
}
