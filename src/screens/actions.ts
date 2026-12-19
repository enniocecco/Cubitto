import { useCallback, useRef, useState } from 'react';

import type { Torrent } from '@/domain/library';
import type { MainAction } from '@/domain/status';
import { useStrings } from '@/i18n';
import { useSession } from '@/session/react';
import { useToast } from '@/ui/Toast';

import { messageFor } from './failure';

/**
 * Runs something on the server and says in a line how it went, when it is
 * known. Resolves to whether it worked.
 */
export function useAttempt() {
  const session = useSession();
  const strings = useStrings();
  const toast = useToast();
  return useCallback(
    async (run: () => Promise<void>, success: string): Promise<boolean> => {
      try {
        await run();
        toast(success);
        return true;
      } catch (error) {
        const usesApiKey = session.getProfile()?.credentials.kind === 'apiKey';
        toast(messageFor(error, usesApiKey, strings).title);
        return false;
      }
    },
    [session, strings, toast],
  );
}

/** For a key that does one thing at a time: a second press in the meantime is ignored. */
export function useBusy() {
  const [isBusy, setIsBusy] = useState(false);
  const isRunning = useRef(false);
  const whileBusy = useCallback(async (run: () => Promise<unknown>) => {
    if (isRunning.current) return;
    isRunning.current = true;
    setIsBusy(true);
    try {
      await run();
    } finally {
      isRunning.current = false;
      setIsBusy(false);
    }
  }, []);
  return { isBusy, whileBusy };
}

/** Pause, resume and check, from the list and from the detail. */
export function useTorrentAction() {
  const session = useSession();
  const { actions } = useStrings();
  const attempt = useAttempt();
  return useCallback(
    (torrent: Torrent, action: MainAction) => {
      const done = {
        stop: actions.stopped,
        start: actions.started,
        recheck: actions.recheckStarted,
      };
      void attempt(() => session.run(torrent.hash, action), done[action](torrent.name));
    },
    [session, actions, attempt],
  );
}
