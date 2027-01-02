import { clampNum, fmtNum } from './math-ast.ts';
import type {
  SimulationEvaluation,
  SimulationModuleMeta,
  SimulationParams,
  SimulationReadout,
} from './types.ts';

export type GeoClimatePayload = {
  kind: 'geo-climate';
  koppenCode: string;
  koppenName: string;
  latitudeDeg: number;
  meanTempC: number;
  annualPrecipMm: number;
  tempRangeC: number;
  months: { month: string; tempC: number; precipMm: number }[];
};

export type ContourRing = {
  elevationM: number;
  points: { x: number; y: number }[];
};

export type GeoElevationPayload = {
  kind: 'geo-elevation';
  terrain: 'twin-peaks' | 'caldera' | 'glacial-valley' | 'escarpment';
  intervalM: number;
  transectY: number;
  peakM: number;
  reliefM: number;
  maxSlopePct: number;
  contours: { elevationM: number; segments: [number, number, number, number][] }[];
  profile: { distKm: number; elevM: number; slopePct: number }[];
};

export type GeoTectonicsPayload = {
  kind: 'geo-tectonics';
  boundary: 'convergent-subduction' | 'convergent-collision' | 'divergent-rift' | 'transform-fault';
  rateCmYr: number;
  dipDeg: number;
  crustAgeMyr: number;
  elapsedMyr: number;
  displacementKm: number;
  trenchDepthKm: number;
  arcDistanceKm: number | null;
  maxMw: number;
  hypocenters: { xKm: number; depthKm: number; mw: number }[];
};

