import type { Fields } from './fields';

/** Field names are the ones of the qBittorrent Web API, so they can be looked up there. */
export const torrentShape = {
  name: 'string',
  state: 'string',
  progress: 'number',
  size: 'number',
  total_size: 'number',
  completed: 'number',
  amount_left: 'number',
  dlspeed: 'number',
  upspeed: 'number',
  eta: 'number',
  ratio: 'number',
  availability: 'number',
  num_seeds: 'number',
  num_leechs: 'number',
  added_on: 'number',
} as const;

export type TorrentFields = Fields<typeof torrentShape>;

export const totalsShape = {
  dl_info_speed: 'number',
  up_info_speed: 'number',
  free_space_on_disk: 'number',
  use_alt_speed_limits: 'boolean',
} as const;

export type Totals = Fields<typeof totalsShape>;

/** One answer of `sync/maindata`: everything, or what changed since the last one. */
export type MainData = {
  rid: number;
  full: boolean;
  torrents: Record<string, Partial<TorrentFields>>;
  removedTorrents: string[];
  /** Category name to its save path, as configured on the server. */
  categories: Record<string, string>;
  removedCategories: string[];
  totals: Partial<Totals>;
};

export const propertiesShape = {
  dl_speed_avg: 'number',
  up_speed_avg: 'number',
  save_path: 'string',
  piece_size: 'number',
  pieces_num: 'number',
  pieces_have: 'number',
} as const;

export type TorrentProperties = Fields<typeof propertiesShape>;

export type TorrentFile = {
  index: number;
  /** Path inside the torrent, with `/` between folders. */
  name: string;
  size: number;
  progress: number;
  /** 0 means the file is not going to be downloaded. */
  priority: number;
  firstPiece: number;
  lastPiece: number;
};

/** What a magnet link or a .torrent file contains, before adding it. */
export type TorrentPreview = {
  name: string;
  files: { name: string; size: number }[];
};

export type SaveSettings = {
  defaultPath: string;
  /** Whether a category's own folder is used for torrents added without a path. */
  categoryFolders: boolean;
};

export type NewTorrent = {
  source: TorrentSource;
  category: string;
  start: boolean;
  /** Indexes of the files to leave out. Needs the `filePriorities` feature. */
  skippedFiles: ReadonlySet<number>;
  fileCount: number;
};

export type TorrentSource =
  | { kind: 'magnet'; link: string }
  | { kind: 'file'; name: string; content: Blob };

export type Credentials =
  | { kind: 'password'; username: string; password: string }
  | { kind: 'apiKey'; key: string };
