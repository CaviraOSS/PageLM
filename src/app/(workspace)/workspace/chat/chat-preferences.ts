'use client';

import { useCallback, useEffect, useState } from 'react';
import type { ChatAcademicLevel, ChatLength, ChatMode } from './chat-store';

const SYNC_EVENT = 'pagelm:chat-prefs';

export type StoredChatControls = {
  mode: ChatMode;
  length: 'Concise' | 'Balanced' | 'Detailed';
  level: ChatAcademicLevel;
  socratic: boolean;
  deepResearch: boolean;
  tutorId: string;
  web: boolean;
  memory: boolean;
};

const MODES: readonly ChatMode[] = ['Chat', 'Explain', 'Summarize'];
const LENGTHS = ['Concise', 'Balanced', 'Detailed'] as const;
const LEVELS: readonly ChatAcademicLevel[] = ['High School', 'Undergraduate', 'Advanced'];

export function readStoredChatControls(): StoredChatControls {
  let mode: ChatMode = 'Chat';
  let length: 'Concise' | 'Balanced' | 'Detailed' = 'Balanced';
  let level: ChatAcademicLevel = 'Undergraduate';
  let socratic = false;
  let deepResearch = false;
  let tutorId = '';
  let web = true;
  let memory = true;
  try {
    const rawMode = localStorage.getItem('pagelm-chat-mode') as ChatMode | null;
    if (rawMode && MODES.includes(rawMode)) mode = rawMode;
    const rawLen = localStorage.getItem('pagelm-chat-length');
    if (rawLen === 'Short') length = 'Concise';
    else if (rawLen === 'Medium') length = 'Balanced';
    else if (rawLen && (LENGTHS as readonly string[]).includes(rawLen)) length = rawLen as typeof length;
    const rawLevel = localStorage.getItem('pagelm-chat-level') as ChatAcademicLevel | null;
    if (rawLevel && LEVELS.includes(rawLevel)) level = rawLevel;
    socratic = localStorage.getItem('pagelm-chat-socratic') === 'true';
    deepResearch = localStorage.getItem('pagelm-chat-deep-research') === 'true';
    const rawTutor = localStorage.getItem('pagelm-chat-tutor-id') ?? '';
    if (/^[a-zA-Z0-9_-]{0,80}$/.test(rawTutor)) tutorId = rawTutor;
    web = localStorage.getItem('pagelm-access-web') !== 'false';
    memory = localStorage.getItem('pagelm-access-memory') !== 'false';
  } catch {}
  return { mode, length, level, socratic, deepResearch, tutorId, web, memory };
}

export function useChatControls() {
  const [controls, setControls] = useState<StoredChatControls>({
    mode: 'Chat',
    length: 'Balanced',
    level: 'Undergraduate',
    socratic: false,
    deepResearch: false,
    tutorId: '',
    web: true,
    memory: true,
  });

  useEffect(() => {
    const sync = () => setControls(readStoredChatControls());
    sync();
    window.addEventListener(SYNC_EVENT, sync);
    window.addEventListener('storage', sync);
    return () => {
      window.removeEventListener(SYNC_EVENT, sync);
      window.removeEventListener('storage', sync);
    };
  }, []);

  const update = useCallback((patch: Partial<Omit<StoredChatControls, 'memory'>>) => {
    setControls(prev => {
      const next = { ...prev, ...patch };
      try {
        if (patch.mode !== undefined) localStorage.setItem('pagelm-chat-mode', next.mode);
        if (patch.length !== undefined) localStorage.setItem('pagelm-chat-length', next.length);
        if (patch.level !== undefined) localStorage.setItem('pagelm-chat-level', next.level);
        if (patch.socratic !== undefined) localStorage.setItem('pagelm-chat-socratic', String(next.socratic));
        if (patch.deepResearch !== undefined) localStorage.setItem('pagelm-chat-deep-research', String(next.deepResearch));
        if (patch.tutorId !== undefined) localStorage.setItem('pagelm-chat-tutor-id', next.tutorId);
        if (patch.web !== undefined) localStorage.setItem('pagelm-access-web', String(next.web));
      } catch {}
      queueMicrotask(() => window.dispatchEvent(new Event(SYNC_EVENT)));
      return next;
    });
  }, []);

  return [controls, update] as const;
}

export function writeStoredChatControls(patch: Partial<Omit<StoredChatControls, 'memory'>>): void {
  try {
    if (patch.mode !== undefined) localStorage.setItem('pagelm-chat-mode', patch.mode);
    if (patch.length !== undefined) localStorage.setItem('pagelm-chat-length', patch.length);
    if (patch.level !== undefined) localStorage.setItem('pagelm-chat-level', patch.level);
    if (patch.socratic !== undefined) localStorage.setItem('pagelm-chat-socratic', String(patch.socratic));
    if (patch.deepResearch !== undefined) localStorage.setItem('pagelm-chat-deep-research', String(patch.deepResearch));
    if (patch.tutorId !== undefined) localStorage.setItem('pagelm-chat-tutor-id', patch.tutorId);
    if (patch.web !== undefined) localStorage.setItem('pagelm-access-web', String(patch.web));
    window.dispatchEvent(new Event(SYNC_EVENT));
  } catch {}
}

export function normalizeChatLength(length: ChatLength): 'Concise' | 'Balanced' | 'Detailed' {
  if (length === 'Short' || length === 'Concise') return 'Concise';
  if (length === 'Detailed') return 'Detailed';
  return 'Balanced';
}
