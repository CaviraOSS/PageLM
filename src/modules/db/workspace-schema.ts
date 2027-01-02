import type { DatabaseSync } from 'node:sqlite';
import { open_db, verify_foreign_keys_on } from './sqlite.ts';
import { CHAT_ARTIFACT_KINDS } from '../workspace/contracts.ts';

export const WORKSPACE_SCHEMA_VERSION = 3 as const;

export type WorkspaceMigrationPhase = 'before' | 'after_ddl' | 'before_record';

export type WorkspaceMigrationOptions = {
  now?: () => number;
  onMigrationStep?: (version: number, phase: WorkspaceMigrationPhase) => void;
};

export type WorkspaceSchemaStatus = {
  version: number;
  applied: number[];
  existing: number[];
};

export type WorkspaceIntegrityReport = {
  ok: boolean;
  schemaVersion: number;
  foreignKeyViolations: number;
  orphanDocuments: number;
  nullIdDocuments: number;
  orphanMessages: number;
  orphanEmbeddings: number;
  malformedMessageCitations: number;
};

export class WorkspaceSchemaVersionError extends Error {
  readonly code = 'unsupported_schema_version' as const;
  constructor(readonly foundVersion: number, readonly maxSupported: number) {
    super(`unsupported workspace schema version ${foundVersion} (max supported: ${maxSupported})`);
    this.name = 'WorkspaceSchemaVersionError';
  }
}

export class WorkspaceSchemaValidationError extends Error {
  readonly code = 'invalid_workspace_schema' as const;
  constructor(message: string) {
    super(message);
    this.name = 'WorkspaceSchemaValidationError';
  }
}

const BASELINE_COLUMNS: Record<string, readonly string[]> = {
  chats: ['id', 'owner', 'title', 'at'],
  messages: ['seq', 'chat', 'role', 'content', 'at'],
  documents: ['chat', 'filename', 'content', 'id'],
  embeddings: ['document', 'fingerprint', 'chunk', 'vector'],
  workspace_migrations: ['version', 'applied'],
};

const MIGRATION_001_COLUMNS: Record<string, readonly string[]> = {
  notebooks: ['id', 'owner', 'title', 'subject', 'is_default', 'created', 'updated', 'archived'],
  notebook_chats: ['owner', 'notebook_id', 'chat_id'],
  library_sources: [
    'id', 'owner', 'filename', 'mime', 'origin', 'origin_id', 'origin_parent',
    'state', 'original', 'bytes', 'page_count', 'revision', 'created', 'updated',
  ],
  notebook_sources: ['owner', 'notebook_id', 'source_id', 'instructions', 'instructions_rev', 'added', 'updated'],
  chat_sources: ['owner', 'chat_id', 'source_id', 'attached'],
  notebook_progress: ['owner', 'event_id', 'notebook_id'],
};

const MIGRATION_002_COLUMNS: Record<string, readonly string[]> = {
  messages: ['seq', 'chat', 'role', 'content', 'at', 'citations_json'],
  source_segments: ['owner', 'source_id', 'segment', 'page', 'label', 'text'],
  source_chunks: ['id', 'owner', 'source_id', 'segment', 'ordinal', 'start_char', 'end_char'],
  source_vectors: ['chunk_id', 'fingerprint', 'vector'],
  artifacts: [
    'id', 'owner', 'notebook_id', 'kind', 'payload_id', 'title', 'description',
    'legacy', 'config_json', 'payload_json', 'citations_json', 'revision',
    'created', 'updated', 'deleted',
  ],
  artifact_sources: [
    'owner', 'artifact_id', 'source_id', 'ordinal',
    'filename_at_generation', 'source_revision', 'instructions_rev',
  ],
  artifact_cards: ['owner', 'artifact_id', 'card_id'],
};

const MIGRATION_003_COLUMNS: Record<string, readonly string[]> = {
  messages: [...MIGRATION_002_COLUMNS.messages, 'artifact_kind', 'artifact_id'],
};

