'use client';

import { useEffect, useRef, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { Icon } from '../../_components/Icon';
import ToolPage from '../../_components/ToolPage';
import { useWorkspace } from '../../_components/WorkspaceProvider';
import {
  ApiClientError,
  apiRequest,
  type SourceEvidenceResponse,
} from '../../_components/workspace-api';
import EvidencePdfCanvas from './EvidencePdfCanvas';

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
  const { ready, navigate, toast } = useWorkspace();

  const chunkParam = searchParams.get('chunk') || '';
  const pageParam = searchParams.get('page') || '';
  const segmentParam = searchParams.get('segment') || '';

  const [evidence, setEvidence] = useState<SourceEvidenceResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [unavailable, setUnavailable] = useState(false);
  const [error, setError] = useState('');
  const [retry, setRetry] = useState(0);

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

  return (
    <ToolPage
      back={() => navigate('library')}
      backTo={{ label: 'Sources', route: 'library' }}
      title={evidence ? evidence.source.filename : unavailable ? 'Source unavailable' : 'Evidence reader'}
      description={evidence ? anchorTitle : 'Inspect cited pages and highlighted excerpts from your source library.'}
      actions={evidence ? (
        <div className="evidence-head-actions">
          <button type="button" className="sp-btn" onClick={() => void copyExcerpt()}>
            <Icon name="copy" size={14} /> Copy excerpt
          </button>
          {evidence.source.hasOriginal && (
            <a className="sp-btn sp-btn-primary" href={"/api/v1/sources/" + encodeURIComponent(evidence.source.id) + "/content"} download>
              <Icon name="download" size={14} /> Download original
            </a>
          )}
        </div>
      ) : undefined}
    >
      <div className="evidence-reader" data-evidence-reader="">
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
              <button type="button" className="sp-btn sp-btn-primary" onClick={() => navigate("library")}>Open Sources</button>
              <button type="button" className="sp-btn" onClick={() => router.back()}>Go back</button>
            </div>
          </div>
        ) : error ? (
          <div className="evidence-state evidence-unavailable" role="alert">
            <Icon name="info" size={22} />
            <h3>Could not load evidence</h3>
            <p>{error}</p>
            <button type="button" className="sp-btn" onClick={() => setRetry(value => value + 1)}>Try again</button>
          </div>
        ) : evidence ? (
          <>
            <div className="evidence-meta-bar">
              <span className="sp-tag sp-tag-accent">{anchorTitle}</span>
              <span className="sp-tag">{evidence.source.origin}</span>
              {evidence.source.mime && <span className="sp-tag">{evidence.source.mime}</span>}
              {evidence.chunkId && <span className="sp-tag">Anchor verified</span>}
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
    </ToolPage>
  );
}