export const GEOGRAPHY_MODULES: SimulationModuleMeta[] = [
  {
    id: 'geo-climate',
    domain: 'geography',
    title: 'World Climate Köppen-Geiger & Climograph',
    subtitle: 'Deterministic 12-month temperature/precipitation synthesizer & Köppen classification tree',
    equations: [
      'P_thresh = 2·T_ann + (28 summer-wet | 0 winter-wet | 14 uniform)',
      'Groups: A (T_min ≥ 18°C), B (P < P_thresh), C (−3 < T_min < 18), D (T_min ≤ −3), E (T_max < 10)',
    ],
    playback: { kind: 'interactive' },
    keywords: ['geography', 'climate', 'koppen', 'climograph', 'precipitation', 'temperature', 'monsoon', 'biome'],
    params: [
      { kind: 'slider', key: 'latitudeDeg', label: 'Latitude φ (+N / −S)', unit: '°', min: -75, max: 75, step: 1, defaultValue: 41 },
      { kind: 'slider', key: 'elevationM', label: 'Elevation above sea level', unit: 'm', min: 0, max: 4200, step: 50, defaultValue: 120 },
      { kind: 'slider', key: 'continentality', label: 'Continentality index', min: 0.1, max: 1.0, step: 0.05, defaultValue: 0.45 },
      { kind: 'slider', key: 'moistureIndex', label: 'Annual moisture supply', min: 0.05, max: 2.2, step: 0.05, defaultValue: 0.75 },
      {
        kind: 'select',
        key: 'seasonality',
        label: 'Precipitation seasonality',
        defaultValue: 'winter-wet',
        options: [
          { value: 'uniform', label: 'Year-round uniform / maritime' },
          { value: 'summer-wet', label: 'Summer monsoon / convective peak' },
          { value: 'winter-wet', label: 'Mediterranean winter-wet / dry summer' },
        ],
      },
    ],
    presets: [
      { id: 'rainforest', label: 'Equatorial Rainforest (Af)', description: 'Amazon/Congo ITCZ: T_min > 18°C and every month ≥ 60 mm', params: { latitudeDeg: -3, elevationM: 80, continentality: 0.15, moistureIndex: 2.0, seasonality: 'uniform' } },
      { id: 'mediterranean', label: 'Mediterranean (Csa)', description: 'Subtropical high brings hot dry summers and mild wet winters', params: { latitudeDeg: 41, elevationM: 60, continentality: 0.45, moistureIndex: 0.65, seasonality: 'winter-wet' } },
      { id: 'desert', label: 'Subtropical Hot Desert (BWh)', description: 'Hadley subsidence at 24°N: P_ann < 0.5 · P_threshold', params: { latitudeDeg: 24, elevationM: 200, continentality: 0.65, moistureIndex: 0.08, seasonality: 'uniform' } },
      { id: 'subarctic', label: 'Continental Taiga (Dfc)', description: 'High-latitude continental interior with severe sub-zero winter', params: { latitudeDeg: 62, elevationM: 250, continentality: 0.95, moistureIndex: 0.55, seasonality: 'summer-wet' } },
    ],
  },
  {
    id: 'geo-elevation',
    domain: 'geography',
    title: 'Topographic Contours & Cross-Section Profiler',
    subtitle: 'Marching-squares iso-elevation contours with live movable transect relief & slope analysis',
    equations: [
      'Contour locus: { (x, y) | z(x, y) = k · Δz }',
      'Grade (%) = 100 · |dz / ds|',
    ],
    playback: { kind: 'interactive' },
    keywords: ['topography', 'elevation', 'contour', 'cross section', 'relief', 'slope', 'landform', 'caldera'],
    params: [
      {
        kind: 'select',
        key: 'terrain',
        label: 'Landform DEM surface',
        defaultValue: 'twin-peaks',
        options: [
          { value: 'twin-peaks', label: 'Twin Peaks & Mountain Saddle (Col)' },
          { value: 'caldera', label: 'Volcanic Stratocone & Summit Caldera' },
          { value: 'glacial-valley', label: 'Glacial U-Shaped Trough Valley' },
          { value: 'escarpment', label: 'Asymmetric Cuesta & Steep Escarpment' },
        ],
      },
      { kind: 'slider', key: 'intervalM', label: 'Contour interval Δz', unit: 'm', min: 100, max: 400, step: 50, defaultValue: 150 },
      { kind: 'slider', key: 'transectY', label: 'Cross-section latitude Y', unit: 'km', min: -4.5, max: 4.5, step: 0.25, defaultValue: 0.25 },
    ],
    presets: [
      { id: 'saddle', label: 'Twin Peaks & Col', description: 'Transect slices across asymmetrical peaks and central saddle pass', params: { terrain: 'twin-peaks', intervalM: 150, transectY: 0.25 } },
      { id: 'volcano', label: 'Volcanic Caldera Rim', description: 'Concentric steep outer flanks with depressed central crater lake', params: { terrain: 'caldera', intervalM: 150, transectY: 0.0 } },
      { id: 'trough', label: 'Glacial U-Trough', description: 'Steep valley walls flanking a flat-floored glaciated trough', params: { terrain: 'glacial-valley', intervalM: 150, transectY: 0.5 } },
    ],
  },
  {
    id: 'geo-tectonics',
    domain: 'geography',
    title: 'Plate Boundary & Subduction Tectonics',
    subtitle: 'Lithospheric cross-section, Wadati-Benioff seismic zone, trench & volcanic arc kinematics',
    equations: [
      'd_arc ≈ z_melt / tan(θ_dip)   (z_melt ≈ 105 km flux melting depth)',
      'Δx = v_plate · Δt',
    ],
    playback: { kind: 'continuous', durationSec: 10, dtSec: 0.05, loop: true },
    keywords: ['tectonics', 'plate boundary', 'subduction', 'fault', 'earthquake', 'volcano', 'rift', 'transform'],
    params: [
      {
        kind: 'select',
        key: 'boundary',
        label: 'Plate boundary regime',
        defaultValue: 'convergent-subduction',
        options: [
          { value: 'convergent-subduction', label: 'Oceanic–Continental Subduction Zone' },
          { value: 'convergent-collision', label: 'Continental–Continental Orogenic Collision' },
          { value: 'divergent-rift', label: 'Divergent Mid-Ocean Ridge / Rift' },
          { value: 'transform-fault', label: 'Transform Strike-Slip Fault' },
        ],
      },
      { kind: 'slider', key: 'rateCmYr', label: 'Relative plate rate', unit: 'cm/yr', min: 1, max: 14, step: 0.5, defaultValue: 7.5 },
      { kind: 'slider', key: 'dipDeg', label: 'Slab dip angle θ', unit: '°', min: 15, max: 70, step: 1, defaultValue: 34 },
      { kind: 'slider', key: 'crustAgeMyr', label: 'Oceanic lithosphere age', unit: 'Myr', min: 10, max: 180, step: 5, defaultValue: 85 },
    ],
    presets: [
      { id: 'andean', label: 'Andean Shallow Subduction', description: 'Young buoyant Nazca slab dips at 28° generating broad cordillera', params: { boundary: 'convergent-subduction', rateCmYr: 8.0, dipDeg: 28, crustAgeMyr: 45 } },
      { id: 'mariana', label: 'Mariana Steep Old Slab', description: 'Dense 150 Myr lithosphere plunges at 62° creating >10 km deep trench', params: { boundary: 'convergent-subduction', rateCmYr: 5.5, dipDeg: 62, crustAgeMyr: 150 } },
      { id: 'himalaya', label: 'Himalayan Collision', description: 'Buoyant continental crust resists subduction, thickening crust to ~70 km', params: { boundary: 'convergent-collision', rateCmYr: 5.0, dipDeg: 25, crustAgeMyr: 60 } },
      { id: 'ridge', label: 'Mid-Atlantic Spreading Ridge', description: 'Decompression asthenospheric melting forms new basaltic seafloor', params: { boundary: 'divergent-rift', rateCmYr: 2.5, dipDeg: 45, crustAgeMyr: 20 } },
    ],
  },
];

