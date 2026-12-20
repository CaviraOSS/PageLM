# PageLM

PageLM is a Next.js study workspace with chat, sources, flashcards, quizzes, a planner and other study tools. This branch is still under development.

## Run locally

Use Node.js 22.18 or newer. From the project directory:

```sh
npm install
cp .env.example .env
npm run build
npm start
```

Open `http://localhost:2001` with the example configuration. Without an `APP_PORT` setting, the server uses port 3000. It listens on `127.0.0.1`; keep the working directory at the project root so it can find its assets and storage. For development, run `npm run dev`. Run the build and integration checks with `npm test`.

Next loads `.env` and its environment-specific variants. Values already set in the shell take precedence. `PUBLIC_APP_HOST`, when set, must match the origin used to access the app, including its scheme and port.

## Model and speech configuration

Text generation defaults to Ollama at `http://localhost:11434`, using the `llama4` model. Set `OLLAMA_BASE_URL` and `OLLAMA_MODEL` for a different local server or model. For Gemini, set `LLM_PROVIDER=gemini` and `GEMINI_API_KEY`; `GEMINI_MODEL` overrides the default model. Other configured providers are listed in `src/providers/llm/index.ts`. Models used for structured lessons must support their provider's schema-constrained output.

Transcription defaults to OpenAI and requires `OPENAI_API_KEY`. `TRANSCRIPTION_PROVIDER` also supports `google`, `assemblyai`, and `elevenlabs`; each needs its own credentials and supports its own audio formats. Podcast speech defaults to Edge; `TTS_PROVIDER` selects another configured provider. Model and speech providers receive the material submitted to them.

For transcripts longer than 50 characters, the first 50,000 characters are also sent to the configured text model to generate structured study materials. If that generation fails, the transcription is still returned with a `studyMaterialsError` indication. Study materials generated from a truncated transcript are marked accordingly.

DOCX extraction rejects archives with more than 1,024 files or 8 MiB of expanded contents, in addition to the upload size limit. This bounds decompression before the document parser runs.

Planner attachments are limited to 128 MiB per user session across all tasks. Set `PAGELM_SOURCE_BYTES_PER_SESSION` to a positive integer to change the limit, and use the same value on every instance sharing storage. Existing attachments are kept if the limit is reduced; remove sources to free the session's quota. Use a filesystem quota to bound total storage across sessions.

Each user session can save up to 100 generated PDFs and 100 podcasts, with a 128 MiB limit for each category. Set `PAGELM_FILES_PER_KIND` and `PAGELM_FILE_BYTES_PER_KIND` to positive integers to change those limits; instances sharing storage must use the same settings. The workspace lists saved files and lets their owner delete them. Existing files above the limit are kept; remove some before saving more. Deletion frees the logical quota but may not shrink the SQLite file on disk. Files belonging to expired sessions are not automatically removed.

Each generated-file SQLite database is also limited to 2 GiB by default, including files from expired sessions. Set `PAGELM_GENERATED_DB_BYTES` to change the limit, and use the same value on every instance sharing storage. Existing databases larger than the configured limit are not truncated; SQLite can reuse free pages, but new writes may fail until space is reclaimed. The limit applies to the database file, not temporary files or journals; use filesystem quotas for a total disk limit.

Sessions expire 30 days after creation. Run `npm run storage:prune` from the project directory to report generated PDFs and podcasts for expired and missing sessions separately, without deleting files. After backing up `storage/` and reviewing the result, `npm run storage:prune -- --apply` deletes files whose session records are known to be expired. A missing session record does not prove expiry: it may result from a reset or restoration, although expired records are also periodically removed. Only after investigating and backing up, use `npm run storage:prune -- --apply --include-missing` to delete those files too. The command rechecks session status under a database write lock and only affects generated PDFs and podcasts. Deleted SQLite pages can be reused, but the database file may not shrink.

## Storage and access

SQLite databases and generated files are stored under `storage/`. A browser session uses an anonymous bearer cookie; it is not a user account or a substitute for authentication on a publicly exposed service. On POSIX systems the app creates database files with owner-only permissions and rejects database-file symlinks. Keep the storage directory inaccessible to untrusted writers and back it up before upgrades; use filesystem access controls where POSIX permissions are not enforced. Realtime features use the custom server in `next-server.mjs` and require WebSocket connections.

Instances sharing the same SQLite storage coordinate active jobs. Automatic recovery of a dead worker uses a kernel boot and PID namespace identifier, and checks process start times where available to detect reused PIDs. Jobs from other or unknown namespaces, including old unscoped active jobs, are not automatically declared dead; inspect their originating workers before reconciling them. Older jobs without start times cannot be checked for PID reuse. SQLite storage on network filesystems and public deployment have not been verified.

A session can run at most two chat generations at once; completed jobs retained briefly for replay do not count against that limit.

Schedule reminders in the planner. Due reminders remain in SQLite until the workspace connects to `/ws/planner`, then appear in the open workspace. While connected, the planner also emits a morning digest, periodic break reminders and an evening review during their scheduled windows using the server's local time. These events are deduplicated across instances. The WebSocket does not guarantee delivery after a disconnection and does not create operating-system notifications.

The planner supports up to 1,000 tasks per user session, matching its bounded task listing and scheduling. Older databases with more than 1,000 tasks may have tasks outside the listing; remove tasks using their IDs until the count is below the limit.

ExamLab includes a chemical bonding example. Additional exam definitions can be placed in `modules/*.yml`; a local definition with the same ID overrides the example. Smart Notes PDFs use the bundled font and reject text containing unsupported characters rather than silently removing them.
