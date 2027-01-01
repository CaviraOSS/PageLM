import { z } from 'zod';

export type UUID = string;

export type Notebook = {
  id: UUID;
  title: string;
  subject: string;
  isDefault: boolean;
  createdAt: number;
  updatedAt: number;
  archivedAt: number | null;
};

export type GenerationScope = {
  notebookId?: UUID;
  sourceIds?: UUID[];
};

export const SOURCE_STATES = ['pending', 'ready', 'unavailable', 'deleted'] as const;
export type SourceState = (typeof SOURCE_STATES)[number];

export const SOURCE_ORIGINS = ['upload', 'legacy-chat', 'planner'] as const;
export type SourceOrigin = (typeof SOURCE_ORIGINS)[number];

export type Source = {
  id: UUID;
  filename: string;
  mime: string | null;
  state: SourceState;
  origin: SourceOrigin;
  revision: number;
  pageCount: number | null;
  hasOriginal: boolean;
};

export type NotebookSource = Source & {
  instructions: string;
  instructionsRev: number;
};

export type EvidenceAnchor =
  | { kind: 'page'; page: number; label?: string }
  | { kind: 'text'; segment: number; start: number; end: number };

export type StoredCitation = {
  id: string;
  sourceId: UUID;
  sourceRevision: number;
  chunkId: UUID;
  filename: string;
  target: string | null;
  anchor: EvidenceAnchor;
};

export type Citation = StoredCitation & {
  excerpt: string | null;
  available: boolean;
};

export const CHAT_ARTIFACT_KINDS = ['chart', 'table'] as const;
export type ChatArtifactKind = (typeof CHAT_ARTIFACT_KINDS)[number];

export const ARTIFACT_KINDS = [
  'smartnotes',
  'podcast',
  'mindmap',
  'flashcards',
  'exam',
  'quiz',
  'report',
  'video',
  ...CHAT_ARTIFACT_KINDS,
] as const;
export type ArtifactKind = (typeof ARTIFACT_KINDS)[number];

export const ARTIFACT_PROVENANCES = ['legacy', 'recorded'] as const;
export type ArtifactProvenance = (typeof ARTIFACT_PROVENANCES)[number];

export type ArtifactConfigValue = string | number | boolean | string[];

export type ArtifactConfigV1 = {
  version: 1;
  topic?: string;
  provider?: string;
  model?: string;
  settings: Record<string, ArtifactConfigValue>;
  parentArtifactId?: UUID;
};

export type ArtifactSourceRef = {
  id: UUID;
  filename: string;
  revision: number;
  instructionsRev: number;
  available: boolean;
};

export type Artifact = {
  id: UUID;
  kind: ArtifactKind;
  notebookId: UUID;
  title: string;
  description: string;
  provenance: ArtifactProvenance;
  config: ArtifactConfigV1;
  createdAt: number;
  updatedAt: number;
  revision: number;
  sources: ArtifactSourceRef[];
  citations: Citation[];
};

export type Envelope<T> = { ok: true } & T;
export type ApiError = { ok: false; code: string; error: string };

export type ListCursor = {
  updated: number;
  id: UUID;
};

export const WORKSPACE_LIMITS = Object.freeze({
  TITLE_MAX: 120,
  SUBJECT_MAX: 80,
  DESCRIPTION_MAX: 2000,
  INSTRUCTIONS_MAX: 2000,
  FILENAME_MAX: 255,
  MIME_MAX: 120,
  SCOPE_MAX_SOURCES: 8,
  LIST_LIMIT_MIN: 1,
  LIST_LIMIT_DEFAULT: 50,
  LIST_LIMIT_MAX: 100,
  CURSOR_MAX_LENGTH: 256,
  CITATION_ID_MAX: 64,
  CITATION_TARGET_MAX: 128,
  CITATION_EXCERPT_MAX: 2000,
  CITATIONS_MAX: 200,
  ANCHOR_LABEL_MAX: 64,
  CONFIG_TOPIC_MAX: 200,
  CONFIG_PROVIDER_MAX: 80,
  CONFIG_MODEL_MAX: 120,
  CONFIG_MAX_KEYS: 32,
  CONFIG_KEY_MAX: 64,
  CONFIG_STRING_MAX: 500,
  CONFIG_ARRAY_MAX: 32,
  CONFIG_ARRAY_ITEM_MAX: 200,
  DEFAULT_NOTEBOOK_TITLE: 'General',
  DEFAULT_NOTEBOOK_SUBJECT: 'General',
});

