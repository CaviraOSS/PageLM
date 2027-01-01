'use client';

import type {
  BioAnatomyPayload,
  BioCellPayload,
  BioGeneticsPayload,
  BioProcessesPayload,
} from '../../../../../modules/simulations/biology';
import { fmtNum } from '../../../../../modules/simulations/math-ast';

type BioAny = BioCellPayload | BioAnatomyPayload | BioGeneticsPayload | BioProcessesPayload;

export default function BiologyStage({
  payload,
  onPatchParam,
}: {
  payload: BioAny;
  onPatchParam?: (key: string, value: number | string) => void;
}) {
  if (payload.kind === 'bio-cell') {
    const cx = 310, cy = 215;
    const scale = Math.sqrt(payload.cellVolumeFactor);
    const active = payload.organelles.find(o => o.id === payload.selectedOrganelle) ?? payload.organelles[0];

    return (
      <svg viewBox="0 0 760 430" role="img" aria-label={`Interactive ${payload.cellType} cell organelle diagram`}>
        <title>Interactive {payload.cellType} Cell Ultrastructure</title>
        <rect width="760" height="430" fill="#020305" />
        <text x="28" y="34" fill="#8b92a6" fontSize="11" fontFamily="var(--mono)">
          CLICK ANY ORGANELLE TO INSPECT · {payload.cellType.toUpperCase()} CELL ({payload.tonicity.toUpperCase()})
        </text>

        {payload.cellType !== 'animal' && (
          <rect
            x={cx - 206}
            y={cy - 148}
            width="412"
            height="296"
            rx={payload.cellType === 'plant' ? 28 : 130}
            fill="#0a1612"
            stroke="#4b7b5c"
            strokeWidth="4"
          />
        )}

        {payload.organelles.filter(o => o.present).map(org => {
          const isSelected = org.id === payload.selectedOrganelle;
          const ox = cx + org.x * scale;
          const oy = cy + org.y * scale;
          const rx = (org.id === 'membrane' ? org.rx * scale : org.rx);
          const ry = (org.id === 'membrane' ? org.ry * scale : org.ry);
          return (
            <g
              key={org.id}
              onClick={() => onPatchParam?.('selectedOrganelle', org.id)}
              style={{ cursor: 'pointer' }}
            >
              <ellipse
                cx={ox}
                cy={oy}
                rx={rx}
                ry={ry}
                fill={org.id === 'membrane' ? '#081119' : org.color}
                fillOpacity={org.id === 'membrane' ? 0.85 : isSelected ? 0.36 : 0.2}
                stroke={org.color}
                strokeWidth={isSelected ? 3 : 1.7}
              />
              {org.id !== 'membrane' && (
                <text x={ox} y={oy + 4} textAnchor="middle" fill="#eef4f8" fontSize="10" fontWeight="600" fontFamily="var(--mono)">
                  {org.name.split(' ')[0]}
                </text>
              )}
            </g>
          );
        })}

        <g transform="translate(532, 68)">
          <rect x="0" y="0" width="206" height="295" rx="12" fill="#070a10" stroke="#1a2130" />
          <text x="14" y="28" fill="#8ad6a3" fontSize="10.5" fontWeight="700" fontFamily="var(--mono)">INSPECTED ORGANELLE</text>
          <text x="14" y="52" fill="#f3f6fb" fontSize="13.5" fontWeight="700">{active.name}</text>
          <foreignObject x="14" y="66" width="178" height="210">
            <div style={{ color: '#adb4c6', fontSize: '12px', lineHeight: 1.5 }}>
              {active.role}
            </div>
          </foreignObject>
        </g>
      </svg>
    );
  }

  if (payload.kind === 'bio-anatomy') {
    const n = payload.nodes;
    return (
      <svg viewBox="0 0 760 430" role="img" aria-label={`Anatomical ${payload.system} physiology diagram`}>
        <title>Anatomical Systems Physiology: {payload.system}</title>
        <rect width="760" height="430" fill="#020305" />
        <text x="28" y="34" fill="#8b92a6" fontSize="11" fontFamily="var(--mono)">
          ANATOMICAL PHYSIOLOGY · {payload.system.toUpperCase()} SYSTEM
        </text>

        {n.length >= 4 && (
          <g stroke="#283552" strokeWidth="3.2" fill="none">
            <path d={`M ${n[0].x} ${n[0].y} Q ${(n[0].x + n[1].x) / 2 - 30} ${n[1].y} ${n[1].x} ${n[1].y}`} stroke="#7ca0ff" strokeOpacity="0.6" />
            <path d={`M ${n[1].x} ${n[1].y} Q ${(n[1].x + n[2].x) / 2 + 30} ${n[1].y} ${n[2].x} ${n[2].y}`} stroke="#e68a95" strokeOpacity="0.7" />
            <path d={`M ${n[2].x} ${n[2].y} Q ${(n[2].x + n[3].x) / 2 + 30} ${n[3].y} ${n[3].x} ${n[3].y}`} stroke="#e68a95" strokeOpacity="0.7" />
            <path d={`M ${n[3].x} ${n[3].y} Q ${(n[3].x + n[0].x) / 2 - 30} ${n[3].y} ${n[0].x} ${n[0].y}`} stroke="#7ca0ff" strokeOpacity="0.6" />
          </g>
        )}

        {n.map((node, idx) => (
          <g key={node.id} transform={`translate(${node.x}, ${node.y})`}>
            <rect x="-88" y="-34" width="176" height="68" rx="12" fill="#080c14" stroke={idx % 2 === 0 ? '#8ad6a3' : '#7ca0ff'} strokeWidth="1.9" />
            <text x="0" y="-8" textAnchor="middle" fill="#f3f6fb" fontSize="11.5" fontWeight="650">
              {node.label}
            </text>
            <text x="0" y="14" textAnchor="middle" fill="#8ad6a3" fontSize="11" fontFamily="var(--mono)">
              {node.metric}
            </text>
          </g>
        ))}
      </svg>
    );
  }

  if (payload.kind === 'bio-genetics') {
    const gx = 370, gy = 365, gw = 345, gh = 278;
    const maxG = Math.max(1, payload.generations.length - 1);
    const toPath = (pick: (g: BioGeneticsPayload['generations'][number]) => number) =>
      payload.generations
        .map((g, i) => `${i === 0 ? 'M' : 'L'} ${(gx + (g.gen / maxG) * gw).toFixed(1)} ${(gy - pick(g) * gh).toFixed(1)}`)
        .join(' ');

    return (
      <svg viewBox="0 0 760 430" role="img" aria-label="Mendelian Punnett grid and Hardy-Weinberg allele frequency trajectory">
        <title>Mendelian Punnett Square &amp; Hardy-Weinberg Evolution</title>
        <rect width="760" height="430" fill="#020305" />
        <text x="38" y="34" fill="#8b92a6" fontSize="11" fontFamily="var(--mono)">PUNNETT MATRIX ({payload.parent1} × {payload.parent2})</text>

        <g transform="translate(55, 86)">
          <text x="85" y="-12" textAnchor="middle" fill="#8ad6a3" fontSize="13" fontWeight="700" fontFamily="var(--mono)">{payload.parent2[0]}</text>
          <text x="195" y="-12" textAnchor="middle" fill="#8ad6a3" fontSize="13" fontWeight="700" fontFamily="var(--mono)">{payload.parent2[1]}</text>
          <text x="12" y="58" textAnchor="middle" fill="#7ca0ff" fontSize="13" fontWeight="700" fontFamily="var(--mono)">{payload.parent1[0]}</text>
          <text x="12" y="168" textAnchor="middle" fill="#7ca0ff" fontSize="13" fontWeight="700" fontFamily="var(--mono)">{payload.parent1[1]}</text>

          {payload.punnett.map((cell, idx) => {
            const r = Math.floor(idx / 2), c = idx % 2;
            const x = 32 + c * 110, y = 6 + r * 110;
            return (
              <g key={idx}>
                <rect
                  x={x}
                  y={y}
                  width="102"
                  height="102"
                  rx="12"
                  fill={cell.dominant ? '#0d1b15' : '#16111c'}
                  stroke={cell.dominant ? '#8ad6a3' : '#c5b3ef'}
                  strokeWidth="1.8"
                />
                <text x={x + 51} y={y + 48} textAnchor="middle" fill="#f3f6fb" fontSize="20" fontWeight="700" fontFamily="var(--mono)">
                  {cell.genotype}
                </text>
                <text x={x + 51} y={y + 74} textAnchor="middle" fill={cell.dominant ? '#8ad6a3' : '#c5b3ef'} fontSize="10.5" fontFamily="var(--mono)">
                  {cell.dominant ? 'Dominant (25%)' : 'Recessive (25%)'}
                </text>
              </g>
            );
          })}
        </g>

        <text x={gx} y="34" fill="#8b92a6" fontSize="11" fontFamily="var(--mono)">POPULATION ALLELE &amp; GENOTYPE EVOLUTION</text>
        <line x1={gx} y1={gy} x2={gx + gw} y2={gy} stroke="#283046" />
        <line x1={gx} y1={gy - gh} x2={gx} y2={gy} stroke="#283046" />
        <path d={toPath(g => g.p)} fill="none" stroke="#8ad6a3" strokeWidth="2.6" />
        <path d={toPath(g => g.q)} fill="none" stroke="#c5b3ef" strokeWidth="2.2" />
        <path d={toPath(g => g.freqAa)} fill="none" stroke="#e3c58b" strokeDasharray="5 4" strokeWidth="1.8" />
        <text x={gx} y="395" fill="#8b92a6" fontSize="10.5" fontFamily="var(--mono)">
          Green = p(A) · Violet = q(a) · Dashed Gold = 2pq (Heterozygotes)
        </text>
      </svg>
    );
  }

  const xs = payload.curve.map(p => p.x);
  const ys = payload.curve.flatMap(p => [p.yPrimary, p.ySecondary, ...(p.yTertiary !== undefined ? [p.yTertiary] : [])]);
  const xMin = Math.min(...xs), xMax = Math.max(...xs);
  const yMin = Math.min(0, ...ys), yMax = Math.max(...ys) * 1.08 || 1;
  const gx = 68, gy = 368, gw = 650, gh = 298;
  const mx = (x: number) => gx + ((x - xMin) / (xMax - xMin || 1)) * gw;
  const my = (y: number) => gy - ((y - yMin) / (yMax - yMin || 1)) * gh;

  const p1 = payload.curve.map((p, i) => `${i === 0 ? 'M' : 'L'} ${mx(p.x).toFixed(1)} ${my(p.yPrimary).toFixed(1)}`).join(' ');
  const p2 = payload.curve.map((p, i) => `${i === 0 ? 'M' : 'L'} ${mx(p.x).toFixed(1)} ${my(p.ySecondary).toFixed(1)}`).join(' ');
  const p3 = payload.curve[0]?.yTertiary !== undefined
    ? payload.curve.map((p, i) => `${i === 0 ? 'M' : 'L'} ${mx(p.x).toFixed(1)} ${my(p.yTertiary ?? 0).toFixed(1)}`).join(' ')
    : '';

  return (
    <svg viewBox="0 0 760 430" role="img" aria-label={`Biological process plot: ${payload.yLabel} versus ${payload.xLabel}`}>
      <title>Biological Process Curve</title>
      <rect width="760" height="430" fill="#020305" />
      <text x={gx} y="34" fill="#8b92a6" fontSize="11" fontFamily="var(--mono)">
        GREEN = {payload.primaryLegend.toUpperCase()} · DASHED = {payload.secondaryLegend.toUpperCase()}
      </text>
      <line x1={gx} y1={gy} x2={gx + gw} y2={gy} stroke="#283046" />
      <line x1={gx} y1={gy - gh} x2={gx} y2={gy} stroke="#283046" />
      <path d={p2} fill="none" stroke="#7ca0ff" strokeDasharray="6 4" strokeWidth="1.9" />
      {p3 && <path d={p3} fill="none" stroke="#e3c58b" strokeDasharray="3 4" strokeWidth="1.6" />}
      <path d={p1} fill="none" stroke="#8ad6a3" strokeWidth="2.8" />
      <circle cx={mx(Math.min(xMax, Math.max(xMin, payload.markerX)))} cy={my(payload.markerY)} r="5.5" fill="#f3f6fb" stroke="#8ad6a3" strokeWidth="2" />
      <text x={gx + gw / 2} y="404" textAnchor="middle" fill="#8b92a6" fontSize="11" fontFamily="var(--mono)">{payload.xLabel}</text>
      <text x="18" y="64" fill="#8b92a6" fontSize="10.5" fontFamily="var(--mono)">{ fmtNum(yMax, 0) }</text>
    </svg>
  );
}
