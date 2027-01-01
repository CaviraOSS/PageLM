'use client';

import {
  useCallback, useEffect, useRef, useState, useSyncExternalStore,
  type CSSProperties, type PointerEvent as ReactPointerEvent, type ReactNode,
} from 'react';
import {
  BookOpen, Boxes, Check, ChevronDown, Clock3, FilePlus2, Home, Library, Menu, PanelLeftClose, PanelLeftOpen,
  Search, Settings2, Users, X,
} from 'lucide-react';
import { WorkspaceProvider, emberColors, useWorkspace } from '../_components/WorkspaceProvider';
import { useWorkspaceFont } from '../_components/useWorkspaceFont';
import { workspace_asset_version } from '../_runtime/assets.generated';
import { routeLabels } from '../_components/WorkspaceOverlays';
import WorkspaceOverlays from '../_components/WorkspaceOverlays';
import { ModelPicker, ProviderSettings } from '../_components/ProviderSettings';
import SettingsTools from '../_components/SettingsTools';
import SetupPage from '../_components/SetupPage';
import LowResourceController from '../_components/LowResourceController';
import NativeShellBridge from '../_components/NativeShellBridge';
import { PwaRuntimeController } from '../_components/PwaInstallBanner';
import { PlannerReminders } from '../workspace/planner/PlannerReminders';
import { FocusTimerProvider } from '../workspace/learning-profile/FocusTimer';
import { workspaceRoutes } from '../_components/routes';
import Plate from './Plate';
import { Mark, Wordmark } from './Mark';
import CommandMenu from './CommandMenu';
import SettingsSheet from './SettingsSheet';
import Onboarding from './Onboarding';
import './tokens.css';
import './chrome.css';

const asset_url = (path: string) => path + '?v=' + workspace_asset_version;

const legacyStyles = [
  '/assets/workspace/fonts.css', '/assets/workspace/style.css', '/assets/workspace/amoled.css',
  '/assets/workspace/vendor/studio-ui.css', '/assets/workspace/refine.css',
  '/assets/workspace/areas/studio.css', '/assets/workspace/areas/notes-planner.css',
  '/assets/workspace/areas/smartnotes.css', '/assets/workspace/areas/practice.css',
  '/assets/workspace/areas/podcast.css', '/assets/workspace/areas/notes-react.css',
  '/assets/workspace/areas/study-tools.css', '/assets/workspace/areas/react.css',
];

const destinations = [
  { route: 'learn', label: 'Home', icon: Home, match: ['learn'] },
  { route: 'history', label: 'Sessions', icon: Clock3, match: ['history'] },
  { route: 'notebooks', label: 'Notebooks', icon: BookOpen, match: ['notebooks'] },
  { route: 'library', label: 'Sources', icon: Library, match: ['library'] },
  { route: 'practice', label: 'Studio', icon: Boxes, match: ['practice', ...Object.keys(workspaceRoutes).filter(key => !['learn', 'history', 'notebooks', 'library', 'practice', 'collab', 'models'].includes(key))] },
  { route: 'collab', label: 'Collab', icon: Users, match: ['collab'] },
] as const;

export default function Shell({ children }: { children: ReactNode }) {
  return <WorkspaceProvider><ShellRoot>{children}</ShellRoot></WorkspaceProvider>;
}

