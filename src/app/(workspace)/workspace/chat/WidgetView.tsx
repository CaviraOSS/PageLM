'use client';

import { useId, useMemo, useState, type FormEvent } from 'react';
import {
  defaultWidgetValues,
  evaluateWidgetCurve,
  evaluateWidgetOutputs,
  parse_widget_artifact,
  widget_artifact_schema,
  WIDGET_LIMITS,
  type WidgetArtifactData,
  type WidgetOutput,
  type WidgetParameter,
} from './p2-client-helpers';
import { chat_artifact_title } from '../../../../modules/workspace/chat-artifacts';

export function WidgetView({ title, data }: { title: string; data: WidgetArtifactData }) {
  const uid = useId();
  const [values, setValues] = useState<Record<string, number>>(() => defaultWidgetValues(data));
  const [showTable, setShowTable] = useState(false);

  const computed = useMemo(() => evaluateWidgetOutputs(data, values), [data, values]);
  const curvePoints = useMemo(() => evaluateWidgetCurve(data, values), [data, values]);

  function setParam(id: string, val: number) {
    setValues((prev) => ({ ...prev, [id]: val }));
  }

  function resetDefaults() {
    setValues(defaultWidgetValues(data));
  }

  // Compute SVG geometry for optional parameter sweep curve
  const curveLayout = useMemo(() => {
    if (!data.curve || curvePoints.length < 2) return null;
    const width = 560;
    const height = 176;
    const padL = 52;
    const padR = 20;
    const padT = 16;
    const padB = 30;
    const plotW = width - padL - padR;
    const plotH = height - padT - padB;
    const xs = curvePoints.map((p) => p.x);
    const ys = curvePoints.map((p) => p.y);
    const minX = Math.min(...xs);
    const maxX = Math.max(...xs);
    let minY = Math.min(...ys);
    let maxY = Math.max(...ys);
    if (Math.abs(maxY - minY) < 1e-9) {
      minY -= 1;
      maxY += 1;
    } else {
      const margin = (maxY - minY) * 0.08;
      minY -= margin;
      maxY += margin;
    }
    const sx = (x: number) => padL + ((x - minX) / Math.max(1e-9, maxX - minX)) * plotW;
    const sy = (y: number) => padT + (1 - (y - minY) / Math.max(1e-9, maxY - minY)) * plotH;
    const path = curvePoints
      .map((pt, i) => `${i === 0 ? 'M' : 'L'} ${sx(pt.x).toFixed(1)} ${sy(pt.y).toFixed(1)}`)
      .join(' ');

    const activeX = computed.env[data.curve.sweepParamId];
    const activeOut = computed.results.find((r) => r.id === data.curve!.outputId);
    const marker =
      typeof activeX === 'number' &&
      Number.isFinite(activeX) &&
      activeOut?.value !== null &&
      activeOut?.value !== undefined
        ? { cx: sx(activeX), cy: sy(activeOut.value), xVal: activeX, yFormatted: activeOut.formatted, unit: activeOut.unit }
        : null;

    return { width, height, padL, padR, padT, padB, minX, maxX, minY, maxY, path, marker };
  }, [data.curve, curvePoints, computed]);

  return (
    <div className="chat-widget-root" aria-label={`Interactive formula explorer: ${title}`}>
      <div className="chat-widget-topbar">
        <p className="chat-widget-subtitle">{data.subtitle}</p>
        <div className="chat-widget-topbar-actions">
          {data.presets && data.presets.length > 0 && (
            <div className="chat-widget-presets" role="group" aria-label="Parameter presets">
              {data.presets.map((preset, idx) => (
                <button
                  key={idx}
                  type="button"
                  className="chat-widget-preset-btn"
                  onClick={() => setValues((prev) => ({ ...prev, ...preset.values }))}
                >
                  {preset.label}
                </button>
              ))}
            </div>
          )}
          <button type="button" className="chat-widget-reset-btn" onClick={resetDefaults}>
            Reset defaults
          </button>
        </div>
      </div>

      <div className="chat-widget-layout">
        <div className="chat-widget-controls" role="group" aria-label="Parameters">
          {data.parameters.map((param) => {
            const controlId = `${uid}-param-${param.id}`;
            const currentVal = computed.env[param.id] ?? 0;
            if (param.kind === 'slider') {
              return (
                <div key={param.id} className="chat-widget-control-row">
                  <div className="chat-widget-control-head">
                    <label htmlFor={controlId}>
                      <span className="chat-widget-param-label">{param.label}</span>
                      <code className="chat-widget-ident">{param.id}</code>
                    </label>
                    <span className="chat-widget-param-readout">
                      {Number(currentVal.toPrecision(5))}
                      {param.unit ? ` ${param.unit}` : ''}
                    </span>
                  </div>
                  <input
                    id={controlId}
                    type="range"
                    className="chat-widget-slider"
                    min={param.min}
                    max={param.max}
                    step={param.step}
                    value={currentVal}
                    onChange={(e) => setParam(param.id, Number(e.target.value))}
                  />
                  <div className="chat-widget-bounds">
                    <span>{param.min}{param.unit ? ` ${param.unit}` : ''}</span>
                    <span>{param.max}{param.unit ? ` ${param.unit}` : ''}</span>
                  </div>
                </div>
              );
            }
            if (param.kind === 'select') {
              return (
                <div key={param.id} className="chat-widget-control-row">
                  <div className="chat-widget-control-head">
                    <label htmlFor={controlId}>
                      <span className="chat-widget-param-label">{param.label}</span>
                      <code className="chat-widget-ident">{param.id}</code>
                    </label>
                  </div>
                  <select
                    id={controlId}
                    className="chat-select chat-widget-select"
                    value={String(currentVal)}
                    onChange={(e) => setParam(param.id, Number(e.target.value))}
                  >
                    {param.options.map((opt, idx) => (
                      <option key={idx} value={String(opt.value)}>
                        {opt.label} ({opt.value}{param.unit ? ` ${param.unit}` : ''})
                      </option>
                    ))}
                  </select>
                </div>
              );
            }
            const isOn = Math.abs(currentVal - param.onValue) < Math.abs(currentVal - param.offValue);
            return (
              <div key={param.id} className="chat-widget-control-row is-toggle">
                <div className="chat-widget-control-head">
                  <span className="chat-widget-param-label">{param.label}</span>
                  <code className="chat-widget-ident">{param.id}</code>
                </div>
                <button
                  id={controlId}
                  type="button"
                  className="chat-pill-toggle"
                  aria-pressed={isOn}
                  onClick={() => setParam(param.id, isOn ? param.offValue : param.onValue)}
                >
                  {isOn ? `On (${param.onValue})` : `Off (${param.offValue})`}
                </button>
              </div>
            );
          })}
        </div>

        <div className="chat-widget-outputs" aria-live="polite">
          {computed.results.map((res) => (
            <div key={res.id} className="chat-widget-metric">
              <div className="chat-widget-metric-label">
                <span>{res.label}</span>
                <code className="chat-widget-formula">{res.id} = {res.formula}</code>
              </div>
              <div className="chat-widget-metric-value">
                <strong>{res.formatted}</strong>
                {res.unit && <span className="chat-widget-unit">{res.unit}</span>}
              </div>
              {res.description && <p className="chat-widget-metric-desc">{res.description}</p>}
            </div>
          ))}
        </div>
      </div>

      {curveLayout && data.curve && (
        <div className="chat-widget-curve-card">
          <div className="chat-widget-curve-head">
            <span>{data.curve.label}</span>
            {curveLayout.marker && (
              <span className="chat-widget-curve-operating">
                Active: {data.curve.sweepParamId} = {Number(curveLayout.marker.xVal.toPrecision(4))} → {curveLayout.marker.yFormatted}
                {curveLayout.marker.unit ? ` ${curveLayout.marker.unit}` : ''}
              </span>
            )}
          </div>
          <svg
            viewBox={`0 0 ${curveLayout.width} ${curveLayout.height}`}
            className="chat-widget-curve-svg"
            role="img"
            aria-label={data.curve.label}
          >
            <line
              x1={curveLayout.padL}
              y1={curveLayout.padT}
              x2={curveLayout.padL}
              y2={curveLayout.height - curveLayout.padB}
              stroke="#2a2f3f"
              strokeWidth="1"
            />
            <line
              x1={curveLayout.padL}
              y1={curveLayout.height - curveLayout.padB}
              x2={curveLayout.width - curveLayout.padR}
              y2={curveLayout.height - curveLayout.padB}
              stroke="#2a2f3f"
              strokeWidth="1"
            />
            <path d={curveLayout.path} fill="none" stroke="#8fb1ff" strokeWidth="2.2" strokeLinecap="round" />
            {curveLayout.marker && (
              <>
                <line
                  x1={curveLayout.marker.cx}
                  y1={curveLayout.padT}
                  x2={curveLayout.marker.cx}
                  y2={curveLayout.height - curveLayout.padB}
                  stroke="#3b4969"
                  strokeDasharray="3 3"
                  strokeWidth="1"
                />
                <circle cx={curveLayout.marker.cx} cy={curveLayout.marker.cy} r="5" fill="#0b0d14" stroke="#bcd2ff" strokeWidth="2.2" />
              </>
            )}
            <text x={curveLayout.padL} y={curveLayout.height - 9} fill="#8e95aa" fontSize="11">
              {Number(curveLayout.minX.toPrecision(4))}
            </text>
            <text x={curveLayout.width - curveLayout.padR} y={curveLayout.height - 9} textAnchor="end" fill="#8e95aa" fontSize="11">
              {Number(curveLayout.maxX.toPrecision(4))}
            </text>
            <text x={curveLayout.padL - 6} y={curveLayout.padT + 10} textAnchor="end" fill="#8e95aa" fontSize="10.5">
              {Number(curveLayout.maxY.toPrecision(3))}
            </text>
            <text x={curveLayout.padL - 6} y={curveLayout.height - curveLayout.padB} textAnchor="end" fill="#8e95aa" fontSize="10.5">
              {Number(curveLayout.minY.toPrecision(3))}
            </text>
          </svg>
        </div>
      )}

      <div className="chat-widget-footer">
        <button
          type="button"
          className="chat-link"
          aria-expanded={showTable}
          onClick={() => setShowTable((v) => !v)}
        >
          {showTable ? 'Hide formula table' : 'Show formula summary table'}
        </button>
      </div>

      {showTable && (
        <div className="chat-data-scroll">
          <table className="chat-data-table">
            <thead>
              <tr>
                <th>Output</th>
                <th>Formula</th>
                <th>Current Value</th>
              </tr>
            </thead>
            <tbody>
              {computed.results.map((r) => (
                <tr key={r.id}>
                  <td>{r.label} ({r.id})</td>
                  <td><code>{r.formula}</code></td>
                  <td>{r.formatted}{r.unit ? ` ${r.unit}` : ''}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

export function WidgetEditor({
  data,
  initialTitle,
  stale,
  saving,
  onCancel,
  onSave,
}: {
  data: WidgetArtifactData;
  initialTitle: string;
  stale: boolean;
  saving: boolean;
  onCancel: () => void;
  onSave: (title: string, nextData: WidgetArtifactData) => Promise<void>;
}) {
  const [title, setTitle] = useState(initialTitle);
  const [subtitle, setSubtitle] = useState(data.subtitle);
  const [params, setParams] = useState<WidgetParameter[]>(() => structuredClone(data.parameters));
  const [outputs, setOutputs] = useState<WidgetOutput[]>(() => structuredClone(data.outputs));
  const [validationError, setValidationError] = useState('');

  function updateSliderField(index: number, field: 'label' | 'unit' | 'min' | 'max' | 'step' | 'defaultValue', raw: string) {
    setParams((prev) =>
      prev.map((p, i) => {
        if (i !== index || p.kind !== 'slider') return p;
        if (field === 'label' || field === 'unit') {
          return { ...p, [field]: raw };
        }
        const num = Number(raw);
        return { ...p, [field]: Number.isFinite(num) ? num : 0 };
      }),
    );
  }

  function updateOutputField(index: number, field: 'label' | 'unit' | 'formula' | 'precision', raw: string) {
    setOutputs((prev) =>
      prev.map((o, i) => {
        if (i !== index) return o;
        if (field === 'precision') {
          const p = Math.max(0, Math.min(6, Number.parseInt(raw, 10) || 0));
          return { ...o, precision: p };
        }
        return { ...o, [field]: raw };
      }),
    );
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setValidationError('');
    const parsedTitle = chat_artifact_title.safeParse(title);
    if (!parsedTitle.success) {
      setValidationError('Enter a clean widget title (1–120 characters, no HTML).');
      return;
    }
    const candidate = {
      version: 1 as const,
      format: 'widget' as const,
      subtitle: subtitle.trim(),
      parameters: params,
      outputs,
      ...(data.curve ? { curve: data.curve } : {}),
      ...(data.presets ? { presets: data.presets } : {}),
    };
    const checked = widget_artifact_schema.safeParse(candidate);
    if (!checked.success) {
      setValidationError(checked.error.issues[0]?.message || 'Widget parameters or formulas are invalid.');
      return;
    }
    await onSave(parsedTitle.data, checked.data);
  }

  const parsedPreview = useMemo(
    () =>
      parse_widget_artifact({
        version: 1,
        format: 'widget',
        subtitle: subtitle.trim() || data.subtitle,
        parameters: params,
        outputs,
        ...(data.curve ? { curve: data.curve } : {}),
      }),
    [subtitle, data.subtitle, data.curve, params, outputs],
  );

  return (
    <form className="chat-data-editor chat-widget-editor" onSubmit={(e) => void handleSubmit(e)}>
      <div className="chat-widget-editor-grid">
        <label>
          <span>Widget title</span>
          <input
            type="text"
            maxLength={120}
            value={title}
            disabled={saving || stale}
            onChange={(e) => setTitle(e.target.value)}
          />
        </label>
        <label>
          <span>Subtitle</span>
          <input
            type="text"
            maxLength={240}
            value={subtitle}
            disabled={saving || stale}
            onChange={(e) => setSubtitle(e.target.value)}
          />
        </label>
      </div>

      <fieldset className="chat-widget-fieldset" disabled={saving || stale}>
        <legend>Parameters ({params.length}/{WIDGET_LIMITS.MAX_PARAMS})</legend>
        {params.map((p, idx) =>
          p.kind === 'slider' ? (
            <div key={p.id} className="chat-widget-edit-row">
              <code className="chat-widget-ident">{p.id}</code>
              <input
                type="text"
                aria-label={`Parameter ${p.id} label`}
                value={p.label}
                placeholder="Label"
                onChange={(e) => updateSliderField(idx, 'label', e.target.value)}
              />
              <input
                type="text"
                aria-label={`Parameter ${p.id} unit`}
                value={p.unit ?? ''}
                placeholder="Unit"
                onChange={(e) => updateSliderField(idx, 'unit', e.target.value)}
              />
              <input
                type="number"
                step="any"
                aria-label={`Parameter ${p.id} min`}
                value={p.min}
                onChange={(e) => updateSliderField(idx, 'min', e.target.value)}
              />
              <input
                type="number"
                step="any"
                aria-label={`Parameter ${p.id} max`}
                value={p.max}
                onChange={(e) => updateSliderField(idx, 'max', e.target.value)}
              />
              <input
                type="number"
                step="any"
                aria-label={`Parameter ${p.id} default`}
                value={p.defaultValue}
                onChange={(e) => updateSliderField(idx, 'defaultValue', e.target.value)}
              />
            </div>
          ) : (
            <div key={p.id} className="chat-widget-edit-row">
              <code className="chat-widget-ident">{p.id}</code>
              <span>{p.label} ({p.kind})</span>
            </div>
          ),
        )}
      </fieldset>

      <fieldset className="chat-widget-fieldset" disabled={saving || stale}>
        <legend>Formula Outputs ({outputs.length}/{WIDGET_LIMITS.MAX_OUTPUTS})</legend>
        {outputs.map((out, idx) => (
          <div key={out.id} className="chat-widget-edit-output">
            <code className="chat-widget-ident">{out.id}</code>
            <input
              type="text"
              aria-label={`Output ${out.id} label`}
              value={out.label}
              placeholder="Label"
              onChange={(e) => updateOutputField(idx, 'label', e.target.value)}
            />
            <input
              type="text"
              aria-label={`Output ${out.id} formula`}
              value={out.formula}
              placeholder="Deterministic formula"
              onChange={(e) => updateOutputField(idx, 'formula', e.target.value)}
            />
            <input
              type="text"
              aria-label={`Output ${out.id} unit`}
              value={out.unit ?? ''}
              placeholder="Unit"
              onChange={(e) => updateOutputField(idx, 'unit', e.target.value)}
            />
          </div>
        ))}
      </fieldset>

      {parsedPreview && (
        <div className="chat-widget-preview-box">
          <div className="chat-data-kind">Live preview</div>
          <WidgetView title={title || initialTitle} data={parsedPreview} />
        </div>
      )}

      {validationError && <p className="chat-data-error" role="alert">{validationError}</p>}

      <div className="chat-data-actions">
        <button type="submit" className="chat-btn-primary" disabled={saving || stale}>
          {saving ? 'Saving…' : 'Save widget'}
        </button>
        <button type="button" className="chat-link" onClick={onCancel} disabled={saving}>
          {stale ? 'Reload saved version' : 'Cancel'}
        </button>
      </div>
    </form>
  );
}
