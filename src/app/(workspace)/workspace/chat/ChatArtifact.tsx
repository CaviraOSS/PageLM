'use client';

import { useEffect, useId, useMemo, useRef, useState, type FormEvent } from 'react';
import ChatDataView, { parseChatData, type ChatData } from '../../_components/ChatDataView';
import { CitationList } from '../../_components/CitationLink';
import { Icon } from '../../_components/Icon';
import { ApiClientError, apiRequest, jsonInit, type ArtifactDetailItem } from '../../_components/workspace-api';
import { CHAT_DATA_LIMITS, chat_artifact_title } from '../../../../modules/workspace/chat-artifacts';
import { parse_diagram_artifact, type DiagramArtifactData } from '../../../../modules/workspace/contracts';
import { is_editable_widget, parse_widget_artifact, type WidgetArtifactData } from './p2-client-helpers';
import dynamic from 'next/dynamic';
import { WorkspaceRouteSkeleton } from '../../_components/LowResourceController';
import { chatArtifactRef, type ChatArtifactReference, type ChatExtendedArtifactKind } from './chat-protocol';

const DiagramView = dynamic(() => import('./DiagramView').then(mod => mod.DiagramView), {
  ssr: false,
  loading: () => <WorkspaceRouteSkeleton title="Loading interactive diagram…" />,
});
const DiagramEditor = dynamic(() => import('./DiagramView').then(mod => mod.DiagramEditor), {
  ssr: false,
  loading: () => <WorkspaceRouteSkeleton title="Loading diagram editor…" />,
});
const WidgetView = dynamic(() => import('./WidgetView').then(mod => mod.WidgetView), {
  ssr: false,
  loading: () => <WorkspaceRouteSkeleton title="Loading interactive widget…" />,
});
const WidgetEditor = dynamic(() => import('./WidgetView').then(mod => mod.WidgetEditor), {
  ssr: false,
  loading: () => <WorkspaceRouteSkeleton title="Loading widget editor…" />,
});

type Row = { key: number; cells: string[] };
type Grid = { columns: string[]; rows: Row[] };
type ParsedArtifactContent =
  | ChatData
  | { kind: 'diagram'; data: DiagramArtifactData }
  | { kind: 'widget'; data: WidgetArtifactData };

function kindLabel(kind: ChatExtendedArtifactKind) {
  if (kind === 'widget') return 'Interactive widget';
  if (kind === 'diagram') return 'Diagram';
  return kind === 'chart' ? 'Bar chart' : 'Table';
}

function parseArtifactPayload(kind: ChatExtendedArtifactKind, detail: ArtifactDetailItem | null): ParsedArtifactContent | null {
  if (!detail) return null;
  if (kind === 'widget') {
    const widget = parse_widget_artifact(detail.payload);
    return widget ? { kind: 'widget', data: widget } : null;
  }
  if (kind === 'diagram') {
    if (detail.kind !== 'mindmap') return null;
    const diagram = parse_diagram_artifact(detail.payload);
    return diagram ? { kind: 'diagram', data: diagram } : null;
  }
  if (detail.kind !== kind) return null;
  return parseChatData(kind, detail.payload);
}

