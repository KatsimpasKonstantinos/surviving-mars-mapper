import { useState } from 'react';
import { Link, useLocation } from 'react-router';
import './Home.css';
import Map from '../components/App/Map';
import type { coordinateString, MapData } from '../types';
import Clipboard from '../components/App/Clipboard';
import CoordinateInput from '../components/CoordinateInput';
import PageWrapper from '../components/PageWrapper';
import Meter from '../components/Meter';
import CompareToggle from '../components/CompareToggle';
import ColonyFinds from '../components/colony/ColonyFinds';
import ColonyVersions from '../components/colony/ColonyVersions';
import { placeName } from '../helper';
import { getMapImageSrc } from '../helper/MapPreview';
import { getBreakthroughImageSrc } from '../helper/BreakthroughPreview';
import { useTranslate } from '../i18n';
import BreakthroughTooltip from '../components/BreakthroughTooltip';
import { breakthroughUrl, colonyUrl, mapUrl } from '../helper/urls';
import { useColony } from '../hooks/useColony';
import { RESOURCES, THREATS } from '../data/attributes';
import { firstBreakthroughs, usePool } from '../data/dlc';
import { useRules } from '../data/mapRules';

interface HomeProps {
  coordString: coordinateString | null;
  setCoordString: (val: coordinateString | null) => void;
  /** Shows the colony map of the selected site instead of the planet */
  inColony: boolean;
  mapData: MapData | null;
  progress: number;
  error: string | null;
  finderMatches: ReadonlySet<string> | null;
}

