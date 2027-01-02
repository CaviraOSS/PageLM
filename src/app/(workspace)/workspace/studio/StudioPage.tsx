'use client';

import { useMemo, useState, type CSSProperties } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { Icon } from '../../_components/Icon';
import SavedArtifactsPanel from '../../_components/SavedArtifactsPanel';
import { useWorkspace } from '../../_components/WorkspaceProvider';
import { AnimatedNumber } from '../_studio/motion-bits';
import { PillTabs } from '../_studio/pill-tabs';
import { SPRING_LAYOUT, SPRING_PRESS } from '../_studio/core';
import { TiltCard } from '../_studio/tilt-card';
import SpotlightCard from '../_studio/spotlight-card';
import { toolGlyph } from '../_studio/tool-glyphs';
import { OrbDither } from '../_studio/orbui/orb-dither';
import { OrbNebula } from '../_studio/orbui/orb-nebula';

export type StudioModel = {
  title: string;
  reviewed: boolean[];
  checked: boolean[];
  tools: { route: string; label: string; icon: string; description: string }[];
  query: string;
  category: string;
  setFilters: (query: string, category: string) => void;
  openTour: () => void;
  go: (route: string) => void;
};

export const EXTRA_STUDIO_TOOLS: { route: string; label: string; icon: string; description: string }[] = [
  {
    route: 'slides',
    label: 'Slide Studio',
    icon: 'slides',
    description: 'Build presentation decks with formulas, diagrams & .pptx / HTML / Markdown export',
  },
  {
    route: 'infographics',
    label: 'Infographic Studio',
    icon: 'infographics',
    description: 'Synthesize visual posters, timelines, process blueprints & comparison matrices',
  },
  {
    route: 'whiteboard',
    label: 'Whiteboard',
    icon: 'whiteboard',
    description: 'Infinite visual canvas for freehand sketching, concept cards & study diagrams',
  },
  {
    route: 'simulations',
    label: 'Simulations Lab',
    icon: 'globe',
    description: 'Interactive virtual lab, deterministic solvers & graph studio across 8 subjects',
  },
  {
    route: 'math-lab',
    label: 'Math Lab',
    icon: 'math',
    description: 'Deterministic symbolic calculus, equation & matrix solver with step traces',
  },
  {
    route: 'code-lab',
    label: 'Code Lab',
    icon: 'code',
    description: 'Sandboxed coding exercises, test suites & step-by-step algorithm walkthroughs',
  },
  {
    route: 'concept-atlas',
    label: 'Concept Atlas',
    icon: 'atlas',
    description: 'Map cross-source concept dependencies, prerequisites & mastery heatmaps',
  },
  {
    route: 'viva',
    label: 'Viva Studio',
    icon: 'viva',
    description: 'Spoken & written Socratic oral defense with live examiner follow-ups & rubric',
  },
  {
    route: 'answer-evaluator',
    label: 'Answer Evaluator',
    icon: 'evaluator',
    description: 'Grade typed or photographed answers against explicit rubrics with gap logging',
  },
  {
    route: 'courses',
    label: 'Course Builder',
    icon: 'courses',
    description: 'Design multi-week syllabi, structured modules & source-grounded study plans',
  },
  {
    route: 'assignments',
    label: 'Assignment Studio',
    icon: 'assignments',
    description: 'Author problem sets, worksheets & marking keys grounded in notebook sources',
  },
  {
    route: 'collab',
    label: 'Collaboration & Classrooms',
    icon: 'collab',
    description: 'Study groups, shared decks, multiplayer quizzes, classrooms & voice rooms',
  },
];

const studioGroups = [
  { id: 'create', label: 'Create & visual', routes: ['notes', 'slides', 'infographics', 'whiteboard', 'report', 'video', 'mindmap'] },
  { id: 'study', label: 'STEM labs & study', routes: ['simulations', 'math-lab', 'code-lab', 'concept-atlas', 'companion', 'transcript', 'learning'] },
  { id: 'practice', label: 'Practise, evaluate & speak', routes: ['exam', 'viva', 'answer-evaluator', 'podcast', 'debate'] },
  { id: 'organise', label: 'Curriculum, collab & plan', routes: ['courses', 'assignments', 'collab', 'planner', 'models'] },
];

const accents: Record<string, string> = {
  notes: '#c5b3ef', slides: '#8fb4ff', infographics: '#f0a6ca', whiteboard: '#8be0b8',
  report: '#e6be8a', video: '#e6a1a3', mindmap: '#9daeea',
  simulations: '#7dd3c8', 'math-lab': '#f2c47e', 'code-lab': '#7cc6fe', 'concept-atlas': '#b7a6f6',
  companion: '#e3c58b', transcript: '#8bc9df', learning: '#c8a7d8',
  exam: '#e3ad87', viva: '#c6a4ff', 'answer-evaluator': '#8ed9a8', podcast: '#7ca0ff', debate: '#e6a3bc',
  courses: '#8ad4c6', assignments: '#e8c28e', collab: '#92b6ff',
  planner: '#9bb8e5', models: '#c1c1c8', cards: '#c2b0ea', quiz: '#99d1ba',
};

