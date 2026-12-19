import { emptyLibrary } from '@/domain/library';
import { uniformMap } from '@/domain/pieces';
import { torrent } from '@/testing/torrents';

import { parseProfile, parseSnapshot, serializeSnapshot, type Profile } from './storage';

const address = { protocol: 'http', host: 'nas.local:8080' } as const;

describe('the saved server', () => {
  it.each<Profile>([
    { address, credentials: { kind: 'password', username: 'admin', password: 'p "w' } },
    { address, credentials: { kind: 'apiKey', key: 'qbt_1' } },
  ])('comes back as it was', (profile) => {
    expect(parseProfile(JSON.stringify(profile))).toEqual(profile);
  });

  it.each([
    null,
    '',
    '{',
    '[]',
    '{"address":{"protocol":"ftp","host":"x"}}',
    JSON.stringify({ address }),
  ])('is not there when what was saved is %s', (text) => {
    expect(parseProfile(text)).toBeNull();
  });
});

describe('the last state seen', () => {
  const saved = {
    savedAt: 42,
    library: {
      ...emptyLibrary,
      torrents: new Map([
        ['a1', torrent()],
        ['b2', torrent({ hash: 'b2' })],
      ]),
    },
    pieces: new Map([['a1', { ...uniformMap('full'), unavailable: 3 }]]),
  };

  it('comes back with the torrents and the blocks of the list', () => {
    const snapshot = parseSnapshot(serializeSnapshot(address, saved), address);
    expect(snapshot?.savedAt).toBe(42);
    expect(snapshot?.library.torrents).toEqual(saved.library.torrents);
    expect([...(snapshot?.pieces.keys() ?? [])]).toEqual(['a1']);
    expect(snapshot?.pieces.get('a1')).toMatchObject({
      list: uniformMap('full').list,
      detail: null,
      unavailable: 3,
    });
  });

  it('contains nothing that opens the server', () => {
    expect(serializeSnapshot(address, saved)).not.toMatch(/password|admin|qbt_|cookie/i);
  });

  it('is not used for another server, nor when it is damaged', () => {
    const text = serializeSnapshot(address, saved);
    expect(parseSnapshot(text, { ...address, host: 'other:8080' })).toBeNull();
    expect(parseSnapshot(text.slice(0, -5), address)).toBeNull();
    expect(parseSnapshot('{"version":0,"torrents":[]}', address)).toBeNull();
  });
});
