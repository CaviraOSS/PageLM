# PageLM agent guide

## Make and verify a change

- Use Node.js 22.18+ and npm. Run `npm run dev` from the repo root: `next-server.mjs` starts Next.js and handles the app's WebSocket upgrades.
- Run `npm test` before delivery unless the change is documentation-only. It builds the browser assets and both TypeScript targets before running the Node tests. For a focused test, build its dependencies first; several tests read generated files or import `dist/`.
- For visible changes, check Chromium at 1440, 768, and 390 px and inspect the screenshots. Use synthetic data with an isolated working directory for app tests. Keep `.env`, provider credentials, and `storage/` out of git and shared artifacts.

## Find the right code

- **Workspace UI:** Next.js App Router lives under `src/app/`. The `(workspace)` route group has a persistent layout, an entry page at `/`, and a page for each workspace URL under `workspace/`. API URL contracts are unchanged. Shared UI lives in `_components/`; page-specific React components live beside their route's `page.tsx`. The shared layout, atmosphere, navigation, Sessions, Studio, Transcribe, Study companion, Practice quiz, Mind map and Podcast are React-owned. The temporary `_runtime/` compatibility scripts are the source of the old renderer, data and actions for unported views; `build:studio` assembles the compatibility module for Next.js to bundle. Do not edit the generated module or generated CSS. The bridge publishes snapshots/actions to React without creating independent roots.
- **React migration:** Build real JSX pages under `src/app/`. Give React exclusive ownership of each migrated subtree: port its event handlers with its markup rather than inserting HTML strings or letting legacy listeners rewrite it. Preserve existing bookmarks, layout settings, focus and keyboard behavior, drafts, and in-flight chat. Keep any compatibility adapter temporary and scoped to the boundary.
- **Routes and data:** Inspect `src/app/**/route.ts` before assigning a page URL. Paths such as `/chats`, `/sessions`, `/planner`, and `/smartnotes` already serve backend requests. The workspace uses `/chats` for conversation history; `/api/v1/chats` is a different API. Reuse existing route contracts and session ownership checks rather than duplicating them in the UI.
- **Styling:** Change Tailwind CSS sources in `styles/workspace/` or `scripts/studio-ui/style.css`, not generated CSS in `public/workspace-preview/`. Regenerate with `npm run build:studio`. Preserve stylesheet order, the no-Preflight setup, and the separate Sessions/Sources and Studio palettes.
- **Generated content:** For SmartNotes components and export, see [docs/smartnotes-components.md](docs/smartnotes-components.md). Keep untrusted lesson HTML inside the existing sandboxed iframe; it is not a page template and should stay separate from the React migration.
