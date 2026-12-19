import { useRouter } from 'expo-router';

import { ConnectScreen } from '@/screens/ConnectScreen';

export default function Connect() {
  const router = useRouter();
  return <ConnectScreen onConnected={() => router.back()} onClose={() => router.back()} />;
}
