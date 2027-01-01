'use client';

import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type FormEvent,
  type KeyboardEvent,
} from 'react';
import { Icon } from '../../_components/Icon';
import {
  SIMULATION_DOMAINS,
  evaluateSimulation,
  fmtNum,
  getDefaultParams,
  getModulesByDomain,
  getSimulationModule,
  sanitizeSimulationParams,
  type SimulationModuleId,
  type SimulationParams,
  type SliderParamSpec,
  type SubjectDomainId,
} from '../../../../modules/simulations';
import {
  buildDeterministicExplanation,
  matchTopicDeterministically,
  type SimulationGuidePayload,
} from '../../../../modules/simulations/guide-local';
import type {
  CircuitPayload,
  OpticsPayload,
  PendulumPayload,
  ProjectilePayload,
  WavesPayload,
} from '../../../../modules/simulations/physics';
import type {
  KineticsPayload,
  OrbitalPayload,
  TitrationPayload,
  VseprPayload,
} from '../../../../modules/simulations/chemistry';
import type {
  MathGeometryPayload,
  MathPlotterPayload,
  MathVectorsPayload,
} from '../../../../modules/simulations/mathematics';
import type {
  BioAnatomyPayload,
  BioCellPayload,
  BioGeneticsPayload,
  BioProcessesPayload,
} from '../../../../modules/simulations/biology';
import type {
  GeoClimatePayload,
  GeoElevationPayload,
  GeoTectonicsPayload,
} from '../../../../modules/simulations/geography';
import type {
  CsDijkstraPayload,
  CsSortingPayload,
  CsStructuresPayload,
  CsTreesPayload,
} from '../../../../modules/simulations/cs';
import type { AstroOrbitsPayload } from '../../../../modules/simulations/astronomy';
import type { EconMarketPayload } from '../../../../modules/simulations/economics';
import PhysicsStage from './renderers/PhysicsStage';
import ChemistryStage from './renderers/ChemistryStage';
import MathematicsStage from './renderers/MathematicsStage';
import BiologyStage from './renderers/BiologyStage';
import GeographyStage from './renderers/GeographyStage';
import CsStage from './renderers/CsStage';
import AstronomyEconomicsStage from './renderers/AstronomyEconomicsStage';
import { SIM_STYLES as S } from './styles';

const SWEEP_PARAM_BY_MODULE: Partial<Record<SimulationModuleId, string>> = {
  'physics-optics': 'objectDistCm',
  'chem-orbitals': 'zEff',
  'chem-titration': 'addedMl',
  'math-plotter': 'traceX',
  'math-vectors': 'ux',
  'math-geometry': 'cx',
  'bio-cell': 'extraOsmM',
  'bio-genetics': 'p0',
  'bio-processes': 'inhibitorFactor',
  'geo-climate': 'latitudeDeg',
  'geo-elevation': 'transectY',
  'econ-market': 'taxPerUnit',
};

