import { DOWNLOAD_URL, REPOSITORY_URL } from './demo/links';

/** Shown in a browser when the demo is off: there is no library to open here. */
export function WebLanding() {
  return (
    <main className="landing">
      <h1>PhotoDock</h1>
      <p>
        PhotoDock is a desktop app: it moves your phone photos to your computer over Wi‑Fi and helps you organize them.
        A browser cannot open your library, but you can try the app here with drawn photos.
      </p>
      <p className="actions">
        <a className="button primary" href="?demo=1">
          Start the demo
        </a>
        <a className="button" href={DOWNLOAD_URL}>
          Download the app
        </a>
      </p>
    </main>
  );
}

export function DemoBar() {
  return (
    <div className="demo-bar" role="note">
      <p>
        <strong>Demo mode</strong>
        <span className="muted"> · The photos are drawn by code and nothing you do is saved.</span>
      </p>
      <span className="actions">
        <a href={REPOSITORY_URL} target="_blank" rel="noreferrer">
          Source code
        </a>
        <a href={DOWNLOAD_URL} target="_blank" rel="noreferrer">
          Get the app
        </a>
        <a href="?demo=0">Exit demo</a>
      </span>
    </div>
  );
}
