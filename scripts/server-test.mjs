/**
 * Runs the app's client against real qBittorrent servers, in Docker.
 *
 *   npm run test:server                 the oldest and the newest supported versions
 *   npm run test:server 5.2.0-1         one or more tags of the official image
 *
 * For each version it starts two servers on a private network, one with the
 * files and one that downloads them, so nothing comes from the internet except
 * the image. They are reachable only from this computer, and removed at the end.
 */
import { execFileSync, spawnSync } from 'node:child_process';
import { createServer } from 'node:net';
import { setTimeout as wait } from 'node:timers/promises';

const image = 'qbittorrentofficial/qbittorrent-nox';
const versions = process.argv.slice(2);
if (versions.length === 0) versions.push('5.0.5-1', '5.3.1-1');

const docker = (...args) =>
  execFileSync('docker', args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();

const freePort = () =>
  new Promise((resolve, reject) => {
    const server = createServer().once('error', reject);
    server.listen(0, '127.0.0.1', () => {
      const { port } = server.address();
      server.close(() => resolve(port));
    });
  });

/** qBittorrent writes a password for the first access in its log. */
async function temporaryPassword(name) {
  for (let attempt = 0; attempt < 60; attempt++) {
    const { stdout, stderr } = spawnSync('docker', ['logs', name], { encoding: 'utf8' });
    const found = /temporary password[^:]*:\s*(\S+)/i.exec(stdout + stderr);
    if (found) return found[1];
    await wait(500);
  }
  throw new Error(`${name} did not start`);
}

async function startServer(name, network, version) {
  const port = await freePort();
  // The port is the same inside and outside: qBittorrent checks it in the Host header.
  docker(
    'run',
    '--detach',
    '--name',
    name,
    '--network',
    network,
    '--publish',
    `127.0.0.1:${port}:${port}`,
    '--volume',
    '/downloads',
    '--env',
    'QBT_LEGAL_NOTICE=confirm',
    '--env',
    `QBT_WEBUI_PORT=${port}`,
    `${image}:${version}`,
  );
  return { name, url: `http://127.0.0.1:${port}`, password: await temporaryPassword(name) };
}

async function testVersion(version) {
  const id = `cubitto-test-${process.pid}-${version.replace(/[^\w]/g, '')}`;
  const names = [`${id}-seed`, `${id}-home`];
  docker('network', 'create', id);
  try {
    const [seed, home] = await Promise.all(names.map((name) => startServer(name, id, version)));
    const { status } = spawnSync(
      process.execPath,
      ['node_modules/jest/bin/jest.js', '--config', 'test/server/jest.config.js', '--runInBand'],
      {
        stdio: 'inherit',
        env: {
          ...process.env,
          QBT_VERSION: version,
          QBT_SEED: JSON.stringify(seed),
          QBT_HOME: JSON.stringify(home),
        },
      },
    );
    return status === 0;
  } finally {
    spawnSync('docker', ['rm', '--force', '--volumes', ...names]);
    spawnSync('docker', ['network', 'rm', id]);
  }
}

let passed = true;
for (const version of versions) {
  console.log(`\nqBittorrent ${version}`);
  passed = (await testVersion(version)) && passed;
}
process.exitCode = passed ? 0 : 1;
