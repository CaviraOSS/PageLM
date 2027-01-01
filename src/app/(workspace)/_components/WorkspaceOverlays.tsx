'use client';

import { useEffect, useRef, useState, useSyncExternalStore, type ReactNode } from 'react';
import { MotionConfig } from 'motion/react';
import { Icon } from './Icon';
import BackgroundSettings from './BackgroundSettings';
import { studioLabRoutes, workspaceRoutes } from './routes';
import { chatLoaders, layouts, useWorkspace, workspaceColors, type DialogName, type Preferences } from './WorkspaceProvider';
import type { useWorkspaceFont } from './useWorkspaceFont';
import { PerformanceTelemetrySection } from './LowResourceController';
import PwaInstallBanner from './PwaInstallBanner';
import { shouldStartTour } from '../../../../scripts/studio-ui/tour-policy.mjs';
import { CommandPalette, type CommandItem } from './ui-kit/components/motion/command-palette';
import { MorphingModal } from './ui-kit/components/motion/morphing-modal';
import { Tabs, TabsList, TabsTrigger } from './ui-kit/components/motion/tabs';
import { AnimatedToastStack } from './ui-kit/components/motion/animated-toast-stack';
import { useAnimatedToastStack } from './ui-kit/components/motion/animated-toast-stack/use-animated-toast-stack';
import { Card } from './ui-kit/components/motion/card';
import { RadioGroup, RadioGroupItem } from './ui-kit/components/motion/radio';
import { RangeSlider } from './ui-kit/components/motion/range-slider';
import { ColorSelector, ColorSelectorItem, ColorSelectorLabel, ColorSelectorList } from './ui-kit/components/motion/color-selector';
import { Select } from './ui-kit/components/wensity/select';
import { Switch } from './ui-kit/components/wensity/switch';
import { BottomSheet } from './ui-kit/components/motion/bottom-sheet';

export const studioLabRouteLabels: Record<keyof typeof studioLabRoutes, string> = {
  simulations: 'Simulations Lab',
  slides: 'Slide Studio',
  infographics: 'Infographic Studio',
  whiteboard: 'Whiteboard',
  'concept-atlas': 'Concept Atlas',
  assignments: 'Assignment Studio',
  courses: 'Course Builder',
  viva: 'Viva Studio',
  'math-lab': 'Math Lab',
  'answer-evaluator': 'Answer Evaluator',
  'code-lab': 'Code Lab',
  collab: 'Collaboration & Classrooms',
};

const routeSearchKeywords: Record<string, string> = {
  simulations: 'Virtual Lab & Graph Studio · Physics Chemistry Math CS interactive simulations',
  slides: 'Slide Studio · PowerPoint PPTX HTML Markdown presentation deck',
  infographics: 'Infographic Studio · Visual poster timeline blueprint matrix SVG PNG',
  whiteboard: 'Whiteboard · Infinite canvas diagram freehand sketch sticky cards',
  'concept-atlas': 'Concept Atlas · Cross-source knowledge graph prerequisites mastery',
  assignments: 'Assignment Studio · Problem sets worksheets rubric grading key',
  courses: 'Course Builder · Multi-week syllabus curriculum modules schedule',
  viva: 'Viva Studio · Oral exam defense Socratic examiner spoken rubric',
  'math-lab': 'Math Lab · Symbolic calculus algebra matrix linear systems solver',
  'answer-evaluator': 'Answer Evaluator · Handwritten OCR rubric partial-credit grading',
  'code-lab': 'Code Lab · Sandboxed coding exercises test runner complexity',
  collab: 'Collaboration & Classrooms · Study groups shared decks multiplayer quiz voice rooms',
};

export const routeLabels: Record<keyof typeof workspaceRoutes, string> = {
  learn: 'Chat', notebooks: 'Notebooks', history: 'Sessions', library: 'Sources', practice: 'Studio', cards: 'Flashcards',
  quiz: 'Practice quiz', notes: 'SmartNotes', report: 'Report', video: 'Video overview',
  learning: 'Learning profile', exam: 'ExamLab', planner: 'Homework planner', podcast: 'Podcast',
  mindmap: 'Mind map', debate: 'Debate', companion: 'Study companion', transcript: 'Voice transcribe', models: 'AI models',
  ...studioLabRouteLabels,
} as Record<keyof typeof workspaceRoutes, string>;

