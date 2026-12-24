# Cubitto

A phone app for your own [qBittorrent](https://www.qbittorrent.org) server, for iPhone and Android.

A progress bar fills from the left. A torrent does not: its pieces arrive in any order, and sometimes a few of them are nowhere to be found. Cubitto draws the pieces. A block is full when all of its pieces are on disk, and has an outline when nobody connected has one of them, so a download stuck at 86% shows what it is missing.

<p>
  <img src="docs/list.png" width="30%" alt="The list: each torrent has a strip of 32 blocks. One is downloading, one lost its files, one is stuck with a gap of outlined blocks.">
  <img src="docs/blocked.png" width="30%" alt="A torrent in detail: a map of 100 blocks, some full, some filled in part, some outlined because nobody has their pieces.">
  <img src="docs/offline.png" width="30%" alt="The server is not answering: four things to check, and below them the last saved state in grey.">
</p>

From the phone you can follow the downloads, pause and resume them, check the files on disk, remove a torrent with or without its files, add one from a magnet link or a `.torrent` file, and turn on the alternative speed limits. If the server goes off, you still see its last state and how old it is.

The interface is in English or Italian, light or dark, as the phone is set.

## Try it

It is not in the stores: you run it from here. You need Node 24 (`nvm use` picks it) and an iPhone simulator or an Android emulator.

```sh
npm install
npx expo start     # then press i for the iPhone simulator, a for the Android emulator
```

This opens the app in [Expo Go](https://expo.dev/go), with nothing to compile. On a real phone, Expo Go asks for a free Expo account.

To build the app itself, use `npm run ios` (needs Xcode) or `npm run android` (needs Android Studio). The first build takes several minutes and a few gigabytes.

If you have no qBittorrent at hand, this starts a throwaway one. Its log shows the password for the user `admin`:

```sh
docker run --rm -p 127.0.0.1:8080:8080 -e QBT_LEGAL_NOTICE=confirm \
  qbittorrentofficial/qbittorrent-nox:5.3.1-1
```

The address to write in the app is `localhost:8080` from the iPhone simulator and `10.0.2.2:8080` from the Android emulator. [Debian](https://www.debian.org/CD/torrent-cd/) and [Ubuntu](https://ubuntu.com/download/alternative-downloads) have torrents to try it with.

```sh
npm test               # rules, API client and screens, with no server
npm run test:server    # the API client against real qBittorrent servers, in Docker
npm run lint
npm run typecheck
```

## Connecting from outside home

qBittorrent has no relay, and neither does Cubitto: the app talks directly to the Web UI of your server, with nothing in between. So the phone needs a way to reach it.

- **At home**, the address on the local network is enough, such as `192.168.1.20:8080`.
- **From outside, use a VPN** such as [Tailscale](https://tailscale.com). Install it on the computer that runs qBittorrent and on the phone, then write the VPN address of that computer in Cubitto. The Web UI stays closed to the rest of the internet, and the VPN encrypts what plain HTTP does not.
- **Or put a proxy with HTTPS in front of qBittorrent**, as in [its official guide for NGINX](https://github.com/qbittorrent/qBittorrent/wiki/NGINX-Reverse-Proxy-for-Web-UI). An address with a path, such as `https://example.com/qbittorrent/`, works too. Keep in mind that the sign-in page is then open to everyone.
- **Do not open the port of the Web UI on your router.** Anyone could try passwords on it, and yours would travel unprotected.

Tested against a real qBittorrent, in the iPhone simulator and in the Android emulator: a full host name over HTTP, and HTTPS with a path. An address of the kind Tailscale gives, such as `100.64.0.10:8080`, was tested with a stand-in: in the emulator the app worked through it, in the simulator the test stopped at iOS letting the connection out. A real VPN on a real phone has not been tested yet.

## How it works

Expo and React Native, in strict TypeScript. There is no state library and no UI kit.

- [`src/domain`](src/domain) has the rules, as plain functions: how pieces become blocks, what state a torrent is in, how to read an address or a magnet link.
- [`src/api`](src/api) talks to qBittorrent, and knows which version can do what.
- [`src/session`](src/session) decides when to ask, keeps the list up to date and saves the last state.
- [`src/screens`](src/screens) and [`src/ui`](src/ui) are what you see, and [`src/app`](src/app) the routes between screens.

## Choices worth explaining

**A block never says more than it knows.** An Ubuntu image has about 25,000 pieces and the map has 100 blocks, so each one stands for some 250 pieces. A block fills in quarters, rounded down: 251 pieces out of 252 is three quarters. A single piece nobody has is enough to outline its block. With fewer pieces than blocks, one piece covers several blocks. All of this is in [`pieces.ts`](src/domain/pieces.ts).

**It asks only for what is on screen.** Every two seconds it asks the server what changed since the last time, in one request for all torrents. Pieces cost one or two requests for each torrent, so they are read only for the cards in view, at most three at a time, and only when that torrent moved. With the app in the background there are no requests at all.

**A button says it worked when the server does.** qBittorrent answers "OK" to a pause before pausing. The app waits to see the new state in the list before it says so.

**Older servers get less, and are told so.** Cubitto works with qBittorrent 5.0 and later. Seeing the contents of a magnet link before adding it, signing in with an API key and knowing which pieces nobody has need 5.2. The app looks at the version of the Web API once, in [`versions.ts`](src/api/versions.ts), and where something is missing the screen says which version has it.

**The password is only in the phone's keychain.** It is not in the logs, where a lint rule forbids writing at all, nor in the last state saved on the phone, which is an ordinary file with the names of your torrents. With qBittorrent 5.2 you can use an API key instead, and revoke it without changing the password.

**An error says what to do.** qBittorrent answers "401 Unauthorized" to a wrong password, but also when it does not like the address, for example through a proxy on another port. Retyping a password that is right would not help, so the app makes one more request to tell the two apart.

**It speaks to nobody else.** No statistics, no crash reports, no server of mine. On Android the only permission is the internet. On iPhone it asks for the local network, because your server is there.

## HTTP

Most home servers have a plain `http://` address, so the app accepts it, and it has to declare it to both systems: `NSAllowsArbitraryLoads` on iPhone, `usesCleartextTraffic` on Android. iPhone has a narrower setting for local networks, but it would leave out full host names, which is what a VPN such as Tailscale gives to your computers.

With HTTP, whoever is on the same network can read the password and everything else. The connection screen says it. It is acceptable on your own Wi-Fi or inside a VPN, not on the Wi-Fi of a hotel.

With HTTPS the phone must trust the certificate. A self-signed one is refused, and the app has no switch to accept it.

## Limits

- One server at a time. You can change it, but not keep two.
- No notifications: with the app closed, nothing tells you that a download is over.
- The app does not change the priority of files already added, categories or any setting of qBittorrent besides the alternative limits.
- When a torrent has an error, qBittorrent does not give the reason with it, only in its log. The app does not read the log: it sends you there.
- If qBittorrent runs in Docker, publish the same port it listens on inside: it refuses requests that carry another one.
- After you sign in, the phone may offer to save the password in its own password manager. That is the system, not Cubitto.
- It is portrait only, and drawn for phones.
- It was tested in the iPhone simulator (iOS 27) and in the Android emulator (Android 16), and by hand on an iPhone (iOS 27.2.1) on a home Wi-Fi. It has not been tried on a real Android phone.

## Credits

The typefaces are [Archivo](https://github.com/Omnibus-Type/Archivo) and [IBM Plex Mono](https://github.com/IBM/plex), both under the SIL Open Font License. Icons and logo were drawn for this app. The films in the screenshots are the open movies of the [Blender Foundation](https://studio.blender.org/films/).

Cubitto is not part of the qBittorrent project.

## License

MIT. Made by [Ennio Cecco](https://www.enniocecco.it).
