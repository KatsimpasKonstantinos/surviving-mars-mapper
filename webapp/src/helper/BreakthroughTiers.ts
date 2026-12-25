import type { BreakthroughPool } from './breakthroughPool.ts';
import { CreateRandFromTrueSeed, StableShuffle } from './SurvivingMarsRNG.ts';

/** Breakthroughs offered per choice (the Author commander gets a fourth, not modelled here) */
export const CHOICES_PER_TIER = 3;

/** The game shuffles with rand(100), whatever the length of the list */
export const SHUFFLE_RANGE = 100;

/**
 * Re-creates the breakthrough choices the game offers at surface anomalies.
 *
 * Returns one tier per decision: tier 0 is the first set of choices, and each entry in
 * `path` (the breakthrough picked from the previous tier) adds the next tier. A pick that
 * was not on offer ends the path.
 *
 * Follows City:InitBreakThroughAnomalies and ShowBreakthroughChoicePopup in the game's
 * Lua/Buildings/Anomaly.lua: the list is shuffled once. After a pick, the options not
 * taken go back into the list at a random position behind the next ones, with a random
 * stream that starts over from the site's seed every time.
 */
export function computeBreakthroughTiers(
  trueSeed: bigint,
  pool: BreakthroughPool,
  path: readonly string[] = [],
): string[][] {
  const order = [...pool.techs];
  StableShuffle(order, CreateRandFromTrueSeed(trueSeed).rand, SHUFFLE_RANGE);

  const offer = () => order.filter((t) => pool.offered.has(t)).slice(0, CHOICES_PER_TIER);
  const tiers = [offer()];

  for (const pick of path) {
    const shown = tiers.at(-1)!;
    if (!shown.includes(pick)) break;

    const { rand } = CreateRandFromTrueSeed(trueSeed);
    const size = order.length;
    if (size > shown.length) {
      // The picked tech is still in the list here, hence one position more
      const minPos = Math.min(shown.length + 1, size - 1);
      for (const tech of shown) {
        if (tech === pick) continue;
        order.splice(order.indexOf(tech), 1);
        order.splice(minPos + rand(size - minPos), 0, tech);
      }
    }
    order.splice(order.indexOf(pick), 1);
    tiers.push(offer());
  }

  return tiers;
}

/** "ThePositronicBrain" -> "The Positronic Brain", "ExtractorAI" -> "Extractor AI" */
export function formatBreakthroughName(id: string): string {
  return id.replace(/([a-z])([A-Z])/g, '$1 $2').replace(/([A-Z]+)([A-Z][a-z])/g, '$1 $2');
}
