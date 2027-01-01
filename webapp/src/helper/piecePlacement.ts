/**
 * Where the game puts the pieces of a landscape: mountains, craters, dunes, cracks…
 *
 * An exact copy of the step FindPrefabPos in the game's RandomMapGenerator.lua and of the grid
 * functions it calls, including their odd roundings: one wrong cell, and everything after it
 * ends up somewhere else. On 70 maps read out of the game, all pieces are the same, with their
 * order and rotation. Only the few small decorations that come last are missing.
 *
 * About one in ten sites has several landscapes (5,496 of all 50,901). The pull of similar pieces
 * is multiplied in an order that is random every time the game starts, and rounded in between;
 * sometimes that leads to another place, and from there on to another landscape.
 */
import type { Piece, PieceKind, PieceList, RockStyle } from '../data/terrainPieces.ts';
import type { coordinate } from '../types.ts';
import { siteSeed, stepStream } from './mapGenerator.ts';
import { BraidRandom } from './SurvivingMarsRNG.ts';
import { mixStyles } from './styleNoise.ts';
import type { RandomStream } from './mapRandom.ts';

/** The generator divides the map into square cells of 8 m */
export const GRID_SIZE = 768;
const SIZE = GRID_SIZE;
const CELLS = SIZE * SIZE;
export const CELL_METRES = 8;

/** Rotations are in minutes of arc */
export const FULL_TURN = 360 * 60;

/** What the base map is painted with */
const MOUNTAINS = 0;
const NO_PAINT = 255;
const LEVELS_BY_NAME = [4, 2, 3, 1]; // green, orange, red, yellow

/** The parts of a base map that matter here, one value for each cell */
export interface BaseGrids {
  /** MOUNTAINS, the number of the level, or NO_PAINT */
  levels: Uint8Array;
  /** The level with the largest share */
  largestLevel: number;
  /** Flat ground, and the part of it that is some way from its edge */
  flat: Uint8Array;
  wellInside: Uint8Array;
}

export interface PlacedPiece {
  piece: number;
  /** Cell of its middle */
  x: number;
  y: number;
  angle: number;
  /** Playable pieces replace the ground below them, all others are added to it */
  replaces: boolean;
}

/** What a landscape should look like, from the presets in the game's Data/RandomMapPreset.lua */
export interface TerrainPreset {
  /** How much of the ground the playable pieces should cover, in percent */
  playShare: number;
  /** Least distance between two of them, in cells */
  playDistance: number;
  /** What goes below everything else */
  baseKinds: readonly PieceKind[];
  /** How much less likely the second copy of a piece is, in percent */
  repeatPenalty: number;
  /** How much similar pieces attract each other, in percent */
  pull: number;
}
/** Without the game rule Rough Terrain (preset MAIN), and with it (preset RoughTerrain) */
export const NORMAL_TERRAIN: TerrainPreset = {
  playShare: 100,
  playDistance: 14,
  baseKinds: ['plain'],
  repeatPenalty: 30,
  pull: 100,
};
export const ROUGH_TERRAIN: TerrainPreset = {
  playShare: 50,
  playDistance: 17,
  baseKinds: ['fill', 'plain', 'plainDecor'],
  repeatPenalty: 25,
  pull: 60,
};

export interface Landscape {
  /** How often the game builds this one, 0 to 1 */
  chance: number;
  /** In the order in which they change the ground */
  pieces: PlacedPiece[];
}

/* ------------------------------------------------------------------ */
/*  Whole numbers and random numbers like in the game                 */
/* ------------------------------------------------------------------ */

export const divide = (a: number, b: number) => Math.floor(a / b);
/** a * b / c, rounded; only for positive numbers */
export const mulDiv = (a: number, b: number, c: number) => Math.floor((a * b + (c >> 1)) / c);
const inCells = (metres: number) => divide(metres, CELL_METRES);

const unsigned = (value: bigint) => BigInt.asUintN(64, value);
/** `count` times a random fraction: the upper half of a 128-bit product */
export const share = (count: number, random: bigint) =>
  Number((BigInt(count) * unsigned(random)) >> 64n);

/** One of the weights, the likelier the larger it is; -1 if there is nothing to choose from */
export function pickWeight(weights: readonly number[], random: number): number {
  if (weights.length <= 1) return weights.length - 1;
  const total = weights.reduce((sum, weight) => sum + weight, 0);
  if (total === 0) return -1;
  let rest = share(total, BraidRandom(BigInt(random)));
  for (let i = 0; i < weights.length; i++) {
    if (rest < weights[i]) return i;
    rest -= weights[i];
  }
  return weights.length - 1;
}

/** The weight of a piece that has been placed `count` times: the more often, the less likely */
export function repeatedWeight(percent: number, count: number, penalty: number): number {
  let weight = mulDiv(UNIT, percent, 100);
  if (weight === 0) return 0;
  const step = divide(penalty, 10);
  for (let n = count, less = penalty; n > 0 && less > 0; n--, less -= step) {
    weight = divide(weight * (100 - less), 100);
  }
  return Math.max(1, weight);
}

