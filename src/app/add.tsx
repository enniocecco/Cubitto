import { useRouter } from 'expo-router';

import { AddScreen } from '@/screens/AddScreen';

export default function Add() {
  const router = useRouter();
  return <AddScreen onClose={() => router.back()} />;
}
