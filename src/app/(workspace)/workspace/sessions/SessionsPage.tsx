'use client';

import { useState } from 'react';
import { Icon } from '../../_components/Icon';
import type { SessionSummary } from '../../_components/Navigation';

export type SessionsModel = {
  title: string;
  sessions: SessionSummary[];
  newSession: () => void;
  openSession: (id: string) => void;
  deleteSession: (id: string) => void;
};

export default function SessionsPage({ model }: { model: SessionsModel }) {
  const [filter, setFilter] = useState('');
  const sessions = model.sessions.filter(session =>
    session.title.toLowerCase().includes(filter.toLowerCase()),
  );

  return (
    <div className="page-scroll">
      <div className="page">
        <div className="page-head">
          <div>
            <h1>{model.title}</h1>
            <p>Pick up an earlier conversation.</p>
          </div>
          <button
            type="button"
            className="action primary"
            data-action="new"
            onClick={event => {
              event.stopPropagation();
              event.nativeEvent.stopImmediatePropagation();
              model.newSession();
            }}
          >
            <Icon name="plus" size={17} />
            <span>New session</span>
          </button>
        </div>

        <div className="session-stack">
          <label className="search-field">
            <Icon name="search" size={18} />
            <input
              type="search"
              id="historySearch"
              aria-label="Find a session"
              placeholder="Find a session"
              value={filter}
              onChange={event => setFilter(event.target.value)}
            />
          </label>

          <div className="list" id="historyList">
            {sessions.length ? (
              sessions.map(session => (
                <div className="library-row history-row" key={session.id}>
                  <button
                    type="button"
                    className="row"
                    data-session={session.id}
                    onClick={event => {
                      event.stopPropagation();
                      event.nativeEvent.stopImmediatePropagation();
                      model.openSession(session.id);
                    }}
                  >
                    <span className="row-icon">
                      <Icon name="learn" />
                    </span>
                    <span className="grow">
                      <h3>{session.title}</h3>
                      <p>Learning session</p>
                    </span>
                    <span className="stamp">{session.when}</span>
                    <Icon name="chevron" size={17} />
                  </button>
                  <button
                    type="button"
                    className="icon-button"
                    data-delete-chat={session.id}
                    aria-label={'Delete ' + session.title}
                    title="Delete session"
                    disabled={session.disabled}
                    onClick={event => {
                      event.stopPropagation();
                      event.nativeEvent.stopImmediatePropagation();
                      model.deleteSession(session.id);
                    }}
                  >
                    <Icon name="trash" size={17} />
                  </button>
                </div>
              ))
            ) : (
              <p style={{ color: '#aaa', padding: '14px 0' }}>
                No matching sessions.
              </p>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