export const WORKSPACE_ERROR_STATUS = Object.freeze({
  bad_request: 400,
  unauthorized: 401,
  forbidden: 403,
  not_found: 404,
  conflict: 409,
  stale_revision: 409,
  busy: 409,
  source_in_use: 409,
  notebook_archived: 409,
  default_notebook_locked: 409,
  payload_too_large: 413,
  quota_exceeded: 413,
  rate_limited: 429,
  unsafe_storage_mode: 503,
});

export type WorkspaceErrorCode = keyof typeof WORKSPACE_ERROR_STATUS;

export class WorkspaceError extends Error {
  readonly status: number;
  constructor(
    readonly code: WorkspaceErrorCode,
    message: string,
    status?: number
  ) {
    super(message);
    this.name = 'WorkspaceError';
    this.status = status ?? WORKSPACE_ERROR_STATUS[code];
  }

  toApiError(): ApiError {
    return { ok: false, code: this.code, error: this.message };
  }
}

export const envelope = <T extends Record<string, unknown>>(payload: T): Envelope<T> => ({
  ok: true,
  ...payload,
});

export const api_error = (code: string, error: string): ApiError => ({
  ok: false,
  code,
  error,
});

export const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export const is_uuid = (value: unknown): value is UUID =>
  typeof value === 'string' && UUID_PATTERN.test(value);

const SINGLE_LINE_CTRL = /[\u0000-\u001f\u007f-\u009f]/;
const MULTI_LINE_CTRL = /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f-\u009f]/;
const HTML_MARKUP_PATTERN = /<(?:!--|!doctype\b|\?|[a-z][a-z0-9:-]*(?:[\s/][^>]*>|>)|\/[a-z][a-z0-9:-]*\s*>)/i;
const DANGEROUS_UNCLOSED_TAG = /<(?:script|iframe|svg|object|embed|style|link|meta|base|form)\b/i;

export const has_injected_html = (value: string): boolean =>
  HTML_MARKUP_PATTERN.test(value) || DANGEROUS_UNCLOSED_TAG.test(value);

const safe_single_line = (max: number, min = 1) =>
  z.string()
    .trim()
    .min(min)
    .max(max)
    .refine(value => !SINGLE_LINE_CTRL.test(value), 'control characters are not allowed')
    .refine(value => !has_injected_html(value), 'HTML markup is not allowed');

const safe_multi_line = (max: number, min = 0) =>
  z.string()
    .trim()
    .min(min)
    .max(max)
    .refine(value => !MULTI_LINE_CTRL.test(value), 'control characters are not allowed')
    .refine(value => !has_injected_html(value), 'HTML markup is not allowed');

export const uuid_schema = z.string().regex(UUID_PATTERN, 'invalid uuid');

const epoch_ms_schema = z.number().int().min(0).max(Number.MAX_SAFE_INTEGER);
const positive_int_schema = z.number().int().min(1).max(Number.MAX_SAFE_INTEGER);

export const source_state_schema = z.enum(SOURCE_STATES);
export const source_origin_schema = z.enum(SOURCE_ORIGINS);
export const artifact_kind_schema = z.enum(ARTIFACT_KINDS);
export const artifact_provenance_schema = z.enum(ARTIFACT_PROVENANCES);

