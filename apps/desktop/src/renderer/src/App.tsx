import { useEffect, useState, type ReactNode } from 'react';
import type { ConnectedDevice, PairingInfo } from '../../shared-types';
import { AlbumsView } from './AlbumsView';
import { ConnectDialog, PairingCard, type Connection } from './ConnectPanel';
import { errorText } from './format';
import { AlbumsIcon, MapIcon, PhoneIcon, PhotosIcon, ReviewIcon, SimilarIcon } from './icons';
import { LibraryProvider, useLibraryState } from './library';
import { LibraryView } from './LibraryView';
import { MapView } from './map/MapView';
import { ReviewView } from './ReviewView';
import { SimilarView } from './SimilarView';
import type { KeepChoices } from './similarPicks';
import { Banner, Empty } from './ui';

type ViewName = 'all' | 'review' | 'albums' | 'map' | 'similar';

function useConnection(): Connection & { arrived: ConnectedDevice | null } {
  const [pairing, setPairing] = useState<PairingInfo | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [devices, setDevices] = useState<ConnectedDevice[]>([]);
  const [arrived, setArrived] = useState<ConnectedDevice | null>(null);

  useEffect(() => {
    window.photodock.getPairing().then(setPairing, (e: unknown) => setError(errorText(e)));
    let timer: ReturnType<typeof setTimeout> | undefined;
    const off = window.photodock.onDeviceHello((device) => {
      setDevices((current) => [device, ...current.filter((d) => d.deviceName !== device.deviceName)]);
      setArrived(device);
      clearTimeout(timer);
      timer = setTimeout(() => setArrived(null), 6000);
    });
    return () => {
      clearTimeout(timer);
      off();
    };
  }, []);

  return { pairing, error, devices, arrived };
}

/** `banner` is shown above every view (the web demo explains itself there). */
export function App({ banner }: { banner?: ReactNode }) {
  const library = useLibraryState();
  const connection = useConnection();
  const [view, setView] = useState<ViewName>('all');
  const [connecting, setConnecting] = useState(false);
  // Kept here so the choices survive switching tabs.
  const [similarChoices, setSimilarChoices] = useState<KeepChoices>(new Map());

  const { items, albums, status } = library;
  const toReview = items.filter((item) => item.decision === null).length;
  const tabs: { name: ViewName; label: string; title: string; icon: ReactNode; count?: number }[] = [
    { name: 'all', label: 'Photos', title: 'All photos', icon: <PhotosIcon />, count: items.length },
    { name: 'review', label: 'Review', title: 'Review', icon: <ReviewIcon />, count: toReview },
    { name: 'albums', label: 'Albums', title: 'Albums', icon: <AlbumsIcon />, count: albums.length },
    { name: 'map', label: 'Map', title: 'Map', icon: <MapIcon /> },
    { name: 'similar', label: 'Similar', title: 'Similar photos', icon: <SimilarIcon /> },
  ];

  return (
    <LibraryProvider value={library}>
      <div className="app">
        <nav className="rail" aria-label="Views">
          {tabs.map(({ name, label, title, icon, count }) => (
            <button
              key={name}
              type="button"
              className="rail-button"
              aria-current={view === name ? 'page' : undefined}
              aria-label={count === undefined ? title : `${title} ${count.toLocaleString()}`}
              title={title}
              onClick={() => setView(name)}
            >
              {icon}
              <span>{label}</span>
              {/* The number that asks for something: photos still to review. */}
              {name === 'review' && toReview > 0 && <span className="rail-count">{toReview > 999 ? '999+' : toReview}</span>}
            </button>
          ))}
          <button
            type="button"
            className="rail-button connect"
            aria-label="Connect phone"
            aria-haspopup="dialog"
            title="Connect phone, library folder"
            onClick={() => setConnecting(true)}
          >
            <PhoneIcon />
            <span>Phone</span>
            {connection.devices.length > 0 && <span className="rail-dot" />}
          </button>
        </nav>

        <main className="content">
          {banner}
          {connection.arrived && <Banner tone="success" text={`${connection.arrived.deviceName} is connected.`} />}
          {library.saveError && <Banner tone="danger" text={library.saveError} onDismiss={library.dismissSaveError} />}
          {library.loadError && (
            <Banner
              tone="danger"
              text={`Could not read the library. ${library.loadError}`}
              action={
                <button type="button" onClick={library.reload}>
                  Try again
                </button>
              }
            />
          )}
          {status === 'failed' ? (
            <Empty title="The library could not be opened" />
          ) : (
            <>
              {view === 'all' && (
                <LibraryView
                  empty={
                    <Empty title="Your library is empty">
                      <p className="muted">Scan this code with your phone and tap “Send new photos”.</p>
                      <PairingCard connection={connection} />
                    </Empty>
                  }
                />
              )}
              {view === 'albums' && <AlbumsView />}
              {view === 'review' && <ReviewView />}
              {view === 'map' && <MapView />}
              {view === 'similar' && <SimilarView choices={similarChoices} onChoices={setSimilarChoices} />}
            </>
          )}
        </main>
      </div>
      {connecting && <ConnectDialog connection={connection} onClose={() => setConnecting(false)} />}
    </LibraryProvider>
  );
}
