import {
  createContext,
  useContext,
  useEffect,
  useSyncExternalStore,
  type PropsWithChildren,
} from 'react';
import { AppState } from 'react-native';

import type { Session, SessionState } from './session';

const SessionContext = createContext<Session | null>(null);

/** Starts the session, and tells it when the app is in front of the user. */
export function SessionProvider({ session, children }: PropsWithChildren<{ session: Session }>) {
  useEffect(() => {
    void session.start();
    const subscription = AppState.addEventListener('change', (state) => {
      // On iOS "inactive" is a moment: a call coming in, the control centre open.
      session.setForeground(state !== 'background');
    });
    return () => subscription.remove();
  }, [session]);
  return <SessionContext value={session}>{children}</SessionContext>;
}

export function useSession(): Session {
  const session = useContext(SessionContext);
  if (!session) throw new Error('useSession needs a SessionProvider above it');
  return session;
}

/** Draws again only when the selected part changes: it has to be a piece of the state, not a copy. */
export function useSessionState<T>(select: (state: SessionState) => T): T {
  const session = useSession();
  return useSyncExternalStore(session.subscribe, () => select(session.getState()));
}
