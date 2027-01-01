import { useState, useEffect, lazy, Suspense, type ReactNode } from 'react';
import { BrowserRouter, Route, Routes, useLocation } from 'react-router';
import Navbar from './components/Navbar';
import NotFound from './sites/NotFound';
import Home from './sites/Home';
import Footer from './components/Footer';
import FAQ from './sites/FAQ';
import type { coordinateString, MapData } from './types';
import { useTranslate } from './i18n';
import type { Text } from './i18n/de';
import ErrorBoundary from './components/ErrorBoundary';
import Loading from './components/Loading';
import { useMarsData } from './hooks/useMarsData';
import { useCoordinateUrlSync, useDlcUrlSync, useRulesUrlSync } from './hooks/useUrlSync';
import { readPath, type Page } from './helper/urls';
import { EMPTY_FINDER_SESSION, type FinderSession } from './data/finderSession';

// AG Grid and the breakthrough icons are only downloaded when their page is opened.
const Finder = lazy(() => import('./sites/Finder'));
const Breakthrough = lazy(() => import('./sites/Breakthrough'));
const Compare = lazy(() => import('./sites/Compare'));

const loadingMessages: Text[] = [
  'Assigning idle drones to terraform...',
  'Filtering out passenger applicants with the Idiot trait...',
  'Insulting enemy colony...',
  'Calculating potential for a Meteor to hit the colony...',
  'Forgetting to repair subsurface heaters...',
  'Serving Soylent Green at the Space Diner...',
  'Awaiting additional funding from Earth...',
  'Declaring Independence...',
];

const PAGE_TITLES: Partial<Record<Page, Text>> = {
  colony: 'Colony Map',
  finder: 'Finder',
  compare: 'Compare',
  breakthrough: 'Breakthroughs',
  faq: 'FAQ',
};
const NO_PAGE = '404';

function AppShell() {
  const t = useTranslate();
  const { pathname } = useLocation();
  const { page, site } = readPath(pathname);
  const [coordString, setCoordString] = useState<coordinateString | null>(site);
  const { data: mapData, progress, error } = useMarsData();
  // Finder filters survive page changes and feed the map's "Finder results" layer
  const [finderSession, setFinderSession] = useState<FinderSession>(EMPTY_FINDER_SESSION);

  useCoordinateUrlSync(coordString, setCoordString);
  useDlcUrlSync();
  useRulesUrlSync();

  useEffect(() => {
    const title = page && PAGE_TITLES[page];
    const parts = page ? [coordString, title && t(title)] : [NO_PAGE];
    document.title = [...parts, 'Surviving Mars Mapper'].filter(Boolean).join(' · ');
    document.documentElement.lang = t.lang;
  }, [coordString, page, t]);

  const withData = (render: (data: MapData) => ReactNode) => {
    if (error)
      return (
        <PageError>{t('Could not load the map data ({message}).', { message: error })}</PageError>
      );
    if (!mapData) return <Loading progress={progress} messages={loadingMessages} />;
    return <Suspense fallback={<Loading />}>{render(mapData)}</Suspense>;
  };

  // One page for both maps: it stays as it is while the address changes between them
  const map =
    page === 'map' || page === 'colony' ? (
      <Home
        coordString={coordString}
        setCoordString={setCoordString}
        inColony={page === 'colony'}
        mapData={mapData}
        progress={progress}
        error={error}
        finderMatches={finderSession.matches}
      />
    ) : (
      <NotFound />
    );

  return (
    <>
      <Navbar coordString={coordString} />
      <main id="content" className="app-content">
        {/* The other pages still work if one fails */}
        <ErrorBoundary key={page === 'colony' ? 'map' : page} fallback={<PageError />}>
          <Routes>
            {['/:site?', '/colony/:site?'].map((path) => (
              <Route key={path} path={path} element={map} />
            ))}
            <Route
              path="/finder"
              element={withData((data) => (
                <Finder
                  coordString={coordString}
                  setCoordString={setCoordString}
                  mapData={data}
                  session={finderSession}
                  onSessionChange={setFinderSession}
                />
              ))}
            />
            <Route
              path="/breakthrough/*"
              element={withData((data) => (
                <Breakthrough
                  coordString={coordString}
                  setCoordString={setCoordString}
                  mapData={data}
                />
              ))}
            />
            <Route
              path="/compare/*"
              element={withData((data) => (
                <Compare mapData={data} />
              ))}
            />
            <Route path="/faq" element={<FAQ />} />
            <Route path="/*" element={<NotFound />} />
          </Routes>
        </ErrorBoundary>
      </main>
      <Footer />
    </>
  );
}

/** With a button to load everything again */
function PageError({ children }: { children?: ReactNode }) {
  const t = useTranslate();
  return (
    <div className="data-error" role="alert">
      <p>{children ?? t('Something went wrong on this page.')}</p>
      <button className="btn" onClick={() => window.location.reload()}>
        {t('Try again')}
      </button>
    </div>
  );
}

function App() {
  return (
    <BrowserRouter>
      <AppShell />
    </BrowserRouter>
  );
}

export default App;
