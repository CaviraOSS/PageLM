'use client';

import type { ReactNode } from 'react';
import { Icon, Mark } from './Icon';

export type SessionSummary = {
  id: string;
  title: string;
  when: string;
  disabled?: boolean;
};

export type NavigationModel = {
  layout: string;
  layoutName: string;
  route: string;
  tab: string;
  title: string;
  onHome: boolean;
  active: string;
  contextOpen: boolean;
  sources: number;
  sessions: SessionSummary[];
  activeNotebookTitle?: string;
  activeNotebookId?: string;
  action: (name: string) => void;
  go: (name: string) => void;
  openSession: (id: string) => void;
};

type Destination = [route: string, label: string, icon: string];

// The classic rail layout still uses these. Keep the order — muscle memory is
// a real thing and people get pissy when nav items jump around for no reason.
const destinations: Destination[] = [
  ['learn', 'Chat', 'learn'],
  ['library', 'Library', 'library'],
  ['cards', 'Cards', 'card'],
  ['quiz', 'Quiz', 'quiz'],
  ['notes', 'Notes', 'notes'],
  ['practice', 'Tools', 'practice'],
  ['history', 'History', 'history'],
];

const fullLabels: Record<string, string> = {
  learn: 'Chat',
  library: 'Library',
  cards: 'Flashcards',
  quiz: 'Practice quiz',
  notes: 'SmartNotes',
  practice: 'All study tools',
  collab: 'Collaboration & Classrooms',
  history: 'History',
};

type NavButtonProps = {
  model: NavigationModel;
  action?: string;
  route?: string;
  session?: string;
  className?: string;
  title?: string;
  ariaLabel?: string;
  selected?: boolean;
  current?: 'page' | 'true';
  expanded?: boolean;
  children: ReactNode;
};

function NavButton({
  model,
  action,
  route,
  session,
  className,
  title,
  ariaLabel,
  selected,
  current,
  expanded,
  children,
}: NavButtonProps) {
  const press = () => {
    if (action) model.action(action);
    else if (route) model.go(route);
    else if (session) model.openSession(session);
  };

  return (
    <button
      type="button"
      className={className}
      data-action={action}
      data-route={route}
      data-session={session}
      title={title}
      aria-label={ariaLabel}
      aria-current={selected ? (current ?? 'page') : undefined}
      aria-expanded={expanded}
      onClick={press}
    >
      {children}
    </button>
  );
}

type ModelProps = { model: NavigationModel };

function RailBrand({ model }: ModelProps) {
  const workspace = model.layout === 'workspace';

  return (
    <div className={'rail-brand' + (workspace ? '' : ' texture-surface [&:where(*,#tw-sheet-style)]:[position:relative] [&:where(*,#tw-sheet-style)]:[isolation:isolate] [&:where(*,#tw-sheet-style)]:[overflow:hidden] [&:where(*,#tw-sheet-style)::before]:[content:\'\'] [&:where(*,#tw-sheet-style)::before]:[position:absolute] [&:where(*,#tw-sheet-style)::before]:[inset:0] [&:where(*,#tw-sheet-style)::before]:[z-index:-1] [&:where(*,#tw-sheet-style)::before]:[pointer-events:none] [&:where(*,#tw-sheet-style)::before]:[background:radial-gradient(circle_at_1px_1px,rgba(var(--optical-rgb),.33)_.55px,transparent_1.3px)_0_0/5px_5px,_radial-gradient(circle_at_1px_1px,rgba(var(--optical-rgb),.16)_.55px,transparent_1.25px)_2.5px_2.5px/5px_5px,_radial-gradient(ellipse_at_100%_0%,rgba(var(--optical-rgb),.055)_0%,rgba(var(--optical-rgb),.014)_40%,transparent_75%)] [&:where(*,#tw-sheet-style)::before]:[-webkit-mask-image:radial-gradient(ellipse_77%_106%_at_100%_0%,#000_0%,rgba(0,0,0,.70)_38%,transparent_100%)] [&:where(*,#tw-sheet-style)::before]:[mask-image:radial-gradient(ellipse_77%_106%_at_100%_0%,#000_0%,rgba(0,0,0,.70)_38%,transparent_100%)] [&:where(*,#tw-sheet-style)::before]:[opacity:calc(var(--optical-intensity)_*_.95)] [&:where(*,#tw-sheet-style)::before]:[transition:opacity_.3s_ease] [&:where(*,#tw-sheet-style):hover::before]:[opacity:var(--optical-intensity)] [.optical-still_&:where(*,#tw-sheet-style)::before]:[animation:none] [.artwork-off_&:where(*,#tw-sheet-style)::before]:[display:none] [.focus-mode_&:where(*,#tw-sheet-style)::before]:[display:none] [.rail-brand&:where(*,#tw-sheet-style)::before]:[-webkit-mask-image:radial-gradient(ellipse_55%_95%_at_100%_0%,#000,transparent_100%)] [.rail-brand&:where(*,#tw-sheet-style)::before]:[mask-image:radial-gradient(ellipse_55%_95%_at_100%_0%,#000,transparent_100%)] [.rail-brand&:where(*,#tw-sheet-style)::before]:[opacity:calc(var(--optical-intensity)_*_.38)] [.rail-brand&:where(*,#tw-sheet-style):hover::before]:[opacity:calc(var(--optical-intensity)_*_.45)] [@media(prefers-reduced-motion:reduce)]:[&:where(*,#tw-sheet-style)::before]:[animation:none]! [@media(prefers-reduced-motion:reduce)]:[&:where(*,#tw-sheet-style)::before]:[transition:none]! [.rail-brand&:where(*,#tw-sheet-style)]:[overflow:visible] [.rail-brand&:where(*,#tw-sheet-style)::before]:[border-radius:7px] [&:where(*,#tw-sheet-style)::before]:[display:none]! [&:where(*,#tw-sheet-style)::after]:[display:none]!')}>
      <NavButton
        model={model}
        className="brand [&:where(*,#tw-sheet-style)]:[display:inline-flex] [&:where(*,#tw-sheet-style)]:[align-items:center] [&:where(*,#tw-sheet-style)]:[gap:9px] [&:where(*,#tw-sheet-style)]:[justify-self:start] [&:where(*,#tw-sheet-style)]:[font-size:20px] [&:where(*,#tw-sheet-style)]:[font-weight:700] [&:where(*,#tw-sheet-style)]:[letter-spacing:-.07em] [&:where(*,#tw-sheet-style)]:[white-space:nowrap] [@media(max-width:780px)]:[&:where(*,#tw-sheet-style)]:[font-size:19px] [@media(max-width:600px)]:[&:where(*,#tw-sheet-style)]:[gap:7px] [@media(max-width:600px)]:[&:where(*,#tw-sheet-style)]:[font-size:21px] [.rail-brand_&:where(*,#tw-sheet-style)]:[gap:9px] [.rail-brand_&:where(*,#tw-sheet-style)]:[font-size:21px] [.app.rail-compact_.rail-brand_&:where(*,#tw-sheet-style)_span]:[display:none] [@media(max-width:740px)]:[.app.rail-compact_.rail-brand_&:where(*,#tw-sheet-style)_span]:[display:block] [.rail-brand_&:where(*,#tw-sheet-style)_span]:[font-family:var(--font)] [.rail-brand_&:where(*,#tw-sheet-style)_span]:[font-size:21px] [.rail-brand_&:where(*,#tw-sheet-style)_span]:[line-height:1] [.rail-brand_&:where(*,#tw-sheet-style)_span]:[font-weight:700] [.rail-brand_&:where(*,#tw-sheet-style)_span]:[letter-spacing:-.04em] [.rail-brand_&:where(*,#tw-sheet-style)_svg]:[height:28px] [.rail-brand_&:where(*,#tw-sheet-style)_svg]:[width:28px] [.app.nav-workspace_.rail-brand_&:where(*,#tw-sheet-style)_span]:[font-size:20px] [&:where(*,#tw-sheet-amoled)]:[font-weight:700] [&:where(*,#tw-sheet-amoled)]:[letter-spacing:-.03em] [&:where(*,#tw-sheet-amoled)]:[color:#fff]"
        action={workspace ? 'home' : 'new'}
        ariaLabel={workspace ? 'PageLM home' : 'PageLM new chat'}
      >
        <Mark size={workspace ? 29 : 30} />
        <span>PageLM</span>
      </NavButton>

      <NavButton
        model={model}
        className="icon-button rail-collapse [&:where(*,#tw-sheet-style):hover]:[background:#23232a] [&:where(*,#tw-sheet-style):hover]:[color:#fff] [&:where(*,#tw-sheet-style)]:[display:grid] [&:where(*,#tw-sheet-style)]:[height:38px] [&:where(*,#tw-sheet-style)]:[width:38px] [&:where(*,#tw-sheet-style)]:[place-items:center] [&:where(*,#tw-sheet-style)]:[color:#e9e9ec] [&:where(*,#tw-sheet-style)]:[flex-shrink:0] [&:where(*,#tw-sheet-style)]:[border-radius:8px] [&:where(*,#tw-sheet-style)_svg]:[height:20px] [&:where(*,#tw-sheet-style)_svg]:[width:20px] [@media(max-width:780px)]:[.app-actions_&:where(*,#tw-sheet-style)]:[width:34px] [@media(max-width:600px)]:[.app-actions_&:where(*,#tw-sheet-style)]:[height:40px] [@media(max-width:600px)]:[.app-actions_&:where(*,#tw-sheet-style)]:[width:40px] [@media(max-width:600px)]:[.session-bar_&:where(*,#tw-sheet-style)]:[width:37px] [@media(pointer:coarse)]:[&:where(*,#tw-sheet-style)]:[min-height:40px] [@media(pointer:coarse)]:[&:where(*,#tw-sheet-style)]:[min-width:40px] [&:where(*,#tw-sheet-style)]:[background:#17171c] [&:where(*,#tw-sheet-style)]:[border:0]! [&:where(*,#tw-sheet-style)]:[box-shadow:none] [&:where(*,#tw-sheet-style)]:[backdrop-filter:none] [&:where(*,#tw-sheet-style)]:[-webkit-backdrop-filter:none] [&:where(*,#tw-sheet-style):hover]:[border-color:#ffffff4a] [.perf-lite_&:where(*,#tw-sheet-style)]:[backdrop-filter:none]! [.perf-lite_&:where(*,#tw-sheet-style)]:[-webkit-backdrop-filter:none]! [.perf-lite_&:where(*,#tw-sheet-style)]:[background:#111114]! [.perf-lite_&:where(*,#tw-sheet-style)]:[box-shadow:none]! [&:where(*,#tw-sheet-amoled)]:[display:inline-grid] [&:where(*,#tw-sheet-amoled)]:[height:36px] [&:where(*,#tw-sheet-amoled)]:[width:36px] [&:where(*,#tw-sheet-amoled)]:[min-width:36px] [&:where(*,#tw-sheet-amoled)]:[place-items:center] [&:where(*,#tw-sheet-amoled)]:[border-radius:12px] [&:where(*,#tw-sheet-amoled)]:[color:var(--am-button-text)]! [&:where(*,#tw-sheet-amoled)]:[background:var(--am-button-fill)]! [&:where(*,#tw-sheet-amoled)]:[border:1px_solid_var(--am-button-border)]! [&:where(*,#tw-sheet-amoled)]:[cursor:pointer] [&:where(*,#tw-sheet-amoled)]:[transition:background_var(--dur-1),_border-color_var(--dur-1),_color_var(--dur-1),_transform_var(--dur-1)_var(--ease-out)] [&:where(*,#tw-sheet-amoled):hover]:[background:#111114] [&:where(*,#tw-sheet-amoled):hover]:[color:#fff] [&:where(*,#tw-sheet-amoled)]:[-webkit-tap-highlight-color:transparent] [&:where(*,#tw-sheet-amoled)]:[position:relative] [&:where(*,#tw-sheet-amoled)]:[overflow:hidden] [&:where(*,#tw-sheet-amoled):active]:[transform:scale(.975)] [&:where(*,#tw-sheet-amoled):hover]:[border-color:#202026] [&:where(*,#tw-sheet-amoled):focus-visible]:[outline:2px_solid_var(--am-focus)] [&:where(*,#tw-sheet-amoled):focus-visible]:[outline-offset:2px] [&:where(*,#tw-sheet-amoled)]:[background-image:none]! [&:where(*,#tw-sheet-amoled)]:[box-shadow:0_1px_2px_#0000000d,_inset_0_-1px_#ffffff0f]! [&:where(*,#tw-sheet-amoled)]:[text-shadow:none]! [&:where(*,#tw-sheet-amoled):hover:not(:disabled)]:[background:var(--am-button-hover)]! [&:where(*,#tw-sheet-amoled):hover:not(:disabled)]:[border-color:var(--am-button-border-hover)]! [&:where(*,#tw-sheet-amoled):hover:not(:disabled)]:[color:#fff]! [&:where(*,#tw-sheet-amoled):disabled]:[opacity:.64] [&:where(*,#tw-sheet-style)]:[height:32px] [&:where(*,#tw-sheet-style)]:[width:32px] [&:where(*,#tw-sheet-style)]:[color:#999] [.app.rail-compact_&:where(*,#tw-sheet-style)]:[display:none] [@media(max-width:740px)]:[.app.rail-compact_&:where(*,#tw-sheet-style)]:[display:flex] [&:where(*,#tw-sheet-style)]:[border-radius:7px] [&:where(*,#tw-sheet-style):hover]:[border-color:#ffffff20] [&:where(*,#tw-sheet-style):hover]:[background:#ffffff05] [.app.nav-workspace_.rail-brand_&:where(*,#tw-sheet-style)]:[display:none] [@media(max-width:740px)]:[.app.nav-workspace_.library-rail_&:where(*,#tw-sheet-style)]:[display:grid]"
        action="sidebar-toggle"
        title="Toggle navigation"
        ariaLabel="Toggle navigation"
      >
        <Icon name="panel" size={18} />
      </NavButton>
    </div>
  );
}

