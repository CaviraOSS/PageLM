'use client';

import { useCallback, useEffect, useState, type FormEvent } from 'react';
import Link from 'next/link';
import { Icon } from './Icon';
import { CitationList } from './CitationLink';
import ChatDataView, { parseChatData } from './ChatDataView';
import { registerTransientObjectUrl } from './LowResourceController';
import VirtualList from './VirtualList';
import { useWorkspace } from './WorkspaceProvider';
import {
  ARTIFACT_KIND_LABELS,
  ApiClientError,
  apiRequest,
  citationHref,
  formatShortDate,
  jsonInit,
  type ArtifactDetailItem,
  type ArtifactKind,
  type ArtifactSummaryItem,
} from './workspace-api';

const ALL_KINDS: ArtifactKind[] = [
  'smartnotes',
  'podcast',
  'mindmap',
  'flashcards',
  'exam',
  'quiz',
  'report',
  'video',
  'chart',
  'table',
];

const EDITABLE_KINDS = new Set<ArtifactKind>(['mindmap', 'report', 'video']);

function downloadBlob(filename: string, text: string, mime = 'text/plain;charset=utf-8') {
  const url = registerTransientObjectUrl(URL.createObjectURL(new Blob([text], { type: mime })));
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function slugOf(text: string): string {
  return text.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60) || 'artifact';
}

