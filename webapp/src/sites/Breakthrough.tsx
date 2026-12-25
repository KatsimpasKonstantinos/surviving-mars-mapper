import { Fragment, useEffect, useMemo, useRef } from 'react';
import { Link, useLocation, useNavigate } from 'react-router';
import type { coordinateString, MapData } from '../types';
import './Breakthrough.css';
import { useTranslate } from '../i18n';
import { placeName } from '../helper';
import { computeBreakthroughTiers } from '../helper/BreakthroughTiers';
import { ALL_DLCS_POOL, DLCS } from '../helper/breakthroughPool';
import { usePool } from '../data/dlc';
import { getBreakthroughImageSrc } from '../helper/BreakthroughPreview';
import BreakthroughTooltip from '../components/BreakthroughTooltip';
import PageWrapper from '../components/PageWrapper';
import CoordinateInput from '../components/CoordinateInput';
import Clipboard from '../components/App/Clipboard';
import CompareToggle from '../components/CompareToggle';
import { breakthroughUrl, mapUrl, readPath, readPicks } from '../helper/urls';

/** A rough guess: by this choice, asteroid visits or events have often changed the order */
const UNCERTAIN_FROM = 6;

interface BreakthroughProps {
  coordString: coordinateString | null;
  setCoordString: (val: coordinateString | null) => void;
  mapData: MapData;
}

