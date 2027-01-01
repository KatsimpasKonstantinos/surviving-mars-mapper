/**
 * What follows from the seed of a site once it is known where everything on its map lies: how deep
 * it is, how much and how good, and the single rocks of a surface deposit. The last part of
 * OnGenerateLogic in the game's RandomMapGenerator.lua.
 *
 * Where it lies depends on every metre of the ground. That is too much for the browser, so
 * scripts/colonyMaps calculates it once for all sites, and the app only loads the spots.
 */
import type { ColonyMap, Find } from '../data/colonyMaps.ts';
import type { coordinate, MapDataEntry } from '../types.ts';
import { CELL, columnOf, placeOf, rowOfCell } from './mapCells.ts';
import { mapEvents, siteSeed, stepStream } from './mapGenerator.ts';
import { hexAt, hexX, hexY, turn, TURN } from './mapNumbers.ts';
import { gameHash } from './mapRandom.ts';
import {
  divide,
  mulDiv,
  NORMAL_TERRAIN,
  pickWeight,
  repeatedWeight,
  ROUGH_TERRAIN,
} from './piecePlacement.ts';
import { BraidRandom } from './SurvivingMarsRNG.ts';

export type Range = [from: number, to: number];
/** On the surface, underground, or in the ground itself (concrete) */
export type Layer = 'surf' | 'subs' | 'terr';

/** The game goes through them in this order */
export const RESOURCES = ['Metals', 'Concrete', 'PreciousMetals', 'Polymers', 'Water'] as const;
export type Resource = (typeof RESOURCES)[number];

export type AnomalyType = 'Breakthrough' | 'Event' | 'FreeTech' | 'TechUnlock';

/* ------------------------------------------------------------------ */
/*  Numbers from the game's data files                                */
/* ------------------------------------------------------------------ */

/** How much there is of a resource */
export interface DepositNumbers {
  /** Metals and polymers lie in clusters, the big ones first: how many, and deposits in each */
  clusters: { count: Range; size: Range }[];
  /** Share of small deposits, and of small and medium ones, in percent */
  sizes: Range;
  /** Small, medium, large. Weights for grades from very low to very high. */
  concrete: { count: Range; amount: Range }[];
  concreteGrades: number[];
  /** Shallow, deep */
  underground: { count: Range; amount: Range; grades: number[] }[];
}

/** How the rocks of a surface deposit can lie */
export interface RockLayout {
  tags: string[];
  weight: number;
  /** The longer side in centimetres */
  size: number;
  angle: number;
  /** In centimetres from the middle */
  rocks: [x: number, y: number][];
}

/** Written by scripts/colonyMaps to public/colony_maps/deposits.json */
export interface DepositData {
  /** By resource and level, see presetOf */
  resources: Record<string, DepositNumbers>;
  layouts: RockLayout[];
}

/** The levels of a site, 1 to 4 */
export type Bars = Pick<MapDataEntry, 'MetalsBars' | 'ConcreteBars' | 'WaterBars'>;
const LEVELS = ['VeryLow', 'Low', 'High', 'VeryHigh'];

/** The game's preset with the numbers for a resource at a site */
export function presetOf(resource: Resource, bars: Bars): string {
  const levels: Record<Resource, number> = {
    Metals: bars.MetalsBars,
    Concrete: bars.ConcreteBars,
    PreciousMetals: bars.MetalsBars,
    Polymers: 1,
    Water: bars.WaterBars,
  };
  return `${resource}_${LEVELS[levels[resource] - 1]}`;
}

/* ------------------------------------------------------------------ */
/*  How much of everything                                            */
/* ------------------------------------------------------------------ */

/** A counter for several sizes or depths */
interface Quota {
  count: number;
  used: number;
}
const quota = (count: number): Quota => ({ count, used: 0 });
const left = ({ count, used }: Quota) => Math.max(0, count - used);
const sum = (numbers: readonly number[]) => numbers.reduce((total, n) => total + n, 0);

export interface Plan {
  numbers: DepositNumbers;
  /** Sizes of the clusters: big, small */
  clusters: number[][];
  needed: Record<Layer, number>;
  concrete: Quota[];
  underground: Quota[];
  /** Surface deposits: small, medium, big */
  sizes: Quota[];
}

