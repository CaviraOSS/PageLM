'use client';

import { useEffect, useId, useRef, useState, useSyncExternalStore, type ReactNode } from 'react';
import { Icon } from './Icon';
import { paintMaterial } from './material';
import { studioLabRoutes, workspaceRoutes } from './routes';
import { chatLoaders, layouts, useWorkspace, workspaceColors, type DialogName, type Preferences } from './WorkspaceProvider';
import type { useWorkspaceFont } from './useWorkspaceFont';
import { fuzzySearchAsync, fuzzySearchSync } from './client-compute';
import { PerformanceTelemetrySection } from './LowResourceController';
import PwaInstallBanner from './PwaInstallBanner';
import { shouldStartTour } from '../../../../scripts/studio-ui/tour-policy.mjs';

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

function WorkspaceDialog({ name, children, close }: { name: DialogName; children: ReactNode; close: () => void }) {
  const target = useRef<HTMLDialogElement>(null);
  const title = useId();
  useEffect(() => {
    const dialog = target.current;
    if (!dialog) return;
    const trigger = document.activeElement;
    dialog.showModal();
    const initial = dialog.querySelector<HTMLElement>('[data-initial-focus]');
    initial?.focus();
    return () => {
      dialog.close();
      if (trigger instanceof HTMLElement && trigger.isConnected) trigger.focus({ preventScroll: true });
    };
  }, []);
  return <dialog className={`react-workspace-dialog workspace-dialog-${name}`} ref={target} aria-labelledby={title}
    onCancel={event => { event.preventDefault(); close(); }}
    onClick={event => {
      if (event.currentTarget !== event.target) return;
      const rect = event.currentTarget.getBoundingClientRect();
      if (event.clientX < rect.left || event.clientX > rect.right || event.clientY < rect.top || event.clientY > rect.bottom) close();
    }}
    onKeyDown={event => {
      if (event.key !== 'Tab') return;
      const nodes = Array.from(event.currentTarget.querySelectorAll<HTMLElement>(
        'a[href],button:not(:disabled),input:not(:disabled),select:not(:disabled),textarea:not(:disabled),[tabindex="0"]',
      )).filter(node => node.tabIndex >= 0 && node.getClientRects().length > 0);
      const first = nodes[0], last = nodes.at(-1);
      if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last?.focus(); }
      else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first?.focus(); }
    }}>
    <header className="react-dialog-head">
      <h2 id={title}>{titles[name]}</h2>
      <button type="button" className="chat-square" aria-label="Close dialog" onClick={close}><Icon name="close" size={19} /></button>
    </header>
    {children}
  </dialog>;
}

function LayoutSettings() {
  const { layout, setPreferences, closeDialog, dialog } = useWorkspace();
  return <div className="react-layout-choices">
    {layouts.map(([key, label, description]) => <button key={key} type="button" aria-pressed={key === layout}
      onClick={() => { setPreferences({ layout: key }); if (dialog === 'layout') closeDialog(); }}>
      <strong>{label}</strong><small>{description}</small>
    </button>)}
  </div>;
}

function MaterialPreview({ kind, color }: { kind: string; color: string }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  useEffect(() => { if (canvas.current) paintMaterial(canvas.current, kind, 0, 0.8, color, true); }, [kind, color]);
  return <canvas ref={canvas} width={160} height={54} aria-hidden="true" />;
}

