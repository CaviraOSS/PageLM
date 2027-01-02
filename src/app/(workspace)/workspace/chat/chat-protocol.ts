import type { CitationItem } from '../../_components/workspace-api.ts';
import type { ChatFormatArtifactKind } from '../../../../modules/workspace/contracts.ts';
import type { ClaimVerificationReport } from '../../../../modules/ai/claim-verifier.ts';
import type { DeepResearchTrace } from '../../../../modules/ai/deep-research.ts';
import type { ChainedToolResult } from '../../../../modules/ai/tool-chaining.ts';

export type ChatExtendedArtifactKind = ChatFormatArtifactKind | 'widget';

export type ChatArtifactReference = {
  kind: ChatExtendedArtifactKind;
  id?: string;
  ephemeralChatId?: string;
};

export type ChatTutorBadge = {
  id: string;
  name: string;
  subject: string;
  monogram: string;
};

export type ChatComparisonCandidateView = {
  candidateId: string;
  provider: string;
  providerLabel: string;
  model: string;
  content: string;
  citations: CitationItem[];
  verification?: ClaimVerificationReport;
  durationMs: number;
  error?: string;
};

export type ChatModelComparisonView = {
  selectedCandidateId: string;
  candidates: ChatComparisonCandidateView[];
};

export type LiveResearchStep = {
  step: string;
  label: string;
  detail: string;
  subQuestions?: Array<{ id: string; question: string; status?: string }>;
};

export type ChatMessage = {
  seq?: number;
  role: 'user' | 'assistant';
  content: string;
  citations?: CitationItem[];
  artifact?: ChatArtifactReference;
  verification?: ClaimVerificationReport;
  researchTrace?: DeepResearchTrace;
  comparison?: ChatModelComparisonView;
  tutor?: ChatTutorBadge;
  toolChain?: ChainedToolResult;
};

export type ChatEvent = {
  type?: string;
  seq?: number;
  text?: string;
  value?: string;
  answer?: string;
  error?: string;
  code?: string;
  reset?: boolean;
  citations?: CitationItem[];
  artifact?: unknown;
  verification?: ClaimVerificationReport;
  researchTrace?: DeepResearchTrace;
  comparison?: ChatModelComparisonView;
  tutor?: ChatTutorBadge;
  toolChain?: ChainedToolResult;
  step?: string;
  label?: string;
  detail?: string;
  subQuestions?: Array<{ id: string; question: string; status?: string }>;
};

export type ChatTurn = {
  messages: ChatMessage[];
  partial: string;
  phase: string;
  error: string;
  received: boolean;
  pending: boolean;
  liveResearchSteps?: LiveResearchStep[];
};

export const chatIdPattern = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;

export function chatArtifactRef(value: unknown): ChatArtifactReference | undefined {
  if (!value || typeof value !== 'object' || !('kind' in value)) return;
  if (value.kind !== 'chart' && value.kind !== 'table' && value.kind !== 'diagram' && value.kind !== 'widget') return;
  const id = 'id' in value && typeof value.id === 'string' && chatIdPattern.test(value.id) ? value.id : undefined;
  const ephemeralChatId = 'ephemeralChatId' in value && typeof value.ephemeralChatId === 'string' && chatIdPattern.test(value.ephemeralChatId)
    ? value.ephemeralChatId
    : undefined;
  return {
    kind: value.kind,
    ...(id ? { id } : {}),
    ...(ephemeralChatId ? { ephemeralChatId } : {}),
  };
}

export function chatSocketUrl(stream: string, id: string, origin: string) {
  const url = new URL(stream, origin);
  if (url.origin !== origin || url.username || url.password || url.pathname !== '/ws/chat'
    || url.searchParams.get('chatId') !== id || !chatIdPattern.test(url.searchParams.get('jobId') ?? '')) {
    throw new Error('Invalid answer stream.');
  }
  url.protocol = url.protocol === 'https:' ? 'wss:' : 'ws:';
  return url;
}

