'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ArrowRight } from 'lucide-react';
import { toolGlyph } from '../_studio/tool-glyphs';
import { FileTree, FileTreeFolder, FileTreeFile } from '../../_components/ui-kit/components/motion/file-tree';
import { MorphingSearch, type MorphingSearchItem } from '../../_components/ui-kit/components/motion/morphing-search';
import SavedArtifactsPanel from '../../_components/SavedArtifactsPanel';
import './studio-hub.css';

export type StudioModel = {
  title?: string;
  go: (route: string) => void;
  openTour: () => void;
  activeNotebookId?: string;
};

type StudioCategory = 'Create' | 'Study' | 'STEM' | 'Assessment' | 'Planning';

type StudioTool = {
  route: string;
  label: string;
  description: string;
  category: StudioCategory;
  icon: string;
};

const STUDIO_TOOLS: StudioTool[] = [
  { route: 'notes', label: 'SmartNotes', description: 'Designed study guides generated from a topic, notes or sources', category: 'Create', icon: 'notes' },
  { route: 'slides', label: 'Slide Studio', description: 'Presentation decks with formulas, diagrams and .pptx / HTML export', category: 'Create', icon: 'slides' },
  { route: 'infographics', label: 'Infographic Studio', description: 'Vector posters, timelines, blueprints and comparison matrices', category: 'Create', icon: 'infographics' },
  { route: 'podcast', label: 'Podcast', description: 'Two-voice audio lessons you can listen to with live transcripts', category: 'Create', icon: 'wave' },
  { route: 'whiteboard', label: 'Whiteboard', description: 'Infinite canvas for sketching diagrams and concept cards', category: 'Create', icon: 'board' },
  { route: 'video', label: 'Video overview', description: 'Narrated visual storyboard built from your material', category: 'Create', icon: 'film' },
  { route: 'report', label: 'Report', description: 'Structured briefings, study guides and FAQs from sources', category: 'Create', icon: 'report' },

  { route: 'cards', label: 'Flashcards', description: 'Tactile card stacks with FSRS spaced repetition, cloze and occlusion', category: 'Study', icon: 'cards' },
  { route: 'quiz', label: 'Practice quiz', description: 'Multiple-choice knowledge checks with worked explanations', category: 'Study', icon: 'quiz' },
  { route: 'mindmap', label: 'Mind map', description: 'Interactive concept map you can pan, zoom and edit', category: 'Study', icon: 'map' },
  { route: 'transcript', label: 'Voice transcribe', description: 'Turn lectures or voice recordings into structured study material', category: 'Study', icon: 'mic' },
  { route: 'debate', label: 'Debate', description: 'Argue both sides of a thesis to sharpen reasoning', category: 'Study', icon: 'debate' },

  { route: 'simulations', label: 'Simulations Lab', description: 'Interactive physics, chemistry, biology and math simulations', category: 'STEM', icon: 'atom' },
  { route: 'math-lab', label: 'Math Lab', description: 'Symbolic calculus, equation and linear algebra solver with steps', category: 'STEM', icon: 'sigma' },
  { route: 'code-lab', label: 'Code Lab', description: 'Sandboxed coding exercises, tests and complexity walkthroughs', category: 'STEM', icon: 'code' },
  { route: 'concept-atlas', label: 'Concept Atlas', description: 'Cross-source knowledge graph of dependencies and prerequisites', category: 'STEM', icon: 'constellation' },

  { route: 'exam', label: 'ExamLab', description: 'Timed practice papers with local presets and post-exam review', category: 'Assessment', icon: 'exam' },
  { route: 'viva', label: 'Viva Studio', description: 'Oral defense rehearsal with a Socratic examiner and rubric', category: 'Assessment', icon: 'viva' },
  { route: 'assignments', label: 'Assignment Studio', description: 'Problem sets, worksheets and marking keys from sources', category: 'Assessment', icon: 'rubric' },
  { route: 'answer-evaluator', label: 'Answer Evaluator', description: 'Grade written answers against an explicit rubric', category: 'Assessment', icon: 'mark' },

  { route: 'planner', label: 'Homework planner', description: 'Schedule study blocks around deadlines and exam dates', category: 'Planning', icon: 'calendar' },
  { route: 'courses', label: 'Course Builder', description: 'Organise multi-week syllabi and source-grounded modules', category: 'Planning', icon: 'stack' },
  { route: 'companion', label: 'Study companion', description: 'Run a focused guided session with active prompts', category: 'Planning', icon: 'companion' },
  { route: 'learning', label: 'Learning profile', description: 'Mastery signals, study streaks and strongest topics', category: 'Planning', icon: 'chart' },
  { route: 'collab', label: 'Collaboration & Classrooms', description: 'Study groups, shared decks, classrooms and live sessions', category: 'Planning', icon: 'collab' },
];

const studioGroups: { id: string; label: StudioCategory }[] = [
  { id: 'create', label: 'Create' },
  { id: 'study', label: 'Study' },
  { id: 'stem', label: 'STEM' },
  { id: 'assessment', label: 'Assessment' },
  { id: 'planning', label: 'Planning' },
];

