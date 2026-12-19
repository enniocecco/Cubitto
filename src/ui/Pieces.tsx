import { memo } from 'react';
import { Animated, StyleSheet, View, type ViewStyle } from 'react-native';

import { detailTiles, listTiles, readTiles, type Tile, type Tiles } from '@/domain/pieces';
import type { Tone } from '@/domain/status';

import { usePulse } from './motion';
import { useTheme, type Theme } from './theme';

type Props = {
  /** Null until the pieces are known. */
  tiles: Tiles | null;
  tone: Tone;
};

/** The row of blocks in the list. The same numbers are written next to it. */
export const PieceStrip = memo(function PieceStrip({ tiles, tone }: Props) {
  const theme = useTheme();
  return (
    <View
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={styles.strip}
    >
      {tiles === null ? (
        <View style={[styles.unknown, { backgroundColor: theme.wellSoft }]} />
      ) : (
        readTiles(tiles)
          .slice(0, listTiles)
          .map((tile, index) => (
            <Block key={index} tile={tile} tone={tone} index={index} style={styles.stripBlock} />
          ))
      )}
    </View>
  );
});

const columns = 20;

/** The map in the detail: five rows of twenty. */
export const PieceMatrix = memo(function PieceMatrix({ tiles, tone }: Props) {
  const theme = useTheme();
  const blocks: (Tile | null)[] = tiles ? readTiles(tiles) : new Array(detailTiles).fill(null);
  const rows = Array.from({ length: Math.ceil(blocks.length / columns) }, (_, row) =>
    blocks.slice(row * columns, (row + 1) * columns),
  );
  return (
    <View style={[styles.matrix, { backgroundColor: theme.wellSoft, borderColor: theme.border }]}>
      {rows.map((row, rowIndex) => (
        <View key={rowIndex} style={styles.matrixRow}>
          {row.map((tile, column) =>
            tile ? (
              <Block
                key={column}
                tile={tile}
                tone={tone}
                // Out of step also from one row to the next, or they would light up in columns.
                index={column + rowIndex * 2}
                style={styles.matrixBlock}
              />
            ) : (
              <View key={column} style={styles.matrixBlock} />
            ),
          )}
        </View>
      ))}
    </View>
  );
});

type BlockProps = { tile: Tile; tone: Tone; index: number; style: ViewStyle };

/** The lower part is on disk; what surrounds it tells about the rest. See `domain/pieces`. */
export function Block({ tile, tone, index, style }: BlockProps) {
  const theme = useTheme();
  const { base } = theme.tones[tone];
  if (tile.level === 4) return <View style={[style, { backgroundColor: base }]} />;
  const isUnavailable = tile.rest === 'unavailable';
  return (
    <View style={[style, styles.clipped, { backgroundColor: theme.pieceEmpty }]}>
      {tile.rest === 'arriving' && <Arriving color={theme.tones[tone].bright} index={index} />}
      {isUnavailable && <View style={[StyleSheet.absoluteFill, lostStyle(theme, tone, style)]} />}
      {tile.level > 0 && (
        <View style={[styles.onDisk, { height: `${tile.level * 25}%`, backgroundColor: base }]} />
      )}
    </View>
  );
}

/** The outline is drawn inside: as a border of the block, it would make it wider than the others. */
function lostStyle(theme: Theme, tone: Tone, { borderRadius }: ViewStyle): ViewStyle {
  if (tone === 'error') {
    return {
      borderRadius,
      borderWidth: 1,
      borderColor: theme.pieceLostBorder,
      backgroundColor: theme.pieceLost,
    };
  }
  const { base, tint } = theme.tones.stall;
  return { borderRadius, borderWidth: 1.5, borderColor: base, backgroundColor: tint };
}

function Arriving({ color, index }: { color: string; index: number }) {
  const opacity = usePulse(index);
  return <Animated.View style={[StyleSheet.absoluteFill, { backgroundColor: color, opacity }]} />;
}

const styles = StyleSheet.create({
  strip: { flex: 1, flexDirection: 'row', gap: 2, height: 8 },
  stripBlock: { flex: 1, borderRadius: 1.5 },
  unknown: { flex: 1, borderRadius: 1.5 },
  matrix: { gap: 3, padding: 8, borderWidth: 1.5, borderRadius: 7 },
  matrixRow: { flexDirection: 'row', gap: 3 },
  matrixBlock: { flex: 1, aspectRatio: 1, borderRadius: 2 },
  clipped: { overflow: 'hidden' },
  onDisk: { position: 'absolute', left: 0, right: 0, bottom: 0 },
});
