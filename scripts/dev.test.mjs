import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

import {
  checkPortAvailable,
  checkPortsAvailable,
  needsSharedBuild,
} from './dev.mjs';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const REPO_ROOT = path.resolve(__dirname, '..');
const DEV_SCRIPT_PATH = path.join(__dirname, 'dev.mjs');

const DIST_FILES = [
  'packages/shared/dist/index.js',
  'packages/shared/dist/index.d.ts',
  'packages/shared/dist/deck.js',
  'packages/shared/dist/deck.d.ts',
];

const SOURCE_AND_CONFIG_FILES = [
  'packages/shared/src/index.ts',
  'packages/shared/src/nested/helper.ts',
  'packages/shared/package.json',
  'packages/shared/tsup.config.ts',
  'packages/shared/tsconfig.json',
  'tsconfig.base.json',
];

function listenEphemeral(host) {
  return new Promise((resolve, reject) => {
    const server = net.createServer();
    server.once('error', reject);
    server.listen({ port: 0, host, exclusive: true }, () => {
      const address = server.address();
      if (!address || typeof address === 'string') {
        server.close(() => reject(new Error('Expected TCP address object')));
        return;
      }
      resolve({ server, port: address.port });
    });
  });
}

function closeServer(server) {
  return new Promise((resolve) => {
    server.close(() => resolve());
  });
}

function tryListenFixed(port, host) {
  return new Promise((resolve) => {
    const server = net.createServer();
    server.once('error', (err) => {
      resolve({ bound: false, server: null, error: err });
    });
    server.listen({ port, host, exclusive: true }, () => {
      resolve({ bound: true, server, error: null });
    });
  });
}

function createSharedFixture(rootDir, { distSec = 1_700_000_100, srcSec = 1_700_000_000 } = {}) {
  const writeWithTime = (relPath, mtimeSec) => {
    const absPath = path.join(rootDir, relPath);
    fs.mkdirSync(path.dirname(absPath), { recursive: true });
    fs.writeFileSync(absPath, `// ${relPath}\n`, 'utf8');
    const time = new Date(mtimeSec * 1000);
    fs.utimesSync(absPath, time, time);
  };

  for (const rel of SOURCE_AND_CONFIG_FILES) {
    writeWithTime(rel, srcSec);
  }
  for (const rel of DIST_FILES) {
    writeWithTime(rel, distSec);
  }
}

test('checkPortAvailable and checkPortsAvailable report free ephemeral port as available', async () => {
  const { server, port } = await listenEphemeral('127.0.0.1');
  await closeServer(server);

  const single = await checkPortAvailable(port);
  assert.equal(single.port, port);
  assert.equal(single.available, true);
  assert.equal(single.reason, 'free');

  const multi = await checkPortsAvailable([port]);
  assert.equal(multi.available, true);
  assert.deepEqual(multi.busyPorts, []);
});

test('checkPortAvailable and checkPortsAvailable detect occupied IPv4 (127.0.0.1) port', async () => {
  const { server: busyServer, port: busyPort } = await listenEphemeral('127.0.0.1');
  const { server: freeProbe, port: freePort } = await listenEphemeral('127.0.0.1');
  await closeServer(freeProbe);

  try {
    const single = await checkPortAvailable(busyPort);
    assert.equal(single.port, busyPort);
    assert.equal(single.available, false);
    assert.ok(single.reason.length > 0);

    const multi = await checkPortsAvailable([freePort, busyPort]);
    assert.equal(multi.available, false);
    assert.equal(multi.busyPorts.length, 1);
    assert.equal(multi.busyPorts[0].port, busyPort);
    assert.ok(multi.busyPorts[0].reason.length > 0);
  } finally {
    await closeServer(busyServer);
  }
});

test('checkPortAvailable and checkPortsAvailable detect occupied IPv6 (::1) port', async (t) => {
  let busyServer;
  let busyPort;

  try {
    const bound = await listenEphemeral('::1');
    busyServer = bound.server;
    busyPort = bound.port;
  } catch (err) {
    if (err && ['EAFNOSUPPORT', 'EADDRNOTAVAIL', 'ENETUNREACH'].includes(err.code)) {
      t.skip(`IPv6 ::1 not supported in environment (${err.code})`);
      return;
    }
    throw err;
  }

  try {
    const single = await checkPortAvailable(busyPort);
    assert.equal(single.port, busyPort);
    assert.equal(single.available, false);
    assert.ok(single.reason.length > 0);

    const multi = await checkPortsAvailable([busyPort]);
    assert.equal(multi.available, false);
    assert.equal(multi.busyPorts.length, 1);
    assert.equal(multi.busyPorts[0].port, busyPort);
  } finally {
    await closeServer(busyServer);
  }
});

