'use client';

import { useEffect, useMemo, useState } from 'react';
import { SettingsError, SettingsLoading, settingsButton, settingsHeading, settingsInput, settingsNote, settingsPanel, settingsRow, settingsStack } from '../../_components/ProviderSettings';

type OpenApiOperation = { tags?: string[]; summary?: string; description?: string; parameters?: Array<{ name?: string; in?: string; required?: boolean; schema?: Record<string, unknown> }>; requestBody?: { required?: boolean; content?: Record<string, { schema?: Record<string, unknown> }> }; responses?: Record<string, unknown> };
type OpenApiSpec = { openapi?: string; info?: { title?: string; version?: string; description?: string }; tags?: Array<{ name: string; description?: string }>; paths?: Record<string, Record<string, OpenApiOperation>>; components?: { schemas?: Record<string, unknown> } };
type SdkMeta = { filename: string; content_type: string; bytes: number; generated_at: number };

const METHOD_COLORS: Record<string, string> = { get: '#8fe3b0', post: '#a9c2ff', put: '#ffd28a', patch: '#ffd28a', delete: '#ff9b9b' };
const badge = '[&:where(*,#tw-sheet-style)]:[display:inline-flex] [&:where(*,#tw-sheet-style)]:[align-items:center] [&:where(*,#tw-sheet-style)]:[padding:3px_7px] [&:where(*,#tw-sheet-style)]:[border-radius:999px] [&:where(*,#tw-sheet-style)]:[border:1px_solid_#2d2d33] [&:where(*,#tw-sheet-style)]:[font-size:11px] [&:where(*,#tw-sheet-style)]:[color:#b7b7c0]';
const preStyle = `${settingsNote} [&:where(*,#tw-sheet-style)]:[max-height:320px] [&:where(*,#tw-sheet-style)]:[overflow:auto] [&:where(*,#tw-sheet-style)]:[padding:12px] [&:where(*,#tw-sheet-style)]:[border:1px_solid_#26262b] [&:where(*,#tw-sheet-style)]:[border-radius:8px] [&:where(*,#tw-sheet-style)]:[background:#08080a] [&:where(*,#tw-sheet-style)]:[font-family:ui-monospace,SFMono-Regular,Menlo,monospace] [&:where(*,#tw-sheet-style)]:[font-size:12px] [&:where(*,#tw-sheet-style)]:[white-space:pre-wrap]`;

const SDK_SNIPPET = `import PageLMClient from './pagelm-sdk.ts';

const client = new PageLMClient({
  baseUrl: 'http://localhost:3000',
  // cookie: 'fubelt.ss=...' // optional: pass the workspace session cookie
});

await client.ensureSession();
const health = await client.providerHealth();
const job = await client.enqueue({ task: 'study', topic: 'Photosynthesis', prompt: 'Summarize key steps.' });
const finished = await client.getJob(job.id);
const workflows = await client.listWorkflows();
const run = await client.runWorkflow(workflows.workflows[0].id, { input: { topic: 'Photosynthesis' } });
console.log({ health, finished, run });`;

