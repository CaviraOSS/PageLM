import { spawnSync } from 'node:child_process';
import { chmodSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';

export type env = Record<string, string | undefined>;

export type local_runtime_config = {
  ollama_url: string;
  lmstudio_url: string;
  stt_url: string;
  stt_model: string;
  ocr_engine: 'auto' | 'vision' | 'tesseract';
  updated_at: number;
};

export type local_endpoint_status = {
  configured: boolean;
  url: string;
  reachable: boolean;
  latency_ms: number | null;
  models: string[];
  error: string | null;
};

const runtime_path = (env: env) => env.PAGELM_LOCAL_RUNTIME_PATH ? resolve(env.PAGELM_LOCAL_RUNTIME_PATH) : join(process.cwd(), 'storage', 'local-runtime.json');

const default_config = (): local_runtime_config => ({
  ollama_url: '',
  lmstudio_url: '',
  stt_url: '',
  stt_model: '',
  ocr_engine: 'auto',
  updated_at: 0
});

const clean_url = (value: unknown): string | null => {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  if (!trimmed) return '';
  if (trimmed.length > 2048 || /[\u0000-\u001f\u007f]/.test(trimmed)) return null;
  try {
    const url = new URL(trimmed);
    if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password) return null;
    return url.toString().replace(/\/$/, '');
  } catch {
    return null;
  }
};

export const read_local_runtime_config = (env: env = process.env): local_runtime_config => {
  const base = default_config();
  try {
    const raw = JSON.parse(readFileSync(runtime_path(env), 'utf8')) as Record<string, unknown>;
    const ollama = clean_url(raw.ollama_url);
    const lmstudio = clean_url(raw.lmstudio_url);
    const stt = clean_url(raw.stt_url);
    if (ollama) base.ollama_url = ollama;
    if (lmstudio) base.lmstudio_url = lmstudio;
    if (stt) base.stt_url = stt;
    if (typeof raw.stt_model === 'string' && raw.stt_model.length <= 200) base.stt_model = raw.stt_model.trim();
    if (raw.ocr_engine === 'auto' || raw.ocr_engine === 'vision' || raw.ocr_engine === 'tesseract') base.ocr_engine = raw.ocr_engine;
    base.updated_at = Number.isFinite(Number(raw.updated_at)) ? Number(raw.updated_at) : 0;
  } catch { /* defaults */ }
  return base;
};

export const save_local_runtime_config = (input: Record<string, unknown>, env: env = process.env): local_runtime_config => {
  const current = read_local_runtime_config(env);
  const next: local_runtime_config = { ...current, updated_at: Date.now() };
  for (const field of ['ollama_url', 'lmstudio_url', 'stt_url'] as const) {
    if (input[field] === undefined) continue;
    const parsed = clean_url(input[field]);
    if (parsed === null) throw new Error(`invalid ${field}`);
    next[field] = parsed;
  }
  if (input.stt_model !== undefined) {
    if (typeof input.stt_model !== 'string' || input.stt_model.length > 200 || /[\u0000-\u001f\u007f]/.test(input.stt_model)) throw new Error('invalid stt_model');
    next.stt_model = input.stt_model.trim();
  }
  if (input.ocr_engine !== undefined) {
    if (!['auto', 'vision', 'tesseract'].includes(String(input.ocr_engine))) throw new Error('invalid ocr_engine');
    next.ocr_engine = input.ocr_engine as local_runtime_config['ocr_engine'];
  }
  const file = runtime_path(env);
  mkdirSync(dirname(file), { recursive: true, mode: 0o700 });
  const temp = `${file}.${process.pid}.tmp`;
  writeFileSync(temp, JSON.stringify(next, null, 2), { encoding: 'utf8', mode: 0o600 });
  try { chmodSync(temp, 0o600); } catch {}
  renameSync(temp, file);
  return next;
};

const VISION_MODEL = /(llava|bakllava|moondream|vision|minicpm-v|internvl|qwen[23]?.?5?-?vl|gemma3|pixtral|smolvlm)/i;

const probe_ollama = async (url: string): Promise<local_endpoint_status> => {
  const started = Date.now();
  try {
    const response = await fetch(`${url}/api/tags`, { signal: AbortSignal.timeout(1800), redirect: 'error' });
    if (!response.ok) return { configured: true, url, reachable: false, latency_ms: Date.now() - started, models: [], error: `HTTP ${response.status}` };
    const data = await response.json() as { models?: Array<{ name?: string; model?: string }> };
    const models = (data.models || []).map(item => String(item.name || item.model || '')).filter(Boolean).slice(0, 200);
    return { configured: true, url, reachable: true, latency_ms: Date.now() - started, models, error: null };
  } catch (err) {
    return { configured: true, url, reachable: false, latency_ms: Date.now() - started, models: [], error: err instanceof Error && err.name === 'TimeoutError' ? 'timeout' : 'unreachable' };
  }
};

