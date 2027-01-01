'use client';

import { useState } from 'react';
import { useWorkspace } from './WorkspaceProvider';

export type SourceScope = { notebookId?: string; sourceIds?: string[] };

export function useSourceScope() {
  const { activeNotebookId } = useWorkspace();
  const [notebook, setNotebook] = useState('');
  const [selection, setSelection] = useState<{ notebook: string; ids: string[] }>();
  const notebookId = notebook || activeNotebookId;
  const ids = selection?.notebook === notebookId ? selection.ids : [];
  const scope: SourceScope | undefined = notebookId ? { notebookId, ...(ids.length ? { sourceIds: ids } : {}) } : undefined;
  return {
    scope,
    picker: {
      notebookId,
      onNotebookChange: setNotebook,
      selectedSourceIds: ids,
      onSourcesChange: (ids: string[]) => setSelection({ notebook: notebookId, ids }),
    },
  };
}
