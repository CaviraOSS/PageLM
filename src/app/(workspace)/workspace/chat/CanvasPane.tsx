'use client';

import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { Icon } from '../../_components/Icon';
import { useWorkspace } from '../../_components/WorkspaceProvider';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '../../_components/ui-kit/components/motion/tabs';
import { apiRequest, jsonInit } from '../../_components/workspace-api';
import type {
  CanvasDocumentDetail,
  CanvasDocumentSummary,
  CanvasTransformAction,
  CanvasVersionEntry,
} from '../../../../modules/ai/chat-canvas';

export type CanvasOpenSeed = {
  nonce: number;
  title?: string;
  lessonRaw?: string;
};

type CanvasEdit = { id: string; title: string; content: string };
type CanvasResponse = { document: CanvasDocumentDetail; versions: CanvasVersionEntry[] };
const pendingWrites = new Map<string, Promise<CanvasResponse>>();

function writeCanvasEdit({ id, title, content }: CanvasEdit, keepalive: boolean) {
  const previous = pendingWrites.get(id);
  const write = (previous ? previous.catch(() => {}) : Promise.resolve()).then(() =>
    apiRequest<CanvasResponse>(`/api/v1/canvas/${encodeURIComponent(id)}`, {
      ...jsonInit({ title, content }, 'PATCH'),
      keepalive,
    }),
  );
  pendingWrites.set(id, write);
  const done = () => {
    if (pendingWrites.get(id) === write) pendingWrites.delete(id);
  };
  void write.then(done, done);
  return write;
}

function renderSafeMarkdownPreview(md: string) {
  const blocks = md.split(/\n{2,}/);
  return blocks.map((rawBlock, idx) => {
    const trimmed = rawBlock.trim();
    if (!trimmed) return null;
    if (trimmed.startsWith('### ')) {
      return <h4 key={idx} className="chat-canvas-md-h3">{trimmed.slice(4)}</h4>;
    }
    if (trimmed.startsWith('## ')) {
      return <h3 key={idx} className="chat-canvas-md-h2">{trimmed.slice(3)}</h3>;
    }
    if (trimmed.startsWith('# ')) {
      return <h2 key={idx} className="chat-canvas-md-h1">{trimmed.slice(2)}</h2>;
    }
    if (trimmed.startsWith('> ')) {
      return (
        <blockquote key={idx} className="chat-canvas-md-quote">
          {trimmed.replace(/^>\s?/gm, '')}
        </blockquote>
      );
    }
    const lines = trimmed.split('\n');
    if (lines.length >= 2 && lines.every((l) => l.trim().startsWith('|') && l.trim().endsWith('|'))) {
      const parsedRows = lines
        .filter((l) => !/^\|[\s:-]+\|$/.test(l.trim().replace(/\|/g, '|')))
        .filter((l) => !/^\|[\s|:-]+\|$/.test(l.trim()))
        .map((l) => l.trim().slice(1, -1).split('|').map((c) => c.trim()));
      if (parsedRows.length >= 1) {
        const [head, ...body] = parsedRows;
        return (
          <div key={idx} className="chat-data-scroll">
            <table className="chat-data-table">
              <thead>
                <tr>{head.map((cell, cIdx) => <th key={cIdx}>{cell}</th>)}</tr>
              </thead>
              <tbody>
                {body.map((r, rIdx) => (
                  <tr key={rIdx}>{r.map((cell, cIdx) => <td key={cIdx}>{cell}</td>)}</tr>
                ))}
              </tbody>
            </table>
          </div>
        );
      }
    }
    if (lines.every((l) => /^(?:[-*•]|\d+\.)\s+/.test(l.trim()))) {
      return (
        <ul key={idx} className="chat-canvas-md-list">
          {lines.map((l, lIdx) => (
            <li key={lIdx}>{l.trim().replace(/^(?:[-*•]|\d+\.)\s+/, '')}</li>
          ))}
        </ul>
      );
    }
    return <p key={idx} className="chat-canvas-md-p">{trimmed}</p>;
  });
}

