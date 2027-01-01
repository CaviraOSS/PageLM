const json_response = (schema: Record<string, unknown> = {}) => ({
  description: 'Successful response',
  content: { 'application/json': { schema: { type: 'object', properties: { success: { type: 'boolean' }, data: schema } } } }
});

const json_body = (schema: Record<string, unknown>, required = true) => ({
  required,
  content: { 'application/json': { schema } }
});

const error_responses = {
  '400': { description: 'Invalid request', content: { 'application/json': { schema: { $ref: '#/components/schemas/ErrorResponse' } } } },
  '403': { description: 'Forbidden', content: { 'application/json': { schema: { $ref: '#/components/schemas/ErrorResponse' } } } },
  '404': { description: 'Not found', content: { 'application/json': { schema: { $ref: '#/components/schemas/ErrorResponse' } } } },
  '409': { description: 'Conflict', content: { 'application/json': { schema: { $ref: '#/components/schemas/ErrorResponse' } } } },
  '429': { description: 'Rate limited or quota reached', content: { 'application/json': { schema: { $ref: '#/components/schemas/ErrorResponse' } } } },
  '500': { description: 'Server error', content: { 'application/json': { schema: { $ref: '#/components/schemas/ErrorResponse' } } } }
};

const path_param = (name: string) => ({ name, in: 'path', required: true, schema: { type: 'string' } });

