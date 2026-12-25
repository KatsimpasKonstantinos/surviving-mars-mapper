import { describe, expect, test } from 'vite-plus/test';
import { ALL_DLCS_POOL, poolFor, POOLS } from '../src/helper/breakthroughPool';
import { computeBreakthroughTiers } from '../src/helper/BreakthroughTiers';
import { fastTiers, pickPath, shuffleSite } from '../src/helper/fastBreakthroughs';
import { CreateRandFromTrueSeed, StableShuffle } from '../src/helper/SurvivingMarsRNG';
import { seeds } from './seeds';

const pool = ALL_DLCS_POOL;

/** Every complete pick path of `choices` picks, using the reference BigInt implementation */
function referencePaths(seed: bigint, choices: number): string[][] {
  const paths: string[][] = [];
  const walk = (path: string[]) => {
    if (path.length === choices) {
      paths.push(path);
      return;
    }
    for (const tech of computeBreakthroughTiers(seed, pool, path).at(-1)!) walk([...path, tech]);
  };
  walk([]);
  return paths;
}

/** Is `path` a valid sequence of picks for this seed (each pick offered at its choice)? */
function isValidPath(seed: bigint, path: string[]) {
  const tiers = computeBreakthroughTiers(seed, pool, path);
  return path.every((tech, i) => tiers[i]?.includes(tech));
}

const find = (seed: bigint, choices: number, targets: string[]) =>
  pickPath(seed, pool, targets, choices);

describe('breakthrough pools', () => {
  test('each DLC adds its breakthrough, and Machine Utopia replaces Service Bots', () => {
    const [none, norman, alan, all] = POOLS;
    expect(POOLS.map((p) => p.key)).toEqual(['none', 'norman', 'alan', 'norman,alan']);
    expect(POOLS.map((p) => p.techs.length)).toEqual([65, 66, 66, 67]);
    expect(none.offered).toContain('ServiceBots');
    expect(norman.offered).toContain('Replicator');
    for (const p of [alan, all]) {
      expect(p.offered).toContain('RobotServiceProtocols');
      expect(p.offered).not.toContain('ServiceBots');
      // Never offered, but it still takes a place in the shuffle
      expect(p.techs).toContain('ServiceBots');
    }
  });

  test('techs are sorted by id like in the game, uppercase before lowercase', () => {
    for (const { techs } of POOLS) {
      expect(techs).toEqual([...techs].sort((a, b) => (a < b ? -1 : 1)));
    }
  });

  test('DLCs that do not matter are ignored', () => {
    expect(poolFor(['thomas'])).toBe(POOLS[0]);
    expect(poolFor(['alan', 'norman', 'thomas'])).toBe(ALL_DLCS_POOL);
  });
});

describe('breakthrough choices', () => {
  test('a pick is gone, and the options not taken are not offered right again', () => {
    for (const seed of seeds(200)) {
      const [first] = computeBreakthroughTiers(seed, pool);
      for (const pick of first) {
        const [, second] = computeBreakthroughTiers(seed, pool, [pick]);
        expect(second).toHaveLength(3);
        for (const tech of first) {
          if (tech === pick) expect(second).not.toContain(tech);
        }
        // They go behind the next option at the earliest
        expect(first).not.toContain(second[0]);
      }
    }
  });

  test('a pick that is not on offer ends the path', () => {
    const [first] = computeBreakthroughTiers(1n, pool);
    expect(computeBreakthroughTiers(1n, pool, ['CoreWater', first[0]])).toEqual([first]);
    expect(fastTiers(1n, pool, ['Nonsense', first[0]])).toEqual([first]);
  });

  test('offers three breakthroughs and never an excluded one', () => {
    for (const p of POOLS) {
      for (const seed of seeds(50)) {
        const [first] = fastTiers(seed, p);
        expect(first).toHaveLength(3);
        for (const tech of first) expect(p.offered).toContain(tech);
      }
    }
  });
});

describe('fast breakthrough search', () => {
  test('shuffles like the BigInt implementation', () => {
    for (const p of POOLS) {
      for (const seed of seeds(50)) {
        const order = [...p.techs];
        StableShuffle(order, CreateRandFromTrueSeed(seed).rand, 100);
        const fast = Array.from(shuffleSite(seed, p.techs.length).order, (i) => p.techs[i]);
        expect(fast).toEqual(order);
      }
    }
  });

  test('matches the BigInt implementation on pick paths of 0–6 picks', () => {
    let n = 0;
    for (const p of POOLS) {
      for (const seed of seeds(200)) {
        const path: string[] = [];
        let tiers = computeBreakthroughTiers(seed, p, path);
        for (let d = 0; d < n % 7; d++) {
          const offer = tiers.at(-1)!;
          path.push(offer[(n + d) % offer.length]);
          tiers = computeBreakthroughTiers(seed, p, path);
        }
        expect(fastTiers(seed, p, path)).toEqual(tiers);
        n++;
      }
    }
  });

  test.each([2, 3, 4])('agrees with a brute-force search within %i choices', (choices) => {
    let found = 0;
    let cases = 0;
    const offered = [...pool.offered];
    for (const seed of seeds(choices === 4 ? 5 : 10)) {
      const paths = referencePaths(seed, choices);
      for (let k = 0; k < 30; k++) {
        // Half the targets come from one real path (always possible), half from anywhere
        const size = 1 + (k % Math.min(3, choices));
        const from = k % 2 ? paths[(k * 11) % paths.length] : offered;
        const targets = [
          ...new Set(
            Array.from(
              { length: size },
              (_, j) =>
                from[(k * 7 + j * 5 + Number(BigInt.asUintN(64, seed) % 61n)) % from.length],
            ),
          ),
        ];
        const possible = paths.some((p) => targets.every((t) => p.includes(t)));
        const path = find(seed, choices, targets);
        cases++;
        expect(path !== null, `${seed}: ${targets.join(', ')}`).toBe(possible);
        if (!path) continue;
        found++;
        expect(path.length).toBeLessThanOrEqual(choices);
        expect(isValidPath(seed, path)).toBe(true);
        for (const t of targets) expect(path).toContain(t);
        // The path stops at the last target
        expect(targets).toContain(path.at(-1));
      }
    }
    // Both outcomes were exercised
    expect(found).toBeGreaterThan(0);
    expect(found).toBeLessThan(cases);
  });

  test('a single target at the first choice is just the first offer', () => {
    for (const seed of seeds(20)) {
      const [first] = computeBreakthroughTiers(seed, pool);
      for (const tech of first) expect(find(seed, 1, [tech])).toEqual([tech]);
      const other = [...pool.offered].find((t) => !first.includes(t))!;
      expect(find(seed, 1, [other])).toBeNull();
    }
  });

  test('more targets than choices is impossible, no targets is trivial', () => {
    const [seed] = seeds(1);
    const [first] = computeBreakthroughTiers(seed, pool);
    expect(find(seed, 2, first)).toBeNull();
    expect(find(seed, 3, [])).toEqual([]);
  });
});
