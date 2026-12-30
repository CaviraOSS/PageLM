import { execFile } from 'child_process'
import { readFile } from 'fs/promises'
import { homedir } from 'os'
import path from 'path'
import { setTimeout as delay } from 'timers/promises'

// Adapted from Trace Engine's own kit (Apache-2.0):
// https://github.com/YourTraceApps/trace-engine/tree/main/kit
const OPEN_URL = 'traceengine://connect'
const DOWNLOAD_URL = 'https://www.yourtraceapp.com/engine/'
const DEVICE_GRANT = 'urn:ietf:params:oauth:grant-type:device_code'
const START_TIMEOUT_MS = 20_000
// Trace Engine holds each token request open for up to 10 seconds while the person decides.
const REQUEST_TIMEOUT_MS = 30_000

export type TraceConnection = { baseUrl: string; apiKey: string }

type Options = {
  signal: AbortSignal
  onCode: (code: string) => void
  openUrl?: (url: string) => Promise<void>
}

function stateDirectory(): string {
  if (process.platform === 'darwin') return path.join(homedir(), 'Library', 'Application Support', 'TraceEngine')
  if (process.platform === 'win32') return path.join(process.env.APPDATA || homedir(), 'TraceEngine')
  return path.join(process.env.XDG_CONFIG_HOME || path.join(homedir(), '.config'), 'TraceEngine')
}

// Trace Engine records its port here while it is running.
async function readPort(): Promise<number | null> {
  try {
    const { port } = JSON.parse(await readFile(path.join(stateDirectory(), 'gateway.json'), 'utf8'))
    return Number.isInteger(port) && port > 0 && port < 65_536 ? port : null
  } catch {
    return null
  }
}

function openWithSystem(url: string): Promise<void> {
  const [command, args]: [string, string[]] =
    process.platform === 'darwin' ? ['open', [url]]
      : process.platform === 'win32' ? ['rundll32', ['url.dll,FileProtocolHandler', url]]
        : ['xdg-open', [url]]
  return new Promise((resolve, reject) => {
    execFile(command, args, (error) => (error ? reject(error) : resolve()))
  })
}

async function findPort(signal: AbortSignal, openUrl: (url: string) => Promise<void>): Promise<number> {
  const running = await readPort()
  if (running) return running
  signal.throwIfAborted()
  const opened = await openUrl(OPEN_URL).then(() => true, () => false)
  const deadline = Date.now() + (opened ? START_TIMEOUT_MS : 0)
  while (Date.now() < deadline) {
    await delay(500, undefined, { signal })
    const port = await readPort()
    if (port) return port
  }
  throw new Error(`Trace Engine is not running. Install it from ${DOWNLOAD_URL}, open it, then try again.`)
}

async function post(port: number, route: string, payload: Record<string, string>, signal: AbortSignal) {
  let response: Response
  try {
    response = await fetch(`http://127.0.0.1:${port}${route}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
      redirect: 'error',
      signal: AbortSignal.any([signal, AbortSignal.timeout(REQUEST_TIMEOUT_MS)]),
    })
  } catch {
    throw new Error('Could not reach Trace Engine. Check that it is running.')
  }
  const body: any = await response.json().catch(() => null)
  return { status: response.status, body: body && typeof body === 'object' ? body : {} }
}

function isLocalUrl(value: unknown): value is string {
  if (typeof value !== 'string' || /[\s"'`#]/.test(value) || !URL.canParse(value)) return false
  const url = new URL(value)
  return url.protocol === 'http:' && url.hostname === '127.0.0.1' && !url.username && !url.password
}

// The key goes into .env, so only characters that need no escaping there are accepted.
const isKey = (value: unknown): value is string => typeof value === 'string' && /^[\w.~+/=-]{1,512}$/.test(value)
const isCode = (value: unknown): value is string => typeof value === 'string' && /^[\w-]{1,64}$/.test(value)

async function requestConnection({ signal, onCode, openUrl = openWithSystem }: Options): Promise<TraceConnection> {
  const port = await findPort(signal, openUrl)
  const { status, body: device } = await post(port, '/oauth/device_authorization', { client_name: 'PageLM' }, signal)
  signal.throwIfAborted()
  if (status !== 200 || typeof device.device_code !== 'string' || !isCode(device.user_code) || !(device.expires_in > 0)) {
    throw new Error('Trace Engine did not accept the request.')
  }
  onCode(device.user_code)

  const deadline = Date.now() + device.expires_in * 1000
  let intervalMs = Math.max(1, Number(device.interval) || 1) * 1000
  while (Date.now() < deadline) {
    const { status, body } = await post(port, '/oauth/token', { grant_type: DEVICE_GRANT, device_code: device.device_code }, signal)
    if (status === 200) {
      if (!isLocalUrl(body.base_url) || !isKey(body.access_token)) throw new Error('Trace Engine sent an invalid response.')
      return { baseUrl: body.base_url, apiKey: body.access_token }
    }
    if (body.error === 'access_denied') throw new Error('The request was denied in Trace Engine.')
    if (body.error === 'expired_token') break
    if (body.error === 'slow_down') intervalMs += 1000
    else if (body.error !== 'authorization_pending') throw new Error('Could not connect to Trace Engine.')
    await delay(intervalMs, undefined, { signal })
  }
  throw new Error('The request was not approved in time. Try again.')
}

// Asks Trace Engine on this computer for a key. Returns null if cancelled.
export async function connectTrace(options: Options): Promise<TraceConnection | null> {
  try {
    const connection = await requestConnection(options)
    return options.signal.aborted ? null : connection
  } catch (error) {
    if (options.signal.aborted) return null
    throw error
  }
}

// Sets each value in the text of a .env file and leaves every other line as it is.
export function setEnvValues(text: string, values: Record<string, string>): string {
  const eol = text.includes('\r\n') ? '\r\n' : '\n'
  for (const [name, value] of Object.entries(values)) {
    const line = new RegExp(`^${name}=.*$`, 'gm')
    if (line.test(text)) text = text.replace(line, () => `${name}=${value}`)
    else text += `${text && !text.endsWith('\n') ? eol : ''}${name}=${value}${eol}`
  }
  return text
}
