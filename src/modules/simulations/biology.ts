import { clampNum, fmtNum } from './math-ast.ts';
import type {
  SimulationEvaluation,
  SimulationModuleMeta,
  SimulationParams,
  SimulationReadout,
} from './types.ts';

export type CellOrganelleInfo = {
  id: string;
  name: string;
  role: string;
  present: boolean;
  x: number;
  y: number;
  rx: number;
  ry: number;
  color: string;
};

export type BioCellPayload = {
  kind: 'bio-cell';
  cellType: 'animal' | 'plant' | 'prokaryote';
  selectedOrganelle: string;
  extraOsmM: number;
  tonicity: 'Hypotonic' | 'Isotonic' | 'Hypertonic';
  osmoticDeltaBar: number;
  cellVolumeFactor: number;
  atpRateMmolMin: number;
  organelles: CellOrganelleInfo[];
};

export type AnatomyNode = {
  id: string;
  label: string;
  detail: string;
  x: number;
  y: number;
  metric: string;
};

export type BioAnatomyPayload = {
  kind: 'bio-anatomy';
  system: 'cardiovascular' | 'respiratory' | 'neural';
  selectedNode: string;
  cardiacOutputLMin: number;
  mapMmHg: number;
  alveolarVentLMin: number;
  reflexLatencyMs: number;
  pulsePhase: number;
  nodes: AnatomyNode[];
};

export type BioGeneticsPayload = {
  kind: 'bio-genetics';
  parent1: 'AA' | 'Aa' | 'aa';
  parent2: 'AA' | 'Aa' | 'aa';
  punnett: { rowAllele: string; colAllele: string; genotype: 'AA' | 'Aa' | 'aa'; dominant: boolean }[];
  mendelianRatio: { AA: number; Aa: number; aa: number; dominantPct: number };
  generations: { gen: number; p: number; q: number; freqAA: number; freqAa: number; freqaa: number }[];
};

export type BioProcessesPayload = {
  kind: 'bio-processes';
  process: 'enzyme-kinetics' | 'action-potential' | 'logistic-growth';
  curve: { x: number; yPrimary: number; ySecondary: number; yTertiary?: number }[];
  xLabel: string;
  yLabel: string;
  primaryLegend: string;
  secondaryLegend: string;
  tertiaryLegend?: string;
  markerX: number;
  markerY: number;
};

