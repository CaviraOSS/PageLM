'use client';

import { forwardRef, type ReactNode } from 'react';
import { MotionConfig, motion } from 'motion/react';
import { Icon, Mark } from './Icon';
import { useWorkspace } from './WorkspaceProvider';
import { SharedLayoutBg } from './ui-kit/components/motion/shared-layout-bg';
import { Dock, DockItem, DockSeparator } from './ui-kit/components/motion/dock';
import { Tooltip } from './ui-kit/components/motion/tooltip';
import { SPRING_LAYOUT } from './ui-kit/lib/ease';
import { HamburgerMenu } from './ui-kit/components/wensity/animated-hamburger-menu';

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
  sidebarOpen?: boolean;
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

type ModelProps = { model: NavigationModel };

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

// forwardRef so beUI's Tooltip can anchor to the button it wraps.
const NavButton = forwardRef<HTMLButtonElement, NavButtonProps>(function NavButton({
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
}, ref) {
  const press = () => {
    if (action) model.action(action);
    else if (route) model.go(route);
    else if (session) model.openSession(session);
  };

  return (
    <button
      ref={ref}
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
});

function IconAction({ model, action, label, icon, side, className = 'pui-icon-btn', selected }: {
  model: NavigationModel;
  action: string;
  label: string;
  icon: string;
  side?: 'top' | 'right' | 'bottom' | 'left';
  className?: string;
  selected?: boolean;
}) {
  return (
    <Tooltip content={label} side={side ?? 'bottom'}>
      <NavButton
        model={model}
        action={action}
        className={className + (selected ? ' is-active' : '')}
        title={label}
        ariaLabel={label}
      >
        <Icon name={icon} size={18} />
      </NavButton>
    </Tooltip>
  );
}

function RailBrand({ model, compact }: ModelProps & { compact: boolean }) {
  const workspace = model.layout === 'workspace';

  return (
    <div className="pui-rail-brand">
      <button
        type="button"
        className="pui-brand"
        onClick={() => model.action(workspace ? 'home' : 'new')}
        aria-label={workspace ? 'PageLM home' : 'PageLM new chat'}
      >
        <Mark size={28} />
        <span>PageLM</span>
      </button>
      {!compact && (
        <Tooltip content="Toggle navigation" side="bottom">
          <NavButton
            model={model}
            className="pui-icon-btn rail-collapse"
            action="sidebar-toggle"
            title="Toggle navigation"
            ariaLabel="Toggle navigation"
          >
            <Icon name="panel" size={18} />
          </NavButton>
        </Tooltip>
      )}
      {compact && (
        <Tooltip content="Expand navigation" side="bottom">
          <NavButton
            model={model}
            className="pui-icon-btn rail-collapse"
            action="sidebar-toggle"
            title="Expand navigation"
            ariaLabel="Expand navigation"
          >
            <Icon name="panel" size={18} />
          </NavButton>
        </Tooltip>
      )}
    </div>
  );
}

function RailRow({ model, action, route, label, icon, selected, kbd }: {
  model: NavigationModel;
  action?: string;
  route?: string;
  label: string;
  icon: string;
  selected?: boolean;
  kbd?: string;
}) {
  return (
    <li className="pui-rail-item">
      <NavButton
        model={model}
        action={action}
        route={route}
        className={'pui-rail-link' + (selected ? ' is-selected' : '')}
        title={label}
        ariaLabel={label}
        selected={selected}
      >
        {selected && (
          <motion.span
            layoutId="pui-rail-active"
            className="pui-rail-active"
            transition={SPRING_LAYOUT}
            aria-hidden="true"
          />
        )}
        <Icon name={icon} size={18} />
        <span>{label}</span>
        {kbd && <span className="pui-rail-kbd">{kbd}</span>}
      </NavButton>
    </li>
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
    { action: 'home', label: 'Home', icon: 'home', selected: model.onHome },
    { route: 'history', label: 'Sessions', icon: 'history', selected: model.route === 'history' || (model.route === 'learn' && !model.onHome) },
    { route: 'notebooks', label: 'Notebooks', icon: 'book', selected: model.route === 'notebooks' },
    { route: 'library', label: 'Sources', icon: 'folder', selected: model.route === 'library' },
    { route: 'practice', label: 'Studio', icon: 'studio', selected: !['learn', 'history', 'notebooks', 'library', 'collab'].includes(model.route) },
    { route: 'collab', label: 'Collab', icon: 'collab', selected: model.route === 'collab' },
  ];
}

export function Rail({ model }: ModelProps) {
  const workspace = model.layout === 'workspace';
  const { prefs, lite } = useWorkspace();

  return (
    <MotionConfig reducedMotion={lite || !prefs.motion ? 'always' : 'user'}>
      <div className="pui-rail pagelm-ui">
        <RailBrand model={model} compact={false} />

        {workspace && (
          <>
            <div className="pui-rail-label">
              <span>Workspace</span>
            </div>
            <SharedLayoutBg
              as="ul"
              className="pui-rail-group workspace-main-links"
              pillClassName="pui-hover-pill"
              inset={0}
            >
              {workspaceItems(model).map(item => (
                <RailRow
                  key={item.label}
                  model={model}
                  action={item.action}
                  route={item.route}
                  label={item.label}
                  icon={item.icon}
                  selected={item.selected}
                />
              ))}
            </SharedLayoutBg>
          </>
        )}

        <div className="pui-rail-label history-label">
          <span>{workspace ? 'Recent sessions' : 'Recent chats'}</span>
          <NavButton
            model={model}
            route="history"
            title={workspace ? 'All sessions' : 'View all chat history'}
            ariaLabel={workspace ? 'All sessions' : 'View all chat history'}
          >
            <Icon name="right" size={14} />
          </NavButton>
        </div>

        <ul className="pui-rail-group pui-rail-history">
          {model.sessions.length ? (
            model.sessions.slice(0, 7).map(session => {
              const selected = model.route === 'learn' && model.active === session.id;
              return (
                <li className="pui-rail-item" key={session.id}>
                  <NavButton
                    model={model}
                    session={session.id}
                    className={'pui-rail-link history-item' + (selected ? ' is-selected' : '')}
                    title={session.title}
                    ariaLabel={session.title}
                    selected={selected}
                    current="true"
                  >
                    {selected && (
                      <motion.span
                        layoutId="pui-rail-active"
                        className="pui-rail-active"
                        transition={SPRING_LAYOUT}
                        aria-hidden="true"
                      />
                    )}
                    <Icon name={workspace ? 'history' : 'learn'} size={16} />
                    <span>{session.title}</span>
                  </NavButton>
                </li>
              );
            })
          ) : (
            <li className="pui-rail-empty">{workspace ? 'No recent sessions' : 'No recent chats'}</li>
          )}
        </ul>

        <div className="pui-rail-bottom">
          <ul className="pui-rail-group">
            {!workspace && (
              <RailRow model={model} route="history" label="History" icon="history" selected={model.tab === 'history'} />
            )}
            <RailRow
              model={model}
              action="settings"
              label="Settings"
              icon="settings"
            />
            <RailRow
              model={model}
              action="layout"
              label="Layout"
              icon="panel"
              kbd={model.layoutName}
            />
          </ul>
        </div>
      </div>
    </MotionConfig>
  );
}

export function WorkspaceBar({ model }: ModelProps) {
  const workspace = model.layout === 'workspace';

  return (
    <>
      <div className="pui-bar-left">
        <HamburgerMenu
          variant="squeeze"
          open={!!model.sidebarOpen}
          onOpenChange={() => model.action('sidebar-toggle')}
          size={18}
          duration={280}
          rounded
          className={'pui-icon-btn pui-hamburger mobile-menu workspace-toggle' + (workspace ? '' : ' desktop-expand')}
          style={{ width: 36, height: 36 }}
          aria-label={workspace ? 'Toggle navigation' : 'Open navigation'}
          aria-controls="rail"
          title={workspace ? 'Toggle navigation' : 'Open navigation'}
          data-action="sidebar-toggle"
        />
        <span className="pui-bar-title">{model.title}</span>
      </div>

      <div className="pui-bar-right">
        <Tooltip content={model.activeNotebookTitle ? 'Active notebook: ' + model.activeNotebookTitle : 'Notebooks'} side="bottom">
          <NavButton
            model={model}
            className={'pui-pill-btn notebook-bar-pill' + (model.route === 'notebooks' ? ' is-active' : '')}
            route="notebooks"
            title={model.activeNotebookTitle ? 'Active notebook: ' + model.activeNotebookTitle : 'Notebooks'}
            ariaLabel={model.activeNotebookTitle ? 'Notebooks, active: ' + model.activeNotebookTitle : 'Notebooks'}
          >
            <Icon name="book" size={15} />
            <span className="pui-pill-text">{model.activeNotebookTitle || 'Notebooks'}</span>
          </NavButton>
        </Tooltip>

        <Tooltip content="Change navigation layout" side="bottom">
          <NavButton
            model={model}
            className="pui-pill-btn layout-trigger"
            action="layout"
            title="Change navigation layout"
            ariaLabel={'Navigation layout: ' + model.layoutName}
          >
            <Icon name="panel" size={15} />
            <span className="pui-pill-text">{model.layoutName}</span>
            <Icon name="down" size={12} />
          </NavButton>
        </Tooltip>

        {model.route === 'learn' && (!workspace || !model.onHome) && (
          <Tooltip content="Show session sources" side="bottom">
            <NavButton
              model={model}
              className={'pui-pill-btn bar-source' + (model.contextOpen ? ' is-active' : '')}
              action="context-toggle"
              ariaLabel="Show session sources"
              expanded={model.contextOpen}
            >
              <Icon name="library" size={17} />
              <span className="pui-pill-text">Sources</span>
              <small>{model.sources}</small>
            </NavButton>
          </Tooltip>
        )}

        {workspace ? (
          <NavButton
            model={model}
            className="pui-search-btn workspace-search"
            action="search"
            title="Search anything (Ctrl K)"
            ariaLabel="Search anything"
          >
            <Icon name="search" size={16} />
            <span>Search anything</span>
            <kbd>Ctrl K</kbd>
          </NavButton>
        ) : (
          <IconAction model={model} action="search" label="Search" icon="search" side="bottom" className="pui-icon-btn bar-search" />
        )}
        {(!workspace || !model.onHome) && (
          <IconAction
            model={model}
            action="new"
            label="New chat"
            icon="plus"
            side="bottom"
            className={'pui-icon-btn bar-new' + (workspace ? ' workspace-new-top' : '')}
          />
        )}
      </div>
    </>
  );
}

export function MobileNav({ model }: ModelProps) {
  const { prefs, lite } = useWorkspace();
  const items: { route?: string; action?: string; label: string; icon: string; selected: boolean }[] = model.layout === 'workspace'
    ? workspaceItems(model)
    : ([
        ['learn', 'Chat', 'learn'],
        ['library', 'Library', 'library'],
        ['cards', 'Cards', 'card'],
        ['quiz', 'Quiz', 'quiz'],
        ['history', 'History', 'history'],
      ] as Destination[]).map(([route, label, icon]) => ({ route, label, icon, selected: model.tab === route }));

  return (
    <MotionConfig reducedMotion={lite || !prefs.motion ? 'always' : 'user'}>
      <Dock size={46} className="pagelm-ui pui-mobile-dock bg-[#050507] border-white/10 backdrop-blur-none shadow-[0_10px_30px_rgb(0_0_0/0.6)]">
        {items.map(item => (
          <DockItem
            key={item.label}
            active={item.selected}
            aria-label={item.label}
            onClick={() => (item.action ? model.action(item.action) : model.go(item.route!))}
          >
            <span className="pui-dock-item">
              <Icon name={item.icon} size={20} />
              <small>{item.label}</small>
            </span>
          </DockItem>
        ))}
      </Dock>
    </MotionConfig>
  );
}

function dockEntries(model: NavigationModel) {
  return destinations.map(([route, label, icon]) => ({
    route,
    label: fullLabels[route] || label,
    icon,
    selected: model.tab === route,
  }));
}

export function StudyDock({ model }: ModelProps) {
  const { prefs, lite } = useWorkspace();
  return (
    <MotionConfig reducedMotion={lite || !prefs.motion ? 'always' : 'user'}>
      <Dock size={44} className="pagelm-ui pui-dock bg-[#050507] border-white/10 backdrop-blur-none shadow-[0_12px_34px_rgb(0_0_0/0.65)]">
        {dockEntries(model).map(item => (
          <DockItem
            key={item.route}
            active={item.selected}
            aria-label={item.label}
            onClick={() => model.go(item.route)}
          >
            <span className="pui-dock-item">
              <Icon name={item.icon} size={19} />
            </span>
          </DockItem>
        ))}
        <DockSeparator className="bg-white/10" />
        <DockItem aria-label="Search" onClick={() => model.action('search')}>
          <span className="pui-dock-item"><Icon name="search" size={19} /></span>
        </DockItem>
        <DockItem aria-label="New chat" onClick={() => model.action('new')}>
          <span className="pui-dock-item"><Icon name="plus" size={19} /></span>
        </DockItem>
        <DockItem aria-label="Chats" onClick={() => model.action('sidebar-toggle')}>
          <span className="pui-dock-item"><Icon name="panel" size={19} /></span>
        </DockItem>
      </Dock>
    </MotionConfig>
  );
}

function IslandItem({ model, item, layoutId }: ModelProps & { item: Destination; layoutId: string }) {
  const [route, label, icon] = item;
  const selected = model.tab === route;

  return (
    <NavButton
      model={model}
      route={route}
      className={'float-item' + (selected ? ' is-selected' : '')}
      title={fullLabels[route] || label}
      ariaLabel={fullLabels[route] || label}
      selected={selected}
    >
      {selected && (
        <motion.span
          layoutId={layoutId}
          className="pui-island-pill"
          transition={SPRING_LAYOUT}
          aria-hidden="true"
        />
      )}
      <Icon name={icon} size={20} />
      <span>{label}</span>
    </NavButton>
  );
}

function IslandAction({ model, action, label, icon }: ModelProps & { action: string; label: string; icon: string }) {
  return (
    <NavButton
      model={model}
      action={action}
      className="float-item"
      title={label}
      ariaLabel={label}
    >
      <Icon name={icon} size={20} />
      <span>{label}</span>
    </NavButton>
  );
}

export function IslandStack({ model }: ModelProps) {
  const { prefs, lite } = useWorkspace();
  return (
    <MotionConfig reducedMotion={lite || !prefs.motion ? 'always' : 'user'}>
      <div className="island-group island-start">
        <button
          type="button"
          className="pui-island-mark"
          onClick={() => model.action('new')}
          title="New chat"
          aria-label="New chat"
        >
          <Mark size={27} />
        </button>
        <IslandAction model={model} action="new" label="New" icon="plus" />
      </div>

      <div className="island-group island-main">
        {destinations.filter(item => item[0] !== 'history').map(item => (
          <IslandItem key={item[0]} model={model} item={item} layoutId="pui-island-active" />
        ))}
      </div>

      <div className="island-group island-utility">
        <IslandItem model={model} item={destinations[6]} layoutId="pui-island-active" />
        <IslandAction model={model} action="search" label="Search" icon="search" />
        <IslandAction model={model} action="sidebar-toggle" label="Chats" icon="panel" />
      </div>
    </MotionConfig>
  );
}

export function IslandMobile({ model }: ModelProps) {
  const { prefs, lite } = useWorkspace();
  return (
    <MotionConfig reducedMotion={lite || !prefs.motion ? 'always' : 'user'}>
      <div className="island-group island-phone-main">
        {destinations.slice(0, 4).map(item => (
          <IslandItem key={item[0]} model={model} item={item} layoutId="pui-island-phone-active" />
        ))}
      </div>
      <div className="island-group island-phone-utility">
        <IslandItem model={model} item={destinations[6]} layoutId="pui-island-phone-active" />
        <IslandItem model={model} item={destinations[5]} layoutId="pui-island-phone-active" />
      </div>
    </MotionConfig>
  );
}