export const EXPECTED_WORKSPACE_TABLES: Readonly<Record<string, readonly string[]>> = Object.freeze({
  ...BASELINE_COLUMNS,
  ...MIGRATION_001_COLUMNS,
  ...MIGRATION_002_COLUMNS,
  ...MIGRATION_003_COLUMNS,
});

const table_columns = (db: DatabaseSync, table: string): Set<string> => {
  const rows = db.prepare(`pragma table_info(${table})`).all();
  return new Set(rows.map(row => String(row.name)));
};

const has_table = (db: DatabaseSync, table: string): boolean =>
  !!db.prepare("select 1 from sqlite_master where type = 'table' and name = ?").get(table);

const validate_columns = (db: DatabaseSync, spec: Record<string, readonly string[]>): void => {
  for (const [table, required] of Object.entries(spec)) {
    const columns = table_columns(db, table);
    if (columns.size === 0) {
      throw new WorkspaceSchemaValidationError(`missing table ${table}`);
    }
    for (const column of required) {
      if (!columns.has(column)) {
        throw new WorkspaceSchemaValidationError(`missing column ${table}.${column}`);
      }
    }
  }
};

const read_applied_versions = (db: DatabaseSync): number[] => {
  if (!has_table(db, 'workspace_migrations')) return [];
  const rows = db.prepare('select version from workspace_migrations order by version asc').all();
  const versions: number[] = [];
  for (const row of rows) {
    const raw = row.version;
    const num = typeof raw === 'number' ? raw : Number(raw);
    if (!Number.isInteger(num) || num < 1) {
      throw new WorkspaceSchemaValidationError(`invalid workspace_migrations version: ${String(raw)}`);
    }
    if (num > WORKSPACE_SCHEMA_VERSION) {
      throw new WorkspaceSchemaVersionError(num, WORKSPACE_SCHEMA_VERSION);
    }
    versions.push(num);
  }
  return versions;
};

const ensure_baseline_in_tx = (db: DatabaseSync): void => {
  db.exec(`
    CREATE TABLE IF NOT EXISTS chats (
      id TEXT PRIMARY KEY,
      owner TEXT NOT NULL,
      title TEXT NOT NULL,
      at INTEGER NOT NULL
    );
    CREATE INDEX IF NOT EXISTS chats_owner ON chats(owner, at DESC);
    CREATE TABLE IF NOT EXISTS messages (
      seq INTEGER PRIMARY KEY,
      chat TEXT NOT NULL,
      role TEXT NOT NULL,
      content TEXT NOT NULL,
      at INTEGER NOT NULL
    );
    CREATE INDEX IF NOT EXISTS messages_chat ON messages(chat, seq);
    CREATE TABLE IF NOT EXISTS documents (
      chat TEXT NOT NULL,
      filename TEXT NOT NULL,
      content TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS documents_chat ON documents(chat);
    CREATE TABLE IF NOT EXISTS embeddings (
      document TEXT NOT NULL,
      fingerprint TEXT NOT NULL,
      chunk INTEGER NOT NULL,
      vector BLOB NOT NULL,
      PRIMARY KEY(document, fingerprint, chunk)
    );
    CREATE TABLE IF NOT EXISTS workspace_migrations (
      version INTEGER PRIMARY KEY,
      applied INTEGER NOT NULL
    );
  `);
  if (!table_columns(db, 'documents').has('id')) {
    db.exec('ALTER TABLE documents ADD COLUMN id TEXT');
  }
  db.exec('CREATE UNIQUE INDEX IF NOT EXISTS documents_id ON documents(id)');
  validate_columns(db, BASELINE_COLUMNS);
};

type MigrationDef = {
  version: number;
  columns: Record<string, readonly string[]>;
  apply: (db: DatabaseSync) => void;
};

