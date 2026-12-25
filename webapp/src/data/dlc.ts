import {
  DLCS,
  poolFor,
  poolFromKey,
  type BreakthroughPool,
  type Dlc,
} from '../helper/breakthroughPool';
import { fastTiers } from '../helper/fastBreakthroughs';
import { createStore, readStorage, writeStorage } from './store';

/**
 * The DLCs the player has. They change which breakthroughs a site offers.
 *
 * Saved as the ones switched *off*: everything is on by default, and a DLC added to the
 * site later starts switched on for everybody.
 */
const STORAGE_KEY = 'dlcs-off';

function ownPool() {
  const off = readStorage(STORAGE_KEY)?.split(',') ?? [];
  return poolFor(DLCS.map((d) => d.id).filter((id) => !off.includes(id)));
}

/** The visitor's own DLCs, unless a breakthrough link asks for others (see showDlcs) */
let own = ownPool();
const pool = createStore(own);

export const getPool = pool.get;
export const usePool = pool.useValue;

/** Shows the breakthroughs for the DLCs of a link, without saving them; null = own DLCs */
export function showDlcs(linked: BreakthroughPool | null) {
  const next = linked ?? own;
  if (next !== pool.get()) pool.set(next);
}

/** Switches a DLC on or off, starting from what is shown, and saves the result */
export function toggleDlc(dlc: Dlc) {
  const { dlcs } = pool.get();
  own = poolFor(dlcs.includes(dlc) ? dlcs.filter((d) => d !== dlc) : [...dlcs, dlc]);
  pool.set(own);
  const off = DLCS.map((d) => d.id).filter((id) => !own.dlcs.includes(id));
  writeStorage(STORAGE_KEY, off.join(','));
  return own;
}

// Computed on demand (a few µs per site) and kept for the current DLCs
let cache = { key: '', offers: new Map<string, string[]>() };

/** The breakthroughs a site offers at the first choice */
export function firstBreakthroughs(seed: string, { key } = pool.get()): string[] {
  if (cache.key !== key) cache = { key, offers: new Map() };
  let offer = cache.offers.get(seed);
  if (!offer) {
    offer = fastTiers(BigInt(seed), poolFromKey(key))[0];
    cache.offers.set(seed, offer);
  }
  return offer;
}

/** Sites computed per step by prepareFirstBreakthroughs (well under one frame) */
const PREPARE_CHUNK = 400;

/**
 * Computes the first choice of many sites ahead of time, in small steps between other
 * work: searching the Finder needs all of them at once, which would block the page for
 * about a second. Returns a function that stops it.
 */
export function prepareFirstBreakthroughs(seeds: readonly string[], forPool = pool.get()) {
  let next = 0;
  let timer = window.setTimeout(step);
  function step() {
    const end = Math.min(next + PREPARE_CHUNK, seeds.length);
    while (next < end) firstBreakthroughs(seeds[next++], forPool);
    if (next < seeds.length) timer = window.setTimeout(step);
  }
  return () => window.clearTimeout(timer);
}
