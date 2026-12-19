import { fireEvent, screen } from '@testing-library/react-native';

import { ServerError } from '@/api/errors';
import { renderScreen, seconds } from '@/testing/screen';
import { fakeClient, mainData } from '@/testing/session';
import { torrent } from '@/testing/torrents';

import { ListScreen } from './ListScreen';

const noop = () => {};
const list = <ListScreen onOpen={noop} onAdd={noop} onServer={noop} />;

function server() {
  const client = fakeClient();
  client.mainData.mockResolvedValue(
    mainData(
      {
        debian: torrent({ name: 'Debian' }),
        steel: torrent({ name: 'Tears of Steel', state: 'stoppedDL', dlspeed: 0 }),
        cosmos: torrent({ name: 'Cosmos Laundromat', state: 'missingFiles' }),
      },
      { totals: { free_space_on_disk: 449_000_000_000, dl_info_speed: 8_600_000 } },
    ),
  );
  return client;
}

beforeEach(() => jest.useFakeTimers({ now: 1_000_000_000 }));
afterEach(() => jest.useRealTimers());

it('says in words what the colours say', async () => {
  await renderScreen(list, { client: server() });
  expect(screen.getByLabelText(/^Debian\. 100 kB\/s, 5 s · 10 seeds\. .*50%$/)).toBeOnTheScreen();
  expect(screen.getByLabelText(/^Tears of Steel\. Stopped/)).toBeOnTheScreen();
  expect(
    screen.getByLabelText(/^Cosmos Laundromat\. Error, files missing from the disk/),
  ).toBeOnTheScreen();
  expect(screen.getByLabelText('Disk: 449 GB free')).toBeOnTheScreen();
  expect(screen.getByLabelText('Incoming: 8.6 MB/s')).toBeOnTheScreen();
});

it('filters', async () => {
  await renderScreen(list, { client: server() });
  await fireEvent.press(screen.getByRole('radio', { name: 'Issues, 1' }));
  expect(screen.getByLabelText(/^Cosmos/)).toBeOnTheScreen();
  expect(screen.queryByLabelText(/^Debian/)).toBeNull();

  await fireEvent.press(screen.getByRole('radio', { name: 'Active, 1' }));
  expect(screen.getByLabelText(/^Debian/)).toBeOnTheScreen();
  expect(screen.queryByLabelText(/^Cosmos/)).toBeNull();
});

it('pauses a torrent, and shows it paused only when it is', async () => {
  const { client } = await renderScreen(list, { client: server() });
  client.mainData.mockResolvedValue(mainData());
  await fireEvent.press(screen.getByRole('button', { name: 'Pause Debian' }));
  expect(client.stop).toHaveBeenCalledWith('debian');
  await seconds(1);
  expect(screen.getByRole('button', { name: 'Pause Debian' })).toBeDisabled();

  client.mainData.mockResolvedValue(mainData({ debian: { state: 'stoppedDL', dlspeed: 0 } }));
  await seconds(2);
  expect(screen.getByRole('button', { name: 'Resume Debian' })).toBeEnabled();
  expect(screen.getByText('Paused: Debian', { includeHiddenElements: true })).toBeOnTheScreen();
});

it('offers the check, not the resume, for a torrent whose files are missing', async () => {
  const { client } = await renderScreen(list, { client: server() });
  await fireEvent.press(screen.getByRole('button', { name: 'Check Cosmos Laundromat' }));
  expect(client.recheck).toHaveBeenCalledWith('cosmos');
});

it('turns the alternative limits on', async () => {
  const { client } = await renderScreen(list, { client: server() });
  const key = screen.getByRole('switch', { name: 'Alternative speed limits' });
  expect(key).not.toBeChecked();
  client.mainData.mockResolvedValue(mainData({}, { totals: { use_alt_speed_limits: true } }));
  await fireEvent.press(key);
  await seconds(1);
  expect(client.setAlternativeLimits).toHaveBeenCalledWith(true);
  expect(screen.getByRole('switch', { name: 'Alternative speed limits' })).toBeChecked();
  expect(screen.getByText('Reduced')).toBeOnTheScreen();
});

it('says why an action did not work', async () => {
  const { client } = await renderScreen(list, { client: server() });
  client.stop.mockRejectedValue(new ServerError('timeout'));
  await fireEvent.press(screen.getByRole('button', { name: 'Pause Debian' }));
  await seconds(0);
  expect(
    screen.getByText('The server takes too long', { includeHiddenElements: true }),
  ).toBeOnTheScreen();
  expect(screen.getByRole('button', { name: 'Pause Debian' })).toBeEnabled();
});

it('tells an empty list from one that has not arrived yet', async () => {
  const client = fakeClient();
  client.connect.mockReturnValue(new Promise(() => {}));
  const { session } = await renderScreen(list, { client });
  expect(session.getState().phase).toBe('connecting');
  expect(screen.queryByText('Nothing here yet')).toBeNull();
  expect(screen.getByRole('button', { name: 'Add' })).toBeDisabled();

  await screen.unmount();
  await renderScreen(list);
  expect(screen.getByText('Nothing here yet')).toBeOnTheScreen();
});