function NewChat({ model }: ModelProps) {
  return (
    <NavButton
      model={model}
      className="new-chat [&:where(*,#tw-sheet-style)]:[margin:0_0_5px] [&:where(*,#tw-sheet-style)]:[display:flex] [&:where(*,#tw-sheet-style)]:[min-height:45px] [&:where(*,#tw-sheet-style)]:[width:100%] [&:where(*,#tw-sheet-style)]:[align-items:center] [&:where(*,#tw-sheet-style)]:[justify-content:flex-start] [&:where(*,#tw-sheet-style)]:[gap:10px] [&:where(*,#tw-sheet-style)]:[border-radius:8px] [&:where(*,#tw-sheet-style)]:[padding:7px_9px] [&:where(*,#tw-sheet-style)]:[font-weight:600] [&:where(*,#tw-sheet-style)]:[background:linear-gradient(180deg,#121316,#0a0b0d)] [&:where(*,#tw-sheet-style)]:[color:#f3f3f3] [&:where(*,#tw-sheet-style)]:[white-space:nowrap] [&:where(*,#tw-sheet-style):hover]:[background:linear-gradient(180deg,#1d1e24,#0f1014)] [.app.rail-compact_&:where(*,#tw-sheet-style)_span]:[display:none] [.app.rail-compact_&:where(*,#tw-sheet-style)]:[justify-content:center] [.app.rail-compact_&:where(*,#tw-sheet-style)]:[padding-inline:0] [@media(max-width:740px)]:[.app.rail-compact_&:where(*,#tw-sheet-style)_span]:[display:block] [@media(max-width:740px)]:[.app.rail-compact_&:where(*,#tw-sheet-style)]:[justify-content:flex-start] [@media(max-width:740px)]:[.app.rail-compact_&:where(*,#tw-sheet-style)]:[padding-inline:10px] [@media(max-width:740px)]:[&:where(*,#tw-sheet-style)]:[min-height:46px] [&:where(*,#tw-sheet-style)]:[box-shadow:inset_0_1px_0_rgba(255,255,255,.06),0_5px_14px_rgba(0,0,0,.24)] [&:where(*,#tw-sheet-style)]:[letter-spacing:-.015em] [&:where(*,#tw-sheet-style)]:[border:0]! [&:where(*,#tw-sheet-style)]:[margin-bottom:6px] [&:where(*,#tw-sheet-style):hover]:[border-color:rgba(255,255,255,.26)] [&:where(*,#tw-sheet-style)>span:last-child]:[flex:1] [&:where(*,#tw-sheet-style)>span:last-child]:[text-align:left] [.app.rail-compact_&:where(*,#tw-sheet-style)>span:last-child]:[display:none] [.app.rail-compact_&:where(*,#tw-sheet-style)]:[border-color:transparent] [@media(max-height:710px)_and_(min-width:741px)]:[&:where(*,#tw-sheet-style)]:[min-height:38px] [@media(max-width:740px)]:[.app.rail-compact_&:where(*,#tw-sheet-style)>span:last-child]:[display:block] [@media(max-width:740px)]:[.app.rail-compact_&:where(*,#tw-sheet-style)]:[border-color:#ffffff32] [.app.nav-workspace_.workspace-new_&:where(*,#tw-sheet-style)]:[margin-bottom:0px] [.app.nav-workspace_.workspace-new_&:where(*,#tw-sheet-style)]:[min-height:39px] [.app.nav-workspace_.workspace-new_&:where(*,#tw-sheet-style)]:[background:transparent] [.app.nav-workspace_.workspace-new_&:where(*,#tw-sheet-style)]:[border:1px_solid_#ffffff19] [.app.nav-workspace_.workspace-new_&:where(*,#tw-sheet-style):hover]:[border-color:#ffffff42] [.app.nav-workspace_.workspace-new_&:where(*,#tw-sheet-style):hover]:[background:#ffffff06] [.app.nav-workspace.rail-compact_.workspace-new_&:where(*,#tw-sheet-style)]:[border-color:transparent] [.app.nav-workspace.rail-compact_.workspace-new_&:where(*,#tw-sheet-style)]:[padding-inline:0] [.app.nav-workspace.rail-compact_.workspace-new_&:where(*,#tw-sheet-style)]:[justify-content:center] [@media(max-width:740px)]:[.app.nav-workspace.rail-compact_.workspace-new_&:where(*,#tw-sheet-style)]:[justify-content:flex-start] [@media(max-width:740px)]:[.app.nav-workspace.rail-compact_.workspace-new_&:where(*,#tw-sheet-style)]:[border-color:#ffffff19] [@media(max-width:740px)]:[.app.nav-workspace.rail-compact_.workspace-new_&:where(*,#tw-sheet-style)]:[padding-inline:9px] [&:where(*,#tw-sheet-style)]:[border-color:#ffffff1c] [&:where(*,#tw-sheet-style)]:[backdrop-filter:blur(14px)] [&:where(*,#tw-sheet-style)]:[-webkit-backdrop-filter:blur(14px)] [&:where(*,#tw-sheet-style):hover]:[color:#fff] [.perf-lite_&:where(*,#tw-sheet-style)]:[backdrop-filter:none]! [.perf-lite_&:where(*,#tw-sheet-style)]:[-webkit-backdrop-filter:none]! [.perf-lite_&:where(*,#tw-sheet-style)]:[background:#111114]! [.perf-lite_&:where(*,#tw-sheet-style)]:[box-shadow:none]! [&:where(*,#tw-sheet-style):focus-visible]:[outline:2px_solid_var(--focus-ring)]! [&:where(*,#tw-sheet-style):focus-visible]:[outline-offset:2px]! [&:where(*,#tw-sheet-amoled)]:[border-radius:11px] [&:where(*,#tw-sheet-amoled)]:[background:#2a2a3352]! [&:where(*,#tw-sheet-amoled)]:[color:#f2f2ee]! [&:where(*,#tw-sheet-amoled)]:[font-weight:700] [&:where(*,#tw-sheet-amoled):hover]:[background:#2a2a33a3]! [&:where(*,#tw-sheet-amoled):hover]:[color:#fff]! [&:where(*,#tw-sheet-amoled)]:[-webkit-tap-highlight-color:transparent] [&:where(*,#tw-sheet-amoled)]:[background-image:none]! [&:where(*,#tw-sheet-amoled)]:[border:1px_solid_#2a2a33]! [&:where(*,#tw-sheet-amoled)]:[box-shadow:0_1px_2px_#0000000d,_inset_0_-1px_#ffffff0f]! [&:where(*,#tw-sheet-amoled)]:[text-shadow:none]! [&:where(*,#tw-sheet-amoled):hover]:[border-color:#3a3a44]! [.app.nav-workspace_.workspace-new_&:where(*,#tw-sheet-amoled)]:[border:1px_solid_#2a2a33]! [.app.nav-workspace_.workspace-new_&:where(*,#tw-sheet-amoled)]:[background:#2a2a3352]! [.app.nav-workspace_.workspace-new_&:where(*,#tw-sheet-amoled)]:[color:#f2f2ee]! [.app.nav-workspace_.workspace-new_&:where(*,#tw-sheet-amoled)_>_span:last-child]:[color:#f2f2ee]! [&:where(*,#tw-sheet-amoled)_>_span:last-child]:[color:#f2f2ee]! [.app.nav-workspace_.workspace-new_&:where(*,#tw-sheet-amoled):hover]:[background:#2a2a33a3]! [.app.nav-workspace_.workspace-new_&:where(*,#tw-sheet-amoled):hover]:[border-color:#3a3a44]!"
      action="new"
      title="New chat"
    >
      <span className="new-chat-icon [.new-chat_&:where(*,#tw-sheet-style)]:[display:grid] [.new-chat_&:where(*,#tw-sheet-style)]:[place-items:center] [.new-chat_&:where(*,#tw-sheet-style)]:[flex:0_0_26px] [.new-chat_&:where(*,#tw-sheet-style)]:[height:26px] [.new-chat_&:where(*,#tw-sheet-style)]:[width:26px] [.new-chat_&:where(*,#tw-sheet-style)]:[border-radius:5px] [.new-chat_&:where(*,#tw-sheet-style)]:[background:linear-gradient(180deg,rgba(255,255,255,.10),rgba(255,255,255,.03))] [.new-chat_&:where(*,#tw-sheet-style)]:[color:#fff] [.new-chat_&:where(*,#tw-sheet-style)_svg]:[color:#fff] [.app.rail-compact_.new-chat_&:where(*,#tw-sheet-style)]:[display:grid] [.app.rail-compact_.new-chat_&:where(*,#tw-sheet-style)]:[flex:0_0_26px] [.app.nav-workspace_.workspace-new_&:where(*,#tw-sheet-style)]:[background:transparent] [.app.nav-workspace_.workspace-new_&:where(*,#tw-sheet-style)]:[color:#d8d8d8] [.app.nav-workspace_.workspace-new_&:where(*,#tw-sheet-style)]:[height:24px] [.app.nav-workspace_.workspace-new_&:where(*,#tw-sheet-style)]:[width:24px] [.app.nav-workspace_.workspace-new_&:where(*,#tw-sheet-style)]:[flex-basis:24px] [.app.nav-workspace_.workspace-new_&:where(*,#tw-sheet-style)]:[border:1px_solid_#ffffff27] [.app.nav-workspace_.workspace-new_&:where(*,#tw-sheet-style)_svg]:[color:#ddd] [.new-chat_&:where(*,#tw-sheet-style)]:[border-color:rgba(255,255,255,.18)] [.new-chat_&:where(*,#tw-sheet-style)]:[border:0]! [.app.nav-workspace_.workspace-new_.new-chat_&:where(*,#tw-sheet-amoled)]:[border:0]! [.app.nav-workspace_.workspace-new_.new-chat_&:where(*,#tw-sheet-amoled)]:[background:transparent]! [.app.nav-workspace_.workspace-new_.new-chat_&:where(*,#tw-sheet-amoled)]:[color:#f2f2ee]! [.new-chat_&:where(*,#tw-sheet-amoled)]:[border:0]! [.new-chat_&:where(*,#tw-sheet-amoled)]:[background:transparent]! [.new-chat_&:where(*,#tw-sheet-amoled)]:[color:#f2f2ee]!">
        <Icon name="plus" size={18} />
      </span>
      <span>New chat</span>
    </NavButton>
  );
}

function workspaceItems(model: NavigationModel): {
  route?: string;
  action?: string;
  label: string;
  icon: string;
  selected: boolean;
}[] {
  return [
    {
      action: 'home',
      label: 'Home',
      icon: 'home',
      selected: model.onHome,
    },
    {
      route: 'history',
      label: 'Sessions',
      icon: 'history',
      selected:
        model.route === 'history' || (model.route === 'learn' && !model.onHome),
    },
    {
      route: 'notebooks',
      label: 'Notebooks',
      icon: 'book',
      selected: model.route === 'notebooks',
    },
    {
      route: 'library',
      label: 'Sources',
      icon: 'folder',
      selected: model.route === 'library',
    },
    {
      route: 'practice',
      label: 'Studio',
      icon: 'studio',
      selected: !['learn', 'history', 'notebooks', 'library', 'collab'].includes(model.route),
    },
    {
      route: 'collab',
      label: 'Collab',
      icon: 'collab',
      selected: model.route === 'collab',
    },
  ];
}

function LegacyRailItem({
  model,
  item,
}: ModelProps & { item: Destination }) {
  const [route, label, icon] = item;
  const selected = model.tab === route;

  return (
    <NavButton
      model={model}
      route={route}
      className={'rail-item [&:where(*,#tw-sheet-style)]:[position:relative] [&:where(*,#tw-sheet-style)]:[display:flex] [&:where(*,#tw-sheet-style)]:[min-height:39px] [&:where(*,#tw-sheet-style)]:[width:100%] [&:where(*,#tw-sheet-style)]:[min-width:0px] [&:where(*,#tw-sheet-style)]:[align-items:center] [&:where(*,#tw-sheet-style)]:[gap:10px] [&:where(*,#tw-sheet-style)]:[border-radius:7px] [&:where(*,#tw-sheet-style)]:[padding:8px_9px] [&:where(*,#tw-sheet-style)]:[color:#b5b5b5] [&:where(*,#tw-sheet-style)]:[text-align:left] [&:where(*,#tw-sheet-style)]:[font-size:13px] [&:where(*,#tw-sheet-style)_span]:[min-width:0px] [&:where(*,#tw-sheet-style)_span]:[flex:1] [&:where(*,#tw-sheet-style)_span]:[overflow:hidden] [&:where(*,#tw-sheet-style)_span]:[text-overflow:ellipsis] [&:where(*,#tw-sheet-style)_span]:[white-space:nowrap] [&:where(*,#tw-sheet-style)_svg]:[color:#b3b3b3] [&:where(*,#tw-sheet-style):hover]:[background:#ffffff06] [&:where(*,#tw-sheet-style):hover]:[color:#f0f0f0] [&:where(*,#tw-sheet-style).selected]:[background:#ffffff08] [&:where(*,#tw-sheet-style).selected]:[color:#f3f3f3] [&:where(*,#tw-sheet-style).selected]:[font-weight:600] [&:where(*,#tw-sheet-style).selected_svg]:[color:#f1f1ef] [&:where(*,#tw-sheet-style).selected:after]:[content:\'\'] [&:where(*,#tw-sheet-style).selected:after]:[height:5px] [&:where(*,#tw-sheet-style).selected:after]:[width:5px] [&:where(*,#tw-sheet-style).selected:after]:[right:9px] [&:where(*,#tw-sheet-style).selected:after]:[top:50%] [&:where(*,#tw-sheet-style).selected:after]:[transform:translateY(-50%)] [&:where(*,#tw-sheet-style).selected:after]:[position:absolute] [&:where(*,#tw-sheet-style).selected:after]:[border-radius:50%] [&:where(*,#tw-sheet-style).selected:after]:[background:#f4f4f1] [&:where(*,#tw-sheet-style).selected_span]:[padding-right:0px] [&:where(*,#tw-sheet-style)_kbd]:[font:10px_var(--mono)] [&:where(*,#tw-sheet-style)_kbd]:[color:#858585] [&:where(*,#tw-sheet-style)_kbd]:[border:1px_solid_#ffffff16] [&:where(*,#tw-sheet-style)_kbd]:[border-radius:4px] [&:where(*,#tw-sheet-style)_kbd]:[padding:2px_4px] [@media(min-width:741px)_and_(max-height:650px)]:[&:where(*,#tw-sheet-style)]:[min-height:31px] [@media(min-width:741px)_and_(max-height:650px)]:[&:where(*,#tw-sheet-style)]:[padding-block:7px] [@media(max-width:740px)]:[&:where(*,#tw-sheet-style)]:[min-height:43px] [&:where(*,#tw-sheet-style)]:[letter-spacing:0] [&:where(*,#tw-sheet-style)]:[padding-inline:10px] [&:where(*,#tw-sheet-style)_svg]:[stroke-width:1.7] [&:where(*,#tw-sheet-style).selected:after]:[box-shadow:none] [&:where(*,#tw-sheet-style)_kbd]:[font-family:var(--mono)] [&:where(*,#tw-sheet-style)_kbd]:[font-size:10px] [&:where(*,#tw-sheet-style)_kbd]:[letter-spacing:-.02em] [&:where(*,#tw-sheet-style)]:[border:0]! [&:where(*,#tw-sheet-style)>svg]:[height:18px] [&:where(*,#tw-sheet-style)>svg]:[width:18px] [&:where(*,#tw-sheet-style)>svg]:[flex-shrink:0] [&:where(*,#tw-sheet-style)>svg]:[stroke-width:1.65] [&:where(*,#tw-sheet-style)>svg]:[color:#9d9d9d] [&:where(*,#tw-sheet-style):hover]:[border-color:#ffffff0e] [&:where(*,#tw-sheet-style).selected]:[border-color:#ffffff18] [&:where(*,#tw-sheet-style).selected::after]:[left:0] [&:where(*,#tw-sheet-style).selected::after]:[right:auto] [&:where(*,#tw-sheet-style).selected::after]:[height:17px] [&:where(*,#tw-sheet-style).selected::after]:[width:2px] [&:where(*,#tw-sheet-style).selected::after]:[border-radius:1px] [&:where(*,#tw-sheet-style).selected::after]:[background:#e5e5e5] [&:where(*,#tw-sheet-style).selected>svg]:[color:#f1f1f1] [&:where(*,#tw-sheet-style)_kbd]:[background:transparent] [@media(max-height:710px)_and_(min-width:741px)]:[&:where(*,#tw-sheet-style)]:[min-height:33px] [@media(max-height:710px)_and_(min-width:741px)]:[&:where(*,#tw-sheet-style)]:[padding-block:6px] [@media(max-width:365px)]:[&:where(*,#tw-sheet-style)]:[min-height:40px] [&:where(*,#tw-sheet-style).selected]:[border:0]! [&:where(*,#tw-sheet-amoled)]:[min-height:38px] [&:where(*,#tw-sheet-amoled)]:[gap:10px] [&:where(*,#tw-sheet-amoled)]:[border-radius:9px] [&:where(*,#tw-sheet-amoled)]:[padding:8px_10px] [&:where(*,#tw-sheet-amoled)]:[color:#adadb3] [&:where(*,#tw-sheet-amoled)]:[font-size:13px] [&:where(*,#tw-sheet-amoled):hover]:[background:#111114] [&:where(*,#tw-sheet-amoled):hover]:[color:#f2f2f0] [&:where(*,#tw-sheet-amoled).selected]:[background:#17171b] [&:where(*,#tw-sheet-amoled).selected]:[border-color:#26262d] [&:where(*,#tw-sheet-amoled).selected]:[color:#fff] [&:where(*,#tw-sheet-amoled)]:[-webkit-tap-highlight-color:transparent] [&:where(*,#tw-sheet-amoled)]:[transition:background_var(--dur-1),_color_var(--dur-1),_border-color_var(--dur-1)]' + (selected ? ' selected' : '')}
      title={label}
      ariaLabel={label}
      selected={selected}
    >
      <Icon name={icon} size={19} />
      <span>{label}</span>
    </NavButton>
  );
}

