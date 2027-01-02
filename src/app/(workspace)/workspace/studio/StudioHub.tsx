'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ArrowUpRight, Search, Users, X } from 'lucide-react';
import { useWorkspace } from '../../_components/WorkspaceProvider';
import ToolGlyph, { type GlyphKind } from '../../_design/ToolGlyph';
import { ButtonGroup, ButtonGroupItem } from '@/components/pagelm/button-group';
import { Heading } from '@/components/pagelm/typography';
import { EmptyState } from '@/components/pagelm/empty-state';
import { Badge, IconTile, Meter, PageFrame, PageHeader, SectionHeading, StatChip, accentStyle } from '@/components/pagelm/page-kit';
import './studio-hub.css';

type StudioCategory = 'Creative' | 'Study' | 'STEM' | 'Assessment' | 'Planning';

type StudioTool = {
  route: string;
  label: string;
  description: string;
  category: StudioCategory;
  glyph: GlyphKind | 'collab';
};

interface PreviewFlashcard {
  id: string;
  question: string;
  answer: string;
  tag: string;
  due: number | null;
}

interface RecentCreation {
  id: string;
  title: string;
  kindLabel: string;
  route: string;
  updatedAt: number;
}

const STUDIO_TOOLS: StudioTool[] = [
  // Creative (7)
  { route: 'notes', label: 'SmartNotes', description: 'Designed study guides generated from a topic, notes or sources', category: 'Creative', glyph: 'notes' },
  { route: 'slides', label: 'Slide Studio', description: 'Presentation decks with formulas, diagrams and .pptx / HTML export', category: 'Creative', glyph: 'slides' },
  { route: 'infographics', label: 'Infographic Studio', description: 'Vector posters, timelines, blueprints and comparison matrices', category: 'Creative', glyph: 'infographic' },
  { route: 'podcast', label: 'Podcast', description: 'Two-voice audio lessons you can listen to with live transcripts', category: 'Creative', glyph: 'wave' },
  { route: 'whiteboard', label: 'Whiteboard', description: 'Infinite canvas for sketching diagrams and concept cards', category: 'Creative', glyph: 'board' },
  { route: 'video', label: 'Video overview', description: 'Narrated visual storyboard built from your material', category: 'Creative', glyph: 'film' },
  { route: 'report', label: 'Report', description: 'Structured briefings, study guides and FAQs from sources', category: 'Creative', glyph: 'report' },

  // Study (5)
  { route: 'cards', label: 'Flashcards', description: 'Tactile Card Swap stack with FSRS spaced repetition, cloze and occlusion', category: 'Study', glyph: 'cards' },
  { route: 'quiz', label: 'Practice quiz', description: 'Multiple-choice knowledge checks with worked explanations', category: 'Study', glyph: 'quiz' },
  { route: 'mindmap', label: 'Mind map', description: 'Interactive concept map you can pan, zoom and edit', category: 'Study', glyph: 'map' },
  { route: 'transcript', label: 'Voice transcribe', description: 'Turn lectures or voice recordings into structured study material', category: 'Study', glyph: 'mic' },
  { route: 'debate', label: 'Debate', description: 'Argue both sides of a thesis to sharpen reasoning', category: 'Study', glyph: 'debate' },

  // STEM (4)
  { route: 'simulations', label: 'Simulations Lab', description: 'Interactive physics, chemistry, biology and math simulations', category: 'STEM', glyph: 'atom' },
  { route: 'math-lab', label: 'Math Lab', description: 'Symbolic calculus, equation and linear algebra solver with steps', category: 'STEM', glyph: 'sigma' },
  { route: 'code-lab', label: 'Code Lab', description: 'Sandboxed coding exercises, tests and complexity walkthroughs', category: 'STEM', glyph: 'code' },
  { route: 'concept-atlas', label: 'Concept Atlas', description: 'Cross-source knowledge graph of dependencies and prerequisites', category: 'STEM', glyph: 'constellation' },

  // Assessment (4)
  { route: 'exam', label: 'ExamLab', description: 'Timed practice papers with local presets and post-exam review', category: 'Assessment', glyph: 'exam' },
  { route: 'viva', label: 'Viva Studio', description: 'Oral defense rehearsal with a Socratic examiner and rubric', category: 'Assessment', glyph: 'viva' },
  { route: 'assignments', label: 'Assignment Studio', description: 'Problem sets, worksheets and marking keys from sources', category: 'Assessment', glyph: 'rubric' },
  { route: 'answer-evaluator', label: 'Answer Evaluator', description: 'Grade written answers against an explicit rubric', category: 'Assessment', glyph: 'mark' },

  // Planning (5 — preserves all 4 Plan tools + Collaboration & Classrooms)
  { route: 'planner', label: 'Homework planner', description: 'Schedule study blocks around deadlines and exam dates', category: 'Planning', glyph: 'calendar' },
  { route: 'courses', label: 'Course Builder', description: 'Organise multi-week syllabi and source-grounded modules', category: 'Planning', glyph: 'stack' },
  { route: 'companion', label: 'Study companion', description: 'Run a focused guided session with active prompts', category: 'Planning', glyph: 'companion' },
  { route: 'learning', label: 'Learning profile', description: 'Mastery signals, study streaks and strongest topics', category: 'Planning', glyph: 'chart' },
  { route: 'collab', label: 'Collaboration & Classrooms', description: 'Study groups, shared decks, classrooms and live sessions', category: 'Planning', glyph: 'collab' },
];

