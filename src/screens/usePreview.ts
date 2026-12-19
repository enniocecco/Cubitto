import { useEffect, useState } from 'react';

import { ServerError } from '@/api/errors';
import type { TorrentPreview, TorrentSource } from '@/api/types';
import { useSession, useSessionState } from '@/session/react';

export type Preview =
  | { status: 'none' }
  /** The server is too old to look inside a torrent before adding it. */
  | { status: 'unsupported' }
  | { status: 'searching' }
  | { status: 'ready'; content: TorrentPreview }
  /** The server looked, and it is not a torrent. */
  | { status: 'invalid' }
  | { status: 'failed' };

const askAgainEvery = 1_500;
/** A magnet link nobody answers for can stay without contents forever. */
const giveUpAfter = 90_000;

/** Asks the server what is inside a torrent, for as long as the screen is open. */
export function usePreview(source: TorrentSource | null): Preview {
  const session = useSession();
  const isSupported = useSessionState((state) => state.features?.preview ?? false);
  const [found, setFound] = useState<{ source: TorrentSource; preview: Preview } | null>(null);

  useEffect(() => {
    if (!source || !isSupported) return;
    let isOpen = true;
    const show = (preview: Preview) => {
      if (isOpen) setFound({ source, preview });
    };
    const ask = async () => {
      const end = Date.now() + giveUpAfter;
      while (isOpen && Date.now() < end) {
        const content = await session.preview(source);
        if (content) return show({ status: 'ready', content });
        await new Promise((resolve) => setTimeout(resolve, askAgainEvery));
      }
      show({ status: 'failed' });
    };
    ask().catch((error: unknown) => {
      const isRefused = error instanceof ServerError && error.reason === 'refused';
      show({ status: isRefused && source.kind === 'file' ? 'invalid' : 'failed' });
    });
    return () => {
      isOpen = false;
    };
  }, [session, source, isSupported]);

  if (!source) return { status: 'none' };
  if (!isSupported) return { status: 'unsupported' };
  return found?.source === source ? found.preview : { status: 'searching' };
}
