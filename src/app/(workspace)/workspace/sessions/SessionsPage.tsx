'use client';

import { useEffect, useMemo, useState } from 'react';
import { Icon } from '../../_components/Icon';
import { fuzzySearchAsync, fuzzySearchSync } from '../../_components/client-compute';
import VirtualList from '../../_components/VirtualList';
import type { SessionSummary } from '../../_components/Navigation';
import './sessions.css';

export type SessionsModel = {
  title: string;
  sessions: SessionSummary[];
  newSession: () => void;
  openSession: (id: string) => void;
  deleteSession: (id: string) => void;
};

export default function SessionsPage({ model }: { model: SessionsModel }) {
  const [filter, setFilter] = useState('');
  const [workerMatchIds, setWorkerMatchIds] = useState<string[] | null>(null);

  useEffect(() => {
    const query = filter.trim();
    if (!query || model.sessions.length < 48) {
      setWorkerMatchIds(null);
      return;
    }
    let cancelled = false;
    const candidates = model.sessions.map(session => ({
      id: session.id,
      text: session.title,
      secondary: session.when,
    }));
    void fuzzySearchAsync(candidates, query).then(matches => {
      if (!cancelled) setWorkerMatchIds(matches.map(m => m.id));
    });
    return () => { cancelled = true; };
  }, [filter, model.sessions]);

  const sessions = useMemo(() => {
    const query = filter.trim();
    if (!query) return model.sessions;
    if (workerMatchIds && model.sessions.length >= 48) {
      const byId = new Map(model.sessions.map(s => [s.id, s]));
      return workerMatchIds.map(id => byId.get(id)).filter((s): s is SessionSummary => Boolean(s));
    }
    const matches = fuzzySearchSync(
      model.sessions.map(session => ({ id: session.id, text: session.title, secondary: session.when })),
      query,
    );
    return matches.map(m => model.sessions[m.index]).filter((s): s is SessionSummary => Boolean(s));
  }, [filter, model.sessions, workerMatchIds]);

  return (
    <div className="page-scroll sessions-page">
      <div className="page">
        <div className="page-head">
          <div>
            <h1>{model.title}</h1>
            <p>Pick up an earlier conversation.</p>
          </div>
          <button type="button" className="action primary sessions-new" data-action="new" onClick={() => model.newSession()}>
            <Icon name="plus" size={17} />
            <span>New session</span>
          </button>
        </div>

        <div className="session-stack">
          <label className="search-field sessions-search">
            <Icon name="search" size={18} />
            <input
              type="search"
              id="historySearch"
              aria-label="Find a session"
              placeholder="Find a session"
              value={filter}
              onChange={event => setFilter(event.target.value)}
            />
            {filter && (
              <button type="button" className="sessions-search-clear" aria-label="Clear search" onClick={() => setFilter('')}>
                <Icon name="close" size={15} />
              </button>
            )}
          </label>

          <div className="list sessions-list" id="historyList">
            {sessions.length ? (
              <VirtualList
                items={sessions}
                getKey={session => session.id}
                estimateSize={70}
                threshold={24}
                renderItem={(session, index) => (
                  <div className="library-row history-row" style={{ ['--row-index' as string]: Math.min(index, 8) }} key={session.id}>
                    <button
                      type="button"
                      className="row"
                      data-session={session.id}
                      onClick={() => model.openSession(session.id)}
                    >
                      <span className="row-icon"><Icon name="learn" /></span>
                      <span className="grow">
                        <h3>{session.title}</h3>
                        <p>Learning session</p>
                      </span>
                      <span className="stamp">{session.when}</span>
                      <Icon name="chevron" size={17} />
                    </button>
                    <button
                      type="button"
                      className="icon-button sessions-delete"
                      data-delete-chat={session.id}
                      aria-label={'Delete ' + session.title}
                      title="Delete session"
                      disabled={session.disabled}
                      onClick={() => model.deleteSession(session.id)}
                    >
                      <Icon name="trash" size={17} />
                    </button>
                  </div>
                )}
              />
            ) : (
              <div className="sessions-empty" role="status">
                <Icon name="history" size={22} />
                <p>{filter.trim() ? 'No matching sessions.' : 'No sessions yet. Start a chat to see it here.'}</p>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
