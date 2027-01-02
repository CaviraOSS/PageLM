# PageLM native shell (Tauri 2 + Rust)

One repository, one Next.js frontend. The native shell uses the operating
system WebView (WebView2 on Windows, WKWebView on macOS/iOS, WebKitGTK on
Linux, Android System WebView on Android) — there is no bundled Chromium or
Electron runtime. Existing Next.js SSR and Route Handlers stay on the server;
the shell loads the PageLM application over HTTPS in a single primary WebView.

## Targets

| Platform | WebView | Bundles | Config |
| --- | --- | --- | --- |
| Windows | WebView2 | `nsis` EXE, `msi` | `tauri.windows.conf.json` |
| macOS | WKWebView | `app`, `dmg` | `tauri.macos.conf.json` |
| Linux | WebKitGTK 4.1 | `appimage`, `deb`, `rpm` | `tauri.linux.conf.json` |
| Android | System WebView | APK, AAB (`tauri android build`) | `tauri.android.conf.json` |
| iOS/iPadOS | WKWebView | signed IPA (`tauri ios build`) | `tauri.ios.conf.json` |
| Web/PWA | browser engine | Next.js app + optional PWA | shared `src/modules/platform/**` |

## Frontend URL and navigation guard

- Production: `PAGELM_PRODUCTION_URL` at build time, default `https://pagelm.app`.
  Only allowlisted HTTPS PageLM hosts are accepted by `pagelm-core`.
- Debug: `PAGELM_DEV_URL` or `http://localhost:2001` (loopback HTTP only).
- The single `main` WebView is built with `on_navigation` using
  `pagelm_core::is_allowed_navigation`: same-origin only. External links must use
  the `platform_open_external` command, which accepts only `https://` and
  `mailto:` (rejecting `file:`, `javascript:`, `data:`, custom schemes and URLs
  with credentials).

## Capabilities and IPC

- `capabilities/desktop.json` — Linux/macOS/Windows only: window controls,
  dialog, notifications, global shortcuts, scoped filesystem read, tray action
  commands and app commands. No `remote.urls` wildcards; only exact HTTPS
  PageLM origins.
- `capabilities/mobile.json` — Android/iOS only: share sheet (`sharekit`),
  notifications, deep links, dialog and app commands. Desktop tray, global
  shortcuts, window controls and fs scope are not granted on mobile.
- `build.rs` registers the exact command list with
  `tauri_build::AppManifest::commands`; capabilities reference the generated
  `allow-platform-*` permissions, so no unlisted app command is reachable.
- Every `#[tauri::command]` validates its inputs (length, control characters,
  enums, paths, URL schemes) before touching OS APIs or files.

## Local settings and first launch

The shell initializes its own config and data directories before opening the WebView:

| Platform | Config directory | Data directory |
| --- | --- | --- |
| Linux | `$XDG_CONFIG_HOME/pagelm` (default `~/.config/pagelm`) | `$XDG_DATA_HOME/pagelm` (default `~/.local/share/pagelm`) |
| macOS | `~/Library/Application Support/PageLM` | Same as config |
| Windows | `%APPDATA%\PageLM` | `%LOCALAPPDATA%\PageLM` |
| Android / iOS | Tauri `app_config_dir()` | Tauri `app_data_dir()` |

The native setup adapter (`platform.setup.status()` / `platform.setup.complete()`)
uses `settings.json` in the config directory. It reports `required`, `complete`,
or `storage-error`; calling status again retries initialization without erasing
existing settings. Unix directories and settings use owner-only permissions.
Existing files in the former Tauri desktop sandbox are left in place and remain
available through the existing file adapter.

`complete()` can finish local setup without choosing a provider. Optional
provider/model/base URL values are local settings only. Any supplied API key
must be saved by the existing OS credential store before setup completes; it
is not written to `settings.json` or sent to Next.js. The existing desktop
keychain bridge does not support Android/iOS. The remote workspace can only use
credentials on the server; its setup status remains independent, and the
existing web/PWA setup is unchanged.

## Native integrations

| Integration | Native implementation | Web/PWA fallback |
| --- | --- | --- |
| File picker | `tauri-plugin-dialog` via `plugin:dialog\|open/save` + Rust path grant (desktop filesystem paths; Android/iOS `content://` URI document bridging is a follow-up for mobile file import) | `<input type=file>` / File System Access API |
| File access | `platform_file_action` + `platform_grant_paths`, scoped grants, symlink/traversal/dotfile rejection | OPFS (`navigator.storage.getDirectory`) + Blob downloads |
| Drag and drop | Tauri window `tauri://drag-*` events + grants | HTML5 drag/drop events |
| Secure credentials | OS credential store via keyring (`platform_credential_*`) | PageLM server-side AES-256-GCM vault (`/api/v1/providers/credentials`) |
| Notifications | `tauri-plugin-notification` via `platform_notify` | Browser `Notification` API |
| System tray | Tauri 2 tray menu: Open PageLM, New Chat, Quick Focus Timer, Low-Resource Mode, Quit | Unavailable no-op |
| Global shortcuts | `tauri-plugin-global-shortcut`, conflict-safe candidates, desktop-only | Unavailable no-op |
| Deep linking | `tauri-plugin-deep-link` + strict `pagelm-core` route allowlist | `parseDeepLink` + URL validation |
| Mobile share sheet | `tauri-plugin-sharekit` via `platform_share` (also macOS/Windows) | Web Share API, then clipboard |
| External links | `tauri-plugin-opener` behind validated `platform_open_external` | `window.open(..., 'noopener,noreferrer')` after validation |
| Window controls | `platform_window_control` (minimize, maximize, close, fullscreen, focus, drag region) | Fullscreen API / `window.close` where permitted |
| Memory telemetry | `memory.rs` walks process tree (`/proc`, `ps`, PowerShell CIM) and sums RSS including WebView helpers | `performance.measureUserAgentSpecificMemory()` or JS heap fallback with explicit limits |

## Memory telemetry honesty

`platform_memory_usage` sums resident set size (RSS) for the root process and
all descendants, including WebKitWebProcess/NetworkProcess, WKWebView WebContent
helpers and MSEdgeWebView2. RSS sums shared pages more than once and excludes
GPU/driver memory, so snapshots are explicitly marked as estimates with notes.
No fixed RAM footprint is claimed. Browser fallbacks report either the
cross-origin-isolated agent memory or JS heap only; when neither API exists the
snapshot says unavailable and never fabricates a number.

## Commands

```bash
npm run tauri:check        # cargo check on the Tauri crate (needs system WebView headers)
npm run tauri:test         # cargo test for pagelm-core + shell
npm run tauri:dev          # run the shell against http://localhost:2001 (start npm run dev first)
npm run tauri:build        # platform bundle
npm run tauri:android:init # generate Android project (then `npm run tauri -- android build`)
npm run tauri:ios:init     # generate iOS project (then `npm run tauri -- ios build`)
```

Linux build dependencies: `libwebkit2gtk-4.1-dev build-essential curl wget file libxdo-dev libssl-dev libayatana-appindicator3-dev librsvg2-dev`.

`cargo test --manifest-path src-tauri/core/Cargo.toml` builds and tests the pure
Rust core (URL policy, deep-link allowlist, path policy, memory process-tree
parsing) without requiring GTK/WebKitGTK headers.
