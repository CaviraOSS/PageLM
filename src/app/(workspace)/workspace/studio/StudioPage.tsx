'use client';

import { useState, type CSSProperties, type MouseEvent } from 'react';
import { Icon } from '../../_components/Icon';

export type StudioModel = {
  title: string;
  reviewed: boolean[];
  checked: boolean[];
  tools: { route: string; label: string; icon: string; description: string }[];
  query: string;
  category: string;
  setFilters: (query: string, category: string) => void;
  go: (route: string) => void;
};

const studioGroups = [
  { id: 'create', label: 'Create', routes: ['notes', 'report', 'video', 'mindmap'] },
  { id: 'study', label: 'Study & review', routes: ['companion', 'transcript', 'learning'] },
  { id: 'practice', label: 'Practise & listen', routes: ['exam', 'podcast', 'debate'] },
  { id: 'organise', label: 'Plan & configure', routes: ['planner', 'models'] },
];

const accents: Record<string, string> = {
  notes: '#c5b3ef', report: '#e6be8a', video: '#e6a1a3', mindmap: '#9daeea',
  companion: '#e3c58b', transcript: '#8bc9df', learning: '#c8a7d8',
  exam: '#e3ad87', podcast: '#8fd7ae', debate: '#e6a3bc',
  planner: '#9bb8e5', models: '#c1c1c8', cards: '#c2b0ea', quiz: '#99d1ba',
};

function toolGroup(route: string) {
  return studioGroups.find(group => group.routes.includes(route))?.id ?? 'organise';
}

function navigate(event: MouseEvent<HTMLButtonElement>, model: StudioModel, route: string) {
  // React owns the Studio subtree; don't dispatch the legacy delegated click as well.
  event.stopPropagation();
  event.nativeEvent.stopImmediatePropagation();
  model.go(route);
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
      className="studio-hub-practice [&:where(*,#tw-sheet-studio)]:[display:flex] [&:where(*,#tw-sheet-studio)]:[flex-direction:column] [&:where(*,#tw-sheet-studio)]:[align-items:stretch] [&:where(*,#tw-sheet-studio)]:[text-align:left] [&:where(*,#tw-sheet-studio)]:[min-width:0] [&:where(*,#tw-sheet-studio)]:[gap:16px] [&:where(*,#tw-sheet-studio)]:[padding:18px]! [&:where(*,#tw-sheet-studio)]:[border:1px_solid_#262626]! [&:where(*,#tw-sheet-studio)]:[border-radius:16px]! [&:where(*,#tw-sheet-studio)]:[background:linear-gradient(155deg,#151515,#0b0b0b)]! [&:where(*,#tw-sheet-studio):hover]:[border-color:#454545]! [&:where(*,#tw-sheet-studio):focus-visible]:[outline:2px_solid_#bcbcbc] [&:where(*,#tw-sheet-studio):focus-visible]:[outline-offset:3px]"
      data-route={route}
      onClick={event => navigate(event, model, route)}
    >
      <div className="[&:where(*,#tw-sheet-studio)]:[display:flex] [&:where(*,#tw-sheet-studio)]:[align-items:center] [&:where(*,#tw-sheet-studio)]:[gap:11px]">
        <ToolIcon route={route} icon={icon} />
        <strong className="[&:where(*,#tw-sheet-studio)]:[flex:1] [&:where(*,#tw-sheet-studio)]:[font-size:15px] [&:where(*,#tw-sheet-studio)]:[font-weight:600] [&:where(*,#tw-sheet-studio)]:[color:#f1f1ef]">{label}</strong>
        <Icon name="right" size={17} />
      </div>
      <div className="[&:where(*,#tw-sheet-studio)]:[display:flex] [&:where(*,#tw-sheet-studio)]:[align-items:baseline] [&:where(*,#tw-sheet-studio)]:[gap:9px] [&:where(*,#tw-sheet-studio)]:[flex-wrap:wrap]">
        <span className="[&:where(*,#tw-sheet-studio)]:[font-size:29px] [&:where(*,#tw-sheet-studio)]:[font-weight:600] [&:where(*,#tw-sheet-studio)]:[letter-spacing:-.04em] [&:where(*,#tw-sheet-studio)]:[color:#f1f1ef]">{count}<span className="[&:where(*,#tw-sheet-studio)]:[font-size:17px] [&:where(*,#tw-sheet-studio)]:[color:#858585]">/{completed.length}</span></span>
        <span className="[&:where(*,#tw-sheet-studio)]:[font-size:12px] [&:where(*,#tw-sheet-studio)]:[color:#a2a2a2]">{status}</span>
      </div>
      <div role="progressbar" aria-label={status} aria-valuenow={count} aria-valuemin={0} aria-valuemax={completed.length || 1}
        className="[&:where(*,#tw-sheet-studio)]:[height:4px] [&:where(*,#tw-sheet-studio)]:[border-radius:8px] [&:where(*,#tw-sheet-studio)]:[background:#292929] [&:where(*,#tw-sheet-studio)]:[overflow:hidden]">
        <div style={{ width: (completed.length ? count / completed.length * 100 : 0) + '%', background: accents[route] }}
          className="[&:where(*,#tw-sheet-studio)]:[height:100%] [&:where(*,#tw-sheet-studio)]:[border-radius:inherit]" />
      </div>
    </button>
  );
}

