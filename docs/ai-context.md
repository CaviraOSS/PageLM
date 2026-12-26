# AI Context

- The backend selects chat and embedding providers in `backend/src/utils/llm/models/index.ts`.
- Provider defaults and environment aliases live in `backend/src/config/env.ts`.
- JSON storage embeds documents in memory; Chroma persists vectors in provider-sized collections.
