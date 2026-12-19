import { useLocalSearchParams, useRouter } from 'expo-router';

import { DetailScreen } from '@/screens/DetailScreen';

export default function Detail() {
  const router = useRouter();
  const { hash } = useLocalSearchParams<{ hash: string }>();
  return <DetailScreen hash={hash} onClose={() => router.back()} />;
}