/* ------------------------------------------------------------------ */
/*  Grids                                                             */
/* ------------------------------------------------------------------ */

const steps = new Int32Array(CELLS);

/**
 * Steps from every cell to the nearest filled one. A diagonal step counts as one, but only in
 * one of the two directions, and the first and last row and column get special treatment.
 */
export function distances(filled: Uint8Array, out: Uint16Array) {
  const far = 4 * SIZE;
  steps.fill(far, 0, SIZE);
  for (let y = 1; y < SIZE; y++) {
    let i = y * SIZE;
    steps[i] = far;
    for (const end = i + SIZE; ++i < end;) {
      steps[i] = filled[i] ? 0 : 1 + Math.min(steps[i - 1], steps[i - SIZE], steps[i - SIZE - 1]);
    }
  }
  for (let y = SIZE - 2; y >= 0; y--) {
    const start = y * SIZE;
    for (let i = start + SIZE - 2; i >= start; i--) {
      out[i] = filled[i]
        ? 0
        : (steps[i] = Math.min(
            steps[i],
            1 + Math.min(steps[i + 1], steps[i + SIZE], steps[i + SIZE + 1]),
          ));
    }
    out[start + SIZE - 1] = out[start + SIZE - 2];
  }
  out.copyWithin(CELLS - SIZE, CELLS - 2 * SIZE, CELLS - SIZE);
}

export function fillCircle(
  grid: Uint8Array | Uint16Array,
  value: number,
  x: number,
  y: number,
  radius: number,
) {
  for (let row = Math.max(0, y - radius); row <= Math.min(SIZE - 1, y + radius); row++) {
    const half = Math.floor(Math.sqrt(radius ** 2 - (row - y) ** 2));
    const start = row * SIZE;
    grid.fill(value, start + Math.max(0, x - half), start + Math.min(SIZE - 1, x + half) + 1);
  }
}

const largest = (grid: Uint16Array) => {
  let result = 0;
  // Much faster than for...of
  for (let i = 0; i < grid.length; i++) if (grid[i] > result) result = grid[i];
  return result;
};

/** Sums up the values of some rows, by default of all */
function sumRows(values: Uint16Array, rows = new Float64Array(SIZE), from = 0, to = SIZE - 1) {
  for (let y = Math.max(0, from); y <= Math.min(SIZE - 1, to); y++) {
    let sum = 0;
    for (let i = y * SIZE, end = i + SIZE; i < end; i++) sum += values[i];
    rows[y] = sum;
  }
  return rows;
}

/** A random cell, the likelier the larger its value; -1 if all are 0 */
function pickCell(values: Uint16Array, random: number, rows = sumRows(values)): number {
  const total = rows.reduce((sum, row) => sum + row, 0);
  if (total === 0) return -1;
  // First the row, then the cell in it
  const first = BraidRandom(BigInt(random));
  let rest = share(total, first);
  let y = 0;
  while (y < SIZE - 1 && rest >= rows[y]) rest -= rows[y++];
  rest = share(rows[y], BraidRandom(first));
  let i = y * SIZE;
  for (const end = i + SIZE - 1; i < end && rest >= values[i]; i++) rest -= values[i];
  return i;
}

/* ------------------------------------------------------------------ */
/*  The order of groups, which depends on how the game was started    */
/* ------------------------------------------------------------------ */

/** Only the two lowest bits of the hash of a group matter, and they are random at every start */
const HASHES = 4;

/** The order in which Lua goes through a table that these names were added to one by one */
function tableOrder(names: readonly string[], hashes: readonly number[]): number[] {
  let places: (number | undefined)[] = [];
  let free = 0;
  const insert = (name: number): boolean => {
    const home = hashes[name] % places.length;
    const other = places[home];
    if (other === undefined) {
      places[home] = name;
      return true;
    }
    do free--;
    while (free >= 0 && places[free] !== undefined);
    if (free < 0) return false;
    if (hashes[other] % places.length === home) places[free] = name;
    else {
      // The other one only got this place because its own was taken
      places[free] = other;
      places[home] = name;
    }
    return true;
  };
  names.forEach((_, name) => {
    if (places.length && insert(name)) return;
    // Full: everything moves to a larger table, the last one first. Its size is a power of two.
    const all = [...places.filter((place) => place !== undefined).reverse(), name];
    places = Array.from({ length: 1 << (32 - Math.clz32(name)) });
    free = places.length;
    all.forEach(insert);
  });
  return places.filter((place) => place !== undefined);
}

/** All starts of the game that differ in the order of any groups, as numbers */
class Starts {
  readonly all: number[];
  private readonly names: string[];
  private readonly orders = new Map<string, string[][]>();

  constructor(pieces: readonly Piece[]) {
    this.names = [...new Set(pieces.flatMap(({ groups }) => (groups.length > 1 ? groups : [])))];
    this.all = Array.from({ length: HASHES ** this.names.length }, (_, start) => start);
  }

