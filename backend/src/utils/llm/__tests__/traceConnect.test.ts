import { mkdir, mkdtemp, rm, writeFile } from 'fs/promises'
import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'http'
import type { AddressInfo } from 'net'
import { tmpdir } from 'os'
import path from 'path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

let home = ''
vi.mock('os', async (original) => {
  const os = await original<typeof import('os')>()
  return { ...os, homedir: () => home }
})

import { connectTrace, setEnvValues } from '../traceConnect'

const BASE_URL = 'http://127.0.0.1:47631/v1'
type Reply = { status: number; body?: unknown; location?: string }

describe('connectTrace', () => {
  let server: Server | undefined
  let requests: { url: string; body: any; headers: IncomingMessage['headers'] }[]

  const send = (res: ServerResponse, { status, body, location }: Reply) => {
    res.writeHead(status, { 'Content-Type': 'application/json', ...(location && { Location: location }) })
    res.end(JSON.stringify(body ?? {}))
  }

  // A stand-in for Trace Engine: gives out a code, then answers token requests in order.
  async function startEngine(tokens: Reply[], device?: Reply) {
    server = createServer(async (req, res) => {
      let raw = ''
      for await (const chunk of req) raw += chunk
      requests.push({ url: req.url!, body: JSON.parse(raw), headers: req.headers })
      if (req.url === '/oauth/device_authorization') {
        return send(res, device ?? { status: 200, body: { device_code: 'device', user_code: 'TULIP-42', expires_in: 300, interval: 1 } })
      }
      send(res, tokens.shift() ?? { status: 400, body: { error: 'authorization_pending' } })
    })
    await new Promise<void>((resolve) => server!.listen(0, '127.0.0.1', resolve))
    await writeGatewayFile((server.address() as AddressInfo).port)
  }

  async function writeGatewayFile(port: number) {
    const dir = process.platform === 'darwin'
      ? path.join(home, 'Library', 'Application Support', 'TraceEngine')
      : path.join(home, 'TraceEngine')
    await mkdir(dir, { recursive: true })
    await writeFile(path.join(dir, 'gateway.json'), JSON.stringify({ port }))
  }

  const approved = (extra = {}): Reply => ({ status: 200, body: { access_token: 'trace-key', base_url: BASE_URL, ...extra } })
  const connect = (over = {}) => connectTrace({ signal: new AbortController().signal, onCode: vi.fn(), openUrl: vi.fn(), ...over })

  beforeEach(async () => {
    requests = []
    home = await mkdtemp(path.join(tmpdir(), 'pagelm-trace-'))
    vi.stubEnv('APPDATA', home)
    vi.stubEnv('XDG_CONFIG_HOME', home)
  })

  afterEach(async () => {
    vi.unstubAllEnvs()
    server?.closeAllConnections()
    server?.close()
    server = undefined
    await rm(home, { recursive: true, force: true })
  })

  it('shows the code, waits for approval and returns the address and key', async () => {
    await startEngine([{ status: 400, body: { error: 'authorization_pending' } }, approved()])
    const onCode = vi.fn()

    await expect(connect({ onCode })).resolves.toEqual({ baseUrl: BASE_URL, apiKey: 'trace-key' })

    expect(onCode).toHaveBeenCalledExactlyOnceWith('TULIP-42')
    expect(requests.map((r) => r.url)).toEqual(['/oauth/device_authorization', '/oauth/token', '/oauth/token'])
    expect(requests[0].body).toEqual({ client_name: 'PageLM' })
    expect(requests[1].body.device_code).toBe('device')
  })

  it.each([
    ['access_denied', 'The request was denied in Trace Engine.'],
    ['expired_token', 'The request was not approved in time. Try again.'],
    ['server_error', 'Could not connect to Trace Engine.'],
  ])('explains %s', async (error, message) => {
    await startEngine([{ status: 400, body: { error } }])
    await expect(connect()).rejects.toThrow(message)
  })

  it.each([
    { base_url: 'http://192.168.1.5:47631/v1' },
    { base_url: 'https://127.0.0.1:47631/v1' },
    { base_url: 'http://127.0.0.1.example.com/v1' },
    { base_url: 'http://127.0.0.1@example.com/v1' },
    { base_url: 'http://127.0.0.1:47631/v1"\nLLM_PROVIDER=openai' },
    { access_token: 'key\nLLM_PROVIDER=openai' },
    { access_token: '' },
  ])('refuses %j', async (extra) => {
    await startEngine([approved(extra)])
    await expect(connect()).rejects.toThrow('Trace Engine sent an invalid response.')
  })

  it('does not follow redirects', async () => {
    await startEngine([approved()], { status: 307, location: '/oauth/token' })
    await expect(connect()).rejects.toThrow('Could not reach Trace Engine.')
    expect(requests).toHaveLength(1)
  })

  it('does nothing when cancelled before the code arrives', async () => {
    const controller = new AbortController()
    const openUrl = vi.fn()
    controller.abort()
    await expect(connect({ signal: controller.signal, openUrl })).resolves.toBeNull()
    expect(openUrl).not.toHaveBeenCalled()
  })

  it('stops when cancelled while waiting, even if approved afterwards', async () => {
    await startEngine([{ status: 400, body: { error: 'authorization_pending' } }, approved()])
    const controller = new AbortController()
    const onCode = () => { setTimeout(() => controller.abort(), 200) }
    await expect(connect({ signal: controller.signal, onCode })).resolves.toBeNull()
    expect(requests).toHaveLength(2)
  })

  it('opens Trace Engine when it is not running', async () => {
    await startEngine([approved()])
    const { port } = server!.address() as AddressInfo
    await rm(home, { recursive: true })
    const openUrl = vi.fn(() => writeGatewayFile(port))
    await expect(connect({ openUrl })).resolves.toEqual({ baseUrl: BASE_URL, apiKey: 'trace-key' })
    expect(openUrl).toHaveBeenCalledExactlyOnceWith('traceengine://connect')
  })

  it('says where to get Trace Engine when it cannot be opened', async () => {
    const openUrl = vi.fn().mockRejectedValue(new Error('no app'))
    await expect(connect({ openUrl })).rejects.toThrow('Trace Engine is not running.')
  })
})

describe('setEnvValues', () => {
  it('replaces the existing lines and keeps the rest', () => {
    const text = '# TRACE_ENGINE_API_KEY=example\nLLM_PROVIDER=gemini # comment\nTRACE_ENGINE_API_KEY=\nPORT=5000\n'
    expect(setEnvValues(text, { TRACE_ENGINE_API_KEY: 'a$&b' })).toBe(
      '# TRACE_ENGINE_API_KEY=example\nLLM_PROVIDER=gemini # comment\nTRACE_ENGINE_API_KEY=a$&b\nPORT=5000\n',
    )
  })

  it('adds missing lines and keeps Windows line endings', () => {
    expect(setEnvValues('PORT=5000\r\nA=1', { A: '2', B: '3' })).toBe('PORT=5000\r\nA=2\r\nB=3\r\n')
  })
})
