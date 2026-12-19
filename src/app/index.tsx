import { useRouter } from 'expo-router';
import { useEffect, useRef } from 'react';

import { useStrings } from '@/i18n';
import { ConnectScreen } from '@/screens/ConnectScreen';
import { ListScreen } from '@/screens/ListScreen';
import { OfflineScreen } from '@/screens/OfflineScreen';
import { useSessionState } from '@/session/react';
import { useToast } from '@/ui/Toast';

/** The first screen depends on the server: none yet, not answering, or there. */
export default function Home() {
  const router = useRouter();
  const phase = useSessionState((state) => state.phase);
  const address = useSessionState((state) => state.address);
  const failure = useSessionState((state) => state.failure);
  useRestoredToast(phase === 'offline');

  const openServer = () => router.push('/connect');
  if (phase === 'noServer') return <ConnectScreen />;
  if (phase === 'offline' && address && failure) {
    return <OfflineScreen address={address} failure={failure} onServer={openServer} />;
  }
  return (
    <ListScreen
      onOpen={(hash) => router.push({ pathname: '/torrent/[hash]', params: { hash } })}
      onAdd={() => router.push('/add')}
      onServer={openServer}
    />
  );
}

function useRestoredToast(isOffline: boolean) {
  const { offline } = useStrings();
  const toast = useToast();
  const wasOffline = useRef(false);
  useEffect(() => {
    if (wasOffline.current && !isOffline) toast(offline.restored);
    wasOffline.current = isOffline;
  }, [isOffline, offline, toast]);
}
