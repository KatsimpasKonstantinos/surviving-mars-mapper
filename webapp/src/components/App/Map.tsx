import {
  lazy,
  Suspense,
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { Link, useLocation } from 'react-router';
import './Map.css';
import type { coordinateString, MapData } from '../../types';
import { offsetCoordinate } from '../../helper';
import { cssGradient, extent, gridValues } from '../../data/heatmap';
import { LAYERS, LAYER_GROUPS, layerPixels, layerStops, type Layer } from '../../data/layers';
import { scoreSites, useWeights } from '../../data/score';
import { useSearchParam } from '../../hooks/useUrlSync';
import {
  colonyUrl,
  keyFromSlug,
  LAYER_PARAM,
  mapUrl,
  slugify,
  VIEW_PARAM,
} from '../../helper/urls';
import { OPEN_PREFERENCES } from '../../data/finderSession';
import { useTranslate } from '../../i18n';
import { useDismiss } from '../../hooks/useDismiss';
import { seconds } from '../../helper/glide';
import type { Colony } from '../../hooks/useColony';
import ColonyStage from '../colony/ColonyStage';
import ErrorBoundary from '../ErrorBoundary';
import type { SiteWindow } from './GlobeMap';

// Lazy-load the unified 2D/3D Three.js map so Three.js stays out of the main bundle
const GlobeMap = lazy(() => import('./GlobeMap'));

interface MapProps {
  coordString: coordinateString | null;
  setCoordString: (coordStr: coordinateString | null) => void;
  mapData: MapData | null;
  /** Sites matching the Finder's current filters (null = no filter active) */
  finderMatches: ReadonlySet<string> | null;
  /** Shows the colony map of the selected site instead of the planet */
  inColony: boolean;
  colony: Colony;
  /** The colony map will probably be opened in a moment */
  onPrepareColony: () => void;
}

type ViewMode = '2d' | '3d';

const KEY_DELTAS: Record<string, [number, number]> = {
  ArrowUp: [-1, 0], // north = negative latitude
  ArrowDown: [1, 0],
  ArrowLeft: [0, -1],
  ArrowRight: [0, 1],
};

/** Small colour sample of a layer's scale */
function Swatch({ layer }: { layer: Layer }) {
  return (
    <span
      className="layer-swatch"
      style={{ background: cssGradient(layerStops(layer)) }}
      aria-hidden="true"
    />
  );
}

/** "Heatmap" button that opens a grouped list of all layers */
function LayerPicker({
  active,
  onSelect,
}: {
  active: string | null;
  onSelect: (name: string | null) => void;
}) {
  const t = useTranslate();
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  useDismiss(rootRef, open, () => setOpen(false));

  const choose = (name: string | null) => {
    onSelect(name);
    setOpen(false);
  };

  const activeLayer = active ? LAYERS[active] : null;

  return (
    <div className="layer-picker" ref={rootRef}>
      <button
        type="button"
        className={`layer-button${activeLayer ? ' has-layer' : ''}`}
        aria-haspopup="true"
        aria-expanded={open}
        onClick={() => setOpen((o) => !o)}
      >
        {activeLayer ? <Swatch layer={activeLayer} /> : <LayersIcon />}
        <span>{t(activeLayer ? activeLayer.label : 'Heatmap')}</span>
        <svg className="layer-chevron" viewBox="0 0 24 24" aria-hidden="true">
          <path d="m6 9 6 6 6-6" />
        </svg>
      </button>

      {open && (
        <div className="layer-panel" role="menu" aria-label={t('Heatmap layers')}>
          <div className="layer-chips">
            <button
              type="button"
              role="menuitemradio"
              aria-checked={!activeLayer}
              className={`layer-chip${activeLayer ? '' : ' active'}`}
              onClick={() => choose(null)}
            >
              <span className="layer-swatch none" aria-hidden="true" />
              {t('No heatmap')}
            </button>
          </div>
          {LAYER_GROUPS.map((group) => (
            <div className="layer-group" key={group}>
              <div className="layer-group-label">{t(group)}</div>
              <div className="layer-chips">
                {Object.entries(LAYERS)
                  .filter(([, layer]) => layer.group === group)
                  .map(([name, layer]) => (
                    <button
                      key={name}
                      type="button"
                      role="menuitemradio"
                      aria-checked={active === name}
                      className={`layer-chip${active === name ? ' active' : ''}`}
                      onClick={() => choose(active === name ? null : name)}
                    >
                      <Swatch layer={layer} />
                      {t(layer.label)}
                    </button>
                  ))}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

function LayersIcon() {
  return (
    <svg className="layer-icon" viewBox="0 0 24 24" aria-hidden="true">
      <path d="m12 3 9 5-9 5-9-5 9-5Z" />
      <path d="m3 13 9 5 9-5" />
    </svg>
  );
}

/** In milliseconds: if there are no pictures on the way to the colony map, e.g. without WebGL */
const LONGEST_WAY = 4000;

/**
 * The way from the planet to the colony map and back: the marker of the site opens like a window,
 * and the colony map comes closer behind it.
 */
function useSiteWindow(inColony: boolean) {
  const stage = useRef<HTMLDivElement>(null);
  const rim = useRef<SVGPolygonElement>(null);
  const [isReady, setReady] = useState(false);
  const [isMoving, setMoving] = useState(false);
  const [wasInColony, setWasInColony] = useState(inColony);
  if (wasInColony !== inColony) {
    setWasInColony(inColony);
    setMoving(isReady);
  }

  /** The colony map behind the window, and the land on it */
  const parts = useCallback(() => {
    const land = stage.current?.querySelector<HTMLElement>('.colony-stage');
    return [land, land?.querySelector<HTMLElement>('.colony-terrain')] as const;
  }, []);
  // Together with the picture that no longer needs the window
  useLayoutEffect(() => {
    if (!isMoving) for (const part of parts()) part?.removeAttribute('style');
  }, [isMoving, parts]);
  useEffect(() => {
    if (!isMoving) return;
    const id = window.setTimeout(() => setMoving(false), LONGEST_WAY);
    return () => window.clearTimeout(id);
  }, [isMoving, inColony]);

  // The way begins at the map, even if the page has been scrolled to what is below it
  const lastView = useRef(inColony);
  useEffect(() => {
    if (lastView.current === inColony) return;
    lastView.current = inColony;
    window.scrollTo({ top: 0, behavior: seconds(1) ? 'smooth' : 'instant' });
  }, [inColony]);

  // With every picture, so not a React state
  const onDive = useCallback(
    (site: SiteWindow | null) => {
      if (!site) {
        setMoving(false);
        return;
      }
      const [land, ground] = parts();
      if (!land) return;
      const { corners, x, y, radius, opacity } = site;
      const outline = corners.map((corner) => `${corner.x.toFixed(1)}px ${corner.y.toFixed(1)}px`);
      land.style.clipPath = `polygon(${outline.join(', ')})`;
      land.style.opacity = opacity.toFixed(3);
      const points = corners.map((corner) => `${corner.x.toFixed(1)},${corner.y.toFixed(1)}`);
      rim.current?.setAttribute('points', points.join(' '));
      rim.current?.setAttribute('opacity', opacity.toFixed(3));
      if (!ground) return;
      // In the middle of the window, and a bit smaller than it
      ground.style.translate = `${x - land.clientWidth / 2}px ${y - land.clientHeight / 2}px`;
      ground.style.scale = Math.min(1, radius / (0.6 * land.clientWidth)).toFixed(4);
    },
    [parts],
  );

  const frameHeight = useCallback(() => stage.current?.clientHeight ?? 0, []);
  const onReady = useCallback(() => setReady(true), []);
  return { stage, rim, isMoving, onDive, frameHeight, onReady };
}

function Map({
  coordString,
  setCoordString,
  mapData,
  finderMatches,
  inColony,
  colony,
  onPrepareColony,
}: MapProps) {
  const t = useTranslate();
  const { search } = useLocation();
  const [layerParam, setLayer] = useSearchParam(LAYER_PARAM);
  const [viewParam, setView] = useSearchParam(VIEW_PARAM);
  const activeKey = keyFromSlug(layerParam, Object.keys(LAYERS));
  const layer = activeKey ? LAYERS[activeKey] : null;
  const viewMode: ViewMode = viewParam === '2d' ? '2d' : '3d';

  const [overlayOpacity, setOverlayOpacity] = useState<number>(0.7);
  const [hoverCoord, setHoverCoord] = useState<coordinateString | null>(null);
  const globeRef = useRef<HTMLDivElement>(null);
  const { stage, rim, isMoving, ...way } = useSiteWindow(inColony);
  // A link to a colony map begins without the planet. It gets ready for the way back a bit later.
  const [hasGlobe, setHasGlobe] = useState(!inColony);
  if (!inColony && !hasGlobe) setHasGlobe(true);
  const isThere = colony.template !== null;
  useEffect(() => {
    if (hasGlobe || !isThere) return;
    const id = window.setTimeout(() => setHasGlobe(true), 1500);
    return () => window.clearTimeout(id);
  }, [hasGlobe, isThere]);
  const weights = useWeights();

  // Only score the sites when the match layer is actually shown
  const scores = useMemo(
    () => (mapData && layer?.kind === 'score' ? scoreSites(mapData, weights) : null),
    [mapData, layer, weights],
  );

  const overlayPixels = useMemo(
    () => (mapData && layer ? layerPixels(layer, { mapData, scores, finderMatches }) : null),
    [mapData, layer, scores, finderMatches],
  );

  // Real min/max for scale layers with a unit (Altitude, Temperature, Challenge)
  const range = useMemo(
    () =>
      mapData && layer?.kind === 'scale' && layer.unit
        ? extent(gridValues(mapData, layer.value))
        : null,
    [mapData, layer],
  );

  const handleKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    const delta = KEY_DELTAS[e.key];
    if (!delta) return;
    e.preventDefault();
    const step = e.shiftKey ? 5 : 1;
    const next = offsetCoordinate(coordString ?? '0S0E', delta[0] * step, delta[1] * step);
    if (next) setCoordString(next);
  };

  const failure = (
    <p className="map-failure" role="alert">
      {t('The map cannot be shown. Maybe WebGL is switched off in your browser.')}
    </p>
  );

  const unit = layer?.kind === 'scale' ? (layer.unit ?? '') : '';
  const format = (n: number) => `${t.number(n)}${unit}`;

  return (
    <div className="Map-container card">
      <div className="controls-bar">
        <div className="segmented level-switch" role="group" aria-label={t('Map')}>
          <Link to={mapUrl(coordString) + search} aria-current={!inColony || undefined}>
            Mars
          </Link>
          {coordString ? (
            <Link
              to={colonyUrl(coordString) + search}
              aria-current={inColony || undefined}
              onPointerEnter={onPrepareColony}
              onFocus={onPrepareColony}
            >
              {t('Colony Map')}
            </Link>
          ) : (
            <button type="button" disabled title={t('Select a site')}>
              {t('Colony Map')}
            </button>
          )}
        </div>

        <div className="segmented" role="group" aria-label={t('Map view')}>
          {(['2d', '3d'] as const).map((mode) => (
            <button
              key={mode}
              type="button"
              onClick={() => setView(mode === '2d' ? '2d' : null)}
              aria-pressed={viewMode === mode}
            >
              {mode.toUpperCase()}
            </button>
          ))}
        </div>

        {!inColony && (
          <LayerPicker active={activeKey} onSelect={(key) => setLayer(key && slugify(key))} />
        )}
      </div>

      <div className="map-stage-wrap">
        <div
          ref={stage}
          className={['map-stage', inColony && 'in-colony', isMoving && 'is-moving']
            .filter(Boolean)
            .join(' ')}
        >
          {/* ---- The planet, 2D and 3D ---- */}
          {hasGlobe && (
            <div
              ref={globeRef}
              className="globe-stage"
              inert={inColony || isMoving}
              tabIndex={0}
              role="application"
              aria-label={t(
                'Mars map. Click to select a landing site, or use the arrow keys to move the selection (Shift moves 5°).',
              )}
              onKeyDown={handleKeyDown}
              onPointerDown={() => globeRef.current?.focus({ preventScroll: true })}
            >
              <div className="map-canvas-layer">
                <ErrorBoundary fallback={failure}>
                  <Suspense
                    fallback={
                      <div className="globe-loading">
                        <span className="globe-loading-text">{t('Initialising Map…')}</span>
                      </div>
                    }
                  >
                    <GlobeMap
                      viewMode={viewMode}
                      coordString={coordString}
                      setCoordString={setCoordString}
                      overlayPixels={overlayPixels}
                      overlayOpacity={overlayOpacity}
                      onHoverCoordinate={setHoverCoord}
                      inColony={inColony}
                      isMoving={isMoving}
                      {...way}
                    />
                    {!coordString && (
                      <p className="map-hint">{t('Click the map to pick a landing site')}</p>
                    )}
                  </Suspense>
                </ErrorBoundary>
              </div>

              {hoverCoord && (
                <div className="map-hud" aria-hidden="true">
                  {hoverCoord}
                  {scores?.(hoverCoord) !== undefined && (
                    <>
                      {' '}
                      · {t('match')} {t.number(scores(hoverCoord)!, 1)}
                    </>
                  )}
                </div>
              )}
            </div>
          )}

          {(inColony || isMoving) && (
            <ErrorBoundary fallback={failure}>
              <ColonyStage
                colony={colony}
                view={viewMode}
                isMoving={isMoving}
                isLeaving={!inColony}
              />
            </ErrorBoundary>
          )}
          {isMoving && (
            <svg className="window-rim" aria-hidden="true">
              <polygon ref={rim} />
            </svg>
          )}
        </div>

        {/* ---- Active heatmap: legend, opacity and close, right on the map ---- */}
        {layer && !inColony && (
          <div
            className="layer-bar"
            role="group"
            aria-label={t('{label} heatmap', { label: t(layer.label) })}
          >
            <span className="layer-bar-name">{t(layer.label)}</span>

            {layer.kind === 'categories' && (
              <div className="legend-swatches">
                {layer.categories.map((c) => (
                  <span key={c.label}>
                    <i style={{ background: c.color }} />
                    {t(c.label)}
                  </span>
                ))}
              </div>
            )}

            {(layer.kind === 'scale' || layer.kind === 'score') && (
              <div className="legend-scale">
                <span>{range ? format(range[0]) : layer.kind === 'score' ? '0' : t('Low')}</span>
                <span className="legend-bar" style={{ background: cssGradient(layer.stops) }} />
                <span>{range ? format(range[1]) : layer.kind === 'score' ? '100' : t('High')}</span>
                {layer.kind === 'score' && (
                  <Link className="layer-bar-link" to="/finder" state={OPEN_PREFERENCES}>
                    {t('Preferences')}
                  </Link>
                )}
              </div>
            )}

            {layer.kind === 'finder' && (
              <div className="legend-scale">
                <span className="legend-dot" style={{ background: layer.stops[0] }} />
                <span>
                  {finderMatches
                    ? t('{n} matching sites', { n: t.number(finderMatches.size) })
                    : t('No Finder filters set')}
                </span>
                <Link className="layer-bar-link" to="/finder">
                  {t(finderMatches ? 'Edit filters' : 'Set filters')}
                </Link>
              </div>
            )}

            <label className="opacity-control">
              <span className="visually-hidden">{t('Heatmap opacity')}</span>
              <input
                className="opacity-slider"
                type="range"
                min="0"
                max="1"
                step="0.05"
                value={overlayOpacity}
                onChange={(e) => setOverlayOpacity(parseFloat(e.target.value))}
                style={{ '--fill': `${overlayOpacity * 100}%` } as React.CSSProperties}
              />
              <output>{Math.round(overlayOpacity * 100)}%</output>
            </label>

            <button
              type="button"
              className="layer-bar-close"
              onClick={() => setLayer(null)}
              aria-label={t('Hide heatmap')}
              title={t('Hide heatmap')}
            >
              <svg viewBox="0 0 24 24" aria-hidden="true">
                <path d="M6 6l12 12M18 6 6 18" />
              </svg>
            </button>
          </div>
        )}
      </div>
    </div>
  );
}

export default Map;
