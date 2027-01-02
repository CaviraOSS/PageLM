'use client';

import { useCallback, useState } from 'react';
import SourcePicker from '../../_components/SourcePicker';
import { useSourceScope, type SourceScope } from '../../_components/useSourceScope';
import { Icon } from '../../_components/Icon';
import ToolPage from '../../_components/ToolPage';
import dynamic from 'next/dynamic';
import { EmptyState, LoadingState } from '../../_components/PracticeState';
import { AiButton } from '@/components/pagelm/ai-button';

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

const MM_CSS = `
.mm-amoled-root{min-height:100%;background:#000000;color:#f5f5f5;}
.mm-amoled-root .mindmap{background:#050506 !important;border:1px solid #222225 !important;border-radius:14px !important;padding:16px !important;}
.mm-amoled-root .map-center{background:#080809 !important;border:1px solid #26262a !important;color:#f5f5f5 !important;}
.mm-amoled-root .map-node{background:#080809 !important;border:1px solid #202024 !important;color:#e4e4e8 !important;}
.mm-amoled-root .map-node.selected{background:#151518 !important;border-color:#f5f5f5 !important;color:#ffffff !important;}
.mm-amoled-root .map-node small{color:#8a8a92 !important;}
.mm-amoled-root .map-node.selected small{color:#c8c8d0 !important;}
.mm-amoled-root .map-detail{background:#080809;border:1px solid #222225;border-radius:14px;padding:14px 16px;}
.mm-amoled-root .inline-form input{background:#050506 !important;border:1px solid #242428 !important;color:#f5f5f5 !important;border-radius:10px !important;}
.mm-amoled-root .action.secondary{background:#101012 !important;border:1px solid #252529 !important;color:#ececf0 !important;}
.mm-amoled-root .action.secondary:hover:not(:disabled){background:#18181b !important;border-color:#3a3a42 !important;color:#ffffff !important;}
`;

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
    <div className="mm-amoled-root">
      <style>{MM_CSS}</style>
      <ToolPage
        back={model.back}
        title="Mind map"
        description="Turn a topic into connected concepts and a reviewable outline"
        actions={
          map && (
            <div className="map-actions map-toolbar" style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
              <button type="button" className="action secondary" data-map-copy-outline="" onClick={model.copy}>
                <Icon name="notes" size={16} />
                <span>Copy outline</span>
              </button>
              <button type="button" className="action secondary" data-map-download-outline="" onClick={model.download}>
                <Icon name="download" size={16} />
                <span>Download outline</span>
              </button>
            </div>
          )
        }
      >
        <SourcePicker compact {...picker} disabled={model.busy} />
        <form
          id="liveMapForm"
          className="inline-form"
          style={{ margin: '15px 0', display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}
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
            style={{ flex: '1 1 240px', minHeight: 40, padding: '9px 12px' }}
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

        {model.error && <p role="alert">{model.error}</p>}

        {model.busy ? (
          <LoadingState label="Mapping concepts…" rows={4} />
        ) : map ? (
          <>
            <div className="mindmap" style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: 8, margin: '18px 0' }}>
              <div className="map-center texture-surface" style={{ gridColumn: '1 / -1', borderRadius: 12, padding: '18px 20px', textAlign: 'left' }}>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                  <span style={{ fontSize: 19, fontWeight: 600 }}>{map.topic}</span>
                  <small style={{ color: '#9a9aa2', fontSize: 12.5, lineHeight: 1.5 }}>{map.summary}</small>
                </div>
              </div>
              {map.branches.map((branch, branchIndex) => (
                <button
                  type="button"
                  className={
                    'map-node ' +
                    (branchIndex === index ? 'selected ' : '') +
                    (branchIndex >= wide ? 'wide' : '')
                  }
                  style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-start', justifyContent: 'center', gap: 6, minHeight: 96, padding: '14px 14px', borderRadius: 11, textAlign: 'left', cursor: 'pointer' }}
                  data-map={branchIndex}
                  key={branchIndex}
                  aria-pressed={branchIndex === index}
                  onClick={() => selectBranch(branchIndex)}
                >
                  <strong style={{ fontSize: 13.5, fontWeight: 600 }}>{branch.title}</strong>
                  <small style={{ fontSize: 12, lineHeight: 1.45 }}>{branch.description}</small>
                </button>
              ))}
            </div>

            <div className={'map-detail ' + model.moved} style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 14, flexWrap: 'wrap' }}>
              <div className="map-detail-copy" aria-live="polite" style={{ display: 'flex', flexDirection: 'column', gap: 4, flex: '1 1 260px' }}>
                <span className="map-progress" style={{ color: '#8a8a92', fontSize: 11.5 }}>
                  Branch {Math.min(total, Math.max(1, index + 1))} of {total}
                </span>
                <strong style={{ fontSize: 15, color: '#f5f5f5' }}>{current?.title || map.topic}</strong>
                <p style={{ margin: 0, fontSize: 13, color: '#b0b0b8', lineHeight: 1.55 }}>{current?.description || map.summary}</p>
              </div>
              <div className="studio-actions" style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
                <button
                  className="action secondary"
                  type="button"
                  disabled={index <= 0}
                  onClick={() => selectBranch(index - 1)}
                >
                  Previous
                </button>
                <button
                  className="action secondary"
                  type="button"
                  disabled={index >= total - 1}
                  onClick={() => selectBranch(index + 1)}
                >
                  Next
                </button>
              </div>
            </div>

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
      </ToolPage>
    </div>
  );
}
