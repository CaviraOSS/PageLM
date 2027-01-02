'use client';

import { useState } from 'react';
import { ProviderSettings } from '../../_components/ProviderSettings';
import { useWorkspace } from '../../_components/WorkspaceProvider';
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
    <div className="wp">
      <div className="wp-inner models-page pagelm-ui">
        <header className="wp-head">
          <div className="wp-head__copy">
            <h1 className="wp-title">AI Models</h1>
            <p className="wp-sub">Providers, routing, budgets, credentials, generation queue, tools and API access.</p>
          </div>
        </header>

        <div className="wp-tabs" role="tablist" aria-label="AI model tools">
          {tabs.map(item => (
            <button
              key={item.id}
              type="button"
              role="tab"
              aria-selected={tab === item.id}
              aria-controls={`models-panel-${item.id}`}
              onClick={() => setTab(item.id)}
              className="wp-tab"
            >
              {item.label}
            </button>
          ))}
        </div>

        <div id={`models-panel-${tab}`} role="tabpanel" aria-label={tabs.find(item => item.id === tab)?.label}>
          {ready && tab === 'providers' && <ProviderSettings catalogId="modelsProviderCatalog" />}
          {ready && tab === 'routing' && <RoutingTab />}
          {ready && tab === 'resilience' && <CredentialsHealthTab />}
          {ready && tab === 'benchmark' && <BenchmarkQueueTab />}
          {ready && tab === 'developer' && <DeveloperTab />}
          {ready && tab === 'workflows' && <WorkflowsTab />}
          {ready && tab === 'api' && <ApiDocsTab />}
        </div>
      </div>
    </div>
  );
}
