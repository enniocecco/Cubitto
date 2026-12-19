/**
 * The app's client against two real servers: "seed" has the files, "home" is
 * the one the app looks at. The tests are a story: each one starts from where
 * the previous one left the servers.
 */
import { QBittorrentClient } from '@/api/client';
import { ServerError } from '@/api/errors';
import type { TorrentSource } from '@/api/types';
import { featuresOf, type Features } from '@/api/versions';
import { applyUpdate, emptyLibrary, type Torrent } from '@/domain/library';
import { mapPieces } from '@/domain/pieces';
import { isComplete, lacksPieces, statusOf } from '@/domain/status';

import {
  addressInside,
  admin,
  copyToDownloads,
  docker,
  proxyTo,
  readServer,
  until,
} from './server';
import { makeTorrent, pieceLength } from './torrent';

const seed = readServer(process.env.QBT_SEED);
const home = readServer(process.env.QBT_HOME);
const isRecent = !/^5\.[01]\./.test(process.env.QBT_VERSION ?? '');
// Two ports, so that if the servers call each other at once only one of the two calls is dropped.
const ports = { seed: 6881, home: 6882 };
const seedPeer = `${addressInside(seed)}:${ports.seed}`;
const homePeer = `${addressInside(home)}:${ports.home}`;

const film = makeTorrent('Test film', {
  'film.bin': 400 * pieceLength,
  'subtitles/it.srt': 900,
  'subtitles/en.srt': 900,
  'poster.jpg': 3 * pieceLength,
});
const source: TorrentSource = { kind: 'file', name: 'film.torrent', content: film.torrent };
const lost = [100, 101, 102, 103, 104];
/** The first password lasts until the server restarts. */
const lastingPassword = 'a lasting password';

const password = (value = home.password, username = 'admin') =>
  ({ kind: 'password', username, password: value }) as const;

let client = new QBittorrentClient(home.url, password());
let features: Features;
let library = emptyLibrary;

/** After a failure the next steps would only wait for something that cannot happen. */
let failed = false;
function step(name: string, run: () => Promise<void>) {
  it(name, async () => {
    if (failed) throw new Error('Not run: an earlier step failed');
    failed = true;
    await run();
    failed = false;
  });
}

const reasonOf = (promise: Promise<unknown>) =>
  promise.then(
    () => 'ok',
    (error: unknown) => (error instanceof ServerError ? error.reason : error),
  );

async function current(): Promise<Torrent | undefined> {
  library = applyUpdate(library, await client.mainData(library.rid), Date.now());
  return library.torrents.get(film.hash);
}

const untilTorrent = (what: string, test: (torrent: Torrent) => boolean) =>
  until(what, async () => {
    const torrent = await current();
    return torrent && test(torrent) ? torrent : null;
  });

/** As the list does: with who has each piece, where the server can tell. */
async function pieces() {
  const states = await client.pieceStates(film.hash);
  return mapPieces(
    states,
    features.pieceAvailability ? await client.pieceAvailability(film.hash) : null,
  );
}

beforeAll(async () => {
  const [seedAdmin, homeAdmin] = await Promise.all([admin(seed), admin(home)]);
  // Nothing but each other, and unfinished files where the finished ones go.
  const alone = {
    dht: false,
    pex: false,
    lsd: false,
    upnp: false,
    temp_path_enabled: false,
  };
  await Promise.all([
    seedAdmin.setPreferences({ ...alone, listen_port: ports.seed }),
    homeAdmin.setPreferences({
      ...alone,
      listen_port: ports.home,
      dl_limit: 1_500_000,
      alt_dl_limit: 1_500_000,
    }),
  ]);
  // The seed is missing a few pieces in the middle of the film.
  const damaged = film.files.map((file) => ({
    name: `${film.name}/${file.name}`,
    content: Buffer.from(file.content),
  }));
  damaged[0]?.content.fill(0, 100 * pieceLength, 105 * pieceLength);
  copyToDownloads(seed, damaged);
  const seeding = new QBittorrentClient(seed.url, password(seed.password));
  await seeding.add({ source, category: '', start: true, skippedFiles: new Set() });
  await until('the seed to check its files', async () => {
    const torrent = (await seeding.mainData(0)).torrents[film.hash];
    return torrent?.state === 'stalledDL' && (torrent.progress ?? 0) > 0.9;
  });
  // It accepts connections a moment after saying it is ready, and who finds it closed waits a minute.
  await new Promise((resolve) => setTimeout(resolve, 2000));
});

