import test from 'node:test';
import assert from 'node:assert/strict';
import {
  SIMULATION_DOMAINS,
  SIMULATION_MODULES,
  evaluateMathAst,
  evaluateSimulation,
  numericalDerivative,
  parseMathExpression,
  sanitizeSimulationParams,
  simpsonIntegral,
} from '../dist/modules/simulations/index.js';
import {
  configureSimulationFromTopic,
  explainSimulationState,
} from '../dist/modules/simulations/ai.js';
import {
  workspaceDestination,
  workspacePath,
  workspaceRoutes,
} from '../src/app/(workspace)/_components/routes.ts';

test('catalog covers all 8 subject domains and evaluates every module deterministically', () => {
  assert.equal(SIMULATION_DOMAINS.length, 8);
  const domainIds = new Set(SIMULATION_DOMAINS.map(d => d.id));
  for (const expected of ['physics', 'chemistry', 'mathematics', 'biology', 'geography', 'cs', 'astronomy', 'economics']) {
    assert.ok(domainIds.has(expected), `missing domain ${expected}`);
  }
  assert.ok(SIMULATION_MODULES.length >= 24);

  for (const mod of SIMULATION_MODULES) {
    const res = evaluateSimulation(mod.id, undefined, 0);
    assert.equal(res.moduleId, mod.id);
    assert.equal(res.domain, mod.domain);
    assert.ok(res.readouts.length >= 3, `${mod.id} should return readouts`);
    assert.ok(res.summary.length > 10);
    for (const preset of mod.presets) {
      const pRes = evaluateSimulation(mod.id, preset.params, 1);
      assert.equal(pRes.moduleId, mod.id);
    }
  }
});

test('physics & chemistry engines satisfy exact conservation, Kirchhoff, Snell, orbital and titration laws', () => {
  const pend0 = evaluateSimulation('physics-pendulum', { lengthM: 1.0, massKg: 1.0, gravity: 9.81, theta0Deg: 35, damping: 0, driveAmp: 0 }, 0);
  const pend8 = evaluateSimulation('physics-pendulum', { lengthM: 1.0, massKg: 1.0, gravity: 9.81, theta0Deg: 35, damping: 0, driveAmp: 0 }, 8.0);
  assert.ok(Math.abs(pend8.payload.totalJ - pend0.payload.totalJ) < 1e-3, 'RK4 conservative pendulum preserves total mechanical energy');

  const cpd = evaluateSimulation('physics-circuit', { topology: 'series-parallel', sourceV: 35, internalOhm: 0, r1: 15, r2: 30, r3: 60 }, 0);
  assert.ok(Math.abs(cpd.payload.equivalentOhm - 35) < 1e-6);
  assert.ok(Math.abs(cpd.payload.totalCurrentA - 1.0) < 1e-6);

  const bridge = evaluateSimulation('physics-circuit', { topology: 'wheatstone', sourceV: 12, internalOhm: 0, r1: 20, r2: 40, r3: 30, r4: 60, r5: 50 }, 0);
  assert.ok(Math.abs(bridge.payload.bridgeDeltaV) < 1e-9, 'balanced Wheatstone bridge has zero bridge potential difference');

  const tir = evaluateSimulation('physics-optics', { mode: 'snell', n1: 2.42, n2: 1.0, incidentDeg: 34 }, 0);
  assert.equal(tir.payload.totalInternalReflection, true);
  const lens = evaluateSimulation('physics-optics', { mode: 'thin-lens', focalCm: 15, objectDistCm: 30, objectHeightCm: 8 }, 0);
  assert.ok(Math.abs((lens.payload.imageDistCm ?? 0) - 30) < 1e-6);
  assert.ok(Math.abs((lens.payload.magnification ?? 0) - (-1)) < 1e-6);

  const dragProj = evaluateSimulation('physics-projectile', { speed0: 40, angleDeg: 45, height0: 0, massKg: 0.45, dragCoeff: 0.47, areaM2: 0.038, gravity: 9.81 }, 2);
  assert.ok(dragProj.payload.rangeDragM < dragProj.payload.rangeVacM);

  const ch4 = evaluateSimulation('chem-vsepr', { bondingPairs: 4, lonePairs: 0, electronegDiff: 0.8 }, 0);
  assert.equal(ch4.payload.polar, false);
  const h2o = evaluateSimulation('chem-vsepr', { bondingPairs: 2, lonePairs: 2, electronegDiff: 1.2 }, 0);
  assert.equal(h2o.payload.polar, true);

  const orb1s = evaluateSimulation('chem-orbitals', { orbital: '1s', zEff: 1.0 }, 0);
  assert.ok(Math.abs(orb1s.payload.mostProbableA0 - 1.0) < 0.05);
  assert.equal(orb1s.payload.radialNodes, 0);

  const halfEq = evaluateSimulation('chem-titration', { system: 'weak-acid-strong-base', analyteM: 0.1, analyteMl: 25, titrantM: 0.1, pKa: 4.76, addedMl: 12.5 }, 0);
  assert.ok(Math.abs(halfEq.payload.currentPh - 4.76) < 0.03, 'pH equals pKa at half-equivalence');
  assert.ok(halfEq.payload.equivPh > 8.5, 'weak acid + strong base equivalence pH > 7');
  const strongEq = evaluateSimulation('chem-titration', { system: 'strong-acid-strong-base', analyteM: 0.1, analyteMl: 25, titrantM: 0.1, pKa: 4.76, addedMl: 25 }, 0);
  assert.ok(Math.abs(strongEq.payload.currentPh - 7.0) < 0.02);
});