const titles: Record<DialogName, string> = {
  appearance: 'Settings', layout: 'Navigation layout', search: 'Search workspace', models: 'AI models',
  model: 'Switch model', instructions: 'Instructions', usage: 'Usage', cost: 'Cost', tour: 'Welcome to PageLM',
  'chat-studio': 'Studio shortcuts',
  memory: 'LongMemory',
};

const settingsTabs = [
  ['appearance', 'Appearance'], ['models', 'AI models'], ['instructions', 'Instructions'], ['usage', 'Usage'], ['cost', 'Cost'],
] as const;

const tourKey = 'pagelm.workspace-tour.v1';

function LayoutSettings() {
  const { layout, setPreferences, closeDialog, dialog } = useWorkspace();
  return <RadioGroup value={layout} aria-label="Navigation layout" className="react-layout-choices"
    onValueChange={value => { setPreferences({ layout: value as typeof layout }); if (dialog === 'layout') closeDialog(); }}>
    {layouts.map(([key, label, description]) => <Card key={key} interactive selected={key === layout} className="react-layout-card">
      <RadioGroupItem value={key} label={label} description={description} />
    </Card>)}
  </RadioGroup>;
}

function Appearance({ font }: { font: ReturnType<typeof useWorkspaceFont> }) {
  const { prefs, setPreferences, openDialog, toast } = useWorkspace();
  return <div className="react-appearance">
    <section><h3>Navigation layout</h3><LayoutSettings /></section>
    <BackgroundSettings />
    <section className="react-appearance-controls">
      <div className="react-appearance-field react-appearance-accent">
        <span className="react-appearance-label">Accent color</span>
        <ColorSelector value={prefs.color} name="pagelm-accent"
          onValueChange={value => setPreferences({ color: value as Preferences['color'] })} className="react-accent-picker">
          <ColorSelectorLabel className="sr-only">Accent color</ColorSelectorLabel>
          <ColorSelectorList>
            {Object.entries(workspaceColors).map(([color, rgb]) => <ColorSelectorItem key={color} value={color}
              color={`rgb(${rgb.join(' ')})`} label={color[0].toUpperCase() + color.slice(1)} />)}
          </ColorSelectorList>
        </ColorSelector>
      </div>
      <div className="react-appearance-field react-appearance-intensity">
        <span className="react-appearance-label">Edge tint · {prefs.intensity}%</span>
        <RangeSlider value={prefs.intensity} min={0} max={100} step={1} showTicks={false} aria-label="Edge tint intensity"
          formatValueText={value => `${value}%`} onValueChange={value => setPreferences({ intensity: value })} />
      </div>
      <Select label="Performance" value={prefs.performance} selectSize="sm"
        options={[{ value: 'auto', label: 'Auto' }, { value: 'full', label: 'Full' }, { value: 'lite', label: 'Lite' }]}
        onValueChange={value => setPreferences({ performance: value as Preferences['performance'] })} />
      <Select label="Answer loader" value={prefs.loader} selectSize="sm"
        options={chatLoaders.map(([value, label]) => ({ value, label }))}
        onValueChange={value => setPreferences({ loader: value as Preferences['loader'] })} />
      <Switch label="Interface motion" checked={prefs.motion} onCheckedChange={motion => setPreferences({ motion })} switchSize="sm" />
      <Switch label="Focus blackout" checked={prefs.focus} onCheckedChange={focus => setPreferences({ focus })} switchSize="sm" />
    </section>
    <section className="react-font-settings"><h3>Workspace font</h3>
      <p>{font.name ? `${font.name} · ${font.saved ? 'saved locally' : 'this session'}` : 'OPSans if installed; Inter fallback'}</p>
      <label>Import font <input type="file" accept=".ttf,.otf,.woff,.woff2" onChange={event => {
        const file = event.target.files?.[0];
        event.target.value = '';
        if (file) void font.importFont(file).then(() => toast('Font loaded.'), () => toast('Could not load this font.'));
      }} /></label>
      {font.name && <button type="button" className="chat-link" onClick={() => { font.resetFont(); toast('Using system OPSans or Inter.'); }}>Reset font</button>}
    </section>
    <PerformanceTelemetrySection />
    <PwaInstallBanner onToast={toast} />
    <button type="button" className="chat-link" data-action="workspace-tour" onClick={() => openDialog('tour')}>Replay workspace tour</button>
  </div>;
}