step('signs in and finds out what this version can do', async () => {
  features = featuresOf(await client.connect());
  expect(features).toEqual({
    preview: isRecent,
    filePriorities: isRecent,
    apiKey: isRecent,
    pieceAvailability: isRecent,
  });
});

step('tells a wrong password', async () => {
  const wrong = new QBittorrentClient(home.url, password('not this one'));
  await expect(reasonOf(wrong.connect())).resolves.toBe('credentials');
});

step('works under a path, behind a proxy that does not say its port', async () => {
  const proxy = await proxyTo(home, { path: '/qbittorrent', saysPort: false });
  try {
    const throughProxy = new QBittorrentClient(proxy.url, password(home.password));
    await throughProxy.connect();
    await expect(throughProxy.mainData(0)).resolves.toMatchObject({ full: true });
  } finally {
    proxy.close();
  }
});

step('tells a port that qBittorrent does not accept from a wrong password', async () => {
  const proxy = await proxyTo(home, { path: '', saysPort: true });
  try {
    const throughProxy = new QBittorrentClient(proxy.url, password(home.password));
    await expect(reasonOf(throughProxy.connect())).resolves.toBe('addressRefused');
  } finally {
    proxy.close();
  }
});

step('reads totals and save settings', async () => {
  await current();
  expect(library.totals.free_space_on_disk).toBeGreaterThan(0);
  await expect(client.saveSettings()).resolves.toEqual({
    defaultPath: '/downloads',
    categoryFolders: false,
  });
});

step('looks inside a torrent before adding it', async () => {
  if (!features.preview) {
    await expect(reasonOf(client.preview(source))).resolves.toBe('refused');
    return;
  }
  const expected = {
    hash: film.hash,
    name: film.name,
    files: film.files.map((file) => ({
      name: `${film.name}/${file.name}`,
      size: file.content.length,
    })),
  };
  await expect(client.preview(source)).resolves.toEqual(expected);
  const link = `${film.magnet}&x.pe=${seedPeer}`;
  const found = await until('the content of the magnet link', () =>
    client.preview({ kind: 'magnet', link }),
  );
  expect(found).toEqual(expected);
});

step('adds a torrent without starting it, and leaves a file out', async () => {
  const skippedFiles = new Set(features.filePriorities ? [3] : []);
  await client.add({ source, category: '', start: false, skippedFiles });
  const torrent = await untilTorrent('the new torrent', (item) => item.state === 'stoppedDL');
  expect(statusOf(torrent, Date.now())).toBe('stopped');
  const files = await client.files(film.hash);
  expect(files.map((file) => file.priority > 0)).toEqual([
    true,
    true,
    true,
    !features.filePriorities,
  ]);
  expect(files[0]).toMatchObject({ name: `${film.name}/film.bin`, firstPiece: 0, lastPiece: 399 });
});

/** As if the torrent had been looking for its pieces for a while. */
const later = () => Date.now() + 60_000;

step('downloads what there is, and knows what nobody has', async () => {
  await client.start(film.hash);
  const { post } = await admin(home);
  await until('the peer', async () => {
    await post('torrents/addPeers', { hashes: film.hash, peers: seedPeer }).catch(() => null);
    return (await current())?.state === 'downloading';
  });
  const torrent = await untilTorrent(
    'the pieces there are',
    (item) => item.amount_left === lost.length * pieceLength,
  );
  expect(lacksPieces(torrent, later())).toBe(true);
  const map = await pieces();
  expect(map.total).toBe(film.pieces);
  expect(map.unavailable).toBe(features.pieceAvailability ? lost.length : null);
});

step('stops, and is blocked when it starts again', async () => {
  await client.stop(film.hash);
  await untilTorrent('it to stop', (item) => item.state === 'stoppedDL');
  await client.start(film.hash);
  await untilTorrent(
    'it to be blocked',
    (item) => item.availability > 0 && statusOf(item, later()) === 'blocked',
  );
});

step('turns the alternative limits on and off', async () => {
  for (const on of [true, true, false]) {
    await client.setAlternativeLimits(on);
    await until(`the limits to be ${on}`, async () => {
      await current();
      return library.totals.use_alt_speed_limits === on;
    });
  }
});

