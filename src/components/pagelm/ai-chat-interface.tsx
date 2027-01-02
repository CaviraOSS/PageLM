'use client';

import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type KeyboardEvent as ReactKeyboardEvent,
  type ReactNode,
  type UIEvent,
} from 'react';
import {
  ArrowDown,
  ArrowUp,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Copy,
  FileText,
  Globe,
  Mic,
  MicOff,
  Plus,
  RotateCcw,
  Sparkles,
  Square,
  SquarePen,
  ThumbsDown,
  ThumbsUp,
  X,
} from 'lucide-react';
import AiAgentTrace, { type AgentTraceStep } from './ai-agent-ui';
import GlowingBorder from './glowing-border';
import {
  Message, MessageAvatar, MessageBubble, MessageBubbleContent, MessageContent, MessageFooter,
} from '@/app/(workspace)/_components/ui-kit/components/agents/message';
import './ai-chat-interface.css';

export type AiChatRole = 'user' | 'assistant';

export type AiChatSource = {
  id?: string;
  title: string;
  url?: string;
  domain?: string;
  excerpt?: string;
};

export type AiChatChunk =
  | { type: 'reasoning'; text: string }
  | { type: 'search'; query: string; detail?: string }
  | { type: 'source'; source: AiChatSource }
  | { type: 'text'; text: string }
  | { type: 'status'; label: string };

export type AiChatModel = {
  id: string;
  name: string;
  provider?: string;
  logo?: string;
  icon?: ReactNode;
  reasoning?: boolean;
};

export type AiChatReplyVersion = {
  text: string;
  reasoning?: string;
  steps?: AgentTraceStep[];
  sources?: AiChatSource[];
  durationSec?: number;
  createdAt?: number;
};

export type AiChatMessage = {
  id: string;
  role: AiChatRole;
  content: string;
  createdAt?: number;
  files?: Array<{ name: string; size?: number }>;
  reasoning?: string;
  steps?: AgentTraceStep[];
  sources?: AiChatSource[];
  durationSec?: number;
  versions?: AiChatReplyVersion[];
  activeVersion?: number;
  meta?: unknown;
};

export type AiChatResponderArgs = {
  messages: AiChatMessage[];
  signal: AbortSignal;
  webSearch: boolean;
  model: string;
  files?: File[];
};

export type AiChatResponder = (args: AiChatResponderArgs) => AsyncIterable<AiChatChunk>;

export type AiChatStreamingState = {
  text: string;
  phase?: string;
  steps?: AgentTraceStep[];
  sources?: AiChatSource[];
  elapsedSec?: number;
};

export type AiChatProps = {
  /** Async generator streaming reasoning, search, source and text chunks. */
  respond?: AiChatResponder;
  /** Models offered in the built-in model selector. */
  models?: AiChatModel[];
  /** Model id selected initially in uncontrolled mode. */
  defaultModel?: string;
  /** Controlled model id. */
  model?: string;
  /** Fired when a model is selected. */
  onModelChange?: (id: string, provider?: string) => void;
  /** Whether replies search the web by default. */
  defaultWebSearch?: boolean;
  /** Optional prompt completion suggestions while typing in an empty chat. */
  suggestions?: string[];
  /** Initial conversation in uncontrolled mode. */
  initialMessages?: AiChatMessage[];
  /** Controlled messages list (used by PageLM chat-store). */
  messages?: AiChatMessage[];
  /** Controlled streaming assistant reply state. */
  streaming?: AiChatStreamingState | null;
  /** Controlled pending flag (activates stop button and composer GlowingBorder). */
  pending?: boolean;
  /** Controlled submit callback when `respond` is not driving the turn directly. */
  onSend?: (payload: { text: string; files: File[]; webSearch: boolean; model: string }) => void | Promise<void>;
  /** Controlled abort callback. */
  onStop?: () => void;
  /** Controlled retry callback for a reply message. */
  onRetry?: (reply: AiChatMessage, userPrompt: string) => void;
  /** Fired when the user starts a new conversation. */
  onNewChat?: () => void;
  /** Fired when a reply is rated helpful / not helpful / cleared. */
  onFeedback?: (reply: AiChatMessage, value: 'up' | 'down' | null) => void;
  /** Composer placeholder. */
  placeholder?: string;
  /** File accept string for the built-in attach button. */
  accept?: string;
  /** Optional explicit container height. */
  height?: number | string;
  className?: string;
  ariaLabel?: string;
  headerLeft?: ReactNode;
  headerRight?: ReactNode;
  topBanner?: ReactNode;
  emptyState?: ReactNode;
  beforeComposer?: ReactNode;
  afterThread?: ReactNode;
  scrollRef?: React.RefObject<HTMLDivElement | null>;
  onScrollArea?: (event: UIEvent<HTMLDivElement>) => void;
  onContentMouseUp?: () => void;
  onContentKeyUp?: () => void;
  onContentTouchEnd?: () => void;
  renderUserExtras?: (message: AiChatMessage, index: number) => ReactNode;
  renderAssistantHeader?: (message: AiChatMessage, index: number) => ReactNode;
  renderMessageBody?: (message: AiChatMessage, streaming: boolean) => ReactNode;
  renderMessageExtras?: (message: AiChatMessage, index: number) => ReactNode;
  renderMessageActions?: (message: AiChatMessage, index: number) => ReactNode;
  renderComposer?: () => ReactNode;
  /** Plays composer settle motion when transitioning from Home into an active session. */
  handoff?: boolean;
};

