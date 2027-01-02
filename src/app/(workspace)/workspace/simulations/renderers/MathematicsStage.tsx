'use client';

import type { MouseEvent } from 'react';
import type {
  MathGeometryPayload,
  MathPlotterPayload,
  MathVectorsPayload,
} from '../../../../../modules/simulations/mathematics';
import { fmtNum } from '../../../../../modules/simulations/math-ast';

type MathAny = MathPlotterPayload | MathVectorsPayload | MathGeometryPayload;

export default function MathematicsStage({
  payload,
  onPatchParam,
}: {
  payload: MathAny;
  onPatchParam?: (key: string, value: number | string) => void;
}) {
  if (payload.kind === 'math-plotter') {
    const W = 760, H = 430;
    const padL = 52, padR = 24, padT = 36, padB = 38;
    const pw = W - padL - padR;
    const ph = H - padT - padB;
    const sx = (x: number) => padL + ((x - payload.xMin) / (payload.xMax - payload.xMin || 1)) * pw;
    const sy = (y: number) => padT + ph - ((y - payload.yMin) / (payload.yMax - payload.yMin || 1)) * ph;

    const spanX = payload.xMax - payload.xMin;
    const gridStep = spanX <= 6 ? 0.5 : spanX <= 16 ? 1 : 2;
    const vLines: number[] = [];
    for (let x = Math.ceil(payload.xMin / gridStep) * gridStep; x <= payload.xMax; x += gridStep) vLines.push(Number(x.toFixed(4)));
    const hLines: number[] = [];
    for (let y = Math.ceil(payload.yMin / gridStep) * gridStep; y <= payload.yMax; y += gridStep) hLines.push(Number(y.toFixed(4)));

    const handleStageClick = (event: MouseEvent<SVGSVGElement>) => {
      if (!onPatchParam) return;
      const rect = event.currentTarget.getBoundingClientRect();
      if (rect.width <= 0) return;
      const svgX = ((event.clientX - rect.left) / rect.width) * W;
      if (svgX < padL || svgX > padL + pw) return;
      const worldX = payload.xMin + ((svgX - padL) / pw) * (payload.xMax - payload.xMin);
      onPatchParam('traceX', Number(worldX.toFixed(2)));
    };

    const buildPolyline = (pts: { x: number; y: number | null }[]) => {
      const segs: string[] = [];
      let open = false;
      for (const pt of pts) {
        if (pt.y === null) {
          open = false;
          continue;
        }
        const px = sx(pt.x).toFixed(1);
        const py = sy(pt.y).toFixed(1);
        segs.push(`${open ? 'L' : 'M'} ${px} ${py}`);
        open = true;
      }
      return segs.join(' ');
    };

    const shadeD = payload.shadedPolygon.length > 2
      ? payload.shadedPolygon.map((p, i) => `${i === 0 ? 'M' : 'L'} ${sx(p.x).toFixed(1)} ${sy(p.y).toFixed(1)}`).join(' ') + ' Z'
      : '';

    return (
      <svg
        viewBox="0 0 760 430"
        role="img"
        aria-label="Interactive multi-function calculus plotter with tangent line and definite integral"
        onClick={handleStageClick}
        style={{ cursor: 'crosshair' }}
      >
        <title>Graph Studio — Click anywhere to move trace x₀</title>
        <defs>
          <clipPath id="mathPlotClip">
            <rect x={padL} y={padT} width={pw} height={ph} />
          </clipPath>
        </defs>
        <rect width="760" height="430" fill="#020305" />
        <text x={padL} y="23" fill="#8b92a6" fontSize="11" fontFamily="var(--mono)">
          GRAPH STUDIO · CLICK PLOT TO SET x₀ = {fmtNum(payload.traceX, 2)} · VIOLET=f(x) TEAL=g(x) AMBER=h(x)
        </text>

        <g clipPath="url(#mathPlotClip)">
          {vLines.map(x => (
            <line key={`vx-${x}`} x1={sx(x)} y1={padT} x2={sx(x)} y2={padT + ph} stroke={Math.abs(x) < 1e-6 ? '#2d3752' : '#101420'} strokeWidth={Math.abs(x) < 1e-6 ? 1.6 : 1} />
          ))}
          {hLines.map(y => (
            <line key={`hy-${y}`} x1={padL} y1={sy(y)} x2={padL + pw} y2={sy(y)} stroke={Math.abs(y) < 1e-6 ? '#2d3752' : '#101420'} strokeWidth={Math.abs(y) < 1e-6 ? 1.6 : 1} />
          ))}

          {shadeD && <path d={shadeD} fill="#c5b3ef" fillOpacity="0.13" />}

          {payload.riemannBars.map((bar, idx) => {
            const xLeft = sx(bar.x0);
            const width = Math.max(1, sx(bar.x1) - xLeft);
            const yZero = sy(0);
            const ySample = sy(bar.sampleY);
            return (
              <rect
                key={idx}
                x={xLeft}
                y={Math.min(yZero, ySample)}
                width={width}
                height={Math.abs(ySample - yZero)}
                fill="#7dd3c8"
                fillOpacity="0.12"
                stroke="#7dd3c8"
                strokeOpacity="0.4"
                strokeWidth="0.9"
              />
            );
          })}

          {payload.series.map(s => {
            if (!s.points.length) return null;
            const d = buildPolyline(s.points);
            return d ? <path key={s.id} d={d} fill="none" stroke={s.color} strokeWidth={s.id === 'f' ? 2.6 : 2.0} /> : null;
          })}

          {payload.tangentSegment && (
            <line
              x1={sx(payload.tangentSegment.x1)}
              y1={sy(payload.tangentSegment.y1)}
              x2={sx(payload.tangentSegment.x2)}
              y2={sy(payload.tangentSegment.y2)}
              stroke="#e3c58b"
              strokeWidth="2"
              strokeDasharray="6 4"
            />
          )}

          {payload.roots.map((rx, idx) => (
            <circle key={`root-${idx}`} cx={sx(rx)} cy={sy(0)} r="3.8" fill="#8ad6a3" />
          ))}
          {payload.intersectionsFG.map((pt, idx) => (
            <circle key={`int-${idx}`} cx={sx(pt.x)} cy={sy(pt.y)} r="4.5" fill="#e3ad87" stroke="#050608" strokeWidth="1.4" />
          ))}

          {payload.traceY !== null && (
            <>
              <line x1={sx(payload.traceX)} y1={padT} x2={sx(payload.traceX)} y2={padT + ph} stroke="#36415e" strokeDasharray="3 4" />
              <circle cx={sx(payload.traceX)} cy={sy(payload.traceY)} r="5.5" fill="#f5f3ff" stroke="#c5b3ef" strokeWidth="2.2" />
            </>
          )}
        </g>

        <rect x={padL} y={padT} width={pw} height={ph} fill="none" stroke="#1b2131" />
        <text x={padL} y={H - 12} fill="#7e8599" fontSize="10.5" fontFamily="var(--mono)">x ∈ [{fmtNum(payload.xMin, 1)}, {fmtNum(payload.xMax, 1)}]</text>
        <text x={padL + pw} y={H - 12} textAnchor="end" fill="#7e8599" fontSize="10.5" fontFamily="var(--mono)">y ∈ [{fmtNum(payload.yMin, 1)}, {fmtNum(payload.yMax, 1)}]</text>
      </svg>
    );
  }

  if (payload.kind === 'math-vectors') {
    const cx = 380, cy = 220;
    const scale = 165 / payload.bound;
    const mx = (x: number) => cx + x * scale;
    const my = (y: number) => cy - y * scale;

    return (
      <svg viewBox="0 0 760 430" role="img" aria-label="2D vector addition parallelogram and orthogonal projection">
        <title>2D Vector Space: u, v, u + v, and proj_v(u)</title>
        <rect width="760" height="430" fill="#020305" />
        <line x1="60" y1={cy} x2="700" y2={cy} stroke="#1f2638" />
        <line x1={cx} y1="30" x2={cx} y2="400" stroke="#1f2638" />

        <polygon
          points={`${cx},${cy} ${mx(payload.u.x)},${my(payload.u.y)} ${mx(payload.sum.x)},${my(payload.sum.y)} ${mx(payload.v.x)},${my(payload.v.y)}`}
          fill="#c5b3ef"
          fillOpacity="0.09"
          stroke="#465173"
          strokeDasharray="4 4"
        />

        <line x1={mx(payload.u.x)} y1={my(payload.u.y)} x2={mx(payload.projUOnV.x)} y2={my(payload.projUOnV.y)} stroke="#e3c58b" strokeDasharray="3 3" strokeWidth="1.5" />
        <line x1={cx} y1={cy} x2={mx(payload.projUOnV.x)} y2={my(payload.projUOnV.y)} stroke="#e3c58b" strokeWidth="3.2" />

        <line x1={cx} y1={cy} x2={mx(payload.u.x)} y2={my(payload.u.y)} stroke="#7ca0ff" strokeWidth="3" />
        <circle cx={mx(payload.u.x)} cy={my(payload.u.y)} r="5" fill="#7ca0ff" />
        <text x={mx(payload.u.x) + 8} y={my(payload.u.y) - 6} fill="#9eb9ff" fontSize="12" fontFamily="var(--mono)">u</text>

        <line x1={cx} y1={cy} x2={mx(payload.v.x)} y2={my(payload.v.y)} stroke="#7dd3c8" strokeWidth="3" />
        <circle cx={mx(payload.v.x)} cy={my(payload.v.y)} r="5" fill="#7dd3c8" />
        <text x={mx(payload.v.x) + 8} y={my(payload.v.y) + 14} fill="#9be6dd" fontSize="12" fontFamily="var(--mono)">v</text>

        <line x1={cx} y1={cy} x2={mx(payload.sum.x)} y2={my(payload.sum.y)} stroke="#c5b3ef" strokeWidth="2.8" />
        <circle cx={mx(payload.sum.x)} cy={my(payload.sum.y)} r="5.5" fill="#f3eeff" stroke="#c5b3ef" strokeWidth="2" />
        <text x={mx(payload.sum.x) + 8} y={my(payload.sum.y) - 6} fill="#e1d6fc" fontSize="12" fontFamily="var(--mono)">u + v</text>

        <text x="28" y="34" fill="#8b92a6" fontSize="11" fontFamily="var(--mono)">
          BLUE = u · TEAL = v · VIOLET = u + v · GOLD = proj_v(u) (scalar = {fmtNum(payload.projUOnV.scalar, 2)})
        </text>
      </svg>
    );
  }

  const pts = [payload.A, payload.B, payload.C];
  if (payload.circumcenter) pts.push(payload.circumcenter);
  const xs = pts.map(p => p.x), ys = pts.map(p => p.y);
  const minX = Math.min(...xs) - (payload.circumradius ?? 2) * 0.45 - 1.5;
  const maxX = Math.max(...xs) + (payload.circumradius ?? 2) * 0.45 + 1.5;
  const minY = Math.min(...ys) - (payload.circumradius ?? 2) * 0.45 - 1.5;
  const maxY = Math.max(...ys) + (payload.circumradius ?? 2) * 0.45 + 1.5;
  const scale = Math.min(640 / (maxX - minX || 1), 340 / (maxY - minY || 1));
  const ox = 380 - ((minX + maxX) / 2) * scale;
  const oy = 225 + ((minY + maxY) / 2) * scale;
  const mx = (x: number) => ox + x * scale;
  const my = (y: number) => oy - y * scale;

  return (
    <svg viewBox="0 0 760 430" role="img" aria-label="Euclidean triangle geometry with circumcircle, incircle, and Euler line">
      <title>Euclidean Triangle Centers &amp; Euler Line</title>
      <rect width="760" height="430" fill="#020305" />
      <text x="28" y="34" fill="#8b92a6" fontSize="11" fontFamily="var(--mono)">
        EUCLIDEAN CENTERS · G=CENTROID (GREEN) · O=CIRCUMCENTER (BLUE) · I=INCENTER (TEAL) · H=ORTHOCENTER (AMBER)
      </text>

      {payload.circumcenter && payload.circumradius && payload.circumradius * scale < 900 && (
        <circle
          cx={mx(payload.circumcenter.x)}
          cy={my(payload.circumcenter.y)}
          r={payload.circumradius * scale}
          fill="none"
          stroke="#7ca0ff"
          strokeOpacity="0.35"
          strokeDasharray="5 5"
          strokeWidth="1.5"
        />
      )}

      <circle
        cx={mx(payload.incenter.x)}
        cy={my(payload.incenter.y)}
        r={payload.inradius * scale}
        fill="#7dd3c8"
        fillOpacity="0.08"
        stroke="#7dd3c8"
        strokeOpacity="0.65"
        strokeWidth="1.5"
      />

      {payload.circumcenter && payload.orthocenter && (
        <line
          x1={mx(payload.circumcenter.x)}
          y1={my(payload.circumcenter.y)}
          x2={mx(payload.orthocenter.x)}
          y2={my(payload.orthocenter.y)}
          stroke="#c5b3ef"
          strokeWidth="1.8"
          strokeDasharray="6 4"
        />
      )}

      <polygon
        points={`${mx(payload.A.x)},${my(payload.A.y)} ${mx(payload.B.x)},${my(payload.B.y)} ${mx(payload.C.x)},${my(payload.C.y)}`}
        fill="#c5b3ef"
        fillOpacity="0.08"
        stroke="#eef2ff"
        strokeWidth="2.3"
      />

      {([['A', payload.A], ['B', payload.B], ['C', payload.C]] as const).map(([lbl, p]) => (
        <g key={lbl}>
          <circle cx={mx(p.x)} cy={my(p.y)} r="5" fill="#f4f6fb" />
          <text x={mx(p.x) + 8} y={my(p.y) - 8} fill="#f4f6fb" fontSize="12" fontWeight="700" fontFamily="var(--mono)">{lbl}</text>
        </g>
      ))}

      <circle cx={mx(payload.centroid.x)} cy={my(payload.centroid.y)} r="4.8" fill="#8ad6a3" />
      <circle cx={mx(payload.incenter.x)} cy={my(payload.incenter.y)} r="4.5" fill="#7dd3c8" />
      {payload.circumcenter && <circle cx={mx(payload.circumcenter.x)} cy={my(payload.circumcenter.y)} r="4.5" fill="#7ca0ff" />}
      {payload.orthocenter && <circle cx={mx(payload.orthocenter.x)} cy={my(payload.orthocenter.y)} r="4.5" fill="#e3ad87" />}
    </svg>
  );
}
