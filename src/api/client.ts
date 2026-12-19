import { Cancelled, ServerError } from './errors';
import { isRecord, readAll, readList, readPresent } from './fields';
import {
  propertiesShape,
  torrentShape,
  totalsShape,
  type Credentials,
  type MainData,
  type NewTorrent,
  type SaveSettings,
  type TorrentFile,
  type TorrentFields,
  type TorrentPreview,
  type TorrentProperties,
  type TorrentSource,
} from './types';
import { isSupported, parseApiVersion, type ApiVersion } from './versions';

export const requestTimeout = 8_000;
/** Adding a .torrent file sends it over, so it gets more time. */
const uploadTimeout = 30_000;

type Options = {
  query?: Record<string, string>;
  /** Sent as a POST. Without a body the request is a GET. */
  body?: Record<string, string> | FormData;
  timeout?: number;
  /** Changes something on the server, so it is left to finish once started. */
  action?: boolean;
};

type Answer = { status: number; text: string; headers: Headers };

/**
 * A client for the parts of the qBittorrent Web API the app needs. It holds
 * the session in memory only: cookies are handled here rather than by the
 * system, which would write them to disk.
 */
export class QBittorrentClient {
  private cookie: string | null = null;
  private signingIn: Promise<void> | null = null;
  private readonly cancellable = new Set<AbortController>();

  constructor(
    /** Protocol, host, port and path if any, without a trailing slash. */
    private readonly address: string,
    private readonly credentials: Credentials,
  ) {}

  /** Signs in and checks that a qBittorrent the app can talk to is there. */
  async connect(): Promise<ApiVersion> {
    if (this.credentials.kind === 'password' && this.cookie === null) await this.signIn(null);
    const text = await this.call('app/webapiVersion').catch((error: unknown) => {
      // Every qBittorrent knows this address, so something else answered.
      if (error instanceof ServerError && error.reason === 'refused') {
        throw new ServerError('notQbittorrent', error.detail);
      }
      throw error;
    });
    const version = parseApiVersion(text);
    if (!version) throw new ServerError('notQbittorrent');
    if (!isSupported(version)) throw new ServerError('unsupported', text.trim());
    return version;
  }

  /** Drops the readings in progress. The actions already sent are left to finish. */
  cancelReadings(): void {
    for (const controller of this.cancellable) controller.abort();
  }

  async mainData(rid: number): Promise<MainData> {
    const raw = await this.callJson('sync/maindata', { query: { rid: String(rid) } });
    if (!isRecord(raw) || typeof raw.rid !== 'number') throw new ServerError('notQbittorrent');
    const torrents: Record<string, Partial<TorrentFields>> = {};
    for (const [hash, fields] of entries(raw.torrents)) {
      torrents[hash] = readPresent(torrentShape, fields);
    }
    const categories: Record<string, string> = {};
    for (const [name, category] of entries(raw.categories)) {
      categories[name] = readAll({ savePath: 'string' }, category).savePath;
    }
    return {
      rid: raw.rid,
      full: raw.full_update === true,
      torrents,
      removedTorrents: strings(raw.torrents_removed),
      categories,
      removedCategories: strings(raw.categories_removed),
      totals: readPresent(totalsShape, raw.server_state),
    };
  }

  /** For each piece: 0 missing, 1 being downloaded, 2 on disk. */
  async pieceStates(hash: string): Promise<number[]> {
    return numbers(await this.callJson('torrents/pieceStates', { query: { hash } }));
  }

  /** For each piece, how many connected peers have it. */
  async pieceAvailability(hash: string): Promise<number[]> {
    return numbers(await this.callJson('torrents/pieceAvailability', { query: { hash } }));
  }

  async properties(hash: string): Promise<TorrentProperties> {
    return readAll(
      propertiesShape,
      await this.callJson('torrents/properties', { query: { hash } }),
    );
  }

  async files(hash: string): Promise<TorrentFile[]> {
    const raw = await this.callJson('torrents/files', { query: { hash } });
    if (!Array.isArray(raw)) return [];
    const shape = {
      name: 'string',
      size: 'number',
      progress: 'number',
      priority: 'number',
    } as const;
    return raw.map((item: unknown, position) => {
      const { index, piece_range } = isRecord(item) ? item : {};
      const range = numbers(piece_range);
      return {
        ...readAll(shape, item),
        index: typeof index === 'number' ? index : position,
        firstPiece: range[0] ?? 0,
        lastPiece: range[1] ?? -1,
      };
    });
  }