const chat_artifact_kinds_sql = CHAT_ARTIFACT_KINDS.map(kind => `'${kind}'`).join(',');
const artifact_tables_sql = (withChatArtifacts: boolean) => `
  CREATE TABLE IF NOT EXISTS artifacts (
    id TEXT PRIMARY KEY NOT NULL,
    owner TEXT NOT NULL,
    notebook_id TEXT NOT NULL,
    kind TEXT NOT NULL CHECK(kind IN ('smartnotes','podcast','mindmap','flashcards','exam','quiz','report','video'${withChatArtifacts ? ',' + chat_artifact_kinds_sql : ''})),
    payload_id TEXT NOT NULL,
    title TEXT NOT NULL,
    description TEXT NOT NULL DEFAULT '',
    legacy INTEGER NOT NULL CHECK(legacy IN (0,1)),
    config_json TEXT NOT NULL CHECK(json_valid(config_json)),
    payload_json TEXT CHECK(payload_json IS NULL OR json_valid(payload_json)),
    citations_json TEXT NOT NULL DEFAULT '[]' CHECK(json_valid(citations_json)),
    revision INTEGER NOT NULL DEFAULT 1 CHECK(revision>=1),
    created INTEGER NOT NULL,
    updated INTEGER NOT NULL,
    deleted INTEGER,
    UNIQUE(owner,id),
    UNIQUE(owner,kind,payload_id),
    FOREIGN KEY(owner,notebook_id) REFERENCES notebooks(owner,id)
  );
  CREATE INDEX IF NOT EXISTS artifacts_owner_book_updated ON artifacts(owner,notebook_id,deleted,updated DESC,id);
  CREATE INDEX IF NOT EXISTS artifacts_owner_kind_updated ON artifacts(owner,kind,deleted,updated DESC,id);
  CREATE TABLE IF NOT EXISTS artifact_sources (
    owner TEXT NOT NULL,
    artifact_id TEXT NOT NULL,
    source_id TEXT NOT NULL,
    ordinal INTEGER NOT NULL CHECK(ordinal>=0),
    filename_at_generation TEXT NOT NULL,
    source_revision INTEGER NOT NULL CHECK(source_revision>=1),
    instructions_rev INTEGER NOT NULL CHECK(instructions_rev>=1),
    PRIMARY KEY(owner,artifact_id,source_id),
    UNIQUE(owner,artifact_id,ordinal),
    FOREIGN KEY(owner,artifact_id) REFERENCES artifacts(owner,id) ON DELETE CASCADE,
    FOREIGN KEY(owner,source_id) REFERENCES library_sources(owner,id)
  );
  CREATE TABLE IF NOT EXISTS artifact_cards (
    owner TEXT NOT NULL,
    artifact_id TEXT NOT NULL,
    card_id TEXT NOT NULL,
    PRIMARY KEY(owner,artifact_id,card_id),
    UNIQUE(owner,card_id),
    FOREIGN KEY(owner,artifact_id) REFERENCES artifacts(owner,id) ON DELETE CASCADE
  );
`;

