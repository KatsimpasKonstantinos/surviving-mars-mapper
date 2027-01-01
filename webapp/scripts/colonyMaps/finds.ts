/**
 * Finds a place for everything on a finished landscape, like OnGenerateLogic in
 * RandomMapGenerator.lua. What comes after that is in src/helper/findDetails.ts.
 *
 * Nearly everything goes to a random free cell. First come the finds that belong to craters, plains
 * and rock formations, then clusters of surface deposits, then all others. Everything keeps others
 * away, so a single different cell would change all that follows.
 */
import {
  COLD_AREAS,
  MOST_ROOM,
  planDeposits,
  presetOf,
  RESOURCES,
  type AnomalyType,
  type Bars,
  type Layer,
  type Range,
  type Resource,
  type Spots,
} from '../../src/helper/findDetails.ts';
import {
  CELL,
  CELLS,
  columnOf,
  forCircle,
  MAP,
  placeOf,
  rowOfCell,
  SIZE,
  type Place,
} from '../../src/helper/mapCells.ts';
import { siteSeed, stepStream } from '../../src/helper/mapGenerator.ts';
import { turn } from '../../src/helper/mapNumbers.ts';
import type { RandomStream } from '../../src/helper/mapRandom.ts';
import {
  distances,
  divide,
  fillCircle,
  mulDiv,
  pickWeight,
  share,
} from '../../src/helper/piecePlacement.ts';
import { BraidRandom } from '../../src/helper/SurvivingMarsRNG.ts';
import type { coordinate } from '../../src/types.ts';
import type { PlacedPiece } from './decorations.ts';
import type { Feature } from './pieces.ts';
import { DEFAULT_SPACING, LAYERS, type FeatureRule, type Rules, type Spacing } from './rules.ts';

const ANOMALY_TYPES: readonly AnomalyType[] = ['Breakthrough', 'Event', 'FreeTech', 'TechUnlock'];
const isAnomaly = (type?: string): type is AnomalyType =>
  ANOMALY_TYPES.some((known) => known === type);

const BREAKTHROUGHS = 13;
const MORE_BREAKTHROUGHS: Range = [2, 4];

type SiteType = 'BeautyEffectDeposit' | 'ResearchEffectDeposit';
const MOST_SITES: Record<SiteType, number> = { BeautyEffectDeposit: 6, ResearchEffectDeposit: 9 };
const LEAST_RESEARCH_SITES = 5;

/** At most this share of a resource lies at features, in percent */
const FEATURE_SHARE = 50;
/** In cells: around the middle of a cluster, and between two of them */
const CLUSTER = 20;
const CLUSTER_SPACING = 56;
/** Closer than this, two finds could share a hexagon */
const CLOSEST = 2;
/** Nothing should lie closer to the edge of open ground, in cells */
const EDGE: Record<Layer, number> = { surf: 5, subs: 5, terr: 9 };

/** A feature may have this many finds of a kind, by its radius in centimetres */
const findsOf = (radius: number) => (radius >= 15000 ? 3 : radius >= 5000 ? 2 : 1);

/* ------------------------------------------------------------------ */
/*  Random cells                                                      */
/* ------------------------------------------------------------------ */

interface PickOptions {
  /** Cells of the grid count if they are above `above` and at most `most` */
  above?: number;
  most?: number;
  rows?: Range;
}

/** Random cells that are more than `apart` from each other. Changes the grid if it takes several. */
function pick(
  grid: Uint16Array,
  seed: number,
  count: number,
  apart: number,
  { above = 0, most = 65535, rows: [first, last] = [0, SIZE - 1] }: PickOptions = {},
): number[] {
  const counts = new Int32Array(SIZE);
  const isFree = (cell: number) => grid[cell] > above && grid[cell] <= most;
  let total = 0;
  for (let row = first; row <= last; row++) {
    for (let cell = row * SIZE; cell < (row + 1) * SIZE; cell++) if (isFree(cell)) counts[row]++;
    total += counts[row];
  }
  const cells: number[] = [];
  let random = BigInt(seed);
  while (total) {
    // First the row, then the cell in it
    random = BraidRandom(random);
    let rest = share(total, random);
    let row = first;
    while (row < last && rest >= counts[row]) rest -= counts[row++];
    random = BraidRandom(random);
    rest = share(counts[row], random);
    let cell = row * SIZE;
    while (!isFree(cell) || rest-- > 0) cell++;
    cells.push(cell);
    if (cells.length === count) break;
    const column = columnOf(cell);
    for (let y = Math.max(first, row - apart); y <= Math.min(last, row + apart); y++) {
      const half = Math.floor(Math.sqrt(apart ** 2 - (y - row) ** 2));
      const end = y * SIZE + Math.min(SIZE - 1, column + half);
      for (let i = y * SIZE + Math.max(0, column - half); i <= end; i++) {
        if (!isFree(i)) continue;
        grid[i] = above;
        counts[y]--;
        total--;
      }
    }
  }
  return cells;
}