type SourceEntry = { key: string; label: string; detail: string; destination: string; query?: URLSearchParams };

function useSearchItems() {
  const { chat, navigate, notebooks } = useWorkspace();
  const summaries = useSyncExternalStore(chat.subscribe, chat.getSummaries, chat.getServerSummaries);
  const [sources, setSources] = useState<SourceEntry[]>([]);
  useEffect(() => {
    const controller = new AbortController();
    void fetch('/tasks', { cache: 'no-store', signal: controller.signal }).then(async response => {
      if (!response.ok) return;
      const data = await response.json() as { tasks?: { title: string; files?: { id: string; originalName: string }[] }[] };
      if (!controller.signal.aborted) setSources(data.tasks?.flatMap(task => task.files?.map(file => ({
        key: `source-${file.id}`, label: file.originalName, detail: `Source · ${task.title}`,
        destination: 'library', query: new URLSearchParams({ q: file.originalName }),
      })) ?? []) ?? []);
    }).catch(() => {});
    return () => controller.abort();
  }, []);

  const pages: SourceEntry[] = Object.entries(routeLabels).map(([destination, label]) => ({
    key: destination, destination, label,
    detail: destination === 'collab' ? 'Collaboration' : Object.hasOwn(studioLabRoutes, destination) ? 'Studio Lab' : 'Workspace',
  }));

  return [
    ...pages.map(entry => ({
      id: entry.key,
      label: entry.label,
      group: 'Pages',
      hint: entry.detail,
      keywords: routeSearchKeywords[entry.key]?.split(/[·\s]+/).filter(Boolean),
      onSelect: () => navigate(entry.destination),
    })),
    ...notebooks.map(item => ({
      id: 'nb-' + item.id,
      label: item.title,
      group: 'Notebooks',
      hint: item.subject ?? undefined,
      onSelect: () => navigate('notebooks/' + encodeURIComponent(item.id)),
    })),
    ...summaries.map(item => ({
      id: item.id,
      label: item.title,
      group: 'Sessions',
      onSelect: () => navigate('learn/' + encodeURIComponent(item.id)),
    })),
    ...sources.map(entry => ({
      id: entry.key,
      label: entry.label,
      group: 'Sources',
      hint: entry.detail,
      onSelect: () => navigate(entry.destination, entry.query),
    })),
  ] satisfies CommandItem[];
}

const steps = [
  ['Start a chat', 'Ask a question, choose how you want it answered, or attach notes for context.'],
  ['Find your study materials', 'Sessions keep your previous chats. Sources lists your uploaded study materials.'],
  ['Explore Studio', 'Turn a topic into a practice quiz, flashcards, Mind map, SmartNotes or podcast.'],
  ['Make it yours', 'Use Search to find a page from anywhere. In Settings, connect models and choose the layout or appearance.'],
] as const;

function Tour() {
  const { closeDialog } = useWorkspace();
  const [page, setPage] = useState(0);
  return <section className="react-tour" onKeyDown={event => {
    if (event.key === 'ArrowRight') setPage(value => Math.min(steps.length - 1, value + 1));
    if (event.key === 'ArrowLeft') setPage(value => Math.max(0, value - 1));
  }}>
    <p>Step {page + 1} of {steps.length}</p>
    <div aria-live="polite"><h3>{steps[page][0]}</h3><p>{steps[page][1]}</p></div>
    <footer>
      <button type="button" className="chat-link" onClick={closeDialog}>Skip tour</button>
      {page > 0 && <button type="button" className="chat-link" onClick={() => setPage(page - 1)}>Back</button>}
      <button type="button" className="chat-link" onClick={() => page === steps.length - 1 ? closeDialog() : setPage(page + 1)}>
        {page === steps.length - 1 ? 'Finish' : 'Next'}
      </button>
    </footer>
  </section>;
}

