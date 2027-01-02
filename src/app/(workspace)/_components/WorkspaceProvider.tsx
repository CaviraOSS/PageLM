'use client';

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import { workspaceDestination, workspacePath } from './routes';
import { createChatStore } from '../workspace/chat/chat-store';
import { apiRequest, type NotebookSummary } from './workspace-api';
import { isBackgroundFinish, type BackgroundFinish, type BackgroundMode } from './background-mode';
import { isSceneId, type ColorSceneId, type PlateId, type SceneId } from '../_design/art';

// Ember inks for the Lantern design. Keys match the stored workspace colours so
// existing preferences keep working; the values are tuned for lamplit artwork.
export const emberColors: Record<keyof typeof workspaceColors, string> = {
  amber: '#e8a646',
  silver: '#c8cbd2',
  blue: '#8fa6c6',
  emerald: '#8fb49a',
  rose: '#ce9494',
  violet: '#a79dce',
  tide: '#74b6c4',
  moss: '#a3b662',
  plum: '#c384b6',
  copper: '#de8a62',
  frost: '#b4cee2',
  wine: '#c2657a',
};
export const emberNames: Record<keyof typeof workspaceColors, string> = {
  amber: 'Lantern',
  silver: 'Moon',
  blue: 'Dusk',
  emerald: 'Sage',
  rose: 'Clay',
  violet: 'Thistle',
  tide: 'Tide',
  moss: 'Moss',
  plum: 'Plum',
  copper: 'Copper',
  frost: 'Frost',
  wine: 'Wine',
};

export const layouts = [
  ['workspace', 'Workspace', 'No pinned sidebar. Open navigation as needed.'],
  ['library', 'Library', 'Pinned desktop sidebar with recent sessions.'],
  ['compact', 'Compact', 'An icon rail that expands when you need labels.'],
  ['inset', 'Inset', 'A pinned sidebar with space around its edges.'],
  ['dock', 'Dock', 'One toolbar along the bottom'],
  ['islands', 'Islands', 'Separated floating controls'],
] as const;
export type Layout = typeof layouts[number][0];
export const workspaceColors = {
  blue: [87, 131, 255], silver: [185, 187, 199], amber: [235, 157, 72],
  violet: [158, 113, 240], emerald: [52, 199, 123], rose: [232, 93, 130],
  tide: [116, 182, 196], moss: [163, 182, 98], plum: [195, 132, 182],
  copper: [222, 138, 98], frost: [180, 206, 226], wine: [194, 101, 122],
} as const;
export const chatLoaders = [
  ['01', 'Shiny text'], ['02', 'Shimmer marker'], ['03', 'Word wave'], ['04', 'Reasoning tracker'],
  ['05', 'Letter glow'], ['06', 'Agent progress'], ['09', 'Tool call'], ['23', 'Grid scan'], ['24', 'Shimmer button'],
] as const;
export function normalizeHexColor(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  const short = /^#?([0-9a-f]{3})$/i.exec(trimmed);
  if (short) {
    const [r, g, b] = short[1].split('');
    return `#${r}${r}${g}${g}${b}${b}`.toLowerCase();
  }
  const full = /^#?([0-9a-f]{6})$/i.exec(trimmed);
  return full ? `#${full[1].toLowerCase()}` : null;
}

export function hexToRgbTuple(hex: string): readonly [number, number, number] {
  const normalized = normalizeHexColor(hex) ?? '#e8a646';
  const value = parseInt(normalized.slice(1), 16);
  return [(value >> 16) & 255, (value >> 8) & 255, value & 255] as const;
}

export function resolveAccentHex(prefs: Pick<Preferences, 'color' | 'customColor'>): string {
  return normalizeHexColor(prefs.customColor) ?? emberColors[prefs.color] ?? emberColors.amber;
}

export function resolveAccentRgb(prefs: Pick<Preferences, 'color' | 'customColor'>): readonly [number, number, number] {
  const custom = normalizeHexColor(prefs.customColor);
  if (custom) return hexToRgbTuple(custom);
  const preset = workspaceColors[prefs.color] ?? workspaceColors.amber;
  return [preset[0], preset[1], preset[2]] as const;
}

export function resolveAccentLabel(prefs: Pick<Preferences, 'color' | 'customColor'>): string {
  const custom = normalizeHexColor(prefs.customColor);
  if (custom) return custom.toUpperCase();
  return emberNames[prefs.color] ?? 'Lantern';
}

