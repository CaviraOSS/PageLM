import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

const root = new URL('..', import.meta.url).pathname;
const read = (path) => readFileSync(join(root, path), 'utf8');

const deepLink = await import('../dist/modules/platform/deep-link.js');
const urlPolicy = await import('../dist/modules/platform/url-policy.js');
const runtime = await import('../dist/modules/platform/runtime.js');
const memory = await import('../dist/modules/platform/memory.js');
const telemetry = await import('../dist/modules/platform/telemetry.js');
const fileAccess = await import('../dist/modules/platform/file-access.js');
const shortcuts = await import('../dist/modules/platform/shortcuts.js');
const credentials = await import('../dist/modules/platform/credentials.js');
const index = await import('../dist/modules/platform/index.js');

test('Tauri 2 config declares one system-WebView shell across desktop and mobile with HTTPS frontend', () => {
  const config = JSON.parse(read('src-tauri/tauri.conf.json'));
  assert.equal(config.identifier, 'app.pagelm.studio');
  assert.match(config.build.frontendDist, /^https:\/\/pagelm\.app$/);
  assert.equal(config.build.devUrl, 'http://localhost:2001');
  assert.equal(config.app.withGlobalTauri, false);
  assert.equal(config.app.security.freezePrototype, true);
  assert.deepEqual(config.app.windows, []);
  assert.equal(config.plugins['deep-link'].desktop.schemes[0], 'pagelm');
  for (const icon of config.bundle.icon) {
    assert.ok(existsSync(join(root, 'src-tauri', icon)), `missing icon ${icon}`);
  }
  const linux = JSON.parse(read('src-tauri/tauri.linux.conf.json'));
  assert.deepEqual(linux.bundle.targets, ['appimage', 'deb', 'rpm']);
  const windows = JSON.parse(read('src-tauri/tauri.windows.conf.json'));
  assert.deepEqual(windows.bundle.targets, ['nsis', 'msi']);
  const mac = JSON.parse(read('src-tauri/tauri.macos.conf.json'));
  assert.deepEqual(mac.bundle.targets, ['app', 'dmg']);
  const android = JSON.parse(read('src-tauri/tauri.android.conf.json'));
  assert.ok(android.bundle.android.minSdkVersion >= 24);
  const ios = JSON.parse(read('src-tauri/tauri.ios.conf.json'));
  assert.ok(ios.bundle.iOS.minimumSystemVersion);
  const cargo = read('src-tauri/Cargo.toml');
  assert.match(cargo, /tauri = \{ version = "2"/);
  assert.doesNotMatch(cargo, /electron|flutter|capacitor/i);
  const pkg = JSON.parse(read('package.json'));
  assert.ok(pkg.scripts['tauri:dev'] && pkg.scripts['tauri:build'] && pkg.scripts['tauri:check']);
  assert.doesNotMatch(JSON.stringify(pkg.dependencies) + JSON.stringify(pkg.devDependencies), /electron|react-native|flutter|capacitor/i);
});

test('capabilities are origin-restricted and split desktop vs mobile permissions', () => {
  const desktop = JSON.parse(read('src-tauri/capabilities/desktop.json'));
  const mobile = JSON.parse(read('src-tauri/capabilities/mobile.json'));
  assert.deepEqual(desktop.platforms, ['linux', 'macOS', 'windows']);
  assert.deepEqual(mobile.platforms, ['android', 'iOS']);
  for (const capability of [desktop, mobile]) {
    assert.deepEqual(capability.windows, ['main']);
    assert.equal(capability.local, true);
    for (const url of capability.remote.urls) {
      assert.ok(url.startsWith('https://'), `${url} must be HTTPS`);
      assert.ok(!url.includes('*') && !url.includes('localhost'), 'strict origin allowlist expected');
    }
    const custom = capability.permissions.filter((permission) => typeof permission === 'string' && permission.startsWith('allow-platform-'));
    assert.ok(custom.length >= 14);
    assert.ok(custom.every((permission) => !permission.includes('_')), 'Tauri identifiers are hyphenated');
  }
  const desktopPermissions = desktop.permissions.map((permission) => typeof permission === 'string' ? permission : permission.identifier);
  const mobilePermissions = mobile.permissions.map((permission) => typeof permission === 'string' ? permission : permission.identifier);
  assert.ok(desktopPermissions.includes('global-shortcut:allow-register'));
  assert.ok(desktopPermissions.includes('core:window:allow-minimize'));
  assert.ok(desktopPermissions.includes('allow-platform-window-control'));
  assert.ok(desktopPermissions.includes('allow-platform-shortcut-register'));
  assert.ok(desktopPermissions.includes('allow-platform-tray-update'));
  assert.ok(!mobilePermissions.includes('allow-platform-shortcut-register'));
  assert.ok(mobilePermissions.includes('sharekit:allow-share-text'));
  assert.ok(mobilePermissions.includes('deep-link:allow-get-current'));
  assert.ok(mobilePermissions.includes('notification:default'));
});

test('deep link validator accepts allowlisted pagelm routes and blocks traversal, unknown routes and schemes', () => {
  const valid = deepLink.parseDeepLink('pagelm://workspace/notebooks/123e4567-e89b-12d3-a456-426614174000?notebook=123e4567-e89b-12d3-a456-426614174000&tab=sources#progress');
  assert.equal(valid.valid, true);
  assert.equal(valid.target.route, 'notebooks');
  assert.equal(valid.target.path, '/workspace/notebooks/123e4567-e89b-12d3-a456-426614174000?notebook=123e4567-e89b-12d3-a456-426614174000&tab=sources#progress');
  assert.equal(deepLink.parseDeepLink('pagelm://workspace/learn/abc').target.path, '/workspace/chat/abc');
  assert.equal(deepLink.parseDeepLink('pagelm://workspace').target.path, '/');
  assert.equal(deepLink.parseDeepLink('pagelm://library/source-1').target.route, 'sources');
  assert.equal(deepLink.parseDeepLink('pagelm://workspace/planner').target.route, 'planner');
  assert.equal(deepLink.parseDeepLink('pagelm://workspace/chat/AbC-123').target.path, '/workspace/chat/AbC-123');
  assert.equal(deepLink.buildDeepLink('/workspace/simulations').target.route, 'simulations');
  assert.equal(deepLink.deepLinkDestination(valid.target), 'notebooks/123e4567-e89b-12d3-a456-426614174000');
  const universal = deepLink.parseDeepLink('https://pagelm.app/workspace/notebooks/abc?tab=progress');
  assert.equal(universal.valid, true);
  assert.equal(universal.target.path, '/workspace/notebooks/abc?tab=progress');
  assert.equal(deepLink.parseDeepLink('https://pagelm.app/').target.path, '/');
  for (const blocked of [
    'http://pagelm.app/workspace/chat',
    'https://evil.example/workspace/chat',
    'https://user@pagelm.app/workspace/chat',
    'https://pagelm.app/admin',
    'https://pagelm.app/workspace/%2e%2e/chat',
    'javascript:alert(1)',
    'pagelm://workspace/../etc/passwd',
    'pagelm://workspace/notebooks/..',
    'pagelm://workspace/notebooks/%2e%2e',
    'pagelm://workspace/unknown-page',
    'pagelm://workspace/models/extra',
    'pagelm://workspace/chat/a/b',
    'pagelm://workspace/chat?evil=1',
    'pagelm://workspace/chat?q=<script>',
    'pagelm://evil.example/workspace/chat',
    'pagelm://workspace/chat#<script>',
    'pagelm://workspace//chat',
    'pagelm:///etc/passwd',
  ]) {
    const result = deepLink.parseDeepLink(blocked);
    assert.equal(result.valid, false, `${blocked} should be rejected`);
    assert.equal(result.target, null);
  }
});

test('external URL policy allows only https and mailto and rejects dangerous schemes', () => {
  assert.equal(urlPolicy.validateExternalUrl('https://example.com/learn?x=1').valid, true);
  assert.equal(urlPolicy.validateExternalUrl('mailto:hello@example.com?subject=Study').valid, true);
  for (const blocked of [
    'file:///etc/passwd',
    'javascript:alert(1)',
    'data:text/html,hi',
    'ftp://example.com',
    'pagelm://workspace/chat',
    'https://user:pass@example.com',
    'ms-msdt:/id',
    'mailto:not-an-email',
    'mailto:hello@example.com?bcc=x@y.com&evil=1',
  ]) {
    assert.equal(urlPolicy.validateExternalUrl(blocked).valid, false, `${blocked} should be rejected`);
  }
  assert.equal(urlPolicy.validateAppUrl('https://pagelm.app', false).valid, true);
  assert.equal(urlPolicy.validateAppUrl('http://localhost:2001', false).valid, false);
  assert.equal(urlPolicy.validateAppUrl('http://localhost:2001', true).valid, true);
  assert.equal(urlPolicy.resolveStartUrl(true, null, 'https://pagelm.app').url, 'http://localhost:2001/');
  assert.equal(urlPolicy.isAllowedNavigation('https://evil.example/x', 'https://pagelm.app', false), false);
  assert.equal(urlPolicy.isAllowedNavigation('https://pagelm.app/workspace/chat', 'https://pagelm.app', false), true);
});

test('platform runtime detects browser mode with coherent capability flags', async () => {
  runtime.resetPlatformRuntimeCache();
  assert.equal(runtime.isTauriRuntime(), false);
  const info = await runtime.initializePlatformRuntime();
  assert.equal(info.kind, 'web');
  assert.equal(info.isNative, false);
  assert.equal(info.isWeb, true);
  assert.equal(info.capabilities.externalLinks, true);
  assert.equal(info.capabilities.secureCredentials, true);
  assert.equal(info.capabilities.systemTray, false);
  assert.equal(info.capabilities.globalShortcuts, false);
  assert.equal(info.capabilities.memoryTelemetry, true);
  assert.equal(index.platform.runtime.isTauri(), false);
  await assert.rejects(() => runtime.invokeNative('platform_describe'), /unavailable/i);
  const status = await credentials.credentialStatus();
  assert.equal(status.native.available, false);
  assert.equal(status.fallback.algorithm, 'aes-256-gcm');
});

test('memory telemetry formats bytes and reports honest browser fallbacks', async () => {
  assert.equal(memory.formatBytes(0), '0 B');
  assert.equal(memory.formatBytes(2 * 1024 * 1024), '2.0 MB');
  assert.equal(memory.formatBytes(1024 ** 3), '1.0 GB');
  const originalPerformance = globalThis.performance;
  try {
    Object.defineProperty(globalThis, 'performance', {
      value: { memory: { usedJSHeapSize: 12 * 1024 * 1024, totalJSHeapSize: 24 * 1024 * 1024, jsHeapSizeLimit: 64 * 1024 * 1024 } },
      configurable: true,
      writable: true,
    });
    const heap = await memory.measureWebMemory();
    assert.equal(heap.mode, 'js-heap');
    assert.equal(heap.estimated, true);
    assert.equal(heap.totalBytes, 12 * 1024 * 1024);
    assert.ok(heap.notes.some((note) => /not total application memory/i.test(note)));

    Object.defineProperty(globalThis, 'performance', {
      value: { measureUserAgentSpecificMemory: async () => ({ bytes: 64 * 1024 * 1024, breakdown: [{ bytes: 64 * 1024 * 1024 }] }) },
      configurable: true,
      writable: true,
    });
    const ua = await memory.measureWebMemory();
    assert.equal(ua.mode, 'ua-specific-memory');
    assert.equal(ua.totalBytes, 64 * 1024 * 1024);

    Object.defineProperty(globalThis, 'performance', { value: {}, configurable: true, writable: true });
    const unavailable = await memory.measureWebMemory();
    assert.equal(unavailable.mode, 'unavailable');
    assert.equal(unavailable.totalBytes, 0);
    assert.ok(unavailable.notes.some((note) => /No memory number is fabricated/i.test(note)));
  } finally {
    Object.defineProperty(globalThis, 'performance', { value: originalPerformance, configurable: true, writable: true });
  }
  const nativeSource = read('src-tauri/core/src/memory.rs');
  assert.match(nativeSource, /WebKitWebProcess|webkitwebprocess/i);
  assert.match(nativeSource, /msedgewebview2/i);
  assert.match(nativeSource, /parse_proc_status_rss_bytes/);
  assert.match(nativeSource, /parse_ps_output/);
  assert.match(nativeSource, /parse_windows_process_json/);
  assert.match(nativeSource, /Shared pages can be counted/);
});

test('scoped file paths, shortcuts and server telemetry validation enforce bounds', () => {
  assert.equal(fileAccess.normalizeVirtualPath('exports/study-guide.pdf'), 'exports/study-guide.pdf');
  for (const blocked of ['../secret', 'a/../../b', '/etc/passwd', '.env', 'folder/.git/config', 'a//b', 'con.txt', 'name\\file', 'trail.']) {
    assert.throws(() => fileAccess.normalizeVirtualPath(blocked), `${blocked} should be rejected`);
  }
  assert.equal(fileAccess.bytesToBase64(new TextEncoder().encode('PageLM')), 'UGFnZUxN');
  assert.equal(new TextDecoder().decode(fileAccess.base64ToBytes('UGFnZUxN')), 'PageLM');
  assert.equal(shortcuts.validateAccelerator('CommandOrControl+Shift+Space'), 'CommandOrControl+Shift+Space');
  assert.throws(() => shortcuts.validateAccelerator('CommandOrControl+Shift+Space;rm -rf /'));
  assert.throws(() => shortcuts.validateAccelerator('Space'));
  assert.throws(() => shortcuts.validateShortcutAction('arbitrary-shell'));

  const server = telemetry.serverRuntimeSnapshot();
  assert.ok(server.memory.rssBytes > 0);
  assert.ok(server.nodeVersion.startsWith('v'));
  assert.ok(telemetry.platformSupportMatrix().some((target) => target.target === 'ios' && target.bundles[0] === 'signed ipa'));
  const normalized = telemetry.normalizeClientMemorySnapshot({
    platform: 'linux',
    mode: 'native-process-tree',
    estimated: true,
    totalBytes: 1024,
    mainBytes: 512,
    childBytes: 512,
    webviewBytes: 256,
    heapBytes: null,
    processCount: 3,
    source: 'procfs',
    details: 'ok',
    notes: ['estimate'],
    measuredAt: Date.now(),
  });
  assert.equal(normalized.processCount, 3);
  assert.throws(() => telemetry.normalizeClientMemorySnapshot({ ...normalized, totalBytes: -1 }), /out of range/);
  assert.throws(() => telemetry.normalizeClientMemorySnapshot({ ...normalized, mode: 'fake-mode' }), /unknown mode/);
  assert.throws(() => telemetry.normalizeClientMemorySnapshot({ ...normalized, notes: ['x'.repeat(401)] }), /too long/);
});

test('Rust command surface validates inputs and server routes exist in the frozen file fence', () => {
  const commands = read('src-tauri/src/commands.rs');
  const fileAccess = read('src-tauri/src/file_access.rs');
  const lib = read('src-tauri/src/lib.rs');
  for (const expected of [
    'platform_describe',
    'platform_memory_usage',
    'platform_deep_link_validate',
    'platform_pending_deep_link',
    'platform_credential_set',
    'platform_notify',
    'platform_share',
    'platform_open_external',
    'platform_window_control',
    'platform_tray_update',
    'platform_shortcut_register',
  ]) {
    assert.ok(commands.includes(expected) || fileAccess.includes(expected), `missing Rust command ${expected}`);
    assert.ok(lib.includes(expected), `command ${expected} not registered in invoke_handler`);
  }
  assert.match(commands, /validate_external_url/);
  assert.match(commands, /platform_notify/);
  assert.match(fileAccess, /validate_absolute_path/);
  assert.match(lib, /is_allowed_navigation/);
  assert.match(lib, /on_navigation/);
  assert.ok(existsSync(join(root, 'src/app/api/v1/platform/runtime/route.ts')));
  assert.ok(existsSync(join(root, 'src/app/api/v1/platform/deep-link/route.ts')));
  const coreLib = read('src-tauri/core/src/lib.rs');
  assert.match(coreLib, /pub mod memory/);
  assert.match(coreLib, /pub mod deep_link/);
  assert.match(coreLib, /pub mod path_policy/);
  assert.match(coreLib, /pub mod url_policy/);
});
