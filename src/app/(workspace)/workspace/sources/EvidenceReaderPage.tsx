'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { Icon } from '../../_components/Icon';
import Link from 'next/link';
import { MotionConfig } from 'motion/react';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '../../_components/ui-kit/components/motion/tabs';
import { useWorkspace } from '../../_components/WorkspaceProvider';
import {
  ApiClientError,
  apiRequest,
  formatShortDate,
  type SourceEvidenceResponse,
} from '../../_components/workspace-api';
import EvidencePdfCanvas from './EvidencePdfCanvas';
import './source-workspace.css';

type AnnotationColor = 'yellow' | 'green' | 'blue' | 'pink' | 'purple';
type SourceAnnotation = {
  id: string;
  sourceId: string;
  kind: 'highlight' | 'note';
  color: AnnotationColor;
  page: number | null;
  segment: number | null;
  startChar: number | null;
  endChar: number | null;
  quote: string;
  note: string;
  createdAt: number;
  updatedAt: number;
};

type CredibilitySignal = { id: string; label: string; detail: string; state: 'supporting' | 'neutral' | 'missing'; weight: number };
type SourceInsight = {
  sourceId: string;
  filename: string;
  contentSha256: string | null;
  ocr: { status: string; engine: string | null; lowTextPages: number[]; ocrPages: number[]; detail: string };
  meta: Record<string, unknown>;
  credibility: { heuristic: true; disclaimer: string; level: 'limited' | 'moderate' | 'stronger'; score: number; signals: CredibilitySignal[] };
  tags: { tag: string; kind: 'auto' | 'user' }[];
  duplicateWarnings: { sourceId: string; filename: string; kind: 'exact' | 'near'; similarity: number }[];
  annotations: number;
  versions: number;
  revision: number;
};

type VersionSummary = {
  id: string;
  revision: number;
  filename: string;
  mime: string | null;
  bytes: number;
  pageCount: number | null;
  diff: {
    fromRevision: number | null;
    toRevision: number;
    addedChars: number;
    removedChars: number;
    addedSegments: number;
    removedSegments: number;
    changedSegments: number;
    summary: string;
    addedExcerpt: string | null;
    removedExcerpt: string | null;
  };
  charCount: number;
  segmentCount: number;
  textPreview: string;
  createdAt: number;
};

type VersionSnapshot = VersionSummary & {
  segments: { segment: number; page: number | null; label: string | null; text: string }[];
  text: string;
};

const COLOR_HEX: Record<AnnotationColor, string> = {
  yellow: '#f2d675',
  green: '#8fd6a8',
  blue: '#8fb7f2',
  pink: '#f2a1c0',
  purple: '#c3a8f2',
};

const COLORS: AnnotationColor[] = ['yellow', 'green', 'blue', 'pink', 'purple'];