export const BIOLOGY_MODULES: SimulationModuleMeta[] = [
  {
    id: 'bio-cell',
    domain: 'biology',
    title: 'Cell Organelle & Osmotic Tonicity Explorer',
    subtitle: 'Animal, plant & prokaryotic ultrastructure with van ’t Hoff osmotic flux & ATP bioenergetics',
    equations: [
      'ΔΠ = (C_in − C_out) · R · T   (van ’t Hoff osmotic pressure)',
      'C₆H₁₂O₆ + 6 O₂ → 6 CO₂ + 6 H₂O + ~30–32 ATP',
    ],
    playback: { kind: 'interactive' },
    keywords: ['cell', 'organelle', 'mitochondria', 'chloroplast', 'nucleus', 'osmosis', 'tonicity', 'plant', 'prokaryote'],
    params: [
      {
        kind: 'select',
        key: 'cellType',
        label: 'Cell lineage',
        defaultValue: 'animal',
        options: [
          { value: 'animal', label: 'Eukaryotic Animal Cell' },
          { value: 'plant', label: 'Eukaryotic Plant Cell (Cell Wall + Chloroplasts)' },
          { value: 'prokaryote', label: 'Prokaryotic Bacterium (Nucleoid + 70S Ribosomes)' },
        ],
      },
      {
        kind: 'select',
        key: 'selectedOrganelle',
        label: 'Inspected structure',
        defaultValue: 'mitochondria',
        options: [
          { value: 'nucleus', label: 'Nucleus / Nucleoid (Genome & Transcription)' },
          { value: 'mitochondria', label: 'Mitochondria (Oxidative Phosphorylation)' },
          { value: 'chloroplast', label: 'Chloroplast (Photosystems & Calvin Cycle)' },
          { value: 'er', label: 'Endoplasmic Reticulum (Protein & Lipid Synthesis)' },
          { value: 'golgi', label: 'Golgi Apparatus (Sorting & Vesicle Trafficking)' },
          { value: 'vacuole', label: 'Central Vacuole / Lysosome (Turgor & Autophagy)' },
          { value: 'membrane', label: 'Plasma Membrane (Phospholipid Bilayer)' },
        ],
      },
      { kind: 'slider', key: 'extraOsmM', label: 'Extracellular osmolarity', unit: 'mOsm/L', min: 120, max: 520, step: 10, defaultValue: 300 },
      { kind: 'slider', key: 'oxygenPct', label: 'O₂ availability', unit: '%', min: 0, max: 100, step: 5, defaultValue: 85 },
    ],
    presets: [
      { id: 'animal-iso', label: 'Animal Cell (Isotonic 300 mOsm)', description: 'Zero net water flux across plasma membrane', params: { cellType: 'animal', selectedOrganelle: 'mitochondria', extraOsmM: 300, oxygenPct: 90 } },
      { id: 'plant-turgid', label: 'Turgid Plant Cell (Hypotonic)', description: 'Cell wall resists osmotic influx, generating positive turgor pressure', params: { cellType: 'plant', selectedOrganelle: 'chloroplast', extraOsmM: 160, oxygenPct: 85 } },
      { id: 'plasmolysis', label: 'Hypertonic Crenation / Plasmolysis', description: '480 mOsm bath draws cytosolic water outward', params: { cellType: 'animal', selectedOrganelle: 'membrane', extraOsmM: 480, oxygenPct: 75 } },
      { id: 'prokaryote', label: 'Prokaryotic Bacterium', description: 'Unbounded nucleoid DNA, peptidoglycan wall & 70S ribosomes', params: { cellType: 'prokaryote', selectedOrganelle: 'nucleus', extraOsmM: 300, oxygenPct: 60 } },
    ],
  },
  {
    id: 'bio-anatomy',
    domain: 'biology',
    title: 'Anatomical Systems & Physiology Lab',
    subtitle: 'Interactive cardiovascular hemodynamics, respiratory ventilation & neural reflex arc diagrams',
    equations: [
      'CO = HR × SV,   MAP ≈ CVP + CO × SVR',
      'V̇_A = f_R × (V_T − V_dead)',
    ],
    playback: { kind: 'continuous', durationSec: 6, dtSec: 0.04, loop: true },
    keywords: ['anatomy', 'physiology', 'heart', 'cardiovascular', 'lungs', 'respiratory', 'nervous', 'reflex'],
    params: [
      {
        kind: 'select',
        key: 'system',
        label: 'Anatomical system',
        defaultValue: 'cardiovascular',
        options: [
          { value: 'cardiovascular', label: 'Cardiovascular Double-Loop Circulation' },
          { value: 'respiratory', label: 'Pulmonary Alveolar Gas Exchange' },
          { value: 'neural', label: 'Spinal Monosynaptic Reflex Arc' },
        ],
      },
      { kind: 'slider', key: 'heartRate', label: 'Heart rate (HR)', unit: 'bpm', min: 45, max: 185, step: 1, defaultValue: 72 },
      { kind: 'slider', key: 'strokeVolMl', label: 'Stroke volume (SV)', unit: 'mL', min: 40, max: 135, step: 1, defaultValue: 70 },
      { kind: 'slider', key: 'svr', label: 'Vascular resistance (SVR)', unit: 'mmHg·min/L', min: 8, max: 28, step: 0.5, defaultValue: 17.5 },
      { kind: 'slider', key: 'respRate', label: 'Breathing rate f_R', unit: '/min', min: 8, max: 36, step: 1, defaultValue: 14 },
      { kind: 'slider', key: 'tidalVolMl', label: 'Tidal volume V_T', unit: 'mL', min: 250, max: 1200, step: 25, defaultValue: 500 },
    ],
    presets: [
      { id: 'resting', label: 'Resting Homeostasis', description: '72 bpm × 70 mL → CO = 5.04 L/min, MAP ≈ 93 mmHg', params: { system: 'cardiovascular', heartRate: 72, strokeVolMl: 70, svr: 17.5, respRate: 14, tidalVolMl: 500 } },
      { id: 'exercise', label: 'Aerobic Exercise', description: 'Sympathetic surge + vasodilation triples cardiac output', params: { system: 'cardiovascular', heartRate: 156, strokeVolMl: 112, svr: 9.5, respRate: 28, tidalVolMl: 950 } },
      { id: 'pulmonary', label: 'Alveolar Ventilation', description: 'Dead-space subtraction V_dead = 150 mL across bronchial tree', params: { system: 'respiratory', heartRate: 78, strokeVolMl: 75, svr: 16.5, respRate: 16, tidalVolMl: 550 } },
      { id: 'reflex', label: 'Myelinated Reflex Arc', description: 'Afferent Ia sensory → dorsal horn synapse → α-motor neuron', params: { system: 'neural', heartRate: 72, strokeVolMl: 70, svr: 17.5, respRate: 14, tidalVolMl: 500 } },
    ],
  },
  {
    id: 'bio-genetics',
    domain: 'biology',
    title: 'Mendelian Cross & Hardy-Weinberg Evolution',
    subtitle: 'Punnett probability matrix plus multi-generation allele selection & mutation dynamics',
    equations: [
      'p + q = 1,   p² (AA) + 2pq (Aa) + q² (aa) = 1',
      'p′ = (p²·w_AA + pq·w_Aa) / w̄ · (1 − μ)',
    ],
    playback: { kind: 'interactive' },
    keywords: ['genetics', 'mendel', 'punnett', 'hardy-weinberg', 'allele', 'genotype', 'phenotype', 'selection', 'evolution'],
    params: [
      {
        kind: 'select',
        key: 'parent1',
        label: 'Parent 1 genotype',
        defaultValue: 'Aa',
        options: [{ value: 'AA', label: 'AA (Homozygous Dom.)' }, { value: 'Aa', label: 'Aa (Heterozygous)' }, { value: 'aa', label: 'aa (Homozygous Rec.)' }],
      },
      {
        kind: 'select',
        key: 'parent2',
        label: 'Parent 2 genotype',
        defaultValue: 'Aa',
        options: [{ value: 'AA', label: 'AA (Homozygous Dom.)' }, { value: 'Aa', label: 'Aa (Heterozygous)' }, { value: 'aa', label: 'aa (Homozygous Rec.)' }],
      },
      { kind: 'slider', key: 'p0', label: 'Initial allele freq. p₀ (A)', min: 0.05, max: 0.95, step: 0.01, defaultValue: 0.5 },
      { kind: 'slider', key: 'wAA', label: 'Fitness w_AA', min: 0.2, max: 1.2, step: 0.05, defaultValue: 1.0 },
      { kind: 'slider', key: 'wAa', label: 'Fitness w_Aa', min: 0.2, max: 1.2, step: 0.05, defaultValue: 1.0 },
      { kind: 'slider', key: 'waa', label: 'Fitness w_aa', min: 0.0, max: 1.2, step: 0.05, defaultValue: 1.0 },
      { kind: 'slider', key: 'generations', label: 'Generations G', min: 10, max: 80, step: 5, defaultValue: 40 },
    ],
    presets: [
      { id: 'hw-eq', label: 'Hardy-Weinberg Equilibrium', description: 'Neutral fitnesses (1 : 1 : 1) keep p = 0.60 invariant forever', params: { parent1: 'Aa', parent2: 'Aa', p0: 0.6, wAA: 1.0, wAa: 1.0, waa: 1.0, generations: 40 } },
      { id: 'recessive-lethal', label: 'Selection Against Recessive', description: 'w_aa = 0.20 purges q slowly as rare alleles hide in Aa carriers', params: { parent1: 'Aa', parent2: 'Aa', p0: 0.35, wAA: 1.0, wAa: 1.0, waa: 0.2, generations: 50 } },
      { id: 'heterozygote-adv', label: 'Heterozygote Advantage', description: 'Overdominance (w_Aa = 1.2 > w_AA, w_aa) stabilizes polymorphism', params: { parent1: 'Aa', parent2: 'aa', p0: 0.15, wAA: 0.85, wAa: 1.2, waa: 0.55, generations: 50 } },
    ],
  },
  {
    id: 'bio-processes',
    domain: 'biology',
    title: 'Biological Processes (Enzymes, Neurons & Ecology)',
    subtitle: 'Michaelis-Menten inhibition kinetics, Hodgkin-Huxley action potential & logistic growth',
    equations: [
      'v = V_max·[S] / (α·K_m + α′·[S])',
      'dN/dt = r·N·(1 − N/K) − H',
    ],
    playback: { kind: 'interactive' },
    keywords: ['enzyme', 'michaelis-menten', 'km', 'vmax', 'inhibition', 'action potential', 'neuron', 'logistic', 'carrying capacity'],
    params: [
      {
        kind: 'select',
        key: 'process',
        label: 'Biological process model',
        defaultValue: 'enzyme-kinetics',
        options: [
          { value: 'enzyme-kinetics', label: 'Michaelis-Menten Enzyme Kinetics & Inhibition' },
          { value: 'action-potential', label: 'Neuronal Action Potential & Ion Conductances' },
          { value: 'logistic-growth', label: 'Logistic Population Growth & Sustainable Yield' },
        ],
      },
      {
        kind: 'select',
        key: 'inhibition',
        label: 'Enzyme inhibitor mode',
        defaultValue: 'competitive',
        options: [
          { value: 'none', label: 'No inhibitor' },
          { value: 'competitive', label: 'Competitive (raises apparent K_m)' },
          { value: 'uncompetitive', label: 'Uncompetitive (lowers V_max & K_m)' },
          { value: 'noncompetitive', label: 'Noncompetitive (lowers apparent V_max)' },
        ],
      },
      { kind: 'slider', key: 'vmax', label: 'V_max / Intrinsic rate r', min: 10, max: 120, step: 2, defaultValue: 80 },
      { kind: 'slider', key: 'km', label: 'K_m / Stimulus I_stim', min: 2, max: 50, step: 1, defaultValue: 12 },
      { kind: 'slider', key: 'inhibitorFactor', label: '[I]/K_i or Harvest %', min: 0, max: 4.0, step: 0.1, defaultValue: 1.5 },
    ],
    presets: [
      { id: 'mm-comp', label: 'Competitive Enzyme Inhibition', description: 'Apparent K_m increases by (1 + [I]/K_i) while V_max is unchanged', params: { process: 'enzyme-kinetics', inhibition: 'competitive', vmax: 80, km: 10, inhibitorFactor: 1.8 } },
      { id: 'mm-noncomp', label: 'Noncompetitive Allosteric', description: 'Allosteric binding reduces apparent V_max without shifting K_m', params: { process: 'enzyme-kinetics', inhibition: 'noncompetitive', vmax: 80, km: 12, inhibitorFactor: 1.2 } },
      { id: 'neuron-spike', label: 'Suprathreshold Action Potential', description: 'Fast Na⁺ depolarization spike followed by delayed K⁺ repolarization', params: { process: 'action-potential', inhibition: 'none', vmax: 80, km: 22, inhibitorFactor: 1.0 } },
      { id: 'logistic', label: 'Logistic Carrying Capacity', description: 'Sigmoidal growth saturating at K with inflection at K/2', params: { process: 'logistic-growth', inhibition: 'none', vmax: 45, km: 15, inhibitorFactor: 0.4 } },
    ],
  },
];

