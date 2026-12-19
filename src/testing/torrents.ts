import type { Torrent } from '@/domain/library';

/** A torrent halfway through, to be changed where a test needs it. */
export function torrent(changes: Partial<Torrent> = {}): Torrent {
  return {
    hash: 'a1',
    name: 'debian-13.8.0-amd64-netinst.iso',
    state: 'downloading',
    progress: 0.5,
    size: 1_000_000,
    total_size: 1_000_000,
    completed: 500_000,
    amount_left: 500_000,
    dlspeed: 100_000,
    upspeed: 0,
    eta: 5,
    ratio: 0,
    availability: 12.5,
    num_seeds: 10,
    num_leechs: 2,
    added_on: 1_700_000_000,
    searchingSince: 0,
    ...changes,
  };
}