test('needsSharedBuild returns needed=false on healthy built repo and healthy fixture', (t) => {
  const repoResult = needsSharedBuild(REPO_ROOT);
  assert.equal(repoResult.needed, false, `Expected built repo to be up to date: ${repoResult.reason}`);

  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'carte52-dev-test-'));
  t.after(() => fs.rmSync(tmpDir, { recursive: true, force: true }));

  createSharedFixture(tmpDir);
  const fixtureResult = needsSharedBuild(tmpDir);
  assert.equal(fixtureResult.needed, false);
});

test('needsSharedBuild returns needed=true when any of the 4 dist files is missing', (t) => {
  for (const missingDist of DIST_FILES) {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'carte52-dev-missing-'));
    t.after(() => fs.rmSync(tmpDir, { recursive: true, force: true }));

    createSharedFixture(tmpDir);
    fs.rmSync(path.join(tmpDir, missingDist));

    const result = needsSharedBuild(tmpDir);
    assert.equal(result.needed, true, `Expected needed=true when missing ${missingDist}`);
    assert.match(result.reason, new RegExp(missingDist.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')));
  }
});

test('needsSharedBuild returns needed=true when dist is older than any src or config file', (t) => {
  const baseSrcSec = 1_700_000_000;
  const distSec = 1_700_000_100;
  const newerSrcSec = 1_700_000_200;

  for (const updatedFile of SOURCE_AND_CONFIG_FILES) {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'carte52-dev-stale-'));
    t.after(() => fs.rmSync(tmpDir, { recursive: true, force: true }));

    createSharedFixture(tmpDir, { distSec, srcSec: baseSrcSec });
    const absUpdated = path.join(tmpDir, updatedFile);
    const newerDate = new Date(newerSrcSec * 1000);
    fs.utimesSync(absUpdated, newerDate, newerDate);

    // Also verify Math.min across dist outputs catches a single stale dist file
    const staleDist = path.join(tmpDir, 'packages/shared/dist/deck.d.ts');
    const olderDistDate = new Date((distSec - 50) * 1000);
    fs.utimesSync(staleDist, olderDistDate, olderDistDate);

    const result = needsSharedBuild(tmpDir);
    assert.equal(result.needed, true, `Expected needed=true when ${updatedFile} is newer`);
    assert.ok(result.reason.includes(path.normalize(updatedFile)) || result.reason.includes(updatedFile));
  }
});

test('CLI --help exits 0 and unknown flags exit 1', () => {
  const helpRes = spawnSync(process.execPath, [DEV_SCRIPT_PATH, '--help'], {
    cwd: REPO_ROOT,
    encoding: 'utf8',
  });
  assert.equal(helpRes.status, 0);
  assert.match(helpRes.stdout, /--check-only/);

  const unknownRes = spawnSync(process.execPath, [DEV_SCRIPT_PATH, '--bogus-flag'], {
    cwd: REPO_ROOT,
    encoding: 'utf8',
  });
  assert.equal(unknownRes.status, 1);
  assert.match(unknownRes.stderr, /Unknown option/);
});

test('CLI --check-only and default mode exit 1 cleanly when a required port is busy', async (t) => {
  // Hold port 3000 if it is currently free; if already occupied on the host, it is still busy.
  const hold3000 = await tryListenFixed(3000, '127.0.0.1');
  if (hold3000.bound && hold3000.server) {
    t.after(() => closeServer(hold3000.server));
  }

  const checkRes = spawnSync(process.execPath, [DEV_SCRIPT_PATH, '--check-only'], {
    cwd: REPO_ROOT,
    encoding: 'utf8',
    timeout: 15_000,
  });
  assert.equal(checkRes.status, 1);
  assert.match(checkRes.stdout, /\[preflight\] Ports \(3000, 4000\): BUSY/);
  assert.match(checkRes.stderr, /Port (3000|4000) busy:/);

  const launchRes = spawnSync(process.execPath, [DEV_SCRIPT_PATH], {
    cwd: REPO_ROOT,
    encoding: 'utf8',
    timeout: 15_000,
  });
  assert.equal(launchRes.status, 1);
  assert.match(launchRes.stderr, /Port preflight failed/);
  assert.match(launchRes.stderr, /Port (3000|4000):/);
});