export function evaluateBioCell(params: SimulationParams, timeSec: number): SimulationEvaluation<BioCellPayload> {
  const rawType = String(params.cellType ?? 'animal');
  const cellType: BioCellPayload['cellType'] =
    rawType === 'plant' || rawType === 'prokaryote' ? rawType : 'animal';
  const selectedOrganelle = String(params.selectedOrganelle ?? 'mitochondria');
  const extraOsm = clampNum(params.extraOsmM, 120, 520, 300);
  const o2 = clampNum(params.oxygenPct, 0, 100, 85);

  const intraOsm = 300;
  const deltaC = (intraOsm - extraOsm) / 1000;
  const osmoticDeltaBar = deltaC * 0.08314 * 310;
  const tonicity: BioCellPayload['tonicity'] =
    Math.abs(extraOsm - intraOsm) <= 15 ? 'Isotonic' : extraOsm < intraOsm ? 'Hypotonic' : 'Hypertonic';

  const rawVol = intraOsm / extraOsm;
  const cellVolumeFactor = cellType === 'animal'
    ? Math.max(0.65, Math.min(1.45, rawVol))
    : Math.max(0.78, Math.min(1.12, rawVol));

  const aerobicYield = (o2 / 100) * 30 + (1 - o2 / 100) * 2;
  const atpRateMmolMin = cellType === 'prokaryote' ? aerobicYield * 0.72 : aerobicYield;

  const organelles: CellOrganelleInfo[] = [
    {
      id: 'membrane',
      name: cellType === 'animal' ? 'Plasma Membrane' : 'Plasma Membrane & Cell Wall',
      role: cellType === 'animal'
        ? 'Selective phospholipid bilayer maintaining 300 mOsm ionic gradients via Na⁺/K⁺-ATPase.'
        : 'Rigid cell wall resists osmotic swelling and converts hypotonic influx into turgor pressure.',
      present: true,
      x: 0, y: 0, rx: 185, ry: 132, color: '#7dd3c8',
    },
    {
      id: 'nucleus',
      name: cellType === 'prokaryote' ? 'Nucleoid (Circular Chromosome)' : 'Nucleus & Nucleolus',
      role: cellType === 'prokaryote'
        ? 'Membrane-free supercoiled circular DNA allowing coupled transcription-translation.'
        : 'Double-membrane nuclear envelope housing chromatin, transcription & rRNA assembly.',
      present: true,
      x: cellType === 'plant' ? -48 : -20, y: -12, rx: 46, ry: 38, color: '#c5b3ef',
    },
    {
      id: 'mitochondria',
      name: 'Mitochondria',
      role: `Cristae proton-motive force drives ATP synthase (${fmtNum(atpRateMmolMin, 1)} ATP/glucose at ${o2}% O₂).`,
      present: cellType !== 'prokaryote',
      x: 78, y: -42, rx: 32, ry: 18, color: '#e3ad87',
    },
    {
      id: 'chloroplast',
      name: 'Chloroplast',
      role: 'Thylakoid photosystems I/II split H₂O to power stromal Rubisco carbon fixation.',
      present: cellType === 'plant',
      x: 72, y: 48, rx: 36, ry: 20, color: '#8ad6a3',
    },
    {
      id: 'er',
      name: 'Endoplasmic Reticulum',
      role: 'Rough ER co-translationally folds secretory proteins; Smooth ER synthesizes lipids & stores Ca²⁺.',
      present: cellType !== 'prokaryote',
      x: -24, y: 46, rx: 52, ry: 20, color: '#7ca0ff',
    },
    {
      id: 'golgi',
      name: 'Golgi Apparatus',
      role: 'Cis-to-trans cisternae glycosylate, sort & bud coated vesicles toward target membranes.',
      present: cellType !== 'prokaryote',
      x: -95, y: 26, rx: 28, ry: 22, color: '#e3c58b',
    },
    {
      id: 'vacuole',
      name: cellType === 'plant' ? 'Central Tonoplast Vacuole' : 'Lysosome / Peroxisome',
      role: cellType === 'plant'
        ? 'Stores water & solutes to maintain hydrostatic turgor pressure against cellulose microfibrils.'
        : 'Acidified (pH ~4.8) hydrolytic organelle executing autophagy and macromolecule recycling.',
      present: cellType !== 'prokaryote',
      x: cellType === 'plant' ? 42 : -105, y: cellType === 'plant' ? -4 : -48, rx: cellType === 'plant' ? 54 : 18, ry: cellType === 'plant' ? 42 : 18, color: '#8bc9df',
    },
  ];

  const active = organelles.find(o => o.id === selectedOrganelle && o.present) ?? organelles[1];

  const readouts: SimulationReadout[] = [
    { id: 'tonicity', label: 'Bath tonicity', value: tonicity, tone: tonicity === 'Isotonic' ? 'good' : 'warn', detail: `${extraOsm} vs 300 mOsm` },
    { id: 'osm', label: 'Osmotic ΔΠ', value: fmtNum(osmoticDeltaBar, 2), unit: 'bar', detail: osmoticDeltaBar > 0.2 ? 'Net H₂O influx' : osmoticDeltaBar < -0.2 ? 'Net H₂O efflux' : 'Equilibrium' },
    { id: 'vol', label: 'Relative volume', value: fmtNum(cellVolumeFactor * 100, 0), unit: '%', tone: 'accent' },
    { id: 'atp', label: 'ATP yield', value: fmtNum(atpRateMmolMin, 1), unit: 'ATP/glc', detail: o2 < 20 ? 'Anaerobic shift' : 'Oxidative phosph.' },
  ];

  return {
    moduleId: 'bio-cell',
    domain: 'biology',
    params,
    timeSec,
    stepIndex: 0,
    totalSteps: 1,
    readouts,
    summary: `${cellType} cell in ${tonicity.toLowerCase()} medium (${extraOsm} mOsm/L) experiences ΔΠ = ${fmtNum(osmoticDeltaBar, 2)} bar (relative volume ${fmtNum(cellVolumeFactor * 100, 0)}%). Inspected: ${active.name}.`,
    warnings: cellType === 'animal' && extraOsm < 180 ? ['Severe hypotonicity risks osmotic cytolysis in wall-less animal cells.'] : [],
    payload: {
      kind: 'bio-cell',
      cellType,
      selectedOrganelle: active.id,
      extraOsmM: extraOsm,
      tonicity,
      osmoticDeltaBar,
      cellVolumeFactor,
      atpRateMmolMin,
      organelles,
    },
  };
}

