/**
 * A fast re-implementation of the breakthrough shuffle (SurvivingMarsRNG +
 * BreakthroughTiers) using 32-bit integer maths instead of BigInt, for searching
 * many sites and pick paths at once. It must produce exactly the same results as
 * the BigInt version; the unit tests compare both.
 */
import type { BreakthroughPool } from './breakthroughPool.ts';
import { CHOICES_PER_TIER, SHUFFLE_RANGE } from './BreakthroughTiers.ts';

const TWO_32 = 4294967296;

/** Unsigned 64-bit value as two 32-bit halves */
interface U64 {
  hi: number;
  lo: number;
}

/* ---- 64-bit maths on (hi, lo) pairs; the result lands in r[HI], r[LO] ---- */

// A typed array instead of two variables: those would allocate for every number >= 2^31
const r = new Uint32Array(2);
const HI = 0;
const LO = 1;

/** High 32 bits of the 64-bit product of two unsigned 32-bit numbers (exact) */
function mulHi32(a: number, b: number): number {
  const a0 = a & 0xffff;
  const a1 = a >>> 16;
  const b0 = b & 0xffff;
  const b1 = b >>> 16;
  // Each step stays below 2^32, so integer shifts are exact (and much faster than division)
  const t = (Math.imul(a1, b0) >>> 0) + (Math.imul(a0, b0) >>> 16);
  const w1 = (Math.imul(a0, b1) >>> 0) + (t & 0xffff);
  return (Math.imul(a1, b1) + (t >>> 16) + (w1 >>> 16)) >>> 0;
}

/** Low 64 bits of a × b */
function mul64(aHi: number, aLo: number, bHi: number, bLo: number) {
  r[HI] = (mulHi32(aLo, bLo) + Math.imul(aHi, bLo) + Math.imul(aLo, bHi)) >>> 0;
  r[LO] = Math.imul(aLo, bLo) >>> 0;
}

/** x ^ (x >>> n), 0 < n < 32 */
function xorShiftRight(hi: number, lo: number, n: number) {
  r[LO] = (lo ^ ((lo >>> n) | (hi << (32 - n)))) >>> 0;
  r[HI] = (hi ^ (hi >>> n)) >>> 0;
}

/** Same as BraidRandom() (splitmix64): the next state */
function braid(hi: number, lo: number) {
  // + 0x9e3779b97f4a7c15
  const sumLo = lo + 0x7f4a7c15;
  const mixedHi = (hi + 0x9e3779b9 + (sumLo >= TWO_32 ? 1 : 0)) >>> 0;
  const mixedLo = sumLo >>> 0;
  xorShiftRight(mixedHi, mixedLo, 30);
  mul64(r[HI], r[LO], 0xbf58476d, 0x1ce4e5b9);
  xorShiftRight(r[HI], r[LO], 27);
  mul64(r[HI], r[LO], 0x94d049bb, 0x133111eb);
  xorShiftRight(r[HI], r[LO], 31);
}

function seedFromBigInt(seed: bigint): U64 {
  const u = BigInt.asUintN(64, seed);
  return { hi: Number(u >> 32n), lo: Number(u & 0xffffffffn) };
}

/** x % n for n < 2^21 (exact) */
const mod = ({ hi, lo }: U64, n: number) => ((hi % n) * (TWO_32 % n) + (lo % n)) % n;

/**
 * Everything random about one site. Techs are positions in the pool's list.
 */
export interface SiteShuffle {
  /** The whole list as shuffled at the start of the game */
  order: ArrayLike<number>;
  /**
   * The first two random numbers. Every pick restarts the random stream, and puts at most
   * two options back, so these are all it takes for the choices after the first.
   */
  first: U64;
  second: U64;
}

