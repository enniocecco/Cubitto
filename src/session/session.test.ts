import type { QBittorrentClient } from '@/api/client';
import { Cancelled, ServerError, type FailureReason } from '@/api/errors';
import type { MainData, TorrentFields } from '@/api/types';
import { readTiles } from '@/domain/pieces';
import { torrent } from '@/testing/torrents';

import { Session } from './session';
import type { Profile, Snapshot, Storage } from './storage';

const profile: Profile = {
  address: { protocol: 'http', host: 'nas.local:8080' },
  credentials: { kind: 'password', username: 'admin', password: 'secret' },
};

const mainData = (
  torrents: Record<string, Partial<TorrentFields>> = {},
  changes: Partial<MainData> = {},
): MainData => ({
  rid: 1,
  full: false,
  torrents,
  removedTorrents: [],
  categories: {},
  removedCategories: [],
  totals: {},
  ...changes,
});

function fakeClient() {
  return {
    connect: jest.fn<ReturnType<QBittorrentClient['connect']>, []>(async () => [2, 16, 2]),
    cancelReadings: jest.fn(),
    mainData: jest.fn(async (_rid: number) => mainData()),
    pieceStates: jest.fn(async (_hash: string) => [2, 0]),
    pieceAvailability: jest.fn(async (_hash: string) => [1, 0]),
    properties: jest.fn(),
    files: jest.fn<ReturnType<QBittorrentClient['files']>, [string]>(async () => []),
    stop: jest.fn(async (_hash: string) => {}),
    start: jest.fn(async (_hash: string) => {}),
    recheck: jest.fn(async (_hash: string) => {}),
    remove: jest.fn(async (_hash: string, _deleteFiles: boolean) => {}),
    setAlternativeLimits: jest.fn(async (_on: boolean) => {}),
    saveSettings: jest.fn(),
    preview: jest.fn(),
    add: jest.fn(),
  } satisfies Record<keyof QBittorrentClient, jest.Mock>;
}

const fakeStorage = (saved: Profile | null, snapshot: Snapshot | null = null) =>
  ({
    loadProfile: jest.fn(async () => saved),
    saveProfile: jest.fn(async () => {}),
    loadSnapshot: jest.fn(async () => snapshot),
    saveSnapshot: jest.fn(async () => {}),
  }) satisfies Storage;

const failWith = (reason: FailureReason) => async () => {
  throw new ServerError(reason);
};

const seconds = (value: number) => jest.advanceTimersByTimeAsync(value * 1000);

async function started(client = fakeClient(), storage = fakeStorage(profile)) {
  const session = new Session({ storage, createClient: () => client });
  await session.start();
  await seconds(0);
  return { session, client, storage };
}

beforeEach(() => jest.useFakeTimers({ now: 1_000_000_000 }));
afterEach(() => jest.useRealTimers());

describe('at the start', () => {
  it('asks for a server when there is none', async () => {
    const session = new Session({ storage: fakeStorage(null), createClient: fakeClient });
    await session.start();
    expect(session.getState().phase).toBe('noServer');
  });

  it('shows what it saw last while it connects', async () => {
    const { session: first } = await started();
    const library = { ...first.getState().library, torrents: new Map([['a1', torrent()]]) };
    const client = fakeClient();
    client.connect.mockReturnValue(new Promise(() => {}));
    const { session } = await started(
      client,
      fakeStorage(profile, { savedAt: 5, library, pieces: new Map() }),
    );
    expect(session.getState()).toMatchObject({ phase: 'connecting', updatedAt: 5 });
    expect(session.getState().library.torrents.size).toBe(1);
  });

  it('works without a keychain or a saved state that can be read', async () => {
    const storage = fakeStorage(profile);
    storage.loadSnapshot.mockRejectedValue(new Error('broken file'));
    expect((await started(fakeClient(), storage)).session.getState().phase).toBe('online');
    storage.loadProfile.mockRejectedValue(new Error('broken keychain'));
    expect((await started(fakeClient(), storage)).session.getState().phase).toBe('noServer');
  });
});

describe('updates', () => {
  it('asks every two seconds only for what changed', async () => {
    const { client } = await started();
    client.mainData.mockImplementation(async (rid) => mainData({}, { rid: rid + 1 }));
    await seconds(6);
    expect(client.mainData.mock.calls.map(([rid]) => rid)).toEqual([0, 1, 2, 3]);
    expect(client.connect).toHaveBeenCalledTimes(1);
  });

  it('never asks again before the previous answer', async () => {
    const { client } = await started();
    client.mainData.mockReturnValue(new Promise(() => {}));
    await seconds(20);
    expect(client.mainData).toHaveBeenCalledTimes(2);
  });

  it('asks nothing in the background, and starts again at once', async () => {
    const { session, client, storage } = await started();
    session.setVisible(['a1']);
    session.setForeground(false);
    expect(client.cancelReadings).toHaveBeenCalled();
    expect(storage.saveSnapshot).toHaveBeenCalled();
    client.mainData.mockClear();
    client.pieceStates.mockClear();
    await seconds(600);
    expect(client.mainData).not.toHaveBeenCalled();
    expect(client.pieceStates).not.toHaveBeenCalled();
    session.setForeground(true);
    await seconds(0);
    expect(client.mainData).toHaveBeenCalledTimes(1);
  });

  it('does not take for a failure a request it dropped itself', async () => {
    const { session, client } = await started();
    client.mainData.mockRejectedValue(new Cancelled());
    await seconds(10);
    expect(session.getState().phase).toBe('online');
  });
});

