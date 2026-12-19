import { QBittorrentClient, requestTimeout } from './client';
import { Cancelled, ServerError } from './errors';

type Reply = { status?: number; body?: string; headers?: Record<string, string> };
type Call = { path: string; method: string; body: string; headers: Record<string, string> };

const admin = { kind: 'password', username: 'admin', password: 'secret' } as const;
const calls: Call[] = [];

/** A server made of a function: what it is asked, what it answers. */
function serve(answer: (call: Call) => Reply | Promise<Reply>) {
  calls.length = 0;
  global.fetch = jest.fn(async (url: string, init: RequestInit) => {
    const call = {
      path: url.replace('http://nas.local:8080/api/v2/', ''),
      method: init.method ?? '',
      body: init.body instanceof FormData ? 'form' : String(init.body ?? ''),
      headers: init.headers as Record<string, string>,
    };
    calls.push(call);
    const reply = await new Promise<Reply>((resolve, reject) => {
      init.signal?.addEventListener('abort', () => reject(new Error('aborted')));
      Promise.resolve(answer(call)).then(resolve, reject);
    });
    const { status = 200, body = '', headers = {} } = reply;
    return { status, text: async () => body, headers: new Headers(headers) };
  }) as unknown as typeof fetch;
}

const client = (credentials: ConstructorParameters<typeof QBittorrentClient>[1] = admin) =>
  new QBittorrentClient('http://nas.local:8080', credentials);

const reasonOf = (promise: Promise<unknown>) =>
  promise.then(
    () => 'ok',
    (error: unknown) => (error instanceof ServerError ? error.reason : error),
  );

const login50 = { body: 'Ok.', headers: { 'set-cookie': 'SID=abc+/=; HttpOnly; path=/' } };
const login53 = {
  status: 204,
  headers: {
    'set-cookie': 'theme=dark; path=/, QBT_SID_8080=xyz==; HttpOnly; SameSite=Lax; path=/',
  },
};

describe('signing in', () => {
  it.each([
    ['5.0', login50, '2.11.2', 'SID=abc+/='],
    ['5.3', login53, '2.16.2', 'QBT_SID_8080=xyz=='],
  ])('keeps the session of qBittorrent %s', async (_, login, version, cookie) => {
    serve(({ path }) => (path === 'auth/login' ? login : { body: version }));
    await expect(client().connect()).resolves.toEqual(version.split('.').map(Number));
    expect(calls[0]).toMatchObject({
      method: 'POST',
      body: 'username=admin&password=secret',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    });
    expect(calls[1]?.headers).toEqual({ Cookie: cookie });
  });

  it('sends the API key, and never asks for a session', async () => {
    serve(() => ({ body: '2.16.2' }));
    await client({ kind: 'apiKey', key: 'qbt_1' }).connect();
    expect(calls).toHaveLength(1);
    expect(calls[0]?.headers).toEqual({ Authorization: 'Bearer qbt_1' });
  });

  it.each([
    ['a wrong password on 5.0', { body: 'Fails.' }, 'credentials'],
    [
      'too many wrong passwords',
      { status: 403, body: 'Your IP address has been banned after…' },
      'banned',
    ],
    ['a web page', { body: '<html>Router</html>' }, 'notQbittorrent'],
    ['another program', { status: 404 }, 'notQbittorrent'],
    ['a move to https', { status: 301, headers: { location: 'https://nas.local/' } }, 'redirected'],
    ['a proxy with nothing behind', { status: 502 }, 'unreachable'],
  ])('tells apart %s', async (_, reply, reason) => {
    serve(() => reply);
    await expect(reasonOf(client().connect())).resolves.toBe(reason);
    expect(calls).toHaveLength(1);
  });

  it('tells a wrong password from an address that qBittorrent does not accept', async () => {
    const unauthorized = { status: 401, body: 'Unauthorized' };
    serve(({ path }) => (path === 'auth/login' ? unauthorized : { status: 403 }));
    await expect(reasonOf(client().connect())).resolves.toBe('credentials');
    expect(calls.map((call) => call.path)).toEqual(['auth/login', 'app/webapiVersion']);

    serve(() => unauthorized);
    await expect(reasonOf(client().connect())).resolves.toBe('addressRefused');
    await expect(reasonOf(client({ kind: 'apiKey', key: 'qbt_1' }).connect())).resolves.toBe(
      'addressRefused',
    );
  });

  it('does not take the password of a proxy for its own', async () => {
    serve(() => ({ status: 401, headers: { 'www-authenticate': 'Basic realm="Home"' } }));
    await expect(reasonOf(client().connect())).resolves.toBe('notQbittorrent');
  });

  it('refuses a wrong API key without trying again', async () => {
    serve(() => ({ status: 403, body: 'Forbidden' }));
    await expect(reasonOf(client({ kind: 'apiKey', key: 'qbt_1' }).connect())).resolves.toBe(
      'credentials',
    );
    expect(calls).toHaveLength(1);
  });

  it('refuses a qBittorrent that is too old, and says which one it found', async () => {
    serve(({ path }) => (path === 'auth/login' ? login50 : { body: '2.9.3' }));
    await expect(client().connect()).rejects.toMatchObject({
      reason: 'unsupported',
      detail: '2.9.3',
    });
  });

  it('works where the home network needs no password', async () => {
    serve(({ path }) => (path === 'auth/login' ? { body: 'Ok.' } : { body: '2.11.2' }));
    await client().connect();
    expect(calls[1]?.headers).toEqual({});
  });
});

