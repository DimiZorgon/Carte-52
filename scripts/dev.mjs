#!/usr/bin/env node
import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import net from 'node:net';
import path from 'node:path';
import readline from 'node:readline';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const DEFAULT_ROOT_DIR = path.resolve(__dirname, '..');

const DEFAULT_PORTS = [3000, 4000];
const CONNECT_TIMEOUT_MS = 250;
const POSIX_KILL_ESCALATION_MS = 2500;

const SHARED_DIST_OUTPUTS = [
  'packages/shared/dist/index.js',
  'packages/shared/dist/index.d.ts',
  'packages/shared/dist/deck.js',
  'packages/shared/dist/deck.d.ts',
];

const SHARED_CONFIG_FILES = [
  'packages/shared/package.json',
  'packages/shared/tsup.config.ts',
  'packages/shared/tsconfig.json',
  'tsconfig.base.json',
];

function probeTcpBind(port, host, listenOptions = {}, skipErrorCodes = []) {
  return new Promise((resolve) => {
    const server = net.createServer();
    let settled = false;

    const finish = (result) => {
      if (settled) return;
      settled = true;
      resolve(result);
    };

    server.once('error', (err) => {
      if (skipErrorCodes.includes(err.code)) {
        finish({ ok: true, skipped: true });
        return;
      }
      finish({
        ok: false,
        reason: `${host}:${port} bind failed (${err.code || err.message})`,
      });
    });

    server.once('listening', () => {
      server.close(() => {
        finish({ ok: true, skipped: false });
      });
    });

    try {
      server.listen({ port, host, exclusive: true, ...listenOptions });
    } catch (err) {
      if (skipErrorCodes.includes(err.code)) {
        finish({ ok: true, skipped: true });
      } else {
        finish({
          ok: false,
          reason: `${host}:${port} bind threw (${err.code || err.message})`,
        });
      }
    }
  });
}

function probeTcpConnect(port, host, timeoutMs = CONNECT_TIMEOUT_MS) {
  return new Promise((resolve) => {
    const socket = net.createConnection({ port, host });
    let settled = false;

    const finish = (result) => {
      if (settled) return;
      settled = true;
      socket.destroy();
      resolve(result);
    };

    socket.setTimeout(timeoutMs);

    socket.once('connect', () => {
      finish({
        busy: true,
        reason: `${host}:${port} accepted an active TCP connection`,
      });
    });

    socket.once('timeout', () => {
      finish({ busy: false });
    });

    socket.once('error', () => {
      finish({ busy: false });
    });
  });
}

/**
 * Check whether a single TCP port is available across IPv4 & IPv6.
 * @param {number} port
 * @returns {Promise<{ port: number, available: boolean, reason: string }>}
 */
export async function checkPortAvailable(port) {
  const ipv4Bind = await probeTcpBind(port, '0.0.0.0');
  if (!ipv4Bind.ok) {
    return { port, available: false, reason: ipv4Bind.reason };
  }

  const ipv6Bind = await probeTcpBind(
    port,
    '::',
    { ipv6Only: true },
    ['EAFNOSUPPORT', 'EADDRNOTAVAIL']
  );
  if (!ipv6Bind.ok) {
    return { port, available: false, reason: ipv6Bind.reason };
  }

  const ipv4Connect = await probeTcpConnect(port, '127.0.0.1');
  if (ipv4Connect.busy) {
    return { port, available: false, reason: ipv4Connect.reason };
  }

  const ipv6Connect = await probeTcpConnect(port, '::1');
  if (ipv6Connect.busy) {
    return { port, available: false, reason: ipv6Connect.reason };
  }

  return { port, available: true, reason: 'free' };
}

/**
 * Check whether all required ports are free across IPv4 & IPv6.
 * @param {number[]} ports
 * @returns {Promise<{ available: boolean, busyPorts: Array<{ port: number, reason: string }> }>}
 */
export async function checkPortsAvailable(ports = DEFAULT_PORTS) {
  const results = await Promise.all(ports.map((port) => checkPortAvailable(port)));
  const busyPorts = results
    .filter((result) => !result.available)
    .map(({ port, reason }) => ({ port, reason }));

  return {
    available: busyPorts.length === 0,
    busyPorts,
  };
}

function collectFilesRecursive(dirPath) {
  if (!fs.existsSync(dirPath)) return [];
  const entries = fs.readdirSync(dirPath, { withFileTypes: true });
  const files = [];
  for (const entry of entries) {
    const fullPath = path.join(dirPath, entry.name);
    if (entry.isDirectory()) {
      files.push(...collectFilesRecursive(fullPath));
    } else if (entry.isFile()) {
      files.push(fullPath);
    }
  }
  return files;
}

/**
 * Determine if @carte52/shared needs rebuilding based on missing dist files or mtimes.
 * @param {string} rootDir
 * @returns {{ needed: boolean, reason: string }}
 */
