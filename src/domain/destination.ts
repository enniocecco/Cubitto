import type { SaveSettings } from '@/api/types';

/**
 * Where qBittorrent is going to save a new torrent, following its own rules: a
 * category has a folder only if the server is set to use it, and a relative one
 * starts from the default folder.
 */
export function destinationFolder(
  settings: SaveSettings,
  categories: Readonly<Record<string, string>>,
  category: string,
): string {
  const { defaultPath, categoryFolders } = settings;
  if (!category || !categoryFolders) return defaultPath;
  const folder = categories[category] || category;
  return isAbsolute(folder) ? folder : join(defaultPath, folder);
}

/** The free space the server reports is the one of the default folder. */
export function isInside(folder: string, parent: string): boolean {
  const clean = (path: string) => path.replace(/[\\/]+$/, '');
  return clean(folder) === clean(parent) || folder.startsWith(join(parent, ''));
}

function isAbsolute(path: string): boolean {
  return /^(?:[\\/]|[a-z]:[\\/])/i.test(path);
}

function join(parent: string, child: string): string {
  const separator = parent.includes('\\') ? '\\' : '/';
  return `${parent.replace(/[\\/]+$/, '')}${separator}${child}`;
}
