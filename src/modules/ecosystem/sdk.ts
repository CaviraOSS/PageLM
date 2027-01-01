export const SDK_FILENAME = 'pagelm-sdk.ts';

const SOURCE = `/**
 * PageLM TypeScript SDK (generated).
 * Works with any PageLM server over HTTP using the local workspace session cookie.
 * Every method resolves the \`data\` payload from the server response envelope.
 */

export type JsonValue = string | number | boolean | null | JsonValue[] | { [key: string]: JsonValue };
export type TaskCategory = 'chat' | 'smartnotes' | 'research' | 'exams' | 'study' | 'embeddings' | 'automation';
export type QueueStatus = 'queued' | 'running' | 'completed' | 'failed' | 'cancelled' | 'paused';
export type PluginCapability = 'read:sources' | 'write:notes' | 'read:planner' | 'network:none';
export type WorkflowNodeType = 'ingest_source' | 'extract_concepts' | 'generate_smartnotes' | 'create_flashcards' | 'schedule_planner' | 'model' | 'template' | 'tool';

export interface PageLMClientOptions {
  baseUrl?: string;
  cookie?: string;
  headers?: Record<string, string>;
  fetch?: typeof fetch;
}

export interface ApiErrorBody {
  success?: boolean;
  ok?: boolean;
  message?: string;
  error?: string;
}

export class PageLMError extends Error {
  constructor(message: string, readonly status: number, readonly body: unknown) {
    super(message);
    this.name = 'PageLMError';
  }
}

export interface CredentialInput { provider: string; apiKey: string; keyName?: string; }
export interface CredentialOverview {
  generatedAt: number;
  vault: { algorithm: string; keySource: string; entries: number; migratedPlaintextEntries: boolean };
  providers: Array<{ id: string; label: string; keyRequired: boolean; configured: boolean; source: 'vault' | 'environment' | 'none'; encryptedAtRest: boolean; keys: Array<{ name: string; configured: boolean; source: string; encryptedAtRest: boolean }> }>;
}

export interface ProviderHealthSnapshot {
  generated_at: number;
  active_provider: string | null;
  active_model: string | null;
  configured_providers: number;
  providers: Array<{ id: string; label: string; configured: boolean; default_model: string | null; open: boolean; status: string; score: number; error_rate: number; avg_latency_ms: number | null; models: Array<Record<string, unknown>> }>;
}

export interface RoutingCandidate {
  provider: string;
  provider_label: string;
  model: string;
  local: boolean;
  hosted: boolean;
  score: number;
  reason: string;
  cost_per_million_usd: number;
  circuit: { open: boolean; status: string; score: number; retry_at: number | null };
  capabilities: string[];
  context_window: number;
}

export interface RoutingPreview {
  task: TaskCategory | string;
  generated_at: number;
  policy: Record<string, unknown>;
  candidates: RoutingCandidate[];
  filtered: Array<{ provider: string; model: string; reason: string }>;
}

export interface BudgetRule { cap_usd: number; warn_percent: number; action: 'downgrade' | 'stop' | 'warn'; period: 'daily' | 'monthly' | 'total'; }
export interface PolicyPatch {
  fallback_order?: Array<{ provider: string; model?: string }>;
  max_fallbacks?: number;
  cost_aware?: boolean;
  hybrid?: { mode?: 'auto' | 'local_first' | 'cloud_first' | 'privacy_lock'; local_providers?: string[]; cloud_providers?: string[]; embeddings_local?: boolean; sensitive_tasks_local?: boolean };
  budgets?: { enabled?: boolean; default_cap_usd?: number; warn_percent?: number; action?: BudgetRule['action']; period?: BudgetRule['period']; tasks?: Record<string, BudgetRule | null> };
  cache?: { enabled?: boolean; ttl_seconds?: number; max_entries?: number };
}

export interface BudgetStatus {
  generated_at: number;
  enabled: boolean;
  total: { spent_usd: number; cap_usd: number; period: string; percent: number; state: string };
  tasks: Array<{ task: string; cap_usd: number; warn_percent: number; action: string; period: string; spent_usd: number; remaining_usd: number; percent: number; state: string; requests: number }>;
  recent: Array<{ task: string; provider: string; model: string; cost_usd: number; at: number; source: string }>;
}

export interface BenchmarkModelInput { provider: string; model: string; }
export interface BenchmarkInput { prompt: string; topic?: string; task?: TaskCategory; schema?: Record<string, unknown>; models: BenchmarkModelInput[]; }
export interface BenchmarkResult {
  provider: string; provider_label: string; model: string; ok: boolean; content: string | null; error: string | null;
  latency_ms: number; input_tokens: number; output_tokens: number; total_tokens: number; estimated_cost_usd: number;
  local: boolean; quality: { score: number; label: string; notes: string[] }; capabilities: string[]; context_window: number;
}
export interface BenchmarkRun {
  id: string; ran_at: number; task: string; prompt_preview: string; results: BenchmarkResult[];
  winner: { provider: string; model: string; score: number; latency_ms: number } | null;
  summary: { models: number; succeeded: number; failed: number; fastest: unknown; cheapest: unknown; best_quality: unknown };
}

export interface EnqueueInput { prompt: string; topic?: string; task?: TaskCategory; provider?: string; model?: string; schema?: Record<string, unknown>; options?: Record<string, unknown>; }
export interface QueueJob {
  id: string; task: string; provider: string | null; model: string | null; prompt: string; prompt_preview: string; topic: string;
  status: QueueStatus; progress: number; partial: string; result: Record<string, unknown> | null; error: string | null;
  attempts: number; max_attempts: number; resumable: boolean; created_at: number; updated_at: number; started_at: number | null; finished_at: number | null;
}

export interface McpServerInput { name: string; transport: 'stdio' | 'http' | 'sse'; command?: string; args?: string[]; url?: string; env?: Record<string, string>; headers?: Record<string, string>; }
export interface McpServer {
  id: string; name: string; transport: 'stdio' | 'http' | 'sse'; command: string | null; args: string[]; url: string | null;
  enabled: boolean; tools: Array<{ name: string; description: string; inputSchema: unknown }>; resources: Array<{ uri: string; name: string; description: string; mimeType: string | null }>;
  env_keys: string[]; header_names: string[]; last_error: string | null; last_discovered_at: number | null; created_at: number; updated_at: number;
}

export interface CustomToolInput { name: string; description?: string; kind: 'http' | 'template' | 'model'; inputSchema?: Record<string, unknown>; config: Record<string, unknown>; }
export interface CustomTool {
  id: string; name: string; description: string; kind: 'http' | 'template' | 'model'; input_schema: Record<string, unknown>;
  config: Record<string, unknown>; header_names: string[]; enabled: boolean; created_at: number; updated_at: number;
}

export interface PluginManifestInput {
  id: string; name: string; version: string; description?: string; author?: string;
  permissions: { capabilities: PluginCapability[] };
}
export interface PluginRecord {
  id: string; name: string; version: string; description: string; author: string | null; manifest: PluginManifestInput;
  capabilities: PluginCapability[]; enabled: boolean; revoked: boolean; installed_at: number; updated_at: number; code_bytes: number; code_hash: string;
}

export interface WorkflowNode { id: string; type: WorkflowNodeType; label: string; x: number; y: number; config: Record<string, unknown>; }
export interface WorkflowEdge { id: string; from: string; to: string; }
export interface WorkflowDefinition { id?: string; name: string; description?: string; nodes: WorkflowNode[]; edges: WorkflowEdge[]; created_at?: number; updated_at?: number; }
export interface WorkflowNodeState { node_id: string; type: string; label: string; status: 'ok' | 'failed' | 'skipped'; duration_ms: number; output: Record<string, unknown> | null; error: string | null; }
export interface WorkflowRun { id: string; workflow_id: string; status: 'running' | 'completed' | 'failed' | 'cancelled'; input: Record<string, unknown>; node_states: WorkflowNodeState[]; output: Record<string, unknown> | null; error: string | null; started_at: number; finished_at: number | null; }

export class PageLMClient {
  private readonly baseUrl: string;
  private readonly cookie?: string;
  private readonly headers: Record<string, string>;
  private readonly fetcher: typeof fetch;

  constructor(options: PageLMClientOptions = {}) {
    this.baseUrl = (options.baseUrl || '').replace(/\\/+$/, '');
    this.cookie = options.cookie;
    this.headers = options.headers || {};
    this.fetcher = options.fetch || fetch;
  }

  private async request<T>(method: string, path: string, body?: unknown, query?: Record<string, string | number | boolean | undefined>): Promise<T> {
    const params = new URLSearchParams();
    for (const [key, value] of Object.entries(query || {})) {
      if (value !== undefined && value !== '') params.set(key, String(value));
    }
    const url = this.baseUrl + path + (params.size ? '?' + params.toString() : '');
    const headers: Record<string, string> = { accept: 'application/json', ...this.headers };
    if (body !== undefined) headers['content-type'] = 'application/json';
    if (this.cookie) headers.cookie = this.cookie;
    const response = await this.fetcher(url, { method, headers, body: body === undefined ? undefined : JSON.stringify(body), credentials: this.cookie ? 'omit' : 'include' });
    const text = await response.text();
    let payload: unknown = null;
    try { payload = text ? JSON.parse(text) : null; } catch { payload = text; }
    if (!response.ok) {
      const errorBody = (payload && typeof payload === 'object' ? payload : {}) as ApiErrorBody;
      throw new PageLMError(errorBody.message || errorBody.error || 'PageLM request failed', response.status, payload);
    }
    if (payload && typeof payload === 'object' && 'success' in payload) {
      const envelope = payload as { success?: boolean; data?: T };
      if (envelope.success === false) throw new PageLMError('PageLM request failed', response.status, payload);
      return (envelope.data ?? payload) as T;
    }
    return payload as T;
  }

  ensureSession(): Promise<unknown> {
    return this.request('GET', '/api/v1/notebooks', undefined, { limit: 1 });
  }

  listModels(provider?: string): Promise<unknown> {
    return this.request('GET', '/api/v1/models', undefined, { provider });
  }

  selectModel(provider: string, model: string): Promise<{ provider: string; model: string }> {
    return this.request('POST', '/api/v1/models', { provider, model });
  }

  getUsage(): Promise<unknown> {
    return this.request('GET', '/api/v1/usage');
  }

  listCredentials(): Promise<CredentialOverview> {
    return this.request('GET', '/api/v1/providers/credentials');
  }

  saveCredential(input: CredentialInput): Promise<unknown> {
    return this.request('POST', '/api/v1/providers/credentials', input);
  }

  importEnvironmentCredentials(): Promise<unknown> {
    return this.request('POST', '/api/v1/providers/credentials', { action: 'import-environment' });
  }

  deleteCredential(provider: string, keyName?: string): Promise<unknown> {
    return this.request('DELETE', '/api/v1/providers/credentials', undefined, { provider, keyName });
  }

  providerHealth(): Promise<ProviderHealthSnapshot> {
    return this.request('GET', '/api/v1/providers/health');
  }

  pingProvider(provider?: string): Promise<unknown> {
    return this.request('POST', '/api/v1/providers/health', provider ? { provider } : { all: true });
  }

  resetProviderHealth(provider?: string): Promise<unknown> {
    return this.request('DELETE', '/api/v1/providers/health', undefined, { provider });
  }

  capabilities(refresh = false): Promise<unknown> {
    return this.request('GET', '/api/v1/providers/capabilities', undefined, { refresh });
  }

  routingPreview(task: TaskCategory = 'chat'): Promise<RoutingPreview> {
    return this.request('GET', '/api/v1/providers/routing', undefined, { preview: task });
  }

  getPolicy(): Promise<{ policy: Record<string, unknown>; preview?: RoutingPreview; budget_status?: BudgetStatus }> {
    return this.request('GET', '/api/v1/providers/routing');
  }

  updatePolicy(patch: PolicyPatch): Promise<RoutingPreview & { policy: Record<string, unknown> }> {
    return this.request('POST', '/api/v1/providers/routing', patch);
  }

  budgetStatus(): Promise<BudgetStatus> {
    return this.request('GET', '/api/v1/providers/budgets');
  }

  cacheStats(): Promise<Record<string, unknown>> {
    return this.request('GET', '/api/v1/providers/cache');
  }

  clearCache(): Promise<unknown> {
    return this.request('POST', '/api/v1/providers/cache', { action: 'clear' });
  }

  benchmark(input: BenchmarkInput): Promise<BenchmarkRun> {
    return this.request('POST', '/api/v1/providers/benchmark', input);
  }

  benchmarkHistory(): Promise<unknown> {
    return this.request('GET', '/api/v1/providers/benchmark');
  }

  localRuntime(): Promise<unknown> {
    return this.request('GET', '/api/v1/providers/local-runtime');
  }

  saveLocalRuntime(input: Record<string, unknown>): Promise<unknown> {
    return this.request('POST', '/api/v1/providers/local-runtime', input);
  }

  listJobs(status?: QueueStatus): Promise<{ jobs: QueueJob[]; counts: Record<string, number> }> {
    return this.request('GET', '/api/v1/queue', undefined, { status });
  }

  enqueue(input: EnqueueInput): Promise<QueueJob> {
    return this.request('POST', '/api/v1/queue', input);
  }

  getJob(id: string): Promise<QueueJob> {
    return this.request('GET', '/api/v1/queue/' + encodeURIComponent(id));
  }

  cancelJob(id: string): Promise<QueueJob> {
    return this.request('POST', '/api/v1/queue/' + encodeURIComponent(id), { action: 'cancel' });
  }

  retryJob(id: string): Promise<QueueJob> {
    return this.request('POST', '/api/v1/queue/' + encodeURIComponent(id), { action: 'retry' });
  }

  resumeJob(id: string): Promise<QueueJob> {
    return this.request('POST', '/api/v1/queue/' + encodeURIComponent(id), { action: 'resume' });
  }

  deleteJob(id: string): Promise<unknown> {
    return this.request('DELETE', '/api/v1/queue/' + encodeURIComponent(id));
  }

  processQueue(limit?: number): Promise<unknown> {
    return this.request('POST', '/api/v1/queue/process', { limit });
  }

  listMcpServers(): Promise<McpServer[]> {
    return this.request('GET', '/api/v1/mcp');
  }

  registerMcpServer(input: McpServerInput): Promise<McpServer> {
    return this.request('POST', '/api/v1/mcp', input);
  }

  getMcpServer(id: string): Promise<McpServer> {
    return this.request('GET', '/api/v1/mcp/' + encodeURIComponent(id));
  }

  discoverMcpServer(id: string): Promise<unknown> {
    return this.request('POST', '/api/v1/mcp/' + encodeURIComponent(id), { action: 'discover' });
  }

  invokeMcpTool(id: string, tool: string, args: Record<string, unknown> = {}): Promise<unknown> {
    return this.request('POST', '/api/v1/mcp/' + encodeURIComponent(id), { action: 'invoke', tool, arguments: args });
  }

  setMcpEnabled(id: string, enabled: boolean): Promise<McpServer> {
    return this.request('PATCH', '/api/v1/mcp/' + encodeURIComponent(id), { enabled });
  }

  deleteMcpServer(id: string): Promise<unknown> {
    return this.request('DELETE', '/api/v1/mcp/' + encodeURIComponent(id));
  }

  listTools(): Promise<{ tools: CustomTool[]; invocations: Array<Record<string, unknown>> }> {
    return this.request('GET', '/api/v1/tools');
  }

  createTool(input: CustomToolInput): Promise<CustomTool> {
    return this.request('POST', '/api/v1/tools', input);
  }

  invokeTool(id: string, input: Record<string, unknown> = {}): Promise<unknown> {
    return this.request('POST', '/api/v1/tools/' + encodeURIComponent(id), { input });
  }

  setToolEnabled(id: string, enabled: boolean): Promise<CustomTool> {
    return this.request('PATCH', '/api/v1/tools/' + encodeURIComponent(id), { enabled });
  }

  deleteTool(id: string): Promise<unknown> {
    return this.request('DELETE', '/api/v1/tools/' + encodeURIComponent(id));
  }

  listPlugins(): Promise<PluginRecord[]> {
    return this.request('GET', '/api/v1/plugins');
  }

  installPlugin(manifest: PluginManifestInput, code: string): Promise<PluginRecord> {
    return this.request('POST', '/api/v1/plugins', { manifest, code });
  }

  getPlugin(id: string): Promise<PluginRecord> {
    return this.request('GET', '/api/v1/plugins/' + encodeURIComponent(id));
  }

  setPluginState(id: string, patch: { enabled?: boolean; revoke?: boolean }): Promise<PluginRecord> {
    return this.request('PATCH', '/api/v1/plugins/' + encodeURIComponent(id), patch);
  }

  runPlugin(id: string, input: Record<string, unknown> = {}): Promise<unknown> {
    return this.request('POST', '/api/v1/plugins/' + encodeURIComponent(id), { input });
  }

  uninstallPlugin(id: string): Promise<unknown> {
    return this.request('DELETE', '/api/v1/plugins/' + encodeURIComponent(id));
  }

  listWorkflows(): Promise<{ workflows: Array<WorkflowDefinition & { node_count: number; edge_count: number; last_run: unknown }>; templates: WorkflowDefinition[] }> {
    return this.request('GET', '/api/v1/workflows');
  }

  createWorkflow(definition: WorkflowDefinition): Promise<WorkflowDefinition> {
    return this.request('POST', '/api/v1/workflows', definition);
  }

  getWorkflow(id: string): Promise<WorkflowDefinition> {
    return this.request('GET', '/api/v1/workflows/' + encodeURIComponent(id));
  }

  updateWorkflow(id: string, definition: Partial<WorkflowDefinition>): Promise<WorkflowDefinition> {
    return this.request('PUT', '/api/v1/workflows/' + encodeURIComponent(id), definition);
  }

  deleteWorkflow(id: string): Promise<unknown> {
    return this.request('DELETE', '/api/v1/workflows/' + encodeURIComponent(id));
  }

  runWorkflow(id: string, input: Record<string, unknown> = {}): Promise<WorkflowRun> {
    return this.request('POST', '/api/v1/workflows/' + encodeURIComponent(id) + '/run', { input });
  }

  listWorkflowRuns(id: string): Promise<{ runs: WorkflowRun[] }> {
    return this.request('GET', '/api/v1/workflows/' + encodeURIComponent(id) + '/run');
  }

  openApi(): Promise<Record<string, unknown>> {
    return this.request('GET', '/api/v1/openapi');
  }
}

export default PageLMClient;
`;

export const build_sdk_source = () => SOURCE;

export const sdk_metadata = () => ({
  filename: SDK_FILENAME,
  content_type: 'text/typescript; charset=utf-8',
  bytes: Buffer.byteLength(SOURCE, 'utf8'),
  generated_at: Date.now()
});