  async stop(hash: string): Promise<void> {
    await this.act('torrents/stop', { hashes: hash });
  }

  async start(hash: string): Promise<void> {
    await this.act('torrents/start', { hashes: hash });
  }

  async recheck(hash: string): Promise<void> {
    await this.act('torrents/recheck', { hashes: hash });
  }

  async remove(hash: string, deleteFiles: boolean): Promise<void> {
    await this.act('torrents/delete', { hashes: hash, deleteFiles: String(deleteFiles) });
  }

  async setAlternativeLimits(on: boolean): Promise<void> {
    await this.act('transfer/setSpeedLimitsMode', { mode: on ? '1' : '0' });
  }

  async saveSettings(): Promise<SaveSettings> {
    const preferences = readAll(
      {
        save_path: 'string',
        auto_tmm_enabled: 'boolean',
        use_category_paths_in_manual_mode: 'boolean',
      },
      await this.callJson('app/preferences'),
    );
    return {
      defaultPath: preferences.save_path,
      categoryFolders:
        preferences.auto_tmm_enabled || preferences.use_category_paths_in_manual_mode,
    };
  }

  /**
   * What is inside a torrent, without adding it. For a magnet link the server
   * has to find it on the network first: until then the answer is null, and
   * the question has to be asked again.
   */
  async preview(source: TorrentSource): Promise<TorrentPreview | null> {
    let raw: unknown;
    if (source.kind === 'magnet') {
      raw = await this.callJson('torrents/fetchMetadata', { body: { source: source.link } });
    } else {
      const body = new FormData();
      body.append('torrents', source.content, source.name);
      const answer = await this.callJson('torrents/parseMetadata', {
        body,
        timeout: uploadTimeout,
      });
      raw = Array.isArray(answer) ? answer[0] : null;
    }
    const info = isRecord(raw) ? raw.info : null;
    if (!isRecord(info) || typeof info.name !== 'string') return null;
    const files = readList({ path: 'string', length: 'number' }, info.files);
    const { infohash_v1, infohash_v2 } = readAll(
      { infohash_v1: 'string', infohash_v2: 'string' },
      raw,
    );
    return {
      hash: infohash_v1 || infohash_v2,
      name: info.name,
      files: files.map((file) => ({ name: file.path, size: file.length })),
    };
  }

  /** Leaving files out needs the `filePriorities` feature. */
  async add({ source, category, start, skippedFiles }: NewTorrent): Promise<void> {
    const body = new FormData();
    if (skippedFiles.size > 0) {
      // The server takes these choices only for a torrent it has looked into during
      // this session, and then wants its hash: an uploaded file is refused.
      const preview = await this.preview(source);
      if (!preview) throw new ServerError('refused');
      body.append('urls', source.kind === 'magnet' ? source.link : preview.hash);
      const priorities = preview.files.map((_, index) => (skippedFiles.has(index) ? 0 : 1));
      body.append('filePriorities', priorities.join(','));
    } else if (source.kind === 'magnet') {
      body.append('urls', source.link);
    } else {
      body.append('torrents', source.content, source.name);
    }
    body.append('stopped', String(!start));
    if (category) body.append('category', category);
    const answer = await this.call('torrents/add', { body, timeout: uploadTimeout, action: true });
    // Up to 5.1 a torrent that could not be added is still an HTTP success.
    if (answer.trim() === 'Fails.') throw new ServerError('refused', '409');
  }

  private async act(path: string, body: Record<string, string>): Promise<void> {
    await this.call(path, { body, action: true });
  }

  private async callJson(path: string, options?: Options): Promise<unknown> {
    const text = await this.call(path, options);
    try {
      return JSON.parse(text);
    } catch {
      throw new ServerError('notQbittorrent');
    }
  }

  private async call(path: string, options: Options = {}): Promise<string> {
    const usedCookie = this.cookie;
    let answer = await this.send(path, options);
    if (isDenied(answer) && this.credentials.kind === 'password') {
      // The session ended: it lasts an hour by default, and a restart drops it.
      await this.signIn(usedCookie);
      answer = await this.send(path, options);
    }
    if (isDenied(answer)) throw await this.denial(answer);
    if (answer.status < 200 || answer.status > 299) throw failure(answer);
    return answer.text;
  }

  /**
   * Several requests can find out together that the session ended: they share
   * one sign-in. A second one with a wrong password would bring the ban closer.
   */
  private async signIn(expiredCookie: string | null): Promise<void> {
    if (this.cookie !== expiredCookie) return;
    this.signingIn ??= this.requestSession().finally(() => {
      this.signingIn = null;
    });
    await this.signingIn;
  }

