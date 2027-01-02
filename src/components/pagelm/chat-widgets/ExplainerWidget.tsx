'use client';

import { useState } from 'react';
import { BouncyAccordion } from '../../../app/(workspace)/_components/ui-kit/components/motion/bouncy-accordion';
import { Card } from '../../../app/(workspace)/_components/ui-kit/components/motion/card';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '../../../app/(workspace)/_components/ui-kit/components/motion/tabs';
import type { ExplainerWidgetData } from '../../../modules/ai/chat-widget-schema.ts';
import { WidgetShell } from './WidgetChrome';

export function ExplainerWidget({ title, data }: { title: string; data: ExplainerWidgetData }) {
  const firstValue = `section-0`;
  const [active, setActive] = useState(firstValue);

  return (
    <WidgetShell kicker="Guided explainer" title={title} subtitle={data.subtitle}>
      <Tabs value={active} onValueChange={setActive} variant="pill" className="cw-tabs">
        <TabsList>
          {data.sections.map((section, index) => (
            <TabsTrigger key={`${section.title}-${index}`} value={`section-${index}`}>
              {section.title}
            </TabsTrigger>
          ))}
        </TabsList>
        {data.sections.map((section, index) => (
          <TabsContent key={`${section.title}-${index}`} value={`section-${index}`}>
            <Card className="cw-card" variant="outlined">
              <div className="cw-section-head">
                <span className="cw-kicker">Step {index + 1} of {data.sections.length}</span>
                <h5 className="cw-section-title">{section.title}</h5>
              </div>
              <p className="cw-prose">{section.summary}</p>
              {section.equation ? (
                <div className="cw-equation">
                  <span className="cw-label">Key relation</span>
                  <code>{section.equation}</code>
                </div>
              ) : null}
              {section.bullets?.length ? (
                <ul className="cw-bullet-list">
                  {section.bullets.map((bullet, i) => <li key={i}>{bullet}</li>)}
                </ul>
              ) : null}
              {section.example ? (
                <BouncyAccordion
                  items={[
                    {
                      id: 'worked-example',
                      title: `Worked example: ${section.example.question}`,
                      description: (
                        <div className="cw-accordion-body">
                          <p>{section.example.walkthrough}</p>
                        </div>
                      ),
                    },
                  ]}
                  defaultValue="worked-example"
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
            </Card>
          </TabsContent>
        ))}
      </Tabs>
    </WidgetShell>
  );
}
