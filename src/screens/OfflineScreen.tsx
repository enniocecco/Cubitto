import type { ReactNode } from 'react';
import { FlatList, Platform, StyleSheet, View } from 'react-native';

import { requestTimeout } from '@/api/client';
import type { ServerError } from '@/api/errors';
import { portOf, shortName, type ServerAddress } from '@/domain/address';
import { inOrder, statusOf, toneOf } from '@/domain/status';
import type { Torrent } from '@/domain/library';
import { ageOf, useStrings, type Strings } from '@/i18n';
import { useSession, useSessionState } from '@/session/react';
import type { Profile } from '@/session/storage';
import { Key } from '@/ui/Key';
import { Card, Dock, Dot, TopBar } from '@/ui/layout';
import { Mark } from '@/ui/Mark';
import { PieceStrip } from '@/ui/Pieces';
import { useTheme } from '@/ui/theme';
import { Txt } from '@/ui/Txt';

import { cardText } from './describe';
import { messageFor } from './failure';
import { useNow } from './useNow';

type Props = { address: ServerAddress; failure: ServerError; onServer: () => void };

/** What is left to see and to do when the server is off, or no longer lets the app in. */
export function OfflineScreen({ address, failure, onServer }: Props) {
  const strings = useStrings();
  const session = useSession();
  const library = useSessionState((state) => state.library);
  const updatedAt = useSessionState((state) => state.updatedAt);
  const isRetrying = useSessionState((state) => state.isRetrying);
  const isAccess = failure.reason === 'credentials';
  const { offline } = strings;

  const retry = (
    <Key
      key="retry"
      size="large"
      look={isAccess ? 'plain' : 'primary'}
      icon="retry"
      title={isRetrying ? offline.retrying(shortName(address)) : offline.retry}
      onPress={() => session.refresh()}
      isBusy={isRetrying}
    />
  );
  const change = (
    <Key
      key="change"
      size={isAccess ? 'large' : 'medium'}
      look={isAccess ? 'primary' : 'plain'}
      title={isAccess ? offline.updateAccess : offline.changeServer}
      onPress={onServer}
    />
  );
  return (
    <View style={styles.fill}>
      <Header host={address.host} />
      <FlatList
        data={updatedAt === null ? [] : inOrder(library.torrents.values(), updatedAt)}
        keyExtractor={(torrent) => torrent.hash}
        renderItem={({ item }) => <SavedCard torrent={item} savedAt={updatedAt ?? 0} />}
        initialNumToRender={8}
        contentContainerStyle={styles.content}
        ListHeaderComponentStyle={styles.listHeader}
        ListHeaderComponent={
          <>
            <FailureCard
              address={address}
              failure={failure}
              updatedAt={updatedAt}
              isRetrying={isRetrying}
            />
            {library.torrents.size > 0 && updatedAt !== null && <SavedHead savedAt={updatedAt} />}
          </>
        }
      />
      <Dock>{isAccess ? [change, retry] : [retry, change]}</Dock>
    </View>
  );
}

function Header({ host }: { host: string }) {
  const theme = useTheme();
  return (
    <TopBar>
      <View style={styles.header}>
        <Mark size="small" hasError />
        <Txt size={16} weight={700} tracking={-20}>
          Cubitto
        </Txt>
        <View style={[styles.server, { borderColor: theme.border }]}>
          <Dot color={theme.tones.error.base} />
          <Txt
            size={12}
            weight="mono"
            color={theme.tones.error.base}
            numberOfLines={1}
            style={styles.shrink}
          >
            {host}
          </Txt>
        </View>
      </View>
    </TopBar>
  );
}

type FailureCardProps = Omit<Props, 'onServer'> & {
  updatedAt: number | null;
  isRetrying: boolean;
};

function FailureCard({ address, failure, updatedAt, isRetrying }: FailureCardProps) {
  const theme = useTheme();
  const strings = useStrings();
  const now = useNow();
  const profile = useSession().getProfile();
  const { verdict, reason, advice } = explain(address, failure, profile, strings);
  // With no-break spaces it goes to the next line as a whole.
  const lastContact =
    updatedAt === null
      ? null
      : strings.offline.lastContact(ageOf(updatedAt, now, strings)).replace(/ /g, '\u00A0');
  return (
    <Card style={[styles.failure, { borderColor: theme.errorBorder }]}>
      <View style={styles.failureTop}>
        <View style={styles.failureTexts}>
          <Txt accessibilityRole="header" size={18} weight={700} tracking={-20} leading={1.25}>
            <Txt size={16} weight="monoBold">
              {address.host}
            </Txt>
            {` ${verdict}`}
          </Txt>
          <Txt size={12} weight="mono" color="ink2" leading={1.4}>
            {[reason, lastContact].filter(Boolean).join(' · ')}
          </Txt>
        </View>
        <Mark size="medium" isBroken isAssembling={isRetrying} />
      </View>
      <View style={[styles.advice, { borderColor: theme.border }]}>
        {advice.map((text, index) => (
          <View key={index} accessible style={styles.check}>
            {advice.length > 1 && (
              <Txt size={12} weight="monoBold" leading={1.5}>
                {`0${index + 1}`}
              </Txt>
            )}
            <Txt size={13} color="ink2" leading={1.4} style={styles.fill}>
              {text}
            </Txt>
          </View>
        ))}
      </View>
    </Card>
  );
}