const MONTH_NAMES = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

function classifyKoppen(temps: number[], precips: number[], latDeg: number): { code: string; name: string } {
  const tAnn = temps.reduce((a, b) => a + b, 0) / 12;
  const tMax = Math.max(...temps);
  const tMin = Math.min(...temps);
  const pAnn = precips.reduce((a, b) => a + b, 0);
  const north = latDeg >= 0;
  const summerIdx = north ? [3, 4, 5, 6, 7, 8] : [9, 10, 11, 0, 1, 2];
  const winterIdx = north ? [9, 10, 11, 0, 1, 2] : [3, 4, 5, 6, 7, 8];
  const pSummer = summerIdx.reduce((s, i) => s + precips[i], 0);
  const pWinter = winterIdx.reduce((s, i) => s + precips[i], 0);

  if (tMax < 10) {
    return tMax < 0 ? { code: 'EF', name: 'Polar Ice Cap' } : { code: 'ET', name: 'Polar Tundra' };
  }

  const summerShare = pAnn > 0 ? pSummer / pAnn : 0.5;
  const pThresh = 2 * tAnn + (summerShare >= 0.7 ? 28 : summerShare <= 0.3 ? 0 : 14);
  if (pAnn < 10 * pThresh) {
    const arid = pAnn < 5 * pThresh ? 'BW' : 'BS';
    const hot = tAnn >= 18 ? 'h' : 'k';
    const code = arid + hot;
    const names: Record<string, string> = {
      BWh: 'Hot Arid Desert',
      BWk: 'Cold Arid Desert',
      BSh: 'Hot Semi-Arid Steppe',
      BSk: 'Cold Semi-Arid Steppe',
    };
    return { code, name: names[code] };
  }

  if (tMin >= 18) {
    const pMin = Math.min(...precips);
    if (pMin >= 60) return { code: 'Af', name: 'Tropical Rainforest' };
    if (pMin >= 100 - pAnn / 25) return { code: 'Am', name: 'Tropical Monsoon' };
    return { code: 'Aw', name: 'Tropical Savanna' };
  }

  const group = tMin > -3 ? 'C' : 'D';
  const pDrySummer = Math.min(...summerIdx.map(i => precips[i]));
  const pWetSummer = Math.max(...summerIdx.map(i => precips[i]));
  const pDryWinter = Math.min(...winterIdx.map(i => precips[i]));
  const pWetWinter = Math.max(...winterIdx.map(i => precips[i]));

  let second = 'f';
  if (pDrySummer < 40 && pDrySummer < pWetWinter / 3) second = 's';
  else if (pDryWinter < pWetSummer / 10) second = 'w';

  const warmMonths = temps.filter(t => t >= 10).length;
  let third = 'b';
  if (tMax >= 22) third = 'a';
  else if (warmMonths >= 4) third = 'b';
  else if (tMin < -38) third = 'd';
  else third = 'c';

  const code = group + second + third;
  const groupName = group === 'C' ? 'Temperate' : 'Continental';
  const seasonName = second === 's' ? 'Dry-Summer' : second === 'w' ? 'Dry-Winter' : 'Humid';
  return { code, name: `${groupName} ${seasonName} (${code})` };
}

