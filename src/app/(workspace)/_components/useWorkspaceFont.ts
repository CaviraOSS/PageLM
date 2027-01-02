'use client';

import { useCallback, useEffect, useRef, useState } from 'react';

const key = 'pagelm-opsans-font-v1';
const family = 'PageLM Imported';

export function useWorkspaceFont() {
  const [name, setName] = useState('');
  const [saved, setSaved] = useState(false);
  const current = useRef<FontFace | null>(null);
  const revision = useRef(0);
  const load = useCallback(async (name: string, source: string | ArrayBuffer, stored: boolean) => {
    const version = ++revision.current;
    const font = await new FontFace(family, source, { style: 'normal', weight: '400' }).load();
    if (version !== revision.current) return;
    if (current.current) document.fonts.delete(current.current);
    document.fonts.add(font);
    current.current = font;
    setName(name);
    setSaved(stored);
  }, []);
  useEffect(() => {
    try {
      const value = JSON.parse(localStorage.getItem(key) ?? 'null');
      if (typeof value?.name === 'string' && typeof value?.data === 'string'
        && /^url\("data:[a-z0-9/+.-]*;base64,[a-z0-9+/=]+"\)$/i.test(value.data)) {
        void load(value.name, value.data, true).catch(() => {});
      }
    } catch {}
    return () => {
      revision.current++;
      if (current.current) document.fonts.delete(current.current);
    };
  }, [load]);
  return {
    name, saved,
    async importFont(file: File) {
      if (!/\.(ttf|otf|woff2?)$/i.test(file.name)) throw new Error('Invalid font file.');
      const data = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(`url(${JSON.stringify(reader.result)})`);
        reader.onerror = reject;
        reader.readAsDataURL(file);
      });
      await load(file.name, data, false);
      try { localStorage.setItem(key, JSON.stringify({ name: file.name, data })); setSaved(true); } catch {}
    },
    resetFont() {
      revision.current++;
      if (current.current) document.fonts.delete(current.current);
      current.current = null;
      setName('');
      setSaved(false);
      try { localStorage.removeItem(key); } catch {}
    },
  };
}
