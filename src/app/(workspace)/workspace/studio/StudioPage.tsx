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
      className="led-progress [&:where(*,#tw-sheet-style)]:[display:flex] [&:where(*,#tw-sheet-style)]:[height:9px] [&:where(*,#tw-sheet-style)]:[width:100%] [&:where(*,#tw-sheet-style)]:[max-width:100%] [&:where(*,#tw-sheet-style)]:[align-items:center] [&:where(*,#tw-sheet-style)]:[gap:7px] [&:where(*,#tw-sheet-style)_i]:[display:block] [&:where(*,#tw-sheet-style)_i]:[flex:none] [&:where(*,#tw-sheet-style)_i]:[height:7px] [&:where(*,#tw-sheet-style)_i]:[min-width:7px] [&:where(*,#tw-sheet-style)_i]:[border-radius:50%] [&:where(*,#tw-sheet-style)_i]:[background:#323232] [&:where(*,#tw-sheet-style)_i]:[border:1px_solid_#ffffff0f] [&:where(*,#tw-sheet-style)_i.lit]:[background:#dededb] [&:where(*,#tw-sheet-style)_i.lit]:[border-color:#dededb] [&:where(*,#tw-sheet-style)_i]:[width:7px] [&:where(*,#tw-sheet-style)_i]:[border-color:#ffffff16] [.practice-tile_&:where(*,#tw-sheet-amoled)]:[background:#ffffff30] [.practice-tile.secondary_&:where(*,#tw-sheet-amoled)]:[background:#ffffff12] [.practice-tile_&:where(*,#tw-sheet-amoled)_i.lit]:[background:currentColor] [&:where(*,#tw-sheet-amoled)]:[background:#1a1a1f] [&:where(*,#tw-sheet-amoled)]:[overflow:hidden] [&:where(*,#tw-sheet-amoled)]:[border-radius:99px] [&:where(*,#tw-sheet-amoled)_i.lit]:[background:#eef0ff]"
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
        'practice-tile texture-surface am-stagger-item [&:where(*,#tw-sheet-style)]:[position:relative] [&:where(*,#tw-sheet-style)]:[isolation:isolate] [&:where(*,#tw-sheet-style)]:[overflow:hidden] [&:where(*,#tw-sheet-style)::before]:[content:\'\'] [&:where(*,#tw-sheet-style)::before]:[position:absolute] [&:where(*,#tw-sheet-style)::before]:[inset:0] [&:where(*,#tw-sheet-style)::before]:[z-index:-1] [&:where(*,#tw-sheet-style)::before]:[pointer-events:none] [&:where(*,#tw-sheet-style)::before]:[background:radial-gradient(circle_at_1px_1px,rgba(var(--optical-rgb),.33)_.55px,transparent_1.3px)_0_0/5px_5px,_radial-gradient(circle_at_1px_1px,rgba(var(--optical-rgb),.16)_.55px,transparent_1.25px)_2.5px_2.5px/5px_5px,_radial-gradient(ellipse_at_100%_0%,rgba(var(--optical-rgb),.055)_0%,rgba(var(--optical-rgb),.014)_40%,transparent_75%)] [&:where(*,#tw-sheet-style)::before]:[-webkit-mask-image:radial-gradient(ellipse_77%_106%_at_100%_0%,#000_0%,rgba(0,0,0,.70)_38%,transparent_100%)] [&:where(*,#tw-sheet-style)::before]:[mask-image:radial-gradient(ellipse_77%_106%_at_100%_0%,#000_0%,rgba(0,0,0,.70)_38%,transparent_100%)] [&:where(*,#tw-sheet-style)::before]:[opacity:calc(var(--optical-intensity)_*_.95)] [&:where(*,#tw-sheet-style)::before]:[transition:opacity_.3s_ease] [&:where(*,#tw-sheet-style):hover::before]:[opacity:var(--optical-intensity)] [.optical-still_&:where(*,#tw-sheet-style)::before]:[animation:none] [.artwork-off_&:where(*,#tw-sheet-style)::before]:[display:none] [.focus-mode_&:where(*,#tw-sheet-style)::before]:[display:none] [.rail-brand&:where(*,#tw-sheet-style)::before]:[-webkit-mask-image:radial-gradient(ellipse_55%_95%_at_100%_0%,#000,transparent_100%)] [.rail-brand&:where(*,#tw-sheet-style)::before]:[mask-image:radial-gradient(ellipse_55%_95%_at_100%_0%,#000,transparent_100%)] [.rail-brand&:where(*,#tw-sheet-style)::before]:[opacity:calc(var(--optical-intensity)_*_.38)] [.rail-brand&:where(*,#tw-sheet-style):hover::before]:[opacity:calc(var(--optical-intensity)_*_.45)] [@media(prefers-reduced-motion:reduce)]:[&:where(*,#tw-sheet-style)::before]:[animation:none]! [@media(prefers-reduced-motion:reduce)]:[&:where(*,#tw-sheet-style)::before]:[transition:none]! [.rail-brand&:where(*,#tw-sheet-style)]:[overflow:visible] [.rail-brand&:where(*,#tw-sheet-style)::before]:[border-radius:7px] [&:where(*,#tw-sheet-style)::before]:[display:none]! [&:where(*,#tw-sheet-style)::after]:[display:none]! [&:where(*,#tw-sheet-amoled)]:[opacity:1] [&:where(*,#tw-sheet-amoled)]:[transform:none] [.am-stagger-grid:not(.is-in)_&:where(*,#tw-sheet-amoled)]:[opacity:0] [.am-stagger-grid:not(.is-in)_&:where(*,#tw-sheet-amoled)]:[transform:translateY(6px)] [.am-stagger-grid.is-in_&:where(*,#tw-sheet-amoled)]:[animation:am-rise_220ms_var(--ease-out)_backwards] [.am-stagger-grid.is-in_&:where(*,#tw-sheet-amoled)]:[animation-delay:calc(var(--i,_0)_*_24ms)] [@media(prefers-reduced-motion:reduce)]:[&:where(*,#tw-sheet-amoled)]:[opacity:1]! [@media(prefers-reduced-motion:reduce)]:[&:where(*,#tw-sheet-amoled)]:[transform:none]! [@media(prefers-reduced-motion:reduce)]:[&:where(*,#tw-sheet-amoled)]:[animation:none]! [.optical-still_&:where(*,#tw-sheet-amoled)]:[opacity:1]! [.optical-still_&:where(*,#tw-sheet-amoled)]:[transform:none]! [.optical-still_&:where(*,#tw-sheet-amoled)]:[animation:none]!' +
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
      <div className="practice-widget-body [&:where(*,#tw-sheet-style)]:[display:flex] [&:where(*,#tw-sheet-style)]:[min-width:0px] [&:where(*,#tw-sheet-style)]:[flex:1] [&:where(*,#tw-sheet-style)]:[flex-direction:column] [&:where(*,#tw-sheet-style)]:[justify-content:space-between] [&:where(*,#tw-sheet-style)]:[gap:13px] [@media(max-width:740px)]:[.study-practice_&:where(*,#tw-sheet-style)]:[gap:9px] [&:where(*,#tw-sheet-style)]:[z-index:1] [&:where(*,#tw-sheet-style)]:[position:relative] [.study-practice_&:where(*,#tw-sheet-style)]:[max-width:calc(100%_-_96px)] [.artwork-off_.study-practice_&:where(*,#tw-sheet-style)]:[max-width:none] [.focus-mode_.study-practice_&:where(*,#tw-sheet-style)]:[max-width:none] [@media(max-width:1050px)]:[.study-practice_&:where(*,#tw-sheet-style)]:[max-width:calc(100%_-_66px)] [@media(max-width:740px)]:[.study-practice_&:where(*,#tw-sheet-style)]:[max-width:calc(100%_-_90px)] [@media(max-width:360px)]:[.study-practice_&:where(*,#tw-sheet-style)]:[max-width:calc(100%_-_60px)] [.study-practice_&:where(*,#tw-sheet-style)]:[justify-content:space-between]">
        <div className="tile-top [.practice-tile_&:where(*,#tw-sheet-style)]:[display:flex] [.practice-tile_&:where(*,#tw-sheet-style)]:[width:100%] [.practice-tile_&:where(*,#tw-sheet-style)]:[align-items:center] [.practice-tile_&:where(*,#tw-sheet-style)]:[justify-content:space-between] [.practice-tile_&:where(*,#tw-sheet-style)]:[gap:8px] [.practice-tile_&:where(*,#tw-sheet-style)]:[font-size:12px] [.practice-tile_&:where(*,#tw-sheet-style)]:[font-weight:600] [.practice-tile_&:where(*,#tw-sheet-style)>svg]:[height:32px] [.practice-tile_&:where(*,#tw-sheet-style)>svg]:[width:32px] [.study-practice_&:where(*,#tw-sheet-style)]:[justify-content:flex-start] [.study-practice_&:where(*,#tw-sheet-style)]:[gap:9px] [.study-practice_&:where(*,#tw-sheet-style)]:[font-size:14px] [.study-practice_&:where(*,#tw-sheet-style)]:[font-weight:600] [.study-practice_&:where(*,#tw-sheet-style)]:[color:#d6d6d6] [.study-practice_&:where(*,#tw-sheet-style)]:[letter-spacing:-.025em] [.study-practice_&:where(*,#tw-sheet-style)>svg]:[height:21px] [.study-practice_&:where(*,#tw-sheet-style)>svg]:[width:21px] [.study-practice_&:where(*,#tw-sheet-style)>svg]:[color:#c2c2c2] [@media(max-width:740px)]:[.study-practice_&:where(*,#tw-sheet-style)]:[font-size:13px] [.study-practice_&:where(*,#tw-sheet-style)]:[flex-shrink:0] [.study-practice_&:where(*,#tw-sheet-style)_span]:[white-space:nowrap] [.practice-tile_&:where(*,#tw-sheet-amoled)_>_svg]:[background:#0c0c0f]! [.practice-tile_&:where(*,#tw-sheet-amoled)_>_svg]:[border:1px_solid_#222228]! [.practice-tile_&:where(*,#tw-sheet-amoled)_>_svg]:[color:#e4e4e1]!">
          <Icon name={icon} size={23} />
          <span>{label}</span>
        </div>
        <div className="tile-bottom [.practice-tile_&:where(*,#tw-sheet-style)]:[position:relative] [.practice-tile_&:where(*,#tw-sheet-style)]:[z-index:1] [.study-practice_&:where(*,#tw-sheet-style)]:[display:flex] [.study-practice_&:where(*,#tw-sheet-style)]:[flex-direction:column] [.study-practice_&:where(*,#tw-sheet-style)]:[gap:3px] [.study-practice_&:where(*,#tw-sheet-style)_p]:[font:12px_var(--font)] [.study-practice_&:where(*,#tw-sheet-style)_p]:[color:#969696] [.study-practice_&:where(*,#tw-sheet-style)_p]:[margin-top:2px] [.study-practice_&:where(*,#tw-sheet-style)_p]:[opacity:1] [.study-practice_&:where(*,#tw-sheet-style)]:[flex-shrink:0]">
          <span className="study-readout [&:where(*,#tw-sheet-style)]:[font:700_clamp(36px,_5vw,_57px)/1_var(--font)] [&:where(*,#tw-sheet-style)]:[color:#eeedeb] [&:where(*,#tw-sheet-style)]:[letter-spacing:-.014em] [@media(max-width:740px)]:[&:where(*,#tw-sheet-style)]:[font-size:37px]">
            {completed.filter(Boolean).length}/{completed.length}
          </span>
          <p>{status}</p>
        </div>
        <Progress label={status} completed={completed} />
      </div>
      <span className="widget-arrow [&:where(*,#tw-sheet-style)]:[align-self:flex-start] [&:where(*,#tw-sheet-style)]:[display:grid] [&:where(*,#tw-sheet-style)]:[height:35px] [&:where(*,#tw-sheet-style)]:[width:35px] [&:where(*,#tw-sheet-style)]:[place-items:center] [&:where(*,#tw-sheet-style)]:[border-radius:7px] [&:where(*,#tw-sheet-style)]:[border:1px_solid_#ffffff1c] [&:where(*,#tw-sheet-style)]:[color:#ccc] [&:where(*,#tw-sheet-style)]:[background:#ffffff04] [&:where(*,#tw-sheet-style)]:[flex-shrink:0] [&:where(*,#tw-sheet-style)_svg]:[height:18px] [&:where(*,#tw-sheet-style)_svg]:[width:18px] [&:where(*,#tw-sheet-style)]:[z-index:1] [&:where(*,#tw-sheet-style)]:[position:relative]">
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
    <div className="page-scroll [&:where(*,#tw-sheet-style)]:[height:100%] [&:where(*,#tw-sheet-style)]:[overflow:auto] [&:where(*,#tw-sheet-style)]:[scrollbar-width:thin] [&:where(*,#tw-sheet-style)]:[scrollbar-color:#393939_transparent] [&:where(*,#tw-sheet-style)]:[overscroll-behavior:contain] [@mediaprint]:[&:where(*,#tw-sheet-style)]:[overflow:visible]! [@mediaprint]:[&:where(*,#tw-sheet-style)]:[height:auto]! [@mediaprint]:[&:where(*,#tw-sheet-style)]:[max-height:none]! [@mediaprint]:[&:where(*,#tw-sheet-style)]:[position:static]! [@mediaprint]:[&:where(*,#tw-sheet-style)]:[background:transparent]! [@mediaprint]:[&:where(*,#tw-sheet-style)]:[padding:0px]! [@mediaprint]:[&:where(*,#tw-sheet-style)]:[border:0]! [@mediaprint]:[&:where(*,#tw-sheet-style)]:[box-shadow:none]! [&:where(*,#tw-sheet-style)]:[max-width:100%] [&:where(*,#tw-sheet-style)]:[min-width:0px] [&:where(*,#tw-sheet-style)]:[background:transparent] [&:where(*,#tw-sheet-style)_.practice-tile]:[background:#050505] [&:where(*,#tw-sheet-style)_.practice-tile]:[border-color:#ffffff1c] [&:where(*,#tw-sheet-style)_.practice-tile]:[box-shadow:none] [&:where(*,#tw-sheet-style)_.practice-tile]:[backdrop-filter:none] [&:where(*,#tw-sheet-style)_.practice-tile]:[-webkit-backdrop-filter:none] [&:where(*,#tw-sheet-style)_.practice-tile:hover]:[background:#0b0b0b] [&:where(*,#tw-sheet-style)_.practice-tile:hover]:[border-color:#ffffff4a] [&:where(*,#tw-sheet-style)_.practice-tile:hover]:[box-shadow:none] [&:where(*,#tw-sheet-style)_.live-card-form_input]:[background:#030303] [&:where(*,#tw-sheet-style)_.live-card-form_input]:[border-color:#ffffff24] [&:where(*,#tw-sheet-style)_.live-card-form_input]:[box-shadow:none] [&:where(*,#tw-sheet-style)_.live-card-form_select]:[background:#030303] [&:where(*,#tw-sheet-style)_.live-card-form_select]:[border-color:#ffffff24] [&:where(*,#tw-sheet-style)_.live-card-form_select]:[box-shadow:none] [&:where(*,#tw-sheet-style)_.live-card-form_textarea]:[background:#030303] [&:where(*,#tw-sheet-style)_.live-card-form_textarea]:[border-color:#ffffff24] [&:where(*,#tw-sheet-style)_.live-card-form_textarea]:[box-shadow:none]">
      <div className="page [&:where(*,#tw-sheet-style)]:[max-width:100%] [&:where(*,#tw-sheet-style)]:[margin:auto] [&:where(*,#tw-sheet-style)]:[padding:33px_30px_85px] [@media(max-width:780px)]:[&:where(*,#tw-sheet-style)]:[padding:28px_23px_70px] [@media(max-width:600px)]:[&:where(*,#tw-sheet-style)]:[padding:25px_16px_45px] [@media(max-width:740px)]:[&:where(*,#tw-sheet-style)]:[padding:16px_16px_28px] [@mediaprint]:[&:where(*,#tw-sheet-style)]:[overflow:visible]! [@mediaprint]:[&:where(*,#tw-sheet-style)]:[height:auto]! [@mediaprint]:[&:where(*,#tw-sheet-style)]:[max-height:none]! [@mediaprint]:[&:where(*,#tw-sheet-style)]:[position:static]! [@mediaprint]:[&:where(*,#tw-sheet-style)]:[background:transparent]! [@mediaprint]:[&:where(*,#tw-sheet-style)]:[padding:0px]! [@mediaprint]:[&:where(*,#tw-sheet-style)]:[border:0]! [@mediaprint]:[&:where(*,#tw-sheet-style)]:[box-shadow:none]! [&:where(*,#tw-sheet-style)]:[min-width:0px] [&:where(*,#tw-sheet-style)_>_*]:[max-width:100%] [&:where(*,#tw-sheet-style)_>_*]:[min-width:0px] [&:where(*,#tw-sheet-style)_:is(img,svg,canvas,video,iframe)]:[max-width:100%] [&:where(*,#tw-sheet-style)_:is(p,h1,h2,h3,h4,h5,h6,li,dd,dt,blockquote,figcaption,code,span,strong,a,small)]:[overflow-wrap:anywhere] [&:where(*,#tw-sheet-style)_input]:[max-width:100%] [&:where(*,#tw-sheet-style)_input]:[min-width:0px] [&:where(*,#tw-sheet-style)_select]:[max-width:100%] [&:where(*,#tw-sheet-style)_select]:[min-width:0px] [&:where(*,#tw-sheet-style)_textarea]:[max-width:100%] [&:where(*,#tw-sheet-style)_textarea]:[min-width:0px] [&:where(*,#tw-sheet-style)_pre]:[max-width:100%] [&:where(*,#tw-sheet-style)_pre]:[overflow-x:auto] [&:where(*,#tw-sheet-style)_table]:[max-width:100%] [&:where(*,#tw-sheet-style)_td]:[min-width:0px] [&:where(*,#tw-sheet-style)_td]:[overflow-wrap:anywhere] [&:where(*,#tw-sheet-style)_th]:[min-width:0px] [&:where(*,#tw-sheet-style)_th]:[overflow-wrap:anywhere] [&:where(*,#tw-sheet-amoled)]:[max-width:980px] [&:where(*,#tw-sheet-amoled)]:[padding:32px_32px_88px] [@media(max-width:960px)]:[&:where(*,#tw-sheet-amoled)]:[padding:26px_20px_84px] [@media(max-width:760px)]:[&:where(*,#tw-sheet-amoled)]:[padding:22px_16px_84px]">
        <div className="page-head [&:where(*,#tw-sheet-style)]:[margin-bottom:24px] [&:where(*,#tw-sheet-style)]:[display:flex] [&:where(*,#tw-sheet-style)]:[align-items:center] [&:where(*,#tw-sheet-style)]:[justify-content:space-between] [&:where(*,#tw-sheet-style)]:[gap:20px] [&:where(*,#tw-sheet-style)_h1]:[font-size:clamp(29px,_3.5vw,_42px)] [&:where(*,#tw-sheet-style)_h1]:[margin:0px] [&:where(*,#tw-sheet-style)_h1]:[line-height:1.05] [&:where(*,#tw-sheet-style)_h1]:[font-weight:700] [&:where(*,#tw-sheet-style)_h1]:[letter-spacing:-.045em] [&:where(*,#tw-sheet-style)_p]:[font-size:12px] [&:where(*,#tw-sheet-style)_p]:[color:#a5a5a5] [&:where(*,#tw-sheet-style)_p]:[margin:9px_0_0] [&:where(*,#tw-sheet-style)_p]:[line-height:1.5] [&:where(*,#tw-sheet-style)_.action]:[flex-shrink:0] [@media(max-width:600px)]:[&:where(*,#tw-sheet-style)]:[margin-bottom:24px] [@media(max-width:600px)]:[&:where(*,#tw-sheet-style)]:[gap:10px] [@media(max-width:600px)]:[&:where(*,#tw-sheet-style)_h1]:[font-size:35px] [@media(max-width:600px)]:[&:where(*,#tw-sheet-style)_.action]:[padding:9px_11px] [@media(max-width:600px)]:[&:where(*,#tw-sheet-style)_p]:[font-size:12px] [@media(max-width:360px)]:[&:where(*,#tw-sheet-style)_h1]:[font-size:30px] [@media(max-width:740px)]:[&:where(*,#tw-sheet-style)_h1]:[font-size:28px] [&:where(*,#tw-sheet-style)_h1]:[font:700_clamp(28px,_3.15vw,_39px)/1.13_var(--font)] [&:where(*,#tw-sheet-style)_h1]:[text-transform:none] [&:where(*,#tw-sheet-style)_h1]:[color:#f4f4f4] [&:where(*,#tw-sheet-style)]:[border-bottom:1px_solid_#ffffff1b] [&:where(*,#tw-sheet-style)]:[padding-bottom:20px] [&:where(*,#tw-sheet-style)>div]:[min-width:0px] [@media(max-width:740px)]:[&:where(*,#tw-sheet-style)]:[margin-bottom:16px] [@media(max-width:740px)]:[&:where(*,#tw-sheet-style)]:[flex-wrap:wrap] [@media(max-width:740px)]:[&:where(*,#tw-sheet-style)]:[gap:8px] [@media(max-width:740px)]:[&:where(*,#tw-sheet-style)]:[padding-bottom:13px] [@media(max-width:740px)]:[&:where(*,#tw-sheet-style)_h1]:[word-break:normal] [@media(max-width:740px)]:[&:where(*,#tw-sheet-style)_h1]:[line-height:1.12] [@media(max-width:740px)]:[&:where(*,#tw-sheet-style)_p]:[font-size:12px] [@media(max-width:740px)]:[&:where(*,#tw-sheet-style)_h1]:[letter-spacing:-.035em] [@media(max-width:740px)]:[&:where(*,#tw-sheet-style)_p]:[color:#aeb0ba] [@media(max-width:740px)]:[&:where(*,#tw-sheet-style)_p]:[margin-top:6px] [&:where(*,#tw-sheet-style)]:[max-width:100%] [&:where(*,#tw-sheet-style)]:[min-width:0px] [&:where(*,#tw-sheet-style)_>_div]:[max-width:100%] [&:where(*,#tw-sheet-style)_>_div]:[min-width:0px] [&:where(*,#tw-sheet-style)_h1]:[overflow-wrap:anywhere] [&:where(*,#tw-sheet-style)_h1]:[background:none] [&:where(*,#tw-sheet-style)_h1]:[-webkit-background-clip:text] [&:where(*,#tw-sheet-style)_h1]:[background-clip:text] [&:where(*,#tw-sheet-style)_h1]:[-webkit-text-fill-color:currentColor] [&:where(*,#tw-sheet-amoled)_.action.primary]:[min-height:36px]! [&:where(*,#tw-sheet-amoled)_.action.primary]:[border-radius:11px]! [&:where(*,#tw-sheet-amoled)_.action.primary]:[padding:7px_13px]! [&:where(*,#tw-sheet-amoled)_.action.primary]:[background:#19191d]! [&:where(*,#tw-sheet-amoled)_.action.primary]:[border:1px_solid_#2b2b31]! [&:where(*,#tw-sheet-amoled)_.action.primary]:[color:#f1f1ee]! [&:where(*,#tw-sheet-amoled)_.action.primary]:[font-size:12.5px]! [&:where(*,#tw-sheet-amoled)_.action.primary]:[font-weight:600]! [&:where(*,#tw-sheet-amoled)_.action.primary:hover]:[background:#232329]! [&:where(*,#tw-sheet-amoled)_.action.primary:hover]:[border-color:#3a3a43]! [&:where(*,#tw-sheet-amoled)]:[margin-bottom:26px] [&:where(*,#tw-sheet-amoled)]:[align-items:flex-start] [&:where(*,#tw-sheet-amoled)_h1]:[font-size:clamp(34px,_4vw,_46px)] [&:where(*,#tw-sheet-amoled)_h1]:[font-weight:700] [&:where(*,#tw-sheet-amoled)_h1]:[letter-spacing:-.055em] [&:where(*,#tw-sheet-amoled)_h1]:[color:#fbfbf9] [&:where(*,#tw-sheet-amoled)_p]:[color:#8f8f96] [&:where(*,#tw-sheet-amoled)_p]:[margin-top:10px] [&:where(*,#tw-sheet-amoled)_p]:[font-size:13px] [&:where(*,#tw-sheet-amoled)_.action:not(.primary)]:[border-radius:10px] [@media(max-width:760px)]:[&:where(*,#tw-sheet-amoled)]:[margin-bottom:20px] [@media(max-width:760px)]:[&:where(*,#tw-sheet-amoled)]:[gap:12px] [@media(max-width:760px)]:[&:where(*,#tw-sheet-amoled)_h1]:[font-size:34px] [@media(max-width:760px)]:[&:where(*,#tw-sheet-amoled)_.action.primary]:[min-height:34px]! [@media(max-width:760px)]:[&:where(*,#tw-sheet-amoled)_.action.primary]:[padding:6px_11px]! [&:where(*,#tw-sheet-amoled)_.action.primary]:[overflow:hidden] [&:where(*,#tw-sheet-amoled)_.action.primary::after]:[display:none]">
          <div>
            <h1>{model.title}</h1>
            <p>
              Everything you need to create, practise and organise your learning
            </p>
          </div>
        </div>

        <StaggerGrid className="practice-lead study-practice [&:where(*,#tw-sheet-style)]:[display:grid] [&:where(*,#tw-sheet-style)]:[grid-template-columns:1.3fr_.9fr] [&:where(*,#tw-sheet-style)]:[margin-bottom:29px] [&:where(*,#tw-sheet-style)]:[gap:8px] [@media(max-width:600px)]:[&:where(*,#tw-sheet-style)]:[gap:5px] [@media(max-width:600px)]:[&:where(*,#tw-sheet-style)]:[grid-template-columns:1fr_1fr] [&:where(*,#tw-sheet-amoled)]:[margin-bottom:30px] [&:where(*,#tw-sheet-amoled)]:[gap:10px] [@media(max-width:760px)]:[&:where(*,#tw-sheet-amoled)]:[grid-template-columns:1fr] [@media(max-width:760px)]:[&:where(*,#tw-sheet-amoled)]:[gap:8px] [&:where(*,#tw-sheet-style)]:[grid-template-columns:1fr_1fr] [&:where(*,#tw-sheet-style)]:[margin-bottom:26px] [&:where(*,#tw-sheet-style)]:[gap:10px] [&:where(*,#tw-sheet-style)_.practice-tile]:[position:relative] [&:where(*,#tw-sheet-style)_.practice-tile]:[display:flex] [&:where(*,#tw-sheet-style)_.practice-tile]:[min-height:219px] [&:where(*,#tw-sheet-style)_.practice-tile]:[flex-direction:row] [&:where(*,#tw-sheet-style)_.practice-tile]:[align-items:stretch] [&:where(*,#tw-sheet-style)_.practice-tile]:[justify-content:space-between] [&:where(*,#tw-sheet-style)_.practice-tile]:[border:1px_solid_rgba(255,255,255,.12)] [&:where(*,#tw-sheet-style)_.practice-tile]:[border-radius:13px]! [&:where(*,#tw-sheet-style)_.practice-tile]:[background:#17171c] [&:where(*,#tw-sheet-style)_.practice-tile]:[color:#f0f0f2] [&:where(*,#tw-sheet-style)_.practice-tile]:[gap:8px] [&:where(*,#tw-sheet-style)_.practice-tile]:[padding:19px] [&:where(*,#tw-sheet-style)_.practice-tile]:[box-shadow:inset_0_1px_0_rgba(255,255,255,.08),0_14px_32px_rgba(0,0,0,.30)] [&:where(*,#tw-sheet-style)_.practice-tile.secondary]:[position:relative] [&:where(*,#tw-sheet-style)_.practice-tile.secondary]:[display:flex] [&:where(*,#tw-sheet-style)_.practice-tile.secondary]:[min-height:219px] [&:where(*,#tw-sheet-style)_.practice-tile.secondary]:[flex-direction:row] [&:where(*,#tw-sheet-style)_.practice-tile.secondary]:[align-items:stretch] [&:where(*,#tw-sheet-style)_.practice-tile.secondary]:[justify-content:space-between] [&:where(*,#tw-sheet-style)_.practice-tile.secondary]:[border:1px_solid_rgba(255,255,255,.12)] [&:where(*,#tw-sheet-style)_.practice-tile.secondary]:[border-radius:13px]! [&:where(*,#tw-sheet-style)_.practice-tile.secondary]:[background:#17171c] [&:where(*,#tw-sheet-style)_.practice-tile.secondary]:[color:#f0f0f2] [&:where(*,#tw-sheet-style)_.practice-tile.secondary]:[gap:8px] [&:where(*,#tw-sheet-style)_.practice-tile.secondary]:[padding:19px] [&:where(*,#tw-sheet-style)_.practice-tile.secondary]:[box-shadow:inset_0_1px_0_rgba(255,255,255,.08),0_14px_32px_rgba(0,0,0,.30)] [&:where(*,#tw-sheet-style)_.practice-tile:hover]:[background:linear-gradient(145deg,rgba(255,255,255,.085)_0%,rgba(255,255,255,.028)_44%,rgba(255,255,255,.012)_100%),#080809] [&:where(*,#tw-sheet-style)_.practice-tile:hover]:[border-color:rgba(255,255,255,.20)] [@media(max-width:740px)]:[&:where(*,#tw-sheet-style)]:[grid-template-columns:1fr] [@media(max-width:740px)]:[&:where(*,#tw-sheet-style)]:[gap:8px] [@media(max-width:740px)]:[&:where(*,#tw-sheet-style)_.practice-tile]:[min-height:177px] [@media(max-width:740px)]:[&:where(*,#tw-sheet-style)_.practice-tile]:[padding:15px] [@media(max-width:740px)]:[&:where(*,#tw-sheet-style)_.practice-tile.secondary]:[min-height:177px] [@media(max-width:740px)]:[&:where(*,#tw-sheet-style)_.practice-tile.secondary]:[padding:15px] [&:where(*,#tw-sheet-style)_.texture-surface::before]:[animation:optical-breathe_13s_ease-in-out_infinite_alternate] [&:where(*,#tw-sheet-style)_.practice-tile.texture-surface]:[isolation:isolate] [&:where(*,#tw-sheet-style)_.led-progress]:[max-width:140px] [&:where(*,#tw-sheet-style)_.practice-tile:hover_.tile-ascii]:[opacity:1] [&:where(*,#tw-sheet-style)_.practice-tile:hover_.tile-ascii]:[transform:translateY(-2px)] [&:where(*,#tw-sheet-style)_.practice-tile:hover_.tile-ascii]:[transition:transform_.25s_var(--ease),opacity_.25s] [&:where(*,#tw-sheet-style)_.practice-tile:hover_.tile-ascii]:[filter:brightness(1.09)] [@media(max-width:1050px)]:[&:where(*,#tw-sheet-style)_.practice-tile]:[min-height:192px] [@media(max-width:1050px)]:[&:where(*,#tw-sheet-style)_.practice-tile.secondary]:[min-height:192px] [&:where(*,#tw-sheet-style)_.practice-tile]:[backdrop-filter:blur(22px)_saturate(1.12)] [&:where(*,#tw-sheet-style)_.practice-tile]:[-webkit-backdrop-filter:blur(22px)_saturate(1.12)] [&:where(*,#tw-sheet-style)_.practice-tile.secondary]:[backdrop-filter:blur(22px)_saturate(1.12)] [&:where(*,#tw-sheet-style)_.practice-tile.secondary]:[-webkit-backdrop-filter:blur(22px)_saturate(1.12)] [&:where(*,#tw-sheet-style)_.practice-tile:hover]:[box-shadow:inset_0_1px_0_rgba(255,255,255,.12),0_16px_38px_rgba(0,0,0,.36)] [.perf-lite_&:where(*,#tw-sheet-style)_.practice-tile]:[backdrop-filter:none]! [.perf-lite_&:where(*,#tw-sheet-style)_.practice-tile]:[-webkit-backdrop-filter:none]! [.perf-lite_&:where(*,#tw-sheet-style)_.practice-tile.secondary]:[backdrop-filter:none]! [.perf-lite_&:where(*,#tw-sheet-style)_.practice-tile.secondary]:[-webkit-backdrop-filter:none]! [.perf-lite_&:where(*,#tw-sheet-style)_.practice-tile]:[background:#111114]! [.perf-lite_&:where(*,#tw-sheet-style)_.practice-tile]:[box-shadow:none]! [.perf-lite_&:where(*,#tw-sheet-style)_.practice-tile.secondary]:[background:#111114]! [.perf-lite_&:where(*,#tw-sheet-style)_.practice-tile.secondary]:[box-shadow:none]! [.page-scroll_&:where(*,#tw-sheet-style)_.practice-tile]:[background:#050505] [.page-scroll_&:where(*,#tw-sheet-style)_.practice-tile]:[border-color:#ffffff1c] [.page-scroll_&:where(*,#tw-sheet-style)_.practice-tile]:[box-shadow:none] [.page-scroll_&:where(*,#tw-sheet-style)_.practice-tile]:[backdrop-filter:none] [.page-scroll_&:where(*,#tw-sheet-style)_.practice-tile]:[-webkit-backdrop-filter:none] [.page-scroll_&:where(*,#tw-sheet-style)_.practice-tile.secondary]:[background:#050505] [.page-scroll_&:where(*,#tw-sheet-style)_.practice-tile.secondary]:[border-color:#ffffff1c] [.page-scroll_&:where(*,#tw-sheet-style)_.practice-tile.secondary]:[box-shadow:none] [.page-scroll_&:where(*,#tw-sheet-style)_.practice-tile.secondary]:[backdrop-filter:none] [.page-scroll_&:where(*,#tw-sheet-style)_.practice-tile.secondary]:[-webkit-backdrop-filter:none] [.page-scroll_&:where(*,#tw-sheet-style)_.practice-tile:hover]:[background:#0b0b0b] [.page-scroll_&:where(*,#tw-sheet-style)_.practice-tile:hover]:[border-color:#ffffff4a] [.page-scroll_&:where(*,#tw-sheet-style)_.practice-tile:hover]:[box-shadow:none]">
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

        <div className="studio-toolbar [&:where(*,#tw-sheet-style)]:[margin:0_0_12px] [&:where(*,#tw-sheet-style)]:[display:flex] [&:where(*,#tw-sheet-style)]:[flex-wrap:wrap] [&:where(*,#tw-sheet-style)]:[align-items:flex-end] [&:where(*,#tw-sheet-style)]:[justify-content:space-between] [&:where(*,#tw-sheet-style)]:[gap:14px] [@media(max-width:760px)]:[&:where(*,#tw-sheet-style)]:[align-items:stretch]">
          <div>
            <div className="section-title [&:where(*,#tw-sheet-style)]:[margin:24px_0_12px] [&:where(*,#tw-sheet-style)]:[display:flex] [&:where(*,#tw-sheet-style)]:[align-items:center] [&:where(*,#tw-sheet-style)]:[justify-content:space-between] [&:where(*,#tw-sheet-style)]:[font-size:13px] [&:where(*,#tw-sheet-style)]:[font-weight:600] [&:where(*,#tw-sheet-style)_small]:[color:#aaa] [&:where(*,#tw-sheet-style)_small]:[font:11px_var(--mono)] [&:where(*,#tw-sheet-style)]:[letter-spacing:-.015em] [&:where(*,#tw-sheet-amoled)]:[font-size:14px] [&:where(*,#tw-sheet-amoled)]:[font-weight:700] [&:where(*,#tw-sheet-amoled)]:[color:#f1f1ef] [&:where(*,#tw-sheet-amoled)]:[margin:26px_0_12px]" style={{ marginBottom: 4 }}>
              Studio toolkit
            </div>
            <p className="studio-toolbar-count [&:where(*,#tw-sheet-style)]:[margin:0px] [&:where(*,#tw-sheet-style)]:[color:var(--muted)] [&:where(*,#tw-sheet-style)]:[font-size:12px]" id="studioToolCount">
              {visible.length} of {model.tools.length} tools
            </p>
          </div>

          <label className="studio-search [&:where(*,#tw-sheet-style)]:[display:flex] [&:where(*,#tw-sheet-style)]:[align-items:center] [&:where(*,#tw-sheet-style)]:[gap:8px] [&:where(*,#tw-sheet-style)]:[min-width:min(100%,_260px)] [&:where(*,#tw-sheet-style)]:[min-height:40px] [&:where(*,#tw-sheet-style)]:[padding:0_11px] [&:where(*,#tw-sheet-style)]:[border:1px_solid_var(--line)] [&:where(*,#tw-sheet-style)]:[border-radius:10px] [&:where(*,#tw-sheet-style)]:[background:#0a0a0c] [&:where(*,#tw-sheet-style)]:[color:var(--muted)] [&:where(*,#tw-sheet-style):focus-within]:[border-color:var(--focus-ring)] [&:where(*,#tw-sheet-style):focus-within]:[box-shadow:0_0_0_3px_#5f70ad33] [&:where(*,#tw-sheet-style)_input]:[flex:1] [&:where(*,#tw-sheet-style)_input]:[min-width:0px] [&:where(*,#tw-sheet-style)_input]:[border:0] [&:where(*,#tw-sheet-style)_input]:[background:transparent] [&:where(*,#tw-sheet-style)_input]:[color:var(--ink)] [&:where(*,#tw-sheet-style)_input]:[font:inherit] [&:where(*,#tw-sheet-style)_input]:[font-size:13px] [&:where(*,#tw-sheet-style)_input]:[outline:none] [&:where(*,#tw-sheet-style)_input::placeholder]:[color:#77777f] [@media(max-width:760px)]:[&:where(*,#tw-sheet-style)]:[width:100%] [@media(max-width:760px)]:[&:where(*,#tw-sheet-style)]:[min-width:0px]">
            <span className="sr-only [&:where(*,#tw-sheet-amoled)]:[position:absolute] [&:where(*,#tw-sheet-amoled)]:[margin:-1px] [&:where(*,#tw-sheet-amoled)]:[height:1px] [&:where(*,#tw-sheet-amoled)]:[width:1px] [&:where(*,#tw-sheet-amoled)]:[overflow:hidden] [&:where(*,#tw-sheet-amoled)]:[padding:0px] [&:where(*,#tw-sheet-amoled)]:[clip:rect(0_0_0_0)] [&:where(*,#tw-sheet-amoled)]:[white-space:nowrap] [&:where(*,#tw-sheet-amoled)]:[border:0]">Search studio tools</span>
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

          <button type="button" className="studio-tour-btn [&:where(*,#tw-sheet-amoled)]:[background:var(--am-button-fill)]! [&:where(*,#tw-sheet-amoled)]:[background-image:none]! [&:where(*,#tw-sheet-amoled)]:[border:1px_solid_var(--am-button-border)]! [&:where(*,#tw-sheet-amoled)]:[color:var(--am-button-text)]! [&:where(*,#tw-sheet-amoled)]:[box-shadow:0_1px_2px_#0000000d,_inset_0_-1px_#ffffff0f]! [&:where(*,#tw-sheet-amoled)]:[text-shadow:none]! [&:where(*,#tw-sheet-amoled):hover]:[background:var(--am-button-hover)]! [&:where(*,#tw-sheet-amoled):hover]:[border-color:var(--am-button-border-hover)]! [&:where(*,#tw-sheet-amoled):hover]:[color:#fff]!" data-studio-tour="">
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
          className="studio-filters [&:where(*,#tw-sheet-style)]:[margin:0_0_18px] [&:where(*,#tw-sheet-style)]:[display:flex] [&:where(*,#tw-sheet-style)]:[flex-wrap:wrap] [&:where(*,#tw-sheet-style)]:[gap:6px]"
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
                className="studio-group [&:where(*,#tw-sheet-style)]:[margin:0_0_22px]"
                data-studio-section=""
                hidden={!count}
              >
                <div className="studio-group-head [&:where(*,#tw-sheet-style)]:[margin:0_0_8px] [&:where(*,#tw-sheet-style)]:[display:flex] [&:where(*,#tw-sheet-style)]:[align-items:baseline] [&:where(*,#tw-sheet-style)]:[justify-content:space-between] [&:where(*,#tw-sheet-style)]:[gap:10px] [&:where(*,#tw-sheet-style)_h2]:[margin:0px] [&:where(*,#tw-sheet-style)_h2]:[font-size:13px] [&:where(*,#tw-sheet-style)_h2]:[font-weight:600] [&:where(*,#tw-sheet-style)_h2]:[letter-spacing:-.01em] [&:where(*,#tw-sheet-style)_h2]:[color:var(--ink)] [&:where(*,#tw-sheet-style)_span]:[color:var(--muted)] [&:where(*,#tw-sheet-style)_span]:[font:11px_var(--mono)]">
                  <h2>{group.label}</h2>
                  <span data-studio-count="">
                    {count} tool{count === 1 ? '' : 's'}
                  </span>
                </div>

                <StaggerGrid className="tools-list [&:where(*,#tw-sheet-style)]:[display:grid] [&:where(*,#tw-sheet-style)]:[grid-template-columns:repeat(2,_minmax(0,_1fr))] [&:where(*,#tw-sheet-style)]:[column-gap:35px] [&:where(*,#tw-sheet-style)]:[border-top:1px_solid_var(--line)] [@media(max-width:780px)]:[&:where(*,#tw-sheet-style)]:[column-gap:20px] [@media(max-width:600px)]:[&:where(*,#tw-sheet-style)]:[grid-template-columns:1fr] [.studio-group_&:where(*,#tw-sheet-style)]:[border-top:0] [&:where(*,#tw-sheet-amoled)]:[display:grid]! [&:where(*,#tw-sheet-amoled)]:[grid-template-columns:repeat(2,_minmax(0,_1fr))] [&:where(*,#tw-sheet-amoled)]:[column-gap:12px] [&:where(*,#tw-sheet-amoled)]:[row-gap:0px] [&:where(*,#tw-sheet-amoled)]:[border:0]! [&:where(*,#tw-sheet-amoled)]:[border-top:0]! [&:where(*,#tw-sheet-amoled)]:[gap:8px] [@media(max-width:960px)]:[&:where(*,#tw-sheet-amoled)]:[grid-template-columns:1fr_1fr] [@media(max-width:760px)]:[&:where(*,#tw-sheet-amoled)]:[grid-template-columns:1fr] [@media(max-width:760px)]:[&:where(*,#tw-sheet-amoled)]:[gap:8px]">
                  {list.map((tool, index) => (
                    <button
                      key={tool.route}
                      type="button"
                      className="tool-link am-stagger-item [&:where(*,#tw-sheet-style)]:[display:flex] [&:where(*,#tw-sheet-style)]:[width:100%] [&:where(*,#tw-sheet-style)]:[align-items:center] [&:where(*,#tw-sheet-style)]:[gap:13px] [&:where(*,#tw-sheet-style)]:[padding:16px_5px] [&:where(*,#tw-sheet-style)]:[text-align:left] [&:where(*,#tw-sheet-style)]:[border-bottom:1px_solid_var(--line)] [&:where(*,#tw-sheet-style)>span]:[flex:1] [&:where(*,#tw-sheet-style)>span]:[min-width:0px] [&:where(*,#tw-sheet-style)_strong]:[display:block] [&:where(*,#tw-sheet-style)_strong]:[font-size:14px] [&:where(*,#tw-sheet-style)_strong]:[letter-spacing:-.02em] [&:where(*,#tw-sheet-style)_small]:[display:block] [&:where(*,#tw-sheet-style)_small]:[color:#a3a3a3] [&:where(*,#tw-sheet-style)_small]:[margin-top:5px] [&:where(*,#tw-sheet-style)_small]:[font-size:12px] [&:where(*,#tw-sheet-style)_small]:[line-height:1.4] [&:where(*,#tw-sheet-style)>svg:first-child]:[color:#bdbdbd] [&:where(*,#tw-sheet-style)>svg:first-child]:[height:24px] [&:where(*,#tw-sheet-style)>svg:first-child]:[width:24px] [&:where(*,#tw-sheet-style)>svg:last-child]:[color:#858585] [&:where(*,#tw-sheet-style):hover]:[background:#ffffff06] [&:where(*,#tw-sheet-style)]:[border:0]! [&:where(*,#tw-sheet-style)]:[background:#17171c] [&:where(*,#tw-sheet-style)]:[color:#e9e9ec] [.studio-group_&:where(*,#tw-sheet-style)]:[min-height:62px] [&:where(*,#tw-sheet-amoled)]:[position:relative] [&:where(*,#tw-sheet-amoled)]:[display:flex] [&:where(*,#tw-sheet-amoled)]:[width:100%] [&:where(*,#tw-sheet-amoled)]:[align-items:center] [&:where(*,#tw-sheet-amoled)]:[gap:12px] [&:where(*,#tw-sheet-amoled)]:[padding:14px_15px]! [&:where(*,#tw-sheet-amoled)]:[text-align:left] [&:where(*,#tw-sheet-amoled)]:[border:1px_solid_#1b1b20]! [&:where(*,#tw-sheet-amoled)]:[border-bottom:0]! [&:where(*,#tw-sheet-amoled)]:[border-radius:0]! [&:where(*,#tw-sheet-amoled)]:[background:#0a0a0c]! [&:where(*,#tw-sheet-amoled)]:[transition:background_.14s,_border-color_.14s] [&:where(*,#tw-sheet-amoled):nth-child(odd)]:[border-radius:14px_0_0_0]! [&:where(*,#tw-sheet-amoled):nth-child(odd)]:[border-right-color:transparent]! [&:where(*,#tw-sheet-amoled):nth-child(even)]:[border-radius:0_14px_0_0]! [&:where(*,#tw-sheet-amoled):nth-child(even)]:[border-left-color:transparent]! [&:where(*,#tw-sheet-amoled):nth-last-child(-n+2)]:[border-bottom:1px_solid_#1b1b20]! [&:where(*,#tw-sheet-amoled):nth-last-child(2)]:[border-bottom-left-radius:14px]! [&:where(*,#tw-sheet-amoled):nth-last-child(1)]:[border-bottom-right-radius:14px]! [&:where(*,#tw-sheet-amoled):hover]:[background:#111114]! [&:where(*,#tw-sheet-amoled)_>_svg:first-child]:[color:#c9c9ce] [&:where(*,#tw-sheet-amoled)_strong]:[font-size:13px] [&:where(*,#tw-sheet-amoled)_strong]:[color:#f1f1ee] [&:where(*,#tw-sheet-amoled)_strong]:[font-weight:700] [&:where(*,#tw-sheet-amoled)_small]:[color:#85858d] [&:where(*,#tw-sheet-amoled)_small]:[margin-top:3px] [&:where(*,#tw-sheet-amoled)_small]:[font-size:11px] [&:where(*,#tw-sheet-amoled)_small]:[line-height:1.45] [&:where(*,#tw-sheet-amoled)_>_svg:last-child]:[color:#5f5f68] [&:where(*,#tw-sheet-amoled)_>_svg:last-child]:[margin-left:auto] [&:where(*,#tw-sheet-amoled)_>_svg:last-child]:[flex-shrink:0] [&:where(*,#tw-sheet-amoled):hover_>_svg:last-child]:[color:#d6d6da] [@media(max-width:760px)]:[&:where(*,#tw-sheet-amoled)]:[border-radius:12px]! [@media(max-width:760px)]:[&:where(*,#tw-sheet-amoled)]:[border:1px_solid_#1b1b20]! [@media(max-width:760px)]:[&:where(*,#tw-sheet-amoled)]:[border-bottom:1px_solid_#1b1b20]! [@media(max-width:760px)]:[&:where(*,#tw-sheet-amoled):nth-child(odd)]:[border-radius:12px]! [@media(max-width:760px)]:[&:where(*,#tw-sheet-amoled):nth-child(odd)]:[border:1px_solid_#1b1b20]! [@media(max-width:760px)]:[&:where(*,#tw-sheet-amoled):nth-child(odd)]:[border-bottom:1px_solid_#1b1b20]! [@media(max-width:760px)]:[&:where(*,#tw-sheet-amoled):nth-child(even)]:[border-radius:12px]! [@media(max-width:760px)]:[&:where(*,#tw-sheet-amoled):nth-child(even)]:[border:1px_solid_#1b1b20]! [@media(max-width:760px)]:[&:where(*,#tw-sheet-amoled):nth-child(even)]:[border-bottom:1px_solid_#1b1b20]! [@media(max-width:760px)]:[&:where(*,#tw-sheet-amoled):nth-last-child(2)]:[border-radius:12px]! [@media(max-width:760px)]:[&:where(*,#tw-sheet-amoled):nth-last-child(2)]:[border:1px_solid_#1b1b20]! [@media(max-width:760px)]:[&:where(*,#tw-sheet-amoled):nth-last-child(2)]:[border-bottom:1px_solid_#1b1b20]! [@media(max-width:760px)]:[&:where(*,#tw-sheet-amoled):nth-last-child(1)]:[border-radius:12px]! [@media(max-width:760px)]:[&:where(*,#tw-sheet-amoled):nth-last-child(1)]:[border:1px_solid_#1b1b20]! [@media(max-width:760px)]:[&:where(*,#tw-sheet-amoled):nth-last-child(1)]:[border-bottom:1px_solid_#1b1b20]! [&:where(*,#tw-sheet-amoled)]:[-webkit-tap-highlight-color:transparent] [&:where(*,#tw-sheet-amoled)]:[overflow:hidden] [&:where(*,#tw-sheet-amoled):focus-visible]:[outline:2px_solid_var(--am-focus)] [&:where(*,#tw-sheet-amoled):focus-visible]:[outline-offset:2px] [.tools-list_&:where(*,#tw-sheet-amoled)_>_svg:first-child]:[background:#0c0c0f]! [.tools-list_&:where(*,#tw-sheet-amoled)_>_svg:first-child]:[border:1px_solid_#222228]! [.tools-list_&:where(*,#tw-sheet-amoled)_>_svg:first-child]:[color:#e4e4e1]! [.tools-list_&:where(*,#tw-sheet-amoled)_>_svg:first-child]:[height:38px] [.tools-list_&:where(*,#tw-sheet-amoled)_>_svg:first-child]:[width:38px] [.tools-list_&:where(*,#tw-sheet-amoled)_>_svg:first-child]:[min-width:38px] [.tools-list_&:where(*,#tw-sheet-amoled)_>_svg:first-child]:[border-radius:11px] [.tools-list_&:where(*,#tw-sheet-amoled)_>_svg:first-child]:[padding:9px] [.tools-list_&:where(*,#tw-sheet-amoled)_>_svg:first-child]:[box-sizing:border-box] [.tools-list_&:where(*,#tw-sheet-amoled)_>_svg:first-child]:[transition:background_var(--dur-1),_border-color_var(--dur-1),_color_var(--dur-1),_transform_var(--dur-2)_var(--ease-out)] [.tools-list_&:where(*,#tw-sheet-amoled):hover_>_svg:first-child]:[background:#14141a]! [.tools-list_&:where(*,#tw-sheet-amoled):hover_>_svg:first-child]:[border-color:#353540]! [.tools-list_&:where(*,#tw-sheet-amoled):hover_>_svg:first-child]:[color:#fff]! [.tools-list_&:where(*,#tw-sheet-amoled):hover_>_svg:first-child]:[transform:translateY(-1px)] [.tools-list_&:where(*,#tw-sheet-amoled)]:[border:1px_solid_#19191f]! [.tools-list_&:where(*,#tw-sheet-amoled)]:[border-radius:13px]! [.tools-list_&:where(*,#tw-sheet-amoled)]:[background:#08080a]! [.tools-list_&:where(*,#tw-sheet-amoled)]:[min-height:66px] [.tools-list_&:where(*,#tw-sheet-amoled)]:[gap:12px] [.tools-list_&:where(*,#tw-sheet-amoled)]:[padding:12px_13px] [.tools-list_&:where(*,#tw-sheet-amoled)]:[transition:background_var(--dur-1),_border-color_var(--dur-1),_transform_var(--dur-1)_var(--ease-out),_box-shadow_var(--dur-2)] [.tools-list_&:where(*,#tw-sheet-amoled):hover]:[background:#0e0e12]! [.tools-list_&:where(*,#tw-sheet-amoled):hover]:[border-color:#33333e]! [.tools-list_&:where(*,#tw-sheet-amoled):hover]:[transform:translateY(-2px)] [.tools-list_&:where(*,#tw-sheet-amoled):hover]:[box-shadow:0_12px_30px_#0008,_inset_0_1px_0_#ffffff08] [&:where(*,#tw-sheet-amoled):hover_>_svg:last-child]:[transform:translateX(2px)] [&:where(*,#tw-sheet-amoled)]:[opacity:1] [&:where(*,#tw-sheet-amoled)]:[transform:none] [.am-stagger-grid:not(.is-in)_&:where(*,#tw-sheet-amoled)]:[opacity:0] [.am-stagger-grid:not(.is-in)_&:where(*,#tw-sheet-amoled)]:[transform:translateY(6px)] [.am-stagger-grid.is-in_&:where(*,#tw-sheet-amoled)]:[animation:am-rise_220ms_var(--ease-out)_backwards] [.am-stagger-grid.is-in_&:where(*,#tw-sheet-amoled)]:[animation-delay:calc(var(--i,_0)_*_24ms)] [@media(prefers-reduced-motion:reduce)]:[&:where(*,#tw-sheet-amoled)]:[opacity:1]! [@media(prefers-reduced-motion:reduce)]:[&:where(*,#tw-sheet-amoled)]:[transform:none]! [@media(prefers-reduced-motion:reduce)]:[&:where(*,#tw-sheet-amoled)]:[animation:none]! [.optical-still_&:where(*,#tw-sheet-amoled)]:[opacity:1]! [.optical-still_&:where(*,#tw-sheet-amoled)]:[transform:none]! [.optical-still_&:where(*,#tw-sheet-amoled)]:[animation:none]!"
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
          className="studio-empty [&:where(*,#tw-sheet-style)]:[margin:14px_0] [&:where(*,#tw-sheet-style)]:[padding:16px] [&:where(*,#tw-sheet-style)]:[border:1px_dashed_var(--strong)] [&:where(*,#tw-sheet-style)]:[border-radius:12px] [&:where(*,#tw-sheet-style)]:[color:var(--muted)] [&:where(*,#tw-sheet-style)]:[font-size:13px]"
          id="studioToolEmpty"
          hidden={visible.length > 0}
        >
          No studio tools match {term ? '“' + query.trim() + '”.' : 'your search.'}
        </p>
      </div>
    </div>
  );
}
