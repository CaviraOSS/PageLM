'use client';

import { useEffect, useState, useSyncExternalStore, type CSSProperties, type ReactNode } from 'react';
import { workspace_asset_version } from '../_runtime/assets.generated';
import { Rail, WorkspaceBar, MobileNav, StudyDock, IslandStack, IslandMobile, type NavigationModel } from './Navigation';
import { useHomeWallpaper, wallpaperStyle } from './home-wallpaper';
import backgroundStyles from '../../../../styles/workspace/backgrounds.module.css';
import WorkspaceOverlays, { routeLabels } from './WorkspaceOverlays';
import { WorkspaceProvider, useWorkspace, layouts, workspaceColors } from './WorkspaceProvider';
import { useWorkspaceFont } from './useWorkspaceFont';
import SetupPage from './SetupPage';
import { workspaceRoutes, type WorkspaceRoute } from './routes';
import { FocusTimerProvider } from '../workspace/learning-profile/FocusTimer';
import { PlannerReminders } from '../workspace/planner/PlannerReminders';
import { ModelPicker, ProviderSettings } from './ProviderSettings';
import SettingsTools from './SettingsTools';
import LowResourceController from './LowResourceController';
import NativeShellBridge from './NativeShellBridge';
import { PwaRuntimeController } from './PwaInstallBanner';
import DitherLayer from './DitherLayer';
import { platform } from '../../../modules/platform';
import { StatusPill } from './ui-kit/components/orbui/status-pill';
import { Spinner } from './ui-kit/components/wensity/spinner';
import { Alert } from './ui-kit/components/wensity/alert';
import { Button } from './ui-kit/components/wensity/button';

const asset_url = (path: string) => path + '?v=' + workspace_asset_version;

export default function WorkspaceShell({ children }: { children: ReactNode }) {
  return <WorkspaceProvider><WorkspaceChrome>{children}</WorkspaceChrome></WorkspaceProvider>;
}