export const notebook_schema: z.ZodType<Notebook> = z.object({
  id: uuid_schema,
  title: safe_single_line(WORKSPACE_LIMITS.TITLE_MAX),
  subject: safe_single_line(WORKSPACE_LIMITS.SUBJECT_MAX),
  isDefault: z.boolean(),
  createdAt: epoch_ms_schema,
  updatedAt: epoch_ms_schema,
  archivedAt: epoch_ms_schema.nullable(),
}).strict().superRefine((value, ctx) => {
  if (value.isDefault && value.archivedAt !== null) {
    ctx.addIssue({ code: 'custom', message: 'default notebook cannot be archived', path: ['archivedAt'] });
  }
});

export const create_notebook_input_schema = z.object({
  title: safe_single_line(WORKSPACE_LIMITS.TITLE_MAX),
  subject: safe_single_line(WORKSPACE_LIMITS.SUBJECT_MAX),
}).strict();

export const patch_notebook_input_schema = z.object({
  title: safe_single_line(WORKSPACE_LIMITS.TITLE_MAX).optional(),
  subject: safe_single_line(WORKSPACE_LIMITS.SUBJECT_MAX).optional(),
  archived: z.boolean().optional(),
}).strict().superRefine((value, ctx) => {
  if (value.title === undefined && value.subject === undefined && value.archived === undefined) {
    ctx.addIssue({ code: 'custom', message: 'at least one field must be provided' });
  }
});

export const generation_scope_schema: z.ZodType<GenerationScope> = z.object({
  notebookId: uuid_schema.optional(),
  sourceIds: z.array(uuid_schema)
    .max(WORKSPACE_LIMITS.SCOPE_MAX_SOURCES)
    .refine(ids => new Set(ids).size === ids.length, 'sourceIds must be unique')
    .optional(),
}).strict();

export const source_schema: z.ZodType<Source> = z.object({
  id: uuid_schema,
  filename: safe_single_line(WORKSPACE_LIMITS.FILENAME_MAX),
  mime: safe_single_line(WORKSPACE_LIMITS.MIME_MAX).nullable(),
  state: source_state_schema,
  origin: source_origin_schema,
  revision: positive_int_schema,
  pageCount: positive_int_schema.nullable(),
  hasOriginal: z.boolean(),
}).strict();

export const notebook_source_schema: z.ZodType<NotebookSource> = z.object({
  id: uuid_schema,
  filename: safe_single_line(WORKSPACE_LIMITS.FILENAME_MAX),
  mime: safe_single_line(WORKSPACE_LIMITS.MIME_MAX).nullable(),
  state: source_state_schema,
  origin: source_origin_schema,
  revision: positive_int_schema,
  pageCount: positive_int_schema.nullable(),
  hasOriginal: z.boolean(),
  instructions: safe_multi_line(WORKSPACE_LIMITS.INSTRUCTIONS_MAX, 0),
  instructionsRev: positive_int_schema,
}).strict();

export const put_notebook_source_input_schema = z.object({
  instructions: safe_multi_line(WORKSPACE_LIMITS.INSTRUCTIONS_MAX, 0).optional(),
  instructionsRev: positive_int_schema.optional(),
}).strict();

export const evidence_anchor_schema: z.ZodType<EvidenceAnchor> = z.discriminatedUnion('kind', [
  z.object({
    kind: z.literal('page'),
    page: positive_int_schema,
    label: safe_single_line(WORKSPACE_LIMITS.ANCHOR_LABEL_MAX).optional(),
  }).strict(),
  z.object({
    kind: z.literal('text'),
    segment: positive_int_schema,
    start: z.number().int().min(0),
    end: z.number().int().min(1),
  }).strict().superRefine((value, ctx) => {
    if (value.end <= value.start) {
      ctx.addIssue({ code: 'custom', message: 'end must be greater than start', path: ['end'] });
    }
  }),
]);

