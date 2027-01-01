import type { CitationItem } from '../../_components/workspace-api.ts';
import type { ChatFormatArtifactKind } from '../../../../modules/workspace/contracts.ts';

export type ChatArtifactReference = {
  kind: ChatFormatArtifactKind;
  id?: string;
  ephemeralChatId?: string;
};

export type ChatMessage = {
  seq?: number;
  role: 'user' | 'assistant';
  content: string;
  citations?: CitationItem[];
  artifact?: ChatArtifactReference;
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
};

export type ChatTurn = {
  messages: ChatMessage[];
  partial: string;
  phase: string;
  error: string;
  received: boolean;
  pending: boolean;
};

export const chatIdPattern = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;

export function chatArtifactRef(value: unknown): ChatArtifactReference | undefined {
  if (!value || typeof value !== 'object' || !('kind' in value)) return;
  if (value.kind !== 'chart' && value.kind !== 'table' && value.kind !== 'diagram') return;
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
      const phase = item.value === 'researching' ? 'Searching the web…' : item.value === 'upload_start'
        ? 'Reading your files…' : item.value === 'generating' || item.value === 'upload_done' ? 'Generating answer…' : '';
      return phase && !state.partial && !state.received ? { ...state, phase } : state;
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
      const messages: ChatMessage[] = duplicate
        ? state.messages
        : [...state.messages, {
          role: 'assistant', content: item.answer, ...(seq === undefined ? {} : { seq }),
          ...(Array.isArray(item.citations) ? { citations: item.citations } : {}), ...(artifact ? { artifact } : {}),
        }];
      return { ...state, messages, partial: '', phase: '', received: true };
    }
    case 'error':
      return { ...state, error: chatError(item), partial: '', phase: '', pending: false };
    case 'done':
      return { ...state, phase: '', pending: false };
    default:
      return state;
  }
}