function StudioShortcuts() {
  const { studioTopic, navigate } = useWorkspace();
  const tools = [
    ['cards', 'card', 'purple'], ['quiz', 'quiz', 'teal'], ['notes', 'notes', 'amber'],
    ['slides', 'slides', 'blue'], ['infographics', 'infographics', 'rose'], ['whiteboard', 'whiteboard', 'green'],
    ['simulations', 'globe', 'teal'], ['math-lab', 'math', 'amber'], ['code-lab', 'code', 'blue'],
    ['viva', 'viva', 'violet'], ['answer-evaluator', 'evaluator', 'green'], ['concept-atlas', 'atlas', 'purple'],
    ['assignments', 'assignments', 'amber'], ['courses', 'courses', 'teal'], ['collab', 'collab', 'blue'],
    ['report', 'file', 'blue'], ['video', 'play', 'rose'], ['mindmap', 'map', 'green'],
    ['podcast', 'audio', 'violet'], ['debate', 'learn', 'silver'], ['exam', 'clock', 'blue'],
    ['planner', 'folder', 'amber'], ['companion', 'focus', 'teal'], ['transcript', 'mic', 'violet'],
  ] as const;
  return <>
    {studioTopic && <p className="react-studio-topic">Topic: {studioTopic}</p>}
    <div className="react-studio-shortcuts">
      {tools.map(([route, icon, color], index) => <button key={route} className="chat-link" type="button"
        data-chat-studio-route={route} data-route-color={color} data-initial-focus={index === 0 || undefined}
        onClick={() => navigate(route, studioTopic ? new URLSearchParams({ topic: studioTopic }) : undefined)}>
        <Icon name={icon} size={17} />{(routeLabels as Record<string, string>)[route] ?? route}
      </button>)}
    </div>
  </>;
}

function MemorySettings() {
  const { chat, toast } = useWorkspace();
  const [enabled, setEnabled] = useState(() => {
    try { return localStorage.getItem('pagelm-access-memory') !== 'false'; } catch { return true; }
  });
  const [busy, setBusy] = useState(false);
  return <div className="react-appearance">
    <p>LongMemory remembers questions from this session so answers can draw on relevant past questions.</p>
    <Switch label="Remember questions" checked={enabled} data-initial-focus onCheckedChange={checked => {
      setEnabled(checked);
      try { localStorage.setItem('pagelm-access-memory', String(checked)); } catch {}
    }} />
    <button type="button" className="chat-link" disabled={busy} onClick={async () => {
      if (chat.hasPending()) return toast('Wait for your active chat to finish before clearing memory.');
      if (!confirm('Clear all remembered questions for this session?')) return;
      setBusy(true);
      try {
        const result = await fetch('/memory', { method: 'DELETE' });
        if (result.status === 409) return toast('Wait for your active chat to finish before clearing memory.');
        toast(result.ok ? 'Memory cleared.' : 'Could not clear memory.');
      } catch { toast('Could not clear memory.'); }
      finally { setBusy(false); }
    }}>Clear memory</button>
  </div>;
}

function SettingsTabs({ name }: { name: DialogName }) {
  const { openDialog } = useWorkspace();
  return <Tabs value={name} variant="segment" onValueChange={value => openDialog(value as DialogName)} className="react-settings-tabs pui-settings-tabs" data-workspace-dialog={`workspace-dialog-${name}`}>
    <TabsList>
      {settingsTabs.map(([key, label]) => <TabsTrigger key={key} value={key}>{label}</TabsTrigger>)}
    </TabsList>
  </Tabs>;
}

function Toasts() {
  const { notification } = useWorkspace();
  const { toasts, showToast, dismissToast } = useAnimatedToastStack();
  const previous = useRef('');
  useEffect(() => {
    if (notification && notification !== previous.current) {
      showToast({ title: notification, status: 'neutral', duration: 3200 });
    }
    previous.current = notification;
  }, [notification, showToast]);
  return <AnimatedToastStack toasts={toasts} onDismiss={dismissToast} position="bottom-right" />;
}