export function evaluateBioAnatomy(params: SimulationParams, timeSec: number): SimulationEvaluation<BioAnatomyPayload> {
  const rawSys = String(params.system ?? 'cardiovascular');
  const system: BioAnatomyPayload['system'] =
    rawSys === 'respiratory' || rawSys === 'neural' ? rawSys : 'cardiovascular';
  const hr = clampNum(params.heartRate, 45, 185, 72);
  const sv = clampNum(params.strokeVolMl, 40, 135, 70);
  const svr = clampNum(params.svr, 8, 28, 17.5);
  const rr = clampNum(params.respRate, 8, 36, 14);
  const vt = clampNum(params.tidalVolMl, 250, 1200, 500);

  const co = (hr * sv) / 1000;
  const map = 4 + co * svr;
  const deadSpaceMl = 150;
  const alvVent = (rr * Math.max(0, vt - deadSpaceMl)) / 1000;
  const reflexLatencyMs = 18.5;

  const nodes: AnatomyNode[] = system === 'cardiovascular'
    ? [
        { id: 'ra-rv', label: 'Right Heart (RA → RV)', detail: 'Receives systemic venous return (SvO₂ ~75%) and pumps to pulmonary artery at ~25/10 mmHg.', x: 250, y: 215, metric: `HR ${hr} bpm` },
        { id: 'lungs', label: 'Pulmonary Capillary Bed', detail: 'Oxygenates hemoglobin to SaO₂ ~98% and unloads CO₂ across 0.5 μm alveolar-capillary barrier.', x: 380, y: 95, metric: `Flow ${fmtNum(co, 2)} L/min` },
        { id: 'la-lv', label: 'Left Heart (LA → LV)', detail: 'Thick muscular left ventricle ejects stroke volume into high-pressure systemic aorta.', x: 510, y: 215, metric: `SV ${sv} mL` },
        { id: 'systemic', label: 'Systemic Arterioles & Tissues', detail: 'Arteriolar smooth muscle sets SVR and distributes O₂ according to metabolic demand.', x: 380, y: 345, metric: `MAP ${fmtNum(map, 0)} mmHg` },
      ]
    : system === 'respiratory'
      ? [
          { id: 'trachea', label: 'Conducting Airways', detail: 'Warms, humidifies & filters inspired air (anatomical dead space ≈ 150 mL).', x: 380, y: 95, metric: `V_D 150 mL` },
          { id: 'bronchi', label: 'Bronchial Bifurcation', detail: '23 generations of branching dramatically expand total cross-sectional area.', x: 380, y: 185, metric: `f_R ${rr}/min` },
          { id: 'alveoli-l', label: 'Alveolar Sacs (Type I/II)', detail: 'Surfactant lowers surface tension (Laplace law) preventing alveolar collapse at end-expiration.', x: 255, y: 285, metric: `V̇_A ${fmtNum(alvVent, 2)} L/min` },
          { id: 'capillary', label: 'Pulmonary Venule Output', detail: 'Fick diffusion equilibrates PAO₂ ≈ 100 mmHg and PACO₂ ≈ 40 mmHg within 0.25 s.', x: 505, y: 285, metric: `V_T ${vt} mL` },
        ]
      : [
          { id: 'receptor', label: 'Muscle Spindle Receptor', detail: 'Mechanosensitive channels transduce stretch into graded generator potential.', x: 145, y: 220, metric: '0.0 ms' },
          { id: 'afferent', label: 'Ia Myelinated Afferent', detail: 'Saltatory conduction (~80 m/s) enters spinal cord via dorsal root ganglion.', x: 310, y: 145, metric: '7.5 ms' },
          { id: 'synapse', label: 'Spinal Gray Matter Synapse', detail: 'Glutamatergic monosynaptic excitation + glycinergic reciprocal inhibition of antagonist.', x: 465, y: 220, metric: '9.0 ms' },
          { id: 'efferent', label: 'α-Motor Neuron & NMJ', detail: 'Acetylcholine release at motor end-plate triggers Ca²⁺-mediated sarcomere contraction.', x: 310, y: 315, metric: `${reflexLatencyMs} ms` },
        ];

  const readouts: SimulationReadout[] = [
    { id: 'co', label: 'Cardiac Output CO', value: fmtNum(co, 2), unit: 'L/min', tone: 'accent', detail: `${hr} bpm × ${sv} mL` },
    { id: 'map', label: 'Mean Arterial MAP', value: fmtNum(map, 0), unit: 'mmHg', tone: map > 110 || map < 65 ? 'warn' : 'good' },
    { id: 'va', label: 'Alveolar Vent. V̇_A', value: fmtNum(alvVent, 2), unit: 'L/min', detail: `Minute V̇_E = ${fmtNum((rr * vt) / 1000, 2)} L/min` },
    { id: 'vq', label: 'V̇_A / Q̇ ratio', value: fmtNum(alvVent / Math.max(0.1, co), 2), detail: 'Ideal physiological ≈ 0.8–1.0' },
  ];

  return {
    moduleId: 'bio-anatomy',
    domain: 'biology',
    params,
    timeSec,
    stepIndex: 0,
    totalSteps: 1,
    readouts,
    summary: `${system} state: CO = ${fmtNum(co, 2)} L/min, MAP = ${fmtNum(map, 0)} mmHg, alveolar ventilation V̇_A = ${fmtNum(alvVent, 2)} L/min (V̇/Q̇ = ${fmtNum(alvVent / Math.max(0.1, co), 2)}).`,
    warnings: [],
    payload: {
      kind: 'bio-anatomy',
      system,
      selectedNode: nodes[0].id,
      cardiacOutputLMin: co,
      mapMmHg: map,
      alveolarVentLMin: alvVent,
      reflexLatencyMs,
      pulsePhase: (timeSec * (hr / 60)) % 1,
      nodes,
    },
  };
}