/** A server that is silent is a matter of network; one that answers badly, of settings. */
function explain(
  address: ServerAddress,
  failure: ServerError,
  profile: Profile | null,
  strings: Strings,
): { verdict: string; reason: string; advice: ReactNode[] } {
  const { offline } = strings;
  if (failure.reason !== 'unreachable' && failure.reason !== 'timeout') {
    const { title, text } = messageFor(failure, profile, strings);
    const isOut = ['credentials', 'banned', 'addressRefused'].includes(failure.reason);
    return {
      verdict: isOut ? offline.notAllowed : offline.changed,
      reason: title,
      advice: [text],
    };
  }
  const port = portOf(address) ?? (address.protocol === 'https' ? '443' : '80');
  const advice = [
    offline.checkNetwork,
    <WithCode key="port" {...offline.checkPort} code={port} />,
    <WithCode key="host" {...offline.checkHost} code={shortName(address)} />,
  ];
  if (address.protocol === 'https') advice.push(offline.checkCertificate);
  if (Platform.OS === 'ios') advice.push(offline.checkPermission);
  return {
    verdict: offline.notAnswering,
    reason:
      failure.reason === 'timeout' ? offline.timeout(requestTimeout / 1000) : offline.unreachable,
    advice,
  };
}

function WithCode({ before, code, after }: { before: string; code: string; after: string }) {
  return (
    <>
      {before}
      <Txt size={12} weight="monoBold">
        {code}
      </Txt>
      {after}
    </>
  );
}

function SavedHead({ savedAt }: { savedAt: number }) {
  const strings = useStrings();
  const now = useNow();
  return (
    <View style={styles.savedHead}>
      <Txt
        accessibilityRole="header"
        size={12}
        weight={700}
        tracking={40}
        color="ink3"
        style={styles.uppercase}
      >
        {strings.offline.saved}
      </Txt>
      <Txt size={11.5} weight="mono" color="ink3">
        {ageOf(savedAt, now, strings)}
      </Txt>
    </View>
  );
}

function SavedCard({ torrent, savedAt }: { torrent: Torrent; savedAt: number }) {
  const theme = useTheme();
  const strings = useStrings();
  const pieces = useSessionState((state) => state.pieces.get(torrent.hash));
  const status = statusOf(torrent, savedAt);
  const isBroken = toneOf(status) === 'error';
  const { lead, rest, foot } = cardText(torrent, status, pieces, strings);
  return (
    <View
      accessible
      style={[styles.saved, { backgroundColor: theme.wellSoft, borderColor: theme.border }]}
    >
      <Txt size={13.5} weight={700} color="ink2" numberOfLines={1}>
        {torrent.name}
      </Txt>
      <Txt size={12} color="ink3">
        {/* For a broken one it is the action to take, and here there is none. */}
        {[lead, rest, isBroken ? '' : foot.join('')].filter(Boolean).join(' · ')}
      </Txt>
      <View style={styles.strip}>
        <PieceStrip tiles={pieces?.list ?? null} tone={isBroken ? 'error' : 'pause'} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  shrink: { flexShrink: 1 },
  uppercase: { textTransform: 'uppercase' },
  header: { flexDirection: 'row', alignItems: 'center', gap: 9, minHeight: 46 },
  server: {
    flexShrink: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingLeft: 8,
    borderLeftWidth: 1.5,
  },
  content: { paddingHorizontal: 14, paddingTop: 14, paddingBottom: 18, gap: 8 },
  listHeader: { gap: 13 },
  failure: { padding: 14, gap: 12 },
  failureTop: { flexDirection: 'row', justifyContent: 'space-between', gap: 12 },
  failureTexts: { flex: 1, gap: 4 },
  advice: { gap: 8, paddingTop: 10, borderTopWidth: 1 },
  check: { flexDirection: 'row', gap: 9 },
  savedHead: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 2,
  },
  saved: { gap: 3, paddingHorizontal: 12, paddingVertical: 10, borderWidth: 1.5, borderRadius: 10 },
  strip: { flexDirection: 'row', marginTop: 5 },
});
