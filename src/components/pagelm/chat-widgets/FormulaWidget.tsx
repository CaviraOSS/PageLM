'use client';

import { useEffect, useMemo, useState } from 'react';
import { BouncyAccordion } from '../../../app/(workspace)/_components/ui-kit/components/motion/bouncy-accordion';
import { Button } from '../../../app/(workspace)/_components/ui-kit/components/motion/button/base';
import { Card } from '../../../app/(workspace)/_components/ui-kit/components/motion/card';
import { NumberTicker } from '../../../app/(workspace)/_components/ui-kit/components/motion/number-ticker';
import { RangeSlider } from '../../../app/(workspace)/_components/ui-kit/components/motion/range-slider';
import { Switch } from '../../../app/(workspace)/_components/ui-kit/components/motion/switch';
import {
  defaultWidgetValues,
  evaluateWidgetCurve,
  evaluateWidgetOutputs,
  type EditableWidgetData,
} from '../../../modules/ai/chat-widget-schema.ts';
import { WidgetShell } from './WidgetChrome';

function formatReadout(value: number, unit?: string) {
  const rounded = Number(value.toPrecision(5));
  return `${rounded}${unit ? ` ${unit}` : ''}`;
}

export function FormulaWidget({ title, data }: { title: string; data: EditableWidgetData }) {
  const [values, setValues] = useState<Record<string, number>>(() => defaultWidgetValues(data));

  useEffect(() => {
    setValues(defaultWidgetValues(data));
  }, [data]);

  const computed = useMemo(() => evaluateWidgetOutputs(data, values), [data, values]);
  const curvePoints = useMemo(() => evaluateWidgetCurve(data, values), [data, values]);
  const precisionById = useMemo(
    () => new Map(data.outputs.map((out) => [out.id, out.precision])),
    [data.outputs],
  );

  function setParam(id: string, value: number) {
    setValues((prev) => ({ ...prev, [id]: value }));
  }

  const curveLayout = useMemo(() => {
    if (!data.curve || curvePoints.length < 2) return null;
    const width = 560;
    const height = 184;
    const padL = 46;
    const padR = 18;
    const padT = 16;
    const padB = 28;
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
    const marker = typeof activeX === 'number' && activeOut?.value !== null && activeOut?.value !== undefined
      ? { cx: sx(activeX), cy: sy(activeOut.value), xVal: activeX, yFormatted: activeOut.formatted, unit: activeOut.unit }
      : null;
    return { width, height, padL, padR, padT, padB, minX, maxX, minY, maxY, path, marker };
  }, [computed, curvePoints, data.curve]);

  const accordionItems = [
    ...data.outputs.map((out) => ({
      id: `output-${out.id}`,
      title: `${out.label} — ${out.formula}`,
      description: (
        <div className="cw-accordion-body">
          <code>{out.id} = {out.formula}</code>
          {out.description ? <p>{out.description}</p> : null}
        </div>
      ),
    })),
    ...(data.presets?.length
      ? [{
          id: 'preset-values',
          title: 'Preset values',
          description: (
            <ul className="cw-plain-list">
              {data.presets.map((preset, index) => (
                <li key={`${preset.label}-${index}`}>
                  <strong>{preset.label}:</strong>{' '}
                  {Object.entries(preset.values).map(([key, val]) => `${key} = ${val}`).join(', ')}
                </li>
              ))}
            </ul>
          ),
        }]
      : []),
  ];

  return (
    <WidgetShell
      kicker={data.widgetType === 'calculator' ? 'Interactive calculator' : 'Formula explorer'}
      title={title}
      subtitle={data.subtitle}
      actions={
        <>
          {data.presets?.map((preset, index) => (
            <Button
              key={`${preset.label}-${index}`}
              type="button"
              size="sm"
              variant="outline"
              className="cw-btn"
              onClick={() => setValues((prev) => ({ ...prev, ...preset.values }))}
            >
              {preset.label}
            </Button>
          ))}
          <Button
            type="button"
            size="sm"
            variant="ghost"
            className="cw-btn"
            onClick={() => setValues(defaultWidgetValues(data))}
          >
            Reset
          </Button>
        </>
      }
    >
      <div className="cw-split">
        <Card className="cw-card" variant="outlined">
          <div className="cw-card-head">
            <span className="cw-label">Parameters</span>
            <span className="cw-muted">{data.parameters.length} controls</span>
          </div>
          <div className="cw-control-list">
            {data.parameters.map((param) => {
              const current = computed.env[param.id] ?? 0;
              if (param.kind === 'slider') {
                return (
                  <div key={param.id} className="cw-control">
                    <div className="cw-control-head">
                      <label htmlFor={`cw-${param.id}`}>{param.label} <code>{param.id}</code></label>
                      <span className="cw-readout">{formatReadout(current, param.unit)}</span>
                    </div>
                    <RangeSlider
                      value={current}
                      min={param.min}
                      max={param.max}
                      step={param.step}
                      showTicks={false}
                      aria-label={`${param.label}${param.unit ? ` (${param.unit})` : ''}`}
                      formatValueText={(value) => formatReadout(value, param.unit)}
                      onValueChange={(value) => setParam(param.id, value)}
                    />
                    <div className="cw-bounds">
                      <span>{param.min}{param.unit ? ` ${param.unit}` : ''}</span>
                      <span>{param.max}{param.unit ? ` ${param.unit}` : ''}</span>
                    </div>
                  </div>
                );
              }
              if (param.kind === 'select') {
                return (
                  <div key={param.id} className="cw-control">
                    <div className="cw-control-head">
                      <label htmlFor={`cw-${param.id}`}>{param.label} <code>{param.id}</code></label>
                    </div>
                    <select
                      id={`cw-${param.id}`}
                      className="cw-select"
                      value={String(current)}
                      onChange={(event) => setParam(param.id, Number(event.target.value))}
                    >
                      {param.options.map((option, index) => (
                        <option key={`${option.label}-${index}`} value={String(option.value)}>
                          {option.label} ({option.value}{param.unit ? ` ${param.unit}` : ''})
                        </option>
                      ))}
                    </select>
                  </div>
                );
              }
              const isOn = Math.abs(current - param.onValue) < Math.abs(current - param.offValue);
              return (
                <div key={param.id} className="cw-control cw-control-inline">
                  <div className="cw-control-head">
                    <span>{param.label} <code>{param.id}</code></span>
                    <Switch
                      checked={isOn}
                      ariaLabel={param.label}
                      onCheckedChange={(checked) => setParam(param.id, checked ? param.onValue : param.offValue)}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        </Card>

        <div className="cw-outputs" aria-live="polite">
          {computed.results.map((result) => {
            const precision = precisionById.get(result.id) ?? 2;
            const finite = result.value !== null && Number.isFinite(result.value);
            return (
              <Card key={result.id} className="cw-card cw-metric" variant="outlined">
                <span className="cw-label">{result.label}</span>
                <div className="cw-metric-value">
                  {finite ? (
                    <NumberTicker value={result.value as number} decimals={precision} duration={0.45} startOnView={false} />
                  ) : (
                    <span>{result.formatted}</span>
                  )}
                  {result.unit ? <span className="cw-unit">{result.unit}</span> : null}
                </div>
                <code className="cw-formula">{result.id} = {result.formula}</code>
                {result.description ? <p className="cw-muted">{result.description}</p> : null}
              </Card>
            );
          })}
        </div>
      </div>

      {curveLayout ? (
        <Card className="cw-card cw-curve" variant="outlined">
          <div className="cw-card-head">
            <span className="cw-label">{data.curve?.label}</span>
            {curveLayout.marker ? (
              <span className="cw-muted">
                {data.curve?.sweepParamId} = {Number(curveLayout.marker.xVal.toPrecision(4))} → {curveLayout.marker.yFormatted}
                {curveLayout.marker.unit ? ` ${curveLayout.marker.unit}` : ''}
              </span>
            ) : null}
          </div>
          <svg viewBox={`0 0 ${curveLayout.width} ${curveLayout.height}`} className="cw-curve-svg" role="img" aria-label={data.curve?.label}>
            <line x1={curveLayout.padL} y1={curveLayout.padT} x2={curveLayout.padL} y2={curveLayout.height - curveLayout.padB} stroke="#252525" strokeWidth="1" />
            <line x1={curveLayout.padL} y1={curveLayout.height - curveLayout.padB} x2={curveLayout.width - curveLayout.padR} y2={curveLayout.height - curveLayout.padB} stroke="#252525" strokeWidth="1" />
            <path d={curveLayout.path} fill="none" stroke="#f5f5f5" strokeWidth="2" strokeLinecap="round" />
            {curveLayout.marker ? (
              <>
                <line x1={curveLayout.marker.cx} y1={curveLayout.padT} x2={curveLayout.marker.cx} y2={curveLayout.height - curveLayout.padB} stroke="#3a3a3a" strokeDasharray="3 3" strokeWidth="1" />
                <circle cx={curveLayout.marker.cx} cy={curveLayout.marker.cy} r="4.5" fill="#050506" stroke="#f5f5f5" strokeWidth="1.8" />
              </>
            ) : null}
            <text x={curveLayout.padL} y={curveLayout.height - 8} fill="#858585" fontSize="11">{Number(curveLayout.minX.toPrecision(4))}</text>
            <text x={curveLayout.width - curveLayout.padR} y={curveLayout.height - 8} textAnchor="end" fill="#858585" fontSize="11">{Number(curveLayout.maxX.toPrecision(4))}</text>
            <text x={curveLayout.padL - 6} y={curveLayout.padT + 9} textAnchor="end" fill="#858585" fontSize="10.5">{Number(curveLayout.maxY.toPrecision(3))}</text>
            <text x={curveLayout.padL - 6} y={curveLayout.height - curveLayout.padB} textAnchor="end" fill="#858585" fontSize="10.5">{Number(curveLayout.minY.toPrecision(3))}</text>
          </svg>
        </Card>
      ) : null}

      {accordionItems.length ? (
        <BouncyAccordion
          items={accordionItems}
          className="cw-accordion"
          classNames={{
            root: 'cw-accordion-root',
            item: 'cw-accordion-item',
            trigger: 'cw-accordion-trigger',
            title: 'cw-accordion-title',
            content: 'cw-accordion-content',
            description: 'cw-accordion-description',
          }}
        />
      ) : null}
    </WidgetShell>
  );
}