export type Preferences = {
  layout: Layout;
  /** Unified background finish across Setup and Settings -> Appearance. */
  backdrop: BackgroundFinish;
  material: BackgroundMode;
  performance: 'auto' | 'full' | 'lite';
  color: keyof typeof workspaceColors;
  /** Optional custom hex color (#rrggbb) overriding preset background ink. */
  customColor: string | null;
  intensity: number;
  motion: boolean;
  focus: boolean;
  loader: typeof chatLoaders[number][0];
  /** Engraved plate shown behind the workspace. */
  art: PlateId;
  showPen: boolean;
  /** Color Dither finish (synced with backdrop === 'color-dither'). */
  colorDither: boolean;
  colorScene: ColorSceneId;
  ditherStrength: number;
  drift: boolean;
  /** Opt-in interface sounds; silent by default. */
  sound: boolean;
};
const prefsKey = 'pagelm-access-prefs';
const prefsDefaultsKey = 'pagelm-prefs-defaults-v2';
const activeNotebookKey = 'pagelm-active-notebook';
// Fresh installs: the textured Dither background, warm amber accent, motion on.
// Existing saved preferences are preserved via the prefsDefaultsKey sentinel.
const defaultPreferences: Preferences = {
  layout: 'workspace', backdrop: 'dither', material: 'dither', intensity: 80, color: 'amber', customColor: null,
  motion: true, focus: false, performance: 'auto', loader: '04', art: 'ridge', showPen: true,
  colorDither: false, colorScene: 'amber-hollow', ditherStrength: 82, drift: true, sound: false,
};
const legacyDefaultPreferences: Preferences = {
  ...defaultPreferences, backdrop: 'dither-amoled', material: 'dither-amoled', color: 'blue',
};
export type DialogName = 'appearance' | 'layout' | 'search' | 'model' | 'models' | 'instructions' | 'usage' | 'cost' | 'tour' | 'chat-studio' | 'memory';
type Workspace = {
  navigate: (destination: string, query?: URLSearchParams) => void;
  openDialog: (name: DialogName) => void;
  openStudio: (topic: string) => void;
  studioTopic: string;
  toast: (text: string) => void;
  closeDialog: () => void;
  destination: string;
  prefs: Preferences;
  layout: Layout;
  setPreferences: (patch: Partial<Preferences>) => void;
  focus: boolean;
  setFocus: (value: boolean) => void;
  lite: boolean;
  ready: boolean;
  setupRequired: boolean;
  setupComplete: () => void;
  status: 'loading' | 'ready' | 'error';
  retry: () => void;
  dialog: DialogName | null;
  notification: string;
  chat: ReturnType<typeof createChatStore>;
  contextOpen: boolean;
  setContextOpen: (value: boolean) => void;
  notebooks: NotebookSummary[];
  notebooksLoading: boolean;
  activeNotebookId: string;
  activeNotebook: NotebookSummary | null;
  setActiveNotebookId: (id: string) => void;
  refreshNotebooks: () => Promise<NotebookSummary[]>;
};

const Context = createContext<Workspace | null>(null);

export function useWorkspace() {
  const ctx = useContext(Context);
  if (!ctx) throw new Error('WorkspaceProvider is missing.');
  return ctx;
}

