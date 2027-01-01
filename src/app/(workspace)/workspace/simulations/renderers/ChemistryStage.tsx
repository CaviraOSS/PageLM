'use client';

import type {
  KineticsPayload,
  OrbitalPayload,
  TitrationPayload,
  VseprPayload,
} from '../../../../../modules/simulations/chemistry';
import { fmtNum } from '../../../../../modules/simulations/math-ast';

type ChemAny = VseprPayload | OrbitalPayload | KineticsPayload | TitrationPayload;

export default function ChemistryStage({ payload }: { payload: ChemAny }) {
  if (payload.kind === 'chem-vsepr') {
    const cx = 380;
    const cy = 222;
    return (
      <svg viewBox="0 0 760 430" role="img" aria-label={`3D VSEPR molecular projection for ${payload.formula}`}>
        <title>VSEPR 3D Geometry: {payload.molecularGeometry}</title>
        <rect width="760" height="430" fill="#020305" />
        <circle cx={cx} cy={cy} r="158" fill="none" stroke="#121724" strokeDasharray="4 6" />
        <text x="28" y="34" fill="#8b92a6" fontSize="11" fontFamily="var(--mono)">
          3D VSEPR PROJECTION · {payload.formula.toUpperCase()} · {payload.molecularGeometry.toUpperCase()} ({payload.hybridization})
        </text>

        {payload.sites.map(site => {
          if (site.kind === 'central') {
            return (
              <g key={site.id}>
                <circle cx={cx} cy={cy} r="25" fill="#173036" stroke="#7dd3c8" strokeWidth="2.4" />
                <text x={cx} y={cy + 4} textAnchor="middle" fill="#effaf8" fontSize="13" fontWeight="700" fontFamily="var(--mono)">A</text>
              </g>
            );
          }
          const sx = cx + site.screenX;
          const sy = cy + site.screenY;
          const r = (site.kind === 'lone-pair' ? 18 : 20) * site.depthScale;
          return (
            <g key={site.id} opacity={site.z < -0.25 ? 0.62 : 1}>
              <line
                x1={cx}
                y1={cy}
                x2={sx}
                y2={sy}
                stroke={site.kind === 'lone-pair' ? '#e3c58b' : '#96a8c9'}
                strokeWidth={site.kind === 'lone-pair' ? 1.8 : 3.4 * site.depthScale}
                strokeDasharray={site.kind === 'lone-pair' ? '4 4' : undefined}
              />
              <circle
                cx={sx}
                cy={sy}
                r={r}
                fill={site.kind === 'lone-pair' ? '#2c2312' : '#121d33'}
                fillOpacity={site.kind === 'lone-pair' ? 0.78 : 0.96}
                stroke={site.kind === 'lone-pair' ? '#e3c58b' : '#7ca0ff'}
                strokeWidth="2"
              />
              <text x={sx} y={sy + 4} textAnchor="middle" fill="#f1f5ff" fontSize="11.5" fontWeight="600" fontFamily="var(--mono)">
                {site.symbol}
              </text>
            </g>
          );
        })}

        <text x="28" y="402" fill="#7f879a" fontSize="11" fontFamily="var(--mono)">
          Ideal / Real Bond Angle: {payload.bondAngleDeg} · {payload.polar ? `Polar (μ ≈ ${fmtNum(payload.dipoleMagnitude, 2)} D)` : 'Symmetric Nonpolar (μ = 0)'}
        </text>
      </svg>
    );
  }

  if (payload.kind === 'chem-orbitals') {
    const rMax = payload.radialCurve[payload.radialCurve.length - 1]?.rA0 || 10;
    const pMax = Math.max(0.01, ...payload.radialCurve.map(pt => pt.radialProb));
    const gx = 52, gy = 365, gw = 415, gh = 285;
    const probPath = payload.radialCurve
      .map((pt, i) => `${i === 0 ? 'M' : 'L'} ${(gx + (pt.rA0 / rMax) * gw).toFixed(1)} ${(gy - (pt.radialProb / pMax) * gh).toFixed(1)}`)
      .join(' ');

    const pcx = 615, pcy = 222, pScale = 112;
    const posLobe = payload.angularLobe
      .filter(pt => pt.phase > 0)
      .map((pt, i) => `${i === 0 ? 'M' : 'L'} ${(pcx + pt.radius * pScale * Math.sin(pt.angleRad)).toFixed(1)} ${(pcy - pt.radius * pScale * Math.cos(pt.angleRad)).toFixed(1)}`)
      .join(' ');
    const negLobe = payload.angularLobe
      .filter(pt => pt.phase < 0)
      .map((pt, i) => `${i === 0 ? 'M' : 'L'} ${(pcx + pt.radius * pScale * Math.sin(pt.angleRad)).toFixed(1)} ${(pcy - pt.radius * pScale * Math.cos(pt.angleRad)).toFixed(1)}`)
      .join(' ');

    return (
      <svg viewBox="0 0 760 430" role="img" aria-label={`Hydrogenic ${payload.orbital} radial probability and angular contour`}>
        <title>Atomic Orbital {payload.orbital} Radial &amp; Angular Distribution</title>
        <rect width="760" height="430" fill="#020305" />
        <text x="28" y="34" fill="#8b92a6" fontSize="11" fontFamily="var(--mono)">
          RADIAL PROBABILITY P(r) = 4πr²|R_{payload.orbital}(r)|²  &amp;  ANGULAR CONTOUR |Y_l^m|
        </text>
        <line x1={gx} y1={gy} x2={gx + gw} y2={gy} stroke="#262e42" />
        <line x1={gx} y1={gy - gh} x2={gx} y2={gy} stroke="#262e42" />
        <path d={`${probPath} L ${gx + gw} ${gy} L ${gx} ${gy} Z`} fill="#7dd3c8" fillOpacity="0.14" />
        <path d={probPath} fill="none" stroke="#7dd3c8" strokeWidth="2.5" />
        <line
          x1={gx + (payload.mostProbableA0 / rMax) * gw}
          y1={gy - gh}
          x2={gx + (payload.mostProbableA0 / rMax) * gw}
          y2={gy}
          stroke="#e3c58b"
          strokeDasharray="4 4"
        />
        <text x={gx + gw - 70} y={gy + 22} fill="#8b92a6" fontSize="10.5" fontFamily="var(--mono)">r ({fmtNum(rMax, 1)} a₀)</text>

        <circle cx={pcx} cy={pcy} r={pScale} fill="none" stroke="#161c2a" strokeDasharray="3 5" />
        <line x1={pcx - 125} y1={pcy} x2={pcx + 125} y2={pcy} stroke="#1b2233" />
        <line x1={pcx} y1={pcy - 125} x2={pcx} y2={pcy + 125} stroke="#1b2233" />
        {posLobe && <path d={posLobe} fill="#7dd3c8" fillOpacity="0.2" stroke="#7dd3c8" strokeWidth="2" />}
        {negLobe && <path d={negLobe} fill="#c5b3ef" fillOpacity="0.2" stroke="#c5b3ef" strokeWidth="2" />}
        <text x={pcx} y="392" textAnchor="middle" fill="#8b92a6" fontSize="10.5" fontFamily="var(--mono)">
          Polar |Y_{payload.l}⁰(θ)| (+ teal / − violet)
        </text>
      </svg>
    );
  }

  if (payload.kind === 'chem-kinetics') {
    const eVals = payload.energyProfile.flatMap(p => [p.uncatKj, p.catKj, 0]);
    const eMin = Math.min(...eVals) - 10;
    const eMax = Math.max(...eVals) + 12;
    const lx = 44, ly = 365, lw = 305, lh = 285;
    const mapEy = (e: number) => ly - ((e - eMin) / (eMax - eMin || 1)) * lh;
    const uncatD = payload.energyProfile.map((p, i) => `${i === 0 ? 'M' : 'L'} ${(lx + p.coord * lw).toFixed(1)} ${mapEy(p.uncatKj).toFixed(1)}`).join(' ');
    const catD = payload.energyProfile.map((p, i) => `${i === 0 ? 'M' : 'L'} ${(lx + p.coord * lw).toFixed(1)} ${mapEy(p.catKj).toFixed(1)}`).join(' ');

    const rx = 408, ry = 365, rw = 315, rh = 285;
    const cMax = Math.max(0.5, payload.timeSeries[0]?.concA ?? 1.2);
    const tMax = payload.timeSeries[payload.timeSeries.length - 1]?.t || 1;
    const mapCx = (t: number) => rx + (t / tMax) * rw;
    const mapCy = (c: number) => ry - (c / cMax) * rh;
    const aPath = payload.timeSeries.map((p, i) => `${i === 0 ? 'M' : 'L'} ${mapCx(p.t).toFixed(1)} ${mapCy(p.concA).toFixed(1)}`).join(' ');
    const pPath = payload.timeSeries.map((p, i) => `${i === 0 ? 'M' : 'L'} ${mapCx(p.t).toFixed(1)} ${mapCy(p.concP).toFixed(1)}`).join(' ');
    const catAPath = payload.timeSeries.map((p, i) => `${i === 0 ? 'M' : 'L'} ${mapCx(p.t).toFixed(1)} ${mapCy(p.concACat).toFixed(1)}`).join(' ');

    return (
      <svg viewBox="0 0 760 430" role="img" aria-label="Reaction coordinate energy profile and concentration kinetics">
        <title>Arrhenius Energy Barrier &amp; Concentration Kinetics</title>
        <rect width="760" height="430" fill="#020305" />
        <text x="44" y="34" fill="#8b92a6" fontSize="11" fontFamily="var(--mono)">REACTION ENERGY PROFILE (kJ/mol)</text>
        <line x1={lx} y1={mapEy(0)} x2={lx + lw} y2={mapEy(0)} stroke="#1e2536" strokeDasharray="3 4" />
        <line x1={lx} y1={ly} x2={lx + lw} y2={ly} stroke="#283046" />
        <path d={uncatD} fill="none" stroke="#e3ad87" strokeWidth="2.5" />
        <path d={catD} fill="none" stroke="#7dd3c8" strokeDasharray="6 4" strokeWidth="2.2" />
        <text x={lx + 6} y="392" fill="#8b92a6" fontSize="10.5" fontFamily="var(--mono)">Amber = Uncatalyzed · Teal = Catalyzed</text>

        <text x={rx} y="34" fill="#8b92a6" fontSize="11" fontFamily="var(--mono)">ORDER-{payload.order} CONCENTRATION [A](t) &amp; [P](t)</text>
        <line x1={rx} y1={ry} x2={rx + rw} y2={ry} stroke="#283046" />
        <line x1={rx} y1={ry - rh} x2={rx} y2={ry} stroke="#283046" />
        <path d={aPath} fill="none" stroke="#7ca0ff" strokeWidth="2.5" />
        <path d={pPath} fill="none" stroke="#8ad6a3" strokeWidth="2.2" />
        <path d={catAPath} fill="none" stroke="#7dd3c8" strokeDasharray="4 4" strokeWidth="1.6" />
        <circle cx={mapCx(payload.currentTime)} cy={mapCy(payload.currentA)} r="5" fill="#eef3ff" stroke="#7ca0ff" strokeWidth="2" />
        <text x={rx + 6} y="392" fill="#8b92a6" fontSize="10.5" fontFamily="var(--mono)">Blue = [A](t) · Green = [P](t) · Dashed = [A]_cat</text>
      </svg>
    );
  }

  const maxV = payload.curve[payload.curve.length - 1]?.volMl || 60;
  const gx = 62, gy = 372, gw = 540, gh = 308;
  const mx = (v: number) => gx + (v / maxV) * gw;
  const my = (ph: number) => gy - (Math.max(0, Math.min(14, ph)) / 14) * gh;
  const phPath = payload.curve.map((pt, i) => `${i === 0 ? 'M' : 'L'} ${mx(pt.volMl).toFixed(1)} ${my(pt.ph).toFixed(1)}`).join(' ');

  return (
    <svg viewBox="0 0 760 430" role="img" aria-label="Acid-base titration pH curve and equivalence point">
      <title>Acid-Base Titration Curve</title>
      <rect width="760" height="430" fill="#020305" />
      <text x="62" y="34" fill="#8b92a6" fontSize="11" fontFamily="var(--mono)">
        EXACT CHARGE-BALANCE TITRATION CURVE · {payload.regionLabel.toUpperCase()}
      </text>

      {[0, 2, 4, 7, 10, 12, 14].map(ph => (
        <g key={ph}>
          <line x1={gx} y1={my(ph)} x2={gx + gw} y2={my(ph)} stroke={ph === 7 ? '#26324c' : '#131722'} strokeDasharray={ph === 7 ? '4 4' : undefined} />
          <text x={gx - 10} y={my(ph) + 4} textAnchor="end" fill="#7d8497" fontSize="10.5" fontFamily="var(--mono)">{ph}</text>
        </g>
      ))}
      <line x1={gx} y1={gy} x2={gx + gw} y2={gy} stroke="#2a334a" />
      <line x1={gx} y1={gy - gh} x2={gx} y2={gy} stroke="#2a334a" />

      {payload.equivMl <= maxV && (
        <>
          <line x1={mx(payload.equivMl)} y1={gy - gh} x2={mx(payload.equivMl)} y2={gy} stroke="#e3c58b" strokeDasharray="4 4" />
          <circle cx={mx(payload.equivMl)} cy={my(payload.equivPh)} r="4.5" fill="#e3c58b" />
        </>
      )}

      <path d={phPath} fill="none" stroke="#7dd3c8" strokeWidth="2.7" />
      <circle cx={mx(Math.min(maxV, payload.addedMl))} cy={my(payload.currentPh)} r="6.5" fill="#f3f6ff" stroke="#7dd3c8" strokeWidth="2.2" />

      <g transform="translate(632, 130)">
        <rect x="0" y="0" width="102" height="156" rx="12" fill="#07090f" stroke="#1b2030" />
        <text x="51" y="24" textAnchor="middle" fill="#99a0b3" fontSize="10.5" fontFamily="var(--mono)">FLASK</text>
        <circle cx="51" cy="78" r="32" fill={payload.indicatorColor} fillOpacity="0.38" stroke={payload.indicatorColor} strokeWidth="2.4" />
        <text x="51" y="83" textAnchor="middle" fill="#f4f6fb" fontSize="13" fontWeight="700" fontFamily="var(--mono)">
          pH {fmtNum(payload.currentPh, 2)}
        </text>
        <text x="51" y="136" textAnchor="middle" fill="#8b92a6" fontSize="10" fontFamily="var(--mono)">
          {fmtNum(payload.addedMl, 1)} mL
        </text>
      </g>
      <text x={gx + gw / 2} y="404" textAnchor="middle" fill="#8b92a6" fontSize="11" fontFamily="var(--mono)">
        Added Titrant Volume V (0 – {fmtNum(maxV, 0)} mL) · V_eq = {fmtNum(payload.equivMl, 1)} mL
      </text>
    </svg>
  );
}