function ArtifactEditor({ content, detail, stale, saving, onCancel, onSave }: {
  content: ChatData;
  detail: ArtifactDetailItem;
  stale: boolean;
  saving: boolean;
  onCancel: () => void;
  onSave: (title: string, data: ChatData['data']) => Promise<void>;
}) {
  const [title, setTitle] = useState(detail.title);
  const [grid, setGrid] = useState<Grid>(() => content.kind === 'chart'
    ? { columns: [content.data.categoryLabel, content.data.valueLabel], rows: content.data.points.map(({ label, value }, key) => ({ key, cells: [label, String(value)] })) }
    : { columns: content.data.columns, rows: content.data.rows.map((cells, key) => ({ key, cells })) });
  const [error, setError] = useState('');
  const titleInput = useRef<HTMLInputElement>(null);
  const nextRow = useRef(grid.rows.length);
  const chart = content.kind === 'chart';
  const maxRows = chart ? CHAT_DATA_LIMITS.chartRows : CHAT_DATA_LIMITS.tableRows;
  useEffect(() => { titleInput.current?.focus(); }, []);

  function submit(event: FormEvent) {
    event.preventDefault();
    if (saving || stale) return;
    const nextTitle = chat_artifact_title.safeParse(title);
    if (!nextTitle.success) { setError('Enter a title without markup.'); return; }
    const next = parseChatData(content.kind, chart
      ? { version: 1, categoryLabel: grid.columns[0], valueLabel: grid.columns[1],
          points: grid.rows.map(({ cells: [label, value] }) => ({ label, value: value.trim() ? Number(value) : NaN })) }
      : { version: 1, columns: grid.columns, rows: grid.rows.map(row => row.cells) });
    if (!next) {
      setError(chart
        ? 'Use plain text for labels and a number between −1 trillion and 1 trillion in each value cell.'
        : 'Use non-empty column headings and plain text without markup in the cells.');
      return;
    }
    setError('');
    void onSave(nextTitle.data, next.data);
  }

  return <form className="chat-data-editor" onSubmit={submit}>
    <fieldset disabled={saving}>
      <label className="chat-data-title-field">Title
        <input ref={titleInput} value={title} onChange={event => setTitle(event.target.value)} maxLength={CHAT_DATA_LIMITS.title} required />
      </label>
      <div className="chat-data-scroll" role="region" tabIndex={0} aria-label="Edit columns and data rows">
        <table className="chat-data-table chat-data-inputs">
          <caption className="chat-sr">Editable data</caption>
          <thead><tr>{grid.columns.map((column, index) => <th key={index} scope="col">
            <input aria-label={chart ? (index === 0 ? 'Category label' : 'Value label') : `Column ${index + 1} heading`}
              value={column} maxLength={CHAT_DATA_LIMITS.label} required onChange={event => {
                const value = event.target.value;
                setGrid(previous => ({ ...previous, columns: previous.columns.map((label, i) => i === index ? value : label) }));
              }} />
          </th>)}<th scope="col"><span className="chat-sr">Row actions</span></th></tr></thead>
          <tbody>{grid.rows.map((row, index) => <tr key={row.key}>
            {row.cells.map((cell, position) => {
              const numeric = chart && position === 1;
              return <td key={position}>
                <input type={numeric ? 'number' : 'text'} step={numeric ? 'any' : undefined}
                  aria-label={`Row ${index + 1}, ${grid.columns[position] || `column ${position + 1}`}`}
                  required={chart} maxLength={numeric ? undefined : chart ? CHAT_DATA_LIMITS.label : CHAT_DATA_LIMITS.cell}
                  value={cell} onChange={event => {
                    const value = event.target.value;
                    setGrid(previous => ({ ...previous, rows: previous.rows.map(item => item.key === row.key
                      ? { ...item, cells: item.cells.map((text, i) => i === position ? value : text) } : item) }));
                  }} />
              </td>;
            })}
            <td><button type="button" className="chat-data-remove" aria-label={`Remove row ${index + 1}`}
              disabled={grid.rows.length <= 1} onClick={() => setGrid(previous => ({ ...previous, rows: previous.rows.filter(item => item.key !== row.key) }))}>×</button></td>
          </tr>)}</tbody>
        </table>
      </div>
      <div className="chat-data-editor-actions">
        <button type="button" disabled={grid.rows.length >= maxRows} onClick={() => {
          const key = nextRow.current++;
          setGrid(previous => ({ ...previous, rows: [...previous.rows, { key, cells: previous.columns.map(() => '') }] }));
        }}>Add row</button>
        <div>
          <button type="button" onClick={onCancel}>Cancel</button>
          <button type="submit" className="chat-data-primary" disabled={stale}>{saving ? 'Saving…' : 'Save changes'}</button>
        </div>
      </div>
    </fieldset>
    {error && <p role="alert">{error}</p>}
  </form>;
}

