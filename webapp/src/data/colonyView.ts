import type { Layer } from '../components/colony/finds';
import { DEPTH_FILTERS, type DepthFilter } from '../helper/colonyFinds';
import { createStore, readStorage, writeStorage } from './store';

/* What to show on the colony maps. It stays for the next site, the depth also for the next visit. */

const STORAGE_KEY = 'colony-depth';

const saved = readStorage(STORAGE_KEY);
const depth = createStore<DepthFilter>(DEPTH_FILTERS.find((filter) => filter === saved) ?? 'all');

export const useDepth = depth.useValue;

export function setDepth(filter: DepthFilter) {
  depth.set(filter);
  writeStorage(STORAGE_KEY, filter);
}

/** Only these are shown; none means everything */
const chosen = createStore<readonly Layer[]>([]);

export const useChosenLayers = chosen.useValue;

export function toggleLayer(layer: Layer) {
  const now = chosen.get();
  chosen.set(now.includes(layer) ? now.filter((other) => other !== layer) : [...now, layer]);
}

export const showAllLayers = () => chosen.set([]);
