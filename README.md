# PhotoDock

Organize your phone photos from your computer and free up space safely.

The project is two apps that talk over your home Wi‑Fi:

- **Desktop** (Electron + React): receives the photos, stores them in order and shows the library.
- **Mobile** (React Native + Expo): sends the photos and only deletes them from the phone once the
  computer confirms the copy is identical.

> Status: **phase 0 (foundations)**. The phone already pairs with the computer by scanning a QR code.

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
3. *(Phase 1)* The phone sends each photo with its SHA‑256 hash; the computer stores it under
   `Year/Month/`, recomputes the hash and, if it matches, allows the phone to delete it.

## Structure

```
apps/
  desktop/   Desktop app (Electron + Vite + React + Fastify)
  mobile/    Mobile app (Expo + React Native)
packages/
  shared/    Protocol and types shared by both apps (with tests)
```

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

## Scripts

| Command | What it does |
| --- | --- |
| `pnpm dev:desktop` | Starts the desktop app in development mode |
| `pnpm dev:mobile` | Starts the Expo dev server for the phone |
| `pnpm build:desktop` | Builds the desktop app into `apps/desktop/out` |
| `pnpm test` | Runs every test (Vitest) |
| `pnpm typecheck` | Type-checks the whole monorepo |

## Security

- The server only accepts requests carrying the QR token, which changes every time the app starts.
- Only the local network is used; no port is exposed to the internet.
- Nothing is deleted from the phone without a hash check on the computer *(phase 1)*.

## Roadmap

- [x] **Phase 0 · Foundations:** monorepo, QR pairing, CI.
- [ ] **Phase 1 · MVP:** resumable import, `Year/Month` library, SQLite, thumbnails, exact duplicates,
      verification and safe deletion.
- [ ] **Phase 2 · Better organization:** near-duplicates, map by place, events and albums.
- [ ] **Phase 3 · Showcase:** installers, E2E tests, metrics and a demo video.
- [ ] **Phase 4 · Extras:** USB import for Android, local AI search, backup to an external drive.

## License

[MIT](LICENSE)
