import { fireEvent, screen } from '@testing-library/react-native';

import type { TorrentFile } from '@/api/types';
import { renderScreen, seconds } from '@/testing/screen';
import { fakeClient, mainData } from '@/testing/session';
import { torrent } from '@/testing/torrents';

import { DetailScreen } from './DetailScreen';

const file = (changes: Partial<TorrentFile>): TorrentFile => ({
  index: 0,
  name: 'Sintel/Sintel.mp4',
  size: 100_000_000,
  progress: 0.5,
  priority: 1,
  firstPiece: 0,
  lastPiece: 9,
  ...changes,
});

function server(changes: Parameters<typeof torrent>[0] = {}) {
  const client = fakeClient();
  client.mainData.mockResolvedValue(
    mainData({ s: torrent({ hash: 's', name: 'Sintel', ...changes }) }),
  );
  client.properties.mockResolvedValue({ save_path: '/downloads', dl_speed_avg: 70_000 });
  client.files.mockResolvedValue([
    file({}),
    file({ index: 1, name: 'Sintel/Sintel.en.srt', size: 1_000, progress: 1 }),
    file({ index: 2, name: 'Sintel/poster.jpg', size: 2_000, priority: 0, progress: 0 }),
  ]);
  return client;
}

const onClose = jest.fn();
const detail = <DetailScreen hash="s" onClose={onClose} />;

beforeEach(() => {
  jest.useFakeTimers({ now: 1_000_000_000 });
  onClose.mockClear();
});
afterEach(() => jest.useRealTimers());

it('shows the pieces, the numbers and the files', async () => {
  const client = server();
  client.pieceStates.mockResolvedValue([2, 2, 1, 0]);
  await renderScreen(detail, { client });
  await seconds(2);
  expect(screen.getByLabelText('Piece map: 2 of 4 pieces on disk')).toBeOnTheScreen();
  expect(screen.getByText('Arriving')).toBeOnTheScreen();
  expect(screen.getByLabelText('Sintel.mp4, 100 MB, 50%')).toBeOnTheScreen();
  expect(screen.getByLabelText('poster.jpg, 2 kB · Not downloaded')).toBeOnTheScreen();
  expect(screen.getByText('1 left out')).toBeOnTheScreen();
});

it.each([
  [320, 'Each block is about 3 pieces'],
  [120, null],
])('says what a block stands for: %i pieces', async (total, text) => {
  const client = server();
  client.pieceStates.mockResolvedValue(new Array(total).fill(2));
  await renderScreen(detail, { client });
  await seconds(2);
  if (text) expect(screen.getByText(text)).toBeOnTheScreen();
  else expect(screen.queryByText(/^Each block/)).toBeNull();
});

it('does not count the files of a magnet link before it knows them', async () => {
  const client = server({ state: 'metaDL', size: 0, progress: 0 });
  client.files.mockResolvedValue([]);
  await renderScreen(detail, { client });
  await seconds(2);
  expect(screen.getByText('Files')).toBeOnTheScreen();
  expect(screen.getByText('Reading the files…')).toBeOnTheScreen();
});

it('says that nobody has some pieces', async () => {
  const client = server({ state: 'stalledDL', dlspeed: 0, availability: 0.5 });
  client.pieceStates.mockResolvedValue([2, 2, 0, 0]);
  client.pieceAvailability.mockResolvedValue([1, 1, 0, 0]);
  await renderScreen(detail, { client });
  await seconds(2);
  expect(screen.getByText('Nobody has 2 pieces')).toBeOnTheScreen();
  expect(screen.getByText('2 with no source')).toBeOnTheScreen();
});

it('says so also when the server does not tell which ones', async () => {
  const client = server({ state: 'stalledDL', dlspeed: 0, availability: 0.5 });
  client.connect.mockResolvedValue([2, 11, 2]);
  await renderScreen(detail, { client });
  await seconds(2);
  expect(screen.getByText('Nobody has some pieces')).toBeOnTheScreen();
  expect(screen.getByText(/Before version 5\.2, qBittorrent does not say/)).toBeOnTheScreen();
  expect(client.pieceAvailability).not.toHaveBeenCalled();
});

it('offers only the check when the files are missing', async () => {
  const { client } = await renderScreen(detail, { client: server({ state: 'missingFiles' }) });
  await seconds(0);
  expect(screen.getByText(/They are no longer in \/downloads on nas\.local/)).toBeOnTheScreen();
  expect(screen.getByLabelText('Sintel.mp4, Missing from the disk')).toBeOnTheScreen();
  expect(screen.queryByRole('button', { name: 'Pause' })).toBeNull();
  await fireEvent.press(screen.getByRole('button', { name: 'Check' }));
  expect(client.recheck).toHaveBeenCalledWith('s');
});

it.each([
  ['Remove, keep the files', false],
  ['Delete the files too · 500 kB', true],
])('removes after asking: %s', async (choice, deleteFiles) => {
  const { client } = await renderScreen(detail, { client: server() });
  await fireEvent.press(screen.getByRole('button', { name: 'Remove the torrent' }));
  expect(screen.getByText('Remove Sintel?')).toBeOnTheScreen();
  expect(client.remove).not.toHaveBeenCalled();

  client.mainData.mockResolvedValue(mainData({}, { removedTorrents: ['s'] }));
  await fireEvent.press(screen.getByRole('button', { name: choice }));
  await seconds(1);
  expect(client.remove).toHaveBeenCalledWith('s', deleteFiles);
  expect(onClose).toHaveBeenCalledTimes(1);
});

it('does nothing when the removal is cancelled', async () => {
  const { client } = await renderScreen(detail, { client: server() });
  await fireEvent.press(screen.getByRole('button', { name: 'Remove the torrent' }));
  await fireEvent.press(screen.getByRole('button', { name: 'Cancel' }));
  expect(screen.queryByText('Remove Sintel?')).toBeNull();
  expect(client.remove).not.toHaveBeenCalled();
});

it('stays readable, but still, when the server goes away', async () => {
  const { client } = await renderScreen(detail, { client: server() });
  client.mainData.mockRejectedValue(new Error('off'));
  await seconds(6);
  expect(screen.getByText('nas.local:8080 is not answering')).toBeOnTheScreen();
  expect(screen.getByText('Sintel')).toBeOnTheScreen();
  expect(screen.getByRole('button', { name: 'Pause' })).toBeDisabled();
  expect(screen.getByRole('button', { name: 'Remove the torrent' })).toBeDisabled();
});

it('says when the torrent was removed from somewhere else', async () => {
  const { client } = await renderScreen(detail, { client: server() });
  client.mainData.mockResolvedValue(mainData({}, { removedTorrents: ['s'] }));
  await seconds(3);
  expect(screen.getByText('This torrent is no longer on the server')).toBeOnTheScreen();
  expect(onClose).not.toHaveBeenCalled();
});
