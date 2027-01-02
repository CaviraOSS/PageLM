'use client';

import { useCallback, useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore, type FormEvent } from 'react';
import { Icon, Mark } from '../../_components/Icon';
import { chatLoaders, useWorkspace } from '../../_components/WorkspaceProvider';
import { apiRequest } from '../../_components/workspace-api';
import dynamic from 'next/dynamic';
import { WorkspaceRouteSkeleton } from '../../_components/LowResourceController';
import VirtualList from '../../_components/VirtualList';
import Composer from './Composer';
import ChatArtifact from './ChatArtifact';
import type { CanvasOpenSeed } from './CanvasPane';

const CanvasPane = dynamic(() => import('./CanvasPane'), {
  ssr: false,
  loading: () => <WorkspaceRouteSkeleton title="Loading AI Canvas…" />,
});
const VoiceTutorPanel = dynamic(() => import('./VoiceTutorPanel'), {
  ssr: false,
  loading: () => <WorkspaceRouteSkeleton title="Loading Voice Tutor…" />,
});
import {
  ChainedActionCard,
  DeepResearchTraceCard,
  LiveResearchStepsCard,
  ModelComparisonGrid,
  VerificationBadge,
} from './ChatP2Panels';
import LessonView, { lessonHeading } from './LessonView';
import { readStoredChatControls, writeStoredChatControls } from './chat-preferences';
import type { ChatBranchLink, ChatSession } from './chat-store';
import type { CustomTutorPersona } from '../../../../modules/ai/custom-tutors';
import type { ChainedToolResult } from '../../../../modules/ai/tool-chaining';
import { lessonText } from './lesson-text';
import ChatCitationList from './ChatCitationList';
import { TextReveal } from './_beui/components/motion/text-reveal';
import { AgentStateOrb } from './_orbui/components/agent-state-orb';
import { StatusPill } from './_orbui/components/status-pill';
import { ThinkingSphere } from './_orbui/components/thinking-sphere';
import './chat-upgrades.css';
import './orbui.css';

const pendingTempCleanups = new Map<string, ReturnType<typeof setTimeout>>();

type ChainTargetTool = 'flashcards' | 'quiz' | 'mindmap' | 'smartnotes' | 'planner';

function shortHash(text: string) {
  let hash = 0;
  for (let index = 0; index < text.length; index++) hash = ((hash << 5) - hash + text.charCodeAt(index)) | 0;
  return (hash >>> 0).toString(36);
}

function BranchGlyph({ size = 14 }: { size?: number }) {
  return <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <circle cx="6" cy="5.5" r="2.3" />
    <circle cx="6" cy="18.5" r="2.3" />
    <circle cx="18" cy="8.5" r="2.3" />
    <path d="M6 7.8v8.4" />
    <path d="M18 10.8c0 3.2-3 4.2-12 4.2" />
  </svg>;
}

function QuoteGlyph({ size = 14 }: { size?: number }) {
  return <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M10 8H5v6h4l-1.5 4H10l1.5-4V8Zm9 0h-5v6h4l-1.5 4H19l1.5-4V8Z" />
  </svg>;
}

function CanvasActionGlyph({ size = 14 }: { size?: number }) {
  return <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <rect x="3" y="4" width="18" height="16" rx="2.2" />
    <path d="M12 4v16M15.5 9h3M15.5 13h3" />
  </svg>;
}

function CheckpointBranches({
  branches,
  onOpenBranch,
}: {
  branches: ChatBranchLink[];
  onOpenBranch: (chatId: string) => void;
}) {
  if (!branches.length) return null;
  return <div className="chat-checkpoint-branches" aria-label="Forked branches from this checkpoint">
    {branches.map(branch => (
      <button
        key={branch.chatId}
        type="button"
        className="chat-branch-chip"
        title={`Open branch: ${branch.title}`}
        onClick={() => onOpenBranch(branch.chatId)}
      >
        <BranchGlyph size={13} />
        <span>{branch.title}</span>
      </button>
    ))}
  </div>;
}

