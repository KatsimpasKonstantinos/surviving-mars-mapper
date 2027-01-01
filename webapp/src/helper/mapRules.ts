import type { MapDataEntry } from '../types';

/**
 * The game rules that change the map of a colony, and the only sponsor that does. All others leave
 * it as it is (compared in the game).
 */
export const MAP_RULES = [
  { id: 'RoughTerrain', name: 'Rough Terrain' },
  { id: 'WinterIsComing', name: 'Winter is Coming' },
  { id: 'NoDisasters', name: 'No Disasters' },
  { id: 'ChaosTheory', name: 'Chaos Theory' },
  { id: 'Paradox', name: 'Paradox Interactive' },
] as const;
export type MapRule = (typeof MAP_RULES)[number]['id'];

/** The game does not allow these two together */
const EXCLUSIVE: readonly MapRule[] = ['WinterIsComing', 'NoDisasters'];

/** Always the same list for the same rules, so that it can be compared */
const known = new Map<string, readonly MapRule[]>();
export function ruleSet(rules: readonly string[]): readonly MapRule[] {
  const ids = MAP_RULES.map(({ id }) => id).filter((id) => rules.includes(id));
  const [first] = EXCLUSIVE.filter((rule) => ids.includes(rule));
  const list = ids.filter((id) => id === first || !EXCLUSIVE.includes(id));
  const key = list.join();
  if (!known.has(key)) known.set(key, list);
  return known.get(key)!;
}

export const NO_RULES = ruleSet([]);

/** Switches a rule on or off. Another one that does not go with it is switched off. */
export function toggled(rules: readonly MapRule[], rule: MapRule): readonly MapRule[] {
  if (rules.includes(rule)) return ruleSet(rules.filter((other) => other !== rule));
  const others = EXCLUSIVE.includes(rule)
    ? rules.filter((other) => !EXCLUSIVE.includes(other))
    : rules;
  return ruleSet([...others, rule]);
}

/** The level of cold waves, 1 to 4. It decides about the cold areas on the map. */
export function coldWavesWith(rules: readonly MapRule[], { ColdWaveBars }: MapDataEntry): number {
  if (rules.includes('NoDisasters')) return 1;
  return rules.includes('WinterIsComing') ? 4 : ColdWaveBars;
}