describe('when the server does not answer', () => {
  it('forgives one failure, and keeps what it knows at the second', async () => {
    const { session, client } = await started();
    client.mainData.mockResolvedValueOnce(mainData({ a1: torrent() }));
    await seconds(2);
    client.mainData.mockImplementation(failWith('timeout'));
    await seconds(2);
    expect(session.getState().phase).toBe('online');
    await seconds(2);
    expect(session.getState()).toMatchObject({ phase: 'offline', failure: { reason: 'timeout' } });
    expect(session.getState().library.torrents.size).toBe(1);
  });

  it('tries again by itself every ten seconds, and when asked', async () => {
    const client = fakeClient();
    client.connect.mockImplementation(failWith('timeout'));
    const { session } = await started(client);
    expect(session.getState().phase).toBe('offline');
    await seconds(10);
    expect(client.connect).toHaveBeenCalledTimes(2);

    client.connect.mockResolvedValue([2, 11, 2]);
    session.refresh();
    expect(session.getState().isRetrying).toBe(true);
    await seconds(0);
    expect(session.getState()).toMatchObject({
      phase: 'online',
      failure: null,
      isRetrying: false,
      features: { pieceAvailability: false },
    });
  });

  it('gives a second chance at the start, when the network is just waking up', async () => {
    const client = fakeClient();
    client.connect.mockImplementationOnce(failWith('unreachable'));
    const { session } = await started(client);
    expect(session.getState().phase).toBe('connecting');
    await seconds(2);
    expect(session.getState().phase).toBe('online');
  });

  it.each(['credentials', 'banned'] as const)('does not insist after "%s"', async (reason) => {
    const { session, client } = await started();
    client.mainData.mockImplementation(failWith(reason));
    await seconds(2);
    expect(session.getState()).toMatchObject({ phase: 'offline', failure: { reason } });
    client.connect.mockClear();
    client.mainData.mockClear();
    await seconds(3600);
    session.setForeground(false);
    session.setForeground(true);
    await seconds(60);
    expect(client.connect).not.toHaveBeenCalled();
    expect(client.mainData).not.toHaveBeenCalled();
  });
});

describe('connecting to a server', () => {
  it('saves it only if it works', async () => {
    const client = fakeClient();
    const storage = fakeStorage(null);
    const session = new Session({ storage, createClient: () => client });
    await session.start();
    client.connect.mockImplementationOnce(failWith('credentials'));
    await expect(session.connect(profile)).rejects.toMatchObject({ reason: 'credentials' });
    expect(storage.saveProfile).not.toHaveBeenCalled();
    expect(session.getState().phase).toBe('noServer');

    await session.connect(profile);
    expect(storage.saveProfile).toHaveBeenCalledWith(profile);
    expect(session.getState()).toMatchObject({ phase: 'online', address: profile.address });
  });

  it('tries once more when the phone may be asking for a permission', async () => {
    const client = fakeClient();
    client.connect.mockImplementationOnce(failWith('unreachable'));
    const session = new Session({ storage: fakeStorage(null), createClient: () => client });
    const connecting = session.connect(profile);
    await seconds(1);
    await connecting;
    expect(client.connect).toHaveBeenCalledTimes(2);
  });

  it('stops following the previous server', async () => {
    const [before, after] = [fakeClient(), fakeClient()];
    const createClient = jest.fn().mockReturnValueOnce(before).mockReturnValueOnce(after);
    const session = new Session({ storage: fakeStorage(profile), createClient });
    await session.start();
    await seconds(0);
    await session.connect({ ...profile, address: { protocol: 'http', host: 'other:8080' } });
    before.mainData.mockClear();
    await seconds(10);
    expect(before.mainData).not.toHaveBeenCalled();
    expect(after.mainData.mock.calls.length).toBeGreaterThan(3);
  });
});

