'use client';

import { useState } from 'react';
import { ProviderSettings, settingsNote } from '../../_components/ProviderSettings';
import { useWorkspace } from '../../_components/WorkspaceProvider';
import { RoutingTab } from './RoutingTab';
import { CredentialsHealthTab } from './CredentialsHealthTab';
import { BenchmarkQueueTab } from './BenchmarkQueueTab';
import { DeveloperTab } from './DeveloperTab';
import { WorkflowsTab } from './WorkflowsTab';
import { ApiDocsTab } from './ApiDocsTab';

const tabs = [
  { id: 'providers', label: 'Providers' },
  { id: 'routing', label: 'Routing & Budgets' },
  { id: 'resilience', label: 'Credentials & Health' },
  { id: 'benchmark', label: 'Benchmark & Queue' },
  { id: 'developer', label: 'MCP, Tools & Plugins' },
  { id: 'workflows', label: 'Workflows' },
  { id: 'api', label: 'API & SDK' }
] as const;

type tab_id = (typeof tabs)[number]['id'];

export default function ModelsPage() {
  const { ready } = useWorkspace();
  const [tab, setTab] = useState<tab_id>('providers');
  return <section className="page-scroll [&:where(*,#tw-sheet-style)]:[width:100%] [&:where(*,#tw-sheet-style)]:[min-width:0]">
    <div className="pagelm-ui models-page [&:where(*,#tw-sheet-style)]:[width:min(100%,1160px)] [&:where(*,#tw-sheet-style)]:[margin-inline:auto] [&:where(*,#tw-sheet-style)]:[box-sizing:border-box] [&:where(*,#tw-sheet-style)]:[padding:clamp(16px,4vw,32px)_clamp(16px,4vw,32px)_56px]">
      <header className="[&:where(*,#tw-sheet-style)]:[margin-bottom:16px]">
        <h1 className="[&:where(*,#tw-sheet-style)]:[margin:0_0_6px] [&:where(*,#tw-sheet-style)]:[font-size:clamp(26px,4vw,36px)] [&:where(*,#tw-sheet-style)]:[letter-spacing:-.04em]">AI Models</h1>
        <p className={settingsNote}>Manage providers, resilient fallback, budgets, encrypted credentials, generation queue, MCP tools, plugins, workflows, and API access.</p>
      </header>
      <div role="tablist" aria-label="AI model tools" className="[&:where(*,#tw-sheet-style)]:[display:flex] [&:where(*,#tw-sheet-style)]:[flex-wrap:wrap] [&:where(*,#tw-sheet-style)]:[gap:6px] [&:where(*,#tw-sheet-style)]:[margin-bottom:16px] [&:where(*,#tw-sheet-style)]:[padding:4px] [&:where(*,#tw-sheet-style)]:[border:1px_solid_#252525] [&:where(*,#tw-sheet-style)]:[border-radius:12px] [&:where(*,#tw-sheet-style)]:[background:#050506]">
        {tabs.map(item => <button
          key={item.id}
          type="button"
          role="tab"
          aria-selected={tab === item.id}
          aria-controls={`models-panel-${item.id}`}
          onClick={() => setTab(item.id)}
          className={`${tab === item.id ? 'action' : 'action secondary'} [&:where(*,#tw-sheet-style)]:[appearance:none] [&:where(*,#tw-sheet-style)]:[border:1px_solid_transparent] [&:where(*,#tw-sheet-style)]:[border-radius:8px] [&:where(*,#tw-sheet-style)]:[padding:8px_12px] [&:where(*,#tw-sheet-style)]:[font-size:13px] [&:where(*,#tw-sheet-style)]:[line-height:1.2] [&:where(*,#tw-sheet-style)]:[color:${tab === item.id ? '#f2f2f4' : '#a9a9b2'}] [&:where(*,#tw-sheet-style)]:[background:${tab === item.id ? '#161616' : 'transparent'}] [&:where(*,#tw-sheet-style)[aria-selected=true]]:[border-color:#363636] [&:where(*,#tw-sheet-style):hover]:[color:#eee] [&:where(*,#tw-sheet-style):focus-visible]:[outline:2px_solid_#d0d0d0]`}
        >{item.label}</button>)}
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
  </section>;
}
