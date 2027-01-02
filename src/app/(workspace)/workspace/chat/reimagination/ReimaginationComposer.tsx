'use client';

import {
  useCallback, useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type KeyboardEvent as ReactKeyboardEvent,
} from 'react';
import {
  ArrowUp, AudioLines, BookOpen, BrainCircuit, Check, ChevronDown, Columns2, FileText, Globe, GraduationCap,
  Layers, Mic, MicOff, Paperclip, ShieldCheck, SlidersHorizontal, Sparkles, Square, Wand2, X,
} from 'lucide-react';
import { createPortal } from 'react-dom';
import { useWorkspace } from '../../../_components/WorkspaceProvider';
import SourcePicker from '../../../_components/SourcePicker';
import { jsonPost, modelSettingsChanged, settingsRequest } from '../../../_components/ProviderSettings';
import { apiRequest } from '../../../_components/workspace-api';
import LegacyStyles from '../../../_design/LegacyCss';
import { readStoredChatControls, useChatControls } from '../chat-preferences';
import type { ChatCompareModelOption, ChatSession } from '../chat-store';
import type { ChatExtendedArtifactKind } from '../chat-protocol';
import type { CustomTutorPersona } from '../../../../../modules/ai/custom-tutors';
import { CompareModelPicker, CustomTutorDrawer, PromptLibraryDrawer, SLASH_COMMAND_ITEMS } from '../ChatP2Panels';
import GlowingBorder from '@/components/pagelm/glowing-border';

type ProviderInfo = { id: string; label?: string; logo?: string; configured?: boolean; defaultModel?: string };
type ModelsState = { activeProvider?: string; activeModel?: string; providers?: ProviderInfo[] };
type CatalogModel = { id: string; name?: string; reasoning?: boolean; reasoningEfforts?: string[]; supportsReasoning?: boolean };
type CatalogState = { models: CatalogModel[] };

const ACCEPTED: Record<string, string> = {
  txt: 'text/plain', md: 'text/markdown', pdf: 'application/pdf',
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
};

const STUDIO_SHORTCUTS = [
  { route: 'notes', label: 'SmartNotes', hint: 'Turn the question into a study guide', icon: Layers },
  { route: 'cards', label: 'Flashcards', hint: 'Cards for spaced review', icon: BookOpen },
  { route: 'quiz', label: 'Practice quiz', hint: 'Check understanding with MCQs', icon: ShieldCheck },
  { route: 'mindmap', label: 'Mind map', hint: 'Connect the concepts', icon: Sparkles },
  { route: 'podcast', label: 'Podcast', hint: 'Listen to a two-voice lesson', icon: AudioLines },
] as const;

const FORMAT_LABELS: Record<ChatExtendedArtifactKind | '', string> = {
  '': 'Lesson', widget: 'Interactive widget', diagram: 'Diagram', chart: 'Bar chart', table: 'Table',
};