export default function SimulationsPage({
  initialTopic = '',
  onBack,
  onToast,
}: {
  initialTopic?: string;
  onBack: () => void;
  onToast: (msg: string) => void;
}) {
  const [domain, setDomain] = useState<SubjectDomainId>('physics');
  const [moduleId, setModuleId] = useState<SimulationModuleId>('physics-pendulum');
  const [paramsByModule, setParamsByModule] = useState<Partial<Record<SimulationModuleId, SimulationParams>>>({});
  const [cursor, setCursor] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [speed, setSpeed] = useState<0.5 | 1 | 2>(1);

  const [topicInput, setTopicInput] = useState(initialTopic);
  const [tutorQuestion, setTutorQuestion] = useState('');
  const [guide, setGuide] = useState<SimulationGuidePayload | null>(null);
  const [guideBusy, setGuideBusy] = useState<'configure' | 'explain' | null>(null);

  const domainRefs = useRef<(HTMLButtonElement | null)[]>([]);
  const moduleMeta = useMemo(() => getSimulationModule(moduleId), [moduleId]);
  const domainMeta = useMemo(
    () => SIMULATION_DOMAINS.find(d => d.id === domain) ?? SIMULATION_DOMAINS[0],
    [domain],
  );
  const domainModules = useMemo(() => getModulesByDomain(domain), [domain]);

  const activeParams = useMemo(
    () => paramsByModule[moduleId] ?? getDefaultParams(moduleId),
    [paramsByModule, moduleId],
  );

  const evaluation = useMemo(
    () => evaluateSimulation(moduleId, activeParams, cursor),
    [moduleId, activeParams, cursor],
  );

  const selectDomain = useCallback((nextDomain: SubjectDomainId) => {
    setDomain(nextDomain);
    const first = getModulesByDomain(nextDomain)[0];
    if (first) {
      setModuleId(first.id);
      setCursor(0);
      setPlaying(false);
      setGuide(null);
    }
  }, []);

  const selectModule = useCallback((nextModuleId: SimulationModuleId) => {
    const meta = getSimulationModule(nextModuleId);
    setDomain(meta.domain);
    setModuleId(nextModuleId);
    setCursor(0);
    setPlaying(false);
    setGuide(null);
  }, []);

  const patchParam = useCallback(
    (key: string, value: number | string | boolean) => {
      setParamsByModule(prev => {
        const current = prev[moduleId] ?? getDefaultParams(moduleId);
        const merged = { ...current, [key]: value };
        const clean = sanitizeSimulationParams(moduleId, merged);
        return { ...prev, [moduleId]: clean };
      });
    },
    [moduleId],
  );

  const applyPreset = useCallback(
    (presetParams: SimulationParams, label: string) => {
      const clean = sanitizeSimulationParams(moduleId, {
        ...getDefaultParams(moduleId),
        ...presetParams,
      });
      setParamsByModule(prev => ({ ...prev, [moduleId]: clean }));
      setCursor(0);
      setPlaying(false);
      onToast(`Loaded preset: ${label}`);
    },
    [moduleId, onToast],
  );

  const resetModule = useCallback(() => {
    setParamsByModule(prev => ({ ...prev, [moduleId]: getDefaultParams(moduleId) }));
    setCursor(0);
    setPlaying(false);
  }, [moduleId]);

  const sweepSliderSpec = useMemo((): SliderParamSpec | null => {
    if (moduleMeta.playback.kind !== 'interactive') return null;
    const preferredKey = SWEEP_PARAM_BY_MODULE[moduleId];
    const found = preferredKey
      ? moduleMeta.params.find(p => p.kind === 'slider' && p.key === preferredKey)
      : moduleMeta.params.find(p => p.kind === 'slider');
    return found && found.kind === 'slider' ? found : null;
  }, [moduleMeta, moduleId]);

  const stepSimulation = useCallback(
    (dir: 1 | -1) => {
      setPlaying(false);
      if (moduleMeta.playback.kind === 'continuous') {
        const dt = moduleMeta.playback.dtSec * 3;
        const maxT = moduleMeta.playback.durationSec;
        setCursor(c => Math.max(0, Math.min(maxT, Number((c + dir * dt).toFixed(3)))));
      } else if (moduleMeta.playback.kind === 'discrete') {
        const maxIdx = Math.max(0, evaluation.totalSteps - 1);
        setCursor(c => Math.max(0, Math.min(maxIdx, Math.round(c) + dir)));
      } else if (sweepSliderSpec) {
        const curVal = Number(activeParams[sweepSliderSpec.key] ?? sweepSliderSpec.defaultValue);
        const nextVal = Math.max(
          sweepSliderSpec.min,
          Math.min(sweepSliderSpec.max, Number((curVal + dir * sweepSliderSpec.step * 2).toFixed(5))),
        );
        patchParam(sweepSliderSpec.key, nextVal);
      }
    },
    [moduleMeta, evaluation.totalSteps, sweepSliderSpec, activeParams, patchParam],
  );

  useEffect(() => {
    if (!playing) return;

    if (moduleMeta.playback.kind === 'continuous') {
      const { durationSec, loop } = moduleMeta.playback;
      let raf = 0;
      let prevTs = performance.now();
      const tick = (now: number) => {
        const dt = Math.min(0.08, (now - prevTs) / 1000) * speed;
        prevTs = now;
        setCursor(prev => {
          const next = prev + dt;
          if (next >= durationSec) {
            if (loop) return next % durationSec;
            setPlaying(false);
            return durationSec;
          }
          return next;
        });
        raf = requestAnimationFrame(tick);
      };
      raf = requestAnimationFrame(tick);
      return () => cancelAnimationFrame(raf);
    }

    if (moduleMeta.playback.kind === 'discrete') {
      const intervalMs = Math.round(380 / speed);
      const id = window.setInterval(() => {
        setCursor(prev => {
          const next = Math.round(prev) + 1;
          if (next >= evaluation.totalSteps) {
            setPlaying(false);
            return Math.max(0, evaluation.totalSteps - 1);
          }
          return next;
        });
      }, intervalMs);
      return () => window.clearInterval(id);
    }

    if (sweepSliderSpec) {
      const intervalMs = Math.round(90 / speed);
      const id = window.setInterval(() => {
        setParamsByModule(prev => {
          const curMap = prev[moduleId] ?? getDefaultParams(moduleId);
          const curVal = Number(curMap[sweepSliderSpec.key] ?? sweepSliderSpec.defaultValue);
          const next = curVal + sweepSliderSpec.step;
          const wrapped = next > sweepSliderSpec.max ? sweepSliderSpec.min : Number(next.toFixed(5));
          return {
            ...prev,
            [moduleId]: sanitizeSimulationParams(moduleId, { ...curMap, [sweepSliderSpec.key]: wrapped }),
          };
        });
      }, intervalMs);
      return () => window.clearInterval(id);
    }
  }, [playing, speed, moduleMeta, evaluation.totalSteps, sweepSliderSpec, moduleId]);

  const runConfigureFromTopic = useCallback(
    async (rawTopic: string) => {
      const trimmed = rawTopic.trim();
      if (!trimmed || guideBusy) return;
      setGuideBusy('configure');
      setPlaying(false);
      try {
        const res = await fetch('/simulations', {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ action: 'configure', topic: trimmed }),
        });
        if (res.ok) {
          const data = (await res.json()) as { ok?: boolean; guide?: SimulationGuidePayload };
          if (data.ok && data.guide) {
            const targetMeta = getSimulationModule(data.guide.moduleId);
            const clean = sanitizeSimulationParams(data.guide.moduleId, data.guide.params, { strictExpressions: true });
            setDomain(targetMeta.domain);
            setModuleId(data.guide.moduleId);
            setParamsByModule(prev => ({ ...prev, [data.guide!.moduleId]: clean }));
            setCursor(0);
            setGuide({ ...data.guide, params: clean });
            return;
          }
        }
        const local = matchTopicDeterministically(trimmed);
        const meta = getSimulationModule(local.moduleId);
        const ev = evaluateSimulation(local.moduleId, local.params, 0);
        setDomain(meta.domain);
        setModuleId(local.moduleId);
        setParamsByModule(prev => ({ ...prev, [local.moduleId]: local.params }));
        setCursor(0);
        setGuide({
          source: 'deterministic',
          moduleId: local.moduleId,
          params: local.params,
          ...buildDeterministicExplanation(meta, ev),
        });
      } catch {
        const local = matchTopicDeterministically(trimmed);
        const meta = getSimulationModule(local.moduleId);
        const ev = evaluateSimulation(local.moduleId, local.params, 0);
        setDomain(meta.domain);
        setModuleId(local.moduleId);
        setParamsByModule(prev => ({ ...prev, [local.moduleId]: local.params }));
        setCursor(0);
        setGuide({
          source: 'deterministic',
          moduleId: local.moduleId,
          params: local.params,
          ...buildDeterministicExplanation(meta, ev),
        });
      } finally {
        setGuideBusy(null);
      }
    },
    [guideBusy],
  );

  const initialConfigured = useRef('');
  useEffect(() => {
    const trimmed = initialTopic.trim();
    if (trimmed && initialConfigured.current !== trimmed) {
      initialConfigured.current = trimmed;
      setTopicInput(trimmed);
      void runConfigureFromTopic(trimmed);
    }
  }, [initialTopic, runConfigureFromTopic]);

  const runExplainState = useCallback(async () => {
    if (guideBusy) return;
    setGuideBusy('explain');
    try {
      const res = await fetch('/simulations', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          action: 'explain',
          moduleId,
          params: activeParams,
          cursor,
          ...(tutorQuestion.trim() ? { question: tutorQuestion.trim() } : {}),
        }),
      });
      if (res.ok) {
        const data = (await res.json()) as { ok?: boolean; guide?: SimulationGuidePayload };
        if (data.ok && data.guide) {
          setGuide(data.guide);
          return;
        }
      }
      setGuide({
        source: 'deterministic',
        moduleId,
        params: activeParams,
        ...buildDeterministicExplanation(moduleMeta, evaluation, tutorQuestion),
      });
    } catch {
      setGuide({
        source: 'deterministic',
        moduleId,
        params: activeParams,
        ...buildDeterministicExplanation(moduleMeta, evaluation, tutorQuestion),
      });
    } finally {
      setGuideBusy(null);
    }
  }, [guideBusy, moduleId, activeParams, cursor, tutorQuestion, moduleMeta, evaluation]);

  const handleDomainKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const idx = SIMULATION_DOMAINS.findIndex(d => d.id === domain);
    if (idx < 0) return;
    let nextIdx = -1;
    if (event.key === 'ArrowRight') nextIdx = (idx + 1) % SIMULATION_DOMAINS.length;
    else if (event.key === 'ArrowLeft') nextIdx = (idx - 1 + SIMULATION_DOMAINS.length) % SIMULATION_DOMAINS.length;
    else if (event.key === 'Home') nextIdx = 0;
    else if (event.key === 'End') nextIdx = SIMULATION_DOMAINS.length - 1;
    if (nextIdx >= 0) {
      event.preventDefault();
      selectDomain(SIMULATION_DOMAINS[nextIdx].id);
      domainRefs.current[nextIdx]?.focus();
    }
  };

  const handleStageKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.key === ' ') {
      event.preventDefault();
      setPlaying(p => !p);
    } else if (event.key === 'ArrowRight') {
      event.preventDefault();
      stepSimulation(1);
    } else if (event.key === 'ArrowLeft') {
      event.preventDefault();
      stepSimulation(-1);
    } else if (event.key.toLowerCase() === 'r') {
      event.preventDefault();
      resetModule();
    } else if (moduleId === 'math-plotter' && (event.key === '+' || event.key === '=')) {
      event.preventDefault();
      patchParam('span', Math.max(2, Number(activeParams.span ?? 12) - 2));
    } else if (moduleId === 'math-plotter' && event.key === '-') {
      event.preventDefault();
      patchParam('span', Math.min(32, Number(activeParams.span ?? 12) + 2));
    }
  };

  const handleTopicSubmit = (event: FormEvent) => {
    event.preventDefault();
    void runConfigureFromTopic(topicInput);
  };

  const renderStage = () => {
    const p = evaluation.payload;
    switch (domain) {
      case 'physics':
        return (
          <PhysicsStage
            payload={p as PendulumPayload | CircuitPayload | OpticsPayload | WavesPayload | ProjectilePayload}
          />
        );
      case 'chemistry':
        return (
          <ChemistryStage
            payload={p as VseprPayload | OrbitalPayload | KineticsPayload | TitrationPayload}
          />
        );
      case 'mathematics':
        return (
          <MathematicsStage
            payload={p as MathPlotterPayload | MathVectorsPayload | MathGeometryPayload}
            onPatchParam={patchParam}
          />
        );
      case 'biology':
        return (
          <BiologyStage
            payload={p as BioCellPayload | BioAnatomyPayload | BioGeneticsPayload | BioProcessesPayload}
            onPatchParam={patchParam}
          />
        );
      case 'geography':
        return (
          <GeographyStage
            payload={p as GeoClimatePayload | GeoElevationPayload | GeoTectonicsPayload}
          />
        );
      case 'cs':
        return (
          <CsStage
            payload={p as CsSortingPayload | CsTreesPayload | CsDijkstraPayload | CsStructuresPayload}
          />
        );
      case 'astronomy':
      case 'economics':
        return (
          <AstronomyEconomicsStage
            payload={p as AstroOrbitsPayload | EconMarketPayload}
          />
        );
    }
  };

  const readoutToneColor = (tone?: string) => {
    if (tone === 'accent') return domainMeta.accent;
    if (tone === 'good') return '#8ad6a3';
    if (tone === 'warn') return '#ecc48f';
    if (tone === 'bad') return '#efb2b7';
    return '#f2f4f8';
  };

  const clockLabel =
    moduleMeta.playback.kind === 'continuous'
      ? `t = ${fmtNum(evaluation.timeSec, 2)} s / ${moduleMeta.playback.durationSec} s`
      : moduleMeta.playback.kind === 'discrete'
        ? `Step ${evaluation.stepIndex + 1} / ${evaluation.totalSteps}`
        : sweepSliderSpec
          ? `${sweepSliderSpec.key} = ${activeParams[sweepSliderSpec.key]}${sweepSliderSpec.unit ? ' ' + sweepSliderSpec.unit : ''}`
          : 'Interactive Exact Solver';

  return (
    <div
      className={S.scroll}
      style={{ '--sim-accent': domainMeta.accent } as CSSProperties}
    >
      <div className={S.shell} data-simulations-studio="">
        <header className={S.topBar}>
          <div>
            <button type="button" className={S.backBtn} onClick={onBack}>
              <Icon name="left" size={15} />
              <span>Studio</span>
            </button>
            <p className={S.eyebrow}>Virtual Lab &amp; Graph Studio · Deterministic Solvers</p>
            <h1 className={S.title}>Simulations Lab</h1>
            <p className={S.subtitle}>
              Interactive numerical &amp; analytical visualizations across 8 disciplines. All outputs are computed by exact mathematical solvers.
            </p>
          </div>

          <form className={S.topicForm} onSubmit={handleTopicSubmit} aria-label="Configure simulation from topic">
            <label className={S.topicInputWrap}>
              <Icon name="search" size={16} />
              <input
                type="text"
                value={topicInput}
                onChange={e => setTopicInput(e.target.value)}
                placeholder="Configure from topic (e.g. diamond critical angle, AVL tree, carbon tax)…"
                aria-label="Study topic to configure simulation"
              />
            </label>
            <button
              type="submit"
              className={S.primaryBtn}
              disabled={!topicInput.trim() || guideBusy !== null}
            >
              {guideBusy === 'configure' ? 'Configuring…' : 'Configure'}
            </button>
          </form>
        </header>

        <div
          className={S.domainRail}
          role="tablist"
          aria-label="Simulation subject domains"
          onKeyDown={handleDomainKeyDown}
        >
          {SIMULATION_DOMAINS.map((d, idx) => {
            const selected = d.id === domain;
            const count = getModulesByDomain(d.id).length;
            return (
              <button
                key={d.id}
                ref={el => { domainRefs.current[idx] = el; }}
                type="button"
                role="tab"
                id={`sim-domain-${d.id}`}
                aria-selected={selected}
                aria-controls="sim-workbench-panel"
                tabIndex={selected ? 0 : -1}
                className={S.domainTab}
                style={{ '--tab-accent': d.accent } as CSSProperties}
                onClick={() => selectDomain(d.id)}
              >
                <span style={{ display: 'flex', alignItems: 'center', gap: 7, width: '100%' }}>
                  <span className={S.domainDot} aria-hidden="true" />
                  <strong style={{ fontSize: 12.5, fontWeight: 650 }}>{d.shortLabel}</strong>
                </span>
                <small style={{ fontSize: 11, color: '#787e91', fontFamily: 'var(--mono)' }}>
                  {count} {count === 1 ? 'lab' : 'labs'}
                </small>
              </button>
            );
          })}
        </div>

        <div className={S.moduleStrip}>
          <div className={S.pillRow} role="tablist" aria-label={`${domainMeta.label} simulation modules`}>
            {domainModules.map(mod => (
              <button
                key={mod.id}
                type="button"
                role="tab"
                aria-selected={mod.id === moduleId}
                className={S.moduleTab}
                onClick={() => selectModule(mod.id)}
              >
                {mod.title}
              </button>
            ))}
          </div>

          {moduleMeta.presets.length > 0 && (
            <div className={S.pillRow} role="group" aria-label="Scientific presets">
              {moduleMeta.presets.map(preset => (
                <button
                  key={preset.id}
                  type="button"
                  className={S.presetChip}
                  title={preset.description}
                  onClick={() => applyPreset(preset.params, preset.label)}
                >
                  {preset.label}
                </button>
              ))}
            </div>
          )}
        </div>

        <div id="sim-workbench-panel" role="tabpanel" aria-labelledby={`sim-domain-${domain}`} className={S.workbench}>
          <section className={S.card} aria-label={moduleMeta.title}>
            <div className={S.sectionHead}>
              <div>
                <h2 style={{ margin: 0, fontSize: 17, fontWeight: 680, color: '#f3f5fa', letterSpacing: '-0.02em' }}>
                  {moduleMeta.title}
                </h2>
                <p style={{ margin: '3px 0 0', fontSize: 12.5, color: '#8f95a6' }}>{moduleMeta.subtitle}</p>
              </div>
              {moduleId === 'math-plotter' && (
                <div className={S.pillRow} role="group" aria-label="Graph viewport pan and zoom">
                  <button
                    type="button"
                    className={S.ghostBtn}
                    aria-label="Zoom in"
                    onClick={() => patchParam('span', Math.max(2, Number(activeParams.span ?? 12) - 2))}
                  >
                    Zoom +
                  </button>
                  <button
                    type="button"
                    className={S.ghostBtn}
                    aria-label="Zoom out"
                    onClick={() => patchParam('span', Math.min(32, Number(activeParams.span ?? 12) + 2))}
                  >
                    Zoom −
                  </button>
                  <button
                    type="button"
                    className={S.ghostBtn}
                    aria-label="Pan left"
                    onClick={() => patchParam('xCenter', Number(activeParams.xCenter ?? 0) - 1.5)}
                  >
                    ←
                  </button>
                  <button
                    type="button"
                    className={S.ghostBtn}
                    aria-label="Pan right"
                    onClick={() => patchParam('xCenter', Number(activeParams.xCenter ?? 0) + 1.5)}
                  >
                    →
                  </button>
                </div>
              )}
            </div>

            <div
              className={S.stageFrame}
              tabIndex={0}
              onKeyDown={handleStageKeyDown}
              aria-label={`${moduleMeta.title} interactive canvas. Press Space to play or pause, Left or Right arrows to step, R to reset.`}
            >
              {renderStage()}
            </div>

            <div className={S.transportBar} role="toolbar" aria-label="Simulation playback controls">
              <div className={S.pillRow}>
                <button
                  type="button"
                  className={S.primaryBtn}
                  style={{ minHeight: 34 }}
                  onClick={() => setPlaying(p => !p)}
                  aria-label={playing ? 'Pause simulation' : 'Play simulation'}
                >
                  <Icon name={playing ? 'pause' : 'play'} size={15} />
                  <span>{playing ? 'Pause' : 'Play'}</span>
                </button>
                <button
                  type="button"
                  className={S.ghostBtn}
                  onClick={() => stepSimulation(-1)}
                  aria-label="Step backward"
                >
                  Step −
                </button>
                <button
                  type="button"
                  className={S.ghostBtn}
                  onClick={() => stepSimulation(1)}
                  aria-label="Step forward"
                >
                  Step +
                </button>
                <button
                  type="button"
                  className={S.ghostBtn}
                  onClick={resetModule}
                  aria-label="Reset simulation parameters and clock"
                >
                  Reset
                </button>
              </div>

              {moduleMeta.playback.kind !== 'interactive' && evaluation.totalSteps > 1 && (
                <input
                  type="range"
                  className={S.rangeInput}
                  style={{ maxWidth: 180 }}
                  aria-label="Simulation timeline scrubber"
                  min={0}
                  max={
                    moduleMeta.playback.kind === 'continuous'
                      ? moduleMeta.playback.durationSec
                      : Math.max(0, evaluation.totalSteps - 1)
                  }
                  step={moduleMeta.playback.kind === 'continuous' ? 0.05 : 1}
                  value={
                    moduleMeta.playback.kind === 'continuous'
                      ? Math.min(moduleMeta.playback.durationSec, evaluation.timeSec)
                      : evaluation.stepIndex
                  }
                  onChange={e => {
                    setPlaying(false);
                    setCursor(Number(e.target.value));
                  }}
                />
              )}

              <div className={S.pillRow}>
                {([0.5, 1, 2] as const).map(mult => (
                  <button
                    key={mult}
                    type="button"
                    className={S.ghostBtn}
                    aria-pressed={speed === mult}
                    aria-label={`Playback speed ${mult}x`}
                    onClick={() => setSpeed(mult)}
                  >
                    {mult}×
                  </button>
                ))}
                <span className={S.clockBadge}>{clockLabel}</span>
              </div>
            </div>

            {evaluation.warnings.map((warn, idx) => (
              <div key={idx} className={S.warningBanner} role="status">
                {warn}
              </div>
            ))}

            <div className={S.readoutGrid} role="region" aria-label="Live computed numeric readouts">
              {evaluation.readouts.map(r => (
                <div key={r.id} className={S.readoutTile}>
                  <span className={S.readoutLabel}>{r.label}</span>
                  <strong className={S.readoutVal} style={{ color: readoutToneColor(r.tone) }}>
                    {r.value}
                    {r.unit ? <span style={{ fontSize: 12, fontWeight: 500, color: '#9aa1b4', marginLeft: 4 }}>{r.unit}</span> : null}
                  </strong>
                  {r.detail && <span className={S.readoutDetail} title={r.detail}>{r.detail}</span>}
                </div>
              ))}
            </div>
          </section>

          <aside style={{ display: 'flex', flexDirection: 'column', gap: 14, minWidth: 0 }}>
            <section className={S.card} aria-label="Simulation parameters">
              <div className={S.sectionHead}>
                <h3 className={S.sectionTitle}>Parameters &amp; Inputs</h3>
                <button type="button" className={S.ghostBtn} onClick={resetModule}>
                  Defaults
                </button>
              </div>

              <div className={S.controlList}>
                {moduleMeta.params.map(spec => {
                  const controlId = `sim-param-${moduleId}-${spec.key}`;
                  const rawVal = activeParams[spec.key] ?? spec.defaultValue;

                  if (spec.kind === 'slider') {
                    const numVal = Number(rawVal);
                    const formatted = Number.isInteger(spec.step) ? String(Math.round(numVal)) : fmtNum(numVal, spec.step < 0.05 ? 2 : 2);
                    const valText = `${formatted}${spec.unit ? ' ' + spec.unit : ''}`;
                    return (
                      <div key={spec.key} className={S.controlGroup}>
                        <div className={S.controlHeader}>
                          <label htmlFor={controlId}>{spec.label}</label>
                          <span className={S.controlVal}>{valText}</span>
                        </div>
                        <input
                          id={controlId}
                          type="range"
                          className={S.rangeInput}
                          min={spec.min}
                          max={spec.max}
                          step={spec.step}
                          value={numVal}
                          aria-valuetext={valText}
                          onChange={e => patchParam(spec.key, Number(e.target.value))}
                        />
                      </div>
                    );
                  }

                  if (spec.kind === 'select') {
                    return (
                      <div key={spec.key} className={S.controlGroup}>
                        <div className={S.controlHeader}>
                          <label htmlFor={controlId}>{spec.label}</label>
                        </div>
                        <select
                          id={controlId}
                          className={S.selectInput}
                          value={String(rawVal)}
                          onChange={e => patchParam(spec.key, e.target.value)}
                        >
                          {spec.options.map(opt => (
                            <option key={opt.value} value={opt.value}>
                              {opt.label}
                            </option>
                          ))}
                        </select>
                      </div>
                    );
                  }

                  if (spec.kind === 'expression') {
                    return (
                      <div key={spec.key} className={S.controlGroup}>
                        <div className={S.controlHeader}>
                          <label htmlFor={controlId}>{spec.label}</label>
                        </div>
                        <input
                          id={controlId}
                          type="text"
                          className={S.exprInput}
                          value={String(rawVal)}
                          placeholder={spec.placeholder}
                          spellCheck={false}
                          autoComplete="off"
                          onChange={e => patchParam(spec.key, e.target.value)}
                        />
                      </div>
                    );
                  }

                  return (
                    <label key={spec.key} htmlFor={controlId} className={S.controlHeader} style={{ cursor: 'pointer' }}>
                      <span>{spec.label}</span>
                      <input
                        id={controlId}
                        type="checkbox"
                        checked={Boolean(rawVal)}
                        onChange={e => patchParam(spec.key, e.target.checked)}
                      />
                    </label>
                  );
                })}
              </div>
            </section>

            <section className={S.card} aria-label="Governing equations and guided tutor">
              <div className={S.sectionHead}>
                <h3 className={S.sectionTitle}>Governing Laws &amp; AI Lab Guide</h3>
                <button
                  type="button"
                  className={S.primaryBtn}
                  style={{ minHeight: 33, padding: '0 12px' }}
                  disabled={guideBusy !== null}
                  onClick={() => void runExplainState()}
                >
                  {guideBusy === 'explain' ? 'Analyzing…' : 'Explain current state'}
                </button>
              </div>

              <div className={S.eqBox}>
                {moduleMeta.equations.map((eq, i) => (
                  <div key={i}>{eq}</div>
                ))}
              </div>

              <div style={{ display: 'flex', gap: 7 }}>
                <input
                  type="text"
                  className={S.exprInput}
                  style={{ fontFamily: 'var(--font)' }}
                  value={tutorQuestion}
                  onChange={e => setTutorQuestion(e.target.value)}
                  placeholder="Optional question about this state…"
                  aria-label="Ask a question about the current simulation state"
                  onKeyDown={e => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      void runExplainState();
                    }
                  }}
                />
              </div>

              <div aria-live="polite">
                {guide ? (
                  <div className={S.guideBox}>
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
                      <strong style={{ color: '#f2f5fc', fontSize: 13 }}>{guide.headline}</strong>
                      <span
                        style={{
                          fontFamily: 'var(--mono)',
                          fontSize: 10,
                          padding: '2px 7px',
                          borderRadius: 99,
                          border: '1px solid #25304a',
                          color: guide.source === 'ai' ? domainMeta.accent : '#9aa2b6',
                          whiteSpace: 'nowrap',
                        }}
                      >
                        {guide.source === 'ai' ? 'AI + Exact Solver' : 'Offline Deterministic'}
                      </span>
                    </div>
                    <p style={{ margin: 0, whiteSpace: 'pre-line' }}>{guide.explanation}</p>
                    {guide.tryNext.length > 0 && (
                      <div>
                        <strong style={{ display: 'block', fontSize: 11.5, color: '#aeb5c7', marginBottom: 4 }}>
                          Experiments to try next:
                        </strong>
                        <ul style={{ margin: 0, paddingLeft: 18, color: '#9ea6ba', fontSize: 12 }}>
                          {guide.tryNext.map((item, idx) => (
                            <li key={idx} style={{ marginBottom: 3 }}>{item}</li>
                          ))}
                        </ul>
                      </div>
                    )}
                  </div>
                ) : (
                  <p style={{ margin: 0, fontSize: 12, color: '#7f8597', lineHeight: 1.5 }}>
                    Click <strong style={{ color: '#cfd5e4' }}>Explain current state</strong> for a step-by-step walkthrough grounded strictly in the live solver readouts (works online with your AI model or offline deterministically).
                  </p>
                )}
              </div>
            </section>
          </aside>
        </div>
      </div>
    </div>
  );
}
