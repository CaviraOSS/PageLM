'use client';

import { useEffect, useRef, useState } from 'react';
import type { Markmap } from '@markmap/view';
import type { Mindmap } from './MindmapPage';

type Node = Parameters<Markmap['setTree']>[0];
const action = 'action secondary [&:where(*,#tw-sheet-studio)]:[border-radius:8px] [&:where(*,#tw-sheet-studio)]:[background:#17171c] [&:where(*,#tw-sheet-studio)]:[padding:8px_12px] [&:where(*,#tw-sheet-studio)]:[font-size:13px] [&:where(*,#tw-sheet-studio):disabled]:[opacity:.45]';

function node(id: string, label: string, children: Node[] = []): Node {
  return { id, type: 'heading', content: [{ type: 'text', value: label }], notes: [], data: {}, children };
}

export default function MarkmapView({ map }: { map: Mindmap }) {
  const svgRef = useRef<SVGSVGElement>(null);
  const markmapRef = useRef<Markmap | null>(null);
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading');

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
        theme: classicTheme.configure?.({ color: ['#a9c2ff', '#9fd3c7', '#c2b0ef', '#e6b88a', '#8fb7d6', '#d7a5c8'], colorDepth: 0 }) ?? classicTheme,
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
    <section className="studio-markmap [&:where(*,#tw-sheet-studio)]:[margin-top:20px] [&:where(*,#tw-sheet-studio)]:[border:1px_solid_#24242c] [&:where(*,#tw-sheet-studio)]:[border-radius:12px] [&:where(*,#tw-sheet-studio)]:[background:#08080a] [&:where(*,#tw-sheet-studio)]:[padding:16px]" aria-label="Interactive concept map">
      <div className="studio-markmap-head [&:where(*,#tw-sheet-studio)]:[display:flex] [&:where(*,#tw-sheet-studio)]:[flex-wrap:wrap] [&:where(*,#tw-sheet-studio)]:[align-items:center] [&:where(*,#tw-sheet-studio)]:[justify-content:space-between] [&:where(*,#tw-sheet-studio)]:[gap:12px]">
        <div>
          <strong>Interactive view</strong>
          <small className="[&:where(*,#tw-sheet-studio)]:[display:block] [&:where(*,#tw-sheet-studio)]:[color:#a4a4af]">Drag to pan · zoom · click a dot to fold its branch</small>
        </div>
        <div className="studio-markmap-tools [&:where(*,#tw-sheet-studio)]:[display:flex] [&:where(*,#tw-sheet-studio)]:[flex-wrap:wrap] [&:where(*,#tw-sheet-studio)]:[gap:8px]">
          <button type="button" className={action}
            data-studio-markmap-fit="" disabled={status !== 'ready'} onClick={() => { void markmapRef.current?.fit(); }}>Fit map</button>
          <button type="button" className={action}
            data-studio-markmap-expand="" disabled={status !== 'ready'} onClick={() => {
              markmapRef.current?.expandAll();
              void markmapRef.current?.fit();
            }}>Expand all</button>
        </div>
      </div>
      <div className="studio-markmap-canvas [&:where(*,#tw-sheet-studio)]:[margin-top:12px]">
        {status === 'error' && <p role="status">Interactive map unavailable. The outline above still works.</p>}
        <svg ref={svgRef} style={status === 'error' ? { display: 'none' } : undefined} className="[&:where(*,#tw-sheet-studio)]:[display:block] [&:where(*,#tw-sheet-studio)]:[height:clamp(260px,45vw,480px)] [&:where(*,#tw-sheet-studio)]:[width:100%]"
          data-studio-markmap-svg="" role="img" aria-label={'Concept map for ' + map.topic} />
      </div>
    </section>
  );
}
