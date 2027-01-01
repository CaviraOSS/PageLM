'use client';

import type {
  CsDijkstraPayload,
  CsSortingPayload,
  CsStructuresPayload,
  CsTreesPayload,
} from '../../../../../modules/simulations/cs';

type CsAny = CsSortingPayload | CsTreesPayload | CsDijkstraPayload | CsStructuresPayload;

export default function CsStage({ payload }: { payload: CsAny }) {
  if (payload.kind === 'cs-sorting') {
    const vals = payload.frame.values;
    const maxV = Math.max(100, ...vals);
    const x0 = 52, yBase = 368, w = 656, maxH = 285;
    const barGap = 5;
    const barW = Math.max(8, w / vals.length - barGap);

    return (
      <svg viewBox="0 0 760 430" role="img" aria-label={`${payload.algorithm} array state visualization`}>
        <title>{payload.algorithm} Step Trace</title>
        <rect width="760" height="430" fill="#020305" />
        <text x={x0} y="34" fill="#8b92a6" fontSize="11" fontFamily="var(--mono)">
          {payload.algorithm.toUpperCase()} · {payload.frame.caption}
        </text>

        {vals.map((v, idx) => {
          const bh = (v / maxV) * maxH;
          const bx = x0 + idx * (barW + barGap);
          const isSwap = payload.frame.swapping.includes(idx);
          const isCmp = payload.frame.comparing.includes(idx);
          const isPivot = payload.frame.pivot === idx;
          const isSorted = idx >= payload.frame.sortedFrom;
          const fill = isSwap
            ? '#e3ad87'
            : isPivot
              ? '#c5b3ef'
              : isCmp
                ? '#7ca0ff'
                : isSorted
                  ? '#8ad6a3'
                  : '#24314a';
          return (
            <g key={idx}>
              <rect x={bx} y={yBase - bh} width={barW} height={bh} rx="4" fill={fill} />
              <text x={bx + barW / 2} y={yBase + 18} textAnchor="middle" fill="#9aa2b5" fontSize="10" fontFamily="var(--mono)">
                {v}
              </text>
            </g>
          );
        })}
        <line x1={x0 - 8} y1={yBase} x2={x0 + w} y2={yBase} stroke="#242c40" />
        <text x={x0} y="408" fill="#777f92" fontSize="10.5" fontFamily="var(--mono)">
          AMBER = SWAP/WRITE · BLUE = COMPARE · VIOLET = PIVOT · GREEN = LOCKED SORTED
        </text>
      </svg>
    );
  }

  if (payload.kind === 'cs-trees') {
    return (
      <svg viewBox="0 0 760 430" role="img" aria-label={`${payload.mode.toUpperCase()} binary tree structure and traversal`}>
        <title>{payload.mode.toUpperCase()} Tree Structure &amp; Traversal</title>
        <rect width="760" height="430" fill="#020305" />
        <text x="28" y="32" fill="#8b92a6" fontSize="11" fontFamily="var(--mono)">
          {payload.mode.toUpperCase()} TREE · {payload.traversal.toUpperCase()} WALK: {payload.orderSequence.join(' → ')}
        </text>

        {payload.edges.map(e => (
          <line key={`${e.from}-${e.to}`} x1={e.x1} y1={e.y1} x2={e.x2} y2={e.y2} stroke="#2d3956" strokeWidth="2" />
        ))}

        {payload.nodes.map(n => (
          <g key={n.key} transform={`translate(${n.x}, ${n.y})`}>
            <circle
              r="21"
              fill={n.isCurrent ? '#1d2d4f' : n.visitRank !== null ? '#0f231b' : '#0a0e17'}
              stroke={n.isCurrent ? '#7ca0ff' : Math.abs(n.balance) > 1 ? '#e3ad87' : n.visitRank !== null ? '#8ad6a3' : '#384669'}
              strokeWidth={n.isCurrent ? 2.8 : 1.8}
            />
            <text y="4" textAnchor="middle" fill="#f3f6fb" fontSize="12.5" fontWeight="700" fontFamily="var(--mono)">
              {n.key}
            </text>
            <text x="25" y="-10" fill={Math.abs(n.balance) > 1 ? '#e3ad87' : '#7f89a1'} fontSize="9.5" fontFamily="var(--mono)">
              bf={n.balance}
            </text>
            {n.visitRank !== null && (
              <text y="34" textAnchor="middle" fill="#8ad6a3" fontSize="10" fontFamily="var(--mono)">
                #{n.visitRank}
              </text>
            )}
          </g>
        ))}
      </svg>
    );
  }

  if (payload.kind === 'cs-dijkstra') {
    const byId = new Map(payload.nodes.map(n => [n.id, n]));
    const onShortest = (u: string, v: string) => {
      for (let i = 0; i < payload.shortestPath.length - 1; i++) {
        const a = payload.shortestPath[i], b = payload.shortestPath[i + 1];
        if ((a === u && b === v) || (a === v && b === u)) return true;
      }
      return false;
    };

    return (
      <svg viewBox="0 0 760 430" role="img" aria-label="Dijkstra shortest-path weighted network graph">
        <title>Dijkstra Shortest-Path Routing Graph</title>
        <rect width="760" height="430" fill="#020305" />
        <text x="28" y="32" fill="#8b92a6" fontSize="11" fontFamily="var(--mono)">
          DIJKSTRA ROUTING ({payload.source} → {payload.target}) · {payload.step.caption}
        </text>

        {payload.edges.map(e => {
          const nu = byId.get(e.u)!, nv = byId.get(e.v)!;
          const isPath = onShortest(e.u, e.v);
          const isActive =
            payload.step.activeEdge &&
            ((payload.step.activeEdge[0] === e.u && payload.step.activeEdge[1] === e.v) ||
              (payload.step.activeEdge[0] === e.v && payload.step.activeEdge[1] === e.u));
          const mx = (nu.x + nv.x) / 2;
          const my = (nu.y + nv.y) / 2;
          return (
            <g key={`${e.u}-${e.v}`}>
              <line
                x1={nu.x}
                y1={nu.y}
                x2={nv.x}
                y2={nv.y}
                stroke={isActive ? '#e3c58b' : isPath ? '#8ad6a3' : '#232c42'}
                strokeWidth={isActive ? 3.4 : isPath ? 3 : 1.7}
              />
              <rect x={mx - 12} y={my - 10} width="24" height="19" rx="5" fill="#06080e" stroke="#1e2536" />
              <text x={mx} y={my + 3} textAnchor="middle" fill={isPath ? '#8ad6a3' : '#aab2c5'} fontSize="10.5" fontFamily="var(--mono)">
                {e.weight}
              </text>
            </g>
          );
        })}

        {payload.nodes.map(n => {
          const settled = payload.step.visited.includes(n.id);
          const isCur = payload.step.current === n.id;
          const onOpt = payload.shortestPath.includes(n.id);
          const dVal = payload.step.dist[n.id];
          return (
            <g key={n.id} transform={`translate(${n.x}, ${n.y})`}>
              <circle
                r="24"
                fill={isCur ? '#222a14' : settled ? '#0e1d2f' : '#090c13'}
                stroke={isCur ? '#e3c58b' : onOpt ? '#8ad6a3' : settled ? '#7ca0ff' : '#323c56'}
                strokeWidth={isCur || onOpt ? 2.6 : 1.8}
              />
              <text y="-1" textAnchor="middle" fill="#f4f6fb" fontSize="13" fontWeight="700" fontFamily="var(--mono)">
                {n.id}
              </text>
              <text y="14" textAnchor="middle" fill="#8bc9df" fontSize="10" fontFamily="var(--mono)">
                {Number.isFinite(dVal) ? `d=${dVal}` : '∞'}
              </text>
            </g>
          );
        })}
      </svg>
    );
  }

  if (payload.structure === 'stack' || payload.structure === 'queue') {
    return (
      <svg viewBox="0 0 760 430" role="img" aria-label={`${payload.structure.toUpperCase()} linear data structure`}>
        <title>{payload.structure.toUpperCase()} Pointer Discipline</title>
        <rect width="760" height="430" fill="#020305" />
        <text x="34" y="36" fill="#8b92a6" fontSize="11" fontFamily="var(--mono)">
          {payload.structure.toUpperCase()} · {payload.lastOpCaption}
        </text>

        {payload.linearItems.map((item, idx) => {
          const x = 78 + idx * 96;
          const y = 175;
          return (
            <g key={idx}>
              <rect
                x={x}
                y={y}
                width="82"
                height="74"
                rx="11"
                fill={item.highlight ? '#122238' : '#080c14'}
                stroke={item.highlight ? '#8bc9df' : '#26314a'}
                strokeWidth={item.highlight ? 2.4 : 1.6}
              />
              <text x={x + 41} y={y + 38} textAnchor="middle" fill="#f4f6fb" fontSize="18" fontWeight="700" fontFamily="var(--mono)">
                {item.value}
              </text>
              <text x={x + 41} y={y + 58} textAnchor="middle" fill="#8bc9df" fontSize="10" fontFamily="var(--mono)">
                {item.label}
              </text>
            </g>
          );
        })}
      </svg>
    );
  }

  const rowH = Math.min(36, 330 / payload.buckets.length);
  return (
    <svg viewBox="0 0 760 430" role="img" aria-label={`Hash table buckets using ${payload.structure}`}>
      <title>Hash Table Collision Resolution ({payload.structure})</title>
      <rect width="760" height="430" fill="#020305" />
      <text x="34" y="32" fill="#8b92a6" fontSize="11" fontFamily="var(--mono)">
        {payload.structure.toUpperCase()} · {payload.lastOpCaption}
      </text>

      {payload.buckets.map((b, i) => {
        const y = 54 + i * (rowH + 4);
        return (
          <g key={b.index}>
            <rect
              x="44"
              y={y}
              width="74"
              height={rowH}
              rx="7"
              fill={b.probed ? '#15253a' : '#080b12'}
              stroke={b.probed ? '#8bc9df' : '#1f2638'}
              strokeWidth={b.probed ? 2 : 1.3}
            />
            <text x="81" y={y + rowH / 2 + 4} textAnchor="middle" fill="#aeb6ca" fontSize="11.5" fontFamily="var(--mono)">
              [{b.index}]
            </text>
            {b.entries.map((val, cIdx) => (
              <g key={cIdx} transform={`translate(${142 + cIdx * 92}, ${y})`}>
                <line x1="-24" y1={rowH / 2} x2="0" y2={rowH / 2} stroke="#364463" strokeWidth="1.6" />
                <rect width="72" height={rowH} rx="7" fill="#0e1928" stroke="#7ca0ff" strokeWidth="1.6" />
                <text x="36" y={rowH / 2 + 4} textAnchor="middle" fill="#f2f5fc" fontSize="12.5" fontWeight="650" fontFamily="var(--mono)">
                  {val}
                </text>
              </g>
            ))}
          </g>
        );
      })}
    </svg>
  );
}