/** The game uses up two numbers for everything it finds no place for */
function skip(random: RandomStream, missing: number) {
  for (let i = 0; i < 2 * missing; i++) random.next();
}

/** Like pick, but keeps the grid, and tries again with less distance if there is no room */
function pickAll(random: RandomStream, grid: Uint16Array, count: number, apart: number): number[] {
  const cells = pick(grid.slice(), random.next(), count, apart);
  if (cells.length && cells.length < count && apart > CLOSEST) {
    const rest = grid.slice();
    for (const cell of cells) clear(rest, cell, CLOSEST);
    cells.push(...pick(rest, random.next(), count - cells.length, CLOSEST));
  }
  skip(random, count - cells.length);
  return cells;
}

const clear = (grid: Uint16Array, cell: number, radius: number) =>
  fillCircle(grid, 0, columnOf(cell), rowOfCell(cell), radius);

/** Adds to all cells around a place, and says which rows these are. 0 - 1 is 65535. */
function addAround(grid: Uint16Array, value: number, place: Place, radius: number): Range {
  const rows: Range = [SIZE, -1];
  forCircle(place, radius, (first, last) => {
    for (let cell = first; cell <= last; cell++) grid[cell] += value;
    rows[0] = Math.min(rows[0], rowOfCell(first));
    rows[1] = rowOfCell(first);
  });
  return rows;
}

/* ------------------------------------------------------------------ */
/*  The finds                                                         */
/* ------------------------------------------------------------------ */

/** Where one kind of find can still go in one layer */
interface Zone {
  layer: Layer;
  kind: Resource | 'Anomaly' | 'Site';
  spacing: Spacing;
  free: Uint16Array;
}

const sum = (numbers: readonly number[]) => numbers.reduce((total, n) => total + n, 0);

const known = new WeakMap<Uint16Array, Map<number, Uint16Array>>();

/** All cells of open ground that are at least this many cells away from its edge */
function openFrom(open: Uint16Array, cells: number): Uint16Array {
  const grids = known.get(open) ?? new Map<number, Uint16Array>();
  known.set(open, grids);
  const grid = grids.get(cells) ?? open.map((steps) => (steps >= cells ? 1 : 0));
  grids.set(cells, grid);
  return grid.slice();
}

export interface ColdArea {
  cell: number;
  /** In centimetres */
  radius: number;
}

/** The game rules only change the level of cold waves (1 to 4), and with it these */
export function placeColdAreas(
  coord: coordinate,
  coldWaves: number,
  /** Cells to the edge of open ground, see openGround.ts */
  open: Uint16Array,
): ColdArea[] {
  const random = stepStream(siteSeed(coord), 'PlaceColdAreas');
  const { chance, radius: radii } = COLD_AREAS[coldWaves - 1];
  const free = openFrom(open, 1);
  const areas: ColdArea[] = [];
  while (areas.length < 2 && random.chance(chance)) {
    const [cell] = pick(free, random.next(), 1, 0);
    if (cell === undefined) break;
    const radius = random.range(...radii);
    clear(free, cell, divide(radii[1], CELL) + divide(radius, CELL));
    areas.push({ cell, radius });
  }
  return areas;
}

