import { spawn } from 'node:child_process';
import net from 'node:net';

const cwd = process.cwd();
const npm = process.platform === 'win32' ? 'npm.cmd' : 'npm';
const port = Number(process.env.APP_PORT || 3000);

function run(args, options = {}) {
  return spawn(npm, args, { cwd, stdio: 'inherit', ...options });
}

const server = run(['run', 'start'], { env: { ...process.env, APP_PORT: String(port) } });
server.once('error', err => {
  console.error(err.message);
  process.exit(1);
});
server.once('exit', code => process.exit(code ?? 0));
for (const signal of ['SIGINT', 'SIGTERM']) {
  process.on(signal, () => server.kill(signal));
}

const waitForPort = () => new Promise((resolve, reject) => {
  let attempts = 0;
  const probe = () => {
    if (server.exitCode !== null) return reject(new Error('server exited before listening'));
    const socket = net.connect({ host: '127.0.0.1', port });
    socket.once('connect', () => { socket.end(); resolve(); });
    socket.once('error', () => {
      socket.destroy();
      if (++attempts > 600) reject(new Error('server did not start in time'));
      else setTimeout(probe, 100);
    });
  };
  probe();
});

try {
  await waitForPort();
  const browser = spawn('terminal-browser', ['open', `127.0.0.1:${port}/workspace/podcast`], {
    cwd,
    stdio: 'inherit',
  });
  browser.once('error', () => {});
} catch (err) {
  console.error(err.message);
}
