'use client';

import { useEffect, useRef, useState } from 'react';
import { Icon } from '../../_components/Icon';

type PdfDocumentProxy = {
  numPages: number;
  getPage: (pageNumber: number) => Promise<{
    getViewport: (options: { scale: number }) => { width: number; height: number };
    render: (params: { canvasContext: CanvasRenderingContext2D; viewport: { width: number; height: number }; transform?: number[]; annotationMode?: number }) => { promise: Promise<void>; cancel: () => void };
  }>;
  destroy: () => Promise<void>;
};

export default function EvidencePdfCanvas({
  sourceId,
  page,
  pageCountHint,
  onPageChange,
}: {
  sourceId: string;
  page: number;
  pageCountHint: number | null;
  onPageChange: (nextPage: number) => void;
}) {
  const wrapRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const docRef = useRef<PdfDocumentProxy | null>(null);
  const [numPages, setNumPages] = useState(pageCountHint ?? 0);
  const [docReady, setDocReady] = useState(false);
  const [rendering, setRendering] = useState(true);
  const [error, setError] = useState('');
  const [containerWidth, setContainerWidth] = useState(0);

  useEffect(() => {
    const node = wrapRef.current;
    if (!node) return;
    const measure = () => setContainerWidth(Math.max(1, Math.floor(node.clientWidth - 24)));
    measure();
    if (typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(measure);
    observer.observe(node);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    let cancelled = false;
    setDocReady(false);
    setRendering(true);
    setError('');
    const controller = new AbortController();
    let loadedDoc: PdfDocumentProxy | null = null;

    void (async () => {
      try {
        const response = await fetch('/api/v1/sources/' + encodeURIComponent(sourceId) + '/content', {
          cache: 'no-store',
          credentials: 'same-origin',
          signal: controller.signal,
        });
        if (!response.ok) throw new Error('Could not load original PDF.');
        const bytes = new Uint8Array(await response.arrayBuffer());
        if (cancelled) return;
        const pdfjs = await import('pdfjs-dist');
        if (cancelled) return;
        pdfjs.GlobalWorkerOptions.workerSrc = '/assets/workspace/vendor/pdf.worker.min.mjs';
        const task = pdfjs.getDocument({
          data: bytes,
          isEvalSupported: false,
          useSystemFonts: true,
          disableAutoFetch: true,
          disableStream: true,
        });
        const doc = (await task.promise) as unknown as PdfDocumentProxy;
        if (cancelled) {
          void doc.destroy();
          return;
        }
        loadedDoc = doc;
        docRef.current = doc;
        setNumPages(doc.numPages);
        setDocReady(true);
      } catch (err) {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : 'Could not render PDF.');
          setRendering(false);
        }
      }
    })();

    return () => {
      cancelled = true;
      controller.abort();
      if (loadedDoc) {
        if (docRef.current === loadedDoc) docRef.current = null;
        void loadedDoc.destroy();
      }
    };
  }, [sourceId]);

  useEffect(() => {
    const doc = docRef.current;
    const canvas = canvasRef.current;
    if (!docReady || !doc || !canvas || !containerWidth) return;
    let cancelled = false;
    let renderTask: { promise: Promise<void>; cancel: () => void } | null = null;
    const safePage = Math.max(1, Math.min(doc.numPages, Math.floor(page) || 1));
    setRendering(true);
    setError('');

    void (async () => {
      try {
        const pdfPage = await doc.getPage(safePage);
        if (cancelled) return;
        const base = pdfPage.getViewport({ scale: 1 });
        const targetWidth = Math.min(820, containerWidth);
        const scale = Math.min(2.2, targetWidth / Math.max(1, base.width));
        const viewport = pdfPage.getViewport({ scale });
        const dpr = Math.min(2, window.devicePixelRatio || 1);
        canvas.width = Math.max(1, Math.floor(viewport.width * dpr));
        canvas.height = Math.max(1, Math.floor(viewport.height * dpr));
        canvas.style.width = Math.floor(viewport.width) + 'px';
        canvas.style.height = Math.floor(viewport.height) + 'px';
        const context = canvas.getContext('2d');
        if (!context) throw new Error('Canvas unavailable.');
        context.setTransform(1, 0, 0, 1, 0, 0);
        context.fillStyle = '#ffffff';
        context.fillRect(0, 0, canvas.width, canvas.height);
        renderTask = pdfPage.render({
          canvasContext: context,
          viewport,
          transform: dpr !== 1 ? [dpr, 0, 0, dpr, 0, 0] : undefined,
          annotationMode: 0,
        });
        await renderTask.promise;
        if (!cancelled) setRendering(false);
      } catch (err) {
        if (!cancelled) {
          const name = err instanceof Error ? err.name : '';
          if (name !== 'RenderingCancelledException') {
            setError(err instanceof Error ? err.message : 'Could not render PDF page.');
            setRendering(false);
          }
        }
      }
    })();

    return () => {
      cancelled = true;
      renderTask?.cancel();
    };
  }, [docReady, page, containerWidth]);

  const total = numPages || pageCountHint || 1;
  const current = Math.max(1, Math.min(total, Math.floor(page) || 1));

  return (
    <div className="evidence-pdf-wrap" ref={wrapRef} data-pdf-page={current} data-pdf-total={total}>
      <div className="evidence-pdf-toolbar">
        <span className="sp-tag sp-tag-accent">Original PDF · Page {current} of {total}</span>
        <div className="evidence-pdf-nav">
          <button
            type="button"
            className="sp-btn"
            disabled={current <= 1}
            onClick={() => onPageChange(current - 1)}
          >
            <Icon name="left" size={14} /> Prev
          </button>
          <button
            type="button"
            className="sp-btn"
            disabled={current >= total}
            onClick={() => onPageChange(current + 1)}
          >
            Next <Icon name="right" size={14} />
          </button>
        </div>
      </div>
      {error && <p className="source-picker-error" role="alert">{error}</p>}
      <div className="evidence-pdf-stage">
        {rendering && !error && <p className="artifact-muted" role="status">Rendering page {current}…</p>}
        <canvas ref={canvasRef} className="evidence-pdf-canvas" aria-label={"PDF page " + current + " of " + total} />
      </div>
    </div>
  );
}
