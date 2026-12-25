import { Link } from 'react-router';
import { useTranslate } from '../../i18n';
import {
  MAX_WEIGHT,
  PRESETS,
  SCORE_CRITERIA,
  sameWeights,
  setWeight,
  setWeights,
  totalWeight,
  useWeights,
  type ScoreCriterion,
} from '../../data/score';
import './ScoreWeights.css';

const GROUPS = ['Resources', 'Disasters', 'Site'] as const;
/** -2 … +2 */
const LEVELS = Array.from({ length: MAX_WEIGHT * 2 + 1 }, (_, i) => i - MAX_WEIGHT);
const SYMBOL: Record<number, string> = { [-2]: '‹‹', [-1]: '‹', 0: '·', 1: '›', 2: '››' };

const levelName = (level: number, { less, more }: ScoreCriterion) => {
  if (level === 0) return 'ignore';
  const word = level < 0 ? less : more;
  return Math.abs(level) === MAX_WEIGHT ? (`much ${word}` as const) : word;
};

/** What the player wants: less or more of each criterion, or ignore it. */
export default function ScoreWeights({ mapLink }: { mapLink: string }) {
  const t = useTranslate();
  const current = useWeights();
  const activePreset = PRESETS.find((p) => sameWeights(p.weights, current));
  const hasScore = totalWeight(current) > 0;

  return (
    <section className="ScoreWeights card" aria-label={t('Match preferences')}>
      <div className="sw-presets" role="group" aria-label={t('Presets')}>
        <span className="card-label">{t('Preset')}</span>
        {PRESETS.map((preset) => (
          <button
            key={preset.key}
            type="button"
            className={`sw-preset${activePreset === preset ? ' active' : ''}`}
            aria-pressed={activePreset === preset}
            onClick={() => setWeights(preset.weights)}
          >
            {t(preset.label)}
          </button>
        ))}
        <span className={`sw-preset custom${activePreset ? '' : ' active'}`}>{t('Custom')}</span>
      </div>

      <div className="sw-groups">
        {GROUPS.map((group) => (
          <div className="sw-group" key={group}>
            <h2 className="card-label">{t(group)}</h2>
            {SCORE_CRITERIA.filter((c) => c.group === group).map((c) => {
              const value = current[c.key] ?? 0;
              return (
                <div className="sw-row" key={c.key}>
                  <span className="sw-name">{t(c.label)}</span>
                  <span className="sw-end sw-less">{t(c.less)}</span>
                  <div className="sw-levels segmented" role="radiogroup" aria-label={t(c.label)}>
                    {LEVELS.map((level) => (
                      <button
                        key={level}
                        type="button"
                        role="radio"
                        aria-checked={value === level}
                        aria-label={t(levelName(level, c))}
                        title={t(levelName(level, c))}
                        className={value === level && level === 0 ? 'off' : undefined}
                        onClick={() => setWeight(c.key, level)}
                      >
                        {SYMBOL[level]}
                      </button>
                    ))}
                  </div>
                  <span className="sw-end">{t(c.more)}</span>
                </div>
              );
            })}
          </div>
        ))}
      </div>

      <div className="sw-footer">
        <span>
          {hasScore
            ? t(
                'The Match column ranks the sites by how well they fit (0–100). Use the column filters for hard requirements.',
              )
            : t('Everything is ignored. Pick less or more for at least one criterion.')}
        </span>
        <Link className="btn" to={mapLink} aria-disabled={!hasScore}>
          {t('Show match on map')}
        </Link>
      </div>
    </section>
  );
}
