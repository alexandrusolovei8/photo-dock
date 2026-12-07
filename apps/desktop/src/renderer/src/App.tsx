import { useEffect, useState } from 'react';
import type { Album, ConnectedDevice, LibraryItem, LibrarySummary, PairingInfo } from '../../shared-types';
import { AlbumsView } from './AlbumsView';
import { formatBytes } from './format';
import { LibraryGrid } from './LibraryGrid';
import { MapView } from './map/MapView';
import { ReviewView } from './ReviewView';
import { SimilarView } from './SimilarView';

const PLATFORM_LABEL: Record<ConnectedDevice['platform'], string> = {
  android: 'Android',
  ios: 'iPhone',
  web: 'Browser',
  other: 'Other',
};

export function App() {
  const [pairing, setPairing] = useState<PairingInfo | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [devices, setDevices] = useState<ConnectedDevice[]>([]);
  const [summary, setSummary] = useState<LibrarySummary | null>(null);
  const [items, setItems] = useState<LibraryItem[]>([]);
  const [albums, setAlbums] = useState<Album[]>([]);
  const [view, setView] = useState<'all' | 'review' | 'albums' | 'map' | 'similar'>('all');
  // Bumps whenever the library changes, so views can refresh.
  const [version, setVersion] = useState(0);

  useEffect(() => {
    const api = window.photodock;
    api
      .getPairing()
      .then(setPairing)
      .catch((e: unknown) => setError(e instanceof Error ? e.message : String(e)));
    void api.getLibrarySummary().then(setSummary);
    void api.listLibrary().then(setItems);
    void api.listAlbums().then(setAlbums);

    // Many photos can arrive per second: refresh the grid at most twice a second.
    let timer: ReturnType<typeof setTimeout> | undefined;
    const offLibrary = api.onLibraryChanged((next) => {
      setSummary(next);
      timer ??= setTimeout(() => {
        timer = undefined;
        void api.listLibrary().then(setItems);
        void api.listAlbums().then(setAlbums);
        setVersion((v) => v + 1);
      }, 500);
    });
    const offHello = api.onDeviceHello((device) => {
      setDevices((current) => [device, ...current.filter((d) => d.deviceName !== device.deviceName)]);
    });
    return () => {
      clearTimeout(timer);
      offLibrary();
      offHello();
    };
  }, []);

  return (
    <div className="app">
      <aside className="sidebar">
        <header>
          <h1>PhotoDock</h1>
          <p className="subtitle">Organize your phone photos and free up space safely.</p>
        </header>

        <section className="card" aria-labelledby="pairing-title">
          <h2 id="pairing-title">Connect your phone</h2>
          {error && <p className="error">Could not start the local server: {error}</p>}
          {!pairing && !error && <p className="muted">Starting the local server…</p>}
          {pairing && (
            <>
              <img className="qr" src={pairing.qrDataUrl} alt="QR code to pair your phone" width={200} height={200} />
              <ol className="steps">
                <li>Connect your phone to the same Wi‑Fi.</li>
                <li>Open PhotoDock on the phone.</li>
                <li>Tap “Scan QR code”.</li>
              </ol>
              <p className="muted small">
                {pairing.serverName} · {pairing.host}:{pairing.port}
                {pairing.otherHosts.length > 0 && <> · other IPs: {pairing.otherHosts.join(', ')}</>}
              </p>
            </>
          )}
        </section>

        <section className="card" aria-labelledby="devices-title">
          <h2 id="devices-title">Connected phones</h2>
          {devices.length === 0 ? (
            <p className="muted small">No phone has connected yet.</p>
          ) : (
            <ul className="devices">
              {devices.map((d) => (
                <li key={d.deviceName}>
                  <strong>{d.deviceName}</strong>
                  <span className="muted small">
                    {PLATFORM_LABEL[d.platform]} · {new Date(d.lastSeen).toLocaleTimeString()}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </section>

        {summary && (
          <section className="card" aria-labelledby="library-title">
            <h2 id="library-title">Library</h2>
            <p>
              <strong>{summary.count.toLocaleString()}</strong> items · <strong>{formatBytes(summary.totalBytes)}</strong>
            </p>
            <p className="muted small path">{summary.root}</p>
            <button type="button" onClick={() => void window.photodock.openLibraryFolder()}>
              Open folder
            </button>
          </section>
        )}
      </aside>

      <main className="content">
        <nav className="tabs" aria-label="Views">
          <button type="button" aria-pressed={view === 'all'} onClick={() => setView('all')}>
            All photos <span className="muted">{items.length.toLocaleString()}</span>
          </button>
          <button type="button" aria-pressed={view === 'review'} onClick={() => setView('review')}>
            Review <span className="muted">{items.filter((i) => i.decision === null).length.toLocaleString()}</span>
          </button>
          <button type="button" aria-pressed={view === 'albums'} onClick={() => setView('albums')}>
            Albums <span className="muted">{albums.length.toLocaleString()}</span>
          </button>
          <button type="button" aria-pressed={view === 'map'} onClick={() => setView('map')}>
            Map
          </button>
          <button type="button" aria-pressed={view === 'similar'} onClick={() => setView('similar')}>
            Similar photos
          </button>
        </nav>
        {view === 'all' && <LibraryGrid items={items} albums={albums} />}
        {view === 'albums' && <AlbumsView items={items} albums={albums} />}
        {view === 'review' && <ReviewView items={items} />}
        {view === 'map' && <MapView items={items} />}
        {view === 'similar' && <SimilarView items={items} version={version} />}
      </main>
    </div>
  );
}