export function planDeposits(
  seed: bigint,
  bars: Bars,
  resources: DepositData['resources'],
): Record<Resource, Plan> {
  const random = stepStream(seed, 'PlaceAnomalies');
  const draw = (range: Range) => random.range(...range);
  const planFor = (resource: Resource): Plan => {
    const numbers = resources[presetOf(resource, bars)];
    const clusters = numbers.clusters.map(({ count, size }) =>
      Array.from({ length: draw(count) }, () => draw(size)),
    );
    const surf = sum(clusters.flat());
    const concrete = numbers.concrete.map(({ count }) => quota(draw(count)));
    const underground = numbers.underground.map(({ count }) => quota(draw(count)));
    const small = mulDiv(surf, numbers.sizes[0], 100);
    const medium = mulDiv(surf, numbers.sizes[1] - numbers.sizes[0], 100);
    const total = (quotas: Quota[]) => sum(quotas.map(({ count }) => count));
    return {
      numbers,
      clusters,
      needed: { surf, subs: total(underground), terr: total(concrete) },
      concrete,
      underground,
      sizes: [small, medium, surf - small - medium].map(quota),
    };
  };
  return Object.fromEntries(RESOURCES.map((resource) => [resource, planFor(resource)])) as Record<
    Resource,
    Plan
  >;
}

/** Up to two, by the level of cold waves: chance in percent, radius in centimetres */
export const COLD_AREAS: readonly { chance: number; radius: Range }[] = [
  { chance: 10, radius: [25600, 51200] },
  { chance: 40, radius: [25600, 51200] },
  { chance: 70, radius: [51200, 76800] },
  { chance: 100, radius: [76800, 102400] },
];

/* ------------------------------------------------------------------ */
/*  The finds                                                         */
/* ------------------------------------------------------------------ */

export interface DepositSpot {
  cell: number;
  layer: Layer;
  resource: Resource;
  /**
   * Cells from a surface deposit to the edge of open ground, at most MOST_ROOM. Nearly always that,
   * but a mistake of the game puts some right at the edge, and then their rocks need to fit.
   */
  room: number;
}
/** Enough for all layouts */
export const MOST_ROOM = 3;

/** The cells of everything on a map, in the order in which the game chose them */
export interface Spots {
  coldAreas: number[];
  deposits: DepositSpot[];
  anomalies: Record<AnomalyType, number[]>;
  vistas: number[];
  researchSites: number[];
}

/** Two of the five resources also lie on the surface, as rocks */
const SURFACE_ROCKS: Partial<Record<Resource, { find: Omit<Find, 'x' | 'y'>; tag: string }>> = {
  Metals: { find: { kind: 'SurfaceMetals', deep: false }, tag: 'metal' },
  Polymers: { find: { kind: 'SurfacePolymers', deep: false }, tag: 'polymer' },
};
const SIZE_TAGS = ['small', 'mid', 'big'];
/** Between the rocks of two surface deposits, in cells */
const ROCK_MARGIN = 1;

/** The game keeps these for planetary anomalies */
const PLANETARY = 4;
/** In percent; for events see mapEvents */
const DEEP_ANOMALIES = { Breakthrough: 50, TechUnlock: 40, FreeTech: 0 } as const;

export interface MapSettings {
  /** The game rule Rough Terrain */
  isRough: boolean;
  /** 1 to 4 */
  coldWaves: number;
  /** Also those that disappear when the colony starts */
  allBreakthroughs: boolean;
}

