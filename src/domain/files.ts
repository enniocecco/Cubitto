/**
 * Arranges the files of a torrent in the few rows there is room for: folders
 * and loose subtitles become a single row that opens.
 */
export type FileEntry<F> =
  | { kind: 'file'; name: string; file: F }
  | { kind: 'folder'; name: string; files: { name: string; file: F }[] }
  | { kind: 'subtitles'; files: { name: string; file: F }[] };

const subtitle = /\.(srt|vtt|ass|ssa|sub)$/i;

export function arrangeFiles<F extends { name: string }>(files: readonly F[]): FileEntry<F>[] {
  const root = commonFolder(files);
  const entries: FileEntry<F>[] = [];
  const folders = new Map<string, { name: string; file: F }[]>();
  const subtitles: { name: string; file: F }[] = [];
  let subtitlesAt = 0;

  for (const file of files) {
    const path = file.name.slice(root.length);
    const slash = path.indexOf('/');
    if (slash > 0) {
      const folder = path.slice(0, slash);
      const inside = { name: path.slice(slash + 1), file };
      const known = folders.get(folder);
      if (known) known.push(inside);
      else {
        const found = [inside];
        folders.set(folder, found);
        entries.push({ kind: 'folder', name: folder, files: found });
      }
    } else if (subtitle.test(path)) {
      if (subtitles.length === 0) subtitlesAt = entries.length;
      subtitles.push({ name: path, file });
    } else {
      entries.push({ kind: 'file', name: path, file });
    }
  }

  const [only] = subtitles;
  if (only) {
    entries.splice(
      subtitlesAt,
      0,
      subtitles.length === 1
        ? { kind: 'file', ...only }
        : { kind: 'subtitles', files: subtitles },
    );
  }
  return entries;
}

/** Most torrents hold everything in a folder with their own name: repeating it says nothing. */
function commonFolder(files: readonly { name: string }[]): string {
  const first = files[0]?.name ?? '';
  const folder = first.slice(0, first.indexOf('/') + 1);
  return folder && files.every((file) => file.name.startsWith(folder)) ? folder : '';
}
