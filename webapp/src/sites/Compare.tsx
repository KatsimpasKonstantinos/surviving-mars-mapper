import { useEffect, useRef, type ReactNode } from 'react';
import { Link, useLocation, useNavigate } from 'react-router';
import type { coordinateString, MapData, MapDataEntry } from '../types';
import PageWrapper from '../components/PageWrapper';
import Meter from '../components/Meter';
import ScoreBar from '../components/ScoreBar';
import Clipboard from '../components/App/Clipboard';
import BreakthroughTooltip from '../components/BreakthroughTooltip';
import { getMapImageSrc } from '../helper/MapPreview';
import { getBreakthroughImageSrc } from '../helper/BreakthroughPreview';
import { useTranslate } from '../i18n';
import type { Text } from '../i18n/de';
import { breakthroughUrl, colonyUrl, compareUrl, mapUrl, readPath } from '../helper/urls';
import { OPEN_PREFERENCES } from '../data/finderSession';
import { MAX_COMPARE, parseSites, setCompareSites, useCompareSites } from '../data/compare';
import { SCORE_CRITERIA, scoreSites, useWeights } from '../data/score';
import { RESOURCES, THREATS } from '../data/attributes';
import { firstBreakthroughs, usePool } from '../data/dlc';
import { useRules } from '../data/mapRules';
import './Compare.css';

interface CompareProps {
  mapData: MapData;
}

interface Row {
  label: Text;
  /** Extra content in the row header, below the label */
  note?: ReactNode;
  render: (entry: MapDataEntry, site: coordinateString) => ReactNode;
  /** Value used to mark the best site in this row (omit when there is no "better") */
  best?: {
    value: (entry: MapDataEntry, site: coordinateString) => number | undefined;
    higher: boolean;
  };
}

