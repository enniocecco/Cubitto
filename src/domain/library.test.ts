import type { MainData } from '@/api/types';

import { applyUpdate, emptyLibrary } from './library';

const update = (changes: Partial<MainData>): MainData => ({
  rid: 1,
  full: false,
  torrents: {},
  removedTorrents: [],
  categories: {},
  removedCategories: [],
  totals: {},
  ...changes,
});

const first = applyUpdate(
  emptyLibrary,
  update({
    full: true,
    torrents: {
      a: { name: 'A', state: 'downloading', dlspeed: 10 },
      b: { name: 'B', state: 'stoppedDL' },
    },
    categories: { Film: '/films', ISO: '' },
    totals: { dl_info_speed: 10, free_space_on_disk: 500 },
  }),
  100,
);

it('applies only what changed and leaves the rest alone', () => {
  const next = applyUpdate(
    first,
    update({ rid: 2, torrents: { a: { dlspeed: 20 } }, totals: { dl_info_speed: 20 } }),
    200,
  );
  expect(next.rid).toBe(2);
  expect(next.torrents.get('a')).toMatchObject({ name: 'A', dlspeed: 20 });
  expect(next.torrents.get('b')).toBe(first.torrents.get('b'));
  expect(next.totals).toMatchObject({ dl_info_speed: 20, free_space_on_disk: 500 });
});

it('removes torrents and categories', () => {
  const next = applyUpdate(
    first,
    update({ removedTorrents: ['a'], removedCategories: ['ISO'] }),
    200,
  );
  expect([...next.torrents.keys()]).toEqual(['b']);
  expect(next.categories).toEqual({ Film: '/films' });
});

it('starts over when the server sends everything again, for instance after a restart', () => {
  const next = applyUpdate(first, update({ full: true, torrents: { c: { name: 'C' } } }), 200);
  expect([...next.torrents.keys()]).toEqual(['c']);
  expect(next.categories).toEqual({});
});

it('remembers when a torrent began to look for pieces', () => {
  const since = (library: typeof first, hash: string) => library.torrents.get(hash)?.searchingSince;
  expect(since(first, 'a')).toBe(0);
  expect(since(first, 'b')).toBeNull();
  const started = applyUpdate(first, update({ torrents: { b: { state: 'stalledDL' } } }), 200);
  expect(since(started, 'b')).toBe(200);
  const going = applyUpdate(started, update({ torrents: { b: { state: 'downloading' } } }), 300);
  expect(since(going, 'b')).toBe(200);
  const stopped = applyUpdate(going, update({ torrents: { b: { state: 'stoppedDL' } } }), 400);
  expect(since(stopped, 'b')).toBeNull();
});
