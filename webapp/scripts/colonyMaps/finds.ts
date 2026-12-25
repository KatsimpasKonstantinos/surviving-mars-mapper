/**
 * Puts everything on a finished landscape, like OnGenerateLogic in RandomMapGenerator.lua.
 *
 * Nearly everything goes to a random free cell. First come the finds that belong to craters, plains
 * and rock formations, then clusters of surface deposits, then all others. Everything keeps others
 * away, so a single different cell would change all that follows.
 */
import type { ColonyMap, Find } from '../../src/data/colonyMaps.ts';
import { BraidRandom } from '../../src/helper/SurvivingMarsRNG.ts';
import { mapEvents, siteSeed, stepStream } from '../../src/helper/mapGenerator.ts';
import { gameHash, type RandomStream } from '../../src/helper/mapRandom.ts';
import {
  distances,
  divide,
  fillCircle,
  mulDiv,
  pickWeight,
  repeatedWeight,
  share,
} from '../../src/helper/piecePlacement.ts';
import type { coordinate, MapDataEntry } from '../../src/types.ts';
import type { FullLandscape } from './decorations.ts';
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
} from './grids.ts';
import { hexAt, hexX, hexY, turn, TURN } from './numbers.ts';
import type { Feature, FullPiece } from './pieces.ts';
import {
  DEFAULT_SPACING,
  LAYERS,
  RESOURCES,
  type FeatureRule,
  type Layer,
  type Range,
  type Resource,
  type ResourceRules,
  type Rules,
  type Spacing,
} from './rules.ts';

type Bars = Pick<MapDataEntry, 'MetalsBars' | 'ConcreteBars' | 'WaterBars' | 'ColdWaveBars'>;

const LEVELS = ['VeryLow', 'Low', 'High', 'VeryHigh'];

/** Up to two, by the bars for cold waves: chance in percent, radius in centimetres */
const COLD: readonly { chance: number; radius: Range }[] = [
  { chance: 10, radius: [25600, 51200] },
  { chance: 40, radius: [25600, 51200] },
  { chance: 70, radius: [51200, 76800] },
  { chance: 100, radius: [76800, 102400] },
];

const ANOMALY_TYPES = ['Breakthrough', 'Event', 'FreeTech', 'TechUnlock'] as const;
type AnomalyType = (typeof ANOMALY_TYPES)[number];
const isAnomaly = (type?: string): type is AnomalyType =>
  ANOMALY_TYPES.some((known) => known === type);

/** Two of the five resources also lie on the surface, as rocks */
const SURFACE_ROCKS: Partial<Record<string, Omit<Find, 'x' | 'y'>>> = {
  Metals: { kind: 'SurfaceMetals', deep: false },
  Polymers: { kind: 'SurfacePolymers', deep: false },
};

const BREAKTHROUGHS = 13;
/** The game keeps these for planetary anomalies */
const PLANETARY = 4;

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
/** Between the rocks of two surface deposits */
const ROCK_MARGIN = 1;
/** Nothing lies this close to the edge of open ground, in cells */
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

interface Deposit {
  cell: number;
  layer: Layer;
  resource: Resource;
}

/** A counter for several sizes or depths */
interface Quota {
  count: number;
  used: number;
}
const quota = (count: number): Quota => ({ count, used: 0 });
const left = ({ count, used }: Quota) => Math.max(0, count - used);

interface Plan {
  rules: ResourceRules;
  /** Sizes of the clusters that are still to come: big, small */
  clusters: number[][];
  needed: Record<Layer, number>;
  concrete: Quota[];
  underground: Quota[];
  /** Surface deposits: small, medium, big */
  sizes: Quota[];
}

const SIZE_TAGS = ['small', 'mid', 'big'];
const sum = (numbers: readonly number[]) => numbers.reduce((total, n) => total + n, 0);

