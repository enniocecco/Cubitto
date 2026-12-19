export type Protocol = 'http' | 'https';

export type ServerAddress = {
  protocol: Protocol;
  /** What comes after `://`: host, port and, behind a proxy, a path. */
  host: string;
};

/**
 * Reads what was typed, or a whole address pasted from the browser: in that
 * case the protocol in it wins over the one selected. Null if it cannot be an
 * address.
 */
export function parseAddress(typed: string, selected: Protocol): ServerAddress | null {
  const match = /^(?:(https?):\/\/)?([^/?#\s]+)(\/[^?#\s]*)?(?:[?#]\S*)?$/i.exec(typed.trim());
  if (!match) return null;
  const [, protocol = selected, authority = '', path = ''] = match;
  if (!isAuthority(authority)) return null;
  return {
    protocol: protocol.toLowerCase() === 'https' ? 'https' : 'http',
    host: authority.toLowerCase() + path.replace(/\/+$/, ''),
  };
}

function isAuthority(text: string): boolean {
  const match = /^(\[[0-9a-f:.]+\]|[^[\]:@\\]+)(?::(\d{1,5}))?$/i.exec(text);
  if (!match) return false;
  const port = match[2];
  return port === undefined || (Number(port) >= 1 && Number(port) <= 65_535);
}

export function toUrl({ protocol, host }: ServerAddress): string {
  return `${protocol}://${host}`;
}

/** The port, when it was written. qBittorrent listens on 8080 unless told otherwise. */
export function portOf({ host }: ServerAddress): string | null {
  return /:(\d+)(?:\/|$)/.exec(host)?.[1] ?? null;
}

/** The host alone, for the places with little room. */
export function shortName({ host }: ServerAddress): string {
  return host.replace(/(?::\d+)?(?:\/.*)?$/, '');
}