export function needsSharedBuild(rootDir = DEFAULT_ROOT_DIR) {
  const distMtimes = [];
  for (const relPath of SHARED_DIST_OUTPUTS) {
    const absPath = path.join(rootDir, relPath);
    if (!fs.existsSync(absPath)) {
      return {
        needed: true,
        reason: `Missing @carte52/shared build output: ${relPath}`,
      };
    }
    const stat = fs.statSync(absPath);
    if (!stat.isFile()) {
      return {
        needed: true,
        reason: `Expected file at @carte52/shared build output: ${relPath}`,
      };
    }
    distMtimes.push(stat.mtimeMs);
  }

  const oldestDistMtimeMs = Math.min(...distMtimes);

  const srcDir = path.join(rootDir, 'packages/shared/src');
  const sourceFiles = [...collectFilesRecursive(srcDir)];
  for (const relConfig of SHARED_CONFIG_FILES) {
    const absConfig = path.join(rootDir, relConfig);
    if (fs.existsSync(absConfig)) {
      sourceFiles.push(absConfig);
    }
  }

  if (sourceFiles.length === 0) {
    return {
      needed: false,
      reason: 'No @carte52/shared source files found',
    };
  }

  let newestSourceMtimeMs = 0;
  let newestSourceFile = '';
  for (const filePath of sourceFiles) {
    const mtimeMs = fs.statSync(filePath).mtimeMs;
    if (mtimeMs > newestSourceMtimeMs) {
      newestSourceMtimeMs = mtimeMs;
      newestSourceFile = path.relative(rootDir, filePath);
    }
  }

  if (newestSourceMtimeMs > oldestDistMtimeMs) {
    return {
      needed: true,
      reason: `Source file ${newestSourceFile} is newer than @carte52/shared dist outputs`,
    };
  }

  return {
    needed: false,
    reason: '@carte52/shared build outputs are up to date',
  };
}

function writePrefixedLines(prefix, text, target = process.stdout) {
  if (!text) return;
  const lines = text.split(/\r?\n/);
  if (lines.length > 0 && lines[lines.length - 1] === '') {
    lines.pop();
  }
  for (const line of lines) {
    target.write(`${prefix} ${line}\n`);
  }
}

function pipeStreamPrefixed(stream, prefix, target) {
  if (!stream) return;
  const rl = readline.createInterface({ input: stream, crlfDelay: Infinity });
  rl.on('line', (line) => {
    target.write(`${prefix} ${line}\n`);
  });
}

function printHelp() {
  process.stdout.write(
    [
      'Usage: node scripts/dev.mjs [options]',
      '',
      'Unified local dev launcher for Carte-52 (@carte52/shared, @carte52/game-server, @carte52/web).',
      '',
      'Options:',
      '  --check-only   Check ports 3000 & 4000 and @carte52/shared build status without starting servers',
      '  --help, -h     Show this help message',
      '',
    ].join('\n')
  );
}

function runSharedBuild(rootDir) {
  process.stdout.write('[shared] Building @carte52/shared...\n');
  const result = spawnSync('pnpm', ['--filter', '@carte52/shared', 'build'], {
    cwd: rootDir,
    shell: process.platform === 'win32',
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'pipe'],
  });

  writePrefixedLines('[shared]', result.stdout, process.stdout);
  writePrefixedLines('[shared]', result.stderr, process.stderr);

  if (result.error) {
    process.stderr.write(`[shared] Build error: ${result.error.message}\n`);
    return 1;
  }
  if (result.status !== 0) {
    process.stderr.write(`[shared] Build exited with code ${result.status ?? 1}\n`);
    return result.status ?? 1;
  }
  return 0;
}

function isChildRunning(child) {
  return Boolean(child && child.pid && child.exitCode === null && child.signalCode === null);
}

function killChildTreeSyncWindows(child) {
  if (!isChildRunning(child)) return;
  spawnSync('taskkill', ['/pid', String(child.pid), '/T', '/F'], {
    stdio: 'ignore',
  });
}

async function killChildrenPosix(children) {
  const running = children.filter(isChildRunning);
  if (running.length === 0) return;

  for (const child of running) {
    try {
      process.kill(-child.pid, 'SIGTERM');
    } catch {
      try {
        child.kill('SIGTERM');
      } catch {
        // ignore already-exited process
      }
    }
  }

  await new Promise((resolve) => {
    const deadline = setTimeout(() => {
      for (const child of running) {
        if (!isChildRunning(child)) continue;
        try {
          process.kill(-child.pid, 'SIGKILL');
        } catch {
          try {
            child.kill('SIGKILL');
          } catch {
            // ignore
          }
        }
      }
      resolve();
    }, POSIX_KILL_ESCALATION_MS);

    const checkDone = () => {
      if (running.every((child) => !isChildRunning(child))) {
        clearTimeout(deadline);
        resolve();
      }
    };

    for (const child of running) {
      child.once('exit', checkDone);
    }
    checkDone();
  });
}