  /** Gives the order of these groups for any start */
  orderOf(groups: readonly string[]): (start: number) => string[] {
    const key = groups.join();
    const orders = this.orders.get(key) ?? [];
    this.orders.set(key, orders);
    // Each group has two bits of a start
    const shifts = groups.map((group) => 2 * this.names.indexOf(group));
    return (start) => {
      let number = 0;
      for (const shift of shifts) number = number * HASHES + ((start >> shift) & (HASHES - 1));
      return (orders[number] ??= tableOrder(
        groups,
        shifts.map((shift) => (start >> shift) & (HASHES - 1)),
      ).map((i) => groups[i]));
    };
  }
}

/* ------------------------------------------------------------------ */
/*  Rock styles                                                       */
/* ------------------------------------------------------------------ */

/** The style of each level. They depend on the altitude and the seed of the site. */
function levelStyles(
  { levels, largestLevel }: BaseGrids,
  altitude: number,
  seed: bigint,
): Map<number, RockStyle> {
  const present = new Set(levels);
  const left = LEVELS_BY_NAME.filter((level) => present.has(level));
  const unused: RockStyle[] = ['dark', 'light', 'red', 'slate'];
  const used: RockStyle[] = [];
  const styles = new Map<number, RockStyle>();
  const add = (level: number, style: RockStyle) => {
    styles.set(level, style);
    if (used.includes(style)) return;
    used.push(style);
    unused.splice(unused.indexOf(style), 1);
  };
  // Very high and very low sites have a fixed style on their largest level
  const height = mulDiv(altitude + 8200, 255, 29429);
  if (height > 120 || height < 40) {
    left.splice(left.indexOf(largestLevel), 1);
    add(largestLevel, height > 120 ? 'dark' : 'slate');
  }
  for (const level of left) {
    const choice = used.length < 2 ? unused : used;
    add(level, choice[Number(unsigned(BraidRandom(seed)) % BigInt(choice.length))]);
  }
  return styles;
}

/* ------------------------------------------------------------------ */
/*  Placing the pieces                                                */
/* ------------------------------------------------------------------ */

export type Step = 'border' | 'playable' | 'slope' | 'filler' | 'base' | 'unfilled';

/** The order in which the pieces change the ground */
const GROUND_ORDER: Record<Step, number> = {
  base: 1,
  unfilled: 2,
  playable: 3,
  filler: 4,
  slope: 5,
  border: 6,
};

const UNIT = 4096;
/** How far similar pieces attract each other, in cells */
const PULL_RANGE = 64;

/** Attracts similar pieces to a place, as strong as `pull` on the piece itself and less around it */
export function addPull(grid: Uint16Array, pull: number, x: number, y: number, maxRadius: number) {
  const inner = inCells(maxRadius);
  const outer = inner + PULL_RANGE;
  for (let row = Math.max(0, y - outer); row <= Math.min(SIZE - 1, y + outer); row++) {
    for (let column = Math.max(0, x - outer); column <= Math.min(SIZE - 1, x + outer); column++) {
      const square = (row - y) ** 2 + (column - x) ** 2;
      if (square >= outer ** 2) continue;
      const i = row * SIZE + column;
      const old = grid[i];
      const value =
        square <= inner ** 2
          ? pull
          : old + divide((outer - Math.floor(Math.sqrt(square))) * (pull - old), PULL_RANGE);
      if (value > old) grid[i] = value;
    }
  }
}
export const noPull = () => new Uint16Array(CELLS).fill(1);

interface Placed {
  piece: Piece;
  x: number;
  y: number;
  step: Step;
}

export interface PlacementInput {
  coord: coordinate;
  altitude: number;
  base: BaseGrids;
  list: PieceList;
  terrain: TerrainPreset;
}

/** How the game fills a map with pieces. Later steps of the game go on with its results. */
export class Placement {
  /** Sorted like the result in the end */
  readonly placed: Placed[] = [];
  pieces: PlacedPiece[] = [];
  /** The starts of the game that lead to this landscape */
  starts: number[];
  private readonly seed: bigint;
  private readonly base: BaseGrids;
  private readonly list: PieceList;
  readonly terrain: TerrainPreset;
  private readonly allStarts: Starts;
  /** Gets the starts that lead to another landscape */
  private readonly leave: (starts: number[]) => void;

  /** The number of each style, and the styles by number */
  readonly styles: RockStyle[];
  private readonly styleOf: Int8Array;
  private readonly masks = new Map<RockStyle, Uint8Array>();
  /** The playable area that the game wants, and that it has so far, in square metres */
  readonly wantedArea: number;
  playArea = 0;
  readonly counts = new Map<Piece, number>();
  /** How much similar pieces attract each other, for each group */
  readonly pulls = new Map<string, Uint16Array>();
  /** See possibleOrders */
  private readonly orders = new Map<string, string[][]>();
  private readonly zone = new Uint16Array(CELLS);