export function Rail({ model }: ModelProps) {
  const workspace = model.layout === 'workspace';

  return (
    <>
      <RailBrand model={model} />

      {workspace ? (
        <>
          <div className="rail-label [&:where(*,#tw-sheet-style)]:[font-size:11px] [&:where(*,#tw-sheet-style)]:[color:#858585] [&:where(*,#tw-sheet-style)]:[display:flex] [&:where(*,#tw-sheet-style)]:[align-items:center] [&:where(*,#tw-sheet-style)]:[justify-content:space-between] [&:where(*,#tw-sheet-style)]:[padding:11px_10px_6px] [&:where(*,#tw-sheet-style)]:[font-weight:600] [@media(min-width:741px)_and_(max-height:650px)]:[&:where(*,#tw-sheet-style)]:[padding-top:7px] [&:where(*,#tw-sheet-style)]:[font-family:var(--mono)] [&:where(*,#tw-sheet-style)]:[letter-spacing:0] [&:where(*,#tw-sheet-style)]:[text-transform:none] [&:where(*,#tw-sheet-style)]:[padding-top:17px] [&:where(*,#tw-sheet-style)]:[min-height:27px] [&:where(*,#tw-sheet-style)]:[flex-shrink:0] [@media(max-height:710px)_and_(min-width:741px)]:[&:where(*,#tw-sheet-style)]:[min-height:22px] [@media(max-height:710px)_and_(min-width:741px)]:[&:where(*,#tw-sheet-style)]:[padding-top:6px] [&:where(*,#tw-sheet-amoled)]:[font-size:10px] [&:where(*,#tw-sheet-amoled)]:[font-weight:700] [&:where(*,#tw-sheet-amoled)]:[letter-spacing:.1em] [&:where(*,#tw-sheet-amoled)]:[text-transform:uppercase] [&:where(*,#tw-sheet-amoled)]:[color:#8d8d94] [&:where(*,#tw-sheet-amoled)]:[margin:14px_8px_6px]">Workspace</div>
          <div className="rail-links workspace-main-links [&:where(*,#tw-sheet-style)]:[display:flex] [&:where(*,#tw-sheet-style)]:[min-width:0px] [&:where(*,#tw-sheet-style)]:[flex-direction:column] [&:where(*,#tw-sheet-style)]:[gap:2px] [@media(max-height:600px)]:[&:where(*,#tw-sheet-style)]:[flex-shrink:0] [.app.nav-workspace_&:where(*,#tw-sheet-style)]:[gap:3px] [.app.nav-workspace.rail-compact_&:where(*,#tw-sheet-style)_.rail-item]:[justify-content:center] [.app.nav-workspace.rail-compact_&:where(*,#tw-sheet-style)_.rail-item]:[padding-inline:0] [@media(max-width:740px)]:[.app.nav-workspace.rail-compact_&:where(*,#tw-sheet-style)_.rail-item]:[justify-content:flex-start] [@media(max-width:740px)]:[.app.nav-workspace.rail-compact_&:where(*,#tw-sheet-style)_.rail-item]:[padding-inline:9px]">
            {workspaceItems(model).map(item => (
              <NavButton
                key={item.label}
                model={model}
                route={item.route}
                action={item.action}
                className={
                  'rail-item workspace-item [&:where(*,#tw-sheet-style)]:[position:relative] [&:where(*,#tw-sheet-style)]:[display:flex] [&:where(*,#tw-sheet-style)]:[min-height:39px] [&:where(*,#tw-sheet-style)]:[width:100%] [&:where(*,#tw-sheet-style)]:[min-width:0px] [&:where(*,#tw-sheet-style)]:[align-items:center] [&:where(*,#tw-sheet-style)]:[gap:10px] [&:where(*,#tw-sheet-style)]:[border-radius:7px] [&:where(*,#tw-sheet-style)]:[padding:8px_9px] [&:where(*,#tw-sheet-style)]:[color:#b5b5b5] [&:where(*,#tw-sheet-style)]:[text-align:left] [&:where(*,#tw-sheet-style)]:[font-size:13px] [&:where(*,#tw-sheet-style)_span]:[min-width:0px] [&:where(*,#tw-sheet-style)_span]:[flex:1] [&:where(*,#tw-sheet-style)_span]:[overflow:hidden] [&:where(*,#tw-sheet-style)_span]:[text-overflow:ellipsis] [&:where(*,#tw-sheet-style)_span]:[white-space:nowrap] [&:where(*,#tw-sheet-style)_svg]:[color:#b3b3b3] [&:where(*,#tw-sheet-style):hover]:[background:#ffffff06] [&:where(*,#tw-sheet-style):hover]:[color:#f0f0f0] [&:where(*,#tw-sheet-style).selected]:[background:#ffffff08] [&:where(*,#tw-sheet-style).selected]:[color:#f3f3f3] [&:where(*,#tw-sheet-style).selected]:[font-weight:600] [&:where(*,#tw-sheet-style).selected_svg]:[color:#f1f1ef] [&:where(*,#tw-sheet-style).selected:after]:[content:\'\'] [&:where(*,#tw-sheet-style).selected:after]:[height:5px] [&:where(*,#tw-sheet-style).selected:after]:[width:5px] [&:where(*,#tw-sheet-style).selected:after]:[right:9px] [&:where(*,#tw-sheet-style).selected:after]:[top:50%] [&:where(*,#tw-sheet-style).selected:after]:[transform:translateY(-50%)] [&:where(*,#tw-sheet-style).selected:after]:[position:absolute] [&:where(*,#tw-sheet-style).selected:after]:[border-radius:50%] [&:where(*,#tw-sheet-style).selected:after]:[background:#f4f4f1] [&:where(*,#tw-sheet-style).selected_span]:[padding-right:0px] [&:where(*,#tw-sheet-style)_kbd]:[font:10px_var(--mono)] [&:where(*,#tw-sheet-style)_kbd]:[color:#858585] [&:where(*,#tw-sheet-style)_kbd]:[border:1px_solid_#ffffff16] [&:where(*,#tw-sheet-style)_kbd]:[border-radius:4px] [&:where(*,#tw-sheet-style)_kbd]:[padding:2px_4px] [@media(min-width:741px)_and_(max-height:650px)]:[&:where(*,#tw-sheet-style)]:[min-height:31px] [@media(min-width:741px)_and_(max-height:650px)]:[&:where(*,#tw-sheet-style)]:[padding-block:7px] [@media(max-width:740px)]:[&:where(*,#tw-sheet-style)]:[min-height:43px] [&:where(*,#tw-sheet-style)]:[letter-spacing:0] [&:where(*,#tw-sheet-style)]:[padding-inline:10px] [&:where(*,#tw-sheet-style)_svg]:[stroke-width:1.7] [&:where(*,#tw-sheet-style).selected:after]:[box-shadow:none] [&:where(*,#tw-sheet-style)_kbd]:[font-family:var(--mono)] [&:where(*,#tw-sheet-style)_kbd]:[font-size:10px] [&:where(*,#tw-sheet-style)_kbd]:[letter-spacing:-.02em] [&:where(*,#tw-sheet-style)]:[border:0]! [&:where(*,#tw-sheet-style)>svg]:[height:18px] [&:where(*,#tw-sheet-style)>svg]:[width:18px] [&:where(*,#tw-sheet-style)>svg]:[flex-shrink:0] [&:where(*,#tw-sheet-style)>svg]:[stroke-width:1.65] [&:where(*,#tw-sheet-style)>svg]:[color:#9d9d9d] [&:where(*,#tw-sheet-style):hover]:[border-color:#ffffff0e] [&:where(*,#tw-sheet-style).selected]:[border-color:#ffffff18] [&:where(*,#tw-sheet-style).selected::after]:[left:0] [&:where(*,#tw-sheet-style).selected::after]:[right:auto] [&:where(*,#tw-sheet-style).selected::after]:[height:17px] [&:where(*,#tw-sheet-style).selected::after]:[width:2px] [&:where(*,#tw-sheet-style).selected::after]:[border-radius:1px] [&:where(*,#tw-sheet-style).selected::after]:[background:#e5e5e5] [&:where(*,#tw-sheet-style).selected>svg]:[color:#f1f1f1] [&:where(*,#tw-sheet-style)_kbd]:[background:transparent] [@media(max-height:710px)_and_(min-width:741px)]:[&:where(*,#tw-sheet-style)]:[min-height:33px] [@media(max-height:710px)_and_(min-width:741px)]:[&:where(*,#tw-sheet-style)]:[padding-block:6px] [@media(max-width:365px)]:[&:where(*,#tw-sheet-style)]:[min-height:40px] [&:where(*,#tw-sheet-style).selected]:[border:0]! [&:where(*,#tw-sheet-amoled)]:[min-height:38px] [&:where(*,#tw-sheet-amoled)]:[gap:10px] [&:where(*,#tw-sheet-amoled)]:[border-radius:9px] [&:where(*,#tw-sheet-amoled)]:[padding:8px_10px] [&:where(*,#tw-sheet-amoled)]:[color:#adadb3] [&:where(*,#tw-sheet-amoled)]:[font-size:13px] [&:where(*,#tw-sheet-amoled):hover]:[background:#111114] [&:where(*,#tw-sheet-amoled):hover]:[color:#f2f2f0] [&:where(*,#tw-sheet-amoled).selected]:[background:#17171b] [&:where(*,#tw-sheet-amoled).selected]:[border-color:#26262d] [&:where(*,#tw-sheet-amoled).selected]:[color:#fff] [&:where(*,#tw-sheet-amoled)]:[-webkit-tap-highlight-color:transparent] [&:where(*,#tw-sheet-amoled)]:[transition:background_var(--dur-1),_color_var(--dur-1),_border-color_var(--dur-1)]' + (item.selected ? ' selected' : '')
                }
                title={item.label}
                ariaLabel={item.label}
                selected={item.selected}
              >
                <Icon name={item.icon} size={19} />
                <span>{item.label}</span>
              </NavButton>
            ))}
          </div>
          <div className="rail-primary workspace-new [&:where(*,#tw-sheet-style)]:[display:flex] [&:where(*,#tw-sheet-style)]:[min-width:0px] [&:where(*,#tw-sheet-style)]:[flex-direction:column] [&:where(*,#tw-sheet-style)]:[gap:3px] [&:where(*,#tw-sheet-style)]:[margin-bottom:9px] [@media(max-height:710px)_and_(min-width:741px)]:[&:where(*,#tw-sheet-style)]:[margin-bottom:5px] [@media(max-height:600px)]:[&:where(*,#tw-sheet-style)]:[flex-shrink:0] [.app.nav-workspace_&:where(*,#tw-sheet-style)]:[margin:8px_0_2px]">
            <NewChat model={model} />
          </div>
        </>
      ) : (
        <>
          <div className="rail-primary [&:where(*,#tw-sheet-style)]:[display:flex] [&:where(*,#tw-sheet-style)]:[min-width:0px] [&:where(*,#tw-sheet-style)]:[flex-direction:column] [&:where(*,#tw-sheet-style)]:[gap:3px] [&:where(*,#tw-sheet-style)]:[margin-bottom:9px] [@media(max-height:710px)_and_(min-width:741px)]:[&:where(*,#tw-sheet-style)]:[margin-bottom:5px] [@media(max-height:600px)]:[&:where(*,#tw-sheet-style)]:[flex-shrink:0]">
            <NewChat model={model} />
            <LegacyRailItem model={model} item={['learn', 'Chat', 'learn']} />
            <NavButton
              model={model}
              action="search"
              className="rail-item [&:where(*,#tw-sheet-style)]:[position:relative] [&:where(*,#tw-sheet-style)]:[display:flex] [&:where(*,#tw-sheet-style)]:[min-height:39px] [&:where(*,#tw-sheet-style)]:[width:100%] [&:where(*,#tw-sheet-style)]:[min-width:0px] [&:where(*,#tw-sheet-style)]:[align-items:center] [&:where(*,#tw-sheet-style)]:[gap:10px] [&:where(*,#tw-sheet-style)]:[border-radius:7px] [&:where(*,#tw-sheet-style)]:[padding:8px_9px] [&:where(*,#tw-sheet-style)]:[color:#b5b5b5] [&:where(*,#tw-sheet-style)]:[text-align:left] [&:where(*,#tw-sheet-style)]:[font-size:13px] [&:where(*,#tw-sheet-style)_span]:[min-width:0px] [&:where(*,#tw-sheet-style)_span]:[flex:1] [&:where(*,#tw-sheet-style)_span]:[overflow:hidden] [&:where(*,#tw-sheet-style)_span]:[text-overflow:ellipsis] [&:where(*,#tw-sheet-style)_span]:[white-space:nowrap] [&:where(*,#tw-sheet-style)_svg]:[color:#b3b3b3] [&:where(*,#tw-sheet-style):hover]:[background:#ffffff06] [&:where(*,#tw-sheet-style):hover]:[color:#f0f0f0] [&:where(*,#tw-sheet-style).selected]:[background:#ffffff08] [&:where(*,#tw-sheet-style).selected]:[color:#f3f3f3] [&:where(*,#tw-sheet-style).selected]:[font-weight:600] [&:where(*,#tw-sheet-style).selected_svg]:[color:#f1f1ef] [&:where(*,#tw-sheet-style).selected:after]:[content:''] [&:where(*,#tw-sheet-style).selected:after]:[height:5px] [&:where(*,#tw-sheet-style).selected:after]:[width:5px] [&:where(*,#tw-sheet-style).selected:after]:[right:9px] [&:where(*,#tw-sheet-style).selected:after]:[top:50%] [&:where(*,#tw-sheet-style).selected:after]:[transform:translateY(-50%)] [&:where(*,#tw-sheet-style).selected:after]:[position:absolute] [&:where(*,#tw-sheet-style).selected:after]:[border-radius:50%] [&:where(*,#tw-sheet-style).selected:after]:[background:#f4f4f1] [&:where(*,#tw-sheet-style).selected_span]:[padding-right:0px] [&:where(*,#tw-sheet-style)_kbd]:[font:10px_var(--mono)] [&:where(*,#tw-sheet-style)_kbd]:[color:#858585] [&:where(*,#tw-sheet-style)_kbd]:[border:1px_solid_#ffffff16] [&:where(*,#tw-sheet-style)_kbd]:[border-radius:4px] [&:where(*,#tw-sheet-style)_kbd]:[padding:2px_4px] [@media(min-width:741px)_and_(max-height:650px)]:[&:where(*,#tw-sheet-style)]:[min-height:31px] [@media(min-width:741px)_and_(max-height:650px)]:[&:where(*,#tw-sheet-style)]:[padding-block:7px] [@media(max-width:740px)]:[&:where(*,#tw-sheet-style)]:[min-height:43px] [&:where(*,#tw-sheet-style)]:[letter-spacing:0] [&:where(*,#tw-sheet-style)]:[padding-inline:10px] [&:where(*,#tw-sheet-style)_svg]:[stroke-width:1.7] [&:where(*,#tw-sheet-style).selected:after]:[box-shadow:none] [&:where(*,#tw-sheet-style)_kbd]:[font-family:var(--mono)] [&:where(*,#tw-sheet-style)_kbd]:[font-size:10px] [&:where(*,#tw-sheet-style)_kbd]:[letter-spacing:-.02em] [&:where(*,#tw-sheet-style)]:[border:0]! [&:where(*,#tw-sheet-style)>svg]:[height:18px] [&:where(*,#tw-sheet-style)>svg]:[width:18px] [&:where(*,#tw-sheet-style)>svg]:[flex-shrink:0] [&:where(*,#tw-sheet-style)>svg]:[stroke-width:1.65] [&:where(*,#tw-sheet-style)>svg]:[color:#9d9d9d] [&:where(*,#tw-sheet-style):hover]:[border-color:#ffffff0e] [&:where(*,#tw-sheet-style).selected]:[border-color:#ffffff18] [&:where(*,#tw-sheet-style).selected::after]:[left:0] [&:where(*,#tw-sheet-style).selected::after]:[right:auto] [&:where(*,#tw-sheet-style).selected::after]:[height:17px] [&:where(*,#tw-sheet-style).selected::after]:[width:2px] [&:where(*,#tw-sheet-style).selected::after]:[border-radius:1px] [&:where(*,#tw-sheet-style).selected::after]:[background:#e5e5e5] [&:where(*,#tw-sheet-style).selected>svg]:[color:#f1f1f1] [&:where(*,#tw-sheet-style)_kbd]:[background:transparent] [@media(max-height:710px)_and_(min-width:741px)]:[&:where(*,#tw-sheet-style)]:[min-height:33px] [@media(max-height:710px)_and_(min-width:741px)]:[&:where(*,#tw-sheet-style)]:[padding-block:6px] [@media(max-width:365px)]:[&:where(*,#tw-sheet-style)]:[min-height:40px] [&:where(*,#tw-sheet-style).selected]:[border:0]! [&:where(*,#tw-sheet-amoled)]:[min-height:38px] [&:where(*,#tw-sheet-amoled)]:[gap:10px] [&:where(*,#tw-sheet-amoled)]:[border-radius:9px] [&:where(*,#tw-sheet-amoled)]:[padding:8px_10px] [&:where(*,#tw-sheet-amoled)]:[color:#adadb3] [&:where(*,#tw-sheet-amoled)]:[font-size:13px] [&:where(*,#tw-sheet-amoled):hover]:[background:#111114] [&:where(*,#tw-sheet-amoled):hover]:[color:#f2f2f0] [&:where(*,#tw-sheet-amoled).selected]:[background:#17171b] [&:where(*,#tw-sheet-amoled).selected]:[border-color:#26262d] [&:where(*,#tw-sheet-amoled).selected]:[color:#fff] [&:where(*,#tw-sheet-amoled)]:[-webkit-tap-highlight-color:transparent] [&:where(*,#tw-sheet-amoled)]:[transition:background_var(--dur-1),_color_var(--dur-1),_border-color_var(--dur-1)]"
              title="Search (Ctrl K)"
            >
              <Icon name="search" size={19} />
              <span>Search</span>
              <kbd>Ctrl K</kbd>
            </NavButton>
          </div>

          <div className="rail-label [&:where(*,#tw-sheet-style)]:[font-size:11px] [&:where(*,#tw-sheet-style)]:[color:#858585] [&:where(*,#tw-sheet-style)]:[display:flex] [&:where(*,#tw-sheet-style)]:[align-items:center] [&:where(*,#tw-sheet-style)]:[justify-content:space-between] [&:where(*,#tw-sheet-style)]:[padding:11px_10px_6px] [&:where(*,#tw-sheet-style)]:[font-weight:600] [@media(min-width:741px)_and_(max-height:650px)]:[&:where(*,#tw-sheet-style)]:[padding-top:7px] [&:where(*,#tw-sheet-style)]:[font-family:var(--mono)] [&:where(*,#tw-sheet-style)]:[letter-spacing:0] [&:where(*,#tw-sheet-style)]:[text-transform:none] [&:where(*,#tw-sheet-style)]:[padding-top:17px] [&:where(*,#tw-sheet-style)]:[min-height:27px] [&:where(*,#tw-sheet-style)]:[flex-shrink:0] [@media(max-height:710px)_and_(min-width:741px)]:[&:where(*,#tw-sheet-style)]:[min-height:22px] [@media(max-height:710px)_and_(min-width:741px)]:[&:where(*,#tw-sheet-style)]:[padding-top:6px] [&:where(*,#tw-sheet-amoled)]:[font-size:10px] [&:where(*,#tw-sheet-amoled)]:[font-weight:700] [&:where(*,#tw-sheet-amoled)]:[letter-spacing:.1em] [&:where(*,#tw-sheet-amoled)]:[text-transform:uppercase] [&:where(*,#tw-sheet-amoled)]:[color:#8d8d94] [&:where(*,#tw-sheet-amoled)]:[margin:14px_8px_6px]">Study</div>
          <div className="rail-links [&:where(*,#tw-sheet-style)]:[display:flex] [&:where(*,#tw-sheet-style)]:[min-width:0px] [&:where(*,#tw-sheet-style)]:[flex-direction:column] [&:where(*,#tw-sheet-style)]:[gap:2px] [@media(max-height:600px)]:[&:where(*,#tw-sheet-style)]:[flex-shrink:0]">
            {(
              [
                ['notebooks', 'Notebooks', 'book'],
                ['library', 'Library', 'library'],
                ['cards', 'Flashcards', 'card'],
                ['quiz', 'Practice quiz', 'quiz'],
                ['notes', 'SmartNotes', 'notes'],
                ['practice', 'All study tools', 'practice'],
                ['collab', 'Collaboration', 'collab'],
              ] as Destination[]
            ).map(item => (
              <LegacyRailItem key={item[0]} model={model} item={item} />
            ))}
          </div>
        </>
      )}

      <div className="rail-label history-label [&:where(*,#tw-sheet-style)]:[font-size:11px] [&:where(*,#tw-sheet-style)]:[color:#858585] [&:where(*,#tw-sheet-style)]:[display:flex] [&:where(*,#tw-sheet-style)]:[align-items:center] [&:where(*,#tw-sheet-style)]:[justify-content:space-between] [&:where(*,#tw-sheet-style)]:[padding:11px_10px_6px] [&:where(*,#tw-sheet-style)]:[font-weight:600] [@media(min-width:741px)_and_(max-height:650px)]:[&:where(*,#tw-sheet-style)]:[padding-top:7px] [&:where(*,#tw-sheet-style)]:[font-family:var(--mono)] [&:where(*,#tw-sheet-style)]:[letter-spacing:0] [&:where(*,#tw-sheet-style)]:[text-transform:none] [&:where(*,#tw-sheet-style)]:[padding-top:17px] [&:where(*,#tw-sheet-style)]:[min-height:27px] [&:where(*,#tw-sheet-style)]:[flex-shrink:0] [@media(max-height:710px)_and_(min-width:741px)]:[&:where(*,#tw-sheet-style)]:[min-height:22px] [@media(max-height:710px)_and_(min-width:741px)]:[&:where(*,#tw-sheet-style)]:[padding-top:6px] [&:where(*,#tw-sheet-amoled)]:[font-size:10px] [&:where(*,#tw-sheet-amoled)]:[font-weight:700] [&:where(*,#tw-sheet-amoled)]:[letter-spacing:.1em] [&:where(*,#tw-sheet-amoled)]:[text-transform:uppercase] [&:where(*,#tw-sheet-amoled)]:[color:#8d8d94] [&:where(*,#tw-sheet-amoled)]:[margin:14px_8px_6px] [&:where(*,#tw-sheet-style)_button]:[display:grid] [&:where(*,#tw-sheet-style)_button]:[height:24px] [&:where(*,#tw-sheet-style)_button]:[width:25px] [&:where(*,#tw-sheet-style)_button]:[place-items:center] [&:where(*,#tw-sheet-style)_button]:[color:#acacac] [&:where(*,#tw-sheet-style)_button]:[border-radius:5px] [&:where(*,#tw-sheet-style)_button:hover]:[background:#ffffff09] [&:where(*,#tw-sheet-style)_button:hover]:[color:#fff] [&:where(*,#tw-sheet-style)]:[margin-top:13px] [&:where(*,#tw-sheet-style)]:[padding-top:9px] [&:where(*,#tw-sheet-style)]:[border-top:1px_solid_#ffffff15] [.app.rail-compact_&:where(*,#tw-sheet-style)]:[display:none] [@media(max-height:710px)_and_(min-width:741px)]:[&:where(*,#tw-sheet-style)]:[margin-top:7px] [.app.nav-workspace_&:where(*,#tw-sheet-style)]:[margin-top:10px] [&:where(*,#tw-sheet-style)_button]:[border:0]! [&:where(*,#tw-sheet-amoled)]:[letter-spacing:.08em]">
        {workspace ? 'Recent sessions' : 'Recent chats'}{' '}
        <NavButton
          model={model}
          route="history"
          title={workspace ? 'All sessions' : 'View all chat history'}
          ariaLabel={workspace ? 'All sessions' : 'View all chat history'}
        >
          <Icon name="right" size={15} />
        </NavButton>
      </div>

      <div className="rail-history [&:where(*,#tw-sheet-style)]:[display:flex] [&:where(*,#tw-sheet-style)]:[min-width:0px] [&:where(*,#tw-sheet-style)]:[flex-direction:column] [&:where(*,#tw-sheet-style)]:[gap:2px] [&:where(*,#tw-sheet-style)]:[overflow:auto] [&:where(*,#tw-sheet-style)]:[scrollbar-width:thin] [&:where(*,#tw-sheet-style)]:[min-height:0px] [&:where(*,#tw-sheet-style)]:[flex:1] [&:where(*,#tw-sheet-style)_.history-item]:[min-height:36px] [&:where(*,#tw-sheet-style)_.history-item]:[font-size:12px] [&:where(*,#tw-sheet-style)_.history-item]:[color:#b1b1b1] [&:where(*,#tw-sheet-style)_.history-item]:[gap:9px] [&:where(*,#tw-sheet-style)_.history-item.selected]:[color:#f0f0f0] [&:where(*,#tw-sheet-style)_.history-item_svg]:[color:#898989] [.app.rail-compact_&:where(*,#tw-sheet-style)]:[display:none] [@media(max-width:740px)]:[.app.rail-compact_&:where(*,#tw-sheet-style)]:[display:flex] [@media(max-width:740px)]:[&:where(*,#tw-sheet-style)_.history-item]:[min-height:40px] [@media(max-height:480px)]:[&:where(*,#tw-sheet-style)]:[flex:0_0_auto] [@media(max-height:480px)]:[&:where(*,#tw-sheet-style)]:[min-height:55px] [@media(max-height:480px)]:[&:where(*,#tw-sheet-style)]:[overflow:visible] [&:where(*,#tw-sheet-style)]:[scrollbar-color:#ffffff19_transparent] [&:where(*,#tw-sheet-style)_.history-item]:[letter-spacing:0] [&:where(*,#tw-sheet-style)_.history-item>svg]:[height:15px] [&:where(*,#tw-sheet-style)_.history-item>svg]:[width:15px] [&:where(*,#tw-sheet-style)_.history-item>svg]:[color:#747474] [&:where(*,#tw-sheet-style)_.history-item.selected]:[background:transparent] [&:where(*,#tw-sheet-style)_.history-item.selected]:[border-color:#ffffff28] [&:where(*,#tw-sheet-style)_.history-item.selected::after]:[height:12px] [@media(max-height:710px)_and_(min-width:741px)]:[&:where(*,#tw-sheet-style)_.history-item]:[min-height:30px] [@media(max-height:710px)_and_(min-width:741px)]:[&:where(*,#tw-sheet-style)_.history-item]:[padding-block:5px] [@media(max-height:600px)]:[&:where(*,#tw-sheet-style)]:[flex:0_0_auto] [@media(max-height:600px)]:[&:where(*,#tw-sheet-style)]:[min-height:0px] [@media(max-height:600px)]:[&:where(*,#tw-sheet-style)]:[max-height:none] [@media(max-height:600px)]:[&:where(*,#tw-sheet-style)]:[overflow:visible] [.app.nav-workspace_&:where(*,#tw-sheet-style)_.history-item]:[min-height:38px] [.app.nav-workspace_&:where(*,#tw-sheet-style)_.history-item]:[font-size:12px] [@media(max-width:740px)]:[.app.nav-workspace_&:where(*,#tw-sheet-style)]:[min-height:48px] [@media(max-width:740px)]:[.app.nav-workspace_&:where(*,#tw-sheet-style)]:[flex:1_1_auto] [@media(max-width:740px)]:[.app.nav-workspace_&:where(*,#tw-sheet-style)]:[overflow:auto] [@media(max-width:740px)]:[.app.nav-workspace_&:where(*,#tw-sheet-style)]:[scrollbar-width:thin] [@media(max-width:740px)]:[.app.nav-workspace_&:where(*,#tw-sheet-style)]:[scrollbar-color:#ffffff20_transparent] [@media(max-width:740px)_and_(max-height:640px)]:[.app.nav-workspace_&:where(*,#tw-sheet-style)_.history-item]:[min-height:40px] [&:where(*,#tw-sheet-amoled)]:[margin-top:10px] [&:where(*,#tw-sheet-amoled)]:[max-height:34dvh] [&:where(*,#tw-sheet-amoled)]:[overflow:auto] [&:where(*,#tw-sheet-amoled)]:[scrollbar-width:none] [&:where(*,#tw-sheet-amoled)::-webkit-scrollbar]:[display:none]">
        {model.sessions.length ? (
          model.sessions.slice(0, 7).map(session => {
            const selected = model.route === 'learn' && model.active === session.id;
            return (
              <NavButton
                key={session.id}
                model={model}
                session={session.id}
                className={
                  'rail-item history-item [&:where(*,#tw-sheet-style)]:[position:relative] [&:where(*,#tw-sheet-style)]:[display:flex] [&:where(*,#tw-sheet-style)]:[min-height:39px] [&:where(*,#tw-sheet-style)]:[width:100%] [&:where(*,#tw-sheet-style)]:[min-width:0px] [&:where(*,#tw-sheet-style)]:[align-items:center] [&:where(*,#tw-sheet-style)]:[gap:10px] [&:where(*,#tw-sheet-style)]:[border-radius:7px] [&:where(*,#tw-sheet-style)]:[padding:8px_9px] [&:where(*,#tw-sheet-style)]:[color:#b5b5b5] [&:where(*,#tw-sheet-style)]:[text-align:left] [&:where(*,#tw-sheet-style)]:[font-size:13px] [&:where(*,#tw-sheet-style)_span]:[min-width:0px] [&:where(*,#tw-sheet-style)_span]:[flex:1] [&:where(*,#tw-sheet-style)_span]:[overflow:hidden] [&:where(*,#tw-sheet-style)_span]:[text-overflow:ellipsis] [&:where(*,#tw-sheet-style)_span]:[white-space:nowrap] [&:where(*,#tw-sheet-style)_svg]:[color:#b3b3b3] [&:where(*,#tw-sheet-style):hover]:[background:#ffffff06] [&:where(*,#tw-sheet-style):hover]:[color:#f0f0f0] [&:where(*,#tw-sheet-style).selected]:[background:#ffffff08] [&:where(*,#tw-sheet-style).selected]:[color:#f3f3f3] [&:where(*,#tw-sheet-style).selected]:[font-weight:600] [&:where(*,#tw-sheet-style).selected_svg]:[color:#f1f1ef] [&:where(*,#tw-sheet-style).selected:after]:[content:\'\'] [&:where(*,#tw-sheet-style).selected:after]:[height:5px] [&:where(*,#tw-sheet-style).selected:after]:[width:5px] [&:where(*,#tw-sheet-style).selected:after]:[right:9px] [&:where(*,#tw-sheet-style).selected:after]:[top:50%] [&:where(*,#tw-sheet-style).selected:after]:[transform:translateY(-50%)] [&:where(*,#tw-sheet-style).selected:after]:[position:absolute] [&:where(*,#tw-sheet-style).selected:after]:[border-radius:50%] [&:where(*,#tw-sheet-style).selected:after]:[background:#f4f4f1] [&:where(*,#tw-sheet-style).selected_span]:[padding-right:0px] [&:where(*,#tw-sheet-style)_kbd]:[font:10px_var(--mono)] [&:where(*,#tw-sheet-style)_kbd]:[color:#858585] [&:where(*,#tw-sheet-style)_kbd]:[border:1px_solid_#ffffff16] [&:where(*,#tw-sheet-style)_kbd]:[border-radius:4px] [&:where(*,#tw-sheet-style)_kbd]:[padding:2px_4px] [@media(min-width:741px)_and_(max-height:650px)]:[&:where(*,#tw-sheet-style)]:[min-height:31px] [@media(min-width:741px)_and_(max-height:650px)]:[&:where(*,#tw-sheet-style)]:[padding-block:7px] [@media(max-width:740px)]:[&:where(*,#tw-sheet-style)]:[min-height:43px] [&:where(*,#tw-sheet-style)]:[letter-spacing:0] [&:where(*,#tw-sheet-style)]:[padding-inline:10px] [&:where(*,#tw-sheet-style)_svg]:[stroke-width:1.7] [&:where(*,#tw-sheet-style).selected:after]:[box-shadow:none] [&:where(*,#tw-sheet-style)_kbd]:[font-family:var(--mono)] [&:where(*,#tw-sheet-style)_kbd]:[font-size:10px] [&:where(*,#tw-sheet-style)_kbd]:[letter-spacing:-.02em] [&:where(*,#tw-sheet-style)]:[border:0]! [&:where(*,#tw-sheet-style)>svg]:[height:18px] [&:where(*,#tw-sheet-style)>svg]:[width:18px] [&:where(*,#tw-sheet-style)>svg]:[flex-shrink:0] [&:where(*,#tw-sheet-style)>svg]:[stroke-width:1.65] [&:where(*,#tw-sheet-style)>svg]:[color:#9d9d9d] [&:where(*,#tw-sheet-style):hover]:[border-color:#ffffff0e] [&:where(*,#tw-sheet-style).selected]:[border-color:#ffffff18] [&:where(*,#tw-sheet-style).selected::after]:[left:0] [&:where(*,#tw-sheet-style).selected::after]:[right:auto] [&:where(*,#tw-sheet-style).selected::after]:[height:17px] [&:where(*,#tw-sheet-style).selected::after]:[width:2px] [&:where(*,#tw-sheet-style).selected::after]:[border-radius:1px] [&:where(*,#tw-sheet-style).selected::after]:[background:#e5e5e5] [&:where(*,#tw-sheet-style).selected>svg]:[color:#f1f1f1] [&:where(*,#tw-sheet-style)_kbd]:[background:transparent] [@media(max-height:710px)_and_(min-width:741px)]:[&:where(*,#tw-sheet-style)]:[min-height:33px] [@media(max-height:710px)_and_(min-width:741px)]:[&:where(*,#tw-sheet-style)]:[padding-block:6px] [@media(max-width:365px)]:[&:where(*,#tw-sheet-style)]:[min-height:40px] [&:where(*,#tw-sheet-style).selected]:[border:0]! [&:where(*,#tw-sheet-amoled)]:[min-height:38px] [&:where(*,#tw-sheet-amoled)]:[gap:10px] [&:where(*,#tw-sheet-amoled)]:[border-radius:9px] [&:where(*,#tw-sheet-amoled)]:[padding:8px_10px] [&:where(*,#tw-sheet-amoled)]:[color:#adadb3] [&:where(*,#tw-sheet-amoled)]:[font-size:13px] [&:where(*,#tw-sheet-amoled):hover]:[background:#111114] [&:where(*,#tw-sheet-amoled):hover]:[color:#f2f2f0] [&:where(*,#tw-sheet-amoled).selected]:[background:#17171b] [&:where(*,#tw-sheet-amoled).selected]:[border-color:#26262d] [&:where(*,#tw-sheet-amoled).selected]:[color:#fff] [&:where(*,#tw-sheet-amoled)]:[-webkit-tap-highlight-color:transparent] [&:where(*,#tw-sheet-amoled)]:[transition:background_var(--dur-1),_color_var(--dur-1),_border-color_var(--dur-1)]' + (selected ? ' selected' : '')
                }
                title={session.title}
                selected={selected}
                current="true"
              >
                <Icon
                  name={workspace ? 'history' : 'learn'}
                  size={workspace ? 16 : 15}
                />
                <span>{session.title}</span>
              </NavButton>
            );
          })
        ) : (
          <p className="rail-empty [&:where(*,#tw-sheet-style)]:[font-size:12px] [&:where(*,#tw-sheet-style)]:[color:#868686] [&:where(*,#tw-sheet-style)]:[padding:2px_10px] [&:where(*,#tw-sheet-amoled)]:[border-radius:8px] [&:where(*,#tw-sheet-amoled)]:[color:#a2a2a8] [&:where(*,#tw-sheet-amoled)]:[font-size:12px]">
            {workspace ? 'No recent sessions' : 'No recent chats'}
          </p>
        )}
      </div>

      <div className="rail-bottom [&:where(*,#tw-sheet-style)]:[display:flex] [&:where(*,#tw-sheet-style)]:[min-width:0px] [&:where(*,#tw-sheet-style)]:[flex-direction:column] [&:where(*,#tw-sheet-style)]:[gap:2px] [&:where(*,#tw-sheet-style)]:[border-top:1px_solid_var(--line)] [&:where(*,#tw-sheet-style)]:[margin-top:8px] [&:where(*,#tw-sheet-style)]:[padding-top:9px] [.app.rail-compact_&:where(*,#tw-sheet-style)]:[margin-top:auto] [@media(min-width:741px)_and_(max-height:650px)]:[&:where(*,#tw-sheet-style)]:[margin-top:4px] [@media(min-width:741px)_and_(max-height:650px)]:[&:where(*,#tw-sheet-style)]:[padding-top:3px] [@media(max-height:480px)]:[&:where(*,#tw-sheet-style)]:[margin-top:5px] [&:where(*,#tw-sheet-style)]:[border-color:#ffffff1c] [&:where(*,#tw-sheet-style)]:[flex-shrink:0] [@media(max-height:710px)_and_(min-width:741px)]:[&:where(*,#tw-sheet-style)]:[margin-top:5px] [@media(max-height:710px)_and_(min-width:741px)]:[&:where(*,#tw-sheet-style)]:[padding-top:5px] [@media(max-height:600px)]:[&:where(*,#tw-sheet-style)]:[flex-shrink:0] [.app.nav-workspace_&:where(*,#tw-sheet-style)]:[padding-top:8px] [.app.nav-workspace.rail-compact_&:where(*,#tw-sheet-style)]:[margin-top:auto] [@media(max-width:740px)]:[.app.nav-workspace_&:where(*,#tw-sheet-style)]:[flex-shrink:0] [@media(max-width:740px)]:[.app.nav-workspace_&:where(*,#tw-sheet-style)]:[margin-top:auto] [&:where(*,#tw-sheet-amoled)]:[border-top:1px_solid_#17171b] [&:where(*,#tw-sheet-amoled)]:[padding-top:8px]">
        {!workspace && (
          <LegacyRailItem
            model={model}
            item={['history', 'History', 'history']}
          />
        )}
        <NavButton
          model={model}
          action="settings"
          className="rail-item [&:where(*,#tw-sheet-style)]:[position:relative] [&:where(*,#tw-sheet-style)]:[display:flex] [&:where(*,#tw-sheet-style)]:[min-height:39px] [&:where(*,#tw-sheet-style)]:[width:100%] [&:where(*,#tw-sheet-style)]:[min-width:0px] [&:where(*,#tw-sheet-style)]:[align-items:center] [&:where(*,#tw-sheet-style)]:[gap:10px] [&:where(*,#tw-sheet-style)]:[border-radius:7px] [&:where(*,#tw-sheet-style)]:[padding:8px_9px] [&:where(*,#tw-sheet-style)]:[color:#b5b5b5] [&:where(*,#tw-sheet-style)]:[text-align:left] [&:where(*,#tw-sheet-style)]:[font-size:13px] [&:where(*,#tw-sheet-style)_span]:[min-width:0px] [&:where(*,#tw-sheet-style)_span]:[flex:1] [&:where(*,#tw-sheet-style)_span]:[overflow:hidden] [&:where(*,#tw-sheet-style)_span]:[text-overflow:ellipsis] [&:where(*,#tw-sheet-style)_span]:[white-space:nowrap] [&:where(*,#tw-sheet-style)_svg]:[color:#b3b3b3] [&:where(*,#tw-sheet-style):hover]:[background:#ffffff06] [&:where(*,#tw-sheet-style):hover]:[color:#f0f0f0] [&:where(*,#tw-sheet-style).selected]:[background:#ffffff08] [&:where(*,#tw-sheet-style).selected]:[color:#f3f3f3] [&:where(*,#tw-sheet-style).selected]:[font-weight:600] [&:where(*,#tw-sheet-style).selected_svg]:[color:#f1f1ef] [&:where(*,#tw-sheet-style).selected:after]:[content:''] [&:where(*,#tw-sheet-style).selected:after]:[height:5px] [&:where(*,#tw-sheet-style).selected:after]:[width:5px] [&:where(*,#tw-sheet-style).selected:after]:[right:9px] [&:where(*,#tw-sheet-style).selected:after]:[top:50%] [&:where(*,#tw-sheet-style).selected:after]:[transform:translateY(-50%)] [&:where(*,#tw-sheet-style).selected:after]:[position:absolute] [&:where(*,#tw-sheet-style).selected:after]:[border-radius:50%] [&:where(*,#tw-sheet-style).selected:after]:[background:#f4f4f1] [&:where(*,#tw-sheet-style).selected_span]:[padding-right:0px] [&:where(*,#tw-sheet-style)_kbd]:[font:10px_var(--mono)] [&:where(*,#tw-sheet-style)_kbd]:[color:#858585] [&:where(*,#tw-sheet-style)_kbd]:[border:1px_solid_#ffffff16] [&:where(*,#tw-sheet-style)_kbd]:[border-radius:4px] [&:where(*,#tw-sheet-style)_kbd]:[padding:2px_4px] [@media(min-width:741px)_and_(max-height:650px)]:[&:where(*,#tw-sheet-style)]:[min-height:31px] [@media(min-width:741px)_and_(max-height:650px)]:[&:where(*,#tw-sheet-style)]:[padding-block:7px] [@media(max-width:740px)]:[&:where(*,#tw-sheet-style)]:[min-height:43px] [&:where(*,#tw-sheet-style)]:[letter-spacing:0] [&:where(*,#tw-sheet-style)]:[padding-inline:10px] [&:where(*,#tw-sheet-style)_svg]:[stroke-width:1.7] [&:where(*,#tw-sheet-style).selected:after]:[box-shadow:none] [&:where(*,#tw-sheet-style)_kbd]:[font-family:var(--mono)] [&:where(*,#tw-sheet-style)_kbd]:[font-size:10px] [&:where(*,#tw-sheet-style)_kbd]:[letter-spacing:-.02em] [&:where(*,#tw-sheet-style)]:[border:0]! [&:where(*,#tw-sheet-style)>svg]:[height:18px] [&:where(*,#tw-sheet-style)>svg]:[width:18px] [&:where(*,#tw-sheet-style)>svg]:[flex-shrink:0] [&:where(*,#tw-sheet-style)>svg]:[stroke-width:1.65] [&:where(*,#tw-sheet-style)>svg]:[color:#9d9d9d] [&:where(*,#tw-sheet-style):hover]:[border-color:#ffffff0e] [&:where(*,#tw-sheet-style).selected]:[border-color:#ffffff18] [&:where(*,#tw-sheet-style).selected::after]:[left:0] [&:where(*,#tw-sheet-style).selected::after]:[right:auto] [&:where(*,#tw-sheet-style).selected::after]:[height:17px] [&:where(*,#tw-sheet-style).selected::after]:[width:2px] [&:where(*,#tw-sheet-style).selected::after]:[border-radius:1px] [&:where(*,#tw-sheet-style).selected::after]:[background:#e5e5e5] [&:where(*,#tw-sheet-style).selected>svg]:[color:#f1f1f1] [&:where(*,#tw-sheet-style)_kbd]:[background:transparent] [@media(max-height:710px)_and_(min-width:741px)]:[&:where(*,#tw-sheet-style)]:[min-height:33px] [@media(max-height:710px)_and_(min-width:741px)]:[&:where(*,#tw-sheet-style)]:[padding-block:6px] [@media(max-width:365px)]:[&:where(*,#tw-sheet-style)]:[min-height:40px] [&:where(*,#tw-sheet-style).selected]:[border:0]! [&:where(*,#tw-sheet-amoled)]:[min-height:38px] [&:where(*,#tw-sheet-amoled)]:[gap:10px] [&:where(*,#tw-sheet-amoled)]:[border-radius:9px] [&:where(*,#tw-sheet-amoled)]:[padding:8px_10px] [&:where(*,#tw-sheet-amoled)]:[color:#adadb3] [&:where(*,#tw-sheet-amoled)]:[font-size:13px] [&:where(*,#tw-sheet-amoled):hover]:[background:#111114] [&:where(*,#tw-sheet-amoled):hover]:[color:#f2f2f0] [&:where(*,#tw-sheet-amoled).selected]:[background:#17171b] [&:where(*,#tw-sheet-amoled).selected]:[border-color:#26262d] [&:where(*,#tw-sheet-amoled).selected]:[color:#fff] [&:where(*,#tw-sheet-amoled)]:[-webkit-tap-highlight-color:transparent] [&:where(*,#tw-sheet-amoled)]:[transition:background_var(--dur-1),_color_var(--dur-1),_border-color_var(--dur-1)]"
          title="Settings"
          ariaLabel="Settings"
        >
          <Icon name="settings" size={19} />
          <span>Settings</span>
        </NavButton>
        <NavButton
          model={model}
          action="layout"
          className="rail-item nav-layout-action [&:where(*,#tw-sheet-style)]:[position:relative] [&:where(*,#tw-sheet-style)]:[display:flex] [&:where(*,#tw-sheet-style)]:[min-height:39px] [&:where(*,#tw-sheet-style)]:[width:100%] [&:where(*,#tw-sheet-style)]:[min-width:0px] [&:where(*,#tw-sheet-style)]:[align-items:center] [&:where(*,#tw-sheet-style)]:[gap:10px] [&:where(*,#tw-sheet-style)]:[border-radius:7px] [&:where(*,#tw-sheet-style)]:[padding:8px_9px] [&:where(*,#tw-sheet-style)]:[color:#b5b5b5] [&:where(*,#tw-sheet-style)]:[text-align:left] [&:where(*,#tw-sheet-style)]:[font-size:13px] [&:where(*,#tw-sheet-style)_span]:[min-width:0px] [&:where(*,#tw-sheet-style)_span]:[flex:1] [&:where(*,#tw-sheet-style)_span]:[overflow:hidden] [&:where(*,#tw-sheet-style)_span]:[text-overflow:ellipsis] [&:where(*,#tw-sheet-style)_span]:[white-space:nowrap] [&:where(*,#tw-sheet-style)_svg]:[color:#b3b3b3] [&:where(*,#tw-sheet-style):hover]:[background:#ffffff06] [&:where(*,#tw-sheet-style):hover]:[color:#f0f0f0] [&:where(*,#tw-sheet-style).selected]:[background:#ffffff08] [&:where(*,#tw-sheet-style).selected]:[color:#f3f3f3] [&:where(*,#tw-sheet-style).selected]:[font-weight:600] [&:where(*,#tw-sheet-style).selected_svg]:[color:#f1f1ef] [&:where(*,#tw-sheet-style).selected:after]:[content:''] [&:where(*,#tw-sheet-style).selected:after]:[height:5px] [&:where(*,#tw-sheet-style).selected:after]:[width:5px] [&:where(*,#tw-sheet-style).selected:after]:[right:9px] [&:where(*,#tw-sheet-style).selected:after]:[top:50%] [&:where(*,#tw-sheet-style).selected:after]:[transform:translateY(-50%)] [&:where(*,#tw-sheet-style).selected:after]:[position:absolute] [&:where(*,#tw-sheet-style).selected:after]:[border-radius:50%] [&:where(*,#tw-sheet-style).selected:after]:[background:#f4f4f1] [&:where(*,#tw-sheet-style).selected_span]:[padding-right:0px] [&:where(*,#tw-sheet-style)_kbd]:[font:10px_var(--mono)] [&:where(*,#tw-sheet-style)_kbd]:[color:#858585] [&:where(*,#tw-sheet-style)_kbd]:[border:1px_solid_#ffffff16] [&:where(*,#tw-sheet-style)_kbd]:[border-radius:4px] [&:where(*,#tw-sheet-style)_kbd]:[padding:2px_4px] [@media(min-width:741px)_and_(max-height:650px)]:[&:where(*,#tw-sheet-style)]:[min-height:31px] [@media(min-width:741px)_and_(max-height:650px)]:[&:where(*,#tw-sheet-style)]:[padding-block:7px] [@media(max-width:740px)]:[&:where(*,#tw-sheet-style)]:[min-height:43px] [&:where(*,#tw-sheet-style)]:[letter-spacing:0] [&:where(*,#tw-sheet-style)]:[padding-inline:10px] [&:where(*,#tw-sheet-style)_svg]:[stroke-width:1.7] [&:where(*,#tw-sheet-style).selected:after]:[box-shadow:none] [&:where(*,#tw-sheet-style)_kbd]:[font-family:var(--mono)] [&:where(*,#tw-sheet-style)_kbd]:[font-size:10px] [&:where(*,#tw-sheet-style)_kbd]:[letter-spacing:-.02em] [&:where(*,#tw-sheet-style)]:[border:0]! [&:where(*,#tw-sheet-style)>svg]:[height:18px] [&:where(*,#tw-sheet-style)>svg]:[width:18px] [&:where(*,#tw-sheet-style)>svg]:[flex-shrink:0] [&:where(*,#tw-sheet-style)>svg]:[stroke-width:1.65] [&:where(*,#tw-sheet-style)>svg]:[color:#9d9d9d] [&:where(*,#tw-sheet-style):hover]:[border-color:#ffffff0e] [&:where(*,#tw-sheet-style).selected]:[border-color:#ffffff18] [&:where(*,#tw-sheet-style).selected::after]:[left:0] [&:where(*,#tw-sheet-style).selected::after]:[right:auto] [&:where(*,#tw-sheet-style).selected::after]:[height:17px] [&:where(*,#tw-sheet-style).selected::after]:[width:2px] [&:where(*,#tw-sheet-style).selected::after]:[border-radius:1px] [&:where(*,#tw-sheet-style).selected::after]:[background:#e5e5e5] [&:where(*,#tw-sheet-style).selected>svg]:[color:#f1f1f1] [&:where(*,#tw-sheet-style)_kbd]:[background:transparent] [@media(max-height:710px)_and_(min-width:741px)]:[&:where(*,#tw-sheet-style)]:[min-height:33px] [@media(max-height:710px)_and_(min-width:741px)]:[&:where(*,#tw-sheet-style)]:[padding-block:6px] [@media(max-width:365px)]:[&:where(*,#tw-sheet-style)]:[min-height:40px] [&:where(*,#tw-sheet-style).selected]:[border:0]! [&:where(*,#tw-sheet-amoled)]:[min-height:38px] [&:where(*,#tw-sheet-amoled)]:[gap:10px] [&:where(*,#tw-sheet-amoled)]:[border-radius:9px] [&:where(*,#tw-sheet-amoled)]:[padding:8px_10px] [&:where(*,#tw-sheet-amoled)]:[color:#adadb3] [&:where(*,#tw-sheet-amoled)]:[font-size:13px] [&:where(*,#tw-sheet-amoled):hover]:[background:#111114] [&:where(*,#tw-sheet-amoled):hover]:[color:#f2f2f0] [&:where(*,#tw-sheet-amoled).selected]:[background:#17171b] [&:where(*,#tw-sheet-amoled).selected]:[border-color:#26262d] [&:where(*,#tw-sheet-amoled).selected]:[color:#fff] [&:where(*,#tw-sheet-amoled)]:[-webkit-tap-highlight-color:transparent] [&:where(*,#tw-sheet-amoled)]:[transition:background_var(--dur-1),_color_var(--dur-1),_border-color_var(--dur-1)] [&:where(*,#tw-sheet-style)_small]:[font-size:10px] [&:where(*,#tw-sheet-style)_small]:[color:#a0a0a0] [&:where(*,#tw-sheet-style)_small]:[white-space:nowrap] [.app.rail-compact_&:where(*,#tw-sheet-style)_small]:[display:none] [@media(max-width:740px)]:[.app.rail-compact_&:where(*,#tw-sheet-style)_small]:[display:block] [&:where(*,#tw-sheet-style)_small]:[font-family:var(--mono)] [&:where(*,#tw-sheet-style)_small]:[letter-spacing:-.02em] [&:where(*,#tw-sheet-style)_small]:[font-weight:400]"
          title="Navigation layout"
        >
          <Icon name="panel" size={19} />
          <span>Layout</span>
          <small>{model.layoutName}</small>
        </NavButton>
      </div>
    </>
  );
}

