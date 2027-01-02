'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowUpRight,
  Circle,
  Eraser,
  Hand,
  Highlighter,
  ImagePlus,
  Minus,
  MousePointer2,
  Pencil,
  Plus,
  RotateCcw,
  Sigma,
  Square,
  StickyNote,
} from 'lucide-react';
import { AiButton } from '@/components/pagelm/ai-button';
import { CanvasToolbar } from '@/components/pagelm/canvas-toolbar';
import type {
  StickyColor,
  WhiteboardEquation,
  WhiteboardImage,
  WhiteboardRecord,
  WhiteboardShape,
  WhiteboardSolutionCard,
  WhiteboardSticky,
  WhiteboardStroke,
} from '../../../../modules/studios-visual/slides-types.ts';
import {
  Panel,
  SafeMathFormula,
  VisualStudioShell,
  studioApi,
  studioJson,
  triggerBlobDownload,
  useQueryId,
} from '../slides/visual-kit';

type ToolKind = 'select' | 'pan' | 'pen' | 'highlighter' | 'eraser' | 'rect' | 'ellipse' | 'arrow';

type BoardSnapshot = Pick<WhiteboardRecord, 'strokes' | 'shapes' | 'stickies' | 'equations' | 'images' | 'solutions'>;

const WB_CSS = `
.wb-amoled-root{min-height:100%;background:#000000;color:#f5f5f5;}
.wb-amoled-root .vs-shell{background:#000000 !important;--vs-accent:#f5f5f5 !important;--vs-accent-soft:rgba(255,255,255,.08) !important;}
.wb-amoled-root .vs-kicker{display:none !important;}
.wb-amoled-root .vs-panel{background:#080809 !important;border-color:#222225 !important;}
.wb-amoled-root .vs-input,.wb-amoled-root .vs-select{background:#050506 !important;border-color:#242428 !important;color:#f5f5f5 !important;}
.wb-amoled-root .vs-btn{background:#101012 !important;border-color:#252529 !important;color:#ececf0 !important;}
.wb-amoled-root .vs-btn:hover:not(:disabled){background:#18181b !important;border-color:#3a3a42 !important;color:#ffffff !important;}
.wb-amoled-root .vs-btn-primary{background:#f5f5f5 !important;border-color:#f5f5f5 !important;color:#050506 !important;}
.wb-ink-strip{display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap;padding:8px 12px;background:#080809;border:1px solid #222225;border-radius:12px;}
.wb-tool-group{display:flex;align-items:center;gap:6px;flex-wrap:wrap;}
.wb-color-dot{appearance:none;width:20px;height:20px;border-radius:50%;border:2px solid #28282d;cursor:pointer;padding:0;transition:transform .12s ease,border-color .12s ease;}
.wb-color-dot[data-active="true"]{border-color:#ffffff;transform:scale(1.14);}
.wb-stage{position:relative;width:100%;height:clamp(540px,72vh,780px);background:#000000;border:1px solid #222225;border-radius:16px;overflow:hidden;touch-action:none;user-select:none;}
.wb-stage[data-grid="dots"]{background-image:radial-gradient(#242428 1.1px,transparent 1.1px);background-size:24px 24px;}
.wb-stage[data-grid="grid"]{background-image:linear-gradient(to right,#141417 1px,transparent 1px),linear-gradient(to bottom,#141417 1px,transparent 1px);background-size:28px 28px;}
.wb-canvas{position:absolute;inset:0;width:100%;height:100%;display:block;}
.wb-world{position:absolute;left:0;top:0;transform-origin:0 0;pointer-events:none;}
.wb-card{position:absolute;pointer-events:auto;border-radius:13px;box-shadow:0 16px 38px rgba(0,0,0,.62);display:flex;flex-direction:column;overflow:hidden;}
.wb-card[data-selected="true"]{outline:2px solid #ffffff;outline-offset:2px;}
.wb-card-bar{display:flex;align-items:center;justify-content:space-between;gap:6px;padding:6px 10px;cursor:grab;font-size:11px;font-weight:700;letter-spacing:.04em;background:rgba(0,0,0,.3);}
.wb-card-bar:active{cursor:grabbing;}
.wb-card-body{padding:10px 12px;flex:1;display:flex;flex-direction:column;gap:7px;overflow:auto;}
.wb-mini-btn{appearance:none;background:rgba(255,255,255,.08);border:1px solid rgba(255,255,255,.16);color:#f5f5f5;border-radius:6px;padding:2px 7px;font:inherit;font-size:10.5px;font-weight:600;cursor:pointer;}
.wb-mini-btn:hover{background:rgba(255,255,255,.18);}
.wb-hud{position:absolute;right:14px;top:14px;z-index:12;display:flex;align-items:center;gap:6px;background:rgba(8,8,9,.92);backdrop-filter:blur(10px);border:1px solid #242428;padding:5px 9px;border-radius:999px;font-size:11.5px;color:#d4d4d8;font-variant-numeric:tabular-nums;}
.wb-tutor-bar{display:flex;gap:8px;align-items:center;flex-wrap:wrap;}
`;

const STROKE_COLORS = ['#9db4ff', '#6ee7b7', '#f5be6b', '#fb7185', '#7dd3fc', '#f8fafc'];

const STICKY_PALETTE: Record<StickyColor, { bg: string; border: string; accent: string }> = {
  amber: { bg: '#1e180c', border: '#6b5122', accent: '#f5be6b' },
  cyan: { bg: '#0b1b22', border: '#1d566b', accent: '#7dd3fc' },
  emerald: { bg: '#0b1e17', border: '#1d5943', accent: '#6ee7b7' },
  violet: { bg: '#171226', border: '#493678', accent: '#c4b5fd' },
  rose: { bg: '#221017', border: '#6e2841', accent: '#fda4af' },
  slate: { bg: '#10131d', border: '#2e3754', accent: '#9db4ff' },
};

const QUICK_MATH_SNIPPETS: readonly { label: string; latex: string }[] = [
  { label: 'Quadratic', latex: 'x^2 - 5x + 6 = 0' },
  { label: 'Linear System', latex: '2x + y = 7; x - y = 2' },
  { label: 'Derivative', latex: 'd/dx (x^3 + 4x^2 - 7x)' },
  { label: 'Fraction', latex: '\frac{x^2 - 9}{x - 3}' },
  { label: 'Root', latex: '\sqrt{3^2 + 4^2}' },
];

const uid = (p: string) => p + '_' + Math.random().toString(36).slice(2, 10);

function cloneSnap(b: BoardSnapshot): BoardSnapshot {
  return structuredClone({
    strokes: b.strokes,
    shapes: b.shapes,
    stickies: b.stickies,
    equations: b.equations,
    images: b.images,
    solutions: b.solutions,
  });
}

