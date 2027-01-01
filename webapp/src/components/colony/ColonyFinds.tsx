import { setDepth, showAllLayers, toggleLayer } from '../../data/colonyView';
import { useRules } from '../../data/mapRules';
import { DEPTH_FILTERS } from '../../helper/colonyFinds';
import type { Colony } from '../../hooks/useColony';
import { useTranslate } from '../../i18n';
import { LAYERS, type Layer } from './finds';
import './ColonyFinds.css';

const DEPTH_LABELS = { all: 'All', shallow: 'Shallow', deep: 'Deep' } as const;

/** What is on the colony map. A click shows only that, more clicks add others. */
export default function ColonyFinds({ colony }: { colony: Colony }) {
  const t = useTranslate();
  const { shown, depth, chosen, point } = colony;
  const rules = useRules();

  const tile = (layer: Layer) => {
    const { label, sign } = LAYERS[layer];
    const count = shown?.counts[layer] ?? 0;
    const isChosen = chosen.includes(layer);
    return (
      <button
        key={layer}
        type="button"
        className="find"
        aria-pressed={isChosen}
        disabled={!count && !isChosen}
        data-faded={(chosen.length > 0 && !isChosen) || undefined}
        onClick={() => toggleLayer(layer)}
        onPointerEnter={(e) => {
          if (e.pointerType !== 'touch') point(layer);
        }}
        onPointerLeave={() => point(null)}
      >
        <img src={sign} alt="" />
        <strong>{shown ? t.number(count) : '…'}</strong>
        <span>{t(label)}</span>
      </button>
    );
  };

  return (
    <section className="colony-finds card" aria-label={t('Finds')}>
      <div className="card-header">
        <h2 className="card-label">{t('Finds')}</h2>
        {chosen.length > 0 && (
          <button type="button" className="show-all" onClick={showAllLayers}>
            {t('Show all')}
          </button>
        )}
      </div>
      <div className="segmented" role="group" aria-label={t('Depth of the finds')}>
        {DEPTH_FILTERS.map((filter) => (
          <button
            key={filter}
            type="button"
            aria-pressed={depth === filter}
            title={
              filter === 'deep'
                ? t('Deep finds only appear with the technology Deep Scanning.')
                : undefined
            }
            onClick={() => setDepth(filter)}
          >
            {t(DEPTH_LABELS[filter])}
            {filter === 'deep' && <span className="deep-sign" aria-hidden="true" />}
          </button>
        ))}
      </div>
      <div className="find-grid">{(Object.keys(LAYERS) as Layer[]).map(tile)}</div>
      {rules.includes('ChaosTheory') && (
        <p className="finds-note">
          {t(
            'With Chaos Theory, four of these breakthroughs disappear at random when the colony starts.',
          )}
        </p>
      )}
    </section>
  );
}