  constructor(input: PlacementInput, all: Starts, starts: number[], leave: Placement['leave']) {
    this.seed = siteSeed(input.coord);
    this.base = input.base;
    this.list = input.list;
    this.terrain = input.terrain;
    this.allStarts = all;
    this.starts = starts;
    this.leave = leave;

    const { levels } = input.base;
    const byLevel = levelStyles(input.base, input.altitude, this.seed);
    // These two always take part
    this.styles = [...new Set<RockStyle>(['red', 'dark', ...byLevel.values()])];
    const numbers = Array.from({ length: 256 }, (_, level) => {
      const style = byLevel.get(level);
      return style ? this.styles.indexOf(style) : -1;
    });
    this.styleOf = Int8Array.from(levels, (level) => numbers[level]);
    // Without paint it is one of the first two, but no ground
    const styleAt = this.styleOf.slice();
    if (levels.includes(NO_PAINT)) {
      const mixed = mixStyles(stepStream(this.seed, 'SetupStyles').next(), SIZE);
      levels.forEach((level, i) => {
        if (level === NO_PAINT) styleAt[i] = mixed[i];
      });
    }
    this.styles.forEach((style, number) => {
      const mask = levels.map((level, i) => (level === MOUNTAINS || styleAt[i] === number ? 1 : 0));
      if (mask.includes(0)) this.masks.set(style, mask);
    });
    const groundArea =
      this.styleOf.reduce((sum, n) => sum + (n >= 0 ? 1 : 0), 0) * CELL_METRES ** 2;
    this.wantedArea = mulDiv(groundArea, this.terrain.playShare, 100);
  }

  run() {
    this.placeBorder();
    this.placePlayable();
    this.placeSlopes();
    this.placeFiller();
    this.placeBase();
    this.placeUnfilled();
    this.pieces = this.finish();
  }

  private isGround(i: number) {
    return this.styleOf[i] >= 0;
  }

  private piecesOf(...kinds: PieceKind[]): Piece[] {
    return this.list.pieces.filter(
      ({ style, kind }) => (style === 'any' || this.styles.includes(style)) && kinds.includes(kind),
    );
  }

  private maskOf(piece: Piece) {
    return this.masks.get(piece.style);
  }

  /** Every further copy of a piece is less likely */
  private repeatedWeight(piece: Piece): number {
    return repeatedWeight(piece.weight, this.counts.get(piece) ?? 0, this.terrain.repeatPenalty);
  }

  private add(piece: Piece, cell: number, step: Step): Placed {
    const placed = { piece, x: cell % SIZE, y: divide(cell, SIZE), step };
    this.placed.push(placed);
    this.counts.set(piece, (this.counts.get(piece) ?? 0) + 1);
    for (const group of piece.groups) this.pull(group, placed);
    return placed;
  }

  /** From now on, this place attracts others of the group */
  private pull(group: string, { piece, x, y }: Placed) {
    let grid = this.pulls.get(group);
    if (!grid) this.pulls.set(group, (grid = noPull()));
    addPull(grid, this.terrain.pull, x, y, piece.maxRadius);
  }

  private pickAttracted(groups: readonly string[], random: number): number {
    const values = this.zone.slice();
    for (const group of groups) {
      const grid = this.pulls.get(group);
      if (!grid) continue;
      for (let i = 0; i < CELLS; i++) {
        if (values[i]) values[i] = divide(values[i] * grid[i], 100);
      }
    }
    return pickCell(values, random);
  }

  /** The orders that the groups can have in this landscape, that of the first start first */
  private possibleOrders(groups: readonly string[]): string[][] {
    const key = groups.join();
    let orders = this.orders.get(key);
    if (!orders) {
      const found = new Map<string, string[]>();
      const orderOf = this.allStarts.orderOf(groups);
      for (const start of this.starts) {
        const order = orderOf(start);
        if (!found.has(order.join())) found.set(order.join(), order);
      }
      this.orders.set(key, (orders = [...found.values()]));
    }
    return orders;
  }

  /**
   * A place in the zone, likelier near similar pieces. If it depends on the order of the groups,
   * goes on with the starts that lead to the same place as the first one.
   */
  private pickNearSimilar({ groups }: Piece, random: number): number {
    const active = groups.filter((group) => this.pulls.has(group));
    if (active.length < 2) return this.pickAttracted(active, random);

    const cells = new Map<string, number>();
    const cellFor = (order: readonly string[]): number => {
      const pulling = order.filter((group) => active.includes(group));
      const key = pulling.join();
      let cell = cells.get(key);
      if (cell === undefined) cells.set(key, (cell = this.pickAttracted(pulling, random)));
      return cell;
    };
    const [cell, ...others] = this.possibleOrders(groups).map(cellFor);
    if (others.some((other) => other !== cell)) {
      const orderOf = this.allStarts.orderOf(groups);
      const byCell = new Map<number, number[]>();
      for (const start of this.starts) {
        const place = cellFor(orderOf(start));
        const same = byCell.get(place);
        if (same) same.push(start);
        else byCell.set(place, [start]);
      }
      this.starts = byCell.get(cell)!;
      this.orders.clear();
      for (const [other, starts] of byCell) if (other !== cell) this.leave(starts);
    }
    return cell;
  }

