/**
 * What the server can do depends on its Web API version, not on the qBittorrent
 * one: the two are numbered separately. In practice everything below arrived
 * together in qBittorrent 5.2, whose Web API is 2.15.1; 5.0 has 2.11.2 and 5.1
 * has 2.11.4.
 */
export type ApiVersion = readonly [number, number, number];

/** qBittorrent 5.0, which renamed "pause" and "resume" to "stop" and "start". */
const oldestSupported: ApiVersion = [2, 11, 0];

const introducedIn = {
  /**
   * `torrents/fetchMetadata` and `torrents/parseMetadata`. They date back to
   * 2.11.9, but answer in their final form from here on.
   */
  preview: [2, 13, 0],
  /** The `filePriorities` field of `torrents/add`. */
  filePriorities: [2, 11, 9],
  apiKey: [2, 14, 1],
  /** `torrents/pieceAvailability`. */
  pieceAvailability: [2, 15, 1],
} as const satisfies Record<string, ApiVersion>;

export type Features = { readonly [K in keyof typeof introducedIn]: boolean };

export function parseApiVersion(text: string): ApiVersion | null {
  const match = /^(\d+)\.(\d+)(?:\.(\d+))?$/.exec(text.trim());
  return match ? [Number(match[1]), Number(match[2]), Number(match[3] ?? 0)] : null;
}

export function isAtLeast(version: ApiVersion, minimum: ApiVersion): boolean {
  for (let i = 0; i < 3; i++) {
    const difference = (version[i] ?? 0) - (minimum[i] ?? 0);
    if (difference !== 0) return difference > 0;
  }
  return true;
}

export function isSupported(version: ApiVersion): boolean {
  return isAtLeast(version, oldestSupported);
}

export function featuresOf(version: ApiVersion): Features {
  return {
    preview: isAtLeast(version, introducedIn.preview),
    filePriorities: isAtLeast(version, introducedIn.filePriorities),
    apiKey: isAtLeast(version, introducedIn.apiKey),
    pieceAvailability: isAtLeast(version, introducedIn.pieceAvailability),
  };
}