const MIGRATIONS: readonly MigrationDef[] = [
  {
    version: 1,
    columns: MIGRATION_001_COLUMNS,
    apply(db) {
      db.exec(`
        CREATE TABLE IF NOT EXISTS notebooks (
          id TEXT PRIMARY KEY NOT NULL,
          owner TEXT NOT NULL,
          title TEXT NOT NULL,
          subject TEXT NOT NULL,
          is_default INTEGER NOT NULL CHECK(is_default IN (0,1)),
          created INTEGER NOT NULL,
          updated INTEGER NOT NULL,
          archived INTEGER,
          UNIQUE(owner,id),
          CHECK(is_default=0 OR archived IS NULL)
        );
        CREATE UNIQUE INDEX IF NOT EXISTS notebooks_one_default ON notebooks(owner) WHERE is_default=1;
        CREATE INDEX IF NOT EXISTS notebooks_owner_updated ON notebooks(owner,updated DESC,id);
        CREATE UNIQUE INDEX IF NOT EXISTS chats_owner_id ON chats(owner,id);
        CREATE TABLE IF NOT EXISTS notebook_chats (
          owner TEXT NOT NULL,
          notebook_id TEXT NOT NULL,
          chat_id TEXT NOT NULL,
          PRIMARY KEY(owner,chat_id),
          FOREIGN KEY(owner,notebook_id) REFERENCES notebooks(owner,id),
          FOREIGN KEY(owner,chat_id) REFERENCES chats(owner,id) ON DELETE CASCADE
        );
        CREATE INDEX IF NOT EXISTS notebook_chats_by_book ON notebook_chats(owner,notebook_id,chat_id);
        CREATE TABLE IF NOT EXISTS library_sources (
          id TEXT PRIMARY KEY NOT NULL,
          owner TEXT NOT NULL,
          filename TEXT NOT NULL,
          mime TEXT,
          origin TEXT NOT NULL CHECK(origin IN ('upload','legacy-chat','planner')),
          origin_id TEXT,
          origin_parent TEXT,
          state TEXT NOT NULL CHECK(state IN ('pending','ready','unavailable','deleted')),
          original BLOB,
          bytes INTEGER NOT NULL DEFAULT 0 CHECK(bytes>=0),
          page_count INTEGER CHECK(page_count>=1),
          revision INTEGER NOT NULL DEFAULT 1 CHECK(revision>=1),
          created INTEGER NOT NULL,
          updated INTEGER NOT NULL,
          UNIQUE(owner,id),
          CHECK(bytes=coalesce(length(original),0))
        );
        CREATE UNIQUE INDEX IF NOT EXISTS library_sources_origin ON library_sources(owner,origin,origin_id) WHERE origin_id IS NOT NULL;
        CREATE INDEX IF NOT EXISTS library_sources_owner_updated ON library_sources(owner,state,updated DESC,id);
        CREATE TABLE IF NOT EXISTS notebook_sources (
          owner TEXT NOT NULL,
          notebook_id TEXT NOT NULL,
          source_id TEXT NOT NULL,
          instructions TEXT NOT NULL DEFAULT '' CHECK(length(instructions)<=2000),
          instructions_rev INTEGER NOT NULL DEFAULT 1 CHECK(instructions_rev>=1),
          added INTEGER NOT NULL,
          updated INTEGER NOT NULL,
          PRIMARY KEY(owner,notebook_id,source_id),
          FOREIGN KEY(owner,notebook_id) REFERENCES notebooks(owner,id),
          FOREIGN KEY(owner,source_id) REFERENCES library_sources(owner,id)
        );
        CREATE INDEX IF NOT EXISTS notebook_sources_by_source ON notebook_sources(owner,source_id);
        CREATE TABLE IF NOT EXISTS chat_sources (
          owner TEXT NOT NULL,
          chat_id TEXT NOT NULL,
          source_id TEXT NOT NULL,
          attached INTEGER NOT NULL,
          PRIMARY KEY(owner,chat_id,source_id),
          FOREIGN KEY(owner,chat_id) REFERENCES chats(owner,id) ON DELETE CASCADE,
          FOREIGN KEY(owner,source_id) REFERENCES library_sources(owner,id)
        );
        CREATE INDEX IF NOT EXISTS chat_sources_by_source ON chat_sources(owner,source_id);
        CREATE TABLE IF NOT EXISTS notebook_progress (
          owner TEXT NOT NULL,
          event_id TEXT NOT NULL,
          notebook_id TEXT NOT NULL,
          PRIMARY KEY(owner,event_id),
          FOREIGN KEY(owner,notebook_id) REFERENCES notebooks(owner,id)
        );
        CREATE INDEX IF NOT EXISTS notebook_progress_by_book ON notebook_progress(owner,notebook_id,event_id);
      `);
    },
  },
  {
    version: 2,
    columns: MIGRATION_002_COLUMNS,
    apply(db) {
      db.exec(`
        CREATE TABLE IF NOT EXISTS source_segments (
          owner TEXT NOT NULL,
          source_id TEXT NOT NULL,
          segment INTEGER NOT NULL CHECK(segment>=1),
          page INTEGER CHECK(page>=1),
          label TEXT,
          text TEXT NOT NULL,
          PRIMARY KEY(owner,source_id,segment),
          FOREIGN KEY(owner,source_id) REFERENCES library_sources(owner,id) ON DELETE CASCADE
        );
        CREATE UNIQUE INDEX IF NOT EXISTS source_segments_pdf_page ON source_segments(owner,source_id,page) WHERE page IS NOT NULL;
        CREATE TABLE IF NOT EXISTS source_chunks (
          id TEXT PRIMARY KEY NOT NULL,
          owner TEXT NOT NULL,
          source_id TEXT NOT NULL,
          segment INTEGER NOT NULL,
          ordinal INTEGER NOT NULL CHECK(ordinal>=0),
          start_char INTEGER NOT NULL CHECK(start_char>=0),
          end_char INTEGER NOT NULL CHECK(end_char>start_char),
          UNIQUE(owner,source_id,segment,ordinal),
          FOREIGN KEY(owner,source_id,segment) REFERENCES source_segments(owner,source_id,segment) ON DELETE CASCADE
        );
        CREATE TABLE IF NOT EXISTS source_vectors (
          chunk_id TEXT NOT NULL REFERENCES source_chunks(id) ON DELETE CASCADE,
          fingerprint TEXT NOT NULL,
          vector BLOB NOT NULL,
          PRIMARY KEY(chunk_id,fingerprint)
        );
      `);
      if (!table_columns(db, 'messages').has('citations_json')) {
        db.exec('ALTER TABLE messages ADD COLUMN citations_json TEXT CHECK(citations_json IS NULL OR json_valid(citations_json))');
      }
      db.exec(artifact_tables_sql(false));
    },
  },
  {
    version: 3,
    columns: MIGRATION_003_COLUMNS,
    apply(db) {
      db.exec(`
        ALTER TABLE artifacts RENAME TO artifacts_v2;
        ALTER TABLE artifact_sources RENAME TO artifact_sources_v2;
        ALTER TABLE artifact_cards RENAME TO artifact_cards_v2;
        DROP INDEX artifacts_owner_book_updated;
        DROP INDEX artifacts_owner_kind_updated;
        ${artifact_tables_sql(true)}
        INSERT INTO artifacts SELECT * FROM artifacts_v2;
        INSERT INTO artifact_sources SELECT * FROM artifact_sources_v2;
        INSERT INTO artifact_cards SELECT * FROM artifact_cards_v2;
        DROP TABLE artifact_sources_v2;
        DROP TABLE artifact_cards_v2;
        DROP TABLE artifacts_v2;
        ALTER TABLE messages ADD COLUMN artifact_kind TEXT CHECK(artifact_kind IS NULL OR (role = 'assistant' AND artifact_kind IN (${chat_artifact_kinds_sql})));
        ALTER TABLE messages ADD COLUMN artifact_id TEXT REFERENCES artifacts(id) ON DELETE SET NULL CHECK(artifact_id IS NULL OR artifact_kind IS NOT NULL);
      `);
    },
  },
];