const probe_lmstudio = async (url: string): Promise<local_endpoint_status> => {
  const started = Date.now();
  try {
    const response = await fetch(`${url}/v1/models`, { signal: AbortSignal.timeout(1800), redirect: 'error' });
    if (!response.ok) return { configured: true, url, reachable: false, latency_ms: Date.now() - started, models: [], error: `HTTP ${response.status}` };
    const data = await response.json() as { data?: Array<{ id?: string }> };
    const models = (data.data || []).map(item => String(item.id || '')).filter(Boolean).slice(0, 200);
    return { configured: true, url, reachable: true, latency_ms: Date.now() - started, models, error: null };
  } catch {
    return { configured: true, url, reachable: false, latency_ms: Date.now() - started, models: [], error: 'unreachable' };
  }
};

const probe_stt = async (url: string): Promise<local_endpoint_status> => {
  if (!url) return { configured: false, url: '', reachable: false, latency_ms: null, models: [], error: null };
  const started = Date.now();
  for (const candidate of [`${url}/health`, url]) {
    try {
      const response = await fetch(candidate, { signal: AbortSignal.timeout(1800), redirect: 'error' });
      return { configured: true, url, reachable: true, latency_ms: Date.now() - started, models: [], error: response.ok ? null : `HTTP ${response.status}` };
    } catch { /* try next */ }
  }
  return { configured: true, url, reachable: false, latency_ms: Date.now() - started, models: [], error: 'unreachable' };
};

const detect_binary = (name: string): { available: boolean; version: string | null } => {
  try {
    const result = spawnSync(name, ['--version'], { timeout: 1200, encoding: 'utf8' });
    if (result.error) return { available: false, version: null };
    const output = `${result.stdout || ''} ${result.stderr || ''}`.trim().split('\n')[0]?.slice(0, 120) || '';
    return { available: result.status === 0, version: output || null };
  } catch {
    return { available: false, version: null };
  }
};

const detect_which = (name: string): string | null => {
  try {
    const result = spawnSync('which', [name], { timeout: 1200, encoding: 'utf8' });
    if (result.error || result.status !== 0) return null;
    const path = String(result.stdout || '').trim().split('\n')[0];
    return path || null;
  } catch {
    return null;
  }
};

export const local_runtime_status = async (env: env = process.env) => {
  const config = read_local_runtime_config(env);
  const ollamaUrl = config.ollama_url || clean_url(env.OLLAMA_BASE_URL) || 'http://127.0.0.1:11434';
  const lmstudioUrl = config.lmstudio_url || clean_url(env.LMSTUDIO_BASE_URL) || clean_url(env.LM_STUDIO_URL) || 'http://127.0.0.1:1234';
  const sttUrl = config.stt_url || clean_url(env.PAGELM_LOCAL_STT_URL) || clean_url(env.LOCAL_STT_URL) || clean_url(env.WHISPER_URL) || clean_url(env.FASTER_WHISPER_URL) || '';
  const [ollama, lmstudio, stt] = await Promise.all([probe_ollama(ollamaUrl), probe_lmstudio(lmstudioUrl), probe_stt(sttUrl)]);
  const tesseract = detect_binary('tesseract');
  const whisperBinaries = ['whisper', 'whisper-ctranslate2', 'faster-whisper', 'whisper-cli', 'whisper-cpp']
    .map(name => ({ name, path: detect_which(name) }))
    .filter((item): item is { name: string; path: string } => !!item.path);
  const visionModels = ollama.models.filter(model => VISION_MODEL.test(model));
  const lmstudioVision = lmstudio.models.filter(model => VISION_MODEL.test(model));
  const visionOcr = (ollama.reachable && visionModels.length > 0) || (lmstudio.reachable && lmstudioVision.length > 0);
  const localStt = stt.reachable || whisperBinaries.length > 0;
  const recommendedOcr = config.ocr_engine === 'vision' && visionOcr ? 'vision' : config.ocr_engine === 'tesseract' && tesseract.available ? 'tesseract' : visionOcr ? 'vision' : tesseract.available ? 'tesseract' : 'none';
  const recommendedStt = stt.reachable ? 'endpoint' : whisperBinaries.some(binary => binary.name.startsWith('faster-whisper')) ? 'faster-whisper' : whisperBinaries.length ? 'whisper' : 'none';
  const notes: string[] = [];
  if (!ollama.reachable) notes.push('Ollama is not reachable on the configured endpoint.');
  if (!visionOcr) notes.push('No local vision model detected; pull a vision model (for example llava or qwen2.5-vl) or enable tesseract.');
  if (!localStt) notes.push('No local speech-to-text runtime detected; configure a Whisper/faster-whisper endpoint or install a whisper CLI.');
  if (!tesseract.available) notes.push('tesseract binary not found on PATH.');
  return {
    checked_at: Date.now(),
    config,
    endpoints: {
      ollama: { ...ollama, vision_models: visionModels.slice(0, 30) },
      lmstudio: { ...lmstudio, vision_models: lmstudioVision.slice(0, 30) },
      stt
    },
    tesseract,
    whisper_binaries: whisperBinaries,
    capabilities: {
      local_llm: ollama.reachable || lmstudio.reachable,
      local_vision_ocr: visionOcr,
      local_tesseract_ocr: tesseract.available,
      local_stt: localStt,
      local_embeddings: ollama.reachable || lmstudio.reachable
    },
    recommended: {
      ocr: recommendedOcr,
      stt: recommendedStt,
      vision_models: [...visionModels, ...lmstudioVision].slice(0, 20)
    },
    notes
  };
};