async function runCli(argv = process.argv.slice(2), rootDir = DEFAULT_ROOT_DIR) {
  if (argv.includes('--help') || argv.includes('-h')) {
    printHelp();
    return 0;
  }

  const checkOnly = argv.includes('--check-only');
  const unknownArgs = argv.filter((arg) => arg !== '--check-only' && arg !== '--help' && arg !== '-h');
  if (unknownArgs.length > 0) {
    process.stderr.write(`Unknown option(s): ${unknownArgs.join(', ')}\n`);
    printHelp();
    return 1;
  }

  const portStatus = await checkPortsAvailable(DEFAULT_PORTS);
  const sharedStatus = needsSharedBuild(rootDir);

  if (checkOnly) {
    process.stdout.write(
      `[preflight] Ports (${DEFAULT_PORTS.join(', ')}): ${
        portStatus.available ? 'FREE' : 'BUSY'
      }\n`
    );
    for (const busy of portStatus.busyPorts) {
      process.stderr.write(`[preflight] Port ${busy.port} busy: ${busy.reason}\n`);
    }
    process.stdout.write(
      `[preflight] @carte52/shared build: ${
        sharedStatus.needed ? `NEEDED (${sharedStatus.reason})` : `OK (${sharedStatus.reason})`
      }\n`
    );
    return portStatus.available ? 0 : 1;
  }

  if (!portStatus.available) {
    process.stderr.write('[dev] Port preflight failed. Free occupied port(s) before running pnpm dev:\n');
    for (const busy of portStatus.busyPorts) {
      process.stderr.write(`  - Port ${busy.port}: ${busy.reason}\n`);
    }
    return 1;
  }

  if (sharedStatus.needed) {
    process.stdout.write(`[shared] ${sharedStatus.reason}\n`);
    const buildExit = runSharedBuild(rootDir);
    if (buildExit !== 0) {
      return buildExit;
    }
  }

  const isWindows = process.platform === 'win32';
  const services = [
    { name: 'game-server', filter: '@carte52/game-server' },
    { name: 'web', filter: '@carte52/web' },
  ];

  const children = [];
  let tearingDown = false;
  let exitResolver;
  const exitPromise = new Promise((resolve) => {
    exitResolver = resolve;
  });

  const teardown = async (exitCode, reason) => {
    if (tearingDown) return;
    tearingDown = true;

    if (reason) {
      process.stdout.write(`[dev] Shutting down (${reason})...\n`);
    }

    if (isWindows) {
      for (const child of children) {
        killChildTreeSyncWindows(child);
      }
    } else {
      await killChildrenPosix(children);
    }

    exitResolver(exitCode);
  };

  for (const service of services) {
    const child = spawn('pnpm', ['--filter', service.filter, 'dev'], {
      cwd: rootDir,
      shell: isWindows,
      detached: !isWindows,
      stdio: ['ignore', 'pipe', 'pipe'],
    });

    children.push(child);
    pipeStreamPrefixed(child.stdout, `[${service.name}]`, process.stdout);
    pipeStreamPrefixed(child.stderr, `[${service.name}]`, process.stderr);

    child.on('error', (err) => {
      if (tearingDown) return;
      process.stderr.write(`[${service.name}] Failed to start: ${err.message}\n`);
      void teardown(1, `${service.name} spawn error`);
    });

    child.on('exit', (code, signal) => {
      if (tearingDown) return;
      const exitStatus = code !== null && code !== 0 ? code : 1;
      process.stderr.write(
        `[${service.name}] Exited unexpectedly (code=${code ?? 'null'}, signal=${signal ?? 'null'})\n`
      );
      void teardown(exitStatus, `${service.name} exited unexpectedly`);
    });
  }

  const handleSignal = (signal) => {
    void teardown(0, signal);
  };

  process.once('SIGINT', () => handleSignal('SIGINT'));
  process.once('SIGTERM', () => handleSignal('SIGTERM'));
  process.once('SIGHUP', () => handleSignal('SIGHUP'));

  return exitPromise;
}

function isExecutedDirectly() {
  if (!process.argv[1]) return false;
  try {
    const entryPath = fs.realpathSync(path.resolve(process.argv[1]));
    const currentPath = fs.realpathSync(__filename);
    return process.platform === 'win32'
      ? entryPath.toLowerCase() === currentPath.toLowerCase()
      : entryPath === currentPath;
  } catch {
    return false;
  }
}

if (isExecutedDirectly()) {
  runCli()
    .then((code) => {
      process.exit(code);
    })
    .catch((err) => {
      process.stderr.write(`[dev] Fatal error: ${err instanceof Error ? err.message : String(err)}\n`);
      process.exit(1);
    });
}
