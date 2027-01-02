'use client';

import { useMemo, useState } from 'react';
import { Card } from '../../../app/(workspace)/_components/ui-kit/components/motion/card';
import { NumberTicker } from '../../../app/(workspace)/_components/ui-kit/components/motion/number-ticker';
import { Switch } from '../../../app/(workspace)/_components/ui-kit/components/motion/switch';
import { DonutChart } from '../../../app/(workspace)/workspace/_studio/donut-chart';
import type { ProgressWidgetData } from '../../../modules/ai/chat-widget-schema.ts';
import { WidgetShell } from './WidgetChrome';

function formatNumber(value: number) {
  return Number.isInteger(value) ? value.toLocaleString('en-US') : Number(value.toFixed(2)).toLocaleString('en-US');
}

export function ProgressWidget({ title, data }: { title: string; data: ProgressWidgetData }) {
  const [percentMode, setPercentMode] = useState(true);
  const totals = useMemo(() => {
    const completed = data.items.reduce((sum, item) => sum + item.completed, 0);
    const total = data.items.reduce((sum, item) => sum + item.total, 0);
    const percent = total > 0 ? Math.round((completed / total) * 100) : 0;
    return { completed, total, percent };
  }, [data.items]);

  const segments = useMemo(() => [
    { id: 'completed', name: 'Completed', color: '#f5f5f5', value: totals.completed },
    { id: 'remaining', name: 'Remaining', color: '#242424', value: Math.max(0, totals.total - totals.completed) },
  ], [totals]);

  return (
    <WidgetShell
      kicker="Progress tracker"
      title={title}
      subtitle={data.subtitle}
      actions={
        <label className="cw-switch-label">
          <span>{percentMode ? 'Percentages' : 'Raw counts'}</span>
          <Switch checked={percentMode} ariaLabel="Toggle percentage or raw counts" onCheckedChange={setPercentMode} />
        </label>
      }
    >
      <div className="cw-progress-layout">
        <Card className="cw-card cw-progress-chart" variant="outlined">
          <DonutChart
            segments={segments}
            label="Overall progress"
            centerValue={totals.percent}
            formatValue={(value) => `${Math.round(value)}%`}
            size={190}
          />
          <div className="cw-progress-total">
            <span className="cw-label">Overall completion</span>
            <div className="cw-metric-value">
              <NumberTicker value={totals.percent} decimals={0} suffix="%" startOnView={false} />
            </div>
            <p className="cw-muted">{formatNumber(totals.completed)} of {formatNumber(totals.total)} units complete</p>
          </div>
        </Card>

        <Card className="cw-card" variant="outlined">
          <div className="cw-card-head">
            <span className="cw-label">Checklist progress</span>
            <span className="cw-muted">{data.items.length} areas</span>
          </div>
          <ul className="cw-progress-list">
            {data.items.map((item, index) => {
              const pct = item.total > 0 ? Math.min(100, Math.max(0, (item.completed / item.total) * 100)) : 0;
              return (
                <li key={`${item.label}-${index}`} className="cw-progress-item">
                  <div className="cw-progress-item-head">
                    <span>{item.label}</span>
                    <span className="cw-progress-item-value">
                      {percentMode
                        ? `${Math.round(pct)}%`
                        : `${formatNumber(item.completed)} / ${formatNumber(item.total)}${item.unit ? ` ${item.unit}` : ''}`}
                    </span>
                  </div>
                  <div className="cw-progress-bar" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(pct)} aria-label={`${item.label} progress`}>
                    <span style={{ width: `${pct}%` }} />
                  </div>
                </li>
              );
            })}
          </ul>
          {data.note ? <p className="cw-muted cw-note">{data.note}</p> : null}
        </Card>
      </div>
    </WidgetShell>
  );
}