export function WorkspaceBar({ model }: ModelProps) {
  const workspace = model.layout === 'workspace';

  return (
    <>
      <div className="bar-left [&:where(*,#tw-sheet-style)]:[display:flex] [&:where(*,#tw-sheet-style)]:[min-width:0px] [&:where(*,#tw-sheet-style)]:[align-items:center] [&:where(*,#tw-sheet-style)]:[gap:9px] [@media(max-width:740px)]:[&:where(*,#tw-sheet-style)]:[gap:5px] [.app.nav-workspace_&:where(*,#tw-sheet-style)]:[flex:1] [.app.nav-workspace_&:where(*,#tw-sheet-style)]:[overflow:hidden] [@media(max-width:740px)]:[.app.nav-workspace_&:where(*,#tw-sheet-style)]:[gap:4px]">
        <NavButton
          model={model}
          className={
            workspace
              ? 'icon-button workspace-toggle mobile-menu [&:where(*,#tw-sheet-style):hover]:[background:#23232a] [&:where(*,#tw-sheet-style):hover]:[color:#fff] [&:where(*,#tw-sheet-style)]:[display:grid] [&:where(*,#tw-sheet-style)]:[height:38px] [&:where(*,#tw-sheet-style)]:[width:38px] [&:where(*,#tw-sheet-style)]:[place-items:center] [&:where(*,#tw-sheet-style)]:[color:#e9e9ec] [&:where(*,#tw-sheet-style)]:[flex-shrink:0] [&:where(*,#tw-sheet-style)]:[border-radius:8px] [&:where(*,#tw-sheet-style)_svg]:[height:20px] [&:where(*,#tw-sheet-style)_svg]:[width:20px] [@media(max-width:780px)]:[.app-actions_&:where(*,#tw-sheet-style)]:[width:34px] [@media(max-width:600px)]:[.app-actions_&:where(*,#tw-sheet-style)]:[height:40px] [@media(max-width:600px)]:[.app-actions_&:where(*,#tw-sheet-style)]:[width:40px] [@media(max-width:600px)]:[.session-bar_&:where(*,#tw-sheet-style)]:[width:37px] [@media(pointer:coarse)]:[&:where(*,#tw-sheet-style)]:[min-height:40px] [@media(pointer:coarse)]:[&:where(*,#tw-sheet-style)]:[min-width:40px] [&:where(*,#tw-sheet-style)]:[background:#17171c] [&:where(*,#tw-sheet-style)]:[border:0]! [&:where(*,#tw-sheet-style)]:[box-shadow:none] [&:where(*,#tw-sheet-style)]:[backdrop-filter:none] [&:where(*,#tw-sheet-style)]:[-webkit-backdrop-filter:none] [&:where(*,#tw-sheet-style):hover]:[border-color:#ffffff4a] [.perf-lite_&:where(*,#tw-sheet-style)]:[backdrop-filter:none]! [.perf-lite_&:where(*,#tw-sheet-style)]:[-webkit-backdrop-filter:none]! [.perf-lite_&:where(*,#tw-sheet-style)]:[background:#111114]! [.perf-lite_&:where(*,#tw-sheet-style)]:[box-shadow:none]! [&:where(*,#tw-sheet-amoled)]:[display:inline-grid] [&:where(*,#tw-sheet-amoled)]:[height:36px] [&:where(*,#tw-sheet-amoled)]:[width:36px] [&:where(*,#tw-sheet-amoled)]:[min-width:36px] [&:where(*,#tw-sheet-amoled)]:[place-items:center] [&:where(*,#tw-sheet-amoled)]:[border-radius:12px] [&:where(*,#tw-sheet-amoled)]:[color:var(--am-button-text)]! [&:where(*,#tw-sheet-amoled)]:[background:var(--am-button-fill)]! [&:where(*,#tw-sheet-amoled)]:[border:1px_solid_var(--am-button-border)]! [&:where(*,#tw-sheet-amoled)]:[cursor:pointer] [&:where(*,#tw-sheet-amoled)]:[transition:background_var(--dur-1),_border-color_var(--dur-1),_color_var(--dur-1),_transform_var(--dur-1)_var(--ease-out)] [&:where(*,#tw-sheet-amoled):hover]:[background:#111114] [&:where(*,#tw-sheet-amoled):hover]:[color:#fff] [&:where(*,#tw-sheet-amoled)]:[-webkit-tap-highlight-color:transparent] [&:where(*,#tw-sheet-amoled)]:[position:relative] [&:where(*,#tw-sheet-amoled)]:[overflow:hidden] [&:where(*,#tw-sheet-amoled):active]:[transform:scale(.975)] [&:where(*,#tw-sheet-amoled):hover]:[border-color:#202026] [&:where(*,#tw-sheet-amoled):focus-visible]:[outline:2px_solid_var(--am-focus)] [&:where(*,#tw-sheet-amoled):focus-visible]:[outline-offset:2px] [&:where(*,#tw-sheet-amoled)]:[background-image:none]! [&:where(*,#tw-sheet-amoled)]:[box-shadow:0_1px_2px_#0000000d,_inset_0_-1px_#ffffff0f]! [&:where(*,#tw-sheet-amoled)]:[text-shadow:none]! [&:where(*,#tw-sheet-amoled):hover:not(:disabled)]:[background:var(--am-button-hover)]! [&:where(*,#tw-sheet-amoled):hover:not(:disabled)]:[border-color:var(--am-button-border-hover)]! [&:where(*,#tw-sheet-amoled):hover:not(:disabled)]:[color:#fff]! [&:where(*,#tw-sheet-amoled):disabled]:[opacity:.64]'
              : 'icon-button mobile-menu [&:where(*,#tw-sheet-style):hover]:[background:#23232a] [&:where(*,#tw-sheet-style):hover]:[color:#fff] [&:where(*,#tw-sheet-style)]:[display:grid] [&:where(*,#tw-sheet-style)]:[height:38px] [&:where(*,#tw-sheet-style)]:[width:38px] [&:where(*,#tw-sheet-style)]:[place-items:center] [&:where(*,#tw-sheet-style)]:[color:#e9e9ec] [&:where(*,#tw-sheet-style)]:[flex-shrink:0] [&:where(*,#tw-sheet-style)]:[border-radius:8px] [&:where(*,#tw-sheet-style)_svg]:[height:20px] [&:where(*,#tw-sheet-style)_svg]:[width:20px] [@media(max-width:780px)]:[.app-actions_&:where(*,#tw-sheet-style)]:[width:34px] [@media(max-width:600px)]:[.app-actions_&:where(*,#tw-sheet-style)]:[height:40px] [@media(max-width:600px)]:[.app-actions_&:where(*,#tw-sheet-style)]:[width:40px] [@media(max-width:600px)]:[.session-bar_&:where(*,#tw-sheet-style)]:[width:37px] [@media(pointer:coarse)]:[&:where(*,#tw-sheet-style)]:[min-height:40px] [@media(pointer:coarse)]:[&:where(*,#tw-sheet-style)]:[min-width:40px] [&:where(*,#tw-sheet-style)]:[background:#17171c] [&:where(*,#tw-sheet-style)]:[border:0]! [&:where(*,#tw-sheet-style)]:[box-shadow:none] [&:where(*,#tw-sheet-style)]:[backdrop-filter:none] [&:where(*,#tw-sheet-style)]:[-webkit-backdrop-filter:none] [&:where(*,#tw-sheet-style):hover]:[border-color:#ffffff4a] [.perf-lite_&:where(*,#tw-sheet-style)]:[backdrop-filter:none]! [.perf-lite_&:where(*,#tw-sheet-style)]:[-webkit-backdrop-filter:none]! [.perf-lite_&:where(*,#tw-sheet-style)]:[background:#111114]! [.perf-lite_&:where(*,#tw-sheet-style)]:[box-shadow:none]! [&:where(*,#tw-sheet-amoled)]:[display:inline-grid] [&:where(*,#tw-sheet-amoled)]:[height:36px] [&:where(*,#tw-sheet-amoled)]:[width:36px] [&:where(*,#tw-sheet-amoled)]:[min-width:36px] [&:where(*,#tw-sheet-amoled)]:[place-items:center] [&:where(*,#tw-sheet-amoled)]:[border-radius:12px] [&:where(*,#tw-sheet-amoled)]:[color:var(--am-button-text)]! [&:where(*,#tw-sheet-amoled)]:[background:var(--am-button-fill)]! [&:where(*,#tw-sheet-amoled)]:[border:1px_solid_var(--am-button-border)]! [&:where(*,#tw-sheet-amoled)]:[cursor:pointer] [&:where(*,#tw-sheet-amoled)]:[transition:background_var(--dur-1),_border-color_var(--dur-1),_color_var(--dur-1),_transform_var(--dur-1)_var(--ease-out)] [&:where(*,#tw-sheet-amoled):hover]:[background:#111114] [&:where(*,#tw-sheet-amoled):hover]:[color:#fff] [&:where(*,#tw-sheet-amoled)]:[-webkit-tap-highlight-color:transparent] [&:where(*,#tw-sheet-amoled)]:[position:relative] [&:where(*,#tw-sheet-amoled)]:[overflow:hidden] [&:where(*,#tw-sheet-amoled):active]:[transform:scale(.975)] [&:where(*,#tw-sheet-amoled):hover]:[border-color:#202026] [&:where(*,#tw-sheet-amoled):focus-visible]:[outline:2px_solid_var(--am-focus)] [&:where(*,#tw-sheet-amoled):focus-visible]:[outline-offset:2px] [&:where(*,#tw-sheet-amoled)]:[background-image:none]! [&:where(*,#tw-sheet-amoled)]:[box-shadow:0_1px_2px_#0000000d,_inset_0_-1px_#ffffff0f]! [&:where(*,#tw-sheet-amoled)]:[text-shadow:none]! [&:where(*,#tw-sheet-amoled):hover:not(:disabled)]:[background:var(--am-button-hover)]! [&:where(*,#tw-sheet-amoled):hover:not(:disabled)]:[border-color:var(--am-button-border-hover)]! [&:where(*,#tw-sheet-amoled):hover:not(:disabled)]:[color:#fff]! [&:where(*,#tw-sheet-amoled):disabled]:[opacity:.64]'
          }
          action="sidebar-toggle"
          title={workspace ? 'Toggle navigation' : 'Menu'}
          ariaLabel={workspace ? 'Toggle navigation' : 'Open navigation'}
        >
          <Icon name="panel" size={workspace ? 20 : 21} />
        </NavButton>

        {!workspace && (
          <NavButton
            model={model}
            className="icon-button desktop-expand [&:where(*,#tw-sheet-style):hover]:[background:#23232a] [&:where(*,#tw-sheet-style):hover]:[color:#fff] [&:where(*,#tw-sheet-style)]:[display:grid] [&:where(*,#tw-sheet-style)]:[height:38px] [&:where(*,#tw-sheet-style)]:[width:38px] [&:where(*,#tw-sheet-style)]:[place-items:center] [&:where(*,#tw-sheet-style)]:[color:#e9e9ec] [&:where(*,#tw-sheet-style)]:[flex-shrink:0] [&:where(*,#tw-sheet-style)]:[border-radius:8px] [&:where(*,#tw-sheet-style)_svg]:[height:20px] [&:where(*,#tw-sheet-style)_svg]:[width:20px] [@media(max-width:780px)]:[.app-actions_&:where(*,#tw-sheet-style)]:[width:34px] [@media(max-width:600px)]:[.app-actions_&:where(*,#tw-sheet-style)]:[height:40px] [@media(max-width:600px)]:[.app-actions_&:where(*,#tw-sheet-style)]:[width:40px] [@media(max-width:600px)]:[.session-bar_&:where(*,#tw-sheet-style)]:[width:37px] [@media(pointer:coarse)]:[&:where(*,#tw-sheet-style)]:[min-height:40px] [@media(pointer:coarse)]:[&:where(*,#tw-sheet-style)]:[min-width:40px] [&:where(*,#tw-sheet-style)]:[background:#17171c] [&:where(*,#tw-sheet-style)]:[border:0]! [&:where(*,#tw-sheet-style)]:[box-shadow:none] [&:where(*,#tw-sheet-style)]:[backdrop-filter:none] [&:where(*,#tw-sheet-style)]:[-webkit-backdrop-filter:none] [&:where(*,#tw-sheet-style):hover]:[border-color:#ffffff4a] [.perf-lite_&:where(*,#tw-sheet-style)]:[backdrop-filter:none]! [.perf-lite_&:where(*,#tw-sheet-style)]:[-webkit-backdrop-filter:none]! [.perf-lite_&:where(*,#tw-sheet-style)]:[background:#111114]! [.perf-lite_&:where(*,#tw-sheet-style)]:[box-shadow:none]! [&:where(*,#tw-sheet-amoled)]:[display:inline-grid] [&:where(*,#tw-sheet-amoled)]:[height:36px] [&:where(*,#tw-sheet-amoled)]:[width:36px] [&:where(*,#tw-sheet-amoled)]:[min-width:36px] [&:where(*,#tw-sheet-amoled)]:[place-items:center] [&:where(*,#tw-sheet-amoled)]:[border-radius:12px] [&:where(*,#tw-sheet-amoled)]:[color:var(--am-button-text)]! [&:where(*,#tw-sheet-amoled)]:[background:var(--am-button-fill)]! [&:where(*,#tw-sheet-amoled)]:[border:1px_solid_var(--am-button-border)]! [&:where(*,#tw-sheet-amoled)]:[cursor:pointer] [&:where(*,#tw-sheet-amoled)]:[transition:background_var(--dur-1),_border-color_var(--dur-1),_color_var(--dur-1),_transform_var(--dur-1)_var(--ease-out)] [&:where(*,#tw-sheet-amoled):hover]:[background:#111114] [&:where(*,#tw-sheet-amoled):hover]:[color:#fff] [&:where(*,#tw-sheet-amoled)]:[-webkit-tap-highlight-color:transparent] [&:where(*,#tw-sheet-amoled)]:[position:relative] [&:where(*,#tw-sheet-amoled)]:[overflow:hidden] [&:where(*,#tw-sheet-amoled):active]:[transform:scale(.975)] [&:where(*,#tw-sheet-amoled):hover]:[border-color:#202026] [&:where(*,#tw-sheet-amoled):focus-visible]:[outline:2px_solid_var(--am-focus)] [&:where(*,#tw-sheet-amoled):focus-visible]:[outline-offset:2px] [&:where(*,#tw-sheet-amoled)]:[background-image:none]! [&:where(*,#tw-sheet-amoled)]:[box-shadow:0_1px_2px_#0000000d,_inset_0_-1px_#ffffff0f]! [&:where(*,#tw-sheet-amoled)]:[text-shadow:none]! [&:where(*,#tw-sheet-amoled):hover:not(:disabled)]:[background:var(--am-button-hover)]! [&:where(*,#tw-sheet-amoled):hover:not(:disabled)]:[border-color:var(--am-button-border-hover)]! [&:where(*,#tw-sheet-amoled):hover:not(:disabled)]:[color:#fff]! [&:where(*,#tw-sheet-amoled):disabled]:[opacity:.64] [&:where(*,#tw-sheet-style)]:[display:none] [.app.rail-compact_&:where(*,#tw-sheet-style)]:[display:grid] [@media(max-width:740px)]:[&:where(*,#tw-sheet-style)]:[display:none]! [.app.nav-dock_&:where(*,#tw-sheet-style)]:[display:none]! [.app.nav-islands_&:where(*,#tw-sheet-style)]:[display:none]!"
            action="sidebar-toggle"
            title="Expand navigation"
            ariaLabel="Expand navigation"
          >
            <Icon name="panel" />
          </NavButton>
        )}

        <span className="bar-title [&:where(*,#tw-sheet-style)]:[font-size:13px] [&:where(*,#tw-sheet-style)]:[font-weight:600] [&:where(*,#tw-sheet-style)]:[letter-spacing:-.02em] [&:where(*,#tw-sheet-style)]:[color:#c5c5c5] [&:where(*,#tw-sheet-style)]:[overflow:hidden] [&:where(*,#tw-sheet-style)]:[text-overflow:ellipsis] [&:where(*,#tw-sheet-style)]:[white-space:nowrap] [@media(max-width:740px)]:[&:where(*,#tw-sheet-style)]:[font-size:14px] [.app.nav-workspace_.workspace-bar_&:where(*,#tw-sheet-style)]:[font-size:14px] [.app.nav-workspace_.workspace-bar_&:where(*,#tw-sheet-style)]:[color:#efefef] [@media(max-width:740px)]:[.app.nav-workspace_.workspace-bar_&:where(*,#tw-sheet-style)]:[font-size:14px] [.app.nav-workspace_&:where(*,#tw-sheet-style)]:[min-width:0px] [@media(max-width:740px)]:[.app.nav-workspace_.workspace-bar_&:where(*,#tw-sheet-style)]:[font-weight:650] [@media(max-width:740px)]:[.app.nav-workspace_.workspace-bar_&:where(*,#tw-sheet-style)]:[letter-spacing:-.015em] [@media(max-width:740px)]:[.app.nav-workspace_.workspace-bar_&:where(*,#tw-sheet-style)]:[color:#eeeeef] [&:where(*,#tw-sheet-amoled)]:[font-size:13px] [&:where(*,#tw-sheet-amoled)]:[font-weight:700] [&:where(*,#tw-sheet-amoled)]:[letter-spacing:-.01em] [&:where(*,#tw-sheet-amoled)]:[color:#ededeb]">{model.title}</span>
      </div>

      <div className="bar-right [&:where(*,#tw-sheet-style)]:[display:flex] [&:where(*,#tw-sheet-style)]:[min-width:0px] [&:where(*,#tw-sheet-style)]:[align-items:center] [&:where(*,#tw-sheet-style)]:[gap:7px] [&:where(*,#tw-sheet-style)]:[flex-shrink:0] [@media(max-width:740px)]:[&:where(*,#tw-sheet-style)]:[gap:4px] [@media(max-width:365px)]:[&:where(*,#tw-sheet-style)]:[gap:3px] [.app.nav-workspace_&:where(*,#tw-sheet-style)]:[gap:7px] [@media(max-width:740px)]:[.app.nav-workspace_&:where(*,#tw-sheet-style)]:[gap:2px] [.app.nav-workspace_&:where(*,#tw-sheet-style)]:[flex-shrink:0] [@media(max-width:740px)]:[.app.nav-workspace_&:where(*,#tw-sheet-style)_.bar-source_span]:[display:none] [@media(max-width:740px)]:[.app.nav-workspace_&:where(*,#tw-sheet-style)_.bar-source_small]:[display:none] [&:where(*,#tw-sheet-amoled)]:[display:flex] [&:where(*,#tw-sheet-amoled)]:[align-items:center] [&:where(*,#tw-sheet-amoled)]:[gap:4px]">
        <NavButton
          model={model}
          className={'notebook-bar-pill' + (model.route === 'notebooks' ? ' active' : '')}
          route="notebooks"
          title={model.activeNotebookTitle ? 'Active notebook: ' + model.activeNotebookTitle : 'Notebooks'}
          ariaLabel={model.activeNotebookTitle ? 'Notebooks, active: ' + model.activeNotebookTitle : 'Notebooks'}
        >
          <Icon name="book" size={15} />
          <span>{model.activeNotebookTitle || 'Notebooks'}</span>
        </NavButton>

        <NavButton
          model={model}
          className="layout-trigger [&:where(*,#tw-sheet-style)]:[display:flex] [&:where(*,#tw-sheet-style)]:[min-height:35px] [&:where(*,#tw-sheet-style)]:[align-items:center] [&:where(*,#tw-sheet-style)]:[gap:7px] [&:where(*,#tw-sheet-style)]:[padding:8px_10px] [&:where(*,#tw-sheet-style)]:[border:0]! [&:where(*,#tw-sheet-style)]:[border-radius:7px] [&:where(*,#tw-sheet-style)]:[color:#e9e9ec] [&:where(*,#tw-sheet-style)]:[background:#17171c] [&:where(*,#tw-sheet-style)]:[font-size:12px] [&:where(*,#tw-sheet-style)]:[white-space:nowrap] [&:where(*,#tw-sheet-style):hover]:[background:#23232a] [&:where(*,#tw-sheet-style):hover]:[color:#fff] [&:where(*,#tw-sheet-style)>svg:last-child]:[color:#878787] [@media(max-width:740px)]:[&:where(*,#tw-sheet-style)]:[min-height:38px] [@media(max-width:740px)]:[&:where(*,#tw-sheet-style)]:[gap:4px] [@media(max-width:740px)]:[&:where(*,#tw-sheet-style)]:[padding:6px_7px] [@media(max-width:740px)]:[&:where(*,#tw-sheet-style)]:[font-size:11px] [@media(max-width:740px)]:[&:where(*,#tw-sheet-style)_svg:first-child]:[height:16px] [@media(max-width:740px)]:[&:where(*,#tw-sheet-style)_svg:first-child]:[width:16px] [@media(max-width:365px)]:[&:where(*,#tw-sheet-style)]:[gap:4px] [@media(max-width:365px)]:[&:where(*,#tw-sheet-style)]:[padding-inline:6px] [@media(max-width:365px)]:[&:where(*,#tw-sheet-style)_svg:first-child]:[display:none] [&:where(*,#tw-sheet-style)]:[border-color:#ffffff21] [&:where(*,#tw-sheet-style):hover]:[border-color:#ffffff40] [@media(max-width:740px)]:[.app.nav-workspace_&:where(*,#tw-sheet-style)]:[font-size:10px] [@media(max-width:740px)]:[.app.nav-workspace_&:where(*,#tw-sheet-style)]:[padding-inline:6px] [@media(max-width:740px)]:[.app.nav-workspace_&:where(*,#tw-sheet-style)]:[gap:4px] [@media(max-width:740px)]:[.app.nav-workspace_&:where(*,#tw-sheet-style)_svg:first-child]:[display:none] [@media(max-width:740px)]:[.app.nav-workspace_&:where(*,#tw-sheet-style)]:[display:none] [@media(max-width:1050px)]:[.app.nav-workspace_&:where(*,#tw-sheet-style)]:[display:none] [&:where(*,#tw-sheet-amoled)]:[display:inline-flex] [&:where(*,#tw-sheet-amoled)]:[min-height:34px] [&:where(*,#tw-sheet-amoled)]:[align-items:center] [&:where(*,#tw-sheet-amoled)]:[gap:7px] [&:where(*,#tw-sheet-amoled)]:[border-radius:10px] [&:where(*,#tw-sheet-amoled)]:[padding:6px_10px] [&:where(*,#tw-sheet-amoled)]:[background:#101013] [&:where(*,#tw-sheet-amoled)]:[border:1px_solid_#1d1d22] [&:where(*,#tw-sheet-amoled)]:[color:#c6c6cb] [&:where(*,#tw-sheet-amoled)]:[font-size:12px] [&:where(*,#tw-sheet-amoled):hover]:[background:#17171b] [&:where(*,#tw-sheet-amoled):hover]:[border-color:#2d2d34] [&:where(*,#tw-sheet-amoled):hover]:[color:#fff] [&:where(*,#tw-sheet-amoled)]:[-webkit-tap-highlight-color:transparent]"
          action="layout"
          title="Change navigation layout"
          ariaLabel={'Navigation layout: ' + model.layoutName}
        >
          <Icon name="panel" size={workspace ? 16 : 17} />
          <span>{model.layoutName}</span>
          <Icon name="down" size={13} />
        </NavButton>

        {model.route === 'learn' && (!workspace || !model.onHome) && (
          <NavButton
            model={model}
            className={
              'bar-source' + (model.contextOpen ? ' active' : '')
            }
            action="context-toggle"
            ariaLabel="Show session sources"
            expanded={model.contextOpen}
          >
            <Icon name="library" size={19} />
            <span>Sources</span>
            <small>{model.sources}</small>
          </NavButton>
        )}

        {workspace ? (
          <>
            <NavButton
              model={model}
              className="workspace-search [&:where(*,#tw-sheet-style)]:[display:flex] [&:where(*,#tw-sheet-style)]:[min-height:35px] [&:where(*,#tw-sheet-style)]:[align-items:center] [&:where(*,#tw-sheet-style)]:[gap:8px] [&:where(*,#tw-sheet-style)]:[border:0]! [&:where(*,#tw-sheet-style)]:[border-radius:7px] [&:where(*,#tw-sheet-style)]:[padding:7px_9px] [&:where(*,#tw-sheet-style)]:[background:transparent] [&:where(*,#tw-sheet-style)]:[color:#c9c9c9] [&:where(*,#tw-sheet-style)]:[font-size:12px] [&:where(*,#tw-sheet-style)]:[white-space:nowrap] [&:where(*,#tw-sheet-style):hover]:[background:#ffffff06] [&:where(*,#tw-sheet-style):hover]:[border-color:#ffffff4a] [&:where(*,#tw-sheet-style):hover]:[color:#fff] [&:where(*,#tw-sheet-style)_kbd]:[font:10px_var(--font)] [&:where(*,#tw-sheet-style)_kbd]:[padding:3px_5px] [&:where(*,#tw-sheet-style)_kbd]:[border:1px_solid_#ffffff19] [&:where(*,#tw-sheet-style)_kbd]:[border-radius:4px] [&:where(*,#tw-sheet-style)_kbd]:[color:#8c8c8c] [&:where(*,#tw-sheet-style)_kbd]:[white-space:nowrap] [&:where(*,#tw-sheet-style)>svg]:[color:#bbb] [&:where(*,#tw-sheet-style)>svg]:[flex-shrink:0] [@media(max-width:740px)]:[.app.nav-workspace_&:where(*,#tw-sheet-style)]:[min-height:42px] [@media(max-width:740px)]:[.app.nav-workspace_&:where(*,#tw-sheet-style)]:[padding:0px] [@media(max-width:740px)]:[&:where(*,#tw-sheet-style)_span]:[display:none] [@media(max-width:740px)]:[&:where(*,#tw-sheet-style)_kbd]:[display:none] [@media(max-width:740px)]:[.app.nav-workspace_&:where(*,#tw-sheet-style)]:[min-width:42px] [@media(max-width:740px)]:[.app.nav-workspace_&:where(*,#tw-sheet-style)]:[justify-content:center] [@media(max-width:1050px)]:[.app.nav-workspace_&:where(*,#tw-sheet-style)]:[min-width:40px] [@media(max-width:1050px)]:[.app.nav-workspace_&:where(*,#tw-sheet-style)]:[justify-content:center] [@media(max-width:1050px)]:[.app.nav-workspace_&:where(*,#tw-sheet-style)_span]:[display:none] [@media(max-width:1050px)]:[.app.nav-workspace_&:where(*,#tw-sheet-style)_kbd]:[display:none] [@media(max-width:740px)]:[.app.nav-workspace_&:where(*,#tw-sheet-style)]:[height:42px] [@media(max-width:740px)]:[.app.nav-workspace_&:where(*,#tw-sheet-style)]:[width:42px] [@media(max-width:740px)]:[.app.nav-workspace_&:where(*,#tw-sheet-style)]:[border:0] [@media(max-width:740px)]:[.app.nav-workspace_&:where(*,#tw-sheet-style)]:[border-radius:10px] [@media(max-width:740px)]:[.app.nav-workspace_&:where(*,#tw-sheet-style)]:[background:transparent] [@media(max-width:740px)]:[.app.nav-workspace_&:where(*,#tw-sheet-style)]:[color:#d9dbe1] [@media(max-width:740px)]:[.app.nav-workspace_&:where(*,#tw-sheet-style)]:[display:grid] [@media(max-width:740px)]:[.app.nav-workspace_&:where(*,#tw-sheet-style)]:[place-items:center] [@media(max-width:740px)]:[.app.nav-workspace_&:where(*,#tw-sheet-style):hover]:[background:#ffffff08] [&:where(*,#tw-sheet-amoled)]:[display:inline-flex] [&:where(*,#tw-sheet-amoled)]:[min-height:34px] [&:where(*,#tw-sheet-amoled)]:[align-items:center] [&:where(*,#tw-sheet-amoled)]:[gap:8px] [&:where(*,#tw-sheet-amoled)]:[border-radius:10px] [&:where(*,#tw-sheet-amoled)]:[padding:6px_10px] [&:where(*,#tw-sheet-amoled)]:[background:transparent] [&:where(*,#tw-sheet-amoled)]:[border:0] [&:where(*,#tw-sheet-amoled)]:[color:#a3a3a9] [&:where(*,#tw-sheet-amoled)]:[font-size:12px] [&:where(*,#tw-sheet-amoled):hover]:[background:#131317] [&:where(*,#tw-sheet-amoled):hover]:[color:#fff] [&:where(*,#tw-sheet-amoled)_kbd]:[display:inline-flex] [&:where(*,#tw-sheet-amoled)_kbd]:[min-height:20px] [&:where(*,#tw-sheet-amoled)_kbd]:[align-items:center] [&:where(*,#tw-sheet-amoled)_kbd]:[justify-content:center] [&:where(*,#tw-sheet-amoled)_kbd]:[border-radius:6px] [&:where(*,#tw-sheet-amoled)_kbd]:[padding:2px_6px] [&:where(*,#tw-sheet-amoled)_kbd]:[border:1px_solid_#2b2b31] [&:where(*,#tw-sheet-amoled)_kbd]:[background:#121215] [&:where(*,#tw-sheet-amoled)_kbd]:[color:#9d9da3] [&:where(*,#tw-sheet-amoled)_kbd]:[font:600_10px_ui-monospace,_SFMono-Regular,_Menlo,_monospace] [&:where(*,#tw-sheet-amoled)_kbd]:[box-shadow:0_1px_0_#2b2b31] [&:where(*,#tw-sheet-amoled)]:[-webkit-tap-highlight-color:transparent] [&:where(*,#tw-sheet-amoled)]:[position:relative] [&:where(*,#tw-sheet-amoled)]:[overflow:hidden]"
              action="search"
              title="Search anything (Ctrl K)"
              ariaLabel="Search anything"
            >
              <Icon name="search" size={18} />
              <span>Search anything</span>
              <kbd>Ctrl K</kbd>
            </NavButton>

            {!model.onHome && (
              <NavButton
                model={model}
                className="icon-button workspace-new-top [&:where(*,#tw-sheet-style):hover]:[background:#23232a] [&:where(*,#tw-sheet-style):hover]:[color:#fff] [&:where(*,#tw-sheet-style)]:[display:grid] [&:where(*,#tw-sheet-style)]:[height:38px] [&:where(*,#tw-sheet-style)]:[width:38px] [&:where(*,#tw-sheet-style)]:[place-items:center] [&:where(*,#tw-sheet-style)]:[color:#e9e9ec] [&:where(*,#tw-sheet-style)]:[flex-shrink:0] [&:where(*,#tw-sheet-style)]:[border-radius:8px] [&:where(*,#tw-sheet-style)_svg]:[height:20px] [&:where(*,#tw-sheet-style)_svg]:[width:20px] [@media(max-width:780px)]:[.app-actions_&:where(*,#tw-sheet-style)]:[width:34px] [@media(max-width:600px)]:[.app-actions_&:where(*,#tw-sheet-style)]:[height:40px] [@media(max-width:600px)]:[.app-actions_&:where(*,#tw-sheet-style)]:[width:40px] [@media(max-width:600px)]:[.session-bar_&:where(*,#tw-sheet-style)]:[width:37px] [@media(pointer:coarse)]:[&:where(*,#tw-sheet-style)]:[min-height:40px] [@media(pointer:coarse)]:[&:where(*,#tw-sheet-style)]:[min-width:40px] [&:where(*,#tw-sheet-style)]:[background:#17171c] [&:where(*,#tw-sheet-style)]:[border:0]! [&:where(*,#tw-sheet-style)]:[box-shadow:none] [&:where(*,#tw-sheet-style)]:[backdrop-filter:none] [&:where(*,#tw-sheet-style)]:[-webkit-backdrop-filter:none] [&:where(*,#tw-sheet-style):hover]:[border-color:#ffffff4a] [.perf-lite_&:where(*,#tw-sheet-style)]:[backdrop-filter:none]! [.perf-lite_&:where(*,#tw-sheet-style)]:[-webkit-backdrop-filter:none]! [.perf-lite_&:where(*,#tw-sheet-style)]:[background:#111114]! [.perf-lite_&:where(*,#tw-sheet-style)]:[box-shadow:none]! [&:where(*,#tw-sheet-amoled)]:[display:inline-grid] [&:where(*,#tw-sheet-amoled)]:[height:36px] [&:where(*,#tw-sheet-amoled)]:[width:36px] [&:where(*,#tw-sheet-amoled)]:[min-width:36px] [&:where(*,#tw-sheet-amoled)]:[place-items:center] [&:where(*,#tw-sheet-amoled)]:[border-radius:12px] [&:where(*,#tw-sheet-amoled)]:[color:var(--am-button-text)]! [&:where(*,#tw-sheet-amoled)]:[background:var(--am-button-fill)]! [&:where(*,#tw-sheet-amoled)]:[border:1px_solid_var(--am-button-border)]! [&:where(*,#tw-sheet-amoled)]:[cursor:pointer] [&:where(*,#tw-sheet-amoled)]:[transition:background_var(--dur-1),_border-color_var(--dur-1),_color_var(--dur-1),_transform_var(--dur-1)_var(--ease-out)] [&:where(*,#tw-sheet-amoled):hover]:[background:#111114] [&:where(*,#tw-sheet-amoled):hover]:[color:#fff] [&:where(*,#tw-sheet-amoled)]:[-webkit-tap-highlight-color:transparent] [&:where(*,#tw-sheet-amoled)]:[position:relative] [&:where(*,#tw-sheet-amoled)]:[overflow:hidden] [&:where(*,#tw-sheet-amoled):active]:[transform:scale(.975)] [&:where(*,#tw-sheet-amoled):hover]:[border-color:#202026] [&:where(*,#tw-sheet-amoled):focus-visible]:[outline:2px_solid_var(--am-focus)] [&:where(*,#tw-sheet-amoled):focus-visible]:[outline-offset:2px] [&:where(*,#tw-sheet-amoled)]:[background-image:none]! [&:where(*,#tw-sheet-amoled)]:[box-shadow:0_1px_2px_#0000000d,_inset_0_-1px_#ffffff0f]! [&:where(*,#tw-sheet-amoled)]:[text-shadow:none]! [&:where(*,#tw-sheet-amoled):hover:not(:disabled)]:[background:var(--am-button-hover)]! [&:where(*,#tw-sheet-amoled):hover:not(:disabled)]:[border-color:var(--am-button-border-hover)]! [&:where(*,#tw-sheet-amoled):hover:not(:disabled)]:[color:#fff]! [&:where(*,#tw-sheet-amoled):disabled]:[opacity:.64] [.app.nav-workspace_&:where(*,#tw-sheet-style)]:[display:grid] [@media(max-width:740px)]:[.app.nav-workspace_&:where(*,#tw-sheet-style)]:[display:none] [@media(max-width:1050px)]:[.app.nav-workspace_&:where(*,#tw-sheet-style)]:[display:none]"
                action="new"
                title="New chat"
                ariaLabel="New chat"
              >
                <Icon name="plus" size={19} />
              </NavButton>
            )}
          </>
        ) : (
          <>
            <NavButton
              model={model}
              className="icon-button bar-search [&:where(*,#tw-sheet-style):hover]:[background:#23232a] [&:where(*,#tw-sheet-style):hover]:[color:#fff] [&:where(*,#tw-sheet-style)]:[display:grid] [&:where(*,#tw-sheet-style)]:[height:38px] [&:where(*,#tw-sheet-style)]:[width:38px] [&:where(*,#tw-sheet-style)]:[place-items:center] [&:where(*,#tw-sheet-style)]:[color:#e9e9ec] [&:where(*,#tw-sheet-style)]:[flex-shrink:0] [&:where(*,#tw-sheet-style)]:[border-radius:8px] [&:where(*,#tw-sheet-style)_svg]:[height:20px] [&:where(*,#tw-sheet-style)_svg]:[width:20px] [@media(max-width:780px)]:[.app-actions_&:where(*,#tw-sheet-style)]:[width:34px] [@media(max-width:600px)]:[.app-actions_&:where(*,#tw-sheet-style)]:[height:40px] [@media(max-width:600px)]:[.app-actions_&:where(*,#tw-sheet-style)]:[width:40px] [@media(max-width:600px)]:[.session-bar_&:where(*,#tw-sheet-style)]:[width:37px] [@media(pointer:coarse)]:[&:where(*,#tw-sheet-style)]:[min-height:40px] [@media(pointer:coarse)]:[&:where(*,#tw-sheet-style)]:[min-width:40px] [&:where(*,#tw-sheet-style)]:[background:#17171c] [&:where(*,#tw-sheet-style)]:[border:0]! [&:where(*,#tw-sheet-style)]:[box-shadow:none] [&:where(*,#tw-sheet-style)]:[backdrop-filter:none] [&:where(*,#tw-sheet-style)]:[-webkit-backdrop-filter:none] [&:where(*,#tw-sheet-style):hover]:[border-color:#ffffff4a] [.perf-lite_&:where(*,#tw-sheet-style)]:[backdrop-filter:none]! [.perf-lite_&:where(*,#tw-sheet-style)]:[-webkit-backdrop-filter:none]! [.perf-lite_&:where(*,#tw-sheet-style)]:[background:#111114]! [.perf-lite_&:where(*,#tw-sheet-style)]:[box-shadow:none]! [&:where(*,#tw-sheet-amoled)]:[display:inline-grid] [&:where(*,#tw-sheet-amoled)]:[height:36px] [&:where(*,#tw-sheet-amoled)]:[width:36px] [&:where(*,#tw-sheet-amoled)]:[min-width:36px] [&:where(*,#tw-sheet-amoled)]:[place-items:center] [&:where(*,#tw-sheet-amoled)]:[border-radius:12px] [&:where(*,#tw-sheet-amoled)]:[color:var(--am-button-text)]! [&:where(*,#tw-sheet-amoled)]:[background:var(--am-button-fill)]! [&:where(*,#tw-sheet-amoled)]:[border:1px_solid_var(--am-button-border)]! [&:where(*,#tw-sheet-amoled)]:[cursor:pointer] [&:where(*,#tw-sheet-amoled)]:[transition:background_var(--dur-1),_border-color_var(--dur-1),_color_var(--dur-1),_transform_var(--dur-1)_var(--ease-out)] [&:where(*,#tw-sheet-amoled):hover]:[background:#111114] [&:where(*,#tw-sheet-amoled):hover]:[color:#fff] [&:where(*,#tw-sheet-amoled)]:[-webkit-tap-highlight-color:transparent] [&:where(*,#tw-sheet-amoled)]:[position:relative] [&:where(*,#tw-sheet-amoled)]:[overflow:hidden] [&:where(*,#tw-sheet-amoled):active]:[transform:scale(.975)] [&:where(*,#tw-sheet-amoled):hover]:[border-color:#202026] [&:where(*,#tw-sheet-amoled):focus-visible]:[outline:2px_solid_var(--am-focus)] [&:where(*,#tw-sheet-amoled):focus-visible]:[outline-offset:2px] [&:where(*,#tw-sheet-amoled)]:[background-image:none]! [&:where(*,#tw-sheet-amoled)]:[box-shadow:0_1px_2px_#0000000d,_inset_0_-1px_#ffffff0f]! [&:where(*,#tw-sheet-amoled)]:[text-shadow:none]! [&:where(*,#tw-sheet-amoled):hover:not(:disabled)]:[background:var(--am-button-hover)]! [&:where(*,#tw-sheet-amoled):hover:not(:disabled)]:[border-color:var(--am-button-border-hover)]! [&:where(*,#tw-sheet-amoled):hover:not(:disabled)]:[color:#fff]! [&:where(*,#tw-sheet-amoled):disabled]:[opacity:.64] [&:where(*,#tw-sheet-style)]:[display:none] [.app.rail-compact_&:where(*,#tw-sheet-style)]:[display:grid] [@media(max-width:740px)]:[&:where(*,#tw-sheet-style)]:[display:none]! [.app.nav-dock_&:where(*,#tw-sheet-style)]:[display:grid] [.app.nav-islands_&:where(*,#tw-sheet-style)]:[display:grid] [@media(max-width:740px)]:[.app.nav-dock_&:where(*,#tw-sheet-style)]:[display:none]! [@media(max-width:740px)]:[.app.nav-islands_&:where(*,#tw-sheet-style)]:[display:none]!"
              action="search"
              title="Search"
              ariaLabel="Search"
            >
              <Icon name="search" size={19} />
            </NavButton>
            <NavButton
              model={model}
              className="icon-button bar-new [&:where(*,#tw-sheet-style):hover]:[background:#23232a] [&:where(*,#tw-sheet-style):hover]:[color:#fff] [&:where(*,#tw-sheet-style)]:[display:grid] [&:where(*,#tw-sheet-style)]:[height:38px] [&:where(*,#tw-sheet-style)]:[width:38px] [&:where(*,#tw-sheet-style)]:[place-items:center] [&:where(*,#tw-sheet-style)]:[color:#e9e9ec] [&:where(*,#tw-sheet-style)]:[flex-shrink:0] [&:where(*,#tw-sheet-style)]:[border-radius:8px] [&:where(*,#tw-sheet-style)_svg]:[height:20px] [&:where(*,#tw-sheet-style)_svg]:[width:20px] [@media(max-width:780px)]:[.app-actions_&:where(*,#tw-sheet-style)]:[width:34px] [@media(max-width:600px)]:[.app-actions_&:where(*,#tw-sheet-style)]:[height:40px] [@media(max-width:600px)]:[.app-actions_&:where(*,#tw-sheet-style)]:[width:40px] [@media(max-width:600px)]:[.session-bar_&:where(*,#tw-sheet-style)]:[width:37px] [@media(pointer:coarse)]:[&:where(*,#tw-sheet-style)]:[min-height:40px] [@media(pointer:coarse)]:[&:where(*,#tw-sheet-style)]:[min-width:40px] [&:where(*,#tw-sheet-style)]:[background:#17171c] [&:where(*,#tw-sheet-style)]:[border:0]! [&:where(*,#tw-sheet-style)]:[box-shadow:none] [&:where(*,#tw-sheet-style)]:[backdrop-filter:none] [&:where(*,#tw-sheet-style)]:[-webkit-backdrop-filter:none] [&:where(*,#tw-sheet-style):hover]:[border-color:#ffffff4a] [.perf-lite_&:where(*,#tw-sheet-style)]:[backdrop-filter:none]! [.perf-lite_&:where(*,#tw-sheet-style)]:[-webkit-backdrop-filter:none]! [.perf-lite_&:where(*,#tw-sheet-style)]:[background:#111114]! [.perf-lite_&:where(*,#tw-sheet-style)]:[box-shadow:none]! [&:where(*,#tw-sheet-amoled)]:[display:inline-grid] [&:where(*,#tw-sheet-amoled)]:[height:36px] [&:where(*,#tw-sheet-amoled)]:[width:36px] [&:where(*,#tw-sheet-amoled)]:[min-width:36px] [&:where(*,#tw-sheet-amoled)]:[place-items:center] [&:where(*,#tw-sheet-amoled)]:[border-radius:12px] [&:where(*,#tw-sheet-amoled)]:[color:var(--am-button-text)]! [&:where(*,#tw-sheet-amoled)]:[background:var(--am-button-fill)]! [&:where(*,#tw-sheet-amoled)]:[border:1px_solid_var(--am-button-border)]! [&:where(*,#tw-sheet-amoled)]:[cursor:pointer] [&:where(*,#tw-sheet-amoled)]:[transition:background_var(--dur-1),_border-color_var(--dur-1),_color_var(--dur-1),_transform_var(--dur-1)_var(--ease-out)] [&:where(*,#tw-sheet-amoled):hover]:[background:#111114] [&:where(*,#tw-sheet-amoled):hover]:[color:#fff] [&:where(*,#tw-sheet-amoled)]:[-webkit-tap-highlight-color:transparent] [&:where(*,#tw-sheet-amoled)]:[position:relative] [&:where(*,#tw-sheet-amoled)]:[overflow:hidden] [&:where(*,#tw-sheet-amoled):active]:[transform:scale(.975)] [&:where(*,#tw-sheet-amoled):hover]:[border-color:#202026] [&:where(*,#tw-sheet-amoled):focus-visible]:[outline:2px_solid_var(--am-focus)] [&:where(*,#tw-sheet-amoled):focus-visible]:[outline-offset:2px] [&:where(*,#tw-sheet-amoled)]:[background-image:none]! [&:where(*,#tw-sheet-amoled)]:[box-shadow:0_1px_2px_#0000000d,_inset_0_-1px_#ffffff0f]! [&:where(*,#tw-sheet-amoled)]:[text-shadow:none]! [&:where(*,#tw-sheet-amoled):hover:not(:disabled)]:[background:var(--am-button-hover)]! [&:where(*,#tw-sheet-amoled):hover:not(:disabled)]:[border-color:var(--am-button-border-hover)]! [&:where(*,#tw-sheet-amoled):hover:not(:disabled)]:[color:#fff]! [&:where(*,#tw-sheet-amoled):disabled]:[opacity:.64] [&:where(*,#tw-sheet-style)]:[display:none] [@media(max-width:740px)]:[&:where(*,#tw-sheet-style)]:[display:grid] [.app.nav-dock_&:where(*,#tw-sheet-style)]:[display:grid] [.app.nav-islands_&:where(*,#tw-sheet-style)]:[display:grid] [@media(max-width:740px)]:[.app.nav-dock_&:where(*,#tw-sheet-style)]:[display:none] [@media(max-width:740px)]:[.app.nav-islands_&:where(*,#tw-sheet-style)]:[display:none]"
              action="new"
              title="New chat"
              ariaLabel="New chat"
            >
              <Icon name="plus" />
            </NavButton>
          </>
        )}
      </div>
    </>
  );
}

