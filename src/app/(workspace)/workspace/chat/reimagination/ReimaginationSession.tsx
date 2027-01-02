'use client';

import {
  useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore, type FormEvent,
} from 'react';
import dynamic from 'next/dynamic';
import {
  Copy, FileText, Layers, MessageSquare, Mic, PanelRight, Quote,
  RefreshCw, RotateCcw, Sparkles, ThumbsDown, ThumbsUp, Trash2, Volume2, VolumeX, X,
} from 'lucide-react';
import AiChat, { type AiChatMessage, type AiChatStreamingState } from '@/components/pagelm/ai-chat-interface';
import type { AgentTraceStep } from '@/components/pagelm/ai-agent-ui';
import { useWorkspace } from '../../../_components/WorkspaceProvider';
import { apiRequest } from '../../../_components/workspace-api';
import WorkspaceDrawer from '../../../_components/WorkspaceDrawer';
import { MotionConfig } from 'motion/react';
import LessonView, { lessonHeading } from '../LessonView';
import ChatArtifact from '../ChatArtifact';
import { lessonText } from '../lesson-text';
import {
  ChainedActionCard, ModelComparisonGrid, VerificationBadge,
} from '../ChatP2Panels';
import { readStoredChatControls } from '../chat-preferences';
import type { ChatBranchLink, ChatSession } from '../chat-store';
import type { ChatMessage } from '../chat-protocol';
import type { CustomTutorPersona } from '../../../../../modules/ai/custom-tutors';
import type { ChainedToolResult } from '../../../../../modules/ai/tool-chaining';
import ReimaginationComposer from './ReimaginationComposer';
import CiteDeck from './CiteDeck';
import ContextMeter from './ContextMeter';
import SplitPane from './SplitPane';
import VoiceTutorPanel from '../VoiceTutorPanel';
import '../chat-upgrades.css';
import '../orbui.css';
import './reimagination.css';
import './session-workspace.css';

const CanvasPane = dynamic(() => import('../CanvasPane'), { ssr: false });

const pendingTempCleanups = new Map<string, ReturnType<typeof setTimeout>>();
type ChainTargetTool = 'flashcards' | 'quiz' | 'mindmap' | 'smartnotes' | 'planner';
type SelectionAnchor = { text: string; seq?: number; top: number; left: number; below: boolean };

function shortHash(text: string) {
  let hash = 0;
  for (let index = 0; index < text.length; index++) hash = ((hash << 5) - hash + text.charCodeAt(index)) | 0;
  return (hash >>> 0).toString(36);
}

function BranchGlyph({ size = 13 }: { size?: number }) {
  return <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <circle cx="6" cy="5.5" r="2.3" /><circle cx="6" cy="18.5" r="2.3" /><circle cx="18" cy="8.5" r="2.3" />
    <path d="M6 7.8v8.4" /><path d="M18 10.8c0 3.2-3 4.2-12 4.2" />
  </svg>;
}

function CheckpointBranches({ branches, onOpenBranch }: { branches: ChatBranchLink[]; onOpenBranch: (chatId: string) => void }) {
  if (!branches.length) return null;
  return (
    <div className="lm-rm-branches" aria-label="Forked branches from this checkpoint">
      {branches.map(branch => (
        <button key={branch.chatId} type="button" className="lm-rm-branch" title={`Open branch: ${branch.title}`} onClick={() => onOpenBranch(branch.chatId)}>
          <BranchGlyph size={12} />
          <span>{branch.title}</span>
        </button>
      ))}
    </div>
  );
}