  /** Limits the zone to where the style of the piece belongs; the same as if it were a mask */
  private limitToStyle(piece: Piece) {
    const mask = this.maskOf(piece);
    if (!mask) return;
    for (let i = 0; i < CELLS; i++) if (!mask[i]) this.zone[i] = 0;
  }

  /** A random place in the zone for a piece of this style */
  private pickInStyle(
    piece: Piece,
    random: RandomStream,
    pick = (number: number) => pickCell(this.zone, number),
  ): number {
    this.limitToStyle(piece);
    const cell = pick(random.next());
    if (cell < 0 && this.maskOf(piece)) {
      // The game uses up two more numbers then
      random.next();
      random.next();
    }
    return cell;
  }

  /** Mountains where the base map has some, then along the edge of the map */
  private placeBorder() {
    const random = stepStream(this.seed, 'FindPrefabPos_Border');
    const pieces = this.piecesOf('mountain').filter(({ minRadius }) => minRadius > 0);
    let highest = 0;
    let height = 0;
    let radius = 0;
    // Averages of whole numbers, and of the highest one so far
    pieces.forEach((piece, n) => {
      highest = Math.max(highest, piece.highest);
      height = divide(height * n + highest, n + 1);
      radius = divide(radius * n + piece.maxRadius, n + 1);
    });
    let strictness = 100;
    const weigh = (piece: Piece) => {
      const wrongHeight = Math.abs(piece.highest - height);
      const wrongRadius = mulDiv(Math.abs(piece.minRadius - radius), strictness, 100);
      const fit =
        mulDiv(1024, height, height + wrongHeight) * mulDiv(1024, radius, radius + wrongRadius);
      let weight = mulDiv(UNIT, piece.weight, 100);
      for (let i = 0; i < 3; i++) weight = mulDiv(weight, fit, 2 ** 20);
      return Math.max(1, weight);
    };

    const { zone, base } = this;
    const isMountain = base.levels.map((level) => (level === MOUNTAINS ? 1 : 0));
    const room = new Uint16Array(CELLS);
    distances(
      isMountain.map((value) => 1 - value),
      room,
    );
    for (let left = pieces; ;) {
      const piece = left[pickWeight(left.map(weigh), random.next())];
      if (!piece) break;
      const needed = Math.max(1, inCells(piece.maxRadius) - 8);
      for (let i = 0; i < CELLS; i++) zone[i] = room[i] >= needed ? 1 : 0;
      const cell = this.pickInStyle(piece, random);
      if (cell < 0) {
        left = left.filter(
          (other) =>
            other !== piece &&
            !(other.maxRadius >= piece.maxRadius && this.maskOf(other) === this.maskOf(piece)),
        );
      } else {
        const { x, y } = this.add(piece, cell, 'border');
        fillCircle(room, 0, x, y, inCells(2 * piece.minRadius));
      }
    }

    strictness = 30;
    const covered = new Uint8Array(CELLS);
    const reach = (piece: Piece) => inCells(mulDiv(piece.minRadius, piece.highest, highest));
    for (const { piece, x, y } of this.placed) fillCircle(covered, 1, x, y, reach(piece));
    distances(covered, room);
    const edge: number[] = [];
    for (let i = 0; i < CELLS; i++) {
      const x = i % SIZE;
      if (isMountain[i] && (i < SIZE || i >= CELLS - SIZE || x === 0 || x === SIZE - 1))
        edge.push(i);
    }
    height = highest;
    while (edge.length) {
      const widest = edge.reduce((best, i) => (room[i] > room[best] ? i : best));
      if (room[widest] <= 4) break;
      radius = room[widest] * CELL_METRES;
      const piece = pieces[pickWeight(pieces.map(weigh), random.next())];
      const { x, y } = this.add(piece, widest, 'border');
      fillCircle(room, 0, x, y, reach(piece));
    }
  }