export const citation_target_schema = z.string()
  .trim()
  .min(1)
  .max(WORKSPACE_LIMITS.CITATION_TARGET_MAX)
  .regex(/^[a-zA-Z0-9._:/#-]+$/, 'invalid citation target');

export const stored_citation_schema: z.ZodType<StoredCitation> = z.object({
  id: z.string().trim().min(1).max(WORKSPACE_LIMITS.CITATION_ID_MAX).regex(/^[a-zA-Z0-9._:-]+$/, 'invalid citation id'),
  sourceId: uuid_schema,
  sourceRevision: positive_int_schema,
  chunkId: uuid_schema,
  filename: safe_single_line(WORKSPACE_LIMITS.FILENAME_MAX),
  target: citation_target_schema.nullable(),
  anchor: evidence_anchor_schema,
}).strict();

export const stored_citations_list_schema = z.array(stored_citation_schema).max(WORKSPACE_LIMITS.CITATIONS_MAX);

export const citation_schema: z.ZodType<Citation> = z.object({
  id: z.string().trim().min(1).max(WORKSPACE_LIMITS.CITATION_ID_MAX).regex(/^[a-zA-Z0-9._:-]+$/, 'invalid citation id'),
  sourceId: uuid_schema,
  sourceRevision: positive_int_schema,
  chunkId: uuid_schema,
  filename: safe_single_line(WORKSPACE_LIMITS.FILENAME_MAX),
  target: citation_target_schema.nullable(),
  anchor: evidence_anchor_schema,
  excerpt: safe_multi_line(WORKSPACE_LIMITS.CITATION_EXCERPT_MAX, 0).nullable(),
  available: z.boolean(),
}).strict().superRefine((value, ctx) => {
  if (!value.available && value.excerpt !== null) {
    ctx.addIssue({ code: 'custom', message: 'unavailable citations must have null excerpt', path: ['excerpt'] });
  }
});

export const ARTIFACT_CONFIG_SETTING_ALLOWLIST: Readonly<Record<ArtifactKind, readonly string[]>> = Object.freeze({
  smartnotes: ['length', 'detail', 'format', 'style', 'palette', 'bookMode', 'illustrations', 'guideMode'],
  podcast: ['style', 'length', 'voice', 'ttsProvider', 'language'],
  mindmap: ['depth', 'layout', 'style'],
  flashcards: ['count', 'difficulty', 'tag', 'mode'],
  exam: ['difficulty', 'questionCount', 'timeLimitSec', 'types', 'presetId', 'presetKind'],
  quiz: ['questionCount', 'difficulty', 'types', 'mode'],
  report: ['kind', 'length', 'tone', 'format'],
  video: ['style', 'duration', 'slideCount', 'narration', 'voice'],
  chart: [],
  table: [],
});

const FORBIDDEN_CONFIG_KEY_PATTERN = /(?:^|_|-)(?:key|api_?key|token|secret|password|passwd|auth|cookie|credential|path|file_?path|raw|prompt|content|body|source_?text|excerpt)(?:$|_|-)/i;
const is_forbidden_config_key = (key: string): boolean =>
  FORBIDDEN_CONFIG_KEY_PATTERN.test(key.replace(/([a-z0-9])([A-Z])/g, '$1_$2'));
const FORBIDDEN_PATH_VALUE_PATTERN = /^(?:\/|[a-zA-Z]:[\\/]|\\\\|file:\/\/|\.\.?[\\/])/;

const config_setting_string_schema = z.string()
  .trim()
  .max(WORKSPACE_LIMITS.CONFIG_STRING_MAX)
  .refine(value => !SINGLE_LINE_CTRL.test(value), 'control characters are not allowed')
  .refine(value => !has_injected_html(value), 'HTML markup is not allowed')
  .refine(value => !FORBIDDEN_PATH_VALUE_PATTERN.test(value), 'filesystem paths are not allowed in artifact config');

const config_setting_value_schema: z.ZodType<ArtifactConfigValue> = z.union([
  config_setting_string_schema,
  z.number().finite(),
  z.boolean(),
  z.array(
    z.string()
      .trim()
      .max(WORKSPACE_LIMITS.CONFIG_ARRAY_ITEM_MAX)
      .refine(value => !SINGLE_LINE_CTRL.test(value), 'control characters are not allowed')
      .refine(value => !has_injected_html(value), 'HTML markup is not allowed')
      .refine(value => !FORBIDDEN_PATH_VALUE_PATTERN.test(value), 'filesystem paths are not allowed in artifact config')
  ).max(WORKSPACE_LIMITS.CONFIG_ARRAY_MAX),
]);

const config_key_schema = z.string()
  .min(1)
  .max(WORKSPACE_LIMITS.CONFIG_KEY_MAX)
  .regex(/^[a-zA-Z][a-zA-Z0-9_-]*$/, 'invalid config setting key')
  .refine(key => !is_forbidden_config_key(key), 'forbidden config setting key');

export const artifact_config_v1_schema: z.ZodType<ArtifactConfigV1> = z.object({
  version: z.literal(1),
  topic: safe_single_line(WORKSPACE_LIMITS.CONFIG_TOPIC_MAX).optional(),
  provider: safe_single_line(WORKSPACE_LIMITS.CONFIG_PROVIDER_MAX).optional(),
  model: safe_single_line(WORKSPACE_LIMITS.CONFIG_MODEL_MAX).optional(),
  settings: z.record(config_key_schema, config_setting_value_schema).refine(
    record => Object.keys(record).length <= WORKSPACE_LIMITS.CONFIG_MAX_KEYS,
    `settings may have at most ${WORKSPACE_LIMITS.CONFIG_MAX_KEYS} entries`
  ),
  parentArtifactId: uuid_schema.optional(),
}).strict();

export const validate_artifact_config_for_kind = (kind: ArtifactKind, raw: unknown): ArtifactConfigV1 => {
  const parsed = artifact_config_v1_schema.parse(raw);
  const allowed = new Set(ARTIFACT_CONFIG_SETTING_ALLOWLIST[kind]);
  for (const key of Object.keys(parsed.settings)) {
    if (!allowed.has(key)) {
      throw new WorkspaceError('bad_request', `setting "${key}" is not allowed for ${kind} artifacts`);
    }
  }
  return parsed;
};

export const sanitize_artifact_config = (kind: ArtifactKind, raw: unknown): ArtifactConfigV1 => {
  const allowed = new Set(ARTIFACT_CONFIG_SETTING_ALLOWLIST[kind]);
  const obj = raw && typeof raw === 'object' && !Array.isArray(raw) ? (raw as Record<string, unknown>) : {};
  const rawSettings = obj.settings && typeof obj.settings === 'object' && !Array.isArray(obj.settings)
    ? (obj.settings as Record<string, unknown>)
    : {};
  const filteredSettings: Record<string, ArtifactConfigValue> = {};
  for (const [key, value] of Object.entries(rawSettings)) {
    if (!allowed.has(key) || is_forbidden_config_key(key)) continue;
    const checked = config_setting_value_schema.safeParse(value);
    if (checked.success) filteredSettings[key] = checked.data;
  }
  const candidate: Record<string, unknown> = {
    version: 1,
    settings: filteredSettings,
  };
  if (typeof obj.topic === 'string' && obj.topic.trim()) {
    const topic = safe_single_line(WORKSPACE_LIMITS.CONFIG_TOPIC_MAX).safeParse(obj.topic);
    if (topic.success) candidate.topic = topic.data;
  }
  if (typeof obj.provider === 'string' && obj.provider.trim()) {
    const provider = safe_single_line(WORKSPACE_LIMITS.CONFIG_PROVIDER_MAX).safeParse(obj.provider);
    if (provider.success) candidate.provider = provider.data;
  }
  if (typeof obj.model === 'string' && obj.model.trim()) {
    const model = safe_single_line(WORKSPACE_LIMITS.CONFIG_MODEL_MAX).safeParse(obj.model);
    if (model.success) candidate.model = model.data;
  }
  if (is_uuid(obj.parentArtifactId)) {
    candidate.parentArtifactId = obj.parentArtifactId;
  }
  return artifact_config_v1_schema.parse(candidate);
};

export const artifact_source_ref_schema: z.ZodType<ArtifactSourceRef> = z.object({
  id: uuid_schema,
  filename: safe_single_line(WORKSPACE_LIMITS.FILENAME_MAX),
  revision: positive_int_schema,
  instructionsRev: positive_int_schema,
  available: z.boolean(),
}).strict();

export const artifact_schema: z.ZodType<Artifact> = z.object({
  id: uuid_schema,
  kind: artifact_kind_schema,
  notebookId: uuid_schema,
  title: safe_single_line(WORKSPACE_LIMITS.TITLE_MAX),
  description: safe_multi_line(WORKSPACE_LIMITS.DESCRIPTION_MAX, 0),
  provenance: artifact_provenance_schema,
  config: artifact_config_v1_schema,
  createdAt: epoch_ms_schema,
  updatedAt: epoch_ms_schema,
  revision: positive_int_schema,
  sources: z.array(artifact_source_ref_schema).max(WORKSPACE_LIMITS.SCOPE_MAX_SOURCES),
  citations: z.array(citation_schema).max(WORKSPACE_LIMITS.CITATIONS_MAX),
}).strict();

export const patch_artifact_input_schema = z.object({
  title: safe_single_line(WORKSPACE_LIMITS.TITLE_MAX).optional(),
  description: safe_multi_line(WORKSPACE_LIMITS.DESCRIPTION_MAX, 0).optional(),
  notebookId: uuid_schema.optional(),
  content: z.unknown().optional(),
  revision: positive_int_schema,
}).strict().superRefine((value, ctx) => {
  if (value.title === undefined && value.description === undefined && value.notebookId === undefined && value.content === undefined) {
    ctx.addIssue({ code: 'custom', message: 'at least one mutable field must be provided' });
  }
});

export const api_error_schema: z.ZodType<ApiError> = z.object({
  ok: z.literal(false),
  code: z.string().min(1).max(80),
  error: z.string().min(1).max(500),
}).strict();

const to_base64url = (input: string): string => {
  const bytes = new TextEncoder().encode(input);
  let binary = '';
  for (let i = 0; i < bytes.length; i++) binary += String.fromCharCode(bytes[i]);
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
};

const from_base64url = (input: string): string | null => {
  if (!/^[A-Za-z0-9_-]+$/.test(input)) return null;
  const padded = input.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - (input.length % 4)) % 4);
  try {
    const binary = atob(padded);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  } catch {
    return null;
  }
};