function toolGroup(route: string) {
  return studioGroups.find(group => group.routes.includes(route))?.id ?? 'organise';
}

function ToolIcon({ route, icon }: { route: string; icon: string }) {
  const Glyph = toolGlyph(route, icon);
  return (
    <span
      className="studio-hub-icon st-tool-icon"
      style={{ '--st-accent': accents[route] ?? '#b9b9c0' } as CSSProperties}
      aria-hidden="true"
    >
      <Glyph size={22} stroke={1.75} aria-hidden />
    </span>
  );
}

function PracticeTile({ model, route, icon, label, status, completed, orb }: {
  model: StudioModel; route: string; icon: string; label: string; status: string; completed: boolean[]; orb: 'dither' | 'nebula';
}) {
  const reduce = useReducedMotion();
  const Glyph = toolGlyph(route, icon);
  const count = completed.filter(Boolean).length;
  const total = completed.length;
  const ratio = total ? count / total : 0;
  return (
    <TiltCard max={8} className="st-practice-tilt" >
      <motion.button
        type="button"
        className="studio-hub-practice st-practice-tile"
        style={{ '--st-accent': accents[route] ?? '#e8e8e5' } as CSSProperties}
        data-route={route}
        whileTap={reduce ? undefined : { scale: 0.985 }}
        transition={SPRING_PRESS}
        onClick={() => model.go(route)}
      >
        <span className="st-practice-orb" aria-hidden="true">
          {orb === 'dither'
            ? <OrbDither state="idle" size={116} />
            : <OrbNebula state="idle" size={116} />}
        </span>
        <span className="st-practice-top">
          <span className="st-practice-icon" aria-hidden="true"><Glyph size={22} stroke={1.75} aria-hidden /></span>
          <strong>{label}</strong>
          <span className="st-practice-arrow" aria-hidden="true"><Icon name="right" size={17} /></span>
        </span>
        <span className="st-practice-value">
          <b className="am-tabular"><AnimatedNumber value={count} duration={0.9} /><span>/{total}</span></b>
          <em>{status}</em>
        </span>
        <span
          role="progressbar"
          aria-label={status}
          aria-valuenow={count}
          aria-valuemin={0}
          aria-valuemax={total || 1}
          className="st-progress"
        >
          <motion.i
            initial={reduce ? false : { scaleX: 0 }}
            animate={{ scaleX: ratio }}
            transition={reduce ? { duration: 0 } : { ...SPRING_LAYOUT, delay: 0.12 }}
          />
        </span>
      </motion.button>
    </TiltCard>
  );
}

