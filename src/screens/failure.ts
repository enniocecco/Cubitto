import { Platform } from 'react-native';

import { ServerError } from '@/api/errors';
import type { Strings } from '@/i18n';

export type Message = { title: string; text: string };

/** What to tell the user about something that went wrong, and what they can do about it. */
export function messageFor(error: unknown, usesApiKey: boolean, strings: Strings): Message {
  const { failure } = strings;
  if (!(error instanceof ServerError)) return { title: failure.generic, text: '' };
  switch (error.reason) {
    case 'unreachable': {
      const { title, text } = failure.unreachable;
      return { title, text: Platform.OS === 'ios' ? `${text} ${failure.unreachableIos}` : text };
    }
    case 'credentials':
      return usesApiKey ? failure.credentialsKey : failure.credentials;
    case 'redirected': {
      const address = withoutApiPath(error.detail);
      return address ? failure.redirected(address) : failure.redirectedUnknown;
    }
    default:
      return failure[error.reason];
  }
}

/** The server redirects the request that was made: the user needs the address it starts with. */
function withoutApiPath(location: string): string | null {
  return /^(https?:\/\/.+?)\/api\/v2\//.exec(location)?.[1] ?? null;
}
