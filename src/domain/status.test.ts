import { torrent } from '@/testing/torrents';

import {
  inOrder,
  isComplete,
  lacksPieces,
  mainActionOf,
  matches,
  statusOf,
  toneOf,
} from './status';

const now = 1_000_000;
const longAgo = 0;

describe('statusOf', () => {
  it.each([
    ['downloading', 'downloading'],
    ['forcedDL', 'downloading'],
    ['metaDL', 'metadata'],
    ['queuedDL', 'queued'],
    ['checkingResumeData', 'checking'],
    ['stalledUP', 'seeding'],
    ['stoppedUP', 'finished'],
    ['stoppedDL', 'stopped'],
    ['missingFiles', 'missingFiles'],
    ['error', 'error'],
    ['a state from the future', 'waiting'],
  ])('reads %s as %s', (state, status) => {
    expect(statusOf(torrent({ state }), now)).toBe(status);
  });

  it('is blocked only when nothing arrives and there is no complete copy around', () => {
    const stalled = { state: 'stalledDL', searchingSince: longAgo };
    expect(statusOf(torrent({ ...stalled, availability: 0.97 }), now)).toBe('blocked');
    expect(statusOf(torrent({ ...stalled, availability: 1 }), now)).toBe('waiting');
    const moving = { ...stalled, state: 'downloading', availability: 0.97 };
    expect(statusOf(torrent({ ...moving, dlspeed: 50_000 }), now)).toBe('downloading');
    expect(statusOf(torrent({ ...moving, dlspeed: 72 }), now)).toBe('blocked');
  });

  it('gives a torrent that just started the time to find someone', () => {
    const justStarted = torrent({
      state: 'stalledDL',
      availability: 0,
      searchingSince: now - 5_000,
    });
    expect(statusOf(justStarted, now)).toBe('waiting');
    expect(statusOf(justStarted, now + 30_000)).toBe('blocked');
  });
});

it('does not judge the pieces of a torrent that is not looking for any', () => {
  expect(
    lacksPieces(torrent({ state: 'stoppedDL', availability: 0.4, searchingSince: null }), now),
  ).toBe(false);
});

it('offers the action that makes sense', () => {
  expect(mainActionOf('downloading')).toBe('stop');
  expect(mainActionOf('seeding')).toBe('stop');
  expect(mainActionOf('stopped')).toBe('start');
  expect(mainActionOf('finished')).toBe('start');
  expect(mainActionOf('missingFiles')).toBe('recheck');
  expect(toneOf('missingFiles')).toBe('error');
});

it('does not call complete a torrent whose size is not known yet', () => {
  expect(isComplete(torrent({ state: 'metaDL', size: 0, amount_left: 0 }))).toBe(false);
  expect(isComplete(torrent({ size: 10, amount_left: 0 }))).toBe(true);
});

describe('filters and order', () => {
  const list = [
    torrent({ hash: 'idle-seed', state: 'stalledUP', upspeed: 0, added_on: 9 }),
    torrent({ hash: 'stopped', state: 'stoppedDL', added_on: 8 }),
    torrent({ hash: 'seed', state: 'uploading', upspeed: 5, added_on: 7 }),
    torrent({ hash: 'broken', state: 'missingFiles', added_on: 1 }),
    torrent({
      hash: 'blocked',
      state: 'stalledDL',
      availability: 0.5,
      searchingSince: 0,
      added_on: 2,
    }),
    torrent({ hash: 'old', state: 'downloading', dlspeed: 900, added_on: 3 }),
    torrent({ hash: 'new', state: 'downloading', dlspeed: 1, added_on: 4 }),
  ];
  const names = (filter: 'all' | 'active' | 'issues') =>
    inOrder(
      list.filter((item) => matches(filter, item, now)),
      now,
    ).map((item) => item.hash);

  it('puts first what is working, then what needs attention, newest first', () => {
    expect(names('all')).toEqual([
      'new',
      'old',
      'blocked',
      'broken',
      'idle-seed',
      'seed',
      'stopped',
    ]);
  });

  it('counts as active only who is moving something, or trying to', () => {
    expect(names('active')).toEqual(['new', 'old', 'seed']);
  });

  it('keeps together what needs attention', () => {
    expect(names('issues')).toEqual(['blocked', 'broken']);
  });
});