export function evaluateGeoClimate(params: SimulationParams, timeSec: number): SimulationEvaluation<GeoClimatePayload> {
  const lat = clampNum(params.latitudeDeg, -75, 75, 41);
  const elev = clampNum(params.elevationM, 0, 4200, 120);
  const cont = clampNum(params.continentality, 0.1, 1.0, 0.45);
  const moist = clampNum(params.moistureIndex, 0.05, 2.2, 0.75);
  const seasonality = String(params.seasonality ?? 'winter-wet');

  const absLat = Math.abs(lat);
  const latRad = (absLat * Math.PI) / 180;
  const lapseDrop = (elev / 1000) * 6.5;
  const baseMean = 28.5 - 41 * Math.pow(Math.sin(latRad), 1.75) - lapseDrop;
  const amp = (2.5 + 0.36 * absLat) * (0.35 + 0.85 * cont);
  const phaseShift = lat >= 0 ? -Math.PI / 2 : Math.PI / 2;

  const temps: number[] = [];
  const precips: number[] = [];
  for (let m = 0; m < 12; m++) {
    const theta = (2 * Math.PI * (m - 0.5)) / 12 + phaseShift;
    const t = baseMean + amp * Math.sin(theta);
    temps.push(t);

    let seasonalWeight = 1.0;
    if (seasonality === 'summer-wet') {
      seasonalWeight = Math.max(0.08, 1 + 1.15 * Math.sin(theta));
    } else if (seasonality === 'winter-wet') {
      seasonalWeight = Math.max(0.08, 1 - 0.92 * Math.sin(theta));
    } else {
      seasonalWeight = 1 + 0.15 * Math.sin(theta);
    }
    const latFactor = Math.max(0.22, Math.cos((absLat * Math.PI) / 195));
    precips.push(Math.max(2, 95 * moist * latFactor * seasonalWeight));
  }

  const months = MONTH_NAMES.map((month, idx) => ({
    month,
    tempC: temps[idx],
    precipMm: precips[idx],
  }));

  const koppen = classifyKoppen(temps, precips, lat);
  const meanTempC = temps.reduce((a, b) => a + b, 0) / 12;
  const annualPrecipMm = precips.reduce((a, b) => a + b, 0);
  const tempRangeC = Math.max(...temps) - Math.min(...temps);

  const readouts: SimulationReadout[] = [
    { id: 'koppen', label: 'Köppen-Geiger', value: koppen.code, tone: 'accent', detail: koppen.name },
    { id: 'tann', label: 'Mean annual T', value: fmtNum(meanTempC, 1), unit: '°C', detail: `Range ΔT = ${fmtNum(tempRangeC, 1)}°C` },
    { id: 'pann', label: 'Annual rainfall', value: fmtNum(annualPrecipMm, 0), unit: 'mm/yr' },
    { id: 'elev', label: 'Lapse cooling', value: fmtNum(-lapseDrop, 1), unit: '°C', detail: `@ ${elev} m ASL` },
  ];

  return {
    moduleId: 'geo-climate',
    domain: 'geography',
    params,
    timeSec,
    stepIndex: 0,
    totalSteps: 1,
    readouts,
    summary: `At ${fmtNum(Math.abs(lat), 0)}°${lat >= 0 ? 'N' : 'S'} (${elev} m), station classifies as ${koppen.code} (${koppen.name}) with T_ann = ${fmtNum(meanTempC, 1)}°C and P_ann = ${fmtNum(annualPrecipMm, 0)} mm.`,
    warnings: [],
    payload: {
      kind: 'geo-climate',
      koppenCode: koppen.code,
      koppenName: koppen.name,
      latitudeDeg: lat,
      meanTempC,
      annualPrecipMm,
      tempRangeC,
      months,
    },
  };
}

