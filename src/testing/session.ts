import type { QBittorrentClient } from '@/api/client';
import type { MainData, TorrentFields } from '@/api/types';
import type { Profile, Snapshot, Storage } from '@/session/storage';

export const profile: Profile = {
  address: { protocol: 'http', host: 'nas.local:8080' },
  credentials: { kind: 'password', username: 'admin', password: 'secret' },
};

/** An answer of the server. */
export const mainData = (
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

/** A server on the desk: every method can be told what to answer. */
export function fakeClient() {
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

export const fakeStorage = (saved: Profile | null, snapshot: Snapshot | null = null) =>
  ({
    loadProfile: jest.fn(async () => saved),
    saveProfile: jest.fn(async () => {}),
    loadSnapshot: jest.fn(async () => snapshot),
    saveSnapshot: jest.fn(async () => {}),
  }) satisfies Storage;