export default function WhiteboardPage() {
  const queryId = useQueryId('id');
  const stageRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [boards, setBoards] = useState<WhiteboardRecord[]>([]);
  const [notebooks, setNotebooks] = useState<{ id: string; title: string; subject: string }[]>([]);
  const [board, setBoard] = useState<WhiteboardRecord | null>(null);

  // Undo / redo stacks
  const [past, setPast] = useState<BoardSnapshot[]>([]);
  const [future, setFuture] = useState<BoardSnapshot[]>([]);
  const [dirty, setDirty] = useState(false);

  // Tool & pointer state
  const [tool, setTool] = useState<ToolKind>('pen');
  const [spaceHeld, setSpaceHeld] = useState(false);
  const [color, setColor] = useState('#9db4ff');
  const [penWidth, setPenWidth] = useState(3);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [marquee, setMarquee] = useState<{ x1: number; y1: number; x2: number; y2: number } | null>(null);

  // Active pointer gestures
  const activeStrokeRef = useRef<WhiteboardStroke | null>(null);
  const activeShapeRef = useRef<WhiteboardShape | null>(null);
  const panDragRef = useRef<{ startX: number; startY: number; origPanX: number; origPanY: number } | null>(null);
  const cardDragRef = useRef<{ kind: 'sticky' | 'eq' | 'img' | 'sol'; id: string; startX: number; startY: number; origX: number; origY: number } | null>(null);
  const [renderTick, setRenderTick] = useState(0);

  // AI Tutor / Equation solver prompt
  const [tutorPrompt, setTutorPrompt] = useState('');
  const [useAi, setUseAi] = useState(true);
  const [solving, setSolving] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const commitChange = useCallback((mutator: (curr: WhiteboardRecord) => WhiteboardRecord, recordUndo = true) => {
    setBoard(curr => {
      if (!curr) return curr;
      if (recordUndo) {
        setPast(p => [...p.slice(-34), cloneSnap(curr)]);
        setFuture([]);
      }
      setDirty(true);
      return mutator(curr);
    });
  }, []);

  const undo = useCallback(() => {
    setBoard(curr => {
      if (!curr || !past.length) return curr;
      const prevSnap = past[past.length - 1];
      setPast(p => p.slice(0, -1));
      setFuture(f => [cloneSnap(curr), ...f.slice(0, 34)]);
      setDirty(true);
      return { ...curr, ...prevSnap };
    });
  }, [past]);

  const redo = useCallback(() => {
    setBoard(curr => {
      if (!curr || !future.length) return curr;
      const nextSnap = future[0];
      setFuture(f => f.slice(1));
      setPast(p => [...p.slice(-34), cloneSnap(curr)]);
      setDirty(true);
      return { ...curr, ...nextSnap };
    });
  }, [future]);

  const createNewBoard = useCallback(async (title = 'Problem-Solving Whiteboard') => {
    try {
      const res = await studioApi<{ board: WhiteboardRecord }>('/api/v1/studios/whiteboard', studioJson({ title }));
      setBoard(res.board);
      setBoards(prev => [res.board, ...prev.filter(b => b.id !== res.board.id)]);
      setPast([]);
      setFuture([]);
      setDirty(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not create whiteboard');
    }
  }, []);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const data = await studioApi<{ boards: WhiteboardRecord[]; notebooks: { id: string; title: string; subject: string }[] }>(
          '/api/v1/studios/whiteboard',
        );
        if (cancelled) return;
        const list = data.boards ?? [];
        setBoards(list);
        setNotebooks(data.notebooks ?? []);
        const target = (queryId && list.find(b => b.id === queryId)) || list[0] || null;
        if (target) {
          setBoard(target);
        } else {
          await createNewBoard();
        }
      } catch (err) {
        if (!cancelled) setError(err instanceof Error ? err.message : 'Failed to load Whiteboard');
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [queryId, createNewBoard]);

  const saveBoard = useCallback(async () => {
    if (!board) return;
    setSaving(true);
    setError('');
    try {
      const res = await studioApi<{ board: WhiteboardRecord }>('/api/v1/studios/whiteboard', studioJson(board, 'PATCH'));
      setBoard(res.board);
      setBoards(prev => [res.board, ...prev.filter(b => b.id !== res.board.id)]);
      setDirty(false);
      setNotice('Whiteboard saved to SQLite.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save whiteboard');
    } finally {
      setSaving(false);
    }
  }, [board]);

  // Draw smoothed strokes on HTML5 Canvas
  useEffect(() => {
    const canvas = canvasRef.current;
    const stage = stageRef.current;
    if (!canvas || !stage || !board) return;

    const dpr = window.devicePixelRatio || 1;
    const rect = stage.getBoundingClientRect();
    const w = Math.max(1, Math.floor(rect.width));
    const h = Math.max(1, Math.floor(rect.height));
    if (canvas.width !== Math.floor(w * dpr) || canvas.height !== Math.floor(h * dpr)) {
      canvas.width = Math.floor(w * dpr);
      canvas.height = Math.floor(h * dpr);
    }
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    ctx.save();
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);
    ctx.translate(board.viewport.panX, board.viewport.panY);
    ctx.scale(board.viewport.zoom, board.viewport.zoom);

    const allStrokes = activeStrokeRef.current ? [...board.strokes, activeStrokeRef.current] : board.strokes;
    for (const stroke of allStrokes) {
      const pts = stroke.points;
      if (!pts.length) continue;
      ctx.save();
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.strokeStyle = selectedIds.has(stroke.id) ? '#ffffff' : stroke.color;
      ctx.globalAlpha = stroke.tool === 'highlighter' ? 0.34 : stroke.opacity;
      const avgPressure = pts.reduce((sum, p) => sum + (p[2] || 0.5), 0) / pts.length;
      ctx.lineWidth = stroke.width * (stroke.tool === 'highlighter' ? 4.2 : 0.7 + avgPressure * 0.7);

      ctx.beginPath();
      ctx.moveTo(pts[0][0], pts[0][1]);
      if (pts.length === 1) {
        ctx.lineTo(pts[0][0] + 0.1, pts[0][1] + 0.1);
      } else {
        for (let i = 1; i < pts.length - 1; i++) {
          const mx = (pts[i][0] + pts[i + 1][0]) / 2;
          const my = (pts[i][1] + pts[i + 1][1]) / 2;
          ctx.quadraticCurveTo(pts[i][0], pts[i][1], mx, my);
        }
        const last = pts[pts.length - 1];
        ctx.lineTo(last[0], last[1]);
      }
      ctx.stroke();
      ctx.restore();
    }

    if (marquee) {
      ctx.save();
      ctx.strokeStyle = '#7dd3fc';
      ctx.fillStyle = 'rgba(125,211,252,0.10)';
      ctx.lineWidth = 1.4 / board.viewport.zoom;
      ctx.setLineDash([6 / board.viewport.zoom, 4 / board.viewport.zoom]);
      const rx = Math.min(marquee.x1, marquee.x2);
      const ry = Math.min(marquee.y1, marquee.y2);
      const rw = Math.abs(marquee.x2 - marquee.x1);
      const rh = Math.abs(marquee.y2 - marquee.y1);
      ctx.fillRect(rx, ry, rw, rh);
      ctx.strokeRect(rx, ry, rw, rh);
      ctx.restore();
    }

    ctx.restore();
  }, [board, marquee, selectedIds, renderTick]);

  // Convert client pointer event to world coordinates
  const toWorld = useCallback(
    (clientX: number, clientY: number): [number, number] => {
      const rect = stageRef.current?.getBoundingClientRect();
      if (!rect || !board) return [0, 0];
      const sx = clientX - rect.left;
      const sy = clientY - rect.top;
      return [(sx - board.viewport.panX) / board.viewport.zoom, (sy - board.viewport.panY) / board.viewport.zoom];
    },
    [board],
  );

  // Keyboard shortcuts + Clipboard Image/Equation Paste
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      const editing = tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT';
      if (e.code === 'Space' && !editing) setSpaceHeld(true);
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 's') {
        e.preventDefault();
        void saveBoard();
      } else if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'z' && !editing) {
        e.preventDefault();
        if (e.shiftKey) redo();
        else undo();
      } else if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'y' && !editing) {
        e.preventDefault();
        redo();
      } else if ((e.key === 'Delete' || e.key === 'Backspace') && !editing && selectedIds.size > 0) {
        e.preventDefault();
        commitChange(curr => ({
          ...curr,
          strokes: curr.strokes.filter(s => !selectedIds.has(s.id)),
          shapes: curr.shapes.filter(s => !selectedIds.has(s.id)),
          stickies: curr.stickies.filter(s => !selectedIds.has(s.id)),
          equations: curr.equations.filter(s => !selectedIds.has(s.id)),
          images: curr.images.filter(s => !selectedIds.has(s.id)),
          solutions: curr.solutions.filter(s => !selectedIds.has(s.id)),
        }));
        setSelectedIds(new Set());
      }
    };
    const onKeyUp = (e: KeyboardEvent) => {
      if (e.code === 'Space') setSpaceHeld(false);
    };
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
    };
  }, [commitChange, redo, saveBoard, selectedIds, undo]);

  const insertImageFile = useCallback(
    (file: File) => {
      if (!file.type.startsWith('image/')) return;
      const reader = new FileReader();
      reader.onload = () => {
        const rawUrl = typeof reader.result === 'string' ? reader.result : '';
        if (!rawUrl) return;
        // Normalize & bound size via offscreen canvas to PNG/JPEG <= 900px
        const img = new Image();
        img.onload = () => {
          const maxDim = 760;
          const scale = Math.min(1, maxDim / Math.max(img.width || 1, img.height || 1));
          const w = Math.max(80, Math.round(img.width * scale));
          const h = Math.max(60, Math.round(img.height * scale));
          const off = document.createElement('canvas');
          off.width = w;
          off.height = h;
          const ctx = off.getContext('2d');
          if (!ctx) return;
          ctx.drawImage(img, 0, 0, w, h);
          const safeDataUrl = off.toDataURL('image/png');
          const id = uid('img');
          commitChange(curr => ({
            ...curr,
            images: [
              ...curr.images,
              {
                id,
                x: Math.round((-curr.viewport.panX + 120) / curr.viewport.zoom),
                y: Math.round((-curr.viewport.panY + 110) / curr.viewport.zoom),
                w: Math.min(420, w),
                h: Math.min(320, Math.round((h / w) * Math.min(420, w))),
                caption: file.name || 'Pasted Diagram',
                dataUrl: safeDataUrl,
              },
            ],
          }));
          setNotice('Placed image/diagram card on the whiteboard.');
        };
        img.src = rawUrl;
      };
      reader.readAsDataURL(file);
    },
    [commitChange],
  );

  useEffect(() => {
    const onPaste = (e: ClipboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA') return;
      const items = e.clipboardData?.items;
      if (!items) return;
      for (const item of items) {
        if (item.type.startsWith('image/')) {
          const file = item.getAsFile();
          if (file) {
            e.preventDefault();
            insertImageFile(file);
            return;
          }
        }
      }
      const text = e.clipboardData?.getData('text/plain')?.trim();
      if (text) {
        e.preventDefault();
        if (/[=^\\]|\b(?:sin|cos|sqrt|frac)\b/.test(text) && text.length < 220) {
          const id = uid('eq');
          commitChange(curr => ({
            ...curr,
            equations: [
              ...curr.equations,
              {
                id,
                x: Math.round((-curr.viewport.panX + 140) / curr.viewport.zoom),
                y: Math.round((-curr.viewport.panY + 140) / curr.viewport.zoom),
                w: 310,
                h: 145,
                label: 'Pasted Equation',
                latex: text,
                notes: '',
              },
            ],
          }));
          setSelectedIds(new Set([id]));
        } else {
          commitChange(curr => ({
            ...curr,
            stickies: [
              ...curr.stickies,
              {
                id: uid('stk'),
                x: Math.round((-curr.viewport.panX + 140) / curr.viewport.zoom),
                y: Math.round((-curr.viewport.panY + 140) / curr.viewport.zoom),
                w: 260,
                h: 170,
                color: 'slate',
                title: 'Pasted Excerpt',
                text: text.slice(0, 1200),
              },
            ],
          }));
        }
      }
    };
    window.addEventListener('paste', onPaste);
    return () => window.removeEventListener('paste', onPaste);
  }, [commitChange, insertImageFile]);

  const onStagePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!board) return;
    if (e.target !== stageRef.current && e.target !== canvasRef.current && (e.target as Element).tagName !== 'svg') return;
    e.currentTarget.setPointerCapture(e.pointerId);

    if (tool === 'pan' || spaceHeld || e.button === 1) {
      panDragRef.current = {
        startX: e.clientX,
        startY: e.clientY,
        origPanX: board.viewport.panX,
        origPanY: board.viewport.panY,
      };
      return;
    }

    const [wx, wy] = toWorld(e.clientX, e.clientY);

    if (tool === 'pen' || tool === 'highlighter') {
      activeStrokeRef.current = {
        id: uid('str'),
        tool,
        color,
        width: penWidth,
        opacity: tool === 'highlighter' ? 0.35 : 1,
        points: [[Math.round(wx * 10) / 10, Math.round(wy * 10) / 10, e.pressure || 0.5]],
      };
      setRenderTick(t => t + 1);
      return;
    }

    if (tool === 'eraser') {
      commitChange(curr => ({
        ...curr,
        strokes: curr.strokes.filter(s => !s.points.some(([px, py]) => Math.hypot(px - wx, py - wy) < 18)),
      }));
      return;
    }

    if (tool === 'rect' || tool === 'ellipse' || tool === 'arrow') {
      activeShapeRef.current = {
        id: uid('shp'),
        kind: tool,
        x: Math.round(wx),
        y: Math.round(wy),
        w: 0,
        h: 0,
        x2: Math.round(wx),
        y2: Math.round(wy),
        stroke: color,
        fill: 'transparent',
        strokeWidth: 2.2,
        label: '',
      };
      setRenderTick(t => t + 1);
      return;
    }

    if (tool === 'select') {
      setMarquee({ x1: wx, y1: wy, x2: wx, y2: wy });
    }
  };

  const onStagePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!board) return;

    if (panDragRef.current) {
      const dx = e.clientX - panDragRef.current.startX;
      const dy = e.clientY - panDragRef.current.startY;
      const nextPanX = panDragRef.current.origPanX + dx;
      const nextPanY = panDragRef.current.origPanY + dy;
      setBoard(curr => (curr ? { ...curr, viewport: { ...curr.viewport, panX: nextPanX, panY: nextPanY } } : curr));
      return;
    }

    const [wx, wy] = toWorld(e.clientX, e.clientY);

    if (activeStrokeRef.current) {
      const pts = activeStrokeRef.current.points;
      const last = pts[pts.length - 1];
      if (!last || Math.hypot(wx - last[0], wy - last[1]) >= 1.6) {
        pts.push([Math.round(wx * 10) / 10, Math.round(wy * 10) / 10, e.pressure || 0.5]);
        setRenderTick(t => t + 1);
      }
      return;
    }

    if (activeShapeRef.current) {
      const sh = activeShapeRef.current;
      if (sh.kind === 'arrow') {
        sh.x2 = Math.round(wx);
        sh.y2 = Math.round(wy);
        sh.w = sh.x2 - sh.x;
        sh.h = sh.y2 - sh.y;
      } else {
        sh.w = Math.round(wx - sh.x);
        sh.h = Math.round(wy - sh.y);
      }
      setRenderTick(t => t + 1);
      return;
    }

    if (tool === 'eraser' && e.buttons === 1) {
      commitChange(
        curr => ({
          ...curr,
          strokes: curr.strokes.filter(s => !s.points.some(([px, py]) => Math.hypot(px - wx, py - wy) < 18)),
        }),
        false,
      );
      return;
    }

    if (marquee) {
      setMarquee(m => (m ? { ...m, x2: wx, y2: wy } : null));
    }
  };

  const onStagePointerUp = () => {
    if (panDragRef.current) {
      panDragRef.current = null;
      setDirty(true);
      return;
    }
    if (activeStrokeRef.current) {
      const finished = activeStrokeRef.current;
      activeStrokeRef.current = null;
      commitChange(curr => ({ ...curr, strokes: [...curr.strokes, finished] }));
      return;
    }
    if (activeShapeRef.current) {
      const sh = activeShapeRef.current;
      activeShapeRef.current = null;
      if (Math.hypot(sh.w, sh.h) > 8) {
        const normalized: WhiteboardShape =
          sh.kind === 'arrow'
            ? sh
            : {
                ...sh,
                x: sh.w < 0 ? sh.x + sh.w : sh.x,
                y: sh.h < 0 ? sh.y + sh.h : sh.y,
                w: Math.abs(sh.w),
                h: Math.abs(sh.h),
              };
        commitChange(curr => ({ ...curr, shapes: [...curr.shapes, normalized] }));
      } else {
        setRenderTick(t => t + 1);
      }
      return;
    }
    if (marquee && board) {
      const minX = Math.min(marquee.x1, marquee.x2);
      const maxX = Math.max(marquee.x1, marquee.x2);
      const minY = Math.min(marquee.y1, marquee.y2);
      const maxY = Math.max(marquee.y1, marquee.y2);
      const hits = new Set<string>();
      if (maxX - minX > 6 || maxY - minY > 6) {
        for (const s of board.strokes) {
          if (s.points.some(([px, py]) => px >= minX && px <= maxX && py >= minY && py <= maxY)) hits.add(s.id);
        }
        for (const eq of board.equations) {
          if (eq.x + eq.w >= minX && eq.x <= maxX && eq.y + eq.h >= minY && eq.y <= maxY) hits.add(eq.id);
        }
        for (const sk of board.stickies) {
          if (sk.x + sk.w >= minX && sk.x <= maxX && sk.y + sk.h >= minY && sk.y <= maxY) hits.add(sk.id);
        }
        for (const sh of board.shapes) {
          if (sh.x >= minX && sh.x <= maxX && sh.y >= minY && sh.y <= maxY) hits.add(sh.id);
        }
      }
      setSelectedIds(hits);
      setMarquee(null);
    }
  };

  const onStageWheel = (e: React.WheelEvent<HTMLDivElement>) => {
    if (!board || !stageRef.current) return;
    e.preventDefault();
    const rect = stageRef.current.getBoundingClientRect();
    const cx = e.clientX - rect.left;
    const cy = e.clientY - rect.top;
    const factor = e.deltaY < 0 ? 1.09 : 0.92;
    const nextZoom = Math.min(3.5, Math.max(0.28, Math.round(board.viewport.zoom * factor * 100) / 100));
    const wx = (cx - board.viewport.panX) / board.viewport.zoom;
    const wy = (cy - board.viewport.panY) / board.viewport.zoom;
    const nextPanX = cx - wx * nextZoom;
    const nextPanY = cy - wy * nextZoom;
    setBoard(curr => (curr ? { ...curr, viewport: { ...curr.viewport, zoom: nextZoom, panX: nextPanX, panY: nextPanY } } : curr));
  };

  // Dragging cards across world space
  const startCardDrag = (e: React.PointerEvent, kind: 'sticky' | 'eq' | 'img' | 'sol', id: string, origX: number, origY: number) => {
    e.stopPropagation();
    setSelectedIds(new Set([id]));
    cardDragRef.current = { kind, id, startX: e.clientX, startY: e.clientY, origX, origY };
    const onMove = (ev: PointerEvent) => {
      const drag = cardDragRef.current;
      if (!drag || !board) return;
      const dx = (ev.clientX - drag.startX) / board.viewport.zoom;
      const dy = (ev.clientY - drag.startY) / board.viewport.zoom;
      const nx = Math.round(drag.origX + dx);
      const ny = Math.round(drag.origY + dy);
      setBoard(curr => {
        if (!curr) return curr;
        if (drag.kind === 'sticky') return { ...curr, stickies: curr.stickies.map(s => (s.id === drag.id ? { ...s, x: nx, y: ny } : s)) };
        if (drag.kind === 'eq') return { ...curr, equations: curr.equations.map(q => (q.id === drag.id ? { ...q, x: nx, y: ny } : q)) };
        if (drag.kind === 'img') return { ...curr, images: curr.images.map(i => (i.id === drag.id ? { ...i, x: nx, y: ny } : i)) };
        return { ...curr, solutions: curr.solutions.map(s => (s.id === drag.id ? { ...s, x: nx, y: ny } : s)) };
      });
    };
    const onUp = () => {
      cardDragRef.current = null;
      setDirty(true);
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
  };

  const addSticky = (colorName: StickyColor = 'amber') => {
    if (!board) return;
    const id = uid('stk');
    commitChange(curr => ({
      ...curr,
      stickies: [
        ...curr.stickies,
        {
          id,
          x: Math.round((-curr.viewport.panX + 120 + curr.stickies.length * 24) / curr.viewport.zoom),
          y: Math.round((-curr.viewport.panY + 90 + curr.stickies.length * 20) / curr.viewport.zoom),
          w: 250,
          h: 175,
          color: colorName,
          title: 'Study Note',
          text: 'Write key assumptions, definitions, or questions…',
        },
      ],
    }));
    setSelectedIds(new Set([id]));
  };

  const addEquation = (latex = 'x^2 - 5x + 6 = 0') => {
    if (!board) return;
    const id = uid('eq');
    commitChange(curr => ({
      ...curr,
      equations: [
        ...curr.equations,
        {
          id,
          x: Math.round((-curr.viewport.panX + 160 + curr.equations.length * 24) / curr.viewport.zoom),
          y: Math.round((-curr.viewport.panY + 180 + curr.equations.length * 24) / curr.viewport.zoom),
          w: 310,
          h: 152,
          label: 'Equation Card',
          latex,
          notes: '',
        },
      ],
    }));
    setSelectedIds(new Set([id]));
  };

  // Ask AI Tutor / Solve Equation on Board
  const solveOnBoard = async (explicitEquation?: WhiteboardEquation) => {
    if (!board) return;
    setSolving(true);
    setError('');
    setNotice('');
    try {
      // Save latest board state first so server appends solution cleanly
      const savedRes = await studioApi<{ board: WhiteboardRecord }>('/api/v1/studios/whiteboard', studioJson(board, 'PATCH'));
      const current = savedRes.board;

      const selectedEqs = explicitEquation
        ? [explicitEquation]
        : current.equations.filter(eq => selectedIds.has(eq.id));
      const equationsToSolve = selectedEqs.length
        ? selectedEqs.map(e => e.latex)
        : !tutorPrompt.trim() && current.equations.length
          ? [current.equations[current.equations.length - 1].latex]
          : [];

      const selectedStickies = current.stickies.filter(sk => selectedIds.has(sk.id));
      const stickyTexts = (selectedStickies.length ? selectedStickies : current.stickies.slice(-2)).map(s => `${s.title}: ${s.text}`);
      const shapeLabels = current.shapes.map(sh => sh.label).filter(Boolean);
      const selectedStrokes = current.strokes.filter(st => selectedIds.has(st.id));

      // Optionally capture stroke canvas snapshot if strokes are selected without equations
      let strokeImageDataUrl: string | undefined;
      if (!equationsToSolve.length && (selectedStrokes.length > 0 || current.strokes.length > 0) && canvasRef.current) {
        try {
          strokeImageDataUrl = canvasRef.current.toDataURL('image/png');
        } catch {}
      }

      const anchorRef = explicitEquation ?? selectedEqs[0] ?? selectedStickies[0];
      const anchorX = anchorRef ? anchorRef.x + anchorRef.w + 32 : Math.round((-current.viewport.panX + 420) / current.viewport.zoom);
      const anchorY = anchorRef ? anchorRef.y : Math.round((-current.viewport.panY + 90) / current.viewport.zoom);

      const res = await studioApi<{ solutionCard: WhiteboardSolutionCard; board: WhiteboardRecord | null }>(
        '/api/v1/studios/whiteboard/solve',
        studioJson({
          boardId: current.id,
          prompt: tutorPrompt,
          equations: equationsToSolve,
          stickyTexts,
          shapeLabels,
          strokeCount: selectedStrokes.length || current.strokes.length,
          strokeImageDataUrl,
          anchorX,
          anchorY,
          notebookId: current.notebookId || undefined,
          autoPlace: true,
          useAi,
        }),
      );

      if (res.board) {
        setPast(p => [...p.slice(-34), cloneSnap(current)]);
        setFuture([]);
        setBoard(res.board);
        setBoards(prev => [res.board!, ...prev.filter(b => b.id !== res.board!.id)]);
        setDirty(false);
      } else {
        commitChange(b => ({ ...b, solutions: [...b.solutions, res.solutionCard] }));
      }
      setSelectedIds(new Set([res.solutionCard.id]));
      setNotice(`Placed step-by-step annotated solution card (${res.solutionCard.mode}) on the board.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not solve selection on board');
    } finally {
      setSolving(false);
    }
  };

  const exportSvg = async () => {
    if (!board) return;
    if (dirty) await saveBoard();
    window.location.assign(`/api/v1/studios/whiteboard?id=${encodeURIComponent(board.id)}&format=svg`);
  };

  const exportPng = async () => {
    if (!board) return;
    try {
      if (dirty) await saveBoard();
      const res = await fetch(`/api/v1/studios/whiteboard?id=${encodeURIComponent(board.id)}&format=svg`, { credentials: 'same-origin' });
      const svgXml = await res.text();
      const blob = new Blob([svgXml], { type: 'image/svg+xml;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const img = new Image();
      await new Promise<void>((resolve, reject) => {
        img.onload = () => resolve();
        img.onerror = () => reject(new Error('Failed to rasterize board SVG'));
        img.src = url;
      });
      const out = document.createElement('canvas');
      out.width = Math.min(3600, (img.width || 1280) * 2);
      out.height = Math.min(3600, (img.height || 800) * 2);
      const ctx = out.getContext('2d');
      if (!ctx) return;
      ctx.drawImage(img, 0, 0, out.width, out.height);
      URL.revokeObjectURL(url);
      out.toBlob(png => {
        if (png) triggerBlobDownload(png, (board.title.toLowerCase().replace(/[^a-z0-9]+/g, '-') || 'whiteboard') + '.png');
      }, 'image/png');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Board PNG export failed');
    }
  };

  const allShapes = useMemo(() => {
    if (!board) return [];
    return activeShapeRef.current ? [...board.shapes, activeShapeRef.current] : board.shapes;
  }, [board, renderTick]);

  return (
    <div className="wb-amoled-root">
    <VisualStudioShell
      tab="whiteboard"
      kicker="Visual Studio · Infinite Canvas"
      title="Study Whiteboard"
      subtitle="Infinite pan-zoom HTML5 Canvas + SVG study board with pressure-smoothed freehand ink, shapes & arrows, sticky notes, live LaTeX equation cards, diagram paste, undo/redo, and one-click AI Tutor / Deterministic Equation Solving right on the board."
      actions={
        board ? (
          <>
            <button type="button" className="vs-btn" onClick={() => void createNewBoard('Whiteboard ' + (boards.length + 1))}>
              + New Board
            </button>
            <button type="button" className="vs-btn" onClick={() => void exportSvg()}>
              Export .svg
            </button>
            <button type="button" className="vs-btn" onClick={() => void exportPng()}>
              Export .png
            </button>
            <button type="button" className="vs-btn vs-btn-primary" disabled={saving || !dirty} onClick={() => void saveBoard()}>
              {saving ? 'Saving…' : dirty ? 'Save Board' : 'Saved'}
            </button>
          </>
        ) : null
      }
    >
      <style>{WB_CSS}</style>
      <input
        ref={fileInputRef}
        type="file"
        accept="image/png,image/jpeg,image/webp,image/gif"
        hidden
        onChange={e => {
          const file = e.target.files?.[0];
          if (file) insertImageFile(file);
          e.target.value = '';
        }}
      />

      <div className="vs-col" style={{ gap: 12 }}>
        {/* Board metadata & AI Tutor / Equation Solver Bar */}
        {board ? (
          <Panel>
            <div className="vs-col" style={{ gap: 10 }}>
              <div className="vs-row" style={{ justifyContent: 'space-between' }}>
                <div className="vs-row" style={{ flex: 1, minWidth: 240 }}>
                  <input
                    className="vs-input"
                    style={{ maxWidth: 270, fontWeight: 700 }}
                    value={board.title}
                    onChange={e => {
                      setDirty(true);
                      setBoard(curr => (curr ? { ...curr, title: e.target.value } : curr));
                    }}
                    aria-label="Whiteboard title"
                  />
                  <select
                    className="vs-select"
                    style={{ maxWidth: 230 }}
                    value={board.notebookId ?? ''}
                    onChange={e => {
                      setDirty(true);
                      setBoard(curr => (curr ? { ...curr, notebookId: e.target.value || null } : curr));
                    }}
                  >
                    <option value="">No linked notebook</option>
                    {notebooks.map(nb => (
                      <option key={nb.id} value={nb.id}>
                        Notebook: {nb.title}
                      </option>
                    ))}
                  </select>
                </div>

                {boards.length > 1 ? (
                  <select
                    className="vs-select"
                    style={{ maxWidth: 230 }}
                    value={board.id}
                    onChange={e => {
                      const hit = boards.find(b => b.id === e.target.value);
                      if (hit) {
                        setBoard(hit);
                        setPast([]);
                        setFuture([]);
                        setDirty(false);
                      }
                    }}
                  >
                    {boards.map(b => (
                      <option key={b.id} value={b.id}>
                        Switch: {b.title}
                      </option>
                    ))}
                  </select>
                ) : null}
              </div>

              <div className="wb-tutor-bar">
                <input
                  className="vs-input"
                  style={{ flex: 1, minWidth: 240 }}
                  value={tutorPrompt}
                  placeholder="Ask AI Tutor about selected board elements, or type an equation (e.g. 2x^2 - 7x + 3 = 0) to solve onto the board…"
                  disabled={solving}
                  onChange={e => setTutorPrompt(e.target.value)}
                  onKeyDown={e => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      void solveOnBoard();
                    }
                  }}
                />
                <label style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 12, color: '#a5acc2', cursor: 'pointer' }}>
                  <input type="checkbox" checked={useAi} onChange={e => setUseAi(e.target.checked)} />
                  AI Tutor + Math Solver
                </label>
                <AiButton
                  variant="solid"
                  loadingLabel={['Analyzing board', 'Solving onto board']}
                  doneLabel="Added to board"
                  disabled={solving}
                  onClick={() => solveOnBoard()}
                >
                  Ask AI Tutor / Solve
                </AiButton>
              </div>
            </div>
          </Panel>
        ) : null}

        {error ? <p className="vs-error" role="alert">{error}</p> : null}
        {notice ? <p className="vs-notice" role="status">{notice}</p> : null}

        {/* Compact Ink & Stroke Controls (Drawing tools live in floating CanvasToolbar on the stage) */}
        {board ? (
          <div className="wb-ink-strip" aria-label="Stroke color and width">
            <div className="wb-tool-group">
              <span style={{ fontSize: 11.5, color: '#8a8a92', marginRight: 4 }}>Ink</span>
              {STROKE_COLORS.map(hex => (
                <button
                  key={hex}
                  type="button"
                  className="wb-color-dot"
                  style={{ background: hex }}
                  data-active={color === hex}
                  aria-label={`Ink ${hex}`}
                  onClick={() => setColor(hex)}
                />
              ))}
              <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6, marginLeft: 8, fontSize: 11.5, color: '#8a8a92' }}>
                <span>{penWidth}px</span>
                <input
                  type="range"
                  min={2}
                  max={12}
                  value={penWidth}
                  aria-label={`Stroke width ${penWidth}px`}
                  style={{ width: 72 }}
                  onChange={e => setPenWidth(Number(e.target.value))}
                />
              </label>
            </div>
            <span style={{ fontSize: 11.5, color: '#85858b' }}>
              V Select · H Pan · P Pen · M Highlight · E Erase · R/O/A Shapes · ⌘Z Undo
            </span>
          </div>
        ) : null}

        {/* Infinite Hybrid Canvas + SVG + Structured Cards Stage */}
        {board ? (
          <div
            ref={stageRef}
            className="wb-stage"
            data-grid={board.viewport.grid}
            style={{
              cursor: tool === 'pan' || spaceHeld ? 'grab' : tool === 'pen' || tool === 'highlighter' ? 'crosshair' : 'default',
              backgroundPosition: `${board.viewport.panX}px ${board.viewport.panY}px`,
            }}
            onPointerDown={onStagePointerDown}
            onPointerMove={onStagePointerMove}
            onPointerUp={onStagePointerUp}
            onWheel={onStageWheel}
          >
            {/* 1. HTML5 Canvas Freehand Layer */}
            <canvas ref={canvasRef} className="wb-canvas" />

            {/* 2. SVG Vector Shapes & Arrows Layer */}
            <svg
              style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', pointerEvents: 'none', overflow: 'visible' }}
              aria-hidden="true"
            >
              <defs>
                <marker id="wb-live-arrow" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
                  <path d="M 0 1 L 10 5 L 0 9 z" fill="#7dd3fc" />
                </marker>
              </defs>
              <g transform={`translate(${board.viewport.panX} ${board.viewport.panY}) scale(${board.viewport.zoom})`}>
                {allShapes.map(sh => {
                  const sel = selectedIds.has(sh.id);
                  const strokeCol = sel ? '#ffffff' : sh.stroke;
                  if (sh.kind === 'arrow' || sh.kind === 'line') {
                    const x2 = sh.x2 ?? sh.x + sh.w;
                    const y2 = sh.y2 ?? sh.y + sh.h;
                    return (
                      <g key={sh.id}>
                        <line
                          x1={sh.x}
                          y1={sh.y}
                          x2={x2}
                          y2={y2}
                          stroke={strokeCol}
                          strokeWidth={sh.strokeWidth}
                          markerEnd={sh.kind === 'arrow' ? 'url(#wb-live-arrow)' : undefined}
                        />
                        {sh.label ? (
                          <text x={(sh.x + x2) / 2} y={(sh.y + y2) / 2 - 8} textAnchor="middle" fill="#e2e8f0" fontSize={12}>
                            {sh.label}
                          </text>
                        ) : null}
                      </g>
                    );
                  }
                  if (sh.kind === 'ellipse') {
                    const rx = Math.abs(sh.w / 2);
                    const ry = Math.abs(sh.h / 2);
                    return (
                      <ellipse
                        key={sh.id}
                        cx={sh.x + sh.w / 2}
                        cy={sh.y + sh.h / 2}
                        rx={rx}
                        ry={ry}
                        fill="rgba(125,211,252,0.05)"
                        stroke={strokeCol}
                        strokeWidth={sh.strokeWidth}
                      />
                    );
                  }
                  const rx = sh.w < 0 ? sh.x + sh.w : sh.x;
                  const ry = sh.h < 0 ? sh.y + sh.h : sh.y;
                  return (
                    <rect
                      key={sh.id}
                      x={rx}
                      y={ry}
                      width={Math.abs(sh.w)}
                      height={Math.abs(sh.h)}
                      rx={10}
                      fill="rgba(157,180,255,0.05)"
                      stroke={strokeCol}
                      strokeWidth={sh.strokeWidth}
                    />
                  );
                })}
              </g>
            </svg>

            {/* 3. World-Transformed Interactive Cards Layer */}
            <div
              className="wb-world"
              style={{
                transform: `translate(${board.viewport.panX}px, ${board.viewport.panY}px) scale(${board.viewport.zoom})`,
              }}
            >
              {/* Sticky Notes */}
              {board.stickies.map(sk => {
                const pal = STICKY_PALETTE[sk.color] ?? STICKY_PALETTE.amber;
                return (
                  <div
                    key={sk.id}
                    className="wb-card"
                    data-selected={selectedIds.has(sk.id)}
                    style={{
                      left: sk.x,
                      top: sk.y,
                      width: sk.w,
                      minHeight: sk.h,
                      background: pal.bg,
                      border: `1.4px solid ${pal.border}`,
                    }}
                    onPointerDown={() => setSelectedIds(new Set([sk.id]))}
                  >
                    <div
                      className="wb-card-bar"
                      style={{ color: pal.accent }}
                      onPointerDown={e => startCardDrag(e, 'sticky', sk.id, sk.x, sk.y)}
                    >
                      <span>Sticky Note</span>
                      <div style={{ display: 'flex', gap: 4 }}>
                        {(['amber', 'cyan', 'emerald', 'violet', 'rose'] as StickyColor[]).map(c => (
                          <button
                            key={c}
                            type="button"
                            onPointerDown={e => e.stopPropagation()}
                            onClick={() =>
                              commitChange(curr => ({
                                ...curr,
                                stickies: curr.stickies.map(item => (item.id === sk.id ? { ...item, color: c } : item)),
                              }))
                            }
                            style={{
                              width: 11,
                              height: 11,
                              borderRadius: '50%',
                              border: 'none',
                              cursor: 'pointer',
                              background: STICKY_PALETTE[c].accent,
                            }}
                            aria-label={`Color ${c}`}
                          />
                        ))}
                        <button
                          type="button"
                          className="wb-mini-btn"
                          onPointerDown={e => e.stopPropagation()}
                          onClick={() => commitChange(curr => ({ ...curr, stickies: curr.stickies.filter(i => i.id !== sk.id) }))}
                        >
                          ×
                        </button>
                      </div>
                    </div>
                    <div className="wb-card-body">
                      <input
                        value={sk.title}
                        onChange={e =>
                          commitChange(
                            curr => ({
                              ...curr,
                              stickies: curr.stickies.map(item => (item.id === sk.id ? { ...item, title: e.target.value } : item)),
                            }),
                            false,
                          )
                        }
                        style={{ background: 'transparent', border: 0, color: '#fff', fontWeight: 700, fontSize: 13, outline: 'none' }}
                      />
                      <textarea
                        value={sk.text}
                        onChange={e =>
                          commitChange(
                            curr => ({
                              ...curr,
                              stickies: curr.stickies.map(item => (item.id === sk.id ? { ...item, text: e.target.value } : item)),
                            }),
                            false,
                          )
                        }
                        style={{
                          background: 'transparent',
                          border: 0,
                          color: '#dfe3f0',
                          font: 'inherit',
                          fontSize: 12.5,
                          lineHeight: 1.45,
                          resize: 'vertical',
                          minHeight: 84,
                          outline: 'none',
                        }}
                      />
                    </div>
                  </div>
                );
              })}

              {/* LaTeX / Math Equation Cards */}
              {board.equations.map(eq => (
                <div
                  key={eq.id}
                  className="wb-card"
                  data-selected={selectedIds.has(eq.id)}
                  style={{
                    left: eq.x,
                    top: eq.y,
                    width: eq.w,
                    minHeight: eq.h,
                    background: '#0c0f19',
                    border: '1.5px solid #354570',
                  }}
                  onPointerDown={() => setSelectedIds(new Set([eq.id]))}
                >
                  <div
                    className="wb-card-bar"
                    style={{ color: '#9db4ff' }}
                    onPointerDown={e => startCardDrag(e, 'eq', eq.id, eq.x, eq.y)}
                  >
                    <span>∑ {eq.label}</span>
                    <div style={{ display: 'flex', gap: 5 }}>
                      <button
                        type="button"
                        className="wb-mini-btn"
                        style={{ background: 'rgba(110,231,183,.18)', borderColor: '#6ee7b7', color: '#6ee7b7' }}
                        onPointerDown={e => e.stopPropagation()}
                        onClick={() => void solveOnBoard(eq)}
                        disabled={solving}
                      >
                        ⚡ Solve
                      </button>
                      <button
                        type="button"
                        className="wb-mini-btn"
                        onPointerDown={e => e.stopPropagation()}
                        onClick={() => commitChange(curr => ({ ...curr, equations: curr.equations.filter(i => i.id !== eq.id) }))}
                      >
                        ×
                      </button>
                    </div>
                  </div>
                  <div className="wb-card-body">
                    <div
                      style={{
                        padding: '8px 10px',
                        borderRadius: 8,
                        background: '#070910',
                        border: '1px solid #1b2136',
                        fontSize: 18,
                        color: '#f8fafc',
                        textAlign: 'center',
                      }}
                    >
                      <SafeMathFormula latex={eq.latex} />
                    </div>
                    <input
                      className="vs-input"
                      style={{ fontSize: 12, padding: '6px 8px', fontFamily: 'ui-monospace,monospace' }}
                      value={eq.latex}
                      placeholder="LaTeX or equation (e.g. x^2 - 5x + 6 = 0)"
                      onChange={e =>
                        commitChange(
                          curr => ({
                            ...curr,
                            equations: curr.equations.map(item => (item.id === eq.id ? { ...item, latex: e.target.value } : item)),
                          }),
                          false,
                        )
                      }
                    />
                    <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap' }}>
                      {QUICK_MATH_SNIPPETS.map(sn => (
                        <button
                          key={sn.label}
                          type="button"
                          className="wb-mini-btn"
                          onClick={() =>
                            commitChange(curr => ({
                              ...curr,
                              equations: curr.equations.map(item => (item.id === eq.id ? { ...item, latex: sn.latex } : item)),
                            }))
                          }
                        >
                          {sn.label}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>
              ))}

              {/* Pasted Image / Diagram Cards */}
              {board.images.map(img => (
                <div
                  key={img.id}
                  className="wb-card"
                  data-selected={selectedIds.has(img.id)}
                  style={{
                    left: img.x,
                    top: img.y,
                    width: img.w,
                    background: '#0b0d14',
                    border: '1.4px solid #283048',
                  }}
                  onPointerDown={() => setSelectedIds(new Set([img.id]))}
                >
                  <div
                    className="wb-card-bar"
                    style={{ color: '#7dd3fc' }}
                    onPointerDown={e => startCardDrag(e, 'img', img.id, img.x, img.y)}
                  >
                    <span>{img.caption}</span>
                    <button
                      type="button"
                      className="wb-mini-btn"
                      onPointerDown={e => e.stopPropagation()}
                      onClick={() => commitChange(curr => ({ ...curr, images: curr.images.filter(i => i.id !== img.id) }))}
                    >
                      ×
                    </button>
                  </div>
                  <div style={{ padding: 8 }}>
                    <img src={img.dataUrl} alt={img.caption} style={{ width: '100%', height: 'auto', display: 'block', borderRadius: 8 }} />
                  </div>
                </div>
              ))}

              {/* Step-by-Step Annotated AI / Math Solution Cards */}
              {board.solutions.map(sol => (
                <div
                  key={sol.id}
                  className="wb-card"
                  data-selected={selectedIds.has(sol.id)}
                  style={{
                    left: sol.x,
                    top: sol.y,
                    width: sol.w,
                    background: '#081310',
                    border: '1.6px solid #236850',
                  }}
                  onPointerDown={() => setSelectedIds(new Set([sol.id]))}
                >
                  <div
                    className="wb-card-bar"
                    style={{ color: '#6ee7b7' }}
                    onPointerDown={e => startCardDrag(e, 'sol', sol.id, sol.x, sol.y)}
                  >
                    <span>✓ Solution · {sol.mode}</span>
                    <button
                      type="button"
                      className="wb-mini-btn"
                      onPointerDown={e => e.stopPropagation()}
                      onClick={() => commitChange(curr => ({ ...curr, solutions: curr.solutions.filter(i => i.id !== sol.id) }))}
                    >
                      ×
                    </button>
                  </div>
                  <div className="wb-card-body" style={{ maxHeight: 380 }}>
                    <div
                      style={{
                        padding: '8px 10px',
                        borderRadius: 9,
                        background: 'rgba(110,231,183,.12)',
                        border: '1px solid rgba(110,231,183,.38)',
                        color: '#ecfdf5',
                        fontWeight: 700,
                        fontSize: 13.5,
                      }}
                    >
                      {sol.finalAnswer}
                    </div>
                    <div style={{ fontSize: 12, color: '#9cc2b5' }}>{sol.summary}</div>
                    <ol style={{ margin: 0, paddingLeft: 18, display: 'flex', flexDirection: 'column', gap: 6, fontSize: 12, color: '#e2f5ee' }}>
                      {sol.steps.map((step, idx) => (
                        <li key={idx}>
                          <strong style={{ color: '#6ee7b7' }}>{step.title}:</strong> {step.detail}
                        </li>
                      ))}
                    </ol>
                    {sol.verification ? (
                      <div style={{ fontSize: 11, color: '#7fa89a', borderTop: '1px solid #183a2e', paddingTop: 6 }}>
                        {sol.verification}
                      </div>
                    ) : null}
                  </div>
                </div>
              ))}
            </div>

            {/* Viewport Zoom & Grid HUD */}
            <div className="wb-hud">
              <button
                type="button"
                className="wb-mini-btn"
                onClick={() =>
                  setBoard(curr =>
                    curr ? { ...curr, viewport: { ...curr.viewport, zoom: Math.max(0.3, Math.round((curr.viewport.zoom - 0.15) * 100) / 100) } } : curr,
                  )
                }
              >
                −
              </button>
              <span>{Math.round(board.viewport.zoom * 100)}%</span>
              <button
                type="button"
                className="wb-mini-btn"
                onClick={() =>
                  setBoard(curr =>
                    curr ? { ...curr, viewport: { ...curr.viewport, zoom: Math.min(3.5, Math.round((curr.viewport.zoom + 0.15) * 100) / 100) } } : curr,
                  )
                }
              >
                +
              </button>
              <button
                type="button"
                className="wb-mini-btn"
                onClick={() => setBoard(curr => (curr ? { ...curr, viewport: { ...curr.viewport, panX: 40, panY: 36, zoom: 1 } } : curr))}
              >
                Reset View
              </button>
              <button
                type="button"
                className="wb-mini-btn"
                onClick={() =>
                  setBoard(curr => {
                    if (!curr) return curr;
                    const nextGrid = curr.viewport.grid === 'dots' ? 'grid' : curr.viewport.grid === 'grid' ? 'none' : 'dots';
                    return { ...curr, viewport: { ...curr.viewport, grid: nextGrid } };
                  })
                }
              >
                Grid: {board.viewport.grid}
              </button>
            </div>

            <div onPointerDown={e => e.stopPropagation()} onWheel={e => e.stopPropagation()}>
              <CanvasToolbar
                placement="floating"
                ariaLabel="Whiteboard tools"
                activeTool={tool}
                onSelectTool={id => setTool(id as ToolKind)}
                tools={[
                  { id: 'select', label: 'Select', shortcut: 'V', icon: <MousePointer2 size={16} /> },
                  { id: 'pan', label: 'Pan', shortcut: 'H', icon: <Hand size={16} /> },
                  { id: 'pen', label: 'Pen', shortcut: 'P', icon: <Pencil size={16} /> },
                  { id: 'highlighter', label: 'Highlighter', shortcut: 'M', icon: <Highlighter size={16} /> },
                  { id: 'eraser', label: 'Eraser', shortcut: 'E', icon: <Eraser size={16} /> },
                ]}
                shapeTools={[
                  { id: 'rect', label: 'Rectangle', shortcut: 'R', icon: <Square size={15} /> },
                  { id: 'ellipse', label: 'Ellipse', shortcut: 'O', icon: <Circle size={15} /> },
                  { id: 'arrow', label: 'Arrow', shortcut: 'A', icon: <ArrowUpRight size={16} /> },
                ]}
                actions={[
                  { id: 'sticky', label: 'Sticky note', shortcut: 'N', icon: <StickyNote size={15} />, onClick: () => addSticky('amber') },
                  { id: 'equation', label: 'LaTeX equation', shortcut: 'L', icon: <Sigma size={15} />, onClick: () => addEquation('x^2 - 5x + 6 = 0') },
                  { id: 'image', label: 'Add image', shortcut: 'I', icon: <ImagePlus size={15} />, onClick: () => fileInputRef.current?.click() },
                ]}
                undo={{ onClick: undo, disabled: !past.length }}
                redo={{ onClick: redo, disabled: !future.length }}
                statusText={`${Math.round(board.viewport.zoom * 100)}%`}
                trailingActions={[
                  {
                    id: 'zoom-out',
                    label: 'Zoom out',
                    icon: <Minus size={14} />,
                    onClick: () =>
                      setBoard(curr =>
                        curr ? { ...curr, viewport: { ...curr.viewport, zoom: Math.max(0.3, Math.round((curr.viewport.zoom - 0.15) * 100) / 100) } } : curr,
                      ),
                  },
                  {
                    id: 'zoom-in',
                    label: 'Zoom in',
                    icon: <Plus size={14} />,
                    onClick: () =>
                      setBoard(curr =>
                        curr ? { ...curr, viewport: { ...curr.viewport, zoom: Math.min(3.5, Math.round((curr.viewport.zoom + 0.15) * 100) / 100) } } : curr,
                      ),
                  },
                  {
                    id: 'reset-view',
                    label: 'Reset view',
                    icon: <RotateCcw size={14} />,
                    onClick: () =>
                      setBoard(curr => (curr ? { ...curr, viewport: { ...curr.viewport, panX: 40, panY: 36, zoom: 1 } } : curr)),
                  },
                ]}
              />
            </div>
          </div>
        ) : null}
      </div>
    </VisualStudioShell>
    </div>
  );
}