function terrainElevation(terrain: GeoElevationPayload['terrain'], x: number, y: number): number {
  if (terrain === 'twin-peaks') {
    const p1 = 1420 * Math.exp(-((x + 1.9) * (x + 1.9) + (y - 0.3) * (y - 0.3)) / 2.8);
    const p2 = 1140 * Math.exp(-((x - 2.1) * (x - 2.1) + (y + 0.4) * (y + 0.4)) / 3.4);
    const ridge = 340 * Math.exp(-(y * y) / 4.5) * Math.exp(-(x * x) / 14);
    return 180 + p1 + p2 + ridge;
  }
  if (terrain === 'caldera') {
    const r2 = x * x + y * y;
    const cone = 1580 * Math.exp(-r2 / 7.5);
    const crater = -680 * Math.exp(-r2 / 1.15);
    return 220 + cone + crater;
  }
  if (terrain === 'glacial-valley') {
    const wall = 220 * Math.pow(Math.abs(x) / 2.2, 2.6);
    const headwall = 45 * (y + 5);
    return Math.min(1850, 260 + wall + headwall);
  }
  const gentle = 140 * (5 - x);
  const scarp = 620 / (1 + Math.exp(-2.6 * (x + 0.6)));
  const spur = 90 * Math.sin(y * 1.1);
  return Math.max(120, 150 + gentle * 0.45 + scarp + spur);
}