describe('when the session ends', () => {
  it('signs in once for all the requests, and asks again', async () => {
    let valid = 'SID=1';
    serve(({ path, headers }) => {
      if (path === 'auth/login') {
        valid = 'SID=2';
        return { body: 'Ok.', headers: { 'set-cookie': 'SID=2; path=/' } };
      }
      return headers.Cookie === valid ? { body: '[2]' } : { status: 403, body: 'Forbidden' };
    });
    const server = client();
    await expect(
      Promise.all([server.pieceStates('a'), server.pieceStates('b'), server.pieceStates('c')]),
    ).resolves.toEqual([[2], [2], [2]]);
    expect(calls.filter((call) => call.path === 'auth/login')).toHaveLength(1);
  });

  it('does not insist when the password has changed', async () => {
    serve(({ path }) => (path === 'auth/login' ? { status: 401 } : { status: 403 }));
    await expect(reasonOf(client().mainData(0))).resolves.toBe('credentials');
    expect(calls.map((call) => call.path)).toEqual([
      'sync/maindata?rid=0',
      'auth/login',
      'app/webapiVersion',
    ]);
  });
});

describe('when the answer does not come', () => {
  beforeEach(() => jest.useFakeTimers());
  afterEach(() => jest.useRealTimers());

  it('gives up after the timeout', async () => {
    serve(() => new Promise(() => {}));
    const result = reasonOf(client().mainData(0));
    await jest.advanceTimersByTimeAsync(requestTimeout - 1);
    expect(jest.getTimerCount()).toBe(1);
    await jest.advanceTimersByTimeAsync(1);
    await expect(result).resolves.toBe('timeout');
  });

  it('drops the readings on request, but not the actions', async () => {
    serve(() => new Promise(() => {}));
    const server = client({ kind: 'apiKey', key: 'qbt_1' });
    const reading = reasonOf(server.mainData(0));
    const action = reasonOf(server.stop('a'));
    server.cancelReadings();
    await expect(reading).resolves.toBeInstanceOf(Cancelled);
    await jest.advanceTimersByTimeAsync(requestTimeout);
    await expect(action).resolves.toBe('timeout');
  });

  it('calls unreachable a server that refuses the connection', async () => {
    serve(() => Promise.reject(new TypeError('Network request failed')));
    await expect(reasonOf(client().mainData(0))).resolves.toBe('unreachable');
  });
});

