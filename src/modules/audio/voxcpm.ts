import { z } from 'zod';

const event = z.object({ type: z.string(), audio: z.string().optional() });
export const parse_voxcpm = (body: string) => {
  const parts: Buffer[] = [];
  let done = false, total = 0;
  for (const block of body.split(/\r?\n\r?\n/)) {
    const data = block.split(/\r?\n/).filter(line => line.startsWith('data:')).map(line => line.slice(5).trim()).join('\n');
    if (!data) continue;
    const item = event.parse(JSON.parse(data));
    if (item.type === 'error') throw new Error('speech failed');
    if (item.type === 'speech.audio.done') done = true;
    if (item.type !== 'speech.audio.delta') continue;
    if (!item.audio || !/^[A-Za-z0-9+/]*={0,2}$/.test(item.audio)) throw new Error('invalid audio');
    const bytes = Buffer.from(item.audio, 'base64');
    if (!bytes.length || bytes.toString('base64').replace(/=+$/, '') !== item.audio.replace(/=+$/, '')) throw new Error('invalid audio');
    total += bytes.length; if (total > 8 * 1024 * 1024) throw new Error('audio too large');
    parts.push(bytes);
  }
  const wav = Buffer.concat(parts);
  if (!done || wav.length < 12 || wav.toString('ascii', 0, 4) !== 'RIFF' || wav.toString('ascii', 8, 12) !== 'WAVE') throw new Error('invalid audio');
  let offset = 12;
  while (offset + 8 <= wav.length && wav.toString('ascii', offset, offset + 4) !== 'data') {
    const size = wav.readUInt32LE(offset + 4); offset += 8 + size + (size & 1);
  }
  if (offset + 8 > wav.length) throw new Error('invalid audio');
  wav.writeUInt32LE(wav.length - 8, 4);
  wav.writeUInt32LE(wav.length - offset - 8, offset + 4);
  return wav;
};

export const voxcpm = async (text: string, key: string, request: typeof fetch = fetch) => {
  const base = new URL(process.env.VOXCPM_BASE_URL || 'https://api.modelbest.cn/v1');
  if (base.protocol !== 'https:' || base.username || base.password || base.search || base.hash) throw new Error('invalid speech url');
  base.pathname = `${base.pathname.replace(/\/+$/, '')}/audio/speech`;
  const response = await request(base.toString(), { method: 'POST', headers: { authorization: `Bearer ${key}`, 'content-type': 'application/json', accept: 'text/event-stream' }, body: JSON.stringify({ model: process.env.VOXCPM_MODEL || 'VoxCPM2', input: text, voice: 'default', response_format: 'wav', stream: true }), redirect: 'error', signal: AbortSignal.timeout(120000) });
  if (!response.ok) { await response.body?.cancel().catch(() => {}); throw new Error('speech failed'); }
  if (!response.body) throw new Error('speech failed');
  const reader = response.body.getReader(), chunks: Uint8Array[] = [];
  let size = 0;
  try {
    for (;;) {
      const part = await reader.read(); if (part.done) break;
      size += part.value.length; if (size > 12 * 1024 * 1024) throw new Error('audio too large');
      chunks.push(part.value);
    }
  } finally { await reader.cancel().catch(() => {}); }
  return parse_voxcpm(Buffer.concat(chunks).toString('utf8'));
};
