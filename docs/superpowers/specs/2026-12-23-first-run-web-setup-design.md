# First-run web setup design

## Intent
When PageLM starts without AI provider configuration, let the user configure it in the website instead of editing `.env` by hand. The website writes the same `.env` format PageLM already uses, so setup survives restarts and remains inspectable/editable.

## Goals
- Detect an unconfigured first run and show a setup screen instead of an unusable workspace.
- Let the user pick a provider, enter an API key/base URL, fetch models from the provider (or type one manually), pick a model, and finish.
- Persist settings to `.env` without clobbering unrelated lines/comments, update the running server immediately, and keep `.env` private.
- Allow reconfiguring the provider connection later from the website.
- Preserve existing `.env` behavior, APIs, and tests, including the startup request contract (`/chats` only).

## Non-goals
- Per-user accounts or remote secret storage.
- Editing unrelated `.env` keys (embeddings, speech, app port) through setup.
- Restarting the server as part of setup.

## Constraints
- `.env` is gitignored and is the canonical configuration source after setup.
- `.env` values are read by `@next/env` at startup; the running process must also receive changes immediately.
- API routes use the existing `allowed(req)` same-origin guard and `read_body`/`reply` helpers.
- Secrets are never returned by GET endpoints or logged.
- Initial SPA boot must not add requests beyond `/chats` when setup is not required.

## Approaches considered
- **A: save to `storage/app-settings.json`** — isolated and simple, but duplicates the env configuration model and diverges from how providers are already configured.
- **B: write `.env` (chosen)** — one configuration format, familiar, works after restart, and can preserve comments through a line-aware updater. Trade-off: secrets live in a plaintext file, so the file is written with `0600` permissions and never exposed through the API.
- **C: separate config database** — more machinery than needed for a single local configuration file and still separate from `.env`.

## Detection
Add `setup_required(env, cwd)` in `src/providers/llm/setup.ts`. Setup is required when no provider is configured:

- no explicit `LLM_PROVIDER` is set, and
- no provider API key variable is set, and
- no saved runtime model selection exists.

A fresh launch with no `.env` therefore shows setup. An existing `.env` with `LLM_PROVIDER=ollama` (or any provider key) counts as configured. A completed web setup writes `LLM_PROVIDER`, so later launches skip setup. The SPA learns the flag from the existing `/chats` response (`setupRequired`); an absent flag means false, so existing fakes and tests are unaffected.

## Backend
### Setup module (`src/providers/llm/setup.ts`)
- Provider metadata for forms: `id`, label, API-key env name, base-URL env name, model env name, default base URL, default model, whether a key is required. Never includes current secret values (only `configured`/`hasKey` if useful).
- `setup_required(env, cwd)` implementing the rule above.
- Line-aware `.env` reader/updater:
  - Parses `KEY=VALUE` lines (tolerating `export`, whitespace, blank/comment lines), preserves comments and unrelated keys verbatim.
  - Updates existing keys in place and appends missing keys.
  - Values with non-trivial characters are quoted/escaped so `@next/env` reads them back correctly; control characters/newlines are rejected.
  - Writes atomically (temp file in same directory, `0600`, rename). Creates `.env` with `0600` if absent.
- `save_setup(input, env)`:
  - Validates provider via `provider_settings`, model via `valid_model_name`, and URL via the same rules as `generate`/discovery (HTTPS, or HTTP only for local/loopback providers). API key is optional only where the provider requires none (e.g. Ollama/local proxies).
  - Builds the candidate env, verifies it produces valid provider settings, writes `LLM_PROVIDER`, the provider's key/base/model env vars to `.env`, updates `process.env` in place for those keys, and saves the selected model with `save_selection`.
  - Leaves other `.env` keys untouched. If the base URL field is blank, the provider default is used (not written unless explicitly provided).
- `discover_setup_models(input)` builds a temporary env with candidate provider/key/base URL (without saving) and calls `list_models` for that provider, so users can fetch models before saving credentials.

### API routes
All guarded by `allowed(req)`; errors map `ModelError` to its status and other validation errors to `400`.

- `GET /api/v1/setup` → `{ setupRequired, providers: [...] }` (metadata only, no secrets).
- `POST /api/v1/setup` body `{ provider, apiKey?, baseUrl?, model }` → saves config and returns `{ provider, model, setupRequired: false }`.
- `POST /api/v1/setup/discover` body `{ provider, apiKey?, baseUrl? }` → `{ provider, models, remoteError }` using candidate credentials without saving.
- `src/app/chats/[[...id]]/route.ts` adds `setupRequired: setup_required(process.env)` to the no-id GET response.

## Frontend (`public/workspace-preview/`)
- Store `setupRequired` from the `/chats` response. When true (and not skipped for this page load), render a full-screen setup view instead of the workspace:
  - Provider picker (`.setup-provider`), API key password input, base URL input, model input plus **Fetch models** button (`.setup-model-list` populated from `/api/v1/setup/discover`), manual model entry always available, **Finish setup** button.
  - Inline error/success handling; loading states; links/hints explaining `.env` storage.
  - **Skip for now** dismisses the wizard for the current page load so the app remains usable offline.
- On success, refresh the app state/sessions and render the workspace; no hard reload required (but reload works because `.env` persists).
- AI models page gets a **Provider connection** section/form that reuses the same endpoints so credentials/base URL can be changed later. Existing model discovery/manual model/selection UI stays.
- New CSS classes and accessible labels; no auto-fetch of setup endpoints unless setup is required or the user opens the form.

## Tests (TDD)
New `tests/first-run-setup.test.mjs`:
- Detection: empty env requires setup; explicit provider/key or saved selection does not.
- `.env` updater preserves comments/unrelated lines, updates existing keys, appends missing keys, quotes tricky values, sets `0600`, rejects newline/control injection.
- Save setup writes `.env`, updates env overrides, persists selected model, validates provider/model/URL/credentials, and generation with the resulting env uses the new provider/model.
- Candidate discovery uses supplied key/base URL without persisting them.
- API routes include `allowed(req)` guards; error status mapping.
- UI/static checks: setup endpoint use, wizard form hook, model fetch/manual entry, `.env` config hint, CSS classes; startup still issues only `/chats` when `setupRequired` is absent/false.
- Existing tests (`model-discovery`, `workspace-reminders`, `next-security`, student/learning) continue to pass via full `npm test`.

## Docs
- Update `README.md` and `.env.example` comments to describe first-run web setup and that it writes `.env` (secrets stored locally, file permissions `0600`, gitignored).

## Left to the builder
- Exact provider-field labels/default values and copy.
- Atomic-write and quoting implementation details.
- Ensuring the setup view reuses existing SPA styling conventions.
