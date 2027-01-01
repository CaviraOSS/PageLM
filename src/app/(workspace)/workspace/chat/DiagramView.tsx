'use client';

import { useEffect, useId, useMemo, useRef, useState, type FormEvent } from 'react';
import {
  DIAGRAM_LIMITS,
  chat_artifact_title,
} from './diagram-helpers';
import type {
  DiagramArtifactData,
  DiagramDirection,
  DiagramEdge,
  DiagramNode,
  DiagramNodeShape,
} from '../../../../modules/workspace/contracts';
import { parse_diagram_artifact } from '../../../../modules/workspace/contracts';

function wrapWords(raw: string, maxChars: number, maxLines: number): string[] {
  const words = raw.trim().split(/\s+/).filter(Boolean);
  if (!words.length) return [''];
  const lines: string[] = [];
  let current = '';
  for (let i = 0; i < words.length; i++) {
    let word = words[i];
    if (word.length > maxChars) {
      word = word.slice(0, maxChars - 1) + '…';
    }
    const candidate = current ? `${current} ${word}` : word;
    if (candidate.length <= maxChars || !current) {
      current = candidate;
    } else {
      if (lines.length === maxLines - 1) {
        const rest = [current, word, ...words.slice(i + 1)].join(' ');
        current = rest.length > maxChars ? rest.slice(0, maxChars - 1) + '…' : rest;
        break;
      }
      lines.push(current);
      current = word;
    }
  }
  if (current) lines.push(current);
  return lines.slice(0, maxLines);
}

type PositionedNode = DiagramNode & {
  x: number;
  y: number;
  width: number;
  height: number;
  rank: number;
  labelLines: string[];
  detailLines: string[];
};

type PositionedEdge = DiagramEdge & {
  key: string;
  path: string;
  labelX: number;
  labelY: number;
  isBack: boolean;
};

