import { fireEvent, screen } from '@testing-library/react-native';
import * as Clipboard from 'expo-clipboard';

import { ServerError } from '@/api/errors';
import type { TorrentPreview } from '@/api/types';
import { renderScreen, seconds } from '@/testing/screen';
import { fakeClient, mainData } from '@/testing/session';
import { torrent } from '@/testing/torrents';

import { AddScreen } from './AddScreen';

jest.mock('expo-clipboard', () => ({ getStringAsync: jest.fn() }));
const clipboard = jest.mocked(Clipboard.getStringAsync);

const link = `magnet:?xt=urn:btih:${'a'.repeat(40)}&dn=Sintel`;
const sintel: TorrentPreview = {
  hash: 'a'.repeat(40),
  name: 'Sintel',
  files: [
    { name: 'Sintel/Sintel.mp4', size: 129_000_000 },
    { name: 'Sintel/Sintel.de.srt', size: 1_000 },
    { name: 'Sintel/Sintel.en.srt', size: 1_000 },
  ],
};

function server() {
  const client = fakeClient();
  client.mainData.mockResolvedValue(
    mainData({}, { categories: { Film: 'film' }, totals: { free_space_on_disk: 449_000_000_000 } }),
  );
  client.saveSettings.mockResolvedValue({ defaultPath: '/downloads', categoryFolders: true });
  client.preview.mockResolvedValue(sintel);
  client.add.mockResolvedValue(undefined);
  return client;
}

const onClose = jest.fn();
const add = <AddScreen onClose={onClose} pickFile={async () => ({ name: 's.torrent', content })} />;
const content = new Blob(['d4:infoe']);

const submit = () => screen.getByRole('button', { name: 'Add to nas.local' });
async function paste(text: string) {
  clipboard.mockResolvedValue(text);
  await fireEvent.press(screen.getByRole('button', { name: 'Paste from the clipboard' }));
  await seconds(0);
}

beforeEach(() => {
  jest.useFakeTimers({ now: 1_000_000_000 });
  onClose.mockClear();
});
afterEach(() => jest.useRealTimers());

it('adds a magnet link with only the files that were chosen', async () => {
  const { client } = await renderScreen(add, { client: server() });
  expect(submit()).toBeDisabled();
  await paste(link);
  await seconds(0);
  expect(screen.getByText('129 MB · 3 files')).toBeOnTheScreen();

  await fireEvent.press(screen.getByRole('checkbox', { name: /^Subtitles/ }));
  expect(screen.getByRole('checkbox', { name: /^Subtitles/ })).not.toBeChecked();
  await fireEvent.press(screen.getByRole('switch', { name: 'Start now' }));
  await fireEvent.press(submit());
  await seconds(0);
  expect(client.add).toHaveBeenCalledWith({
    source: { kind: 'magnet', link },
    category: '',
    start: false,
    skippedFiles: new Set([1, 2]),
  });
  expect(onClose).toHaveBeenCalledTimes(1);
});

it('does not wait for the contents of a magnet link', async () => {
  const client = server();
  client.preview.mockResolvedValue(null);
  await renderScreen(add, { client });
  await paste(link);
  expect(screen.getByText('Sintel')).toBeOnTheScreen();
  expect(screen.getByText(/Looking for the contents on the network/)).toBeOnTheScreen();
  expect(submit()).toBeEnabled();

  client.preview.mockResolvedValue(sintel);
  await seconds(2);
  expect(screen.getByText('129 MB · 3 files')).toBeOnTheScreen();
});

it('refuses to add a torrent without any file', async () => {
  await renderScreen(add, { client: server() });
  await paste(link);
  await seconds(0);
  await fireEvent.press(screen.getByRole('checkbox', { name: /^Subtitles/ }));
  await fireEvent.press(screen.getByRole('checkbox', { name: /^Sintel\.mp4/ }));
  expect(screen.getByText('Choose at least one file.')).toBeOnTheScreen();
  expect(submit()).toBeDisabled();
});

it('shows where a category puts the files', async () => {
  const { client } = await renderScreen(add, { client: server() });
  expect(screen.getByText('/downloads')).toBeOnTheScreen();
  expect(screen.getByText('449 GB free on the disk')).toBeOnTheScreen();
  await fireEvent.press(screen.getByRole('button', { name: 'Category: None' }));
  await fireEvent.press(screen.getByRole('radio', { name: 'Film' }));
  expect(screen.getByText('/downloads/film')).toBeOnTheScreen();
  await paste(link);
  await fireEvent.press(submit());
  await seconds(0);
  expect(client.add).toHaveBeenCalledWith(expect.objectContaining({ category: 'Film' }));
});

it('adds a file from the phone', async () => {
  const { client } = await renderScreen(add, { client: server() });
  await fireEvent.press(screen.getByRole('radio', { name: '.torrent file' }));
  await fireEvent.press(screen.getByRole('button', { name: /^Choose a \.torrent file/ }));
  await seconds(0);
  expect(client.preview).toHaveBeenCalledWith({ kind: 'file', name: 's.torrent', content });
  expect(screen.getByText('Sintel')).toBeOnTheScreen();
  expect(submit()).toBeEnabled();
});

it('does without the name of the file when the phone does not tell it', async () => {
  const pickFile = async () => ({ name: null, content });
  const { client } = await renderScreen(<AddScreen onClose={onClose} pickFile={pickFile} />, {
    client: server(),
  });
  await fireEvent.press(screen.getByRole('radio', { name: '.torrent file' }));
  await fireEvent.press(screen.getByRole('button', { name: /^Choose a \.torrent file/ }));
  await seconds(0);
  expect(client.preview).toHaveBeenCalledWith({ kind: 'file', name: 'file.torrent', content });
  expect(screen.getByRole('button', { name: /^File chosen/ })).toBeOnTheScreen();
});

it('says when the file is not a torrent', async () => {
  const client = server();
  client.preview.mockRejectedValue(new ServerError('refused'));
  await renderScreen(add, { client });
  await fireEvent.press(screen.getByRole('radio', { name: '.torrent file' }));
  await fireEvent.press(screen.getByRole('button', { name: /^Choose a \.torrent file/ }));
  await seconds(0);
  expect(screen.getByText('qBittorrent cannot read this file as a torrent.')).toBeOnTheScreen();
  expect(submit()).toBeDisabled();
});

it('adds without a preview on the versions that do not have it', async () => {
  const client = server();
  client.connect.mockResolvedValue([2, 11, 2]);
  await renderScreen(add, { client });
  await paste(link);
  expect(screen.getByText(/Before version 5\.2/)).toBeOnTheScreen();
  expect(client.preview).not.toHaveBeenCalled();
  expect(submit()).toBeEnabled();
});

it('recognises a torrent that is already there', async () => {
  const client = server();
  client.mainData.mockResolvedValue(mainData({ [sintel.hash]: torrent({ name: 'Sintel' }) }));
  await renderScreen(add, { client });
  await paste(link);
  await seconds(0);
  expect(screen.getByText('This torrent is already in the list.')).toBeOnTheScreen();
  expect(submit()).toBeDisabled();
});

it('pastes only magnet links, and explains what a wrong one is', async () => {
  await renderScreen(add, { client: server() });
  await paste('a shopping list');
  expect(screen.getByLabelText('Magnet address')).toHaveDisplayValue('');
  await fireEvent.changeText(screen.getByLabelText('Magnet address'), 'http://example.org');
  expect(screen.getByText(/This is not a magnet link/)).toBeOnTheScreen();
  expect(submit()).toBeDisabled();
});