describe('pieces', () => {
  const halfway = torrent({ hash: 'half' });

  async function withTorrents(...torrents: ReturnType<typeof torrent>[]) {
    const client = fakeClient();
    client.mainData.mockResolvedValue(
      mainData(Object.fromEntries(torrents.map((item) => [item.hash, item]))),
    );
    return started(client);
  }

  it('reads them only for the cards on screen', async () => {
    const { session, client } = await withTorrents(halfway, torrent({ hash: 'far' }));
    session.setVisible(['half']);
    await seconds(0);
    expect(client.pieceStates.mock.calls).toEqual([['half']]);
    expect(readTiles(session.getState().pieces.get('half')?.list ?? '')[0]).toEqual({
      level: 4,
      rest: 'empty',
    });
  });

  it('does not ask for what it can tell by itself', async () => {
    const { session, client } = await withTorrents(
      torrent({ hash: 'done', state: 'stalledUP', amount_left: 0 }),
      torrent({ hash: 'gone', state: 'missingFiles' }),
      torrent({ hash: 'new', state: 'metaDL', size: 0 }),
    );
    session.setVisible(['done', 'gone', 'new']);
    await seconds(0);
    expect(client.pieceStates).not.toHaveBeenCalled();
    const first = (hash: string) => readTiles(session.getState().pieces.get(hash)?.list ?? '')[0];
    expect(first('done')).toEqual({ level: 4, rest: 'empty' });
    expect(first('gone')).toEqual({ level: 0, rest: 'unavailable' });
    expect(first('new')).toEqual({ level: 0, rest: 'empty' });
  });

  it('asks for a complete torrent when some files were left out', async () => {
    const { session, client } = await withTorrents(
      torrent({ hash: 'part', state: 'stalledUP', amount_left: 0, size: 10, total_size: 20 }),
    );
    session.setVisible(['part']);
    await seconds(0);
    expect(client.pieceStates).toHaveBeenCalledWith('part');
  });

  it('reads them again only if something changed, and not more than every five seconds', async () => {
    const { session, client } = await withTorrents(halfway);
    session.setVisible(['half']);
    await seconds(20);
    expect(client.pieceStates).toHaveBeenCalledTimes(1);

    let completed = 500_000;
    client.mainData.mockImplementation(async () => mainData({ half: { completed: ++completed } }));
    client.pieceStates.mockClear();
    await seconds(20);
    expect(client.pieceStates.mock.calls.length).toBeGreaterThanOrEqual(3);
    expect(client.pieceStates.mock.calls.length).toBeLessThanOrEqual(5);
  });

  it('asks who has the pieces only when some seem to be missing for everyone', async () => {
    const { session, client } = await withTorrents(
      halfway,
      torrent({ hash: 'stuck', state: 'stalledDL', availability: 0.5 }),
    );
    session.setVisible(['half', 'stuck']);
    await seconds(0);
    expect(client.pieceAvailability.mock.calls).toEqual([['stuck']]);
    expect(session.getState().pieces.get('stuck')?.unavailable).toBe(1);
    expect(session.getState().pieces.get('half')?.unavailable).toBeNull();
  });

  it('does not ask who has the pieces to a server that cannot tell', async () => {
    const client = fakeClient();
    client.connect.mockResolvedValue([2, 11, 2]);
    client.mainData.mockResolvedValue(
      mainData({ stuck: torrent({ state: 'stalledDL', availability: 0.5 }) }),
    );
    const { session } = await started(client);
    session.setVisible(['stuck']);
    await seconds(0);
    expect(client.pieceAvailability).not.toHaveBeenCalled();
    expect(session.getState().pieces.get('stuck')?.unavailable).toBeNull();
  });

  it('goes on with the others when one cannot be read', async () => {
    const { session, client } = await withTorrents(halfway, torrent({ hash: 'other' }));
    client.pieceStates.mockImplementationOnce(failWith('refused'));
    session.setVisible(['half', 'other']);
    await seconds(0);
    expect([...session.getState().pieces.keys()]).toEqual(['other']);
    await seconds(2);
    expect([...session.getState().pieces.keys()].sort()).toEqual(['half', 'other']);
  });
});

describe('actions', () => {
  it('keeps a torrent busy until the server says it changed', async () => {
    const { session, client } = await started();
    client.mainData.mockResolvedValue(mainData({ a1: { state: 'downloading' } }));
    await seconds(2);
    const done = jest.fn();
    void session.run('a1', 'stop').then(done);
    await seconds(1);
    expect(client.stop).toHaveBeenCalledWith('a1');
    expect(session.getState().busy.has('a1')).toBe(true);
    client.mainData.mockResolvedValue(mainData({ a1: { state: 'stoppedDL' } }));
    await seconds(2);
    expect(done).toHaveBeenCalled();
    expect(session.getState().busy.size).toBe(0);
  });

  it('frees the torrent and reports the error when the action fails', async () => {
    const { session, client } = await started();
    client.recheck.mockImplementation(failWith('timeout'));
    await expect(session.run('a1', 'recheck')).rejects.toMatchObject({ reason: 'timeout' });
    expect(session.getState().busy.size).toBe(0);
  });

  it('passes on whether the files go too', async () => {
    const { session, client } = await started();
    void session.remove('a1', true);
    await seconds(0);
    expect(client.remove).toHaveBeenCalledWith('a1', true);
  });
});
