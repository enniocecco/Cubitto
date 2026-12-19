import { Archivo_500Medium } from '@expo-google-fonts/archivo/500Medium';
import { Archivo_600SemiBold } from '@expo-google-fonts/archivo/600SemiBold';
import { Archivo_700Bold } from '@expo-google-fonts/archivo/700Bold';
import { IBMPlexMono_500Medium } from '@expo-google-fonts/ibm-plex-mono/500Medium';
import { IBMPlexMono_700Bold } from '@expo-google-fonts/ibm-plex-mono/700Bold';
import { useFonts } from 'expo-font';
import { Stack } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import * as SystemUI from 'expo-system-ui';
import { useEffect } from 'react';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { SessionProvider, useSessionState } from '@/session/react';
import { Session } from '@/session/session';
import { phoneStorage } from '@/session/storage';
import { useTheme } from '@/ui/theme';
import { ToastProvider } from '@/ui/Toast';

void SplashScreen.preventAutoHideAsync();

const session = new Session({ storage: phoneStorage });

export default function RootLayout() {
  return (
    <SafeAreaProvider>
      <SessionProvider session={session}>
        <ToastProvider>
          <Screens />
        </ToastProvider>
      </SessionProvider>
    </SafeAreaProvider>
  );
}

function Screens() {
  const theme = useTheme();
  const [hasFonts, fontError] = useFonts({
    Archivo_500Medium,
    Archivo_600SemiBold,
    Archivo_700Bold,
    IBMPlexMono_500Medium,
    IBMPlexMono_700Bold,
  });
  const isStarting = useSessionState((state) => state.phase === 'starting');
  // Without its fonts the app is uglier, not useless.
  const isReady = (hasFonts || fontError !== null) && !isStarting;

  useEffect(() => {
    if (isReady) SplashScreen.hide();
  }, [isReady]);
  useEffect(() => {
    // What shows behind the screens while they slide.
    void SystemUI.setBackgroundColorAsync(theme.bg);
  }, [theme]);

  if (!isReady) return null;
  return (
    <>
      <StatusBar style="auto" />
      <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: theme.bg } }}>
        <Stack.Screen name="index" />
        <Stack.Screen name="torrent/[hash]" />
        <Stack.Screen name="add" options={fromBelow} />
        <Stack.Screen name="connect" options={fromBelow} />
      </Stack>
    </>
  );
}

const fromBelow = { presentation: 'fullScreenModal', animation: 'slide_from_bottom' } as const;
