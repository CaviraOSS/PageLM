export const read_json = async (response: Response, limit = 256000): Promise<unknown> => {
  if (!response.ok || !response.body) { await response.body?.cancel().catch(() => {}); throw new Error('model request failed'); }
  const reader = response.body.getReader(), chunks: Uint8Array[] = [];
  let size = 0;
  try {
    for (;;) {
      const part = await reader.read();
      if (part.done) break;
      size += part.value.length;
      if (size > limit) throw new Error('model response too large');
      chunks.push(part.value);
    }
  } finally { await reader.cancel().catch(() => {}); }
  return JSON.parse(Buffer.concat(chunks).toString('utf8'));
};