export default function StudioPage({ model }: { model: StudioModel }) {
  const { activeNotebookId } = useWorkspace();
  const reduce = useReducedMotion();
  const [query, setQuery] = useState(model.query);
  const [category, setCategory] = useState(model.category);
  const existingRoutes = new Set(model.tools.map(tool => tool.route));
  const allTools = useMemo(() => [
    ...EXTRA_STUDIO_TOOLS.filter(tool => !existingRoutes.has(tool.route)),
    ...model.tools,
  ], [model.tools]);
  const term = query.trim().toLowerCase();
  const visible = allTools.filter(tool =>
    (category === 'all' || toolGroup(tool.route) === category) &&
    (!term || [tool.label, tool.description, tool.route].join(' ').toLowerCase().includes(term))
  );
  const filters = [{ id: 'all', label: 'All tools', count: allTools.length }, ...studioGroups.map(group => ({
    id: group.id,
    label: group.label,
    count: allTools.filter(tool => toolGroup(tool.route) === group.id).length,
  }))];

  return (
    <div className="page-scroll [&:where(*,#tw-sheet-style)]:[height:100%] [&:where(*,#tw-sheet-style)]:[overflow:auto] [&:where(*,#tw-sheet-style)]:[overscroll-behavior:contain]">
      <div data-react-studio="" className="st-hub">
        <header className="st-head">
          <div>
            <p className="st-kicker"><i aria-hidden="true" />Workspace</p>
            <h1 className="st-title">{model.title}</h1>
            <p className="st-sub">Create, practise and organise your learning.</p>
          </div>
          <div className="st-stats">
            <div className="st-stat"><b><AnimatedNumber value={allTools.length} duration={0.9} /></b><span>tools</span></div>
            <div className="st-stat"><b><AnimatedNumber value={model.reviewed.filter(Boolean).length} duration={0.9} /></b><span>cards reviewed</span></div>
            <div className="st-stat"><b><AnimatedNumber value={model.checked.filter(Boolean).length} duration={0.9} /></b><span>quiz checked</span></div>
          </div>
        </header>

        <div data-studio-practice="" className="st-practice">
          <PracticeTile model={model} route="cards" icon="card" label="Flashcards" status="Cards reviewed" completed={model.reviewed} orb="nebula" />
          <PracticeTile model={model} route="quiz" icon="quiz" label="Practice quiz" status="Questions checked" completed={model.checked} orb="dither" />
        </div>

        <div className="studio-toolbar st-toolbar">
          <h2>Studio toolkit</h2>
          <button type="button" data-studio-tour="" onClick={model.openTour} className="studio-tour-btn st-tour">Take a tour</button>
          <label data-studio-search="" className="st-search">
            <Icon name="search" size={18} />
            <input id="studioToolSearch" type="search" placeholder="Search tools…" aria-label="Search tools" autoComplete="off" value={query}
              onChange={event => { const next = event.target.value; setQuery(next); model.setFilters(next, category); }} />
            <span id="studioToolCount" className="st-search-count am-tabular">{visible.length} of {allTools.length} tools</span>
          </label>
        </div>

        <div className="studio-filters st-filters">
          <PillTabs
            items={filters}
            value={category}
            ariaLabel="Filter studio tools by category"
            role="button"
            itemId={(id) => ({ 'data-studio-category': id })}
            onChange={next => { setCategory(next); model.setFilters(query, next); }}
          />
        </div>

        <div className="st-rule" aria-hidden="true" />

        <div id="studioGroups">
          <AnimatePresence mode="popLayout" initial={false}>
            {studioGroups.map(group => {
              const list = visible.filter(tool => toolGroup(tool.route) === group.id);
              if (!list.length) return null;
              return (
                <motion.section
                  key={group.id}
                  data-studio-section=""
                  layout={reduce ? false : 'position'}
                  transition={SPRING_LAYOUT}
                  className="st-group"
                  initial={reduce ? false : { opacity: 0, y: 10 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={reduce ? { opacity: 0 } : { opacity: 0, y: -6, transition: { duration: 0.14 } }}
                >
                  <div className="st-group-head">
                    <h2>{group.label}</h2>
                    <span>{list.length} tool{list.length === 1 ? '' : 's'}</span>
                  </div>
                  <div className="studio-hub-grid st-grid">
                    <AnimatePresence mode="popLayout" initial={false}>
                      {list.map(tool => {
                        const accent = accents[tool.route] ?? '#b9b9c0';
                        return (
                          <motion.div
                            key={tool.route}
                            layout={reduce ? false : 'position'}
                            initial={reduce ? false : { opacity: 0, scale: 0.96, y: 8 }}
                            animate={{ opacity: 1, scale: 1, y: 0 }}
                            exit={reduce ? { opacity: 0 } : { opacity: 0, scale: 0.96, transition: { duration: 0.12 } }}
                            transition={SPRING_LAYOUT}
                            className="st-tool-wrap"
                          >
                            <SpotlightCard
                              className="studio-hub-card st-tool-card"
                              spotlightColor={accent}
                              intensity={0.24}
                              spotlightSize={260}
                              softness={0.72}
                              borderGlow={0.8}
                              proximity={90}
                              grain={0.16}
                              style={{ '--st-accent': accent } as CSSProperties}
                            >
                              <button
                                type="button"
                                data-route={tool.route}
                                data-studio-tool=""
                                data-studio-group={group.id}
                                className="st-tool"
                                onClick={() => model.go(tool.route)}
                              >
                                <ToolIcon route={tool.route} icon={tool.icon} />
                                <span className="st-tool-copy">
                                  <strong>{tool.label}</strong>
                                  <small>{tool.description}</small>
                                </span>
                                <span className="st-tool-arrow" aria-hidden="true"><Icon name="chevron" size={16} /></span>
                              </button>
                            </SpotlightCard>
                          </motion.div>
                        );
                      })}
                    </AnimatePresence>
                  </div>
                </motion.section>
              );
            })}
          </AnimatePresence>
        </div>

        {!visible.length && (
          <motion.p
            id="studioToolEmpty"
            role="status"
            className="st-empty"
            initial={reduce ? false : { opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
          >
            No studio tools match {term ? '“' + query.trim() + '”.' : 'your search.'}
          </motion.p>
        )}
        {activeNotebookId && <SavedArtifactsPanel key={activeNotebookId} notebookId={activeNotebookId} />}
      </div>
    </div>
  );
}
