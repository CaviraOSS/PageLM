'use client';

import { useState } from 'react';
import { SlidersHorizontal } from 'lucide-react';
import { PageFrame, PageHeader } from '@/components/pagelm/page-kit';
import { ButtonGroup, ButtonGroupItem } from '@/components/pagelm/button-group';
import { useWorkspace } from '../../_components/WorkspaceProvider';
import { ProviderSettings } from '../../_components/ProviderSettings';
import { RoutingTab } from './RoutingTab';
import { CredentialsHealthTab } from './CredentialsHealthTab';
import { BenchmarkQueueTab } from './BenchmarkQueueTab';
import { DeveloperTab } from './DeveloperTab';
import { WorkflowsTab } from './WorkflowsTab';
import { ApiDocsTab } from './ApiDocsTab';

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
    <PageFrame accent="blue" className="mdl-page">
      <PageHeader
        kicker="Workspace · AI Models"
        icon={<SlidersHorizontal size={20} strokeWidth={1.6} />}
        title="AI Models"
        lede="Providers, routing, budgets, credentials, generation queue, tools and API access."
      />

      <ButtonGroup label="AI model tools" className="mdl-tabs pl-bgroup--accent">
        {tabs.map(item => (
          <ButtonGroupItem
            key={item.id}
            active={tab === item.id}
            role="tab"
            aria-selected={tab === item.id}
            aria-controls={`models-panel-${item.id}`}
            onClick={() => setTab(item.id)}
          >
            {item.label}
          </ButtonGroupItem>
        ))}
      </ButtonGroup>

      <div id={`models-panel-${tab}`} role="tabpanel" aria-label={tabs.find(item => item.id === tab)?.label} className="mdl-panel">
        {ready && tab === 'providers' && <ProviderSettings catalogId="modelsProviderCatalog" />}
        {ready && tab === 'routing' && <RoutingTab />}
        {ready && tab === 'resilience' && <CredentialsHealthTab />}
        {ready && tab === 'benchmark' && <BenchmarkQueueTab />}
        {ready && tab === 'developer' && <DeveloperTab />}
        {ready && tab === 'workflows' && <WorkflowsTab />}
        {ready && tab === 'api' && <ApiDocsTab />}
      </div>
    </PageFrame>
  );
}
