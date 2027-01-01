'use client';

import type {
  CircuitPayload,
  OpticsPayload,
  PendulumPayload,
  ProjectilePayload,
  WavesPayload,
} from '../../../../../modules/simulations/physics';
import { fmtNum } from '../../../../../modules/simulations/math-ast';

type PhysicsAny = PendulumPayload | CircuitPayload | OpticsPayload | WavesPayload | ProjectilePayload;

export default function PhysicsStage({ payload }: { payload: PhysicsAny }) {
  if (payload.kind === 'physics-pendulum') {
    const pivotX = 215;
    const pivotY = 95;
    const pxPerM = Math.min(115, 225 / Math.max(0.4, payload.lengthM));
    const bx = pivotX + payload.bobX * pxPerM;
    const by = pivotY + payload.bobY * pxPerM;
    const bobR = Math.max(11, Math.min(22, 10 + payload.massKg * 2.4));

    const phCx = 560;
    const phCy = 225;
    const phRx = 145 / Math.PI;
    const phRy = 135 / 8.5;
    const phasePath = payload.series
      .map((pt, idx) => `${idx === 0 ? 'M' : 'L'} ${(phCx + pt.theta * phRx).toFixed(1)} ${(phCy - pt.omega * phRy).toFixed(1)}`)
      .join(' ');

    const eTot = Math.max(0.001, payload.totalJ || 0.001);
    const ekW = Math.min(180, (payload.kineticJ / eTot) * 180);
    const epW = Math.min(180, (payload.potentialJ / eTot) * 180);

    return (
      <svg viewBox="0 0 760 430" role="img" aria-label="Damped driven pendulum and phase space portrait">
        <title>Nonlinear Pendulum &amp; Phase Portrait</title>
        <rect width="760" height="430" fill="#020305" />
        <line x1="395" y1="24" x2="395" y2="406" stroke="#141824" strokeWidth="1" />

        <text x="28" y="34" fill="#8b92a6" fontSize="11" fontFamily="var(--mono)">PHYSICAL PENDULUM (RK4)</text>
        <line x1="135" y1={pivotY} x2="295" y2={pivotY} stroke="#2a3145" strokeWidth="3" strokeLinecap="round" />
        <line x1={pivotX} y1={pivotY} x2={pivotX} y2={pivotY + payload.lengthM * pxPerM + 26} stroke="#1a2030" strokeDasharray="4 4" />
        <path
          d={`M ${pivotX} ${pivotY + 48} A 48 48 0 0 ${payload.thetaRad >= 0 ? 0 : 1} ${pivotX + 48 * Math.sin(payload.thetaRad)} ${pivotY + 48 * Math.cos(payload.thetaRad)}`}
          fill="none"
          stroke="#7ca0ff"
          strokeOpacity="0.65"
          strokeWidth="1.5"
        />
        <line x1={pivotX} y1={pivotY} x2={bx} y2={by} stroke="#cfd6e8" strokeWidth="2.4" />
        <circle cx={pivotX} cy={pivotY} r="4.5" fill="#93a2c7" />
        <circle cx={bx} cy={by} r={bobR} fill="#14203d" stroke="#7ca0ff" strokeWidth="2.4" />
        <circle cx={bx - bobR * 0.25} cy={by - bobR * 0.25} r={bobR * 0.25} fill="#b9ceff" fillOpacity="0.45" />

        <g transform="translate(28, 368)">
          <text x="0" y="0" fill="#8b92a6" fontSize="10.5" fontFamily="var(--mono)">ENERGY PARTITION</text>
          <rect x="0" y="10" width="180" height="8" rx="4" fill="#10131c" />
          <rect x="0" y="10" width={ekW} height="8" rx="4" fill="#7ca0ff" />
          <text x="190" y="18" fill="#aeb6c9" fontSize="10.5" fontFamily="var(--mono)">K = {fmtNum(payload.kineticJ, 2)} J</text>
          <rect x="0" y="25" width="180" height="8" rx="4" fill="#10131c" />
          <rect x="0" y="25" width={epW} height="8" rx="4" fill="#7dd3c8" />
          <text x="190" y="33" fill="#aeb6c9" fontSize="10.5" fontFamily="var(--mono)">U = {fmtNum(payload.potentialJ, 2)} J</text>
        </g>

        <text x="418" y="34" fill="#8b92a6" fontSize="11" fontFamily="var(--mono)">PHASE PORTRAIT (θ vs ω)</text>
        <rect x="415" y="55" width="315" height="340" rx="10" fill="#05070c" stroke="#151926" />
        <line x1="425" y1={phCy} x2="720" y2={phCy} stroke="#1b2131" />
        <line x1={phCx} y1="68" x2={phCx} y2="382" stroke="#1b2131" />
        <text x="705" y={phCy - 6} fill="#6e7588" fontSize="10" fontFamily="var(--mono)">θ</text>
        <text x={phCx + 7} y="78" fill="#6e7588" fontSize="10" fontFamily="var(--mono)">ω</text>
        {phasePath && <path d={phasePath} fill="none" stroke="#7ca0ff" strokeOpacity="0.55" strokeWidth="1.7" />}
        <circle
          cx={Math.max(422, Math.min(722, phCx + payload.thetaRad * phRx))}
          cy={Math.max(62, Math.min(388, phCy - payload.omegaRadS * phRy))}
          r="5.5"
          fill="#eef3ff"
          stroke="#7ca0ff"
          strokeWidth="2"
        />
      </svg>
    );
  }

  if (payload.kind === 'physics-circuit') {
    const ResistorBox = ({ x, y, b }: { x: number; y: number; b: CircuitPayload['branches'][number] }) => (
      <g transform={`translate(${x}, ${y})`}>
        <rect x="-56" y="-26" width="112" height="52" rx="9" fill="#080c16" stroke="#2c3959" strokeWidth="1.6" />
        <text x="0" y="-6" textAnchor="middle" fill="#eef2ff" fontSize="12" fontWeight="600" fontFamily="var(--mono)">
          {b.label} · {fmtNum(b.resistanceOhm, 0)}Ω
        </text>
        <text x="0" y="13" textAnchor="middle" fill="#8fb0ff" fontSize="10.5" fontFamily="var(--mono)">
          {fmtNum(b.currentA, 2)}A · {fmtNum(b.voltageDropV, 1)}V · {fmtNum(b.powerW, 1)}W
        </text>
      </g>
    );

    const b = payload.branches;
    return (
      <svg viewBox="0 0 760 430" role="img" aria-label="DC resistor network schematic with nodal currents and voltage drops">
        <title>Ohm-Kirchhoff DC Network</title>
        <rect width="760" height="430" fill="#020305" />
        <text x="28" y="34" fill="#8b92a6" fontSize="11" fontFamily="var(--mono)">
          DC NODAL SOLVER · {payload.topology.toUpperCase()}
        </text>

        <rect x="85" y="95" width="600" height="250" rx="14" fill="none" stroke="#25304a" strokeWidth="2.2" />

        <g transform="translate(85, 220)">
          <rect x="-36" y="-34" width="72" height="68" rx="10" fill="#070a12" stroke="#7ca0ff" strokeWidth="1.8" />
          <line x1="-14" y1="-10" x2="14" y2="-10" stroke="#eef2ff" strokeWidth="2.5" />
          <line x1="-8" y1="0" x2="8" y2="0" stroke="#7ca0ff" strokeWidth="2.5" />
          <text x="0" y="22" textAnchor="middle" fill="#dce5ff" fontSize="11" fontFamily="var(--mono)">
            {fmtNum(payload.sourceV, 1)}V
          </text>
        </g>

        {payload.topology === 'series' && b.length >= 3 && (
          <>
            <ResistorBox x={260} y={95} b={b[0]} />
            <ResistorBox x={445} y={95} b={b[1]} />
            <ResistorBox x={445} y={345} b={b[2]} />
          </>
        )}

        {payload.topology === 'parallel' && b.length >= 3 && (
          <>
            <line x1="290" y1="95" x2="290" y2="345" stroke="#25304a" strokeWidth="2.2" />
            <line x1="470" y1="95" x2="470" y2="345" stroke="#25304a" strokeWidth="2.2" />
            <ResistorBox x={290} y={220} b={b[0]} />
            <ResistorBox x={470} y={220} b={b[1]} />
            <ResistorBox x={685} y={220} b={b[2]} />
          </>
        )}

        {payload.topology === 'series-parallel' && b.length >= 3 && (
          <>
            <line x1="455" y1="95" x2="455" y2="345" stroke="#25304a" strokeWidth="2.2" />
            <ResistorBox x={270} y={95} b={b[0]} />
            <ResistorBox x={455} y={220} b={b[1]} />
            <ResistorBox x={685} y={220} b={b[2]} />
          </>
        )}

        {payload.topology === 'wheatstone' && b.length >= 5 && (
          <>
            <line x1="365" y1="95" x2="365" y2="345" stroke="#25304a" strokeWidth="2.2" />
            <line x1="365" y1="220" x2="685" y2="220" stroke="#3c4b73" strokeDasharray="5 4" strokeWidth="2" />
            <ResistorBox x={235} y={95} b={b[0]} />
            <ResistorBox x={235} y={345} b={b[1]} />
            <ResistorBox x={525} y={95} b={b[2]} />
            <ResistorBox x={525} y={345} b={b[3]} />
            <ResistorBox x={525} y={220} b={b[4]} />
          </>
        )}

        <text x="85" y="395" fill="#8b92a6" fontSize="11.5" fontFamily="var(--mono)">
          Nodes: {Object.entries(payload.nodeVoltages).map(([k, v]) => `${k}=${fmtNum(v, 2)}V`).join('  ·  ')}
        </text>
      </svg>
    );
  }

  if (payload.kind === 'physics-optics') {
    if (payload.mode === 'snell') {
      const cx = 380;
      const cy = 220;
      return (
        <svg viewBox="0 0 760 430" role="img" aria-label="Snell refraction and Fresnel reflection interface">
          <title>Snell Interface Ray Tracing</title>
          <rect width="760" height="220" fill="#03050a" />
          <rect y="220" width="760" height="210" fill="#070d1a" />
          <line x1="40" y1={cy} x2="720" y2={cy} stroke="#2a3654" strokeWidth="1.6" />
          <line x1={cx} y1="35" x2={cx} y2="400" stroke="#242c40" strokeDasharray="5 5" />
          <text x="46" y="46" fill="#8b92a6" fontSize="11.5" fontFamily="var(--mono)">Medium 1 · n₁ = {fmtNum(payload.n1, 2)}</text>
          <text x="46" y="402" fill="#8b92a6" fontSize="11.5" fontFamily="var(--mono)">Medium 2 · n₂ = {fmtNum(payload.n2, 2)}</text>

          {payload.rays.map((r, i) => (
            <line
              key={i}
              x1={cx + r.x1}
              y1={cy + r.y1}
              x2={cx + r.x2}
              y2={cy + r.y2}
              stroke={r.role === 'incident' ? '#f3f6ff' : r.role === 'refracted' ? '#7dd3c8' : '#7ca0ff'}
              strokeWidth={r.role === 'incident' ? 2.8 : r.role === 'refracted' ? 2.6 : 1.8}
              strokeOpacity={r.role === 'reflected' ? Math.max(0.3, payload.reflectance) : 0.95}
            />
          ))}
          <circle cx={cx} cy={cy} r="4.5" fill="#eef3ff" />
          {payload.totalInternalReflection && (
            <text x={cx + 18} y={cy + 34} fill="#ecc48f" fontSize="12" fontFamily="var(--mono)">
              Total Internal Reflection (θ₁ &gt; θ_c = {fmtNum(payload.criticalDeg ?? 0, 1)}°)
            </text>
          )}
        </svg>
      );
    }

    const cx = 380;
    const cy = 220;
    const scale = 4.6;
    const objX = cx - payload.objectDistCm * scale;
    const objTopY = cy - payload.objectHeightCm * scale * 2.2;
    const imgX = payload.imageDistCm !== null ? cx + payload.imageDistCm * scale : null;
    const imgTopY = payload.imageHeightCm !== null ? cy - payload.imageHeightCm * scale * 2.2 : null;
    const fPx = payload.focalCm * scale;

    return (
      <svg viewBox="0 0 760 430" role="img" aria-label="Thin lens principal ray diagram">
        <title>Thin Lens Principal Ray Diagram</title>
        <rect width="760" height="430" fill="#020305" />
        <line x1="25" y1={cy} x2="735" y2={cy} stroke="#232a3d" strokeWidth="1.4" />
        <line x1={cx} y1="45" x2={cx} y2="395" stroke="#4d6499" strokeWidth="2.4" />
        <ellipse cx={cx} cy={cy} rx={payload.focalCm > 0 ? 11 : 5} ry="145" fill="#7ca0ff" fillOpacity="0.1" stroke="#7ca0ff" strokeWidth="1.5" />

        <circle cx={cx - Math.abs(fPx)} cy={cy} r="4" fill="#e3c58b" />
        <text x={cx - Math.abs(fPx) - 6} y={cy + 18} fill="#e3c58b" fontSize="10.5" fontFamily="var(--mono)">F</text>
        <circle cx={cx + Math.abs(fPx)} cy={cy} r="4" fill="#e3c58b" />
        <text x={cx + Math.abs(fPx) - 4} y={cy + 18} fill="#e3c58b" fontSize="10.5" fontFamily="var(--mono)">F′</text>

        <line x1={objX} y1={cy} x2={objX} y2={objTopY} stroke="#8ad6a3" strokeWidth="3.2" />
        <circle cx={objX} cy={objTopY} r="4.5" fill="#8ad6a3" />
        <text x={objX - 18} y={cy + 18} fill="#8ad6a3" fontSize="10.5" fontFamily="var(--mono)">Obj</text>

        <line x1={objX} y1={objTopY} x2={cx} y2={objTopY} stroke="#7ca0ff" strokeWidth="1.7" />
        {imgX !== null && imgTopY !== null && payload.imageDistCm !== null && payload.imageDistCm > 0 && (
          <>
            <line x1={cx} y1={objTopY} x2={imgX} y2={imgTopY} stroke="#7ca0ff" strokeWidth="1.7" />
            <line x1={objX} y1={objTopY} x2={imgX} y2={imgTopY} stroke="#c5b3ef" strokeWidth="1.7" />
          </>
        )}
        {imgX !== null && imgTopY !== null && payload.imageDistCm !== null && payload.imageDistCm < 0 && (
          <>
            <line x1={cx} y1={objTopY} x2={720} y2={objTopY + ((objTopY - imgTopY) / (cx - imgX)) * (720 - cx)} stroke="#7ca0ff" strokeWidth="1.7" />
            <line x1={cx} y1={objTopY} x2={imgX} y2={imgTopY} stroke="#7ca0ff" strokeDasharray="5 4" strokeWidth="1.4" />
            <line x1={objX} y1={objTopY} x2={720} y2={cy + ((cy - objTopY) / (cx - objX)) * (720 - cx)} stroke="#c5b3ef" strokeWidth="1.7" />
            <line x1={cx} y1={cy} x2={imgX} y2={imgTopY} stroke="#c5b3ef" strokeDasharray="5 4" strokeWidth="1.4" />
          </>
        )}

        {imgX !== null && imgTopY !== null && imgX > 15 && imgX < 745 && (
          <>
            <line
              x1={imgX}
              y1={cy}
              x2={imgX}
              y2={Math.max(24, Math.min(406, imgTopY))}
              stroke="#e3ad87"
              strokeWidth="3.2"
              strokeDasharray={payload.imageDistCm && payload.imageDistCm < 0 ? '5 3' : undefined}
            />
            <circle cx={imgX} cy={Math.max(24, Math.min(406, imgTopY))} r="4.5" fill="#e3ad87" />
            <text x={imgX - 14} y={cy + 18} fill="#e3ad87" fontSize="10.5" fontFamily="var(--mono)">Img</text>
          </>
        )}
        <text x="28" y="34" fill="#8b92a6" fontSize="11" fontFamily="var(--mono)">{payload.imageNature.toUpperCase()}</text>
      </svg>
    );
  }

  if (payload.kind === 'physics-waves') {
    const x0 = 42, w = 684, cy = 220, yScale = 46;
    const toPath = (pick: (s: WavesPayload['samples'][number]) => number) =>
      payload.samples
        .map((s, i) => `${i === 0 ? 'M' : 'L'} ${(x0 + (s.x / 12) * w).toFixed(1)} ${(cy - pick(s) * yScale).toFixed(1)}`)
        .join(' ');

    return (
      <svg viewBox="0 0 760 430" role="img" aria-label="Wave interference and superposition waveform">
        <title>Wave Superposition y₁ + y₂</title>
        <rect width="760" height="430" fill="#020305" />
        <line x1={x0} y1={cy} x2={x0 + w} y2={cy} stroke="#1d2334" />
        <path d={toPath(s => s.y1)} fill="none" stroke="#7ca0ff" strokeOpacity="0.45" strokeWidth="1.5" />
        <path d={toPath(s => s.y2)} fill="none" stroke="#7dd3c8" strokeOpacity="0.45" strokeWidth="1.5" />
        <path d={toPath(s => s.ySum)} fill="none" stroke="#eef3ff" strokeWidth="2.6" />
        {payload.nodesX.map((nx, idx) => (
          <circle key={idx} cx={x0 + (nx / 12) * w} cy={cy} r="4.2" fill="#e3ad87" />
        ))}
        <text x="28" y="34" fill="#8b92a6" fontSize="11" fontFamily="var(--mono)">
          WAVE SUPERPOSITION · WHITE = y₁ + y₂ · BLUE = y₁ · TEAL = y₂ {payload.nodesX.length ? '· AMBER = STANDING NODES' : ''}
        </text>
      </svg>
    );
  }

  const maxX = Math.max(20, payload.rangeVacM * 1.08, payload.rangeDragM * 1.08);
  const maxY = Math.max(12, payload.apexVacM * 1.18, payload.apexDragM * 1.18);
  const ox = 56, oy = 376, pw = 660, ph = 310;
  const sx = (x: number) => ox + (x / maxX) * pw;
  const sy = (y: number) => oy - (y / maxY) * ph;

  const vacD = payload.vacuumPath.map((p, i) => `${i === 0 ? 'M' : 'L'} ${sx(p.x).toFixed(1)} ${sy(p.y).toFixed(1)}`).join(' ');
  const dragD = payload.dragPath.map((p, i) => `${i === 0 ? 'M' : 'L'} ${sx(p.x).toFixed(1)} ${sy(p.y).toFixed(1)}`).join(' ');

  return (
    <svg viewBox="0 0 760 430" role="img" aria-label="Projectile trajectory with quadratic air drag versus vacuum parabola">
      <title>Ballistic Trajectory: Quadratic Air Drag vs Vacuum</title>
      <rect width="760" height="430" fill="#020305" />
      <line x1={ox} y1={oy} x2={ox + pw} y2={oy} stroke="#283046" strokeWidth="1.6" />
      <line x1={ox} y1="44" x2={ox} y2={oy} stroke="#283046" strokeWidth="1.6" />
      <path d={vacD} fill="none" stroke="#66708a" strokeDasharray="6 5" strokeWidth="1.8" />
      <path d={dragD} fill="none" stroke="#7ca0ff" strokeWidth="2.8" />
      <circle cx={sx(payload.current.x)} cy={sy(payload.current.y)} r="6.5" fill="#eef3ff" stroke="#7ca0ff" strokeWidth="2.2" />
      <text x="64" y="34" fill="#8b92a6" fontSize="11" fontFamily="var(--mono)">
        SOLID = QUADRATIC DRAG ({fmtNum(payload.rangeDragM, 1)} m) · DASHED = VACUUM PARABOLA ({fmtNum(payload.rangeVacM, 1)} m)
      </text>
      <text x={ox + pw - 58} y={oy + 22} fill="#7e8599" fontSize="10.5" fontFamily="var(--mono)">{fmtNum(maxX, 0)} m</text>
      <text x="14" y="56" fill="#7e8599" fontSize="10.5" fontFamily="var(--mono)">{fmtNum(maxY, 0)} m</text>
    </svg>
  );
}
