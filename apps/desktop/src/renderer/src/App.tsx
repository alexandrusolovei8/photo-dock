import { useEffect, useState } from 'react';
import type { ConnectedDevice, LibrarySummary, PairingInfo } from '../../shared-types';
import { formatBytes } from './format';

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
  const [library, setLibrary] = useState<LibrarySummary | null>(null);

  useEffect(() => {
    window.photodock
      .getPairing()
      .then(setPairing)
      .catch((e: unknown) => setError(e instanceof Error ? e.message : String(e)));

    void window.photodock.getLibrarySummary().then(setLibrary);
    const offLibrary = window.photodock.onLibraryChanged(setLibrary);
    const offHello = window.photodock.onDeviceHello((device) => {
      setDevices((current) => [device, ...current.filter((d) => d.deviceName !== device.deviceName)]);
    });
    return () => {
      offLibrary();
      offHello();
    };
  }, []);

  return (
    <main className="layout">
      <header>
        <h1>PhotoDock</h1>
        <p className="subtitle">Organize your phone photos and free up space safely.</p>
      </header>

      <section className="card pairing" aria-labelledby="pairing-title">
        <h2 id="pairing-title">Connect your phone</h2>
        {error && <p className="error">Could not start the local server: {error}</p>}
        {!pairing && !error && <p className="muted">Starting the local server…</p>}
        {pairing && (
          <div className="pairing-body">
            <img src={pairing.qrDataUrl} alt="QR code to pair your phone" width={240} height={240} />
            <ol>
              <li>Connect your phone to the same Wi‑Fi as this computer.</li>
              <li>Open the app on your phone.</li>
              <li>Tap “Scan QR code” and point it at this code.</li>
            </ol>
            <p className="muted small">
              {pairing.serverName} · {pairing.host}:{pairing.port}
              {pairing.otherHosts.length > 0 && <> · other IPs: {pairing.otherHosts.join(', ')}</>}
            </p>
          </div>
        )}
      </section>

      <section className="card" aria-labelledby="library-title">
        <h2 id="library-title">Library</h2>
        {library ? (
          <div className="library">
            <p>
              <strong>{library.count.toLocaleString()}</strong> photos and videos ·{' '}
              <strong>{formatBytes(library.totalBytes)}</strong>
            </p>
            <p className="muted small">{library.root}</p>
            <button type="button" onClick={() => void window.photodock.openLibraryFolder()}>
              Open folder
            </button>
          </div>
        ) : (
          <p className="muted">Loading…</p>
        )}
      </section>

      <section className="card" aria-labelledby="devices-title">
        <h2 id="devices-title">Connected phones</h2>
        {devices.length === 0 ? (
          <p className="muted">No phone has connected yet.</p>
        ) : (
          <ul className="devices">
            {devices.map((d) => (
              <li key={d.deviceName}>
                <strong>{d.deviceName}</strong>
                <span className="muted">
                  {PLATFORM_LABEL[d.platform]} · {d.address} · {new Date(d.lastSeen).toLocaleTimeString()}
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>
    </main>
  );
}
