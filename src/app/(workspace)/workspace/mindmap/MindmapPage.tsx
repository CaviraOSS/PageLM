'use client';

import { Icon } from '../../_components/Icon';
import ToolPage from '../../_components/ToolPage';
import { EmptyState, LoadingState } from '../../_components/PracticeState';

type Mindmap = {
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
  generate: () => void;
  select: (index: number) => void;
  copy: () => void;
  download: () => void;
};

export default function MindmapPage({ model }: { model: MindmapModel }) {
  const { map, index } = model;
  const total = map?.branches.length || 0;

  // yeah idk wtf does this do claude wrote it
  // The visual map wraps nodes in a ring; `wide` is the first index that needs
  // the wider bottom row. The modulo weirdness is because 4/5/6-ish branches
  // fit differently once the center node takes up room. Leave it alone unless
  // you're prepared to draw little circles on paper for an hour. fuck it i am gonna kys
  const wide = total - (total <= 3 ? 0 : [0, 4, 2][total % 3]);
  const current = map?.branches[index];

  return (
    <ToolPage
      back={model.back}
      title="Mind map"
      description="Turn a topic into connected concepts and a reviewable outline"
      actions={
        map && (
          <div className="map-actions">
            <button
              type="button"
              className="action secondary"
              data-map-copy-outline=""
              onClick={model.copy}
            >
              <Icon name="notes" size={16} />
              <span>Copy outline</span>
            </button>
            <button
              type="button"
              className="action secondary"
              data-map-download-outline=""
              onClick={model.download}
            >
              <Icon name="download" size={16} />
              <span>Download outline</span>
            </button>
          </div>
        )
      }
    >
      <form
        id="liveMapForm"
        className="inline-form"
        onSubmit={event => {
          event.preventDefault();
          event.stopPropagation();
          event.nativeEvent.stopImmediatePropagation();
          model.generate();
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
          onChange={event => {
            event.stopPropagation();
            event.nativeEvent.stopImmediatePropagation();
            model.setTopic(event.target.value);
          }}
        />
        <button className="action primary" type="submit" disabled={model.busy}>
          {model.busy ? 'Generating…' : 'Generate map'}
        </button>
      </form>

      {model.error && <p role="alert">{model.error}</p>}

      {model.busy ? (
        <LoadingState label="Mapping concepts…" rows={4} />
      ) : map ? (
        <>
          <div className="mindmap">
            <div className="map-center texture-surface">
              <span>{map.topic}</span>
              <small>{map.summary}</small>
            </div>
            {map.branches.map((branch, branchIndex) => (
              <button
                type="button"
                className={
                  'map-node ' +
                  (branchIndex === index ? 'selected ' : '') +
                  (branchIndex >= wide ? 'wide' : '')
                }
                data-map={branchIndex}
                key={branchIndex}
                aria-pressed={branchIndex === index}
                onClick={event => {
                  event.stopPropagation();
                  event.nativeEvent.stopImmediatePropagation();
                  model.select(branchIndex);
                }}
              >
                <strong>{branch.title}</strong>
                <small>{branch.description}</small>
              </button>
            ))}
          </div>

          <div className={'map-detail ' + model.moved}>
            <div className="map-detail-copy" aria-live="polite">
              <span className="map-progress">
                Branch {Math.min(total, Math.max(1, index + 1))} of {total}
              </span>
              <strong>{current?.title || map.topic}</strong>
              <p>{current?.description || map.summary}</p>
            </div>
            <div className="studio-actions">
              <button
                className="action secondary"
                type="button"
                disabled={index <= 0}
                onClick={() => model.select(index - 1)}
              >
                Previous
              </button>
              <button
                className="action secondary"
                type="button"
                disabled={index >= total - 1}
                onClick={() => model.select(index + 1)}
              >
                Next
              </button>
            </div>
          </div>

          <section
            className="studio-markmap"
            aria-label="Interactive concept map"
            key={JSON.stringify(map)}
          >
            <div className="studio-markmap-head">
              <div>
                <strong>Interactive view</strong>
                <small>
                  Drag to pan · zoom · click a dot to fold its branch
                </small>
              </div>
              <div className="studio-markmap-tools">
                <button
                  type="button"
                  className="action secondary"
                  data-studio-markmap-fit=""
                >
                  Fit map
                </button>
                <button
                  type="button"
                  className="action secondary"
                  data-studio-markmap-expand=""
                >
                  Expand all
                </button>
              </div>
            </div>
            <div className="studio-markmap-canvas">
              <svg
                data-studio-markmap-svg=""
                role="img"
                aria-label={'Concept map for ' + map.topic}
              />
            </div>
          </section>
        </>
      ) : (
        <EmptyState
          icon="map"
          title="No map yet"
          description="Name a topic above to see its main ideas and how they connect."
        />
      )}
    </ToolPage>
  );
}