function AnswerActions({
  raw, prompt, seq, canBranch, branching, canRetry, chainingTool, onBranch, onRetry, onOpenInCanvas, onChainTool,
}: {
  raw: string;
  prompt: string;
  seq?: number;
  canBranch: boolean;
  branching: boolean;
  canRetry: boolean;
  chainingTool: ChainTargetTool | null;
  onBranch: (seq?: number) => void;
  onRetry: () => void;
  onOpenInCanvas: (raw: string, title: string) => void;
  onChainTool: (tool: ChainTargetTool, raw: string, prompt: string, seq?: number) => void;
}) {
  const { toast, navigate, openStudio } = useWorkspace();
  const [feedback, setFeedback] = useState('');
  const [speaking, setSpeaking] = useState(false);
  const [chainOpen, setChainOpen] = useState(false);
  const speech = useRef<SpeechSynthesisUtterance | null>(null);
  const feedbackKey = `pagelm-amoled-feedback-${shortHash(raw)}`;
  const derivedTitle = (lessonHeading(raw) || prompt || 'Study Notes').slice(0, 160);

  useEffect(() => {
    try { setFeedback(localStorage.getItem(feedbackKey) ?? ''); } catch {}
    return () => { if (speech.current) window.speechSynthesis?.cancel(); };
  }, [feedbackKey]);

  function rate(value: string) {
    const next = feedback === value ? '' : value;
    setFeedback(next);
    try { if (next) localStorage.setItem(feedbackKey, next); else localStorage.removeItem(feedbackKey); } catch {}
  }

  function speak() {
    if (!window.speechSynthesis) { toast('Speech playback is not available in this browser.'); return; }
    if (speaking) { window.speechSynthesis.cancel(); speech.current = null; setSpeaking(false); return; }
    window.speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(lessonText(raw).slice(0, 16000));
    utterance.onend = utterance.onerror = () => { speech.current = null; setSpeaking(false); };
    speech.current = utterance;
    setSpeaking(true);
    window.speechSynthesis.speak(utterance);
  }

  return (
    <div className="lm-rm-actions">
      <button type="button" onClick={() => void navigator.clipboard.writeText(lessonText(raw)).then(() => toast('Copied answer.'), () => toast('Could not copy the answer.'))}>
        <Copy size={13} strokeWidth={1.6} aria-hidden="true" /> Copy
      </button>
      {canRetry && (
        <button type="button" onClick={onRetry} title="Regenerate reply for this prompt">
          <RotateCcw size={13} strokeWidth={1.6} aria-hidden="true" /> Retry
        </button>
      )}
      <button type="button" onClick={speak} aria-pressed={speaking}>
        {speaking ? <VolumeX size={13} strokeWidth={1.6} aria-hidden="true" /> : <Volume2 size={13} strokeWidth={1.6} aria-hidden="true" />}
        {speaking ? 'Stop reading' : 'Read aloud'}
      </button>
      <button type="button" onClick={() => onOpenInCanvas(raw, derivedTitle)}>
        <PanelRight size={13} strokeWidth={1.6} aria-hidden="true" /> Open in Canvas
      </button>
      <button type="button" onClick={() => {
        try {
          const current = JSON.parse(localStorage.getItem('pagelm-access-notes') ?? '""');
          localStorage.setItem('pagelm-access-notes', JSON.stringify([typeof current === 'string' ? current : '', lessonText(raw)].filter(Boolean).join('\n\n')));
        } catch {}
        toast('Saved to session notes.');
      }}>
        <FileText size={13} strokeWidth={1.6} aria-hidden="true" /> Save to notes
      </button>
      {seq !== undefined && (
        <button type="button" disabled={!canBranch || branching} title="Fork conversation from this checkpoint into a linked branch" onClick={() => onBranch(seq)}>
          <BranchGlyph size={13} /> {branching ? 'Branching…' : 'Branch from here'}
        </button>
      )}
      <button type="button" aria-expanded={chainOpen} onClick={() => setChainOpen(value => !value)} title="Generate a saved Studio artifact or Planner study block directly from this verified answer">
        <Sparkles size={13} strokeWidth={1.6} aria-hidden="true" /> {chainingTool ? `Chaining ${chainingTool}…` : 'Chain to Studio'}
      </button>
      <button type="button" onClick={() => openStudio(lessonHeading(raw) || prompt)}><Sparkles size={13} strokeWidth={1.6} aria-hidden="true" /> Studio shortcuts</button>
      {([['cards', 'Flashcards'], ['quiz', 'Quiz'], ['mindmap', 'Mind map'], ['podcast', 'Podcast']] as const).map(([route, label]) => (
        <button key={route} type="button" onClick={() => navigate(route, new URLSearchParams({ topic: (lessonHeading(raw) || prompt).slice(0, 300) }))}>{label}</button>
      ))}
      <button type="button" aria-pressed={feedback === 'up'} onClick={() => rate('up')} aria-label="Helpful answer"><ThumbsUp size={13} strokeWidth={1.6} aria-hidden="true" /></button>
      <button type="button" aria-pressed={feedback === 'down'} onClick={() => rate('down')} aria-label="Not helpful answer"><ThumbsDown size={13} strokeWidth={1.6} aria-hidden="true" /></button>

      {chainOpen && (
        <div className="lm-rm-chainbar" role="group" aria-label="Generate Studio artifact from this response">
          <span>Create from this answer:</span>
          {([
            ['flashcards', 'Flashcards'], ['quiz', 'Practice Quiz'], ['mindmap', 'Mind Map'], ['smartnotes', 'SmartNotes'], ['planner', 'Smart Planner task'],
          ] as const).map(([tool, label]) => (
            <button key={tool} type="button" disabled={chainingTool !== null} onClick={() => { setChainOpen(false); onChainTool(tool, raw, prompt, seq); }}>
              {chainingTool === tool ? 'Creating…' : `+ ${label}`}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

function ContextPanel({ id, session, onClose }: { id: string; session: ChatSession; onClose: () => void }) {
  const { chat, navigate, toast } = useWorkspace();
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

  return (
    <aside className="lm-rm-context" aria-label="Session materials" onKeyDown={event => { if (event.key === 'Escape') { event.preventDefault(); onClose(); } }}>
      <header>
        <h2>Session materials</h2>
        <button ref={close} type="button" className="lm-rm-iconbtn" aria-label="Close session materials" onClick={onClose}><X size={16} strokeWidth={1.7} /></button>
      </header>
      <div role="tablist" aria-label="Session materials" className="lm-rm-context__tabs">
        {names.map((name, index) => (
          <button
            ref={node => { tabs.current[index] = node; }}
            key={name}
            type="button"
            role="tab"
            id={`lm-rm-tab-${name}`}
            aria-controls="lm-rm-context-panel"
            aria-selected={tab === name}
            tabIndex={tab === name ? 0 : -1}
            onClick={() => setTab(name)}
            onKeyDown={event => {
              const current = event.key === 'ArrowRight' ? (index + 1) % names.length
                : event.key === 'ArrowLeft' ? (index + names.length - 1) % names.length
                : event.key === 'Home' ? 0 : event.key === 'End' ? names.length - 1 : -1;
              if (current >= 0) { event.preventDefault(); setTab(names[current]); tabs.current[current]?.focus(); }
            }}
          >{name}</button>
        ))}
      </div>
      <div id="lm-rm-context-panel" role="tabpanel" aria-labelledby={`lm-rm-tab-${tab}`} className="lm-rm-context__body">
        {tab === 'Sources' ? (
          <>
            {session.documents.length ? (
              <ul className="lm-rm-docs">
                {session.documents.map(file => (
                  <li key={file.id}>
                    <FileText size={15} strokeWidth={1.6} aria-hidden="true" />
                    <span>{file.filename}</span>
                    <button
                      type="button"
                      className="lm-rm-iconbtn"
                      disabled={session.pending}
                      aria-label={`Remove ${file.filename}`}
                      onClick={() => {
                        if (!confirm(`Remove "${file.filename}" from this session?`)) return;
                        void chat.removeDocument(id, file.id).then(() => toast('Attachment removed.'), error => toast(error.message));
                      }}
                    ><Trash2 size={14} strokeWidth={1.6} /></button>
                  </li>
                ))}
              </ul>
            ) : <p className="lm-rm-context__empty">No attachments in this session.</p>}
            <button type="button" className="lm-rm-link" onClick={() => navigate('library')}>Open source library</button>
          </>
        ) : tab === 'Notes' ? (
          <>
            <label htmlFor="sessionMemo" className="lm-rm-context__label">Session notes</label>
            <textarea
              id="sessionMemo"
              rows={8}
              value={notes}
              onChange={event => {
                setNotes(event.target.value);
                try { localStorage.setItem('pagelm-access-notes', JSON.stringify(event.target.value)); } catch {}
              }}
            />
            <button type="button" className="lm-rm-link" onClick={() => navigate('notes')}>Open SmartNotes</button>
          </>
        ) : (
          <div className="lm-rm-context__links">
            <button type="button" className="lm-rm-link" onClick={() => navigate('cards')}>Flashcards</button>
            <button type="button" className="lm-rm-link" onClick={() => navigate('quiz')}>Practice quiz</button>
            <button type="button" className="lm-rm-link" onClick={() => navigate('exam')}>ExamLab</button>
          </div>
        )}
      </div>
    </aside>
  );
}

function mapTraceToSteps(message: ChatMessage): AgentTraceStep[] | undefined {
  if (!message.researchTrace) return undefined;
  const trace = message.researchTrace;
  const steps: AgentTraceStep[] = trace.steps.map((step, i) => ({
    id: `trace-${i}-${step.label}`,
    kind: /search|web/i.test(step.label) ? 'search' : /verify|reason/i.test(step.label) ? 'reasoning' : 'tool',
    label: step.label,
    detail: step.detail,
    durationMs: step.durationMs,
  }));
  if (trace.gapSummary) {
    steps.push({ id: 'trace-summary', kind: 'reasoning', label: 'Synthesis summary', detail: trace.gapSummary });
  }
  if (trace.webSources?.length) {
    steps.push({
      id: 'trace-web-sources',
      kind: 'source',
      label: `Consulted ${trace.webSources.length} web source${trace.webSources.length === 1 ? '' : 's'}`,
      sources: trace.webSources.map((src, i) => ({
        id: `ws-${i}`,
        title: src.title || src.url,
        subtitle: src.domain,
        href: src.url,
      })),
    });
  }
  return steps;
}

export default function ReimaginationSession({ sessionId }: { sessionId: string }) {
  const { chat, contextOpen, setContextOpen, destination, navigate, openDialog, ready, toast, activeNotebookId, prefs, lite } = useWorkspace();
  const draftKey = useSyncExternalStore(chat.subscribe, chat.getDraftKey, chat.getServerDraftKey);
  const key = sessionId || draftKey;
  const session = useSyncExternalStore(chat.subscribe, () => chat.read(key), chat.getServerSession);
  const scroll = useRef<HTMLDivElement>(null);
  const popoverRef = useRef<HTMLDivElement>(null);
  const inlineInputRef = useRef<HTMLInputElement>(null);
  const initialized = useRef(false);
  const request = useRef<AbortController | null>(null);
  const currentDestination = useRef(destination);
  currentDestination.current = destination;

  const [branchingSeq, setBranchingSeq] = useState<number | null>(null);
  const [selection, setSelection] = useState<SelectionAnchor | null>(null);
  const [inlineOpen, setInlineOpen] = useState(false);
  const [inlinePrompt, setInlinePrompt] = useState('');
  const [canvasSeed, setCanvasSeed] = useState<{ nonce: number; title: string; lessonRaw: string } | null>(null);
  const [voiceOpen, setVoiceOpen] = useState(false);
  const [activeTutor, setActiveTutor] = useState<CustomTutorPersona | null>(null);
  const [selectingCandidateId, setSelectingCandidateId] = useState<string | null>(null);
  const [chainingState, setChainingState] = useState<{ seqKey: string; tool: ChainTargetTool } | null>(null);
  const [localChainedCards, setLocalChainedCards] = useState<Record<string, ChainedToolResult>>({});
  const [panel, setPanel] = useState<'context' | 'canvas' | null>(contextOpen ? 'context' : null);
  const [handoff, setHandoff] = useState(false);

  useEffect(() => {
    if (!ready) return;
    const controller = new AbortController();
    request.current = controller;
    void chat.load(key, controller.signal);
    return () => controller.abort();
  }, [chat, ready, key]);

  useEffect(() => {
    setPanel(current => {
      if (contextOpen) return 'context';
      return current === 'context' ? null : current;
    });
  }, [contextOpen]);

  useEffect(() => {
    try {
      if (sessionStorage.getItem('lm-rm-handoff')) {
        sessionStorage.removeItem('lm-rm-handoff');
        setHandoff(true);
        const timer = setTimeout(() => setHandoff(false), 900);
        return () => clearTimeout(timer);
      }
    } catch {}
  }, []);

  useEffect(() => {
    if (!sessionId) return;
    const pendingTimer = pendingTempCleanups.get(sessionId);
    if (pendingTimer) {
      clearTimeout(pendingTimer);
      pendingTempCleanups.delete(sessionId);
    }
    const onPageHide = () => {
      if (chat.read(sessionId).temporary) void chat.clearTemporary(sessionId, { keepalive: true });
    };
    window.addEventListener('pagehide', onPageHide);
    return () => {
      window.removeEventListener('pagehide', onPageHide);
      if (chat.read(sessionId).temporary) {
        const timer = setTimeout(() => {
          pendingTempCleanups.delete(sessionId);
          void chat.clearTemporary(sessionId, { keepalive: true });
        }, 250);
        pendingTempCleanups.set(sessionId, timer);
      }
    };
  }, [chat, sessionId]);

  useLayoutEffect(() => {
    const node = scroll.current;
    if (!node || !session.loaded || initialized.current) return;
    initialized.current = true;
    node.scrollTop = session.scroll ?? node.scrollHeight;
  }, [session.loaded, session.scroll]);

  const dismissSelection = useCallback((clearDomSelection = false) => {
    setSelection(null);
    setInlineOpen(false);
    setInlinePrompt('');
    if (clearDomSelection) {
      try { window.getSelection()?.removeAllRanges(); } catch {}
    }
  }, []);

  const captureAssistantSelection = useCallback(() => {
    if (inlineOpen) return;
    const sel = window.getSelection();
    if (!sel || sel.isCollapsed || !sel.rangeCount) { setSelection(null); return; }
    const text = sel.toString().replace(/\s+/g, ' ').trim();
    if (text.length < 2 || text.length > 1200) { setSelection(null); return; }
    const range = sel.getRangeAt(0);
    const common = range.commonAncestorContainer;
    const hostElement = common.nodeType === Node.ELEMENT_NODE ? (common as Element) : common.parentElement;
    const lessonContainer = hostElement?.closest?.('[data-assistant-lesson="true"]');
    if (!lessonContainer || hostElement?.closest?.('input, textarea, button, select, .chat-data-editor, .chat-widget-shell')) {
      setSelection(null);
      return;
    }
    const rect = range.getBoundingClientRect();
    if (!rect.width && !rect.height) { setSelection(null); return; }
    const rawSeq = lessonContainer.getAttribute('data-message-seq');
    const seq = rawSeq && /^\d+$/.test(rawSeq) ? Number(rawSeq) : undefined;
    const below = rect.top < 104;
    const centerX = rect.left + rect.width / 2;
    const vw = window.innerWidth || 1024;
    const clampedLeft = Math.max(16, Math.min(vw - 16, centerX));
    const top = below ? Math.min((window.innerHeight || 800) - 64, rect.bottom + 10) : Math.max(14, rect.top - 10);
    setSelection({ text, seq, top, left: clampedLeft, below });
  }, [inlineOpen]);

  useEffect(() => {
    if (!sessionId) return;
    const onKeyDown = (event: KeyboardEvent) => { if (event.key === 'Escape' && selection) dismissSelection(false); };
    const onPointerDown = (event: MouseEvent) => {
      if (!selection) return;
      if (popoverRef.current?.contains(event.target as Node)) return;
      if (inlineOpen) dismissSelection(false);
    };
    const onSelectionChange = () => {
      if (inlineOpen) return;
      const sel = window.getSelection();
      if (!sel || sel.isCollapsed) setSelection(null);
    };
    document.addEventListener('keydown', onKeyDown);
    document.addEventListener('mousedown', onPointerDown);
    document.addEventListener('selectionchange', onSelectionChange);
    return () => {
      document.removeEventListener('keydown', onKeyDown);
      document.removeEventListener('mousedown', onPointerDown);
      document.removeEventListener('selectionchange', onSelectionChange);
    };
  }, [sessionId, selection, inlineOpen, dismissSelection]);

  useEffect(() => {
    if (inlineOpen) requestAnimationFrame(() => inlineInputRef.current?.focus());
  }, [inlineOpen]);

  async function earlier() {
    const node = scroll.current;
    const height = node?.scrollHeight ?? 0;
    const top = node?.scrollTop ?? 0;
    await chat.loadEarlier(sessionId, request.current?.signal);
    requestAnimationFrame(() => { if (node?.isConnected) node.scrollTop = top + node.scrollHeight - height; });
  }

  async function handleBranch(uptoSeq?: number) {
    if (!sessionId || session.pending || branchingSeq !== null) return;
    setBranchingSeq(uptoSeq ?? -1);
    try {
      const branchId = await chat.branchConversation(sessionId, uptoSeq);
      toast('Branched conversation from checkpoint.');
      navigate(`learn/${encodeURIComponent(branchId)}`);
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Could not branch conversation.');
    } finally {
      setBranchingSeq(null);
    }
  }

  async function handleRetryPrompt(promptText: string) {
    if (!promptText.trim() || session.pending) return;
    const controls = readStoredChatControls();
    const nb = sessionId ? session.notebookId : activeNotebookId;
    const srcIds = nb ? session.sourceSelections?.[nb] ?? [] : [];
    await chat.submit(
      key,
      controls.mode,
      controls.length,
      session.temporary ? false : controls.memory,
      controls.web,
      nb,
      srcIds,
      {
        level: controls.level,
        socratic: controls.socratic,
        deepResearch: controls.deepResearch,
        tutorId: controls.tutorId || undefined,
        temporary: !!session.temporary,
        promptOverride: promptText.trim(),
      },
    );
  }

  function handleAddQuote() {
    if (!selection) return;
    chat.addQuote(key, selection.text, selection.seq);
    dismissSelection(true);
    toast('Added quote to composer.');
    document.getElementById('prompt')?.focus();
  }

  function handleOpenInCanvas(lessonRaw: string, title?: string) {
    setCanvasSeed({
      nonce: Date.now(),
      title: title || (lessonHeading(lessonRaw) || 'AI Canvas Document').slice(0, 120),
      lessonRaw,
    });
    setPanel('canvas');
    setContextOpen(false);
  }

  function handleSendSelectionToCanvas() {
    if (!selection) return;
    handleOpenInCanvas(selection.text, selection.text.slice(0, 72));
    dismissSelection(true);
    toast('Opened selection in AI Canvas.');
  }

  async function handleSelectComparison(seq: number | undefined, candidateId: string) {
    if (!sessionId || seq === undefined || selectingCandidateId) return;
    setSelectingCandidateId(candidateId);
    try {
      await chat.selectComparisonCandidate(sessionId, seq, candidateId);
      toast('Saved preferred model response.');
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Could not save model preference.');
    } finally {
      setSelectingCandidateId(null);
    }
  }

  async function handleChainTool(tool: ChainTargetTool, raw: string, prompt: string, seq?: number) {
    const seqKey = String(seq ?? shortHash(raw));
    setChainingState({ seqKey, tool });
    try {
      const nb = sessionId ? session.notebookId : activeNotebookId;
      const srcIds = nb ? session.sourceSelections?.[nb] ?? [] : [];
      const topic = (lessonHeading(raw) || prompt || 'Study Session').slice(0, 220);
      const res = await apiRequest<{ ok: boolean; chained: ChainedToolResult }>('/chat/chain', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          tool,
          ...(sessionId ? { chatId: sessionId } : {}),
          ...(seq !== undefined ? { seq } : {}),
          topicOrPrompt: topic,
          ...(nb ? { notebookId: nb } : {}),
          ...(srcIds.length ? { sourceIds: srcIds } : {}),
        }),
      });
      if (res.chained) {
        setLocalChainedCards(prev => ({ ...prev, [seqKey]: res.chained }));
        toast(res.chained.summary);
      }
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Could not chain Studio tool.');
    } finally {
      setChainingState(null);
    }
  }

  async function handleInlineFollowUp(event: FormEvent) {
    event.preventDefault();
    if (!selection || session.pending) return;
    const question = inlinePrompt.trim() || 'Explain this passage in clearer detail.';
    const snippet = selection.text;
    const controls = readStoredChatControls();
    const nb = sessionId ? session.notebookId : activeNotebookId;
    const srcIds = nb ? session.sourceSelections?.[nb] ?? [] : [];
    const promptOverride = `> "${snippet}"\n\n${question}`;
    dismissSelection(true);
    await chat.submit(
      key, controls.mode, controls.length, session.temporary ? false : controls.memory, controls.web,
      nb, srcIds,
      { level: controls.level, socratic: controls.socratic, deepResearch: controls.deepResearch, tutorId: controls.tutorId || undefined, temporary: !!session.temporary, promptOverride },
    );
  }

  async function exitTemporary() {
    if (sessionId) {
      const timer = pendingTempCleanups.get(sessionId);
      if (timer) { clearTimeout(timer); pendingTempCleanups.delete(sessionId); }
      await chat.clearTemporary(sessionId);
    } else {
      await chat.clearTemporary(key);
    }
    toast('Temporary chat cleared.');
    navigate('learn');
  }

  const established = !!sessionId;
  const notebookId = established ? session.notebookId : activeNotebookId;
  const sourceIds = notebookId ? session.sourceSelections?.[notebookId] ?? [] : [];
  const canBranch = established && session.loaded && !session.pending && branchingSeq === null;
  const branchesBySeq = useMemo(() => {
    const map = new Map<number, ChatBranchLink[]>();
    for (const link of session.branches ?? []) {
      const list = map.get(link.parentSeq) ?? [];
      list.push(link);
      map.set(link.parentSeq, list);
    }
    return map;
  }, [session.branches]);

  const measured = {
    messages: session.messages.length,
    documents: session.documents.length,
    citations: session.messages.reduce((total, message) => total + (message.citations?.length ?? 0), 0),
    characters: session.messages.reduce((total, message) => total + message.content.length, 0) + session.partial.length,
  };

  const aiMessages: AiChatMessage[] = useMemo(
    () =>
      session.messages.map((message, index) => ({
        id: message.seq !== undefined ? `seq-${message.seq}` : `local-${index}`,
        role: message.role,
        content: message.content,
        steps: message.role === 'assistant' ? mapTraceToSteps(message) : undefined,
        durationSec: message.researchTrace ? message.researchTrace.totalDurationMs / 1000 : undefined,
        meta: message,
      })),
    [session.messages],
  );

  const streamingState: AiChatStreamingState | null = useMemo(() => {
    if (!session.pending && !session.partial) return null;
    const liveSteps: AgentTraceStep[] = (session.liveResearchSteps ?? []).map((step, i) => ({
      id: `live-${i}-${step.step}`,
      kind: /search/i.test(step.step) ? 'search' : /plan|reason/i.test(step.step) ? 'reasoning' : 'tool',
      label: step.label,
      detail: step.detail,
    }));
    return {
      text: session.partial,
      phase: session.phase || (session.partial ? 'Writing' : 'Thinking'),
      steps: liveSteps,
    };
  }, [session.pending, session.partial, session.phase, session.liveResearchSteps]);

  const topBanner = (
    <>
      {session.temporary && (
        <div className="lm-rm-banner" role="status">
          <div>
            <strong>Temporary chat</strong>
            <span>LongMemory capture is off and this conversation clears when closed.</span>
          </div>
          <button type="button" onClick={() => void exitTemporary()}>Clear &amp; close</button>
        </div>
      )}

      {(session.branchOf || (session.branches && session.branches.length > 0)) && (
        <div className="lm-rm-lineage" aria-label="Conversation branches">
          {session.branchOf && (
            <div className="lm-rm-lineage__row">
              <BranchGlyph size={14} />
              <span>Branched from</span>
              {session.branchOf.available && session.branchOf.chatId ? (
                <button type="button" onClick={() => navigate(`learn/${encodeURIComponent(session.branchOf!.chatId!)}`)}>{session.branchOf.title}</button>
              ) : <em>{session.branchOf.title}</em>}
              <span className="lm-rm-lineage__meta">Checkpoint #{session.branchOf.checkpointTurn} (“{session.branchOf.preview}”)</span>
            </div>
          )}
          {session.branches && session.branches.length > 0 && (
            <div className="lm-rm-lineage__row">
              <span className="lm-rm-lineage__meta">{session.branches.length} linked branch{session.branches.length === 1 ? '' : 'es'}:</span>
              <div className="lm-rm-lineage__chips">
                {session.branches.slice(0, 6).map(branch => (
                  <button key={branch.chatId} type="button" className="lm-rm-branch" title={`Checkpoint #${branch.checkpointTurn}: ${branch.preview}`} onClick={() => navigate(`learn/${encodeURIComponent(branch.chatId)}`)}>
                    <BranchGlyph size={12} /><span>{branch.title}</span>
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {session.loading && !session.loaded && (
        <div className="lm-rm-status" role="status">
          <span className="lm-rm-pulse" aria-hidden="true" /> Opening the session…
        </div>
      )}

      {!!session.before && (
        <button type="button" className="lm-rm-link" disabled={session.historyLoading} onClick={() => void earlier()}>
          {session.historyLoading ? 'Loading earlier messages…' : 'Load earlier messages'}
        </button>
      )}
    </>
  );

  const afterThread = (
    <>
      {session.suspended && (
        <p className="lm-rm-note">
          Answer updates paused. The server may still be working.
          <button type="button" onClick={() => void chat.load(sessionId, request.current?.signal, true)}>Reconnect</button>
        </p>
      )}

      {session.error && (
        <div className="lm-rm-error" role="alert">
          <span>{session.error}</span>
          {!session.loaded || session.error.startsWith('The connection')
            ? <button type="button" onClick={() => void chat.load(sessionId, request.current?.signal, true)}><RefreshCw size={12} strokeWidth={1.7} /> Retry</button>
            : <button type="button" onClick={() => openDialog('models')}>AI models</button>}
        </div>
      )}
    </>
  );

  const chatSurface = (
    <AiChat
      messages={aiMessages}
      streaming={streamingState}
      pending={session.pending}
      emptyState={session.loaded && !session.error ? (
        <div className="chat-study-empty">
          <MessageSquare aria-hidden="true" size={22} />
          <h2>Start the conversation</h2>
          <p>Ask a question or attach a source to study.</p>
        </div>
      ) : undefined}
      handoff={handoff}
      scrollRef={scroll}
      onStop={() => chat.pause(key)}
      onScrollArea={event => {
        chat.saveScroll(sessionId, event.currentTarget.scrollTop);
        if (selection && !inlineOpen) setSelection(null);
      }}
      onContentMouseUp={() => requestAnimationFrame(captureAssistantSelection)}
      onContentKeyUp={() => requestAnimationFrame(captureAssistantSelection)}
      onContentTouchEnd={() => setTimeout(captureAssistantSelection, 60)}
      topBanner={topBanner}
      afterThread={afterThread}
      renderUserExtras={(msg) => {
        const raw = msg.meta as ChatMessage | undefined;
        if (!raw || raw.seq === undefined) return null;
        const checkpointBranches = branchesBySeq.get(raw.seq) ?? [];
        return (
          <div className="lm-rm-checkpoint">
            <CheckpointBranches branches={checkpointBranches} onOpenBranch={targetId => navigate(`learn/${encodeURIComponent(targetId)}`)} />
            <button type="button" className="lm-rm-checkpoint__btn" disabled={!canBranch} title="Fork conversation from this question checkpoint" onClick={() => void handleBranch(raw.seq)}>
              <BranchGlyph size={12} /><span>{branchingSeq === raw.seq ? 'Branching…' : 'Branch'}</span>
            </button>
          </div>
        );
      }}
      renderAssistantHeader={(msg) => {
        const raw = msg.meta as ChatMessage | undefined;
        return (
          <header className="lm-rm-turn__id">
            <span>PageLM</span>
            {raw?.tutor && <em title={`Subject: ${raw.tutor.subject}`}><strong>{raw.tutor.monogram}</strong> · {raw.tutor.name}</em>}
            {raw?.verification && <VerificationBadge report={raw.verification} />}
          </header>
        );
      }}
      renderMessageBody={(msg, isStreaming) => {
        const raw = msg.meta as ChatMessage | undefined;
        const isComparison = Boolean(raw?.comparison && raw.comparison.candidates.length >= 2);
        if (isComparison && raw?.comparison) {
          return (
            <ModelComparisonGrid
              comparison={raw.comparison}
              seq={raw.seq}
              selecting={selectingCandidateId !== null || session.pending}
              onSelectCandidate={candidateId => void handleSelectComparison(raw.seq, candidateId)}
              onOpenInCanvas={rawText => handleOpenInCanvas(rawText)}
            />
          );
        }
        return (
          <div
            className="lm-rm-lesson"
            data-assistant-lesson={!isStreaming ? 'true' : undefined}
            data-message-seq={raw?.seq !== undefined ? String(raw.seq) : undefined}
          >
            <LessonView raw={msg.content} streaming={isStreaming} />
          </div>
        );
      }}
      renderMessageExtras={(msg) => {
        const raw = msg.meta as ChatMessage | undefined;
        if (!raw) return null;
        const seqKey = String(raw.seq ?? shortHash(raw.content));
        const chainedAction = localChainedCards[seqKey] ?? raw.toolChain;
        const checkpointBranches = raw.seq !== undefined ? (branchesBySeq.get(raw.seq) ?? []) : [];
        return (
          <>
            {!!raw.citations?.length && <CiteDeck items={raw.citations} />}
            {raw.artifact && <div className="lm-rm-artifact"><ChatArtifact reference={raw.artifact} /></div>}
            {chainedAction && <ChainedActionCard chained={chainedAction} onOpenRoute={(route, params) => navigate(route, params)} />}
            <CheckpointBranches branches={checkpointBranches} onOpenBranch={targetId => navigate(`learn/${encodeURIComponent(targetId)}`)} />
          </>
        );
      }}
      renderMessageActions={(msg, index) => {
        const raw = msg.meta as ChatMessage | undefined;
        if (!raw) return null;
        const prevPrompt = session.messages[index - 1]?.role === 'user' ? session.messages[index - 1].content : '';
        const seqKey = String(raw.seq ?? shortHash(raw.content));
        return (
          <AnswerActions
            raw={raw.content}
            prompt={prevPrompt}
            seq={raw.seq}
            canBranch={canBranch}
            branching={branchingSeq === raw.seq}
            canRetry={Boolean(prevPrompt) && !session.pending}
            chainingTool={chainingState?.seqKey === seqKey ? chainingState.tool : null}
            onBranch={seq => void handleBranch(seq)}
            onRetry={() => void handleRetryPrompt(prevPrompt)}
            onOpenInCanvas={handleOpenInCanvas}
            onChainTool={(tool, rawContent, promptText, targetSeq) => void handleChainTool(tool, rawContent, promptText, targetSeq)}
          />
        );
      }}
      renderComposer={() => (
        <ReimaginationComposer
          id={key}
          session={session}
          variant="session"
          established={established}
          title={session.title}
          canvasOpen={panel === 'canvas'}
          voiceOpen={voiceOpen}
          activeTutor={activeTutor}
          onTutorChanged={setActiveTutor}
          onToggleCanvas={() => {
            setPanel(current => current === 'canvas' ? null : 'canvas');
            setContextOpen(false);
          }}
          onToggleVoice={() => setVoiceOpen(value => !value)}
          onExitTemporary={() => void exitTemporary()}
          onSubmitted={id => {
            if (!established && chat.getDraftKey() === key && currentDestination.current === destination && ['/', '/workspace/chat'].includes(location.pathname)) {
              navigate(`learn/${encodeURIComponent(id)}`);
            }
          }}
        />
      )}
    />
  );

  const side = panel === 'context'
    ? <ContextPanel id={sessionId} session={session} onClose={() => { setPanel(null); setContextOpen(false); }} />
    : panel === 'canvas'
      ? <div className="lm-rm-canvas-slot">
          <CanvasPane
            chatId={sessionId || undefined}
            notebookId={notebookId || undefined}
            sourceIds={sourceIds}
            seed={canvasSeed}
            onClose={() => { setCanvasSeed(null); setPanel(null); }}
          />
        </div>
      : null;

  return (
    <MotionConfig reducedMotion={lite || !prefs.motion ? 'always' : 'user'}>
    <section className="lm-rm-session chat-study pagelm-ui" aria-label="Conversation">
      <header className="lm-rm-session__bar">
        <div className="lm-rm-session__bar-left">
          <ContextMeter measured={measured} />
        </div>
        <div className="lm-rm-session__bar-right">
          <button type="button" className="lm-rm-barbtn" aria-label="Voice" aria-haspopup="dialog" aria-pressed={voiceOpen} onClick={() => setVoiceOpen(value => !value)} title="Voice Tutor">
            <Mic size={14} strokeWidth={1.7} aria-hidden="true" /><span>Voice</span>
          </button>
          <button
            type="button"
            className="lm-rm-barbtn"
            aria-label="Sources"
            aria-pressed={panel === 'context'}
            onClick={() => {
              if (panel === 'context') { setPanel(null); setContextOpen(false); }
              else { setPanel('context'); setContextOpen(true); }
            }}
            title="Session materials"
          >
            <Layers size={14} strokeWidth={1.7} aria-hidden="true" /><span>Sources</span>
          </button>
          <button
            type="button"
            className="lm-rm-barbtn"
            aria-label="Canvas"
            aria-pressed={panel === 'canvas'}
            onClick={() => {
              if (panel === 'canvas') setPanel(null);
              else { setPanel('canvas'); setContextOpen(false); }
            }}
            title="AI Canvas"
          >
            <PanelRight size={14} strokeWidth={1.7} aria-hidden="true" /><span>Canvas</span>
          </button>
        </div>
      </header>

      <div className="lm-rm-session__body">
        <SplitPane
            storageKey="lm-rm-session-panel"
            sideLabel={panel === 'context' ? 'Session materials' : 'AI Canvas'}
            primary={chatSurface}
            secondary={side}
        />
      </div>

      {established && selection && (
        <div
          ref={popoverRef}
          className={`lm-rm-selection${selection.below ? ' is-below' : ''}${inlineOpen ? ' is-expanded' : ''}`}
          style={{ top: `${selection.top}px`, left: `${selection.left}px` }}
          role={inlineOpen ? 'dialog' : 'toolbar'}
          aria-label="Selected response actions"
        >
          {!inlineOpen ? (
            <div className="lm-rm-selection__actions">
              <button type="button" className="is-primary" disabled={session.pending} onMouseDown={event => event.preventDefault()} onClick={() => setInlineOpen(true)}>
                <Sparkles size={13} strokeWidth={1.7} aria-hidden="true" /><span>Ask follow-up</span>
              </button>
              <button type="button" onMouseDown={event => event.preventDefault()} onClick={handleAddQuote}>
                <Quote size={13} strokeWidth={1.7} aria-hidden="true" /><span>Quote in composer</span>
              </button>
              <button type="button" onMouseDown={event => event.preventDefault()} onClick={handleSendSelectionToCanvas}>
                <PanelRight size={13} strokeWidth={1.7} aria-hidden="true" /><span>Send to Canvas</span>
              </button>
            </div>
          ) : (
            <form className="lm-rm-selection__form" onSubmit={event => void handleInlineFollowUp(event)}>
              <div className="lm-rm-selection__excerpt">“{selection.text.length > 96 ? selection.text.slice(0, 95) + '…' : selection.text}”</div>
              <div className="lm-rm-selection__row">
                <input
                  ref={inlineInputRef}
                  type="text"
                  maxLength={1000}
                  value={inlinePrompt}
                  onChange={event => setInlinePrompt(event.target.value)}
                  placeholder="Ask about this selected passage…"
                  aria-label="Follow-up question about selected text"
                />
                <button type="submit" className="is-primary" disabled={session.pending}>Ask</button>
                <button type="button" className="lm-rm-selection__close" aria-label="Close inline follow-up" onClick={() => dismissSelection(false)}><X size={14} strokeWidth={1.8} /></button>
              </div>
            </form>
          )}
        </div>
      )}

      <WorkspaceDrawer scope="chat-study" open={voiceOpen} onOpenChange={setVoiceOpen} ariaLabel="Voice Tutor"
        labels={{ close: 'Dismiss Voice Tutor' }} className="chat-voice-drawer" backdropClassName="chat-study-scrim">
        {voiceOpen && (
        <VoiceTutorPanel
          presentation="session"
          sessionKey={key}
          establishedChatId={sessionId || undefined}
          notebookId={notebookId}
          sourceIds={sourceIds}
          temporary={!!session.temporary}
          activeTutorName={activeTutor?.name}
          onSessionEstablished={newChatId => {
            if (!sessionId) navigate(`learn/${encodeURIComponent(newChatId)}`);
            else void chat.load(newChatId, request.current?.signal, true);
          }}
          onClose={() => setVoiceOpen(false)}
        />
        )}
      </WorkspaceDrawer>
    </section>
    </MotionConfig>
  );
}
