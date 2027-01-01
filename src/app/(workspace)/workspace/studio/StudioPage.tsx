'use client';

import { useState, type CSSProperties } from 'react';
import { Icon } from '../../_components/Icon';
import SavedArtifactsPanel from '../../_components/SavedArtifactsPanel';
import { useWorkspace } from '../../_components/WorkspaceProvider';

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
  return (
    <span
      className="studio-hub-icon [&:where(*,#tw-sheet-studio)]:[display:grid] [&:where(*,#tw-sheet-studio)]:[place-items:center] [&:where(*,#tw-sheet-studio)]:[width:44px] [&:where(*,#tw-sheet-studio)]:[height:44px] [&:where(*,#tw-sheet-studio)]:[flex:0_0_44px] [&:where(*,#tw-sheet-studio)]:[border-radius:12px] [&:where(*,#tw-sheet-studio)]:[background:color-mix(in_srgb,var(--studio-accent)_12%,#0a0a0a)]! [&:where(*,#tw-sheet-studio)]:[border:1px_solid_color-mix(in_srgb,var(--studio-accent)_25%,#101010)] [&:where(*,#tw-sheet-studio)]:[color:var(--studio-accent)]! [&:where(*,#tw-sheet-studio)_svg]:[display:block] [&:where(*,#tw-sheet-studio)_svg]:[color:var(--studio-accent)]! [&:where(*,#tw-sheet-studio)_svg]:[stroke:currentColor]! [&:where(*,#tw-sheet-studio)_svg]:[width:23px] [&:where(*,#tw-sheet-studio)_svg]:[height:23px]"
      style={{ '--studio-accent': accents[route] ?? '#b9b9c0' } as CSSProperties}
      aria-hidden="true"
    >
      <Icon name={icon} size={23} />
    </span>
  );
}

function PracticeTile({ model, route, icon, label, status, completed }: {
  model: StudioModel; route: string; icon: string; label: string; status: string; completed: boolean[];
}) {
  const count = completed.filter(Boolean).length;
  return (
    <button
      type="button"
      className="studio-hub-practice [&:where(*,#tw-sheet-studio)]:[display:flex] [&:where(*,#tw-sheet-studio)]:[flex-direction:column] [&:where(*,#tw-sheet-studio)]:[align-items:stretch] [&:where(*,#tw-sheet-studio)]:[text-align:left] [&:where(*,#tw-sheet-studio)]:[min-width:0] [&:where(*,#tw-sheet-studio)]:[gap:15px] [&:where(*,#tw-sheet-studio)]:[padding:18px]! [&:where(*,#tw-sheet-studio)]:[border:1px_solid_#1b1d24]! [&:where(*,#tw-sheet-studio)]:[border-radius:16px]! [&:where(*,#tw-sheet-studio)]:[background:#060608]! [&:where(*,#tw-sheet-studio)]:[cursor:pointer] [&:where(*,#tw-sheet-studio)]:[transition:background_.15s_ease,border-color_.15s_ease] [&:where(*,#tw-sheet-studio):hover]:[background:#0b0e16]! [&:where(*,#tw-sheet-studio):hover]:[border-color:#344163]! [&:where(*,#tw-sheet-studio):focus-visible]:[outline:2px_solid_var(--focus-ring)] [&:where(*,#tw-sheet-studio):focus-visible]:[outline-offset:2px]"
      data-route={route}
      onClick={() => model.go(route)}
    >
      <div className="[&:where(*,#tw-sheet-studio)]:[display:flex] [&:where(*,#tw-sheet-studio)]:[align-items:center] [&:where(*,#tw-sheet-studio)]:[gap:11px] [&:where(*,#tw-sheet-studio)]:[color:#7f8596]">
        <ToolIcon route={route} icon={icon} />
        <strong className="[&:where(*,#tw-sheet-studio)]:[flex:1] [&:where(*,#tw-sheet-studio)]:[font-size:15px] [&:where(*,#tw-sheet-studio)]:[font-weight:600] [&:where(*,#tw-sheet-studio)]:[color:#f1f2f5]">{label}</strong>
        <Icon name="right" size={17} />
      </div>
      <div className="[&:where(*,#tw-sheet-studio)]:[display:flex] [&:where(*,#tw-sheet-studio)]:[align-items:baseline] [&:where(*,#tw-sheet-studio)]:[gap:9px] [&:where(*,#tw-sheet-studio)]:[flex-wrap:wrap]">
        <span className="[&:where(*,#tw-sheet-studio)]:[font-size:29px] [&:where(*,#tw-sheet-studio)]:[font-weight:600] [&:where(*,#tw-sheet-studio)]:[letter-spacing:-.04em] [&:where(*,#tw-sheet-studio)]:[font-variant-numeric:tabular-nums] [&:where(*,#tw-sheet-studio)]:[color:#f2f3f6]">{count}<span className="[&:where(*,#tw-sheet-studio)]:[font-size:17px] [&:where(*,#tw-sheet-studio)]:[color:#7a7f8e]">/{completed.length}</span></span>
        <span className="[&:where(*,#tw-sheet-studio)]:[font-size:12px] [&:where(*,#tw-sheet-studio)]:[color:#999da8]">{status}</span>
      </div>
      <div role="progressbar" aria-label={status} aria-valuenow={count} aria-valuemin={0} aria-valuemax={completed.length || 1}
        className="[&:where(*,#tw-sheet-studio)]:[height:4px] [&:where(*,#tw-sheet-studio)]:[border-radius:8px] [&:where(*,#tw-sheet-studio)]:[background:#161820] [&:where(*,#tw-sheet-studio)]:[overflow:hidden]">
        <div style={{ width: (completed.length ? count / completed.length * 100 : 0) + '%', background: accents[route] }}
          className="[&:where(*,#tw-sheet-studio)]:[height:100%] [&:where(*,#tw-sheet-studio)]:[border-radius:inherit]" />
      </div>
    </button>
  );
}