export function ApiDocsTab() {
  const [spec, setSpec] = useState<OpenApiSpec | null>(null);
  const [sdk, setSdk] = useState<SdkMeta | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [search, setSearch] = useState('');
  const [tag, setTag] = useState('all');
  const [expanded, setExpanded] = useState<string>('');

  async function load() {
    setLoading(true);
    setError('');
    try {
      const [specResponse, sdkResponse] = await Promise.all([
        fetch('/api/v1/openapi', { cache: 'no-store' }),
        fetch('/api/v1/sdk?meta=1', { cache: 'no-store' })
      ]);
      if (!specResponse.ok) throw new Error('Could not load the OpenAPI specification.');
      setSpec(await specResponse.json() as OpenApiSpec);
      if (sdkResponse.ok) {
        const payload = await sdkResponse.json() as { success?: boolean; data?: SdkMeta };
        if (payload.success && payload.data) setSdk(payload.data);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not load API documentation.');
    } finally { setLoading(false); }
  }

  useEffect(() => { void load(); }, []);

  const operations = useMemo(() => {
    if (!spec?.paths) return [];
    const list: Array<{ path: string; method: string; operation: OpenApiOperation; key: string }> = [];
    for (const [path, methods] of Object.entries(spec.paths)) {
      for (const [method, operation] of Object.entries(methods)) {
        if (!['get', 'post', 'put', 'patch', 'delete'].includes(method.toLowerCase())) continue;
        list.push({ path, method: method.toLowerCase(), operation, key: `${method.toLowerCase()} ${path}` });
      }
    }
    return list.sort((a, b) => a.path.localeCompare(b.path) || a.method.localeCompare(b.method));
  }, [spec]);

  const filtered = useMemo(() => {
    const query = search.trim().toLowerCase();
    return operations.filter(item => {
      if (tag !== 'all' && !(item.operation.tags || []).includes(tag)) return false;
      if (!query) return true;
      return `${item.method} ${item.path} ${item.operation.summary || ''} ${item.operation.description || ''}`.toLowerCase().includes(query);
    });
  }, [operations, search, tag]);

  if (loading && !spec) return <div className={settingsPanel}><SettingsLoading>Loading OpenAPI 3.1 spec and SDK metadata…</SettingsLoading></div>;

  return <div className={settingsStack}>
    {error && <SettingsError error={error} retry={() => { void load(); }} />}
    <section className={settingsPanel} aria-label="API documentation overview">
      <div className={settingsRow}>
        <h2 className={settingsHeading}>{spec?.info?.title || 'PageLM API'}</h2>
        <span className={badge}>OpenAPI {spec?.openapi || '3.1.0'}</span>
        <span className={badge}>v{spec?.info?.version || '0.1.0'}</span>
        <span className={badge}>{operations.length} operations</span>
      </div>
      <p className={settingsNote}>{spec?.info?.description || 'Local-first PageLM API documentation.'}</p>
      <div className={settingsRow}>
        <a className={settingsButton} href="/api/v1/openapi?download=1" download="pagelm-openapi.json">Download OpenAPI 3.1 JSON</a>
        <a className={settingsButton} href="/api/v1/sdk" download="pagelm-sdk.ts">Download pagelm-sdk.ts</a>
        {sdk && <span className={badge}>{sdk.filename} · {(sdk.bytes / 1024).toFixed(1)} KB</span>}
      </div>
      <p className={settingsNote}>All endpoints use the local workspace session cookie (`fubelt.ss`). GET requests create a session on first visit; write requests require it. Owner isolation is always derived server-side from the cookie.</p>
    </section>

    <section className={settingsPanel} aria-label="Interactive API explorer">
      <div className={settingsRow}>
        <h3 className={settingsHeading}>Interactive endpoint reference</h3>
        <input aria-label="Search API endpoints" className={`${settingsInput} [&:where(*,#tw-sheet-style)]:[flex:1] [&:where(*,#tw-sheet-style)]:[min-width:200px]`} placeholder="Search paths, methods, summaries…" value={search} onChange={event => setSearch(event.target.value)} />
        <select aria-label="Filter by tag" className={`${settingsInput} [&:where(*,#tw-sheet-style)]:[max-width:200px]`} value={tag} onChange={event => setTag(event.target.value)}>
          <option value="all">All tags</option>
          {(spec?.tags || []).map(item => <option key={item.name} value={item.name}>{item.name}</option>)}
        </select>
      </div>
      <div className={settingsStack}>
        {filtered.map(item => {
          const isOpen = expanded === item.key;
          return <article key={item.key} className="[&:where(*,#tw-sheet-style)]:[border:1px_solid_#26262b] [&:where(*,#tw-sheet-style)]:[border-radius:10px] [&:where(*,#tw-sheet-style)]:[background:#0c0c0f] [&:where(*,#tw-sheet-style)]:[overflow:hidden]">
            <button type="button" className="[&:where(*,#tw-sheet-style)]:[appearance:none] [&:where(*,#tw-sheet-style)]:[width:100%] [&:where(*,#tw-sheet-style)]:[display:flex] [&:where(*,#tw-sheet-style)]:[flex-wrap:wrap] [&:where(*,#tw-sheet-style)]:[gap:8px] [&:where(*,#tw-sheet-style)]:[align-items:center] [&:where(*,#tw-sheet-style)]:[padding:10px_12px] [&:where(*,#tw-sheet-style)]:[border:0] [&:where(*,#tw-sheet-style)]:[background:transparent] [&:where(*,#tw-sheet-style)]:[color:#eee] [&:where(*,#tw-sheet-style)]:[text-align:left] [&:where(*,#tw-sheet-style)]:[cursor:pointer]" aria-expanded={isOpen} onClick={() => setExpanded(isOpen ? '' : item.key)}>
              <span className={badge} style={{ color: METHOD_COLORS[item.method] || '#b7b7c0', borderColor: '#34343c', fontFamily: 'ui-monospace,monospace', fontWeight: 700 }}>{item.method.toUpperCase()}</span>
              <code className="[&:where(*,#tw-sheet-style)]:[font-family:ui-monospace,SFMono-Regular,Menlo,monospace] [&:where(*,#tw-sheet-style)]:[font-size:12.5px] [&:where(*,#tw-sheet-style)]:[color:#e6e6ea] [&:where(*,#tw-sheet-style)]:[overflow-wrap:anywhere]">{item.path}</code>
              <span className={`${settingsNote} [&:where(*,#tw-sheet-style)]:[flex:1] [&:where(*,#tw-sheet-style)]:[min-width:180px]`}>{item.operation.summary || ''}</span>
              <span className={settingsNote}>{isOpen ? 'Hide' : 'Details'}</span>
            </button>
            {isOpen && <div className="[&:where(*,#tw-sheet-style)]:[padding:0_12px_12px] [&:where(*,#tw-sheet-style)]:[border-top:1px_solid_#1f1f24]">
              {item.operation.description && <p className={settingsNote}>{item.operation.description}</p>}
              <div className={settingsRow}>
                {(item.operation.tags || []).map(name => <span key={name} className={badge}>{name}</span>)}
                {item.operation.parameters && item.operation.parameters.length > 0 && <span className={badge}>{item.operation.parameters.length} parameters</span>}
                {item.operation.requestBody && <span className={badge}>request body{item.operation.requestBody.required ? ' (required)' : ''}</span>}
              </div>
              {item.operation.parameters && item.operation.parameters.length > 0 && <pre className={preStyle}>{JSON.stringify(item.operation.parameters, null, 2)}</pre>}
              {item.operation.requestBody && <pre className={preStyle}>{JSON.stringify(item.operation.requestBody, null, 2)}</pre>}
              {item.operation.responses && <pre className={preStyle}>{JSON.stringify(item.operation.responses, null, 2)}</pre>}
            </div>}
          </article>;
        })}
        {filtered.length === 0 && <p className={settingsNote}>No endpoints match the current filter.</p>}
      </div>
    </section>

    <section className={settingsPanel} aria-label="TypeScript SDK quick start">
      <h3 className={settingsHeading}>Typed TypeScript SDK quick start</h3>
      <p className={settingsNote}>`GET /api/v1/sdk` returns a dependency-free `pagelm-sdk.ts` client with typed methods for providers, routing, budgets, cache, benchmarks, queue jobs, MCP servers, custom tools, plugins, workflows, and OpenAPI.</p>
      <pre className={preStyle}>{SDK_SNIPPET}</pre>
      {spec?.components?.schemas && <p className={settingsNote}>Component schemas included: {Object.keys(spec.components.schemas).join(', ')}.</p>}
    </section>
  </div>;
}