export default function WorkspaceOverlays({ font, renderSettings }: {
  font: ReturnType<typeof useWorkspaceFont>;
  renderSettings: (name: DialogName) => ReactNode;
}) {
  const { dialog, openDialog, closeDialog, ready, setupRequired, prefs, lite } = useWorkspace();
  const started = useRef(false);
  const searchItems = useSearchItems();
  useEffect(() => {
    let seen = false;
    try { seen = localStorage.getItem(tourKey) === 'done'; } catch {}
    if (dialog || started.current || !shouldStartTour({ ready, setupOpen: setupRequired, seen })) return;
    started.current = true;
    openDialog('tour');
  }, [dialog, openDialog, ready, setupRequired]);
  useEffect(() => {
    if (dialog === 'tour') try { localStorage.setItem(tourKey, 'done'); } catch {}
  }, [dialog]);

  const [narrow, setNarrow] = useState(false);
  useEffect(() => {
    const media = matchMedia('(max-width: 740px)');
    const sync = () => setNarrow(media.matches);
    sync();
    media.addEventListener('change', sync);
    return () => media.removeEventListener('change', sync);
  }, []);
  const settingsActive = dialog !== null && settingsTabs.some(([key]) => key === dialog);
  const body = dialog === null || dialog === 'search' ? null
    : dialog === 'appearance' ? <Appearance font={font} />
    : dialog === 'layout' ? <LayoutSettings />
    : dialog === 'tour' ? <Tour />
    : dialog === 'chat-studio' ? <StudioShortcuts />
    : dialog === 'memory' ? <MemorySettings />
    : renderSettings(dialog);

  return <MotionConfig reducedMotion={lite || !prefs.motion ? 'always' : 'user'}>
    <div className="pagelm-ui" data-workspace-overlays="">
      <CommandPalette
        items={searchItems}
        shortcut="k"
        placeholder="Search sessions, sources and tools"
        emptyMessage="No matching sessions, sources or tools."
        recent="pagelm-command-recent"
        open={dialog === 'search'}
        onOpenChange={open => open ? openDialog('search') : closeDialog()}
      />
      {narrow && dialog !== null && dialog !== 'search' ? (
        <BottomSheet
          open
          onOpenChange={open => { if (!open) closeDialog(); }}
          snapPoints={[0.9]}
          className="pui-sheet bg-[#050507]"
        >
          <div className="pui-dialog-body" data-workspace-dialog={`workspace-dialog-${dialog}`}>
            <header className="pui-dialog-head">
              <h2>{titles[dialog]}</h2>
              <button type="button" className="pui-icon-btn" aria-label="Close dialog" onClick={closeDialog}>
                <Icon name="close" size={18} />
              </button>
            </header>
            {settingsActive && <SettingsTabs name={dialog} />}
            <div className="pui-dialog-scroll">{body}</div>
          </div>
        </BottomSheet>
      ) : (
        <MorphingModal
          viewId={dialog === 'search' ? null : dialog}
          onClose={closeDialog}
          placement="center"
          ariaLabel={dialog && dialog !== 'search' ? titles[dialog] : undefined}
          className="pui-dialog flex max-h-[min(88dvh,860px)] max-w-[min(760px,calc(100vw-24px))] flex-col rounded-[22px] border-white/10 bg-[#050507]"
        >
          <div className="pui-dialog-body" data-workspace-dialog={dialog ? `workspace-dialog-${dialog}` : undefined}>
            <header className="pui-dialog-head">
              <h2>{dialog && dialog !== 'search' ? titles[dialog] : ''}</h2>
              <button type="button" className="pui-icon-btn" aria-label="Close dialog" onClick={closeDialog}>
                <Icon name="close" size={18} />
              </button>
            </header>
            {settingsActive && dialog && <SettingsTabs name={dialog} />}
            <div className="pui-dialog-scroll">{body}</div>
          </div>
        </MorphingModal>
      )}
      <Toasts />
    </div>
  </MotionConfig>;
}