export const ensure_source_expansion_tables = (db: DatabaseSync): void => {
  const existing = Number(
    db.prepare(
      "SELECT COUNT(*) AS n FROM sqlite_master WHERE type = 'table' AND name IN ('source_intel','source_annotations','source_versions','source_tags','source_integrations')"
    ).get()?.n ?? 0
  );
  if (existing === 5) return;
  db.exec(`
    CREATE TABLE IF NOT EXISTS source_intel (
      owner TEXT NOT NULL,
      source_id TEXT NOT NULL,
      content_sha256 TEXT,
      simhash TEXT,
      signature_json TEXT NOT NULL DEFAULT '[]' CHECK(json_valid(signature_json)),
      ocr_status TEXT NOT NULL DEFAULT 'not_needed',
      ocr_detail TEXT,
      meta_json TEXT NOT NULL DEFAULT '{}' CHECK(json_valid(meta_json)),
      credibility_json TEXT NOT NULL DEFAULT '{}' CHECK(json_valid(credibility_json)),
      updated INTEGER NOT NULL,
      PRIMARY KEY(owner, source_id),
      FOREIGN KEY(owner, source_id) REFERENCES library_sources(owner,id) ON DELETE CASCADE
    );
    CREATE INDEX IF NOT EXISTS source_intel_sha ON source_intel(owner, content_sha256);
    CREATE TABLE IF NOT EXISTS source_annotations (
      id TEXT PRIMARY KEY NOT NULL,
      owner TEXT NOT NULL,
      source_id TEXT NOT NULL,
      kind TEXT NOT NULL CHECK(kind IN ('highlight','note')),
      color TEXT NOT NULL CHECK(color IN ('yellow','green','blue','pink','purple')),
      page INTEGER CHECK(page IS NULL OR page>=1),
      segment INTEGER CHECK(segment IS NULL OR segment>=1),
      start_char INTEGER CHECK(start_char IS NULL OR start_char>=0),
      end_char INTEGER CHECK(end_char IS NULL OR end_char>start_char),
      quote TEXT NOT NULL DEFAULT '',
      note TEXT NOT NULL DEFAULT '',
      created INTEGER NOT NULL,
      updated INTEGER NOT NULL,
      FOREIGN KEY(owner, source_id) REFERENCES library_sources(owner,id) ON DELETE CASCADE
    );
    CREATE INDEX IF NOT EXISTS source_annotations_by_source ON source_annotations(owner, source_id, created, id);
    CREATE TABLE IF NOT EXISTS source_versions (
      id TEXT PRIMARY KEY NOT NULL,
      owner TEXT NOT NULL,
      source_id TEXT NOT NULL,
      revision INTEGER NOT NULL CHECK(revision>=1),
      filename TEXT NOT NULL,
      mime TEXT,
      bytes INTEGER NOT NULL DEFAULT 0 CHECK(bytes>=0),
      page_count INTEGER CHECK(page_count IS NULL OR page_count>=1),
      segments_json TEXT NOT NULL DEFAULT '[]' CHECK(json_valid(segments_json)),
      diff_json TEXT NOT NULL DEFAULT '{}' CHECK(json_valid(diff_json)),
      created INTEGER NOT NULL,
      UNIQUE(owner, source_id, revision),
      FOREIGN KEY(owner, source_id) REFERENCES library_sources(owner,id) ON DELETE CASCADE
    );
    CREATE TABLE IF NOT EXISTS source_tags (
      owner TEXT NOT NULL,
      source_id TEXT NOT NULL,
      tag TEXT NOT NULL CHECK(length(tag)>=1 AND length(tag)<=40),
      kind TEXT NOT NULL CHECK(kind IN ('auto','user')),
      created INTEGER NOT NULL,
      PRIMARY KEY(owner, source_id, tag, kind),
      FOREIGN KEY(owner, source_id) REFERENCES library_sources(owner,id) ON DELETE CASCADE
    );
    CREATE INDEX IF NOT EXISTS source_tags_by_owner ON source_tags(owner, tag, source_id);
    CREATE TABLE IF NOT EXISTS source_integrations (
      owner TEXT NOT NULL,
      kind TEXT NOT NULL CHECK(kind IN ('zotero')),
      config_json TEXT NOT NULL CHECK(json_valid(config_json)),
      updated INTEGER NOT NULL,
      PRIMARY KEY(owner, kind)
    );
  `);
};