function ShellRoot({ children }: { children: ReactNode }) {
  const {
    destination, navigate, prefs, openDialog, dialog, closeDialog, chat, ready, lite, focus, setFocus,
    status, retry, setupRequired, setupComplete, notification, notebooks, activeNotebookId, activeNotebook, setActiveNotebookId,
    toast, layout,
  } = useWorkspace();
  const font = useWorkspaceFont();
  const summaries = useSyncExternalStore(chat.subscribe, chat.getSummaries, chat.getServerSummaries);
  const [routeKey, encoded] = (() => {
    const [key, rest] = destination.split('/');
    return [Object.hasOwn(workspaceRoutes, key) ? key : 'learn', rest] as const;
  })();
  const activeSession = routeKey === 'learn' && encoded ? (() => { try { return decodeURIComponent(encoded!); } catch { return encoded!; } })() : '';
  const sessionChat = Boolean(activeSession);
  const isMine = ['learn', 'history', 'practice', 'notebooks', 'library'].includes(routeKey);
  const activeSummary = sessionChat ? summaries.find(session => session.id === activeSession) : undefined;

  const [compact, setCompact] = useState(false);
  const [railWidth, setRailWidth] = useState(252);
  const [narrow, setNarrow] = useState(false);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [notebookMenu, setNotebookMenu] = useState(false);
  const [nativeSetup, setNativeSetup] = useState<'required' | 'complete' | 'storage-error' | null>(null);
  const notebookMenuRef = useRef<HTMLDivElement>(null);
  const dragging = useRef<{ startX: number; startWidth: number } | null>(null);
  const legacyLayout = layout;

  const gated = setupRequired || nativeSetup === 'required' || nativeSetup === 'storage-error';

  useEffect(() => {
    try {
      setCompact(localStorage.getItem('pagelm-rail-compact') === '1');
      const saved = Number(localStorage.getItem('pagelm-rail-w'));
      if (Number.isFinite(saved) && saved >= 208 && saved <= 344) setRailWidth(saved);
    } catch {}
    const syncRail = () => {
      try { setCompact(localStorage.getItem('pagelm-rail-compact') === '1'); } catch {}
    };
    window.addEventListener('pagelm-rail', syncRail);
    const media = matchMedia('(max-width: 900px)');
    const syncNarrow = () => { setNarrow(media.matches); setDrawerOpen(false); };
    syncNarrow();
    media.addEventListener('change', syncNarrow);
    return () => {
      window.removeEventListener('pagelm-rail', syncRail);
      media.removeEventListener('change', syncNarrow);
    };
  }, []);

  useEffect(() => {
    if (status !== 'ready' || gated) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.defaultPrevented || event.isComposing) return;
      const mod = event.metaKey || event.ctrlKey;
      if (mod && !event.shiftKey && event.key.toLowerCase() === 'k') {
        event.preventDefault();
        openDialog('search');
      } else if (mod && !event.shiftKey && event.key.toLowerCase() === 'b') {
        event.preventDefault();
        try {
          const next = !(localStorage.getItem('pagelm-rail-compact') === '1');
          localStorage.setItem('pagelm-rail-compact', next ? '1' : '0');
          setCompact(next);
        } catch {}
      } else if (event.key === 'Escape') {
        if (notebookMenu) setNotebookMenu(false);
        else if (drawerOpen) setDrawerOpen(false);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [status, gated, openDialog, notebookMenu, drawerOpen]);

  useEffect(() => {
    if (!notebookMenu) return;
    const onDown = (event: MouseEvent) => {
      if (!notebookMenuRef.current?.contains(event.target as Node)) setNotebookMenu(false);
    };
    document.addEventListener('mousedown', onDown);
    return () => document.removeEventListener('mousedown', onDown);
  }, [notebookMenu]);

  useEffect(() => {
    let cancelled = false;
    void import('../../../modules/platform').then(({ platform }) => platform.setup.status()).then(state => {
      if (!cancelled) setNativeSetup(state ? state.state : null);
    }).catch(() => {});
    return () => { cancelled = true; };
  }, []);

  const startSession = useCallback(() => {
    chat.startDraft();
    setDrawerOpen(false);
    navigate('learn');
    requestAnimationFrame(() => document.getElementById('prompt')?.focus());
  }, [chat, navigate]);

  const go = useCallback((next: string) => {
    setDrawerOpen(false);
    setNotebookMenu(false);
    navigate(next);
  }, [navigate]);

  const onResizeStart = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (compact || narrow) return;
    dragging.current = { startX: event.clientX, startWidth: railWidth };
    event.currentTarget.setPointerCapture(event.pointerId);
  };
  const onResizeMove = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (!dragging.current) return;
    const next = Math.max(212, Math.min(336, dragging.current.startWidth + event.clientX - dragging.current.startX));
    setRailWidth(next);
  };
  const onResizeEnd = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (!dragging.current) return;
    dragging.current = null;
    try { event.currentTarget.releasePointerCapture(event.pointerId); } catch {}
    try { localStorage.setItem('pagelm-rail-w', String(railWidth)); } catch {}
  };

  if (gated) {
    return (
      <div className="lm-app lm-gate">
        <SetupPage onComplete={setupComplete} onNativeComplete={() => setNativeSetup('complete')} />
      </div>
    );
  }

  if (focus) {
    return (
      <div className="lm-app lm-focus">
        {legacyStyles.map(href => <link key={href} rel="stylesheet" href={asset_url(href)} />)}
        <main id="main" tabIndex={-1} className="lm-focus__main">{children}</main>
        <button type="button" className="lm-focus__exit" onClick={() => setFocus(false)}>
          <X size={14} strokeWidth={1.6} /> Exit focus
        </button>
      </div>
    );
  }

  const style = {
    '--lm-ember': emberColors[prefs.color],
    '--lm-rail-w': `${compact ? 62 : railWidth}px`,
  } as CSSProperties;

  const showStage = status === 'ready' && !sessionChat;
  const home = routeKey === 'learn' && !sessionChat && !encoded;
  const title = home ? 'Home'
    : sessionChat ? (activeSummary?.title || 'Session')
    : (routeLabels[routeKey as keyof typeof routeLabels] ?? 'PageLM');

  const rail = (
    <div className={`lm-rail${compact ? ' lm-rail--compact' : ''}`}>
      <div className="lm-rail__top">
        <button type="button" className="lm-rail__brand" onClick={() => go('learn')} aria-label="PageLM home">
          <Wordmark />
        </button>
        {!narrow && (
          <button
            type="button"
            className="lm-iconbtn lm-rail__collapse"
            aria-label={compact ? 'Expand sidebar' : 'Collapse sidebar'}
            title={compact ? 'Expand sidebar (⌘B)' : 'Collapse sidebar (⌘B)'}
            onClick={() => {
              const next = !compact;
              setCompact(next);
              try { localStorage.setItem('pagelm-rail-compact', next ? '1' : '0'); } catch {}
            }}
          >
            {compact ? <PanelLeftOpen size={16} strokeWidth={1.6} /> : <PanelLeftClose size={16} strokeWidth={1.6} />}
          </button>
        )}
        {narrow && (
          <button type="button" className="lm-iconbtn" aria-label="Close navigation" onClick={() => setDrawerOpen(false)}>
            <X size={17} strokeWidth={1.6} />
          </button>
        )}
      </div>

      <nav className="lm-rail__nav" aria-label="Workspace">
        <ul>
          {destinations.map(item => {
            const active = (item.match as readonly string[]).includes(routeKey);
            const Icon = item.icon;
            return (
              <li key={item.route}>
                <button
                  type="button"
                  className={`lm-navrow${active ? ' is-active' : ''}`}
                  aria-current={active ? 'page' : undefined}
                  title={compact ? item.label : undefined}
                  onClick={() => go(item.route)}
                >
                  <Icon size={16} strokeWidth={1.6} aria-hidden="true" />
                  <span className="lm-navrow__label">{item.label}</span>
                </button>
              </li>
            );
          })}
        </ul>
      </nav>

      {!compact && (
        <section className="lm-rail__sessions" aria-label="Recent sessions">
          <div className="lm-rail__section-head">
            <span>Recents</span>
            <button type="button" onClick={() => go('history')} aria-label="All sessions" title="All sessions">
              <Clock3 size={13} strokeWidth={1.6} />
            </button>
          </div>
          {summaries.length === 0 ? (
            <p className="lm-rail__empty">Your conversations will collect here.</p>
          ) : (
            <ul>
              {summaries.slice(0, 8).map(session => (
                <li key={session.id}>
                  <button
                    type="button"
                    className={`lm-sessionrow${session.id === activeSession ? ' is-active' : ''}`}
                    onClick={() => go(`learn/${encodeURIComponent(session.id)}`)}
                    title={session.title}
                  >
                    <span className="lm-sessionrow__title">{session.title || 'Untitled session'}</span>
                    <span className="lm-sessionrow__when">
                      {new Date(session.at).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </section>
      )}

      <div className="lm-rail__foot">
        {!compact && (
          <div className="lm-nb" ref={notebookMenuRef}>
            <button
              type="button"
              className="lm-nb__button"
              aria-haspopup="listbox"
              aria-expanded={notebookMenu}
              onClick={() => setNotebookMenu(value => !value)}
            >
              <span className="lm-nb__cover" aria-hidden="true" />
              <span className="lm-nb__text">
                <small>Notebook</small>
                <strong>{activeNotebook?.title ?? 'No notebook'}</strong>
              </span>
              <ChevronDown size={14} strokeWidth={1.6} aria-hidden="true" />
            </button>
            {notebookMenu && (
              <div className="lm-nb__menu" role="listbox" aria-label="Choose notebook">
                {notebooks.length === 0 && <p className="lm-nb__empty">No notebooks yet. Create one in Notebooks.</p>}
                {notebooks.filter(item => !item.archivedAt).map(item => (
                  <button
                    key={item.id}
                    type="button"
                    role="option"
                    aria-selected={item.id === activeNotebookId}
                    className="lm-nb__option"
                    onClick={() => { setActiveNotebookId(item.id); setNotebookMenu(false); }}
                  >
                    <span>{item.title}</span>
                    {item.id === activeNotebookId && <Check size={13} strokeWidth={2} />}
                  </button>
                ))}
                <button type="button" className="lm-nb__manage" onClick={() => go('notebooks')}>
                  Manage notebooks
                </button>
              </div>
            )}
          </div>
        )}
        <button type="button" className="lm-navrow" onClick={() => { setDrawerOpen(false); openDialog('appearance'); }} title={compact ? 'Settings' : undefined}>
          <Settings2 size={16} strokeWidth={1.6} aria-hidden="true" />
          <span className="lm-navrow__label">Settings</span>
        </button>
      </div>

      {!compact && !narrow && (
        <div
          className="lm-rail__resize"
          role="separator"
          aria-orientation="vertical"
          aria-label="Resize sidebar"
          onPointerDown={onResizeStart}
          onPointerMove={onResizeMove}
          onPointerUp={onResizeEnd}
          onPointerCancel={onResizeEnd}
        />
      )}
    </div>
  );

  return (
    <PlannerReminders ready={ready}>
      <NativeShellBridge title={title}>
        <div
          className={`lm-app lm-shell${compact ? ' lm-shell--compact' : ''}${drawerOpen ? ' lm-shell--drawer' : ''}`}
          style={style}
          data-layout={legacyLayout}
        >
          {legacyStyles.map(href => <link key={href} rel="stylesheet" href={asset_url(href)} />)}
          <LowResourceController />
          <PwaRuntimeController />

          <a href="#main" className="lm-skip">Skip to content</a>

          {narrow ? (
            <>
              <button
                type="button"
                className={`lm-drawer-scrim${drawerOpen ? ' is-open' : ''}`}
                aria-label="Close navigation"
                tabIndex={drawerOpen ? 0 : -1}
                onClick={() => setDrawerOpen(false)}
              />
              <aside className={`lm-drawer${drawerOpen ? ' is-open' : ''}`} id="rail" aria-label="Navigation" inert={!drawerOpen ? true : undefined}>
                {rail}
              </aside>
            </>
          ) : (
            <aside className="lm-side" id="rail" aria-label="Navigation">
              {rail}
            </aside>
          )}

          <div className="lm-workspace">
            <header className="lm-topbar">
              <div className="lm-topbar__left">
                {narrow && (
                  <button type="button" className="lm-iconbtn" aria-label="Open navigation" onClick={() => setDrawerOpen(true)}>
                    <Menu size={18} strokeWidth={1.6} />
                  </button>
                )}
                {!home && (
                  <div className="lm-crumbs">
                    <span className="lm-crumbs__root">{destinations.find(item => (item.match as readonly string[]).includes(routeKey))?.label ?? 'Studio'}</span>
                    {title !== destinations.find(item => (item.match as readonly string[]).includes(routeKey))?.label && (
                      <>
                        <span className="lm-crumbs__sep" aria-hidden="true">/</span>
                        <span className="lm-crumbs__page">{title}</span>
                      </>
                    )}
                  </div>
                )}
              </div>
              <div className="lm-topbar__right">
                <button type="button" className="lm-searchbtn" onClick={() => openDialog('search')}>
                  <Search size={14} strokeWidth={1.6} aria-hidden="true" />
                  <span>Search</span>
                  <kbd>⌘K</kbd>
                </button>
                <button type="button" className="lm-iconbtn" aria-label="New chat" title="New chat" onClick={startSession}>
                  <FilePlus2 size={16} strokeWidth={1.6} />
                </button>
              </div>
            </header>

            <main id="main" tabIndex={-1} className="lm-stage" data-route={routeKey}>
              {showStage && (
                <div className="lm-stage__art" aria-hidden="true">
                  <Plate
                    key={`${prefs.art}-${home ? 'home' : 'quiet'}`}
                    plate={prefs.art}
                    finish={prefs.material}
                    accent={emberColors[prefs.color]}
                    intensity={home ? prefs.intensity : Math.min(prefs.intensity, 56)}
                    motion={prefs.motion && !lite}
                    lite={lite}
                    quiet={!home}
                  />
                  {!home && <div className="lm-stage__scrim" />}
                </div>
              )}
              {status === 'ready'
                ? <FocusTimerProvider ready={ready} toast={toast}>
                    <div className={`lm-view${isMine ? '' : ' lm-view--legacy'}${sessionChat ? ' lm-view--session' : ''}`} key={sessionChat ? 'session' : home ? 'home' : routeKey}>
                      {children}
                    </div>
                  </FocusTimerProvider>
                : <div className="lm-boot" role={status === 'error' ? 'alert' : 'status'}>
                    {status === 'error' ? (
                      <>
                        <p>The workspace could not load.</p>
                        <button type="button" className="lm-btn" onClick={retry}>Retry</button>
                      </>
                    ) : (
                      <>
                        <span className="lm-boot__mark"><Mark size={26} /></span>
                        <p>Opening your workspace…</p>
                      </>
                    )}
                  </div>}
            </main>
          </div>

          <CommandMenu open={dialog === 'search'} onClose={closeDialog} />
          <SettingsSheet open={dialog === 'appearance' || dialog === 'layout'} onClose={closeDialog} />
          <Onboarding />
          {dialog && !['search', 'appearance', 'layout'].includes(dialog) && (
            <WorkspaceOverlays
              font={font}
              renderSettings={name => name === 'models'
                ? <ProviderSettings onComplete={setupComplete} />
                : name === 'model'
                  ? <ModelPicker onSelect={closeDialog} onManage={() => openDialog('models')} />
                  : name === 'instructions' || name === 'usage' || name === 'cost'
                    ? <SettingsTools section={name} />
                    : null}
            />
          )}
          {notification && <div className="lm-toast" role="status" key={notification}>{notification}</div>}
          <noscript>JavaScript is required to use PageLM.</noscript>
        </div>
      </NativeShellBridge>
    </PlannerReminders>
  );
}