function AttachedArtifact({
  id,
  kind,
  ephemeralChatId,
}: {
  id: string;
  kind: ChatExtendedArtifactKind;
  ephemeralChatId?: string;
}) {
  const headingId = useId();
  const editButton = useRef<HTMLButtonElement>(null);
  const restoreFocus = useRef(false);
  const [detail, setDetail] = useState<ArtifactDetailItem | null>(null);
  const [request, setRequest] = useState(0);
  const [loading, setLoading] = useState(true);
  const [editing, setEditing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [stale, setStale] = useState(false);
  const [error, setError] = useState('');
  const [status, setStatus] = useState('');
  const endpoint = ephemeralChatId
    ? `/chats/${encodeURIComponent(ephemeralChatId)}/artifacts/${encodeURIComponent(id)}`
    : kind === 'widget'
      ? `/chats/widgets/${encodeURIComponent(id)}`
      : `/api/v1/artifacts/${encodeURIComponent(id)}`;
  const label = kindLabel(kind);
  const content = useMemo(() => parseArtifactPayload(kind, detail), [detail, kind]);
  const widgetEditable = content?.kind === 'widget' && is_editable_widget(content.data);

  useEffect(() => {
    const controller = new AbortController();
    apiRequest<{ artifact: ArtifactDetailItem }>(endpoint, { signal: controller.signal }).then(({ artifact }) => {
      if (controller.signal.aborted) return;
      setDetail(artifact);
      setLoading(false);
    }).catch((err: unknown) => {
      if (controller.signal.aborted) return;
      setError(err instanceof ApiClientError && err.status === 404 ? `${label} no longer available.` : `Could not load the ${label.toLowerCase()}. `);
      setLoading(false);
    });
    return () => controller.abort();
  }, [endpoint, label, request]);

  useEffect(() => {
    if (!editing && !loading && restoreFocus.current) {
      editButton.current?.focus();
      restoreFocus.current = false;
    }
  }, [editing, loading]);

  function closeEditor() {
    restoreFocus.current = true;
    setEditing(false);
    setError('');
    setStale(false);
  }

  function reload() {
    closeEditor();
    setLoading(true);
    setDetail(null);
    setStatus('');
    setRequest(value => value + 1);
  }

  async function save(title: string, data: ParsedArtifactContent['data']) {
    if (!detail || saving || stale) return;
    setSaving(true);
    setError('');
    try {
      const { artifact } = await apiRequest<{ artifact: ArtifactDetailItem }>(
        endpoint, jsonInit({ title, content: data }, 'PATCH', { 'if-match': String(detail.revision) })
      );
      setDetail(artifact);
      closeEditor();
      setStatus('Changes saved.');
    } catch (err) {
      if (err instanceof ApiClientError && err.code === 'stale_revision') {
        setStale(true);
        setError('This artifact changed elsewhere. Reload the saved version before editing again.');
      } else {
        setError(err instanceof ApiClientError ? err.message : 'Could not save changes.');
      }
    } finally { setSaving(false); }
  }

  if (loading) return <p className="chat-data-note" role="status">Loading {label.toLowerCase()}…</p>;
  if (!detail || !content) return <div className="chat-data-note">
    <p role="status">{error || `${label} data is unavailable.`}</p>
    <button type="button" className="chat-link" onClick={reload}>Reload artifact</button>
  </div>;
  return <section className="chat-data-card" aria-labelledby={headingId}>
    <header className="chat-data-header">
      <div>
        <div className="chat-data-kind">
          {label} <span aria-hidden="true">·</span> {ephemeralChatId ? 'Temporary chat' : 'Saved to notebook'}
        </div>
        <h3 id={headingId}>{detail.title}</h3>
      </div>
      {!editing && !detail.notebookArchived && (kind !== 'widget' || widgetEditable) && <button type="button" className="chat-link" ref={editButton} onClick={() => { setEditing(true); setStatus(''); }}>
        <Icon name="edit" size={15} /> {kind === 'diagram' ? 'Edit diagram' : kind === 'widget' ? 'Edit widget' : 'Edit data'}
      </button>}
    </header>
    {editing ? <>
      {detail.citations.length > 0 && <p className="chat-data-note">Changing the {kind === 'diagram' ? 'diagram' : kind === 'widget' ? 'widget' : 'data'} removes this artifact’s citations, but keeps the answer’s citations.</p>}
      {content.kind === 'diagram'
        ? <DiagramEditor data={content.data} initialTitle={detail.title} stale={stale} saving={saving} onCancel={stale ? reload : closeEditor} onSave={save} />
        : content.kind === 'widget' && is_editable_widget(content.data)
          ? <WidgetEditor data={content.data} initialTitle={detail.title} stale={stale} saving={saving} onCancel={stale ? reload : closeEditor} onSave={save} />
          : content.kind === 'widget'
            ? <WidgetView title={detail.title} data={content.data} />
            : <ArtifactEditor content={content} detail={detail} stale={stale} saving={saving} onCancel={stale ? reload : closeEditor} onSave={save} />}
    </>
      : content.kind === 'diagram'
        ? <DiagramView title={detail.title} data={content.data} />
        : content.kind === 'widget'
          ? <WidgetView title={detail.title} data={content.data} />
          : <ChatDataView title={detail.title} content={content} />}
    {error && <div className="chat-data-error">
      <p role="alert">{error}</p>
      {stale && <button type="button" className="chat-link" onClick={reload}>Discard edits and reload</button>}
    </div>}
    {detail.notebookArchived && <p className="chat-data-note">This notebook is archived.</p>}
    {detail.citations.length > 0 && <div className="chat-data-citations"><CitationList citations={detail.citations} /></div>}
    <div className="chat-sr" role="status">{status}</div>
  </section>;
}

export default function ChatArtifact({ reference }: { reference: ChatArtifactReference }) {
  const artifact = chatArtifactRef(reference);
  if (!artifact) return null;
  if (!artifact.id) {
    const name = artifact.kind === 'widget' ? 'interactive widget' : artifact.kind === 'diagram' ? 'diagram' : artifact.kind === 'chart' ? 'bar chart' : 'table';
    return <p className="chat-data-note" role="status">No {name} is available for this answer.</p>;
  }
  return <AttachedArtifact key={artifact.id} id={artifact.id} kind={artifact.kind} ephemeralChatId={artifact.ephemeralChatId} />;
}
