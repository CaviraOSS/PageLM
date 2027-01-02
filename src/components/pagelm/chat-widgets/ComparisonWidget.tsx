'use client';

import { useState } from 'react';
import { BouncyAccordion } from '../../../app/(workspace)/_components/ui-kit/components/motion/bouncy-accordion';
import { Card } from '../../../app/(workspace)/_components/ui-kit/components/motion/card';
import { Switch } from '../../../app/(workspace)/_components/ui-kit/components/motion/switch';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '../../../app/(workspace)/_components/ui-kit/components/motion/tabs';
import type { ComparisonWidgetData } from '../../../modules/ai/chat-widget-schema.ts';
import { WidgetShell } from './WidgetChrome';

export function ComparisonWidget({ title, data }: { title: string; data: ComparisonWidgetData }) {
  const [active, setActive] = useState('col-0');
  const [tableMode, setTableMode] = useState(false);

  return (
    <WidgetShell
      kicker="Comparison"
      title={title}
      subtitle={data.subtitle}
      actions={
        <label className="cw-switch-label">
          <span>Table view</span>
          <Switch checked={tableMode} ariaLabel="Toggle comparison table view" onCheckedChange={setTableMode} />
        </label>
      }
    >
      {tableMode ? (
        <Card className="cw-card cw-table-card" variant="outlined">
          <div className="cw-table-scroll">
            <table className="cw-table">
              <thead>
                <tr>
                  <th scope="col">Criterion</th>
                  {data.columns.map((column, index) => (
                    <th key={`${column.label}-${index}`} scope="col">
                      {column.label}
                      {column.hint ? <span className="cw-th-hint">{column.hint}</span> : null}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {data.rows.map((row, rowIndex) => (
                  <tr key={`${row.criterion}-${rowIndex}`}>
                    <th scope="row">{row.criterion}</th>
                    {row.values.map((value, valueIndex) => (
                      <td key={valueIndex}>{value || '—'}</td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      ) : (
        <Tabs value={active} onValueChange={setActive} variant="pill" className="cw-tabs">
          <TabsList>
            {data.columns.map((column, index) => (
              <TabsTrigger key={`${column.label}-${index}`} value={`col-${index}`}>
                {column.label}
              </TabsTrigger>
            ))}
          </TabsList>
          {data.columns.map((column, index) => (
            <TabsContent key={`${column.label}-${index}`} value={`col-${index}`}>
              <Card className="cw-card" variant="outlined">
                <div className="cw-section-head">
                  <span className="cw-kicker">Comparison view</span>
                  <h5 className="cw-section-title">{column.label}</h5>
                  {column.hint ? <p className="cw-muted">{column.hint}</p> : null}
                </div>
                <dl className="cw-comparison-list">
                  {data.rows.map((row, rowIndex) => (
                    <div key={`${row.criterion}-${rowIndex}`} className="cw-comparison-row">
                      <dt>{row.criterion}</dt>
                      <dd>{row.values[index] || '—'}</dd>
                    </div>
                  ))}
                </dl>
              </Card>
            </TabsContent>
          ))}
        </Tabs>
      )}

      {data.takeaway ? (
        <BouncyAccordion
          items={[
            {
              id: 'takeaway',
              title: 'Key takeaway',
              description: <div className="cw-accordion-body"><p>{data.takeaway}</p></div>,
            },
          ]}
          defaultValue="takeaway"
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
