import { createHash } from 'node:crypto';

type Bencoded = number | string | Buffer | Bencoded[] | { [key: string]: Bencoded };

/** The format .torrent files are written in. */
function bencode(value: Bencoded): Buffer {
  if (typeof value === 'number') return Buffer.from(`i${value}e`);
  if (typeof value === 'string') return bencode(Buffer.from(value));
  if (Buffer.isBuffer(value)) return Buffer.concat([Buffer.from(`${value.length}:`), value]);
  if (Array.isArray(value)) {
    return Buffer.concat([Buffer.from('l'), ...value.map(bencode), Buffer.from('e')]);
  }
  const keys = Object.keys(value).sort();
  const parts = keys.flatMap((key) => [bencode(key), bencode(value[key] ?? '')]);
  return Buffer.concat([Buffer.from('d'), ...parts, Buffer.from('e')]);
}

const sha1 = (data: Buffer) => createHash('sha1').update(data).digest();

export const pieceLength = 16 * 1024;

export type TestTorrent = {
  name: string;
  hash: string;
  magnet: string;
  torrent: Blob;
  files: { name: string; content: Buffer }[];
  pieces: number;
};

/** A torrent made here, with invented content: the tests need nothing from the internet. */
export function makeTorrent(name: string, sizes: Record<string, number>): TestTorrent {
  const files = Object.entries(sizes).map(([path, size]) => ({
    name: path,
    content: noise(`${name}/${path}`, size),
  }));
  const content = Buffer.concat(files.map((file) => file.content));
  const hashes: Buffer[] = [];
  for (let at = 0; at < content.length; at += pieceLength) {
    hashes.push(sha1(content.subarray(at, at + pieceLength)));
  }
  const info = bencode({
    files: files.map((file) => ({ length: file.content.length, path: file.name.split('/') })),
    name,
    'piece length': pieceLength,
    pieces: Buffer.concat(hashes),
  });
  const hash = sha1(info).toString('hex');
  const torrent = Buffer.concat([Buffer.from('d4:info'), info, Buffer.from('e')]);
  return {
    name,
    hash,
    magnet: `magnet:?xt=urn:btih:${hash}&dn=${encodeURIComponent(name)}`,
    torrent: new Blob([new Uint8Array(torrent)]),
    files,
    pieces: hashes.length,
  };
}

/** Always the same bytes for the same seed. */
function noise(seed: string, size: number): Buffer {
  const blocks: Buffer[] = [];
  let block = sha1(Buffer.from(seed));
  for (let filled = 0; filled < size; filled += block.length) {
    blocks.push(block);
    block = sha1(block);
  }
  return Buffer.concat(blocks).subarray(0, size);
}
