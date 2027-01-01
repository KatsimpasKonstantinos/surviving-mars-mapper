import { useRules } from '../../data/mapRules';
import { MAP_RULES, type MapRule } from '../../helper/mapRules';
import { useToggleRule } from '../../hooks/useUrlSync';
import { useTranslate } from '../../i18n';
import MapMenu from '../App/MapMenu';

/** Menu with everything that changes the map of a colony besides its site */
export default function ColonyRules() {
  const t = useTranslate();
  const rules = useRules();
  const toggle = useToggleRule();
  const active = MAP_RULES.filter(({ id }) => rules.includes(id));

  const chip = ({ id, name }: (typeof MAP_RULES)[number]) => (
    <button
      key={id}
      type="button"
      role="menuitemcheckbox"
      aria-checked={rules.includes(id)}
      className="map-menu-chip"
      onClick={() => toggle(id)}
    >
      <CheckMark />
      {t(name)}
    </button>
  );
  const isSponsor = (id: MapRule) => id === 'Paradox';

  return (
    <MapMenu
      sign={<RulesIcon />}
      name={
        active.length === 1
          ? t(active[0].name)
          : active.length
            ? t('{n} game rules', { n: active.length })
            : t('Game rules')
      }
      shortName={t('Rules') + (active.length ? ` (${active.length})` : '')}
      isActive={active.length > 0}
      label={t('Game rules')}
    >
      {() => (
        <>
          <div>
            <div className="map-menu-label">{t('Game rules')}</div>
            <div className="map-menu-chips">
              {MAP_RULES.filter(({ id }) => !isSponsor(id)).map(chip)}
            </div>
          </div>
          <div>
            <div className="map-menu-label">{t('Sponsor')}</div>
            <div className="map-menu-chips">
              {MAP_RULES.filter(({ id }) => isSponsor(id)).map(chip)}
            </div>
          </div>
          <p className="map-menu-hint">
            {t('All other rules and sponsors leave the map as it is.')}
          </p>
        </>
      )}
    </MapMenu>
  );
}

function RulesIcon() {
  return (
    <svg className="map-menu-icon" viewBox="0 0 24 24" aria-hidden="true">
      <path d="M4 7h9M19 7h1M4 17h1M11 17h9" />
      <circle cx="16" cy="7" r="3" />
      <circle cx="8" cy="17" r="3" />
    </svg>
  );
}

function CheckMark() {
  return (
    <svg className="map-menu-check" viewBox="0 0 16 16" aria-hidden="true">
      <path d="m3.5 8.5 3 3 6-7" />
    </svg>
  );
}