export const encode_list_cursor = (cursor: ListCursor): string => {
  if (!Number.isSafeInteger(cursor.updated) || cursor.updated < 0) {
    throw new WorkspaceError('bad_request', 'invalid cursor timestamp');
  }
  if (!is_uuid(cursor.id)) {
    throw new WorkspaceError('bad_request', 'invalid cursor id');
  }
  return to_base64url(JSON.stringify({ u: cursor.updated, i: cursor.id }));
};

export const decode_list_cursor = (raw: string | null | undefined): ListCursor | null | false => {
  if (raw === null || raw === undefined || raw === '') return null;
  if (typeof raw !== 'string' || raw.length > WORKSPACE_LIMITS.CURSOR_MAX_LENGTH) return false;
  const decoded = from_base64url(raw);
  if (!decoded) return false;
  let parsed: unknown;
  try { parsed = JSON.parse(decoded); } catch { return false; }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return false;
  const keys = Object.keys(parsed);
  if (keys.length !== 2 || !keys.includes('u') || !keys.includes('i')) return false;
  const record = parsed as { u: unknown; i: unknown };
  if (typeof record.u !== 'number' || !Number.isSafeInteger(record.u) || record.u < 0) return false;
  if (!is_uuid(record.i)) return false;
  return { updated: record.u, id: record.i };
};

