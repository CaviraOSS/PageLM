'use client';

import type { AstroOrbitsPayload } from '../../../../../modules/simulations/astronomy';
import type { EconMarketPayload } from '../../../../../modules/simulations/economics';
import { fmtNum } from '../../../../../modules/simulations/math-ast';

export default function AstronomyEconomicsStage({
  payload,
}: {
  payload: AstroOrbitsPayload | EconMarketPayload;
}) {
  if (payload.kind === 'astro-orbits') {
    const cx = 405;
    const cy = 220;
    const maxExtent = Math.max(payload.aphelionAu * 1.18, payload.hzOuterAu * 1.08, 1.8);
    const scale = 172 / maxExtent;
    const mx = (xAu: number) => cx + xAu * scale;
    const my = (yAu: number) => cy - yAu * scale;

    const orbitD = payload.orbitPath
      .map((p, i) => (i === 0 ? 'M ' : 'L ') + mx(p.xAu).toFixed(1) + ' ' + my(p.yAu).toFixed(1))
      .join(' ') + ' Z';
    const sectorD = payload.sweptSector
      .map((p, i) => (i === 0 ? 'M ' : 'L ') + mx(p.xAu).toFixed(1) + ' ' + my(p.yAu).toFixed(1))
      .join(' ') + ' Z';

    const px = mx(payload.planetXAu);
    const py = my(payload.planetYAu);
    const vArrowLen = Math.min(72, Math.max(24, payload.speedKmS * 1.25));

    return (
      <svg viewBox="0 0 760 430" role="img" aria-label="Keplerian planetary orbit, velocity vector, and habitable zone">
        <title>Keplerian Two-Body Orbit &amp; Stellar Habitable Zone</title>
        <rect width="760" height="430" fill="#020305" />
        <text x="28" y="34" fill="#8b92a6" fontSize="11" fontFamily="var(--mono)">
          KEPLERIAN ORBIT · GREEN BAND = HABITABLE ZONE [{fmtNum(payload.hzInnerAu, 2)}–{fmtNum(payload.hzOuterAu, 2)} AU]
        </text>

        {payload.hzOuterAu * scale < 520 && (
          <>
            <circle cx={cx} cy={cy} r={payload.hzOuterAu * scale} fill="#8ad6a3" fillOpacity="0.07" stroke="#8ad6a3" strokeOpacity="0.24" strokeDasharray="4 5" />
            <circle cx={cx} cy={cy} r={payload.hzInnerAu * scale} fill="#020305" stroke="#8ad6a3" strokeOpacity="0.24" strokeDasharray="4 5" />
          </>
        )}

        <path d={sectorD} fill="#a9b4ff" fillOpacity="0.14" />
        <path d={orbitD} fill="none" stroke="#a9b4ff" strokeWidth="2.1" />

        <circle cx={cx} cy={cy} r={Math.max(8, 10 * Math.sqrt(payload.starMassSolar))} fill="#f7d688" stroke="#e3ad87" strokeWidth="2.5" />
        <line x1={cx} y1={cy} x2={px} y2={py} stroke="#384364" strokeDasharray="4 4" />

        <line
          x1={px}
          y1={py}
          x2={px + payload.velUnitX * vArrowLen}
          y2={py - payload.velUnitY * vArrowLen}
          stroke="#7dd3c8"
          strokeWidth="2.4"
        />
        <circle cx={px} cy={py} r="7.5" fill="#dce3ff" stroke="#7ca0ff" strokeWidth="2.4" />

        <text x="28" y="404" fill="#8b92a6" fontSize="11" fontFamily="var(--mono)">
          r = {fmtNum(payload.radiusAu, 2)} AU · v = {fmtNum(payload.speedKmS, 2)} km/s · T_eq = {fmtNum(payload.eqTempK, 0)} K ({payload.habitability})
        </text>
      </svg>
    );
  }

  const gx = 72, gy = 372, gw = 630, gh = 308;
  const mx = (q: number) => gx + (q / payload.maxQ) * gw;
  const my = (p: number) => gy - (p / payload.maxP) * gh;

  const a = payload.demandIntercept, b = payload.demandSlope;
  const c = payload.supplyIntercept, d = payload.supplySlope;
  const qMaxDemand = Math.min(payload.maxQ, a / b);
  const qMaxSupply = Math.min(payload.maxQ, (payload.maxP - c - payload.taxPerUnit) / d);
  const qMaxSupplyBase = Math.min(payload.maxQ, (payload.maxP - c) / d);

  const qt = payload.qTraded;
  const pdQt = a - b * qt;
  const psQt = c + d * qt;

  const csPoly = qt > 0
    ? [mx(0) + ',' + my(a), mx(qt) + ',' + my(pdQt), mx(qt) + ',' + my(payload.buyerPrice), mx(0) + ',' + my(payload.buyerPrice)].join(' ')
    : '';
  const psPoly = qt > 0
    ? [mx(0) + ',' + my(c), mx(qt) + ',' + my(psQt), mx(qt) + ',' + my(payload.sellerNetPrice), mx(0) + ',' + my(payload.sellerNetPrice)].join(' ')
    : '';
  const dwlPoly = payload.qFree > qt + 0.05
    ? [mx(qt) + ',' + my(pdQt), mx(payload.qFree) + ',' + my(payload.pFree), mx(qt) + ',' + my(psQt)].join(' ')
    : '';

  return (
    <svg viewBox="0 0 760 430" role="img" aria-label="Supply and demand curves with consumer surplus, producer surplus, tax wedge, and deadweight loss">
      <title>Market Equilibrium, Welfare Surplus &amp; Deadweight Loss</title>
      <rect width="760" height="430" fill="#020305" />
      <text x={gx} y="32" fill="#8b92a6" fontSize="11" fontFamily="var(--mono)">
        {'BLUE=CS ($' + fmtNum(payload.consumerSurplus, 0) + ') · GREEN=PS ($' + fmtNum(payload.producerSurplus, 0) + ') · TEAL=TAX ($' + fmtNum(payload.taxRevenue, 0) + ') · AMBER=DWL ($' + fmtNum(payload.deadweightLoss, 1) + ')'}
      </text>

      {csPoly && <polygon points={csPoly} fill="#7ca0ff" fillOpacity="0.16" />}
      {psPoly && <polygon points={psPoly} fill="#8ad6a3" fillOpacity="0.16" />}
      {payload.taxRevenue > 0.1 && qt > 0 && (
        <rect
          x={mx(0)}
          y={my(payload.buyerPrice)}
          width={mx(qt) - mx(0)}
          height={Math.max(0, my(payload.sellerNetPrice) - my(payload.buyerPrice))}
          fill="#7dd3c8"
          fillOpacity="0.18"
        />
      )}
      {dwlPoly && <polygon points={dwlPoly} fill="#e3ad87" fillOpacity="0.32" stroke="#e3ad87" strokeWidth="1.2" />}

      <line x1={mx(0)} y1={my(a)} x2={mx(qMaxDemand)} y2={my(a - b * qMaxDemand)} stroke="#7ca0ff" strokeWidth="2.7" />
      <text x={mx(qMaxDemand) - 18} y={my(a - b * qMaxDemand) - 8} fill="#7ca0ff" fontSize="12" fontWeight="700" fontFamily="var(--mono)">D</text>

      <line x1={mx(0)} y1={my(c)} x2={mx(qMaxSupplyBase)} y2={my(c + d * qMaxSupplyBase)} stroke="#8ad6a3" strokeWidth="2.5" />
      <text x={mx(qMaxSupplyBase) - 16} y={my(c + d * qMaxSupplyBase) + 16} fill="#8ad6a3" fontSize="12" fontWeight="700" fontFamily="var(--mono)">S</text>

      {payload.taxPerUnit > 0 && qMaxSupply > 0 && (
        <>
          <line
            x1={mx(0)}
            y1={my(c + payload.taxPerUnit)}
            x2={mx(qMaxSupply)}
            y2={my(c + payload.taxPerUnit + d * qMaxSupply)}
            stroke="#7dd3c8"
            strokeDasharray="6 4"
            strokeWidth="2.1"
          />
          <text x={mx(qMaxSupply) - 28} y={my(c + payload.taxPerUnit + d * qMaxSupply) - 8} fill="#7dd3c8" fontSize="11" fontFamily="var(--mono)">S+τ</text>
        </>
      )}

      {payload.policy !== 'none' && (
        <>
          <line x1={gx} y1={my(payload.regulatedPrice)} x2={gx + gw} y2={my(payload.regulatedPrice)} stroke="#e3c58b" strokeDasharray="5 4" strokeWidth="2" />
          <text x={gx + gw - 125} y={my(payload.regulatedPrice) - 6} fill="#e3c58b" fontSize="10.5" fontFamily="var(--mono)">
            {payload.policy.toUpperCase() + ' $' + payload.regulatedPrice}
          </text>
        </>
      )}

      <line x1={mx(qt)} y1={my(payload.buyerPrice)} x2={mx(qt)} y2={gy} stroke="#36415e" strokeDasharray="3 4" />
      <circle cx={mx(payload.qFree)} cy={my(payload.pFree)} r="4.5" fill="#9aa2b8" />
      <circle cx={mx(qt)} cy={my(payload.buyerPrice)} r="6" fill="#f4f6fb" stroke="#e3ad87" strokeWidth="2.2" />

      <line x1={gx} y1={gy} x2={gx + gw} y2={gy} stroke="#2a334a" strokeWidth="1.6" />
      <line x1={gx} y1={gy - gh} x2={gx} y2={gy} stroke="#2a334a" strokeWidth="1.6" />
      <text x={gx + gw / 2} y="404" textAnchor="middle" fill="#8b92a6" fontSize="11" fontFamily="var(--mono)">
        {'Quantity Q (0 – ' + payload.maxQ + ') · Competitive (Q*=' + fmtNum(payload.qFree, 1) + ', P*=$' + fmtNum(payload.pFree, 1) + ')'}
      </text>
      <text x="16" y="68" fill="#8b92a6" fontSize="10.5" fontFamily="var(--mono)">{'$' + payload.maxP}</text>
    </svg>
  );
}
