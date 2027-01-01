import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdirSync, mkdtempSync, rmSync, symlinkSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../../', import.meta.url));
const listen = async server => {
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  return server.address().port;
};

export const chartData = {
  version: 1, categoryLabel: 'Month', valueLabel: 'Change (%)',
  points: [
    { label: 'April', value: -4 }, { label: 'May', value: 0 }, { label: 'June', value: 12 }, { label: 'July', value: 8 },
  ],
};
export const tableData = {
  version: 1, columns: ['Month', 'Change', 'Observation'],
  rows: [['April', '-4%', 'Below the baseline'], ['May', '0%', 'No change'], ['June', '+12%', 'Largest gain'], ['July', '+8%', 'Still above the baseline']],
};

export async function startChatArtifactApp() {
  const dir = mkdtempSync(join(tmpdir(), 'pagelm-chat-data-'));
  mkdirSync(join(dir, 'storage'));
  for (const name of ['.next', 'node_modules', 'public', 'src', 'dist']) symlinkSync(join(root, name), join(dir, name));
  const prompts = [];
  const provider = createServer(async (req, res) => {
    if (req.method !== 'POST' || req.url !== '/api/chat') { res.writeHead(404).end('{}'); return; }
    let input = '';
    for await (const part of req) input += part;
    const request = JSON.parse(input);
    const system = request.messages[0].content;
    const user = request.messages.at(-1).content;
    prompts.push({ system, user, stream: request.stream });
    const chart = system.includes('one editable bar chart');
    const lesson = {
      title: 'Monthly activity', introduction: 'June recorded the largest gain in this synthetic dataset.',
      sections: [{ heading: 'Reading the baseline', blocks: [{ type: 'paragraph', text: 'The baseline represents zero change.' }] }],
      terms: [], questions: [], flashcards: [],
    };
    const artifact = { title: chart ? 'Activity by month' : 'Monthly activity summary', data: chart ? chartData : tableData, citationIds: ['E01', 'E99'] };
    if (user.includes('oversized fixture')) artifact.data = { ...tableData, rows: Array(80).fill(tableData.rows[0]) };
    if (user.includes('malformed fixture')) {
      artifact.data = { ...chartData, points: [{ label: '<svg onload="bad()">', value: 1 }] };
      artifact.sourceId = 'f112c99e-c970-45d5-8da8-cccd1ccea120';
    }
    const reply = system.includes('one editable') ? {
      title: 'Monthly activity', explanation: lesson.introduction, citationIds: ['E01', 'E99'], artifact,
      sections: [{ blocks: [{ type: 'html', html: '<script>globalThis.fixtureExecuted = true</script>' }] }],
      sources: [{ title: 'Fabricated', url: 'https://fixture.invalid/never-load' }],
    } : lesson;
    const content = JSON.stringify(reply);
    if (request.stream) {
      res.writeHead(200, { 'content-type': 'application/x-ndjson' });
      res.write(JSON.stringify({ message: { content: content.slice(0, 80) }, done: false }) + '\n');
      setTimeout(() => res.end(JSON.stringify({ message: { content: content.slice(80) }, done: true }) + '\n'), 150);
    } else {
      res.setHeader('content-type', 'application/json');
      setTimeout(() => res.end(JSON.stringify({ message: { content }, done: true })), 150);
    }
  });
  const modelPort = await listen(provider);
  const probe = createServer();
  const port = await listen(probe);
  await new Promise(resolve => probe.close(resolve));
  const origin = `http://127.0.0.1:${port}`;
  let output = '';
  const server = spawn(process.execPath, [join(root, 'next-server.mjs')], {
    cwd: dir,
    env: {
      ...process.env, APP_PORT: String(port), PUBLIC_APP_HOST: '', WEB_RESEARCH: 'off',
      LLM_PROVIDER: 'ollama', OLLAMA_BASE_URL: `http://127.0.0.1:${modelPort}`, OLLAMA_MODEL: 'fixture-model', EMB_PROVIDER: 'none',
    },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  for (const stream of [server.stdout, server.stderr]) stream.on('data', data => { output = (output + data).slice(-4000); });
  const shutdown = async () => {
    if (server.exitCode === null && server.signalCode === null) { const exited = once(server, 'exit'); server.kill(); await exited; }
    await new Promise(resolve => { provider.close(resolve); provider.closeAllConnections(); });
    rmSync(dir, { force: true, recursive: true });
  };
  try {
    for (let i = 0; i < 200 && server.exitCode === null; i++) {
      const response = await fetch(`${origin}/chats`).catch(() => null);
      if (response?.ok) return { origin, prompts, shutdown };
      await new Promise(resolve => setTimeout(resolve, 50));
    }
    throw new Error('Fixture server did not become ready:\n' + output);
  } catch (error) { await shutdown(); throw error; }
}