function Breakthrough({ coordString, setCoordString, mapData }: BreakthroughProps) {
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const t = useTranslate();
  const pool = usePool();
  const site = coordString ? mapData[coordString] : undefined;

  // The picks live in the address (/breakthrough/12N45E/hive-mind/…) so a plan can be shared.
  // Anything that is not a valid choice for this site is dropped.
  const { tiers, activePath } = useMemo(() => {
    if (!site) return { tiers: [] as string[][], activePath: [] as string[] };
    const seed = BigInt(site.xxhashShuffleBreakThroughTech);
    const inUrl = readPath(pathname);
    // The address lags behind for a moment after the site was changed
    const requested = inUrl.site === coordString ? readPicks(inUrl.rest) : [];
    const all = computeBreakthroughTiers(seed, pool, requested);
    let valid = 0;
    while (valid < requested.length && all[valid].includes(requested[valid])) valid++;
    return { tiers: all.slice(0, valid + 1), activePath: requested.slice(0, valid) };
  }, [site, coordString, pool, pathname]);

  // One more level: for each option of the open choice, what the choice after it offers.
  const lookahead = useMemo(() => {
    const open = tiers.at(-1);
    if (!site || !open) return new Map<string, string[]>();
    const seed = BigInt(site.xxhashShuffleBreakThroughTech);
    return new Map(
      open.map((tech) => [
        tech,
        computeBreakthroughTiers(seed, pool, [...activePath, tech]).at(-1)!,
      ]),
    );
  }, [site, pool, tiers, activePath]);

  // When a pick adds a new tier, bring it into view (the tree grows downwards).
  const listRef = useRef<HTMLOListElement>(null);
  const prevTierCount = useRef(tiers.length);
  useEffect(() => {
    if (tiers.length > prevTierCount.current) {
      listRef.current?.lastElementChild?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }
    prevTierCount.current = tiers.length;
  }, [tiers.length]);

  const setPath = (path: string[]) =>
    void navigate(breakthroughUrl(coordString, pool, path), { replace: true });

  const handleNodeClick = (techId: string, tierIndex: number) => {
    setPath([...activePath.slice(0, tierIndex), techId]);
  };

  const facts = site && [
    t.data(placeName(site)),
    t.data(site.Topography),
    t('Challenge {n}%', { n: site.Difficulty }),
  ];

  const siteInput = (
    <CoordinateInput key={coordString ?? ''} value={coordString} onCommit={setCoordString} />
  );

  if (!coordString || !site)
    return (
      <PageWrapper>
        <div className="Breakthrough-select-coordinate">
          <h1>{t('Breakthroughs')}</h1>
          <p>
            {t.rich('Enter a coordinate or select a site on the {map} to view its breakthroughs.', {
              map: (
                <Link className="panel-link" to="/">
                  {t('map')}
                </Link>
              ),
            })}
          </p>
          {siteInput}
        </div>
      </PageWrapper>
    );

  return (
    <div className="Breakthrough card">
      <PageWrapper>
        <div className="breakthrough-header">
          <h1>{t('Breakthroughs')}</h1>
          <div className="breakthrough-site">
            {siteInput}
            <Clipboard
              copy={() => window.location.origin + breakthroughUrl(coordString, pool, activePath)}
              label={t('Copy link to this breakthrough path')}
              icon="link"
            />
          </div>
          <p className="breakthrough-meta">
            {facts?.filter(Boolean).map((fact) => (
              <Fragment key={fact}>
                <span>{fact}</span> ·{' '}
              </Fragment>
            ))}
            <Link className="panel-link" to={mapUrl(coordString)}>
              {t('Show on map')}
            </Link>
            <CompareToggle site={coordString} variant="chip" />
          </p>
          <p className="breakthrough-help">
            {t(
              'Pick one breakthrough per choice. Below each option you see what the choice after it would offer; click one of those to pick both.',
            )}
          </p>
          <p className="breakthrough-help">
            {t.rich(
              'For anomalies on the surface, with {dlcs}. Change that under {menu} at the top.',
              {
                dlcs: (
                  <strong>
                    {pool === ALL_DLCS_POOL
                      ? t('all DLCs')
                      : DLCS.filter((d) => pool.dlcs.includes(d.id))
                          .map((d) => d.name)
                          .join(', ') || t('no DLC that changes breakthroughs')}
                  </strong>
                ),
                menu: <em>DLCs</em>,
              },
            )}
          </p>
        </div>

        <ol className="anomaly-tree-container" ref={listRef}>
          {tiers.map((tierTechs, tierIndex) => {
            const picked = activePath[tierIndex];

            return (
              <li
                className={`tree-tier${tierIndex + 1 >= UNCERTAIN_FROM ? ' uncertain' : ''}`}
                key={tierIndex}
              >
                <h2 className="tier-title">{t('Choice {n}', { n: tierIndex + 1 })}</h2>
                {tierIndex + 1 === UNCERTAIN_FROM && (
                  <p className="tier-warning">
                    <span className="tier-warning-badge" aria-hidden="true">
                      !
                    </span>
                    {t(
                      'From here on the order may differ: visiting asteroids or getting breakthroughs from events changes it.',
                    )}
                  </p>
                )}
                <div className="tech-nodes">
                  {tierTechs.map((tech) => {
                    const classes = ['tech-node'];
                    if (picked === tech) classes.push('active');
                    else if (picked) classes.push('dimmed');
                    const name = t.tech(tech);
                    const next = picked ? undefined : lookahead.get(tech);
                    return (
                      <div className="tech-option" key={tech}>
                        <BreakthroughTooltip id={tech}>
                          <button
                            type="button"
                            className={classes.join(' ')}
                            aria-pressed={picked === tech}
                            onClick={() => handleNodeClick(tech, tierIndex)}
                          >
                            <img src={getBreakthroughImageSrc(tech)} alt="" className="tech-icon" />
                            <span className="tech-name">{name}</span>
                          </button>
                        </BreakthroughTooltip>
                        {next && next.length > 0 && (
                          <div
                            className="tech-next"
                            role="group"
                            aria-label={t('After {name}', { name })}
                          >
                            <span className="tech-next-label">{t('Then')}</span>
                            {next.map((nextTech) => (
                              <BreakthroughTooltip
                                id={nextTech}
                                key={nextTech}
                                showWithoutDescription
                              >
                                <button
                                  type="button"
                                  className="tech-next-item"
                                  aria-label={t('Pick {name}, then {next}', {
                                    name,
                                    next: t.tech(nextTech),
                                  })}
                                  onClick={() =>
                                    setPath([...activePath.slice(0, tierIndex), tech, nextTech])
                                  }
                                >
                                  <img src={getBreakthroughImageSrc(nextTech)} alt="" />
                                </button>
                              </BreakthroughTooltip>
                            ))}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              </li>
            );
          })}
        </ol>

        {activePath.length > 0 && (
          <button type="button" className="btn breakthrough-reset" onClick={() => setPath([])}>
            {t('Clear choices')}
          </button>
        )}

        <p className="breakthrough-credit">
          {t.rich('Descriptions: {wiki} ({license})', {
            wiki: (
              <a className="panel-link" href="https://survivingmars.paradoxwikis.com/Breakthrough">
                Surviving Mars Wiki
              </a>
            ),
            license: (
              <a className="panel-link" href="https://creativecommons.org/licenses/by-nc-sa/3.0/">
                CC BY-NC-SA 3.0
              </a>
            ),
          })}
        </p>
      </PageWrapper>
    </div>
  );
}

export default Breakthrough;