/** Shuffles a list of `length` (1–256) techs for one site, like StableShuffle(list, rand, 100) */
export function shuffleSite(seed: bigint, length: number): SiteShuffle {
  const start = seedFromBigInt(seed);
  braid(start.hi, start.lo);
  const first = { hi: r[HI], lo: r[LO] };
  braid(first.hi, first.lo);
  const second = { hi: r[HI], lo: r[LO] };

  // The hot loop of the search (about 480 random numbers per site): no allocations
  const rest = new Uint8Array(length);
  for (let i = 0; i < length; i++) rest[i] = i;
  const order = new Uint8Array(length);
  let hi = start.hi;
  let lo = start.lo;
  // The game collects the picked entries and appends them in reverse: fill from the end
  let left = length;
  while (left > 1) {
    braid(hi, lo);
    hi = r[HI];
    lo = r[LO];
    const idx =
      ((hi % SHUFFLE_RANGE) * (TWO_32 % SHUFFLE_RANGE) + (lo % SHUFFLE_RANGE)) % SHUFFLE_RANGE;
    if (idx < left) {
      order[--left] = rest[idx];
      rest.copyWithin(idx, idx + 1, left + 1);
    }
  }
  order[0] = rest[0];
  return { order, first, second };
}

/** The first CHOICES_PER_TIER techs that are not excluded */
function offer(order: ArrayLike<number>, excluded: ReadonlySet<number>): number[] {
  const out: number[] = [];
  for (let i = 0; i < order.length && out.length < CHOICES_PER_TIER; i++) {
    if (!excluded.has(order[i])) out.push(order[i]);
  }
  return out;
}

/** The list after picking one of the `shown` techs (see computeBreakthroughTiers) */
function orderAfterPick(
  order: ArrayLike<number>,
  shown: readonly number[],
  pick: number,
  site: SiteShuffle,
): number[] {
  const next = Array.from(order);
  const size = next.length;
  if (size > shown.length) {
    const minPos = Math.min(shown.length + 1, size - 1);
    let random = site.first;
    for (const tech of shown) {
      if (tech === pick) continue;
      next.splice(next.indexOf(tech), 1);
      next.splice(minPos + mod(random, size - minPos), 0, tech);
      random = site.second;
    }
  }
  next.splice(next.indexOf(pick), 1);
  return next;
}

/** Same result as computeBreakthroughTiers(seed, pool, path) */
export function fastTiers(
  seed: bigint,
  pool: BreakthroughPool,
  path: readonly string[] = [],
): string[][] {
  const site = shuffleSite(seed, pool.techs.length);
  let order = site.order;
  const tiers = [offer(order, pool.excluded)];
  for (const id of path) {
    const shown = tiers.at(-1)!;
    const pick = pool.techs.indexOf(id);
    if (!shown.includes(pick)) break;
    order = orderAfterPick(order, shown, pick, site);
    tiers.push(offer(order, pool.excluded));
  }
  return tiers.map((tier) => tier.map((i) => pool.techs[i]));
}

/**
 * Finds a pick path that gets every target breakthrough within `maxChoices` choices:
 * at each choice one of the three offered breakthroughs is picked. Targets are picked
 * as soon as they are offered; other picks fill the gaps only while there is room.
 * Returns the picks (positions in the pool's list) in order, or null.
 */
export function findPickPath(
  site: SiteShuffle,
  excluded: ReadonlySet<number>,
  maxChoices: number,
  targets: readonly number[],
): number[] | null {
  if (targets.length === 0) return [];
  if (targets.length > maxChoices) return null;
  const path: number[] = [];

  const search = (order: ArrayLike<number>, choice: number, missing: number[]): boolean => {
    const choicesLeft = maxChoices - choice + 1;
    if (missing.length > choicesLeft) return false;
    const shown = offer(order, excluded);
    const hits = shown.filter((t) => missing.includes(t));
    const picks =
      missing.length < choicesLeft ? [...hits, ...shown.filter((t) => !hits.includes(t))] : hits;

    for (const pick of picks) {
      path.push(pick);
      const rest = missing.filter((t) => t !== pick);
      if (rest.length === 0) return true;
      if (choice < maxChoices && search(orderAfterPick(order, shown, pick, site), choice + 1, rest))
        return true;
      path.pop();
    }
    return false;
  };

  return search(site.order, 1, [...targets]) ? path : null;
}

/** The pick path for one site, as breakthrough ids in order, or null if there is none */
export function pickPath(
  seed: bigint,
  pool: BreakthroughPool,
  techs: readonly string[],
  maxChoices: number,
): string[] | null {
  const path = findPickPath(
    shuffleSite(seed, pool.techs.length),
    pool.excluded,
    maxChoices,
    techs.map((t) => pool.techs.indexOf(t)),
  );
  return path && path.map((i) => pool.techs[i]);
}