const READER_CSS = `
.evx-sections { display: grid; gap: 12px; margin-top: 14px; min-width: 0; }
.evx-panel { border: 1px solid #29292f; background: #08080a; border-radius: 12px; padding: clamp(12px, 2vw, 18px); display: grid; gap: 12px; min-width: 0; }
.evx-panel-head { display: flex; align-items: flex-start; justify-content: space-between; flex-wrap: wrap; gap: 8px 12px; }
.evx-panel-head h3 { margin: 0; font-size: 15px; font-weight: 600; color: #ececf1; }
.evx-panel-head p { margin: 3px 0 0; color: #a5a5ae; font-size: 12px; line-height: 1.45; }
.evx-grid { display: grid; gap: 10px; grid-template-columns: minmax(0, 1.15fr) minmax(0, .85fr); align-items: start; }
.evx-form { display: grid; gap: 9px; min-width: 0; }
.evx-form-row { display: grid; gap: 8px; grid-template-columns: repeat(auto-fit, minmax(min(100%, 110px), 1fr)); min-width: 0; }
.evx-field { display: grid; gap: 5px; font-size: 12px; color: #c1d0ff; min-width: 0; text-align: start; }
.evx-field input, .evx-field select, .evx-field textarea { width: 100%; box-sizing: border-box; border: 1px solid #29292f; border-radius: 8px; background: #0f0f13; color: #e8e8ea; font: inherit; padding: 8px 9px; min-width: 0; }
.evx-field textarea { min-height: 66px; resize: vertical; }
.evx-field input:focus-visible, .evx-field select:focus-visible, .evx-field textarea:focus-visible, .evx-panel button:focus-visible, .evx-panel a:focus-visible { outline: 2px solid #a9bdf8; outline-offset: 2px; }
.evx-actions { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; }
.evx-colors { display: flex; gap: 6px; align-items: center; flex-wrap: wrap; }
.evx-color { width: 26px; height: 26px; border-radius: 999px; border: 2px solid transparent; cursor: pointer; padding: 0; }
.evx-color[aria-pressed="true"] { border-color: #e8e8ea; box-shadow: 0 0 0 2px #171d2c; }
.evx-notice { border: 1px solid #29292f; border-radius: 9px; background: #0e0e12; padding: 8px 10px; font-size: 12px; line-height: 1.5; color: #c3c3cc; }
.evx-notice.warn { border-color: #54452f; background: #16120c; color: #f0c593; }
.evx-notice.error { border-color: #5a2c2f; background: #180d0f; color: #f9aaae; }
.evx-notice.good { border-color: #2f4a3d; background: #0c1511; color: #a5d5bb; }
.evx-list { list-style: none; padding: 0; margin: 0; display: grid; gap: 9px; }
.evx-annotation { border: 1px solid #26262d; border-left: 3px solid #f2d675; border-radius: 9px; background: #0b0b0e; padding: 10px; display: grid; gap: 6px; }
.evx-annotation-quote { margin: 0; font-size: 13px; line-height: 1.5; color: #e2e2e8; white-space: pre-wrap; overflow-wrap: anywhere; }
.evx-annotation-note { margin: 0; font-size: 13px; line-height: 1.5; color: #c5c5cf; white-space: pre-wrap; overflow-wrap: anywhere; }
.evx-meta { display: flex; flex-wrap: wrap; gap: 5px 9px; align-items: center; color: #9a9aa5; font-size: 12px; }
.evx-tag { display: inline-flex; align-items: center; gap: 4px; border-radius: 999px; border: 1px solid #2a2a33; background: #101015; padding: 2px 7px; font-size: 11px; color: #c5c5cf; }
.evx-tag.auto { border-style: dashed; color: #a9b2cb; }
.evx-tag button { border: 0; background: none; color: #8f8f9a; padding: 0; line-height: 1; font-size: 12px; cursor: pointer; }
.evx-tag button:hover { color: #f9aaae; }
.evx-signal { display: grid; grid-template-columns: minmax(0, 1fr) auto; gap: 4px 10px; padding: 7px 0; border-bottom: 1px solid #1c1c22; font-size: 12px; }
.evx-signal:last-child { border-bottom: 0; }
.evx-signal strong { font-size: 12px; color: #e2e2e8; }
.evx-signal p { margin: 2px 0 0; color: #a5a5ae; line-height: 1.45; }
.evx-signal-state { font-size: 11px; white-space: nowrap; color: #a5a5ae; }
.evx-signal-state.supporting { color: #a5d5bb; }
.evx-signal-state.neutral { color: #c1d0ff; }
.evx-version { border: 1px solid #26262d; border-radius: 9px; background: #0b0b0e; padding: 10px; display: grid; gap: 6px; }
.evx-version pre { margin: 0; padding: 9px; border-radius: 8px; background: #060608; border: 1px solid #202027; font-size: 12px; line-height: 1.5; color: #d0d0d9; white-space: pre-wrap; overflow-wrap: anywhere; max-height: 300px; overflow: auto; }
.evx-badge { display: inline-flex; align-items: center; border: 1px solid #30303a; border-radius: 999px; padding: 2px 7px; font-size: 11px; color: #b8b8c3; white-space: nowrap; }
.evx-badge.accent { border-color: #3b4662; background: #141b2a; color: #c1d0ff; }
.evx-badge.good { border-color: #2f4a3d; background: #0e1814; color: #a5d5bb; }
.evx-badge.warn { border-color: #54452f; background: #1a150e; color: #f0c593; }
.evx-btn { display: inline-flex; align-items: center; gap: 6px; border: 1px solid #29292f; border-radius: 8px; background: #0b0b0e; color: #e8e8eb; font-size: 12px; padding: 6px 9px; text-decoration: none; cursor: pointer; }
.evx-btn:hover:not(:disabled) { background: #18181e; border-color: #494954; }
.evx-btn:disabled { opacity: .55; cursor: not-allowed; }
.evx-btn.primary { background: #192136; border-color: #3d4a6c; color: #dce5ff; }
.evx-btn.danger { color: #f9aaae; }
@media (max-width: 820px) {
  .evx-grid { grid-template-columns: minmax(0, 1fr); }
}
`;

function HighlightedText({ text, span }: { text: string; span: { start: number; end: number } | null }) {
  const markRef = useRef<HTMLElement>(null);
  useEffect(() => {
    if (markRef.current && typeof markRef.current.scrollIntoView === 'function' && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
      markRef.current.scrollIntoView({ block: 'center', behavior: 'smooth' });
    }
  }, [text, span?.start, span?.end]);

  if (!span || span.start < 0 || span.end <= span.start || span.end > text.length) {
    return <pre className="evidence-text-body">{text}</pre>;
  }
  const before = text.slice(0, span.start);
  const match = text.slice(span.start, span.end);
  const after = text.slice(span.end);
  return (
    <pre className="evidence-text-body">
      {before}
      <mark ref={markRef} className="evidence-highlight" data-evidence-highlight="">{match}</mark>
      {after}
    </pre>
  );
}