  /** Craters, hills and cracks on open ground, with some space between them */
  private placePlayable() {
    const random = stepStream(this.seed, 'FindPrefabPos_Playable');
    const { zone } = this;
    const taken = new Uint8Array(CELLS);
    const blocked = this.base.wellInside.map((value, i) => (value && this.isGround(i) ? 0 : 1));
    const room = new Uint16Array(CELLS);
    const apart = new Uint16Array(CELLS);
    let pieces = this.piecesOf('playable');
    let widest = 0;
    const measure = () => {
      distances(blocked, room);
      widest = largest(room);
      pieces = this.fitting(pieces, widest);
    };
    const weigh = (piece: Piece) => {
      let weight = mulDiv(UNIT, piece.weight, 100);
      if (weight === 0) return 0;
      for (let n = this.counts.get(piece) ?? 0; n > 0; n--) weight = divide(weight * 30, 100);
      return Math.max(1, mulDiv(weight, piece.maxRadius, widest));
    };
    measure();
    for (let count = 0; ;) {
      const piece = pieces[pickWeight(pieces.map(weigh), random.next())];
      if (!piece) break;
      const radius = inCells(piece.maxRadius);
      for (let i = 0; i < CELLS; i++) zone[i] = room[i] >= radius ? 1 : 0;
      this.limitToStyle(piece);
      const isFull = !zone.includes(1);
      let cell = -1;
      if (!isFull) {
        if (count > 0) {
          // Not too close to the others, but not too far away either
          distances(taken, apart);
          const nearest = Math.max(radius + this.terrain.playDistance, divide(radius * 115, 100));
          const farthest = Math.max(radius + 256, nearest + 2);
          for (let i = 0; i < CELLS; i++) {
            if (zone[i] && apart[i] > nearest && apart[i] <= farthest) zone[i] = UNIT + 1;
          }
        }
        cell = this.pickNearSimilar(piece, random.next());
      }
      if (cell < 0) {
        pieces = pieces.filter(
          (other) =>
            other !== piece &&
            !(
              isFull &&
              other.maxRadius >= piece.maxRadius &&
              this.maskOf(other) === this.maskOf(piece)
            ),
        );
        continue;
      }
      const area = this.playArea + piece.playArea;
      if (Math.abs(this.wantedArea - this.playArea) < Math.abs(this.wantedArea - area)) break;
      this.playArea = area;
      const { x, y } = this.add(piece, cell, 'playable');
      if (area >= this.wantedArea) break;
      fillCircle(taken, 1, x, y, radius);
      fillCircle(blocked, 1, x, y, radius);
      count++;
      measure();
    }
  }

  private fitting(pieces: Piece[], widest: number): Piece[] {
    return pieces.filter(({ maxRadius }) => maxRadius > 0 && maxRadius < widest * CELL_METRES);
  }

  /** Room between the playable pieces, and where nothing has been placed yet */
  private measureRoom(isAllowed: (cell: number) => boolean) {
    const taken = new Uint8Array(CELLS);
    const playable = this.placed.filter(({ step }) => step === 'playable');
    const others = this.placed.filter(({ step }) => step !== 'playable');
    for (const { piece, x, y } of playable) fillCircle(taken, 1, x, y, inCells(piece.maxRadius));
    const room = new Uint16Array(CELLS);
    distances(taken, room);
    const free = taken.map((value, i) => (!value && isAllowed(i) ? 1 : 0));
    for (const { piece, x, y } of others) fillCircle(free, 0, x, y, inCells(piece.maxRadius));
    return { room, free, widest: largest(room) };
  }

  /** Mountains on the slopes between the levels */
  private placeSlopes() {
    const random = stepStream(this.seed, 'FindPrefabPos_Slope');
    const { zone } = this;
    const { flat } = this.base;
    const { room, free, widest } = this.measureRoom((i) => !flat[i]);
    const slope = new Uint16Array(CELLS);
    distances(flat, slope);
    let deepest = largest(slope);
    let pieces = this.fitting(this.piecesOf('mountain'), widest);
    const weigh = (piece: Piece) => {
      const weight = this.repeatedWeight(piece);
      if (weight === 0) return 0;
      const tooSmall = deepest - piece.minRadius;
      const tooLarge = piece.maxRadius - deepest;
      const wrong =
        (tooSmall < 0 ? tooSmall ** 2 : tooSmall) + (tooLarge < 0 ? tooLarge ** 2 : tooLarge);
      const fit = mulDiv(UNIT, deepest, deepest + wrong);
      return mulDiv(mulDiv(weight, fit, UNIT), fit, UNIT);
    };
    for (;;) {
      const piece = pieces[pickWeight(pieces.map(weigh), random.next())];
      if (!piece) break;
      const radius = inCells(piece.maxRadius);
      for (let i = 0; i < CELLS; i++) zone[i] = free[i] && room[i] >= radius ? 1 : 0;
      this.limitToStyle(piece);
      const cell = bestCell(zone, slope, radius, random);
      if (cell < 0) {
        pieces = pieces.filter((other) => other !== piece);
        continue;
      }
      const { x, y } = this.add(piece, cell, 'slope');
      fillCircle(free, 0, x, y, radius);
      fillCircle(slope, 0, x, y, radius);
      deepest = largest(slope);
    }
  }

  /** Plains and more mountains between the playable pieces */
  private placeFiller() {
    const random = stepStream(this.seed, 'FindPrefabPos_Filler');
    const { zone } = this;
    const { room, free, widest } = this.measureRoom((i) => this.isGround(i));
    const passes: PieceKind[][] = [
      ['plain', 'plainDecor'],
      ['fill', 'mountain', 'plain', 'plainDecor'],
    ];
    for (const kinds of passes) {
      let pieces = this.fitting(this.piecesOf(...kinds), widest);
      for (;;) {
        const weights = pieces.map((piece) => this.repeatedWeight(piece));
        const piece = pieces[pickWeight(weights, random.next())];
        if (!piece) break;
        const radius = inCells(piece.maxRadius);
        for (let i = 0; i < CELLS; i++) zone[i] = free[i] && room[i] >= radius ? 1 : 0;
        if (!zone.includes(1)) {
          pieces = pieces.filter(({ maxRadius }) => maxRadius < piece.maxRadius);
          continue;
        }
        const cell = this.pickInStyle(piece, random, (number) =>
          this.pickNearSimilar(piece, number),
        );
        if (cell < 0) {
          pieces = pieces.filter((other) => other !== piece);
          continue;
        }
        const { x, y } = this.add(piece, cell, 'filler');
        fillCircle(free, 0, x, y, radius);
      }
    }
  }

