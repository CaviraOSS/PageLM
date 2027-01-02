'use client';

import { useCallback, useEffect, useState } from 'react';
import {
  SettingsError, SettingsLoading, jsonPost, settingsButton, settingsHeading, settingsInput, settingsNote,
  settingsPanel, settingsPrimary, settingsRequest, settingsRow, settingsStack
} from '../../_components/ProviderSettings';
import { useWorkspace } from '../../_components/WorkspaceProvider';

type McpTool = { name: string; description: string; inputSchema: unknown };
type McpResource = { uri: string; name: string; description: string; mimeType: string | null };
type McpServer = { id: string; name: string; transport: 'stdio' | 'http' | 'sse'; command: string | null; args: string[]; url: string | null; enabled: boolean; tools: McpTool[]; resources: McpResource[]; env_keys: string[]; header_names: string[]; last_error: string | null; last_discovered_at: number | null };
type CustomTool = { id: string; name: string; description: string; kind: 'http' | 'template' | 'model'; input_schema: Record<string, unknown>; config: Record<string, unknown>; header_names: string[]; enabled: boolean };
type PluginRecord = { id: string; name: string; version: string; description: string; author: string | null; capabilities: string[]; enabled: boolean; revoked: boolean; installed_at: number; code_bytes: number; code_hash: string };

const badge = '[&:where(*,#tw-sheet-style)]:[display:inline-flex] [&:where(*,#tw-sheet-style)]:[align-items:center] [&:where(*,#tw-sheet-style)]:[padding:3px_7px] [&:where(*,#tw-sheet-style)]:[border-radius:999px] [&:where(*,#tw-sheet-style)]:[border:1px_solid_#2d2d33] [&:where(*,#tw-sheet-style)]:[font-size:11px] [&:where(*,#tw-sheet-style)]:[color:#b7b7c0]';
const fieldLabel = '[&:where(*,#tw-sheet-style)]:[display:grid] [&:where(*,#tw-sheet-style)]:[gap:5px] [&:where(*,#tw-sheet-style)]:[font-size:13px] [&:where(*,#tw-sheet-style)]:[color:#dedee2] [&:where(*,#tw-sheet-style)]:[min-width:0]';
const area = `${settingsInput} [&:where(*,#tw-sheet-style)]:[min-height:74px] [&:where(*,#tw-sheet-style)]:[resize:vertical] [&:where(*,#tw-sheet-style)]:[font-family:ui-monospace,SFMono-Regular,Menlo,monospace] [&:where(*,#tw-sheet-style)]:[font-size:12px]`;
const preStyle = `${settingsNote} [&:where(*,#tw-sheet-style)]:[max-height:220px] [&:where(*,#tw-sheet-style)]:[overflow:auto] [&:where(*,#tw-sheet-style)]:[padding:10px] [&:where(*,#tw-sheet-style)]:[border:1px_solid_#26262b] [&:where(*,#tw-sheet-style)]:[border-radius:8px] [&:where(*,#tw-sheet-style)]:[background:#08080a] [&:where(*,#tw-sheet-style)]:[font-family:ui-monospace,SFMono-Regular,Menlo,monospace] [&:where(*,#tw-sheet-style)]:[font-size:12px] [&:where(*,#tw-sheet-style)]:[white-space:pre-wrap]`;

const patchRequest = (data: object): RequestInit => ({ method: 'PATCH', headers: { 'content-type': 'application/json' }, body: JSON.stringify(data) });

const toolConfigDefaults: Record<CustomTool['kind'], string> = {
  template: JSON.stringify({ template: 'Key points for {{input.text}}:\n- Definition\n- Example\n- Exam tip' }, null, 2),
  http: JSON.stringify({ url: 'http://127.0.0.1:8787/tool', method: 'POST', body_template: '{"text":"{{input.text}}"}', timeout_ms: 15000 }, null, 2),
  model: JSON.stringify({ prompt_template: 'You are a concise study coach. Return clear exam-focused notes.', topic_template: '{{input.text}}', task: 'study' }, null, 2)
};

