<p align="center">
  <img src="docs/icon.png" width="96" height="96" alt="PhotoDock icon">
</p>

<h1 align="center">PhotoDock</h1>

<p align="center">
  <strong>Move your phone photos to your computer over Wi‑Fi, organize them, and free up space safely.</strong>
</p>

<p align="center">
  <a href="https://github.com/alexandrusolovei8/photo-dock/actions/workflows/ci.yml"><img src="https://github.com/alexandrusolovei8/photo-dock/actions/workflows/ci.yml/badge.svg" alt="CI"></a>
  <a href="https://github.com/alexandrusolovei8/photo-dock/releases/latest"><img src="https://img.shields.io/github/v/release/alexandrusolovei8/photo-dock?include_prereleases" alt="Latest release"></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-MIT-blue" alt="MIT license"></a>
</p>

<p align="center">
  <img src="docs/screenshots/library.png" alt="PhotoDock library, grouped by month" width="900">
</p>

PhotoDock is two apps that talk over your local network. The **phone app** sends your photos and videos
to the **desktop app**, which stores them in plain `Year/Month` folders and helps you review, group and
clean them up. The phone deletes a photo only after the computer has re-read its copy from disk and
confirmed it is byte-for-byte identical. Nothing goes through the cloud.

> All photos in these screenshots are drawn by code: they are the ones in the [web demo](#web-demo-mode).

## Features

<table>
  <tr>
    <td width="50%">
      <img src="docs/screenshots/lightbox.png" alt="A photo at full screen with its details and a filmstrip">
      <p><strong>Pro Lightbox.</strong> Open any photo at full screen from the library, albums, map or similar
      groups. Click for 100% and drag to pan; the filmstrip and <kbd>←</kbd> <kbd>→</kbd> move between
      photos, and the sidebar shows camera, lens, exposure and place.</p>
    </td>
    <td width="50%">
      <img src="docs/screenshots/compare.png" alt="Two shots of a burst side by side, zoomed to the same spot">
      <p><strong>Side-by-Side Compare.</strong> Two shots of a group with the zoom in sync: move one and the
      other follows, so the sharper one is easy to see. Pick the winner with <kbd>←</kbd> or <kbd>→</kbd>
      and the next shot takes the loser's place.</p>
    </td>
  </tr>
  <tr>
    <td width="50%">
      <img src="docs/screenshots/review.png" alt="Reviewing photos with the keyboard">
      <p><strong>Review mode.</strong> Go through the library one photo at a time: <kbd>K</kbd> keep,
      <kbd>D</kbd> discard, <kbd>F</kbd> favorite, <kbd>Z</kbd> undo. Discarded photos wait in a pile until
      you send them to the system trash, so every decision can be undone.</p>
    </td>
    <td width="50%">
      <img src="docs/screenshots/similar.png" alt="Groups of similar photos">
      <p><strong>Similar photos.</strong> A 128-bit difference hash finds bursts and re-saved copies.
      PhotoDock suggests the best shot of each group. Favorites, photos you chose to keep and photos in
      albums are never suggested for the trash.</p>
    </td>
  </tr>
  <tr>
    <td width="50%">
      <img src="docs/screenshots/albums.png" alt="Albums and suggested events">
      <p><strong>Albums and suggested events.</strong> Events are found from pauses between photos; the days
      of a trip away from home are joined, and each event is named with the country, offline. Albums only
      point at photos, so nothing is copied.</p>
    </td>
    <td width="50%">
      <img src="docs/screenshots/map.png" alt="Offline world map of photo locations">
      <p><strong>Offline map.</strong> Photos with GPS appear as bubbles on a world map drawn on your
      computer from Natural Earth data. The map works with the keyboard too.</p>
    </td>
  </tr>
</table>

Also:

- **Import over Wi‑Fi** with QR pairing: resumable, skips what the computer already has, three files at a time.
- **Library Filters:** all, favorites, photos or videos, a search by file name or camera, and three photo sizes.
- **Trash Tombstones:** PhotoDock remembers the hash of what you trash, so the next import does not bring it
  back. You can allow those photos again whenever you want.
- **Rescan library** finds photos whose file was deleted outside the app. The phone can send them again.
- **Exact duplicate detection** by SHA‑256, **album export** to an ordinary folder (every copy is checked) and
  **installers** for Windows, macOS and Linux.

### Web Demo Mode

The whole interface also runs in a browser, on 22 made-up photos and without a phone or any file. It is a folder
of static files, so any web server can host it:

```bash
pnpm build:web-demo                          # writes apps/desktop/dist-web-demo
pnpm --filter @photodock/desktop dev:web-demo  # or try it while you change the code
```

`?demo=0` and `?demo=1` in the address turn it off and on. Nothing you do in the demo is saved, and the desktop
app never uses it.

## How it works

```mermaid
sequenceDiagram
    autonumber
    participant P as Phone (Expo)
    participant D as Desktop (Electron)
    participant L as Library (disk + SQLite)
    D->>D: Start local server, show QR (IP, port, one-time token)
    P->>D: Scan QR, POST /hello with the token
    P->>P: SHA-256 of each photo (cached)
    P->>D: POST /assets/check (which are stored, which were trashed?)
    loop 3 uploads in parallel
        P->>D: PUT /assets/:sha256 (file stream)
        D->>L: Write to .incoming, check hash, move to Year/Month, read back
    end
    P->>D: POST /assets/verify (before freeing space)
    D->>L: Re-read every copy and hash it again
    D-->>P: Hashes confirmed right now
    P->>P: Delete only those (the system asks once more)
```

**Safety rules the code enforces**

- A file is written to a temporary folder, hashed while it arrives, moved into the library and then **read
  back from disk**. A mismatch is rejected and nothing is kept.
- The phone never decides on its own that a photo is safe to delete: it deletes only what `/verify`
  confirms at that moment.
- The desktop never deletes outright. Discarded photos and extra copies go to the **system trash**.
- A photo you trashed on the computer is not copied again, and the phone never counts it as safe to delete.
- If the library folder is missing (an unplugged drive, for example), a rescan refuses to forget anything.
- The server accepts only **local network** addresses and the **pairing token**, which changes every time
  the app starts.

> **Security note: transfers use plain HTTP.** The token keeps other devices from sending or asking for
> anything, and hashes catch damaged files, but the traffic is **not encrypted**: someone on the same network who
> can capture it could see the photos and the token. Pair on a network you trust, such as your home Wi‑Fi or your
> phone's hotspot, and not on public or shared Wi‑Fi. Closing the app ends the session.

### Architecture

```mermaid
flowchart LR
    subgraph Phone["Phone: Expo / React Native"]
        G["Gallery<br/>expo-media-library"] --> H["Hasher<br/>SHA-256 + cache"]
        H --> I["Importer<br/>batches, 3 in parallel"]
    end
    subgraph Desktop["Desktop: Electron"]
        S["Fastify server<br/>token + LAN only"] --> ST["Library store<br/>hash-checked writes"]
        ST --> DB[("SQLite index")]
        ST --> FS[("Pictures/PhotoDock<br/>Year/Month folders")]
        IX["Metadata indexer<br/>EXIF, GPS, dHash"] --> DB
        DB --> IPC["IPC bridge<br/>validated"] --> UI["React UI<br/>library, review, albums, map, similar"]
    end
    I -- "HTTP over Wi-Fi" --> S
    SH["packages/shared<br/>protocol + pairing"] -.-> Phone
    SH -.-> Desktop
```

| Part | Stack | Notes |
| --- | --- | --- |
| `apps/desktop` | Electron 45, React 19, Vite (electron-vite), Fastify 5 | `node:sqlite` (no native module to rebuild), `exifr`, offline map with `d3-geo` + `world-atlas` |
| `apps/mobile` | Expo SDK 58, React Native | `expo-camera` for the QR code, `expo-media-library`, native SHA‑256 and uploads with `expo-file-system` |
| `packages/shared` | TypeScript | Protocol, pairing URL and validation shared by both apps |
| Tooling | pnpm workspaces, TypeScript 6, Vitest, Playwright, GitHub Actions, electron-builder | CI runs type checks, unit tests, a build and the end-to-end suite |

**Some decisions worth noting**

- **Plain folders, not a database of blobs.** Photos stay usable with any other program; SQLite only indexes
  them, and can be rebuilt.
- **Content addressing.** Every file is identified by its SHA‑256, which makes imports resumable and duplicate
  detection exact.
- **Offline by design.** Pairing, transfer, place names and the map work without internet.
- **Untrusted UI.** The renderer runs sandboxed with context isolation; every IPC argument is validated in the
  main process. The UI asks for photos by hash, never by path.
- **One copy at a time.** A second launch brings the open window to the front instead of indexing the same library
  twice.

## Testing

- **Unit tests** (Vitest, 300+): protocol parsing, hash-checked storage (including concurrent uploads with the
  same file name), trash tombstones and database migrations, the import and free-up logic of the phone, which
  similar photos are protected, Review shortcuts and undo, zoom geometry, event detection, IPC validation and the
  web demo.
- **End-to-end tests** (Playwright + `node:test`): CI starts the real app in a virtual display, pairs a
  simulated phone over HTTP, and checks uploads, duplicates, damaged files, verification, Review mode, albums, the
  lightbox, video seeking, tombstones and rescans. Everything happens in a temporary folder, never in your own
  library. The test photos are drawn by the app's own Chromium, so the repository contains no images of
  anyone's life.

```bash
pnpm test            # unit tests
pnpm build:desktop && pnpm e2e   # end-to-end (on Linux: xvfb-run -a pnpm e2e)
```

## Download

Get the installer for your system from the [latest release](https://github.com/alexandrusolovei8/photo-dock/releases/latest):

| System | File | First launch |
| --- | --- | --- |
| Windows 10/11 | `PhotoDock-Setup-x.y.z.exe` | The installer is not signed yet: choose **More info → Run anyway**. |
| macOS | `PhotoDock-x.y.z-arm64.zip` (Apple silicon) or `-x64.zip` (Intel) | Not signed yet. Unzip, move **PhotoDock** to Applications, then run `xattr -cr /Applications/PhotoDock.app` once in Terminal and open it. |
| Linux | `PhotoDock-x.y.z.AppImage` | `chmod +x` and run it. |

The first time, allow PhotoDock on **private networks** when the firewall asks, otherwise the phone cannot connect.

The phone app is not in the stores yet: run it with Expo Go as described below.

## Run from source

Requirements: [Node.js](https://nodejs.org/) 22+, [pnpm](https://pnpm.io/installation) 10, and the **Expo Go**
app on the phone.

```bash
pnpm install
pnpm dev:desktop     # the desktop app
pnpm dev:mobile      # in another terminal: the Expo dev server for the phone
```

Scan the Expo QR code from the terminal with Expo Go. In the phone app, tap **Scan QR code** and point it at
the QR code in the desktop window. Phone and computer must be on the same Wi‑Fi (a phone hotspot works too).

> Close the desktop app before running `pnpm install`: on Windows, a running Electron locks files and the
> install can stop halfway.

> **If Expo Go is not enough.** Expo Go uses its own permissions and settings, not the ones in
> `app.json` (for example, keeping the GPS location in photos on Android). If photo access is limited
> or something behaves differently, build the app once with `npx expo run:android` (needs Android
> Studio) or `npx expo run:ios` (needs a Mac with Xcode), from `apps/mobile`.

| Command | What it does |
| --- | --- |
| `pnpm dev:desktop` | Starts the desktop app in development mode |
| `pnpm dev:mobile` | Starts the Expo dev server for the phone |
| `pnpm build:desktop` | Builds the desktop app into `apps/desktop/out` |
| `pnpm build:web-demo` | Builds the web demo into `apps/desktop/dist-web-demo` |
| `pnpm package:desktop` | Builds the installer for the current system into `apps/desktop/dist` |
| `pnpm test` | Runs every unit test |
| `pnpm e2e` | Drives the built app with a simulated phone |
| `pnpm typecheck` | Type-checks the whole monorepo |

### Project structure

```
apps/
  desktop/        Electron app
    src/main/     Local server, library store, SQLite, indexer, IPC
    src/renderer/ React UI (library, lightbox, review, albums, map, similar)
      src/demo/   Drawn photos and in-memory library of the web demo
    e2e/          End-to-end tests
  mobile/         Expo app (pairing, import, free-up)
packages/
  shared/         Protocol and pairing shared by both apps
docs/screenshots/ Images for this README (synthetic)
```

Photos are stored in `Pictures/PhotoDock` and the index in the app's data folder, never in this repository.

## Roadmap

- [x] **Phase 0 · Foundations:** monorepo, QR pairing, CI.
- [x] **Phase 1 · MVP:** resumable import, `Year/Month` library, SQLite, thumbnails, exact duplicates,
      verification and safe deletion.
- [x] **Phase 2 · Better organization:** near-duplicates, map by place, review, events and albums.
- [ ] **Phase 3 · Showcase:** ~~installers~~, ~~E2E tests~~, ~~screenshots~~, signed builds, a demo video.
- [ ] **Phase 4 · Extras:** USB import for Android, local AI search, backup to an external drive.

## License

[MIT](LICENSE) © Alexandru