export const validate_workspace_schema = (db: DatabaseSync): void => {
  validate_columns(db, EXPECTED_WORKSPACE_TABLES);
};

export const get_workspace_schema_version = (db: DatabaseSync): number => {
  const versions = read_applied_versions(db);
  return versions.length ? versions[versions.length - 1] : 0;
};

export const ensure_workspace_schema = (
  db: DatabaseSync,
  options: WorkspaceMigrationOptions = {}
): WorkspaceSchemaStatus => {
  if (db.isTransaction) {
    throw new Error('ensure_workspace_schema cannot run inside an existing transaction');
  }
  verify_foreign_keys_on(db);

  const initialVersions = read_applied_versions(db);
  const allApplied = MIGRATIONS.every(m => initialVersions.includes(m.version));
  if (allApplied) {
    ensure_source_expansion_tables(db);
    validate_workspace_schema(db);
    return {
      version: WORKSPACE_SCHEMA_VERSION,
      applied: [],
      existing: initialVersions,
    };
  }

  const now = options.now ?? (() => Date.now());
  const existingSet = new Set<number>();
  const applied: number[] = [];

  db.exec('BEGIN IMMEDIATE');
  try {
    ensure_baseline_in_tx(db);
    for (const version of read_applied_versions(db)) existingSet.add(version);
    db.exec('COMMIT');
  } catch (err) {
    if (db.isTransaction) db.exec('ROLLBACK');
    throw err;
  }

  for (const migration of MIGRATIONS) {
    db.exec('BEGIN IMMEDIATE');
    try {
      const currentVersions = read_applied_versions(db);
      if (currentVersions.includes(migration.version)) {
        existingSet.add(migration.version);
        validate_columns(db, migration.columns);
        db.exec('COMMIT');
        continue;
      }
      options.onMigrationStep?.(migration.version, 'before');
      migration.apply(db);
      options.onMigrationStep?.(migration.version, 'after_ddl');
      validate_columns(db, migration.columns);
      options.onMigrationStep?.(migration.version, 'before_record');
      db.prepare('INSERT INTO workspace_migrations (version, applied) VALUES (?, ?)').run(migration.version, now());
      db.exec('COMMIT');
      applied.push(migration.version);
    } catch (err) {
      if (db.isTransaction) db.exec('ROLLBACK');
      throw err;
    }
  }

  ensure_source_expansion_tables(db);
  validate_workspace_schema(db);
  return {
    version: WORKSPACE_SCHEMA_VERSION,
    applied,
    existing: [...existingSet].sort((a, b) => a - b),
  };
};

