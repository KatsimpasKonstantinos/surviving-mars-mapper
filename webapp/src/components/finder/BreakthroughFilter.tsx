import { useState } from 'react';
import type { CustomFilterDisplayProps } from 'ag-grid-react';
import { MAX_CHOICES, MAX_TARGETS, usePathSearchStatus } from '../../data/breakthroughPaths';
import { useTranslate } from '../../i18n';
import BreakthroughTooltip from '../BreakthroughTooltip';
import CheckboxList from './CheckboxList';
import type { ValueSetFilterParams } from './valueSetFilterLogic';
import { breakthroughGoal, type BreakthroughFilterModel } from './breakthroughFilterLogic';

/**
 * Up to three breakthroughs, plus by which choice the site must let you pick all
 * of them. The number of choices is never below the number selected.
 */
export default function BreakthroughFilter({
  model,
  onModelChange,
  colDef,
}: CustomFilterDisplayProps<unknown, unknown, BreakthroughFilterModel>) {
  const t = useTranslate();
  const { options } = colDef.filterParams as ValueSetFilterParams;
  // Remembered while nothing is selected (the model is null then)
  const [chosen, setChosen] = useState(model?.maxChoices ?? 1);
  const status = usePathSearchStatus();
  const selected = model?.values ?? [];
  const maxChoices = breakthroughGoal(model)?.maxChoices ?? chosen;

  const update = (values: string[], choices = maxChoices) =>
    onModelChange(values.length ? { values, maxChoices: Math.max(choices, values.length) } : null);

  const changeChoices = (n: number) => {
    setChosen(n);
    if (selected.length) update(selected, n);
  };

  // Without a selection, the number below the list says what to do
  let hint: string | null = null;
  if (status.running)
    hint = t('Searching pick paths… {n}%', { n: Math.round(status.progress * 100) });
  else if (selected.length === 1 && maxChoices === 1) hint = t('Offered at the first choice.');
  else if (selected.length > 0)
    hint = t(
      selected.length === 1
        ? 'Sites where you can pick it by the {nth} choice.'
        : 'Sites where you can pick all of them by the {nth} choice.',
      { nth: t.ordinal(maxChoices) },
    );

  return (
    <CheckboxList
      options={options}
      searchable
      maxSelected={MAX_TARGETS}
      selected={selected}
      onChange={(values) => update(values as string[])}
      renderIcon={(option, icon) => (
        <BreakthroughTooltip id={String(option.value)}>{icon}</BreakthroughTooltip>
      )}
    >
      <div className="vsf-depth">
        <span id="vsf-depth-label">{t('Get by choice')}</span>
        <div className="segmented" role="radiogroup" aria-labelledby="vsf-depth-label">
          {Array.from({ length: MAX_CHOICES }, (_, i) => i + 1).map((n) => (
            <button
              key={n}
              type="button"
              role="radio"
              aria-checked={maxChoices === n}
              aria-label={t('{nth} choice', { nth: t.ordinal(n) })}
              disabled={n < selected.length}
              onClick={() => changeChoices(n)}
            >
              {n}
            </button>
          ))}
        </div>
        {hint && <small>{hint}</small>}
      </div>
    </CheckboxList>
  );
}
