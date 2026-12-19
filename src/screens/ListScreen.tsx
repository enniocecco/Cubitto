import { useCallback, useMemo, useRef, useState, type ComponentProps } from 'react';
import { FlatList, Pressable, StyleSheet, View, type ListViewToken } from 'react-native';

import { shortName } from '@/domain/address';
import { amount } from '@/domain/format';
import type { Torrent } from '@/domain/library';
import { inOrder, matches, statusOf, type Filter } from '@/domain/status';
import { useStrings } from '@/i18n';
import { useSession, useSessionState } from '@/session/react';
import { Key } from '@/ui/Key';
import { Dock, Dot, TopBar } from '@/ui/layout';
import { Mark } from '@/ui/Mark';
import { PulseProvider } from '@/ui/motion';
import { Segments } from '@/ui/Segments';
import { useTheme } from '@/ui/theme';
import { Txt, useLargeText } from '@/ui/Txt';

import { useAttempt, useBusy, useTorrentAction } from './actions';
import { TorrentCard } from './TorrentCard';

type Props = {
  onOpen: (hash: string) => void;
  onAdd: () => void;
  onServer: () => void;
};

export function ListScreen({ onOpen, onAdd, onServer }: Props) {
  const strings = useStrings();
  const session = useSession();
  const library = useSessionState((state) => state.library);
  const now = useSessionState((state) => state.updatedAt) ?? 0;
  const isLive = useSessionState((state) => state.phase === 'online');
  const runAction = useTorrentAction();
  const [filter, setFilter] = useState<Filter>('all');
  const isLarge = useLargeText();
  const list = useRef<FlatList<Torrent>>(null);

  const all = useMemo(() => inOrder(library.torrents.values(), now), [library, now]);
  const of = useCallback(
    (wanted: Filter) => all.filter((torrent) => matches(wanted, torrent, now)),
    [all, now],
  );
  const shown = useMemo(() => of(filter), [of, filter]);

  const changeFilter = (next: Filter) => {
    setFilter(next);
    list.current?.scrollToOffset({ offset: 0, animated: false });
  };

  // React Native wants this function to stay the same for the life of the list.
  const [onVisibleChange] = useState(
    () =>
      ({ viewableItems }: { viewableItems: ListViewToken[] }) =>
        session.setVisible(viewableItems.map(({ key }) => key)),
  );

  const counts = { all: all.length, active: of('active').length, issues: of('issues').length };
  return (
    <View style={styles.fill}>
      <ListHeader onServer={onServer} />
      <PulseProvider>
        <FlatList
          ref={list}
          data={shown}
          keyExtractor={(torrent) => torrent.hash}
          renderItem={({ item }) => (
            <ConnectedCard
              torrent={item}
              now={now}
              isLive={isLive}
              onOpen={onOpen}
              onAction={runAction}
            />
          )}
          onViewableItemsChanged={onVisibleChange}
          viewabilityConfig={viewability}
          initialNumToRender={8}
          windowSize={7}
          contentContainerStyle={styles.list}
          ListEmptyComponent={isLive ? <Empty {...strings.list.empty[filter]} /> : <Loading />}
        />
      </PulseProvider>
      <Dock style={!isLarge && styles.dock}>
        <Segments<Filter>
          label={strings.list.filterLabel}
          value={filter}
          onChange={changeFilter}
          segments={[
            { value: 'all', title: strings.list.all, count: counts.all },
            { value: 'active', title: strings.list.active, count: counts.active },
            {
              value: 'issues',
              title: strings.list.issues,
              count: counts.issues,
              hasDot: counts.issues > 0,
            },
          ]}
          style={!isLarge && styles.segments}
        />
        <Key
          title={strings.list.add}
          icon="plus"
          look="primary"
          onPress={onAdd}
          disabled={!isLive}
        />
      </Dock>
    </View>
  );
}

const viewability = { itemVisiblePercentThreshold: 10, minimumViewTime: 150 };

type CardProps = Omit<ComponentProps<typeof TorrentCard>, 'status' | 'pieces' | 'isBusy'> & {
  now: number;
};

/** Each card follows its own pieces, so that the others are not drawn again for them. */
function ConnectedCard({ torrent, now, ...rest }: CardProps) {
  const pieces = useSessionState((state) => state.pieces.get(torrent.hash));
  const isBusy = useSessionState((state) => state.busy.has(torrent.hash));
  const status = statusOf(torrent, now);
  return (
    <TorrentCard torrent={torrent} status={status} pieces={pieces} isBusy={isBusy} {...rest} />
  );
}

