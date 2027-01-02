'use client';

import { useState } from 'react';
import { useWorkspace } from '../../_components/WorkspaceProvider';
import { Tabs, TabsList, TabsTrigger } from '../../_components/ui-kit/components/motion/tabs';
import { ProviderSettings } from '../../_components/ProviderSettings';
import { RoutingTab } from './RoutingTab';
import { CredentialsHealthTab } from './CredentialsHealthTab';
import { BenchmarkQueueTab } from './BenchmarkQueueTab';
import { DeveloperTab } from './DeveloperTab';
import { WorkflowsTab } from './WorkflowsTab';
import { ApiDocsTab } from './ApiDocsTab';
import './models.css';

const tabs = [
  { id: 'providers', label: 'Providers' },
  { id: 'routing', label: 'Routing & budgets' },
  { id: 'resilience', label: 'Credentials & health' },
  { id: 'benchmark', label: 'Benchmark & queue' },
  { id: 'developer', label: 'MCP, tools & plugins' },
  { id: 'workflows', label: 'Workflows' },
  { id: 'api', label: 'API & SDK' },
] as const;

type TabId = (typeof tabs)[number]['id'];

export default function ModelsPage() {
  const { ready } = useWorkspace();
  const [tab, setTab] = useState<TabId>('providers');
  return (
    <section className="mx pagelm-ui" aria-label="AI Models">
      <div className="mx__inner">
        <header className="mx__bar">
          <h1 className="mx__title">AI Models</h1>
          <p className="mx__note">Providers, routing, budgets, credentials, generation queue, tools and API access.</p>
        </header>

        <Tabs
          value={tab}
          variant="underline"
          onValueChange={value => setTab(value as TabId)}
          className="mx__tabs"
        >
          <TabsList aria-label="AI model tools" className="mx__list">
            {tabs.map(item => (
              <TabsTrigger key={item.id} value={item.id} className="mx__trigger">{item.label}</TabsTrigger>
            ))}
          </TabsList>
        </Tabs>

        <div id={`models-panel-${tab}`} role="tabpanel" aria-label={tabs.find(item => item.id === tab)?.label} className="mx__panel">
          {ready && tab === 'providers' && <ProviderSettings catalogId="modelsProviderCatalog" />}
          {ready && tab === 'routing' && <RoutingTab />}
          {ready && tab === 'resilience' && <CredentialsHealthTab />}
          {ready && tab === 'benchmark' && <BenchmarkQueueTab />}
          {ready && tab === 'developer' && <DeveloperTab />}
          {ready && tab === 'workflows' && <WorkflowsTab />}
          {ready && tab === 'api' && <ApiDocsTab />}
        </div>
      </div>
    </section>
  );
}
