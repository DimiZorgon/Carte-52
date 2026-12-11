import { spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const nextBin = require.resolve('next/dist/bin/next');

const args = [nextBin, 'build'];
if (process.platform === 'win32') {
  const shimPath = path.resolve(__dirname, 'win-symlink-fallback.cjs');
  args.unshift('--require', shimPath);
}

const result = spawnSync(process.execPath, args, {
  stdio: 'inherit',
  env: process.env,
});

process.exit(result.status ?? 1);
