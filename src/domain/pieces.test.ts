import { detailTiles, listTiles, mapPieces, readTiles, uniformMap, type Tile } from './pieces';

const states = (text: string) => [...text].map(Number);

/** "4" full, "0" to "3" quarters; then what happens to the rest of the block. */
const show = (tiles: string | null) =>
  readTiles(tiles ?? '').map(
    ({ level, rest }: Tile) => level + { empty: '', arriving: '+', unavailable: '!' }[rest],
  );

describe('mapPieces', () => {
  it('always gives 32 blocks for the list and 100 for the detail', () => {
    for (const total of [0, 1, 31, 32, 33, 99, 100, 101, 2512, 25_236]) {
      const map = mapPieces(new Array(total).fill(2), null);
      expect(map.list).toHaveLength(listTiles);
      expect(map.detail).toHaveLength(detailTiles);
    }
  });

  it('keeps a block open when one piece in hundreds is missing, wherever it is', () => {
    for (const hole of [0, 1, 5000, 12_618, 25_235]) {
      const pieces = new Array<number>(25_236).fill(2);
      pieces[hole] = 0;
      const { list, detail, have } = mapPieces(pieces, null);
      expect(have).toBe(25_235);
      expect(show(list).filter((tile) => tile !== '4')).toEqual(['3']);
      expect(show(detail).filter((tile) => tile !== '4')).toEqual(['3']);
    }
  });

  it('shows the first piece that arrives among hundreds', () => {
    const pieces = new Array<number>(25_236).fill(0);
    pieces[12_000] = 2;
    expect(show(mapPieces(pieces, null).detail).filter((tile) => tile !== '0')).toEqual(['1']);
  });

  it('repeats a piece when there are fewer pieces than blocks', () => {
    const { list } = mapPieces(states('2010'), null);
    expect(show(list)).toEqual([
      ...new Array(8).fill('4'),
      ...new Array(8).fill('0'),
      ...new Array(8).fill('0+'),
      ...new Array(8).fill('0'),
    ]);
  });

  it('covers every piece exactly once when there are more pieces than blocks', () => {
    // One missing piece at a time must open exactly one block.
    for (let hole = 0; hole < 333; hole++) {
      const pieces = new Array<number>(333).fill(2);
      pieces[hole] = 0;
      expect(show(mapPieces(pieces, null).detail).filter((tile) => tile !== '4')).toHaveLength(1);
    }
  });

  it('marks a block for a single piece nobody has, over those arriving', () => {
    const pieces = new Array<number>(3200).fill(1);
    const availability = new Array<number>(3200).fill(3);
    availability[150] = 0;
    const map = mapPieces(pieces, availability);
    expect(show(map.list).slice(0, 3)).toEqual(['0+', '0!', '0+']);
    expect(map).toMatchObject({ unavailable: 1, arriving: 3199, have: 0, total: 3200 });
  });

  it('never calls unavailable a piece that is on disk', () => {
    const map = mapPieces(states('2200'), [0, 0, 0, 1]);
    expect(map.unavailable).toBe(1);
    expect(show(map.list)[0]).toBe('4');
  });

  it('does not worry about the pieces of the files left out', () => {
    const map = mapPieces(states('2000'), [1, 0, 0, 0], (piece) => piece !== 3);
    expect(map.unavailable).toBe(2);
  });

  it('says it does not know, when the server cannot tell who has the pieces', () => {
    expect(mapPieces(states('20'), null).unavailable).toBeNull();
  });

  it('ignores an availability that belongs to another moment', () => {
    expect(mapPieces(states('200'), [0]).unavailable).toBeNull();
  });

  it('shows nothing as present before the pieces are known', () => {
    expect(new Set(show(mapPieces([], null).list))).toEqual(new Set(['0']));
  });
});

it('draws whole maps of one kind', () => {
  expect(new Set(show(uniformMap('full').detail))).toEqual(new Set(['4']));
  expect(new Set(show(uniformMap('unavailable').list))).toEqual(new Set(['0!']));
});
