'use client';

import {
  useCallback, useEffect, useRef, useState, useSyncExternalStore,
  type CSSProperties, type PointerEvent as ReactPointerEvent, type ReactNode,
} from 'react';
import { Check, ChevronDown, X } from 'lucide-react';
import { SharedLayoutBg } from '../_components/ui-kit/components/motion/shared-layout-bg';
import { MotionConfig } from 'motion/react';
import { Button } from '../_components/ui-kit/components/motion/button/base';
import { Drawer } from '../_components/ui-kit/components/motion/drawer';
import { Dock, DockItem, DockSeparator } from '../_components/ui-kit/components/motion/dock';
import { HamburgerMenu } from '../_components/ui-kit/components/wensity/animated-hamburger-menu';
import { Icon as WorkspaceIcon } from '../_components/Icon';
import { usePathname } from 'next/navigation';
import { WorkspaceProvider, resolveAccentHex, useWorkspace } from '../_components/WorkspaceProvider';
import { workspace_asset_version } from '../_runtime/assets.generated';
import { useWorkspaceFont } from '../_components/useWorkspaceFont';
import { routeLabels } from '../_components/WorkspaceOverlays';
import WorkspaceOverlays from '../_components/WorkspaceOverlays';
import { ModelPicker, ProviderSettings } from '../_components/ProviderSettings';
import SettingsTools from '../_components/SettingsTools';
import SetupPage from '../_components/SetupPage';
import LowResourceController from '../_components/LowResourceController';
import { SoundProvider } from '../_components/ui-kit/lib/sound';
import NativeShellBridge from '../_components/NativeShellBridge';
import { PwaRuntimeController } from '../_components/PwaInstallBanner';
import { PlannerReminders } from '../workspace/planner/PlannerReminders';
import { FocusTimerProvider } from '../workspace/learning-profile/FocusTimer';
import { workspaceRoutes } from '../_components/routes';
import BackgroundStage from './BackgroundStage';
import { useCustomBackground } from './custom-background';
import LegacyStyles from './LegacyCss';
import { Wordmark } from './Mark';
import DitherDustReveal from './DitherDustReveal';
import CommandMenu from './CommandMenu';
import SettingsSheet from './SettingsSheet';
import './tokens.css';
import './chrome.css';
import './legacy-skin.css';
import './pages.css';
import './v2.css';
import './accent.css';

const studyDestinations = [
  { route: 'planner', label: 'Planner', icon: 'clock' },
  { route: 'podcast', label: 'Podcasts', icon: 'audio' },
  { route: 'mindmap', label: 'Mind maps', icon: 'map' },
  { route: 'exam', label: 'ExamLab', icon: 'evaluator' },
  { route: 'report', label: 'Reports', icon: 'file' },
] as const;
const studyRoutes = studyDestinations.map(item => item.route);

/** One accent hue per workspace area (Wensity / beUI palette). Home and chat stay neutral. */
const routeAccents: Record<string, string> = {
  learn: '#e5e5e8',
  history: '#38bdf8',
  notebooks: '#fbbf24',
  library: '#2dd4bf',
  practice: '#a78bfa',
  notes: '#e879f9',
  cards: '#c4b5fd',
  quiz: '#34d399',
  exam: '#fb7185',
  planner: '#60a5fa',
  podcast: '#fb923c',
  mindmap: '#2dd4bf',
  report: '#fbbf24',
  video: '#f472b6',
  models: '#60a5fa',
  collab: '#34d399',
  simulations: '#22d3ee',
  'math-lab': '#f59e0b',
  'code-lab': '#4ade80',
  'concept-atlas': '#818cf8',
  viva: '#c084fc',
  'answer-evaluator': '#4ade80',
  assignments: '#f472b6',
  courses: '#2dd4bf',
  slides: '#60a5fa',
  infographics: '#f472b6',
  whiteboard: '#34d399',
  transcript: '#38bdf8',
  companion: '#fbbf24',
  learning: '#a78bfa',
  debate: '#fb7185',
};

