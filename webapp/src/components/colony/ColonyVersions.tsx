import type { Colony } from '../../hooks/useColony';
import { useTranslate } from '../../i18n';
import './ColonyVersions.css';

/** At one site in ten, the game picks one of several maps */
export default function ColonyVersions({ colony }: { colony: Colony }) {
  const t = useTranslate();
  const { versions, version, setVersion } = colony;
  if (!versions.length) return null;
  return (
    <section className="colony-versions card" aria-label={t('Maps of this site')}>
      <div className="card-header">
        <h2 className="card-label">{t('{n} possible maps', { n: versions.length })}</h2>
        <div className="segmented" role="group" aria-label={t('Maps of this site')}>
          {versions.map((chance, i) => (
            <button
              key={i}
              type="button"
              aria-pressed={i === version}
              onClick={() => setVersion(i)}
            >
              {t('Map {n}', { n: i + 1 })} <small>{t.number(Math.round(chance * 100))} %</small>
            </button>
          ))}
        </div>
      </div>
      <p>
        {t('The game picks one each time it starts. The landscape in 3D shows which one you have.')}
      </p>
    </section>
  );
}
