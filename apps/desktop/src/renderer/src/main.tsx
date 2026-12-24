import { StrictMode, type ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App';
import { demoRequested } from './demo/mode';
import './styles.css';
import { DemoBar, WebLanding } from './WebPages';

const container = document.getElementById('root');
if (!container) throw new Error('Missing #root element');
const root = createRoot(container);
const render = (page: ReactNode) => root.render(<StrictMode>{page}</StrictMode>);

// The preload script defines `window.photodock`, but only inside the desktop app.
const hasDesktop = 'photodock' in window;
const demo = demoRequested({
  hasDesktop,
  search: window.location.search,
  builtAsDemo: import.meta.env.VITE_PHOTODOCK_DEMO === 'true',
});

if (hasDesktop) render(<App />);
else if (!demo) render(<WebLanding />);
else {
  // Loaded only when needed: the desktop app never runs it.
  void import('./demo').then(({ installDemo }) => {
    installDemo();
    render(<App banner={<DemoBar />} />);
  });
}