export function placeFinds(
  coord: coordinate,
  bars: Bars,
  /** Cells to the edge of open ground, see openGround.ts */
  open: Uint16Array,
  { pieces, counts, orientation }: FullLandscape,
  /** The styles of rock on this map */
  styles: readonly string[],
  allPieces: readonly FullPiece[],
  { resources, features: featureRules }: Rules,
): Omit<ColonyMap, 'chance'> {
  const seed = siteSeed(coord);
  const stream = (step: string) => stepStream(seed, step);
  const finds: Find[] = [];
  const coldAreas: ColonyMap['coldAreas'] = [];
  const add = (x: number, y: number, find: Omit<Find, 'x' | 'y'>) =>
    finds.push({ x: x / 100, y: y / 100, ...find });
  /** Most finds move to the middle of a hexagon in the end */
  const addToHexagon = (cell: number, find: Omit<Find, 'x' | 'y'>) => {
    const { x, y } = placeOf(cell);
    const hex = hexAt(x, y);
    add(hexX(hex), hexY(hex), find);
  };
  const openFrom = (cells: number) => open.map((steps) => (steps >= cells ? 1 : 0));

  const features: Feature[] = pieces.flatMap(({ piece, x, y, angle }) =>
    piece.features.flatMap((feature) => {
      const [dx, dy] = turn(feature.x, feature.y, angle);
      const place = { x: x + dx, y: y + dy };
      return place.x >= 0 && place.y >= 0 && place.x < MAP && place.y < MAP
        ? [{ ...feature, ...place }]
        : [];
    }),
  );

  /* Cold areas. They are features, too, with half their radius. */
  {
    const random = stream('PlaceColdAreas');
    const { chance, radius: radii } = COLD[bars.ColdWaveBars - 1];
    const free = openFrom(1);
    for (let i = 0; i < 2 && random.chance(chance); i++) {
      const [cell] = pick(free, random.next(), 1, 0);
      if (cell === undefined) break;
      const radius = random.range(...radii);
      clear(free, cell, divide(radii[1], CELL) + divide(radius, CELL));
      const place = placeOf(cell);
      coldAreas.push({ x: place.x / 100, y: place.y / 100, radius: divide(radius, 100) });
      features.push({ ...place, radius: mulDiv(radius, 50, 100), type: 'Cold Area' });
    }
  }

  /* How much of everything */
  const planned = stream('PlaceAnomalies');
  const draw = (range: Range) => planned.range(...range);
  const levelOf: Record<Resource, number> = {
    Metals: bars.MetalsBars,
    Concrete: bars.ConcreteBars,
    PreciousMetals: bars.MetalsBars,
    Polymers: 1,
    Water: bars.WaterBars,
  };
  const plans = Object.fromEntries(
    RESOURCES.map((resource): [Resource, Plan] => {
      const rules = resources.get(`${resource}_${LEVELS[levelOf[resource] - 1]}`)!;
      const clusters = rules.clusters.map(({ count, size }) =>
        Array.from({ length: draw(count) }, () => draw(size)),
      );
      const surf = sum(clusters.flat());
      const concrete = rules.concrete.map(({ count }) => quota(draw(count)));
      const underground = rules.underground.map(({ count }) => quota(draw(count)));
      const small = mulDiv(surf, rules.sizes[0], 100);
      const medium = mulDiv(surf, rules.sizes[1] - rules.sizes[0], 100);
      const total = (quotas: Quota[]) => sum(quotas.map(({ count }) => count));
      const needed = { surf, subs: total(underground), terr: total(concrete) };
      const sizes = [small, medium, surf - small - medium].map(quota);
      return [resource, { rules, clusters, needed, concrete, underground, sizes }];
    }),
  ) as Record<Resource, Plan>;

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
    Breakthrough: BREAKTHROUGHS,
  } satisfies Record<AnomalyType, number>;

  /* Every kind has its own free cells */
  const zones: Zone[] = [];
  const zoneOf = (layer: Layer, kind: Zone['kind']) =>
    zones.find((zone) => zone.layer === layer && zone.kind === kind)!;
  for (const resource of RESOURCES) {
    const { rules, needed } = plans[resource];
    for (const layer of LAYERS) {
      const free = openFrom(EDGE[layer]);
      if (needed[layer]) zones.push({ layer, kind: resource, spacing: rules.spacing, free });
    }
  }
  zones.push(
    { layer: 'subs', kind: 'Anomaly', spacing: DEFAULT_SPACING, free: openFrom(EDGE.subs) },
    { layer: 'surf', kind: 'Site', spacing: DEFAULT_SPACING, free: openFrom(EDGE.surf) },
  );
  const anomalyZone = zoneOf('subs', 'Anomaly');
  const siteZone = zoneOf('surf', 'Site');
  const clusterZone = openFrom(EDGE.surf);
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

  const deposits: Deposit[] = [];
  const countOf = (resource: Resource, layer?: Layer) =>
    deposits.filter((other) => other.resource === resource && (!layer || other.layer === layer))
      .length;
  const addDeposit = (cell: number, layer: Layer, resource: Resource) => {
    deposits.push({ cell, layer, resource });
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
    const { clusters: sizes, rules } = plans[resource];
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
    const cells = pick(free, random.next(), count, rules.clusterSpacing, options);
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

  /* How deep, how much and how good, and the rocks of deposits on the surface */
  {
    const random = stream('PlaceAnomalies_PlaceDeposits');
    const layouts = allPieces.filter(
      ({ kind, style }) => kind === 'Deposit' && (style === 'any' || styles.includes(style)),
    );
    const largest = Math.max(...layouts.map(({ size }) => divide(size, 2)));
    const near = mulDiv(2, largest, CELL) + ROCK_MARGIN;
    const next = (quotas: Quota[]) => {
      const index = pickWeight(quotas.map(left), random.next());
      quotas[index].used++;
      return index;
    };
    const grade = (weights: number[]) => pickWeight(weights, random.next()) + 1;

    deposits.forEach(({ cell, layer, resource }, i) => {
      const { rules, concrete, underground, sizes } = plans[resource];
      if (layer === 'terr') {
        const size = next(concrete);
        const quality = grade(rules.concreteGrades);
        const amount = random.range(...rules.concrete[size].amount);
        addToHexagon(cell, { kind: 'Concrete', deep: false, amount, grade: quality });
        return;
      }
      if (layer === 'subs') {
        const depth = next(underground);
        const amount = random.range(...rules.underground[depth].amount);
        const quality = grade(rules.underground[depth].grades);
        const kind = resource as 'Metals' | 'PreciousMetals' | 'Water';
        addToHexagon(cell, { kind, deep: depth === 1, amount, grade: quality });
        return;
      }

      const { x, y } = placeOf(cell);
      const rock = SURFACE_ROCKS[resource]!;
      // Only the deposits that come later count
      const gaps = deposits.slice(i + 1).flatMap((other) => {
        const [dx, dy] = [columnOf(other.cell) - x / CELL, rowOfCell(other.cell) - y / CELL];
        const gap = Math.floor(Math.sqrt(dx ** 2 + dy ** 2)); // hypot may round
        return other.layer === 'surf' && gap <= near ? [gap - ROCK_MARGIN] : [];
      });
      const room = Math.min(open[cell], ...gaps);
      let layout: FullPiece | undefined;
      if (room > 0) {
        const tag = resource === 'Metals' ? 'metal' : 'polymer';
        const fitting = layouts.filter(
          ({ tags, size }) =>
            ['deposit', tag, 'surf'].every((name) => tags.includes(name)) &&
            2 * room * CELL >= size,
        );
        const weights = fitting.map(
          (piece) =>
            repeatedWeight(piece.weight, counts.get(piece) ?? 0) *
            sum(sizes.filter((_, n) => piece.tags.includes(SIZE_TAGS[n])).map(left)),
        );
        layout = fitting[pickWeight(weights, random.next())];
      }
      if (!layout) {
        random.next(); // Its amount
        add(x, y, rock);
        return;
      }
      const angle = random.range(0, TURN - 1) + orientation - layout.angle;
      counts.set(layout, (counts.get(layout) ?? 0) + 1);
      for (const [n, tag] of SIZE_TAGS.entries()) if (layout.tags.includes(tag)) sizes[n].used++;
      for (const place of layout.surfaceRocks) {
        random.next(); // Its amount
        const [dx, dy] = turn(place.x, place.y, angle);
        add(x + dx, y + dy, rock);
      }
    });
  }
  // Some pieces of the landscape bring rocks of their own
  for (const { piece, x, y, angle } of pieces) {
    for (const { resource, ...place } of piece.surfaceRocks) {
      const rock = SURFACE_ROCKS[resource];
      const [dx, dy] = turn(place.x, place.y, angle);
      if (rock) add(x + dx, y + dy, rock);
    }
  }

  /* How deep the anomalies are */
  const removed = removedBreakthroughs(seed, anomalies.Breakthrough.length);
  for (const [kind, deepChance] of [
    ['Breakthrough', 50],
    ['TechUnlock', 40],
    ['FreeTech', 0],
  ] as const) {
    const random = stream(`PlaceAnomalies_Place${kind}Anomalies`);
    anomalies[kind].forEach((cell, i) => {
      const deep = random.chance(deepChance);
      if (kind !== 'Breakthrough' || !removed.includes(i)) addToHexagon(cell, { kind, deep });
    });
  }
  mapEvents(coord, anomalies.Event.length).forEach(({ deep }, i) =>
    addToHexagon(anomalies.Event[i], { kind: 'Event', deep }),
  );
  for (const cell of sites.BeautyEffectDeposit) addToHexagon(cell, { kind: 'Vista', deep: false });
  for (const cell of sites.ResearchEffectDeposit)
    addToHexagon(cell, { kind: 'ResearchSite', deep: false });
  return { finds, coldAreas };
}

/** When a colony starts, the game shuffles the breakthroughs and takes the last ones away */
export function removedBreakthroughs(seed: bigint, count: number): number[] {
  const order = Array.from({ length: count }, (_, i) => i);
  let random = BraidRandom(gameHash(seed, 'ShuffleBreakThroughMarkers'));
  for (let i = 0; i < count - 1; i++) {
    random = BraidRandom(random);
    const other = i + Number(BigInt.asUintN(64, random) % BigInt(count - i));
    [order[i], order[other]] = [order[other], order[i]];
  }
  return order.slice(-PLANETARY);
}
