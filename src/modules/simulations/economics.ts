import { clampNum, fmtNum } from './math-ast.ts';
import type {
  SimulationEvaluation,
  SimulationModuleMeta,
  SimulationParams,
  SimulationReadout,
} from './types.ts';

export type EconMarketPayload = {
  kind: 'econ-market';
  demandIntercept: number;
  demandSlope: number;
  supplyIntercept: number;
  supplySlope: number;
  taxPerUnit: number;
  policy: 'none' | 'ceiling' | 'floor';
  regulatedPrice: number;
  qFree: number;
  pFree: number;
  qTraded: number;
  buyerPrice: number;
  sellerNetPrice: number;
  consumerSurplus: number;
  producerSurplus: number;
  taxRevenue: number;
  deadweightLoss: number;
  imbalanceQty: number;
  imbalanceKind: 'Equilibrium' | 'Shortage' | 'Surplus';
  elasticityDemand: number;
  elasticitySupply: number;
  buyerTaxSharePct: number;
  maxQ: number;
  maxP: number;
};

export const ECONOMICS_MODULES: SimulationModuleMeta[] = [
  {
    id: 'econ-market',
    domain: 'economics',
    title: 'Supply-Demand Equilibrium, Welfare & Elasticity',
    subtitle: 'Excise tax incidence, binding price floors/ceilings, CS/PS/DWL welfare & price elasticity',
    equations: [
      'P_d(Q) = a − b·Q,   P_s(Q) = c + d·Q + τ',
      'ε_d = |(dQ/dP)·(P/Q)|,   Welfare: Total = CS + PS + Tax − (Free − Realized = DWL)',
    ],
    playback: { kind: 'interactive' },
    keywords: ['economics', 'supply', 'demand', 'equilibrium', 'tax', 'deadweight loss', 'surplus', 'elasticity', 'price ceiling', 'price floor'],
    params: [
      { kind: 'slider', key: 'demandIntercept', label: 'Demand choke price a', unit: '$', min: 40, max: 160, step: 2, defaultValue: 110 },
      { kind: 'slider', key: 'demandSlope', label: 'Demand slope b', min: 0.3, max: 2.5, step: 0.05, defaultValue: 1.0 },
      { kind: 'slider', key: 'supplyIntercept', label: 'Supply min cost c', unit: '$', min: 0, max: 70, step: 2, defaultValue: 20 },
      { kind: 'slider', key: 'supplySlope', label: 'Supply slope d', min: 0.3, max: 2.5, step: 0.05, defaultValue: 0.8 },
      { kind: 'slider', key: 'taxPerUnit', label: 'Per-unit excise tax τ', unit: '$', min: 0, max: 50, step: 1, defaultValue: 18 },
      {
        kind: 'select',
        key: 'policy',
        label: 'Price control policy',
        defaultValue: 'none',
        options: [
          { value: 'none', label: 'No price control (Market clears with tax τ)' },
          { value: 'ceiling', label: 'Price Ceiling P_max (Rent / Cap control)' },
          { value: 'floor', label: 'Price Floor P_min (Minimum price support)' },
        ],
      },
      { kind: 'slider', key: 'regulatedPrice', label: 'Regulated price P_reg', unit: '$', min: 15, max: 130, step: 1, defaultValue: 45 },
    ],
    presets: [
      { id: 'free-market', label: 'Competitive Pareto Optimum', description: 'τ = $0, no price controls → maximum total surplus, DWL = $0', params: { demandIntercept: 110, demandSlope: 1.0, supplyIntercept: 20, supplySlope: 0.8, taxPerUnit: 0, policy: 'none', regulatedPrice: 50 } },
      { id: 'excise-tax', label: 'Excise Tax & Incidence Wedge', description: 'τ = $18 splits tax burden according to relative slopes b/(b+d) & creates DWL triangle', params: { demandIntercept: 110, demandSlope: 1.0, supplyIntercept: 20, supplySlope: 0.8, taxPerUnit: 18, policy: 'none', regulatedPrice: 50 } },
      { id: 'binding-ceiling', label: 'Binding Price Ceiling Shortage', description: 'P_max = $42 < P* rations supply and creates excess demand shortage + DWL', params: { demandIntercept: 110, demandSlope: 1.0, supplyIntercept: 20, supplySlope: 0.8, taxPerUnit: 0, policy: 'ceiling', regulatedPrice: 42 } },
      { id: 'binding-floor', label: 'Binding Price Floor Surplus', description: 'P_min = $82 > P* restricts quantity demanded and creates excess supply', params: { demandIntercept: 110, demandSlope: 1.0, supplyIntercept: 20, supplySlope: 0.8, taxPerUnit: 0, policy: 'floor', regulatedPrice: 82 } },
    ],
  },
];