export function MobileNav({ model }: ModelProps) {
  const items =
    model.layout === 'workspace'
      ? workspaceItems(model)
      : (
          [
            ['learn', 'Chat', 'learn'],
            ['library', 'Library', 'library'],
            ['cards', 'Cards', 'card'],
            ['quiz', 'Quiz', 'quiz'],
            ['history', 'History', 'history'],
          ] as Destination[]
        ).map(([route, label, icon]) => ({
          route,
          label,
          icon,
          selected: model.tab === route,
          action: undefined,
        }));

  return (
    <>
      {items.map(item => (
        <NavButton
          key={item.label}
          model={model}
          className={'navitem' + (item.selected ? ' active' : '')}
          route={item.route}
          action={item.action}
          selected={item.selected}
        >
          <Icon name={item.icon} />
          <span>{item.label}</span>
        </NavButton>
      ))}
    </>
  );
}

function FloatItem({
  model,
  item,
  extra = '',
}: ModelProps & { item: Destination; extra?: string }) {
  const [route, label, icon] = item;
  const selected = model.tab === route;

  return (
    <NavButton
      model={model}
      className={['float-item', selected ? 'active' : '', extra]
        .filter(Boolean)
        .join(' ')}
      route={route}
      title={fullLabels[route] || label}
      ariaLabel={fullLabels[route] || label}
      selected={selected}
    >
      <Icon name={icon} size={21} />
      <span>{label}</span>
    </NavButton>
  );
}

