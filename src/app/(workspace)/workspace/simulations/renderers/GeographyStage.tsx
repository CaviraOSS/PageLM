'use client';

import type {
  GeoClimatePayload,
  GeoElevationPayload,
  GeoTectonicsPayload,
} from '../../../../../modules/simulations/geography';
import { fmtNum } from '../../../../../modules/simulations/math-ast';

type GeoAny = GeoClimatePayload | GeoElevationPayload | GeoTectonicsPayload;

export default function GeographyStage({ payload }: { payload: GeoAny }) {
  if (payload.kind === 'geo-climate') {
    const gx = 68, gy = 368, gw = 618, gh = 292;
    const maxP = Math.max(260, ...payload.months.map(m => m.precipMm * 1.15));
    const tMin = -35, tMax = 45;
    const mapTy = (t: number) => gy - ((t - tMin) / (tMax - tMin)) * gh;
    const barW = gw / 12;

    const tempPath = payload.months
      .map((m, i) => `${i === 0 ? 'M' : 'L'} ${(gx + (i + 0.5) * barW).toFixed(1)} ${mapTy(m.tempC).toFixed(1)}`)
      .join(' ');

    return (
      <svg viewBox="0 0 760 430" role="img" aria-label={`12-month climograph for Köppen climate ${payload.koppenCode}`}>
        <title>Köppen-Geiger Climograph ({payload.koppenCode})</title>
        <rect width="760" height="430" fill="#020305" />
        <text x={gx} y="34" fill="#8b92a6" fontSize="11" fontFamily="var(--mono)">
          KÖPPEN-GEIGER: {payload.koppenCode} ({payload.koppenName.toUpperCase()}) · BLUE BARS = PRECIP (mm) · AMBER = TEMP (°C)
        </text>

        <line x1={gx} y1={mapTy(0)} x2={gx + gw} y2={mapTy(0)} stroke="#28344f" strokeDasharray="4 4" />
        <line x1={gx} y1={mapTy(18)} x2={gx + gw} y2={mapTy(18)} stroke="#2b2416" strokeDasharray="3 5" />

        {payload.months.map((m, i) => {
          const bh = (m.precipMm / maxP) * gh;
          const bx = gx + i * barW + 8;
          return (
            <g key={m.month}>
              <rect
                x={bx}
                y={gy - bh}
                width={barW - 16}
                height={bh}
                rx="4"
                fill="#7ca0ff"
                fillOpacity="0.34"
                stroke="#7ca0ff"
                strokeOpacity="0.7"
              />
              <text x={gx + (i + 0.5) * barW} y={gy + 20} textAnchor="middle" fill="#9299ad" fontSize="10.5" fontFamily="var(--mono)">
                {m.month}
              </text>
            </g>
          );
        })}

        <path d={tempPath} fill="none" stroke="#e3c58b" strokeWidth="2.8" />
        {payload.months.map((m, i) => (
          <circle key={`pt-${m.month}`} cx={gx + (i + 0.5) * barW} cy={mapTy(m.tempC)} r="4" fill="#f7eedb" stroke="#e3c58b" strokeWidth="1.8" />
        ))}

        <line x1={gx} y1={gy} x2={gx + gw} y2={gy} stroke="#2a334a" />
        <text x={gx - 10} y={mapTy(0) + 4} textAnchor="end" fill="#8592b2" fontSize="10" fontFamily="var(--mono)">0°C</text>
        <text x={gx - 10} y={mapTy(30) + 4} textAnchor="end" fill="#e3c58b" fontSize="10" fontFamily="var(--mono)">30°C</text>
        <text x={gx + gw + 8} y={gy - gh + 10} fill="#7ca0ff" fontSize="10" fontFamily="var(--mono)">{fmtNum(maxP, 0)}mm</text>
      </svg>
    );
  }

  if (payload.kind === 'geo-elevation') {
    const mapX = 36, mapY = 54, mapS = 320;
    const toMapX = (x: number) => mapX + ((x + 5) / 10) * mapS;
    const toMapY = (y: number) => mapY + ((5 - y) / 10) * mapS;

    const px = 398, py = 374, pw = 330, ph = 310;
    const maxZ = Math.max(1000, payload.peakM * 1.15);
    const profD = payload.profile
      .map((p, i) => `${i === 0 ? 'M' : 'L'} ${(px + (p.distKm / 10) * pw).toFixed(1)} ${(py - (p.elevM / maxZ) * ph).toFixed(1)}`)
      .join(' ');

    return (
      <svg viewBox="0 0 760 430" role="img" aria-label="Topographic contour map and cross-section elevation profile">
        <title>Topographic Iso-Contours &amp; Transect Relief Profile</title>
        <rect width="760" height="430" fill="#020305" />
        <text x={mapX} y="34" fill="#8b92a6" fontSize="11" fontFamily="var(--mono)">ISO-CONTOUR MAP (Δz = {payload.intervalM} m)</text>
        <rect x={mapX} y={mapY} width={mapS} height={mapS} fill="#05080d" stroke="#1d2436" />

        {payload.contours.map((c, idx) => (
          <path
            key={c.elevationM}
            d={c.segments.map(s => `M ${toMapX(s[0]).toFixed(1)} ${toMapY(s[1]).toFixed(1)} L ${toMapX(s[2]).toFixed(1)} ${toMapY(s[3]).toFixed(1)}`).join(' ')}
            fill="none"
            stroke={idx % 3 === 0 ? '#e3c58b' : '#5f7396'}
            strokeOpacity={idx % 3 === 0 ? 0.85 : 0.52}
            strokeWidth={idx % 3 === 0 ? 1.5 : 1}
          />
        ))}

        <line
          x1={mapX}
          y1={toMapY(payload.transectY)}
          x2={mapX + mapS}
          y2={toMapY(payload.transectY)}
          stroke="#7dd3c8"
          strokeWidth="2.2"
          strokeDasharray="6 4"
        />
        <text x={mapX + 8} y={toMapY(payload.transectY) - 6} fill="#7dd3c8" fontSize="10.5" fontFamily="var(--mono)">
          Transect A–A′ (Y={fmtNum(payload.transectY, 2)} km)
        </text>

        <text x={px} y="34" fill="#8b92a6" fontSize="11" fontFamily="var(--mono)">CROSS-SECTION RELIEF A–A′</text>
        <line x1={px} y1={py} x2={px + pw} y2={py} stroke="#283046" />
        <line x1={px} y1={py - ph} x2={px} y2={py} stroke="#283046" />
        <path d={`${profD} L ${px + pw} ${py} L ${px} ${py} Z`} fill="#e3c58b" fillOpacity="0.14" />
        <path d={profD} fill="none" stroke="#e3c58b" strokeWidth="2.5" />
        <text x={px + pw / 2} y="402" textAnchor="middle" fill="#8b92a6" fontSize="10.5" fontFamily="var(--mono)">
          Distance along A–A′ (0 – 10 km) · Peak {fmtNum(payload.peakM, 0)} m
        </text>
      </svg>
    );
  }

  const dipRad = (payload.dipDeg * Math.PI) / 180;
  const trenchX = 270;
  const surfY = 128;
  const slabLen = 330;
  const slabEndX = trenchX + slabLen * Math.cos(dipRad);
  const slabEndY = surfY + slabLen * Math.sin(dipRad);
  const arcX = payload.arcDistanceKm !== null ? Math.min(690, trenchX + payload.arcDistanceKm * 1.35) : null;

  return (
    <svg viewBox="0 0 760 430" role="img" aria-label={`Tectonic cross section for ${payload.boundary}`}>
      <title>Plate Boundary Tectonics: {payload.boundary}</title>
      <rect width="760" height="430" fill="#020305" />
      <rect y={surfY} width="760" height={430 - surfY} fill="#0c0806" />
      <text x="28" y="34" fill="#8b92a6" fontSize="11" fontFamily="var(--mono)">
        LITHOSPHERIC CROSS-SECTION · {payload.boundary.toUpperCase()} ({payload.rateCmYr} cm/yr)
      </text>

      {payload.boundary === 'convergent-subduction' && (
        <>
          <rect x="0" y={surfY - 22} width={trenchX} height="22" fill="#09192b" />
          <polygon
            points={`0,${surfY} ${trenchX},${surfY + 12} ${slabEndX},${slabEndY} ${slabEndX - 24},${slabEndY + 26} ${trenchX - 18},${surfY + 42} 0,${surfY + 36}`}
            fill="#192538"
            stroke="#7ca0ff"
            strokeWidth="1.8"
          />
          <polygon
            points={`${trenchX},${surfY + 10} 760,${surfY - 12} 760,${surfY + 56} ${trenchX + 46},${surfY + 56}`}
            fill="#1f1b16"
            stroke="#e3c58b"
            strokeWidth="1.8"
          />
          {arcX !== null && (
            <g>
              <polygon points={`${arcX - 26},${surfY - 8} ${arcX},${surfY - 46} ${arcX + 26},${surfY - 8}`} fill="#2d1b16" stroke="#e3ad87" strokeWidth="1.8" />
              <line x1={arcX} y1={surfY + 135} x2={arcX} y2={surfY - 42} stroke="#e3ad87" strokeDasharray="3 3" strokeWidth="2" />
              <text x={arcX} y={surfY - 54} textAnchor="middle" fill="#e3ad87" fontSize="10.5" fontFamily="var(--mono)">Volcanic Arc</text>
            </g>
          )}
        </>
      )}

      {payload.boundary !== 'convergent-subduction' && (
        <>
          <rect x="40" y={surfY} width="325" height="58" fill="#192233" stroke="#7ca0ff" strokeWidth="1.8" />
          <rect x="395" y={surfY} width="325" height="58" fill="#231d17" stroke="#e3c58b" strokeWidth="1.8" />
          {payload.boundary === 'convergent-collision' && (
            <polygon points={`285,${surfY} 380,${surfY - 62} 475,${surfY} 380,${surfY + 95}`} fill="#2a2219" stroke="#e3c58b" strokeWidth="2" />
          )}
          {payload.boundary === 'divergent-rift' && (
            <polygon points={`355,${surfY + 160} 380,${surfY + 4} 405,${surfY + 160}`} fill="#3b1812" stroke="#e3ad87" strokeWidth="1.8" />
          )}
        </>
      )}

      {payload.hypocenters.map((eq, idx) => {
        const ex = (payload.boundary === 'convergent-subduction' ? trenchX : 380) + eq.xKm * 1.1;
        const ey = surfY + eq.depthKm * 0.85;
        if (ex < 25 || ex > 735 || ey > 410) return null;
        return (
          <circle
            key={idx}
            cx={ex}
            cy={ey}
            r={Math.max(3, (eq.mw - 4) * 1.5)}
            fill="#ecc48f"
            fillOpacity="0.82"
            stroke="#050608"
            strokeWidth="1"
          />
        );
      })}

      <text x="28" y="406" fill="#8b92a6" fontSize="11" fontFamily="var(--mono)">
        GOLD CIRCLES = SEISMIC HYPOCENTERS (M_w up to {fmtNum(payload.maxMw, 1)}) · CUMULATIVE SLIP = {fmtNum(payload.displacementKm, 0)} km
      </text>
    </svg>
  );
}