export function evaluateEconMarket(params: SimulationParams, timeSec: number): SimulationEvaluation<EconMarketPayload> {
  const a = clampNum(params.demandIntercept, 40, 160, 110);
  const b = clampNum(params.demandSlope, 0.3, 2.5, 1.0);
  const c = Math.min(a - 8, clampNum(params.supplyIntercept, 0, 70, 20));
  const d = clampNum(params.supplySlope, 0.3, 2.5, 0.8);
  const tax = clampNum(params.taxPerUnit, 0, 50, 18);
  const rawPol = String(params.policy ?? 'none');
  const policy: EconMarketPayload['policy'] =
    rawPol === 'ceiling' || rawPol === 'floor' ? rawPol : 'none';
  const pReg = clampNum(params.regulatedPrice, 15, 130, 45);

  const qFree = Math.max(0, (a - c) / (b + d));
  const pFree = a - b * qFree;
  const maxSurplusFree = 0.5 * (a - c) * qFree;

  const qTax = Math.max(0, (a - c - tax) / (b + d));
  const pBuyerTax = a - b * qTax;

  let qTraded = qTax;
  let buyerPrice = pBuyerTax;
  let sellerNetPrice = Math.max(c, pBuyerTax - tax);
  let imbalanceQty = 0;
  let imbalanceKind: EconMarketPayload['imbalanceKind'] = 'Equilibrium';

  if (policy === 'ceiling' && pReg < pBuyerTax) {
    const qd = Math.max(0, (a - pReg) / b);
    const qs = Math.max(0, (pReg - tax - c) / d);
    qTraded = Math.min(qd, qs);
    buyerPrice = pReg;
    sellerNetPrice = Math.max(0, pReg - tax);
    imbalanceQty = Math.max(0, qd - qs);
    imbalanceKind = imbalanceQty > 0.05 ? 'Shortage' : 'Equilibrium';
  } else if (policy === 'floor' && pReg > pBuyerTax) {
    const qd = Math.max(0, (a - pReg) / b);
    const qs = Math.max(0, (pReg - tax - c) / d);
    qTraded = Math.min(qd, qs);
    buyerPrice = pReg;
    sellerNetPrice = Math.max(0, pReg - tax);
    imbalanceQty = Math.max(0, qs - qd);
    imbalanceKind = imbalanceQty > 0.05 ? 'Surplus' : 'Equilibrium';
  }

  const pdAtQ = a - b * qTraded;
  const psAtQ = c + d * qTraded;
  const consumerSurplus = Math.max(0, 0.5 * (a - pdAtQ) * qTraded + (pdAtQ - buyerPrice) * qTraded);
  const producerSurplus = Math.max(0, 0.5 * (psAtQ - c) * qTraded + (sellerNetPrice - psAtQ) * qTraded);
  const taxRevenue = Math.max(0, qTraded * (buyerPrice - sellerNetPrice) * (tax > 0 ? Math.min(1, tax / Math.max(1e-6, buyerPrice - sellerNetPrice || tax)) : 0));
  const effectiveTaxRev = policy === 'none' ? qTraded * tax : qTraded * Math.max(0, Math.min(tax, buyerPrice - psAtQ));
  const deadweightLoss = Math.max(0, maxSurplusFree - (consumerSurplus + producerSurplus + effectiveTaxRev));

  const elasticityDemand = qTraded > 1e-4 ? (1 / b) * (buyerPrice / qTraded) : Infinity;
  const elasticitySupply = qTraded > 1e-4 ? (1 / d) * (sellerNetPrice / qTraded) : Infinity;
  const buyerTaxSharePct = (b / (b + d)) * 100;

  const maxQ = Math.ceil(Math.max(a / b, qFree * 1.45, 40) / 10) * 10;
  const maxP = Math.ceil(Math.max(a * 1.1, pReg * 1.15, 120) / 10) * 10;

  const elasLabel = !Number.isFinite(elasticityDemand)
    ? 'Choke'
    : elasticityDemand > 1.03
      ? 'Elastic (>1)'
      : elasticityDemand < 0.97
        ? 'Inelastic (<1)'
        : 'Unit elastic';

  const readouts: SimulationReadout[] = [
    { id: 'mkt', label: 'Traded (Q, P_buyer)', value: `(${fmtNum(qTraded, 1)}, $${fmtNum(buyerPrice, 2)})`, tone: 'accent', detail: `Free: (${fmtNum(qFree, 1)}, $${fmtNum(pFree, 2)})` },
    { id: 'csps', label: 'CS / PS Welfare', value: `$${fmtNum(consumerSurplus, 0)} / $${fmtNum(producerSurplus, 0)}`, detail: effectiveTaxRev > 0 ? `Tax rev = $${fmtNum(effectiveTaxRev, 0)}` : 'Zero tax revenue' },
    { id: 'dwl', label: 'Deadweight Loss', value: `$${fmtNum(deadweightLoss, 1)}`, tone: deadweightLoss > 1 ? 'warn' : 'good', detail: imbalanceKind === 'Equilibrium' ? `Buyer tax share ${fmtNum(buyerTaxSharePct, 0)}%` : `${imbalanceKind}: ${fmtNum(imbalanceQty, 1)} units` },
    { id: 'elas', label: 'Demand elasticity |ε_d|', value: fmtNum(elasticityDemand, 2), detail: `${elasLabel} · ε_s = ${fmtNum(elasticitySupply, 2)}` },
  ];

  return {
    moduleId: 'econ-market',
    domain: 'economics',
    params,
    timeSec,
    stepIndex: 0,
    totalSteps: 1,
    readouts,
    summary: `Market trades Q = ${fmtNum(qTraded, 1)} at buyer price $${fmtNum(buyerPrice, 2)} (seller net $${fmtNum(sellerNetPrice, 2)}): CS = $${fmtNum(consumerSurplus, 0)}, PS = $${fmtNum(producerSurplus, 0)}, DWL = $${fmtNum(deadweightLoss, 1)}, |ε_d| = ${fmtNum(elasticityDemand, 2)}.`,
    warnings: policy !== 'none' && imbalanceKind === 'Equilibrium'
      ? [`Regulated ${policy} ($${pReg}) is currently non-binding relative to market clearing price $${fmtNum(pBuyerTax, 2)}.`]
      : [],
    payload: {
      kind: 'econ-market',
      demandIntercept: a,
      demandSlope: b,
      supplyIntercept: c,
      supplySlope: d,
      taxPerUnit: tax,
      policy,
      regulatedPrice: pReg,
      qFree,
      pFree,
      qTraded,
      buyerPrice,
      sellerNetPrice,
      consumerSurplus,
      producerSurplus,
      taxRevenue: effectiveTaxRev,
      deadweightLoss,
      imbalanceQty,
      imbalanceKind,
      elasticityDemand,
      elasticitySupply,
      buyerTaxSharePct,
      maxQ,
      maxP,
    },
  };
}