function FloatAction({
  model,
  action,
  label,
  icon,
  extra = '',
}: ModelProps & {
  action: string;
  label: string;
  icon: string;
  extra?: string;
}) {
  return (
    <NavButton
      model={model}
      className={'float-item ' + extra}
      action={action}
      title={label}
      ariaLabel={label}
    >
      <Icon name={icon} />
      <span>{label}</span>
    </NavButton>
  );
}

export function StudyDock({ model }: ModelProps) {
  return (
    <div className="dock-inner [&:where(*,#tw-sheet-style)]:[display:flex] [&:where(*,#tw-sheet-style)]:[align-items:center] [&:where(*,#tw-sheet-style)]:[justify-content:center] [&:where(*,#tw-sheet-style)]:[gap:5px] [&:where(*,#tw-sheet-style)]:[padding:6px] [&:where(*,#tw-sheet-style)]:[background:rgba(0,0,0,.68)] [&:where(*,#tw-sheet-style)]:[border:0]! [&:where(*,#tw-sheet-style)]:[border-radius:16px] [&:where(*,#tw-sheet-style)]:[backdrop-filter:blur(30px)_saturate(.75)] [&:where(*,#tw-sheet-style)]:[-webkit-backdrop-filter:blur(30px)_saturate(.75)] [&:where(*,#tw-sheet-style)]:[box-shadow:inset_0_1px_#ffffff11,0_7px_24px_#0009] [@media(max-width:740px)]:[&:where(*,#tw-sheet-style)]:[width:min(100%,_460px)] [@media(max-width:740px)]:[&:where(*,#tw-sheet-style)]:[justify-content:space-between] [@media(max-width:740px)]:[&:where(*,#tw-sheet-style)]:[gap:1px] [@media(max-width:740px)]:[&:where(*,#tw-sheet-style)]:[border-radius:16px] [@media(max-width:740px)]:[&:where(*,#tw-sheet-style)]:[padding:4px] [@media(max-width:740px)]:[&:where(*,#tw-sheet-style)_.float-item]:[min-width:0px] [@media(max-width:740px)]:[&:where(*,#tw-sheet-style)_.float-item]:[flex:1] [@media(max-width:740px)]:[&:where(*,#tw-sheet-style)_.float-item]:[height:48px] [@media(max-width:740px)]:[&:where(*,#tw-sheet-style)_.float-item]:[gap:4px] [@media(max-width:740px)]:[&:where(*,#tw-sheet-style)_.float-item]:[border-radius:8px] [@media(max-width:740px)]:[&:where(*,#tw-sheet-style)_.float-item]:[padding:4px_3px] [@media(max-width:740px)]:[&:where(*,#tw-sheet-style)_.float-item]:[font-size:9px] [@media(max-width:740px)]:[&:where(*,#tw-sheet-style)_.dock-extra]:[display:none] [@media(max-width:740px)]:[&:where(*,#tw-sheet-style)_.dock-open]:[display:none] [&:where(*,#tw-sheet-style)]:[border-color:#ffffff2c] [@media(max-width:740px)]:[&:where(*,#tw-sheet-style)_.float-item]:[padding-inline:3px] [&:where(*,#tw-sheet-style)_.float-item]:[border:0]!">
      {destinations.map(item => (
        <FloatItem
          key={item[0]}
          model={model}
          item={item}
          extra={
            ['notes', 'practice'].includes(item[0]) ? 'dock-extra' : ''
          }
        />
      ))}
      <i className="dock-divider [&:where(*,#tw-sheet-style)]:[height:29px] [&:where(*,#tw-sheet-style)]:[width:1px] [&:where(*,#tw-sheet-style)]:[background:#ffffff1b] [&:where(*,#tw-sheet-style)]:[margin:0_2px] [@media(max-width:740px)]:[.dock-inner_&:where(*,#tw-sheet-style)]:[display:none] [&:where(*,#tw-sheet-style)]:[margin-inline:2px]" aria-hidden="true" />
      <FloatAction
        model={model}
        action="sidebar-toggle"
        label="Chats"
        icon="panel"
        extra="dock-open"
      />
    </div>
  );
}