export function evaluateBioGenetics(params: SimulationParams, timeSec: number): SimulationEvaluation<BioGeneticsPayload> {
  const normGeno = (raw: unknown): 'AA' | 'Aa' | 'aa' => (raw === 'AA' || raw === 'aa' ? raw : 'Aa');
  const p1 = normGeno(params.parent1);
  const p2 = normGeno(params.parent2);

  const alleles1 = [p1[0], p1[1]];
  const alleles2 = [p2[0], p2[1]];
  const punnett: BioGeneticsPayload['punnett'] = [];
  const counts = { AA: 0, Aa: 0, aa: 0 };

  for (const r of alleles1) {
    for (const c of alleles2) {
      const pair = r === 'A' && c === 'A' ? 'AA' : r === 'a' && c === 'a' ? 'aa' : 'Aa';
      counts[pair]++;
      punnett.push({ rowAllele: r, colAllele: c, genotype: pair, dominant: pair !== 'aa' });
    }
  }

  const p0 = clampNum(params.p0, 0.05, 0.95, 0.5);
  const wAA = clampNum(params.wAA, 0.2, 1.2, 1.0);
  const wAa = clampNum(params.wAa, 0.2, 1.2, 1.0);
  const waa = clampNum(params.waa, 0.0, 1.2, 1.0);
  const G = Math.round(clampNum(params.generations, 10, 80, 40));

  const generations: BioGeneticsPayload['generations'] = [];
  let p = p0;
  for (let gen = 0; gen <= G; gen++) {
    const q = 1 - p;
    generations.push({
      gen,
      p,
      q,
      freqAA: p * p,
      freqAa: 2 * p * q,
      freqaa: q * q,
    });
    const wBar = p * p * wAA + 2 * p * q * wAa + q * q * waa;
    if (wBar > 1e-9) {
      p = Math.max(0, Math.min(1, (p * p * wAA + p * q * wAa) / wBar));
    }
  }

  const final = generations[generations.length - 1];
  const dominantPct = ((counts.AA + counts.Aa) / 4) * 100;

  const readouts: SimulationReadout[] = [
    { id: 'pheno', label: `Cross ${p1} × ${p2}`, value: `${fmtNum(dominantPct, 0)}% Dom`, tone: 'accent', detail: `${counts.AA} AA : ${counts.Aa} Aa : ${counts.aa} aa` },
    { id: 'pfinal', label: `Allele p @ Gen ${G}`, value: fmtNum(final.p, 3), detail: `Δp = ${fmtNum(final.p - p0, 3)}` },
    { id: 'het', label: 'Heterozygosity 2pq', value: fmtNum(final.freqAa * 100, 1), unit: '%' },
    { id: 'q2', label: 'Recessive q² (aa)', value: fmtNum(final.freqaa * 100, 1), unit: '%' },
  ];

  return {
    moduleId: 'bio-genetics',
    domain: 'biology',
    params,
    timeSec,
    stepIndex: 0,
    totalSteps: 1,
    readouts,
    summary: `Mendelian ${p1} × ${p2} yields ${fmtNum(dominantPct, 0)}% dominant offspring (${counts.AA}:${counts.Aa}:${counts.aa}); population allele frequency shifts from p₀ = ${fmtNum(p0, 2)} to p_${G} = ${fmtNum(final.p, 3)}.`,
    warnings: [],
    payload: {
      kind: 'bio-genetics',
      parent1: p1,
      parent2: p2,
      punnett,
      mendelianRatio: { ...counts, dominantPct },
      generations,
    },
  };
}