export const parse_list_query = (input: {
  cursor?: string | null;
  limit?: string | number | null;
}): { cursor: ListCursor | null; limit: number } => {
  const cursor = decode_list_cursor(input.cursor);
  if (cursor === false) {
    throw new WorkspaceError('bad_request', 'invalid pagination cursor');
  }
  let limit: number = WORKSPACE_LIMITS.LIST_LIMIT_DEFAULT;
  if (input.limit !== undefined && input.limit !== null && input.limit !== '') {
    const num = typeof input.limit === 'number' ? input.limit : Number(input.limit);
    if (
      (typeof input.limit === 'string' && !/^\d+$/.test(input.limit.trim())) ||
      !Number.isInteger(num) ||
      num < WORKSPACE_LIMITS.LIST_LIMIT_MIN ||
      num > WORKSPACE_LIMITS.LIST_LIMIT_MAX
    ) {
      throw new WorkspaceError(
        'bad_request',
        `limit must be an integer between ${WORKSPACE_LIMITS.LIST_LIMIT_MIN} and ${WORKSPACE_LIMITS.LIST_LIMIT_MAX}`
      );
    }
    limit = num;
  }
  return { cursor, limit };
};

export const parse_if_match_revision = (header: string | null | undefined): number | null => {
  if (!header) return null;
  const trimmed = header.trim().replace(/^W\//i, '').replace(/^"(.*)"$/, '$1').trim();
  if (!/^[1-9]\d*$/.test(trimmed)) return null;
  const value = Number(trimmed);
  return Number.isSafeInteger(value) && value >= 1 ? value : null;
};

export const CHAT_FORMAT_ARTIFACT_KINDS = ['chart', 'table', 'diagram'] as const;
export type ChatFormatArtifactKind = (typeof CHAT_FORMAT_ARTIFACT_KINDS)[number];

export const DIAGRAM_DIRECTIONS = ['TB', 'LR'] as const;
export type DiagramDirection = (typeof DIAGRAM_DIRECTIONS)[number];

export const DIAGRAM_NODE_SHAPES = ['rounded', 'box', 'diamond', 'pill'] as const;
export type DiagramNodeShape = (typeof DIAGRAM_NODE_SHAPES)[number];

export const DIAGRAM_LIMITS = Object.freeze({
  titleMax: WORKSPACE_LIMITS.TITLE_MAX,
  nodesMin: 2,
  nodesMax: 16,
  edgesMin: 1,
  edgesMax: 28,
  nodeIdMax: 24,
  labelMax: 80,
  detailMax: 140,
  edgeLabelMax: 60,
});

export type DiagramNode = {
  id: string;
  label: string;
  detail?: string;
  shape?: DiagramNodeShape;
};

export type DiagramEdge = {
  from: string;
  to: string;
  label?: string;
};

export type DiagramArtifactData = {
  version: 1;
  format: 'diagram';
  direction: DiagramDirection;
  nodes: DiagramNode[];
  edges: DiagramEdge[];
  summary?: string;
  branches?: { title: string; description: string }[];
};

export const diagram_node_id_schema = z.string()
  .trim()
  .min(1)
  .max(DIAGRAM_LIMITS.nodeIdMax)
  .regex(/^[a-zA-Z0-9][a-zA-Z0-9_-]*$/, 'invalid diagram node id');

const diagram_optional_line = (max: number) =>
  z.string()
    .trim()
    .max(max)
    .refine(value => !SINGLE_LINE_CTRL.test(value), 'control characters are not allowed')
    .refine(value => !has_injected_html(value), 'HTML markup is not allowed');

const diagram_branch_preview_schema = z.object({
  title: safe_single_line(DIAGRAM_LIMITS.labelMax),
  description: safe_single_line(1000),
}).strict();

export const diagram_artifact_schema: z.ZodType<DiagramArtifactData> = z.object({
  version: z.literal(1),
  format: z.literal('diagram'),
  direction: z.enum(DIAGRAM_DIRECTIONS).optional(),
  nodes: z.array(z.object({
    id: diagram_node_id_schema,
    label: safe_single_line(DIAGRAM_LIMITS.labelMax),
    detail: diagram_optional_line(DIAGRAM_LIMITS.detailMax).optional(),
    shape: z.enum(DIAGRAM_NODE_SHAPES).optional(),
  }).strict()).min(DIAGRAM_LIMITS.nodesMin).max(DIAGRAM_LIMITS.nodesMax),
  edges: z.array(z.object({
    from: diagram_node_id_schema,
    to: diagram_node_id_schema,
    label: diagram_optional_line(DIAGRAM_LIMITS.edgeLabelMax).optional(),
  }).strict()).min(DIAGRAM_LIMITS.edgesMin).max(DIAGRAM_LIMITS.edgesMax),
  summary: safe_single_line(240).optional(),
  branches: z.array(diagram_branch_preview_schema).max(DIAGRAM_LIMITS.nodesMax).optional(),
}).strict().superRefine((value, ctx) => {
  const ids = new Set<string>();
  for (let i = 0; i < value.nodes.length; i++) {
    const id = value.nodes[i].id;
    if (ids.has(id)) {
      ctx.addIssue({ code: 'custom', message: 'duplicate diagram node id', path: ['nodes', i, 'id'] });
    }
    ids.add(id);
  }
  const seenEdges = new Set<string>();
  for (let i = 0; i < value.edges.length; i++) {
    const edge = value.edges[i];
    if (!ids.has(edge.from)) {
      ctx.addIssue({ code: 'custom', message: 'edge source must reference an existing node', path: ['edges', i, 'from'] });
    }
    if (!ids.has(edge.to)) {
      ctx.addIssue({ code: 'custom', message: 'edge target must reference an existing node', path: ['edges', i, 'to'] });
    }
    if (edge.from === edge.to) {
      ctx.addIssue({ code: 'custom', message: 'self-loop edges are not allowed', path: ['edges', i, 'to'] });
    }
    const key = `${edge.from}->${edge.to}:${(edge.label ?? '').trim().toLowerCase()}`;
    if (seenEdges.has(key)) {
      ctx.addIssue({ code: 'custom', message: 'duplicate diagram edge', path: ['edges', i] });
    }
    seenEdges.add(key);
  }
}).transform((value): DiagramArtifactData => {
  const direction: DiagramDirection = value.direction ?? 'TB';
  const nodes: DiagramNode[] = value.nodes.map(node => ({
    id: node.id,
    label: node.label,
    ...(node.detail ? { detail: node.detail } : {}),
    ...(node.shape && node.shape !== 'rounded' ? { shape: node.shape } : node.shape === 'rounded' ? { shape: 'rounded' as const } : {}),
  }));
  const edges: DiagramEdge[] = value.edges.map(edge => ({
    from: edge.from,
    to: edge.to,
    ...(edge.label ? { label: edge.label } : {}),
  }));
  const labelById = new Map(nodes.map(node => [node.id, node.label]));
  const branches = nodes.map(node => {
    const outgoing = edges
      .filter(edge => edge.from === node.id)
      .map(edge => {
        const target = labelById.get(edge.to) ?? edge.to;
        return edge.label ? `${edge.label} → ${target}` : `→ ${target}`;
      });
    const parts = [node.detail, outgoing.length ? outgoing.join('; ') : 'Terminal node'].filter(Boolean);
    return {
      title: node.label,
      description: parts.join(' · ').slice(0, 1000),
    };
  });
  const summary = `${direction === 'LR' ? 'Left-to-right' : 'Top-to-bottom'} diagram · ${nodes.length} nodes · ${edges.length} connection${edges.length === 1 ? '' : 's'}`;
  return {
    version: 1,
    format: 'diagram',
    direction,
    nodes,
    edges,
    summary,
    branches,
  };
});

export const parse_diagram_artifact = (value: unknown): DiagramArtifactData | null => {
  const parsed = diagram_artifact_schema.safeParse(value);
  return parsed.success ? parsed.data : null;
};
