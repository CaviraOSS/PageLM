# Decisions

## 2026-10-01: Gemini model refresh

- Default Gemini chat to `gemini-2.5-flash` and embeddings to `gemini-embedding-001`.
- Prefer uppercase Gemini environment variables while retaining lowercase aliases.
- Existing Chroma collections may need recreation when their stored vector dimensions differ.
- Exclude tests from backend build output and exclude `backend/dist` from Vitest discovery.