export function evaluateGeoElevation(params: SimulationParams, timeSec: number): SimulationEvaluation<GeoElevationPayload> {
  const rawTerr = String(params.terrain ?? 'twin-peaks');
  const terrain: GeoElevationPayload['terrain'] =
    rawTerr === 'caldera' || rawTerr === 'glacial-valley' || rawTerr === 'escarpment' ? rawTerr : 'twin-peaks';
  const intervalM = clampNum(params.intervalM, 100, 400, 150);
  const transectY = clampNum(params.transectY, -4.5, 4.5, 0.25);

  const gridN = 44;
  const minK = -5, maxK = 5;
  const step = (maxK - minK) / gridN;
  const zGrid: number[][] = [];
  let minZ = Infinity, maxZ = -Infinity;

  for (let iy = 0; iy <= gridN; iy++) {
    const row: number[] = [];
    const y = minK + iy * step;
    for (let ix = 0; ix <= gridN; ix++) {
      const x = minK + ix * step;
      const z = terrainElevation(terrain, x, y);
      if (z < minZ) minZ = z;
      if (z > maxZ) maxZ = z;
      row.push(z);
    }
    zGrid.push(row);
  }

  const contours: GeoElevationPayload['contours'] = [];
  const firstLevel = Math.ceil(minZ / intervalM) * intervalM;
  for (let level = firstLevel; level <= maxZ; level += intervalM) {
    const segments: [number, number, number, number][] = [];
    for (let iy = 0; iy < gridN; iy++) {
      const y0 = minK + iy * step, y1 = y0 + step;
      for (let ix = 0; ix < gridN; ix++) {
        const x0 = minK + ix * step, x1 = x0 + step;
        const z00 = zGrid[iy][ix], z10 = zGrid[iy][ix + 1];
        const z11 = zGrid[iy + 1][ix + 1], z01 = zGrid[iy + 1][ix];
        const crossings: [number, number][] = [];
        const interp = (za: number, zb: number, xa: number, ya: number, xb: number, yb: number) => {
          if ((za < level && zb >= level) || (zb < level && za >= level)) {
            const t = (level - za) / (zb - za || 1);
            crossings.push([xa + t * (xb - xa), ya + t * (yb - ya)]);
          }
        };
        interp(z00, z10, x0, y0, x1, y0);
        interp(z10, z11, x1, y0, x1, y1);
        interp(z11, z01, x1, y1, x0, y1);
        interp(z01, z00, x0, y1, x0, y0);
        if (crossings.length >= 2) {
          segments.push([crossings[0][0], crossings[0][1], crossings[1][0], crossings[1][1]]);
        }
      }
    }
    if (segments.length) contours.push({ elevationM: level, segments });
  }

  const profile: GeoElevationPayload['profile'] = [];
  let maxSlopePct = 0;
  let profMin = Infinity, profMax = -Infinity;
  const profN = 100;
  for (let i = 0; i <= profN; i++) {
    const x = minK + (i / profN) * (maxK - minK);
    const z = terrainElevation(terrain, x, transectY);
    const dxKm = 0.02;
    const dzM = terrainElevation(terrain, x + dxKm, transectY) - terrainElevation(terrain, x - dxKm, transectY);
    const slopePct = Math.abs(dzM / (2 * dxKm * 1000)) * 100;
    if (slopePct > maxSlopePct) maxSlopePct = slopePct;
    if (z < profMin) profMin = z;
    if (z > profMax) profMax = z;
    profile.push({ distKm: x - minK, elevM: z, slopePct });
  }

  const reliefM = profMax - profMin;
  const readouts: SimulationReadout[] = [
    { id: 'peak', label: 'Transect peak', value: fmtNum(profMax, 0), unit: 'm', tone: 'accent' },
    { id: 'relief', label: 'Vertical relief', value: fmtNum(reliefM, 0), unit: 'm' },
    { id: 'slope', label: 'Max grade', value: fmtNum(maxSlopePct, 1), unit: '%', tone: maxSlopePct > 35 ? 'warn' : 'default' },
    { id: 'rings', label: 'Iso-contours', value: String(contours.length), detail: `Δz = ${intervalM} m` },
  ];

  return {
    moduleId: 'geo-elevation',
    domain: 'geography',
    params,
    timeSec,
    stepIndex: 0,
    totalSteps: 1,
    readouts,
    summary: `${terrain} cross-section at Y = ${fmtNum(transectY, 2)} km spans ${fmtNum(reliefM, 0)} m relief (peak ${fmtNum(profMax, 0)} m) with maximum gradient ${fmtNum(maxSlopePct, 1)}%.`,
    warnings: [],
    payload: {
      kind: 'geo-elevation',
      terrain,
      intervalM,
      transectY,
      peakM: profMax,
      reliefM,
      maxSlopePct,
      contours,
      profile,
    },
  };
}

