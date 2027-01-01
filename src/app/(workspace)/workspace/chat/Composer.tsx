'use client';

import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { MotionConfig } from 'motion/react';
import { Cpu, Paperclip, Mic, MicOff, X } from 'lucide-react';
import { Icon } from '../../_components/Icon';
import { useWorkspace } from '../../_components/WorkspaceProvider';
import SourcePicker from '../../_components/SourcePicker';
import { jsonPost, modelSettingsChanged, settingsRequest, useSettingsResource } from '../../_components/ProviderSettings';
import { apiRequest } from '../../_components/workspace-api';
import { readStoredChatControls, useChatControls } from './chat-preferences';
import type { ChatCompareModelOption, ChatSession } from './chat-store';
import type { ChatExtendedArtifactKind } from './chat-protocol';
import type { CustomTutorPersona } from '../../../../modules/ai/custom-tutors';
import {
  CompareModelPicker,
  CustomTutorDrawer,
  PromptLibraryDrawer,
  SLASH_COMMAND_ITEMS,
} from './ChatP2Panels';

import { PromptInput } from './_beui/components/agents/prompt-input';
import { Button } from './_beui/components/motion/button';
import {
  DropdownMenuCheckboxItem, DropdownMenuItem, DropdownMenuLabel, DropdownMenuRadioGroup,
  DropdownMenuRadioItem, DropdownMenuSeparator, DropdownMenuSub, DropdownMenuSubContent, DropdownMenuSubTrigger,
} from './_beui/components/motion/dropdown-menu';

const modelsUrl = '/api/v1/models';
const studioCommands = SLASH_COMMAND_ITEMS.map(({ cmd, desc }) => ({ value: cmd.slice(1), label: cmd.slice(1), description: desc }));
const formatLabels: Record<ChatExtendedArtifactKind | '', string> = {
  '': 'Lesson', widget: 'Interactive widget', diagram: 'Diagram', chart: 'Bar chart', table: 'Table',
};

function ChoiceMenu<T extends string>({ label, value, values, onChange, disabled }: {
  label: string;
  value: T;
  values: readonly T[];
  onChange: (value: T) => void;
  disabled?: boolean;
}) {
  return <DropdownMenuSub>
    <DropdownMenuSubTrigger disabled={disabled}>{label}</DropdownMenuSubTrigger>
    <DropdownMenuSubContent>
      <DropdownMenuRadioGroup value={value} onValueChange={next => {
        const choice = values.find(option => option === next);
        if (choice !== undefined) onChange(choice);
      }}>
        {values.map(option => <DropdownMenuRadioItem key={option} value={option} closeOnSelect>{option}</DropdownMenuRadioItem>)}
      </DropdownMenuRadioGroup>
    </DropdownMenuSubContent>
  </DropdownMenuSub>;
}

function ModelChoices({ provider, activeModel, onChange, onBrowse }: {
  provider?: string;
  activeModel: string;
  onChange: (model: string) => void;
  onBrowse: () => void;
}) {
  const catalog = useSettingsResource<{ models: { id: string; name?: string }[] }>(
    provider ? `${modelsUrl}?provider=${encodeURIComponent(provider)}` : null, 'Could not load models.', true,
  );
  const choices = [...(catalog.data?.models ?? [])];
  if (activeModel && !choices.some(option => option.id === activeModel)) choices.unshift({ id: activeModel });
  return <>
    <DropdownMenuRadioGroup value={activeModel} onValueChange={onChange}>
      {choices.map(({ id, name }) => <DropdownMenuRadioItem key={id} value={id} textValue={name || id} closeOnSelect>
        <span className="min-w-0 truncate">{name || id}</span>
      </DropdownMenuRadioItem>)}
    </DropdownMenuRadioGroup>
    {catalog.loading && <DropdownMenuLabel>Loading models…</DropdownMenuLabel>}
    {catalog.error && <DropdownMenuLabel>{catalog.error}</DropdownMenuLabel>}
    {choices.length > 0 && <DropdownMenuSeparator />}
    <DropdownMenuItem onSelect={onBrowse}>Browse providers…</DropdownMenuItem>
  </>;
}

const types: Record<string, string> = {
  txt: 'text/plain', md: 'text/markdown', pdf: 'application/pdf',
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
};

