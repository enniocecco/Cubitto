import { fireEvent, screen } from '@testing-library/react-native';
import { Platform } from 'react-native';

import { ServerError, type FailureReason } from '@/api/errors';
import { emptyLibrary } from '@/domain/library';
import { uniformMap } from '@/domain/pieces';
import { useSessionState } from '@/session/react';
import { renderScreen, seconds } from '@/testing/screen';
import { fakeClient, fakeStorage, mainData, profile } from '@/testing/session';
import { torrent } from '@/testing/torrents';

import { OfflineScreen } from './OfflineScreen';

const now = 1_000_000_000;
const onServer = jest.fn();

function WhenOffline() {
  const address = useSessionState((state) => state.address);
  const failure = useSessionState((state) => state.failure);
  return address && failure ? (
    <OfflineScreen address={address} failure={failure} onServer={onServer} />
  ) : null;
}

async function offline(reason: FailureReason, saved = profile) {
  const client = fakeClient();
  client.connect.mockRejectedValue(new ServerError(reason));
  const storage = fakeStorage(saved, {
    savedAt: now - 12 * 60_000,
    library: { ...emptyLibrary, torrents: new Map([['a1', torrent({ name: 'Debian' })]]) },
    pieces: new Map([['a1', uniformMap('empty')]]),
  });
  const rendered = await renderScreen(<WhenOffline />, { client, storage });
  await seconds(2);
  return rendered;
}

beforeEach(() => jest.useFakeTimers({ now }));
afterEach(() => jest.useRealTimers());

it('says what to check, and what was there the last time', async () => {
  await offline('timeout');
  expect(screen.getByText('nas.local:8080 is not answering')).toBeOnTheScreen();
  expect(screen.getByText('Timed out after 8 s · last contact 12 min ago')).toBeOnTheScreen();
  expect(screen.getByText('Is the qBittorrent Web UI on, on port 8080?')).toBeOnTheScreen();
  expect(screen.getByText('Is the address of the server still nas.local?')).toBeOnTheScreen();
  expect(screen.getByText('Debian')).toBeOnTheScreen();
  expect(Platform.OS).toBe('ios');
  expect(screen.getByText(/May Cubitto use the local network\?/)).toBeOnTheScreen();
});

it('tries again when asked, and by itself', async () => {
  const { client, session } = await offline('unreachable');
  client.connect.mockClear();
  await fireEvent.press(screen.getByRole('button', { name: 'Try again now' }));
  expect(client.connect).toHaveBeenCalledTimes(1);
  // The refusal came at once, but whoever pressed the key has to see it at work.
  expect(screen.getByRole('button', { name: 'Trying nas.local…' })).toBeBusy();
  await seconds(1);
  expect(screen.getByRole('button', { name: 'Try again now' })).toBeEnabled();
  await seconds(10);
  expect(client.connect).toHaveBeenCalledTimes(2);

  client.connect.mockResolvedValue([2, 16, 2]);
  client.mainData.mockResolvedValue(mainData());
  await seconds(10);
  expect(session.getState().phase).toBe('online');
});

it('does not insist with a password that is refused', async () => {
  const { client } = await offline('credentials');
  expect(screen.getByText('nas.local:8080 does not let the app in')).toBeOnTheScreen();
  expect(screen.queryByText(/Web UI on/)).toBeNull();
  client.connect.mockClear();
  await seconds(120);
  expect(client.connect).not.toHaveBeenCalled();
  await fireEvent.press(screen.getByRole('button', { name: 'Update the access' }));
  expect(onServer).toHaveBeenCalledTimes(1);
});

it('speaks of the API key to those who use one', async () => {
  await offline('credentials', { ...profile, credentials: { kind: 'apiKey', key: 'qbt_old' } });
  expect(screen.getByText(/^The API key is wrong/)).toBeOnTheScreen();
  expect(screen.queryByText(/password/)).toBeNull();
});