export function evaluateGeoTectonics(params: SimulationParams, timeSec: number): SimulationEvaluation<GeoTectonicsPayload> {
  const rawB = String(params.boundary ?? 'convergent-subduction');
  const boundary: GeoTectonicsPayload['boundary'] =
    rawB === 'convergent-collision' || rawB === 'divergent-rift' || rawB === 'transform-fault'
      ? rawB
      : 'convergent-subduction';
  const rate = clampNum(params.rateCmYr, 1, 14, 7.5);
  const dip = clampNum(params.dipDeg, 15, 70, 34);
  const age = clampNum(params.crustAgeMyr, 10, 180, 85);

  const elapsedMyr = 1 + (timeSec / 10) * 9;
  const displacementKm = rate * 10 * elapsedMyr;
  const dipRad = (dip * Math.PI) / 180;

  const trenchDepthKm = boundary === 'convergent-subduction'
    ? 3.8 + 0.48 * Math.sqrt(age) * Math.sin(dipRad)
    : boundary === 'divergent-rift'
      ? 2.6
      : 0;

  const arcDistanceKm = boundary === 'convergent-subduction' ? 105 / Math.tan(dipRad) : null;

  const maxMw = boundary === 'convergent-subduction'
    ? Math.min(9.4, 7.6 + 0.015 * rate * (90 - dip) * 0.25)
    : boundary === 'convergent-collision'
      ? 8.4
      : boundary === 'transform-fault'
        ? 7.9
        : 6.2;

  const hypocenters: GeoTectonicsPayload['hypocenters'] = [];
  if (boundary === 'convergent-subduction') {
    for (let i = 0; i < 14; i++) {
      const s = 25 + i * 32;
      const xKm = s * Math.cos(dipRad);
      const depthKm = 12 + s * Math.sin(dipRad);
      if (depthKm <= 320) {
        hypocenters.push({ xKm, depthKm, mw: Math.max(4.8, maxMw - i * 0.22) });
      }
    }
  } else if (boundary === 'convergent-collision') {
    for (let i = -4; i <= 4; i++) {
      hypocenters.push({ xKm: i * 28, depthKm: 14 + Math.abs(i) * 7, mw: 7.4 - Math.abs(i) * 0.35 });
    }
  } else {
    for (let i = -3; i <= 3; i++) {
      hypocenters.push({ xKm: i * 22, depthKm: 6 + Math.abs(i) * 3, mw: boundary === 'transform-fault' ? 7.1 - Math.abs(i) * 0.3 : 5.4 });
    }
  }

  const readouts: SimulationReadout[] = [
    { id: 'disp', label: `Slip @ ${fmtNum(elapsedMyr, 1)} Myr`, value: fmtNum(displacementKm, 0), unit: 'km', tone: 'accent', detail: `${rate} cm/yr = ${rate * 10} km/Myr` },
    { id: 'arc', label: boundary === 'convergent-subduction' ? 'Volcanic arc offset' : 'Crustal regime', value: arcDistanceKm !== null ? fmtNum(arcDistanceKm, 0) : boundary.split('-')[1], unit: arcDistanceKm !== null ? 'km' : '' },
    { id: 'trench', label: boundary === 'convergent-subduction' ? 'Trench depth' : 'Focal depth band', value: boundary === 'convergent-subduction' ? fmtNum(trenchDepthKm, 1) : boundary === 'convergent-collision' ? '10–55' : '5–18', unit: 'km' },
    { id: 'mw', label: 'Max seismic M_w', value: fmtNum(maxMw, 1), tone: maxMw >= 8.5 ? 'warn' : 'default' },
  ];

  return {
    moduleId: 'geo-tectonics',
    domain: 'geography',
    params,
    timeSec,
    stepIndex: Math.round(timeSec / 0.05),
    totalSteps: 200,
    readouts,
    summary: `${boundary} moving at ${rate} cm/yr accumulates ${fmtNum(displacementKm, 0)} km displacement over ${fmtNum(elapsedMyr, 1)} Myr (max M_w ≈ ${fmtNum(maxMw, 1)}).`,
    warnings: [],
    payload: {
      kind: 'geo-tectonics',
      boundary,
      rateCmYr: rate,
      dipDeg: dip,
      crustAgeMyr: age,
      elapsedMyr,
      displacementKm,
      trenchDepthKm,
      arcDistanceKm,
      maxMw,
      hypocenters,
    },
  };
}