function WorkspaceChrome({ children }: { children: ReactNode }) {
  const { destination, navigate, layout, prefs, focus, lite, status, retry, setupRequired, setupComplete,
    dialog, openDialog, closeDialog, contextOpen, setContextOpen, chat, ready, toast, activeNotebook } = useWorkspace();
  const font = useWorkspaceFont();
  const wallpaper = useHomeWallpaper();
  const summaries = useSyncExternalStore(chat.subscribe, chat.getSummaries, chat.getServerSummaries);
  const [routeKey, encoded] = destination.split('/');
  const route = Object.hasOwn(workspaceRoutes, routeKey) ? routeKey as WorkspaceRoute : 'learn';
  let active = '';
  if (route === 'learn' && encoded) try { active = decodeURIComponent(encoded); } catch {}
  const sourceCount = useSyncExternalStore(chat.subscribe, () => active ? chat.read(active).documents.length : 0, () => 0);
  const [sidebar, setSidebar] = useState('');
  const [compact, setCompact] = useState(false);
  const [narrow, setNarrow] = useState(false);
  const [keyboardHeight, setKeyboardHeight] = useState(0);
  const [settingsProvider, setSettingsProvider] = useState<string>();
  const [nativeSetup, setNativeSetup] = useState<'required' | 'complete' | 'storage-error' | null>(null);
  const nativeGate = nativeSetup === 'required' || nativeSetup === 'storage-error';
  const gated = setupRequired || nativeGate;
  const drawer = narrow || layout === 'dock' || layout === 'islands';
  const sidebarOpen = drawer && sidebar === `${layout}/${destination}`;
  const closeSidebar = () => setSidebar('');
  const sessionChat = Boolean(active);
  const showBackground = !gated && !focus && !sessionChat;
  const homeWallpaper = showBackground && route === 'learn' ? wallpaper : null;
  const surface = ['workspace-surface', sessionChat ? 'session-chat' : '', focus ? 'focus-mode' : '',
    lite ? 'perf-lite' : '', prefs.motion ? '' : 'optical-still', gated ? 'first-run' : ''].filter(Boolean).join(' ');
  const shellClasses = [`nav-${layout}`, sidebarOpen ? 'sidebar-open' : '', compact && !drawer ? 'rail-compact' : '', keyboardHeight ? 'keyboard' : ''].filter(Boolean).join(' ');
  const color = workspaceColors[prefs.color].join(',');
  const style = { '--optical-rgb': color, '--podcast-accent': `rgb(${color})`, '--optical-intensity': prefs.intensity / 100 } as CSSProperties;
  const current = summaries.find(session => session.id === active);
  const navigation: NavigationModel = {
    layout, layoutName: layouts.find(option => option[0] === layout)?.[1] ?? 'Workspace', route,
    tab: ['learn', 'notebooks', 'library', 'history', 'practice', 'cards', 'quiz', 'notes', 'collab'].includes(route) ? route : 'practice',
    title: route === 'learn' ? current?.title ?? (sessionChat ? 'Session' : 'Home') : (routeLabels as Record<string, string>)[route] ?? 'Studio',
    onHome: route === 'learn' && !sessionChat, active, contextOpen, sidebarOpen, sources: sourceCount,
    activeNotebookTitle: activeNotebook?.title,
    activeNotebookId: activeNotebook?.id,
    sessions: summaries.map(session => ({ id: session.id, title: session.title, when: new Date(session.at).toLocaleDateString() })),
    go: next => { closeSidebar(); navigate(next); },
    openSession: id => { closeSidebar(); navigate(`learn/${encodeURIComponent(id)}`); },
    action: name => {
      if (name === 'settings') { closeSidebar(); setSettingsProvider(undefined); openDialog('appearance'); }
      else if (name === 'layout' || name === 'search') { closeSidebar(); openDialog(name); }
      else if (name === 'context-toggle') setContextOpen(!contextOpen);
      else if (name === 'sidebar-toggle') {
        if (drawer) setSidebar(sidebarOpen ? '' : `${layout}/${destination}`);
        else setCompact(value => !value);
      } else if (name === 'home' || name === 'new') {
        closeSidebar();
        if (name === 'new') chat.startDraft();
        navigate('learn');
        if (name === 'new' && !narrow) requestAnimationFrame(() => document.getElementById('prompt')?.focus());
      }
    },
  };

  useEffect(() => {
    let cancelled = false;
    void platform.setup.status().then(state => {
      if (!cancelled) setNativeSetup(state ? state.state : null);
    }).catch(() => {});
    return () => { cancelled = true; };
  }, []);
  useEffect(() => {
    const media = matchMedia('(max-width: 740px)');
    const resize = () => { setNarrow(media.matches); setSidebar(''); };
    resize();
    media.addEventListener('change', resize);
    const viewport = window.visualViewport;
    const syncKeyboard = () => {
      const element = document.activeElement;
      const editing = element instanceof HTMLInputElement || element instanceof HTMLTextAreaElement;
      setKeyboardHeight(viewport && media.matches && editing && innerHeight - viewport.height > 100 ? Math.round(viewport.height) : 0);
    };
    viewport?.addEventListener('resize', syncKeyboard);
    document.addEventListener('focusin', syncKeyboard);
    document.addEventListener('focusout', syncKeyboard);
    return () => {
      media.removeEventListener('change', resize);
      viewport?.removeEventListener('resize', syncKeyboard);
      document.removeEventListener('focusin', syncKeyboard);
      document.removeEventListener('focusout', syncKeyboard);
    };
  }, []);
  useEffect(() => {
    if (status !== 'ready' || gated) return;
    function keyboard(event: KeyboardEvent) {
      if (event.defaultPrevented || event.isComposing) return;
      if (event.key === 'Escape' && !dialog) {
        if (sidebarOpen) setSidebar('');
        else if (contextOpen) setContextOpen(false);
      }
    }
    window.addEventListener('keydown', keyboard);
    return () => window.removeEventListener('keydown', keyboard);
  }, [status, gated, dialog, contextOpen, sidebarOpen, openDialog, setContextOpen]);
  useEffect(() => {
    if (!sidebarOpen) return;
    const trigger = document.activeElement;
    const rail = document.getElementById('rail');
    rail?.querySelector('button')?.focus();
    return () => { if (trigger instanceof HTMLElement && trigger.isConnected) trigger.focus({ preventScroll: true }); };
  }, [sidebarOpen]);

  useEffect(() => {
    if (!ready || typeof window === 'undefined') return;
    const params = new URLSearchParams(window.location.search);
    if (params.get('new') === '1') {
      chat.startDraft();
      navigate('learn');
      requestAnimationFrame(() => document.getElementById('prompt')?.focus());
    }
  }, [ready, chat, navigate]);

  return (
    <PlannerReminders ready={ready}><NativeShellBridge title={navigation.title}><div className={surface} style={style}>
      <LowResourceController />
      <PwaRuntimeController />
      <link rel="stylesheet" href={asset_url("/assets/workspace/fonts.css")} />
      <link rel="stylesheet" href={asset_url("/assets/workspace/style.css")} />
      <link rel="stylesheet" href={asset_url("/assets/workspace/amoled.css")} />
      <link rel="stylesheet" href={asset_url("/assets/workspace/vendor/studio-ui.css")} />
      <link rel="stylesheet" href={asset_url("/assets/workspace/refine.css")} />
      <link rel="stylesheet" href={asset_url("/assets/workspace/areas/studio.css")} />
      <link rel="stylesheet" href={asset_url("/assets/workspace/areas/notes-planner.css")} />
      <link rel="stylesheet" href={asset_url("/assets/workspace/areas/smartnotes.css")} />
      <link rel="stylesheet" href={asset_url("/assets/workspace/areas/practice.css")} />
      <link rel="stylesheet" href={asset_url("/assets/workspace/areas/podcast.css")} />
      <link rel="stylesheet" href={asset_url("/assets/workspace/areas/notes-react.css")} />
      <link rel="stylesheet" href={asset_url("/assets/workspace/areas/study-tools.css")} />
      <link rel="stylesheet" href={asset_url("/assets/workspace/areas/react.css")} />

      <div className={`app ${shellClasses}`}>
        <button
          className="sidebar-scrim"
          type="button"
          onClick={closeSidebar}
          aria-label="Close navigation"
          hidden={!sidebarOpen}
        />
        {!gated && (
          <aside className="library-rail" id="rail">
            <Rail model={navigation} />
          </aside>
        )}
        {!gated && (
          <nav className="island-stack pagelm-ui" aria-label="Workspace navigation">
            <IslandStack model={navigation} />
          </nav>
        )}

        <div className="main-shell" inert={drawer && sidebarOpen}>
          {!gated && (
            <header className="workspace-bar pagelm-ui">
              <WorkspaceBar model={navigation} />
            </header>
          )}
          <main id="main" tabIndex={-1} className={backgroundStyles.backdrop}
            data-background={showBackground ? prefs.material : undefined} data-wallpaper={homeWallpaper ? 'home' : undefined}
            style={homeWallpaper ? wallpaperStyle(homeWallpaper) : undefined}>
            {showBackground && !homeWallpaper && (
              <DitherLayer mode={prefs.material} color={prefs.color} intensity={prefs.intensity} lite={lite} />
            )}
            {gated ? <SetupPage onComplete={setupComplete} onNativeComplete={() => setNativeSetup('complete')} /> : status === 'ready' ? <FocusTimerProvider ready={ready} toast={toast}>{children}</FocusTimerProvider> :
              <section className="react-workspace-status" role={status === 'error' ? 'alert' : 'status'}>
                {status === 'error'
                  ? <Alert variant="error" title="The workspace could not load."
                      action={<Button type="button" variant="default" size="sm" onClick={retry}>Retry</Button>} />
                  : <StatusPill size="md" active label="Loading workspace" icon={<Spinner variant="ring" size="sm" tone="neutral" />} />}
              </section>}
          </main>
          {!gated && (
            <nav className="mobile-nav pagelm-ui" aria-label="Primary navigation">
              <MobileNav model={navigation} />
            </nav>
          )}
          {!gated && (
            <nav className="study-dock pagelm-ui" id="studyDock" aria-label="Dock navigation">
              <StudyDock model={navigation} />
            </nav>
          )}
          {!gated && (
            <nav className="island-mobile pagelm-ui" aria-label="Island navigation">
              <IslandMobile model={navigation} />
            </nav>
          )}
        </div>
      </div>

      {!nativeGate && <WorkspaceOverlays font={font} renderSettings={name => name === 'models' ? <ProviderSettings initialProvider={settingsProvider} onComplete={setupComplete} />
        : name === 'model' ? <ModelPicker onSelect={closeDialog} onManage={provider => {
          setSettingsProvider(provider);
          openDialog('models');
        }} /> : name === 'instructions' || name === 'usage' || name === 'cost' ? <SettingsTools section={name} /> : null} />}
      <noscript>JavaScript is required to use PageLM.</noscript>
    </div></NativeShellBridge></PlannerReminders>
  );
}
