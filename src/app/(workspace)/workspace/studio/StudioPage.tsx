'use client';

import {
  useEffect,
  useRef,
  useState,
  type CSSProperties,
  type ReactNode,
} from 'react';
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
  {
    id: 'create',
    label: 'Create',
    routes: ['notes', 'report', 'video', 'mindmap'],
  },
  {
    id: 'study',
    label: 'Study & review',
    routes: ['companion', 'transcript', 'learning'],
  },
  {
    id: 'practice',
    label: 'Practise & listen',
    routes: ['exam', 'podcast', 'debate'],
  },
  {
    id: 'organise',
    label: 'Plan & configure',
    routes: ['planner', 'models'],
  },
];

function toolGroup(route: string) {
  return (
    studioGroups.find(group => group.routes.includes(route))?.id ?? 'organise'
  );
}

function Progress({
  completed,
  label,
}: {
  completed: boolean[];
  label: string;
}) {
  const count = completed.filter(Boolean).length;

  return (
    <div
      className="led-progress"
      role="progressbar"
      aria-label={label}
      aria-valuenow={count}
      aria-valuemin={0}
      aria-valuemax={completed.length}
    >
      {completed.map((done, index) => (
        <i
          key={index}
          className={done ? 'lit' : ''}
          aria-hidden="true"
        />
      ))}
    </div>
  );
}

