import { parseAddress, portOf, shortName, toUrl } from './address';
import { destinationFolder, isInside } from './destination';
import { arrangeFiles } from './files';
import { isMagnet, magnetName } from './magnet';

describe('parseAddress', () => {
  it.each([
    ['nas.local:8080', 'http://nas.local:8080'],
    ['  192.168.1.20:8080/ ', 'http://192.168.1.20:8080'],
    ['https://Home.Example/qbt/', 'https://home.example/qbt'],
    ['http://nas.local:8080/#/torrents', 'http://nas.local:8080'],
    ['[fd00::20]:8080', 'http://[fd00::20]:8080'],
    // From outside the home: a VPN, by number or by name, and a proxy with HTTPS.
    ['100.64.0.10:8080', 'http://100.64.0.10:8080'],
    ['nas.example.ts.net:8080', 'http://nas.example.ts.net:8080'],
    ['https://example.com/qbittorrent/', 'https://example.com/qbittorrent'],
  ])('reads %s', (typed, url) => {
    const address = parseAddress(typed, 'http');
    expect(address && toUrl(address)).toBe(url);
  });

  it.each(['', 'nas local', 'nas:99999', 'nas:', 'user:secret@nas:8080', 'ftp://nas', 'fd00::20'])(
    'refuses "%s"',
    (typed) => {
      expect(parseAddress(typed, 'http')).toBeNull();
    },
  );

  it('uses the selected protocol, unless another one was written', () => {
    expect(parseAddress('nas.local', 'https')?.protocol).toBe('https');
    expect(parseAddress('http://nas.local', 'https')?.protocol).toBe('http');
  });

  it('knows the port and the short name', () => {
    expect(portOf({ protocol: 'http', host: 'nas.local:8080/qbt' })).toBe('8080');
    expect(portOf({ protocol: 'http', host: '[fd00::20]' })).toBeNull();
    expect(shortName({ protocol: 'http', host: 'nas.local:8080/qbt' })).toBe('nas.local');
    expect(shortName({ protocol: 'http', host: '[fd00::20]:8080' })).toBe('[fd00::20]');
  });
});

describe('magnet links', () => {
  const hash = '08ada5a7a6183aae1e09d831df6748d566095a10';

  it('recognises them', () => {
    expect(isMagnet(`magnet:?xt=urn:btih:${hash}&dn=Sintel`)).toBe(true);
    expect(isMagnet(`magnet:?dn=Sintel&xt=urn:btih:${hash}`)).toBe(true);
    expect(isMagnet(`magnet:?xt=urn:btmh:1220${hash}${hash.slice(0, 24)}`)).toBe(true);
    expect(isMagnet('magnet:?dn=Sintel')).toBe(false);
    expect(isMagnet(`magnet:?xt=urn:btih:${hash.slice(1)}`)).toBe(false);
    expect(isMagnet('https://example.com/sintel.torrent')).toBe(false);
  });

  it('reads the name, if there is one', () => {
    expect(magnetName(`magnet:?xt=urn:btih:${hash}&dn=Tears+of%20Steel&tr=x`)).toBe(
      'Tears of Steel',
    );
    expect(magnetName(`magnet:?xt=urn:btih:${hash}`)).toBeNull();
    expect(magnetName('magnet:?dn=%E0%A4%A')).toBeNull();
  });
});

describe('arrangeFiles', () => {
  const files = (...names: string[]) => names.map((name) => ({ name }));

  it('drops the common folder and puts the subtitles together, at the end', () => {
    const entries = arrangeFiles(
      files('Sintel/Sintel.de.srt', 'Sintel/Sintel.en.srt', 'Sintel/Sintel.mp4'),
    );
    expect(entries).toMatchObject([
      { kind: 'file', name: 'Sintel.mp4' },
      { kind: 'subtitles', files: [{ name: 'Sintel.de.srt' }, { name: 'Sintel.en.srt' }] },
    ]);
  });

  it('keeps folders closed, with what they contain', () => {
    expect(arrangeFiles(files('Set/a/1.flac', 'Set/a/b/2.flac', 'Set/cover.jpg'))).toMatchObject([
      { kind: 'folder', name: 'a', files: [{ name: '1.flac' }, { name: 'b/2.flac' }] },
      { kind: 'file', name: 'cover.jpg' },
    ]);
  });

  it('leaves alone a single file and a single subtitle', () => {
    expect(arrangeFiles(files('debian.iso'))).toMatchObject([{ kind: 'file', name: 'debian.iso' }]);
    expect(arrangeFiles(files('F/f.srt', 'F/f.mp4'))).toMatchObject([
      { kind: 'file', name: 'f.mp4' },
      { kind: 'file', name: 'f.srt' },
    ]);
    expect(arrangeFiles([])).toEqual([]);
  });
});

describe('destinationFolder', () => {
  const categories = { Film: '', ISO: 'images', Away: '/mnt/other' };
  const settings = { defaultPath: '/downloads', categoryFolders: true };

  it('follows the rules of qBittorrent', () => {
    expect(destinationFolder(settings, categories, '')).toBe('/downloads');
    expect(destinationFolder(settings, categories, 'Film')).toBe('/downloads/Film');
    expect(destinationFolder(settings, categories, 'ISO')).toBe('/downloads/images');
    expect(destinationFolder(settings, categories, 'Away')).toBe('/mnt/other');
    expect(destinationFolder({ ...settings, categoryFolders: false }, categories, 'Away')).toBe(
      '/downloads',
    );
    expect(destinationFolder({ ...settings, defaultPath: 'D:\\Torrent' }, categories, 'ISO')).toBe(
      'D:\\Torrent\\images',
    );
  });

  it('knows whether the free space is about that folder', () => {
    expect(isInside('/downloads/Film', '/downloads')).toBe(true);
    expect(isInside('/downloads', '/downloads/')).toBe(true);
    expect(isInside('/downloads-old', '/downloads')).toBe(false);
    expect(isInside('/mnt/other', '/downloads')).toBe(false);
  });
});
