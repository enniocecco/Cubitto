/**
 * A magnet link that names a torrent, by the hash of version 1 (40 hexadecimal
 * or 32 base32 characters) or of version 2. The server does the rest.
 */
export function isMagnet(text: string): boolean {
  return /^magnet:\?\S*\bxt=urn:(?:btih:(?:[0-9a-f]{40}|[a-z2-7]{32})|btmh:1220[0-9a-f]{64})(?:&|$)/i.test(
    text.trim(),
  );
}

/** The name written in the link. It is only a label: whoever made the link chose it. */
export function magnetName(link: string): string | null {
  const value = /[?&]dn=([^&]*)/i.exec(link)?.[1];
  if (!value) return null;
  try {
    return decodeURIComponent(value.replace(/\+/g, ' ')).trim() || null;
  } catch {
    return null;
  }
}