export function WorkspaceProvider({ children }: { children: ReactNode }) {
  const router = useRouter();
  const pathname = usePathname();
  const destination = workspaceDestination(pathname);
  const [prefs, setPrefs] = useState(defaultPreferences);
  const [chat] = useState(createChatStore);
  const [dialog, setDialog] = useState<DialogName | null>(null);
  const [studioTopic, setStudioTopic] = useState('');
  const [notification, setNotification] = useState('');
  const [contextOpen, setContextOpen] = useState(false);
  const [autoLite, setAutoLite] = useState(false);
  const [status, setStatus] = useState<Workspace['status']>('loading');
  const [setupRequired, setSetupRequired] = useState(false);
  const [revision, setRevision] = useState(0);
  const [notebooks, setNotebooks] = useState<NotebookSummary[]>([]);
  const [notebooksLoading, setNotebooksLoading] = useState(false);
  const [activeNotebookId, setActiveNotebookState] = useState('');
  const clearToast = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  const setActiveNotebookId = useCallback((id: string) => {
    setActiveNotebookState(id);
    try {
      if (id) localStorage.setItem(activeNotebookKey, id);
      else localStorage.removeItem(activeNotebookKey);
    } catch {}
  }, []);

  const refreshNotebooks = useCallback(async () => {
    setNotebooksLoading(true);
    try {
      const data = await apiRequest<{ ok: true; items: NotebookSummary[] }>('/api/v1/notebooks?limit=100');
      const items = Array.isArray(data.items) ? data.items : [];
      setNotebooks(items);
      setActiveNotebookState(current => {
        let saved = current;
        if (!saved) {
          try { saved = localStorage.getItem(activeNotebookKey) ?? ''; } catch {}
        }
        const match = items.find(item => item.id === saved && !item.archivedAt);
        if (match) return match.id;
        const fallback = items.find(item => item.isDefault) ?? items[0];
        if (fallback) {
          try { localStorage.setItem(activeNotebookKey, fallback.id); } catch {}
          return fallback.id;
        }
        return '';
      });
      return items;
    } catch {
      return [];
    } finally {
      setNotebooksLoading(false);
    }
  }, []);

  useEffect(() => {
    let saved: Partial<Preferences> | null = null;
    try { saved = JSON.parse(localStorage.getItem(prefsKey) ?? 'null'); } catch {}
    let defaults = defaultPreferences;
    let migrate = false;
    if (saved) {
      let seen = false;
      try { seen = localStorage.getItem(prefsDefaultsKey) === 'done'; } catch {}
      if (!seen) {
        defaults = legacyDefaultPreferences;
        migrate = true;
      }
      const { layout, backdrop, material, intensity, color, customColor, motion, focus, performance, loader, art, colorDither, colorScene, ditherStrength, drift, sound } = saved;
      const resolvedMaterial: BackgroundMode = material === 'dither' || material === 'dither-amoled' ? material : defaults.material;
      const resolvedColorDither = typeof colorDither === 'boolean' ? colorDither : defaults.colorDither;
      const resolvedBackdrop: BackgroundFinish = isBackgroundFinish(backdrop)
        ? backdrop
        : resolvedColorDither
          ? 'color-dither'
          : resolvedMaterial;
      const scenicBackdrop = resolvedBackdrop === 'color-dither' || resolvedBackdrop === 'full-color';
      const resolvedScene: SceneId = scenicBackdrop && isSceneId(colorScene)
        ? colorScene
        : isSceneId(art) ? art : isSceneId(colorScene) ? colorScene : defaults.art;
      const next: Preferences = {
        layout: layouts.some(option => option[0] === layout) ? layout! : defaults.layout,
        backdrop: resolvedBackdrop,
        material: resolvedBackdrop === 'dither' || resolvedBackdrop === 'dither-amoled' ? resolvedBackdrop : resolvedMaterial,
        intensity: typeof intensity === 'number' && Number.isFinite(intensity) ? Math.max(0, Math.min(100, intensity)) : defaults.intensity,
        color: color && Object.hasOwn(workspaceColors, color) ? color : defaults.color,
        customColor: normalizeHexColor(customColor),
        motion: typeof motion === 'boolean' ? motion : defaults.motion,
        focus: typeof focus === 'boolean' ? focus : defaults.focus,
        performance: performance === 'lite' || performance === 'full' ? performance : 'auto',
        loader: chatLoaders.some(option => option[0] === loader) ? loader! : defaults.loader,
        art: resolvedScene,
        showPen: typeof saved.showPen === 'boolean' ? saved.showPen : defaults.showPen,
        colorDither: resolvedBackdrop === 'color-dither',
        colorScene: resolvedScene,
        ditherStrength: typeof ditherStrength === 'number' && Number.isFinite(ditherStrength) ? Math.max(0, Math.min(100, ditherStrength)) : defaults.ditherStrength,
        drift: typeof drift === 'boolean' ? drift : defaults.drift,
        sound: typeof sound === 'boolean' ? sound : defaults.sound,
      };
      setPrefs(next);
      if (migrate) {
        try { localStorage.setItem(prefsKey, JSON.stringify({ ...saved, ...next, workspaceLayoutSeen: true })); } catch {}
      }
    }
    try { localStorage.setItem(prefsDefaultsKey, 'done'); } catch {}
    const reduced = matchMedia('(prefers-reduced-motion: reduce)');
    const sync = () => setAutoLite(reduced.matches || (navigator.hardwareConcurrency || 8) <= 4
      || ((navigator as Navigator & { deviceMemory?: number }).deviceMemory || 8) <= 4);
    sync();
    reduced.addEventListener('change', sync);
    return () => reduced.removeEventListener('change', sync);
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    void chat.connect().then(required => {
      if (controller.signal.aborted) return;
      chat.restoreDraftKey();
      setSetupRequired(required);
      setStatus('ready');
      if (!required) {
        chat.restoreJobs(controller.signal);
        void refreshNotebooks();
      }
    }).catch(() => { if (!controller.signal.aborted) setStatus('error'); });
    return () => controller.abort();
  }, [chat, revision]);

  useEffect(() => () => { chat.disconnect(); clearTimeout(clearToast.current); }, [chat]);

  useEffect(() => {
    function translateHash() {
      const hash = location.hash;
      if (!hash) return;
      const translated = workspaceDestination(location.pathname, hash);
      if (`#${translated}` !== hash) return;
      router.replace(workspacePath(translated), { scroll: false });
    }
    translateHash();
    window.addEventListener('hashchange', translateHash);
    return () => window.removeEventListener('hashchange', translateHash);
  }, [pathname, router]);

  const navigate = useCallback((next: string, query?: URLSearchParams) => {
    const search = query?.toString();
    const path = workspacePath(next) + (search ? `?${search}` : '');
    if (location.pathname + location.search !== path || location.hash) router.push(path, { scroll: false });
    setDialog(null);
    setContextOpen(false);
  }, [router]);
  const setPreferences = useCallback((patch: Partial<Preferences>) => {
    setPrefs(existing => {
      const next = { ...existing, ...patch };
      if (patch.art !== undefined) next.colorScene = next.art;
      else if (patch.colorScene !== undefined) next.art = next.colorScene;
      if (patch.backdrop !== undefined && isBackgroundFinish(patch.backdrop)) {
        next.backdrop = patch.backdrop;
        next.colorDither = patch.backdrop === 'color-dither';
        if (patch.backdrop === 'dither' || patch.backdrop === 'dither-amoled') {
          next.material = patch.backdrop;
        }
      } else if (patch.colorDither !== undefined || patch.material !== undefined) {
        if (patch.colorDither === true) {
          next.backdrop = 'color-dither';
          next.colorDither = true;
        } else {
          const mode: BackgroundMode = next.material === 'dither-amoled' ? 'dither-amoled' : 'dither';
          next.material = mode;
          next.colorDither = false;
          next.backdrop = mode;
        }
      }
      if (patch.customColor !== undefined) {
        next.customColor = normalizeHexColor(patch.customColor);
      } else if (patch.color !== undefined && patch.color !== existing.color) {
        next.customColor = null;
      }
      try {
        const stored = JSON.parse(localStorage.getItem(prefsKey) ?? '{}');
        localStorage.setItem(prefsKey, JSON.stringify({ ...stored, ...next, workspaceLayoutSeen: true }));
      } catch {}
      return next;
    });
  }, []);
  const toast = useCallback((text: string) => {
    setNotification(text);
    clearTimeout(clearToast.current);
    clearToast.current = setTimeout(() => setNotification(''), 2700);
  }, []);
  const closeDialog = useCallback(() => setDialog(null), []);
  const setupComplete = useCallback(() => {
    setSetupRequired(false);
    void refreshNotebooks();
  }, [refreshNotebooks]);
  const retry = useCallback(() => { setStatus('loading'); setRevision(value => value + 1); }, []);
  const setFocus = useCallback((value: boolean) => setPreferences({ focus: value }), [setPreferences]);
  const openStudio = useCallback((topic: string) => { setStudioTopic(topic.slice(0, 300)); setDialog('chat-studio'); }, []);
  const activeNotebook = useMemo(
    () => notebooks.find(item => item.id === activeNotebookId) ?? notebooks.find(item => item.isDefault) ?? notebooks[0] ?? null,
    [notebooks, activeNotebookId],
  );
  const lite = prefs.performance === 'lite' || (prefs.performance === 'auto' && autoLite);
  const value = useMemo<Workspace>(() => ({
    prefs, layout: prefs.layout, navigate, openDialog: setDialog, openStudio, studioTopic, closeDialog, toast, dialog, notification, chat,
    status, retry, destination, setupRequired, setupComplete, setPreferences, lite,
    ready: status === 'ready' && !setupRequired,
    focus: prefs.focus, setFocus, contextOpen, setContextOpen,
    notebooks, notebooksLoading, activeNotebookId, activeNotebook, setActiveNotebookId, refreshNotebooks,
  }), [prefs, navigate, openStudio, studioTopic, closeDialog, toast, dialog, notification, chat, status, retry, destination,
    setupRequired, setupComplete, setPreferences, lite, setFocus, contextOpen,
    notebooks, notebooksLoading, activeNotebookId, activeNotebook, setActiveNotebookId, refreshNotebooks]);
  return <Context.Provider value={value}>{children}</Context.Provider>;
}