  private async requestSession(): Promise<void> {
    if (this.credentials.kind !== 'password') return;
    const { username, password } = this.credentials;
    const answer = await this.send('auth/login', { body: { username, password } });
    if (isDenied(answer)) throw await this.denial(answer);
    // Up to 5.1 a wrong password is still an HTTP success.
    if (answer.text.trim() === 'Fails.') throw new ServerError('credentials');
    const accepted =
      answer.status === 204 || (answer.status === 200 && /^(Ok\.)?$/.test(answer.text.trim()));
    if (!accepted) {
      const error = failure(answer);
      throw error.reason === 'refused' ? new ServerError('notQbittorrent', error.detail) : error;
    }
    // There is no cookie when the server lets this network in without a password.
    this.cookie = sessionCookie(answer.headers);
  }

  /**
   * Why the server said no. Before the credentials qBittorrent checks the name
   * and the port it was called by, and refuses a port other than its own, as
   * Docker or a proxy may have. That is a 401, but so is a wrong password: a
   * request that does not sign in tells them apart, being a 403 if the address
   * is fine.
   */
  private async denial({ status, text }: Answer): Promise<ServerError> {
    if (/banned/i.test(text)) return new ServerError('banned');
    if (status === 401) {
      const answer = await this.send('app/webapiVersion');
      // Not qBittorrent, but a proxy in front of it with a password of its own.
      if (answer.headers.has('www-authenticate')) return new ServerError('notQbittorrent');
      if (answer.status === 401) return new ServerError('addressRefused');
    }
    return new ServerError('credentials');
  }

  private async send(path: string, options: Options = {}): Promise<Answer> {
    const { query, body, timeout = requestTimeout, action = false } = options;
    const controller = new AbortController();
    let outOfTime = false;
    let cancelled = false;
    controller.signal.addEventListener('abort', () => {
      cancelled = !outOfTime;
    });
    const timer = setTimeout(() => {
      outOfTime = true;
      controller.abort();
    }, timeout);
    if (!action) this.cancellable.add(controller);

    const headers: Record<string, string> = {};
    if (this.credentials.kind === 'apiKey')
      headers.Authorization = `Bearer ${this.credentials.key}`;
    else if (this.cookie) headers.Cookie = this.cookie;
    const isForm = body !== undefined && !(body instanceof FormData);
    // iOS writes it by itself, Android does not, and without it qBittorrent does not read the form.
    if (isForm) headers['Content-Type'] = 'application/x-www-form-urlencoded';
    const url = `${this.address}/api/v2/${path}${query ? `?${new URLSearchParams(query)}` : ''}`;
    try {
      const response = await fetch(url, {
        method: body ? 'POST' : 'GET',
        headers,
        body: isForm ? new URLSearchParams(body).toString() : body,
        credentials: 'omit',
        redirect: 'manual',
        signal: controller.signal,
      });
      return { status: response.status, text: await response.text(), headers: response.headers };
    } catch {
      if (cancelled) throw new Cancelled();
      throw new ServerError(outOfTime ? 'timeout' : 'unreachable');
    } finally {
      clearTimeout(timer);
      this.cancellable.delete(controller);
    }
  }
}

function isDenied(answer: Answer): boolean {
  return answer.status === 401 || answer.status === 403;
}

function failure(answer: Answer): ServerError {
  if (answer.status >= 300 && answer.status < 400) {
    return new ServerError('redirected', answer.headers.get('location') ?? '');
  }
  // A reverse proxy answers this way when qBittorrent behind it is off.
  if (answer.status >= 502 && answer.status <= 504) return new ServerError('unreachable');
  return new ServerError('refused', String(answer.status));
}

/** `SID=…` up to qBittorrent 5.1, then `QBT_SID_8080=…` with the port in the name. */
function sessionCookie(headers: Headers): string | null {
  const match = /(?:^|[,;]\s*)((?:QBT_)?SID[^=;,]*=[^;,]+)/.exec(headers.get('set-cookie') ?? '');
  return match?.[1] ?? null;
}

function entries(raw: unknown): [string, unknown][] {
  return isRecord(raw) ? Object.entries(raw) : [];
}

function strings(raw: unknown): string[] {
  return Array.isArray(raw) ? raw.filter((item) => typeof item === 'string') : [];
}

function numbers(raw: unknown): number[] {
  return Array.isArray(raw) && raw.every((item) => typeof item === 'number') ? raw : [];
}