export default function StudioPage({ model }: { model: StudioModel }) {
  const { activeNotebookId } = useWorkspace();
  const [query, setQuery] = useState(model.query);
  const [category, setCategory] = useState(model.category);
  const existingRoutes = new Set(model.tools.map(tool => tool.route));
  const allTools = [
    ...EXTRA_STUDIO_TOOLS.filter(tool => !existingRoutes.has(tool.route)),
    ...model.tools,
  ];
  const term = query.trim().toLowerCase();
  const visible = allTools.filter(tool =>
    (category === 'all' || toolGroup(tool.route) === category) &&
    (!term || [tool.label, tool.description, tool.route].join(' ').toLowerCase().includes(term))
  );
  return (
    <div className="page-scroll [&:where(*,#tw-sheet-style)]:[height:100%] [&:where(*,#tw-sheet-style)]:[overflow:auto] [&:where(*,#tw-sheet-style)]:[overscroll-behavior:contain]">
      <div data-react-studio="" className="[&:where(*,#tw-sheet-studio)]:[max-width:1040px] [&:where(*,#tw-sheet-studio)]:[margin:auto] [&:where(*,#tw-sheet-studio)]:[padding:clamp(20px,3.6vw,38px)_clamp(16px,3.6vw,34px)_72px] [&:where(*,#tw-sheet-studio)]:[box-sizing:border-box]">
        <header className="[&:where(*,#tw-sheet-studio)]:[margin-bottom:24px] [&:where(*,#tw-sheet-studio)]:[padding-bottom:18px] [&:where(*,#tw-sheet-studio)]:[border-bottom:1px_solid_#ffffff14]">
          <h1 className="[&:where(*,#tw-sheet-studio)]:[font-size:clamp(30px,3.3vw,42px)] [&:where(*,#tw-sheet-studio)]:[font-weight:700] [&:where(*,#tw-sheet-studio)]:[line-height:1.08] [&:where(*,#tw-sheet-studio)]:[letter-spacing:-.045em] [&:where(*,#tw-sheet-studio)]:[color:#f4f4f6] [&:where(*,#tw-sheet-studio)]:[margin:0_0_7px]">{model.title}</h1>
          <p className="[&:where(*,#tw-sheet-studio)]:[color:#999da8] [&:where(*,#tw-sheet-studio)]:[font-size:13.5px] [&:where(*,#tw-sheet-studio)]:[margin:0]">Create, practise and organise your learning.</p>
        </header>
        <div data-studio-practice="" className="[&:where(*,#tw-sheet-studio)]:[display:grid] [&:where(*,#tw-sheet-studio)]:[grid-template-columns:repeat(2,minmax(0,1fr))] [&:where(*,#tw-sheet-studio)]:[gap:12px] [&:where(*,#tw-sheet-studio)]:[margin-bottom:28px] [@media(max-width:540px)]:[&:where(*,#tw-sheet-studio)]:[grid-template-columns:1fr]">
          <PracticeTile model={model} route="cards" icon="card" label="Flashcards" status="Cards reviewed" completed={model.reviewed} />
          <PracticeTile model={model} route="quiz" icon="quiz" label="Practice quiz" status="Questions checked" completed={model.checked} />
        </div>

        <div className="studio-toolbar [&:where(*,#tw-sheet-studio)]:[display:flex] [&:where(*,#tw-sheet-studio)]:[flex-wrap:wrap] [&:where(*,#tw-sheet-studio)]:[align-items:center] [&:where(*,#tw-sheet-studio)]:[gap:10px] [&:where(*,#tw-sheet-studio)]:[margin-bottom:14px]">
          <h2 className="[&:where(*,#tw-sheet-studio)]:[flex:1] [&:where(*,#tw-sheet-studio)]:[font-size:17px] [&:where(*,#tw-sheet-studio)]:[font-weight:650] [&:where(*,#tw-sheet-studio)]:[letter-spacing:-.02em] [&:where(*,#tw-sheet-studio)]:[color:#eef0f4] [&:where(*,#tw-sheet-studio)]:[margin:0]">Studio toolkit</h2>
          <button type="button" data-studio-tour="" onClick={model.openTour} className="studio-tour-btn [&:where(*,#tw-sheet-studio)]:[border:1px_solid_#1e212b]! [&:where(*,#tw-sheet-studio)]:[border-radius:10px]! [&:where(*,#tw-sheet-studio)]:[padding:8px_13px]! [&:where(*,#tw-sheet-studio)]:[background:#060608]! [&:where(*,#tw-sheet-studio)]:[font-size:12px] [&:where(*,#tw-sheet-studio)]:[font-weight:500] [&:where(*,#tw-sheet-studio)]:[color:#cfd3de] [&:where(*,#tw-sheet-studio)]:[cursor:pointer] [&:where(*,#tw-sheet-studio)]:[transition:background_.15s_ease,border-color_.15s_ease,color_.15s_ease] [&:where(*,#tw-sheet-studio):hover]:[background:#0f1422]! [&:where(*,#tw-sheet-studio):hover]:[border-color:#3a486e]! [&:where(*,#tw-sheet-studio):hover]:[color:#f2f5ff]! [&:where(*,#tw-sheet-studio):focus-visible]:[outline:2px_solid_var(--focus-ring)] [&:where(*,#tw-sheet-studio):focus-visible]:[outline-offset:2px]">Take a tour</button>
          <label data-studio-search="" className="[&:where(*,#tw-sheet-studio)]:[display:flex] [&:where(*,#tw-sheet-studio)]:[align-items:center] [&:where(*,#tw-sheet-studio)]:[gap:9px] [&:where(*,#tw-sheet-studio)]:[width:100%] [&:where(*,#tw-sheet-studio)]:[padding:0_13px] [&:where(*,#tw-sheet-studio)]:[min-height:44px] [&:where(*,#tw-sheet-studio)]:[border:1px_solid_#1c1f28] [&:where(*,#tw-sheet-studio)]:[border-radius:12px] [&:where(*,#tw-sheet-studio)]:[background:#040406] [&:where(*,#tw-sheet-studio)]:[color:#838896] [&:where(*,#tw-sheet-studio)]:[transition:border-color_.15s_ease,box-shadow_.15s_ease] [&:where(*,#tw-sheet-studio):focus-within]:[border-color:var(--focus-ring)] [&:where(*,#tw-sheet-studio):focus-within]:[box-shadow:0_0_0_1px_#5f70ad33] [&:where(*,#tw-sheet-studio)_input]:[flex:1] [&:where(*,#tw-sheet-studio)_input]:[min-width:0] [&:where(*,#tw-sheet-studio)_input]:[background:transparent]! [&:where(*,#tw-sheet-studio)_input]:[border:0]! [&:where(*,#tw-sheet-studio)_input]:[box-shadow:none]! [&:where(*,#tw-sheet-studio)_input]:[outline:none]! [&:where(*,#tw-sheet-studio)_input]:[padding:10px_0]! [&:where(*,#tw-sheet-studio)_input]:[margin:0]! [&:where(*,#tw-sheet-studio)_input]:[color:#f0f1f5] [&:where(*,#tw-sheet-studio)_input]:[font-size:14px]">
            <Icon name="search" size={18} />
            <input id="studioToolSearch" type="search" placeholder="Search tools…" aria-label="Search tools" autoComplete="off" value={query}
              onChange={event => { const next = event.target.value; setQuery(next); model.setFilters(next, category); }} />
            <span id="studioToolCount" className="[&:where(*,#tw-sheet-studio)]:[font-size:12px] [&:where(*,#tw-sheet-studio)]:[font-variant-numeric:tabular-nums] [&:where(*,#tw-sheet-studio)]:[color:#7f8493] [&:where(*,#tw-sheet-studio)]:[white-space:nowrap]">{visible.length} of {allTools.length} tools</span>
          </label>
        </div>

        <div className="studio-filters [&:where(*,#tw-sheet-studio)]:[display:flex] [&:where(*,#tw-sheet-studio)]:[flex-wrap:wrap] [&:where(*,#tw-sheet-studio)]:[gap:7px] [&:where(*,#tw-sheet-studio)]:[margin-bottom:26px]" role="group" aria-label="Filter studio tools by category">
          {[{ id: 'all', label: 'All tools' }, ...studioGroups].map(group => (
            <button key={group.id} type="button" data-studio-category={group.id} aria-pressed={category === group.id}
              className="[&:where(*,#tw-sheet-studio)]:[padding:8px_13px]! [&:where(*,#tw-sheet-studio)]:[border:1px_solid_#1c1f28]! [&:where(*,#tw-sheet-studio)]:[border-radius:10px]! [&:where(*,#tw-sheet-studio)]:[background:#050507]! [&:where(*,#tw-sheet-studio)]:[color:#9ba0ad]! [&:where(*,#tw-sheet-studio)]:[font-size:12px] [&:where(*,#tw-sheet-studio)]:[font-weight:500] [&:where(*,#tw-sheet-studio)]:[cursor:pointer] [&:where(*,#tw-sheet-studio)]:[transition:background_.15s_ease,border-color_.15s_ease,color_.15s_ease] [&:where(*,#tw-sheet-studio):hover]:[background:#0c101b]! [&:where(*,#tw-sheet-studio):hover]:[border-color:#2e3854]! [&:where(*,#tw-sheet-studio):hover]:[color:#dfe5f4]! [&:where(*,#tw-sheet-studio)[aria-pressed=true]]:[background:#10172b]! [&:where(*,#tw-sheet-studio)[aria-pressed=true]]:[border-color:#4b619c]! [&:where(*,#tw-sheet-studio)[aria-pressed=true]]:[color:#eef3ff]! [&:where(*,#tw-sheet-studio):focus-visible]:[outline:2px_solid_var(--focus-ring)] [&:where(*,#tw-sheet-studio):focus-visible]:[outline-offset:2px]"
              onClick={() => { setCategory(group.id); model.setFilters(query, group.id); }}>
              {group.label}
            </button>
          ))}
        </div>

        <div id="studioGroups">
          {studioGroups.map(group => {
            const list = visible.filter(tool => toolGroup(tool.route) === group.id);
            if (!list.length) return null;
            return (
              <section key={group.id} data-studio-section="" className="[&:where(*,#tw-sheet-studio)]:[margin-bottom:24px]">
                <h2 className="[&:where(*,#tw-sheet-studio)]:[font-size:13.5px] [&:where(*,#tw-sheet-studio)]:[font-weight:600] [&:where(*,#tw-sheet-studio)]:[letter-spacing:-.01em] [&:where(*,#tw-sheet-studio)]:[color:#c9cdd8] [&:where(*,#tw-sheet-studio)]:[margin:0_0_10px]">{group.label}</h2>
                <div className="studio-hub-grid [&:where(*,#tw-sheet-studio)]:[display:grid] [&:where(*,#tw-sheet-studio)]:[grid-template-columns:repeat(auto-fill,minmax(min(100%,270px),1fr))] [&:where(*,#tw-sheet-studio)]:[gap:10px]">
                  {list.map(tool => (
                    <button key={tool.route} type="button" data-route={tool.route} data-studio-tool="" data-studio-group={group.id}
                      className="studio-hub-card [&:where(*,#tw-sheet-studio)]:[display:flex] [&:where(*,#tw-sheet-studio)]:[align-items:center] [&:where(*,#tw-sheet-studio)]:[gap:12px] [&:where(*,#tw-sheet-studio)]:[width:100%] [&:where(*,#tw-sheet-studio)]:[min-width:0] [&:where(*,#tw-sheet-studio)]:[min-height:80px] [&:where(*,#tw-sheet-studio)]:[text-align:left] [&:where(*,#tw-sheet-studio)]:[padding:14px]! [&:where(*,#tw-sheet-studio)]:[border:1px_solid_#1b1d24]! [&:where(*,#tw-sheet-studio)]:[border-radius:14px]! [&:where(*,#tw-sheet-studio)]:[background:#060608]! [&:where(*,#tw-sheet-studio)]:[cursor:pointer] [&:where(*,#tw-sheet-studio)]:[transition:background_.15s_ease,border-color_.15s_ease] [&:where(*,#tw-sheet-studio):hover]:[background:#0b0e16]! [&:where(*,#tw-sheet-studio):hover]:[border-color:#344163]! [&:where(*,#tw-sheet-studio):focus-visible]:[outline:2px_solid_var(--focus-ring)] [&:where(*,#tw-sheet-studio):focus-visible]:[outline-offset:2px]"
                      onClick={() => model.go(tool.route)}>
                      <ToolIcon route={tool.route} icon={tool.icon} />
                      <span className="[&:where(*,#tw-sheet-studio)]:[flex:1] [&:where(*,#tw-sheet-studio)]:[min-width:0] [&:where(*,#tw-sheet-studio)]:[display:flex] [&:where(*,#tw-sheet-studio)]:[flex-direction:column] [&:where(*,#tw-sheet-studio)]:[gap:3px]">
                        <strong className="[&:where(*,#tw-sheet-studio)]:[font-size:14px] [&:where(*,#tw-sheet-studio)]:[font-weight:600] [&:where(*,#tw-sheet-studio)]:[color:#eef0f4]">{tool.label}</strong>
                        <small className="[&:where(*,#tw-sheet-studio)]:[font-size:12px] [&:where(*,#tw-sheet-studio)]:[line-height:1.4] [&:where(*,#tw-sheet-studio)]:[color:#9599a6]">{tool.description}</small>
                      </span>
                      <span className="[&:where(*,#tw-sheet-studio)]:[display:flex] [&:where(*,#tw-sheet-studio)]:[flex:none] [&:where(*,#tw-sheet-studio)]:[color:#6d7280]"><Icon name="chevron" size={16} /></span>
                    </button>
                  ))}
                </div>
              </section>
            );
          })}
        </div>

        {!visible.length && <p id="studioToolEmpty" role="status" className="[&:where(*,#tw-sheet-studio)]:[padding:22px] [&:where(*,#tw-sheet-studio)]:[border:1px_dashed_#262b3b] [&:where(*,#tw-sheet-studio)]:[border-radius:14px] [&:where(*,#tw-sheet-studio)]:[background:#060608] [&:where(*,#tw-sheet-studio)]:[color:#9ea3b0]">No studio tools match {term ? '“' + query.trim() + '”.' : 'your search.'}</p>}
        {activeNotebookId && <SavedArtifactsPanel key={activeNotebookId} notebookId={activeNotebookId} />}
      </div>
    </div>
  );
}