const samplePlugins = [
  {
    label: 'Source Insight (read:sources)',
    manifest: { id: 'source-insight', name: 'Source Insight', version: '1.0.0', description: 'Lists recent library sources with revision and text preview.', author: 'community', permissions: { capabilities: ['read:sources', 'network:none'] } },
    code: `function run(input, context) {
  const items = context.sources ? context.sources.items : [];
  return {
    message: input && typeof input.message === 'string' ? input.message : 'Source index ready',
    count: items.length,
    sources: items.slice(0, 8).map(function (item) {
      return { filename: item.filename, revision: item.revision, preview: String(item.textPreview || '').slice(0, 140) };
    })
  };
}`
  },
  {
    label: 'Note Writer (read:sources + write:notes)',
    manifest: { id: 'note-writer', name: 'Note Writer', version: '1.0.0', description: 'Creates a SmartNotes document from the first library source.', author: 'community', permissions: { capabilities: ['read:sources', 'write:notes', 'network:none'] } },
    code: `function run(input, context) {
  const items = context.sources ? context.sources.items : [];
  const first = items[0];
  const sourceName = first ? first.filename : 'your library';
  const preview = first ? String(first.textPreview || '').slice(0, 600) : 'Study the key concepts and add one worked example.';
  const title = input && typeof input.title === 'string' ? input.title : 'Plugin Study Note';
  return {
    summary: 'Built from ' + sourceName,
    actions: [{
      type: 'note',
      title: title,
      content: 'Generated from ' + sourceName + '.\\n\\n' + preview + '\\n\\nReview this material and write one recall question per section.'
    }]
  };
}`
  },
  {
    label: 'Planner Digest (read:planner)',
    manifest: { id: 'planner-digest', name: 'Planner Digest', version: '1.0.0', description: 'Summarizes upcoming planner tasks.', author: 'community', permissions: { capabilities: ['read:planner', 'network:none'] } },
    code: `function run(_input, context) {
  const tasks = context.planner ? context.planner.tasks : [];
  const routines = context.planner ? context.planner.routines : [];
  return {
    tasks: tasks.length,
    routines: routines.length,
    next: tasks.slice(0, 5).map(function (task) { return task.title + ' (' + task.status + ')'; })
  };
}`
  }
];