const LAST_TOOL_KEY = 'pagelm-studio-last-tool';
const USAGE_STORAGE_KEY = 'pagelm-studio-usage-v1';

type RecentCreation = { id: string; title: string; kindLabel: string; route: string; updatedAt: number };

const ARTIFACT_ROUTE_MAP: Record<string, { route: string; label: string }> = {
  smartnotes: { route: 'notes', label: 'SmartNotes' },
  flashcards: { route: 'cards', label: 'Flashcards' },
  quiz: { route: 'quiz', label: 'Practice quiz' },
  mindmap: { route: 'mindmap', label: 'Mind map' },
  podcast: { route: 'podcast', label: 'Podcast' },
  report: { route: 'report', label: 'Report' },
  video: { route: 'video', label: 'Video' },
  exam: { route: 'exam', label: 'ExamLab' },
};

function readUsageCounts(): Record<string, number> {
  try {
    const raw = localStorage.getItem(USAGE_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {};
    return Object.fromEntries(
      Object.entries(parsed).filter(([, value]) => typeof value === 'number' && value > 0),
    ) as Record<string, number>;
  } catch {
    return {};
  }
}

function recordUsage(route: string) {
  try {
    localStorage.setItem(LAST_TOOL_KEY, route);
    const next = readUsageCounts();
    next[route] = (next[route] ?? 0) + 1;
    localStorage.setItem(USAGE_STORAGE_KEY, JSON.stringify(next));
  } catch {}
}

function formatShortDate(ms: number): string {
  if (!Number.isFinite(ms) || ms <= 0) return '';
  try {
    return new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric' }).format(new Date(ms));
  } catch {
    return '';
  }
}

function ToolIcon({ route, icon, size = 16 }: { route: string; icon: string; size?: number }) {
  const Glyph = toolGlyph(route, icon);
  return <Glyph size={size} stroke={1.7} aria-hidden />;
}

export default function StudioPage({ model }: { model: StudioModel }) {
  const [selected, setSelected] = useState(STUDIO_TOOLS[0].route);
  const [recent, setRecent] = useState<RecentCreation[]>([]);
  const [recentLoaded, setRecentLoaded] = useState(false);
  const detailRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    try {
      const last = localStorage.getItem(LAST_TOOL_KEY);
      if (last && STUDIO_TOOLS.some(tool => tool.route === last)) setSelected(last);
      else {
        const mostUsed = Object.entries(readUsageCounts()).sort((a, b) => b[1] - a[1])[0]?.[0];
        if (mostUsed && STUDIO_TOOLS.some(tool => tool.route === mostUsed)) setSelected(mostUsed);
      }
    } catch {}
  }, []);

  useEffect(() => {
    let alive = true;
    const loadRecent = async () => {
      const notebook = model.activeNotebookId ? `&notebookId=${encodeURIComponent(model.activeNotebookId)}` : '';
      const [artRes, slidesRes, infoRes] = await Promise.allSettled([
        fetch(`/api/v1/artifacts?limit=6${notebook}`, { cache: 'no-store' }).then(r => (r.ok ? r.json() : null)),
        fetch('/api/v1/studios/slides', { cache: 'no-store' }).then(r => (r.ok ? r.json() : null)),
        fetch('/api/v1/studios/infographics', { cache: 'no-store' }).then(r => (r.ok ? r.json() : null)),
      ]);
      const merged: RecentCreation[] = [];
      if (artRes.status === 'fulfilled' && artRes.value && Array.isArray(artRes.value.artifacts)) {
        for (const a of artRes.value.artifacts as Array<{ id?: string; kind?: string; title?: string; updatedAt?: number; createdAt?: number }>) {
          if (!a?.id || !a?.title) continue;
          const mapped = ARTIFACT_ROUTE_MAP[a.kind ?? ''] ?? { route: 'notes', label: a.kind || 'Artifact' };
          merged.push({ id: `art:${a.id}`, title: a.title, kindLabel: mapped.label, route: mapped.route, updatedAt: Number(a.updatedAt || a.createdAt || 0) });
        }
      }
      if (slidesRes.status === 'fulfilled' && slidesRes.value && Array.isArray(slidesRes.value.decks)) {
        for (const deck of slidesRes.value.decks.slice(0, 4) as Array<{ id?: string; title?: string; updatedAt?: number; createdAt?: number }>) {
          if (!deck?.id || !deck?.title) continue;
          merged.push({ id: `slide:${deck.id}`, title: deck.title, kindLabel: 'Slide deck', route: `/workspace/slides?id=${encodeURIComponent(deck.id)}`, updatedAt: Number(deck.updatedAt || deck.createdAt || 0) });
        }
      }
      if (infoRes.status === 'fulfilled' && infoRes.value && Array.isArray(infoRes.value.infographics)) {
        for (const info of infoRes.value.infographics.slice(0, 4) as Array<{ id?: string; title?: string; updatedAt?: number; createdAt?: number }>) {
          if (!info?.id || !info?.title) continue;
          merged.push({ id: `inf:${info.id}`, title: info.title, kindLabel: 'Infographic', route: `/workspace/infographics?id=${encodeURIComponent(info.id)}`, updatedAt: Number(info.updatedAt || info.createdAt || 0) });
        }
      }
      merged.sort((a, b) => b.updatedAt - a.updatedAt);
      if (alive) {
        setRecent(merged.slice(0, 5));
        setRecentLoaded(true);
      }
    };
    void loadRecent();
    return () => { alive = false; };
  }, [model.activeNotebookId]);

  const openTool = useCallback((route: string) => {
    recordUsage(route);
    model.go(route);
  }, [model]);

  const selectTool = useCallback((value: string) => {
    if (!STUDIO_TOOLS.some(tool => tool.route === value)) return;
    setSelected(value);
    try { localStorage.setItem(LAST_TOOL_KEY, value); } catch {}
    if (typeof window !== 'undefined' && window.matchMedia('(max-width: 840px)').matches) {
      requestAnimationFrame(() => detailRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }));
    }
  }, []);

  const searchItems = useMemo<MorphingSearchItem[]>(() => STUDIO_TOOLS.map(tool => {
    const Glyph = toolGlyph(tool.route, tool.icon);
    return {
      id: tool.route,
      title: tool.label,
      description: tool.description,
      keywords: [tool.category, tool.route],
      icon: Glyph as unknown as MorphingSearchItem['icon'],
    };
  }), []);

  const tool = STUDIO_TOOLS.find(item => item.route === selected) ?? STUDIO_TOOLS[0];

  return (
    <div data-react-studio="" className="st-hub st-dir pagelm-ui">
      <header className="st-dir__bar studio-toolbar">
        <h1 className="st-dir__title">{model.title ?? 'Studio'}</h1>
        <span id="studioToolCount" className="st-dir__count">{STUDIO_TOOLS.length} tools</span>
        <span className="st-dir__spacer" aria-hidden="true" />
        <div id="studioToolSearch" className="st-dir__search">
          <MorphingSearch
            items={searchItems}
            placeholder="Search tools"
            shortcut=""
            emptyMessage="No studio tool matches that search."
            onSelect={item => openTool(item.id)}
          />
        </div>
        <button type="button" className="st-dir__tour" data-studio-tour="" onClick={model.openTour}>Tour</button>
      </header>

      <div className="st-dir__body studio-hub-grid">
        <aside className="st-dir__index studio-filters" data-studio-category="all" aria-label="Studio directory">
          <FileTree
            value={selected}
            onValueChange={selectTool}
            defaultExpandedIds={studioGroups.map(group => group.id)}
            ariaLabel="Studio tools"
            className="st-dir__tree"
          >
            {studioGroups.map(group => (
              <FileTreeFolder key={group.id} value={group.id} name={group.label}>
                {STUDIO_TOOLS.filter(item => item.category === group.label).map(item => (
                  <FileTreeFile
                    key={item.route}
                    value={item.route}
                    name={item.label}
                    icon={<ToolIcon route={item.route} icon={item.icon} />}
                  />
                ))}
              </FileTreeFolder>
            ))}
          </FileTree>
        </aside>

        <div className="st-dir__panels">
          <section ref={detailRef} className="st-dir__detail studio-hub-card" aria-live="polite">
            <header className="st-detail__head">
              <span className="st-detail__icon studio-hub-icon" aria-hidden="true">
                <ToolIcon route={tool.route} icon={tool.icon} size={26} />
              </span>
              <div className="st-detail__copy">
                <p className="st-detail__category">{tool.category}</p>
                <h2 className="st-detail__name">{tool.label}</h2>
                <p className="st-detail__desc">{tool.description}</p>
              </div>
            </header>

            <div className="st-detail__actions">
              <button
                type="button"
                className="st-launch"
                data-studio-tool=""
                data-route={tool.route}
                onClick={() => openTool(tool.route)}
              >
                <span>Open {tool.label}</span>
                <ArrowRight size={16} strokeWidth={1.8} aria-hidden="true" />
              </button>
            </div>

            <section className="st-recent" aria-label="Recent creations">
              <h3>Recent creations</h3>
              {recent.length > 0 ? (
                <ul>
                  {recent.map(item => (
                    <li key={item.id}>
                      <button type="button" onClick={() => model.go(item.route)}>
                        <span className="st-recent__title">{item.title}</span>
                        <span className="st-recent__meta">
                          {item.kindLabel}
                          {formatShortDate(item.updatedAt) ? ` · ${formatShortDate(item.updatedAt)}` : ''}
                        </span>
                      </button>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="st-recent__none">
                  {recentLoaded ? 'Nothing created yet. Open a tool above to make your first artifact.' : 'Loading recent creations…'}
                </p>
              )}
            </section>
          </section>

          {model.activeNotebookId && (
            <SavedArtifactsPanel key={model.activeNotebookId} notebookId={model.activeNotebookId} />
          )}
        </div>
      </div>
    </div>
  );
}