function layoutDiagram(data: DiagramArtifactData, directionOverride?: DiagramDirection) {
  const direction = directionOverride ?? data.direction ?? 'TB';
  const nodes = data.nodes;
  const nodeById = new Map(nodes.map((node, index) => [node.id, { node, index }]));
  const validEdges = data.edges.filter(edge => nodeById.has(edge.from) && nodeById.has(edge.to) && edge.from !== edge.to);

  const inDeg = new Map<string, number>();
  const outMap = new Map<string, string[]>();
  const inMap = new Map<string, string[]>();
  for (const node of nodes) {
    inDeg.set(node.id, 0);
    outMap.set(node.id, []);
    inMap.set(node.id, []);
  }
  for (const edge of validEdges) {
    inDeg.set(edge.to, (inDeg.get(edge.to) ?? 0) + 1);
    outMap.get(edge.from)!.push(edge.to);
    inMap.get(edge.to)!.push(edge.from);
  }

  // Deterministic Kahn sort with cycle breaking for feedback loops
  const remaining = new Set(nodes.map(n => n.id));
  const workingIn = new Map(inDeg);
  const topoOrder: string[] = [];
  while (remaining.size > 0) {
    let pick: string | undefined;
    for (const id of remaining) {
      if ((workingIn.get(id) ?? 0) <= 0) {
        pick = id;
        break;
      }
    }
    if (!pick) {
      let bestScore = -Infinity;
      for (const id of remaining) {
        const score = (outMap.get(id)?.length ?? 0) - (workingIn.get(id) ?? 0);
        if (score > bestScore) {
          bestScore = score;
          pick = id;
        }
      }
    }
    const chosen = pick!;
    remaining.delete(chosen);
    topoOrder.push(chosen);
    for (const target of outMap.get(chosen) ?? []) {
      if (remaining.has(target)) {
        workingIn.set(target, (workingIn.get(target) ?? 1) - 1);
      }
    }
  }

  const orderPos = new Map(topoOrder.map((id, idx) => [id, idx]));
  const rawRank = new Map<string, number>();
  for (const id of topoOrder) rawRank.set(id, 0);
  for (const id of topoOrder) {
    const r = rawRank.get(id) ?? 0;
    for (const target of outMap.get(id) ?? []) {
      if ((orderPos.get(target) ?? 0) > (orderPos.get(id) ?? 0)) {
        rawRank.set(target, Math.max(rawRank.get(target) ?? 0, r + 1));
      }
    }
  }

  const distinctRanks = [...new Set([...rawRank.values()])].sort((a, b) => a - b);
  const compactRankMap = new Map(distinctRanks.map((r, i) => [r, i]));
  const layers: string[][] = distinctRanks.map(() => []);
  for (const node of nodes) {
    const r = compactRankMap.get(rawRank.get(node.id) ?? 0) ?? 0;
    layers[r].push(node.id);
  }

  // Barycenter crossing reduction passes
  const layerIndex = () => {
    const pos = new Map<string, number>();
    for (const layer of layers) layer.forEach((id, idx) => pos.set(id, idx));
    return pos;
  };
  for (let pass = 0; pass < 3; pass++) {
    for (let r = 1; r < layers.length; r++) {
      const pos = layerIndex();
      layers[r].sort((a, b) => {
        const pa = (inMap.get(a) ?? []).filter(p => (compactRankMap.get(rawRank.get(p) ?? 0) ?? 0) < r);
        const pb = (inMap.get(b) ?? []).filter(p => (compactRankMap.get(rawRank.get(p) ?? 0) ?? 0) < r);
        const ba = pa.length ? pa.reduce((s, p) => s + (pos.get(p) ?? 0), 0) / pa.length : (pos.get(a) ?? 0);
        const bb = pb.length ? pb.reduce((s, p) => s + (pos.get(p) ?? 0), 0) / pb.length : (pos.get(b) ?? 0);
        return ba - bb;
      });
    }
    for (let r = layers.length - 2; r >= 0; r--) {
      const pos = layerIndex();
      layers[r].sort((a, b) => {
        const ca = (outMap.get(a) ?? []).filter(c => (compactRankMap.get(rawRank.get(c) ?? 0) ?? 0) > r);
        const cb = (outMap.get(b) ?? []).filter(c => (compactRankMap.get(rawRank.get(c) ?? 0) ?? 0) > r);
        const ba = ca.length ? ca.reduce((s, c) => s + (pos.get(c) ?? 0), 0) / ca.length : (pos.get(a) ?? 0);
        const bb = cb.length ? cb.reduce((s, c) => s + (pos.get(c) ?? 0), 0) / cb.length : (pos.get(b) ?? 0);
        return ba - bb;
      });
    }
  }

  const measured = new Map<string, Omit<PositionedNode, 'x' | 'y'>>();
  for (let r = 0; r < layers.length; r++) {
    for (const id of layers[r]) {
      const { node } = nodeById.get(id)!;
      const shape = node.shape ?? 'rounded';
      const isDiamond = shape === 'diamond';
      const labelLines = wrapWords(node.label, isDiamond ? 20 : 24, 2);
      const detailLines = node.detail ? wrapWords(node.detail, isDiamond ? 24 : 30, 2) : [];
      const longestLabel = Math.max(...labelLines.map(l => l.length), 6);
      const longestDetail = detailLines.length ? Math.max(...detailLines.map(l => l.length)) : 0;
      const charSpan = Math.max(longestLabel * 7.6, longestDetail * 6.4);
      const width = isDiamond
        ? Math.round(Math.max(186, Math.min(256, charSpan * 1.25 + 62)))
        : Math.round(Math.max(152, Math.min(228, charSpan + 34)));
      const textHeight = labelLines.length * 18 + (detailLines.length ? 5 + detailLines.length * 14 : 0);
      const height = isDiamond
        ? Math.round(Math.max(84, textHeight + 44))
        : Math.round(Math.max(52, textHeight + 24));
      measured.set(id, {
        ...node,
        shape,
        width,
        height,
        rank: r,
        labelLines,
        detailLines,
      });
    }
  }

  const padX = 36;
  const padY = 32;
  const placed = new Map<string, PositionedNode>();
  let canvasWidth = 520;
  let canvasHeight = 260;

  if (direction === 'TB') {
    const rankGap = 64;
    const siblingGap = 28;
    const layerWidths = layers.map(layer =>
      layer.reduce((sum, id) => sum + measured.get(id)!.width, 0) + Math.max(0, layer.length - 1) * siblingGap
    );
    const layerHeights = layers.map(layer =>
      Math.max(...layer.map(id => measured.get(id)!.height), 52)
    );
    canvasWidth = Math.max(480, Math.max(...layerWidths, 320) + padX * 2);
    let cursorY = padY;
    for (let r = 0; r < layers.length; r++) {
      const layer = layers[r];
      const rowWidth = layerWidths[r];
      const rowHeight = layerHeights[r];
      let cursorX = (canvasWidth - rowWidth) / 2;
      for (const id of layer) {
        const m = measured.get(id)!;
        placed.set(id, {
          ...m,
          x: Math.round(cursorX),
          y: Math.round(cursorY + (rowHeight - m.height) / 2),
        });
        cursorX += m.width + siblingGap;
      }
      cursorY += rowHeight + (r < layers.length - 1 ? rankGap : 0);
    }
    canvasHeight = Math.max(200, cursorY + padY);
  } else {
    const rankGap = 82;
    const siblingGap = 26;
    const layerWidths = layers.map(layer =>
      Math.max(...layer.map(id => measured.get(id)!.width), 152)
    );
    const layerHeights = layers.map(layer =>
      layer.reduce((sum, id) => sum + measured.get(id)!.height, 0) + Math.max(0, layer.length - 1) * siblingGap
    );
    canvasHeight = Math.max(220, Math.max(...layerHeights, 140) + padY * 2);
    let cursorX = padX;
    for (let r = 0; r < layers.length; r++) {
      const layer = layers[r];
      const colWidth = layerWidths[r];
      const colHeight = layerHeights[r];
      let cursorY = (canvasHeight - colHeight) / 2;
      for (const id of layer) {
        const m = measured.get(id)!;
        placed.set(id, {
          ...m,
          x: Math.round(cursorX + (colWidth - m.width) / 2),
          y: Math.round(cursorY),
        });
        cursorY += m.height + siblingGap;
      }
      cursorX += colWidth + (r < layers.length - 1 ? rankGap : 0);
    }
    canvasWidth = Math.max(480, cursorX + padX);
  }

  const pairCounts = new Map<string, number>();
  const positionedEdges: PositionedEdge[] = validEdges.map((edge, idx) => {
    const source = placed.get(edge.from)!;
    const target = placed.get(edge.to)!;
    const pairKey = [edge.from, edge.to].sort().join('::');
    const pairOffsetIndex = pairCounts.get(pairKey) ?? 0;
    pairCounts.set(pairKey, pairOffsetIndex + 1);
    const isBack = target.rank <= source.rank;

    let sx: number, sy: number, tx: number, ty: number, cx1: number, cy1: number, cx2: number, cy2: number;
    if (direction === 'TB') {
      if (!isBack) {
        const shift = pairOffsetIndex ? (pairOffsetIndex % 2 === 1 ? 18 : -18) : 0;
        sx = source.x + source.width / 2 + shift;
        sy = source.y + source.height;
        tx = target.x + target.width / 2 + shift;
        ty = target.y - 3;
        const dy = Math.max(28, (ty - sy) * 0.48);
        cx1 = sx;
        cy1 = sy + dy;
        cx2 = tx;
        cy2 = ty - dy;
      } else if (target.rank === source.rank) {
        const goRight = target.x >= source.x;
        sx = goRight ? source.x + source.width : source.x;
        sy = source.y + source.height / 2;
        tx = goRight ? target.x - 3 : target.x + target.width + 3;
        ty = target.y + target.height / 2;
        const arc = -38 - pairOffsetIndex * 18;
        cx1 = (sx + tx) / 2;
        cy1 = Math.min(sy, ty) + arc;
        cx2 = cx1;
        cy2 = cy1;
      } else {
        const rightSide = source.x + source.width / 2 >= canvasWidth / 2;
        const sidePad = 44 + pairOffsetIndex * 18;
        sx = rightSide ? source.x + source.width : source.x;
        sy = source.y + source.height / 2;
        tx = rightSide ? target.x + target.width + 3 : target.x - 3;
        ty = target.y + target.height / 2;
        const railX = rightSide
          ? Math.max(sx, tx) + sidePad
          : Math.min(sx, tx) - sidePad;
        canvasWidth = Math.max(canvasWidth, rightSide ? railX + 28 : canvasWidth);
        cx1 = railX;
        cy1 = sy;
        cx2 = railX;
        cy2 = ty;
      }
    } else {
      if (!isBack) {
        const shift = pairOffsetIndex ? (pairOffsetIndex % 2 === 1 ? 14 : -14) : 0;
        sx = source.x + source.width;
        sy = source.y + source.height / 2 + shift;
        tx = target.x - 3;
        ty = target.y + target.height / 2 + shift;
        const dx = Math.max(32, (tx - sx) * 0.48);
        cx1 = sx + dx;
        cy1 = sy;
        cx2 = tx - dx;
        cy2 = ty;
      } else {
        const bottomRail = source.y + source.height / 2 >= canvasHeight / 2;
        const railPad = 42 + pairOffsetIndex * 16;
        sx = source.x + source.width / 2;
        sy = bottomRail ? source.y + source.height : source.y;
        tx = target.x + target.width / 2;
        ty = bottomRail ? target.y + target.height + 3 : target.y - 3;
        const railY = bottomRail
          ? Math.max(sy, ty) + railPad
          : Math.min(sy, ty) - railPad;
        canvasHeight = Math.max(canvasHeight, bottomRail ? railY + 28 : canvasHeight);
        cx1 = sx;
        cy1 = railY;
        cx2 = tx;
        cy2 = railY;
      }
    }

    const labelX = Math.round(0.125 * sx + 0.375 * cx1 + 0.375 * cx2 + 0.125 * tx);
    const labelY = Math.round(0.125 * sy + 0.375 * cy1 + 0.375 * cy2 + 0.125 * ty);
    return {
      ...edge,
      key: `${edge.from}->${edge.to}#${idx}`,
      path: `M ${sx.toFixed(1)} ${sy.toFixed(1)} C ${cx1.toFixed(1)} ${cy1.toFixed(1)}, ${cx2.toFixed(1)} ${cy2.toFixed(1)}, ${tx.toFixed(1)} ${ty.toFixed(1)}`,
      labelX,
      labelY,
      isBack,
    };
  });

  return {
    direction,
    width: Math.ceil(canvasWidth),
    height: Math.ceil(canvasHeight),
    nodes: [...placed.values()],
    edges: positionedEdges,
  };
}