export function DeveloperTab() {
  const { toast } = useWorkspace();
  const [section, setSection] = useState<'mcp' | 'tools' | 'plugins'>('mcp');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState('');

  const [servers, setServers] = useState<McpServer[]>([]);
  const [mcpForm, setMcpForm] = useState({ name: '', transport: 'http' as 'stdio' | 'http' | 'sse', command: '', args: '', url: '', envJson: '', headersJson: '' });
  const [mcpInvoke, setMcpInvoke] = useState<Record<string, { tool: string; args: string; result: string; error: string; busy: boolean }>>({});

  const [tools, setTools] = useState<CustomTool[]>([]);
  const [invocations, setInvocations] = useState<Array<{ at: number; kind: string; name: string; ok: boolean; duration_ms: number; error: string | null }>>([]);
  const [toolForm, setToolForm] = useState({ name: '', description: '', kind: 'template' as CustomTool['kind'], configJson: toolConfigDefaults.template, inputSchemaJson: '{\n  "type": "object",\n  "properties": {\n    "text": { "type": "string", "description": "Input text" }\n  },\n  "required": ["text"]\n}' });
  const [toolRun, setToolRun] = useState<Record<string, { input: string; result: string; error: string; busy: boolean }>>({});

  const [plugins, setPlugins] = useState<PluginRecord[]>([]);
  const [pluginForm, setPluginForm] = useState({ manifestJson: JSON.stringify(samplePlugins[0].manifest, null, 2), code: samplePlugins[0].code });
  const [pluginRun, setPluginRun] = useState<Record<string, { input: string; result: string; error: string; busy: boolean }>>({});

  const loadAll = useCallback(async () => {
    setLoading(true);
    setError('');
    const [mcpRes, toolsRes, pluginsRes] = await Promise.allSettled([
      settingsRequest<{ servers: McpServer[] }>('/api/v1/mcp', 'Could not load MCP servers.'),
      settingsRequest<{ tools: CustomTool[]; invocations: Array<{ at: number; kind: string; name: string; ok: boolean; duration_ms: number; error: string | null }> }>('/api/v1/tools', 'Could not load custom tools.'),
      settingsRequest<{ plugins: PluginRecord[] }>('/api/v1/plugins', 'Could not load plugins.')
    ]);
    const failures: string[] = [];
    if (mcpRes.status === 'fulfilled') setServers(mcpRes.value.servers || []); else failures.push(mcpRes.reason instanceof Error ? mcpRes.reason.message : 'MCP load failed');
    if (toolsRes.status === 'fulfilled') { setTools(toolsRes.value.tools || []); setInvocations(toolsRes.value.invocations || []); } else failures.push(toolsRes.reason instanceof Error ? toolsRes.reason.message : 'tools load failed');
    if (pluginsRes.status === 'fulfilled') setPlugins(pluginsRes.value.plugins || []); else failures.push(pluginsRes.reason instanceof Error ? pluginsRes.reason.message : 'plugins load failed');
    setError(failures.join(' · '));
    setLoading(false);
  }, []);

  useEffect(() => { void loadAll(); }, [loadAll]);

  async function registerMcp() {
    if (busy) return;
    setBusy('mcp-create');
    setError('');
    try {
      const body: Record<string, unknown> = { name: mcpForm.name.trim(), transport: mcpForm.transport };
      if (mcpForm.transport === 'stdio') {
        body.command = mcpForm.command.trim();
        const argsRaw = mcpForm.args.trim();
        body.args = argsRaw ? (argsRaw.startsWith('[') ? JSON.parse(argsRaw) : argsRaw.split(/\s+/)) : [];
      } else {
        body.url = mcpForm.url.trim();
      }
      if (mcpForm.envJson.trim()) body.env = JSON.parse(mcpForm.envJson);
      if (mcpForm.headersJson.trim()) body.headers = JSON.parse(mcpForm.headersJson);
      const server = await settingsRequest<McpServer>('/api/v1/mcp', 'Could not register MCP server.', jsonPost(body));
      setServers(current => [...current, server]);
      setMcpForm({ name: '', transport: mcpForm.transport, command: '', args: '', url: '', envJson: '', headersJson: '' });
      toast('MCP server registered.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not register MCP server.');
    } finally { setBusy(''); }
  }

  async function mcpAction(id: string, action: 'discover' | 'toggle' | 'delete', enabled?: boolean) {
    if (busy) return;
    setBusy(`mcp-${action}-${id}`);
    setError('');
    try {
      if (action === 'discover') {
        const result = await settingsRequest<{ server: McpServer }>(`/api/v1/mcp/${id}`, 'MCP discovery failed.', jsonPost({ action: 'discover' }));
        setServers(current => current.map(server => server.id === id ? result.server : server));
        toast('MCP tools discovered.');
      } else if (action === 'toggle') {
        const server = await settingsRequest<McpServer>(`/api/v1/mcp/${id}`, 'Could not update MCP server.', patchRequest({ enabled: Boolean(enabled) }));
        setServers(current => current.map(item => item.id === id ? server : item));
      } else {
        await settingsRequest(`/api/v1/mcp/${id}`, 'Could not delete MCP server.', { method: 'DELETE' });
        setServers(current => current.filter(item => item.id !== id));
        toast('MCP server removed.');
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'MCP server request failed.');
    } finally { setBusy(''); }
  }

  async function invokeMcp(serverId: string, tool: string, argsText: string) {
    if (!tool) return;
    setMcpInvoke(current => ({ ...current, [serverId]: { tool, args: argsText, busy: true, error: '', result: '' } }));
    try {
      const args = argsText.trim() ? JSON.parse(argsText) : {};
      const result = await settingsRequest(`/api/v1/mcp/${serverId}`, 'MCP tool invocation failed.', jsonPost({ action: 'invoke', tool, arguments: args }));
      setMcpInvoke(current => ({ ...current, [serverId]: { tool, args: argsText, busy: false, error: '', result: JSON.stringify(result, null, 2) } }));
    } catch (err) {
      setMcpInvoke(current => ({ ...current, [serverId]: { tool, args: argsText, busy: false, result: '', error: err instanceof Error ? err.message : 'Invocation failed.' } }));
    }
  }

  async function createTool() {
    if (busy) return;
    setBusy('tool-create');
    setError('');
    try {
      const body = {
        name: toolForm.name.trim(),
        description: toolForm.description.trim(),
        kind: toolForm.kind,
        config: JSON.parse(toolForm.configJson),
        inputSchema: toolForm.inputSchemaJson.trim() ? JSON.parse(toolForm.inputSchemaJson) : {}
      };
      const tool = await settingsRequest<CustomTool>('/api/v1/tools', 'Could not create custom tool.', jsonPost(body));
      setTools(current => [...current, tool]);
      setToolForm(current => ({ ...current, name: '', description: '' }));
      toast('Custom tool registered.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not create custom tool.');
    } finally { setBusy(''); }
  }

  async function toolAction(id: string, action: 'toggle' | 'delete', enabled?: boolean) {
    if (busy) return;
    setBusy(`tool-${action}-${id}`);
    setError('');
    try {
      if (action === 'toggle') {
        const tool = await settingsRequest<CustomTool>(`/api/v1/tools/${id}`, 'Could not update custom tool.', patchRequest({ enabled: Boolean(enabled) }));
        setTools(current => current.map(item => item.id === id ? tool : item));
      } else {
        await settingsRequest(`/api/v1/tools/${id}`, 'Could not delete custom tool.', { method: 'DELETE' });
        setTools(current => current.filter(item => item.id !== id));
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Custom tool request failed.');
    } finally { setBusy(''); }
  }

  async function invokeCustomTool(id: string, inputText: string) {
    setToolRun(current => ({ ...current, [id]: { input: inputText, busy: true, error: '', result: '' } }));
    try {
      const input = inputText.trim() ? JSON.parse(inputText) : {};
      const result = await settingsRequest(`/api/v1/tools/${id}`, 'Custom tool invocation failed.', jsonPost({ input }));
      setToolRun(current => ({ ...current, [id]: { input: inputText, busy: false, error: '', result: JSON.stringify(result, null, 2) } }));
    } catch (err) {
      setToolRun(current => ({ ...current, [id]: { input: inputText, busy: false, result: '', error: err instanceof Error ? err.message : 'Invocation failed.' } }));
    }
  }

  async function installPlugin() {
    if (busy) return;
    setBusy('plugin-install');
    setError('');
    try {
      const manifest = JSON.parse(pluginForm.manifestJson);
      const plugin = await settingsRequest<PluginRecord>('/api/v1/plugins', 'Could not install plugin.', jsonPost({ manifest, code: pluginForm.code }));
      setPlugins(current => [plugin, ...current.filter(item => item.id !== plugin.id)]);
      toast('Plugin installed (disabled by default).');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not install plugin.');
    } finally { setBusy(''); }
  }

  async function pluginAction(id: string, action: 'enable' | 'disable' | 'revoke' | 'delete') {
    if (busy) return;
    setBusy(`plugin-${action}-${id}`);
    setError('');
    try {
      if (action === 'delete') {
        await settingsRequest(`/api/v1/plugins/${id}`, 'Could not uninstall plugin.', { method: 'DELETE' });
        setPlugins(current => current.filter(item => item.id !== id));
      } else {
        const patch = action === 'revoke' ? { revoke: true } : { enabled: action === 'enable' };
        const plugin = await settingsRequest<PluginRecord>(`/api/v1/plugins/${id}`, 'Could not update plugin.', patchRequest(patch));
        setPlugins(current => current.map(item => item.id === id ? plugin : item));
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Plugin request failed.');
    } finally { setBusy(''); }
  }

  async function runPlugin(id: string, inputText: string) {
    setPluginRun(current => ({ ...current, [id]: { input: inputText, busy: true, error: '', result: '' } }));
    try {
      const input = inputText.trim() ? JSON.parse(inputText) : {};
      const result = await settingsRequest(`/api/v1/plugins/${id}`, 'Plugin execution failed.', jsonPost({ input }));
      setPluginRun(current => ({ ...current, [id]: { input: inputText, busy: false, error: '', result: JSON.stringify(result, null, 2) } }));
    } catch (err) {
      setPluginRun(current => ({ ...current, [id]: { input: inputText, busy: false, result: '', error: err instanceof Error ? err.message : 'Plugin execution failed.' } }));
    }
  }

  if (loading && !servers.length && !tools.length && !plugins.length) return <div className={settingsPanel}><SettingsLoading>Loading MCP servers, tools, and plugins…</SettingsLoading></div>;

  return <div className={settingsStack}>
    <div className={settingsRow}>
      {(['mcp', 'tools', 'plugins'] as const).map(item => <button key={item} type="button" className={settingsButton} aria-pressed={section === item} onClick={() => setSection(item)}>
        {item === 'mcp' ? `MCP Servers (${servers.length})` : item === 'tools' ? `Custom Tools (${tools.length})` : `Plugins (${plugins.length})`}
      </button>)}
    </div>
    {error && <SettingsError error={error} retry={() => { void loadAll(); }} />}

    {section === 'mcp' && <div className={settingsStack}>
      <section className={settingsPanel} aria-label="Register MCP server">
        <h2 className={settingsHeading}>Model Context Protocol servers</h2>
        <p className={settingsNote}>Register stdio, HTTP, or SSE MCP servers. Stdio commands are allowlisted (npx, node, python, uvx, docker, deno, bun) and run without a shell; HTTP/SSE endpoints block private networks and metadata hosts (SSRF guard). Headers and env secrets are encrypted at rest and never returned.</p>
        <div className="[&:where(*,#tw-sheet-style)]:[display:grid] [&:where(*,#tw-sheet-style)]:[grid-template-columns:repeat(auto-fit,minmax(min(100%,200px),1fr))] [&:where(*,#tw-sheet-style)]:[gap:10px]">
          <label className={fieldLabel}>Name<input className={settingsInput} value={mcpForm.name} placeholder="Local filesystem MCP" onChange={event => setMcpForm(current => ({ ...current, name: event.target.value }))} /></label>
          <label className={fieldLabel}>Transport<select className={settingsInput} value={mcpForm.transport} onChange={event => setMcpForm(current => ({ ...current, transport: event.target.value as typeof current.transport }))}><option value="http">HTTP (streamable)</option><option value="sse">SSE</option><option value="stdio">stdio</option></select></label>
          {mcpForm.transport === 'stdio' ? <>
            <label className={fieldLabel}>Command<input className={settingsInput} value={mcpForm.command} placeholder="npx" onChange={event => setMcpForm(current => ({ ...current, command: event.target.value }))} /></label>
            <label className={fieldLabel}>Args (space-separated or JSON array)<input className={settingsInput} value={mcpForm.args} placeholder="-y @modelcontextprotocol/server-filesystem /tmp" onChange={event => setMcpForm(current => ({ ...current, args: event.target.value }))} /></label>
          </> : <label className={fieldLabel}>Endpoint URL<input className={settingsInput} type="url" value={mcpForm.url} placeholder="http://127.0.0.1:3001/mcp or https://example.com/mcp" onChange={event => setMcpForm(current => ({ ...current, url: event.target.value }))} /></label>}
        </div>
        <details className={settingsStack}>
          <summary className={settingsNote}>Optional env and headers (JSON)</summary>
          <div className="[&:where(*,#tw-sheet-style)]:[display:grid] [&:where(*,#tw-sheet-style)]:[grid-template-columns:repeat(auto-fit,minmax(min(100%,240px),1fr))] [&:where(*,#tw-sheet-style)]:[gap:10px]">
            <label className={fieldLabel}>Environment JSON<textarea className={area} value={mcpForm.envJson} placeholder='{"GITHUB_TOKEN":"..."}' onChange={event => setMcpForm(current => ({ ...current, envJson: event.target.value }))} /></label>
            <label className={fieldLabel}>Headers JSON<textarea className={area} value={mcpForm.headersJson} placeholder='{"Authorization":"Bearer ..."}' onChange={event => setMcpForm(current => ({ ...current, headersJson: event.target.value }))} /></label>
          </div>
        </details>
        <div className={settingsRow}>
          <button type="button" className={settingsPrimary} onClick={() => void registerMcp()} disabled={busy === 'mcp-create' || !mcpForm.name.trim() || (mcpForm.transport === 'stdio' ? !mcpForm.command.trim() : !mcpForm.url.trim())}>{busy === 'mcp-create' ? 'Registering…' : 'Register MCP server'}</button>
        </div>
      </section>
      {servers.map(server => {
        const invoke = mcpInvoke[server.id];
        return <section key={server.id} className={settingsPanel} aria-label={`MCP server ${server.name}`}>
          <div className={settingsRow}>
            <strong className="[&:where(*,#tw-sheet-style)]:[font-size:14px]">{server.name}</strong>
            <span className={badge}>{server.transport}</span>
            <span className={badge} style={{ color: server.enabled ? '#8fe3b0' : '#8a8a94' }}>{server.enabled ? 'enabled' : 'disabled'}</span>
            {server.command && <span className={badge}>{server.command}</span>}
            {server.url && <span className={badge}>{server.url}</span>}
            {server.env_keys.length > 0 && <span className={badge}>env: {server.env_keys.join(', ')}</span>}
            {server.header_names.length > 0 && <span className={badge}>headers: {server.header_names.join(', ')}</span>}
            <button type="button" className={settingsButton} onClick={() => void mcpAction(server.id, 'discover')} disabled={!!busy || !server.enabled}>{busy === `mcp-discover-${server.id}` ? 'Discovering…' : 'Discover tools'}</button>
            <button type="button" className={settingsButton} onClick={() => void mcpAction(server.id, 'toggle', !server.enabled)} disabled={!!busy}>{server.enabled ? 'Disable' : 'Enable'}</button>
            <button type="button" className={settingsButton} onClick={() => void mcpAction(server.id, 'delete')} disabled={!!busy}>Delete</button>
          </div>
          {server.last_error && <p className={`${settingsNote} [&:where(*,#tw-sheet-style)]:[color:#ffb4b4]`} role="alert">{server.last_error}</p>}
          <p className={settingsNote}>{server.tools.length} tools · {server.resources.length} resources{server.last_discovered_at ? ` · discovered ${new Date(server.last_discovered_at).toLocaleString()}` : ' · not discovered yet'}</p>
          {server.tools.length > 0 && <div className={settingsStack}>
            <div className={settingsRow}>
              <select aria-label={`${server.name} tool`} className={`${settingsInput} [&:where(*,#tw-sheet-style)]:[max-width:260px]`} value={invoke?.tool || server.tools[0].name} onChange={event => setMcpInvoke(current => ({ ...current, [server.id]: { tool: event.target.value, args: current[server.id]?.args || '{}', result: current[server.id]?.result || '', error: current[server.id]?.error || '', busy: false } }))}>
                {server.tools.map(tool => <option key={tool.name} value={tool.name}>{tool.name}</option>)}
              </select>
              <input aria-label={`${server.name} arguments JSON`} className={`${settingsInput} [&:where(*,#tw-sheet-style)]:[flex:1] [&:where(*,#tw-sheet-style)]:[min-width:180px]`} value={invoke?.args ?? '{}'} placeholder='{"path":"/tmp"}' onChange={event => setMcpInvoke(current => ({ ...current, [server.id]: { tool: current[server.id]?.tool || server.tools[0].name, args: event.target.value, result: current[server.id]?.result || '', error: current[server.id]?.error || '', busy: false } }))} />
              <button type="button" className={settingsButton} disabled={invoke?.busy || !server.enabled} onClick={() => void invokeMcp(server.id, invoke?.tool || server.tools[0].name, invoke?.args ?? '{}')}>{invoke?.busy ? 'Invoking…' : 'Invoke tool'}</button>
            </div>
            {server.tools.slice(0, 8).map(tool => <p key={tool.name} className={settingsNote}><strong>{tool.name}</strong> — {tool.description || 'No description'}</p>)}
            {invoke?.error && <p className={`${settingsNote} [&:where(*,#tw-sheet-style)]:[color:#ffb4b4]`} role="alert">{invoke.error}</p>}
            {invoke?.result && <pre className={preStyle}>{invoke.result.slice(0, 5000)}</pre>}
          </div>}
          {server.resources.length > 0 && <p className={settingsNote}>Resources: {server.resources.slice(0, 6).map(item => item.uri).join(', ')}</p>}
        </section>;
      })}
    </div>}

    {section === 'tools' && <div className={settingsStack}>
      <section className={settingsPanel} aria-label="Register custom tool">
        <h2 className={settingsHeading}>Custom tool registry</h2>
        <p className={settingsNote}>Register deterministic template tools, SSRF-guarded HTTP tools, or model-backed prompt tools with JSON-schema input validation. Outbound HTTP headers are encrypted at rest.</p>
        <div className="[&:where(*,#tw-sheet-style)]:[display:grid] [&:where(*,#tw-sheet-style)]:[grid-template-columns:repeat(auto-fit,minmax(min(100%,200px),1fr))] [&:where(*,#tw-sheet-style)]:[gap:10px]">
          <label className={fieldLabel}>Name<input className={settingsInput} value={toolForm.name} placeholder="Concept formatter" onChange={event => setToolForm(current => ({ ...current, name: event.target.value }))} /></label>
          <label className={fieldLabel}>Kind<select className={settingsInput} value={toolForm.kind} onChange={event => { const kind = event.target.value as CustomTool['kind']; setToolForm(current => ({ ...current, kind, configJson: toolConfigDefaults[kind] })); }}><option value="template">Template (deterministic)</option><option value="http">HTTP request</option><option value="model">Model prompt</option></select></label>
          <label className={fieldLabel}>Description<input className={settingsInput} value={toolForm.description} placeholder="What this tool does" onChange={event => setToolForm(current => ({ ...current, description: event.target.value }))} /></label>
        </div>
        <div className="[&:where(*,#tw-sheet-style)]:[display:grid] [&:where(*,#tw-sheet-style)]:[grid-template-columns:repeat(auto-fit,minmax(min(100%,260px),1fr))] [&:where(*,#tw-sheet-style)]:[gap:10px]">
          <label className={fieldLabel}>Config JSON<textarea className={area} value={toolForm.configJson} onChange={event => setToolForm(current => ({ ...current, configJson: event.target.value }))} /></label>
          <label className={fieldLabel}>Input schema JSON<textarea className={area} value={toolForm.inputSchemaJson} onChange={event => setToolForm(current => ({ ...current, inputSchemaJson: event.target.value }))} /></label>
        </div>
        <div className={settingsRow}>
          <button type="button" className={settingsPrimary} onClick={() => void createTool()} disabled={busy === 'tool-create' || !toolForm.name.trim()}>{busy === 'tool-create' ? 'Registering…' : 'Register custom tool'}</button>
        </div>
      </section>
      {tools.map(tool => {
        const run = toolRun[tool.id];
        return <section key={tool.id} className={settingsPanel} aria-label={`Custom tool ${tool.name}`}>
          <div className={settingsRow}>
            <strong className="[&:where(*,#tw-sheet-style)]:[font-size:14px]">{tool.name}</strong>
            <span className={badge}>{tool.kind}</span>
            <span className={badge} style={{ color: tool.enabled ? '#8fe3b0' : '#8a8a94' }}>{tool.enabled ? 'enabled' : 'disabled'}</span>
            {tool.header_names.length > 0 && <span className={badge}>headers: {tool.header_names.join(', ')}</span>}
            <button type="button" className={settingsButton} onClick={() => void toolAction(tool.id, 'toggle', !tool.enabled)} disabled={!!busy}>{tool.enabled ? 'Disable' : 'Enable'}</button>
            <button type="button" className={settingsButton} onClick={() => void toolAction(tool.id, 'delete')} disabled={!!busy}>Delete</button>
          </div>
          {tool.description && <p className={settingsNote}>{tool.description}</p>}
          <div className={settingsRow}>
            <input aria-label={`${tool.name} input JSON`} className={`${settingsInput} [&:where(*,#tw-sheet-style)]:[flex:1] [&:where(*,#tw-sheet-style)]:[min-width:200px]`} value={run?.input ?? '{"text":"Photosynthesis converts light energy into chemical energy."}'} onChange={event => setToolRun(current => ({ ...current, [tool.id]: { input: event.target.value, result: current[tool.id]?.result || '', error: current[tool.id]?.error || '', busy: false } }))} />
            <button type="button" className={settingsButton} disabled={run?.busy || !tool.enabled} onClick={() => void invokeCustomTool(tool.id, run?.input ?? '{"text":"Photosynthesis converts light energy into chemical energy."}')}>{run?.busy ? 'Running…' : 'Run tool'}</button>
          </div>
          {run?.error && <p className={`${settingsNote} [&:where(*,#tw-sheet-style)]:[color:#ffb4b4]`} role="alert">{run.error}</p>}
          {run?.result && <pre className={preStyle}>{run.result.slice(0, 5000)}</pre>}
        </section>;
      })}
      {invocations.length > 0 && <section className={settingsPanel} aria-label="Recent tool invocations">
        <h3 className={settingsHeading}>Recent invocations</h3>
        <pre className={preStyle}>{invocations.slice(0, 12).map(item => `${new Date(item.at).toLocaleString()} · ${item.kind} · ${item.name} · ${item.ok ? 'ok' : 'failed'} · ${item.duration_ms}ms${item.error ? ` · ${item.error}` : ''}`).join('\n')}</pre>
      </section>}
    </div>}

    {section === 'plugins' && <div className={settingsStack}>
      <section className={settingsPanel} aria-label="Install community plugin">
        <h2 className={settingsHeading}>Permissioned community plugins</h2>
        <p className={settingsNote}>Plugins run inside a restricted JS sandbox with an explicit capability manifest (`read:sources`, `write:notes`, `read:planner`, `network:none`). Node process, filesystem, module loading, and network access are forbidden. Installed plugins start disabled; you can enable, disable, revoke, or uninstall each one.</p>
        <div className={settingsRow}>
          {samplePlugins.map(sample => <button key={sample.manifest.id} type="button" className={settingsButton} onClick={() => setPluginForm({ manifestJson: JSON.stringify(sample.manifest, null, 2), code: sample.code })}>{sample.label}</button>)}
        </div>
        <div className="[&:where(*,#tw-sheet-style)]:[display:grid] [&:where(*,#tw-sheet-style)]:[grid-template-columns:repeat(auto-fit,minmax(min(100%,280px),1fr))] [&:where(*,#tw-sheet-style)]:[gap:10px]">
          <label className={fieldLabel}>Manifest JSON<textarea className={area} value={pluginForm.manifestJson} onChange={event => setPluginForm(current => ({ ...current, manifestJson: event.target.value }))} /></label>
          <label className={fieldLabel}>Plugin code (define `function run(input, context)`)<textarea className={`${area} [&:where(*,#tw-sheet-style)]:[min-height:170px]`} value={pluginForm.code} onChange={event => setPluginForm(current => ({ ...current, code: event.target.value }))} /></label>
        </div>
        <div className={settingsRow}>
          <button type="button" className={settingsPrimary} onClick={() => void installPlugin()} disabled={busy === 'plugin-install'}>{busy === 'plugin-install' ? 'Installing…' : 'Install plugin'}</button>
        </div>
      </section>
      {plugins.map(plugin => {
        const run = pluginRun[plugin.id];
        return <section key={plugin.id} className={settingsPanel} aria-label={`Plugin ${plugin.name}`}>
          <div className={settingsRow}>
            <strong className="[&:where(*,#tw-sheet-style)]:[font-size:14px]">{plugin.name}</strong>
            <span className={badge}>v{plugin.version}</span>
            {plugin.author && <span className={badge}>{plugin.author}</span>}
            <span className={badge} style={{ color: plugin.revoked ? '#ff9b9b' : plugin.enabled ? '#8fe3b0' : '#8a8a94' }}>{plugin.revoked ? 'revoked' : plugin.enabled ? 'enabled' : 'disabled'}</span>
            {plugin.capabilities.map(capability => <span key={capability} className={badge}>{capability}</span>)}
            {!plugin.revoked && <button type="button" className={settingsButton} onClick={() => void pluginAction(plugin.id, plugin.enabled ? 'disable' : 'enable')} disabled={!!busy}>{plugin.enabled ? 'Disable' : 'Enable'}</button>}
            {!plugin.revoked && <button type="button" className={settingsButton} onClick={() => void pluginAction(plugin.id, 'revoke')} disabled={!!busy}>Revoke</button>}
            <button type="button" className={settingsButton} onClick={() => void pluginAction(plugin.id, 'delete')} disabled={!!busy}>Uninstall</button>
          </div>
          {plugin.description && <p className={settingsNote}>{plugin.description}</p>}
          <p className={settingsNote}>{plugin.code_bytes} bytes · sha256 {plugin.code_hash} · installed {new Date(plugin.installed_at).toLocaleString()}</p>
          <div className={settingsRow}>
            <input aria-label={`${plugin.name} input JSON`} className={`${settingsInput} [&:where(*,#tw-sheet-style)]:[flex:1] [&:where(*,#tw-sheet-style)]:[min-width:200px]`} value={run?.input ?? '{}'} onChange={event => setPluginRun(current => ({ ...current, [plugin.id]: { input: event.target.value, result: current[plugin.id]?.result || '', error: current[plugin.id]?.error || '', busy: false } }))} />
            <button type="button" className={settingsButton} disabled={run?.busy || !plugin.enabled || plugin.revoked} onClick={() => void runPlugin(plugin.id, run?.input ?? '{}')}>{run?.busy ? 'Running…' : 'Run plugin'}</button>
          </div>
          {plugin.revoked && <p className={settingsNote}>This plugin is revoked and cannot run. Reinstall it to restore trust.</p>}
          {run?.error && <p className={`${settingsNote} [&:where(*,#tw-sheet-style)]:[color:#ffb4b4]`} role="alert">{run.error}</p>}
          {run?.result && <pre className={preStyle}>{run.result.slice(0, 5000)}</pre>}
        </section>;
      })}
    </div>}
  </div>;
}
