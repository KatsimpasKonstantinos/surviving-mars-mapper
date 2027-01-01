import { ruleSet, toggled, type MapRule } from '../helper/mapRules';
import { createStore, readStorage, writeStorage } from './store';

/** The game rules the player has, saved for the next visit. They change the colony maps. */
const STORAGE_KEY = 'map-rules';

/** The visitor's own rules, unless the link to a colony map asks for others (see showRules) */
let own = ruleSet(readStorage(STORAGE_KEY)?.split(',') ?? []);
const rules = createStore(own);

export const useRules = rules.useValue;

/** Shows the map with the rules of a link, without saving them; null = own rules */
export function showRules(linked: readonly MapRule[] | null) {
  const next = linked ?? own;
  if (next !== rules.get()) rules.set(next);
}

/** Changes the rules, starting from what is shown, and saves the result */
export function toggleRule(rule: MapRule) {
  own = toggled(rules.get(), rule);
  rules.set(own);
  writeStorage(STORAGE_KEY, own.join(','));
  return own;
}
