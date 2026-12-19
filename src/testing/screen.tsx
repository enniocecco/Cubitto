import { act, render } from '@testing-library/react-native';
import type { ReactElement } from 'react';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { SessionProvider, useSessionState } from '@/session/react';
import { Session } from '@/session/session';
import { ToastProvider } from '@/ui/Toast';

import { fakeClient, fakeStorage, profile } from './session';

const metrics = {
  frame: { x: 0, y: 0, width: 390, height: 844 },
  insets: { top: 47, left: 0, right: 0, bottom: 34 },
};

/** Lets time go by, with everything that had to happen in the meantime. */
export const seconds = (value: number) =>
  act(async () => {
    await jest.advanceTimersByTimeAsync(value * 1000);
  });

/** As in the app, no screen is there until the saved server has been read. */
function OnceStarted({ children }: { children: ReactElement }) {
  return useSessionState((state) => state.phase) === 'starting' ? null : children;
}

/** A screen with a whole session behind it: only the server and the phone's storage are fake. */
export async function renderScreen(
  screen: ReactElement,
  { client = fakeClient(), storage = fakeStorage(profile) } = {},
) {
  const session = new Session({ storage, createClient: () => client });
  await render(
    <SafeAreaProvider initialMetrics={metrics}>
      <SessionProvider session={session}>
        <ToastProvider>
          <OnceStarted>{screen}</OnceStarted>
        </ToastProvider>
      </SessionProvider>
    </SafeAreaProvider>,
  );
  await seconds(0);
  return { session, client, storage };
}