export function IslandStack({ model }: ModelProps) {
  return (
    <>
      <div className="island-group island-start [&:where(*,#tw-sheet-style)]:[display:flex] [&:where(*,#tw-sheet-style)]:[align-items:center] [&:where(*,#tw-sheet-style)]:[gap:3px] [&:where(*,#tw-sheet-style)]:[border:0]! [&:where(*,#tw-sheet-style)]:[background:rgba(0,0,0,.68)] [&:where(*,#tw-sheet-style)]:[backdrop-filter:blur(30px)_saturate(.75)] [&:where(*,#tw-sheet-style)]:[-webkit-backdrop-filter:blur(30px)_saturate(.75)] [&:where(*,#tw-sheet-style)]:[box-shadow:inset_0_1px_#ffffff11,0_7px_24px_#0009] [&:where(*,#tw-sheet-style)]:[border-color:#ffffff2c]">
        <NavButton
          model={model}
          className="island-mark [.island-start_&:where(*,#tw-sheet-style)]:[display:grid] [.island-start_&:where(*,#tw-sheet-style)]:[height:37px] [.island-start_&:where(*,#tw-sheet-style)]:[width:55px] [.island-start_&:where(*,#tw-sheet-style)]:[place-items:center] [.island-start_&:where(*,#tw-sheet-style)]:[color:#eee] [.island-start_&:where(*,#tw-sheet-style)]:[flex-shrink:0] [.island-start_&:where(*,#tw-sheet-style)]:[border-radius:9px] [.island-stack_&:where(*,#tw-sheet-style):hover]:[background:#ffffff0d] [@media(max-height:710px)_and_(min-width:741px)]:[.island-stack_&:where(*,#tw-sheet-style)]:[height:30px] [.island-start_&:where(*,#tw-sheet-style)]:[opacity:.92] [.island-start_&:where(*,#tw-sheet-style)]:[border:0]!"
          action="new"
          title="New chat"
          ariaLabel="New chat"
        >
          <Mark size={28} />
        </NavButton>
        <FloatAction model={model} action="new" label="New" icon="plus" />
      </div>

      <div className="island-group island-main [&:where(*,#tw-sheet-style)]:[display:flex] [&:where(*,#tw-sheet-style)]:[align-items:center] [&:where(*,#tw-sheet-style)]:[gap:3px] [&:where(*,#tw-sheet-style)]:[border:0]! [&:where(*,#tw-sheet-style)]:[background:rgba(0,0,0,.68)] [&:where(*,#tw-sheet-style)]:[backdrop-filter:blur(30px)_saturate(.75)] [&:where(*,#tw-sheet-style)]:[-webkit-backdrop-filter:blur(30px)_saturate(.75)] [&:where(*,#tw-sheet-style)]:[box-shadow:inset_0_1px_#ffffff11,0_7px_24px_#0009] [&:where(*,#tw-sheet-style)]:[border-color:#ffffff2c] [.island-stack_&:where(*,#tw-sheet-style)_.float-item]:[height:46px] [@media(max-height:710px)_and_(min-width:741px)]:[.island-stack_&:where(*,#tw-sheet-style)_.float-item]:[height:40px]">
        {destinations
          .filter(item => item[0] !== 'history')
          .map(item => (
            <FloatItem key={item[0]} model={model} item={item} />
          ))}
      </div>

      <div className="island-group island-utility [&:where(*,#tw-sheet-style)]:[display:flex] [&:where(*,#tw-sheet-style)]:[align-items:center] [&:where(*,#tw-sheet-style)]:[gap:3px] [&:where(*,#tw-sheet-style)]:[border:0]! [&:where(*,#tw-sheet-style)]:[background:rgba(0,0,0,.68)] [&:where(*,#tw-sheet-style)]:[backdrop-filter:blur(30px)_saturate(.75)] [&:where(*,#tw-sheet-style)]:[-webkit-backdrop-filter:blur(30px)_saturate(.75)] [&:where(*,#tw-sheet-style)]:[box-shadow:inset_0_1px_#ffffff11,0_7px_24px_#0009] [&:where(*,#tw-sheet-style)]:[border-color:#ffffff2c]">
        <FloatItem model={model} item={destinations[6]} />
        <FloatAction model={model} action="search" label="Search" icon="search" />
        <FloatAction
          model={model}
          action="sidebar-toggle"
          label="Chats"
          icon="panel"
        />
      </div>
    </>
  );
}