/** Everything on a map, with every single rock */
export function describeSpots(
  coord: coordinate,
  bars: Bars,
  { isRough, coldWaves, allBreakthroughs }: MapSettings,
  spots: Spots,
  { resources, layouts }: DepositData,
): ColonyMap {
  const seed = siteSeed(coord);
  const finds: Find[] = [];
  const add = (x: number, y: number, find: Omit<Find, 'x' | 'y'>) =>
    finds.push({ x: x / 100, y: y / 100, ...find });
  /** Most finds move to the middle of a hexagon */
  const addToHexagon = (cell: number, find: Omit<Find, 'x' | 'y'>) => {
    const { x, y } = placeOf(cell);
    const hex = hexAt(x, y);
    add(hexX(hex), hexY(hex), find);
  };

  const cold = stepStream(seed, 'PlaceColdAreas');
  const coldAreas = spots.coldAreas.map((cell) => {
    const { chance, radius } = COLD_AREAS[coldWaves - 1];
    cold.chance(chance);
    cold.next(); // Its place
    const { x, y } = placeOf(cell);
    return { x: x / 100, y: y / 100, radius: divide(cold.range(...radius), 100) };
  });

  const plans = planDeposits(seed, bars, resources);
  const random = stepStream(seed, 'PlaceAnomalies_PlaceDeposits');
  const orientation = stepStream(seed, 'InitPlayZone').range(0, TURN - 1);
  const counts = new Map<RockLayout, number>();
  const { repeatPenalty } = isRough ? ROUGH_TERRAIN : NORMAL_TERRAIN;
  const largest = Math.max(...layouts.map(({ size }) => divide(size, 2)));
  const near = mulDiv(2, largest, CELL) + ROCK_MARGIN;
  const next = (quotas: Quota[]) => {
    const index = pickWeight(quotas.map(left), random.next());
    quotas[index].used++;
    return index;
  };
  const grade = (weights: number[]) => pickWeight(weights, random.next()) + 1;

  spots.deposits.forEach(({ cell, layer, resource, ...deposit }, i) => {
    const { numbers, concrete, underground, sizes } = plans[resource];
    if (layer === 'terr') {
      const size = next(concrete);
      const quality = grade(numbers.concreteGrades);
      const amount = random.range(...numbers.concrete[size].amount);
      addToHexagon(cell, { kind: 'Concrete', deep: false, amount, grade: quality });
      return;
    }
    if (layer === 'subs') {
      const depth = next(underground);
      const amount = random.range(...numbers.underground[depth].amount);
      const quality = grade(numbers.underground[depth].grades);
      const kind = resource as 'Metals' | 'PreciousMetals' | 'Water';
      addToHexagon(cell, { kind, deep: depth === 1, amount, grade: quality });
      return;
    }

    const { x, y } = placeOf(cell);
    const { find, tag } = SURFACE_ROCKS[resource]!;
    // Only the deposits that come later count
    let { room } = deposit;
    for (const other of spots.deposits.slice(i + 1)) {
      if (other.layer !== 'surf') continue;
      const [dx, dy] = [columnOf(other.cell) - x / CELL, rowOfCell(other.cell) - y / CELL];
      const gap = Math.floor(Math.sqrt(dx ** 2 + dy ** 2)); // hypot may round
      if (gap <= near) room = Math.min(room, gap - ROCK_MARGIN);
    }
    let layout: RockLayout | undefined;
    if (room > 0) {
      const fitting = layouts.filter(
        ({ tags, size }) =>
          ['deposit', tag, 'surf'].every((name) => tags.includes(name)) && 2 * room * CELL >= size,
      );
      const weights = fitting.map(
        (other) =>
          repeatedWeight(other.weight, counts.get(other) ?? 0, repeatPenalty) *
          sum(sizes.filter((_, n) => other.tags.includes(SIZE_TAGS[n])).map(left)),
      );
      layout = fitting[pickWeight(weights, random.next())];
    }
    if (!layout) {
      random.next(); // Its amount
      add(x, y, find);
      return;
    }
    const angle = random.range(0, TURN - 1) + orientation - layout.angle;
    counts.set(layout, (counts.get(layout) ?? 0) + 1);
    for (const [n, name] of SIZE_TAGS.entries()) if (layout.tags.includes(name)) sizes[n].used++;
    for (const rock of layout.rocks) {
      random.next(); // Its amount
      const [dx, dy] = turn(...rock, angle);
      add(x + dx, y + dy, find);
    }
  });

  const { anomalies } = spots;
  const removed = allBreakthroughs ? [] : removedBreakthroughs(seed, anomalies.Breakthrough.length);
  for (const kind of ['Breakthrough', 'TechUnlock', 'FreeTech'] as const) {
    const depths = stepStream(seed, `PlaceAnomalies_Place${kind}Anomalies`);
    anomalies[kind].forEach((cell, i) => {
      const deep = depths.chance(DEEP_ANOMALIES[kind]);
      if (kind !== 'Breakthrough' || !removed.includes(i)) addToHexagon(cell, { kind, deep });
    });
  }
  mapEvents(coord, anomalies.Event.length).forEach(({ deep }, i) =>
    addToHexagon(anomalies.Event[i], { kind: 'Event', deep }),
  );
  for (const cell of spots.vistas) addToHexagon(cell, { kind: 'Vista', deep: false });
  for (const cell of spots.researchSites) addToHexagon(cell, { kind: 'ResearchSite', deep: false });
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
