import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';

const root = process.cwd();
const standalone = path.join(root, '.next', 'standalone');
if (!fs.existsSync(standalone)) {
  console.error('Missing .next/standalone. Run pnpm build first.');
  process.exit(1);
}

fs.mkdirSync(path.join(standalone, '.next'), { recursive: true });
if (fs.existsSync(path.join(root, '.next', 'static'))) {
  fs.cpSync(path.join(root, '.next', 'static'), path.join(standalone, '.next', 'static'), {
    recursive: true,
    force: true,
  });
}
if (fs.existsSync(path.join(root, 'data'))) {
  fs.cpSync(path.join(root, 'data'), path.join(standalone, 'data'), {
    recursive: true,
    force: true,
  });
}

const nodeArgs = [];
if (fs.existsSync(path.join(root, '.env.local'))) {
  nodeArgs.push(`--env-file=${path.join(root, '.env.local')}`);
}
nodeArgs.push('server.js');

const child = spawn(process.execPath, nodeArgs, {
  cwd: standalone,
  stdio: 'inherit',
});
child.on('exit', (code, signal) => {
  if (signal) process.kill(process.pid, signal);
  process.exit(code ?? 0);
});
