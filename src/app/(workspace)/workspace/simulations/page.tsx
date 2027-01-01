'use client';

import { Suspense, useCallback, useState } from 'react';
import { useWorkspace } from '../../_components/WorkspaceProvider';
import { useTopicPrefill } from '../studio/tool-state';
import SimulationsPage from './SimulationsPage';

function SimulationsWorkspaceTool() {
  const { navigate, toast } = useWorkspace();
  const [prefilledTopic, setPrefilledTopic] = useState('');
  const applyTopic = useCallback((topic: string) => setPrefilledTopic(topic), []);
  useTopicPrefill(applyTopic);

  return (
    <SimulationsPage
      initialTopic={prefilledTopic}
      onBack={() => navigate('practice')}
      onToast={toast}
    />
  );
}

export default function Page() {
  return (
    <Suspense>
      <SimulationsWorkspaceTool />
    </Suspense>
  );
}