function exportArtifact(detail: ArtifactDetailItem) {
  if (detail.downloadUrl) {
    const link = document.createElement('a');
    link.href = detail.downloadUrl;
    link.download = slugOf(detail.title) + (detail.kind === 'smartnotes' ? '.pdf' : '.mp3');
    link.click();
    return;
  }
  const slug = slugOf(detail.title);
  const payload = detail.payload as Record<string, unknown> | null;
  if (detail.kind === 'mindmap' && payload && Array.isArray(payload.branches)) {
    const lines = ['# ' + String(payload.topic || detail.title), '', String(payload.summary || ''), ''];
    for (const branch of payload.branches as { title?: string; description?: string }[]) {
      lines.push('## ' + String(branch.title || ''), '', String(branch.description || ''), '');
    }
    downloadBlob(slug + '-mindmap.md', lines.join('\n'), 'text/markdown;charset=utf-8');
    return;
  }
  if (detail.kind === 'report' && payload && Array.isArray(payload.sections)) {
    const lines = ['# ' + String(payload.title || detail.title), ''];
    if (payload.subtitle) lines.push('_' + String(payload.subtitle) + '_', '');
    for (const section of payload.sections as { heading?: string; summary?: string; bullets?: string[] }[]) {
      lines.push('## ' + String(section.heading || ''), '', String(section.summary || ''), '');
      for (const b of section.bullets ?? []) lines.push('- ' + b);
      lines.push('');
    }
    downloadBlob(slug + '-report.md', lines.join('\n'), 'text/markdown;charset=utf-8');
    return;
  }
  if (detail.kind === 'video' && payload && Array.isArray(payload.slides)) {
    const lines = ['# ' + String(payload.title || detail.title), ''];
    (payload.slides as { title?: string; narration?: string; bullets?: string[] }[]).forEach((slide, i) => {
      lines.push('## Slide ' + (i + 1) + ': ' + String(slide.title || ''), '', String(slide.narration || ''), '');
      for (const b of slide.bullets ?? []) lines.push('- ' + b);
      lines.push('');
    });
    downloadBlob(slug + '-video.md', lines.join('\n'), 'text/markdown;charset=utf-8');
    return;
  }
  if (detail.kind === 'flashcards' && payload && Array.isArray(payload.cards)) {
    const rows = ['question,answer,tag'];
    const esc = (v: unknown) => {
      const text = String(v ?? '');
      const cell = /^\s*[=+\-@]|\r|\n/.test(text) ? "'" + text : text;
      return '"' + cell.replace(/"/g, '""') + '"';
    };
    for (const card of payload.cards as { question?: string; answer?: string; tag?: string }[]) {
      rows.push([esc(card.question), esc(card.answer), esc(card.tag)].join(','));
    }
    downloadBlob(slug + '-flashcards.csv', rows.join('\n'), 'text/csv;charset=utf-8');
    return;
  }
  downloadBlob(slug + '-' + detail.kind + '.json', JSON.stringify(detail.payload ?? detail, null, 2), 'application/json;charset=utf-8');
}

function PayloadPreview({ detail }: { detail: ArtifactDetailItem }) {
  if (detail.kind === 'chart' || detail.kind === 'table') {
    const content = parseChatData(detail.kind, detail.payload);
    return content ? <div className="artifact-preview-box">
      <ChatDataView title={detail.title} content={content} />
    </div> : <p className="artifact-muted">Data is unavailable.</p>;
  }
  const payload = detail.payload as Record<string, unknown> | null;
  if (detail.kind === 'smartnotes') {
    return (
      <div className="artifact-preview-box">
        <p className="artifact-muted">Saved SmartNotes PDF document.</p>
        {detail.downloadUrl && (
          <div className="artifact-preview-links">
            <a className="sp-btn sp-btn-primary" href={detail.downloadUrl} target="_blank" rel="noreferrer">
              <Icon name="file" size={14} /> Open PDF
            </a>
            <a className="sp-btn" href={detail.downloadUrl} download>
              <Icon name="download" size={14} /> Download PDF
            </a>
          </div>
        )}
      </div>
    );
  }
  if (detail.kind === 'podcast') {
    const script = payload?.script as { segments?: { spk: string; md: string }[] } | undefined;
    const turns = Array.isArray(script?.segments) ? script.segments : [];
    return (
      <div className="artifact-preview-box">
        {detail.downloadUrl && <audio className="artifact-audio" controls preload="metadata" src={detail.downloadUrl} />}
        {typeof payload?.summary === "string" && payload.summary && <p>{payload.summary}</p>}
        {turns.length > 0 && (
          <div className="artifact-turn-list">
            {turns.slice(0, 6).map((turn, i) => (
              <p key={i}><strong>{turn.spk}:</strong> {turn.md}</p>
            ))}
          </div>
        )}
      </div>
    );
  }
  if (detail.kind === 'mindmap' && payload) {
    const branches = Array.isArray(payload.branches) ? (payload.branches as { title?: string; description?: string }[]) : [];
    return (
      <div className="artifact-preview-box">
        {typeof payload.summary === "string" && <p>{payload.summary}</p>}
        <ul className="artifact-outline">
          {branches.map((branch, i) => (
            <li key={i}><strong>{branch.title}</strong><span>{branch.description}</span></li>
          ))}
        </ul>
      </div>
    );
  }
  if (detail.kind === 'flashcards' && payload) {
    const cards = Array.isArray(payload.cards) ? (payload.cards as { id?: string; question?: string; answer?: string; tag?: string }[]) : [];
    return (
      <div className="artifact-preview-box">
        <p className="artifact-muted">{cards.length} flashcard{cards.length === 1 ? "" : "s"} in this deck</p>
        <ul className="artifact-outline">
          {cards.slice(0, 10).map((card, i) => (
            <li key={card.id || i}><strong>{card.question}</strong><span>{card.answer}</span></li>
          ))}
        </ul>
      </div>
    );
  }
  if (detail.kind === 'quiz' && payload) {
    const items = Array.isArray(payload.items) ? (payload.items as { question?: string; explanation?: string }[]) : [];
    return (
      <div className="artifact-preview-box">
        <p className="artifact-muted">{items.length} quiz question{items.length === 1 ? "" : "s"}</p>
        <ol className="artifact-outline">
          {items.map((item, i) => (
            <li key={i}><strong>{item.question}</strong><span>{item.explanation}</span></li>
          ))}
        </ol>
      </div>
    );
  }
  if (detail.kind === 'report' && payload) {
    const sections = Array.isArray(payload.sections) ? (payload.sections as { heading?: string; summary?: string }[]) : [];
    return (
      <div className="artifact-preview-box">
        {typeof payload.subtitle === "string" && payload.subtitle && <p className="artifact-muted">{payload.subtitle}</p>}
        <ul className="artifact-outline">
          {sections.map((section, i) => (
            <li key={i}><strong>{section.heading}</strong><span>{section.summary}</span></li>
          ))}
        </ul>
      </div>
    );
  }
  if (detail.kind === 'video' && payload) {
    const slides = Array.isArray(payload.slides) ? (payload.slides as { title?: string; narration?: string }[]) : [];
    return (
      <div className="artifact-preview-box">
        <p className="artifact-muted">{slides.length} slide{slides.length === 1 ? "" : "s"}</p>
        <ol className="artifact-outline">
          {slides.map((slide, i) => (
            <li key={i}><strong>{slide.title}</strong><span>{slide.narration}</span></li>
          ))}
        </ol>
      </div>
    );
  }
  if (detail.kind === 'exam' && payload) {
    return (
      <div className="artifact-preview-box">
        <p className="artifact-muted">
          {String(payload.questionCount ?? 0)} questions ·{' '}
          {payload.difficulty ? String(payload.difficulty) : 'Topics covered'} ·{' '}
          {Number(payload.timeLimitSec || 0) > 0 ? Math.round(Number(payload.timeLimitSec) / 60) + 'm' : 'Untimed'} ·{' '}
          {String(payload.attempts ?? 0)} attempt{Number(payload.attempts) === 1 ? '' : 's'}
        </p>
      </div>
    );
  }
  return <p className="artifact-muted">Saved metadata available.</p>;
}

export default function SavedArtifactsPanel({
  notebookId,
  initialKind = '',
  readOnly = false,
  heading = 'Saved artifacts',
}: {
  notebookId?: string;
  initialKind?: ArtifactKind | '';
  readOnly?: boolean;
  heading?: string;
}) {
  const { ready, notebooks, navigate, toast } = useWorkspace();
  const [kind, setKind] = useState<ArtifactKind | ''>(initialKind);
  const [items, setItems] = useState<ArtifactSummaryItem[]>([]);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState('');

  const [selectedId, setSelectedId] = useState('');
  const [detail, setDetail] = useState<ArtifactDetailItem | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [detailError, setDetailError] = useState('');

  const [editingMeta, setEditingMeta] = useState(false);
  const [draftTitle, setDraftTitle] = useState('');
  const [draftDesc, setDraftDesc] = useState('');
  const [draftNotebookId, setDraftNotebookId] = useState('');
  const [editingContent, setEditingContent] = useState(false);
  const [draftContent, setDraftContent] = useState('');
  const [saving, setSaving] = useState(false);
  const [deleting, setDeleting] = useState(false);

  const loadList = useCallback(async (cursor?: string | null) => {
    if (!ready) return;
    if (cursor) setLoadingMore(true);
    else setLoading(true);
    setError('');
    try {
      const params = new URLSearchParams({ limit: '50' });
      if (notebookId) params.set('notebookId', notebookId);
      if (kind) params.set('kind', kind);
      if (cursor) params.set('cursor', cursor);
      const data = await apiRequest<{ ok: true; items: ArtifactSummaryItem[]; nextCursor: string | null }>(
        '/api/v1/artifacts?' + params.toString()
      );
      setItems(prev => (cursor ? [...prev, ...data.items] : data.items));
      setNextCursor(data.nextCursor ?? null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not load saved artifacts.');
    } finally {
      setLoading(false);
      setLoadingMore(false);
    }
  }, [ready, notebookId, kind]);

  useEffect(() => {
    void loadList();
  }, [loadList]);

  const openDetail = useCallback(async (id: string) => {
    setSelectedId(id);
    setDetailLoading(true);
    setDetailError('');
    setEditingMeta(false);
    setEditingContent(false);
    try {
      const data = await apiRequest<{ ok: true; artifact: ArtifactDetailItem }>('/api/v1/artifacts/' + encodeURIComponent(id));
      setDetail(data.artifact);
      setDraftTitle(data.artifact.title);
      setDraftDesc(data.artifact.description);
      setDraftNotebookId(data.artifact.notebookId);
      setDraftContent(data.artifact.payload ? JSON.stringify(data.artifact.payload, null, 2) : '');
    } catch (err) {
      setDetail(null);
      setDetailError(err instanceof Error ? err.message : 'Could not load artifact details.');
    } finally {
      setDetailLoading(false);
    }
  }, []);

  const saveMetadata = async (event: FormEvent) => {
    event.preventDefault();
    if (!detail || saving) return;
    setSaving(true);
    setDetailError('');
    try {
      const body: Record<string, unknown> = {
        title: draftTitle.trim(),
        description: draftDesc,
        revision: detail.revision,
      };
      if (draftNotebookId && draftNotebookId !== detail.notebookId) body.notebookId = draftNotebookId;
      const res = await apiRequest<{ ok: true; artifact: ArtifactDetailItem }>(
        '/api/v1/artifacts/' + encodeURIComponent(detail.id),
        jsonInit(body, 'PATCH', { 'if-match': String(detail.revision) })
      );
      setDetail(res.artifact);
      setDraftTitle(res.artifact.title);
      setDraftDesc(res.artifact.description);
      setDraftNotebookId(res.artifact.notebookId);
      setEditingMeta(false);
      if (notebookId && res.artifact.notebookId !== notebookId) {
        setItems(prev => prev.filter(item => item.id !== detail.id));
        setDetail(null);
        setSelectedId('');
      } else {
        setItems(prev => prev.map(item => item.id === detail.id ? { ...item, title: res.artifact.title, description: res.artifact.description, notebookId: res.artifact.notebookId, revision: res.artifact.revision, updatedAt: res.artifact.updatedAt } : item));
      }
      toast('Artifact updated.');
    } catch (err) {
      if (err instanceof ApiClientError && err.code === 'stale_revision') {
        setDetailError('Artifact changed elsewhere. Reloading latest version.');
        void openDetail(detail.id);
      } else {
        setDetailError(err instanceof Error ? err.message : 'Could not update artifact.');
      }
    } finally {
      setSaving(false);
    }
  };

  const saveContent = async (event: FormEvent) => {
    event.preventDefault();
    if (!detail || saving) return;
    let parsed: unknown;
    try {
      parsed = JSON.parse(draftContent);
    } catch {
      setDetailError('Content must be valid JSON matching this artifact schema.');
      return;
    }
    setSaving(true);
    setDetailError('');
    try {
      const res = await apiRequest<{ ok: true; artifact: ArtifactDetailItem }>(
        '/api/v1/artifacts/' + encodeURIComponent(detail.id),
        jsonInit({ content: parsed, revision: detail.revision }, 'PATCH', { 'if-match': String(detail.revision) })
      );
      setDetail(res.artifact);
      setDraftContent(JSON.stringify(res.artifact.payload, null, 2));
      setEditingContent(false);
      setItems(prev => prev.map(item => item.id === detail.id ? { ...item, revision: res.artifact.revision, updatedAt: res.artifact.updatedAt } : item));
      toast('Artifact content saved.');
    } catch (err) {
      setDetailError(err instanceof Error ? err.message : 'Could not save artifact content.');
    } finally {
      setSaving(false);
    }
  };

  const removeArtifact = async (target: ArtifactDetailItem) => {
    if (deleting || !window.confirm(`Delete “${target.title}” from saved artifacts?`)) return;
    setDeleting(true);
    setDetailError('');
    try {
      const res = await apiRequest<{ ok: true; removed: boolean; tombstoned: boolean }>(
        '/api/v1/artifacts/' + encodeURIComponent(target.id),
        { method: 'DELETE', headers: { 'if-match': String(target.revision) } }
      );
      setItems(prev => prev.filter(item => item.id !== target.id));
      setDetail(null);
      setSelectedId('');
      toast(res.tombstoned ? 'Removed from saved artifacts (attempt history kept).' : 'Artifact deleted.');
    } catch (err) {
      setDetailError(err instanceof Error ? err.message : 'Could not delete artifact.');
    } finally {
      setDeleting(false);
    }
  };

  const activeNotebooks = notebooks.filter(nb => !nb.archivedAt);
  const notebookName = (id: string) => notebooks.find(nb => nb.id === id)?.title || 'Notebook';

  return (
    <section className="artifacts-panel" aria-label={heading} data-saved-artifacts="">
      <div className="artifacts-head">
        <div>
          <h3>{heading}</h3>
          <p className="artifact-muted">Inspect, edit, export, or remove saved outputs across all study tools.</p>
        </div>
        <button type="button" className="sp-btn" onClick={() => void loadList()} disabled={loading}>
          Refresh
        </button>
      </div>

      <div className="artifacts-filters" role="group" aria-label="Filter artifacts by type">
        <button
          type="button"
          className={"sp-pill" + (kind === "" ? " active" : "")}
          aria-pressed={kind === ""}
          onClick={() => setKind('')}
        >
          All
        </button>
        {ALL_KINDS.map(entry => (
          <button
            key={entry}
            type="button"
            className={"sp-pill" + (kind === entry ? " active" : "")}
            aria-pressed={kind === entry}
            onClick={() => setKind(entry)}
          >
            {ARTIFACT_KIND_LABELS[entry]}
          </button>
        ))}
      </div>

      {error && <p className="source-picker-error" role="alert">{error}</p>}

      <div className={"artifacts-layout" + (selectedId ? " has-detail" : "")}>
        <div className="artifacts-list-col">
          {loading ? (
            <p className="artifact-muted" role="status">Loading saved artifacts…</p>
          ) : items.length === 0 ? (
            <div className="artifact-empty">
              <Icon name="studio" size={20} />
              <p>No saved artifacts yet{kind ? " for " + ARTIFACT_KIND_LABELS[kind] : ""}.</p>
            </div>
          ) : (
            <VirtualList
              as="ul"
              className="artifacts-list"
              items={items}
              getKey={item => item.id}
              estimateSize={72}
              threshold={20}
              maxHeight={460}
              renderItem={item => (
                <button
                  type="button"
                  className={"artifact-row" + (selectedId === item.id ? " active" : "")}
                  aria-pressed={selectedId === item.id}
                  data-artifact-id={item.id}
                  onClick={() => void openDetail(item.id)}
                >
                  <div className="artifact-row-top">
                    <span className="sp-tag">{ARTIFACT_KIND_LABELS[item.kind]}</span>
                    <span className="artifact-row-date">{formatShortDate(item.updatedAt)}</span>
                  </div>
                  <strong className="artifact-row-title">{item.title}</strong>
                  <span className="artifact-row-meta">
                    {!notebookId && <>{notebookName(item.notebookId)} · </>}
                    {item.provenance === 'recorded' ? 'Recorded' : 'Legacy'}
                    {item.sources.length > 0 && <> · {item.sources.length} source{item.sources.length === 1 ? '' : 's'}</>}
                    {item.citationCount > 0 && <> · {item.citationCount} citation{item.citationCount === 1 ? '' : 's'}</>}
                  </span>
                </button>
              )}
            />
          )}
          {nextCursor && (
            <button
              type="button"
              className="sp-btn"
              disabled={loadingMore}
              onClick={() => void loadList(nextCursor)}
            >
              {loadingMore ? 'Loading…' : 'Load more'}
            </button>
          )}
        </div>

        {selectedId && (
          <div className="artifact-detail-col" role="region" aria-label="Artifact details">
            {detailLoading ? (
              <p className="artifact-muted" role="status">Loading details…</p>
            ) : detail ? (
              <div className="artifact-detail-card">
                <div className="artifact-detail-head">
                  <div>
                    <div className="artifact-row-top">
                      <span className="sp-tag sp-tag-accent">{ARTIFACT_KIND_LABELS[detail.kind]}</span>
                      <span className="sp-tag">{detail.provenance === "recorded" ? "Recorded provenance" : "Legacy"}</span>
                      <span className="artifact-row-date">Rev {detail.revision} · {formatShortDate(detail.updatedAt)}</span>
                    </div>
                    <h4>{detail.title}</h4>
                    {detail.description && <p className="artifact-desc">{detail.description}</p>}
                  </div>
                  <button
                    type="button"
                    className="sp-btn"
                    aria-label="Close artifact details"
                    onClick={() => { setSelectedId(''); setDetail(null); }}
                  >
                    <Icon name="close" size={14} />
                  </button>
                </div>

                {detailError && <p className="source-picker-error" role="alert">{detailError}</p>}

                <div className="artifact-detail-actions">
                  <button type="button" className="sp-btn sp-btn-primary" onClick={() => exportArtifact(detail)}>
                    <Icon name="download" size={14} /> Export
                  </button>
                  {detail.kind === 'exam' && typeof (detail.payload as { examId?: unknown } | null)?.examId === 'string' && (
                    <button type="button" className="sp-btn" onClick={() => navigate('exam', new URLSearchParams({ exam: (detail.payload as { examId: string }).examId }))}>
                      Open ExamLab
                    </button>
                  )}
                  {!readOnly && (
                    <>
                      <button type="button" className="sp-btn" onClick={() => { setEditingMeta(v => !v); setEditingContent(false); }}>
                        {editingMeta ? 'Cancel edit' : 'Rename / Edit'}
                      </button>
                      {EDITABLE_KINDS.has(detail.kind) && (
                        <button type="button" className="sp-btn" onClick={() => { setEditingContent(v => !v); setEditingMeta(false); }}>
                          {editingContent ? 'Cancel content' : 'Edit content'}
                        </button>
                      )}
                      <button
                        type="button"
                        className="sp-btn sp-btn-danger"
                        disabled={deleting}
                        onClick={() => void removeArtifact(detail)}
                      >
                        <Icon name="trash" size={14} /> {deleting ? "Deleting…" : "Delete"}
                      </button>
                    </>
                  )}
                </div>

                {editingMeta && !readOnly && (
                  <form className="artifact-edit-form" onSubmit={event => void saveMetadata(event)}>
                    <label>
                      <span>Title</span>
                      <input
                        type="text"
                        required
                        maxLength={120}
                        value={draftTitle}
                        onChange={event => setDraftTitle(event.target.value)}
                      />
                    </label>
                    <label>
                      <span>Description</span>
                      <textarea
                        rows={2}
                        maxLength={2000}
                        value={draftDesc}
                        onChange={event => setDraftDesc(event.target.value)}
                      />
                    </label>
                    {activeNotebooks.length > 1 && (
                      <label>
                        <span>Notebook</span>
                        <select value={draftNotebookId} onChange={event => setDraftNotebookId(event.target.value)}>
                          {activeNotebooks.map(nb => (
                            <option key={nb.id} value={nb.id}>{nb.title}</option>
                          ))}
                        </select>
                      </label>
                    )}
                    <div className="artifact-edit-actions">
                      <button type="submit" className="sp-btn sp-btn-primary" disabled={saving}>
                        {saving ? 'Saving…' : 'Save changes'}
                      </button>
                    </div>
                  </form>
                )}

                {editingContent && !readOnly && EDITABLE_KINDS.has(detail.kind) && (
                  <form className="artifact-edit-form" onSubmit={event => void saveContent(event)}>
                    <label>
                      <span>Structured content (JSON)</span>
                      <textarea
                        rows={10}
                        value={draftContent}
                        onChange={event => setDraftContent(event.target.value)}
                      />
                    </label>
                    <div className="artifact-edit-actions">
                      <button type="submit" className="sp-btn sp-btn-primary" disabled={saving}>
                        {saving ? 'Saving…' : 'Save content'}
                      </button>
                    </div>
                  </form>
                )}

                <PayloadPreview detail={detail} />

                {Object.keys(detail.config.settings ?? {}).length > 0 && (
                  <div className="artifact-section">
                    <h5>Generation settings</h5>
                    <div className="artifact-settings-grid">
                      {Object.entries(detail.config.settings).map(([k, v]) => (
                        <span key={k} className="sp-tag">{k}: {Array.isArray(v) ? v.join(", ") : String(v)}</span>
                      ))}
                    </div>
                  </div>
                )}

                {detail.sources.length > 0 && (
                  <div className="artifact-section">
                    <h5>Linked sources</h5>
                    <ul className="artifact-sources-list">
                      {detail.sources.map(src => (
                        <li key={src.id}>
                          {src.available
                            ? <Link href={citationHref(src.id)} className="sp-link">{src.filename}</Link>
                            : <span className="artifact-muted">{src.filename} (removed)</span>}
                          <span className={"sp-tag" + (src.available ? "" : " sp-tag-warn")}>{src.available ? "Available" : "Unavailable"}</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}

                <CitationList citations={detail.citations} />
              </div>
            ) : (
              <p className="source-picker-error" role="alert">{detailError || "Artifact unavailable."}</p>
            )}
          </div>
        )}
      </div>
    </section>
  );
}