export default function EvidenceReaderPage({ sourceId }: { sourceId: string }) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { ready, navigate, toast, prefs, lite } = useWorkspace();

  const chunkParam = searchParams.get('chunk') || '';
  const pageParam = searchParams.get('page') || '';
  const segmentParam = searchParams.get('segment') || '';

  const [evidence, setEvidence] = useState<SourceEvidenceResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [unavailable, setUnavailable] = useState(false);
  const [error, setError] = useState('');
  const [retry, setRetry] = useState(0);

  const [annotations, setAnnotations] = useState<SourceAnnotation[]>([]);
  const [featuresTick, setFeaturesTick] = useState(0);
  const [insight, setInsight] = useState<SourceInsight | null>(null);
  const [versions, setVersions] = useState<VersionSummary[]>([]);
  const [snapshot, setSnapshot] = useState<VersionSnapshot | null>(null);
  const [snapshotBusy, setSnapshotBusy] = useState<number | null>(null);
  const [featureError, setFeatureError] = useState('');

  const [kind, setKind] = useState<'highlight' | 'note'>('highlight');
  const [color, setColor] = useState<AnnotationColor>('yellow');
  const [quote, setQuote] = useState('');
  const [note, setNote] = useState('');
  const [anchorPage, setAnchorPage] = useState('');
  const [anchorSegment, setAnchorSegment] = useState('');
  const [startOffset, setStartOffset] = useState('');
  const [endOffset, setEndOffset] = useState('');
  const [savingAnnotation, setSavingAnnotation] = useState(false);
  const [editingId, setEditingId] = useState('');
  const [editNote, setEditNote] = useState('');
  const [tagDraft, setTagDraft] = useState('');
  const [updatingVersion, setUpdatingVersion] = useState(false);
  const versionInput = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!ready) return;
    const controller = new AbortController();
    setLoading(true);
    setEvidence(null);
    setUnavailable(false);
    setError('');
    const query = new URLSearchParams();
    if (chunkParam) query.set('chunkId', chunkParam);
    else if (pageParam) query.set('page', pageParam);
    else if (segmentParam) query.set('segment', segmentParam);
    void apiRequest<SourceEvidenceResponse>(
      '/api/v1/sources/' + encodeURIComponent(sourceId) + '/evidence?' + query.toString(),
      { signal: controller.signal }
    ).then(data => {
      if (!controller.signal.aborted) setEvidence(data);
    }, err => {
      if (controller.signal.aborted) return;
      if (err instanceof ApiClientError && (err.status === 404 || err.status === 401 || err.status === 403)) setUnavailable(true);
      else setError(err instanceof Error ? err.message : 'Could not load source evidence.');
    }).finally(() => {
      if (!controller.signal.aborted) setLoading(false);
    });
    return () => controller.abort();
  }, [ready, retry, sourceId, chunkParam, pageParam, segmentParam]);

  useEffect(() => {
    if (!ready) return;
    let active = true;
    void apiRequest<{ ok: true; items: SourceAnnotation[] }>('/api/v1/sources/' + encodeURIComponent(sourceId) + '/annotations')
      .then(data => { if (active) setAnnotations(Array.isArray(data.items) ? data.items : []); })
      .catch(err => { if (active && !(err instanceof ApiClientError && err.status === 404)) setFeatureError(err instanceof Error ? err.message : 'Could not load annotations.'); });
    void apiRequest<{ ok: true; insight: SourceInsight }>('/api/v1/sources/' + encodeURIComponent(sourceId) + '/insights')
      .then(data => { if (active) setInsight(data.insight); })
      .catch(() => {});
    void apiRequest<{ ok: true; items: VersionSummary[] }>('/api/v1/sources/' + encodeURIComponent(sourceId) + '/versions')
      .then(data => { if (active) setVersions(Array.isArray(data.items) ? data.items : []); })
      .catch(() => {});
    return () => { active = false; };
  }, [ready, sourceId, retry, featuresTick]);

  useEffect(() => {
    if (!evidence) return;
    if (evidence.anchor.kind === 'page') {
      setAnchorPage(String(evidence.anchor.page));
      setAnchorSegment('');
      setStartOffset('');
      setEndOffset('');
      if (!quote && evidence.excerpt) setQuote(evidence.excerpt.slice(0, 600));
    } else {
      setAnchorPage('');
      setAnchorSegment(String(evidence.anchor.segment));
      setStartOffset(evidence.span ? String(evidence.span.start) : '');
      setEndOffset(evidence.span ? String(evidence.span.end) : '');
      if (!quote && evidence.span) setQuote(evidence.segment.text.slice(evidence.span.start, evidence.span.end).slice(0, 600));
    }
    // Only reset anchor defaults when the cited evidence changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [evidence?.source.id, evidence?.anchor.kind, evidence?.anchor.kind === 'page' ? evidence?.anchor.page : undefined, evidence?.anchor.kind === 'text' ? evidence?.anchor.segment : undefined]);

  const reloadFeatures = useCallback(() => setFeaturesTick(value => value + 1), []);

  const handlePageChange = (nextPage: number) => {
    router.replace('/workspace/sources/' + encodeURIComponent(sourceId) + '?page=' + nextPage, { scroll: false });
  };

  const isPdfPage =
    !!evidence &&
    evidence.source.hasOriginal &&
    evidence.anchor.kind === 'page' &&
    (evidence.source.mime === 'application/pdf' || evidence.source.filename.toLowerCase().endsWith('.pdf'));

  const copyExcerpt = async () => {
    const text = evidence?.excerpt || evidence?.segment.text || '';
    if (!text) return;
    try {
      await navigator.clipboard.writeText(text);
      toast('Excerpt copied.');
    } catch {
      toast('Could not copy excerpt.');
    }
  };

  const anchorTitle = evidence
    ? evidence.anchor.kind === 'page'
      ? 'Page ' + evidence.anchor.page + (evidence.source.pageCount ? ' of ' + evidence.source.pageCount : '')
      : 'Extracted text'
    : 'Evidence reader';

  const saveAnnotation = async () => {
    if (savingAnnotation) return;
    setFeatureError('');
    const page = anchorPage.trim() ? Number(anchorPage) : null;
    const segment = anchorSegment.trim() ? Number(anchorSegment) : null;
    if (page === null && segment === null) { setFeatureError('Choose a page or segment anchor.'); return; }
    if (page !== null && segment !== null) { setFeatureError('Use either a page or a segment anchor, not both.'); return; }
    if (!quote.trim() && !note.trim() && !(startOffset && endOffset)) { setFeatureError('Add a quote, note, or offsets for the annotation.'); return; }
    setSavingAnnotation(true);
    try {
      const body: Record<string, unknown> = { kind, color, ...(quote.trim() ? { quote: quote.trim() } : {}), ...(note.trim() ? { note: note.trim() } : {}) };
      if (page !== null) body.page = page;
      if (segment !== null) body.segment = segment;
      if (startOffset.trim() || endOffset.trim()) {
        body.startChar = Number(startOffset);
        body.endChar = Number(endOffset);
      }
      await apiRequest('/api/v1/sources/' + encodeURIComponent(sourceId) + '/annotations', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(body),
      });
      setNote('');
      setQuote('');
      toast(kind === 'note' ? 'Annotation note saved.' : 'Highlight saved.');
      reloadFeatures();
    } catch (err) {
      setFeatureError(err instanceof Error ? err.message : 'Could not save annotation.');
    } finally {
      setSavingAnnotation(false);
    }
  };

  const saveEditedNote = async (annotation: SourceAnnotation) => {
    try {
      await apiRequest('/api/v1/sources/' + encodeURIComponent(sourceId) + '/annotations/' + encodeURIComponent(annotation.id), {
        method: 'PATCH',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ note: editNote }),
      });
      setEditingId('');
      toast('Annotation updated.');
      reloadFeatures();
    } catch (err) {
      setFeatureError(err instanceof Error ? err.message : 'Could not update annotation.');
    }
  };

  const deleteAnnotation = async (annotation: SourceAnnotation) => {
    try {
      await apiRequest('/api/v1/sources/' + encodeURIComponent(sourceId) + '/annotations/' + encodeURIComponent(annotation.id), { method: 'DELETE' });
      setAnnotations(current => current.filter(item => item.id !== annotation.id));
      toast('Annotation removed.');
      reloadFeatures();
    } catch (err) {
      setFeatureError(err instanceof Error ? err.message : 'Could not delete annotation.');
    }
  };

  const jumpToAnnotation = (annotation: SourceAnnotation) => {
    if (annotation.page !== null) router.replace('/workspace/sources/' + encodeURIComponent(sourceId) + '?page=' + annotation.page, { scroll: false });
    else if (annotation.segment !== null) router.replace('/workspace/sources/' + encodeURIComponent(sourceId) + '?segment=' + annotation.segment, { scroll: false });
    else router.replace('/workspace/sources/' + encodeURIComponent(sourceId), { scroll: false });
    window.setTimeout(() => {
      document.querySelector('[data-annotation-list]')?.scrollIntoView({ block: 'start', behavior: 'smooth' });
    }, 80);
  };

  const addTag = async () => {
    const tag = tagDraft.trim();
    if (!tag) return;
    try {
      const data = await apiRequest<{ ok: true; tags: { tag: string; kind: 'auto' | 'user' }[] }>('/api/v1/sources/' + encodeURIComponent(sourceId) + '/tags', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ tag }),
      });
      setInsight(current => current ? { ...current, tags: data.tags } : current);
      setTagDraft('');
    } catch (err) {
      setFeatureError(err instanceof Error ? err.message : 'Could not add tag.');
    }
  };

  const removeTag = async (tag: string) => {
    try {
      const data = await apiRequest<{ ok: true; tags: { tag: string; kind: 'auto' | 'user' }[] }>(
        '/api/v1/sources/' + encodeURIComponent(sourceId) + '/tags?tag=' + encodeURIComponent(tag),
        { method: 'DELETE' }
      );
      setInsight(current => current ? { ...current, tags: data.tags } : current);
    } catch (err) {
      setFeatureError(err instanceof Error ? err.message : 'Could not remove tag.');
    }
  };

  const viewSnapshot = async (revision: number) => {
    if (snapshot?.revision === revision) { setSnapshot(null); return; }
    setSnapshotBusy(revision);
    setFeatureError('');
    try {
      const data = await apiRequest<{ ok: true; version: VersionSnapshot }>(
        '/api/v1/sources/' + encodeURIComponent(sourceId) + '/versions?revision=' + revision
      );
      setSnapshot(data.version);
    } catch (err) {
      setFeatureError(err instanceof Error ? err.message : 'Could not load the revision snapshot.');
    } finally {
      setSnapshotBusy(null);
    }
  };

  const updateVersion = async (file: File) => {
    if (updatingVersion) return;
    if (file.size > 1048576) { setFeatureError('Replacement files must be 1 MB or smaller.'); return; }
    setUpdatingVersion(true);
    setFeatureError('');
    try {
      const form = new FormData();
      form.append('file', file);
      const data = await apiRequest<{ ok: true; source: { revision: number; filename: string }; warnings?: { filename: string; kind: string }[] }>(
        '/api/v1/sources/' + encodeURIComponent(sourceId) + '/versions',
        { method: 'POST', body: form }
      );
      toast(`Source updated to revision ${data.source.revision}. Previous revision is retained in version history.`);
      if (data.warnings?.length) toast(`Duplicate warning: similar to ${data.warnings[0].filename}.`);
      setSnapshot(null);
      router.replace('/workspace/sources/' + encodeURIComponent(sourceId), { scroll: false });
      setRetry(value => value + 1);
      reloadFeatures();
    } catch (err) {
      setFeatureError(err instanceof Error ? err.message : 'Could not update the source file.');
    } finally {
      setUpdatingVersion(false);
      if (versionInput.current) versionInput.current.value = '';
    }
  };

  const meta = insight?.meta ?? {};
  const metaTitle = typeof meta.title === 'string' ? meta.title : '';
  const metaAuthor = typeof meta.author === 'string' ? meta.author : '';
  const metaUrl = typeof meta.url === 'string' ? meta.url : '';
  const ocr = insight?.ocr;

  // eslint-disable-next-line react-hooks/exhaustive-deps
  const annotationForm = useMemo(() => (
    <div className="evx-form">
      <div className="evx-field">Annotation type
        <div className="evx-actions" role="group" aria-label="Annotation type">
          <button type="button" className={`evx-btn${kind === 'highlight' ? ' primary' : ''}`} aria-pressed={kind === 'highlight'} onClick={() => setKind('highlight')}>Highlight</button>
          <button type="button" className={`evx-btn${kind === 'note' ? ' primary' : ''}`} aria-pressed={kind === 'note'} onClick={() => setKind('note')}>Note</button>
        </div>
      </div>
      <div className="evx-field">Highlight color
        <div className="evx-colors" role="group" aria-label="Highlight color">
          {COLORS.map(value => (
            <button key={value} type="button" className="evx-color" style={{ background: COLOR_HEX[value] }} aria-label={`${value} highlight`} title={value} aria-pressed={color === value} onClick={() => setColor(value)} />
          ))}
        </div>
      </div>
      <div className="evx-form-row">
        <label className="evx-field">Page anchor
          <input inputMode="numeric" value={anchorPage} placeholder={anchorSegment ? 'Using segment' : 'e.g. 3'} onChange={event => { setAnchorPage(event.currentTarget.value); if (event.currentTarget.value.trim()) { setAnchorSegment(''); setStartOffset(''); setEndOffset(''); } }} />
        </label>
        <label className="evx-field">Segment anchor
          <input inputMode="numeric" value={anchorSegment} placeholder={anchorPage ? 'Using page' : 'e.g. 1'} onChange={event => { setAnchorSegment(event.currentTarget.value); if (event.currentTarget.value.trim()) setAnchorPage(''); }} />
        </label>
        <label className="evx-field">Start offset (optional)
          <input inputMode="numeric" value={startOffset} placeholder="0" onChange={event => setStartOffset(event.currentTarget.value)} />
        </label>
        <label className="evx-field">End offset (optional)
          <input inputMode="numeric" value={endOffset} placeholder="120" onChange={event => setEndOffset(event.currentTarget.value)} />
        </label>
      </div>
      <label className="evx-field">Quote or highlight text
        <textarea value={quote} placeholder="Paste or edit the passage you are marking" onChange={event => setQuote(event.currentTarget.value)} />
      </label>
      <label className="evx-field">Personal margin note
        <textarea value={note} placeholder="What does this mean for your study? Write a margin note…" onChange={event => setNote(event.currentTarget.value)} />
      </label>
      <div className="evx-actions">
        <button type="button" className="evx-btn primary" disabled={savingAnnotation} onClick={() => void saveAnnotation()}>
          {savingAnnotation ? 'Saving…' : kind === 'note' ? 'Save note' : 'Save highlight'}
        </button>
        <a className="evx-btn" href={'/api/v1/sources/' + encodeURIComponent(sourceId) + '/annotations/export'} download><Icon name="download" size={13} /> Export notes (.md)</a>
      </div>
    </div>
  ), [anchorPage, anchorSegment, color, endOffset, kind, note, quote, savingAnnotation, sourceId, startOffset]);

  return (
    <MotionConfig reducedMotion={lite || !prefs.motion ? 'always' : 'user'}>
    <section className="evidence-workspace pagelm-ui" aria-labelledby="evidence-title">
      <nav aria-label="Source breadcrumb"><Link href="/workspace/sources">Sources</Link><span aria-hidden="true"> / </span><span aria-current="page">Reader</span></nav>
      <header className="evidence-document-head">
        <h1 id="evidence-title">{evidence ? evidence.source.filename : unavailable ? 'Source unavailable' : 'Evidence reader'}</h1>
        {evidence && (
        <div className="evidence-head-actions">
          <button type="button" className="evx-btn" onClick={() => void copyExcerpt()}>
            <Icon name="copy" size={14} /> Copy excerpt
          </button>
          {evidence.source.hasOriginal && (
            <a className="evx-btn" href={"/api/v1/sources/" + encodeURIComponent(evidence.source.id) + "/content"} download>
              <Icon name="download" size={14} /> Download original
            </a>
          )}
        </div>
        )}
      </header>
      <style>{READER_CSS}</style>
      <div className="evidence-reader" data-evidence-reader="">
        <div className="evidence-reading">
        {loading ? (
          <div className="evidence-state" role="status">
            <p>Loading evidence…</p>
          </div>
        ) : unavailable ? (
          <div className="evidence-state evidence-unavailable" role="alert" data-evidence-unavailable="">
            <Icon name="info" size={22} />
            <h3>This source evidence is unavailable</h3>
            <p>The cited source or anchor may have been deleted, removed from your library, or belong to another session. No source text is disclosed.</p>
            <div className="evidence-state-actions">
              <button type="button" className="evx-btn primary" onClick={() => navigate("library")}>Open Sources</button>
              <button type="button" className="evx-btn" onClick={() => router.back()}>Go back</button>
            </div>
          </div>
        ) : error ? (
          <div className="evidence-state evidence-unavailable" role="alert">
            <Icon name="info" size={22} />
            <h3>Could not load evidence</h3>
            <p>{error}</p>
            <button type="button" className="evx-btn" onClick={() => setRetry(value => value + 1)}>Try again</button>
          </div>
        ) : evidence ? (
          <>
            <div className="evidence-meta-bar">
              <strong>{anchorTitle}</strong>
              <span>{evidence.source.origin}</span>
              {evidence.source.mime && <span>{evidence.source.mime}</span>}
              <span>Revision {evidence.source.revision}</span>
              {evidence.chunkId && <span>Anchor verified</span>}
            </div>

            {isPdfPage && evidence.anchor.kind === 'page' && (
              <EvidencePdfCanvas
                sourceId={evidence.source.id}
                page={evidence.anchor.page}
                pageCountHint={evidence.source.pageCount}
                onPageChange={handlePageChange}
              />
            )}

            <section className="evidence-text-panel" aria-label={isPdfPage ? "Extracted page excerpt" : "Highlighted extracted text"}>
              <div className="evidence-text-head">
                <h4>{evidence.anchor.kind === 'page' ? `Cited excerpt on page ${evidence.anchor.page}` : 'Extracted text'}</h4>
                {evidence.span && <span className="artifact-muted">Offsets {evidence.span.start}–{evidence.span.end}</span>}
              </div>
              {isPdfPage ? <pre className="evidence-text-body">{evidence.excerpt ?? evidence.segment.text}</pre> : <HighlightedText text={evidence.segment.text} span={evidence.span} />}
            </section>
          </>
        ) : null}
        </div>

        {evidence && !unavailable && (
          <aside className="evx-inspector" aria-label="Source inspector">
            {featureError && <div className="evx-notice error" role="alert">{featureError}</div>}
            <Tabs defaultValue="annotations" variant="underline">
              <TabsList aria-label="Source inspector views">
                <TabsTrigger value="annotations">Annotations</TabsTrigger>
                <TabsTrigger value="insights">Insights</TabsTrigger>
                <TabsTrigger value="versions">Versions</TabsTrigger>
              </TabsList>
            <TabsContent value="annotations">
            <section className="evx-panel" aria-label="Highlights and annotations">
              <div className="evx-panel-head">
                <div>
                  <h3>Highlights &amp; personal annotations</h3>
                  <p>Color-coded highlights and margin notes anchored to source pages or offsets. Saved for your library owner only; export as Markdown notes.</p>
                </div>
                <span className="evx-badge accent">{annotations.length} annotation{annotations.length === 1 ? '' : 's'}</span>
              </div>
              <div className="evx-grid">
                <div>
                  <div className="evx-meta" style={{ marginBottom: 8 }}><strong>Add annotation</strong> <span>Current anchor prefilled from the evidence view; edit for any page or offset.</span></div>
                  {annotationForm}
                </div>
                <div data-annotation-list="">
                  <div className="evx-meta" style={{ marginBottom: 8 }}><strong>Annotation list</strong> <span>Jump to an annotation&apos;s page or segment.</span></div>
                  {annotations.length === 0 ? (
                    <div className="evx-notice">No highlights or notes yet. Add one from the current page or excerpt.</div>
                  ) : (
                    <ul className="evx-list">
                      {annotations.map(annotation => (
                        <li key={annotation.id} className="evx-annotation" style={{ borderLeftColor: COLOR_HEX[annotation.color] }}>
                          <div className="evx-meta">
                            <span className="evx-badge accent">{annotation.kind === 'note' ? 'Note' : 'Highlight'}</span>
                            <span>{annotation.page !== null ? `Page ${annotation.page}` : `Segment ${annotation.segment}`}</span>
                            {annotation.startChar !== null && annotation.endChar !== null && <span>offsets {annotation.startChar}–{annotation.endChar}</span>}
                            <span>{formatShortDate(annotation.createdAt)}</span>
                          </div>
                          {annotation.quote && <p className="evx-annotation-quote">“{annotation.quote}”</p>}
                          {editingId === annotation.id ? (
                            <div className="evx-form">
                              <label className="evx-field">Margin note
                                <textarea value={editNote} onChange={event => setEditNote(event.currentTarget.value)} />
                              </label>
                              <div className="evx-actions">
                                <button type="button" className="evx-btn primary" onClick={() => void saveEditedNote(annotation)}>Save note</button>
                                <button type="button" className="evx-btn" onClick={() => setEditingId('')}>Cancel</button>
                              </div>
                            </div>
                          ) : annotation.note ? (
                            <p className="evx-annotation-note">{annotation.note}</p>
                          ) : null}
                          <div className="evx-actions">
                            <button type="button" className="evx-btn" onClick={() => jumpToAnnotation(annotation)}>Jump to anchor</button>
                            <button type="button" className="evx-btn" onClick={() => { setEditingId(annotation.id); setEditNote(annotation.note); }}>Edit note</button>
                            <button type="button" className="evx-btn danger" onClick={() => void deleteAnnotation(annotation)}>Delete</button>
                          </div>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              </div>
            </section>
            </TabsContent>
            <TabsContent value="insights">
            <section className="evx-panel" aria-label="Source credibility, metadata and tags">
              <div className="evx-panel-head">
                <div>
                  <h3>Source intelligence &amp; credibility indicators</h3>
                  <p>Transparent heuristics computed from extracted text and metadata — never fabricated authority or a verified peer-review claim.</p>
                </div>
                <div className="evx-actions">
                  {insight?.credibility && (
                    <span className={`evx-badge ${insight.credibility.level === 'stronger' ? 'good' : insight.credibility.level === 'moderate' ? 'accent' : 'warn'}`}>
                      {insight.credibility.level} heuristics · {insight.credibility.score}/100
                    </span>
                  )}
                  {ocr && ocr.status !== 'not_needed' && (
                    <span className={`evx-badge ${ocr.status === 'applied' ? 'good' : 'warn'}`} title={ocr.detail}>OCR {ocr.status}{ocr.engine ? ` · ${ocr.engine}` : ''}</span>
                  )}
                </div>
              </div>
              {!insight ? (
                <div className="evx-notice">Loading source insights…</div>
              ) : (
                <div className="evx-grid">
                  <div>
                    {insight.credibility.signals.length === 0 ? (
                      <div className="evx-notice">No credibility signals were computed for this source.</div>
                    ) : (
                      <>
                        <p className="artifact-muted" style={{ marginBottom: 6 }}>{insight.credibility.disclaimer}</p>
                        {insight.credibility.signals.map(signal => (
                          <div key={signal.id} className="evx-signal">
                            <div><strong>{signal.label}</strong><p>{signal.detail}</p></div>
                            <span className={`evx-signal-state ${signal.state}`}>{signal.state}</span>
                          </div>
                        ))}
                      </>
                    )}
                  </div>
                  <div style={{ display: 'grid', gap: 10 }}>
                    <div className="evx-notice">
                      <strong>Metadata</strong>
                      <div className="evx-meta" style={{ marginTop: 6 }}>
                        {metaTitle && <span>Title: {metaTitle}</span>}
                        {metaAuthor && <span>Author: {metaAuthor}</span>}
                        {metaUrl && <a href={metaUrl} target="_blank" rel="noreferrer" style={{ color: '#c1d0ff' }}>Source URL</a>}
                        {typeof meta.sourceType === 'string' && <span>Type: {meta.sourceType}</span>}
                        {insight.contentSha256 && <span title={insight.contentSha256}>SHA-256: {insight.contentSha256.slice(0, 12)}…</span>}
                      </div>
                    </div>
                    {ocr && ocr.status !== 'not_needed' && (
                      <div className={`evx-notice ${ocr.status === 'applied' ? 'good' : 'warn'}`}>{ocr.detail}</div>
                    )}
                    {insight.duplicateWarnings.length > 0 && (
                      <div className="evx-notice warn">
                        <strong>Duplicate signals</strong>
                        {insight.duplicateWarnings.map(item => (
                          <div key={item.sourceId}>
                            {item.kind === 'exact' ? 'Exact duplicate' : `Near-duplicate (${Math.round(item.similarity * 100)}%)`}:{' '}
                            <a href={`/workspace/sources/${encodeURIComponent(item.sourceId)}`} style={{ color: '#c1d0ff' }}>{item.filename}</a>
                          </div>
                        ))}
                      </div>
                    )}
                    <div>
                      <div className="evx-meta" style={{ marginBottom: 6 }}><strong>Tags</strong> <span>Auto tags are dashed; add your own topics.</span></div>
                      <div className="evx-actions" style={{ marginBottom: 7 }}>
                        {insight.tags.length === 0 && <span className="artifact-muted">No tags yet.</span>}
                        {insight.tags.map(tag => (
                          <span key={`${tag.kind}-${tag.tag}`} className={`evx-tag ${tag.kind}`}>
                            {tag.tag}
                            <button type="button" aria-label={`Remove tag ${tag.tag}`} onClick={() => void removeTag(tag.tag)}>×</button>
                          </span>
                        ))}
                      </div>
                      <div className="evx-actions">
                        <input
                          aria-label="Add tag to this source"
                          value={tagDraft}
                          placeholder="Add a tag"
                          onChange={event => setTagDraft(event.currentTarget.value)}
                          onKeyDown={event => { if (event.key === 'Enter') { event.preventDefault(); void addTag(); } }}
                          style={{ border: '1px solid #29292f', borderRadius: 8, background: '#0f0f13', color: '#e8e8ea', padding: '7px 9px', fontSize: 12, minWidth: 150 }}
                        />
                        <button type="button" className="evx-btn" onClick={() => void addTag()}>Add tag</button>
                      </div>
                    </div>
                  </div>
                </div>
              )}
            </section>
            </TabsContent>
            <TabsContent value="versions">
            <section className="evx-panel" aria-label="Source version history">
              <div className="evx-panel-head">
                <div>
                  <h3>Version history</h3>
                  <p>Re-uploading or updating a source keeps revision snapshots and a diff summary so you can inspect what changed.</p>
                </div>
                <div className="evx-actions">
                  <input ref={versionInput} type="file" hidden accept=".pdf,.docx,.txt,.md,.markdown,.csv,.epub,.pptx,.xlsx,.bib,.ris,.png,.jpg,.jpeg,.webp,.gif,.tif,.tiff" onChange={event => { const file = event.currentTarget.files?.[0]; if (file) void updateVersion(file); }} />
                  <button type="button" className="evx-btn primary" disabled={updatingVersion || unavailable} onClick={() => versionInput.current?.click()}>
                    <Icon name="plus" size={13} /> {updatingVersion ? 'Updating…' : 'Update source file'}
                  </button>
                </div>
              </div>
              {versions.length === 0 ? (
                <div className="evx-notice">No version snapshots are recorded yet. Updating the source file will retain the current revision first.</div>
              ) : (
                <ul className="evx-list">
                  {versions.map(version => (
                    <li key={version.id} className="evx-version">
                      <div className="evx-meta">
                        <span className="evx-badge accent">v{version.revision}</span>
                        {version.revision === (evidence?.source.revision ?? insight?.revision) && <span className="evx-badge good">Current</span>}
                        <span>{formatShortDate(version.createdAt)}</span>
                        <span>{version.charCount.toLocaleString()} chars · {version.segmentCount} segments</span>
                        {version.pageCount && <span>{version.pageCount} pages</span>}
                      </div>
                      <div className="evx-meta"><strong>{version.filename}</strong> <span>{version.diff.summary}</span></div>
                      {version.diff.addedExcerpt && <p className="evx-annotation-note"><span style={{ color: '#a5d5bb' }}>Added:</span> {version.diff.addedExcerpt}</p>}
                      {version.diff.removedExcerpt && <p className="evx-annotation-note"><span style={{ color: '#f0c593' }}>Removed:</span> {version.diff.removedExcerpt}</p>}
                      <div className="evx-actions">
                        <button type="button" className="evx-btn" disabled={snapshotBusy === version.revision} onClick={() => void viewSnapshot(version.revision)}>
                          {snapshot?.revision === version.revision ? 'Hide snapshot' : snapshotBusy === version.revision ? 'Loading…' : 'Inspect snapshot'}
                        </button>
                      </div>
                      {snapshot?.revision === version.revision && (
                        <div>
                          {snapshot.segments.map(segment => (
                            <div key={segment.segment} style={{ marginBottom: 8 }}>
                              <div className="evx-meta" style={{ marginBottom: 4 }}>
                                <span className="evx-badge">{segment.page !== null ? `Page ${segment.page}` : `Segment ${segment.segment}`}</span>
                                {segment.label && <span>{segment.label}</span>}
                              </div>
                              <pre>{segment.text}</pre>
                            </div>
                          ))}
                        </div>
                      )}
                    </li>
                  ))}
                </ul>
              )}
            </section>
            </TabsContent>
            </Tabs>
          </aside>
        )}
      </div>
    </section>
    </MotionConfig>
  );
}
