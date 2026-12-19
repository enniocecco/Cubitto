import { QBittorrentClient } from '@/api/client';
import { Cancelled, isFinal, ServerError } from '@/api/errors';
import type {
  NewTorrent,
  SaveSettings,
  TorrentFile,
  TorrentPreview,
  TorrentProperties,
  TorrentSource,
} from '@/api/types';
import { featuresOf, type Features } from '@/api/versions';
import { toUrl, type ServerAddress } from '@/domain/address';
import { applyUpdate, emptyLibrary, type Library, type Torrent } from '@/domain/library';
import { mapPieces, uniformMap, type PieceMap } from '@/domain/pieces';
import { isComplete, lacksPieces, statusOf, type MainAction } from '@/domain/status';

import type { Profile, Storage } from './storage';

export type Phase =
  /** Reading what was saved on the phone. */
  | 'starting'
  | 'noServer'
  /** Not heard from the server yet: what is on screen comes from the last time. */
  | 'connecting'
  | 'online'
  /** The server stopped answering, or refuses the app: `failure` says which. */
  | 'offline';

export type TorrentDetails = {
  hash: string;
  files: readonly TorrentFile[];
  properties: TorrentProperties;
};

export type SessionState = {
  phase: Phase;
  address: ServerAddress | null;
  features: Features | null;
  library: Library;
  /** When the library is from, in milliseconds. Null if there is none. */
  updatedAt: number | null;
  pieces: ReadonlyMap<string, PieceMap>;
  /** Of the torrent being looked at, once they arrived. */
  details: TorrentDetails | null;
  failure: ServerError | null;
  /** A new attempt to reach a server that did not answer is in progress. */
  isRetrying: boolean;
  /** The torrents waiting for the effect of an action. */
  busy: ReadonlySet<string>;
};

const refreshEvery = 2_000;
const retryEvery = 10_000;
/** Pieces are many: the ones in the list are read again at this distance, and only if they changed. */
const readPiecesEvery = 5_000;
const readingsAtOnce = 3;
const saveEvery = 30_000;
/** A refusal takes an instant: without it, the key that tries again would seem dead. */
const retryIsSeenFor = 600;
/** The server applies an action in a moment, but tells about it at its own pace. */
const patienceForEffect = 10_000;

type Client = Pick<QBittorrentClient, keyof QBittorrentClient>;

export type SessionOptions = {
  storage: Storage;
  createClient?: (profile: Profile) => Client;
  now?: () => number;
};

/**
 * Everything between the screens and the server: who the server is, what it
 * said, when to ask again. Screens read the state and call the methods; they
 * never talk to the server on their own.
 */
export class Session {
  private state: SessionState = {
    phase: 'starting',
    address: null,
    features: null,
    library: emptyLibrary,
    updatedAt: null,
    pieces: new Map(),
    details: null,
    failure: null,
    isRetrying: false,
    busy: new Set(),
  };

  private readonly storage: Storage;
  private readonly createClient: (profile: Profile) => Client;
  private readonly now: () => number;
  private readonly listeners = new Set<() => void>();

  private profile: Profile | null = null;
  private client: Client | null = null;
  private failures = 0;
  private savedAt = 0;
  private retriedAt = 0;

  private visible: readonly string[] = [];
  private focused: string | null = null;
  /** What each piece map was made from, to know when it is worth reading again. */
  private readonly piecesRead = new Map<string, { from: string; isLacking: boolean; at: number }>();
  private isReadingPieces = false;

  private isForeground = true;
  private readonly foregroundWaiters = new Set<() => void>();
  private endPause: (() => void) | null = null;

  constructor({ storage, createClient, now = Date.now }: SessionOptions) {
    this.storage = storage;
    this.createClient =
      createClient ??
      (({ address, credentials }) => new QBittorrentClient(toUrl(address), credentials));
    this.now = now;
  }

  readonly getState = (): SessionState => this.state;

