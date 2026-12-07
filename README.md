# PhotoDock

Organize your phone photos from your computer and free up space safely.

The project is two apps that talk over your home Wi‑Fi:

- **Desktop** (Electron + React): receives the photos, stores them in order and shows the library.
- **Mobile** (React Native + Expo): sends the photos and only deletes them from the phone once the
  computer confirms the copy is identical.

> Status: **phase 3 (showcase) in progress**. The phone pairs with the computer by scanning a QR code, sends
> new photos and videos, and deletes from the phone only what the computer has re-checked.

## How it works

```
Phone                                   Computer
─────                                   ────────
Gallery → Selection + hash → Queue ──HTTP (local network)──▶ Local server → SQLite index → UI
   ▲                                                              │
   └── Free up space ◀──────────── hash verified ───────── Verification
```

1. The computer starts a local HTTP server and shows a QR code with its IP, port and a secret token.
2. The phone scans the QR code and introduces itself (`POST /api/v1/hello` with the token).
3. The phone hashes each photo (SHA‑256) and asks which ones the computer already has.
4. It streams the missing ones. The computer writes each file to a temporary folder, checks the hash,
   moves it to `Year/Month/` (date from EXIF, then the phone, then today) and reads it back again.
5. To free up space, the computer re-reads every stored copy from disk. The phone deletes only the
   items confirmed in that moment, and the phone's own confirmation dialog asks once more.

Photos are stored in `Pictures/PhotoDock` and the index (SQLite) in the app's data folder, never in
this repository.

## Features

- **Import over Wi‑Fi** with QR pairing, resumable, skipping what the computer already has, three files
  at a time.
- **Safe free-up:** the phone deletes only what the computer has just re-read and confirmed.
- **Library by month** with thumbnails (the OS thumbnailer on Windows and macOS, so HEIC and videos work
  where the system has the codecs) and a full-screen viewer.
- **Similar photos:** a 128-bit difference hash finds re-saved copies anywhere and bursts taken minutes
  apart; extra copies go to the system trash, never deleted outright.
- **Offline map:** photos with GPS appear as bubbles on a Natural Earth world map drawn locally, so
  your locations never leave your computer.
- **Review mode:** go through the library one photo at a time with the keyboard (K keep, D discard,
  F favorite, Z undo). Discarded photos wait in a pile until you send them to the system trash.
- **Albums and suggested events:** albums point at photos without copying them. Events are suggested
  from time gaps (the days of a trip away from home are joined) and named with the country, offline.
- **Export an album** to an ordinary folder; every copy is checked against the original's hash.

## Structure

```
apps/
  desktop/   Desktop app (Electron + Vite + React + Fastify)
  mobile/    Mobile app (Expo + React Native)
packages/
  shared/    Protocol and types shared by both apps (with tests)
```

## Download

Installers for Windows, macOS and Linux are built by GitHub Actions (workflow **Installers**): open the
latest run and download the file for your system from **Artifacts**. They are not signed yet, so the
first launch shows a warning: on Windows choose **More info → Run anyway**; on macOS right-click the
app and choose **Open**.

## Requirements

- [Node.js](https://nodejs.org/) 22 or newer
- [pnpm](https://pnpm.io/installation) 10 (`npm install -g pnpm`)
- On the phone: the **Expo Go** app (Play Store or App Store) to try it without building

## Getting started

```bash
pnpm install
```

**Computer:**

```bash
pnpm dev:desktop
```

The first time, Windows or macOS will ask whether to allow network connections for the app: allow it
on **private networks**, otherwise the phone cannot connect.

**Phone** (in another terminal):

```bash
pnpm dev:mobile
```

Scan the QR code shown in the terminal with Expo Go. In the app, tap **Scan QR code** and point it at
the QR code in the desktop window. The phone should show “Connected to …” and appear under
“Connected phones” on the computer.

> **If Expo Go is not enough.** Expo Go uses its own permissions and settings, not the ones in
> `app.json` (for example, keeping the GPS location in photos on Android). If photo access is limited
> or something behaves differently, build the app once with `npx expo run:android` (needs Android
> Studio) or `npx expo run:ios` (needs a Mac with Xcode), from `apps/mobile`.

## Scripts

| Command | What it does |
| --- | --- |
| `pnpm dev:desktop` | Starts the desktop app in development mode |
| `pnpm dev:mobile` | Starts the Expo dev server for the phone |
| `pnpm build:desktop` | Builds the desktop app into `apps/desktop/out` |
| `pnpm package:desktop` | Builds the installer for the current system into `apps/desktop/dist` |
| `pnpm test` | Runs every unit test (Vitest) |
| `pnpm e2e` | Starts the built app and drives it with a simulated phone (run `pnpm build:desktop` first) |
| `pnpm typecheck` | Type-checks the whole monorepo |

## Security

- The server only accepts requests carrying the QR token, which changes every time the app starts.
- Only the local network is used; no port is exposed to the internet.
- Nothing is deleted from the phone without a fresh hash check on the computer.

## Roadmap

- [x] **Phase 0 · Foundations:** monorepo, QR pairing, CI.
- [x] **Phase 1 · MVP:** resumable import, `Year/Month` library, SQLite, thumbnails, exact duplicates,
      verification and safe deletion.
- [x] **Phase 2 · Better organization:** ~~near-duplicates~~, ~~map by place~~, ~~review~~, ~~events and albums~~.
- [ ] **Phase 3 · Showcase:** ~~installers~~, ~~E2E tests~~, metrics and a demo video.
- [ ] **Phase 4 · Extras:** USB import for Android, local AI search, backup to an external drive.

## License

[MIT](LICENSE)
