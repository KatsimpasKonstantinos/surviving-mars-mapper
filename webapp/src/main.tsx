import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import './index.css';
import App from './App.tsx';
import { loadMarsData } from './data/marsData';
import { getPool } from './data/dlc';
import { upgradeUrl } from './helper/urls';

// Start downloading the site database right away (instead of when the first
// component mounts). It is not preloaded from index.html on purpose: that would
// put the 650 KB file ahead of the app's own JavaScript and delay the first paint.
void loadMarsData().catch(() => {
  /* reported by the components that use it */
});

// A page that was opened before an update asks for files that are gone: get the new version,
// but not again and again if there is another reason
const RELOADED_KEY = 'reloaded';
window.addEventListener('vite:preloadError', () => {
  const last = Number(sessionStorage.getItem(RELOADED_KEY));
  if (Date.now() - last < 60_000) return;
  sessionStorage.setItem(RELOADED_KEY, String(Date.now()));
  window.location.reload();
});

// Before the router reads the address
const upgraded = upgradeUrl(window.location.pathname, window.location.search, getPool());
if (upgraded) window.history.replaceState(null, '', upgraded);

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