  readonly subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };

  /** The saved server, to fill in the form that changes it. */
  getProfile(): Profile | null {
    return this.profile;
  }

  async start(): Promise<void> {
    const profile = await this.storage.loadProfile().catch(() => null);
    if (!profile) {
      this.set({ phase: 'noServer' });
      return;
    }
    const snapshot = await this.storage.loadSnapshot(profile.address).catch(() => null);
    this.set({
      phase: 'connecting',
      address: profile.address,
      library: snapshot?.library ?? emptyLibrary,
      pieces: snapshot?.pieces ?? new Map(),
      updatedAt: snapshot?.savedAt ?? null,
    });
    this.follow(profile, this.createClient(profile));
  }

  /**
   * Tries a server and, only if it answers as it should, makes it the one the
   * app looks at. Otherwise it throws and nothing changes.
   */
  async connect(profile: Profile): Promise<void> {
    const client = this.createClient(profile);
    const version = await client.connect().catch(async (error: unknown) => {
      if (!(error instanceof ServerError) || error.reason !== 'unreachable') throw error;
      // The first time, iOS asks for permission to use the local network, and
      // while it waits for the reply it drops the request that made it ask.
      await wait(1_000);
      await this.foreground();
      return client.connect();
    });
    const update = await client.mainData(0);
    await this.storage.saveProfile(profile);

    this.client?.cancelReadings();
    this.piecesRead.clear();
    this.set({
      phase: 'online',
      address: profile.address,
      features: featuresOf(version),
      library: applyUpdate(emptyLibrary, update, this.now()),
      updatedAt: this.now(),
      pieces: new Map(),
      details: null,
      failure: null,
      isRetrying: false,
      busy: new Set(),
    });
    this.follow(profile, client);
  }

  /** In the background the app asks nothing to anyone. */
  setForeground(isForeground: boolean): void {
    if (this.isForeground === isForeground) return;
    this.isForeground = isForeground;
    if (isForeground) {
      for (const resume of this.foregroundWaiters) resume();
      this.foregroundWaiters.clear();
      const { failure } = this.state;
      if (!failure || !isFinal(failure)) this.endPause?.();
    } else {
      this.client?.cancelReadings();
      this.save();
    }
  }

  /** The cards on screen, the only ones whose pieces are read. */
  setVisible(hashes: readonly string[]): void {
    this.visible = hashes;
    void this.readPieces();
  }

  /** The torrent open in full, or null when its screen closes. */
  setFocused(hash: string | null): void {
    this.focused = hash;
    if (this.state.details?.hash !== hash) this.set({ details: null });
    if (hash !== null) {
      void this.readPieces();
      void this.readDetails();
    }
  }

  /** Asks now instead of waiting for the next turn. */
  refresh(): void {
    if (this.state.phase === 'offline') {
      this.retriedAt = this.now();
      this.set({ isRetrying: true });
    }
    this.endPause?.();
  }

  async run(hash: string, action: MainAction): Promise<void> {
    const before = this.state.library.torrents.get(hash)?.state;
    await this.perform(
      hash,
      (client) => client[action](hash),
      (library) => library.torrents.get(hash)?.state !== before,
      // A small torrent can be checked from start to end between two updates.
      action === 'recheck',
    );
  }

  async remove(hash: string, deleteFiles: boolean): Promise<void> {
    await this.perform(
      hash,
      (client) => client.remove(hash, deleteFiles),
      (library) => !library.torrents.has(hash),
    );
  }

  async setAlternativeLimits(on: boolean): Promise<void> {
    await this.perform(
      null,
      (client) => client.setAlternativeLimits(on),
      (library) => library.totals.use_alt_speed_limits === on,
    );
  }

  async add(torrent: NewTorrent): Promise<void> {
    await this.connectedClient().add(torrent);
    this.refresh();
  }

  async preview(source: TorrentSource): Promise<TorrentPreview | null> {
    await this.foreground();
    return this.connectedClient().preview(source);
  }

  async saveSettings(): Promise<SaveSettings> {
    return this.connectedClient().saveSettings();
  }

  // ---- Following a server -------------------------------------------------

  private follow(profile: Profile, client: Client): void {
    this.profile = profile;
    this.client = client;
    this.failures = 0;
    this.endPause?.();
    void this.keepUpdating(client);
  }

  private async keepUpdating(client: Client): Promise<void> {
    while (this.client === client) {
      await this.foreground();
      if (this.client !== client) return;
      await this.update(client);
      const { phase, failure } = this.state;
      if (phase !== 'offline') await this.pause(refreshEvery);
      // Insisting with a password that is not accepted ends in a ban.
      else await this.pause(failure && isFinal(failure) ? null : retryEvery);
    }
  }

  private async update(client: Client): Promise<void> {
    try {
      // Asked again after every interruption: the server may come back updated.
      const features = this.state.features ?? featuresOf(await client.connect());
      const update = await client.mainData(
        this.state.phase === 'online' ? this.state.library.rid : 0,
      );
      if (this.client !== client) return;
      this.failures = 0;
      for (const hash of update.removedTorrents) this.piecesRead.delete(hash);
      this.set({
        phase: 'online',
        features,
        library: applyUpdate(this.state.library, update, this.now()),
        updatedAt: this.now(),
        failure: null,
        isRetrying: false,
      });
      void this.readPieces();
      void this.readDetails();
      if (this.now() - this.savedAt >= saveEvery) this.save();
    } catch (error) {
      if (this.client !== client) return;
      if (error instanceof Cancelled) return this.set({ isRetrying: false });
      if (this.state.isRetrying) await wait(this.retriedAt + retryIsSeenFor - this.now());
      if (this.client !== client) return;
      this.fail(error instanceof ServerError ? error : new ServerError('unreachable'));
    }
  }

  private fail(failure: ServerError): void {
    this.failures++;
    const { phase } = this.state;
    // One missed answer happens, on a phone: at the second the server is called
    // offline. At the start only a quick failure is worth a second try.
    const isTolerable =
      phase === 'online'
        ? !isFinal(failure)
        : phase === 'connecting' && failure.reason === 'unreachable';
    if (isTolerable && this.failures === 1) return;
    this.save();
    this.set({ phase: 'offline', failure, features: null, isRetrying: false });
  }

  // ---- Pieces and details -------------------------------------------------

  private async readPieces(): Promise<void> {
    const { client } = this;
    if (!client || this.isReadingPieces || !this.canRead()) return;
    this.isReadingPieces = true;
    try {
      // The open torrent covers the list.
      const queue = (this.focused === null ? this.visible : [this.focused])
        .map((hash) => this.state.library.torrents.get(hash))
        .filter((torrent) => torrent !== undefined)
        .filter((torrent) => this.hasNewPieces(torrent));
      const reader = async () => {
        for (let next = queue.shift(); next && this.canRead(); next = queue.shift()) {
          await this.readPiecesOf(next, client);
        }
      };
      await Promise.all(Array.from({ length: readingsAtOnce }, reader));
    } finally {
      this.isReadingPieces = false;
    }
  }

  private canRead(): boolean {
    return this.isForeground && this.state.phase === 'online';
  }

  private hasNewPieces(torrent: Torrent): boolean {
    const last = this.piecesRead.get(torrent.hash);
    if (!last) return true;
    if (last.from === signature(torrent, this.now())) return false;
    // The card already says that pieces are missing: it is time to show which ones.
    if (!last.isLacking && lacksPieces(torrent, this.now())) return true;
    const distance = torrent.hash === this.focused ? refreshEvery : readPiecesEvery;
    return this.now() - last.at >= distance;
  }

  private async readPiecesOf(torrent: Torrent, client: Client): Promise<void> {
    const { hash } = torrent;
    const from = signature(torrent, this.now());
    const isLacking = lacksPieces(torrent, this.now());
    let map = knownPieces(torrent, this.now());
    if (!map) {
      try {
        map = await this.askPieces(torrent, client);
      } catch {
        // Without its pieces a card keeps the ones it had. If it is the server
        // that is in trouble, the next update is going to find out.
        return;
      }
    }
    if (this.client !== client || !this.state.library.torrents.has(hash)) return;
    this.piecesRead.set(hash, { from, isLacking, at: this.now() });
    this.set({ pieces: new Map(this.state.pieces).set(hash, map) });
  }

  private async askPieces(torrent: Torrent, client: Client): Promise<PieceMap> {
    const { hash } = torrent;
    const isLacking = lacksPieces(torrent, this.now());
    const [states, availability, files] = await Promise.all([
      client.pieceStates(hash),
      isLacking && this.state.features?.pieceAvailability ? client.pieceAvailability(hash) : null,
      // Only needed to tell apart the pieces of the files left out.
      isLacking && torrent.size < torrent.total_size ? client.files(hash) : null,
    ]);
    if (!files) return mapPieces(states, availability);
    const wanted = new Set<number>();
    for (const file of files) {
      if (file.priority === 0) continue;
      for (let piece = file.firstPiece; piece <= file.lastPiece; piece++) wanted.add(piece);
    }
    return mapPieces(states, availability, (piece) => wanted.has(piece));
  }

  private async readDetails(): Promise<void> {
    const { client, focused: hash } = this;
    if (!client || hash === null || !this.canRead()) return;
    try {
      const [files, properties] = await Promise.all([client.files(hash), client.properties(hash)]);
      if (this.client === client && this.focused === hash) {
        this.set({ details: { hash, files, properties } });
      }
    } catch {
      // As for the pieces: the previous ones stay, the next update tells the rest.
    }
  }

  // ---- Actions ------------------------------------------------------------

  /**
   * Sends an action and waits to see its effect: that qBittorrent took it does
   * not mean it did it. `mayGoUnseen` is for the effects that may not last.
   */
  private async perform(
    hash: string | null,
    action: (client: Client) => Promise<void>,
    isDone: (library: Library) => boolean,
    mayGoUnseen = false,
  ): Promise<void> {
    const client = this.connectedClient();
    if (hash !== null) this.set({ busy: new Set(this.state.busy).add(hash) });
    try {
      await action(client);
      this.refresh();
      const isSeen = await this.until((state) => isDone(state.library), patienceForEffect);
      if (!isSeen && !mayGoUnseen) throw new ServerError('unconfirmed');
    } finally {
      if (hash !== null) {
        const busy = new Set(this.state.busy);
        busy.delete(hash);
        this.set({ busy });
      }
    }
  }

  private connectedClient(): Client {
    if (!this.client) throw new ServerError('unreachable');
    return this.client;
  }

  // ---- State, waiting and saving ------------------------------------------

  private set(changes: Partial<SessionState>): void {
    this.state = { ...this.state, ...changes };
    for (const listener of [...this.listeners]) listener();
  }

  /** Resolves to whether it happened in time. */
  private until(test: (state: SessionState) => boolean, timeout: number): Promise<boolean> {
    return new Promise((resolve) => {
      const finish = (hasHappened: boolean) => {
        clearTimeout(timer);
        unsubscribe();
        resolve(hasHappened);
      };
      const timer = setTimeout(() => finish(false), timeout);
      const unsubscribe = this.subscribe(() => {
        if (test(this.state)) finish(true);
      });
      if (test(this.state)) finish(true);
    });
  }

  private foreground(): Promise<void> {
    if (this.isForeground) return Promise.resolve();
    return new Promise((resolve) => this.foregroundWaiters.add(resolve));
  }

  /** Waits, or stays still until someone calls `endPause` if there is no time. */
  private pause(milliseconds: number | null): Promise<void> {
    return new Promise((resolve) => {
      const finish = () => {
        clearTimeout(timer);
        this.endPause = null;
        resolve();
      };
      const timer = milliseconds === null ? undefined : setTimeout(finish, milliseconds);
      this.endPause = finish;
    });
  }

  private save(): void {
    const { address, library, updatedAt, pieces, phase } = this.state;
    if (phase !== 'online' || !address || updatedAt === null) return;
    this.savedAt = this.now();
    // It is only a convenience: without space on the phone, the app works all the same.
    this.storage.saveSnapshot(address, { savedAt: updatedAt, library, pieces }).catch(() => {});
  }
}

const wait = (milliseconds: number) =>
  new Promise<void>((resolve) => setTimeout(resolve, milliseconds));

/** The pieces that can be told without asking, as for most torrents in a long list. */
function knownPieces(torrent: Torrent, now: number): PieceMap | null {
  const status = statusOf(torrent, now);
  if (status === 'missingFiles') return uniformMap('unavailable');
  if (status === 'metadata' || torrent.size <= 0) return uniformMap('empty');
  const hasEverything = isComplete(torrent) && torrent.size === torrent.total_size;
  return hasEverything && status !== 'checking' && status !== 'error' ? uniformMap('full') : null;
}

function signature(torrent: Torrent, now: number): string {
  const { state, completed, size } = torrent;
  const lacking = lacksPieces(torrent, now) ? torrent.availability : '';
  return `${state} ${completed} ${size} ${lacking}`;
}