export function DiagramView({
  title,
  data,
  compact = false,
}: {
  title: string;
  data: DiagramArtifactData;
  compact?: boolean;
}) {
  const markerBase = useId().replace(/[^a-zA-Z0-9_-]/g, '');
  const [viewDirection, setViewDirection] = useState<DiagramDirection>(data.direction ?? 'TB');
  const [activeNodeId, setActiveNodeId] = useState<string | null>(null);
  useEffect(() => { setViewDirection(data.direction ?? 'TB'); }, [data.direction]);

  const layout = useMemo(() => layoutDiagram(data, viewDirection), [data, viewDirection]);
  const labelById = useMemo(() => new Map(data.nodes.map(n => [n.id, n.label])), [data.nodes]);

  const connectedNodes = useMemo(() => {
    if (!activeNodeId) return null;
    const set = new Set<string>([activeNodeId]);
    for (const edge of layout.edges) {
      if (edge.from === activeNodeId) set.add(edge.to);
      if (edge.to === activeNodeId) set.add(edge.from);
    }
    return set;
  }, [activeNodeId, layout.edges]);

  return <div className="chat-diagram-root">
    {!compact && <div className="chat-diagram-toolbar">
      <span className="chat-diagram-meta">
        {data.nodes.length} nodes · {data.edges.length} connection{data.edges.length === 1 ? '' : 's'}
      </span>
      <div className="chat-diagram-view-controls" role="group" aria-label="Diagram layout orientation">
        <button type="button" aria-pressed={viewDirection === 'TB'} onClick={() => setViewDirection('TB')}>Top → Bottom</button>
        <button type="button" aria-pressed={viewDirection === 'LR'} onClick={() => setViewDirection('LR')}>Left → Right</button>
        {activeNodeId && <button type="button" onClick={() => setActiveNodeId(null)}>Clear focus</button>}
      </div>
    </div>}
    <div className="chat-diagram-canvas" role="region" aria-label={`${title} interactive diagram`} tabIndex={0}>
      <svg
        viewBox={`0 0 ${layout.width} ${layout.height}`}
        width={layout.width}
        height={layout.height}
        className="chat-diagram-svg"
        role="img"
        aria-label={title}
      >
        <defs>
          <marker id={`${markerBase}-arrow`} viewBox="0 0 10 10" refX="8.5" refY="5" markerWidth="6.5" markerHeight="6.5" orient="auto-start-reverse">
            <path d="M 0 1.5 L 9 5 L 0 8.5 z" fill="#8fa4d8" />
          </marker>
          <marker id={`${markerBase}-arrow-hi`} viewBox="0 0 10 10" refX="8.5" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
            <path d="M 0 1.5 L 9 5 L 0 8.5 z" fill="#d5e2ff" />
          </marker>
        </defs>

        {layout.edges.map(edge => {
          const highlighted = activeNodeId ? (edge.from === activeNodeId || edge.to === activeNodeId) : false;
          const dimmed = activeNodeId ? !highlighted : false;
          const labelText = edge.label?.trim() || '';
          const pillW = labelText ? Math.min(200, Math.max(38, labelText.length * 6.5 + 16)) : 0;
          return <g key={edge.key} className={`chat-diagram-edge${highlighted ? ' is-highlighted' : ''}${dimmed ? ' is-dimmed' : ''}`}>
            <path
              d={edge.path}
              fill="none"
              stroke={highlighted ? '#d5e2ff' : edge.isBack ? '#7c8db8' : '#6f82b3'}
              strokeWidth={highlighted ? 2.2 : 1.55}
              strokeDasharray={edge.isBack ? '5 4' : undefined}
              markerEnd={`url(#${markerBase}-${highlighted ? 'arrow-hi' : 'arrow'})`}
            />
            {labelText && <g transform={`translate(${edge.labelX}, ${edge.labelY})`}>
              <rect
                x={-pillW / 2}
                y={-10}
                width={pillW}
                height={20}
                rx={6}
                fill="#0b0c10"
                stroke={highlighted ? '#8fa7df' : '#323748'}
                strokeWidth={1}
              />
              <text
                x={0}
                y={3.5}
                textAnchor="middle"
                fill={highlighted ? '#edf2ff' : '#c8cde0'}
                fontSize="11"
                fontWeight="500"
              >
                {labelText.length > 28 ? labelText.slice(0, 27) + '…' : labelText}
              </text>
            </g>}
          </g>;
        })}

        {layout.nodes.map(node => {
          const isSelected = activeNodeId === node.id;
          const isNeighbor = connectedNodes ? connectedNodes.has(node.id) : false;
          const dimmed = activeNodeId ? !isNeighbor : false;
          const shape = node.shape ?? 'rounded';
          const cx = node.x + node.width / 2;
          const cy = node.y + node.height / 2;
          const totalTextLines = node.labelLines.length + node.detailLines.length;
          const startY = cy - ((totalTextLines - 1) * 16) / 2 + (node.detailLines.length ? -1 : 4);
          const stroke = isSelected
            ? '#d9e4ff'
            : isNeighbor && activeNodeId
              ? '#9bb2ec'
              : shape === 'diamond'
                ? '#5c5882'
                : shape === 'pill'
                  ? '#4b618a'
                  : '#3a4054';
          const fill = isSelected
            ? '#182032'
            : shape === 'diamond'
              ? '#13121c'
              : shape === 'pill'
                ? '#111824'
                : '#11131a';

          return <g
            key={node.id}
            tabIndex={0}
            role="button"
            aria-pressed={isSelected}
            aria-label={`${node.label}${node.detail ? `: ${node.detail}` : ''}`}
            className={`chat-diagram-node${isSelected ? ' is-selected' : ''}${dimmed ? ' is-dimmed' : ''}`}
            onClick={() => setActiveNodeId(prev => prev === node.id ? null : node.id)}
            onMouseEnter={() => setActiveNodeId(node.id)}
            onMouseLeave={() => setActiveNodeId(prev => prev === node.id ? null : prev)}
            onFocus={() => setActiveNodeId(node.id)}
            onBlur={() => setActiveNodeId(prev => prev === node.id ? null : prev)}
            onKeyDown={event => {
              if (event.key === 'Enter' || event.key === ' ') {
                event.preventDefault();
                setActiveNodeId(prev => prev === node.id ? null : node.id);
              }
            }}
          >
            {shape === 'diamond' ? (
              <polygon
                points={`${cx},${node.y} ${node.x + node.width},${cy} ${cx},${node.y + node.height} ${node.x},${cy}`}
                fill={fill}
                stroke={stroke}
                strokeWidth={isSelected ? 2 : 1.35}
              />
            ) : (
              <rect
                x={node.x}
                y={node.y}
                width={node.width}
                height={node.height}
                rx={shape === 'pill' ? node.height / 2 : shape === 'box' ? 4 : 11}
                fill={fill}
                stroke={stroke}
                strokeWidth={isSelected ? 2 : 1.35}
              />
            )}
            {shape === 'box' && (
              <rect
                x={node.x}
                y={node.y}
                width={3.5}
                height={node.height}
                rx={2}
                fill={isSelected ? '#c9d9ff' : '#7389c2'}
              />
            )}
            {node.labelLines.map((line, lineIdx) => (
              <text
                key={`l-${lineIdx}`}
                x={cx}
                y={startY + lineIdx * 17}
                textAnchor="middle"
                fill="#f0f2f8"
                fontSize="12.5"
                fontWeight="600"
              >
                {line}
              </text>
            ))}
            {node.detailLines.map((line, lineIdx) => (
              <text
                key={`d-${lineIdx}`}
                x={cx}
                y={startY + node.labelLines.length * 17 + 2 + lineIdx * 14}
                textAnchor="middle"
                fill="#a8afc4"
                fontSize="11"
              >
                {line}
              </text>
            ))}
          </g>;
        })}
      </svg>
    </div>

    {!compact && <details className="chat-data-alternative">
      <summary>View nodes & connections table</summary>
      <div className="chat-data-scroll" role="region" aria-label={`${title} connections table`} tabIndex={0}>
        <table className="chat-data-table">
          <caption className="chat-sr">{title} connections</caption>
          <thead>
            <tr>
              <th scope="col">From</th>
              <th scope="col">Relation</th>
              <th scope="col">To</th>
            </tr>
          </thead>
          <tbody>
            {data.edges.map((edge, idx) => (
              <tr key={idx}>
                <th scope="row">{labelById.get(edge.from) ?? edge.from}</th>
                <td>{edge.label || '→'}</td>
                <td>{labelById.get(edge.to) ?? edge.to}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </details>}
  </div>;
}

type EditableNode = {
  key: number;
  id: string;
  label: string;
  detail: string;
  shape: DiagramNodeShape;
};

type EditableEdge = {
  key: number;
  from: string;
  to: string;
  label: string;
};

export function DiagramEditor({
  data,
  initialTitle,
  stale,
  saving,
  onCancel,
  onSave,
}: {
  data: DiagramArtifactData;
  initialTitle: string;
  stale: boolean;
  saving: boolean;
  onCancel: () => void;
  onSave: (title: string, nextData: DiagramArtifactData) => Promise<void>;
}) {
  const [title, setTitle] = useState(initialTitle);
  const [direction, setDirection] = useState<DiagramDirection>(data.direction ?? 'TB');
  const [nodes, setNodes] = useState<EditableNode[]>(() =>
    data.nodes.map((node, key) => ({
      key,
      id: node.id,
      label: node.label,
      detail: node.detail ?? '',
      shape: node.shape ?? 'rounded',
    }))
  );
  const [edges, setEdges] = useState<EditableEdge[]>(() =>
    data.edges.map((edge, key) => ({
      key,
      from: edge.from,
      to: edge.to,
      label: edge.label ?? '',
    }))
  );
  const [showPreview, setShowPreview] = useState(true);
  const [error, setError] = useState('');
  const titleInput = useRef<HTMLInputElement>(null);
  const nextKey = useRef(data.nodes.length + data.edges.length + 10);

  useEffect(() => { titleInput.current?.focus(); }, []);

  const livePreview = useMemo(() => parse_diagram_artifact({
    version: 1,
    format: 'diagram',
    direction,
    nodes: nodes.map(n => ({
      id: n.id,
      label: n.label.trim() || 'Untitled node',
      ...(n.detail.trim() ? { detail: n.detail.trim() } : {}),
      shape: n.shape,
    })),
    edges: edges
      .filter(e => e.from !== e.to)
      .map(e => ({
        from: e.from,
        to: e.to,
        ...(e.label.trim() ? { label: e.label.trim() } : {}),
      })),
  }), [direction, nodes, edges]);

  function addNode() {
    if (nodes.length >= DIAGRAM_LIMITS.nodesMax) return;
    const key = nextKey.current++;
    const usedIds = new Set(nodes.map(n => n.id));
    let n = nodes.length + 1;
    while (usedIds.has(`n${n}`)) n++;
    const newId = `n${n}`;
    const previousLast = nodes.at(-1)?.id;
    setNodes(prev => [...prev, { key, id: newId, label: `Step ${prev.length + 1}`, detail: '', shape: 'rounded' }]);
    if (previousLast && edges.length < DIAGRAM_LIMITS.edgesMax) {
      const edgeKey = nextKey.current++;
      setEdges(prev => [...prev, { key: edgeKey, from: previousLast, to: newId, label: '' }]);
    }
  }

  function removeNode(targetId: string) {
    if (nodes.length <= DIAGRAM_LIMITS.nodesMin) return;
    const remainingNodes = nodes.filter(n => n.id !== targetId);
    let remainingEdges = edges.filter(e => e.from !== targetId && e.to !== targetId);
    if (!remainingEdges.length && remainingNodes.length >= 2) {
      remainingEdges = [{
        key: nextKey.current++,
        from: remainingNodes[0].id,
        to: remainingNodes[1].id,
        label: '',
      }];
    }
    setNodes(remainingNodes);
    setEdges(remainingEdges);
  }

  function addEdge() {
    if (edges.length >= DIAGRAM_LIMITS.edgesMax || nodes.length < 2) return;
    const existingPairs = new Set(edges.map(e => `${e.from}->${e.to}:${e.label.trim().toLowerCase()}`));
    let from = nodes[0].id;
    let to = nodes[1].id;
    outer: for (let i = 0; i < nodes.length; i++) {
      for (let j = 0; j < nodes.length; j++) {
        if (i === j) continue;
        if (!existingPairs.has(`${nodes[i].id}->${nodes[j].id}:`)) {
          from = nodes[i].id;
          to = nodes[j].id;
          break outer;
        }
      }
    }
    setEdges(prev => [...prev, { key: nextKey.current++, from, to, label: '' }]);
  }

  function submit(event: FormEvent) {
    event.preventDefault();
    if (saving || stale) return;
    const parsedTitle = chat_artifact_title.safeParse(title);
    if (!parsedTitle.success) {
      setError('Enter a diagram title without HTML markup.');
      return;
    }
    const parsedDiagram = parse_diagram_artifact({
      version: 1,
      format: 'diagram',
      direction,
      nodes: nodes.map(node => ({
        id: node.id,
        label: node.label,
        ...(node.detail.trim() ? { detail: node.detail } : {}),
        shape: node.shape,
      })),
      edges: edges.map(edge => ({
        from: edge.from,
        to: edge.to,
        ...(edge.label.trim() ? { label: edge.label } : {}),
      })),
    });
    if (!parsedDiagram) {
      setError('Use non-empty plain-text node labels, distinct source/target nodes on each connection, and no duplicate edges or HTML markup.');
      return;
    }
    setError('');
    void onSave(parsedTitle.data, parsedDiagram);
  }

  return <form className="chat-data-editor chat-diagram-editor" onSubmit={submit}>
    <fieldset disabled={saving}>
      <div className="chat-diagram-editor-top">
        <label className="chat-data-title-field">Title
          <input ref={titleInput} value={title} onChange={e => setTitle(e.target.value)} maxLength={DIAGRAM_LIMITS.titleMax} required />
        </label>
        <label className="chat-data-title-field">Layout
          <select aria-label="Diagram layout direction" value={direction} onChange={e => setDirection(e.target.value as DiagramDirection)}>
            <option value="TB">Top to bottom</option>
            <option value="LR">Left to right</option>
          </select>
        </label>
      </div>

      <div className="chat-diagram-section">
        <div className="chat-diagram-section-head">
          <strong>Nodes ({nodes.length}/{DIAGRAM_LIMITS.nodesMax})</strong>
          <button type="button" className="chat-link" disabled={nodes.length >= DIAGRAM_LIMITS.nodesMax} onClick={addNode}>+ Add node</button>
        </div>
        <div className="chat-data-scroll" role="region" tabIndex={0} aria-label="Edit diagram nodes">
          <table className="chat-data-table chat-data-inputs">
            <caption className="chat-sr">Diagram nodes</caption>
            <thead>
              <tr>
                <th scope="col">Node label</th>
                <th scope="col">Subtitle / detail (optional)</th>
                <th scope="col">Shape</th>
                <th scope="col"><span className="chat-sr">Remove</span></th>
              </tr>
            </thead>
            <tbody>
              {nodes.map((node, idx) => (
                <tr key={node.key}>
                  <td>
                    <input
                      type="text"
                      required
                      maxLength={DIAGRAM_LIMITS.labelMax}
                      aria-label={`Node ${idx + 1} label`}
                      value={node.label}
                      onChange={e => {
                        const value = e.target.value;
                        setNodes(prev => prev.map(item => item.key === node.key ? { ...item, label: value } : item));
                      }}
                    />
                  </td>
                  <td>
                    <input
                      type="text"
                      maxLength={DIAGRAM_LIMITS.detailMax}
                      placeholder="Optional note or mechanism"
                      aria-label={`Node ${idx + 1} detail`}
                      value={node.detail}
                      onChange={e => {
                        const value = e.target.value;
                        setNodes(prev => prev.map(item => item.key === node.key ? { ...item, detail: value } : item));
                      }}
                    />
                  </td>
                  <td>
                    <select
                      aria-label={`Node ${idx + 1} shape`}
                      value={node.shape}
                      onChange={e => {
                        const shape = e.target.value as DiagramNodeShape;
                        setNodes(prev => prev.map(item => item.key === node.key ? { ...item, shape } : item));
                      }}
                    >
                      <option value="rounded">Concept</option>
                      <option value="box">Process</option>
                      <option value="diamond">Decision</option>
                      <option value="pill">Terminal</option>
                    </select>
                  </td>
                  <td>
                    <button
                      type="button"
                      className="chat-data-remove"
                      aria-label={`Remove node ${node.label || idx + 1}`}
                      disabled={nodes.length <= DIAGRAM_LIMITS.nodesMin}
                      onClick={() => removeNode(node.id)}
                    >
                      ×
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      <div className="chat-diagram-section">
        <div className="chat-diagram-section-head">
          <strong>Connections ({edges.length}/{DIAGRAM_LIMITS.edgesMax})</strong>
          <button type="button" className="chat-link" disabled={edges.length >= DIAGRAM_LIMITS.edgesMax || nodes.length < 2} onClick={addEdge}>+ Add connection</button>
        </div>
        <div className="chat-data-scroll" role="region" tabIndex={0} aria-label="Edit diagram connections">
          <table className="chat-data-table chat-data-inputs">
            <caption className="chat-sr">Diagram connections</caption>
            <thead>
              <tr>
                <th scope="col">From node</th>
                <th scope="col">Edge label (optional)</th>
                <th scope="col">To node</th>
                <th scope="col"><span className="chat-sr">Remove</span></th>
              </tr>
            </thead>
            <tbody>
              {edges.map((edge, idx) => (
                <tr key={edge.key}>
                  <td>
                    <select
                      aria-label={`Connection ${idx + 1} source node`}
                      value={edge.from}
                      onChange={e => {
                        const from = e.target.value;
                        setEdges(prev => prev.map(item => {
                          if (item.key !== edge.key) return item;
                          const fallbackTo = item.to === from ? (nodes.find(n => n.id !== from)?.id ?? item.to) : item.to;
                          return { ...item, from, to: fallbackTo };
                        }));
                      }}
                    >
                      {nodes.map((n, nIdx) => (
                        <option key={n.id} value={n.id}>{n.label.trim() || `Node ${nIdx + 1}`}</option>
                      ))}
                    </select>
                  </td>
                  <td>
                    <input
                      type="text"
                      maxLength={DIAGRAM_LIMITS.edgeLabelMax}
                      placeholder="e.g. leads to, Yes, ATP"
                      aria-label={`Connection ${idx + 1} label`}
                      value={edge.label}
                      onChange={e => {
                        const label = e.target.value;
                        setEdges(prev => prev.map(item => item.key === edge.key ? { ...item, label } : item));
                      }}
                    />
                  </td>
                  <td>
                    <select
                      aria-label={`Connection ${idx + 1} target node`}
                      value={edge.to}
                      onChange={e => {
                        const to = e.target.value;
                        setEdges(prev => prev.map(item => {
                          if (item.key !== edge.key) return item;
                          const fallbackFrom = item.from === to ? (nodes.find(n => n.id !== to)?.id ?? item.from) : item.from;
                          return { ...item, to, from: fallbackFrom };
                        }));
                      }}
                    >
                      {nodes.map((n, nIdx) => (
                        <option key={n.id} value={n.id}>{n.label.trim() || `Node ${nIdx + 1}`}</option>
                      ))}
                    </select>
                  </td>
                  <td>
                    <button
                      type="button"
                      className="chat-data-remove"
                      aria-label={`Remove connection ${idx + 1}`}
                      disabled={edges.length <= DIAGRAM_LIMITS.edgesMin}
                      onClick={() => setEdges(prev => prev.filter(item => item.key !== edge.key))}
                    >
                      ×
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {livePreview && <div className="chat-diagram-live-preview">
        <button type="button" className="chat-link" onClick={() => setShowPreview(v => !v)}>
          {showPreview ? 'Hide live preview' : 'Show live preview'}
        </button>
        {showPreview && <DiagramView title={title || 'Diagram preview'} data={livePreview} compact />}
      </div>}

      <div className="chat-data-editor-actions">
        <span className="chat-data-note">Click any node in the diagram to highlight its incoming and outgoing paths.</span>
        <div>
          <button type="button" className="chat-link" onClick={onCancel}>Cancel</button>
          <button type="submit" className="chat-link chat-data-primary" disabled={stale}>{saving ? 'Saving…' : 'Save diagram'}</button>
        </div>
      </div>
    </fieldset>
    {error && <p role="alert">{error}</p>}
  </form>;
}
