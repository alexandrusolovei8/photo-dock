import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import type { ConnectedDevice, PairingInfo, RescanResult } from '../../shared-types';
import { DOWNLOAD_URL } from './demo/links';
import { count, errorText, formatBytes } from './format';
import { useDialog } from './hooks';
import { CloseIcon } from './icons';
import { useLibrary } from './library';
import { Banner, type Message } from './ui';

const PLATFORM_LABEL: Record<ConnectedDevice['platform'], string> = {
  android: 'Android',
  ios: 'iPhone',
  web: 'Browser',
  other: 'Other',
};

export interface Connection {
  pairing: PairingInfo | null;
  error: string | null;
  devices: ConnectedDevice[];
}

/** The QR code and what to do with it. */
export function PairingCard({ connection }: { connection: Connection }) {
  const { pairing, error } = connection;
  if (error) return <Banner tone="danger" text={`Could not start the local server. ${error}`} />;
  if (!pairing) return <div className="qr skeleton" role="status" aria-label="Starting the local server" />;

  if (window.photodock.demo) {
    return (
      <div className="pairing">
        <img className="qr" src={pairing.qrDataUrl} alt="QR code of the download page" width={200} height={200} />
        <div>
          <p>In the desktop app, this is where your phone scans a code to send its photos over Wi‑Fi.</p>
          <p className="muted small">
            This demo runs in your browser and has nothing to connect to, so the code opens the{' '}
            <a href={DOWNLOAD_URL} target="_blank" rel="noreferrer">
              download page
            </a>
            .
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="pairing">
      <img className="qr" src={pairing.qrDataUrl} alt="QR code to pair your phone" width={200} height={200} />
      <div>
        <ol className="steps">
          <li>Connect your phone to the same Wi‑Fi.</li>
          <li>Open PhotoDock on the phone.</li>
          <li>Tap “Scan QR code”.</li>
        </ol>
        <p className="muted small">
          {pairing.serverName} · {pairing.host}:{pairing.port}
          {pairing.otherHosts.length > 0 && <> · other IPs: {pairing.otherHosts.join(', ')}</>}
        </p>
        <p className="muted small">
          Photos travel through your own network without encryption. Use a Wi‑Fi you trust, not a public one.
        </p>
      </div>
    </div>
  );
}

/** Everything about the phone and the library folder, out of the way until it is needed. */
export function ConnectDialog({ connection, onClose }: { connection: Connection; onClose: () => void }) {
  const dialog = useRef<HTMLDivElement>(null);
  useDialog(dialog, onClose);
  const { devices } = connection;

  return createPortal(
    <div className="backdrop" onPointerDown={(event) => event.target === event.currentTarget && onClose()}>
      <div ref={dialog} className="dialog" role="dialog" aria-modal="true" aria-labelledby="connect-title" tabIndex={-1}>
        <header>
          <h2 id="connect-title">Connect your phone</h2>
          <button type="button" className="icon-button" onClick={onClose} aria-label="Close">
            <CloseIcon />
          </button>
        </header>
        <PairingCard connection={connection} />

        <section aria-labelledby="devices-title">
          <h3 id="devices-title">Connected phones</h3>
          {devices.length === 0 ? (
            <p className="muted small">No phone has connected since PhotoDock started.</p>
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
        <LibraryFolder />
      </div>
    </div>,
    document.body,
  );
}

function LibraryFolder() {
  const { summary } = useLibrary();
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<Message | null>(null);
  const [scan, setScan] = useState<RescanResult | null>(null);
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  const run = async (work: () => Promise<Message | null>) => {
    setBusy(true);
    setMessage(null);
    try {
      const next = await work();
      if (mounted.current) setMessage(next);
    } catch (error) {
      if (mounted.current) setMessage({ tone: 'danger', text: errorText(error) });
    } finally {
      if (mounted.current) setBusy(false);
    }
  };

  const rescan = () =>
    run(async () => {
      const result = await window.photodock.rescanLibrary();
      setScan(result.missing.length > 0 ? result : null);
      return result.missing.length > 0
        ? null
        : { tone: 'success', text: `Checked ${count(result.checked, 'file')}. Everything is in its place.` };
    });
  const forget = (missing: string[]) =>
    run(async () => {
      const { forgotten } = await window.photodock.forgetMissing(missing);
      setScan(null);
      return { tone: 'success', text: `Removed ${count(forgotten, 'missing photo')} from the library.` };
    });
  const allowAgain = () =>
    run(async () => {
      const { allowed } = await window.photodock.allowTrashedAgain();
      return { tone: 'success', text: `The next import can send ${count(allowed, 'trashed photo')} again.` };
    });

  if (!summary) return null;
  return (
    <section aria-labelledby="library-title">
      <h3 id="library-title">Library</h3>
      <p>
        <strong>{summary.count.toLocaleString()}</strong> items · <strong>{formatBytes(summary.totalBytes)}</strong>
      </p>
      <p className="muted small path">{summary.root}</p>
      <div className="actions">
        {!window.photodock.demo && (
          <button type="button" onClick={() => void window.photodock.openLibraryFolder()}>
            Open folder
          </button>
        )}
        <button type="button" disabled={busy} onClick={() => void rescan()} title="Look for files deleted outside PhotoDock">
          Rescan library
        </button>
      </div>
      {scan && (
        <div className="notice-box">
          <p>
            {count(scan.missing.length, 'photo')} {scan.missing.length === 1 ? 'is' : 'are'} in the library but the file is
            gone from the folder. Send new photos from your phone to bring back the ones it still has, or remove them
            here, with their favorites and albums.
          </p>
          <button type="button" className="danger" disabled={busy} onClick={() => void forget(scan.missing)}>
            Remove {scan.missing.length.toLocaleString()} from the library
          </button>
        </div>
      )}
      {summary.trashedCount > 0 && (
        <p className="muted small">
          {count(summary.trashedCount, 'photo')} you moved to the trash will not be imported again.{' '}
          <button type="button" className="link" disabled={busy} onClick={() => void allowAgain()}>
            Allow them again
          </button>
        </p>
      )}
      {message && <Banner {...message} onDismiss={() => setMessage(null)} />}
    </section>
  );
}