export default function CanvasPane({
  chatId,
  notebookId,
  sourceIds,
  seed,
  onClose,
}: {
  chatId?: string;
  notebookId?: string;
  sourceIds: string[];
  seed: CanvasOpenSeed | null;
  onClose: () => void;
}) {
  const { toast, navigate } = useWorkspace();
  const editorRef = useRef<HTMLTextAreaElement>(null);
  const lastHandledNonce = useRef<number>(0);
  const autosaveTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pendingEdit = useRef<CanvasEdit | null>(null);

  const [docs, setDocs] = useState<CanvasDocumentSummary[]>([]);
  const [activeDoc, setActiveDoc] = useState<CanvasDocumentDetail | null>(null);
  const [versions, setVersions] = useState<CanvasVersionEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [transforming, setTransforming] = useState(false);
  const [exporting, setExporting] = useState<'artifact' | 'smartnotes' | null>(null);
  const [viewMode, setViewMode] = useState<'edit' | 'preview'>('edit');
  const [historyOpen, setHistoryOpen] = useState(false);
  const [selectionRange, setSelectionRange] = useState<{ start: number; end: number; snippet: string } | null>(null);
  const [customInstruction, setCustomInstruction] = useState('');
  const [exportedLink, setExportedLink] = useState<{ label: string; route: string; downloadUrl?: string } | null>(null);

  const refreshList = useCallback(async () => {
    const qs = new URLSearchParams();
    if (notebookId) qs.set('notebookId', notebookId);
    const res = await apiRequest<{ ok: boolean; documents: CanvasDocumentSummary[] }>(
      `/api/v1/canvas${qs.toString() ? `?${qs.toString()}` : ''}`,
    );
    setDocs(res.documents);
    return res.documents;
  }, [notebookId]);

  const takePendingEdit = useCallback(() => {
    if (autosaveTimer.current) clearTimeout(autosaveTimer.current);
    autosaveTimer.current = null;
    const edit = pendingEdit.current;
    pendingEdit.current = null;
    return edit;
  }, []);

  const flushAutosave = useCallback((leaving = false) => {
    const edit = takePendingEdit();
    if (!edit) return;
    // Browsers cap the size of keepalive requests at 64 KiB.
    const keepalive = leaving && new TextEncoder().encode(JSON.stringify(edit)).length < 60 * 1024;
    const write = writeCanvasEdit(edit, keepalive);
    void write.then(({ document }) => {
      if (leaving) return;
      setActiveDoc((curr) => curr?.id === edit.id
        ? { ...curr, version: document.version, updatedAt: document.updatedAt }
        : curr);
      void refreshList().catch(() => {});
    }, () => toast('Could not autosave the Canvas edit.'));
    return write;
  }, [refreshList, takePendingEdit, toast]);

  const openDocById = useCallback(async (id: string) => {
    setLoading(true);
    setExportedLink(null);
    try {
      await flushAutosave();
      await pendingWrites.get(id);
      const res = await apiRequest<{ ok: boolean; document: CanvasDocumentDetail; versions: CanvasVersionEntry[] }>(
        `/api/v1/canvas/${encodeURIComponent(id)}`,
      );
      setActiveDoc(res.document);
      setVersions(res.versions);
      setSelectionRange(null);
    } catch {
      toast('Could not load Canvas document.');
    } finally {
      setLoading(false);
    }
  }, [flushAutosave, toast]);

  const createNewCanvas = useCallback(async (payload: { title?: string; lessonRaw?: string }) => {
    setLoading(true);
    setExportedLink(null);
    try {
      await flushAutosave();
      const res = await apiRequest<{ ok: boolean; document: CanvasDocumentDetail; versions: CanvasVersionEntry[] }>(
        '/api/v1/canvas',
        jsonInit(
          {
            ...(payload.title ? { title: payload.title } : {}),
            ...(payload.lessonRaw ? { lessonRaw: payload.lessonRaw } : {}),
            ...(notebookId ? { notebookId } : {}),
            ...(chatId ? { chatId } : {}),
            ...(sourceIds.length ? { sourceIds } : {}),
          },
          'POST',
        ),
      );
      setActiveDoc(res.document);
      setVersions(res.versions);
      setViewMode('edit');
      setSelectionRange(null);
      void refreshList().catch(() => {});
    } catch {
      toast('Could not create Canvas document.');
    } finally {
      setLoading(false);
    }
  }, [chatId, flushAutosave, notebookId, refreshList, sourceIds, toast]);

  useEffect(() => {
    let cancelled = false;
    async function init() {
      if (seed && seed.nonce !== lastHandledNonce.current && (seed.lessonRaw || seed.title)) {
        lastHandledNonce.current = seed.nonce;
        await createNewCanvas({ title: seed.title, lessonRaw: seed.lessonRaw });
        return;
      }
      try {
        const list = await refreshList();
        if (cancelled) return;
        const matchingChat = chatId ? list.find((d) => d.chatId === chatId) : undefined;
        const target = matchingChat ?? list[0];
        if (target) {
          await openDocById(target.id);
        } else {
          await createNewCanvas({ title: 'Study Canvas' });
        }
      } catch {
        if (!cancelled) setLoading(false);
      }
    }
    void init();
    return () => {
      cancelled = true;
      flushAutosave(true);
    };
  }, [seed, chatId, createNewCanvas, flushAutosave, openDocById, refreshList]);

  function scheduleAutosave(nextTitle: string, nextContent: string, docId: string) {
    if (autosaveTimer.current) clearTimeout(autosaveTimer.current);
    pendingEdit.current = { id: docId, title: nextTitle.trim() || 'Study Canvas', content: nextContent };
    autosaveTimer.current = setTimeout(() => flushAutosave(), 650);
  }

  function handleContentChange(nextContent: string) {
    if (!activeDoc) return;
    const words = nextContent.trim().split(/\s+/).filter(Boolean).length;
    setActiveDoc({ ...activeDoc, content: nextContent, wordCount: words });
    scheduleAutosave(activeDoc.title, nextContent, activeDoc.id);
  }

  function handleTitleChange(nextTitle: string) {
    if (!activeDoc) return;
    setActiveDoc({ ...activeDoc, title: nextTitle });
    if (nextTitle.trim()) {
      scheduleAutosave(nextTitle.trim(), activeDoc.content, activeDoc.id);
    }
  }

  async function saveSnapshot() {
    if (!activeDoc || saving) return;
    takePendingEdit();
    setSaving(true);
    try {
      await pendingWrites.get(activeDoc.id)?.catch(() => {});
      const res = await apiRequest<{ ok: boolean; document: CanvasDocumentDetail; versions: CanvasVersionEntry[] }>(
        `/api/v1/canvas/${encodeURIComponent(activeDoc.id)}`,
        jsonInit(
          {
            title: activeDoc.title.trim() || 'Study Canvas',
            content: activeDoc.content,
            createVersion: true,
            snapshotLabel: 'Manual checkpoint',
          },
          'PATCH',
        ),
      );
      setActiveDoc(res.document);
      setVersions(res.versions);
      void refreshList().catch(() => {});
      toast(`Saved Canvas checkpoint v${res.document.version}.`);
    } catch {
      toast('Could not save Canvas checkpoint.');
    } finally {
      setSaving(false);
    }
  }

  async function restoreVersion(versionId: string) {
    if (!activeDoc || saving) return;
    setSaving(true);
    try {
      await flushAutosave();
      await pendingWrites.get(activeDoc.id);
      const res = await apiRequest<{ ok: boolean; document: CanvasDocumentDetail; versions: CanvasVersionEntry[] }>(
        `/api/v1/canvas/${encodeURIComponent(activeDoc.id)}`,
        jsonInit({ restoreVersionId: versionId }, 'PATCH'),
      );
      setActiveDoc(res.document);
      setVersions(res.versions);
      setHistoryOpen(false);
      toast(`Restored version into v${res.document.version}.`);
    } catch {
      toast('Could not restore version.');
    } finally {
      setSaving(false);
    }
  }

  function updateEditorSelection() {
    const el = editorRef.current;
    if (!el || !activeDoc) return;
    const start = el.selectionStart ?? 0;
    const end = el.selectionEnd ?? 0;
    if (end - start >= 3) {
      const snippet = activeDoc.content.slice(start, end).replace(/\s+/g, ' ').trim();
      if (snippet.length >= 2) {
        setSelectionRange({ start, end, snippet: snippet.slice(0, 96) });
        return;
      }
    }
    setSelectionRange(null);
  }

  async function runTransform(action: CanvasTransformAction, customText?: string) {
    if (!activeDoc || !selectionRange || transforming) return;
    takePendingEdit();
    setTransforming(true);
    try {
      await pendingWrites.get(activeDoc.id)?.catch(() => {});
      // Flush latest local edits before transforming selection
      await apiRequest(
        `/api/v1/canvas/${encodeURIComponent(activeDoc.id)}`,
        jsonInit({ title: activeDoc.title.trim() || 'Study Canvas', content: activeDoc.content }, 'PATCH'),
      );
      const res = await apiRequest<{
        ok: boolean;
        document: CanvasDocumentDetail;
        versions: CanvasVersionEntry[];
        summary: string;
        selectionStart: number;
        selectionEnd: number;
      }>(
        `/api/v1/canvas/${encodeURIComponent(activeDoc.id)}/transform`,
        jsonInit(
          {
            action,
            selectionStart: selectionRange.start,
            selectionEnd: selectionRange.end,
            ...(customText?.trim() ? { instruction: customText.trim() } : {}),
          },
          'POST',
        ),
      );
      setActiveDoc(res.document);
      setVersions(res.versions);
      setCustomInstruction('');
      toast(`Canvas updated: ${res.summary}`);
      requestAnimationFrame(() => {
        if (editorRef.current) {
          editorRef.current.focus();
          editorRef.current.setSelectionRange(res.selectionStart, res.selectionEnd);
          updateEditorSelection();
        }
      });
    } catch {
      toast('AI Canvas edit could not complete. Check your model connection.');
    } finally {
      setTransforming(false);
    }
  }

  async function handleExport(target: 'artifact' | 'smartnotes') {
    if (!activeDoc || exporting) return;
    takePendingEdit();
    setExporting(target);
    try {
      await pendingWrites.get(activeDoc.id)?.catch(() => {});
      await apiRequest(
        `/api/v1/canvas/${encodeURIComponent(activeDoc.id)}`,
        jsonInit({ title: activeDoc.title.trim() || 'Study Canvas', content: activeDoc.content }, 'PATCH'),
      );
      const res = await apiRequest<{
        ok: boolean;
        exported: {
          target: 'artifact' | 'smartnotes';
          title: string;
          route: string;
          notebookId: string;
          downloadUrl?: string;
        };
      }>(
        `/api/v1/canvas/${encodeURIComponent(activeDoc.id)}/export`,
        jsonInit({ target }, 'POST'),
      );
      const label = target === 'smartnotes' ? 'Open in SmartNotes' : 'Open in Notebook Artifacts';
      const route = target === 'smartnotes'
        ? 'notes'
        : `notebooks/${encodeURIComponent(res.exported.notebookId)}`;
      setExportedLink({ label, route, downloadUrl: res.exported.downloadUrl });
      toast(target === 'smartnotes' ? 'Saved Canvas to SmartNotes & Notebook Artifacts.' : 'Saved Canvas to Notebook Artifacts.');
    } catch {
      toast('Could not export Canvas document.');
    } finally {
      setExporting(null);
    }
  }

  const previewElements = useMemo(
    () => (activeDoc && viewMode === 'preview' ? renderSafeMarkdownPreview(activeDoc.content) : null),
    [activeDoc, viewMode],
  );

  return (
    <aside className="chat-canvas-pane pagelm-ui" aria-label="AI Canvas collaborative editor">
      <Tabs value={viewMode} onValueChange={setViewMode} variant="underline" className="chat-canvas-tabs">
      <header className="chat-canvas-header">
        <div className="chat-canvas-title-row">
          <span className="chat-canvas-kicker">AI Canvas</span>
          {docs.length > 1 && activeDoc && (
            <select
              className="chat-select chat-canvas-doc-select"
              aria-label="Switch Canvas document"
              value={activeDoc.id}
              onChange={(e) => void openDocById(e.target.value)}
            >
              {docs.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.title} (v{d.version})
                </option>
              ))}
            </select>
          )}
          <button
            type="button"
            className="chat-pill-toggle"
            onClick={() => void createNewCanvas({ title: 'Untitled Study Canvas' })}
            title="Start a blank Canvas document"
          >
            <Icon name="plus" size={13} />
            <span>Blank</span>
          </button>
        </div>

        <div className="chat-canvas-header-actions">
          <button
            type="button"
            className="chat-pill-toggle"
            aria-pressed={historyOpen}
            onClick={() => setHistoryOpen((v) => !v)}
          >
            <Icon name="history" size={14} />
            <span>v{activeDoc?.version ?? 1}</span>
          </button>
          <button
            type="button"
            className="chat-square"
            aria-label="Close AI Canvas"
            onClick={onClose}
          >
            <Icon name="close" size={17} />
          </button>
        </div>
      </header>
      <TabsList aria-label="Canvas view" className="chat-canvas-views">
        <TabsTrigger value="edit">Write</TabsTrigger>
        <TabsTrigger value="preview">Preview</TabsTrigger>
      </TabsList>

      {loading || !activeDoc ? (
        <div className="chat-canvas-loading" role="status">Loading AI Canvas…</div>
      ) : (
        <>
          <div className="chat-canvas-meta-bar">
            <input
              type="text"
              className="chat-canvas-title-input"
              aria-label="Canvas document title"
              maxLength={120}
              value={activeDoc.title}
              onChange={(e) => handleTitleChange(e.target.value)}
            />
            <span className="chat-canvas-wordcount">{activeDoc.wordCount} words</span>
            <button
              type="button"
              className="chat-link"
              disabled={saving}
              onClick={() => void saveSnapshot()}
            >
              {saving ? 'Saving…' : 'Save checkpoint'}
            </button>
          </div>

          {historyOpen && (
            <div className="chat-canvas-history" aria-label="Canvas version history">
              <div className="chat-canvas-history-head">
                <strong>Version history ({versions.length})</strong>
                <button type="button" className="chat-link" onClick={() => setHistoryOpen(false)}>Done</button>
              </div>
              <ul className="chat-canvas-version-list">
                {versions.map((ver) => (
                  <li key={ver.id} className="chat-canvas-version-item">
                    <div>
                      <strong>v{ver.version} · {ver.label}</strong>
                      <span>{ver.wordCount} words · {new Date(ver.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</span>
                    </div>
                    <button
                      type="button"
                      className="chat-pill-toggle"
                      disabled={saving || ver.version === activeDoc.version}
                      onClick={() => void restoreVersion(ver.id)}
                    >
                      {ver.version === activeDoc.version ? 'Current' : 'Restore'}
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          )}

          {viewMode === 'edit' && selectionRange && (
            <div className="chat-canvas-selection-bar" role="toolbar" aria-label="AI actions on highlighted Canvas text">
              <div className="chat-canvas-selection-quote">
                Selected: “{selectionRange.snippet}{selectionRange.snippet.length >= 96 ? '…' : ''}”
              </div>
              <div className="chat-canvas-selection-btns">
                {([
                  ['refine', 'Refine'],
                  ['expand', 'Expand'],
                  ['simplify', 'Simplify'],
                  ['example', '+ Example'],
                  ['verify', 'Verify Math/Facts'],
                ] as const).map(([act, label]) => (
                  <button
                    key={act}
                    type="button"
                    className="chat-canvas-ai-btn"
                    disabled={transforming}
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() => void runTransform(act)}
                  >
                    {label}
                  </button>
                ))}
              </div>
              <form
                className="chat-canvas-custom-form"
                onSubmit={(e: FormEvent) => {
                  e.preventDefault();
                  if (customInstruction.trim()) void runTransform('custom', customInstruction);
                }}
              >
                <input
                  type="text"
                  maxLength={500}
                  value={customInstruction}
                  disabled={transforming}
                  placeholder={transforming ? 'Applying AI edit…' : 'Custom AI edit on selection…'}
                  aria-label="Custom AI instruction for highlighted selection"
                  onChange={(e) => setCustomInstruction(e.target.value)}
                />
                <button type="submit" disabled={transforming || !customInstruction.trim()}>
                  {transforming ? 'Working…' : 'Apply'}
                </button>
              </form>
            </div>
          )}

          <div className="chat-canvas-body">
            <TabsContent value="edit" className="chat-canvas-page">
              <textarea
                ref={editorRef}
                className="chat-canvas-textarea"
                aria-label="Canvas document content"
                value={activeDoc.content}
                onChange={(e) => handleContentChange(e.target.value)}
                onSelect={updateEditorSelection}
                onKeyUp={updateEditorSelection}
                onMouseUp={updateEditorSelection}
                placeholder="Write or refine your long-form study document here. Highlight any passage to ask AI to refine, expand, or simplify…"
              />
            </TabsContent>
            <TabsContent value="preview" className="chat-canvas-page">
              <div className="chat-canvas-preview">{previewElements}</div>
            </TabsContent>
          </div>

          {exportedLink && (
            <div className="chat-canvas-export-banner" role="status">
              <span>Saved cleanly.</span>
              <div className="chat-canvas-export-links">
                <button
                  type="button"
                  className="chat-link"
                  onClick={() =>
                    navigate(
                      exportedLink.route,
                      exportedLink.route.startsWith('notebooks/')
                        ? new URLSearchParams({ tab: 'artifacts' })
                        : undefined,
                    )
                  }
                >
                  {exportedLink.label}
                </button>
                {exportedLink.downloadUrl && (
                  <a href={exportedLink.downloadUrl} target="_blank" rel="noreferrer" className="chat-link">
                    Download PDF
                  </a>
                )}
              </div>
            </div>
          )}

          <footer className="chat-canvas-footer">
            <span className="chat-canvas-hint">
              Highlight any section to refine, expand, or simplify with AI.
            </span>
            <div className="chat-canvas-export-group">
              <button
                type="button"
                className="chat-pill-toggle"
                disabled={exporting !== null}
                onClick={() => void handleExport('artifact')}
              >
                <Icon name="folder" size={14} />
                <span>{exporting === 'artifact' ? 'Saving…' : 'Save to Artifacts'}</span>
              </button>
              <button
                type="button"
                className="chat-pill-toggle is-accent"
                disabled={exporting !== null}
                onClick={() => void handleExport('smartnotes')}
              >
                <Icon name="notes" size={14} />
                <span>{exporting === 'smartnotes' ? 'Saving…' : 'Save to SmartNotes'}</span>
              </button>
            </div>
          </footer>
        </>
      )}
      </Tabs>
    </aside>
  );
}