test('math AST, calculus, biology, geography, CS, astronomy and economics solvers are exact', () => {
  const powParsed = parseMathExpression('2^3^2');
  assert.equal(powParsed.ok, true);
  if (powParsed.ok) assert.equal(evaluateMathAst(powParsed.ast, 0), 512);

  const sinParsed = parseMathExpression('2x + sin(x)');
  assert.equal(sinParsed.ok, true);
  if (sinParsed.ok) {
    const fn = x => evaluateMathAst(sinParsed.ast, x);
    assert.ok(Math.abs(numericalDerivative(fn, 0) - 3) < 1e-7);
    assert.ok(Math.abs(simpsonIntegral(Math.sin, 0, Math.PI, 200) - 2) < 1e-6);
  }
  assert.equal(parseMathExpression('alert(1)').ok, false);

  const tri = evaluateSimulation('math-geometry', { baseB: 4, cx: 0, cy: 3 }, 0);
  assert.ok(Math.abs(tri.payload.area - 6) < 1e-6);
  assert.ok(Math.abs(tri.payload.inradius - 1) < 1e-6);
  assert.ok(Math.abs((tri.payload.circumradius ?? 0) - 2.5) < 1e-6);

  const hw = evaluateSimulation('bio-genetics', { parent1: 'Aa', parent2: 'Aa', p0: 0.6, wAA: 1, wAa: 1, waa: 1, generations: 30 }, 0);
  assert.ok(Math.abs(hw.payload.generations.at(-1).p - 0.6) < 1e-9);

  const mm = evaluateSimulation('bio-processes', { process: 'enzyme-kinetics', inhibition: 'competitive', vmax: 80, km: 10, inhibitorFactor: 2 }, 0);
  assert.equal(mm.readouts[0].value, '80.0');
  assert.equal(mm.readouts[1].value, '30.00');

  const af = evaluateSimulation('geo-climate', { latitudeDeg: -3, elevationM: 80, continentality: 0.15, moistureIndex: 2.0, seasonality: 'uniform' }, 0);
  assert.equal(af.payload.koppenCode, 'Af');
  const bwh = evaluateSimulation('geo-climate', { latitudeDeg: 24, elevationM: 200, continentality: 0.65, moistureIndex: 0.08, seasonality: 'uniform' }, 0);
  assert.equal(bwh.payload.koppenCode, 'BWh');

  for (const alg of ['quicksort', 'mergesort', 'heapsort']) {
    const start = evaluateSimulation('cs-sorting', { algorithm: alg, distribution: 'reversed', size: 12 }, 0);
    const done = evaluateSimulation('cs-sorting', { algorithm: alg, distribution: 'reversed', size: 12 }, start.totalSteps - 1);
    const vals = done.payload.frame.values;
    for (let i = 1; i < vals.length; i++) assert.ok(vals[i] >= vals[i - 1], `${alg} output must be sorted`);
  }

  const avl = evaluateSimulation('cs-trees', { mode: 'avl', dataset: 'ascending', insertCount: 7 }, 0);
  const bst = evaluateSimulation('cs-trees', { mode: 'bst', dataset: 'ascending', insertCount: 7 }, 0);
  assert.equal(avl.payload.treeHeight, 3);
  assert.equal(bst.payload.treeHeight, 7);

  const dFast = evaluateSimulation('cs-dijkstra', { source: 'A', target: 'H', corePenalty: 2 }, 999);
  const dSlow = evaluateSimulation('cs-dijkstra', { source: 'A', target: 'H', corePenalty: 15 }, 999);
  assert.ok((dFast.payload.shortestCost ?? 0) < (dSlow.payload.shortestCost ?? 0));

  const earth = evaluateSimulation('astro-orbits', { semiMajorAu: 1.0, eccentricity: 0.02, starMassSolar: 1.0, albedo: 0.3 }, 0);
  assert.ok(Math.abs(earth.payload.periodYr - 1.0) < 1e-6);
  assert.equal(earth.payload.habitability, 'Inside Habitable Zone');

  const freeMkt = evaluateSimulation('econ-market', { demandIntercept: 110, demandSlope: 1.0, supplyIntercept: 20, supplySlope: 0.8, taxPerUnit: 0, policy: 'none' }, 0);
  assert.ok(Math.abs(freeMkt.payload.deadweightLoss) < 1e-9);
  const taxedMkt = evaluateSimulation('econ-market', { demandIntercept: 110, demandSlope: 1.0, supplyIntercept: 20, supplySlope: 0.8, taxPerUnit: 18, policy: 'none' }, 0);
  assert.equal(taxedMkt.payload.qTraded, 40);
  assert.ok(taxedMkt.payload.deadweightLoss > 80);
});

