import { execFile } from 'node:child_process';
import { constants } from 'node:fs';
import { access, lstat, mkdir, mkdtemp, open, rm, stat, writeFile } from 'node:fs/promises';
import { homedir, tmpdir } from 'node:os';
import { delimiter, isAbsolute, join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { promisify } from 'node:util';

const run_file = promisify(execFile);
const max_jobs = 2;
const max_html_bytes = 32 * 1024 * 1024;
const max_pdf_bytes = 32 * 1024 * 1024;
const pdf_signature = Buffer.from('%PDF-');
let active_jobs = 0;

const chrome_candidates = () => {
  const windows = process.platform === 'win32';
  const names = windows ? ['chrome.exe', 'chromium.exe'] : ['google-chrome-stable', 'google-chrome', 'chromium', 'chromium-browser'];
  const path_dirs = (process.env.PATH ?? '').split(delimiter).filter(isAbsolute);
  const installed = windows
    ? [process.env.ProgramW6432, process.env.ProgramFiles, process.env['ProgramFiles(x86)'], process.env.LOCALAPPDATA]
      .filter((root): root is string => Boolean(root))
      .flatMap(root => [join(root, 'Google', 'Chrome', 'Application', 'chrome.exe'), join(root, 'Chromium', 'Application', 'chrome.exe')])
    : process.platform === 'darwin'
      ? ['/Applications', join(homedir(), 'Applications')].flatMap(root =>
        ['Google Chrome', 'Chromium'].map(name => join(root, `${name}.app`, 'Contents', 'MacOS', name)))
      : ['/usr/bin', '/opt/google/chrome', '/snap/bin'].flatMap(root => names.map(name => join(root, name)));
  return [...new Set([...installed, ...path_dirs.flatMap(root => names.map(name => join(root, name)))])];
};

const chrome_executable = async (override?: string) => {
  const configured = override ?? process.env.PAGELM_CHROME_PATH;
  for (const exe of configured ? [resolve(configured)] : chrome_candidates()) {
    try {
      if (!(await stat(exe)).isFile()) continue;
      await access(exe, constants.X_OK);
      return exe;
    } catch { continue; }
  }
  return null;
};

const chrome_env = (folder: string): NodeJS.ProcessEnv => {
  const common = { HOME: folder, TMPDIR: folder, NODE_ENV: 'production' as const, NODE_V8_COVERAGE: undefined };
  if (process.platform === 'win32') {
    const root = process.env.SystemRoot ?? process.env.WINDIR;
    return {
      ...common, SystemRoot: root, WINDIR: root,
      PATH: root ? [join(root, 'System32'), root].join(delimiter) : '',
      USERPROFILE: folder, TEMP: folder, TMP: folder, LOCALAPPDATA: folder, APPDATA: folder
    };
  }
  return {
    ...common,
    PATH: '/usr/bin:/bin:/usr/sbin:/sbin',
    LANG: process.env.LANG,
    XDG_CONFIG_HOME: folder,
    XDG_CACHE_HOME: folder,
    XDG_DATA_HOME: folder
  };
};

const read_pdf = async (output: string) => {
  if (!(await lstat(output)).isFile()) return null;
  const file = await open(output, 'r');
  try {
    const { size } = await file.stat();
    if (size <= pdf_signature.length || size > max_pdf_bytes) return null;
    const bytes = Buffer.allocUnsafe(size);
    for (let offset = 0; offset < size;) {
      const { bytesRead } = await file.read(bytes, offset, size - offset, offset);
      if (!bytesRead) return null;
      offset += bytesRead;
    }
    return bytes.subarray(0, pdf_signature.length).equals(pdf_signature) ? bytes : null;
  } finally { await file.close(); }
};

// We're feeding arbitrary lesson HTML to headless Chrome. Disable JS, block networking,
// pin a temp profile and nuke the whole folder afterwards — don't let generated markup
// phone home or leave a turd in the user's real browser profile.
export async function print_notes_html(
  html: string,
  options: { executable?: string; timeout_ms?: number } = {}
): Promise<Uint8Array | null> {
  if (active_jobs >= max_jobs || Buffer.byteLength(html) > max_html_bytes) return null;
  active_jobs++;
  let folder: string | undefined;
  try {
    const executable = await chrome_executable(options.executable);
    if (!executable) return null;
    folder = await mkdtemp(join(resolve(tmpdir()), 'pagelm-notes-print-'));
    const input = join(folder, 'notes.html');
    const output = join(folder, 'notes.pdf');
    const profile = join(folder, 'profile');
    const preferences = join(profile, 'Default');
    await mkdir(preferences, { recursive: true, mode: 0o700 });
    await writeFile(join(preferences, 'Preferences'), JSON.stringify({
      profile: { default_content_setting_values: { javascript: 2 } }
    }), { flag: 'wx', mode: 0o600 });
    await writeFile(input, html, { flag: 'wx', mode: 0o600 });
    const timeout_ms = options.timeout_ms ?? 15000;
    const timeout = Number.isFinite(timeout_ms) && timeout_ms > 0 ? Math.min(Math.ceil(timeout_ms), 30000) : 15000;
    await run_file(executable, [
      '--headless',
      '--no-first-run',
      '--no-default-browser-check',
      '--disable-background-networking',
      '--disable-component-update',
      '--disable-default-apps',
      '--disable-extensions',
      '--disable-sync',
      '--disable-breakpad',
      '--disable-domain-reliability',
      '--disable-quic',
      '--disable-features=MediaRouter',
      '--no-pings',
      '--use-mock-keychain',
      '--password-store=basic',
      '--proxy-server=http://blocked.invalid:9',
      '--proxy-bypass-list=<-loopback>',
      '--host-resolver-rules=MAP * ~NOTFOUND',
      `--user-data-dir=${profile}`,
      `--print-to-pdf=${output}`,
      '--no-pdf-header-footer',
      pathToFileURL(input).href
    ], {
      cwd: folder,
      env: chrome_env(folder),
      shell: false,
      windowsHide: true,
      timeout,
      maxBuffer: 128 * 1024,
      killSignal: 'SIGKILL'
    });
    return await read_pdf(output);
  } catch {
    return null;
  } finally {
    if (folder) await rm(folder, { recursive: true, force: true, maxRetries: 3, retryDelay: 50 }).catch(() => {});
    active_jobs--;
  }
}
