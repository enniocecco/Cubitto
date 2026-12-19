import type { MainData, Totals, TorrentFields } from '@/api/types';
import { totalsShape, torrentShape } from '@/api/types';
import { readAll } from '@/api/fields';

export type Torrent = TorrentFields & {
  hash: string;
  /**
   * When the app saw the torrent begin to look for pieces, in milliseconds.
   * In the first moments there are no peers yet and nobody seems to have
   * anything: it is too early to say that pieces are unavailable.
   */
  searchingSince: number | null;
};

/** What the server said so far, kept up to date with the changes it sends. */
export type Library = {
  rid: number;
  torrents: ReadonlyMap<string, Torrent>;
  categories: Readonly<Record<string, string>>;
  totals: Totals;
};

export const emptyLibrary: Library = {
  rid: 0,
  torrents: new Map(),
  categories: {},
  totals: readAll(totalsShape, null),
};

const searching = new Set(['downloading', 'forcedDL', 'stalledDL']);

/** Torrents that did not change stay the same object, so their cards are not drawn again. */
export function applyUpdate(previous: Library, update: MainData, now: number): Library {
  const torrents = new Map(update.full ? [] : previous.torrents);
  for (const [hash, changes] of Object.entries(update.torrents)) {
    const before = previous.torrents.get(hash);
    const base = before && !update.full ? before : readAll(torrentShape, null);
    const after = { ...base, ...changes };
    torrents.set(hash, { ...after, hash, searchingSince: searchStart(before, after.state, now) });
  }
  for (const hash of update.removedTorrents) torrents.delete(hash);

  const categories = { ...(update.full ? {} : previous.categories), ...update.categories };
  for (const name of update.removedCategories) delete categories[name];

  return {
    rid: update.rid,
    torrents,
    categories,
    totals: { ...previous.totals, ...update.totals },
  };
}

function searchStart(before: Torrent | undefined, state: string, now: number): number | null {
  if (!searching.has(state)) return null;
  // Already searching when the app arrived: it has been doing it for a while.
  if (!before) return 0;
  return before.searchingSince ?? now;
}
