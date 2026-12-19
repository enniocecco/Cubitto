export type FailureReason =
  /** Nothing answered at that address. */
  | 'unreachable'
  | 'timeout'
  /** Wrong user name, password or API key. */
  | 'credentials'
  /** Too many wrong passwords: the server ignores this phone for a while. */
  | 'banned'
  /** qBittorrent does not accept the name or the port it was called by. */
  | 'addressRefused'
  /** Something answered, but it is not qBittorrent. */
  | 'notQbittorrent'
  /** The server sends the app to another address, usually from http to https. */
  | 'redirected'
  /** Older than qBittorrent 5.0. */
  | 'unsupported'
  /** qBittorrent answered that it cannot do it. */
  | 'refused'
  /** qBittorrent took an action, but a while later its effect is still not there. */
  | 'unconfirmed';

/**
 * Anything that can go wrong while talking to the server. The message is for
 * developers and never contains the address or the credentials: what the user
 * reads is chosen from `reason`.
 */
export class ServerError extends Error {
  override readonly name = 'ServerError';

  constructor(
    readonly reason: FailureReason,
    /** The version found, the new address or the HTTP status, depending on the reason. */
    readonly detail = '',
  ) {
    super(detail ? `${reason}: ${detail}` : reason);
  }
}

/** The request was dropped on purpose, for instance because the app left the screen. */
export class Cancelled extends Error {
  override readonly name = 'Cancelled';
}

/** Retrying cannot help with these, and with a wrong password it leads to a ban. */
export function isFinal(error: ServerError): boolean {
  return error.reason !== 'unreachable' && error.reason !== 'timeout' && error.reason !== 'refused';
}