function ListHeader({ onServer }: { onServer: () => void }) {
  const theme = useTheme();
  const strings = useStrings();
  const address = useSessionState((state) => state.address);
  const isLive = useSessionState((state) => state.phase === 'online');
  const totals = useSessionState((state) => state.library.totals);
  const isLarge = useLargeText();
  const host = address?.host ?? '';

  const { numbers, list } = strings;
  const disk = amount(totals.free_space_on_disk, numbers);
  return (
    <TopBar>
      <View style={styles.headerRow}>
        <Pressable
          onPress={onServer}
          accessibilityRole="button"
          accessibilityLabel={list.server(host, isLive ? list.connected : list.connecting)}
          accessibilityHint={list.serverHint}
          style={styles.brand}
        >
          <Mark size="small" isAssembling={!isLive} />
          {!isLarge && (
            <Txt size={16} weight={700} tracking={-20}>
              Cubitto
            </Txt>
          )}
          <View style={[styles.server, { borderColor: theme.border }]}>
            <Dot color={isLive ? theme.tones.seed.base : theme.tones.pause.base} />
            <Txt size={12} weight="mono" color="ink2" numberOfLines={1} style={styles.shrink}>
              {isLive ? (host.length > 22 && address ? shortName(address) : host) : list.connecting}
            </Txt>
          </View>
        </Pressable>
        <LimitsKey isOn={totals.use_alt_speed_limits} isLive={isLive} />
      </View>
      <View style={[styles.tray, { backgroundColor: theme.wellSoft, borderColor: theme.border }]}>
        <Gauge
          name={list.incoming}
          arrow="↓"
          color={theme.tones.download.base}
          {...perSecond(amount(totals.dl_info_speed, numbers))}
        />
        <Gauge
          name={list.outgoing}
          arrow="↑"
          color={theme.tones.seed.base}
          hasEdge
          {...perSecond(amount(totals.up_info_speed, numbers))}
        />
        <Gauge name={list.disk} hasEdge value={disk.value} unit={`${disk.unit} ${list.free}`} />
      </View>
    </TopBar>
  );
}

const perSecond = ({ value, unit }: { value: string; unit: string }) => ({
  value,
  unit: `${unit}/s`,
});

type GaugeProps = {
  name: string;
  value: string;
  unit: string;
  arrow?: string;
  color?: string;
  hasEdge?: boolean;
};

function Gauge({ name, value, unit, arrow, color = 'ink', hasEdge = false }: GaugeProps) {
  const theme = useTheme();
  return (
    <View
      accessible
      accessibilityLabel={`${name}: ${value} ${unit}`}
      style={[styles.gauge, hasEdge && { borderLeftWidth: 1.5, borderColor: theme.border }]}
    >
      <Txt size={11} weight={600} color="ink3">
        {name}
      </Txt>
      <View style={styles.value}>
        <Txt size={14.5} weight={700} tracking={-15} color={color}>
          {arrow ? `${arrow} ${value}` : value}
        </Txt>
        <Txt size={11.5} weight={600} color="ink2">
          {unit}
        </Txt>
      </View>
    </View>
  );
}

function LimitsKey({ isOn, isLive }: { isOn: boolean; isLive: boolean }) {
  const strings = useStrings();
  const session = useSession();
  const attempt = useAttempt();
  const { isBusy, whileBusy } = useBusy();
  return (
    <Key
      title={isOn ? strings.list.reduced : strings.list.max}
      icon="gauge"
      label={strings.list.limitsLabel}
      look={isOn ? 'stall' : 'plain'}
      role="switch"
      isOn={isOn}
      isBusy={isBusy}
      disabled={!isLive}
      onPress={() =>
        whileBusy(() =>
          attempt(
            () => session.setAlternativeLimits(!isOn),
            isOn ? strings.list.limitsOff : strings.list.limitsOn,
          ),
        )
      }
    />
  );
}

function Empty({ title, text }: { title: string; text: string }) {
  return (
    <View style={styles.empty}>
      <Txt size={16} weight={700}>
        {title}
      </Txt>
      <Txt size={13.5} color="ink2" style={styles.center}>
        {text}
      </Txt>
    </View>
  );
}

function Loading() {
  return (
    <View style={styles.empty}>
      <Mark size="large" isAssembling />
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  shrink: { flexShrink: 1 },
  center: { textAlign: 'center' },
  headerRow: { flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 46 },
  brand: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 9, minHeight: 44 },
  server: {
    flexShrink: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingLeft: 8,
    borderLeftWidth: 1.5,
  },
  tray: {
    marginTop: 8,
    flexDirection: 'row',
    flexWrap: 'wrap',
    borderWidth: 1.5,
    borderRadius: 9,
    overflow: 'hidden',
  },
  gauge: { flexGrow: 1, flexBasis: 100, gap: 2, paddingHorizontal: 10, paddingVertical: 8 },
  value: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'baseline', columnGap: 4 },
  list: { flexGrow: 1, paddingHorizontal: 14, paddingTop: 8, paddingBottom: 10, gap: 6.5 },
  empty: { flexGrow: 1, alignItems: 'center', justifyContent: 'center', gap: 6, padding: 32 },
  dock: { flexDirection: 'row', alignItems: 'center' },
  segments: { flex: 1 },
});
