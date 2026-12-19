import { File, Paths } from 'expo-file-system';
import * as SecureStore from 'expo-secure-store';

import { isRecord, readAll } from '@/api/fields';
import { torrentShape, totalsShape, type Credentials } from '@/api/types';
import type { ServerAddress } from '@/domain/address';
import { emptyLibrary, type Library, type Torrent } from '@/domain/library';
import { uniformMap, type PieceMap } from '@/domain/pieces';

/** The server and how to get in: all of it lives in the phone's keychain. */
export type Profile = { address: ServerAddress; credentials: Credentials };

/** What the app last saw, to have something to show when the server is off. */
export type Snapshot = {
  savedAt: number;
  library: Library;
  pieces: ReadonlyMap<string, PieceMap>;
};

export type Storage = {
  loadProfile(): Promise<Profile | null>;
  saveProfile(profile: Profile): Promise<void>;
  loadSnapshot(address: ServerAddress): Promise<Snapshot | null>;
  saveSnapshot(address: ServerAddress, snapshot: Snapshot): Promise<void>;
};

const profileKey = 'server';
/** Readable only while the phone is unlocked, and never copied to another one by a backup. */
const protection = { keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY };

export const phoneStorage: Storage = {
  async loadProfile() {
    await forgetPreviousInstall();
    return parseProfile(await SecureStore.getItemAsync(profileKey, protection));
  },

  async saveProfile(profile) {
    await SecureStore.setItemAsync(profileKey, JSON.stringify(profile), protection);
  },

  async loadSnapshot(address) {
    const file = snapshotFile();
    return file.exists ? parseSnapshot(await file.text(), address) : null;
  },

  async saveSnapshot(address, snapshot) {
    await snapshotFile().write(serializeSnapshot(address, snapshot));
  },
};

/** In the cache folder, which backups leave out: it lists what is on the server. */
function snapshotFile(): File {
  return new File(Paths.cache, 'last-seen.json');
}

/**
 * iOS keeps the keychain when an app is deleted, the files not. If the file is
 * missing, whoever installs the app again should not find the old password.
 */
async function forgetPreviousInstall(): Promise<void> {
  const installed = new File(Paths.document, 'installed');
  if (installed.exists) return;
  await SecureStore.deleteItemAsync(profileKey, protection);
  await installed.write('');
}

export function parseProfile(text: string | null): Profile | null {
  const raw = parse(text);
  if (!isRecord(raw)) return null;
  const { protocol, host } = readAll({ protocol: 'string', host: 'string' }, raw.address);
  const { kind, ...credentials } = readAll(
    { kind: 'string', username: 'string', password: 'string', key: 'string' },
    raw.credentials,
  );
  if (!host || (protocol !== 'http' && protocol !== 'https')) return null;
  const address: ServerAddress = { protocol, host };
  if (kind === 'apiKey') return { address, credentials: { kind, key: credentials.key } };
  if (kind === 'password') {
    const { username, password } = credentials;
    return { address, credentials: { kind, username, password } };
  }
  return null;
}

/** Changes when the file does: one written by another version of the app is ignored. */
const snapshotVersion = 1;

export function serializeSnapshot(address: ServerAddress, snapshot: Snapshot): string {
  return JSON.stringify({
    version: snapshotVersion,
    address,
    savedAt: snapshot.savedAt,
    totals: snapshot.library.totals,
    torrents: [...snapshot.library.torrents.values()].map((torrent) => {
      const { list: tiles, unavailable } = snapshot.pieces.get(torrent.hash) ?? {};
      return { ...torrent, tiles, unavailable };
    }),
  });
}

export function parseSnapshot(text: string, address: ServerAddress): Snapshot | null {
  const raw = parse(text);
  if (!isRecord(raw) || raw.version !== snapshotVersion || !Array.isArray(raw.torrents))
    return null;
  const { host, protocol } = isRecord(raw.address) ? raw.address : {};
  if (host !== address.host || protocol !== address.protocol) return null;

  const torrents = new Map<string, Torrent>();
  const pieces = new Map<string, PieceMap>();
  for (const item of raw.torrents as unknown[]) {
    if (!isRecord(item) || typeof item.hash !== 'string') continue;
    const { hash, searchingSince, tiles, unavailable } = item;
    torrents.set(hash, {
      ...readAll(torrentShape, item),
      hash,
      searchingSince: typeof searchingSince === 'number' ? searchingSince : null,
    });
    if (typeof tiles === 'string') {
      pieces.set(hash, {
        ...uniformMap('empty'),
        list: tiles,
        detail: null,
        unavailable: typeof unavailable === 'number' ? unavailable : null,
      });
    }
  }
  return {
    savedAt: typeof raw.savedAt === 'number' ? raw.savedAt : 0,
    library: { ...emptyLibrary, torrents, totals: readAll(totalsShape, raw.totals) },
    pieces,
  };
}

function parse(text: string | null): unknown {
  try {
    return text === null ? null : JSON.parse(text);
  } catch {
    return null;
  }
}