type Recognition = {
  start: () => void;
  abort: () => void;
  onresult: ((event: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
  onstart: (() => void) | null;
  onend: (() => void) | null;
  onerror: (() => void) | null;
};

function uid(prefix: string) {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
}

function renderInlineMarkdown(text: string, sources?: AiChatSource[]): ReactNode[] {
  const nodes: ReactNode[] = [];
  const token = /(`[^`]+`|\*\*[^*]+\*\*|\*[^*]+\*|\[(\d+)\]|\[([^\]]+)\]\((https?:\/\/[^\s)]+)\))/g;
  let last = 0;
  let match: RegExpExecArray | null;
  while ((match = token.exec(text)) !== null) {
    if (match.index > last) nodes.push(text.slice(last, match.index));
    const raw = match[0];
    if (raw.startsWith('`') && raw.endsWith('`')) {
      nodes.push(<code key={match.index} className="pg-chat__code">{raw.slice(1, -1)}</code>);
    } else if (raw.startsWith('**') && raw.endsWith('**')) {
      nodes.push(<strong key={match.index}>{raw.slice(2, -2)}</strong>);
    } else if (raw.startsWith('*') && raw.endsWith('*')) {
      nodes.push(<em key={match.index}>{raw.slice(1, -1)}</em>);
    } else if (match[2]) {
      const idx = Number(match[2]) - 1;
      const src = sources?.[idx];
      if (src?.url) {
        nodes.push(
          <a key={match.index} href={src.url} target="_blank" rel="noopener noreferrer" className="pg-chat__cite" title={src.title}>
            {match[2]}
          </a>
        );
      } else {
        nodes.push(<span key={match.index} className="pg-chat__cite">{match[2]}</span>);
      }
    } else if (match[3] && match[4]) {
      nodes.push(
        <a key={match.index} href={match[4]} target="_blank" rel="noopener noreferrer" className="pg-chat__link">
          {match[3]}
        </a>
      );
    }
    last = match.index + raw.length;
  }
  if (last < text.length) nodes.push(text.slice(last));
  return nodes;
}

function CodeBlock({ lang, code }: { lang: string; code: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <div className="pg-chat__prewrap">
      <div className="pg-chat__prehead">
        <span>{lang || 'code'}</span>
        <button
          type="button"
          onClick={() => {
            void navigator.clipboard?.writeText(code).then(() => {
              setCopied(true);
              setTimeout(() => setCopied(false), 1600);
            });
          }}
        >
          {copied ? <Check size={12} aria-hidden="true" /> : <Copy size={12} aria-hidden="true" />}
          {copied ? 'Copied' : 'Copy'}
        </button>
      </div>
      <pre className="pg-chat__pre"><code>{code}</code></pre>
    </div>
  );
}

/** Clean built-in Markdown renderer for standalone AiChat replies and non-JSON prose. */
export function AiChatMarkdown({ content, sources }: { content: string; sources?: AiChatSource[] }) {
  const blocks = useMemo(() => {
    const out: ReactNode[] = [];
    const lines = content.replace(/\r\n/g, '\n').split('\n');
    let i = 0;
    while (i < lines.length) {
      const line = lines[i];
      if (!line.trim()) { i++; continue; }

      if (line.trim().startsWith('```')) {
        const lang = line.trim().slice(3).trim();
        const codeLines: string[] = [];
        i++;
        while (i < lines.length && !lines[i].trim().startsWith('```')) {
          codeLines.push(lines[i]);
          i++;
        }
        i++;
        out.push(<CodeBlock key={`code-${i}`} lang={lang} code={codeLines.join('\n')} />);
        continue;
      }

      const heading = /^(#{1,4})\s+(.+)$/.exec(line.trim());
      if (heading) {
        const level = heading[1].length;
        const body = renderInlineMarkdown(heading[2], sources);
        if (level === 1 || level === 2) out.push(<h2 key={`h-${i}`}>{body}</h2>);
        else if (level === 3) out.push(<h3 key={`h-${i}`}>{body}</h3>);
        else out.push(<h4 key={`h-${i}`}>{body}</h4>);
        i++;
        continue;
      }

      if (line.includes('|') && i + 1 < lines.length && /^\s*\|?[\s:-]+\|[\s|:-]*$/.test(lines[i + 1])) {
        const parseRow = (row: string) => row.trim().replace(/^\||\|$/g, '').split('|').map(c => c.trim());
        const headers = parseRow(line);
        const rows: string[][] = [];
        i += 2;
        while (i < lines.length && lines[i].includes('|') && lines[i].trim()) {
          rows.push(parseRow(lines[i]));
          i++;
        }
        out.push(
          <div key={`tbl-${i}`} className="lesson-table" tabIndex={0} role="region" aria-label="Table">
            <table>
              <thead><tr>{headers.map((h, idx) => <th key={idx} scope="col">{renderInlineMarkdown(h, sources)}</th>)}</tr></thead>
              <tbody>{rows.map((r, rIdx) => <tr key={rIdx}>{r.map((c, cIdx) => <td key={cIdx}>{renderInlineMarkdown(c, sources)}</td>)}</tr>)}</tbody>
            </table>
          </div>
        );
        continue;
      }

      if (/^\s*[-*•]\s+/.test(line)) {
        const items: string[] = [];
        while (i < lines.length && /^\s*[-*•]\s+/.test(lines[i])) {
          items.push(lines[i].replace(/^\s*[-*•]\s+/, ''));
          i++;
        }
        out.push(<ul key={`ul-${i}`}>{items.map((item, idx) => <li key={idx}>{renderInlineMarkdown(item, sources)}</li>)}</ul>);
        continue;
      }

      if (/^\s*\d+\.\s+/.test(line)) {
        const items: string[] = [];
        while (i < lines.length && /^\s*\d+\.\s+/.test(lines[i])) {
          items.push(lines[i].replace(/^\s*\d+\.\s+/, ''));
          i++;
        }
        out.push(<ol key={`ol-${i}`}>{items.map((item, idx) => <li key={idx}>{renderInlineMarkdown(item, sources)}</li>)}</ol>);
        continue;
      }

      if (line.trim().startsWith('>')) {
        const quoteLines: string[] = [];
        while (i < lines.length && lines[i].trim().startsWith('>')) {
          quoteLines.push(lines[i].trim().replace(/^>\s?/, ''));
          i++;
        }
        out.push(<blockquote key={`q-${i}`} className="pg-chat__quote">{renderInlineMarkdown(quoteLines.join(' '), sources)}</blockquote>);
        continue;
      }

      const para: string[] = [];
      while (
        i < lines.length &&
        lines[i].trim() &&
        !/^(#{1,4})\s+/.test(lines[i].trim()) &&
        !lines[i].trim().startsWith('```') &&
        !/^\s*[-*•]\s+/.test(lines[i]) &&
        !/^\s*\d+\.\s+/.test(lines[i]) &&
        !lines[i].trim().startsWith('>') &&
        !(lines[i].includes('|') && i + 1 < lines.length && /^\s*\|?[\s:-]+\|[\s|:-]*$/.test(lines[i + 1]))
      ) {
        para.push(lines[i]);
        i++;
      }
      out.push(<p key={`p-${i}`}>{renderInlineMarkdown(para.join(' '), sources)}</p>);
    }
    return out;
  }, [content, sources]);

  return <div className="pg-chat__prose">{blocks}</div>;
}

