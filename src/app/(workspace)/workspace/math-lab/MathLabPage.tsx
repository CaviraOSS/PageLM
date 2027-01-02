'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Badge, Btn, Card, ErrorNote, Field, StudioShell, apiFetch, formatDate, jsonBody, useSearchParam,
} from './studio-kit';
import { AiButton } from '@/components/pagelm/ai-button';
import { GenStatus } from '../_studio/gen-status';

type MathStep = { title: string; detail: string };
type MathRun = {
  id: string;
  operation: string;
  topic: string;
  created: number;
  input: Record<string, unknown>;
  result: {
    operation: string;
    summary: string;
    result: Record<string, unknown>;
    steps: MathStep[];
    intuition?: string | null;
    intuitionNote?: string | null;
  };
};

const OPERATIONS = [
  { id: 'simplify', label: 'Simplify' },
  { id: 'differentiate', label: 'Differentiate' },
  { id: 'evaluate', label: 'Evaluate' },
  { id: 'solve', label: 'Solve equation' },
  { id: 'taylor', label: 'Taylor series' },
  { id: 'linear_system', label: 'Linear system' },
  { id: 'matrix', label: 'Matrix' },
  { id: 'convert', label: 'Units' },
] as const;

type OperationId = (typeof OPERATIONS)[number]['id'];

const MATRIX_OPS = [
  ['determinant', 'Determinant'],
  ['inverse', 'Inverse'],
  ['multiply', 'Multiply A × B'],
  ['add', 'Add A + B'],
  ['subtract', 'Subtract A - B'],
  ['transpose', 'Transpose A'],
  ['rref', 'RREF'],
  ['rank', 'Rank'],
] as const;

const EXAMPLES: Record<OperationId, { label: string; apply: () => Record<string, string> }[]> = {
  simplify: [
    { label: '(x + 1)^2 - x^2', apply: () => ({ expression: '(x + 1)^2 - x^2' }) },
    { label: '2x + 3x - 4 + x^2', apply: () => ({ expression: '2x + 3x - 4 + x^2' }) },
  ],
  differentiate: [
    { label: 'x^3 sin(x)', apply: () => ({ expression: 'x^3 * sin(x)', variable: 'x' }) },
    { label: 'ln(x^2 + 1)', apply: () => ({ expression: 'ln(x^2 + 1)', variable: 'x' }) },
  ],
  evaluate: [
    { label: 'x^2 + 2x at x=3', apply: () => ({ expression: 'x^2 + 2*x', valuesText: 'x=3' }) },
    { label: 'sqrt(a^2 + b^2)', apply: () => ({ expression: 'sqrt(a^2 + b^2)', valuesText: 'a=3, b=4' }) },
  ],
  solve: [
    { label: 'x^2 - 5x + 6 = 0', apply: () => ({ equation: 'x^2 - 5*x + 6 = 0', variable: 'x' }) },
    { label: '2sin(x) = 1', apply: () => ({ equation: '2*sin(x) = 1', variable: 'x' }) },
  ],
  taylor: [
    { label: 'exp(x) at 0, order 4', apply: () => ({ expression: 'exp(x)', variable: 'x', center: '0', order: '4' }) },
    { label: 'sin(x) at π/2, order 3', apply: () => ({ expression: 'sin(x)', variable: 'x', center: '1.5707963', order: '3' }) },
  ],
  linear_system: [
    { label: '2x + 3y = 5; x - y = 1', apply: () => ({ equationsText: '2x + 3y = 5\nx - y = 1', variables: 'x, y' }) },
    { label: '3-variable system', apply: () => ({ equationsText: 'x + y + z = 6\n2x - y + z = 3\nx + 2y - z = 2', variables: 'x, y, z' }) },
  ],
  matrix: [
    { label: 'det [[1,2],[3,4]]', apply: () => ({ matrixOp: 'determinant', matrixA: '1 2\n3 4', matrixB: '1 0\n0 1' }) },
    { label: 'inverse [[4,7],[2,6]]', apply: () => ({ matrixOp: 'inverse', matrixA: '4 7\n2 6', matrixB: '1 0\n0 1' }) },
  ],
  convert: [
    { label: '12 km → mi', apply: () => ({ convertValue: '12', convertFrom: 'km', convertTo: 'mi' }) },
    { label: '100 °F → °C', apply: () => ({ convertValue: '100', convertFrom: 'F', convertTo: 'C' }) },
  ],
};