function Compare({ mapData }: CompareProps) {
  const t = useTranslate();
  const pinned = useCompareSites();
  const weights = useWeights();
  const pool = usePool();
  const rules = useRules();
  const scores = scoreSites(mapData, weights);

  const sites = pinned.filter((s) => mapData[s]);
  const url = compareUrl(sites);

  // A shared link (/compare/12N45E/22N33W) replaces the pinned list once; after that the
  // address follows the list, so it can be shared too.
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const adoptedLink = useRef(false);
  useEffect(() => {
    if (!adoptedLink.current) {
      adoptedLink.current = true;
      const linked = parseSites(readPath(pathname).rest.join(','));
      if (linked.length) {
        setCompareSites(linked);
        return;
      }
    }
    if (url !== pathname) void navigate(url, { replace: true });
  }, [url, pathname, navigate]);

  /**
   * "Best" follows the match preferences: wanting more meteors highlights the most meteors.
   * Ignored criteria fall back to `fallback` (more resources, fewer disasters) or no highlight.
   */
  const preferred = (key: string, fallback?: 'higher' | 'lower'): Row['best'] => {
    const weight = weights[key] ?? 0;
    const direction = weight > 0 ? 'higher' : weight < 0 ? 'lower' : fallback;
    const criterion = SCORE_CRITERIA.find((c) => c.key === key);
    if (!direction || !criterion) return undefined;
    return { value: criterion.value, higher: direction === 'higher' };
  };

  const rows: Row[] = [
    // Always shown, right below the site names: the reason to compare in the first place
    {
      label: 'Match',
      note: (
        <Link className="panel-link compare-row-link" to="/finder" state={OPEN_PREFERENCES}>
          {t(scores ? 'Preferences' : 'Set preferences')}
        </Link>
      ),
      render: (_, s) => <ScoreBar value={scores?.(s)} />,
      best: scores ? { value: (_, s) => scores(s), higher: true } : undefined,
    },
    {
      label: 'Colony Map',
      render: (e, site) => (
        <Link
          className="map-thumb"
          to={colonyUrl(site, rules)}
          title={t('Open the colony map')}
          aria-label={t('Open the colony map')}
        >
          <img src={getMapImageSrc(e.MapTemplateID)} alt="" />
        </Link>
      ),
    },
    { label: 'Altitude', render: (e) => `${t.number(e.Altitude)} m` },
    { label: 'Temperature', render: (e) => `${e.Temperature}°C` },
    { label: 'Terrain', render: (e) => t.data(e.Topography), best: preferred('terrain') },
    { label: 'Challenge', render: (e) => `${e.Difficulty}%`, best: preferred('challenge') },
    // Without a preference: fewer disasters, more resources
    ...[...THREATS, ...RESOURCES].map((a): Row => ({
      label: a.label,
      render: (e) => <Meter value={e[a.bars]} label={a.label} />,
      best: preferred(a.criterion, a.kind === 'threat' ? 'lower' : 'higher'),
    })),
    {
      label: 'First breakthroughs',
      render: (e, s) => (
        <div className="compare-breakthroughs">
          {firstBreakthroughs(e.xxhashShuffleBreakThroughTech, pool).map((tech) => (
            <BreakthroughTooltip id={tech} key={tech} showWithoutDescription>
              <Link
                to={breakthroughUrl(s, pool, [tech])}
                aria-label={t('{name}: open the tree with this pick', { name: t.tech(tech) })}
              >
                <img src={getBreakthroughImageSrc(tech)} alt="" />
              </Link>
            </BreakthroughTooltip>
          ))}
        </div>
      ),
    },
  ];

  /** Sites holding the best value of a row (only meaningful with 2+ sites) */
  const bestSites = (row: Row) => {
    if (!row.best || sites.length < 2) return new Set<string>();
    const values = sites.map((s) => row.best!.value(mapData[s], s));
    const valid = values.filter((v): v is number => v !== undefined);
    if (valid.length < 2 || new Set(valid).size === 1) return new Set<string>();
    const target = row.best.higher ? Math.max(...valid) : Math.min(...valid);
    return new Set(sites.filter((_, i) => values[i] === target));
  };

  if (!sites.length)
    return (
      <PageWrapper>
        <div className="Compare">
          <h1>{t('Compare sites')}</h1>
          <section className="card compare-empty">
            <p>{t('No sites pinned yet.')}</p>
            <p>
              {t.rich(
                'Pin up to {n} landing sites with the compare button next to the coordinate on the {map}, or in the {finder}, to see them side by side.',
                {
                  n: MAX_COMPARE,
                  map: <Link to="/">{t('map')}</Link>,
                  finder: <Link to="/finder">{t('Finder')}</Link>,
                },
              )}
            </p>
          </section>
        </div>
      </PageWrapper>
    );

  return (
    <PageWrapper>
      <div className="Compare">
        <div className="compare-header">
          <h1>{t('Compare sites')}</h1>
          <Clipboard
            copy={() => window.location.origin + url}
            label={t('Copy link to this comparison')}
            icon="link"
          />
          <button type="button" className="btn compare-clear" onClick={() => setCompareSites([])}>
            {t('Clear all')}
          </button>
        </div>

        <div className="card">
          <div className="compare-scroll">
            <table className="compare-table">
              <thead>
                <tr>
                  <th scope="col" className="compare-corner">
                    {t('{n} of {total}', { n: sites.length, total: MAX_COMPARE })}
                  </th>
                  {sites.map((site) => (
                    <th scope="col" key={site}>
                      <div className="compare-site">
                        <Link to={mapUrl(site)} className="compare-coord">
                          {site}
                        </Link>
                        <button
                          type="button"
                          className="compare-remove"
                          onClick={() => setCompareSites(pinned.filter((s) => s !== site))}
                          aria-label={t('Remove {site} from comparison', { site })}
                          title={t('Remove')}
                        >
                          <svg viewBox="0 0 24 24" aria-hidden="true">
                            <path d="M6 6l12 12M18 6 6 18" />
                          </svg>
                        </button>
                      </div>
                      <div className="compare-name">
                        {t.data(mapData[site].SiteName || 'Colony Site')}
                      </div>
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {rows.map((row) => {
                  const best = bestSites(row);
                  return (
                    <tr key={row.label}>
                      <th scope="row">
                        {t(row.label)}
                        {row.note}
                      </th>
                      {sites.map((site) => (
                        <td key={site} className={best.has(site) ? 'best' : undefined}>
                          {row.render(mapData[site], site)}
                        </td>
                      ))}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <p className="compare-note">
            {t(
              'Highlighted is the best value of a row by your match preferences. Without one, more resources and fewer disasters are better. Sites with the same bars can still differ a little.',
            )}
          </p>
        </div>
      </div>
    </PageWrapper>
  );
}

export default Compare;
