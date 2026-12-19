import type { Torrent } from './library';

/** What a torrent is doing, in the terms the app talks about. */
export type Status =
  | 'downloading'
  /** Connected, or looking for someone, but nothing is arriving right now. */
  | 'waiting'
  | 'metadata'
  | 'queued'
  | 'checking'
  | 'moving'
  /** It cannot finish: some pieces are not owned by anyone who is connected. */
  | 'blocked'
  | 'seeding'
  | 'finished'
  | 'stopped'
  | 'missingFiles'
  | 'error';

/** The colour family. It never comes alone: the status is always written too. */
export type Tone = 'download' | 'seed' | 'stall' | 'error' | 'pause';

export type MainAction = 'stop' | 'start' | 'recheck';

export type Filter = 'all' | 'active' | 'issues';

/** How long a torrent looks for peers before its missing pieces are called unavailable. */
const patience = 30_000;

/**
 * A download that ran out of pieces keeps the name "downloading" for a minute
 * or so, while its measured speed fades to nothing.
 */
const negligibleSpeed = 1_000;

const byState: Readonly<Record<string, Status>> = {
  downloading: 'downloading',
  forcedDL: 'downloading',
  stalledDL: 'waiting',
  metaDL: 'metadata',
  forcedMetaDL: 'metadata',
  queuedDL: 'queued',
  uploading: 'seeding',
  forcedUP: 'seeding',
  stalledUP: 'seeding',
  queuedUP: 'seeding',
  checkingDL: 'checking',
  checkingUP: 'checking',
  checkingResumeData: 'checking',
  moving: 'moving',
  stoppedDL: 'stopped',
  stoppedUP: 'finished',
  missingFiles: 'missingFiles',
  error: 'error',
};

const tones: Readonly<Record<Status, Tone>> = {
  downloading: 'download',
  waiting: 'download',
  metadata: 'download',
  queued: 'pause',
  checking: 'download',
  moving: 'download',
  blocked: 'stall',
  seeding: 'seed',
  finished: 'seed',
  stopped: 'pause',
  missingFiles: 'error',
  error: 'error',
};

export function statusOf(torrent: Torrent, now: number): Status {
  const status = byState[torrent.state] ?? 'waiting';
  const isIdle =
    status === 'waiting' || (status === 'downloading' && torrent.dlspeed < negligibleSpeed);
  return isIdle && lacksPieces(torrent, now) ? 'blocked' : status;
}

/**
 * Whether some pieces are owned by nobody, the app's server included.
 * `availability` counts complete copies: below 1 there is not even one.
 */
export function lacksPieces(torrent: Torrent, now: number): boolean {
  return (
    torrent.searchingSince !== null &&
    now - torrent.searchingSince >= patience &&
    torrent.availability >= 0 &&
    torrent.availability < 1
  );
}

export function toneOf(status: Status): Tone {
  return tones[status];
}

export function mainActionOf(status: Status): MainAction {
  if (status === 'stopped' || status === 'finished') return 'start';
  if (status === 'missingFiles' || status === 'error') return 'recheck';
  return 'stop';
}

/** Everything the torrent has to download is on disk. */
export function isComplete(torrent: Torrent): boolean {
  return torrent.size > 0 && torrent.amount_left === 0;
}

export function matches(filter: Filter, torrent: Torrent, now: number): boolean {
  if (filter === 'all') return true;
  const status = statusOf(torrent, now);
  if (filter === 'issues') {
    return status === 'blocked' || status === 'missingFiles' || status === 'error';
  }
  if (status === 'seeding') return torrent.upspeed > 0;
  return ['downloading', 'waiting', 'metadata', 'checking', 'moving'].includes(status);
}

const rank: Readonly<Record<Status, number>> = {
  downloading: 0,
  waiting: 0,
  metadata: 0,
  checking: 0,
  moving: 0,
  blocked: 1,
  missingFiles: 1,
  error: 1,
  queued: 2,
  seeding: 3,
  finished: 4,
  stopped: 4,
};

/** What is working first, then what needs attention. Speeds do not count, or the cards would jump. */
export function inOrder(torrents: Iterable<Torrent>, now: number): Torrent[] {
  return [...torrents]
    .map((torrent) => ({ torrent, rank: rank[statusOf(torrent, now)] }))
    .sort(
      (a, b) =>
        a.rank - b.rank ||
        b.torrent.added_on - a.torrent.added_on ||
        (a.torrent.hash < b.torrent.hash ? -1 : 1),
    )
    .map((entry) => entry.torrent);
}
