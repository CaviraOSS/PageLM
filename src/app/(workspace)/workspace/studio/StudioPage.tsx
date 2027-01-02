'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ArrowUpRight, Search, X } from 'lucide-react';
import { toolGlyph } from '../_studio/tool-glyphs';
import { PillTabs } from '../_studio/pill-tabs';
import { CardSwap } from '@/components/pagelm/card-swap';
import { FollowCursorLabel, FollowCursorLabelTarget } from '@/components/pagelm/follow-cursor-label';
import './studio-hub.css';

export type StudioModel = {
  title?: string;
  go: (route: string) => void;
  openTour: () => void;
  activeNotebookId?: string;
  ready?: boolean;
};

type StudioCategory = 'Creative' | 'Study' | 'STEM' | 'Assessment' | 'Planning';

type StudioTool = {
  route: string;
  label: string;
  description: string;
  category: StudioCategory;
  icon: string;
};

interface PreviewFlashcard {
  id: string;
  question: string;
  answer: string;
  tag?: string;
  due?: number | null;
}

type RecentCreation = { id: string; title: string; kindLabel: string; route: string; updatedAt: number };

const STUDIO_TOOLS: StudioTool[] = [
  { route: 'notes', label: 'SmartNotes', description: 'Designed study guides generated from a topic, notes or sources', category: 'Creative', icon: 'notes' },
  { route: 'slides', label: 'Slide Studio', description: 'Presentation decks with formulas, diagrams and .pptx / HTML export', category: 'Creative', icon: 'slides' },
  { route: 'infographics', label: 'Infographic Studio', description: 'Vector posters, timelines, blueprints and comparison matrices', category: 'Creative', icon: 'infographics' },
  { route: 'podcast', label: 'Podcast', description: 'Two-voice audio lessons you can listen to with live transcripts', category: 'Creative', icon: 'wave' },
  { route: 'whiteboard', label: 'Whiteboard', description: 'Infinite canvas for sketching diagrams and concept cards', category: 'Creative', icon: 'board' },
  { route: 'video', label: 'Video overview', description: 'Narrated visual storyboard built from your material', category: 'Creative', icon: 'film' },
  { route: 'report', label: 'Report', description: 'Structured briefings, study guides and FAQs from sources', category: 'Creative', icon: 'report' },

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

const CATEGORIES: ('All' | StudioCategory)[] = ['All', 'Creative', 'Study', 'STEM', 'Assessment', 'Planning'];

const CATEGORY_NOTES: Record<StudioCategory, string> = {
  Creative: 'Generate guides, slide decks, posters, audio and visual boards',
  Study: 'Active recall, quizzes, concept maps and spoken synthesis',
  STEM: 'Interactive labs, symbolic solvers and technical practice',
  Assessment: 'Timed papers, oral exams, rubrics and written grading',
  Planning: 'Deadlines, syllabi, coaching, mastery and classrooms',
};

const studioGroups: { id: string; label: StudioCategory }[] = [
  { id: 'creative', label: 'Creative' },
  { id: 'study', label: 'Study' },
  { id: 'stem', label: 'STEM' },
  { id: 'assessment', label: 'Assessment' },
  { id: 'planning', label: 'Planning' },
];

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
      Object.entries(parsed).filter(([, value]) => typeof value === 'number' && Number.isFinite(value) && value > 0),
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

function ToolIcon({ route, icon, size = 16 }: { route: string; icon: string; size?: number }) {
  const Glyph = toolGlyph(route, icon);
  return <Glyph size={size} stroke={1.7} aria-hidden />;
}

export default function StudioPage({ model }: { model: StudioModel }) {
  const searchInputRef = useRef<HTMLInputElement | null>(null);

  const [category, setCategory] = useState<'All' | StudioCategory>('All');
  const [query, setQuery] = useState('');
  const [usage, setUsage] = useState<Record<string, number>>({});
  const [flashcards, setFlashcards] = useState<PreviewFlashcard[]>([]);
  const [flashcardsLoaded, setFlashcardsLoaded] = useState(false);
  const [frontCardId, setFrontCardId] = useState<string | null>(null);
  const [revealedId, setRevealedId] = useState<string | null>(null);
  const [recent, setRecent] = useState<RecentCreation[]>([]);
  const [recentLoaded, setRecentLoaded] = useState(false);

  useEffect(() => {
    setUsage(readUsageCounts());
  }, []);

  useEffect(() => {
    if (model.ready === false) return;
    let alive = true;

    const loadFlashcards = async () => {
      try {
        const res = await fetch('/flashcards', { cache: 'no-store' });
        if (!res.ok) return;
        const data = (await res.json()) as { flashcards?: PreviewFlashcard[] };
        if (alive && Array.isArray(data.flashcards)) {
          setFlashcards(
            data.flashcards
              .filter(card => card && typeof card.id === 'string' && typeof card.question === 'string' && typeof card.answer === 'string')
              .slice(0, 8),
          );
        }
      } catch {
      } finally {
        if (alive) setFlashcardsLoaded(true);
      }
    };

    const loadRecent = async () => {
      const notebook = model.activeNotebookId ? `&notebookId=${encodeURIComponent(model.activeNotebookId)}` : '';
      const [artRes, slidesRes, infoRes] = await Promise.allSettled([
        fetch(`/api/v1/artifacts?limit=6${notebook}`, { cache: 'no-store' }).then(r => (r.ok ? r.json() : null)),
        fetch('/api/v1/studios/slides', { cache: 'no-store' }).then(r => (r.ok ? r.json() : null)),
        fetch('/api/v1/studios/infographics', { cache: 'no-store' }).then(r => (r.ok ? r.json() : null)),
      ]);
      const merged: RecentCreation[] = [];
      if (artRes.status === 'fulfilled' && artRes.value && Array.isArray(artRes.value.artifacts)) {
        for (const artifact of artRes.value.artifacts as Array<{ id?: string; kind?: string; title?: string; updatedAt?: number; createdAt?: number }>) {
          if (!artifact?.id || !artifact?.title) continue;
          const mapped = ARTIFACT_ROUTE_MAP[artifact.kind ?? ''] ?? { route: 'notes', label: artifact.kind || 'Artifact' };
          merged.push({ id: `art:${artifact.id}`, title: artifact.title, kindLabel: mapped.label, route: mapped.route, updatedAt: Number(artifact.updatedAt || artifact.createdAt || 0) });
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

    void loadFlashcards();
    void loadRecent();
    return () => { alive = false; };
  }, [model.activeNotebookId, model.ready]);

  const openTool = useCallback((route: string) => {
    recordUsage(route);
    setUsage(readUsageCounts());
    model.go(route);
  }, [model]);

  const counts = useMemo(() => {
    const map: Record<string, number> = { All: STUDIO_TOOLS.length };
    for (const tool of STUDIO_TOOLS) map[tool.category] = (map[tool.category] ?? 0) + 1;
    return map;
  }, []);

  const frequentTools = useMemo(() => {
    const byRoute = new Map(STUDIO_TOOLS.map(tool => [tool.route, tool]));
    const ranked = Object.entries(usage)
      .filter(([route]) => byRoute.has(route))
      .sort((a, b) => b[1] - a[1])
      .map(([route]) => byRoute.get(route)!);
    const chosen: StudioTool[] = [...ranked.slice(0, 4)];
    for (const fallback of DEFAULT_FREQUENT_ROUTES) {
      if (chosen.length >= 4) break;
      const tool = byRoute.get(fallback);
      if (tool && !chosen.some(item => item.route === tool.route)) chosen.push(tool);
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
    for (const group of studioGroups) {
      const tools = visibleTools.filter(tool => tool.category === group.label);
      if (tools.length) groups.push({ category: group.label, tools });
    }
    return groups;
  }, [visibleTools]);

  const showOverview = category === 'All' && !query.trim();
  const revealed = Boolean(frontCardId) && revealedId === frontCardId;
  const frontCard = flashcards.find(card => card.id === frontCardId) ?? flashcards[0];

  return (
    <div data-react-studio="" className="st-hub sh-page pagelm-ui">
      <header className="studio-toolbar sh-head">
        <div className="sh-head__copy">
          <p className="sh-kicker">Workspace · Studio</p>
          <h1 className="sh-title">{model.title ?? 'Studio'}</h1>
          <p className="sh-lede">Create study material, practise active recall, and organise your work. Twenty-five focused tools, one launch pad.</p>
        </div>
        <div className="sh-head__tools">
          <label id="studioToolSearch" className="sh-search">
            <Search size={14} strokeWidth={1.7} aria-hidden="true" />
            <input
              ref={searchInputRef}
              value={query}
              onChange={event => setQuery(event.target.value)}
              placeholder="Find a tool…"
              aria-label="Find a Studio tool"
              spellCheck={false}
            />
            {query && (
              <button
                type="button"
                className="sh-search__clear"
                aria-label="Clear search"
                onClick={() => {
                  setQuery('');
                  searchInputRef.current?.focus();
                }}
              >
                <X size={13} strokeWidth={1.8} />
              </button>
            )}
            <span id="studioToolCount" className="sh-count" title={`${STUDIO_TOOLS.length} tools`}>{STUDIO_TOOLS.length}</span>
          </label>
          <button type="button" className="sh-tour" data-studio-tour="" onClick={model.openTour}>Tour</button>
        </div>
      </header>

      <PillTabs
        className="sh-cats studio-filters"
        items={CATEGORIES.map(item => ({ id: item, label: item, count: counts[item] ?? 0 }))}
        value={category}
        onChange={setCategory}
        ariaLabel="Tool categories"
        role="tab"
        itemId={id => ({ 'data-studio-category': id })}
      />

      {showOverview && (
        <>
          <section className="sh-panel sh-quick-panel studio-hub-card" aria-label="Frequently used tools">
            <header className="sh-panel__head">
              <h2>Frequently used</h2>
              <span>Quick launch</span>
            </header>
            <ul className="sh-quick">
              {frequentTools.map(tool => (
                <li key={tool.route}>
                  <button type="button" data-studio-tool="" data-route={tool.route} onClick={() => openTool(tool.route)}>
                    <span className="sh-tile sh-tile--sm sh-tool__tile studio-hub-icon">
                      <ToolIcon route={tool.route} icon={tool.icon} />
                    </span>
                    <span className="sh-quick__copy">
                      <strong>{tool.label}</strong>
                      <span>{tool.category}</span>
                    </span>
                    <ArrowUpRight className="sh-go" size={14} strokeWidth={1.7} aria-hidden="true" />
                  </button>
                </li>
              ))}
            </ul>
          </section>

          <div className="sh-overview studio-hub-grid">
            <section className="sh-panel sh-preview studio-hub-card" aria-label="Flashcard deck preview">
              <header className="sh-panel__head">
                <h2>Flashcards</h2>
                <span>{flashcards.length > 0 ? `${flashcards.length} saved` : 'Your deck'}</span>
                <button type="button" className="sh-panel__link" onClick={() => openTool('cards')}>Open flashcards</button>
              </header>
              {flashcards.length > 0 ? (
                <>
                  <FollowCursorLabel>
                    <FollowCursorLabelTarget label="Click or drag to cycle cards" labelClassName="sh-fcl" className="sh-deck-target">
                      <div className="sh-preview__deck">
                        <CardSwap
                          items={flashcards}
                          variant="compact"
                          auto={false}
                          showControls
                          ariaLabel="Saved flashcard deck preview"
                          onActiveChange={item => {
                            setFrontCardId(item.id);
                          }}
                          renderCard={(card, meta) => {
                            const show = meta.isFront && revealedId === card.id;
                            return (
                              <div className={`sh-card-face${show ? ' is-revealed' : ''}`}>
                                <div className="sh-card-face__top">
                                  <span className={`sh-card-face__tag${show ? ' is-answer' : ''}`}>{show ? 'Answer' : 'Question'}</span>
                                  <span className="sh-card-face__idx">{meta.indexInDeck + 1} / {meta.total}</span>
                                </div>
                                <p className="sh-card-face__text" style={{ WebkitLineClamp: 4 }}>
                                  {show ? card.answer : formatPreviewQuestion(card.question)}
                                </p>
                                <span className="sh-card-face__hint">
                                  {!meta.isFront ? `Card ${meta.indexInDeck + 1}` : show ? 'Answer revealed' : 'Reveal to check your answer'}
                                </span>
                              </div>
                            );
                          }}
                        />
                      </div>
                    </FollowCursorLabelTarget>
                  </FollowCursorLabel>
                  <div className="sh-preview__foot">
                    <button
                      type="button"
                      className={`sh-reveal${revealed ? ' is-open' : ''}`}
                      aria-pressed={revealed}
                      disabled={!frontCard}
                      onClick={() => setRevealedId(current => (frontCard && current === frontCard.id ? null : frontCard?.id ?? null))}
                    >
                      {revealed ? 'Hide answer' : 'Reveal answer'}
                    </button>
                    <span className="sh-preview__hint">Auto-advance is off. The deck swaps only when you drag or click.</span>
                  </div>
                </>
              ) : (
                <p className="sh-empty">
                  {flashcardsLoaded
                    ? 'No flashcards saved yet. Open Flashcards to create or import a deck.'
                    : 'Loading your flashcards…'}
                </p>
              )}
            </section>

            <section className="sh-panel sh-recent-panel studio-hub-card" aria-label="Recent creations">
              <header className="sh-panel__head">
                <h2>Recent creations</h2>
                <span>Your latest artifacts</span>
              </header>
              {recent.length > 0 ? (
                <ul className="sh-recent">
                  {recent.map(item => (
                    <li key={item.id}>
                      <button type="button" onClick={() => model.go(item.route)}>
                        <span className="sh-recent__kind">{item.kindLabel}</span>
                        <span className="sh-recent__title">{item.title}</span>
                        <span className="sh-recent__time">{formatShortDate(item.updatedAt)}</span>
                        <ArrowUpRight className="sh-go" size={13} strokeWidth={1.7} aria-hidden="true" />
                      </button>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="sh-empty">
                  {recentLoaded
                    ? 'Nothing created yet. Generate SmartNotes, slide decks, infographics or quizzes from a tool below.'
                    : 'Loading recent creations…'}
                </p>
              )}
            </section>
          </div>
        </>
      )}

      <div className="sh-groups">
        {groupedVisible.map(group => (
          <section key={group.category} className="sh-group" aria-label={`${group.category} tools`}>
            <div className="sh-group__head">
              <h2>{group.category}</h2>
              <p>{CATEGORY_NOTES[group.category]}</p>
              <span className="sh-group__count">{group.tools.length}</span>
            </div>
            <ul className="sh-list">
              {group.tools.map(tool => (
                <li key={tool.route}>
                  <button
                    type="button"
                    className="sh-tool"
                    data-studio-tool=""
                    data-route={tool.route}
                    onClick={() => openTool(tool.route)}
                  >
                    <span className="sh-tile sh-tool__tile studio-hub-icon">
                      <ToolIcon route={tool.route} icon={tool.icon} />
                    </span>
                    <span className="sh-tool__copy">
                      <strong>{tool.label}</strong>
                      <span>{tool.description}</span>
                    </span>
                    <ArrowUpRight className="sh-go" size={15} strokeWidth={1.7} aria-hidden="true" />
                  </button>
                </li>
              ))}
            </ul>
          </section>
        ))}

        {groupedVisible.length === 0 && (
          <div className="sh-empty-state">
            <Search size={18} strokeWidth={1.6} aria-hidden="true" />
            <div>
              <strong>No Studio tool matches “{query}”</strong>
              <p>Try another word, or show every tool.</p>
            </div>
            <button type="button" className="sh-reveal" onClick={() => { setQuery(''); setCategory('All'); }}>
              Show all {STUDIO_TOOLS.length} tools
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
