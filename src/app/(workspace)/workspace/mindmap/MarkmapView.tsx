'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import type { Markmap } from '@markmap/view';
import { Expand, Maximize2, Minimize2, Minus, Plus } from 'lucide-react';
import { CanvasToolbar } from '@/components/pagelm/canvas-toolbar';
import type { Mindmap } from './MindmapPage';

type Node = Parameters<Markmap['setTree']>[0];

function node(id: string, label: string, children: Node[] = []): Node {
  return { id, type: 'heading', content: [{ type: 'text', value: label }], notes: [], data: {}, children };
}

export default function MarkmapView({
  map,
  onUndo,
  onRedo,
  canUndo = false,
  canRedo = false,
}: {
  map: Mindmap;
  onUndo?: () => void;
  onRedo?: () => void;
  canUndo?: boolean;
  canRedo?: boolean;
}) {
  const svgRef = useRef<SVGSVGElement>(null);
  const markmapRef = useRef<Markmap | null>(null);
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading');
  const [zoomPct, setZoomPct] = useState(100);

  const fitMap = useCallback(() => {
    void markmapRef.current?.fit();
    setZoomPct(100);
  }, []);

  const expandAll = useCallback(() => {
    markmapRef.current?.expandAll();
    void markmapRef.current?.fit();
    setZoomPct(100);
  }, []);

  const collapseBranches = useCallback(() => {
    const mm = markmapRef.current as (Markmap & { setFold?: (depth: number) => void }) | null;
    if (mm && typeof mm.setFold === 'function') {
      mm.setFold(1);
    }
    void markmapRef.current?.fit();
  }, []);

  const rescale = useCallback((factor: number) => {
    const mm = markmapRef.current;
    if (!mm) return;
    mm.zoomBy(factor);
    setZoomPct(prev => Math.max(40, Math.min(250, Math.round(prev * factor))));
  }, []);

  useEffect(() => {
    const svg = svgRef.current;
    if (!svg) return;
    let cancelled = false;
    let frame = 0;
    let markmap: Markmap | null = null;
    setStatus('loading');
    function fitSoon() {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => { void markmap?.fit(); });
    }
    const observer = new ResizeObserver(fitSoon);
    void Promise.all([import('@markmap/view'), import('@markmap/render')]).then(([{ Markmap }, { classicTheme }]) => {
      if (cancelled) return;
      const narrow = window.innerWidth < 900;
      const children = map.branches.map(({ title, description }, i) =>
        node(`branch-${i}`, title, !narrow && description.trim()
          ? [node(`branch-${i}-description`, description.replace(/\s+/g, ' ').trim())] : []));
      const root = node('topic', map.topic, children);
      if (!narrow && map.summary.trim()) {
        root.notes.push({ after: 0, block: { type: 'blockquote', children: [
          { type: 'paragraph', children: [{ type: 'text', value: map.summary }] },
        ] } });
      }
      markmap = new Markmap(svg, {
        theme: classicTheme.configure?.({ color: ['#f5f5f5', '#d4d4d8', '#a4a4aa', '#e5e5e5', '#b8b8c0', '#d0d0d6'], colorDepth: 0 }) ?? classicTheme,
        colorScheme: 'dark',
        duration: matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 260,
        wrapWidth: 260, siblingGap: 8, levelGap: 72, fitPadding: 18, fitMaxScale: 1.1,
        zoom: true, pan: true, highlight: true,
      });
      markmap.zoomBehavior.extent(() => {
        const { width, height } = svg.getBoundingClientRect();
        return [[0, 0], [width, height]];
      });
      markmap.setTree(root);
      markmapRef.current = markmap;
      observer.observe(svg);
      fitSoon();
      setStatus('ready');
    }).catch(() => {
      if (cancelled) return;
      markmap?.destroy();
      markmap = null;
      setStatus('error');
    });
    return () => {
      cancelled = true;
      cancelAnimationFrame(frame);
      observer.disconnect();
      markmap?.destroy();
      markmapRef.current = null;
    };
  }, [map]);

  return (
    <section
      className="studio-markmap"
      style={{
        marginTop: 18,
        border: '1px solid #222225',
        borderRadius: 14,
        background: '#050506',
        padding: 14,
      }}
      aria-label="Interactive concept map"
    >
      <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 10 }}>
        <div>
          <strong style={{ fontSize: 13.5, color: '#f5f5f5', fontWeight: 600 }}>Interactive map</strong>
          <small style={{ display: 'block', color: '#8a8a92', fontSize: 12 }}>
            Drag to pan · zoom · click a dot to fold · shortcuts: F Fit · E Expand
          </small>
        </div>
        <div style={{ display: 'flex', gap: 6 }}>
          <button
            type="button"
            className="action secondary"
            style={{ minHeight: 32, padding: '6px 10px', fontSize: 12, borderRadius: 8, background: '#101012', border: '1px solid #252529', color: '#e4e4e8' }}
            data-studio-markmap-fit=""
            disabled={status !== 'ready'}
            onClick={fitMap}
          >
            Fit map
          </button>
          <button
            type="button"
            className="action secondary"
            style={{ minHeight: 32, padding: '6px 10px', fontSize: 12, borderRadius: 8, background: '#101012', border: '1px solid #252529', color: '#e4e4e8' }}
            data-studio-markmap-expand=""
            disabled={status !== 'ready'}
            onClick={expandAll}
          >
            Expand all
          </button>
        </div>
      </div>

      <div
        className="studio-markmap-canvas"
        style={{
          position: 'relative',
          marginTop: 12,
          borderRadius: 12,
          background: '#000000',
          border: '1px solid #1c1c1f',
          overflow: 'hidden',
        }}
      >
        {status === 'error' && <p role="status" style={{ padding: 16, color: '#9a9aa2' }}>Interactive map unavailable. The outline above still works.</p>}
        <svg
          ref={svgRef}
          style={status === 'error' ? { display: 'none' } : { display: 'block', height: 'clamp(320px, 48vw, 520px)', width: '100%' }}
          data-studio-markmap-svg=""
          role="img"
          aria-label={'Concept map for ' + map.topic}
        />

        <CanvasToolbar
          placement="floating"
          ariaLabel="Mind map canvas toolbar"
          actions={[
            { id: 'fit', label: 'Fit map', shortcut: 'F', icon: <Maximize2 size={15} />, disabled: status !== 'ready', onClick: fitMap },
            { id: 'expand', label: 'Expand all', shortcut: 'E', icon: <Expand size={15} />, disabled: status !== 'ready', onClick: expandAll },
            { id: 'collapse', label: 'Collapse', shortcut: 'C', icon: <Minimize2 size={15} />, disabled: status !== 'ready', onClick: collapseBranches },
          ]}
          undo={onUndo ? { onClick: onUndo, disabled: !canUndo } : undefined}
          redo={onRedo ? { onClick: onRedo, disabled: !canRedo } : undefined}
          statusText={`${zoomPct}%`}
          trailingActions={[
            { id: 'zoom-out', label: 'Zoom out', icon: <Minus size={14} />, disabled: status !== 'ready', onClick: () => rescale(0.84) },
            { id: 'zoom-in', label: 'Zoom in', icon: <Plus size={14} />, disabled: status !== 'ready', onClick: () => rescale(1.2) },
          ]}
        />
      </div>
    </section>
  );
}
