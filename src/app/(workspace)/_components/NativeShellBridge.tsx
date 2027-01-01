'use client';

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import { usePathname, useRouter } from 'next/navigation';
import {
  base64ToBytes,
  PLATFORM_EVENTS,
  platform,
  type DragDropPayload,
  type GlobalShortcutAction,
  type PickedFileDescriptor,
  type PlatformRuntimeInfo,
  type TrayAction,
} from '../../../modules/platform';
import { Icon, Mark } from './Icon';
import { useWorkspace } from './WorkspaceProvider';
import { apiRequest } from './workspace-api';

export interface NativeShellContextValue {
  runtimeInfo: PlatformRuntimeInfo | null;
  isNativeDesktop: boolean;
  isNativeMobile: boolean;
  shareCurrentPage: (override?: { title?: string; text?: string; url?: string }) => Promise<void>;
  notifyNative: (title: string, body: string, tag?: string) => Promise<boolean>;
  openExternalSafe: (url: string) => Promise<boolean>;
}

const NativeShellContext = createContext<NativeShellContextValue>({
  runtimeInfo: null,
  isNativeDesktop: false,
  isNativeMobile: false,
  shareCurrentPage: async () => {},
  notifyNative: async () => false,
  openExternalSafe: async () => false,
});

export function useNativeShell() {
  return useContext(NativeShellContext);
}

const IMPORTABLE_EXTENSIONS = new Set(['pdf', 'docx', 'txt', 'md', 'markdown']);

function inferMime(name: string, fallback?: string | null): string {
  if (fallback) return fallback;
  const ext = name.split('.').pop()?.toLowerCase() ?? '';
  if (ext === 'pdf') return 'application/pdf';
  if (ext === 'docx') return 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
  if (ext === 'md' || ext === 'markdown') return 'text/markdown';
  return 'text/plain';
}

async function materializeDroppedFile(descriptor: PickedFileDescriptor): Promise<File | null> {
  if (descriptor.directory) return null;
  const ext = (descriptor.name.split('.').pop() || '').toLowerCase();
  if (!IMPORTABLE_EXTENSIONS.has(ext)) return null;
  if (descriptor.file instanceof File) return descriptor.file;
  if (descriptor.path && platform.runtime.isTauri()) {
    const base64 = await platform.files.readBase64(descriptor.path);
    const bytes = base64ToBytes(base64);
    const copy = new Uint8Array(bytes.byteLength);
    copy.set(bytes);
    return new File([copy], descriptor.name, {
      type: inferMime(descriptor.name, descriptor.type || null),
    });
  }
  return null;
}

