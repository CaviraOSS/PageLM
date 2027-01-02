'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { parseStudioScopeQuery } from './routes';
import { useWorkspace } from './WorkspaceProvider';

export type SourceScope = { notebookId?: string; sourceIds?: string[] };

type HandoffState = {
  key: string;
  openPanel: boolean;
  preloaded: boolean;
  notice: string;
};

const emptyHandoff: HandoffState = {
  key: '',
  openPanel: false,
  preloaded: false,
  notice: '',
};

export function useSourceScope() {
  const { activeNotebookId, destination } = useWorkspace();
  const [notebook, setNotebook] = useState('');
  const [selection, setSelection] = useState<{ notebook: string; ids: string[] }>();
  const [handoff, setHandoff] = useState<HandoffState>(emptyHandoff);
  const appliedSearch = useRef<string | null>(null);
  const selectionRef = useRef(selection);
  selectionRef.current = selection;

  const applyLocationSearch = useCallback(() => {
    if (typeof window === 'undefined') return;
    const rawSearch = window.location.search;
    if (appliedSearch.current === rawSearch) return;
    appliedSearch.current = rawSearch;

    const parsed = parseStudioScopeQuery(rawSearch);
    if (!parsed.hasScopeParams) return;

    if (parsed.invalidNotebook) {
      setNotebook('');
      setSelection(undefined);
      setHandoff({
        key: rawSearch,
        openPanel: true,
        preloaded: false,
        notice: 'That notebook link was invalid. Showing your active notebook with no sources selected.',
      });
      return;
    }

    if (parsed.orphanSources || !parsed.notebookId) {
      setNotebook('');
      setSelection(undefined);
      setHandoff({
        key: rawSearch,
        openPanel: true,
        preloaded: false,
        notice: 'Source links require a notebook. Choose a notebook and sources below.',
      });
      return;
    }

    setNotebook(parsed.notebookId);
    setSelection({ notebook: parsed.notebookId, ids: parsed.sourceIds });
    setHandoff({
      key: rawSearch,
      openPanel: true,
      preloaded: parsed.sourceIds.length > 0,
      notice: parsed.droppedSources > 0
        ? 'Skipped invalid or extra sources from the link (up to 8 per run). Review the selected sources below.'
        : '',
    });
  }, []);

  useEffect(() => {
    applyLocationSearch();
  }, [applyLocationSearch, destination]);

  useEffect(() => {
    const onPopState = () => applyLocationSearch();
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, [applyLocationSearch]);

  const notebookId = notebook || activeNotebookId;
  const ids = selection?.notebook === notebookId ? selection.ids : [];
  const scope: SourceScope | undefined = notebookId ? { notebookId, ...(ids.length ? { sourceIds: ids } : {}) } : undefined;

  const handleNotebookChange = useCallback((nextNotebookId: string) => {
    setNotebook(nextNotebookId);
    setHandoff(prev => (prev.notice || prev.preloaded ? { ...prev, notice: '', preloaded: false } : prev));
  }, []);

  const handleSourcesChange = useCallback((nextIds: string[]) => {
    setSelection({ notebook: notebookId, ids: nextIds });
  }, [notebookId]);

  const handleNotebookUnavailable = useCallback((reason: 'archived' | 'not_found', title?: string) => {
    setNotebook('');
    setSelection(undefined);
    setHandoff(prev => ({
      ...prev,
      openPanel: true,
      preloaded: false,
      notice: reason === 'archived'
        ? `${title ? `“${title}”` : 'That notebook'} is archived and read-only. Switched to your active notebook with no sources selected.`
        : 'That notebook is unavailable. Showing your active notebook with no sources selected.',
    }));
  }, []);

  const handleReconcileSources = useCallback((reconciledNotebookId: string, readyIds: ReadonlySet<string>) => {
    const current = selectionRef.current;
    if (!current || current.notebook !== reconciledNotebookId || current.ids.length === 0) return;
    const kept = current.ids.filter(id => readyIds.has(id));
    if (kept.length === current.ids.length) return;
    const dropped = current.ids.length - kept.length;
    setSelection({ notebook: reconciledNotebookId, ids: kept });
    setHandoff(prev => ({
      ...prev,
      openPanel: true,
      preloaded: kept.length > 0,
      notice: kept.length > 0
        ? `${dropped} unavailable ${dropped === 1 ? 'source was' : 'sources were'} removed from your selection. Review the remaining ${kept.length === 1 ? 'source' : 'sources'} before generating.`
        : 'The selected sources are no longer available in this notebook. Choose ready sources below or generate from a topic alone.',
    }));
  }, []);

  const handleNoticeChange = useCallback((notice: string) => {
    setHandoff(prev => ({ ...prev, notice }));
  }, []);

  return {
    scope,
    picker: {
      notebookId,
      explicitNotebookId: notebook || undefined,
      onNotebookChange: handleNotebookChange,
      selectedSourceIds: ids,
      onSourcesChange: handleSourcesChange,
      autoOpen: handoff.openPanel,
      handoffKey: handoff.key,
      preloaded: handoff.preloaded && ids.length > 0,
      notice: handoff.notice,
      onNoticeChange: handleNoticeChange,
      onNotebookUnavailable: handleNotebookUnavailable,
      onReconcileSources: handleReconcileSources,
    },
  };
}
