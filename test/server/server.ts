import { execFileSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';

/** What scripts/server-test.mjs says about each server it started. */
export type Server = { name: string; url: string; password: string };

export function readServer(value: string | undefined): Server {
  if (!value) throw new Error('Run these tests with: npm run test:server');
  return JSON.parse(value) as Server;
}

export const docker = (...args: string[]) =>
  execFileSync('docker', args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();

export const addressInside = (server: Server) =>
  docker(
    'inspect',
    '--format',
    '{{range .NetworkSettings.Networks}}{{.IPAddress}}{{end}}',
    server.name,
  );

/** Puts files in the folder where the server saves its downloads. */
export function copyToDownloads(server: Server, files: { name: string; content: Buffer }[]): void {
  const folder = mkdtempSync(join(tmpdir(), 'cubitto-'));
  try {
    for (const file of files) {
      const path = join(folder, file.name);
      mkdirSync(dirname(path), { recursive: true });
      writeFileSync(path, file.content);
    }
    docker('cp', `${folder}/.`, `${server.name}:/downloads`);
    docker('exec', server.name, 'chmod', '-R', 'a+rwX', '/downloads');
  } finally {
    rmSync(folder, { recursive: true });
  }
}

/** The calls the tests need to prepare a server, which the app does not make. */
export async function admin(server: Server) {
  const call = async (path: string, form: Record<string, string>, cookie = '') => {
    const response = await fetch(`${server.url}/api/v2/${path}`, {
      method: 'POST',
      body: new URLSearchParams(form),
      headers: cookie ? { cookie } : {},
    });
    if (!response.ok) throw new Error(`${path}: ${response.status} ${await response.text()}`);
    return response;
  };
  const login = await call('auth/login', { username: 'admin', password: server.password });
  const cookie = login.headers.get('set-cookie')?.split(';')[0] ?? '';
  return {
    post: async (path: string, form: Record<string, string> = {}) =>
      (await call(path, form, cookie)).text(),
    setPreferences: (preferences: object) =>
      call('app/setPreferences', { json: JSON.stringify(preferences) }, cookie),
  };
}

export async function until<T>(
  what: string,
  read: () => Promise<T | null | undefined | false>,
  seconds = 40,
): Promise<T> {
  const end = Date.now() + seconds * 1000;
  while (Date.now() < end) {
    const value = await read();
    if (value) return value;
    await new Promise((resolve) => setTimeout(resolve, 300));
  }
  throw new Error(`Still waiting for: ${what}`);
}
