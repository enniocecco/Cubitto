import { memo, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import type { Torrent } from '@/domain/library';
import type { PieceMap } from '@/domain/pieces';
import { mainActionOf, toneOf, type MainAction, type Status } from '@/domain/status';
import { useStrings } from '@/i18n';
import type { IconName } from '@/ui/Icon';
import { Key } from '@/ui/Key';
import { Card } from '@/ui/layout';
import { PieceStrip } from '@/ui/Pieces';
import { useTheme } from '@/ui/theme';
import { Txt, useLargeText } from '@/ui/Txt';

import { cardText } from './describe';

export const actionIcons: Record<MainAction, IconName> = {
  stop: 'pause',
  start: 'play',
  recheck: 'check',
};

type Props = {
  torrent: Torrent;
  status: Status;
  pieces: PieceMap | undefined;
  isBusy: boolean;
  /** False while what is on screen comes from the last time. */
  isLive: boolean;
  onOpen: (hash: string) => void;
  onAction: (torrent: Torrent, action: MainAction) => void;
};

export const TorrentCard = memo(function TorrentCard({
  torrent,
  status,
  pieces,
  isBusy,
  isLive,
  onOpen,
  onAction,
}: Props) {
  const theme = useTheme();
  const strings = useStrings();
  const lines = useLargeText() ? 2 : 1;
  const [isPressed, setIsPressed] = useState(false);
  const tone = toneOf(status);
  const action = mainActionOf(status);
  const { lead, rest, foot } = cardText(torrent, status, pieces, strings);
  const isBroken = tone === 'error';

  return (
    <Card
      style={[
        styles.card,
        isBroken && { borderColor: theme.errorBorder },
        isPressed && styles.down,
      ]}
    >
      {/* It lies under the whole card: the key above it stays a separate element for screen readers. */}
      <Pressable
        onPress={() => onOpen(torrent.hash)}
        onPressIn={() => setIsPressed(true)}
        onPressOut={() => setIsPressed(false)}
        disabled={!isLive}
        accessibilityRole="button"
        accessibilityLabel={`${torrent.name}. ${lead}, ${rest}. ${foot.join('')}`}
        accessibilityHint={strings.list.openHint}
        style={StyleSheet.absoluteFill}
      />
      <View style={styles.top}>
        <View style={styles.texts} {...hidden}>
          <Txt size={14.5} weight={700} tracking={-15} leading={1.25} numberOfLines={lines}>
            {torrent.name}
          </Txt>
          <Txt size={12.5} color="ink2" leading={1.25} numberOfLines={lines}>
            <Txt size={12.5} weight={700} color={theme.tones[tone].base}>
              {lead}
            </Txt>
            {rest ? ` · ${rest}` : ''}
          </Txt>
        </View>
        <Key
          icon={actionIcons[action]}
          label={strings.actions.of(strings.actions[action], torrent.name)}
          look={isBroken ? 'error' : action === 'start' ? 'download' : 'plain'}
          onPress={() => onAction(torrent, action)}
          disabled={!isLive}
          isBusy={isBusy}
        />
      </View>
      <View style={styles.bottom} {...hidden}>
        <PieceStrip tiles={pieces?.list ?? null} tone={tone} />
        {foot[1] !== '' && (
          <Txt size={11.5} weight={600} color="ink2">
            {foot[0]}
            <Txt size={11.5} weight={700} color={isBroken ? theme.tones.error.base : 'ink'}>
              {foot[1]}
            </Txt>
          </Txt>
        )}
      </View>
    </Card>
  );
});

/** Already said by the label of the card, and not in the way of the touches. */
const hidden = {
  accessibilityElementsHidden: true,
  importantForAccessibility: 'no-hide-descendants',
  pointerEvents: 'none',
} as const;

const styles = StyleSheet.create({
  card: { paddingVertical: 7.5, paddingHorizontal: 11 },
  down: { transform: [{ translateY: 1 }] },
  top: { flexDirection: 'row', alignItems: 'center', gap: 10, pointerEvents: 'box-none' },
  texts: { flex: 1, gap: 3 },
  bottom: { marginTop: 6, flexDirection: 'row', alignItems: 'center', gap: 9 },
});
