'use client';

import type { MouseEvent, ReactNode } from 'react';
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
  const press = (event: MouseEvent<HTMLButtonElement>) => {
    // Old document-level click handlers still serve non-React views.
    // Do not let them dispatch this action a second time, you absolute gremlins.
    event.stopPropagation();
    event.nativeEvent.stopImmediatePropagation();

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
    <div className={'rail-brand' + (workspace ? '' : ' texture-surface')}>
      <NavButton
        model={model}
        className="brand"
        action={workspace ? 'home' : 'new'}
        ariaLabel={workspace ? 'PageLM home' : 'PageLM new chat'}
      >
        <Mark size={workspace ? 29 : 30} />
        <span>PageLM</span>
      </NavButton>

      <NavButton
        model={model}
        className="icon-button rail-collapse"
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
      className="new-chat"
      action="new"
      title="New chat"
    >
      <span className="new-chat-icon">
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
      route: 'library',
      label: 'Sources',
      icon: 'folder',
      selected: model.route === 'library',
    },
    {
      route: 'practice',
      label: 'Studio',
      icon: 'studio',
      selected: !['learn', 'history', 'library'].includes(model.route),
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
      className={'rail-item' + (selected ? ' selected' : '')}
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
          <div className="rail-label">Workspace</div>
          <div className="rail-links workspace-main-links">
            {workspaceItems(model).map(item => (
              <NavButton
                key={item.label}
                model={model}
                route={item.route}
                action={item.action}
                className={
                  'rail-item workspace-item' + (item.selected ? ' selected' : '')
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
          <div className="rail-primary workspace-new">
            <NewChat model={model} />
          </div>
        </>
      ) : (
        <>
          <div className="rail-primary">
            <NewChat model={model} />
            <LegacyRailItem model={model} item={['learn', 'Chat', 'learn']} />
            <NavButton
              model={model}
              action="search"
              className="rail-item"
              title="Search (Ctrl K)"
            >
              <Icon name="search" size={19} />
              <span>Search</span>
              <kbd>Ctrl K</kbd>
            </NavButton>
          </div>

          <div className="rail-label">Study</div>
          <div className="rail-links">
            {(
              [
                ['library', 'Library', 'library'],
                ['cards', 'Flashcards', 'card'],
                ['quiz', 'Practice quiz', 'quiz'],
                ['notes', 'SmartNotes', 'notes'],
                ['practice', 'All study tools', 'practice'],
              ] as Destination[]
            ).map(item => (
              <LegacyRailItem key={item[0]} model={model} item={item} />
            ))}
          </div>
        </>
      )}

      <div className="rail-label history-label">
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

      <div className="rail-history">
        {model.sessions.length ? (
          model.sessions.slice(0, 7).map(session => {
            const selected = model.route === 'learn' && model.active === session.id;
            return (
              <NavButton
                key={session.id}
                model={model}
                session={session.id}
                className={
                  'rail-item history-item' + (selected ? ' selected' : '')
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
          <p className="rail-empty">
            {workspace ? 'No recent sessions' : 'No recent chats'}
          </p>
        )}
      </div>

      <div className="rail-bottom">
        {!workspace && (
          <LegacyRailItem
            model={model}
            item={['history', 'History', 'history']}
          />
        )}
        <NavButton
          model={model}
          action="settings"
          className="rail-item"
          title="Settings"
          ariaLabel="Settings"
        >
          <Icon name="settings" size={19} />
          <span>Settings</span>
        </NavButton>
        <NavButton
          model={model}
          action="layout"
          className="rail-item nav-layout-action"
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
      <div className="bar-left">
        <NavButton
          model={model}
          className={
            workspace
              ? 'icon-button workspace-toggle mobile-menu'
              : 'icon-button mobile-menu'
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
            className="icon-button desktop-expand"
            action="sidebar-toggle"
            title="Expand navigation"
            ariaLabel="Expand navigation"
          >
            <Icon name="panel" />
          </NavButton>
        )}

        <span className="bar-title">{model.title}</span>
      </div>

      <div className="bar-right">
        <NavButton
          model={model}
          className="layout-trigger"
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
              className="workspace-search"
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
                className="icon-button workspace-new-top"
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
              className="icon-button bar-search"
              action="search"
              title="Search"
              ariaLabel="Search"
            >
              <Icon name="search" size={19} />
            </NavButton>
            <NavButton
              model={model}
              className="icon-button bar-new"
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
    <div className="dock-inner">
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
      <i className="dock-divider" aria-hidden="true" />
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
      <div className="island-group island-start">
        <NavButton
          model={model}
          className="island-mark"
          action="new"
          title="New chat"
          ariaLabel="New chat"
        >
          <Mark size={28} />
        </NavButton>
        <FloatAction model={model} action="new" label="New" icon="plus" />
      </div>

      <div className="island-group island-main">
        {destinations
          .filter(item => item[0] !== 'history')
          .map(item => (
            <FloatItem key={item[0]} model={model} item={item} />
          ))}
      </div>

      <div className="island-group island-utility">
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
      <div className="island-group island-phone-main">
        {destinations.slice(0, 4).map(item => (
          <FloatItem key={item[0]} model={model} item={item} />
        ))}
      </div>
      <div className="island-group island-phone-utility">
        <FloatItem model={model} item={destinations[6]} />
        <FloatItem model={model} item={destinations[5]} />
      </div>
    </>
  );
}
