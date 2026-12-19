/**
 * Turns the real pieces of a torrent into the blocks on screen: 32 in the list,
 * 100 in the detail, whatever the number of pieces.
 *
 * A block has two parts. The bottom one is what is on disk, in quarters. The
 * rest says what happens to what is missing: nothing yet, some of it is
 * arriving, or some of it nobody has. Three rules keep it honest:
 *
 * - a block is full only when every one of its pieces is on disk: 251 out of
 *   252 is three quarters;
 * - a single piece nobody has marks its block, even among hundreds;
 * - with fewer pieces than blocks, a piece covers several blocks, so it never
 *   looks as if there were more pieces than there are.
 */
export type Rest = 'empty' | 'arriving' | 'unavailable';
export type Tile = { level: 0 | 1 | 2 | 3 | 4; rest: Rest };

/** One character per block, so that two maps can be compared with `===`. */
export type Tiles = string;

export type PieceMap = {
  list: Tiles;
  /** Null when only the list is known, as in what is saved on the phone. */
  detail: Tiles | null;
  total: number;
  have: number;
  arriving: number;
  /** Pieces that no connected peer has. Null when the server cannot tell. */
  unavailable: number | null;
};

export const listTiles = 32;
export const detailTiles = 100;

const missing = 0;
const arriving = 1;
const onDisk = 2;

const rests: readonly Rest[] = ['empty', 'arriving', 'unavailable'];
const alphabet = 'abcdefghijklm';
const full: Tile = { level: 4, rest: 'empty' };
const decoded: ReadonlyMap<string, Tile> = new Map(
  [...alphabet].map((letter, code) => [letter, code === 12 ? full : toTile(code)]),
);

function toTile(code: number): Tile {
  return { level: (code % 4) as Tile['level'], rest: rests[Math.floor(code / 4)] ?? 'empty' };
}

export function readTiles(tiles: Tiles): Tile[] {
  return [...tiles].map((letter) => decoded.get(letter) ?? { level: 0, rest: 'empty' });
}

export function uniformTiles(count: number, kind: 'full' | Rest): Tiles {
  const code = kind === 'full' ? 12 : rests.indexOf(kind) * 4;
  return alphabet.charAt(code).repeat(count);
}

export function uniformMap(kind: 'full' | Rest): PieceMap {
  return {
    list: uniformTiles(listTiles, kind),
    detail: uniformTiles(detailTiles, kind),
    total: 0,
    have: 0,
    arriving: 0,
    unavailable: null,
  };
}

/**
 * @param states what `torrents/pieceStates` answers
 * @param availability what `torrents/pieceAvailability` answers, or null if it was not asked
 * @param isWanted false for the pieces of the files left out: that nobody has them is no problem
 */
export function mapPieces(
  states: readonly number[],
  availability: readonly number[] | null,
  isWanted: (piece: number) => boolean = () => true,
): PieceMap {
  // With a length that does not match, the two answers are from different moments.
  const known = availability?.length === states.length ? availability : null;
  const isUnavailable = (piece: number) =>
    known !== null && states[piece] !== onDisk && known[piece] === 0 && isWanted(piece);

  let have = 0;
  let coming = 0;
  let unavailable = 0;
  states.forEach((state, piece) => {
    if (state === onDisk) have++;
    else if (isUnavailable(piece)) unavailable++;
    else if (state === arriving) coming++;
  });

  const group = (count: number): Tiles => {
    if (states.length === 0) return uniformTiles(count, 'empty');
    let tiles = '';
    for (let tile = 0; tile < count; tile++) {
      const from = Math.floor((tile * states.length) / count);
      const to = Math.max(from + 1, Math.floor(((tile + 1) * states.length) / count));
      let present = 0;
      let rest = 0;
      for (let piece = from; piece < to; piece++) {
        const state = states[piece] ?? missing;
        if (state === onDisk) present++;
        else if (isUnavailable(piece)) rest = 2;
        else if (state === arriving) rest = Math.max(rest, 1);
      }
      tiles += alphabet.charAt(
        present === to - from ? 12 : rest * 4 + quarters(present, to - from),
      );
    }
    return tiles;
  };

  return {
    list: group(listTiles),
    detail: group(detailTiles),
    total: states.length,
    have,
    arriving: coming,
    unavailable: known ? unavailable : null,
  };
}

/** From 0 to 3: the little there is always shows, and what is missing too. */
function quarters(present: number, total: number): number {
  if (present === 0) return 0;
  return Math.min(3, Math.max(1, Math.floor((4 * present) / total)));
}