export function IslandMobile({ model }: ModelProps) {
  return (
    <>
      <div className="island-group island-phone-main [&:where(*,#tw-sheet-style)]:[display:flex] [&:where(*,#tw-sheet-style)]:[align-items:center] [&:where(*,#tw-sheet-style)]:[gap:3px] [&:where(*,#tw-sheet-style)]:[border:0]! [&:where(*,#tw-sheet-style)]:[background:rgba(0,0,0,.68)] [&:where(*,#tw-sheet-style)]:[backdrop-filter:blur(30px)_saturate(.75)] [&:where(*,#tw-sheet-style)]:[-webkit-backdrop-filter:blur(30px)_saturate(.75)] [&:where(*,#tw-sheet-style)]:[box-shadow:inset_0_1px_#ffffff11,0_7px_24px_#0009] [&:where(*,#tw-sheet-style)]:[border-color:#ffffff2c] [@media(max-width:740px)]:[&:where(*,#tw-sheet-style)]:[flex:1] [@media(max-width:740px)]:[&:where(*,#tw-sheet-style)]:[max-width:290px]">
        {destinations.slice(0, 4).map(item => (
          <FloatItem key={item[0]} model={model} item={item} />
        ))}
      </div>
      <div className="island-group island-phone-utility [&:where(*,#tw-sheet-style)]:[display:flex] [&:where(*,#tw-sheet-style)]:[align-items:center] [&:where(*,#tw-sheet-style)]:[gap:3px] [&:where(*,#tw-sheet-style)]:[border:0]! [&:where(*,#tw-sheet-style)]:[background:rgba(0,0,0,.68)] [&:where(*,#tw-sheet-style)]:[backdrop-filter:blur(30px)_saturate(.75)] [&:where(*,#tw-sheet-style)]:[-webkit-backdrop-filter:blur(30px)_saturate(.75)] [&:where(*,#tw-sheet-style)]:[box-shadow:inset_0_1px_#ffffff11,0_7px_24px_#0009] [&:where(*,#tw-sheet-style)]:[border-color:#ffffff2c] [@media(max-width:740px)]:[&:where(*,#tw-sheet-style)]:[flex:none]">
        <FloatItem model={model} item={destinations[6]} />
        <FloatItem model={model} item={destinations[5]} />
      </div>
    </>
  );
}