export function placeFinds(
  coord: coordinate,
  bars: Bars,
  coldAreas: readonly ColdArea[],
  /** The sponsor Paradox gets some more */
  moreBreakthroughs: boolean,
  open: Uint16Array,
  pieces: readonly PlacedPiece[],
  { resources, features: featureRules }: Rules,
): Spots {
  const seed = siteSeed(coord);
  const stream = (step: string) => stepStream(seed, step);
  const features: Feature[] = pieces.flatMap(({ piece, x, y, angle }) =>
    piece.features.flatMap((feature) => {
      const [dx, dy] = turn(feature.x, feature.y, angle);
      const place = { x: x + dx, y: y + dy };
      return place.x >= 0 && place.y >= 0 && place.x < MAP && place.y < MAP
        ? [{ ...feature, ...place }]
        : [];
    }),
  );

  // Cold areas are features, too, with half their radius
  for (const { cell, radius } of coldAreas)
    features.push({ ...placeOf(cell), radius: mulDiv(radius, 50, 100), type: 'Cold Area' });

  const plans = planDeposits(seed, bars, resources);

  // The order of these draws matters, and so do the bonuses that nobody has
  const numbers = stream('FixPadTerrain');
  const withoutBonus = (from: number, to: number) => {
    const number = numbers.range(from, to);
    numbers.next();
    return number;
  };
  const wanted = {
    Event: withoutBonus(5, 10),
    TechUnlock: numbers.range(17, 20),
    FreeTech: withoutBonus(7, 7),
    Breakthrough: BREAKTHROUGHS + (moreBreakthroughs ? numbers.range(...MORE_BREAKTHROUGHS) : 0),
  } satisfies Record<AnomalyType, number>;

  /* Every kind has its own free cells */
  const zones: Zone[] = [];
  const zoneOf = (layer: Layer, kind: Zone['kind']) =>
    zones.find((zone) => zone.layer === layer && zone.kind === kind)!;
  for (const resource of RESOURCES) {
    const { spacing } = resources[presetOf(resource, bars)];
    for (const layer of LAYERS) {
      const free = openFrom(open, EDGE[layer]);
      if (plans[resource].needed[layer]) zones.push({ layer, kind: resource, spacing, free });
    }
  }
  zones.push(
    { layer: 'subs', kind: 'Anomaly', spacing: DEFAULT_SPACING, free: openFrom(open, EDGE.subs) },
    { layer: 'surf', kind: 'Site', spacing: DEFAULT_SPACING, free: openFrom(open, EDGE.surf) },
  );
  const anomalyZone = zoneOf('subs', 'Anomaly');
  const siteZone = zoneOf('surf', 'Site');
  const clusterZone = openFrom(open, EDGE.surf);
  /** Nothing else comes too close to this cell from now on */
  const occupy = (cell: number, { layer, kind, spacing }: Zone) => {
    for (const zone of zones) {
      const distance =
        zone.layer !== layer
          ? spacing.other + zone.spacing.other
          : zone.kind !== kind
            ? spacing.layer + zone.spacing.layer
            : spacing.same;
      clear(zone.free, cell, distance);
    }
  };

  const deposits: Spots['deposits'] = [];
  const countOf = (resource: Resource, layer?: Layer) =>
    deposits.filter((other) => other.resource === resource && (!layer || other.layer === layer))
      .length;
  const addDeposit = (cell: number, layer: Layer, resource: Resource) => {
    const room = layer === 'surf' ? Math.min(open[cell], MOST_ROOM) : MOST_ROOM;
    deposits.push({ cell, layer, resource, room });
    occupy(cell, zoneOf(layer, resource));
  };
  const anomalies: Record<AnomalyType, number[]> = {
    Breakthrough: [],
    Event: [],
    FreeTech: [],
    TechUnlock: [],
  };
  const addAnomaly = (cell: number, type: AnomalyType) => {
    anomalies[type].push(cell);
    occupy(cell, anomalyZone);
  };
  const sites: Record<SiteType, number[]> = { BeautyEffectDeposit: [], ResearchEffectDeposit: [] };
  const addSite = (cell: number, type: SiteType) => {
    sites[type].push(cell);
    occupy(cell, siteZone);
  };

  /** The middles of all clusters */
  const clusters: number[] = [];
  /** Fills a cluster. How many deposits it got, or null if no more clusters are needed. */
  const addCluster = (random: RandomStream, cell: number, resource: Resource, most: number) => {
    const { clusters: sizes } = plans[resource];
    const kind = pickWeight(
      sizes.map(({ length }) => length),
      random.next(),
    );
    if (kind < 0) return null;
    const count = Math.min(sizes[kind].shift() ?? 0, most);
    if (count <= 0) return 0;
    clusters.push(cell);
    clear(clusterZone, cell, CLUSTER_SPACING);
    // The cells around the middle get a higher number than all others for a moment. The game
    // then subtracts it from new gaps, too, so these do not keep others away later.
    const { free } = zoneOf('surf', resource);
    const rows = addAround(free, 1, placeOf(cell), CLUSTER * CELL);
    const options = { above: 1, most: 2, rows };
    const { clusterSpacing } = resources[presetOf(resource, bars)];
    const cells = pick(free, random.next(), count, clusterSpacing, options);
    skip(random, count - cells.length);
    for (const place of cells) addDeposit(place, 'surf', resource);
    addAround(free, -1, placeOf(cell), CLUSTER * CELL);
    return cells.length;
  };

  /* Features, the likelier the fewer of their kind are nearby */
  type Wish = { feature: Feature; rule: FeatureRule; weight: number; count: number };
  const wishes = (effect: string): Wish[] =>
    features.flatMap((feature, i) =>
      (featureRules.get(feature.type) ?? [])
        .filter((rule) => rule.effect === effect)
        .map((rule) => {
          const weight = mulDiv(rule.weight, crowding[i], 4096);
          return { feature, rule, weight, count: findsOf(feature.radius) };
        }),
    );
  const crowding = features.map(() => 4096);
  features.forEach((a, i) => {
    for (let k = i + 1; k < features.length; k++) {
      const b = features[k];
      const far = a.radius + b.radius;
      const square = (a.x - b.x) ** 2 + (a.y - b.y) ** 2;
      if (a.type !== b.type || square >= far ** 2) continue;
      const penalty = mulDiv(4096, far - Math.floor(Math.sqrt(square)), far);
      crowding[i] = mulDiv(4096 - mulDiv(penalty, b.radius, far), crowding[i], 4096);
      crowding[k] = mulDiv(4096 - mulDiv(penalty, a.radius, far), crowding[k], 4096);
    }
  });
  const shuffled = (random: RandomStream, list: Wish[]): Wish[] => {
    const rest = [...list];
    const result: Wish[] = [];
    for (;;) {
      const weights = rest.map(({ weight }) => weight);
      const next = pickWeight(weights, random.next());
      if (next < 0) return result;
      result.push(...rest.splice(next, 1));
    }
  };
  /** Goes around, from the last to the first, until nobody finds a place any more */
  const fulfil = (list: Wish[], place: (wish: Wish) => boolean) => {
    while (list.length)
      for (let i = list.length - 1; i >= 0; i--) if (!place(list[i])) list.splice(i, 1);
  };
  const pickNear = (random: RandomStream, { free }: Zone, { feature }: Wish) => {
    const rows = addAround(free, 2, feature, feature.radius);
    const cells = pick(free, random.next(), 1, 0, { above: 2, most: 3, rows });
    addAround(free, -2, feature, feature.radius);
    skip(random, 1 - cells.length);
    return cells.at(0);
  };

  for (const { feature, rule } of wishes('RepulseDeposits')) {
    for (const { layer, kind, free } of zones) {
      if ((rule.layer ?? layer) !== layer || (rule.resource ?? kind) !== kind) continue;
      forCircle(feature, feature.radius + rule.distance, (a, b) => free.fill(0, a, b + 1));
    }
  }
  {
    const random = stream('PlaceAnomalies_FindFeatures_Deposits');
    const list = shuffled(random, wishes('Deposit')).filter(({ rule }) =>
      RESOURCES.some((resource) => resource === rule.resource),
    );
    fulfil(list, (wish) => {
      const resource = wish.rule.resource as Resource;
      const { needed } = plans[resource];
      const layer = wish.rule.layer ?? 'subs';
      const most = mulDiv(sum(Object.values(needed)), FEATURE_SHARE, 100);
      if (wish.count <= 0 || countOf(resource, layer) >= needed[layer]) return false;
      if (countOf(resource) >= most) return false;
      const cell = pickNear(random, zoneOf(layer, resource), wish);
      if (cell === undefined) return false;
      const size = layer === 'surf' ? addCluster(random, cell, resource, wish.count) : null;
      if (size === null) addDeposit(cell, layer, resource);
      wish.count -= size ?? 1;
      return true;
    });
  }
  {
    const random = stream('PlaceAnomalies_FindFeatures_Anomalies');
    const list = shuffled(random, wishes('Anomaly'));
    fulfil(list, (wish) => {
      const type = isAnomaly(wish.rule.anomaly)
        ? wish.rule.anomaly
        : ANOMALY_TYPES[random.range(0, ANOMALY_TYPES.length - 1)];
      if (wish.count <= 0 || anomalies[type].length >= wanted[type]) return false;
      const cell = pickNear(random, anomalyZone, wish);
      if (cell === undefined) return false;
      addAnomaly(cell, type);
      wish.count--;
      return true;
    });
  }
  {
    const random = stream('PlaceAnomalies_FindFeatures_EffectDeposits');
    fulfil(shuffled(random, wishes('Effect')), (wish) => {
      const type = wish.rule.site as SiteType;
      if (sites[type].length >= MOST_SITES[type]) return false;
      const cell = pickNear(random, siteZone, wish);
      if (cell === undefined) return false;
      addSite(cell, type);
      return true;
    });
  }
  // From now on, everything but 0 is free
  for (const { free } of zones) free.forEach((value, cell) => (free[cell] = value ? 1 : 0));

  /* All other clusters */
  const missing = sum(RESOURCES.flatMap((r) => plans[r].clusters.map(({ length }) => length)));
  if (missing) {
    const random = stream('PlaceAnomalies_FindClusters');
    const places = pickAll(random, clusterZone, missing, CLUSTER_SPACING);
    for (const resource of RESOURCES) {
      const { clusters: sizes, needed } = plans[resource];
      while (sizes.some(({ length }) => length) && countOf(resource, 'surf') < needed.surf) {
        if (!places.length || addCluster(random, places[0], resource, Infinity) === null) break;
        places.shift();
      }
    }
  }

  /* The other breakthroughs go as far away from everything as possible */
  {
    const taken = new Uint8Array(CELLS);
    const steps = new Uint16Array(CELLS);
    const take = (cell: number, radius: number) =>
      fillCircle(taken, 1, columnOf(cell), rowOfCell(cell), radius);
    for (const cell of clusters) take(cell, CLUSTER);
    for (const { cell } of deposits) take(cell, DEFAULT_SPACING.same);
    while (anomalies.Breakthrough.length < wanted.Breakthrough) {
      distances(taken, steps);
      let farthest = -1;
      for (let cell = 0; cell < CELLS; cell++)
        if (anomalyZone.free[cell] && steps[cell] > (steps[farthest] ?? 0)) farthest = cell;
      if (farthest < 0) break;
      addAnomaly(farthest, 'Breakthrough');
      take(farthest, DEFAULT_SPACING.same);
    }
  }

  /* Everything that is still missing */
  for (const layer of LAYERS) {
    for (const resource of RESOURCES) {
      const count = plans[resource].needed[layer] - countOf(resource, layer);
      if (count <= 0) continue;
      const random = stream(`PlaceAnomalies_FindDeposits_${layer}_${resource}`);
      const { free, spacing } = zoneOf(layer, resource);
      for (const cell of pickAll(random, free, count, spacing.same))
        addDeposit(cell, layer, resource);
    }
  }
  for (const type of ['TechUnlock', 'Event', 'FreeTech'] as const) {
    const count = wanted[type] - anomalies[type].length;
    if (count <= 0) continue;
    const random = stream(`PlaceAnomalies_FindAnomalies_${type}`);
    for (const cell of pickAll(random, anomalyZone.free, count, DEFAULT_SPACING.same))
      addAnomaly(cell, type);
  }
  {
    const count = LEAST_RESEARCH_SITES - sites.ResearchEffectDeposit.length;
    const random = stream('PlaceAnomalies_FindEffectDeposits_ResearchEffectDeposit');
    if (count > 0)
      for (const cell of pickAll(random, siteZone.free, count, DEFAULT_SPACING.same))
        addSite(cell, 'ResearchEffectDeposit');
  }

  return {
    coldAreas: coldAreas.map(({ cell }) => cell),
    deposits,
    anomalies,
    vistas: sites.BeautyEffectDeposit,
    researchSites: sites.ResearchEffectDeposit,
  };
}
