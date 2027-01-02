'use client';
import type { SourceScope } from '../../_components/useSourceScope';
import { Suspense } from 'react';
import { useWorkspace } from '../../_components/WorkspaceProvider';
import dynamic from 'next/dynamic';
import { WorkspaceRouteSkeleton } from '../../_components/LowResourceController';
import { createToolState, downloadToolText, toolFilename, useTopicPrefill } from '../studio/tool-state';
import type { MindmapModel } from './MindmapPage';

const MindmapPage = dynamic(() => import('./MindmapPage'), {
  loading: () => <WorkspaceRouteSkeleton title="Loading Mind Map…" />,
});

type Mindmap = NonNullable<MindmapModel['map']>;
const mindmap = createToolState({
  topic: '', busy: false, error: '', map: null as Mindmap | null, index: 0, moved: '',
});

function setTopic(topic: string) {
  if (!mindmap.read().busy) mindmap.update({ topic, moved: '' });
}

async function generate(scope?: SourceScope) {
  const current = mindmap.read();
  const topic = current.topic.trim();
  if (!topic || current.busy) return;
  mindmap.update({ topic, busy: true, error: '', moved: '' });
  try {
    const response = await fetch('/mindmap', {
      method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ topic, scope }),
    });
    if (!response.ok) {
      const payload = await response.json().catch(() => null) as { code?: string } | null;
      if (payload?.code === 'notebook_archived') throw new Error('This notebook is archived and read-only. Choose an active notebook.');
      if (response.status === 404) throw new Error('One or more selected sources or the notebook are no longer available. Review your selection and try again.');
      throw new Error(response.status === 429 ? 'Mind map generation is busy. Try again shortly.'
        : 'Could not create the mind map. Check your model settings.');
    }
    const { map } = await response.json() as { map?: Mindmap };
    if (!map || typeof map.topic !== 'string' || typeof map.summary !== 'string' ||
      !Array.isArray(map.branches) || map.branches.length < 3 || map.branches.length > 8 ||
      !map.branches.every(branch => branch && typeof branch.title === 'string' && typeof branch.description === 'string')) {
      throw new Error('Could not read the mind map.');
    }
    mindmap.update({ map, index: 0 });
  } catch (error) {
    mindmap.update({ error: error instanceof Error ? error.message : 'Could not create the mind map.' });
  } finally {
    mindmap.update({ busy: false });
  }
}

function outline(map: Mindmap) {
  const lines = [map.topic, map.summary, ''];
  map.branches.forEach((branch, index) => lines.push(`${index + 1}. ${branch.title}`, `   ${branch.description}`, ''));
  return lines.join('\n').trim() + '\n';
}

function MindmapTool() {
  const { navigate, toast } = useWorkspace();
  const model = mindmap.useSnapshot();
  useTopicPrefill(setTopic);
  return <MindmapPage model={{
    ...model, back: () => navigate('practice'), setTopic, generate,
    select: index => {
      if (model.map?.branches[index]) mindmap.update({ index, moved: index === model.index ? '' : 'is-next' });
    },
    copy: () => {
      if (!model.map) return;
      if (!navigator.clipboard?.writeText) { toast('Clipboard is unavailable in this browser.'); return; }
      void navigator.clipboard.writeText(outline(model.map))
        .then(() => toast('Outline copied.'), () => toast('Could not copy the outline.'));
    },
    download: () => {
      if (model.map) downloadToolText(`${toolFilename(model.map.topic, 'mindmap')}-outline.txt`, outline(model.map), toast);
    },
  }} />;
}

export default function Page() {
  return <Suspense><MindmapTool /></Suspense>;
}
