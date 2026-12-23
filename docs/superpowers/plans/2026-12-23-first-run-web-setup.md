# First-Run Web Setup Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Let a fresh PageLM install be configured from the website by writing provider settings to `.env` and applying them immediately.

**Architecture:** Add a backend setup module that detects unconfigured installs, validates provider credentials, updates `.env` line-by-line atomically, persists the selected model, and exposes discovery metadata. Add guarded Next API routes and a first-run full-screen wizard plus a later connection form on the AI models page. `/chats` carries `setupRequired` so normal startup still only requests `/chats`.

**Tech Stack:** TypeScript NodeNext (compiled to `dist`), Next route handlers, vanilla JS SPA, node:test.

**Spec:** `docs/superpowers/specs/2026-12-23-first-run-web-setup-design.md`

## Global Constraints
- Preserve pre-existing uncommitted changes; no commits requested.
- Secrets never returned by GET endpoints or logged; `.env` written atomically with mode `0600`.
- Every new API route guarded by `allowed(req)`.
- Startup must not issue more than `/chats` when `setupRequired` is absent/false.
- Explicit env objects passed to `generate()` are never overridden by saved selection.

## Review Focus
- `.env` values containing spaces, quotes, `#`, or `$` must round-trip and never inject new lines.
- Saving a blank base URL must leave the provider default in effect and not write an empty base env key.
- Failed validation must not modify `.env`, `process.env`, or saved selection.
- Reconciling an existing key on the provider connection form (blank API key) should not expose or erase the stored secret.
- Discovery must work with candidate credentials before they are saved, without persisting them.

---

### Task 1: Setup backend module and tests

**Files:** Create `src/providers/llm/setup.ts`, `tests/first-run-setup.test.mjs`; modify `src/providers/llm/models.ts` to export endpoint validation.

**Interfaces:**
- `setup_required(env, cwd?): boolean`
- `setup_providers(env?): {id,label,apiKeyEnv,baseUrlEnv,modelEnv,baseUrl,modelDefault,keyRequired,configured}[]`
- `update_env_file(cwd, updates: Record<string,string>): void`
- `save_setup(input: {provider, apiKey?, baseUrl?, model}, env?): {provider, model, setupRequired: false}`
- `discover_setup_models(input: {provider, apiKey?, baseUrl?}, env?): Promise<{provider, models, remoteError}>`

- [ ] Write tests for detection, env preservation/quoting/mode/rejection, save validation/persistence/blank base, candidate discovery, metadata secrecy.
- [ ] Run `node --test tests/first-run-setup.test.mjs` and confirm RED (missing `dist/providers/llm/setup.js`).
- [ ] Implement setup module; export `validate_provider_config` from `models.ts`.
- [ ] Build with `npx tsc -p tsconfig.backend.json`; run new test green.

### Task 2: Setup API routes and `/chats` flag

**Files:** Create `src/app/api/v1/setup/route.ts`, `src/app/api/v1/setup/discover/route.ts`; modify `src/app/chats/[[...id]]/route.ts`.

**Interfaces:**
- `GET /api/v1/setup` → `{success:true, setupRequired, providers}`
- `POST /api/v1/setup` → `{success:true, provider, model, setupRequired:false}`
- `POST /api/v1/setup/discover` → `{success:true, provider, models, remoteError}`
- `/chats` no-id GET response includes `setupRequired`.

- [ ] Add route guard/error mapping (ModelError status, validation/body errors 400).
- [ ] Add `setupRequired` to chats response and route static checks to tests.

### Task 3: Frontend setup wizard, connection form, CSS, docs

**Files:** Modify `public/workspace-preview/live.js`, `public/workspace-preview/style.css`, `.env.example`, `README.md`.

- [ ] Store `setupRequired` from `/chats`; when true render full-screen wizard with `.setup-provider`, key/base/model inputs, fetch-models button, `.setup-model-list`, manual model entry, finish, skip; no setup fetch unless required.
- [ ] Add provider connection form to AI models view reusing setup endpoints.
- [ ] Add CSS and docs; run new test + static checks.

### Task 4: Verification

- [ ] Run `npx tsc -p tsconfig.backend.json`.
- [ ] Run `node --test tests/first-run-setup.test.mjs tests/model-discovery.test.mjs tests/workspace-reminders.test.mjs`.
- [ ] Run full `npm test`.
