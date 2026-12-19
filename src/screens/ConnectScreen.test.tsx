import { fireEvent, screen } from '@testing-library/react-native';

import { ServerError } from '@/api/errors';
import { renderScreen, seconds } from '@/testing/screen';
import { fakeClient, fakeStorage, profile } from '@/testing/session';

import { ConnectScreen } from './ConnectScreen';

const onConnected = jest.fn();
const connect = <ConnectScreen onConnected={onConnected} />;
const firstTime = () => ({ client: fakeClient(), storage: fakeStorage(null) });

async function fillIn(address = 'nas.local:8080') {
  await fireEvent.changeText(screen.getByLabelText('Host and port'), address);
  await fireEvent.changeText(screen.getByLabelText('User'), 'admin');
  await fireEvent.changeText(screen.getByLabelText('Password'), 'secret');
}
async function submit() {
  await fireEvent.press(screen.getByRole('button', { name: 'Check and connect' }));
  await seconds(0);
}

beforeEach(() => {
  jest.useFakeTimers({ now: 1_000_000_000 });
  onConnected.mockClear();
});
afterEach(() => jest.useRealTimers());

it('connects, and only then keeps the credentials', async () => {
  const { storage } = await renderScreen(connect, firstTime());
  await fillIn();
  expect(storage.saveProfile).not.toHaveBeenCalled();
  await submit();
  expect(storage.saveProfile).toHaveBeenCalledWith(profile);
  expect(onConnected).toHaveBeenCalledTimes(1);
});

it('connects with an API key', async () => {
  const { storage } = await renderScreen(connect, firstTime());
  await fireEvent.changeText(screen.getByLabelText('Host and port'), 'nas.local:8080');
  await fireEvent.press(screen.getByRole('radio', { name: 'API key' }));
  await fireEvent.changeText(screen.getByPlaceholderText('qbt_…'), ' qbt_123 ');
  await submit();
  expect(storage.saveProfile).toHaveBeenCalledWith({
    address: profile.address,
    credentials: { kind: 'apiKey', key: 'qbt_123' },
  });
});

it('reads the protocol from an address pasted from the browser', async () => {
  await renderScreen(connect, firstTime());
  expect(screen.getByRole('radio', { name: 'HTTP' })).toBeChecked();
  await fireEvent.changeText(screen.getByLabelText('Host and port'), 'https://nas.example/qbt/');
  expect(screen.getByRole('radio', { name: 'HTTPS' })).toBeChecked();
  expect(screen.getByLabelText('Host and port')).toHaveDisplayValue('nas.example/qbt');
  expect(screen.queryByText(/With HTTP/)).toBeNull();
});

it.each([
  ['credentials', 'Access denied'],
  ['banned', 'The server is ignoring this phone'],
  ['timeout', 'The server takes too long'],
  ['unsupported', 'This qBittorrent is too old'],
  ['addressRefused', 'qBittorrent refuses this address'],
] as const)('explains a failure: %s', async (reason, title) => {
  const { client, storage } = await renderScreen(connect, firstTime());
  client.connect.mockRejectedValue(new ServerError(reason));
  await fillIn();
  await submit();
  expect(screen.getByRole('alert')).toHaveTextContent(title, { exact: false });
  expect(storage.saveProfile).not.toHaveBeenCalled();
  expect(onConnected).not.toHaveBeenCalled();
});

it('speaks of the certificate only to who uses HTTPS', async () => {
  const { client } = await renderScreen(connect, firstTime());
  client.connect.mockRejectedValue(new ServerError('unreachable'));
  await fillIn();
  await submit();
  await seconds(1); // It tries twice.
  expect(screen.getByRole('alert')).not.toHaveTextContent(/certificate/);
  await fillIn('https://nas.example/qbt/');
  await submit();
  await seconds(1);
  expect(screen.getByRole('alert')).toHaveTextContent(/certificate/);
});

it.each([
  ['nas.local', 'https://nas.local/api/v2/auth/login', 'write that address here'],
  ['nas.local', 'https://nas.local/', 'try with HTTPS'],
  ['https://nas.local', 'https://sign-in.local/', 'Another page answers'],
])('says where %s sends the app', async (address, location, text) => {
  const { client } = await renderScreen(connect, firstTime());
  client.connect.mockRejectedValue(new ServerError('redirected', location));
  await fillIn(address);
  await submit();
  expect(screen.getByRole('alert')).toHaveTextContent(text, { exact: false });
});

it('suggests the port when it was not written', async () => {
  const { client } = await renderScreen(connect, firstTime());
  client.connect.mockRejectedValue(new ServerError('notQbittorrent'));
  await fillIn('nas.local');
  await submit();
  expect(screen.getByText(/Is the port missing\?/)).toBeOnTheScreen();
  // With HTTPS there is a proxy, and it is normal not to have it.
  await fillIn('https://nas.example/qbt/');
  await submit();
  expect(screen.queryByText(/Is the port missing\?/)).toBeNull();
});

it('does not bother the server with a form to complete', async () => {
  const { client } = await renderScreen(connect, firstTime());
  await submit();
  expect(screen.getByText('Check the address')).toBeOnTheScreen();
  await fireEvent.changeText(screen.getByLabelText('Host and port'), 'nas.local:8080');
  await submit();
  expect(screen.getByText(/^Fill in the user name/)).toBeOnTheScreen();
  expect(client.connect).not.toHaveBeenCalled();
});

it('says when the phone cannot keep the credentials', async () => {
  const options = firstTime();
  options.storage.saveProfile.mockRejectedValue(new Error('locked'));
  await renderScreen(connect, options);
  await fillIn();
  await submit();
  expect(screen.getByText('The keychain did not save the credentials')).toBeOnTheScreen();
});

it('never shows the password by itself', async () => {
  await renderScreen(connect, firstTime());
  expect(screen.getByLabelText('Password')).toHaveProp('secureTextEntry', true);
  await fireEvent.press(screen.getByRole('button', { name: 'Show the password' }));
  expect(screen.getByLabelText('Password')).toHaveProp('secureTextEntry', false);
});

it('changes a server without giving its password back', async () => {
  await renderScreen(connect);
  expect(screen.getByLabelText('Host and port')).toHaveDisplayValue('nas.local:8080');
  expect(screen.getByLabelText('User')).toHaveDisplayValue('admin');
  expect(screen.getByLabelText('Password')).toHaveDisplayValue('');
});
