import { setTimeout as delay } from 'node:timers/promises';
import WebSocket from 'ws';
import { transcode } from '../../modules/audio/ffmpeg.ts';

type segment = { spk: 'A' | 'B'; md: string };
type env = Record<string, string | undefined>;
class busy_error extends Error {}

const number = (env: env, name: string, fallback?: number) => {
  const raw = env[name];
  if (raw === undefined || raw === '') return fallback;
  if (!/^-?\d+(?:\.\d+)?$/.test(raw) || !Number.isFinite(Number(raw))) throw new Error(`invalid ${name}`);
  return Number(raw);
};

export const spoken_text = (text: string) => text.split(/(<break\b[^>]*>)/i).map((part, index) => index % 2 ? part : part
  .replace(/```[\s\S]*?```/g, ' ')
  .replace(/`([^`]*)`/g, '$1')
  .replace(/!?\[([^\]\[]*)\]\([^)]*\)/g, '$1')
  .replace(/^\s{0,3}(#{1,6}|>|[-*+]|\d+\.)\s+/gm, '')
  .replace(/(^|[^*])\*([^*\n]+)\*(?!\*)/g, '$1$2')
  .replace(/__([^_\n]+)__/g, '**$1**')
  .replace(/["\u201C\u201D\u00AB\u00BB]/g, '')
  .replace(/\s*;\s*/g, ', ')
  .replace(/(?<!\d)\s*:\s*|\s*:\s*(?!\d)/g, ', ')
).join('').replace(/\s+/g, ' ').trim();

const words = (text: string) => text.split(/\s+/).filter(word => /[\p{L}\p{N}]/u.test(word)).length;
const counts = (text: string) => {
  const listener = [...text.matchAll(/\[\[([^\]]*)\]\]/g)].reduce((sum, item) => sum + words(item[1]), 0);
  return { own: words(text.replace(/\[\[([^\]]*)\]\]/g, ' ').replace(/<[^>]*>|\[[^\]]*\]/g, ' ')), listener };
};
const connect = (url: string, key: string) => new WebSocket(url, { headers: { 'x-api-key': key }, maxPayload: 8 * 1024 * 1024, handshakeTimeout: 30000 });

export type gradium_word = { text: string; start: number; end: number; speaker: number };
export const gradium_pcm = async (segments: segment[], progress?: (index: number) => void, env: env = process.env, socket_factory = connect, onWords?: (words: gradium_word[]) => void) => {
  const key = env.GRADIUM_API_KEY?.trim(), host = (env.GRADIUM_HOST || 'api.gradium.ai').trim();
  const voices = [env.GRADIUM_VOICE_A?.trim(), env.GRADIUM_VOICE_B?.trim()];
  if (!key || voices.some(voice => !voice)) throw new Error('missing gradium credentials or voices');
  if (!/^[a-z0-9.-]+(?::[0-9]{1,5})?$/i.test(host)) throw new Error('invalid gradium host');
  if (!segments.length || segments.some(segment => !['A', 'B'].includes(segment.spk))) throw new Error('invalid speech segments');
  const turns = segments.map((segment, index) => ({ speaker: segment.spk === 'A' ? 0 : 1, text: spoken_text(segment.md), index })).filter(turn => turn.text);
  if (!turns.length) throw new Error('invalid speech text');
  const padding = number(env, 'GRADIUM_PADDING_BONUS', -0.75), gap = number(env, 'GRADIUM_TURN_GAP');
  const timeout = number(env, 'GRADIUM_TIMEOUT_MS', 600000), retries = number(env, 'GRADIUM_RETRIES', 5), retry_delay = number(env, 'GRADIUM_RETRY_DELAY_MS', 5000);
  const rewrite = env.GRADIUM_REWRITE_RULES || undefined;
  if (padding === undefined || padding < -2 || padding > 5 || (gap !== undefined && (!Number.isInteger(gap) || gap < 0 || gap > 250)) || (rewrite && !['en', 'fr', 'fr-be', 'fr-ch', 'de', 'es', 'pt', 'none'].includes(rewrite))) throw new Error('invalid gradium settings');
  if (timeout === undefined || !Number.isInteger(timeout) || timeout < 1 || timeout > 2147483647 || retries === undefined || !Number.isInteger(retries) || retries < 0 || retries > 20 || retry_delay === undefined || retry_delay < 0 || retry_delay > 2147483647) throw new Error('invalid gradium timing');
  const signal = AbortSignal.timeout(timeout), before: number[][] = [], expected = [0, 0];
  for (const turn of turns) {
    before.push([...expected]);
    const count = counts(turn.text);
    for (let speaker = 0; speaker < 2; speaker++) expected[speaker] += speaker === turn.speaker ? count.own : count.listener;
  }
  let reported = -1;
  const report = (index: number) => { if (index > reported) { reported = index; progress?.(index); } };
  const session = () => new Promise<Buffer>((resolve, reject) => {
    signal.throwIfAborted();
    const socket = socket_factory(`wss://${host}/api/speech/tts`, key), chunks: Buffer[] = [], heard = [0, 0], timeline: gradium_word[] = [];
    let size = 0, done = false, sent = false, current = 0;
    const finish = (err?: Error) => {
      if (done) return;
      done = true; signal.removeEventListener('abort', abort); socket.terminate();
      if (err) reject(err);
      else if (!size || size % 2) reject(new Error('invalid audio'));
      else {
        if (timeline.length) onWords?.(timeline);
        resolve(Buffer.concat(chunks));
      }
    };
    const abort = () => finish(new Error('speech timed out'));
    signal.addEventListener('abort', abort, { once: true });
    if (signal.aborted) abort();
    socket.on('open', () => {
      if (done) return;
      try { socket.send(JSON.stringify({ type: 'setup', model_name: 'full-duplex-tts', voice_id: voices[0], additional_voice_ids: [voices[1]], output_format: 'pcm', json_config: { padding_bonus: padding, ...(gap !== undefined && { turn_gap: gap }), ...(rewrite && { rewrite_rules: rewrite }) } })); }
      catch { finish(new Error('speech failed')); }
    });
    socket.on('error', () => finish(new Error('speech failed')));
    socket.on('close', () => finish(new Error('speech closed early')));
    socket.on('message', raw => {
      if (done) return;
      try {
        const data: unknown = JSON.parse(raw.toString());
        if (!data || typeof data !== 'object' || !('type' in data)) throw new Error('invalid speech message');
        if (data.type === 'ready' && !sent) {
          sent = true;
          for (const turn of turns) socket.send(JSON.stringify({ type: 'text', text: turn.text, speaker_id: turn.speaker }));
          socket.send(JSON.stringify({ type: 'end_of_stream' }));
        } else if (data.type === 'audio') {
          if (!sent || !('audio' in data) || typeof data.audio !== 'string' || !/^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/.test(data.audio)) throw new Error('invalid audio');
          const chunk = Buffer.from(data.audio, 'base64');
          size += chunk.length;
          if (size > 32 * 1024 * 1024) throw new Error('audio too large');
          chunks.push(chunk);
        } else if (data.type === 'text' && sent && 'text' in data && typeof data.text === 'string') {
          const speaker = 'stream_id' in data ? Number(data.stream_id ?? 0) : 0;
          const start = 'start_s' in data && typeof data.start_s === 'number' && Number.isFinite(data.start_s) ? data.start_s : undefined;
          const end = 'stop_s' in data && typeof data.stop_s === 'number' && Number.isFinite(data.stop_s) ? data.stop_s : undefined;
          if (Number.isInteger(speaker) && speaker >= 0 && speaker < 2) heard[speaker] += words(data.text);
          if (Number.isInteger(speaker) && speaker >= 0 && speaker < 2 && start !== undefined && end !== undefined && end > start && data.text.trim()) timeline.push({ text: data.text.trim(), start, end, speaker });
          while (current < turns.length - 1 && heard[turns[current + 1].speaker] > before[current + 1][turns[current + 1].speaker]) current++;
          report(turns[current].index);
        } else if (data.type === 'end_of_stream' && sent) finish();
        else if (data.type === 'error') return finish('message' in data && typeof data.message === 'string' && /no worker|concurrency limit/i.test(data.message) ? new busy_error('speech provider busy') : new Error('speech failed'));
      } catch { finish(new Error('speech failed')); }
    });
  });
  for (let attempt = 0; ; attempt++) {
    try {
      const pcm = await session();
      report(segments.length - 1);
      return pcm;
    } catch (err) {
      if (!(err instanceof busy_error) || attempt >= retries) throw err;
      await delay(Math.min(retry_delay * (attempt + 1), 2147483647), undefined, { signal });
    }
  }
};

export const gradium_audio = async (segments: segment[], progress?: (index: number) => void, onWords?: (words: gradium_word[]) => void) => {
  const pcm = await gradium_pcm(segments, progress, process.env, connect, onWords);
  return transcode(pcm, ['-f', 's16le', '-ar', '48000', '-ac', '1', '-i', 'pipe:0', '-f', 'mp3', 'pipe:1'], 16 * 1024 * 1024);
};