function chatError({ error, code }: ChatEvent) {
  if (error === 'embedding storage full') return 'Document search storage is full. Remove an attachment and try again.';
  if (error === 'memory storage full') return 'LongMemory is full. Clear memory or turn it off to continue.';
  switch (code) {
    case 'auth': return 'The model provider rejected the API key. Check your key in AI models.';
    case 'rate_limit': return 'The model provider is rate limiting requests. Wait a moment and try again.';
    case 'not_found': return 'The selected model or endpoint was not found. Check your model settings.';
    case 'unavailable': return 'The model provider is temporarily unavailable. Try again shortly.';
    case 'invalid': return 'The model returned an incomplete lesson. Try asking again or switch models.';
    default: return 'Could not generate an answer. Check your model settings and try again.';
  }
}

export function applyChatEvent(state: ChatTurn, item: ChatEvent): ChatTurn {
  switch (item.type) {
    case 'phase': {
      const knownPhase = item.value === 'researching'
        ? 'Searching the web…'
        : item.value === 'upload_start'
          ? 'Reading your files…'
          : item.value === 'generating' || item.value === 'upload_done'
            ? 'Generating answer…'
            : typeof item.value === 'string' && item.value.length <= 120
              ? item.value
              : '';
      return knownPhase && !state.partial && !state.received ? { ...state, phase: knownPhase } : state;
    }
    case 'research_step': {
      if (state.received || typeof item.step !== 'string' || typeof item.label !== 'string') return state;
      const existing = state.liveResearchSteps ?? [];
      const nextStep: LiveResearchStep = {
        step: item.step,
        label: item.label,
        detail: typeof item.detail === 'string' ? item.detail : '',
        ...(Array.isArray(item.subQuestions) ? { subQuestions: item.subQuestions } : {}),
      };
      const idx = existing.findIndex((s) => s.step === nextStep.step);
      const liveResearchSteps = idx >= 0
        ? existing.map((s, i) => (i === idx ? nextStep : s))
        : [...existing, nextStep];
      return { ...state, phase: item.label, liveResearchSteps };
    }
    case 'user': {
      if (!Number.isSafeInteger(item.seq) || typeof item.text !== 'string'
        || state.messages.some(message => message.seq === item.seq)) return state;
      const messages = state.messages.slice();
      const last = messages.at(-1);
      const message: ChatMessage = { role: 'user', content: item.text, seq: item.seq };
      if (last?.role === 'user' && last.seq === undefined && last.content === item.text) messages[messages.length - 1] = message;
      else messages.push(message);
      return { ...state, messages };
    }
    case 'token':
      if (state.received || state.error) return state;
      if (item.reset) return { ...state, partial: '', phase: 'Generating answer…' };
      return typeof item.text === 'string' ? { ...state, partial: state.partial + item.text } : state;
    case 'answer': {
      if (typeof item.answer !== 'string' || state.received) return state;
      const last = state.messages.at(-1);
      const seq = typeof item.seq === 'number' && Number.isSafeInteger(item.seq) ? item.seq : undefined;
      const artifact = chatArtifactRef(item.artifact);
      const duplicate = seq !== undefined ? state.messages.some(message => message.seq === seq)
        : last?.role === 'assistant' && last.content === item.answer;
      const nextMsg: ChatMessage = {
        role: 'assistant',
        content: item.answer,
        ...(seq === undefined ? {} : { seq }),
        ...(Array.isArray(item.citations) ? { citations: item.citations } : {}),
        ...(artifact ? { artifact } : {}),
        ...(item.verification ? { verification: item.verification } : {}),
        ...(item.researchTrace ? { researchTrace: item.researchTrace } : {}),
        ...(item.comparison ? { comparison: item.comparison } : {}),
        ...(item.tutor ? { tutor: item.tutor } : {}),
        ...(item.toolChain ? { toolChain: item.toolChain } : {}),
      };
      const messages: ChatMessage[] = duplicate ? state.messages : [...state.messages, nextMsg];
      const cleanedState = { ...state };
      if ('liveResearchSteps' in cleanedState) delete cleanedState.liveResearchSteps;
      return { ...cleanedState, messages, partial: '', phase: '', received: true };
    }
    case 'error': {
      const cleanedState = { ...state };
      if ('liveResearchSteps' in cleanedState) delete cleanedState.liveResearchSteps;
      return { ...cleanedState, error: chatError(item), partial: '', phase: '', pending: false };
    }
    case 'done': {
      const cleanedState = { ...state };
      if ('liveResearchSteps' in cleanedState) delete cleanedState.liveResearchSteps;
      return { ...cleanedState, phase: '', pending: false };
    }
    default:
      return state;
  }
}
