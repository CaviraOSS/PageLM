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

## Storage and access

SQLite databases and generated files are stored under `storage/`. A browser session uses an anonymous bearer cookie; it is not a user account or a substitute for authentication on a publicly exposed service. Protect the storage directory and back it up before upgrades. Realtime features use the custom server in `next-server.mjs` and require WebSocket connections.

Instances sharing the same SQLite storage coordinate active jobs. Automatic recovery of a dead worker uses a kernel boot and PID namespace identifier where available. Jobs from other or unknown namespaces, including old unscoped active jobs, are not automatically declared dead; inspect their originating workers before reconciling them. SQLite storage on network filesystems and public deployment have not been verified.

ExamLab includes a chemical bonding example. Additional exam definitions can be placed in `modules/*.yml`; a local definition with the same ID overrides the example. Smart Notes PDFs use the bundled font and reject text containing unsupported characters rather than silently removing them.
