import { useEffect, useMemo, useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';

import type { TorrentFile } from '@/api/types';
import { shortName } from '@/domain/address';
import { arrangeFiles } from '@/domain/files';
import { integer, percent, progressOf, size } from '@/domain/format';
import type { Torrent } from '@/domain/library';
import { detailTiles, type PieceMap } from '@/domain/pieces';
import { mainActionOf, statusOf, toneOf, type Status } from '@/domain/status';
import { ageOf, useStrings } from '@/i18n';
import { useSession, useSessionState } from '@/session/react';
import { Key } from '@/ui/Key';
import { Card, Dot, Notice, TitleBar } from '@/ui/layout';
import { PulseProvider } from '@/ui/motion';
import { Block, PieceMatrix } from '@/ui/Pieces';
import { useTheme } from '@/ui/theme';
import { Txt } from '@/ui/Txt';

import { useAttempt, useTorrentAction } from './actions';
import { legendOf, statsOf, statusLine, warningOf, type LegendItem, type Stat } from './describe';
import { FileRow, FileRows, Paged } from './FileRows';
import { RemoveSheet } from './RemoveSheet';
import { actionIcons } from './TorrentCard';
import { useNow } from './useNow';

type Props = { hash: string; onClose: () => void };

export function DetailScreen({ hash, onClose }: Props) {
  const strings = useStrings();
  const session = useSession();
  const isLive = useSessionState((state) => state.phase === 'online');
  const current = useSessionState((state) => state.library.torrents.get(hash));
  const [isRemoving, setIsRemoving] = useState(false);
  const attempt = useAttempt();

  // When it goes, deleted from here or from another device, its last data stays until the screen closes.
  const [known, setKnown] = useState(current);
  if (current && current !== known) setKnown(current);
  const torrent = current ?? known;

  useEffect(() => {
    session.setFocused(hash);
    return () => session.setFocused(null);
  }, [session, hash]);

  const remove = async (deleteFiles: boolean) => {
    if (!torrent) return;
    setIsRemoving(false);
    const { removed, deleted } = strings.remove;
    const isGone = await attempt(
      () => session.remove(hash, deleteFiles),
      (deleteFiles ? deleted : removed)(torrent.name),
    );
    if (isGone) onClose();
  };

  return (
    <View style={styles.fill}>
      <TitleBar
        title={strings.detail.title}
        icon="back"
        closeLabel={strings.detail.back}
        onClose={onClose}
      >
        <Key
          icon="trash"
          label={strings.detail.remove}
          onPress={() => setIsRemoving(true)}
          disabled={!isLive || !current}
        />
      </TitleBar>
      <ScrollView contentContainerStyle={styles.content}>
        {torrent && <Contents torrent={torrent} isLive={isLive} isGone={!current} />}
        {!torrent && <Notice tone="pause" title={strings.detail.goneTitle} />}
      </ScrollView>
      {torrent && (
        <RemoveSheet
          torrent={torrent}
          isOpen={isRemoving}
          onClose={() => setIsRemoving(false)}
          onRemove={remove}
        />
      )}
    </View>
  );
}

type ContentsProps = { torrent: Torrent; isLive: boolean; isGone: boolean };

function Contents({ torrent, isLive, isGone }: ContentsProps) {
  const theme = useTheme();
  const strings = useStrings();
  const now = useSessionState((state) => state.updatedAt) ?? 0;
  const pieces = useSessionState((state) => state.pieces.get(torrent.hash));
  const details = useSessionState((state) => state.details);
  const address = useSessionState((state) => state.address);
  const isBusy = useSessionState((state) => state.busy.has(torrent.hash));
  const runAction = useTorrentAction();

  const status = statusOf(torrent, now);
  const tone = toneOf(status);
  const isBroken = tone === 'error';
  const action = mainActionOf(status) === 'start' ? 'start' : 'stop';
  const host = address?.host ?? '';
  const warning = warningOf(
    torrent,
    status,
    pieces,
    details,
    address ? shortName(address) : '',
    strings,
  );
  const canAct = isLive && !isGone;

  return (
    <>
      <View style={styles.head}>
        <Txt accessibilityRole="header" size={21} weight={700} tracking={-25} leading={1.2}>
          {torrent.name}
        </Txt>
        <View style={styles.status}>
          <Dot color={theme.tones[tone].base} />
          <Txt size={13.5} weight={600} color="ink2" style={styles.shrink}>
            {statusLine(torrent, status, strings)}
          </Txt>
        </View>
        <View style={styles.actions}>
          {/* On a broken torrent it changes nothing: qBittorrent answers yes and leaves it as it is. */}
          {!isBroken && (
            <Key
              title={strings.actions[action]}
              icon={actionIcons[action]}
              look={action === 'start' ? 'primary' : 'plain'}
              onPress={() => runAction(torrent, action)}
              disabled={!canAct}
              isBusy={isBusy}
              style={styles.grow}
            />
          )}
          <Key
            title={strings.actions.recheck}
            icon="check"
            look={isBroken ? 'primary' : 'plain'}
            style={isBroken && styles.grow}
            onPress={() => runAction(torrent, 'recheck')}
            disabled={!canAct || status === 'checking' || status === 'metadata'}
            isBusy={isBusy}
          />
        </View>
      </View>

      {isGone && <Notice tone="pause" title={strings.detail.goneTitle} isAlert />}
      {!isGone && !isLive && <StaleNotice host={host} updatedAt={now} />}
      {warning && <Notice {...warning} />}

      <PulseProvider>
        <PiecesCard torrent={torrent} status={status} pieces={pieces} />
      </PulseProvider>
      <Stats stats={statsOf(torrent, status, pieces, details, host, strings)} />
      {/* A magnet link does not say what it contains until some peer does. */}
      <FilesCard files={(status !== 'metadata' && details?.files) || null} status={status} />
    </>
  );
}

function StaleNotice({ host, updatedAt }: { host: string; updatedAt: number }) {
  const strings = useStrings();
  const now = useNow();
  const { staleTitle, staleText } = strings.detail;
  return (
    <Notice
      tone="error"
      title={staleTitle(host)}
      text={staleText(ageOf(updatedAt, now, strings))}
      isAlert
    />
  );
}

type PiecesCardProps = { torrent: Torrent; status: Status; pieces: PieceMap | undefined };

function PiecesCard({ torrent, status, pieces }: PiecesCardProps) {
  const strings = useStrings();
  const { detail, numbers } = strings;
  const tone = toneOf(status);
  const map = pieces?.detail ? pieces : null;
  const isGrouped = map !== null && map.total > detailTiles;
  return (
    <Card style={styles.pieces}>
      <View style={styles.panelHead}>
        <PanelTitle>{detail.map}</PanelTitle>
        <Txt size={13} weight={700}>
          {status === 'missingFiles'
            ? detail.dataMissing
            : `${percent(torrent.progress)}% · ${progressOf(torrent.completed, torrent.size, numbers)}`}
        </Txt>
      </View>
      <View
        accessible
        accessibilityRole="image"
        accessibilityLabel={
          map && map.total > 0
            ? detail.mapLabel(integer(map.have, numbers), integer(map.total, numbers))
            : detail.map
        }
      >
        <PieceMatrix tiles={map?.detail ?? null} tone={tone} />
      </View>
      <View style={styles.legend}>
        {map ? (
          legendOf(torrent, status, map, strings).map((item) => (
            <View key={item.kind} accessible style={styles.legendItem}>
              <Swatch kind={item.kind} status={status} />
              <Txt size={12} color="ink2">
                {item.text}
              </Txt>
            </View>
          ))
        ) : (
          <Txt size={12} color="ink2">
            {detail.mapLoading}
          </Txt>
        )}
      </View>
      {isGrouped && (
        <Txt size={12} color="ink3" style={styles.scale}>
          {detail.legend.scale(integer(map.total / detailTiles, numbers))}
        </Txt>
      )}
    </Card>
  );
}

/** A block like the ones of the map, so the two cannot disagree. */
function Swatch({ kind, status }: { kind: LegendItem['kind']; status: Status }) {
  const tile = {
    have: { level: 4, rest: 'empty' },
    partial: { level: 2, rest: 'empty' },
    empty: { level: 0, rest: 'empty' },
    arriving: { level: 0, rest: 'arriving' },
    unavailable: { level: 0, rest: 'unavailable' },
  } as const;
  return <Block tile={tile[kind]} tone={toneOf(status)} index={0} style={styles.swatch} />;
}

function Stats({ stats }: { stats: readonly Stat[] }) {
  const theme = useTheme();
  return (
    <Card style={styles.stats}>
      {stats.map(({ name, value, tone, isMono }, index) => (
        <View
          key={name}
          accessible
          style={[
            styles.stat,
            { borderColor: theme.border },
            index % 2 === 1 && styles.statRight,
            index > 1 && styles.statBelow,
          ]}
        >
          <Txt size={11.5} weight={600} color="ink3">
            {name}
          </Txt>
          <Txt
            size={isMono ? 13.5 : 16}
            weight={isMono ? 'monoBold' : 700}
            tracking={-15}
            color={tone ? theme.tones[tone].base : 'ink'}
          >
            {value}
          </Txt>
        </View>
      ))}
    </Card>
  );
}

type FilesCardProps = { files: readonly TorrentFile[] | null; status: Status };

function FilesCard({ files, status }: FilesCardProps) {
  const theme = useTheme();
  const strings = useStrings();
  const { detail } = strings;
  const entries = useMemo(() => arrangeFiles(files ?? []), [files]);
  const isLost = status === 'missingFiles';
  return (
    <Card>
      <View
        style={[styles.filesHead, { backgroundColor: theme.wellSoft, borderColor: theme.border }]}
      >
        <PanelTitle>{detail.files(files?.length)}</PanelTitle>
        <Txt size={11.5} color="ink3">
          {files ? prioritiesOf(files, strings.detail) : detail.filesLoading}
        </Txt>
      </View>
      <FileRows
        entries={entries}
        renderFile={(name, file, isFirst) => (
          <FileState name={name} files={[file]} isLost={isLost} isFirst={isFirst} />
        )}
        renderGroup={(name, inside, isFirst) => (
          <FileGroup name={name} files={inside} isLost={isLost} isFirst={isFirst} />
        )}
      />
    </Card>
  );
}

type FileStateProps = {
  name: string;
  files: readonly TorrentFile[];
  isLost: boolean;
  isFirst: boolean;
  /** For the rows that hold other files. */
  isOpen?: boolean;
  onPress?: () => void;
};

function FileState({ name, files, isLost, isFirst, isOpen, onPress }: FileStateProps) {
  const theme = useTheme();
  const strings = useStrings();
  const wanted = files.filter((file) => file.priority > 0);
  const total = files.reduce((sum, file) => sum + file.size, 0);
  const done = wanted.reduce((sum, file) => sum + file.size * file.progress, 0);
  const toDo = wanted.reduce((sum, file) => sum + file.size, 0);
  const isDone = wanted.length > 0 && wanted.every((file) => file.progress >= 1);
  const isSkipped = wanted.length === 0;
  const look = isLost ? 'error' : isSkipped ? 'empty' : isDone ? 'done' : 'checked';
  const color = {
    error: theme.tones.error.base,
    empty: 'ink2',
    done: theme.tones.seed.base,
    checked: theme.tones.download.base,
  }[look];
  const about = isLost
    ? strings.detail.missingFromDisk
    : isSkipped
      ? `${size(total, strings.numbers)} · ${strings.detail.notDownloaded}`
      : size(total, strings.numbers);
  return (
    <FileRow
      look={look}
      name={name}
      detail={
        onPress
          ? `${about} · ${isOpen ? strings.files.tapToClose : strings.files.tapToOpen}`
          : about
      }
      right={isLost || isSkipped ? undefined : `${percent(toDo > 0 ? done / toDo : 1)}%`}
      rightColor={color}
      onPress={onPress}
      isFirst={isFirst}
      accessibility={
        onPress && { accessibilityRole: 'button', accessibilityState: { expanded: isOpen } }
      }
    />
  );
}

type FileGroupProps = {
  name: string;
  files: readonly { name: string; file: TorrentFile }[];
  isLost: boolean;
  isFirst: boolean;
};

function FileGroup({ name, files, isLost, isFirst }: FileGroupProps) {
  const theme = useTheme();
  const strings = useStrings();
  const [isOpen, setIsOpen] = useState(false);
  return (
    <>
      <FileState
        name={strings.files.group(name, strings.common.files(files.length))}
        files={files.map(({ file }) => file)}
        isLost={isLost}
        isFirst={isFirst}
        isOpen={isOpen}
        onPress={() => setIsOpen(!isOpen)}
      />
      {isOpen && (
        <View style={[styles.inside, { backgroundColor: theme.wellSoft }]}>
          <Paged
            items={files}
            render={({ name: inner, file }) => (
              <View accessible style={styles.innerFile}>
                <Txt size={12} weight="mono" color="ink2" style={styles.shrink}>
                  {inner}
                </Txt>
                <Txt size={12} weight="mono" color="ink2">
                  {file.priority === 0 ? '—' : `${percent(file.progress)}%`}
                </Txt>
              </View>
            )}
          />
        </View>
      )}
    </>
  );
}

function prioritiesOf(
  files: readonly TorrentFile[],
  texts: ReturnType<typeof useStrings>['detail'],
): string {
  const skipped = files.filter((file) => file.priority === 0).length;
  if (skipped > 0) return texts.leftOut(skipped);
  return files.every((file) => file.priority === 1) ? texts.priorityNormal : texts.priorityMixed;
}

function PanelTitle({ children }: { children: string }) {
  return (
    <Txt
      accessibilityRole="header"
      size={12.5}
      weight={700}
      tracking={40}
      color="ink2"
      style={styles.panelTitle}
    >
      {children}
    </Txt>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  grow: { flexGrow: 1 },
  shrink: { flexShrink: 1 },
  content: { paddingHorizontal: 14, paddingTop: 14, paddingBottom: 40, gap: 12 },
  head: { gap: 5 },
  status: { flexDirection: 'row', alignItems: 'center', gap: 7 },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 2, minHeight: 46 },
  pieces: { padding: 12 },
  panelHead: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'baseline',
    justifyContent: 'space-between',
    columnGap: 8,
    marginBottom: 10,
  },
  panelTitle: { textTransform: 'uppercase' },
  legend: { marginTop: 9, flexDirection: 'row', flexWrap: 'wrap', columnGap: 14, rowGap: 6 },
  legendItem: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  swatch: { width: 9, height: 9, borderRadius: 2 },
  scale: { marginTop: 6 },
  stats: { flexDirection: 'row', flexWrap: 'wrap' },
  stat: { width: '50%', gap: 3, paddingHorizontal: 12, paddingVertical: 10 },
  statRight: { borderLeftWidth: 1.5 },
  statBelow: { borderTopWidth: 1.5 },
  filesHead: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    paddingHorizontal: 12,
    paddingTop: 10,
    paddingBottom: 8,
    borderBottomWidth: 1.5,
  },
  inside: { paddingVertical: 6, paddingLeft: 42, paddingRight: 12 },
  innerFile: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    gap: 10,
    paddingVertical: 4,
  },
});