  /** The more playable area is missing, the likelier are pieces that have some */
  weightByArea(weight: number, playArea: number, smallestPlayArea: number): number {
    if (weight === 0) return 0;
    if (playArea === 0) {
      weight = mulDiv(weight, this.playArea, this.wantedArea);
    } else if (this.wantedArea > this.playArea) {
      weight = mulDiv(weight, playArea, smallestPlayArea);
      weight = mulDiv(weight, this.wantedArea - this.playArea, this.wantedArea);
    }
    return Math.max(1, weight);
  }

  /** Plains below everything else */
  private placeBase() {
    const random = stepStream(this.seed, 'FindPrefabPos_Base');
    const { zone } = this;
    let pieces = this.piecesOf(...this.terrain.baseKinds).filter(({ minRadius }) => minRadius > 0);
    const smallest = inCells(Math.min(...pieces.map(({ minRadius }) => minRadius)));
    const room = new Uint16Array(CELLS);
    distances(
      this.base.flat.map((value) => 1 - value),
      room,
    );
    const free = new Uint16Array(CELLS);
    for (let i = 0; i < CELLS; i++) free[i] = room[i] > smallest && this.isGround(i) ? 1 : 0;
    for (const { piece, x, y } of this.placed) fillCircle(free, 0, x, y, inCells(piece.minRadius));
    const weigh = (piece: Piece) => {
      const weight = this.repeatedWeight(piece);
      return this.weightByArea(weight, piece.playArea, this.list.smallestPlayArea);
    };
    for (;;) {
      const piece = pieces[pickWeight(pieces.map(weigh), random.next())];
      if (!piece) break;
      zone.set(free);
      const cell = this.pickInStyle(piece, random);
      if (cell < 0) {
        if (!free.includes(1)) break;
        pieces = pieces.filter((other) => other !== piece);
        continue;
      }
      const { x, y } = this.add(piece, cell, 'base');
      fillCircle(free, 0, x, y, inCells(piece.minRadius));
      if (piece.playArea > 0) {
        this.playArea += mulDiv(piece.playArea, piece.minRadius, 5 * piece.maxRadius);
      }
    }
  }

  /** Whatever fits into the holes that are left */
  private placeUnfilled() {
    const random = stepStream(this.seed, 'FindPrefabPos_Unfilled');
    const pieces = this.piecesOf('base', 'unfilled').filter(({ minRadius }) => minRadius > 0);
    const radii = pieces.map(({ minRadius }) => minRadius);
    const smallest = Math.min(...radii);
    const biggest = Math.max(...radii);
    const covered = new Uint8Array(CELLS);
    for (let i = 0; i < CELLS; i++) {
      if (!this.isGround(i) && this.base.levels[i] !== MOUNTAINS) covered[i] = 1;
    }
    for (const { piece, x, y } of this.placed) {
      fillCircle(covered, 1, x, y, inCells(piece.minRadius));
    }
    const room = new Uint16Array(CELLS);
    distances(covered, room);
    const { zone } = this;
    for (let i = 0; i < CELLS; i++) zone[i] = room[i] ? 1 : 0;
    const rows = sumRows(zone);
    let anySize = false;
    for (;;) {
      const cell = pickCell(zone, random.next(), rows);
      if (cell < 0) break;
      const size = room[cell];
      // The game counts the styles from 0 here but from 1 there, so it asks for the wrong one
      const wanted = this.styles[this.styleOf[cell] - 1];
      const limit = 1 + Math.max(Math.abs(size - smallest), Math.abs(size - biggest));
      const weigh = (piece: Piece) => {
        const weight = mulDiv(UNIT, piece.weight, 100);
        if (anySize) return weight;
        if (wanted && piece.style !== 'any' && piece.style !== wanted) return 0;
        return mulDiv(weight, limit - Math.abs(size - piece.minRadius), limit);
      };
      const piece = pieces[pickWeight(pieces.map(weigh), random.next())];
      if (piece) {
        const { x, y } = this.add(piece, cell, 'unfilled');
        const radius = inCells(piece.minRadius);
        fillCircle(zone, 0, x, y, radius);
        sumRows(zone, rows, y - radius, y + radius);
      } else if (anySize) {
        break;
      } else {
        anySize = true;
      }
    }
  }