export const build_openapi_spec = () => ({
  openapi: '3.1.0',
  info: {
    title: 'PageLM API',
    version: '0.1.0',
    description: 'Local-first study workspace API: notebooks, sources, chats, AI providers, resilient routing, generation queue, MCP servers, custom tools, permissioned plugins, visual workflows, and OpenAPI/SDK access. All state is isolated by the local session cookie (owner).'
  },
  servers: [{ url: '/', description: 'Current PageLM server' }],
  security: [{ cookieAuth: [] }],
  tags: [
    { name: 'Providers', description: 'Provider credentials, health, capabilities, routing policy, budgets, cache, benchmarks, and local runtimes.' },
    { name: 'Models', description: 'Model discovery and selection.' },
    { name: 'Queue', description: 'Persistent generation queue with cancel, retry, and resume.' },
    { name: 'MCP', description: 'Model Context Protocol servers and tool invocation.' },
    { name: 'Tools', description: 'Custom tool registry and invocation.' },
    { name: 'Plugins', description: 'Permissioned community plugin system.' },
    { name: 'Workflows', description: 'Visual study automation pipelines and deterministic step runner.' },
    { name: 'Workspace', description: 'Notebooks, sources, chats, and study tools.' },
    { name: 'Developer', description: 'OpenAPI specification and TypeScript SDK.' }
  ],
  paths: {
    '/api/v1/providers': {
      get: {
        tags: ['Providers'],
        summary: 'List provider metadata',
        responses: { '200': json_response({ type: 'array', items: { type: 'object' } }) }
      }
    },
    '/api/v1/providers/credentials': {
      get: {
        tags: ['Providers'],
        summary: 'List encrypted credential status (never returns raw keys)',
        responses: { '200': json_response({ $ref: '#/components/schemas/CredentialOverview' }), ...error_responses }
      },
      post: {
        tags: ['Providers'],
        summary: 'Save an encrypted provider API key or import environment keys into the vault',
        requestBody: json_body({
          type: 'object',
          properties: {
            provider: { type: 'string', example: 'openai' },
            apiKey: { type: 'string', writeOnly: true },
            keyName: { type: 'string' },
            action: { type: 'string', enum: ['import-environment'] }
          }
        }),
        responses: { '200': json_response({ type: 'object' }), ...error_responses }
      },
      delete: {
        tags: ['Providers'],
        summary: 'Delete a stored provider credential',
        parameters: [{ name: 'provider', in: 'query', required: true, schema: { type: 'string' } }, { name: 'keyName', in: 'query', schema: { type: 'string' } }],
        responses: { '200': json_response({ type: 'object' }), ...error_responses }
      }
    },
    '/api/v1/providers/health': {
      get: { tags: ['Providers'], summary: 'Provider health and circuit-breaker status', responses: { '200': json_response({ type: 'object' }), ...error_responses } },
      post: {
        tags: ['Providers'],
        summary: 'Ping one provider or all configured providers',
        requestBody: json_body({ type: 'object', properties: { provider: { type: 'string' }, all: { type: 'boolean' } } }, false),
        responses: { '200': json_response({ type: 'object' }), ...error_responses }
      },
      delete: {
        tags: ['Providers'],
        summary: 'Reset provider health history',
        parameters: [{ name: 'provider', in: 'query', schema: { type: 'string' } }],
        responses: { '200': json_response({ type: 'object' }), ...error_responses }
      }
    },
    '/api/v1/providers/capabilities': {
      get: {
        tags: ['Providers'],
        summary: 'Detect model capabilities (vision, audio, JSON, tools, context window, local vs hosted)',
        parameters: [{ name: 'refresh', in: 'query', schema: { type: 'boolean' } }],
        responses: { '200': json_response({ type: 'object' }), ...error_responses }
      }
    },
    '/api/v1/providers/routing': {
      get: {
        tags: ['Providers'],
        summary: 'Read routing policy, hybrid local/cloud settings, and preview candidate order',
        parameters: [{ name: 'preview', in: 'query', schema: { type: 'string' } }],
        responses: { '200': json_response({ $ref: '#/components/schemas/RoutingPreview' }), ...error_responses }
      },
      post: {
        tags: ['Providers'],
        summary: 'Update routing, fallback chain, hybrid policy, budgets, or cache configuration',
        requestBody: json_body({ $ref: '#/components/schemas/PolicyPatch' }),
        responses: { '200': json_response({ $ref: '#/components/schemas/RoutingPreview' }), ...error_responses }
      }
    },
    '/api/v1/providers/budgets': {
      get: { tags: ['Providers'], summary: 'Per-task spending budget status and recent spend events', responses: { '200': json_response({ type: 'object' }), ...error_responses } }
    },
    '/api/v1/providers/cache': {
      get: { tags: ['Providers'], summary: 'Response cache statistics for the current owner', responses: { '200': json_response({ type: 'object' }), ...error_responses } },
      post: {
        tags: ['Providers'],
        summary: 'Clear or prune the owner response cache',
        requestBody: json_body({ type: 'object', properties: { action: { type: 'string', enum: ['clear', 'prune'] } } }),
        responses: { '200': json_response({ type: 'object' }), ...error_responses }
      }
    },
    '/api/v1/providers/benchmark': {
      get: { tags: ['Providers'], summary: 'Recent benchmark runs', responses: { '200': json_response({ type: 'object' }), ...error_responses } },
      post: {
        tags: ['Providers'],
        summary: 'Run a side-by-side study prompt benchmark across 2-4 models',
        requestBody: json_body({
          type: 'object',
          required: ['prompt', 'models'],
          properties: {
            prompt: { type: 'string' },
            topic: { type: 'string' },
            task: { type: 'string' },
            schema: { type: 'object' },
            models: { type: 'array', minItems: 2, maxItems: 4, items: { type: 'object', required: ['provider', 'model'], properties: { provider: { type: 'string' }, model: { type: 'string' } } } }
          }
        }),
        responses: { '200': json_response({ $ref: '#/components/schemas/BenchmarkRun' }), ...error_responses }
      }
    },
    '/api/v1/providers/local-runtime': {
      get: { tags: ['Providers'], summary: 'Detect local OCR and transcription runtimes (Ollama vision, Whisper/faster-whisper, tesseract)', responses: { '200': json_response({ type: 'object' }), ...error_responses } },
      post: {
        tags: ['Providers'],
        summary: 'Save local runtime endpoint configuration',
        requestBody: json_body({ type: 'object', properties: { ollama_url: { type: 'string' }, lmstudio_url: { type: 'string' }, stt_url: { type: 'string' }, stt_model: { type: 'string' }, ocr_engine: { type: 'string', enum: ['auto', 'vision', 'tesseract'] } } }),
        responses: { '200': json_response({ type: 'object' }), ...error_responses }
      }
    },
    '/api/v1/models': {
      get: {
        tags: ['Models'],
        summary: 'List configured providers and discover models',
        parameters: [{ name: 'provider', in: 'query', schema: { type: 'string' } }],
        responses: { '200': json_response({ type: 'object' }), ...error_responses }
      },
      post: {
        tags: ['Models'],
        summary: 'Select active model',
        requestBody: json_body({ type: 'object', required: ['provider', 'model'], properties: { provider: { type: 'string' }, model: { type: 'string' } } }),
        responses: { '200': json_response({ type: 'object' }), ...error_responses }
      }
    },
    '/api/v1/usage': {
      get: { tags: ['Providers'], summary: 'Token usage and estimated cost summary', responses: { '200': json_response({ type: 'object' }), ...error_responses } }
    },
    '/api/v1/queue': {
      get: {
        tags: ['Queue'],
        summary: 'List generation queue jobs for the current owner',
        parameters: [{ name: 'status', in: 'query', schema: { type: 'string', enum: ['queued', 'running', 'completed', 'failed', 'cancelled', 'paused'] } }, { name: 'limit', in: 'query', schema: { type: 'integer' } }],
        responses: { '200': json_response({ type: 'object' }), ...error_responses }
      },
      post: {
        tags: ['Queue'],
        summary: 'Enqueue a background generation job',
        requestBody: json_body({ type: 'object', required: ['prompt'], properties: { prompt: { type: 'string' }, topic: { type: 'string' }, task: { type: 'string' }, provider: { type: 'string' }, model: { type: 'string' }, schema: { type: 'object' } } }),
        responses: { '201': json_response({ $ref: '#/components/schemas/QueueJob' }), ...error_responses }
      }
    },
    '/api/v1/queue/{id}': {
      get: { tags: ['Queue'], summary: 'Get a generation queue job', parameters: [path_param('id')], responses: { '200': json_response({ $ref: '#/components/schemas/QueueJob' }), ...error_responses } },
      post: {
        tags: ['Queue'],
        summary: 'Cancel, retry, or resume a generation queue job',
        parameters: [path_param('id')],
        requestBody: json_body({ type: 'object', required: ['action'], properties: { action: { type: 'string', enum: ['cancel', 'retry', 'resume'] } } }),
        responses: { '200': json_response({ $ref: '#/components/schemas/QueueJob' }), ...error_responses }
      },
      delete: { tags: ['Queue'], summary: 'Delete a queue job', parameters: [path_param('id')], responses: { '200': json_response({ type: 'object' }), ...error_responses } }
    },
    '/api/v1/queue/process': {
      post: {
        tags: ['Queue'],
        summary: 'Process queued jobs now',
        requestBody: json_body({ type: 'object', properties: { limit: { type: 'integer', minimum: 1, maximum: 20 } } }, false),
        responses: { '200': json_response({ type: 'object' }), ...error_responses }
      }
    },
    '/api/v1/mcp': {
      get: { tags: ['MCP'], summary: 'List registered MCP servers', responses: { '200': json_response({ type: 'array', items: { $ref: '#/components/schemas/McpServer' } }), ...error_responses } },
      post: {
        tags: ['MCP'],
        summary: 'Register an MCP server (stdio, http, or sse) with SSRF and command safety guards',
        requestBody: json_body({
          type: 'object',
          required: ['name', 'transport'],
          properties: {
            name: { type: 'string' },
            transport: { type: 'string', enum: ['stdio', 'http', 'sse'] },
            command: { type: 'string' },
            args: { type: 'array', items: { type: 'string' } },
            url: { type: 'string' },
            env: { type: 'object', additionalProperties: { type: 'string' } },
            headers: { type: 'object', additionalProperties: { type: 'string' } }
          }
        }),
        responses: { '201': json_response({ $ref: '#/components/schemas/McpServer' }), ...error_responses }
      }
    },
    '/api/v1/mcp/{id}': {
      get: { tags: ['MCP'], summary: 'Get an MCP server', parameters: [path_param('id')], responses: { '200': json_response({ $ref: '#/components/schemas/McpServer' }), ...error_responses } },
      post: {
        tags: ['MCP'],
        summary: 'Discover tools/resources or invoke a tool on an MCP server',
        parameters: [path_param('id')],
        requestBody: json_body({ type: 'object', required: ['action'], properties: { action: { type: 'string', enum: ['discover', 'invoke'] }, tool: { type: 'string' }, arguments: { type: 'object' } } }),
        responses: { '200': json_response({ type: 'object' }), ...error_responses }
      },
      patch: {
        tags: ['MCP'],
        summary: 'Enable or disable an MCP server',
        parameters: [path_param('id')],
        requestBody: json_body({ type: 'object', required: ['enabled'], properties: { enabled: { type: 'boolean' } } }),
        responses: { '200': json_response({ $ref: '#/components/schemas/McpServer' }), ...error_responses }
      },
      delete: { tags: ['MCP'], summary: 'Delete an MCP server', parameters: [path_param('id')], responses: { '200': json_response({ type: 'object' }), ...error_responses } }
    },
    '/api/v1/tools': {
      get: { tags: ['Tools'], summary: 'List custom tools and recent invocations', responses: { '200': json_response({ type: 'object' }), ...error_responses } },
      post: {
        tags: ['Tools'],
        summary: 'Register a custom tool (http, template, or model)',
        requestBody: json_body({ type: 'object', required: ['name', 'kind'], properties: { name: { type: 'string' }, description: { type: 'string' }, kind: { type: 'string', enum: ['http', 'template', 'model'] }, inputSchema: { type: 'object' }, config: { type: 'object' } } }),
        responses: { '201': json_response({ $ref: '#/components/schemas/CustomTool' }), ...error_responses }
      }
    },
    '/api/v1/tools/{id}': {
      get: { tags: ['Tools'], summary: 'Get a custom tool', parameters: [path_param('id')], responses: { '200': json_response({ $ref: '#/components/schemas/CustomTool' }), ...error_responses } },
      post: {
        tags: ['Tools'],
        summary: 'Invoke a custom tool',
        parameters: [path_param('id')],
        requestBody: json_body({ type: 'object', properties: { input: { type: 'object' } } }, false),
        responses: { '200': json_response({ type: 'object' }), ...error_responses }
      },
      patch: {
        tags: ['Tools'],
        summary: 'Enable or disable a custom tool',
        parameters: [path_param('id')],
        requestBody: json_body({ type: 'object', required: ['enabled'], properties: { enabled: { type: 'boolean' } } }),
        responses: { '200': json_response({ $ref: '#/components/schemas/CustomTool' }), ...error_responses }
      },
      delete: { tags: ['Tools'], summary: 'Delete a custom tool', parameters: [path_param('id')], responses: { '200': json_response({ type: 'object' }), ...error_responses } }
    },
    '/api/v1/plugins': {
      get: { tags: ['Plugins'], summary: 'List installed plugins', responses: { '200': json_response({ type: 'array', items: { $ref: '#/components/schemas/PluginRecord' } }), ...error_responses } },
      post: {
        tags: ['Plugins'],
        summary: 'Install a sandboxed plugin with an explicit capability manifest',
        requestBody: json_body({
          type: 'object',
          required: ['manifest', 'code'],
          properties: {
            manifest: {
              type: 'object',
              required: ['id', 'name', 'version', 'permissions'],
              properties: {
                id: { type: 'string' },
                name: { type: 'string' },
                version: { type: 'string' },
                description: { type: 'string' },
                author: { type: 'string' },
                permissions: { type: 'object', properties: { capabilities: { type: 'array', items: { type: 'string', enum: ['read:sources', 'write:notes', 'read:planner', 'network:none'] } } } }
              }
            },
            code: { type: 'string', description: 'Must define function run(input, context). No Node process/fs/network access.' }
          }
        }),
        responses: { '201': json_response({ $ref: '#/components/schemas/PluginRecord' }), ...error_responses }
      }
    },
    '/api/v1/plugins/{id}': {
      get: { tags: ['Plugins'], summary: 'Get plugin details', parameters: [path_param('id')], responses: { '200': json_response({ $ref: '#/components/schemas/PluginRecord' }), ...error_responses } },
      patch: {
        tags: ['Plugins'],
        summary: 'Enable, disable, or revoke a plugin',
        parameters: [path_param('id')],
        requestBody: json_body({ type: 'object', properties: { enabled: { type: 'boolean' }, revoke: { type: 'boolean' } } }),
        responses: { '200': json_response({ $ref: '#/components/schemas/PluginRecord' }), ...error_responses }
      },
      post: {
        tags: ['Plugins'],
        summary: 'Run a plugin in the sandbox',
        parameters: [path_param('id')],
        requestBody: json_body({ type: 'object', required: ['input'], properties: { input: { type: 'object' } } }),
        responses: { '200': json_response({ type: 'object' }), ...error_responses }
      },
      delete: { tags: ['Plugins'], summary: 'Uninstall a plugin', parameters: [path_param('id')], responses: { '200': json_response({ type: 'object' }), ...error_responses } }
    },
    '/api/v1/workflows': {
      get: { tags: ['Workflows'], summary: 'List workflows and built-in templates', responses: { '200': json_response({ type: 'object' }), ...error_responses } },
      post: {
        tags: ['Workflows'],
        summary: 'Create a visual workflow pipeline',
        requestBody: json_body({ $ref: '#/components/schemas/WorkflowDefinition' }),
        responses: { '201': json_response({ $ref: '#/components/schemas/WorkflowDefinition' }), ...error_responses }
      }
    },
    '/api/v1/workflows/{id}': {
      get: { tags: ['Workflows'], summary: 'Get a workflow', parameters: [path_param('id')], responses: { '200': json_response({ $ref: '#/components/schemas/WorkflowDefinition' }), ...error_responses } },
      put: {
        tags: ['Workflows'],
        summary: 'Update a workflow',
        parameters: [path_param('id')],
        requestBody: json_body({ $ref: '#/components/schemas/WorkflowDefinition' }, false),
        responses: { '200': json_response({ $ref: '#/components/schemas/WorkflowDefinition' }), ...error_responses }
      },
      delete: { tags: ['Workflows'], summary: 'Delete a workflow', parameters: [path_param('id')], responses: { '200': json_response({ type: 'object' }), ...error_responses } }
    },
    '/api/v1/workflows/{id}/run': {
      get: { tags: ['Workflows'], summary: 'List recent runs for a workflow', parameters: [path_param('id')], responses: { '200': json_response({ type: 'object' }), ...error_responses } },
      post: {
        tags: ['Workflows'],
        summary: 'Execute a workflow deterministically step by step',
        parameters: [path_param('id')],
        requestBody: json_body({ type: 'object', properties: { input: { type: 'object' } } }, false),
        responses: { '200': json_response({ $ref: '#/components/schemas/WorkflowRun' }), ...error_responses }
      }
    },
    '/api/v1/openapi': {
      get: { tags: ['Developer'], summary: 'OpenAPI 3.1 specification', responses: { '200': { description: 'OpenAPI document', content: { 'application/json': { schema: { type: 'object' } } } } } }
    },
    '/api/v1/sdk': {
      get: { tags: ['Developer'], summary: 'Download the typed TypeScript SDK (pagelm-sdk.ts)', responses: { '200': { description: 'TypeScript SDK source', content: { 'text/plain': { schema: { type: 'string' } } } } } }
    },
    '/api/v1/notebooks': {
      get: { tags: ['Workspace'], summary: 'List notebooks', responses: { '200': json_response({ type: 'object' }), ...error_responses } },
      post: { tags: ['Workspace'], summary: 'Create a notebook', requestBody: json_body({ type: 'object' }), responses: { '201': json_response({ type: 'object' }), ...error_responses } }
    },
    '/api/v1/sources': {
      get: { tags: ['Workspace'], summary: 'List library sources', responses: { '200': json_response({ type: 'object' }), ...error_responses } }
    },
    '/api/v1/chats': {
      get: { tags: ['Workspace'], summary: 'List conversations', responses: { '200': json_response({ type: 'object' }), ...error_responses } },
      post: { tags: ['Workspace'], summary: 'Create a conversation', requestBody: json_body({ type: 'object' }), responses: { '200': json_response({ type: 'object' }), ...error_responses } }
    }
  },
  components: {
    securitySchemes: {
      cookieAuth: { type: 'apiKey', in: 'cookie', name: 'fubelt.ss', description: 'Local workspace session cookie. GET requests create a session; writes require it. Owner isolation is derived server-side.' }
    },
    schemas: {
      ErrorResponse: {
        type: 'object',
        properties: { success: { type: 'boolean', example: false }, message: { type: 'string' }, ok: { type: 'boolean' }, error: { type: 'string' } }
      },
      CredentialOverview: {
        type: 'object',
        properties: {
          generatedAt: { type: 'integer' },
          vault: { type: 'object', properties: { algorithm: { type: 'string' }, keySource: { type: 'string' }, entries: { type: 'integer' }, migratedPlaintextEntries: { type: 'boolean' } } },
          providers: { type: 'array', items: { type: 'object', properties: { id: { type: 'string' }, label: { type: 'string' }, keyRequired: { type: 'boolean' }, configured: { type: 'boolean' }, source: { type: 'string', enum: ['vault', 'environment', 'none'] }, encryptedAtRest: { type: 'boolean' } } } }
        }
      },
      PolicyPatch: {
        type: 'object',
        properties: {
          fallback_order: { type: 'array', items: { type: 'object', required: ['provider'], properties: { provider: { type: 'string' }, model: { type: 'string' } } } },
          max_fallbacks: { type: 'integer', minimum: 0, maximum: 8 },
          cost_aware: { type: 'boolean' },
          hybrid: { type: 'object', properties: { mode: { type: 'string', enum: ['auto', 'local_first', 'cloud_first', 'privacy_lock'] }, local_providers: { type: 'array', items: { type: 'string' } }, cloud_providers: { type: 'array', items: { type: 'string' } }, embeddings_local: { type: 'boolean' }, sensitive_tasks_local: { type: 'boolean' } } },
          budgets: { type: 'object', properties: { enabled: { type: 'boolean' }, default_cap_usd: { type: 'number' }, warn_percent: { type: 'integer' }, action: { type: 'string', enum: ['downgrade', 'stop', 'warn'] }, period: { type: 'string', enum: ['daily', 'monthly', 'total'] }, tasks: { type: 'object', additionalProperties: { type: 'object', nullable: true } } } },
          cache: { type: 'object', properties: { enabled: { type: 'boolean' }, ttl_seconds: { type: 'integer' }, max_entries: { type: 'integer' } } }
        }
      },
      RoutingPreview: {
        type: 'object',
        properties: {
          task: { type: 'string' },
          policy: { type: 'object' },
          candidates: { type: 'array', items: { type: 'object', properties: { provider: { type: 'string' }, model: { type: 'string' }, local: { type: 'boolean' }, score: { type: 'number' }, reason: { type: 'string' }, cost_per_million_usd: { type: 'number' }, capabilities: { type: 'array', items: { type: 'string' } } } } },
          filtered: { type: 'array', items: { type: 'object' } }
        }
      },
      QueueJob: {
        type: 'object',
        properties: {
          id: { type: 'string', format: 'uuid' }, task: { type: 'string' }, provider: { type: 'string', nullable: true }, model: { type: 'string', nullable: true },
          status: { type: 'string', enum: ['queued', 'running', 'completed', 'failed', 'cancelled', 'paused'] },
          progress: { type: 'number' }, partial: { type: 'string' }, result: { type: 'object', nullable: true }, error: { type: 'string', nullable: true },
          attempts: { type: 'integer' }, resumable: { type: 'boolean' }, created_at: { type: 'integer' }, updated_at: { type: 'integer' }, started_at: { type: 'integer', nullable: true }, finished_at: { type: 'integer', nullable: true }
        }
      },
      McpServer: {
        type: 'object',
        properties: {
          id: { type: 'string', format: 'uuid' }, name: { type: 'string' }, transport: { type: 'string', enum: ['stdio', 'http', 'sse'] },
          command: { type: 'string', nullable: true }, args: { type: 'array', items: { type: 'string' } }, url: { type: 'string', nullable: true },
          enabled: { type: 'boolean' }, tools: { type: 'array', items: { type: 'object' } }, resources: { type: 'array', items: { type: 'object' } },
          env_keys: { type: 'array', items: { type: 'string' } }, header_names: { type: 'array', items: { type: 'string' } },
          last_error: { type: 'string', nullable: true }, last_discovered_at: { type: 'integer', nullable: true }
        }
      },
      CustomTool: {
        type: 'object',
        properties: {
          id: { type: 'string', format: 'uuid' }, name: { type: 'string' }, description: { type: 'string' }, kind: { type: 'string', enum: ['http', 'template', 'model'] },
          input_schema: { type: 'object' }, config: { type: 'object' }, header_names: { type: 'array', items: { type: 'string' } }, enabled: { type: 'boolean' }
        }
      },
      PluginRecord: {
        type: 'object',
        properties: {
          id: { type: 'string' }, name: { type: 'string' }, version: { type: 'string' }, description: { type: 'string' }, author: { type: 'string', nullable: true },
          capabilities: { type: 'array', items: { type: 'string', enum: ['read:sources', 'write:notes', 'read:planner', 'network:none'] } },
          enabled: { type: 'boolean' }, revoked: { type: 'boolean' }, code_bytes: { type: 'integer' }, code_hash: { type: 'string' }
        }
      },
      WorkflowDefinition: {
        type: 'object',
        required: ['name', 'nodes'],
        properties: {
          id: { type: 'string' }, name: { type: 'string' }, description: { type: 'string' },
          nodes: { type: 'array', items: { type: 'object', required: ['id', 'type'], properties: { id: { type: 'string' }, type: { type: 'string', enum: ['ingest_source', 'extract_concepts', 'generate_smartnotes', 'create_flashcards', 'schedule_planner', 'model', 'template', 'tool'] }, label: { type: 'string' }, x: { type: 'number' }, y: { type: 'number' }, config: { type: 'object' } } } },
          edges: { type: 'array', items: { type: 'object', required: ['from', 'to'], properties: { id: { type: 'string' }, from: { type: 'string' }, to: { type: 'string' } } } }
        }
      },
      WorkflowRun: {
        type: 'object',
        properties: {
          id: { type: 'string' }, workflow_id: { type: 'string' }, status: { type: 'string', enum: ['running', 'completed', 'failed', 'cancelled'] },
          input: { type: 'object' }, node_states: { type: 'array', items: { type: 'object' } }, output: { type: 'object', nullable: true }, error: { type: 'string', nullable: true },
          started_at: { type: 'integer' }, finished_at: { type: 'integer', nullable: true }
        }
      },
      BenchmarkRun: {
        type: 'object',
        properties: {
          id: { type: 'string' }, ran_at: { type: 'integer' }, task: { type: 'string' }, prompt_preview: { type: 'string' },
          results: { type: 'array', items: { type: 'object' } }, winner: { type: 'object', nullable: true }, summary: { type: 'object' }
        }
      }
    }
  }
});