test('AI helper clamps hallucinated parameters, never fabricates outputs, and degrades cleanly offline', async () => {
  const clamped = sanitizeSimulationParams('physics-pendulum', { lengthM: 999, damping: -40, bogus: 'ignored' });
  assert.equal(clamped.lengthM, 3.0);
  assert.equal(clamped.damping, 0);
  assert.equal('bogus' in clamped, false);

  const offlineCfg = await configureSimulationFromTopic('Diamond total internal reflection Snell optics', { env: {} });
  assert.equal(offlineCfg.source, 'deterministic');
  assert.equal(offlineCfg.moduleId, 'physics-optics');
  assert.equal(offlineCfg.params.mode, 'snell');

  const aiCfg = await configureSimulationFromTopic('Resonant pendulum', {
    ask: async () => JSON.stringify({
      moduleId: 'physics-pendulum',
      paramEntries: [
        { key: 'lengthM', numberValue: 999, stringValue: null, boolValue: null },
        { key: 'theta0Deg', numberValue: 30, stringValue: null, boolValue: null },
      ],
      headline: 'Configured Pendulum',
      explanation: 'Testing large length clamp.',
      tryNext: ['Increase damping b.'],
    }),
  });
  assert.equal(aiCfg.source, 'ai');
  assert.equal(aiCfg.params.lengthM, 3.0);
  assert.match(aiCfg.explanation, /Verified deterministic output:/);

  const offlineExplain = await explainSimulationState('econ-market', { taxPerUnit: 18 }, 0, 'Who pays more of the tax?', {
    ask: async () => { throw new Error('provider offline'); },
  });
  assert.equal(offlineExplain.source, 'deterministic');
  assert.match(offlineExplain.explanation, /DWL/);

  assert.equal(workspacePath('simulations'), '/workspace/simulations');
  assert.equal(workspaceDestination('/workspace/simulations'), 'simulations');
  assert.equal(workspaceDestination('/', '#simulations'), 'simulations');
  assert.ok(Object.hasOwn(workspaceRoutes, 'simulations'));
});