  /** Sorts the pieces and turns them, both like the game */
  private finish(): PlacedPiece[] {
    const orientation = stepStream(this.seed, 'InitPlayZone').range(0, FULL_TURN - 1);
    const random = stepStream(this.seed, 'PlacePrefabs');
    const isBefore = (a: Placed, b: Placed) => {
      const difference =
        GROUND_ORDER[a.step] - GROUND_ORDER[b.step] ||
        a.piece.playArea - b.piece.playArea ||
        a.piece.objects - b.piece.objects ||
        a.piece.id - b.piece.id;
      return difference < 0;
    };
    luaSort(this.placed, isBefore);
    return this.placed.map(({ piece, x, y, step }) => ({
      piece: piece.id,
      x,
      y,
      angle: (random.range(0, FULL_TURN - 1) + orientation + FULL_TURN - piece.angle) % FULL_TURN,
      replaces: step === 'playable',
    }));
  }
}

/** The cell whose value is closest to the target. Meant to be random, but it takes the first. */
function bestCell(
  zone: Uint16Array,
  values: Uint16Array,
  target: number,
  random: RandomStream,
): number {
  let smallest = Infinity;
  let biggest = 0;
  let total = 0;
  for (let i = 0; i < CELLS; i++) {
    if (!zone[i] || !values[i]) continue;
    const wrong = (values[i] - target) ** 2;
    smallest = Math.min(smallest, wrong);
    biggest = Math.max(biggest, wrong);
    total += wrong;
  }
  if (smallest === Infinity) return -1;
  let rest = share(total % 2 ** 32, BigInt(random.next()));
  let last = -1;
  for (let i = 0; i < CELLS; i++) {
    if (!zone[i] || !values[i]) continue;
    last = i;
    const weight = smallest + biggest - (values[i] - target) ** 2;
    if (rest < weight) return i;
    rest -= weight;
  }
  return last;
}

/**
 * Lua's quicksort. Which of several equal pieces comes first decides about their rotation, and
 * JavaScript would keep them in another order.
 */
function luaSort<T>(list: T[], isBefore: (a: T, b: T) => boolean) {
  const swap = (i: number, j: number) => {
    [list[i], list[j]] = [list[j], list[i]];
  };
  const sort = (from: number, to: number) => {
    let low = from;
    let high = to;
    while (low < high) {
      if (isBefore(list[high], list[low])) swap(low, high);
      if (high - low === 1) return;
      // Lua counts from 1
      const middle = Math.floor((low + high + 2) / 2) - 1;
      if (isBefore(list[middle], list[low])) swap(middle, low);
      else if (isBefore(list[high], list[middle])) swap(middle, high);
      if (high - low === 2) return;
      const pivot = list[middle];
      swap(middle, high - 1);
      let i = low;
      let j = high - 1;
      for (;;) {
        while (isBefore(list[++i], pivot));
        while (isBefore(pivot, list[--j]));
        if (j < i) break;
        swap(i, j);
      }
      swap(high - 1, i);
      if (i - low < high - i) {
        sort(low, i - 1);
        low = i + 1;
      } else {
        sort(i + 1, high);
        high = i - 1;
      }
    }
  };
  sort(0, list.length - 1);
}

/** Starts of the game that lead to one landscape, or may still lead to several */
interface Branch {
  starts: number[];
  /** Which of the branches that were left on the way here */
  path: number[];
  /** null if it is not built yet */
  result: Placement | null;
}

/**
 * The likelier one comes first. Which of two equal ones does not matter, but the finds in
 * public/colony_maps are in the same order: branches come after the one that they were left from,
 * the last one first.
 */
function isBefore(a: Branch, b: Branch): boolean {
  if (a.starts.length !== b.starts.length) return a.starts.length > b.starts.length;
  const fork = a.path.findIndex((number, i) => number !== b.path[i]);
  return fork < 0 || a.path[fork] > (b.path[fork] ?? Infinity);
}

/**
 * Everything that the game can make of a site, the likeliest first. One site in ten has several
 * landscapes, nearly always two or three, but there can be more than ten. Each takes about a
 * second, so this builds no more than it needs to know the next one.
 */
export function* findPlacements(
  input: PlacementInput,
): Generator<{ chance: number; result: Placement }, void> {
  const starts = new Starts(input.list.pieces);
  const branches: Branch[] = [{ starts: starts.all, path: [], result: null }];
  while (branches.length) {
    const next = branches.reduce((first, branch) => (isBefore(branch, first) ? branch : first));
    if (next.result) {
      // All that is not built yet has fewer starts
      branches.splice(branches.indexOf(next), 1);
      yield { chance: next.starts.length / starts.all.length, result: next.result };
      continue;
    }
    const left: number[][] = [];
    next.result = new Placement(input, starts, next.starts, (others) => left.push(others));
    next.result.run();
    next.starts = next.result.starts;
    left.forEach((others, i) =>
      branches.push({ starts: others, path: [...next.path, i], result: null }),
    );
  }
}

/** The landscapes that the game can build at a site, the likeliest first */
export function* findLandscapes(input: PlacementInput): Generator<Landscape, void> {
  for (const { chance, result } of findPlacements(input)) yield { chance, pieces: result.pieces };
}