/**
 * Buffers streamed text into whole words released on a steady rAF beat so bursty
 * tokens read like smooth writing rather than jittery character dumps.
 */
function StreamedProse({ text, streaming }: { text: string; streaming: boolean }) {
  const tokens = useMemo(() => text.match(/\S+\s*/g) ?? [], [text]);
  const [revealed, setRevealed] = useState(() => (streaming ? 0 : tokens.length));
  const targetRef = useRef(tokens.length);
  targetRef.current = tokens.length;

  useEffect(() => {
    if (!streaming) {
      setRevealed(tokens.length);
      return;
    }
    let raf = 0;
    let tick = 0;
    const step = () => {
      setRevealed(curr => {
        const target = targetRef.current;
        if (curr >= target) return curr;
        const backlog = target - curr;
        if (backlog > 18) return Math.min(target, curr + Math.ceil(backlog / 5));
        if (backlog > 6) return Math.min(target, curr + 2);
        tick++;
        return tick % 2 === 0 ? curr + 1 : curr;
      });
      raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [streaming, tokens.length]);

  const visible = streaming ? tokens.slice(0, revealed) : tokens;
  return (
    <div className="pg-chat__stream">
      {visible.map((word, index) => (
        <span key={index} className="pg-chat__word">{word}</span>
      ))}
    </div>
  );
}

function SourcesDisclosure({ sources }: { sources: AiChatSource[] }) {
  const [open, setOpen] = useState(false);
  if (!sources.length) return null;
  return (
    <div className="pg-chat__sources">
      <button
        type="button"
        className="pg-chat__sources-btn"
        aria-expanded={open}
        onClick={() => setOpen(v => !v)}
      >
        <span className="pg-chat__sources-stack" aria-hidden="true">
          {sources.slice(0, 3).map((src, i) => (
            <span key={src.id ?? i} className="pg-chat__sources-dot">
              {(src.domain || src.title || '?')[0]?.toUpperCase()}
            </span>
          ))}
        </span>
        <span>{sources.length} {sources.length === 1 ? 'source' : 'sources'}</span>
        <ChevronDown size={13} strokeWidth={1.7} className={open ? 'is-open' : undefined} aria-hidden="true" />
      </button>
      {open && (
        <ol className="pg-chat__sources-list">
          {sources.map((src, index) => (
            <li key={src.id ?? index}>
              <span className="pg-chat__sources-idx">{index + 1}</span>
              {src.url ? (
                <a href={src.url} target="_blank" rel="noopener noreferrer" className="pg-chat__sources-link">
                  <strong>{src.title}</strong>
                  {src.domain && <small>{src.domain}</small>}
                </a>
              ) : (
                <span className="pg-chat__sources-link">
                  <strong>{src.title}</strong>
                  {src.domain && <small>{src.domain}</small>}
                </span>
              )}
            </li>
          ))}
        </ol>
      )}
    </div>
  );
}

/**
 * AiChat — original, reusable AI chat interface module for PageLM, recreated
 * independently from observable public preview behavior on pure-black AMOLED canvas.
 * Supports both uncontrolled `respond: AiChatResponder` async-generator streaming
 * (with word-buffered fade, "Worked for Xs" trace, sources disclosure, retry version
 * paging, stop/abort preserving partial output, file attachments, dictation & model
 * selector) and controlled mode wired directly to PageLM's real session store.
 */
export default function AiChat({
  respond,
  models = [],
  defaultModel,
  model: controlledModel,
  onModelChange,
  defaultWebSearch = true,
  suggestions = [],
  initialMessages = [],
  messages: controlledMessages,
  streaming: controlledStreaming,
  pending: controlledPending,
  onSend,
  onStop,
  onRetry,
  onNewChat,
  onFeedback,
  placeholder = 'Ask anything, or describe a task',
  accept = 'image/*,application/pdf,text/*,.md,.docx',
  height,
  className,
  ariaLabel = 'Conversation',
  headerLeft,
  headerRight,
  topBanner,
  emptyState,
  beforeComposer,
  afterThread,
  scrollRef: externalScrollRef,
  onScrollArea,
  onContentMouseUp,
  onContentKeyUp,
  onContentTouchEnd,
  renderUserExtras,
  renderAssistantHeader,
  renderMessageBody,
  renderMessageExtras,
  renderMessageActions,
  renderComposer,
  handoff = false,
}: AiChatProps) {
  const isControlledMessages = controlledMessages !== undefined;
  const [internalMessages, setInternalMessages] = useState<AiChatMessage[]>(initialMessages);
  const [internalStreaming, setInternalStreaming] = useState<AiChatStreamingState | null>(null);
  const [internalPending, setInternalPending] = useState(false);

  const messages = isControlledMessages ? controlledMessages : internalMessages;
  const streaming = controlledStreaming !== undefined ? controlledStreaming : internalStreaming;
  const pending = controlledPending !== undefined ? controlledPending : internalPending;

  const [internalModel, setInternalModel] = useState(defaultModel ?? models[0]?.id ?? '');
  const activeModelId = controlledModel !== undefined ? controlledModel : internalModel;
  const activeModel = models.find(m => m.id === activeModelId) ?? models[0];

  const [webSearch] = useState(defaultWebSearch);
  const [draft, setDraft] = useState('');
  const [files, setFiles] = useState<File[]>([]);
  const [dragging, setDragging] = useState(false);
  const [modelMenuOpen, setModelMenuOpen] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [ratings, setRatings] = useState<Record<string, 'up' | 'down'>>({});
  const [showJump, setShowJump] = useState(false);
  const [canDictate, setCanDictate] = useState(false);
  const [listening, setListening] = useState(false);

  const localScrollRef = useRef<HTMLDivElement>(null);
  const scrollNodeRef = externalScrollRef ?? localScrollRef;
  const followRef = useRef(true);
  const abortRef = useRef<AbortController | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const uploadRef = useRef<HTMLInputElement>(null);
  const modelMenuRef = useRef<HTMLDivElement>(null);
  const recognitionRef = useRef<Recognition | null>(null);

  useEffect(() => {
    return () => {
      abortRef.current?.abort();
      recognitionRef.current?.abort();
    };
  }, []);

  useEffect(() => {
    const win = window as typeof window & {
      SpeechRecognition?: new () => Recognition;
      webkitSpeechRecognition?: new () => Recognition;
    };
    const SR = win.SpeechRecognition ?? win.webkitSpeechRecognition;
    if (!SR) return;
    const rec = new SR();
    recognitionRef.current = rec;
    setCanDictate(true);
    rec.onresult = event => {
      const text = Array.from(event.results, v => v[0]?.transcript ?? '').join(' ').trim();
      if (text) setDraft(curr => [curr, text].filter(Boolean).join(' '));
      textareaRef.current?.focus();
    };
    rec.onstart = () => setListening(true);
    rec.onend = () => setListening(false);
    rec.onerror = () => setListening(false);
    return () => {
      rec.onresult = rec.onstart = rec.onend = rec.onerror = null;
      rec.abort();
      recognitionRef.current = null;
    };
  }, []);

  useEffect(() => {
    if (!modelMenuOpen) return;
    const onDown = (event: MouseEvent) => {
      if (!modelMenuRef.current?.contains(event.target as Node)) setModelMenuOpen(false);
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.stopPropagation();
        setModelMenuOpen(false);
        textareaRef.current?.focus();
      }
    };
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey, true);
    return () => {
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('keydown', onKey, true);
    };
  }, [modelMenuOpen]);

  useLayoutEffect(() => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = 'auto';
    const next = Math.min(el.scrollHeight, 168);
    el.style.height = `${Math.max(24, next)}px`;
    el.style.overflowY = el.scrollHeight > 168 ? 'auto' : 'hidden';
  }, [draft]);

  useLayoutEffect(() => {
    const node = scrollNodeRef.current;
    if (!node || !followRef.current) return;
    node.scrollTop = node.scrollHeight;
  }, [messages.length, streaming?.text, streaming?.phase, scrollNodeRef]);

  const scrollToBottom = useCallback(() => {
    const node = scrollNodeRef.current;
    if (!node) return;
    node.scrollTo({ top: node.scrollHeight, behavior: 'smooth' });
    followRef.current = true;
    setShowJump(false);
  }, [scrollNodeRef]);

  const runResponder = useCallback(
    async (history: AiChatMessage[], attachedFiles: File[], replaceReplyId?: string) => {
      if (!respond) return;
      abortRef.current?.abort();
      const controller = new AbortController();
      abortRef.current = controller;

      const startedAt = performance.now();
      let accumulatedText = '';
      let accumulatedReasoning = '';
      const steps: AgentTraceStep[] = [];
      const sources: AiChatSource[] = [];
      let phase = 'Thinking';

      setInternalPending(true);
      setInternalStreaming({ text: '', phase, steps: [], sources: [], elapsedSec: 0 });
      followRef.current = true;

      const timer = setInterval(() => {
        const elapsed = (performance.now() - startedAt) / 1000;
        setInternalStreaming(curr => (curr ? { ...curr, elapsedSec: elapsed } : curr));
      }, 400);

      try {
        for await (const chunk of respond({
          messages: history,
          signal: controller.signal,
          webSearch,
          model: activeModelId,
          files: attachedFiles,
        })) {
          if (controller.signal.aborted) break;
          if (chunk.type === 'reasoning') {
            accumulatedReasoning += chunk.text;
            phase = 'Thinking';
            const existingIdx = steps.findIndex(s => s.kind === 'reasoning');
            if (existingIdx >= 0) {
              steps[existingIdx] = { ...steps[existingIdx], detail: accumulatedReasoning };
            } else {
              steps.push({ id: uid('step'), kind: 'reasoning', label: 'Reasoning', detail: accumulatedReasoning });
            }
          } else if (chunk.type === 'search') {
            phase = 'Searching';
            steps.push({ id: uid('search'), kind: 'search', label: `Searched ${chunk.query}`, detail: chunk.detail });
          } else if (chunk.type === 'source') {
            sources.push(chunk.source);
            const lastSearch = [...steps].reverse().find(s => s.kind === 'search');
            const srcItem = {
              id: chunk.source.id ?? uid('src'),
              title: chunk.source.title,
              subtitle: chunk.source.domain,
              href: chunk.source.url,
            };
            if (lastSearch) {
              lastSearch.sources = [...(lastSearch.sources ?? []), srcItem];
            } else {
              steps.push({ id: uid('sources'), kind: 'source', label: 'Sources consulted', sources: [srcItem] });
            }
          } else if (chunk.type === 'status') {
            phase = chunk.label;
          } else if (chunk.type === 'text') {
            accumulatedText += chunk.text;
            phase = 'Writing';
          }
          setInternalStreaming({
            text: accumulatedText,
            phase,
            steps: [...steps],
            sources: [...sources],
            elapsedSec: (performance.now() - startedAt) / 1000,
          });
        }
      } catch (err) {
        if (!controller.signal.aborted) {
          accumulatedText = accumulatedText || (err instanceof Error ? err.message : 'Could not complete response.');
        }
      } finally {
        clearInterval(timer);
        const durationSec = Math.max(0.2, (performance.now() - startedAt) / 1000);
        setInternalPending(false);
        setInternalStreaming(null);
        abortRef.current = null;

        if (accumulatedText || steps.length || sources.length) {
          const version: AiChatReplyVersion = {
            text: accumulatedText,
            reasoning: accumulatedReasoning || undefined,
            steps: steps.length ? steps : undefined,
            sources: sources.length ? sources : undefined,
            durationSec,
            createdAt: Date.now(),
          };
          setInternalMessages(curr => {
            if (replaceReplyId) {
              return curr.map(msg => {
                if (msg.id !== replaceReplyId) return msg;
                const prevVersions: AiChatReplyVersion[] = msg.versions?.length
                  ? msg.versions
                  : [{ text: msg.content, reasoning: msg.reasoning, steps: msg.steps, sources: msg.sources, durationSec: msg.durationSec }];
                const nextVersions = [...prevVersions, version];
                return {
                  ...msg,
                  content: version.text,
                  reasoning: version.reasoning,
                  steps: version.steps,
                  sources: version.sources,
                  durationSec: version.durationSec,
                  versions: nextVersions,
                  activeVersion: nextVersions.length - 1,
                };
              });
            }
            return [
              ...curr,
              {
                id: uid('assistant'),
                role: 'assistant',
                content: version.text,
                reasoning: version.reasoning,
                steps: version.steps,
                sources: version.sources,
                durationSec: version.durationSec,
                versions: [version],
                activeVersion: 0,
                createdAt: Date.now(),
              },
            ];
          });
        }
      }
    },
    [respond, webSearch, activeModelId],
  );

  const handleStop = useCallback(() => {
    if (onStop) {
      onStop();
      return;
    }
    abortRef.current?.abort();
  }, [onStop]);

  const handleBuiltInSend = useCallback(async () => {
    const cleaned = draft.trim();
    if (pending || (!cleaned && !files.length)) return;
    const attached = [...files];
    setDraft('');
    setFiles([]);

    if (onSend) {
      await onSend({ text: cleaned, files: attached, webSearch, model: activeModelId });
      return;
    }
    const userMsg: AiChatMessage = {
      id: uid('user'),
      role: 'user',
      content: cleaned || attached.map(f => f.name).join(', '),
      files: attached.map(f => ({ name: f.name, size: f.size })),
      createdAt: Date.now(),
    };
    const nextHistory = [...messages, userMsg];
    setInternalMessages(nextHistory);
    await runResponder(nextHistory, attached);
  }, [draft, files, pending, onSend, webSearch, activeModelId, messages, runResponder]);

  const handleRetryClick = useCallback(
    (reply: AiChatMessage, index: number) => {
      const prevUser = [...messages.slice(0, index)].reverse().find(m => m.role === 'user');
      if (onRetry) {
        onRetry(reply, prevUser?.content ?? '');
        return;
      }
      if (!respond || pending) return;
      const historyUpToPrompt = messages.slice(0, index);
      void runResponder(historyUpToPrompt, [], reply.id);
    },
    [messages, onRetry, respond, pending, runResponder],
  );

  const switchVersion = useCallback((replyId: string, delta: number) => {
    setInternalMessages(curr =>
      curr.map(msg => {
        if (msg.id !== replyId || !msg.versions?.length) return msg;
        const currIdx = msg.activeVersion ?? msg.versions.length - 1;
        const nextIdx = Math.max(0, Math.min(msg.versions.length - 1, currIdx + delta));
        const v = msg.versions[nextIdx];
        return {
          ...msg,
          content: v.text,
          reasoning: v.reasoning,
          steps: v.steps,
          sources: v.sources,
          durationSec: v.durationSec,
          activeVersion: nextIdx,
        };
      }),
    );
  }, []);

  const handleCopy = useCallback((id: string, text: string) => {
    void navigator.clipboard?.writeText(text).then(() => {
      setCopiedId(id);
      setTimeout(() => setCopiedId(curr => (curr === id ? null : curr)), 1600);
    });
  }, []);

  const handleRate = useCallback(
    (reply: AiChatMessage, value: 'up' | 'down') => {
      setRatings(curr => {
        const next = curr[reply.id] === value ? undefined : value;
        onFeedback?.(reply, next ?? null);
        if (!next) {
          const copy = { ...curr };
          delete copy[reply.id];
          return copy;
        }
        return { ...curr, [reply.id]: next };
      });
    },
    [onFeedback],
  );

  const onComposerKeyDown = (event: ReactKeyboardEvent<HTMLTextAreaElement>) => {
    if (event.key === 'Enter' && !event.shiftKey) {
      if (event.nativeEvent.isComposing || event.keyCode === 229) return;
      event.preventDefault();
      void handleBuiltInSend();
    }
  };

  const matchedSuggestions = useMemo(() => {
    if (messages.length > 0 || !suggestions.length || !draft.trim()) return [];
    const needle = draft.trim().toLowerCase();
    return suggestions.filter(s => s.toLowerCase().includes(needle)).slice(0, 4);
  }, [messages.length, suggestions, draft]);

  const containerStyle: CSSProperties | undefined = height !== undefined
    ? { height: typeof height === 'number' ? `${height}px` : height }
    : undefined;

  const isMultiLine = draft.includes('\n') || draft.length > 68 || files.length > 0;

  return (
    <section
      className={`pg-chat${className ? ` ${className}` : ''}`}
      style={containerStyle}
      aria-label={ariaLabel}
    >
      {(headerLeft || headerRight || onNewChat) && (
        <header className="pg-chat__bar">
          <div className="pg-chat__bar-left">{headerLeft}</div>
          <div className="pg-chat__bar-right">
            {headerRight}
            {onNewChat && (
              <button
                type="button"
                className="pg-chat__iconbtn"
                aria-label="New conversation"
                title="New conversation"
                onClick={() => {
                  abortRef.current?.abort();
                  if (!isControlledMessages) setInternalMessages([]);
                  onNewChat();
                }}
              >
                <SquarePen size={15} strokeWidth={1.7} aria-hidden="true" />
              </button>
            )}
          </div>
        </header>
      )}

      <div
        className="pg-chat__scroll"
        id="conversationScroll"
        ref={scrollNodeRef}
        onMouseUp={onContentMouseUp}
        onKeyUp={onContentKeyUp}
        onTouchEnd={onContentTouchEnd}
        onScroll={event => {
          const node = event.currentTarget;
          const near = node.scrollHeight - node.scrollTop - node.clientHeight < 180;
          followRef.current = near;
          setShowJump(!near && messages.length > 1);
          onScrollArea?.(event);
        }}
      >
        <div className="pg-chat__column">
          {topBanner}

          {messages.length === 0 && !streaming && emptyState}

          <ol className="pg-chat__thread">
            {messages.map((message, index) => {
              if (message.role === 'user') {
                return (
                  <li key={message.id}>
                    <Message from="user" animateIn={pending && index === messages.length - 1} className="pg-chat__user-message">
                    <MessageAvatar aria-hidden="true" className="pg-chat__avatar">Y</MessageAvatar>
                    <MessageContent>
                    {message.files && message.files.length > 0 && (
                      <div className="pg-chat__user-files">
                        {message.files.map((file, idx) => (
                          <span key={`${file.name}-${idx}`} className="pg-chat__filechip">
                            <FileText size={12} strokeWidth={1.6} aria-hidden="true" />
                            <span>{file.name}</span>
                          </span>
                        ))}
                      </div>
                    )}
                    <MessageBubble variant="solid">
                      <MessageBubbleContent className="pg-chat__question">{message.content}</MessageBubbleContent>
                    </MessageBubble>
                    {renderUserExtras && <MessageFooter>{renderUserExtras(message, index)}</MessageFooter>}
                    </MessageContent>
                    </Message>
                  </li>
                );
              }

              const versionCount = message.versions?.length ?? 1;
              const versionIndex = message.activeVersion ?? versionCount - 1;
              const hasBuiltInSteps = Boolean(message.steps?.length);

              return (
                <li key={message.id}>
                  <Message from="assistant">
                  <MessageAvatar aria-hidden="true" className="pg-chat__avatar"><Sparkles size={14} /></MessageAvatar>
                  <MessageContent className="pg-chat__response">
                  {renderAssistantHeader?.(message, index)}
                  {hasBuiltInSteps && (
                    <AiAgentTrace
                      steps={message.steps!}
                      durationSec={message.durationSec}
                      defaultOpen={false}
                    />
                  )}
                  <div className="pg-chat__body">
                    {renderMessageBody
                      ? renderMessageBody(message, false)
                      : <AiChatMarkdown content={message.content} sources={message.sources} />}
                  </div>
                  {renderMessageExtras
                    ? renderMessageExtras(message, index)
                    : message.sources && message.sources.length > 0 && <SourcesDisclosure sources={message.sources} />}
                  {renderMessageActions ? (
                    <MessageFooter>{renderMessageActions(message, index)}</MessageFooter>
                  ) : (
                    <div className="pg-chat__actions">
                      <button
                        type="button"
                        aria-label="Copy reply"
                        title="Copy"
                        onClick={() => handleCopy(message.id, message.content)}
                      >
                        {copiedId === message.id ? <Check size={13} strokeWidth={1.8} /> : <Copy size={13} strokeWidth={1.6} />}
                      </button>
                      <button
                        type="button"
                        aria-label="Good reply"
                        aria-pressed={ratings[message.id] === 'up'}
                        onClick={() => handleRate(message, 'up')}
                      >
                        <ThumbsUp size={13} strokeWidth={1.6} />
                      </button>
                      <button
                        type="button"
                        aria-label="Bad reply"
                        aria-pressed={ratings[message.id] === 'down'}
                        onClick={() => handleRate(message, 'down')}
                      >
                        <ThumbsDown size={13} strokeWidth={1.6} />
                      </button>
                      {(respond || onRetry) && (
                        <button
                          type="button"
                          aria-label="Retry"
                          title="Retry"
                          disabled={pending}
                          onClick={() => handleRetryClick(message, index)}
                        >
                          <RotateCcw size={13} strokeWidth={1.6} />
                        </button>
                      )}
                      {versionCount > 1 && (
                        <span className="pg-chat__pager" aria-label="Reply versions">
                          <button
                            type="button"
                            aria-label="Previous version"
                            disabled={versionIndex <= 0}
                            onClick={() => switchVersion(message.id, -1)}
                          >
                            <ChevronLeft size={13} />
                          </button>
                          <span>{versionIndex + 1}/{versionCount}</span>
                          <button
                            type="button"
                            aria-label="Next version"
                            disabled={versionIndex >= versionCount - 1}
                            onClick={() => switchVersion(message.id, 1)}
                          >
                            <ChevronRight size={13} />
                          </button>
                        </span>
                      )}
                    </div>
                  )}
                  </MessageContent>
                  </Message>
                </li>
              );
            })}
          </ol>

          {streaming && (
            <Message from="assistant" className="is-streaming" aria-live="polite">
              <MessageAvatar aria-hidden="true" className="pg-chat__avatar"><Sparkles size={14} /></MessageAvatar>
              <MessageContent className="pg-chat__response">
              <AiAgentTrace
                steps={streaming.steps ?? []}
                live
                liveLabel={streaming.phase || 'Thinking'}
                durationSec={streaming.elapsedSec}
                defaultOpen={Boolean(streaming.steps?.length)}
              />
              {streaming.text && (
                <div className="pg-chat__body">
                  {renderMessageBody
                    ? renderMessageBody({ id: 'streaming', role: 'assistant', content: streaming.text }, true)
                    : <StreamedProse text={streaming.text} streaming />}
                </div>
              )}
              </MessageContent>
            </Message>
          )}

          {afterThread}
        </div>
      </div>

      {showJump && (
        <button
          type="button"
          className="pg-chat__jump"
          onClick={scrollToBottom}
          aria-label="Jump to latest message"
        >
          <ArrowDown size={15} strokeWidth={1.8} />
        </button>
      )}

      {beforeComposer}

      <div className={`pg-chat__dock${handoff ? ' is-handoff' : ''}`}>
        <div className="pg-chat__dock-col">
          {renderComposer ? (
            renderComposer()
          ) : (
            <div
              className={`pg-chat__composer${isMultiLine ? ' is-multiline' : ''}${pending ? ' is-pending' : ''}${dragging ? ' is-dragging' : ''}`}
              onDragOver={event => {
                if (event.dataTransfer.types.includes('Files')) {
                  event.preventDefault();
                  setDragging(!pending);
                }
              }}
              onDragLeave={event => {
                if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setDragging(false);
              }}
              onDrop={event => {
                if (!event.dataTransfer.files.length) return;
                event.preventDefault();
                setDragging(false);
                setFiles(curr => [...curr, ...Array.from(event.dataTransfer.files)].slice(0, 4));
              }}
            >
              <GlowingBorder active={pending || dragging} radius={isMultiLine ? 18 : 24} />

              {matchedSuggestions.length > 0 && (
                <div className="pg-chat__suggestions" role="listbox" aria-label="Prompt suggestions">
                  {webSearch && (
                    <button type="button" className="pg-chat__suggestion is-search" onClick={() => void handleBuiltInSend()}>
                      <Globe size={13} aria-hidden="true" />
                      <span>Search the web for “{draft.trim()}”</span>
                    </button>
                  )}
                  {matchedSuggestions.map(item => (
                    <button
                      key={item}
                      type="button"
                      className="pg-chat__suggestion"
                      onClick={() => {
                        setDraft(item);
                        textareaRef.current?.focus();
                      }}
                    >
                      <span>{item}</span>
                    </button>
                  ))}
                </div>
              )}

              {files.length > 0 && (
                <div className="pg-chat__attached">
                  {files.map((file, idx) => (
                    <span key={`${file.name}-${idx}`} className="pg-chat__filechip">
                      <FileText size={12} strokeWidth={1.6} aria-hidden="true" />
                      <span>{file.name}</span>
                      <button
                        type="button"
                        aria-label={`Remove ${file.name}`}
                        onClick={() => setFiles(curr => curr.filter((_, i) => i !== idx))}
                      >
                        <X size={11} />
                      </button>
                    </span>
                  ))}
                </div>
              )}

              <div className="pg-chat__composer-row">
                <input
                  ref={uploadRef}
                  type="file"
                  multiple
                  accept={accept}
                  hidden
                  onChange={event => {
                    if (event.target.files?.length) {
                      setFiles(curr => [...curr, ...Array.from(event.target.files!)].slice(0, 4));
                    }
                    event.target.value = '';
                  }}
                />
                <button
                  type="button"
                  className="pg-chat__tool"
                  aria-label="Add files"
                  disabled={pending}
                  onClick={() => uploadRef.current?.click()}
                >
                  <Plus size={16} strokeWidth={1.7} />
                </button>

                <textarea
                  ref={textareaRef}
                  className="pg-chat__textarea"
                  rows={1}
                  value={draft}
                  placeholder={placeholder}
                  aria-label="Message"
                  readOnly={pending}
                  onChange={event => setDraft(event.target.value)}
                  onKeyDown={onComposerKeyDown}
                />

                <div className="pg-chat__composer-right">
                  {models.length > 0 && (
                    <div className="pg-chat__modelwrap" ref={modelMenuRef}>
                      <button
                        type="button"
                        className="pg-chat__modelbtn"
                        aria-haspopup="menu"
                        aria-expanded={modelMenuOpen}
                        aria-label={activeModel ? `Model: ${activeModel.name}` : 'Select model'}
                        onClick={() => setModelMenuOpen(v => !v)}
                      >
                        {activeModel?.logo ? (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img src={activeModel.logo} alt="" width={15} height={15} className="pg-chat__logo" />
                        ) : activeModel?.icon ? (
                          activeModel.icon
                        ) : (
                          <Sparkles size={14} strokeWidth={1.6} aria-hidden="true" />
                        )}
                        <span>{activeModel?.name ?? 'Model'}</span>
                        <ChevronDown size={13} strokeWidth={1.6} className={modelMenuOpen ? 'is-open' : undefined} aria-hidden="true" />
                      </button>
                      {modelMenuOpen && (
                        <div className="pg-chat__modelmenu" role="menu" aria-label="Models">
                          {models.map(item => (
                            <button
                              key={item.id}
                              type="button"
                              role="menuitemradio"
                              aria-checked={item.id === activeModelId}
                              className="pg-chat__modelitem"
                              onClick={() => {
                                if (controlledModel === undefined) setInternalModel(item.id);
                                onModelChange?.(item.id, item.provider);
                                setModelMenuOpen(false);
                              }}
                            >
                              {item.logo ? (
                                // eslint-disable-next-line @next/next/no-img-element
                                <img src={item.logo} alt="" width={15} height={15} className="pg-chat__logo" />
                              ) : item.icon ? (
                                item.icon
                              ) : (
                                <Sparkles size={13} strokeWidth={1.6} aria-hidden="true" />
                              )}
                              <span>{item.name}</span>
                              {item.id === activeModelId && <Check size={13} strokeWidth={2} aria-hidden="true" />}
                            </button>
                          ))}
                        </div>
                      )}
                    </div>
                  )}

                  {canDictate && (
                    <button
                      type="button"
                      className={`pg-chat__tool${listening ? ' is-recording' : ''}`}
                      aria-label={listening ? 'Stop dictation' : 'Dictate'}
                      aria-pressed={listening}
                      disabled={pending}
                      onClick={() => {
                        if (listening) {
                          recognitionRef.current?.abort();
                          setListening(false);
                        } else {
                          try { recognitionRef.current?.start(); } catch {}
                        }
                      }}
                    >
                      {listening ? <MicOff size={15} strokeWidth={1.7} /> : <Mic size={15} strokeWidth={1.7} />}
                    </button>
                  )}

                  {pending ? (
                    <button
                      type="button"
                      className="pg-chat__send is-stop"
                      aria-label="Stop reply"
                      onClick={handleStop}
                    >
                      <Square size={10} strokeWidth={0} fill="currentColor" aria-hidden="true" />
                    </button>
                  ) : (
                    <button
                      type="button"
                      className={`pg-chat__send${draft.trim() || files.length ? ' is-ready' : ''}`}
                      aria-label="Send message"
                      disabled={!draft.trim() && !files.length}
                      onClick={() => void handleBuiltInSend()}
                    >
                      <ArrowUp size={15} strokeWidth={2} aria-hidden="true" />
                    </button>
                  )}
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