export default function StudioPage({ model }: { model: StudioModel }) {
  const [query, setQuery] = useState(model.query);
  const [category, setCategory] = useState(model.category);
  const term = query.trim().toLowerCase();
  const visible = model.tools.filter(tool =>
    (category === 'all' || toolGroup(tool.route) === category) &&
    (!term || [tool.label, tool.description, tool.route].join(' ').toLowerCase().includes(term))
  );
  return (
    <div className="page-scroll [&:where(*,#tw-sheet-style)]:[height:100%] [&:where(*,#tw-sheet-style)]:[overflow:auto] [&:where(*,#tw-sheet-style)]:[overscroll-behavior:contain]">
      <div data-react-studio="" className="[&:where(*,#tw-sheet-studio)]:[max-width:1120px] [&:where(*,#tw-sheet-studio)]:[margin:auto] [&:where(*,#tw-sheet-studio)]:[padding:clamp(18px,4vw,42px)_clamp(16px,4vw,38px)_72px] [&:where(*,#tw-sheet-studio)]:[box-sizing:border-box]">
        <header className="[&:where(*,#tw-sheet-studio)]:[margin-bottom:25px]">
          <h1 className="[&:where(*,#tw-sheet-studio)]:[font-size:clamp(27px,3vw,36px)] [&:where(*,#tw-sheet-studio)]:[font-weight:650] [&:where(*,#tw-sheet-studio)]:[letter-spacing:-.04em] [&:where(*,#tw-sheet-studio)]:[color:#f2f2f0] [&:where(*,#tw-sheet-studio)]:[margin:0_0_5px]">{model.title}</h1>
          <p className="[&:where(*,#tw-sheet-studio)]:[color:#a0a0a0] [&:where(*,#tw-sheet-studio)]:[font-size:14px] [&:where(*,#tw-sheet-studio)]:[margin:0]">Create, practise and organise your learning.</p>
        </header>
        <div data-studio-practice="" className="[&:where(*,#tw-sheet-studio)]:[display:grid] [&:where(*,#tw-sheet-studio)]:[grid-template-columns:repeat(2,minmax(0,1fr))] [&:where(*,#tw-sheet-studio)]:[gap:12px] [&:where(*,#tw-sheet-studio)]:[margin-bottom:30px] [@media(max-width:540px)]:[&:where(*,#tw-sheet-studio)]:[grid-template-columns:1fr]">
          <PracticeTile model={model} route="cards" icon="card" label="Flashcards" status="Cards reviewed" completed={model.reviewed} />
          <PracticeTile model={model} route="quiz" icon="quiz" label="Practice quiz" status="Questions checked" completed={model.checked} />
        </div>

        <div className="studio-toolbar [&:where(*,#tw-sheet-studio)]:[display:flex] [&:where(*,#tw-sheet-studio)]:[flex-wrap:wrap] [&:where(*,#tw-sheet-studio)]:[align-items:center] [&:where(*,#tw-sheet-studio)]:[gap:10px] [&:where(*,#tw-sheet-studio)]:[margin-bottom:14px]">
          <h2 className="[&:where(*,#tw-sheet-studio)]:[flex:1] [&:where(*,#tw-sheet-studio)]:[font-size:18px] [&:where(*,#tw-sheet-studio)]:[font-weight:600] [&:where(*,#tw-sheet-studio)]:[color:#ededed] [&:where(*,#tw-sheet-studio)]:[margin:0]">Studio toolkit</h2>
          <button type="button" data-studio-tour="" className="studio-tour-btn [&:where(*,#tw-sheet-studio)]:[border:1px_solid_#292929]! [&:where(*,#tw-sheet-studio)]:[border-radius:9px]! [&:where(*,#tw-sheet-studio)]:[padding:8px_12px]! [&:where(*,#tw-sheet-studio)]:[background:#101010]! [&:where(*,#tw-sheet-studio)]:[font-size:12px] [&:where(*,#tw-sheet-studio)]:[color:#c6c6c6] [&:where(*,#tw-sheet-studio):hover]:[background:#1a1a1a]!">Take a tour</button>
          <label data-studio-search="" className="[&:where(*,#tw-sheet-studio)]:[display:flex] [&:where(*,#tw-sheet-studio)]:[align-items:center] [&:where(*,#tw-sheet-studio)]:[gap:9px] [&:where(*,#tw-sheet-studio)]:[width:100%] [&:where(*,#tw-sheet-studio)]:[padding:0_12px] [&:where(*,#tw-sheet-studio)]:[min-height:44px] [&:where(*,#tw-sheet-studio)]:[border:1px_solid_#2a2a2a] [&:where(*,#tw-sheet-studio)]:[border-radius:11px] [&:where(*,#tw-sheet-studio)]:[background:#0b0b0b] [&:where(*,#tw-sheet-studio)]:[color:#8f8f8f] [&:where(*,#tw-sheet-studio):focus-within]:[border-color:#707070] [&:where(*,#tw-sheet-studio)_input]:[flex:1] [&:where(*,#tw-sheet-studio)_input]:[min-width:0] [&:where(*,#tw-sheet-studio)_input]:[background:transparent]! [&:where(*,#tw-sheet-studio)_input]:[border:0]! [&:where(*,#tw-sheet-studio)_input]:[box-shadow:none]! [&:where(*,#tw-sheet-studio)_input]:[outline:none]! [&:where(*,#tw-sheet-studio)_input]:[padding:10px_0]! [&:where(*,#tw-sheet-studio)_input]:[margin:0]! [&:where(*,#tw-sheet-studio)_input]:[color:#ededed] [&:where(*,#tw-sheet-studio)_input]:[font-size:14px]">
            <Icon name="search" size={19} />
            <input id="studioToolSearch" type="search" placeholder="Search tools…" aria-label="Search tools" autoComplete="off" value={query}
              onChange={event => { const next = event.target.value; setQuery(next); model.setFilters(next, category); }} />
            <span id="studioToolCount" className="[&:where(*,#tw-sheet-studio)]:[font-size:12px] [&:where(*,#tw-sheet-studio)]:[white-space:nowrap]">{visible.length} of {model.tools.length} tools</span>
          </label>
        </div>

        <div className="studio-filters [&:where(*,#tw-sheet-studio)]:[display:flex] [&:where(*,#tw-sheet-studio)]:[flex-wrap:wrap] [&:where(*,#tw-sheet-studio)]:[gap:7px] [&:where(*,#tw-sheet-studio)]:[margin-bottom:26px]" role="group" aria-label="Filter studio tools by category">
          {[{ id: 'all', label: 'All tools' }, ...studioGroups].map(group => (
            <button key={group.id} type="button" data-studio-category={group.id} aria-pressed={category === group.id}
              className="[&:where(*,#tw-sheet-studio)]:[padding:8px_13px]! [&:where(*,#tw-sheet-studio)]:[border:1px_solid_#242424]! [&:where(*,#tw-sheet-studio)]:[border-radius:9px]! [&:where(*,#tw-sheet-studio)]:[background:#0a0a0a]! [&:where(*,#tw-sheet-studio)]:[color:#aaa]! [&:where(*,#tw-sheet-studio)]:[font-size:12px] [&:where(*,#tw-sheet-studio):hover]:[background:#161616]! [&:where(*,#tw-sheet-studio)[aria-pressed=true]]:[background:#e8e8e5]! [&:where(*,#tw-sheet-studio)[aria-pressed=true]]:[border-color:#e8e8e5]! [&:where(*,#tw-sheet-studio)[aria-pressed=true]]:[color:#151515]!"
              onClick={event => { event.stopPropagation(); event.nativeEvent.stopImmediatePropagation(); setCategory(group.id); model.setFilters(query, group.id); }}>
              {group.label}
            </button>
          ))}
        </div>

        <div id="studioGroups">
          {studioGroups.map(group => {
            const list = visible.filter(tool => toolGroup(tool.route) === group.id);
            if (!list.length) return null;
            return (
              <section key={group.id} data-studio-section="" className="[&:where(*,#tw-sheet-studio)]:[margin-bottom:25px]">
                <h2 className="[&:where(*,#tw-sheet-studio)]:[font-size:14px] [&:where(*,#tw-sheet-studio)]:[font-weight:600] [&:where(*,#tw-sheet-studio)]:[color:#d2d2d2] [&:where(*,#tw-sheet-studio)]:[margin:0_0_10px]">{group.label}</h2>
                <div className="studio-hub-grid [&:where(*,#tw-sheet-studio)]:[display:grid] [&:where(*,#tw-sheet-studio)]:[grid-template-columns:repeat(auto-fill,minmax(min(100%,270px),1fr))] [&:where(*,#tw-sheet-studio)]:[gap:10px]">
                  {list.map(tool => (
                    <button key={tool.route} type="button" data-route={tool.route} data-studio-tool="" data-studio-group={group.id}
                      className="studio-hub-card [&:where(*,#tw-sheet-studio)]:[display:flex] [&:where(*,#tw-sheet-studio)]:[align-items:center] [&:where(*,#tw-sheet-studio)]:[gap:12px] [&:where(*,#tw-sheet-studio)]:[width:100%] [&:where(*,#tw-sheet-studio)]:[min-width:0] [&:where(*,#tw-sheet-studio)]:[min-height:82px] [&:where(*,#tw-sheet-studio)]:[text-align:left] [&:where(*,#tw-sheet-studio)]:[padding:14px]! [&:where(*,#tw-sheet-studio)]:[border:1px_solid_#252525]! [&:where(*,#tw-sheet-studio)]:[border-radius:14px]! [&:where(*,#tw-sheet-studio)]:[background:#0c0c0c]! [&:where(*,#tw-sheet-studio)]:[transition:background_.15s_ease,border-color_.15s_ease] [&:where(*,#tw-sheet-studio):hover]:[background:#171717]! [&:where(*,#tw-sheet-studio):hover]:[border-color:#414141]! [&:where(*,#tw-sheet-studio):focus-visible]:[outline:2px_solid_#bcbcbc] [&:where(*,#tw-sheet-studio):focus-visible]:[outline-offset:3px]"
                      onClick={event => navigate(event, model, tool.route)}>
                      <ToolIcon route={tool.route} icon={tool.icon} />
                      <span className="[&:where(*,#tw-sheet-studio)]:[flex:1] [&:where(*,#tw-sheet-studio)]:[min-width:0] [&:where(*,#tw-sheet-studio)]:[display:flex] [&:where(*,#tw-sheet-studio)]:[flex-direction:column] [&:where(*,#tw-sheet-studio)]:[gap:4px]">
                        <strong className="[&:where(*,#tw-sheet-studio)]:[font-size:14px] [&:where(*,#tw-sheet-studio)]:[font-weight:600] [&:where(*,#tw-sheet-studio)]:[color:#ededed]">{tool.label}</strong>
                        <small className="[&:where(*,#tw-sheet-studio)]:[font-size:12px] [&:where(*,#tw-sheet-studio)]:[line-height:1.4] [&:where(*,#tw-sheet-studio)]:[color:#a0a0a0]">{tool.description}</small>
                      </span>
                      <span className="[&:where(*,#tw-sheet-studio)]:[display:flex] [&:where(*,#tw-sheet-studio)]:[flex:none] [&:where(*,#tw-sheet-studio)]:[color:#858585]"><Icon name="chevron" size={16} /></span>
                    </button>
                  ))}
                </div>
              </section>
            );
          })}
        </div>

        {!visible.length && <p id="studioToolEmpty" role="status" className="[&:where(*,#tw-sheet-studio)]:[padding:22px] [&:where(*,#tw-sheet-studio)]:[border:1px_dashed_#343434] [&:where(*,#tw-sheet-studio)]:[border-radius:12px] [&:where(*,#tw-sheet-studio)]:[color:#aaa]">No studio tools match {term ? '“' + query.trim() + '”.' : 'your search.'}</p>}
      </div>
    </div>
  );
}