const CATEGORIES: ('All' | StudioCategory)[] = ['All', 'Creative', 'Study', 'STEM', 'Assessment', 'Planning'];

const CATEGORY_NOTES: Record<StudioCategory, string> = {
  Creative: 'Generate guides, slide decks, posters, audio and visual boards',
  Study: 'Active recall, quizzes, concept maps and spoken synthesis',
  STEM: 'Interactive labs, symbolic solvers and technical practice',
  Assessment: 'Timed papers, oral exams, rubrics and written grading',
  Planning: 'Deadlines, syllabi, coaching, mastery and classrooms',
};

const CATEGORY_ACCENTS: Record<StudioCategory, string> = {
  Creative: '#a78bfa',
  Study: '#fbbf24',
  STEM: '#22d3ee',
  Assessment: '#fb7185',
  Planning: '#34d399',
};

const TOOL_ACCENTS: Record<string, string> = {
  notes: '#e879f9', slides: '#60a5fa', infographics: '#f472b6', podcast: '#fb923c',
  whiteboard: '#34d399', video: '#e879f9', report: '#fbbf24',
  cards: '#c4b5fd', quiz: '#34d399', mindmap: '#2dd4bf', transcript: '#38bdf8', debate: '#fb7185',
  simulations: '#22d3ee', 'math-lab': '#f59e0b', 'code-lab': '#4ade80', 'concept-atlas': '#818cf8',
  exam: '#fb7185', viva: '#c084fc', assignments: '#f472b6', 'answer-evaluator': '#4ade80',
  planner: '#60a5fa', courses: '#2dd4bf', companion: '#fbbf24', learning: '#a78bfa', collab: '#34d399',
};

const DEFAULT_FREQUENT_ROUTES = ['notes', 'cards', 'slides', 'infographics'];
const USAGE_STORAGE_KEY = 'pagelm-studio-usage-v1';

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
      Object.entries(parsed).filter(([, v]) => typeof v === 'number' && Number.isFinite(v) && v > 0),
    ) as Record<string, number>;
  } catch {
    return {};
  }
}

function recordUsage(route: string) {
  try {
    const next = readUsageCounts();
    next[route] = (next[route] ?? 0) + 1;
    localStorage.setItem(USAGE_STORAGE_KEY, JSON.stringify(next));
  } catch {}
}

function formatPreviewQuestion(text: string): string {
  return text.replace(/\{\{c\d+::([\s\S]*?)\}\}/g, (_match, raw: string) => {
    const split = raw.indexOf('::');
    const hint = split === -1 ? '' : raw.slice(split + 2).trim();
    return hint ? `[${hint}]` : '[…]';
  });
}

function formatShortDate(ms: number): string {
  if (!Number.isFinite(ms) || ms <= 0) return '';
  try {
    return new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric' }).format(new Date(ms));
  } catch {
    return '';
  }
}