function AnswerActions({
  raw,
  prompt,
  seq,
  canBranch,
  branching,
  chainingTool,
  onBranch,
  onOpenInCanvas,
  onChainTool,
}: {
  raw: string;
  prompt: string;
  seq?: number;
  canBranch: boolean;
  branching: boolean;
  chainingTool: ChainTargetTool | null;
  onBranch: (seq?: number) => void;
  onOpenInCanvas: (raw: string, title: string) => void;
  onChainTool: (tool: ChainTargetTool, raw: string, prompt: string, seq?: number) => void;
}) {
  const { toast, navigate, openStudio } = useWorkspace();
  const [feedback, setFeedback] = useState('');
  const [speaking, setSpeaking] = useState(false);
  const [chainMenuOpen, setChainMenuOpen] = useState(false);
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

  const derivedTitle = (lessonHeading(raw) || prompt || 'Study Notes').slice(0, 160);

  return <div className="msg-actions react-chat-actions">
    <button type="button" onClick={() => void navigator.clipboard.writeText(lessonText(raw)).then(() => toast('Copied answer.'), () => toast('Could not copy the answer.'))}><Icon name="copy" size={15} />Copy</button>
    <button type="button" onClick={speak}><Icon name={speaking ? 'pause' : 'audio'} size={15} />{speaking ? 'Stop reading' : 'Read aloud'}</button>
    <button
      type="button"
      title="Open this answer in the side-by-side AI Canvas editor"
      onClick={() => onOpenInCanvas(raw, derivedTitle)}
    >
      <CanvasActionGlyph size={14} />Open in Canvas
    </button>
    <button type="button" onClick={() => {
      try {
        const current = JSON.parse(localStorage.getItem('pagelm-access-notes') ?? '""');
        localStorage.setItem('pagelm-access-notes', JSON.stringify([typeof current === 'string' ? current : '', lessonText(raw)].filter(Boolean).join('\n\n')));
      } catch {}
      toast('Saved to session notes.');
    }}><Icon name="notes" size={15} />Save to notes</button>
    {seq !== undefined && <button
      type="button"
      disabled={!canBranch || branching}
      title="Fork conversation from this checkpoint into a linked branch"
      onClick={() => onBranch(seq)}
    >
      <BranchGlyph size={14} />{branching ? 'Branching…' : 'Branch from here'}
    </button>}
    <button
      type="button"
      aria-expanded={chainMenuOpen}
      onClick={() => setChainMenuOpen((v) => !v)}
      title="Generate a saved Studio artifact or Planner study block directly from this verified answer"
    >
      <Icon name="studio" size={15} />
      {chainingTool ? `Chaining ${chainingTool}…` : 'Chain to Studio'}
    </button>
    <button type="button" onClick={() => openStudio(lessonHeading(raw) || prompt)}><Icon name="studio" size={15} />Studio shortcuts</button>
    {([['cards', 'card', 'Flashcards'], ['quiz', 'quiz', 'Quiz'], ['mindmap', 'map', 'Mind map'], ['podcast', 'audio', 'Podcast']] as const).map(([route, icon, label]) =>
      <button key={route} type="button" onClick={() => navigate(route, new URLSearchParams({ topic: (lessonHeading(raw) || prompt).slice(0, 300) }))}><Icon name={icon} size={15} />{label}</button>)}
    <button type="button" aria-pressed={feedback === 'up'} onClick={() => rate('up')}>Helpful</button>
    <button type="button" aria-pressed={feedback === 'down'} onClick={() => rate('down')}>Not helpful</button>

    {chainMenuOpen && (
      <div className="chat-chain-inline-bar" role="group" aria-label="Generate Studio artifact from this response">
        <span className="chat-chain-inline-label">Create from this answer:</span>
        {([
          ['flashcards', 'Flashcards'],
          ['quiz', 'Practice Quiz'],
          ['mindmap', 'Mind Map'],
          ['smartnotes', 'SmartNotes'],
          ['planner', 'Smart Planner task'],
        ] as const).map(([tool, label]) => (
          <button
            key={tool}
            type="button"
            className="chat-chain-inline-btn"
            disabled={chainingTool !== null}
            onClick={() => {
              setChainMenuOpen(false);
              onChainTool(tool, raw, prompt, seq);
            }}
          >
            {chainingTool === tool ? 'Creating…' : `+ ${label}`}
          </button>
        ))}
      </div>
    )}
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

type SelectionAnchor = {
  text: string;
  seq?: number;
  top: number;
  left: number;
  below: boolean;
};

export default function ChatPage({ sessionId = '' }: { sessionId?: string }) {
  const { chat, contextOpen, destination, navigate, openDialog, prefs, ready, toast, activeNotebookId, lite } = useWorkspace();
  const draftKey = useSyncExternalStore(chat.subscribe, chat.getDraftKey, chat.getServerDraftKey);
  const key = sessionId || draftKey;
  const session = useSyncExternalStore(chat.subscribe, () => chat.read(key), chat.getServerSession);
  const summaries = useSyncExternalStore(chat.subscribe, chat.getSummaries, chat.getServerSummaries);
  const scroll = useRef<HTMLDivElement>(null);
  const popoverRef = useRef<HTMLDivElement>(null);
  const inlineInputRef = useRef<HTMLInputElement>(null);
  const following = useRef(true);
  const initialized = useRef(false);
  const request = useRef<AbortController | null>(null);
  const currentDestination = useRef(destination);
  currentDestination.current = destination;

  const [branchingSeq, setBranchingSeq] = useState<number | null>(null);
  const [selection, setSelection] = useState<SelectionAnchor | null>(null);
  const [inlineOpen, setInlineOpen] = useState(false);
  const [inlinePrompt, setInlinePrompt] = useState('');

  // P2 workspace states
  const [canvasOpen, setCanvasOpen] = useState(false);
  const [canvasSeed, setCanvasSeed] = useState<CanvasOpenSeed | null>(null);
  const [voiceOpen, setVoiceOpen] = useState(false);
  const [activeTutor, setActiveTutor] = useState<CustomTutorPersona | null>(null);
  const [selectingCandidateId, setSelectingCandidateId] = useState<string | null>(null);
  const [chainingState, setChainingState] = useState<{ seqKey: string; tool: ChainTargetTool } | null>(null);
  const [localChainedCards, setLocalChainedCards] = useState<Record<string, ChainedToolResult>>({});

  useEffect(() => {
    if (!ready) return;
    const controller = new AbortController();
    request.current = controller;
    void chat.load(key, controller.signal);
    return () => controller.abort();
  }, [chat, ready, key]);

  // Strict-Mode-safe ephemeral session lifecycle cleanup
  useEffect(() => {
    if (!sessionId) return;
    const pendingTimer = pendingTempCleanups.get(sessionId);
    if (pendingTimer) {
      clearTimeout(pendingTimer);
      pendingTempCleanups.delete(sessionId);
    }
    const onPageHide = () => {
      if (chat.read(sessionId).temporary) {
        void chat.clearTemporary(sessionId, { keepalive: true });
      }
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
    if (!node || (sessionId && !session.loaded)) return;
    if (!initialized.current) {
      initialized.current = true;
      node.scrollTop = session.scroll ?? node.scrollHeight;
      following.current = node.scrollHeight - node.scrollTop - node.clientHeight < 160;
    } else if (following.current && !session.historyLoading) node.scrollTop = node.scrollHeight;
  }, [sessionId, session.loaded, session.scroll, session.messages, session.partial, session.historyLoading, session.phase, session.liveResearchSteps]);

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
    if (!sel || sel.isCollapsed || !sel.rangeCount) {
      setSelection(null);
      return;
    }
    const text = sel.toString().replace(/\s+/g, ' ').trim();
    if (text.length < 2 || text.length > 1200) {
      setSelection(null);
      return;
    }
    const range = sel.getRangeAt(0);
    const common = range.commonAncestorContainer;
    const hostElement = common.nodeType === Node.ELEMENT_NODE ? (common as Element) : common.parentElement;
    const lessonContainer = hostElement?.closest?.('[data-assistant-lesson="true"]');
    if (!lessonContainer || hostElement?.closest?.('input, textarea, button, select, .chat-data-editor, .chat-widget-shell')) {
      setSelection(null);
      return;
    }
    const rect = range.getBoundingClientRect();
    if (!rect.width && !rect.height) {
      setSelection(null);
      return;
    }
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
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && selection) {
        dismissSelection(false);
      }
    };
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
    if (inlineOpen) {
      requestAnimationFrame(() => inlineInputRef.current?.focus());
    }
  }, [inlineOpen]);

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

  function handleAddQuote() {
    if (!selection) return;
    chat.addQuote(key, selection.text, selection.seq);
    dismissSelection(true);
    toast('Added quote to composer.');
    document.getElementById('prompt')?.focus();
  }

  function handleSendSelectionToCanvas() {
    if (!selection) return;
    setCanvasSeed({
      nonce: Date.now(),
      title: selection.text.slice(0, 72),
      lessonRaw: selection.text,
    });
    setCanvasOpen(true);
    dismissSelection(true);
    toast('Opened selection in AI Canvas.');
  }

  function handleOpenInCanvas(lessonRaw: string, title?: string) {
    setCanvasSeed({
      nonce: Date.now(),
      title: title || (lessonHeading(lessonRaw) || 'AI Canvas Document').slice(0, 120),
      lessonRaw,
    });
    setCanvasOpen(true);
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
      const notebookId = sessionId ? session.notebookId : activeNotebookId;
      const sourceIds = notebookId ? session.sourceSelections?.[notebookId] ?? [] : [];
      const topic = (lessonHeading(raw) || prompt || 'Study Session').slice(0, 220);
      const res = await apiRequest<{ ok: boolean; chained: ChainedToolResult }>('/chat/chain', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          tool,
          ...(sessionId ? { chatId: sessionId } : {}),
          ...(seq !== undefined ? { seq } : {}),
          topicOrPrompt: topic,
          ...(notebookId ? { notebookId } : {}),
          ...(sourceIds.length ? { sourceIds } : {}),
        }),
      });
      if (res.chained) {
        setLocalChainedCards((prev) => ({ ...prev, [seqKey]: res.chained }));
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
    const notebookId = sessionId ? session.notebookId : activeNotebookId;
    const sourceIds = notebookId ? session.sourceSelections?.[notebookId] ?? [] : [];
    const promptOverride = `> "${snippet}"\n\n${question}`;
    dismissSelection(true);
    following.current = true;
    await chat.submit(
      key,
      controls.mode,
      controls.length,
      session.temporary ? false : controls.memory,
      controls.web,
      notebookId,
      sourceIds,
      {
        level: controls.level,
        socratic: controls.socratic,
        deepResearch: controls.deepResearch,
        tutorId: controls.tutorId || undefined,
        temporary: !!session.temporary,
        promptOverride,
      }
    );
  }

  async function exitTemporary() {
    if (sessionId) {
      const timer = pendingTempCleanups.get(sessionId);
      if (timer) {
        clearTimeout(timer);
        pendingTempCleanups.delete(sessionId);
      }
      await chat.clearTemporary(sessionId);
    } else {
      await chat.clearTemporary(key);
    }
    toast('Temporary chat cleared.');
    navigate('learn');
  }

  const established = !!sessionId;
  const originalDestination = destination;
  const loader = chatLoaders.find(([value]) => value === prefs.loader)?.[0] ?? '04';
  const canBranch = established && session.loaded && !session.pending && branchingSeq === null;
  const notebookId = established ? session.notebookId : activeNotebookId;
  const sourceIds = notebookId ? session.sourceSelections?.[notebookId] ?? [] : [];

  const branchesBySeq = new Map<number, ChatBranchLink[]>();
  for (const link of session.branches ?? []) {
    const list = branchesBySeq.get(link.parentSeq) ?? [];
    list.push(link);
    branchesBySeq.set(link.parentSeq, list);
  }

  const composer = <Composer
    key={key}
    id={key}
    established={established}
    session={session}
    canvasOpen={canvasOpen}
    voiceOpen={voiceOpen}
    activeTutor={activeTutor}
    onTutorChanged={setActiveTutor}
    onToggleCanvas={() => setCanvasOpen((v) => !v)}
    onToggleVoice={() => setVoiceOpen((v) => !v)}
    onExitTemporary={() => void exitTemporary()}
    onSubmitted={id => {
      following.current = true;
      if (!sessionId && chat.getDraftKey() === key && currentDestination.current === originalDestination && ['/', '/workspace/chat'].includes(location.pathname)) {
        navigate(`learn/${encodeURIComponent(id)}`);
      }
    }}
  />;
  const progress = session.phase && !session.partial && <div className="pagelm-beui pagelm-orbui react-chat-state chat-loader" data-chat-loader={loader} role="status">
    <span className="chat-loader-mark" aria-hidden="true" />
    <StatusPill className="chat-loader-pill" size="sm" icon={<ThinkingSphere size={24} />} label={session.phase} active />
  </div>;

  function insertHomePrompt(draft: string) {
    chat.saveDraft(key, { draft });
    document.getElementById('prompt')?.focus();
  }

  return <div className={`react-chat ${established ? 'react-chat-session' : 'react-chat-home'}${canvasOpen ? ' react-chat-with-canvas' : ''}${contextOpen ? ' react-chat-with-context' : ''}`}>
    <section className="react-chat-main" aria-label={established ? 'Conversation' : 'New conversation'}>
      {established
        ? <div
            className="react-chat-scroll"
            id="conversationScroll"
            ref={scroll}
            onMouseUp={() => requestAnimationFrame(captureAssistantSelection)}
            onKeyUp={() => requestAnimationFrame(captureAssistantSelection)}
            onTouchEnd={() => setTimeout(captureAssistantSelection, 60)}
            onScroll={event => {
              const node = event.currentTarget;
              following.current = node.scrollHeight - node.scrollTop - node.clientHeight < 160;
              chat.saveScroll(sessionId, node.scrollTop);
              if (selection && !inlineOpen) setSelection(null);
            }}
          >
          <div className="transcript react-chat-transcript">
            {session.temporary && <div className="chat-temp-banner" role="status">
              <div className="chat-temp-banner-copy">
                <strong>Temporary chat</strong>
                <span>LongMemory capture is off and this conversation clears when closed.</span>
              </div>
              <button type="button" className="chat-link" onClick={() => void exitTemporary()}>
                Clear & close
              </button>
            </div>}

            {(session.branchOf || (session.branches && session.branches.length > 0)) && (
              <div className="chat-lineage-bar" aria-label="Conversation branches">
                {session.branchOf && (
                  <div className="chat-lineage-row">
                    <BranchGlyph size={15} />
                    <span>Branched from</span>
                    {session.branchOf.available && session.branchOf.chatId ? (
                      <button
                        type="button"
                        className="chat-branch-parent-link"
                        onClick={() => navigate(`learn/${encodeURIComponent(session.branchOf!.chatId!)}`)}
                      >
                        {session.branchOf.title}
                      </button>
                    ) : (
                      <span className="chat-lineage-deleted">{session.branchOf.title}</span>
                    )}
                    <span className="chat-lineage-meta">
                      · Checkpoint #{session.branchOf.checkpointTurn} (“{session.branchOf.preview}”)
                    </span>
                  </div>
                )}
                {session.branches && session.branches.length > 0 && (
                  <div className="chat-lineage-row">
                    <span className="chat-lineage-meta">
                      {session.branches.length} linked branch{session.branches.length === 1 ? '' : 'es'}:
                    </span>
                    <div className="chat-lineage-chips">
                      {session.branches.slice(0, 6).map(branch => (
                        <button
                          key={branch.chatId}
                          type="button"
                          className="chat-branch-chip"
                          title={`Checkpoint #${branch.checkpointTurn}: ${branch.preview}`}
                          onClick={() => navigate(`learn/${encodeURIComponent(branch.chatId)}`)}
                        >
                          <BranchGlyph size={12} />
                          <span>{branch.title}</span>
                        </button>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            )}

            {session.loading && !session.loaded && <div className="pagelm-orbui chat-status-row" role="status">
              <StatusPill size="sm" icon={<ThinkingSphere size={24} />} label="Loading session" active />
            </div>}
            {!!session.before && <button type="button" className="chat-link" disabled={session.historyLoading} onClick={() => void earlier()}>{session.historyLoading ? 'Loading earlier messages…' : 'Load earlier messages'}</button>}
            <VirtualList
              items={session.messages}
              scrollContainerRef={scroll}
              getKey={(message, index) => message.seq ?? `local-${index}`}
              estimateSize={220}
              overscan={8}
              threshold={30}
              renderItem={(message, index) => {
              const checkpointBranches = message.seq !== undefined ? (branchesBySeq.get(message.seq) ?? []) : [];
              const seqKey = String(message.seq ?? shortHash(message.content));
              const chainedAction = localChainedCards[seqKey] ?? message.toolChain;
              const isComparison = Boolean(message.comparison && message.comparison.candidates.length >= 2);
              return message.role === 'user'
                ? <div className="message user react-chat-user-wrap" key={message.seq ?? `local-${index}`}>
                    <div className="react-chat-user"><div className="user-text">{message.content}</div></div>
                    {message.seq !== undefined && (
                      <div className="chat-user-checkpoint">
                        <CheckpointBranches
                          branches={checkpointBranches}
                          onOpenBranch={targetId => navigate(`learn/${encodeURIComponent(targetId)}`)}
                        />
                        <button
                          type="button"
                          className="chat-checkpoint-btn"
                          disabled={!canBranch}
                          title="Fork conversation from this question checkpoint"
                          onClick={() => void handleBranch(message.seq)}
                        >
                          <BranchGlyph size={13} />
                          <span>{branchingSeq === message.seq ? 'Branching…' : 'Branch'}</span>
                        </button>
                      </div>
                    )}
                  </div>
                : <article className="message assistant react-chat-answer" key={message.seq ?? `local-${index}`}>
                    <div className="assistant-id">
                      <Mark size={21} />
                      <span>PageLM</span>
                      {message.tutor && (
                        <span className="chat-msg-tutor-badge" title={`Subject: ${message.tutor.subject}`}>
                          <strong>{message.tutor.monogram}</strong> · {message.tutor.name}
                        </span>
                      )}
                      {message.verification && <VerificationBadge report={message.verification} />}
                    </div>

                    {message.researchTrace && <DeepResearchTraceCard trace={message.researchTrace} />}

                    {isComparison && message.comparison ? (
                      <ModelComparisonGrid
                        comparison={message.comparison}
                        seq={message.seq}
                        selecting={selectingCandidateId !== null || session.pending}
                        onSelectCandidate={(candidateId) => void handleSelectComparison(message.seq, candidateId)}
                        onOpenInCanvas={(rawText) => handleOpenInCanvas(rawText)}
                      />
                    ) : (
                      <div
                        className="lesson"
                        data-assistant-lesson="true"
                        data-message-seq={message.seq !== undefined ? String(message.seq) : undefined}
                      >
                        <LessonView raw={message.content} />
                      </div>
                    )}

                    {!!message.citations?.length && <ChatCitationList citations={message.citations} />}
                    {message.artifact && <ChatArtifact reference={message.artifact} />}
                    {chainedAction && (
                      <ChainedActionCard
                        chained={chainedAction}
                        onOpenRoute={(route, params) => navigate(route, params)}
                      />
                    )}
                    <CheckpointBranches
                      branches={checkpointBranches}
                      onOpenBranch={targetId => navigate(`learn/${encodeURIComponent(targetId)}`)}
                    />
                    <AnswerActions
                      raw={message.content}
                      prompt={session.messages[index - 1]?.content ?? ''}
                      seq={message.seq}
                      canBranch={canBranch}
                      branching={branchingSeq === message.seq}
                      chainingTool={chainingState?.seqKey === seqKey ? chainingState.tool : null}
                      onBranch={seq => void handleBranch(seq)}
                      onOpenInCanvas={handleOpenInCanvas}
                      onChainTool={(tool, rawContent, promptText, targetSeq) => void handleChainTool(tool, rawContent, promptText, targetSeq)}
                    />
                  </article>;
              }}
            />

            {session.pending && session.liveResearchSteps && session.liveResearchSteps.length > 0 && (
              <LiveResearchStepsCard steps={session.liveResearchSteps} />
            )}

            {session.partial && <article className="message assistant react-chat-answer"><div className="assistant-id"><Mark size={21} />PageLM</div>
              <div className="lesson streaming-lesson"><LessonView raw={session.partial} streaming /></div></article>}
            {session.suspended && <p className="react-chat-state">Answer updates paused. The server may still be working. <button type="button" className="chat-link" onClick={() => void chat.load(sessionId, request.current?.signal, true)}>Reconnect</button></p>}
            {session.error && <div className="react-chat-error" role="alert">{session.error}{' '}
              {!session.loaded || session.error.startsWith('The connection') ? <button type="button" className="chat-link" onClick={() => void chat.load(sessionId, request.current?.signal, true)}>Retry</button>
                : <button type="button" className="chat-link" onClick={() => openDialog('models')}>AI models</button>}</div>}
          </div>
        </div>
        : <div className="react-chat-scroll" id="workspaceHomeScroll">
          <section className="react-chat-welcome">
            <div className="chat-hero pagelm-beui pagelm-orbui">
              {!lite && prefs.motion && <div className="chat-hero-orb chat-hero-agent-orb"><AgentStateOrb action="thinking" size={72} /></div>}
              <p className="chat-hero-eyebrow"><span className="chat-hero-signal" aria-hidden="true" />PageLM study workspace</p>
              <TextReveal as="h1" className="chat-hero-title" text="What do you want to understand?" split="word" stagger={0.055} blur={14} />
              <p className="chat-hero-sub">Ask across your sources, then turn the answer into notes, flashcards or a quiz.</p>
            </div>
            {composer}
            {progress}
            {session.pending && !!session.liveResearchSteps?.length && <LiveResearchStepsCard steps={session.liveResearchSteps} />}
            {session.error && <div className="react-chat-error" role="alert">{session.error}</div>}
            <div className="react-chat-starters">
              <div className="react-chat-example">
                <span>Try an example</span>
                <button type="button" onClick={() => insertHomePrompt('Explain ionic and covalent bonds')}>
                  Explain ionic and covalent bonds
                  <Icon name="right" size={14} />
                </button>
              </div>
              <details className="react-chat-shortcuts">
                <summary>Study shortcuts <Icon name="down" size={14} /></summary>
                <div>
                  <button type="button" onClick={() => {
                    const current = readStoredChatControls();
                    writeStoredChatControls({ ...current, deepResearch: true });
                    insertHomePrompt('Compare glycolysis and oxidative phosphorylation energy yields and verify ATP math');
                  }}><Icon name="globe" size={16} />Deep Research</button>
                  <button type="button" onClick={() => setCanvasOpen(true)}><CanvasActionGlyph size={16} />AI Canvas</button>
                  <button type="button" onClick={() => setVoiceOpen(true)}><Icon name="audio" size={16} />Voice Tutor</button>
                  <button type="button" onClick={() => navigate('cards')}><Icon name="card" size={16} />Flashcards</button>
                  <button type="button" onClick={() => navigate('quiz')}><Icon name="quiz" size={16} />Practice quiz</button>
                </div>
              </details>
            </div>
            {summaries.length > 0 && <section className="react-chat-recent">
              <div><h2>Recent sessions</h2><button type="button" onClick={() => navigate('history')}>All sessions <Icon name="right" size={14} /></button></div>
              <ul>{summaries.slice(0, 4).map(item => <li key={item.id}><button type="button" onClick={() => navigate(`learn/${encodeURIComponent(item.id)}`)}>
                <Icon name="history" size={16} /><span>{item.title}</span><Icon name="right" size={14} />
              </button></li>)}</ul>
            </section>}
          </section>
        </div>}

      {established && selection && (
        <div
          ref={popoverRef}
          className={`chat-selection-popover${selection.below ? ' is-below' : ''}${inlineOpen ? ' is-expanded' : ''}`}
          style={{ top: `${selection.top}px`, left: `${selection.left}px` }}
          role={inlineOpen ? 'dialog' : 'toolbar'}
          aria-label="Selected response actions"
        >
          {!inlineOpen ? (
            <div className="chat-selection-actions">
              <button
                type="button"
                className="chat-selection-btn is-primary"
                disabled={session.pending}
                onMouseDown={e => e.preventDefault()}
                onClick={() => setInlineOpen(true)}
              >
                <Icon name="learn" size={14} />
                <span>Ask follow-up</span>
              </button>
              <button
                type="button"
                className="chat-selection-btn"
                onMouseDown={e => e.preventDefault()}
                onClick={handleAddQuote}
              >
                <QuoteGlyph size={14} />
                <span>Quote in composer</span>
              </button>
              <button
                type="button"
                className="chat-selection-btn"
                onMouseDown={e => e.preventDefault()}
                onClick={handleSendSelectionToCanvas}
              >
                <CanvasActionGlyph size={14} />
                <span>Send to Canvas</span>
              </button>
            </div>
          ) : (
            <form className="chat-selection-form" onSubmit={e => void handleInlineFollowUp(e)}>
              <div className="chat-selection-excerpt">
                “{selection.text.length > 96 ? selection.text.slice(0, 95) + '…' : selection.text}”
              </div>
              <div className="chat-selection-input-row">
                <input
                  ref={inlineInputRef}
                  type="text"
                  maxLength={1000}
                  value={inlinePrompt}
                  onChange={e => setInlinePrompt(e.target.value)}
                  placeholder="Ask about this selected passage…"
                  aria-label="Follow-up question about selected text"
                />
                <button type="submit" className="chat-selection-send" disabled={session.pending}>
                  Ask
                </button>
                <button
                  type="button"
                  className="chat-selection-close"
                  aria-label="Close inline follow-up"
                  onClick={() => dismissSelection(false)}
                >
                  ×
                </button>
              </div>
            </form>
          )}
        </div>
      )}

      {established && progress}

      {voiceOpen && (
        <VoiceTutorPanel
          sessionKey={key}
          establishedChatId={sessionId || undefined}
          notebookId={notebookId}
          sourceIds={sourceIds}
          temporary={!!session.temporary}
          activeTutorName={activeTutor?.name}
          onSessionEstablished={(newChatId) => {
            if (!sessionId) {
              navigate(`learn/${encodeURIComponent(newChatId)}`);
            } else {
              void chat.load(newChatId, request.current?.signal, true);
            }
          }}
          onClose={() => setVoiceOpen(false)}
        />
      )}

      {established && composer}
    </section>

    {canvasOpen && (
      <CanvasPane
        chatId={sessionId || undefined}
        notebookId={notebookId || undefined}
        sourceIds={sourceIds}
        seed={canvasSeed}
        onClose={() => {
          setCanvasOpen(false);
          setCanvasSeed(null);
        }}
      />
    )}

    {contextOpen && <ContextPanel id={sessionId} session={session} />}
  </div>;
}