export default function NativeShellBridge({
  title,
  children,
}: {
  title: string;
  children: ReactNode;
}) {
  const router = useRouter();
  const pathname = usePathname();
  const {
    navigate,
    chat,
    prefs,
    lite,
    focus,
    setPreferences,
    toast,
    activeNotebook,
    refreshNotebooks,
  } = useWorkspace();

  const [runtimeInfo, setRuntimeInfo] = useState<PlatformRuntimeInfo | null>(null);
  const [maximized, setMaximized] = useState(false);
  const [dragActive, setDragActive] = useState(false);
  const [importingDrop, setImportingDrop] = useState(false);

  useEffect(() => {
    let active = true;
    void platform.runtime
      .initialize()
      .then((info) => {
        if (!active) return;
        setRuntimeInfo(info);
        if (info.isNative && info.capabilities.windowControls) {
          void platform.window.controls
            .state()
            .then((winState) => {
              if (active) setMaximized(winState.maximized);
            })
            .catch(() => {});
        }
      })
      .catch(() => {
        if (active) setRuntimeInfo(platform.runtime.info());
      });
    return () => {
      active = false;
    };
  }, []);

  const handleDeepLinkUrl = useCallback(
    (rawUrl: string) => {
      const parsed = platform.deepLinks.parse(rawUrl);
      if (!parsed.valid || !parsed.target) {
        toast('Blocked invalid PageLM deep link.');
        return;
      }
      router.push(parsed.target.path, { scroll: false });
    },
    [router, toast],
  );

  useEffect(() => {
    const cleanups: Array<() => void> = [];
    let cancelled = false;

    const onDomDeepLink = (event: Event) => {
      const detail = (event as CustomEvent<{ url?: string }>).detail;
      if (typeof detail?.url === 'string' && detail.url) {
        handleDeepLinkUrl(detail.url);
      }
    };
    window.addEventListener('pagelm:deep-link', onDomDeepLink);
    cleanups.push(() => window.removeEventListener('pagelm:deep-link', onDomDeepLink));

    if (platform.runtime.isTauri()) {
      void platform.runtime
        .invoke<string | null>('platform_pending_deep_link')
        .then((pendingUrl) => {
          if (!cancelled && typeof pendingUrl === 'string' && pendingUrl) {
            handleDeepLinkUrl(pendingUrl);
          }
        })
        .catch(() => {});

      void platform.runtime
        .listen<{ url?: string; path?: string }>(PLATFORM_EVENTS.deepLink, (payload) => {
          if (cancelled) return;
          if (typeof payload?.url === 'string' && payload.url) {
            handleDeepLinkUrl(payload.url);
          } else if (typeof payload?.path === 'string' && payload.path.startsWith('/')) {
            const built = platform.deepLinks.build(payload.path);
            if (built.valid && built.target) {
              router.push(built.target.path, { scroll: false });
            }
          }
        })
        .then((unlisten) => {
          if (cancelled) unlisten();
          else cleanups.push(unlisten);
        })
        .catch(() => {});

      void platform.runtime
        .listen<{ reason?: string }>(PLATFORM_EVENTS.deepLinkRejected, () => {
          if (!cancelled) toast('Rejected untrusted deep link.');
        })
        .then((unlisten) => {
          if (cancelled) unlisten();
          else cleanups.push(unlisten);
        })
        .catch(() => {});
    }

    return () => {
      cancelled = true;
      for (const cleanup of cleanups) cleanup();
    };
  }, [handleDeepLinkUrl, router, toast]);

  const runShellAction = useCallback(
    (action: TrayAction | GlobalShortcutAction) => {
      if (action === 'open' || action === 'quick-summon') {
        void platform.window.controls.show().catch(() => {});
        void platform.window.controls.focus().catch(() => {});
        return;
      }
      if (action === 'new-chat') {
        void platform.window.controls.show().catch(() => {});
        void platform.window.controls.focus().catch(() => {});
        chat.startDraft();
        navigate('learn');
        requestAnimationFrame(() => document.getElementById('prompt')?.focus());
        return;
      }
      if (action === 'quick-focus-timer') {
        navigate('learning');
        toast('Opened Study Focus & Mastery Profile.');
        return;
      }
      if (action === 'toggle-low-resource') {
        const nextMode = prefs.performance === 'lite' ? 'auto' : 'lite';
        setPreferences({ performance: nextMode });
        toast(nextMode === 'lite' ? 'Low-Resource Mode enabled.' : 'Low-Resource Mode set to Auto.');
      }
    },
    [chat, navigate, prefs.performance, setPreferences, toast],
  );

  useEffect(() => {
    if (!platform.runtime.isTauri()) return;
    let cancelled = false;
    const cleanups: Array<() => void> = [];

    void platform.tray
      .onAction((action) => {
        if (!cancelled) runShellAction(action);
      })
      .then((unlisten) => {
        if (cancelled) unlisten();
        else cleanups.push(unlisten);
      });

    void platform.shortcuts
      .onAction((action) => {
        if (!cancelled) runShellAction(action);
      })
      .then((unlisten) => {
        if (cancelled) unlisten();
        else cleanups.push(unlisten);
      });

    return () => {
      cancelled = true;
      for (const cleanup of cleanups) cleanup();
    };
  }, [runShellAction]);

  useEffect(() => {
    if (!platform.tray.supported()) return;
    const tooltip = ('PageLM' + (lite ? ' (Low-Resource)' : '')).slice(0, 64);
    void platform.tray
      .update({ lowResource: lite, focusTimerActive: focus, tooltip })
      .catch(() => {});
  }, [lite, focus]);

  const importDroppedPayload = useCallback(
    async (payload: DragDropPayload) => {
      setDragActive(false);
      if (!payload.files.length || importingDrop) return;
      setImportingDrop(true);
      try {
        const resolved: File[] = [];
        for (const descriptor of payload.files.slice(0, 6)) {
          const file = await materializeDroppedFile(descriptor);
          if (file) resolved.push(file);
        }
        if (!resolved.length) {
          toast('Drop PDF, DOCX, TXT, or Markdown files to import.');
          return;
        }
        if (activeNotebook && !activeNotebook.archivedAt) {
          let uploaded = 0;
          for (const file of resolved) {
            const form = new FormData();
            form.append('file', file);
            form.append('notebookId', activeNotebook.id);
            await apiRequest('/api/v1/sources', { method: 'POST', body: form });
            uploaded++;
          }
          await refreshNotebooks();
          toast(
            'Imported ' + uploaded + ' file' + (uploaded === 1 ? '' : 's') + ' into "' + activeNotebook.title + '".',
          );
          return;
        }
        const key = chat.getDraftKey();
        await chat.restoreDraft(key);
        const current = chat.read(key);
        const fitting = resolved.filter((f) => f.size > 0 && f.size <= 1048576);
        if (!fitting.length) {
          toast('Create a notebook to import files larger than 1 MB.');
          return;
        }
        const merged = [...current.files, ...fitting].slice(0, 4);
        chat.saveDraft(key, { files: merged });
        navigate('learn');
        toast('Attached ' + fitting.length + ' file' + (fitting.length === 1 ? '' : 's') + ' to chat draft.');
      } catch (err) {
        toast(err instanceof Error ? err.message : 'Could not import dropped files.');
      } finally {
        setImportingDrop(false);
      }
    },
    [activeNotebook, chat, importingDrop, navigate, refreshNotebooks, toast],
  );

  useEffect(() => {
    if (!platform.runtime.isTauri()) return;
    let cancelled = false;
    let unlisten: (() => void) | null = null;
    void platform.files
      .subscribeDragDrop(
        {
          onEnter: () => {
            if (!cancelled) setDragActive(true);
          },
          onLeave: () => {
            if (!cancelled) setDragActive(false);
          },
          onDrop: (payload) => {
            if (!cancelled) void importDroppedPayload(payload);
          },
        },
        { allowBrowserFallback: false },
      )
      .then((cleanup) => {
        if (cancelled) cleanup();
        else unlisten = cleanup;
      })
      .catch(() => {});

    return () => {
      cancelled = true;
      unlisten?.();
    };
  }, [importDroppedPayload]);

  const openExternalSafe = useCallback(
    async (rawUrl: string): Promise<boolean> => {
      const check = platform.externalLinks.validate(rawUrl);
      if (!check.valid) {
        toast('Blocked unsafe external link.');
        return false;
      }
      try {
        await platform.externalLinks.open(check.url);
        return true;
      } catch {
        toast('Could not open external link.');
        return false;
      }
    },
    [toast],
  );

  useEffect(() => {
    const onDocumentClick = (event: MouseEvent) => {
      if (event.defaultPrevented || event.button !== 0) return;
      const target = event.target;
      if (!(target instanceof Element)) return;
      const anchor = target.closest('a[href]');
      if (!(anchor instanceof HTMLAnchorElement)) return;
      if (anchor.hasAttribute('download')) return;
      const rawHref = anchor.getAttribute('href')?.trim() ?? '';
      if (!rawHref || rawHref.startsWith('#') || rawHref.startsWith('/')) return;

      if (rawHref.toLowerCase().startsWith('pagelm://')) {
        event.preventDefault();
        handleDeepLinkUrl(rawHref);
        return;
      }

      let resolved: URL;
      try {
        resolved = new URL(rawHref, window.location.href);
      } catch {
        event.preventDefault();
        toast('Blocked malformed link.');
        return;
      }

      if (resolved.origin === window.location.origin) return;

      event.preventDefault();
      void openExternalSafe(resolved.href);
    };

    document.addEventListener('click', onDocumentClick);
    return () => document.removeEventListener('click', onDocumentClick);
  }, [handleDeepLinkUrl, openExternalSafe, toast]);

  const shareCurrentPage = useCallback(
    async (override?: { title?: string; text?: string; url?: string }) => {
      const currentHttpsUrl =
        typeof window !== 'undefined' && window.location.protocol === 'https:'
          ? window.location.href
          : undefined;
      const deepLink = platform.deepLinks.build(pathname || '/');
      const shareText =
        override?.text ||
        (deepLink.valid && deepLink.target
          ? (title || 'PageLM') + ' — ' + deepLink.target.url
          : (title || 'PageLM') + ' workspace');
      try {
        const res = await platform.share.share({
          title: override?.title || 'PageLM · ' + (title || 'Workspace'),
          text: shareText,
          url: override?.url ?? currentHttpsUrl,
        });
        if (res.shared) {
          toast(
            res.method === 'clipboard'
              ? 'Workspace link copied to clipboard.'
              : 'Shared from PageLM.',
          );
        }
      } catch {
        toast('Share is unavailable on this device.');
      }
    },
    [pathname, title, toast],
  );

  const notifyNative = useCallback(async (notifTitle: string, body: string, tag?: string) => {
    try {
      const res = await platform.notifications.notify({ title: notifTitle, body, tag });
      return res.delivered;
    } catch {
      return false;
    }
  }, []);

  useEffect(() => {
    const onNotifyEvent = (event: Event) => {
      const detail = (event as CustomEvent<{ title?: string; body?: string; tag?: string }>).detail;
      if (detail?.title && detail?.body) {
        void notifyNative(detail.title, detail.body, detail.tag);
      }
    };
    window.addEventListener('pagelm:notify', onNotifyEvent);
    return () => window.removeEventListener('pagelm:notify', onNotifyEvent);
  }, [notifyNative]);

  const isNativeDesktop = Boolean(
    runtimeInfo?.isNative && runtimeInfo.isDesktop && runtimeInfo.capabilities.windowControls,
  );
  const isNativeMobile = Boolean(runtimeInfo?.isNative && runtimeInfo.isMobile);

  const ctx = useMemo<NativeShellContextValue>(
    () => ({
      runtimeInfo,
      isNativeDesktop,
      isNativeMobile,
      shareCurrentPage,
      notifyNative,
      openExternalSafe,
    }),
    [runtimeInfo, isNativeDesktop, isNativeMobile, shareCurrentPage, notifyNative, openExternalSafe],
  );

  return (
    <NativeShellContext.Provider value={ctx}>
      {isNativeDesktop && (
        <header
          className="native-shell-titlebar"
          data-native-titlebar=""
          {...platform.window.dragRegionProps()}
          onDoubleClick={(event) => {
            if ((event.target as HTMLElement).closest('button')) return;
            void platform.window.controls
              .toggleMaximize()
              .then((s) => setMaximized(s.maximized))
              .catch(() => {});
          }}
        >
          <div className="native-shell-brand" {...platform.window.dragRegionProps()}>
            <Mark size={16} />
            <strong {...platform.window.dragRegionProps()}>PageLM</strong>
            <span className="native-shell-route" {...platform.window.dragRegionProps()}>
              {title}
            </span>
          </div>

          <div className="native-shell-badges" {...platform.window.dragRegionProps()}>
            <span className="native-shell-cap-badge" data-platform-badge="">
              Tauri 2 · {runtimeInfo?.os}
              {lite ? ' · Lite' : ''}
            </span>
            <button
              type="button"
              className="native-shell-action-btn"
              title="Share current workspace view"
              aria-label="Share current workspace view"
              onClick={() => void shareCurrentPage()}
            >
              <Icon name="share" size={14} />
            </button>
          </div>

          <div className="native-shell-window-controls" role="group" aria-label="Window controls">
            <button
              type="button"
              className="native-win-btn"
              aria-label="Minimize window"
              title="Minimize"
              onClick={() => void platform.window.controls.minimize().catch(() => {})}
            >
              <Icon name="windowMin" size={13} />
            </button>
            <button
              type="button"
              className="native-win-btn"
              aria-label={maximized ? 'Restore window' : 'Maximize window'}
              title={maximized ? 'Restore' : 'Maximize'}
              onClick={() =>
                void platform.window.controls
                  .toggleMaximize()
                  .then((s) => setMaximized(s.maximized))
                  .catch(() => {})
              }
            >
              <Icon name="windowMax" size={13} />
            </button>
            <button
              type="button"
              className="native-win-btn native-win-close"
              aria-label="Close window"
              title="Close"
              onClick={() => void platform.window.controls.close().catch(() => {})}
            >
              <Icon name="windowClose" size={13} />
            </button>
          </div>
        </header>
      )}

      {(dragActive || importingDrop) && (
        <div className="native-drop-overlay" role="status" aria-live="polite">
          <div className="native-drop-card">
            <Icon name="download" size={22} />
            <strong>
              {importingDrop
                ? 'Importing study materials…'
                : activeNotebook
                  ? 'Drop files to import into "' + activeNotebook.title + '"'
                  : 'Drop study files to attach to your workspace'}
            </strong>
            <span>PDF, DOCX, TXT, or Markdown</span>
          </div>
        </div>
      )}

      {children}
    </NativeShellContext.Provider>
  );
}