function ToolPreview({ kind, small = false }: { kind: StudioTool['glyph']; small?: boolean }) {
  return (
    <span className={`sh-preview-frame${small ? ' is-sm' : ''}`} aria-hidden="true">
      {kind === 'collab' ? (
        <svg className="lm-glyph" viewBox="0 0 64 44" aria-hidden="true">
          <circle cx="21" cy="17" r="5" className="tg-line" />
          <circle cx="43" cy="17" r="5" className="tg-line" />
          <circle cx="32" cy="13" r="4" className="tg-ember" />
          <path d="M12 34c1.5-6 6-9 9-9s7.5 3 9 9" className="tg-dim" />
          <path d="M34 34c1.5-6 6-9 9-9s7.5 3 9 9" className="tg-dim" />
          <path d="M24 22l8-4 8 4" className="tg-ember tg-draw" />
        </svg>
      ) : (
        <ToolGlyph kind={kind} />
      )}
    </span>
  );
}

export default function StudioHub() {
  const { navigate, ready, prefs, lite, activeNotebookId } = useWorkspace();
  const reducedMotion = !prefs.motion || prefs.performance === 'lite';
  const searchInputRef = useRef<HTMLInputElement | null>(null);

  const [category, setCategory] = useState<'All' | StudioCategory>('All');
  const [query, setQuery] = useState('');
  const [usage, setUsage] = useState<Record<string, number>>({});
  const [flashcards, setFlashcards] = useState<PreviewFlashcard[]>([]);
  const [flashcardsLoaded, setFlashcardsLoaded] = useState(false);
  const [recent, setRecent] = useState<RecentCreation[]>([]);
  const [recentLoaded, setRecentLoaded] = useState(false);

  useEffect(() => {
    setUsage(readUsageCounts());
  }, []);

  // Load real Flashcards + real Recent creations (Artifacts, Slide Decks, Infographics)
  useEffect(() => {
    if (!ready) return;
    let alive = true;

    const loadFlashcards = async () => {
      try {
        const res = await fetch('/flashcards', { cache: 'no-store' });
        if (!res.ok) return;
        const data = (await res.json()) as { flashcards?: PreviewFlashcard[] };
        if (alive && Array.isArray(data.flashcards)) {
          setFlashcards(
            data.flashcards
              .filter(c => c && typeof c.id === 'string' && typeof c.question === 'string')
              .slice(0, 8),
          );
        }
      } catch {
      } finally {
        if (alive) setFlashcardsLoaded(true);
      }
    };

    const loadRecent = async () => {
      const nbQuery = activeNotebookId ? `&notebookId=${encodeURIComponent(activeNotebookId)}` : '';
      const [artRes, slidesRes, infoRes] = await Promise.allSettled([
        fetch(`/api/v1/artifacts?limit=6${nbQuery}`, { cache: 'no-store' }).then(r => (r.ok ? r.json() : null)),
        fetch('/api/v1/studios/slides', { cache: 'no-store' }).then(r => (r.ok ? r.json() : null)),
        fetch('/api/v1/studios/infographics', { cache: 'no-store' }).then(r => (r.ok ? r.json() : null)),
      ]);

      const merged: RecentCreation[] = [];

      if (artRes.status === 'fulfilled' && artRes.value && Array.isArray(artRes.value.artifacts)) {
        for (const a of artRes.value.artifacts as Array<{ id?: string; kind?: string; title?: string; updatedAt?: number; createdAt?: number }>) {
          if (!a?.id || !a?.title) continue;
          const mapped = ARTIFACT_ROUTE_MAP[a.kind ?? ''] ?? { route: 'notes', label: a.kind || 'Artifact' };
          merged.push({
            id: `art:${a.id}`,
            title: a.title,
            kindLabel: mapped.label,
            route: mapped.route,
            updatedAt: Number(a.updatedAt || a.createdAt || 0),
          });
        }
      }

      if (slidesRes.status === 'fulfilled' && slidesRes.value && Array.isArray(slidesRes.value.decks)) {
        for (const d of slidesRes.value.decks.slice(0, 4) as Array<{ id?: string; title?: string; updatedAt?: number; createdAt?: number }>) {
          if (!d?.id || !d?.title) continue;
          merged.push({
            id: `slide:${d.id}`,
            title: d.title,
            kindLabel: 'Slide deck',
            route: `/workspace/slides?id=${encodeURIComponent(d.id)}`,
            updatedAt: Number(d.updatedAt || d.createdAt || 0),
          });
        }
      }

      if (infoRes.status === 'fulfilled' && infoRes.value && Array.isArray(infoRes.value.infographics)) {
        for (const inf of infoRes.value.infographics.slice(0, 4) as Array<{ id?: string; title?: string; updatedAt?: number; createdAt?: number }>) {
          if (!inf?.id || !inf?.title) continue;
          merged.push({
            id: `inf:${inf.id}`,
            title: inf.title,
            kindLabel: 'Infographic',
            route: `/workspace/infographics?id=${encodeURIComponent(inf.id)}`,
            updatedAt: Number(inf.updatedAt || inf.createdAt || 0),
          });
        }
      }

      merged.sort((a, b) => b.updatedAt - a.updatedAt);
      if (alive) {
        setRecent(merged.slice(0, 5));
        setRecentLoaded(true);
      }
    };

    void loadFlashcards();
    void loadRecent();
    return () => {
      alive = false;
    };
  }, [ready, activeNotebookId]);

  const openTool = useCallback(
    (route: string) => {
      recordUsage(route);
      setUsage(readUsageCounts());
      navigate(route);
    },
    [navigate],
  );

  const counts = useMemo(() => {
    const map: Record<string, number> = { All: STUDIO_TOOLS.length };
    for (const t of STUDIO_TOOLS) map[t.category] = (map[t.category] ?? 0) + 1;
    return map;
  }, []);

  const frequentTools = useMemo(() => {
    const byRoute = new Map(STUDIO_TOOLS.map(t => [t.route, t]));
    const ranked = Object.entries(usage)
      .filter(([route]) => byRoute.has(route))
      .sort((a, b) => b[1] - a[1])
      .map(([route]) => byRoute.get(route)!);
    const chosen: StudioTool[] = [...ranked.slice(0, 4)];
    for (const fallback of DEFAULT_FREQUENT_ROUTES) {
      if (chosen.length >= 4) break;
      const tool = byRoute.get(fallback);
      if (tool && !chosen.some(c => c.route === tool.route)) chosen.push(tool);
    }
    return chosen;
  }, [usage]);

  const visibleTools = useMemo(() => {
    const needle = query.trim().toLowerCase();
    return STUDIO_TOOLS.filter(tool => {
      if (category !== 'All' && tool.category !== category) return false;
      if (!needle) return true;
      return `${tool.label} ${tool.description} ${tool.category} ${tool.route}`.toLowerCase().includes(needle);
    });
  }, [category, query]);

  const groupedVisible = useMemo(() => {
    const groups: { category: StudioCategory; tools: StudioTool[] }[] = [];
    const order: StudioCategory[] = ['Creative', 'Study', 'STEM', 'Assessment', 'Planning'];
    for (const cat of order) {
      const list = visibleTools.filter(t => t.category === cat);
      if (list.length) groups.push({ category: cat, tools: list });
    }
    return groups;
  }, [visibleTools]);

  const showOverviewBands = category === 'All' && !query.trim();

  const toolAccent = (route: string, category: StudioCategory) => TOOL_ACCENTS[route] ?? CATEGORY_ACCENTS[category];

  return (
    <PageFrame accent="violet" className="sh-page">
      <PageHeader
        kicker="Workspace · Studio"
        title="Studio"
        lede="Create study material, practise active recall, and organise your work. Twenty-five focused tools, one launch pad."
        actions={
          <label className="sh-search">
            <Search size={14} strokeWidth={1.7} aria-hidden="true" />
            <input
              ref={searchInputRef}
              value={query}
              onChange={e => setQuery(e.target.value)}
              placeholder="Find a tool…"
              aria-label="Find a Studio tool"
              spellCheck={false}
            />
            {query && (
              <button
                type="button"
                aria-label="Clear search"
                onClick={() => {
                  setQuery('');
                  searchInputRef.current?.focus();
                }}
              >
                <X size={13} strokeWidth={1.8} />
              </button>
            )}
          </label>
        }
      >
        <div className="sh-stats">
          <StatChip label="tools ready" value={STUDIO_TOOLS.length} accent="violet" />
          <StatChip label="flashcards saved" value={flashcards.length} accent="amber" />
          <StatChip label="recent creations" value={recent.length} accent="emerald" />
        </div>
      </PageHeader>

      <ButtonGroup label="Tool categories" className="sh-cats pl-bgroup--accent">
        {CATEGORIES.map(item => (
          <ButtonGroupItem
            key={item}
            active={category === item}
            onClick={() => setCategory(item)}
          >
            {item}
            <small>{counts[item] ?? 0}</small>
          </ButtonGroupItem>
        ))}
      </ButtonGroup>

      {showOverviewBands && (
        <div className="sh-overview" aria-label="Overview">
          <section className="sh-band sh-band--quick" style={accentStyle('violet')}>
            <SectionHeading title="Frequently used" note="Quick launch" />
            <ul className="sh-quick">
              {frequentTools.map(tool => (
                <li key={tool.route}>
                  <button type="button" data-route={tool.route} onClick={() => openTool(tool.route)} style={accentStyle(toolAccent(tool.route, tool.category))}>
                    <IconTile size="sm" accent={toolAccent(tool.route, tool.category)}>
                      {tool.glyph === 'collab' ? <Users size={15} strokeWidth={1.6} /> : <ToolGlyph kind={tool.glyph} />}
                    </IconTile>
                    <span className="sh-quick__copy">
                      <strong>{tool.label}</strong>
                      <span>{tool.category}</span>
                    </span>
                    <ArrowUpRight size={14} strokeWidth={1.7} aria-hidden="true" />
                  </button>
                </li>
              ))}
            </ul>
          </section>

          <section className="sh-band sh-band--recent" style={accentStyle('emerald')}>
            <SectionHeading
              title="Recent"
              note="Your latest artifacts"
              actions={<button type="button" className="sh-link" onClick={() => openTool('cards')}>Open flashcards</button>}
            />
            {recent.length > 0 ? (
              <ul className="sh-recent">
                {recent.map(item => (
                  <li key={item.id}>
                    <button type="button" onClick={() => navigate(item.route)} style={accentStyle(toolAccent(item.route, 'Creative'))}>
                      <Badge accent={toolAccent(item.route, 'Creative')} tone="outline">{item.kindLabel}</Badge>
                      <span className="sh-recent__title">{item.title}</span>
                      <span className="sh-recent__time">{formatShortDate(item.updatedAt)}</span>
                    </button>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="sh-band__note">
                {recentLoaded
                  ? 'Nothing created yet. Generate SmartNotes, slide decks, infographics or quizzes from any tool below.'
                  : 'Loading recent creations…'}
              </p>
            )}
            {flashcards.length > 0 && (
              <>
                <p className="sh-band__note">
                  {flashcards.length} flashcard{flashcards.length === 1 ? '' : 's'} ready to review —{' '}
                  <button type="button" className="sh-link" onClick={() => openTool('cards')}>review deck</button>
                </p>
                <Meter value={Math.min(flashcards.length, 20)} max={20} accent="amber" label="Flashcard deck readiness" />
              </>
            )}
          </section>
        </div>
      )}

      <div className="sh-groups">
        {groupedVisible.map(group => (
          <section key={group.category} className="sh-group" aria-label={`${group.category} tools`} style={accentStyle(CATEGORY_ACCENTS[group.category])}>
            <div className="sh-group__head">
              <span className="sh-group__rule" aria-hidden="true" />
              <Heading level={4} as="h2">{group.category}</Heading>
              <p>{CATEGORY_NOTES[group.category]}</p>
              <Badge accent={CATEGORY_ACCENTS[group.category]}>{group.tools.length}</Badge>
            </div>
            <ul className="sh-list">
              {group.tools.map(tool => (
                <li key={tool.route}>
                  <button
                    type="button"
                    className="sh-tool"
                    data-route={tool.route}
                    onClick={() => openTool(tool.route)}
                    style={accentStyle(toolAccent(tool.route, tool.category))}
                  >
                    <IconTile accent={toolAccent(tool.route, tool.category)}>
                      {tool.glyph === 'collab' ? <Users size={16} strokeWidth={1.6} /> : <ToolGlyph kind={tool.glyph} />}
                    </IconTile>
                    <span className="sh-tool__copy">
                      <strong>{tool.label}</strong>
                      <span>{tool.description}</span>
                    </span>
                    <ArrowUpRight size={15} strokeWidth={1.7} aria-hidden="true" className="sh-tool__go" />
                  </button>
                </li>
              ))}
            </ul>
          </section>
        ))}

        {groupedVisible.length === 0 && (
          <EmptyState
            icon={<Search size={18} strokeWidth={1.6} />}
            title={`No Studio tool matches “${query}”`}
            description="Try another word, or show every tool."
            action={
              <button type="button" className="pl-btn pl-btn--solid" onClick={() => { setQuery(''); setCategory('All'); }}>
                Show all {STUDIO_TOOLS.length} tools
              </button>
            }
          />
        )}
      </div>
    </PageFrame>
  );
}