function Home({
  coordString,
  setCoordString,
  inColony,
  mapData,
  progress,
  error,
  finderMatches,
}: HomeProps) {
  const t = useTranslate();
  const { search } = useLocation();
  const activeData = coordString && mapData ? mapData[coordString] : null;
  /** The site whose colony map is loaded: it is open, was the last one, or will probably be next */
  const [colonySite, setColonySite] = useState<coordinateString | null>(null);
  if (inColony && colonySite !== coordString) setColonySite(coordString);
  const colony = useColony(colonySite, (colonySite && mapData?.[colonySite]) || null);
  const prepareColony = () => setColonySite(coordString);
  const pool = usePool();
  const rules = useRules();
  const siteName = activeData ? t.data(placeName(activeData)) : '';
  const isLoading = !mapData && !error;
  const placeholder = isLoading ? '…' : '–';

  const shareUrl = () =>
    coordString &&
    window.location.origin + (inColony ? colonyUrl(coordString, rules) : mapUrl(coordString));

  return (
    <PageWrapper>
      <div className="Home">
        <div className="main-container">
          <aside className="info-panel" aria-label={t('Selected landing site')}>
            <section className="location-card card">
              <div className="location-header">
                {/* Preview of the colony map; enlarges on hover, opens the map on click */}
                {coordString && activeData && !inColony ? (
                  <Link
                    className="map-thumb"
                    to={colonyUrl(coordString, rules, search)}
                    title={t('Open the colony map')}
                    aria-label={t('Open the colony map')}
                    onPointerEnter={prepareColony}
                    onFocus={prepareColony}
                  >
                    <img src={getMapImageSrc(activeData.MapTemplateID)} alt="" decoding="async" />
                  </Link>
                ) : (
                  <div className="map-thumb">
                    {activeData && (
                      <img
                        src={getMapImageSrc(activeData.MapTemplateID)}
                        alt={t('Map template {id}', { id: activeData.MapTemplateID })}
                        title={activeData.MapTemplateID}
                      />
                    )}
                  </div>
                )}
                <div className="location-title">
                  <h1
                    className={
                      [siteName ? 'hasColonyName' : '', siteName.length > 16 ? 'long-name' : '']
                        .join(' ')
                        .trim() || undefined
                    }
                    title={siteName || undefined}
                  >
                    {siteName || t(coordString ? 'Colony Site' : 'Select a site')}
                  </h1>
                  <div className="coordinate-field">
                    <CoordinateInput
                      key={coordString ?? ''}
                      value={coordString}
                      onCommit={setCoordString}
                    />
                    {coordString && (
                      <div className="coordinate-actions">
                        <Clipboard copy={coordString} label={t('Copy coordinate')} />
                        <Clipboard
                          copy={shareUrl}
                          label={t('Copy link to this site')}
                          icon="link"
                        />
                        <CompareToggle site={activeData ? coordString : null} />
                      </div>
                    )}
                  </div>
                </div>
              </div>

              {isLoading && (
                <div className="panel-loading" role="status">
                  <div className="panel-loading-bar">
                    <div style={{ width: `${progress}%` }} />
                  </div>
                  <span>{t('Loading site data… {n}%', { n: progress })}</span>
                </div>
              )}
              {error && (
                <p className="panel-error" role="alert">
                  {t('Site data could not be loaded.')}
                </p>
              )}

              <dl className="stats-grid">
                <div className="stat">
                  <dt>{t('Altitude')}</dt>
                  <dd>{activeData ? `${t.number(activeData.Altitude)} m` : placeholder}</dd>
                </div>
                <div className="stat">
                  <dt>{t('Temp.')}</dt>
                  <dd>{activeData ? `${activeData.Temperature}°C` : placeholder}</dd>
                </div>
                <div className="stat">
                  <dt>{t('Terrain')}</dt>
                  <dd>{activeData ? t.data(activeData.Topography) : placeholder}</dd>
                </div>
                <div className="stat">
                  <dt>{t('Challenge')}</dt>
                  <dd>{activeData ? `${activeData.Difficulty}%` : placeholder}</dd>
                </div>
              </dl>
            </section>

            {inColony ? (
              <>
                <ColonyVersions colony={colony} />
                <ColonyFinds colony={colony} />
              </>
            ) : (
              <>
                <section className="analysis-card card">
                  <div className="analysis-section">
                    <div className="analysis-column">
                      <h2 className="card-label">{t('Threats')}</h2>
                      {THREATS.map(({ bars, label }) => (
                        <div className="analysis-row" key={bars}>
                          <Meter value={activeData?.[bars] ?? 0} label={label} />
                          <div className="analysis-name">{t(label)}</div>
                        </div>
                      ))}
                    </div>

                    <div className="analysis-column">
                      <h2 className="card-label">{t('Resources')}</h2>
                      {RESOURCES.map(({ bars, label }) => (
                        <div className="analysis-row" key={bars}>
                          <Meter value={activeData?.[bars] ?? 0} label={label} />
                          <div className="analysis-name">{t(label)}</div>
                        </div>
                      ))}
                    </div>
                  </div>
                </section>

                <section className="breakthrough-preview card">
                  <div className="card-header">
                    <h2 className="card-label">{t('First breakthrough choice')}</h2>
                    {activeData && (
                      <Link className="panel-link" to={breakthroughUrl(coordString, pool)}>
                        {t('Full tree →')}
                      </Link>
                    )}
                  </div>
                  <ul>
                    {activeData
                      ? firstBreakthroughs(activeData.xxhashShuffleBreakThroughTech, pool).map(
                          (tech) => (
                            <li key={tech}>
                              <BreakthroughTooltip id={tech}>
                                {/* Opens the tree with this breakthrough already picked */}
                                <Link
                                  className="bt-item"
                                  to={breakthroughUrl(coordString, pool, [tech])}
                                >
                                  <img src={getBreakthroughImageSrc(tech)} alt="" />
                                  <span>{t.tech(tech)}</span>
                                </Link>
                              </BreakthroughTooltip>
                            </li>
                          ),
                        )
                      : [0, 1, 2].map((i) => (
                          <li key={i} className="placeholder" aria-hidden="true">
                            <div className="breakthrough-placeholder" />
                            <span />
                          </li>
                        ))}
                  </ul>
                </section>
              </>
            )}
          </aside>

          <section className="map-section" aria-label={t('Mars map')}>
            <Map
              coordString={coordString}
              setCoordString={setCoordString}
              mapData={mapData}
              finderMatches={finderMatches}
              inColony={inColony}
              colony={colony}
              onPrepareColony={prepareColony}
            />
          </section>
        </div>
      </div>
    </PageWrapper>
  );
}

export default Home;
