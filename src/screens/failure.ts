import { Platform } from 'react-native';

import { ServerError } from '@/api/errors';
import type { Strings } from '@/i18n';
import type { Profile } from '@/session/storage';

export type Message = { title: string; text: string };

/** What to tell the user about something that went wrong, and what they can do about it. */
export function messageFor(error: unknown, profile: Profile | null, strings: Strings): Message {
  const { failure } = strings;
  if (!(error instanceof ServerError)) return { title: failure.generic, text: '' };
  switch (error.reason) {
    case 'unreachable': {
      const { title, text } = failure.unreachable;
      const more = [
        // The phone does not say that it refused a certificate: it only fails.
        profile?.address.protocol === 'https' && failure.unreachableHttps,
        Platform.OS === 'ios' && failure.unreachableIos,
      ];
      return { title, text: [text, ...more].filter(Boolean).join(' ') };
    }
    case 'credentials':
      return profile?.credentials.kind === 'apiKey' ? failure.credentialsKey : failure.credentials;
    case 'redirected': {
      const address = withoutApiPath(error.detail);
      if (address) return failure.redirected(address);
      const isHttps = profile?.address.protocol === 'https';
      return isHttps ? failure.redirectedPage : failure.redirectedUnknown;
    }
    default:
      return failure[error.reason];
  }
}

/** The server redirects the request that was made: the user needs the address it starts with. */
function withoutApiPath(location: string): string | null {
  return /^(https?:\/\/.+?)\/api\/v2\//.exec(location)?.[1] ?? null;
}