function Appearance({ font }: { font: ReturnType<typeof useWorkspaceFont> }) {
  const { prefs, setPreferences, openDialog, toast } = useWorkspace();
  return <div className="react-appearance">
    <section><h3>Navigation layout</h3><LayoutSettings /></section>
    <section><h3>Background material</h3>
      <div className="react-material-choices">{(['dither', 'glass', 'grain', 'hybrid'] as const).map(kind => <button type="button" key={kind}
        aria-pressed={kind === prefs.material} onClick={() => setPreferences({ material: kind })}>
        <MaterialPreview kind={kind} color={prefs.color} /><span>{kind}</span>
      </button>)}</div>
    </section>
    <section className="react-appearance-controls">
      <label>Accent color<select value={prefs.color} onChange={event => setPreferences({ color: event.target.value as Preferences['color'] })}>
        {Object.keys(workspaceColors).map(color => <option key={color} value={color}>{color[0].toUpperCase() + color.slice(1)}</option>)}
      </select></label>
      <label>Edge tint · {prefs.intensity}%<input type="range" min="0" max="100" value={prefs.intensity} onChange={event => setPreferences({ intensity: Number(event.target.value) })} /></label>
      <label>Performance<select value={prefs.performance} onChange={event => setPreferences({ performance: event.target.value as Preferences['performance'] })}>
        <option value="auto">Auto</option><option value="full">Full</option><option value="lite">Lite</option>
      </select></label>
      <label>Answer loader<select value={prefs.loader} onChange={event => setPreferences({ loader: event.target.value as Preferences['loader'] })}>
        {chatLoaders.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
      </select></label>
      <label><input type="checkbox" checked={prefs.motion} onChange={event => setPreferences({ motion: event.target.checked })} /> Animate material</label>
      <label><input type="checkbox" checked={prefs.focus} onChange={event => setPreferences({ focus: event.target.checked })} /> Focus blackout</label>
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

type SearchResult = { key: string; label: string; detail: string; keywords?: string; destination: string; query?: URLSearchParams };
function Search() {
  const { chat, navigate, notebooks } = useWorkspace();
  const summaries = useSyncExternalStore(chat.subscribe, chat.getSummaries, chat.getServerSummaries);
  const [value, setValue] = useState('');
  const [active, setActive] = useState(0);
  const [sources, setSources] = useState<SearchResult[]>([]);
  const [workerIndices, setWorkerIndices] = useState<number[] | null>(null);
  const field = useId();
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
  const entries: SearchResult[] = [
    { key: 'home', label: 'Home', detail: 'Workspace', destination: 'learn' },
    ...Object.entries(routeLabels).filter(([key]) => key !== 'learn').map(([destination, label]) => ({
      key: destination,
      destination,
      label,
      detail: destination === 'collab' ? 'Collaboration' : Object.hasOwn(studioLabRoutes, destination) ? 'Studio Lab' : 'Workspace',
      keywords: routeSearchKeywords[destination],
    })),
    ...notebooks.map(item => ({ key: 'nb-' + item.id, label: item.title, detail: item.subject ? 'Notebook · ' + item.subject : 'Notebook', destination: 'notebooks/' + encodeURIComponent(item.id) })),
    ...summaries.map(item => ({ key: item.id, label: item.title, detail: 'Session', destination: 'learn/' + encodeURIComponent(item.id) })),
    ...sources,
  ];
  useEffect(() => {
    const trimmed = value.trim();
    if (!trimmed || entries.length < 48) {
      setWorkerIndices(null);
      return;
    }
    let cancelled = false;
    const candidates = entries.map(entry => ({
      id: entry.key,
      text: entry.label,
      secondary: entry.keywords ? `${entry.detail} ${entry.keywords}` : entry.detail,
    }));
    void fuzzySearchAsync(candidates, trimmed, 40).then(matches => {
      if (!cancelled) setWorkerIndices(matches.map(match => match.index));
    });
    return () => { cancelled = true; };
  }, [value, notebooks.length, summaries.length, sources.length]);

  const shown = (() => {
    const trimmed = value.trim();
    if (!trimmed) return entries.slice(0, 40);
    if (workerIndices && entries.length >= 48) {
      return workerIndices.map(idx => entries[idx]).filter((item): item is SearchResult => Boolean(item));
    }
    const syncMatches = fuzzySearchSync(
      entries.map(entry => ({
        id: entry.key,
        text: entry.label,
        secondary: entry.keywords ? `${entry.detail} ${entry.keywords}` : entry.detail,
      })),
      trimmed,
      40,
    );
    return syncMatches.map(match => entries[match.index]).filter((item): item is SearchResult => Boolean(item));
  })();
  const selected = shown[Math.min(active, Math.max(0, shown.length - 1))];
  return <div className="react-workspace-search">
    <label className="chat-sr" htmlFor={field}>Search sessions, sources and tools</label>
    <input id={field} type="search" role="combobox" aria-expanded="true" aria-controls={`${field}-results`}
      aria-activedescendant={selected ? `${field}-${selected.key}` : undefined} data-initial-focus
      placeholder="Search sessions, sources and tools" value={value} onChange={event => { setValue(event.target.value); setActive(0); }}
      onKeyDown={event => {
        if (event.key === 'Enter' && selected) { event.preventDefault(); navigate(selected.destination, selected.query); }
        else if (shown.length && ['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(event.key)) {
          event.preventDefault();
          const index = event.key === 'Home' ? 0 : event.key === 'End' ? shown.length - 1
            : (active + (event.key === 'ArrowDown' ? 1 : shown.length - 1)) % shown.length;
          setActive(index);
          document.getElementById(`${field}-${shown[index].key}`)?.scrollIntoView({ block: 'nearest' });
        }
      }} />
    <ul id={`${field}-results`} role="listbox" aria-label="Search results">
      {shown.map(item => <li id={`${field}-${item.key}`} key={item.key} role="option" aria-selected={selected === item}>
        <button type="button" tabIndex={-1} onClick={() => navigate(item.destination, item.query)}><span>{item.label}</span><small>{item.detail}</small></button>
      </li>)}
    </ul>
    {!shown.length && <p role="status">No matching sessions, sources or tools.</p>}
  </div>;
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
    <label><input type="checkbox" checked={enabled} data-initial-focus onChange={event => {
      setEnabled(event.target.checked);
      try { localStorage.setItem('pagelm-access-memory', String(event.target.checked)); } catch {}
    }} /> Remember questions</label>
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

export default function WorkspaceOverlays({ font, renderSettings }: {
  font: ReturnType<typeof useWorkspaceFont>;
  renderSettings: (name: DialogName) => ReactNode;
}) {
  const { dialog, notification, openDialog, closeDialog, ready, setupRequired } = useWorkspace();
  const started = useRef(false);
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
  return <>
    {dialog && <WorkspaceDialog name={dialog} close={closeDialog}>
      {settingsTabs.some(([key]) => key === dialog) && <nav className="react-settings-tabs" aria-label="Settings sections">{settingsTabs.map(([key, label]) =>
        <button key={key} type="button" aria-current={dialog === key ? 'page' : undefined} onClick={() => openDialog(key)}>{label}</button>)}</nav>}
      {dialog === 'appearance' ? <Appearance font={font} /> : dialog === 'layout' ? <LayoutSettings /> : dialog === 'search' ? <Search />
        : dialog === 'tour' ? <Tour /> : dialog === 'chat-studio' ? <StudioShortcuts /> : dialog === 'memory' ? <MemorySettings /> : renderSettings(dialog)}
    </WorkspaceDialog>}
    <div id="toast" className="react-workspace-toast" role="status" aria-live="polite" hidden={!notification}>{notification}</div>
  </>;
}
