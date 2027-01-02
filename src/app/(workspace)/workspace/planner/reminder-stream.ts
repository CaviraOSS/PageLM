type PlannerSocket = Pick<WebSocket, 'onopen' | 'onmessage' | 'onerror' | 'onclose' | 'close'>;

type StreamOptions = {
  href: string;
  lifecycle: EventTarget;
  open: (url: URL) => PlannerSocket;
  schedule: (callback: () => void, ms: number) => () => void;
  status: (connected: boolean) => void;
  refresh: () => void;
  notice: (message: string) => void;
};

const refreshEvents = new Set(['task.created', 'task.updated', 'task.deleted', 'task.files.added', 'task.file.removed', 'plan.update', 'weekly.update', 'slot.update', 'session.ended']);
const validCursor = (value: unknown): value is number => typeof value === 'number' && Number.isSafeInteger(value) && value >= 0;

export function subscribePlannerReminders({ href, lifecycle, open, schedule, status, refresh, notice }: StreamOptions) {
  let socket: PlannerSocket | null = null;
  let cancelRetry: (() => void) | null = null;
  let cursor: number | null = null;
  let paused = false, attempt = 0;

  const retry = () => {
    if (paused || cancelRetry) return;
    cancelRetry = schedule(() => { cancelRetry = null; connect(); }, Math.min(30000, 1000 * 2 ** Math.min(attempt++, 5)));
  };

  function connect() {
    if (paused || socket || cancelRetry) return;
    try {
      const url = new URL('/ws/planner', href);
      url.protocol = url.protocol === 'https:' ? 'wss:' : 'ws:';
      if (cursor !== null) url.searchParams.set('after', String(cursor));
      const current = open(url);
      socket = current;
      current.onopen = () => {
        if (socket !== current) return;
        attempt = 0;
        status(true);
      };
      current.onmessage = event => {
        if (socket !== current || typeof event.data !== 'string') return;
        let value;
        try { value = JSON.parse(event.data); } catch { return; }
        if (!value || typeof value.type !== 'string') return;
        if (value.type === 'ready' && validCursor(value.cursor)) {
          cursor = value.cursor;
          refresh();
          return;
        }
        const seq = value.seq;
        if (validCursor(seq) && cursor !== null && seq <= cursor) return;
        if (refreshEvents.has(value.type)) refresh();
        const message = value.type === 'reminder' || value.type === 'break.reminder' ? value.text
          : value.type === 'daily.digest' || value.type === 'evening.review' ? value.message : '';
        if (typeof message === 'string' && message.trim()) notice(message);
        if (validCursor(seq)) cursor = seq;
      };
      current.onerror = () => current.close();
      current.onclose = () => {
        if (socket !== current) return;
        socket = null;
        status(false);
        retry();
      };
    } catch {
      status(false);
      retry();
    }
  }

  const pause = () => {
    paused = true;
    cancelRetry?.();
    cancelRetry = null;
    const previous = socket;
    socket = null;
    if (previous) {
      previous.onopen = previous.onclose = previous.onerror = previous.onmessage = null;
      previous.close();
    }
  };
  const pagehide = () => { pause(); status(false); };
  const pageshow = () => { paused = false; connect(); };
  lifecycle.addEventListener('pagehide', pagehide);
  lifecycle.addEventListener('pageshow', pageshow);
  connect();
  return () => {
    lifecycle.removeEventListener('pagehide', pagehide);
    lifecycle.removeEventListener('pageshow', pageshow);
    pause();
  };
}
