'use client';

import { useCallback, useState } from 'react';
import SourcePicker from '../../_components/SourcePicker';
import { useSourceScope, type SourceScope } from '../../_components/useSourceScope';
import { Icon } from '../../_components/Icon';
import ToolPage from '../../_components/ToolPage';
import dynamic from 'next/dynamic';
import { EmptyState, LoadingState } from '../../_components/PracticeState';
import { AiButton } from '@/components/pagelm/ai-button';
import { Notice, Panel, Toolbar } from '@/components/pagelm/page-kit';

const MarkmapView = dynamic(() => import('./MarkmapView'), { ssr: false });

export type Mindmap = {
  topic: string;
  summary: string;
  branches: { title: string; description: string }[];
};

export type MindmapModel = {
  topic: string;
  busy: boolean;
  error: string;
  map: Mindmap | null;
  index: number;
  moved: string;
  back: () => void;
  setTopic: (value: string) => void;
  generate: (scope?: SourceScope) => void;
  select: (index: number) => void;
  copy: () => void;
  download: () => void;
};

export default function MindmapPage({ model }: { model: MindmapModel }) {
  const { scope, picker } = useSourceScope();
  const { map, index } = model;
  const total = map?.branches.length || 0;
  const [pastIdx, setPastIdx] = useState<number[]>([]);
  const [futureIdx, setFutureIdx] = useState<number[]>([]);

  const selectBranch = useCallback(
    (nextIndex: number) => {
      if (nextIndex === index) return;
      setPastIdx(prev => [...prev.slice(-24), index]);
      setFutureIdx([]);
      model.select(nextIndex);
    },
    [index, model],
  );

  const undoBranch = useCallback(() => {
    if (!pastIdx.length) return;
    const prevIndex = pastIdx[pastIdx.length - 1];
    setPastIdx(prev => prev.slice(0, -1));
    setFutureIdx(fut => [index, ...fut.slice(0, 24)]);
    model.select(prevIndex);
  }, [pastIdx, index, model]);

  const redoBranch = useCallback(() => {
    if (!futureIdx.length) return;
    const nextIndex = futureIdx[0];
    setFutureIdx(fut => fut.slice(1));
    setPastIdx(prev => [...prev.slice(-24), index]);
    model.select(nextIndex);
  }, [futureIdx, index, model]);

  const wide = total - (total <= 3 ? 0 : [0, 4, 2][total % 3]);
  const current = map?.branches[index];

  return (
    <ToolPage
      accent="teal"
      icon={<Icon name="map" size={20} />}
      back={model.back}
      title="Mind map"
      description="Turn a topic into connected concepts and a reviewable outline"
      actions={
        map && (
          <Toolbar>
            <button type="button" className="pl-btn" data-map-copy-outline="" onClick={model.copy}>
              <Icon name="notes" size={15} />
              <span>Copy outline</span>
            </button>
            <button type="button" className="pl-btn" data-map-download-outline="" onClick={model.download}>
              <Icon name="download" size={15} />
              <span>Download outline</span>
            </button>
          </Toolbar>
        )
      }
    >
      <Panel>
        <SourcePicker compact {...picker} disabled={model.busy} />
        <form
          id="liveMapForm"
          className="mm-form"
          onSubmit={event => {
            event.preventDefault();
            model.generate(scope);
          }}
        >
          <input
            name="topic"
            aria-label="Mind map topic"
            placeholder="What would you like to map?"
            maxLength={4000}
            required
            disabled={model.busy}
            value={model.topic}
            onChange={event => model.setTopic(event.target.value)}
          />
          <AiButton
            variant="solid"
            loadingLabel={['Extracting concepts', 'Mapping branches']}
            doneLabel="Mapped"
            disabled={model.busy || !model.topic.trim()}
            onClick={() => model.generate(scope)}
          >
            Generate map
          </AiButton>
        </form>
        {model.error && <Notice tone="error">{model.error}</Notice>}
      </Panel>

      {model.busy ? (
        <LoadingState label="Mapping concepts…" rows={4} />
      ) : map ? (
        <>
          <section className="mm-map" aria-label="Mind map branches">
            <div className="mm-center">
              <span>{map.topic}</span>
              <small>{map.summary}</small>
            </div>
            {map.branches.map((branch, branchIndex) => (
              <button
                type="button"
                className={`mm-node${branchIndex === index ? ' is-selected' : ''}${branchIndex >= wide ? ' is-wide' : ''}`}
                data-map={branchIndex}
                key={branchIndex}
                aria-pressed={branchIndex === index}
                onClick={() => selectBranch(branchIndex)}
              >
                <strong>{branch.title}</strong>
                <small>{branch.description}</small>
              </button>
            ))}
          </section>

          <Panel>
            <div className={`mm-detail ${model.moved}`}>
              <div className="mm-detail__copy" aria-live="polite">
                <span className="mm-progress">Branch {Math.min(total, Math.max(1, index + 1))} of {total}</span>
                <strong>{current?.title || map.topic}</strong>
                <p>{current?.description || map.summary}</p>
              </div>
              <Toolbar>
                <button className="pl-btn" type="button" disabled={index <= 0} onClick={() => selectBranch(index - 1)}>Previous</button>
                <button className="pl-btn" type="button" disabled={index >= total - 1} onClick={() => selectBranch(index + 1)}>Next</button>
              </Toolbar>
            </div>
          </Panel>

          <MarkmapView
            map={map}
            onUndo={undoBranch}
            onRedo={redoBranch}
            canUndo={pastIdx.length > 0}
            canRedo={futureIdx.length > 0}
          />
        </>
      ) : (
        <EmptyState
          icon="map"
          title="No map yet"
          description="Name a topic above to see its main ideas and how they connect."
        />
      )}

      <style>{`
        .mm-form { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; }
        .mm-form input { flex: 1 1 260px; }
        .mm-map { display: grid; grid-template-columns: repeat(auto-fit, minmax(220px, 1fr)); gap: 10px; }
        .mm-center { grid-column: 1 / -1; display: grid; gap: 4px; padding: 16px 18px; border: 1px solid #252525; border-left: 2px solid var(--pl-accent); border-radius: 11px; background: #050506; }
        .mm-center span { font-size: 18px; font-weight: 620; letter-spacing: -0.02em; color: #f5f5f5; }
        .mm-center small { font-size: 12.5px; line-height: 1.5; color: #858585; }
        .mm-node { display: flex; flex-direction: column; align-items: flex-start; justify-content: center; gap: 6px; min-height: 96px; padding: 13px 14px; border: 1px solid #252525; border-radius: 11px; background: transparent; color: #e4e4e8; text-align: left; font: inherit; cursor: pointer; transition: border-color 160ms ease, background 160ms ease; }
        .mm-node:hover { border-color: color-mix(in srgb, var(--pl-accent) 42%, #252525); background: #060606; }
        .mm-node strong { font-size: 13.5px; font-weight: 600; color: #f5f5f5; }
        .mm-node small { font-size: 12px; line-height: 1.45; color: #858585; }
        .mm-node.is-selected { border-color: color-mix(in srgb, var(--pl-accent) 70%, #252525); background: color-mix(in srgb, var(--pl-accent) 9%, #060606); }
        .mm-node.is-selected strong { color: #ffffff; }
        .mm-node.is-selected small { color: #c4c4cc; }
        .mm-node.is-wide { grid-column: span 2; }
        .mm-detail { display: flex; align-items: center; justify-content: space-between; gap: 14px; flex-wrap: wrap; }
        .mm-detail__copy { display: grid; gap: 3px; flex: 1 1 260px; min-width: 0; }
        .mm-progress { font-size: 11px; letter-spacing: 0.06em; text-transform: uppercase; color: color-mix(in srgb, var(--pl-accent) 70%, #d4d4d8); }
        .mm-detail__copy strong { font-size: 15px; font-weight: 600; color: #f5f5f5; }
        .mm-detail__copy p { margin: 0; font-size: 13px; line-height: 1.55; color: #b5b5b5; }
        @media (max-width: 640px) { .mm-node.is-wide { grid-column: span 1; } }
      `}</style>
    </ToolPage>
  );
}
