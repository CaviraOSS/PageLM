'use client';

import { useEffect, useMemo, useState } from 'react';
import { Icon } from '../../_components/Icon';
import { fuzzySearchAsync, fuzzySearchSync } from '../../_components/client-compute';
import VirtualList from '../../_components/VirtualList';
import type { SessionSummary } from '../../_components/Navigation';
import { Seek } from '../chat/_bencho/Seek';
import { AnimatedNumber } from '../chat/_orbui/components/animated-number';
import { AgentStateOrb } from '../chat/_orbui/components/agent-state-orb';
import '../chat/orbui.css';
import { Badge, PageFrame, PageHeader, StatChip } from '@/components/pagelm/page-kit';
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
    <PageFrame accent="sky" className="sessions-page">
      <PageHeader
        kicker="Workspace · Sessions"
        title={model.title}
        lede="Pick up an earlier conversation. Every chat you start is saved locally."
        actions={
          <button type="button" className="pl-btn pl-btn--solid sessions-new" data-action="new" onClick={() => model.newSession()}>
            <Icon name="plus" size={16} />
            <span>New session</span>
          </button>
        }
      >
        <div className="sessions-stats">
          <StatChip label="sessions saved" value={<AnimatedNumber value={model.sessions.length} />} accent="sky" />
          <StatChip label="matching" value={sessions.length} accent="violet" />
        </div>
      </PageHeader>

      <div className="session-stack">
        <div className="sessions-seek-row">
          <div className="sessions-seek pagelm-bencho">
            <Seek
              inputId="historySearch"
              label="Find a session"
              placeholder="Find a session"
              value={filter}
              onChange={setFilter}
              defaultOpen={Boolean(filter)}
            />
          </div>
          {filter && (
            <button type="button" className="sessions-search-clear" aria-label="Clear search" onClick={() => setFilter('')}>
              <Icon name="close" size={15} />
            </button>
          )}
        </div>

        <div className="list sessions-list" id="historyList">
          {sessions.length ? (
            <VirtualList
              items={sessions}
              getKey={session => session.id}
              estimateSize={74}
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
                    <Badge accent="sky" tone="outline" className="sessions-when">{session.when}</Badge>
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
            <div className="sessions-empty pagelm-orbui" role="status">
              <span className="sessions-empty-orb" aria-hidden="true">
                <AgentStateOrb action={filter.trim() ? 'searching' : 'working'} size={48} />
              </span>
              <p>{filter.trim() ? 'No matching sessions.' : 'No sessions yet. Start a chat to see it here.'}</p>
            </div>
          )}
        </div>
      </div>
    </PageFrame>
  );
}
