'use client';

import {
  useCallback, useEffect, useLayoutEffect, useRef, useState, type FormEvent, type KeyboardEvent,
} from 'react';
import {
  ArrowUp, AudioLines, BookOpen, Check, ChevronDown, FileText, Layers, Mic, MicOff, Paperclip, Plus,
  ShieldCheck, Sparkles, Square, X,
} from 'lucide-react';
import { useWorkspace } from '../_components/WorkspaceProvider';
import SourcePicker from '../_components/SourcePicker';
import { jsonPost, modelSettingsChanged, settingsRequest } from '../_components/ProviderSettings';
import { readStoredChatControls } from '../workspace/chat/chat-preferences';
import type { ChatSession } from '../workspace/chat/chat-store';
import { Button } from '../workspace/_studio/shadcn/ui/button';
import { InputGroup, InputGroupTextarea } from '../workspace/_studio/shadcn/ui/input-group';
import LegacyStyles from './LegacyCss';
import './composer.css';

type ProviderInfo = { id: string; label?: string; logo?: string; configured?: boolean; defaultModel?: string };
type ModelsState = { activeProvider?: string; activeModel?: string; providers?: ProviderInfo[] };
type CatalogState = { models: { id: string; name?: string }[] };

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

type Recognition = {
  start: () => void;
  abort: () => void;
  onresult: ((event: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
  onstart: (() => void) | null;
  onend: (() => void) | null;
  onerror: (() => void) | null;
};

export default function Composer({
  id,
  session,
  variant,
  established,
  onSubmitted,
  title,
}: {
  id: string;
  session: ChatSession;
  variant: 'home' | 'session';
  established: boolean;
  onSubmitted?: (id: string) => void;
  title?: string;
}) {
  const { chat, ready, navigate, openDialog, toast, activeNotebookId, activeNotebook, notebooks, setActiveNotebookId } = useWorkspace();
  const notebookId = established ? session.notebookId : activeNotebookId;
  const sourceIds = notebookId ? session.sourceSelections?.[notebookId] ?? [] : [];
  const input = useRef<HTMLTextAreaElement>(null);
  const upload = useRef<HTMLInputElement>(null);
  const composer = useRef<HTMLDivElement>(null);
  const recognition = useRef<Recognition | null>(null);

  const [models, setModels] = useState<ModelsState | null>(null);
  const [menu, setMenu] = useState<'model' | 'notebook' | 'sources' | 'studio' | null>(null);
  const [menuProvider, setMenuProvider] = useState('');
  const [catalog, setCatalog] = useState<CatalogState | null>(null);
  const [catalogLoading, setCatalogLoading] = useState(false);
  const [changingModel, setChangingModel] = useState(false);
  const [listening, setListening] = useState(false);
  const [canDictate, setCanDictate] = useState(false);
  const [dragging, setDragging] = useState(false);

  const blocked = session.pending || (established && !session.loaded);
  const temporary = !!session.temporary;
  const hasInput = !!(session.draft.trim() || session.files.length || session.quotes.length || sourceIds.length);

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
      if (!composer.current?.contains(event.target as Node)) setMenu(null);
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
    const limit = variant === 'home' ? 184 : 168;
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

  async function send() {
    if (blocked || session.uploading || changingModel) return;
    if (!hasInput) { input.current?.focus(); return; }
    setMenu(null);
    const controls = readStoredChatControls();
    const result = await chat.submit(
      id,
      controls.mode,
      controls.length,
      temporary ? false : controls.memory,
      controls.web,
      notebookId,
      sourceIds,
      {
        level: controls.level,
        socratic: controls.socratic,
        deepResearch: controls.deepResearch,
        temporary,
      },
    );
    if (result) onSubmitted?.(result);
  }

  function onKeyDown(event: KeyboardEvent<HTMLTextAreaElement>) {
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
  const placeholder = variant === 'session'
    ? 'Ask a follow-up…'
    : 'Ask your sources…';

  return (
    <div
      ref={composer}
      className={`lm-composer lm-composer--${variant}${session.pending ? ' is-pending' : ''}${dragging ? ' is-dragging' : ''}`}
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
      {(session.files.length > 0 || session.quotes.length > 0) && (
        <div className="lm-composer__chips">
          {session.files.map((file, index) => (
            <span className="lm-chip" key={`${file.name}-${index}`}>
              <FileText size={12} strokeWidth={1.6} aria-hidden="true" />
              <span>{file.name}</span>
              <button
                type="button"
                aria-label={`Remove ${file.name}`}
                onClick={() => chat.saveDraft(id, { files: session.files.filter((_, position) => position !== index) })}
              >
                <X size={11} strokeWidth={1.8} />
              </button>
            </span>
          ))}
          {session.quotes.map(quote => (
            <span className="lm-chip lm-chip--quote" key={quote.id}>
              <span>“{quote.text.slice(0, 48)}{quote.text.length > 48 ? '…' : ''}”</span>
              <button type="button" aria-label="Remove quote" onClick={() => chat.removeQuote(id, quote.id)}>
                <X size={11} strokeWidth={1.8} />
              </button>
            </span>
          ))}
        </div>
      )}

      <InputGroup className="!h-auto !min-h-0 !items-start !rounded-none !border-0 !bg-transparent !p-0 !shadow-none dark:!bg-transparent">
        <InputGroupTextarea
          ref={input}
          id="prompt"
          className="lm-composer__input !min-h-0 !w-full !resize-none !rounded-none !border-0 !bg-transparent !px-1 !py-1 !text-sm !shadow-none focus-visible:!border-0 focus-visible:!ring-0 dark:!bg-transparent"
          rows={1}
          value={session.draft}
          maxLength={10000}
          placeholder={placeholder}
          aria-label="Message PageLM"
          spellCheck
          readOnly={blocked || changingModel}
          onChange={event => chat.saveDraft(id, { draft: event.target.value })}
          onKeyDown={onKeyDown}
        />
      </InputGroup>

      <div className="lm-composer__bar">
        <div className="lm-composer__tools">
          <input
            ref={upload}
            id="lm-attach"
            type="file"
            multiple
            accept=".pdf,.docx,.txt,.md,.markdown,application/pdf,text/plain,text/markdown"
            hidden
            onChange={event => { if (event.target.files) addFiles(event.target.files); event.target.value = ''; }}
          />
          <button type="button" className="lm-tool" disabled={blocked} onClick={() => upload.current?.click()} aria-label="Attach files" title="Attach PDF, DOCX, TXT or Markdown">
            <Paperclip size={15} strokeWidth={1.6} />
          </button>

          <div className="lm-popwrap">
            <button
              type="button"
              className="lm-tool lm-tool--wide"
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
              <div className="lm-pop lm-pop--up" role="menu" aria-label="Notebook">
                {notebooks.filter(item => !item.archivedAt).map(item => (
                  <button
                    key={item.id}
                    type="button"
                    role="menuitemradio"
                    aria-checked={item.id === notebookId}
                    className="lm-pop__row"
                    onClick={() => { setActiveNotebookId(item.id); setMenu(null); }}
                  >
                    <span>{item.title}</span>
                    {item.id === notebookId && <Check size={13} strokeWidth={2} />}
                  </button>
                ))}
                {notebooks.length === 0 && <p className="lm-pop__empty">No notebooks yet.</p>}
                <button type="button" className="lm-pop__foot" onClick={() => { setMenu(null); navigate('notebooks'); }}>
                  Manage notebooks
                </button>
              </div>
            )}
          </div>

          {notebookId && (
            <div className="lm-popwrap">
              <button
                type="button"
                className={`lm-tool lm-tool--count${sourceIds.length ? ' is-on' : ''}`}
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
                <div className="lm-pop lm-pop--up lm-pop--sources" role="dialog" aria-label="Notebook sources">
                  <LegacyStyles />
                  <div className="lm-pop__head">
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

          <div className="lm-popwrap">
            <button
              type="button"
              className="lm-tool lm-tool--wide"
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
              <div className="lm-pop lm-pop--up lm-pop--wide" role="menu" aria-label="Create in Studio">
                {STUDIO_SHORTCUTS.map(item => {
                  const Icon = item.icon;
                  return (
                    <button
                      key={item.route}
                      type="button"
                      role="menuitem"
                      className="lm-pop__row lm-pop__row--rich"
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
        </div>

        <div className="lm-composer__tools lm-composer__tools--right">
          <div className="lm-popwrap">
            <button
              type="button"
              className="lm-tool lm-tool--model"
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
                ? <img src={provider.logo} alt="" width={16} height={16} />
                : <Sparkles size={14} strokeWidth={1.6} />}
              <span>{activeModel || 'Model'}</span>
              <ChevronDown size={13} strokeWidth={1.6} />
            </button>
            {menu === 'model' && (
              <div className="lm-pop lm-pop--up lm-pop--model" role="menu" aria-label="Model">
                <div className="lm-pop__cols">
                  <div className="lm-pop__col">
                    <p className="lm-pop__label">Provider</p>
                    {providerChoices.map(item => (
                      <button
                        key={item.id}
                        type="button"
                        role="menuitemradio"
                        aria-checked={item.id === (menuProvider || models?.activeProvider)}
                        className="lm-pop__row"
                        onClick={() => setMenuProvider(item.id)}
                      >
                        {item.logo
                          // eslint-disable-next-line @next/next/no-img-element
                          ? <img src={item.logo} alt="" width={15} height={15} />
                          : <span className="lm-pop__glyph" aria-hidden="true" />}
                        <span>{item.label ?? item.id}</span>
                        {item.id === (menuProvider || models?.activeProvider) && <Check size={12} strokeWidth={2} />}
                      </button>
                    ))}
                  </div>
                  <div className="lm-pop__col">
                    <p className="lm-pop__label">Model</p>
                    {catalogLoading && <p className="lm-pop__empty">Reading models…</p>}
                    {!catalogLoading && modelChoices.length === 0 && <p className="lm-pop__empty">No models listed for this provider.</p>}
                    {!catalogLoading && modelChoices.map(item => (
                      <button
                        key={item.id}
                        type="button"
                        role="menuitemradio"
                        aria-checked={item.id === activeModel && (menuProvider || models?.activeProvider) === models?.activeProvider}
                        className="lm-pop__row"
                        disabled={changingModel}
                        onClick={() => void switchModel(menuProvider || models!.activeProvider || '', item.id)}
                      >
                        <span>{item.name || item.id}</span>
                        {item.id === activeModel && (menuProvider || models?.activeProvider) === models?.activeProvider && <Check size={12} strokeWidth={2} />}
                      </button>
                    ))}
                  </div>
                </div>
                <button type="button" className="lm-pop__foot" onClick={() => { setMenu(null); openDialog('models'); }}>
                  Manage providers, keys & models
                </button>
              </div>
            )}
          </div>

          {canDictate && (
            <button
              type="button"
              className={`lm-tool${listening ? ' is-recording' : ''}`}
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
            <Button type="button" variant="ghost" size="icon-sm" className="lm-send lm-send--stop !shadow-none" onClick={() => chat.pause(id)} aria-label="Stop generating" title="Stop">
              <Square data-icon="inline-start" size={11} strokeWidth={0} fill="currentColor" />
            </Button>
          ) : (
            <Button
              type="button"
              variant="ghost"
              size="icon-sm"
              className={`lm-send !shadow-none${hasInput ? ' is-ready' : ''}`}
              onClick={() => void send()}
              disabled={!hasInput || blocked}
              aria-label="Send message"
              title="Send (Enter)"
            >
              <ArrowUp data-icon="inline-start" size={16} strokeWidth={2} />
            </Button>
          )}
        </div>
      </div>

      {session.uploading && <p className="lm-composer__note" role="status">Reading your files…</p>}
      {variant === 'home' && (
        <p className="lm-composer__hint" id="composer-shortcuts">
          <Plus size={11} strokeWidth={1.8} aria-hidden="true" /> Enter sends · Shift + Enter for a new line
          {temporary && <span className="lm-composer__temp">Temporary chat · nothing is remembered</span>}
        </p>
      )}
    </div>
  );
}