export const open_workspace_db = (
  override?: string,
  options?: WorkspaceMigrationOptions
): DatabaseSync => {
  const db = open_db('chats.sqlite', override);
  try {
    ensure_workspace_schema(db, options);
    return db;
  } catch (err) {
    db.close();
    throw err;
  }
};

export const inspect_workspace_integrity = (db: DatabaseSync): WorkspaceIntegrityReport => {
  const schemaVersion = get_workspace_schema_version(db);
  const fkViolations = db.prepare('pragma foreign_key_check').all().length;
  const orphanDocuments = Number(
    db.prepare('SELECT COUNT(*) AS n FROM documents d LEFT JOIN chats c ON c.id = d.chat WHERE c.id IS NULL').get()?.n ?? 0
  );
  const nullIdDocuments = Number(
    db.prepare('SELECT COUNT(*) AS n FROM documents WHERE id IS NULL').get()?.n ?? 0
  );
  const orphanMessages = Number(
    db.prepare('SELECT COUNT(*) AS n FROM messages m LEFT JOIN chats c ON c.id = m.chat WHERE c.id IS NULL').get()?.n ?? 0
  );
  const orphanEmbeddings = Number(
    db.prepare('SELECT COUNT(*) AS n FROM embeddings e LEFT JOIN documents d ON d.id = e.document WHERE d.id IS NULL').get()?.n ?? 0
  );
  const hasCitationsCol = table_columns(db, 'messages').has('citations_json');
  const malformedMessageCitations = hasCitationsCol
    ? Number(db.prepare('SELECT COUNT(*) AS n FROM messages WHERE citations_json IS NOT NULL AND NOT json_valid(citations_json)').get()?.n ?? 0)
    : 0;

  return {
    ok: fkViolations === 0 && malformedMessageCitations === 0,
    schemaVersion,
    foreignKeyViolations: fkViolations,
    orphanDocuments,
    nullIdDocuments,
    orphanMessages,
    orphanEmbeddings,
    malformedMessageCitations,
  };
};
