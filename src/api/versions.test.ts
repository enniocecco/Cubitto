import { featuresOf, isAtLeast, isSupported, parseApiVersion } from './versions';

it('reads the version the server gives', () => {
  expect(parseApiVersion('2.11.2\n')).toEqual([2, 11, 2]);
  expect(parseApiVersion('2.16')).toEqual([2, 16, 0]);
  expect(parseApiVersion('<html>')).toBeNull();
});

it('compares numbers, not text', () => {
  expect(isAtLeast([2, 9, 3], [2, 11, 0])).toBe(false);
  expect(isAtLeast([3, 0, 0], [2, 11, 0])).toBe(true);
  expect(isAtLeast([2, 15, 1], [2, 15, 1])).toBe(true);
});

it('accepts qBittorrent 5 and nothing older', () => {
  expect(isSupported([2, 11, 2])).toBe(true);
  expect(isSupported([2, 9, 3])).toBe(false);
});

it.each([
  ['5.0', [2, 11, 2], false],
  ['5.1', [2, 11, 4], false],
  ['5.2', [2, 15, 1], true],
  ['5.3', [2, 16, 2], true],
] as const)('knows what qBittorrent %s can do', (_, version, isRecent) => {
  expect(featuresOf(version)).toEqual({
    preview: isRecent,
    filePriorities: isRecent,
    apiKey: isRecent,
    pieceAvailability: isRecent,
  });
});