export function evaluateBioProcesses(params: SimulationParams, timeSec: number): SimulationEvaluation<BioProcessesPayload> {
  const rawProc = String(params.process ?? 'enzyme-kinetics');
  const process: BioProcessesPayload['process'] =
    rawProc === 'action-potential' || rawProc === 'logistic-growth' ? rawProc : 'enzyme-kinetics';
  const inhibition = String(params.inhibition ?? 'competitive');
  const p1 = clampNum(params.vmax, 10, 120, 80);
  const p2 = clampNum(params.km, 2, 50, 12);
  const factor = clampNum(params.inhibitorFactor, 0, 4.0, 1.5);

  if (process === 'enzyme-kinetics') {
    const Vmax = p1;
    const Km = p2;
    const alpha = inhibition === 'competitive' || inhibition === 'noncompetitive' ? 1 + factor : 1;
    const alphaPrime = inhibition === 'uncompetitive' || inhibition === 'noncompetitive' ? 1 + factor : 1;
    const appVmax = Vmax / alphaPrime;
    const appKm = (Km * alpha) / alphaPrime;

    const sMax = Math.max(60, Km * 5);
    const curve: BioProcessesPayload['curve'] = [];
    for (let i = 0; i <= 100; i++) {
      const s = (i / 100) * sMax;
      const v0 = (Vmax * s) / (Km + s);
      const vInh = (Vmax * s) / (alpha * Km + alphaPrime * s);
      curve.push({ x: s, yPrimary: vInh, ySecondary: v0 });
    }

    const readouts: SimulationReadout[] = [
      { id: 'appV', label: 'Apparent V_max', value: fmtNum(appVmax, 1), unit: 'μM/s', tone: 'accent', detail: `Uninhibited = ${Vmax}` },
      { id: 'appK', label: 'Apparent K_m', value: fmtNum(appKm, 2), unit: 'mM', detail: `Uninhibited = ${Km}` },
      { id: 'eff', label: 'Catalytic V_max/K_m', value: fmtNum(appVmax / appKm, 2), unit: 's⁻¹' },
      { id: 'mode', label: 'Inhibition mode', value: inhibition },
    ];

    return {
      moduleId: 'bio-processes',
      domain: 'biology',
      params,
      timeSec,
      stepIndex: 0,
      totalSteps: 1,
      readouts,
      summary: `Michaelis-Menten (${inhibition}) gives apparent V_max = ${fmtNum(appVmax, 1)} μM/s and apparent K_m = ${fmtNum(appKm, 2)} mM.`,
      warnings: [],
      payload: {
        kind: 'bio-processes',
        process,
        curve,
        xLabel: 'Substrate [S] (mM)',
        yLabel: 'Reaction velocity v (μM/s)',
        primaryLegend: `Active (${inhibition})`,
        secondaryLegend: 'Uninhibited reference',
        markerX: appKm,
        markerY: appVmax * 0.5,
      },
    };
  }

  if (process === 'action-potential') {
    const stim = p2;
    const thresholdReached = stim >= 15;
    const curve: BioProcessesPayload['curve'] = [];
    let peakMv = -70;
    for (let i = 0; i <= 120; i++) {
      const tMs = (i / 120) * 6.0;
      let vm = -70;
      let gNa = 0;
      let gK = 0;
      if (tMs >= 0.8) {
        const dt = tMs - 0.8;
        if (!thresholdReached) {
          vm = -70 + stim * 0.9 * dt * Math.exp(-dt * 1.8);
        } else {
          gNa = 36 * Math.pow(dt / 0.45, 3) * Math.exp(-dt / 0.32);
          gK = 18 * Math.pow(Math.max(0, dt - 0.35) / 0.9, 3) * Math.exp(-Math.max(0, dt - 0.35) / 0.75);
          const depol = 112 * Math.exp(-Math.pow((dt - 0.65) / 0.38, 2));
          const hyper = -14 * Math.exp(-Math.pow((dt - 1.95) / 0.85, 2));
          vm = -70 + depol + hyper;
        }
      }
      if (vm > peakMv) peakMv = vm;
      curve.push({ x: tMs, yPrimary: vm, ySecondary: -70 + gNa * 2.2, yTertiary: -70 + gK * 2.2 });
    }

    const readouts: SimulationReadout[] = [
      { id: 'spike', label: 'Response state', value: thresholdReached ? 'All-or-None Spike' : 'Subthreshold EPSP', tone: thresholdReached ? 'good' : 'warn' },
      { id: 'peak', label: 'Peak V_m', value: fmtNum(peakMv, 1), unit: 'mV', detail: 'Resting = −70 mV' },
      { id: 'thresh', label: 'Threshold', value: '−55.0', unit: 'mV', detail: `Stimulus = ${stim} μA/cm²` },
      { id: 'ena', label: 'Nernst E_Na / E_K', value: '+61 / −88', unit: 'mV' },
    ];

    return {
      moduleId: 'bio-processes',
      domain: 'biology',
      params,
      timeSec,
      stepIndex: 0,
      totalSteps: 1,
      readouts,
      summary: thresholdReached
        ? `Suprathreshold stimulus (${stim} μA/cm²) triggers all-or-none depolarization peaking at ${fmtNum(peakMv, 1)} mV followed by K⁺ refractory hyperpolarization.`
        : `Subthreshold stimulus (${stim} < 15 μA/cm²) produces a graded passive depolarization peaking at ${fmtNum(peakMv, 1)} mV without firing.`,
      warnings: [],
      payload: {
        kind: 'bio-processes',
        process,
        curve,
        xLabel: 'Time (ms)',
        yLabel: 'Membrane Potential V_m (mV)',
        primaryLegend: 'Membrane V_m (mV)',
        secondaryLegend: 'g_Na conductance (scaled)',
        tertiaryLegend: 'g_K conductance (scaled)',
        markerX: 1.45,
        markerY: peakMv,
      },
    };
  }

  const r = p1 / 100;
  const K = p2 * 25;
  const msy = 0.25 * r * K;
  const harvest = (factor / 4) * msy * 1.35;
  const curve: BioProcessesPayload['curve'] = [];
  let nLog = Math.max(10, K * 0.06);
  let nHarv = nLog;
  const dt = 0.25;
  for (let step = 0; step <= 100; step++) {
    const t = step * dt;
    curve.push({ x: t, yPrimary: nHarv, ySecondary: nLog, yTertiary: K });
    nLog = Math.max(0, nLog + dt * r * nLog * (1 - nLog / K));
    nHarv = Math.max(0, nHarv + dt * (r * nHarv * (1 - nHarv / K) - harvest));
  }

  const finalN = curve[curve.length - 1].yPrimary;
  const collapsed = finalN < 1;

  const readouts: SimulationReadout[] = [
    { id: 'K', label: 'Carrying capacity K', value: fmtNum(K, 0), unit: 'indiv.', tone: 'accent' },
    { id: 'msy', label: 'Max Sust. Yield (rK/4)', value: fmtNum(msy, 1), unit: '/yr', detail: 'Inflection at N = K/2' },
    { id: 'harv', label: 'Harvest rate H', value: fmtNum(harvest, 1), unit: '/yr', tone: harvest > msy ? 'bad' : 'good' },
    { id: 'nend', label: 'Equilibrium N*', value: fmtNum(finalN, 0), tone: collapsed ? 'bad' : 'default' },
  ];

  return {
    moduleId: 'bio-processes',
    domain: 'biology',
    params,
    timeSec,
    stepIndex: 0,
    totalSteps: 1,
    readouts,
    summary: `Logistic population (r=${fmtNum(r, 2)}, K=${fmtNum(K, 0)}, MSY=${fmtNum(msy, 1)}) under harvest H=${fmtNum(harvest, 1)} reaches N = ${fmtNum(finalN, 0)}.`,
    warnings: harvest > msy ? ['Harvest exceeds Maximum Sustainable Yield (rK/4), driving population collapse.'] : [],
    payload: {
      kind: 'bio-processes',
      process,
      curve,
      xLabel: 'Time (generations / years)',
      yLabel: 'Population size N(t)',
      primaryLegend: 'Harvested population N(t)',
      secondaryLegend: 'Unfished logistic baseline',
      tertiaryLegend: 'Carrying capacity K',
      markerX: 12.5,
      markerY: K * 0.5,
    },
  };
}