function StaggerGrid({
  className,
  children,
}: {
  className: string;
  children: ReactNode;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const [entered, setEntered] = useState(false);

  // Only start the stagger animation when the grid scrolls into view. If the
  // user hates motion, or the grid is already on screen, skip the observer
  // dance and show the damn thing immediately.
  useEffect(() => {
    const node = ref.current;
    if (!node) return;

    const rect = node.getBoundingClientRect();
    if (
      window.matchMedia('(prefers-reduced-motion: reduce)').matches ||
      !('IntersectionObserver' in window) ||
      (rect.top < window.innerHeight && rect.bottom > 0)
    ) {
      setEntered(true);
      return;
    }

    const observer = new IntersectionObserver(
      entries => {
        if (entries.some(entry => entry.isIntersecting)) {
          setEntered(true);
          observer.disconnect();
        }
      },
      { threshold: 0.08 },
    );
    observer.observe(node);
    return () => observer.disconnect();
  }, []);

  return (
    <div
      ref={ref}
      className={className + ' am-stagger-grid' + (entered ? ' is-in' : '')}
      data-react-studio-grid=""
    >
      {children}
    </div>
  );
}

function PracticeTile({
  model,
  route,
  icon,
  label,
  status,
  completed,
  secondary = false,
}: {
  model: StudioModel;
  route: string;
  icon: string;
  label: string;
  status: string;
  completed: boolean[];
  secondary?: boolean;
}) {
  return (
    <button
      type="button"
      className={
        'practice-tile texture-surface am-stagger-item' +
        (secondary ? ' secondary' : '')
      }
      style={{ '--i': secondary ? 1 : 0 } as CSSProperties}
      data-route={route}
      onClick={event => {
        event.stopPropagation();
        event.nativeEvent.stopImmediatePropagation();
        model.go(route);
      }}
    >
      <div className="practice-widget-body">
        <div className="tile-top">
          <Icon name={icon} size={23} />
          <span>{label}</span>
        </div>
        <div className="tile-bottom">
          <span className="study-readout">
            {completed.filter(Boolean).length}/{completed.length}
          </span>
          <p>{status}</p>
        </div>
        <Progress label={status} completed={completed} />
      </div>
      <span className="widget-arrow">
        <Icon name="right" size={23} />
      </span>
    </button>
  );
}

export default function StudioPage({ model }: { model: StudioModel }) {
  const [query, setQuery] = useState(model.query);
  const [category, setCategory] = useState(model.category);
  const term = query.trim().toLowerCase();

  // Filtering happens twice: locally for instant typing feedback and through
  // the model so the old runtime's counters and hidden tabs stay in sync.
  // Redundant? Yep. Does removing it break the legacy integrator? Also yep.
  const visible = model.tools.filter(
    tool =>
      (category === 'all' || toolGroup(tool.route) === category) &&
      (!term ||
        [tool.label, tool.description, tool.route]
          .join(' ')
          .toLowerCase()
          .includes(term)),
  );
  const visibleRoutes = new Set(visible.map(tool => tool.route));

  return (
    <div className="page-scroll">
      <div className="page">
        <div className="page-head">
          <div>
            <h1>{model.title}</h1>
            <p>
              Everything you need to create, practise and organise your learning
            </p>
          </div>
        </div>

        <StaggerGrid className="practice-lead study-practice">
          <PracticeTile
            model={model}
            route="cards"
            icon="card"
            label="Flashcards"
            status="Cards reviewed"
            completed={model.reviewed}
          />
          <PracticeTile
            model={model}
            route="quiz"
            icon="quiz"
            label="Practice quiz"
            status="Questions checked"
            completed={model.checked}
            secondary
          />
        </StaggerGrid>

        <div className="studio-toolbar">
          <div>
            <div className="section-title" style={{ marginBottom: 4 }}>
              Studio toolkit
            </div>
            <p className="studio-toolbar-count" id="studioToolCount">
              {visible.length} of {model.tools.length} tools
            </p>
          </div>

          <label className="studio-search">
            <span className="sr-only">Search studio tools</span>
            <Icon name="search" size={18} />
            <input
              id="studioToolSearch"
              type="search"
              placeholder="Search tools…"
              autoComplete="off"
              value={query}
              onChange={event => { const next = event.target.value; setQuery(next); model.setFilters(next, category); }}
            />
          </label>

          <button type="button" className="studio-tour-btn" data-studio-tour="">
            <svg
              width="14"
              height="14"
              viewBox="0 0 16 16"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.6"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <path d="M8 2.2 9.8 6l4 .7-2.9 2.8.7 4L8 11.6 4.4 13.5l.7-4L2.2 6.7l4-.7Z" />
            </svg>
            <span>Take a tour</span>
          </button>
        </div>

        <div
          className="studio-filters"
          role="group"
          aria-label="Filter studio tools by category"
        >
          {[{ id: 'all', label: 'All tools' }, ...studioGroups].map(group => (
            <button
              key={group.id}
              className={
                'studio-filter' + (category === group.id ? ' active' : '')
              }
              type="button"
              data-studio-category={group.id}
              aria-pressed={category === group.id}
              onClick={event => {
                event.stopPropagation();
                event.nativeEvent.stopImmediatePropagation();
                setCategory(group.id);
                model.setFilters(query, group.id);
              }}
            >
              {group.label}
            </button>
          ))}
        </div>

        <div id="studioGroups">
          {studioGroups.map(group => {
            const list = model.tools.filter(
              tool => toolGroup(tool.route) === group.id,
            );
            const count = list.filter(tool =>
              visibleRoutes.has(tool.route),
            ).length;

            return (
              <section
                key={group.id}
                className="studio-group"
                data-studio-section=""
                hidden={!count}
              >
                <div className="studio-group-head">
                  <h2>{group.label}</h2>
                  <span data-studio-count="">
                    {count} tool{count === 1 ? '' : 's'}
                  </span>
                </div>

                <StaggerGrid className="tools-list">
                  {list.map((tool, index) => (
                    <button
                      key={tool.route}
                      type="button"
                      className="tool-link am-stagger-item"
                      style={{ '--i': Math.min(index, 5) } as CSSProperties}
                      data-route={tool.route}
                      data-studio-tool=""
                      data-studio-group={group.id}
                      data-studio-search={[
                        tool.label,
                        tool.description,
                        tool.route,
                      ]
                        .join(' ')
                        .toLowerCase()}
                      hidden={!visibleRoutes.has(tool.route)}
                      onClick={event => {
                        event.stopPropagation();
                        event.nativeEvent.stopImmediatePropagation();
                        model.go(tool.route);
                      }}
                    >
                      <span className="studio-tool-icon" aria-hidden="true">
                        <Icon name={tool.icon} />
                      </span>
                      <span>
                        <strong>{tool.label}</strong>
                        <small>{tool.description}</small>
                      </span>
                      <Icon name="chevron" size={15} />
                    </button>
                  ))}
                </StaggerGrid>
              </section>
            );
          })}
        </div>

        <p
          className="studio-empty"
          id="studioToolEmpty"
          hidden={visible.length > 0}
        >
          No studio tools match {term ? '“' + query.trim() + '”.' : 'your search.'}
        </p>
      </div>
    </div>
  );
}