type Recognition = {
  start: () => void;
  abort: () => void;
  onresult: ((event: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
  onstart: (() => void) | null;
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
  const { chat, toast, openDialog, openStudio, navigate, ready, activeNotebookId, lite, prefs } = useWorkspace();
  const notebookId = established ? session.notebookId : activeNotebookId;
  const sourceIds = notebookId ? session.sourceSelections?.[notebookId] ?? [] : [];
  const models = useSettingsResource<{ activeModel?: string; activeProvider?: string }>(ready ? modelsUrl : null, 'Could not load model settings.', true);
  const provider = models.data?.activeProvider;
  const activeModel = models.data?.activeModel ?? '';
  const [changingModel, setChangingModel] = useState(false);
  const modelPending = useRef(false);
  const input = useRef<HTMLTextAreaElement>(null);
  const upload = useRef<HTMLInputElement>(null);
  const drawer = useRef<HTMLDivElement>(null);
  const closeSources = useRef<HTMLButtonElement>(null);
  const recognition = useRef<Recognition | null>(null);
  const [canDictate, setCanDictate] = useState(false);
  const [listening, setListening] = useState(false);
  const [controls, updateControls] = useChatControls();
  const [dragging, setDragging] = useState(false);
  const [activeDrawer, setActiveDrawer] = useState<'prompts' | 'tutors' | 'compare' | 'sources' | null>(null);
  const [compareModels, setCompareModels] = useState<ChatCompareModelOption[]>([]);

  const blocked = session.pending || (established && !session.loaded);
  const isTemporary = !!session.temporary;
  const comparing = compareModels.length >= 2 && !session.artifactKind;
  const researching = controls.deepResearch && !session.artifactKind && !comparing;
  const stopLabel = session.uploading ? (session.files.length ? 'Cancel upload' : 'Cancel request') : 'Stop receiving answer';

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
    instance.onstart = () => setListening(true);
    instance.onend = () => setListening(false);
    instance.onerror = () => { setListening(false); toast('Dictation is unavailable. Check microphone permissions.'); };
    return () => {
      recognition.current = null;
      instance.onstart = instance.onend = instance.onerror = instance.onresult = null;
      instance.abort();
    };
  }, [chat, id, toast]);

  useLayoutEffect(() => {
    const close = activeDrawer === 'sources' ? closeSources.current : drawer.current?.querySelector<HTMLButtonElement>('button[aria-label^="Close"]');
    if (activeDrawer) close?.focus({ preventScroll: true });
  }, [activeDrawer]);

  function toggleDictation() {
    if (listening) {
      recognition.current?.abort();
      setListening(false);
      input.current?.focus({ preventScroll: true });
    } else {
      try { recognition.current?.start(); } catch { toast('Could not start dictation.'); }
    }
  }

  async function switchModel(model: string) {
    if (!provider || model === activeModel || modelPending.current) return;
    modelPending.current = true;
    setChangingModel(true);
    try {
      await settingsRequest(modelsUrl, 'Could not select that model.', jsonPost({ provider, model }));
      models.replace({ activeProvider: provider, activeModel: model });
      window.dispatchEvent(new Event(modelSettingsChanged));
      toast('Active model updated.');
    } catch (error) {
      toast((error as Error).message);
    } finally {
      modelPending.current = false;
      setChangingModel(false);
    }
  }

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
    if (modelPending.current) return;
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

  const placeholder = session.quotes.length ? 'Ask about the quoted passage…'
    : researching ? 'What would you like to research?'
    : comparing ? `Ask ${compareModels.length} models side-by-side…`
    : controls.socratic ? 'What would you like to work through?'
    : isTemporary ? 'Message PageLM in temporary chat…'
    : established ? 'Ask a follow-up…' : 'Ask about a topic or a source…';

  function closeDrawer() {
    setActiveDrawer(null);
    input.current?.focus({ preventScroll: true });
  }

  const actions = [{ value: 'attach', label: 'Attach files', description: 'PDF, DOCX, TXT or Markdown', icon: <Paperclip className="size-4" />, disabled: blocked }];
  const activeOptions = [
    isTemporary && 'Temporary chat',
    researching && 'Deep Research',
    comparing && `Comparing ${compareModels.length} models`,
    controls.socratic && 'Socratic',
    activeTutor?.name,
    session.artifactKind && formatLabels[session.artifactKind],
  ].filter(Boolean).join(' · ');
  const sourcesOpen = activeDrawer === 'sources';

  return <div className="react-composer-zone">
    {activeDrawer && !sourcesOpen && <div ref={drawer}>
    {activeDrawer === 'prompts' && (
      <PromptLibraryDrawer
        currentDraft={session.draft}
        onInsertPrompt={(text) => {
          chat.saveDraft(id, { draft: text.slice(0, 10000) });
          requestAnimationFrame(() => input.current?.focus());
        }}
        onClose={closeDrawer}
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
        onClose={closeDrawer}
      />
    )}
    {activeDrawer === 'compare' && (
      <CompareModelPicker
        selected={compareModels}
        onChange={setCompareModels}
        onClose={closeDrawer}
      />
    )}

    </div>}
    <div className="pagelm-beui">
      {notebookId && <section className="composer-source-panel" hidden={!sourcesOpen}
        onKeyDown={event => {
          if (event.key === 'Escape' && !event.defaultPrevented) {
            event.preventDefault();
            closeDrawer();
          }
        }}>
        <header>
          <h2>Notebook sources</h2>
          <button type="button" ref={closeSources} aria-label="Close notebook sources" onClick={closeDrawer}><X size={18} /></button>
        </header>
        <SourcePicker embeddedOpen={sourcesOpen} label="Notebook sources" notebookId={notebookId} lockedNotebook={established}
          disabled={blocked} selectedSourceIds={sourceIds}
          onSourcesChange={ids => chat.saveDraft(id, { sourceSelections: { ...chat.read(id).sourceSelections, [notebookId]: ids } })} />
      </section>}
      <MotionConfig reducedMotion={lite || !prefs.motion ? 'always' : 'user'}>
        <PromptInput className={`react-composer${dragging ? ' dragging' : ''}`}
          inputRef={input} id="prompt" maxLength={10000} value={session.draft} placeholder={placeholder}
          minRows={established ? 1 : 2} maxRows={6}
          readOnly={blocked || changingModel}
          aria-label="Message PageLM" aria-describedby="composer-shortcuts"
          labels={{ addToPrompt: 'Prompt tools', send: 'Send message', stop: stopLabel }}
          actionText="Tools" sendText={established ? undefined : 'Send'} stopText={established ? undefined : 'Stop'}
          onValueChange={draft => chat.saveDraft(id, { draft })}
          hasContext={!!(session.quotes.length || session.files.length || sourceIds.length)}
          loading={session.pending} onSubmit={send} onStop={() => chat.pause(id)}
          formProps={{
            onDragOver: event => {
              if (event.dataTransfer.types.includes('Files')) { event.preventDefault(); setDragging(!blocked); }
            },
            onDragLeave: event => { if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setDragging(false); },
            onDrop: event => {
              if (!event.dataTransfer.files.length) return;
              event.preventDefault(); setDragging(false); addFiles(event.dataTransfer.files);
            },
          }}
          commands={/^\s*\/[\w-]*$/.test(session.draft) ? studioCommands : undefined}
          actions={actions} onAction={() => upload.current?.click()}
          actionMenu={<>
            {notebookId && <DropdownMenuItem onSelect={() => setActiveDrawer('sources')} disabled={blocked}>
              <Icon name="book" size={16} /> Notebook sources
            </DropdownMenuItem>}
            {canDictate && <DropdownMenuItem disabled={blocked} onSelect={toggleDictation}>
              {listening ? <MicOff size={16} /> : <Mic size={16} />} {listening ? 'Stop dictation' : 'Dictate message'}
            </DropdownMenuItem>}
            <DropdownMenuSeparator />
            <DropdownMenuSub>
              <DropdownMenuSubTrigger textValue="Model" disabled={changingModel}>
                <Cpu size={16} />
                <span className="min-w-0 truncate">{activeModel ? `Model: ${activeModel}` : 'Choose model'}</span>
              </DropdownMenuSubTrigger>
              <DropdownMenuSubContent>
                <ModelChoices provider={provider} activeModel={activeModel} onChange={switchModel} onBrowse={() => openDialog('model')} />
              </DropdownMenuSubContent>
            </DropdownMenuSub>
            <DropdownMenuSub>
              <DropdownMenuSubTrigger><Icon name="settings" size={16} /> Answer options</DropdownMenuSubTrigger>
              <DropdownMenuSubContent>
                <ChoiceMenu label={`Mode: ${controls.mode}`} value={controls.mode} values={['Chat', 'Explain', 'Summarize']}
                  onChange={mode => updateControls({ mode })} />
                <ChoiceMenu label={`Length: ${controls.length}`} value={controls.length} values={['Concise', 'Balanced', 'Detailed']}
                  onChange={length => updateControls({ length })} />
                <ChoiceMenu label={`Level: ${controls.level}`} value={controls.level} values={['High School', 'Undergraduate', 'Advanced']}
                  onChange={level => updateControls({ level })} />
                <DropdownMenuSub>
                  <DropdownMenuSubTrigger disabled={blocked}>Format: {formatLabels[session.artifactKind ?? '']}</DropdownMenuSubTrigger>
                  <DropdownMenuSubContent>
                    <DropdownMenuRadioGroup value={session.artifactKind ?? ''}
                      onValueChange={value => chat.saveDraft(id, { artifactKind: value ? value as ChatExtendedArtifactKind : undefined })}>
                      {Object.entries(formatLabels).map(([value, label]) => <DropdownMenuRadioItem key={value} value={value} closeOnSelect>{label}</DropdownMenuRadioItem>)}
                    </DropdownMenuRadioGroup>
                  </DropdownMenuSubContent>
                </DropdownMenuSub>
              </DropdownMenuSubContent>
            </DropdownMenuSub>
            <DropdownMenuCheckboxItem checked={controls.web} onCheckedChange={web => updateControls({ web })}>
              <Icon name="globe" size={16} /> Search the web
            </DropdownMenuCheckboxItem>
            <DropdownMenuCheckboxItem checked={controls.deepResearch} onCheckedChange={deepResearch => updateControls({ deepResearch })}>
              <ResearchGlyph /> Deep Research
            </DropdownMenuCheckboxItem>
            <DropdownMenuItem onSelect={() => setActiveDrawer('compare')}><CompareGlyph /> Compare models</DropdownMenuItem>
            <DropdownMenuSub>
              <DropdownMenuSubTrigger><SocraticGlyph /> Study tools</DropdownMenuSubTrigger>
              <DropdownMenuSubContent>
                <DropdownMenuCheckboxItem checked={controls.socratic} onCheckedChange={socratic => updateControls({ socratic })}>
                  <SocraticGlyph /> Socratic tutor
                </DropdownMenuCheckboxItem>
                <DropdownMenuItem onSelect={() => setActiveDrawer('tutors')}><Icon name="learn" size={16} /> Custom tutors</DropdownMenuItem>
                <DropdownMenuItem onSelect={() => setActiveDrawer('prompts')}><Icon name="notes" size={16} /> Prompt library</DropdownMenuItem>
                {onToggleVoice && <DropdownMenuCheckboxItem checked={!!voiceOpen} onCheckedChange={onToggleVoice} closeOnSelect>
                  <Icon name="audio" size={16} /> Voice Tutor
                </DropdownMenuCheckboxItem>}
                {onToggleCanvas && <DropdownMenuCheckboxItem checked={!!canvasOpen} onCheckedChange={onToggleCanvas} closeOnSelect>
                  <CanvasGlyph /> AI Canvas
                </DropdownMenuCheckboxItem>}
                <DropdownMenuItem onSelect={() => openStudio(session.draft.trim() || session.messages.findLast(message => message.role === 'user')?.content || '')}>
                  <Icon name="studio" size={16} /> Studio shortcuts
                </DropdownMenuItem>
              </DropdownMenuSubContent>
            </DropdownMenuSub>
            <DropdownMenuSeparator />
            <DropdownMenuCheckboxItem checked={isTemporary} disabled={blocked} onCheckedChange={toggleTemporary} closeOnSelect>
              <TemporaryGlyph /> {established && isTemporary ? 'End temporary chat' : 'Temporary chat'}
            </DropdownMenuCheckboxItem>
            <DropdownMenuItem onSelect={() => openDialog('memory')}><Icon name="brain" size={16} /> LongMemory settings</DropdownMenuItem>
          </>}
          beforePrompt={<>
            <input ref={upload} type="file" multiple hidden accept=".txt,.md,.pdf,.docx"
              onChange={event => { if (event.target.files) addFiles(event.target.files); event.target.value = ''; }} />
            <span id="composer-shortcuts" className="chat-sr">Enter sends. Shift+Enter starts a new line. Type slash for Studio commands.</span>
            {(activeOptions || listening || (sourceIds.length > 0 && !sourcesOpen)) && <div className="composer-context">
              {activeOptions && <span className="composer-mode" role="status">{activeOptions}</span>}
              {sourceIds.length > 0 && !sourcesOpen && <button type="button" onClick={() => setActiveDrawer('sources')} disabled={blocked}>
                <Icon name="book" size={14} /> {sourceIds.length} {sourceIds.length === 1 ? 'source selected' : 'sources selected'}
              </button>}
              {listening && <button type="button" onClick={toggleDictation}><MicOff size={14} /> Stop dictation</button>}
            </div>}
            {session.quotes.length > 0 && <ul className="chat-quotes-list" aria-label="Quoted passages">
              {session.quotes.map(quote => <li key={quote.id} className="chat-quote-chip">
                <span className="chat-quote-text">“{quote.text}”</span>
                <button type="button" className="chat-quote-remove" aria-label="Remove quoted passage" disabled={blocked}
                  onClick={() => chat.removeQuote(id, quote.id)}><X size={15} /></button>
              </li>)}
            </ul>}
            {session.files.length > 0 && <ul className="chat-attachments" aria-label="Files to attach">
              {session.files.map((file, index) => <li key={`${index}-${file.name}`}>
                <Paperclip size={14} aria-hidden="true" /><span title={file.name}>{file.name}</span>
                <Button size="icon" variant="ghost" className="size-7" aria-label={`Remove ${file.name}`} disabled={blocked}
                  onClick={() => chat.saveDraft(id, { files: session.files.filter((_, position) => position !== index) })}>
                  <X className="size-3.5" />
                </Button>
              </li>)}
            </ul>}
          </>}
        />
      </MotionConfig>
    </div>
  </div>;
}