describe('reading', () => {
  it('keeps the fields it knows and drops the rest, the public address included', async () => {
    serve(() => ({
      body: JSON.stringify({
        rid: 7,
        full_update: true,
        torrents: { a: { name: 'A', dlspeed: 5, state: 3, tracker: 'udp://x' } },
        torrents_removed: ['b'],
        categories: { Film: { name: 'Film', savePath: '/films' } },
        server_state: { dl_info_speed: 5, last_external_address_v4: '203.0.113.7' },
      }),
    }));
    await expect(client().mainData(6)).resolves.toEqual({
      rid: 7,
      full: true,
      torrents: { a: { name: 'A', dlspeed: 5 } },
      removedTorrents: ['b'],
      categories: { Film: '/films' },
      removedCategories: [],
      totals: { dl_info_speed: 5 },
    });
  });

  it('does not take something else for qBittorrent', async () => {
    serve(() => ({ body: '<html></html>' }));
    await expect(reasonOf(client().mainData(0))).resolves.toBe('notQbittorrent');
    serve(() => ({ body: '{}' }));
    await expect(reasonOf(client().mainData(0))).resolves.toBe('notQbittorrent');
  });

  it('reads the files with the pieces they cover', async () => {
    serve(() => ({
      body: '[{"index":4,"name":"a/b","size":9,"progress":0.5,"priority":1,"piece_range":[2,3]}]',
    }));
    await expect(client().files('a')).resolves.toEqual([
      { index: 4, name: 'a/b', size: 9, progress: 0.5, priority: 1, firstPiece: 2, lastPiece: 3 },
    ]);
  });

  it('waits for the content of a magnet link until the server has found it', async () => {
    const source = { kind: 'magnet', link: 'magnet:?xt=1' } as const;
    serve(() => ({ status: 202, body: '{"infohash_v1":"08"}' }));
    await expect(client().preview(source)).resolves.toBeNull();
    serve(() => ({
      body: '{"infohash_v1":"08","info":{"name":"Sintel","files":[{"path":"Sintel/a.mp4","length":7}]}}',
    }));
    await expect(client().preview(source)).resolves.toEqual({
      hash: '08',
      name: 'Sintel',
      files: [{ name: 'Sintel/a.mp4', size: 7 }],
    });
  });
});

describe('actions', () => {
  it('asks for what it says', async () => {
    serve(() => ({}));
    const server = client();
    await server.stop('a');
    await server.start('a');
    await server.recheck('a');
    await server.remove('a', false);
    await server.remove('a', true);
    await server.setAlternativeLimits(true);
    expect(calls.map(({ method, path, body }) => `${method} ${path} ${body}`)).toEqual([
      'POST torrents/stop hashes=a',
      'POST torrents/start hashes=a',
      'POST torrents/recheck hashes=a',
      'POST torrents/delete hashes=a&deleteFiles=false',
      'POST torrents/delete hashes=a&deleteFiles=true',
      'POST transfer/setSpeedLimitsMode mode=1',
    ]);
  });

  it('notices a torrent that was not added, in both ways the server says it', async () => {
    const torrent = {
      source: { kind: 'magnet', link: 'magnet:?xt=1' },
      category: '',
      start: true,
      skippedFiles: new Set<number>(),
    } as const;
    serve(() => ({ body: 'Fails.' }));
    await expect(reasonOf(client().add(torrent))).resolves.toBe('refused');
    serve(() => ({ status: 409 }));
    await expect(client().add(torrent)).rejects.toMatchObject({ reason: 'refused', detail: '409' });
  });
});

it('never puts the address or the password in an error', async () => {
  serve(() => Promise.reject(new TypeError('http://nas.local:8080 admin secret')));
  const error: unknown = await client()
    .connect()
    .catch((reason: unknown) => reason);
  expect(`${String(error)} ${JSON.stringify(error)}`).not.toMatch(/nas|admin|secret/);
});