type Recognition = {
  start: () => void;
  abort: () => void;
  onresult: ((event: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
  onstart: (() => void) | null;
  onend: (() => void) | null;
  onerror: (() => void) | null;
};

const MODES = ['Chat', 'Explain', 'Summarize'] as const;
const LENGTHS = ['Concise', 'Balanced', 'Detailed'] as const;
const LEVELS = ['High School', 'Undergraduate', 'Advanced'] as const;
const REASONING_EFFORTS = ['low', 'medium', 'high'] as const;

export default function ReimaginationComposer({
  id,
  session,
  variant,
  established,
  onSubmitted,
  title,
  canvasOpen,
  voiceOpen,
  activeTutor,
  onTutorChanged,
  onToggleCanvas,
  onToggleVoice,
  onExitTemporary,
  onBeforeNavigate,
}: {
  id: string;
  session: ChatSession;
  variant: 'home' | 'session';
  established: boolean;
  onSubmitted?: (id: string) => void;
  title?: string;
  canvasOpen?: boolean;
  voiceOpen?: boolean;
  activeTutor?: CustomTutorPersona | null;
  onTutorChanged?: (tutor: CustomTutorPersona | null) => void;
  onToggleCanvas?: () => void;
  onToggleVoice?: () => void;
  onExitTemporary?: () => void;
  onBeforeNavigate?: () => void;
}) {
  const { chat, ready, navigate, openDialog, openStudio, toast, activeNotebookId, activeNotebook, notebooks, setActiveNotebookId } = useWorkspace();
  const notebookId = established ? session.notebookId : activeNotebookId;
  const sourceIds = notebookId ? session.sourceSelections?.[notebookId] ?? [] : [];
  const input = useRef<HTMLTextAreaElement>(null);
  const upload = useRef<HTMLInputElement>(null);
  const composer = useRef<HTMLDivElement>(null);
  const recognition = useRef<Recognition | null>(null);

  const [models, setModels] = useState<ModelsState | null>(null);
  const [menu, setMenu] = useState<'model' | 'notebook' | 'sources' | 'studio' | 'options' | null>(null);
  const modelTriggerRef = useRef<HTMLButtonElement>(null);
  const modelPopRef = useRef<HTMLDivElement>(null);
  const [modelPopStyle, setModelPopStyle] = useState<CSSProperties | undefined>(undefined);
  const [popDown, setPopDown] = useState(false);
  const [menuProvider, setMenuProvider] = useState('');
  const [catalog, setCatalog] = useState<CatalogState | null>(null);
  const [catalogLoading, setCatalogLoading] = useState(false);
  const [changingModel, setChangingModel] = useState(false);
  const [listening, setListening] = useState(false);
  const [canDictate, setCanDictate] = useState(false);
  const [dragging, setDragging] = useState(false);
  const [drawer, setDrawer] = useState<'prompts' | 'tutors' | 'compare' | null>(null);
  const [compareModels, setCompareModels] = useState<ChatCompareModelOption[]>([]);
  const [reasoning, setReasoning] = useState('');
  const [controls, updateControls] = useChatControls();

  const blocked = session.pending || (established && !session.loaded);
  const isTemporary = !!session.temporary;
  const comparing = compareModels.length >= 2 && !session.artifactKind;
  const researching = controls.deepResearch && !session.artifactKind && !comparing;
  const hasInput = !!(session.draft.trim() || session.files.length || session.quotes.length || sourceIds.length || compareModels.length >= 2);

  useEffect(() => {
    try { setReasoning(localStorage.getItem('pagelm-chat-reasoning') ?? ''); } catch {}
  }, []);

  const loadModels = useCallback(() => {
    void fetch('/api/v1/models', { cache: 'no-store' })
      .then(response => response.ok ? response.json() : null)
      .then(data => { if (data?.data) setModels(data.data as ModelsState); })
      .catch(() => {});
  }, []);

  useEffect(() => {
    if (!ready) return;
    loadModels();
    const sync = () => loadModels();
    window.addEventListener(modelSettingsChanged, sync);
    return () => window.removeEventListener(modelSettingsChanged, sync);
  }, [ready, loadModels]);

  useEffect(() => {
    if (menu !== 'model') return;
    const place = () => {
      const trigger = modelTriggerRef.current;
      if (!trigger) return;
      const rect = trigger.getBoundingClientRect();
      const vw = window.innerWidth;
      const vh = window.innerHeight;
      const margin = 12;
      const width = Math.min(440, vw - margin * 2);
      const left = Math.max(margin, Math.min(rect.right - width, vw - margin - width));
      const above = rect.top - margin * 2;
      const below = vh - rect.bottom - margin * 2;
      const openUp = above >= 240 || above >= below;
      const maxHeight = Math.min(vh * 0.7, Math.max(200, openUp ? above : below));
      setModelPopStyle({
        position: 'fixed',
        left,
        width,
        maxHeight,
        top: openUp ? 'auto' : Math.round(rect.bottom + 8),
        bottom: openUp ? Math.round(vh - rect.top + 8) : 'auto',
      });
    };
    place();
    window.addEventListener('resize', place);
    window.addEventListener('scroll', place, true);
    return () => {
      window.removeEventListener('resize', place);
      window.removeEventListener('scroll', place, true);
    };
  }, [menu]);

  useEffect(() => {
    if (menu !== 'model' || !models) return;
    const provider = menuProvider || models.activeProvider || '';
    if (!provider) return;
    let cancelled = false;
    setCatalogLoading(true);
    void fetch(`/api/v1/models?provider=${encodeURIComponent(provider)}`, { cache: 'no-store' })
      .then(response => response.ok ? response.json() : null)
      .then(data => { if (!cancelled) setCatalog((data?.data as CatalogState) ?? { models: [] }); })
      .catch(() => { if (!cancelled) setCatalog({ models: [] }); })
      .finally(() => { if (!cancelled) setCatalogLoading(false); });
    return () => { cancelled = true; };
  }, [menu, menuProvider, models]);

  useEffect(() => {
    if (!menu) return;
    const onDown = (event: MouseEvent) => {
      const target = event.target as Node;
      if (!composer.current?.contains(target) && !modelPopRef.current?.contains(target)) setMenu(null);
    };
    const onKey = (event: globalThis.KeyboardEvent) => {
      if (event.key === 'Escape') { event.stopPropagation(); setMenu(null); input.current?.focus(); }
    };
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey, true);
    return () => {
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('keydown', onKey, true);
    };
  }, [menu]);

  useEffect(() => {
    if (!ready || !controls.tutorId || activeTutor?.id === controls.tutorId) return;
    let cancelled = false;
    void apiRequest<{ ok: boolean; tutors: CustomTutorPersona[] }>('/api/v1/tutors')
      .then(res => { if (!cancelled) onTutorChanged?.(res.tutors.find(t => t.id === controls.tutorId) ?? null); })
      .catch(() => {});
    return () => { cancelled = true; };
  }, [ready, controls.tutorId, activeTutor?.id, onTutorChanged]);

  useEffect(() => {
    const browser = window as typeof window & {
      SpeechRecognition?: new () => Recognition;
      webkitSpeechRecognition?: new () => Recognition;
    };
    const SpeechRecognitionApi = browser.SpeechRecognition ?? browser.webkitSpeechRecognition;
    if (!SpeechRecognitionApi) return;
    const instance = new SpeechRecognitionApi();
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
    const element = input.current;
    if (!element) return;
    element.style.height = 'auto';
    const limit = variant === 'home' ? 184 : 148;
    const next = Math.min(element.scrollHeight, limit);
    element.style.height = Math.max(variant === 'home' ? 34 : 26, next) + 'px';
    element.style.overflowY = element.scrollHeight > limit ? 'auto' : 'hidden';
  }, [session.draft, variant, id]);

  function toggleDictation() {
    if (listening) {
      recognition.current?.abort();
      setListening(false);
      input.current?.focus();
    } else {
      try { recognition.current?.start(); } catch { toast('Could not start dictation.'); }
    }
  }

  function addFiles(files: FileList | File[]) {
    const current = chat.read(id).files;
    const chosen = Array.from(files);
    if (blocked || !chosen.length) return;
    if (chosen.length + current.length > 4) { toast('Choose up to four files.'); return; }
    const next: File[] = [];
    for (const file of chosen) {
      const mime = ACCEPTED[file.name.split('.').at(-1)?.toLowerCase() ?? ''];
      if (!mime || !file.size || file.size > 1048576) { toast('Choose PDF, DOCX, TXT or Markdown files up to 1 MB.'); return; }
      next.push(file.type === mime ? file : new File([file], file.name, { type: mime, lastModified: file.lastModified }));
    }
    chat.saveDraft(id, { files: [...current, ...next] });
  }

  async function switchModel(provider: string, model: string) {
    if (changingModel) return;
    setChangingModel(true);
    try {
      await settingsRequest('/api/v1/models', 'Could not select that model.', jsonPost({ provider, model }));
      setModels(current => ({ ...(current ?? {}), activeProvider: provider, activeModel: model }));
      window.dispatchEvent(new Event(modelSettingsChanged));
      toast('Model updated.');
      setMenu(null);
    } catch (error) {
      toast((error as Error).message);
    } finally {
      setChangingModel(false);
    }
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
    if (isTemporary) { onExitTemporary?.(); return; }
    chat.startDraft({ temporary: true });
    navigate('learn');
    toast('Started a temporary chat.');
  }

  async function send() {
    if (blocked || session.uploading || changingModel) return;
    if (!hasInput) { input.current?.focus(); return; }
    if (compareModels.length === 1) {
      toast('Pick at least 2 models for side-by-side compare, or clear Compare mode.');
      setDrawer('compare');
      return;
    }
    setMenu(null);
    setDrawer(null);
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
      },
    );
    if (result) {
      onBeforeNavigate?.();
      onSubmitted?.(result);
    }
  }

  function onKeyDown(event: ReactKeyboardEvent<HTMLTextAreaElement>) {
    if (event.key === 'Enter' && !event.shiftKey) {
      if (event.nativeEvent.isComposing || event.keyCode === 229) return;
      event.preventDefault();
      void send();
    }
  }

  const provider = models?.providers?.find(item => item.id === models.activeProvider);
  const activeModel = models?.activeModel ?? '';
  const providerChoices = models?.providers ?? [];
  const modelChoices = catalog?.models ?? [];
  const selectedModel = modelChoices.find(model => model.id === activeModel);
  const reasoningSupported = !!(selectedModel?.reasoning || selectedModel?.supportsReasoning || selectedModel?.reasoningEfforts?.length);
  const placeholder = session.quotes.length ? 'Ask about the quoted passage…'
    : researching ? 'What would you like to research?'
    : comparing ? `Ask ${compareModels.length} models side-by-side…`
    : controls.socratic ? 'What would you like to work through?'
    : isTemporary ? 'Message PageLM in temporary chat…'
    : variant === 'session' ? 'Ask a follow-up…' : 'Ask your sources…';

  const activeOptions = [
    isTemporary && 'Temporary chat',
    researching && 'Deep Research',
    comparing && `Comparing ${compareModels.length} models`,
    controls.socratic && 'Socratic',
    activeTutor?.name,
    session.artifactKind && FORMAT_LABELS[session.artifactKind],
  ].filter(Boolean).join(' · ');

  return (
    <div
      ref={composer}
      className={`lm-rm-composer-wrap lm-rm-composer-wrap--${variant}${session.pending ? ' is-pending' : ''}${dragging ? ' is-dragging' : ''}`}
      data-lm-composer={variant}
      onDragOver={event => {
        if (event.dataTransfer.types.includes('Files')) { event.preventDefault(); setDragging(!blocked); }
      }}
      onDragLeave={event => { if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setDragging(false); }}
      onDrop={event => {
        if (!event.dataTransfer.files.length) return;
        event.preventDefault();
        setDragging(false);
        addFiles(event.dataTransfer.files);
      }}
    >
      {variant === 'home' && <GlowingBorder active={session.pending || session.uploading || dragging} radius={18} />}

      {drawer && (
        <div className="lm-rm-drawer">
          <LegacyStyles />
          {drawer === 'prompts' && (
            <PromptLibraryDrawer
              currentDraft={session.draft}
              onInsertPrompt={text => { chat.saveDraft(id, { draft: text.slice(0, 10000) }); requestAnimationFrame(() => input.current?.focus()); }}
              onClose={() => { setDrawer(null); input.current?.focus(); }}
            />
          )}
          {drawer === 'tutors' && (
            <CustomTutorDrawer
              activeTutorId={controls.tutorId}
              selectedSourceIds={sourceIds}
              onSelectTutor={tutor => {
                updateControls({ tutorId: tutor?.id ?? '' });
                onTutorChanged?.(tutor);
                toast(tutor ? `Activated Custom Tutor: ${tutor.name}` : 'Switched back to default PageLM tutor.');
              }}
              onClose={() => { setDrawer(null); input.current?.focus(); }}
            />
          )}
          {drawer === 'compare' && (
            <CompareModelPicker
              selected={compareModels}
              onChange={setCompareModels}
              onClose={() => { setDrawer(null); input.current?.focus(); }}
            />
          )}
        </div>
      )}

      <div className="lm-rm-composer">
        {variant === 'session' && dragging && (
          <div className="chat-study-drop" role="status"><Paperclip size={16} aria-hidden="true" /> Drop files to attach</div>
        )}
        {(session.files.length > 0 || session.quotes.length > 0) && (
          <div className="lm-rm-composer__chips">
            {session.files.map((file, index) => (
              <span className="lm-rm-chip" key={`${file.name}-${index}`}>
                <FileText size={12} strokeWidth={1.6} aria-hidden="true" />
                <span>{file.name}</span>
                <button type="button" aria-label={`Remove ${file.name}`} onClick={() => chat.saveDraft(id, { files: session.files.filter((_, position) => position !== index) })}>
                  <X size={11} strokeWidth={1.8} />
                </button>
              </span>
            ))}
            {session.quotes.map(quote => (
              <span className="lm-rm-chip lm-rm-chip--quote" key={quote.id}>
                <span>“{quote.text.slice(0, 48)}{quote.text.length > 48 ? '…' : ''}”</span>
                <button type="button" aria-label="Remove quote" onClick={() => chat.removeQuote(id, quote.id)}>
                  <X size={11} strokeWidth={1.8} />
                </button>
              </span>
            ))}
          </div>
        )}

        <textarea
          ref={input}
          id="prompt"
          className="lm-rm-composer__input"
          rows={1}
          value={session.draft}
          maxLength={10000}
          placeholder={placeholder}
          aria-label="Message PageLM"
          aria-describedby="composer-shortcuts"
          spellCheck
          readOnly={blocked || changingModel}
          onChange={event => chat.saveDraft(id, { draft: event.target.value })}
          onKeyDown={onKeyDown}
        />

        <div className="lm-rm-composer__meta">
          {activeOptions && <span className="lm-rm-composer__mode" role="status">{activeOptions}</span>}
          {listening && <span className="lm-rm-composer__mode is-listening"><Mic size={12} aria-hidden="true" /> Dictating…</span>}
          <span id="composer-shortcuts" className="lm-sr">Enter sends. Shift+Enter starts a new line. Type slash for Studio commands.</span>
        </div>

        <div className="lm-rm-composer__bar">
          <div className="lm-rm-composer__tools">
            <input
              ref={upload}
              id="lm-attach"
              type="file"
              multiple
              accept=".pdf,.docx,.txt,.md,.markdown,application/pdf,text/plain,text/markdown"
              hidden
              onChange={event => { if (event.target.files) addFiles(event.target.files); event.target.value = ''; }}
            />
            <button type="button" className="lm-rm-tool" disabled={blocked} onClick={() => upload.current?.click()} aria-label="Attach files" title="Attach PDF, DOCX, TXT or Markdown">
              <Paperclip size={15} strokeWidth={1.6} />
            </button>

            <div className="lm-rm-popwrap">
              <button
                type="button"
                className="lm-rm-tool lm-rm-tool--wide"
                aria-haspopup="menu"
                aria-expanded={menu === 'notebook'}
                disabled={established}
                aria-label={`Notebook: ${notebooks.find(item => item.id === notebookId)?.title ?? activeNotebook?.title ?? 'None'}`}
                title={established ? 'This session stays in its notebook' : 'Choose a notebook for this question'}
                onClick={() => setMenu(menu === 'notebook' ? null : 'notebook')}
              >
                <BookOpen size={15} strokeWidth={1.6} />
                <span>{notebookId ? (notebooks.find(item => item.id === notebookId)?.title ?? activeNotebook?.title ?? 'Notebook') : 'No notebook'}</span>
                <ChevronDown size={13} strokeWidth={1.6} />
              </button>
              {menu === 'notebook' && (
                <div className="lm-rm-pop lm-rm-pop--up" role="menu" aria-label="Notebook">
                  {notebooks.filter(item => !item.archivedAt).map(item => (
                    <button
                      key={item.id}
                      type="button"
                      role="menuitemradio"
                      aria-checked={item.id === notebookId}
                      className="lm-rm-pop__row"
                      onClick={() => { setActiveNotebookId(item.id); setMenu(null); }}
                    >
                      <span>{item.title}</span>
                      {item.id === notebookId && <Check size={13} strokeWidth={2} />}
                    </button>
                  ))}
                  {notebooks.length === 0 && <p className="lm-rm-pop__empty">No notebooks yet.</p>}
                  <button type="button" className="lm-rm-pop__foot" onClick={() => { setMenu(null); navigate('notebooks'); }}>
                    Manage notebooks
                  </button>
                </div>
              )}
            </div>

            {notebookId && (
              <div className="lm-rm-popwrap">
                <button
                  type="button"
                  className={`lm-rm-tool lm-rm-tool--wide${sourceIds.length ? ' is-on' : ''}`}
                  aria-haspopup="dialog"
                  aria-expanded={menu === 'sources'}
                  onClick={() => setMenu(menu === 'sources' ? null : 'sources')}
                  aria-label={sourceIds.length ? `Choose notebook sources (${sourceIds.length} selected)` : 'Choose notebook sources'}
                  title="Choose notebook sources"
                >
                  <Layers size={15} strokeWidth={1.6} />
                  <span>{sourceIds.length ? `${sourceIds.length} source${sourceIds.length === 1 ? '' : 's'}` : 'Sources'}</span>
                </button>
                {menu === 'sources' && (
                  <div className="lm-rm-pop lm-rm-pop--up lm-rm-pop--sources" role="dialog" aria-label="Notebook sources">
                    <LegacyStyles />
                    <div className="lm-rm-pop__head">
                      <span>Notebook sources</span>
                      <button type="button" aria-label="Close sources" onClick={() => { setMenu(null); input.current?.focus(); }}>
                        <X size={14} strokeWidth={1.6} />
                      </button>
                    </div>
                    <SourcePicker
                      embeddedOpen
                      label="Notebook sources"
                      notebookId={notebookId}
                      lockedNotebook={established}
                      disabled={blocked}
                      selectedSourceIds={sourceIds}
                      onSourcesChange={ids => chat.saveDraft(id, { sourceSelections: { ...chat.read(id).sourceSelections, [notebookId]: ids } })}
                    />
                  </div>
                )}
              </div>
            )}

            <div className="lm-rm-popwrap">
              <button
                type="button"
                className="lm-rm-tool lm-rm-tool--wide"
                aria-haspopup="menu"
                aria-expanded={menu === 'studio'}
                onClick={() => setMenu(menu === 'studio' ? null : 'studio')}
                aria-label="Create in Studio"
                title="Turn this into study material"
              >
                <Sparkles size={15} strokeWidth={1.6} />
                <span>Create</span>
                <ChevronDown size={13} strokeWidth={1.6} />
              </button>
              {menu === 'studio' && (
                <div className="lm-rm-pop lm-rm-pop--up lm-rm-pop--wide" role="menu" aria-label="Create in Studio">
                  {STUDIO_SHORTCUTS.map(item => {
                    const Icon = item.icon;
                    return (
                      <button
                        key={item.route}
                        type="button"
                        role="menuitem"
                        className="lm-rm-pop__row lm-rm-pop__row--rich"
                        onClick={() => {
                          setMenu(null);
                          const topic = (session.draft.trim() || title || '').slice(0, 300);
                          navigate(item.route, topic ? new URLSearchParams({ topic }) : undefined);
                        }}
                      >
                        <Icon size={15} strokeWidth={1.6} />
                        <span>
                          <strong>{item.label}</strong>
                          <small>{item.hint}</small>
                        </span>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>

            <div className="lm-rm-popwrap">
              <button
                type="button"
                className="lm-rm-tool lm-rm-tool--wide"
                aria-haspopup="menu"
                aria-expanded={menu === 'options'}
                onClick={(event) => {
                  if (menu === 'options') { setMenu(null); return; }
                  const rect = event.currentTarget.getBoundingClientRect();
                  setPopDown(rect.top < 380);
                  setMenu('options');
                }}
                aria-label="Answer options"
                title="Mode, length, level, format and study tools"
              >
                <SlidersHorizontal size={15} strokeWidth={1.6} />
                <span className="lm-rm-tool__label">Options</span>
              </button>
              {menu === 'options' && (
                <div className={`lm-rm-pop ${popDown ? 'lm-rm-pop--down' : 'lm-rm-pop--up'} lm-rm-pop--options`} role="menu" aria-label="Answer options">
                  <LegacyStyles />
                  <div className="lm-rm-opt-section">
                    <p className="lm-rm-pop__label">Mode</p>
                    <div className="lm-rm-seg" role="group" aria-label="Answer mode">
                      {MODES.map(mode => (
                        <button key={mode} type="button" aria-pressed={controls.mode === mode} onClick={() => updateControls({ mode })}>{mode}</button>
                      ))}
                    </div>
                  </div>
                  <div className="lm-rm-opt-section">
                    <p className="lm-rm-pop__label">Length</p>
                    <div className="lm-rm-seg" role="group" aria-label="Answer length">
                      {LENGTHS.map(length => (
                        <button key={length} type="button" aria-pressed={controls.length === length} onClick={() => updateControls({ length })}>{length}</button>
                      ))}
                    </div>
                  </div>
                  <div className="lm-rm-opt-section">
                    <p className="lm-rm-pop__label">Level</p>
                    <div className="lm-rm-seg" role="group" aria-label="Academic level">
                      {LEVELS.map(level => (
                        <button key={level} type="button" aria-pressed={controls.level === level} onClick={() => updateControls({ level })}>{level}</button>
                      ))}
                    </div>
                  </div>
                  <div className="lm-rm-opt-section">
                    <p className="lm-rm-pop__label">Format</p>
                    <div className="lm-rm-seg" role="group" aria-label="Answer format">
                      {(Object.entries(FORMAT_LABELS) as [ChatExtendedArtifactKind | '', string][]).map(([value, label]) => (
                        <button
                          key={value || 'lesson'}
                          type="button"
                          aria-pressed={(session.artifactKind ?? '') === value}
                          onClick={() => chat.saveDraft(id, { artifactKind: value ? value as ChatExtendedArtifactKind : undefined })}
                        >{label}</button>
                      ))}
                    </div>
                  </div>
                  {reasoningSupported && (
                    <div className="lm-rm-opt-section">
                      <p className="lm-rm-pop__label">Reasoning effort · {selectedModel?.name || activeModel}</p>
                      <div className="lm-rm-seg" role="group" aria-label="Reasoning effort">
                        {REASONING_EFFORTS.map(effort => (
                          <button
                            key={effort}
                            type="button"
                            aria-pressed={reasoning === effort}
                            onClick={() => {
                              const next = reasoning === effort ? '' : effort;
                              setReasoning(next);
                              try { localStorage.setItem('pagelm-chat-reasoning', next); } catch {}
                            }}
                          >{effort}</button>
                        ))}
                      </div>
                    </div>
                  )}
                  <div className="lm-rm-opt-toggles">
                    <button type="button" role="menuitemcheckbox" aria-checked={controls.web} onClick={() => updateControls({ web: !controls.web })}>
                      <Globe size={14} strokeWidth={1.6} aria-hidden="true" /> Search the web <Check size={13} style={{ opacity: controls.web ? 1 : 0 }} aria-hidden="true" />
                    </button>
                    <button type="button" role="menuitemcheckbox" aria-checked={controls.deepResearch} onClick={() => updateControls({ deepResearch: !controls.deepResearch })}>
                      <Wand2 size={14} strokeWidth={1.6} aria-hidden="true" /> Deep Research <Check size={13} style={{ opacity: controls.deepResearch ? 1 : 0 }} aria-hidden="true" />
                    </button>
                    <button type="button" role="menuitemcheckbox" aria-checked={controls.socratic} onClick={() => updateControls({ socratic: !controls.socratic })}>
                      <GraduationCap size={14} strokeWidth={1.6} aria-hidden="true" /> Socratic tutor <Check size={13} style={{ opacity: controls.socratic ? 1 : 0 }} aria-hidden="true" />
                    </button>
                    <button type="button" role="menuitemcheckbox" aria-checked={isTemporary} disabled={blocked} onClick={toggleTemporary}>
                      <BrainCircuit size={14} strokeWidth={1.6} aria-hidden="true" /> {established && isTemporary ? 'End temporary chat' : 'Temporary chat'} <Check size={13} style={{ opacity: isTemporary ? 1 : 0 }} aria-hidden="true" />
                    </button>
                  </div>
                  <div className="lm-rm-opt-links">
                    <button type="button" onClick={() => { setMenu(null); setDrawer('compare'); }}><Columns2 size={14} strokeWidth={1.6} aria-hidden="true" /> Compare models{compareModels.length >= 2 ? ` (${compareModels.length})` : ''}</button>
                    <button type="button" onClick={() => { setMenu(null); setDrawer('tutors'); }}><GraduationCap size={14} strokeWidth={1.6} aria-hidden="true" /> Custom tutors</button>
                    <button type="button" onClick={() => { setMenu(null); setDrawer('prompts'); }}><Layers size={14} strokeWidth={1.6} aria-hidden="true" /> Prompt library</button>
                    {onToggleVoice && (
                      <button type="button" aria-pressed={!!voiceOpen} onClick={() => { setMenu(null); onToggleVoice(); }}><Mic size={14} strokeWidth={1.6} aria-hidden="true" /> Voice Tutor</button>
                    )}
                    {onToggleCanvas && (
                      <button type="button" aria-pressed={!!canvasOpen} onClick={() => { setMenu(null); onToggleCanvas(); }}><Columns2 size={14} strokeWidth={1.6} aria-hidden="true" /> AI Canvas</button>
                    )}
                    <button type="button" onClick={() => { setMenu(null); openStudio(session.draft.trim() || session.messages.findLast(message => message.role === 'user')?.content || ''); }}>
                      <Sparkles size={14} strokeWidth={1.6} aria-hidden="true" /> Studio shortcuts
                    </button>
                    <button type="button" onClick={() => { setMenu(null); openDialog('memory'); }}><BrainCircuit size={14} strokeWidth={1.6} aria-hidden="true" /> LongMemory settings</button>
                    <button type="button" onClick={() => { setMenu(null); openDialog('models'); }}><SlidersHorizontal size={14} strokeWidth={1.6} aria-hidden="true" /> Manage providers &amp; keys</button>
                  </div>
                </div>
              )}
            </div>
          </div>

          <div className="lm-rm-composer__tools lm-rm-composer__tools--right">
            <div className="lm-rm-popwrap">
              <button
                ref={modelTriggerRef}
                type="button"
                className="lm-rm-tool lm-rm-tool--model"
                aria-haspopup="menu"
                aria-expanded={menu === 'model'}
                onClick={() => {
                  setMenu(menu === 'model' ? null : 'model');
                  setMenuProvider(models?.activeProvider ?? '');
                }}
                aria-label={activeModel ? `Change model: ${activeModel}` : 'Choose a model'}
                title={activeModel ? `${provider?.label ?? models?.activeProvider ?? 'Model'} · ${activeModel}` : 'Choose a model'}
              >
                {provider?.logo
                  // eslint-disable-next-line @next/next/no-img-element
                  ? <img src={provider.logo} alt="" width={16} height={16} className="lm-rm-provider-logo" />
                  : <Sparkles size={14} strokeWidth={1.6} aria-hidden="true" />}
                <span className="lm-rm-tool__label">{activeModel || 'Model'}</span>
                <ChevronDown size={13} strokeWidth={1.6} />
              </button>
              {menu === 'model' && typeof document !== 'undefined' && createPortal(
                <div ref={modelPopRef} className="lm-rm-pop lm-rm-pop--model" role="menu" aria-label="Model" style={modelPopStyle}>
                  <div className="lm-rm-pop__cols">
                    <div className="lm-rm-pop__col">
                      <p className="lm-rm-pop__label">Provider</p>
                      {providerChoices.map(item => (
                        <button
                          key={item.id}
                          type="button"
                          role="menuitemradio"
                          aria-checked={item.id === (menuProvider || models?.activeProvider)}
                          className="lm-rm-pop__row"
                          onClick={() => setMenuProvider(item.id)}
                        >
                          {item.logo
                            // eslint-disable-next-line @next/next/no-img-element
                            ? <img src={item.logo} alt="" width={15} height={15} className="lm-rm-provider-logo" />
                            : <span className="lm-rm-pop__glyph" aria-hidden="true" />}
                          <span>{item.label ?? item.id}</span>
                          {item.id === (menuProvider || models?.activeProvider) && <Check size={12} strokeWidth={2} />}
                        </button>
                      ))}
                    </div>
                    <div className="lm-rm-pop__col">
                      <p className="lm-rm-pop__label">Model</p>
                      {catalogLoading && <p className="lm-rm-pop__empty">Reading models…</p>}
                      {!catalogLoading && modelChoices.length === 0 && <p className="lm-rm-pop__empty">No models listed for this provider.</p>}
                      {!catalogLoading && modelChoices.map(item => (
                        <button
                          key={item.id}
                          type="button"
                          role="menuitemradio"
                          aria-checked={item.id === activeModel && (menuProvider || models?.activeProvider) === models?.activeProvider}
                          className="lm-rm-pop__row"
                          disabled={changingModel}
                          onClick={() => void switchModel(menuProvider || models!.activeProvider || '', item.id)}
                        >
                          <span>{item.name || item.id}</span>
                          {item.id === activeModel && (menuProvider || models?.activeProvider) === models?.activeProvider && <Check size={12} strokeWidth={2} />}
                        </button>
                      ))}
                    </div>
                  </div>
                  <button type="button" className="lm-rm-pop__foot" onClick={() => { setMenu(null); openDialog('models'); }}>
                    Manage providers, keys &amp; models
                  </button>
                </div>,
                document.querySelector('.lm-app') ?? document.body,
              )}
            </div>

            {canDictate && (
              <button
                type="button"
                className={`lm-rm-tool${listening ? ' is-recording' : ''}`}
                disabled={blocked}
                aria-label={listening ? 'Stop dictation' : 'Dictate message'}
                aria-pressed={listening}
                title={listening ? 'Stop dictation' : 'Dictate message'}
                onClick={toggleDictation}
              >
                {listening ? <MicOff size={15} strokeWidth={1.6} /> : <Mic size={15} strokeWidth={1.6} />}
              </button>
            )}

            {session.pending || session.uploading ? (
              <button type="button" className="lm-rm-send lm-rm-send--stop" onClick={() => chat.pause(id)} aria-label="Stop generating" title="Stop">
                <Square size={10} strokeWidth={0} fill="currentColor" aria-hidden="true" />
              </button>
            ) : (
              <button
                type="button"
                className={`lm-rm-send${hasInput ? ' is-ready' : ''}`}
                onClick={() => void send()}
                disabled={!hasInput || blocked}
                aria-label="Send message"
                title="Send (Enter)"
              >
                <ArrowUp size={16} strokeWidth={2} aria-hidden="true" />
              </button>
            )}
          </div>
        </div>

        {session.uploading && <p className="lm-rm-composer__note" role="status">Reading your files…</p>}
      </div>
    </div>
  );
}