step('finishes as soon as someone has the missing pieces', async () => {
  // If it called the seed just while that changes, both would wait a minute before trying again.
  await client.stop(film.hash);
  await untilTorrent('it to stop', (item) => item.state === 'stoppedDL');
  copyToDownloads(
    seed,
    film.files.map((file) => ({ name: `${film.name}/${file.name}`, content: file.content })),
  );
  // Added again, the seed forgets it has just lost this peer and calls it at once.
  const seeding = new QBittorrentClient(seed.url, password(seed.password));
  await seeding.remove(film.hash, false);
  await seeding.add({ source, category: '', start: true, skippedFiles: new Set() });
  await until('the seed to be complete', async () => {
    const torrent = (await seeding.mainData(0)).torrents[film.hash];
    return torrent?.state?.endsWith('UP') && torrent.amount_left === 0;
  });
  await client.start(film.hash);
  await untilTorrent('it to start', (item) => item.state !== 'stoppedDL');
  const { post } = await admin(seed);
  // If the first call fails all the same, qBittorrent makes the next one after a minute.
  const enoughForTwoMore = 150;
  await until(
    'the end',
    async () => {
      await post('torrents/addPeers', { hashes: film.hash, peers: homePeer }).catch(() => null);
      const torrent = await current();
      return torrent && isComplete(torrent);
    },
    enoughForTwoMore,
  );
  const map = await pieces();
  // The last piece of the film and the subtitles are shared with the poster.
  expect(map.have).toBeGreaterThanOrEqual(film.pieces - (features.filePriorities ? 3 : 0));
  expect(map.list.includes('m')).toBe(true);
});

step('checks the files again', async () => {
  await client.recheck(film.hash);
  const torrent = await untilTorrent(
    'the check',
    (item) => isComplete(item) && !item.state.startsWith('checking'),
  );
  expect(statusOf(torrent, Date.now())).toBe('seeding');
});

step('waits for a slow server, and gives up on one that does not answer', async () => {
  docker('pause', home.name);
  setTimeout(() => docker('unpause', home.name), 3000);
  await expect(current()).resolves.toBeDefined();

  docker('pause', home.name);
  try {
    await expect(reasonOf(client.mainData(library.rid))).resolves.toBe('timeout');
  } finally {
    docker('unpause', home.name);
  }
});

step('notices a server that goes off, and signs in again when it is back', async () => {
  const { setPreferences } = await admin(home);
  await setPreferences({ web_ui_password: lastingPassword });
  client = new QBittorrentClient(home.url, password(lastingPassword));
  await client.connect();
  docker('exec', home.name, 'rm', `/downloads/${film.name}/film.bin`);
  docker('stop', home.name);
  await expect(reasonOf(client.mainData(library.rid))).resolves.toBe('unreachable');

  docker('start', home.name);
  const torrent = await until('the server to be back', () => current().catch(() => null));
  expect(torrent.name).toBe(film.name);
});

step('sees that the film is gone from the disk, and starts over after a check', async () => {
  const torrent = await untilTorrent('the missing file', (item) => item.state === 'missingFiles');
  expect(statusOf(torrent, Date.now())).toBe('missingFiles');
  await client.recheck(film.hash);
  await untilTorrent(
    'the check to find it missing',
    (item) => item.amount_left > 0 && !item.state.startsWith('checking'),
  );
});

step('removes a torrent and keeps its files, or deletes them too', async () => {
  const poster = `/downloads/${film.name}/subtitles/it.srt`;
  const exists = () =>
    docker('exec', home.name, 'sh', '-c', `test -e '${poster}' && echo yes || echo no`);
  await client.remove(film.hash, false);
  await until('it to go', async () => (await current()) === undefined);
  expect(exists()).toBe('yes');

  await client.add({ source, category: '', start: false, skippedFiles: new Set() });
  await untilTorrent('it to be back', () => true);
  await client.remove(film.hash, true);
  await until('the files to go', async () => exists() === 'no');
});

step('uses an API key where there are, and is refused where there are not', async () => {
  const withKey = (key: string) => new QBittorrentClient(home.url, { kind: 'apiKey', key });
  await expect(reasonOf(withKey('qbt_wrong').connect())).resolves.toBe('credentials');
  if (!features.apiKey) return;
  const { post } = await admin({ ...home, password: lastingPassword });
  const { apiKey } = JSON.parse(await post('app/rotateAPIKey')) as { apiKey: string };
  await expect(reasonOf(withKey(apiKey).connect())).resolves.toBe('ok');
  await expect(reasonOf(withKey(apiKey).mainData(0))).resolves.toBe('ok');
});

step('tells a ban from a wrong password', async () => {
  const reasons: unknown[] = [];
  for (let attempt = 0; attempt < 6; attempt++) {
    const wrong = new QBittorrentClient(home.url, password('not this one'));
    reasons.push(await reasonOf(wrong.connect()));
  }
  expect(reasons[0]).toBe('credentials');
  expect(reasons.at(-1)).toBe('banned');
});