const parse_matrix = (text: string): number[][] => {
  const rows = text.trim().split(/\r?\n/).map(line => line.trim()).filter(Boolean);
  if (!rows.length) throw new Error('matrix is empty');
  return rows.map((line, index) => {
    const entries = line.split(/[\s,;]+/).filter(Boolean).map(Number);
    if (!entries.length || entries.some(entry => !Number.isFinite(entry))) throw new Error(`row ${index + 1} contains a non-numeric value`);
    return entries;
  });
};

const parse_values = (text: string): Record<string, number> => {
  const out: Record<string, number> = {};
  const parts = text.split(/[,;\n]+/).map(part => part.trim()).filter(Boolean);
  for (const part of parts) {
    const match = /^([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.+)$/.exec(part);
    if (!match) throw new Error(`could not parse "${part}" — use name=value`);
    const value = Number(match[2]);
    if (!Number.isFinite(value)) throw new Error(`"${match[2]}" is not a number`);
    out[match[1]] = value;
  }
  return out;
};

const render_value = (value: unknown): string => {
  if (typeof value === 'string') return value;
  return JSON.stringify(value, null, 2);
};

export default function MathLabPage() {
  const q = useSearchParam('q');
  const [operation, setOperation] = useState<OperationId>('simplify');
  const [expression, setExpression] = useState('');
  const [equation, setEquation] = useState('');
  const [variable, setVariable] = useState('');
  const [valuesText, setValuesText] = useState('');
  const [center, setCenter] = useState('0');
  const [order, setOrder] = useState('4');
  const [equationsText, setEquationsText] = useState('');
  const [variables, setVariables] = useState('');
  const [matrixOp, setMatrixOp] = useState<string>('determinant');
  const [matrixA, setMatrixA] = useState('1 2\n3 4');
  const [matrixB, setMatrixB] = useState('1 0\n0 1');
  const [convertValue, setConvertValue] = useState('');
  const [convertFrom, setConvertFrom] = useState('km');
  const [convertTo, setConvertTo] = useState('mi');
  const [topic, setTopic] = useState('');
  const [includeExplanation, setIncludeExplanation] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [run, setRun] = useState<MathRun | null>(null);
  const [runs, setRuns] = useState<MathRun[]>([]);
  const [counts, setCounts] = useState<Record<string, number>>({});
  const [historyBusy, setHistoryBusy] = useState(false);
  const [qApplied, setQApplied] = useState(false);

  const load_overview = useCallback(async () => {
    setHistoryBusy(true);
    try {
      const data = await apiFetch<{ runs: MathRun[]; counts: Record<string, number> }>('/api/v1/studios/math-lab');
      setRuns(data.runs ?? []);
      setCounts(data.counts ?? {});
    } catch {
      // History is non-critical; the calculator still works.
    } finally {
      setHistoryBusy(false);
    }
  }, []);

  useEffect(() => { void load_overview(); }, [load_overview]);

  useEffect(() => {
    if (qApplied || !q) return;
    setExpression(q);
    if (q.includes('=')) setOperation('solve');
    setQApplied(true);
  }, [q, qApplied]);

  const applyExample = (index: number) => {
    const example = EXAMPLES[operation][index];
    if (!example) return;
    const patch = example.apply();
    if (patch.expression !== undefined) setExpression(patch.expression);
    if (patch.equation !== undefined) setEquation(patch.equation);
    if (patch.variable !== undefined) setVariable(patch.variable);
    if (patch.valuesText !== undefined) setValuesText(patch.valuesText);
    if (patch.center !== undefined) setCenter(patch.center);
    if (patch.order !== undefined) setOrder(patch.order);
    if (patch.equationsText !== undefined) setEquationsText(patch.equationsText);
    if (patch.variables !== undefined) setVariables(patch.variables);
    if (patch.matrixOp !== undefined) setMatrixOp(patch.matrixOp);
    if (patch.matrixA !== undefined) setMatrixA(patch.matrixA);
    if (patch.matrixB !== undefined) setMatrixB(patch.matrixB);
    if (patch.convertValue !== undefined) setConvertValue(patch.convertValue);
    if (patch.convertFrom !== undefined) setConvertFrom(patch.convertFrom);
    if (patch.convertTo !== undefined) setConvertTo(patch.convertTo);
    setError('');
  };

  const build_payload = (): Record<string, unknown> => {
    const base: Record<string, unknown> = { operation, includeExplanation, ...(topic.trim() ? { topic: topic.trim() } : {}) };
    if (operation === 'simplify') return { ...base, expression };
    if (operation === 'differentiate') return { ...base, expression, ...(variable.trim() ? { variable: variable.trim() } : {}) };
    if (operation === 'evaluate') return { ...base, expression, values: valuesText.trim() ? parse_values(valuesText) : {} };
    if (operation === 'solve') return { ...base, equation, ...(variable.trim() ? { variable: variable.trim() } : {}) };
    if (operation === 'taylor') {
      const centerValue = Number(center);
      const orderValue = Number(order);
      if (!Number.isFinite(centerValue)) throw new Error('center must be a number');
      if (!Number.isInteger(orderValue) || orderValue < 0 || orderValue > 12) throw new Error('order must be an integer between 0 and 12');
      return { ...base, expression, variable: variable.trim() || 'x', center: centerValue, order: orderValue };
    }
    if (operation === 'linear_system') {
      const equations = equationsText.split(/\r?\n/).map(line => line.trim()).filter(Boolean);
      if (!equations.length) throw new Error('enter at least one equation');
      const vars = variables.split(/[,\s]+/).map(item => item.trim()).filter(Boolean);
      return { ...base, equations, ...(vars.length ? { variables: vars } : {}) };
    }
    if (operation === 'matrix') {
      const payload: Record<string, unknown> = { ...base, matrix_op: matrixOp, a: parse_matrix(matrixA) };
      if (['multiply', 'add', 'subtract'].includes(matrixOp)) payload.b = parse_matrix(matrixB);
      return payload;
    }
    const value = Number(convertValue);
    if (!Number.isFinite(value)) throw new Error('enter a numeric value to convert');
    if (!convertFrom.trim() || !convertTo.trim()) throw new Error('enter both units');
    return { ...base, value, from: convertFrom.trim(), to: convertTo.trim() };
  };

  const run_math = async () => {
    setError('');
    let payload: Record<string, unknown>;
    try { payload = build_payload(); }
    catch (err) { setError(err instanceof Error ? err.message : 'invalid input'); return; }
    setBusy(true);
    try {
      const data = await apiFetch<{ run: MathRun }>('/api/v1/studios/math-lab', jsonBody(payload));
      setRun(data.run);
      void load_overview();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'calculation failed');
    } finally {
      setBusy(false);
    }
  };

  const remove_run = async (id: string) => {
    try {
      await apiFetch(`/api/v1/studios/math-lab?id=${encodeURIComponent(id)}`, { method: 'DELETE' });
      if (run?.id === id) setRun(null);
      void load_overview();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'could not delete run');
    }
  };

  const result_rows = useMemo(() => {
    if (!run) return [];
    const entries = Object.entries(run.result.result).filter(([key]) => !['op', 'formatted', 'input', 'expression', 'simplified'].includes(key));
    return entries;
  }, [run]);

  return (
    <StudioShell
      kicker="New Studio Suite · STEM Labs"
      title="Math Lab"
      subtitle="Deterministic symbolic and numerical mathematics with full step-by-step derivations. Every result is computed locally from a parsed expression — the optional AI explanation only interprets the verified steps."
      accent="blue"
      actions={<Btn onClick={() => void load_overview()} disabled={historyBusy}>{historyBusy ? 'Refreshing…' : 'Refresh history'}</Btn>}
    >
      <div className="ssl-tabs" role="tablist" aria-label="Math operation">
        {OPERATIONS.map(item => (
          <button key={item.id} type="button" role="tab" className="ssl-tab" aria-selected={operation === item.id} onClick={() => { setOperation(item.id); setError(''); }}>
            {item.label}
          </button>
        ))}
      </div>

      <div className="ssl-grid ssl-grid-main">
        <div className="ssl-col">
          <Card
            title={OPERATIONS.find(item => item.id === operation)?.label}
            subtitle="Expressions support + − * / ^, parentheses, functions sin, cos, tan, ln, log10, sqrt, exp, abs, min, max and constants pi and e. Use * explicitly for multiplication when mixing numbers and variables if ambiguous."
          >
            <div className="ssl-col">
              {(operation === 'simplify' || operation === 'differentiate' || operation === 'evaluate' || operation === 'taylor') && (
                <Field label="Expression" hint={operation === 'differentiate' ? 'Derivative is taken with respect to the variable below (defaults to the only variable present).' : undefined}>
                  <input className="ssl-input ssl-mono" value={expression} placeholder="e.g. x^3 - 3*x + 2" disabled={busy} onChange={event => setExpression(event.target.value)} onKeyDown={event => { if (event.key === 'Enter') void run_math(); }} />
                </Field>
              )}
              {(operation === 'differentiate' || operation === 'solve' || operation === 'taylor') && (
                <div className="ssl-row">
                  <Field label="Variable">
                    <input className="ssl-input ssl-mono" value={variable} placeholder={operation === 'taylor' ? 'x' : 'auto-detect'} disabled={busy} onChange={event => setVariable(event.target.value)} />
                  </Field>
                  {operation === 'taylor' && (
                    <>
                      <Field label="Center">
                        <input className="ssl-input ssl-mono" value={center} inputMode="decimal" disabled={busy} onChange={event => setCenter(event.target.value)} />
                      </Field>
                      <Field label="Order">
                        <input className="ssl-input ssl-mono" value={order} inputMode="numeric" disabled={busy} onChange={event => setOrder(event.target.value)} />
                      </Field>
                    </>
                  )}
                </div>
              )}
              {operation === 'evaluate' && (
                <Field label="Variable values" hint="Comma-separated name=value pairs, e.g. x=3, y=-2. Leave empty when the expression has no variables.">
                  <input className="ssl-input ssl-mono" value={valuesText} placeholder="x=3, y=4" disabled={busy} onChange={event => setValuesText(event.target.value)} />
                </Field>
              )}
              {operation === 'solve' && (
                <Field label="Equation" hint='Use a single "=". Polynomial equations (linear, quadratic, higher degree) are solved symbolically/numerically; other equations fall back to verified numeric roots on [-60, 60].'>
                  <input className="ssl-input ssl-mono" value={equation} placeholder="e.g. 2*x + 3 = 11 or x^2 - 5*x + 6 = 0" disabled={busy} onChange={event => setEquation(event.target.value)} onKeyDown={event => { if (event.key === 'Enter') void run_math(); }} />
                </Field>
              )}
              {operation === 'linear_system' && (
                <>
                  <Field label="Equations (one per line)" hint="Linear systems only; cross terms or squared variables are rejected. Up to 8 equations.">
                    <textarea className="ssl-textarea" rows={4} value={equationsText} placeholder={'2x + 3y = 5\nx - y = 1'} disabled={busy} onChange={event => setEquationsText(event.target.value)} />
                  </Field>
                  <Field label="Variables (optional)" hint="Comma-separated; inferred automatically when omitted.">
                    <input className="ssl-input ssl-mono" value={variables} placeholder="x, y" disabled={busy} onChange={event => setVariables(event.target.value)} />
                  </Field>
                </>
              )}
              {operation === 'matrix' && (
                <>
                  <div className="ssl-row">
                    <Field label="Matrix operation">
                      <select className="ssl-select" value={matrixOp} disabled={busy} onChange={event => setMatrixOp(event.target.value)}>
                        {MATRIX_OPS.map(([id, label]) => <option key={id} value={id}>{label}</option>)}
                      </select>
                    </Field>
                  </div>
                  <div className="ssl-grid ssl-grid-2">
                    <Field label="Matrix A (one row per line)">
                      <textarea className="ssl-textarea" rows={4} value={matrixA} disabled={busy} onChange={event => setMatrixA(event.target.value)} />
                    </Field>
                    {['multiply', 'add', 'subtract'].includes(matrixOp) && (
                      <Field label="Matrix B (one row per line)">
                        <textarea className="ssl-textarea" rows={4} value={matrixB} disabled={busy} onChange={event => setMatrixB(event.target.value)} />
                      </Field>
                    )}
                  </div>
                </>
              )}
              {operation === 'convert' && (
                <div className="ssl-row" style={{ alignItems: 'flex-end' }}>
                  <Field label="Value">
                    <input className="ssl-input ssl-mono" value={convertValue} inputMode="decimal" placeholder="12" disabled={busy} onChange={event => setConvertValue(event.target.value)} />
                  </Field>
                  <Field label="From">
                    <input className="ssl-input ssl-mono" value={convertFrom} list="ssl-units" disabled={busy} onChange={event => setConvertFrom(event.target.value)} />
                  </Field>
                  <Field label="To">
                    <input className="ssl-input ssl-mono" value={convertTo} list="ssl-units" disabled={busy} onChange={event => setConvertTo(event.target.value)} />
                  </Field>
                  <datalist id="ssl-units">
                    {['m', 'km', 'cm', 'mm', 'in', 'ft', 'mi', 'kg', 'g', 'lb', 'oz', 's', 'min', 'h', 'day', 'L', 'ml', 'gal', 'm/s', 'km/h', 'mph', 'J', 'kJ', 'cal', 'kcal', 'kWh', 'bytes', 'KB', 'MB', 'GB', 'Pa', 'kPa', 'atm', 'bar', 'psi', 'C', 'F', 'K'].map(unit => <option key={unit} value={unit} />)}
                  </datalist>
                </div>
              )}
              <div className="ssl-row" style={{ justifyContent: 'space-between' }}>
                <div className="ssl-row">
                  <input id="math-ai-explain" type="checkbox" checked={includeExplanation} disabled={busy} onChange={event => setIncludeExplanation(event.target.checked)} />
                  <label htmlFor="math-ai-explain" className="ssl-muted" style={{ cursor: 'pointer' }}>Add optional AI intuition (never changes the calculation)</label>
                </div>
                <AiButton variant="solid" loadingLabel={['Solving steps', 'Computing']} doneLabel="Solved" disabled={busy} onClick={() => run_math()}>Compute</AiButton>
                {busy && <GenStatus label="Computing" />}
              </div>
              {includeExplanation && (
                <Field label="Topic for the intuition explanation (optional)">
                  <input className="ssl-input" value={topic} placeholder="e.g. Calculus · differentiation rules" disabled={busy} onChange={event => setTopic(event.target.value)} />
                </Field>
              )}
              <div className="ssl-row">
                {EXAMPLES[operation].map((example, index) => (
                  <button key={example.label} type="button" className="ssl-chip" disabled={busy} onClick={() => applyExample(index)}>{example.label}</button>
                ))}
              </div>
              <ErrorNote message={error} />
            </div>
          </Card>

          <Card title="Recent calculations" subtitle={`${runs.length} saved run${runs.length === 1 ? '' : 's'}${Object.keys(counts).length ? ' · ' + Object.entries(counts).map(([key, value]) => `${key}: ${value}`).join(', ') : ''}`}>
            {runs.length === 0 ? (
              <p className="ssl-muted">No calculations yet. Run one above to build your Math Lab history.</p>
            ) : (
              <ul className="ssl-list">
                {runs.map(item => (
                  <li key={item.id} className="ssl-list-item" data-active={run?.id === item.id}>
                    <div className="ssl-row" style={{ justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'nowrap' }}>
                      <button type="button" className="ssl-click" style={{ background: 'transparent', border: 0, padding: 0 }} onClick={() => setRun(item)}>
                        <div className="ssl-row" style={{ gap: 7, marginBottom: 4 }}>
                          <Badge tone="accent">{item.operation}</Badge>
                          <span className="ssl-muted">{formatDate(item.created)}</span>
                        </div>
                        <span className="ssl-mono" style={{ fontSize: 12, color: '#dfe3f2', overflowWrap: 'anywhere' }}>{item.result.summary}</span>
                      </button>
                      <Btn size="sm" variant="danger" onClick={() => void remove_run(item.id)}>Delete</Btn>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </Card>
        </div>

        <div className="ssl-col">
          <Card
            title="Verified result"
            subtitle={run ? `${OPERATIONS.find(item => item.id === run.operation)?.label ?? run.operation} · ${formatDate(run.created)}` : 'Run any operation to see the exact result and derivation.'}
            actions={run ? <Badge tone="good">deterministic</Badge> : undefined}
          >
            {!run ? (
              <div className="ssl-empty">
                <h3>Nothing computed yet</h3>
                <p>Enter an expression or equation and press Compute. Results come from PageLM&apos;s local symbolic engine, never from a language model.</p>
              </div>
            ) : (
              <div className="ssl-col">
                <div className="ssl-pre" style={{ fontSize: 15, color: '#f4f6ff' }}>{run.result.summary}</div>
                {typeof run.result.result.formatted === 'string' && run.result.result.formatted !== run.result.summary && (
                  <pre className="ssl-pre">{run.result.result.formatted}</pre>
                )}
                {run.result.steps.length > 0 && (
                  <div>
                    <span className="ssl-label">Step-by-step derivation</span>
                    <ol className="ssl-steps" style={{ marginTop: 8 }}>
                      {run.result.steps.map((step, index) => (
                        <li className="ssl-step" key={index}>
                          <h4>{step.title}</h4>
                          <p className="ssl-mono" style={{ overflowWrap: 'anywhere' }}>{step.detail}</p>
                        </li>
                      ))}
                    </ol>
                  </div>
                )}
                {run.result.intuition && (
                  <div className="ssl-info" style={{ flexDirection: 'column' }}>
                    <strong style={{ fontSize: 12 }}>AI intuition (explanation only)</strong>
                    <span style={{ whiteSpace: 'pre-wrap' }}>{run.result.intuition}</span>
                  </div>
                )}
                {run.result.intuitionNote && <p className="ssl-muted">{run.result.intuitionNote}</p>}
                {result_rows.length > 0 && (
                  <details>
                    <summary className="ssl-label" style={{ cursor: 'pointer' }}>Structured result data</summary>
                    <pre className="ssl-pre" style={{ marginTop: 8 }}>{result_rows.map(([key, value]) => `${key}: ${render_value(value)}`).join('\n')}</pre>
                  </details>
                )}
                <div className="ssl-row">
                  <Btn size="sm" onClick={() => { void navigator.clipboard?.writeText(run.result.summary).catch(() => {}); }}>Copy result</Btn>
                  <Btn size="sm" onClick={() => { void navigator.clipboard?.writeText(`Steps:\n${run.result.steps.map((step, index) => `${index + 1}. ${step.title}: ${step.detail}`).join('\n')}\nResult: ${run.result.summary}`).catch(() => {}); }}>Copy steps</Btn>
                </div>
              </div>
            )}
          </Card>
          <Card title="How Math Lab stays honest">
            <ul className="ssl-list">
              <li className="ssl-list-item"><span className="ssl-muted"><strong style={{ color: '#e8e8f0' }}>Deterministic core.</strong> Parsing, simplification, differentiation, Taylor expansion, equation/system solving, matrix operations and unit conversion all run in the local engine.</span></li>
              <li className="ssl-list-item"><span className="ssl-muted"><strong style={{ color: '#e8e8f0' }}>Checkable steps.</strong> Each step shows the exact expression or matrix transformation so you can verify the work.</span></li>
              <li className="ssl-list-item"><span className="ssl-muted"><strong style={{ color: '#e8e8f0' }}>AI only interprets.</strong> The optional intuition note is shown separately and cannot overwrite or invent numbers.</span></li>
            </ul>
          </Card>
        </div>
      </div>
    </StudioShell>
  );
}