const destinations = [
  { route: 'learn', label: 'Home', icon: 'home', match: ['learn'] },
  { route: 'history', label: 'Sessions', icon: 'history', match: ['history'] },
  { route: 'notebooks', label: 'Notebooks', icon: 'book', match: ['notebooks'] },
  { route: 'library', label: 'Sources', icon: 'folder', match: ['library'] },
  { route: 'practice', label: 'Studio', icon: 'studio', match: ['practice', ...Object.keys(workspaceRoutes).filter(key => !['learn', 'history', 'notebooks', 'library', 'practice', 'collab', 'models'].includes(key) && !studyRoutes.includes(key as typeof studyRoutes[number]))] },
  { route: 'collab', label: 'Collab', icon: 'collab', match: ['collab'] },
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
  const pathname = usePathname();
  const customBg = useCustomBackground();
  const font = useWorkspaceFont();
  const summaries = useSyncExternalStore(chat.subscribe, chat.getSummaries, chat.getServerSummaries);
  const [routeKey, encoded] = (() => {
    const [key, rest] = destination.split('/');
    return [Object.hasOwn(workspaceRoutes, key) ? key : 'learn', rest] as const;
  })();
  const activeSession = routeKey === 'learn' && encoded ? (() => { try { return decodeURIComponent(encoded!); } catch { return encoded!; } })() : '';
  const sessionChat = Boolean(activeSession);
  const isMine = ['learn', 'history', 'practice', 'notebooks', 'library'].includes(routeKey);
  // Legacy tool pages, session answers and the provider/usage overlays need the
  // original workspace stylesheets; the Lantern surfaces load without them.
  const needsLegacyCss = !isMine || sessionChat || Boolean(dialog && !['search', 'appearance', 'layout'].includes(dialog));
  const activeSummary = sessionChat ? summaries.find(session => session.id === activeSession) : undefined;

  const [compact, setCompact] = useState(false);
  const [compactExpanded, setCompactExpanded] = useState(false);
  const [railWidth, setRailWidth] = useState(252);
  const [resizing, setResizing] = useState(false);
  const [narrow, setNarrow] = useState(false);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [notebookMenu, setNotebookMenu] = useState(false);
  const [nativeSetup, setNativeSetup] = useState<'required' | 'complete' | 'storage-error' | null>(null);
  const [needsOnboarding, setNeedsOnboarding] = useState(false);
  const [dustReveal, setDustReveal] = useState(false);
  const notebookMenuRef = useRef<HTMLDivElement>(null);
  const dragging = useRef<{ startX: number; startWidth: number } | null>(null);
  const pinned = layout === 'library' || layout === 'compact' || layout === 'inset';
  const usesDrawer = narrow || !pinned;
  const compactRail = !usesDrawer && (layout === 'compact' ? !compactExpanded : compact);
  const toggleRail = useCallback(() => {
    if (layout === 'compact') setCompactExpanded(value => !value);
    else {
      setCompact(!compact);
      try { localStorage.setItem('pagelm-rail-compact', compact ? '0' : '1'); } catch {}
    }
  }, [layout, compact]);
  const drawerTrigger = useRef<HTMLDivElement>(null);

  const closeDrawer = useCallback(() => {
    setDrawerOpen(false);
    requestAnimationFrame(() => drawerTrigger.current?.querySelector('button')?.focus({ preventScroll: true }));
  }, []);

  useEffect(() => {
    setDrawerOpen(false);
    setNotebookMenu(false);
  }, [layout, destination]);

  const gated = setupRequired || nativeSetup === 'required' || nativeSetup === 'storage-error' || needsOnboarding;

  useEffect(() => {
    try {
      setCompact(localStorage.getItem('pagelm-rail-compact') === '1');
      const saved = Number(localStorage.getItem('pagelm-rail-w'));
      if (Number.isFinite(saved) && saved >= 208 && saved <= 344) setRailWidth(Math.min(336, saved));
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
        if (usesDrawer) {
          if (drawerOpen) closeDrawer();
          else setDrawerOpen(true);
        } else toggleRail();
      } else if (event.key === 'Escape') {
        if (notebookMenu) setNotebookMenu(false);
        else if (drawerOpen) closeDrawer();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [status, gated, openDialog, notebookMenu, drawerOpen, usesDrawer, toggleRail, closeDrawer]);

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

  useEffect(() => {
    try { setNeedsOnboarding(localStorage.getItem('pagelm-onboarding-v2') !== 'done'); } catch {}
  }, []);

  const finishSetup = useCallback(() => {
    try { localStorage.setItem('pagelm-onboarding-v2', 'done'); } catch {}
    setNeedsOnboarding(false);
    setupComplete();
    setDustReveal(true);
  }, [setupComplete]);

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
    if (compactRail || usesDrawer) return;
    dragging.current = { startX: event.clientX, startWidth: railWidth };
    setResizing(true);
    event.currentTarget.setPointerCapture(event.pointerId);
  };
  const onResizeMove = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (!dragging.current) return;
    const next = Math.max(208, Math.min(336, dragging.current.startWidth + event.clientX - dragging.current.startX));
    setRailWidth(next);
  };
  const onResizeEnd = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (!dragging.current) return;
    const next = Math.round(Math.max(208, Math.min(336, railWidth)));
    dragging.current = null;
    setResizing(false);
    setRailWidth(next);
    try { event.currentTarget.releasePointerCapture(event.pointerId); } catch {}
    try { localStorage.setItem('pagelm-rail-w', String(next)); } catch {}
  };
  const resetRailWidth = useCallback(() => {
    setRailWidth(252);
    try { localStorage.setItem('pagelm-rail-w', '252'); } catch {}
  }, []);

  const bgInkHex = resolveAccentHex(prefs);

  if (gated) {
    return (
      <div
        className="lm-app lm-gate workspace-surface first-run"
        style={{ '--lm-bg-ink': bgInkHex, '--lm-ember': '#e5e5e8' } as CSSProperties}
      >
        <LegacyStyles />
        <SetupPage onComplete={finishSetup} onNativeComplete={() => setNativeSetup('complete')} />
      </div>
    );
  }

  if (focus) {
    return (
      <div className="lm-app lm-focus">
        <LegacyStyles />
        <main id="main" tabIndex={-1} className="lm-focus__main">{children}</main>
        <button type="button" className="lm-focus__exit" onClick={() => setFocus(false)}>
          <X size={14} strokeWidth={1.6} /> Exit focus
        </button>
      </div>
    );
  }

  const style = {
    '--lm-bg-ink': bgInkHex,
    '--lm-ember': routeAccents[routeKey] ?? '#e5e5e8',
    '--lm-rail-w': `${compactRail ? 66 : railWidth}px`,
  } as CSSProperties;

  const isSessionPath = Boolean(
    pathname && (pathname.startsWith('/workspace/chat') || pathname.startsWith('/workspace/sessions/')),
  );
  const home = routeKey === 'learn' && !sessionChat && !encoded;
  // The artwork stage lives on the Home landing only. Chat and every other
  // workspace route render on plain #000000 with no background artwork.
  const isHighFocus = sessionChat || isSessionPath || !home;
  const showStage = status !== 'error' && !isHighFocus && pathname === '/';
  const title = home ? 'Home'
    : sessionChat ? (activeSummary?.title || 'Session')
    : (routeLabels[routeKey as keyof typeof routeLabels] ?? 'PageLM');

  const isCurrent = (item: (typeof destinations)[number]) => item.route === 'learn'
    ? home
    : item.route === 'history'
      ? routeKey === 'history' || sessionChat
      : (item.match as readonly string[]).includes(routeKey);

  const rail = (
    <div className={`lm-rail${compactRail ? ' lm-rail--compact' : ''}`}>
      <div className="lm-rail__top">
        <button type="button" className="lm-rail__brand" onClick={() => go('learn')} aria-label="PageLM home">
          <Wordmark />
        </button>
        {usesDrawer ? (
          <Button type="button" variant="ghost" size="icon" className="size-9 rounded-lg" aria-label="Close navigation" onClick={closeDrawer}>
            <X size={17} strokeWidth={1.6} />
          </Button>
        ) : (
          <button
            type="button"
            className="lm-iconbtn lm-rail__collapse max-[900px]:!hidden"
            aria-label={compactRail ? 'Expand sidebar' : 'Collapse sidebar'}
            aria-expanded={!compactRail}
            aria-controls="lm-rail-body"
            title={compactRail ? 'Expand sidebar (Ctrl/⌘ B)' : 'Collapse sidebar (Ctrl/⌘ B)'}
            onClick={toggleRail}
          >
            <WorkspaceIcon name="panel" size={17} />
          </button>
        )}
      </div>

      <div id="lm-rail-body" className="lm-rail__body">
      <div className="lm-rail__actions">
        <Button type="button" size="sm" className="lm-rail__create" aria-label="New session" title="New session" onClick={startSession}>
          <WorkspaceIcon name="plus" size={17} />
          <span className="lm-navrow__label">New session</span>
        </Button>
        <Button type="button" size="icon" variant="outline" className="lm-rail__find" aria-label="Search workspace" title="Search workspace" onClick={() => { setDrawerOpen(false); openDialog('search'); }}>
          <WorkspaceIcon name="search" size={16} />
        </Button>
      </div>
      <nav className="lm-rail__nav" aria-label="Workspace">
        {!compactRail && <p className="lm-rail__section-head">Workspace</p>}
        <SharedLayoutBg as="ul" className="lm-rail__primary" pillClassName="lm-rail__hover" inset={0}>
          {destinations.map(item => {
            const active = isCurrent(item);
            return (
              <li key={item.route}>
                <button
                  type="button"
                  className={`lm-navrow${active ? ' is-active' : ''}`}
                  aria-current={active ? 'page' : undefined}
                  aria-label={item.label}
                  title={compactRail ? item.label : undefined}
                  onClick={() => go(item.route)}
                >
                  <WorkspaceIcon name={item.icon} size={16} />
                  <span className="lm-navrow__label">{item.label}</span>
                </button>
              </li>
            );
          })}
        </SharedLayoutBg>
        <div role="group" aria-label="Study tools" className="lm-rail__tools">
          {!compactRail && <p className="lm-rail__section-head">Study tools</p>}
          <ul>
            {studyDestinations.map(item => {
              const active = routeKey === item.route;
              return (
                <li key={item.route}>
                  <button
                    type="button"
                    className={`lm-navrow${active ? ' is-active' : ''}`}
                    aria-current={active ? 'page' : undefined}
                    aria-label={item.label}
                  title={compactRail ? item.label : undefined}
                    onClick={() => go(item.route)}
                  >
                    <WorkspaceIcon name={item.icon} size={16} />
                    <span className="lm-navrow__label">{item.label}</span>
                  </button>
                </li>
              );
            })}
          </ul>
        </div>
      </nav>

      {!compactRail && summaries.length > 0 && (
        <section className="lm-rail__sessions" aria-label="Recent sessions">
          <div className="flex items-center justify-between gap-2 px-2.5 pb-2 text-xs font-medium text-[var(--lm-ink-soft)]">
            <span>Recent sessions</span>
            <div className="flex items-center gap-1">
              <button
                type="button"
                className="inline-flex size-6 items-center justify-center rounded-md text-[var(--lm-ink-faint)] transition-colors hover:bg-[var(--lm-hover)] hover:text-[var(--lm-ink)]"
                onClick={() => { setDrawerOpen(false); openDialog('search'); }}
                aria-label="Search sessions"
                title="Search sessions"
              >
                <WorkspaceIcon name="search" size={13} />
              </button>
              <button
                type="button"
                className="inline-flex size-6 items-center justify-center rounded-md text-[var(--lm-ink-faint)] transition-colors hover:bg-[var(--lm-hover)] hover:text-[var(--lm-ink)]"
                onClick={() => go('history')}
                aria-label="All sessions"
                title="All sessions"
              >
                <WorkspaceIcon name="right" size={13} />
              </button>
            </div>
          </div>
          <ul>
            {summaries.slice(0, 8).map(session => (
              <li key={session.id}>
                <button
                  type="button"
                  className={`lm-sessionrow${session.id === activeSession ? ' is-active' : ''}`}
                  aria-current={session.id === activeSession ? 'page' : undefined}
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
        </section>
      )}

      </div>

      <div className="lm-rail__foot">
        {!compactRail && (
          <div className="lm-nb" ref={notebookMenuRef}>
            <button
              type="button"
              className="lm-nb__button"
              aria-haspopup="listbox"
              aria-expanded={notebookMenu}
              onClick={() => setNotebookMenu(value => !value)}
            >
              <span className="lm-nb__cover" aria-hidden="true"><WorkspaceIcon name="book" size={15} /></span>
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
        <div className="lm-rail__utilities">
          <button type="button" className="lm-navrow" onClick={() => { setDrawerOpen(false); openDialog('appearance'); }} aria-label="Settings" title="Settings">
            <WorkspaceIcon name="settings" size={16} />
            <span className="lm-navrow__label">Settings</span>
          </button>
          <button type="button" className="lm-iconbtn" onClick={() => { setDrawerOpen(false); openDialog('layout'); }} aria-label="Change navigation layout" title="Change navigation layout">
            <WorkspaceIcon name="panel" size={16} />
          </button>
        </div>
      </div>

      {!compactRail && !usesDrawer && (
        <div
          className="lm-rail__resize"
          role="separator"
          aria-orientation="vertical"
          aria-label="Resize sidebar"
          aria-valuemin={208}
          aria-valuemax={336}
          aria-valuenow={railWidth}
          tabIndex={0}
          onKeyDown={event => {
            if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
            event.preventDefault();
            const amount = event.shiftKey ? 24 : 12;
            setRailWidth(width => {
              const next = Math.max(208, Math.min(336, width + (event.key === 'ArrowRight' ? amount : -amount)));
              try { localStorage.setItem('pagelm-rail-w', String(next)); } catch {}
              return next;
            });
          }}
          onPointerDown={onResizeStart}
          onPointerMove={onResizeMove}
          onPointerUp={onResizeEnd}
          onPointerCancel={onResizeEnd}
          onDoubleClick={resetRailWidth}
          aria-valuetext={`${Math.round(railWidth)} pixels`}
          title="Drag to resize · double-click to reset"
        />
      )}
    </div>
  );

  return (
    <PlannerReminders ready={ready}>
      <NativeShellBridge title={title}>
        <SoundProvider enabled={prefs.sound} volume={0.6}>
        <div
          className="lm-app lm-shell"
          style={style}
          data-layout={layout}
          data-railing={resizing ? 'true' : undefined}
          data-motion={prefs.motion ? undefined : 'off'}
        >
          <link rel="stylesheet" href={`/assets/workspace/areas/shadcn.css?v=${workspace_asset_version}`} />
          {!gated && <link rel="stylesheet" href={`/assets/workspace/ui-kit.css?v=${workspace_asset_version}`} />}
          <link rel="stylesheet" href={`/assets/workspace/fonts.css?v=${workspace_asset_version}`} />
          <link rel="stylesheet" href={`/assets/workspace/utilities.css?v=${workspace_asset_version}`} />
          {needsLegacyCss && <LegacyStyles />}
          <LowResourceController />
          <PwaRuntimeController />

          <a href="#main" className="lm-skip">Skip to content</a>

          {usesDrawer ? (
            <MotionConfig reducedMotion={lite || !prefs.motion ? 'always' : 'user'}>
              <Drawer open={drawerOpen} onOpenChange={open => { if (!open) closeDrawer(); }} side="left"
                ariaLabel="Workspace navigation" labels={{ close: 'Dismiss navigation' }}
                className="lm-navigation-drawer"
                backdropClassName="bg-[var(--lm-void)]/65 backdrop-blur-none">
                <div id="rail" className="h-full min-h-0">{rail}</div>
              </Drawer>
            </MotionConfig>
          ) : (
            <aside className="lm-side" id="rail" aria-label="Navigation">{rail}</aside>
          )}

          <div className="lm-workspace" inert={usesDrawer && drawerOpen}>
            <header className="lm-topbar">
              <div className="lm-topbar__left">
                {usesDrawer && (
                  <div ref={drawerTrigger} className="flex shrink-0">
                    <HamburgerMenu
                      variant="duo"
                      open={drawerOpen}
                      onOpenChange={open => { if (open && ready) setDrawerOpen(true); }}
                      size={20}
                      rounded
                      className="lm-iconbtn"
                      disabled={!ready}
                      aria-label="Open navigation"
                      aria-haspopup="dialog"
                      aria-controls={drawerOpen ? 'rail' : undefined}
                    />
                  </div>
                )}
                {home && usesDrawer && <Wordmark />}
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
                <Button type="button" variant="ghost" size="icon" className="size-9 rounded-lg" disabled={!ready}
                  onClick={() => openDialog('search')} aria-label="Search" title="Search (Ctrl/⌘ K)" aria-keyshortcuts="Control+k Meta+k">
                  <WorkspaceIcon name="search" size={17} />
                </Button>
                <Button type="button" variant="ghost" size="icon" className="size-9 rounded-lg" disabled={!ready}
                  aria-label="Navigation layout" title="Navigation layout" onClick={() => openDialog('layout')}>
                  <WorkspaceIcon name="panel" size={17} />
                </Button>
                {!home && <Button type="button" variant="outline" size="sm" className="h-9 rounded-lg text-sm" disabled={!ready}
                  aria-label="New chat" title="New chat" onClick={startSession}>
                  <WorkspaceIcon name="plus" size={16} />
                  <span className="max-[530px]:hidden">New chat</span>
                </Button>}
              </div>
            </header>

            <main
              id="main"
              tabIndex={-1}
              className="lm-stage"
              data-route={routeKey}
              data-high-focus={isHighFocus ? 'true' : undefined}
            >
              {showStage && (
                <div
                  className={`lm-stage__art${prefs.backdrop === 'color-dither' || prefs.backdrop === 'full-color' ? ' lm-stage__art--color' : ''}`}
                  data-finish={prefs.backdrop}
                  aria-hidden="true"
                >
                  <BackgroundStage
                    key={`${prefs.backdrop}-${prefs.art}-${home ? 'home' : 'quiet'}`}
                    backdrop={prefs.backdrop}
                    art={prefs.art}
                    colorScene={prefs.art}
                    accentHex={bgInkHex}
                    intensity={home ? prefs.intensity : Math.min(prefs.intensity, 56)}
                    ditherStrength={home ? prefs.ditherStrength : Math.min(prefs.ditherStrength, 62)}
                    drift={prefs.drift}
                    motion={prefs.motion && !lite}
                    lite={lite}
                    quiet={!home}
                    showPen={home && prefs.showPen && (prefs.backdrop === 'dither' || prefs.backdrop === 'dither-amoled')}
                    customSrc={customBg?.src ?? null}
                  />
                  {!home && <div className="lm-stage__scrim" />}
                </div>
              )}
              {status !== 'error'
                ? <FocusTimerProvider ready={ready} toast={toast}>
                    <div className={`lm-view${isMine ? '' : ' lm-view--legacy'}${sessionChat ? ' lm-view--session' : ''}${isHighFocus ? ' lm-view--focus-black' : ''}`} key={sessionChat ? 'session' : home ? 'home' : routeKey}>
                      {children}
                    </div>
                  </FocusTimerProvider>
                : <div className="lm-boot" role="alert">
                    <p>The workspace could not load.</p>
                    <button type="button" className="lm-btn" onClick={retry}>Retry</button>
                  </div>}
            </main>
            {layout === 'dock' && (
              <nav className="lm-floatnav" aria-label="Quick navigation">
                <MotionConfig reducedMotion={lite || !prefs.motion ? 'always' : 'user'}>
                  <Dock size={36} className="isolate border-solid bg-[var(--lm-panel)] shadow-none backdrop-blur-none">
                    {destinations.map(item => (
                      <DockItem key={item.route} active={isCurrent(item)} aria-label={item.label}
                        className="hover:bg-accent aria-pressed:text-[var(--lm-ember)]" onClick={() => go(item.route)}>
                        <WorkspaceIcon name={item.icon} size={17} />
                      </DockItem>
                    ))}
                    <DockSeparator />
                    <DockItem aria-label="Settings" className="hover:bg-accent" onClick={() => openDialog('appearance')}>
                      <WorkspaceIcon name="settings" size={17} />
                    </DockItem>
                  </Dock>
                </MotionConfig>
              </nav>
            )}
            {layout === 'islands' && (
              <nav className="lm-floatnav lm-floatnav--islands" aria-label="Quick navigation">
                {[destinations.slice(0, 4), destinations.slice(4)].map((group, index) => (
                  <div className="lm-floatnav__group" key={group[0].route}>
                    {group.map(item => (
                      <button key={item.route} type="button" className="lm-floatnav__item" aria-current={isCurrent(item) ? 'page' : undefined} aria-label={item.label} title={item.label} onClick={() => go(item.route)}>
                        <WorkspaceIcon name={item.icon} size={17} />
                      </button>
                    ))}
                    {index === 1 && (
                      <button type="button" className="lm-floatnav__item" aria-label="Settings" title="Settings" onClick={() => openDialog('appearance')}>
                        <WorkspaceIcon name="settings" size={17} />
                      </button>
                    )}
                  </div>
                ))}
              </nav>
            )}
          </div>

          <CommandMenu open={dialog === 'search'} onClose={closeDialog} />
          <SettingsSheet open={dialog === 'appearance' || dialog === 'layout'} showLayout={dialog === 'layout'} onClose={closeDialog} />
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
          {dustReveal && home && <DitherDustReveal reduce={lite || !prefs.motion} onDone={() => setDustReveal(false)} />}
          <noscript>JavaScript is required to use PageLM.</noscript>
        </div>
        </SoundProvider>
      </NativeShellBridge>
    </PlannerReminders>
  );
}
