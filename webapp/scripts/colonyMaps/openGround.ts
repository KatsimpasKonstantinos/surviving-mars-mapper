/** Where the game may put things: flat, level, large enough, and not at a large rock */
import {
  CELL,
  CELLS,
  cellAt,
  FIRST_METRE,
  MAP,
  METRES,
  SIZE,
  type Place,
} from '../../src/helper/mapCells.ts';
import {
  HEX_COLUMNS,
  HEX_ROWS,
  hexAt,
  HEXES,
  hexX,
  hexY,
  rowOf,
  turn,
} from '../../src/helper/mapNumbers.ts';
import type { PlacedPiece } from './decorations.ts';
import { heightAt, nearestHeight } from './ground.ts';
import { combine, HEADROOM, isTooClose, placeCorners, REACH } from './rocks.ts';

/** Nobody can enter this many cells at the edge of a map */
const BORDER = 128;
const UNUSABLE = 65535;

/** In centimetres: within a hexagon, and how deep the foot of a rock reaches into the ground */
const MAX_DIFFERENCE = 200;
const ROCK_FOOT = 300;

/** The hexagon at every metre and at every cell. The same for all maps. */
export function findHexagons() {
  const byMetre = new Int32Array(new SharedArrayBuffer(4 * METRES * METRES));
  for (let i = 0; i < byMetre.length; i++) {
    const x = (i % METRES) + FIRST_METRE;
    const y = Math.floor(i / METRES) + FIRST_METRE;
    byMetre[i] = hexAt(100 * x + 50, 100 * y + 50);
  }
  const byCell = new Int32Array(new SharedArrayBuffer(4 * CELLS));
  for (let i = 0; i < CELLS; i++) byCell[i] = hexAt((i % SIZE) * CELL, Math.floor(i / SIZE) * CELL);
  return { byMetre, byCell };
}

/* Steps to the neighbours of a hexagon, in the order of the game. They depend on the row. */
const EVEN_ROW = [
  [1, 0],
  [0, 1],
  [-1, 1],
  [-1, 0],
  [-1, -1],
  [0, -1],
];
const ODD_ROW = [
  [1, 0],
  [1, 1],
  [0, 1],
  [-1, 0],
  [0, -1],
  [1, -1],
];

/** The height of every flat hexagon, UNUSABLE for all others */
function flatHexagons(ground: Uint16Array, byMetre: Int32Array): Int32Array {
  const middles = new Int32Array(HEXES).fill(-1);
  const sums = new Float64Array(HEXES);
  const counts = new Int32Array(HEXES);
  const edge = BORDER * CELL;
  for (let hex = 0; hex < HEXES; hex++) {
    const [x, y] = [hexX(hex), hexY(hex)];
    // With one more hexagon all around
    if (x < edge - 1000 || y < edge - 1155 || x >= MAP - edge + 1000 || y >= MAP - edge + 1155)
      continue;
    sums[hex] = middles[hex] = heightAt(ground, x, y);
    counts[hex] = 1;
  }
  const isUneven = new Uint8Array(HEXES);
  for (let i = 0; i < byMetre.length; i++) {
    const hex = byMetre[i];
    if (middles[hex] < 0) continue;
    if (Math.abs(ground[i] - middles[hex]) >= MAX_DIFFERENCE) isUneven[hex] = 1;
    sums[hex] += ground[i];
    counts[hex]++;
  }
  const heights = Int32Array.from(sums, (sum, hex) =>
    counts[hex] && !isUneven[hex] ? Math.floor(sum / counts[hex]) : UNUSABLE,
  );
  // Two unusable neighbours make a hexagon unusable, too
  const lost: number[] = [];
  for (let hex = 0; hex < HEXES; hex++) {
    if (heights[hex] === UNUSABLE) continue;
    const row = rowOf(hex);
    const column = hex % HEX_COLUMNS;
    let unusable = 0;
    for (const [dx, dy] of row & 1 ? ODD_ROW : EVEN_ROW) {
      const [x, y] = [column + dx, row + dy];
      if (x < 0 || y < 0 || x >= HEX_COLUMNS || y >= HEX_ROWS) continue;
      if (heights[y * HEX_COLUMNS + x] === UNUSABLE) unusable++;
    }
    if (unusable >= 2) lost.push(hex);
  }
  for (const hex of lost) heights[hex] = UNUSABLE;
  return heights;
}

/** Takes away all hexagons that come too close to a rock */
function blockAtRocks(
  heights: Int32Array,
  ground: Uint16Array,
  owner: Uint16Array,
  placed: readonly PlacedPiece[],
  shapes: readonly Int32Array[],
) {
  const [low, high] = [100 * (FIRST_METRE + 1), 100 * (FIRST_METRE + METRES - 2)];
  const inside = (value: number) => Math.min(Math.max(value, low), high);
  const corners = new Int32Array(Math.max(...shapes.map(({ length }) => length)));
  placed.forEach(({ piece, step, angle, ...middle }, k) => {
    const onMap = (place: Place): Place => {
      const [dx, dy] = turn(place.x, place.y, angle);
      return { x: middle.x + dx, y: middle.y + dy };
    };
    // Rocks disappear where another piece was put on top, and then the rest of their formation
    const isCovered = ({ x, y }: Place) => {
      if (step === 'border' || step === 'filler') return false;
      if (x < 0 || y < 0 || x >= MAP || y >= MAP) return false;
      const top = owner[cellAt(x, y)];
      return top !== 0 && top !== k + 1;
    };
    const isGone = piece.formations.map((places) =>
      places.some((place) => isCovered(onMap(place))),
    );
    for (const rock of piece.rocks) {
      const { x, y } = onMap(rock);
      if (x < low || y < low || x > high || y > high) continue;
      if (isCovered({ x, y }) || isGone[rock.formation]) continue;

      const shape = shapes[rock.shape];
      const z = heightAt(ground, x, y) + rock.z;
      placeCorners(shape, rock, combine(rock, angle), { x, y, z }, corners);
      for (let i = 0; i < shape.length; i += 9) {
        const xs = [corners[i], corners[i + 3], corners[i + 6]];
        const ys = [corners[i + 1], corners[i + 4], corners[i + 7]];
        const above = xs.map(
          (cx, n) => corners[i + 3 * n + 2] - nearestHeight(ground, inside(cx), inside(ys[n])),
        );
        if (above.every((height) => height < 0) || above.every((height) => height > HEADROOM))
          continue;
        const lastRow = Math.min(HEX_ROWS - 1, Math.floor((Math.max(...ys) + REACH) / 866));
        for (
          let row = Math.max(0, Math.ceil((Math.min(...ys) - REACH) / 866));
          row <= lastRow;
          row++
        ) {
          const start = row * HEX_COLUMNS;
          const left = hexX(start);
          const first = Math.max(0, Math.ceil((Math.min(...xs) - REACH - left) / 1000));
          const last = Math.floor((Math.max(...xs) + REACH - left) / 1000);
          for (let hex = start + first; hex <= start + Math.min(HEX_COLUMNS - 1, last); hex++) {
            if (heights[hex] === UNUSABLE) continue;
            const [hx, hy] = [hexX(hex), hexY(hex)];
            const floor = nearestHeight(ground, hx, hy) - ROCK_FOOT;
            if (isTooClose(corners, i, hx, hy, floor)) heights[hex] = UNUSABLE;
          }
        }
      }
    }
  });
}

/** Larger areas may be less level: from 1.5 m for a few hexagons to 5 m */
function tolerance(hexagons: number): number {
  const side = Math.min(100, Math.max(5, Math.floor(Math.sqrt(hexagons)) + 1));
  return 150 + Math.floor(((side - 5) * 350 + 47) / 95);
}
const MIN_HEXAGONS = 50;

/**
 * Keeps level areas that are large enough. Repeats two mistakes of the game: what did not fit once
 * is not tried again, and the first hexagon of every area gets lost.
 */
function levelHexagons(heights: Int32Array): Uint8Array {
  // With an unusable frame, so that every hexagon has six neighbours
  const width = HEX_COLUMNS + 2;
  const grid = new Int32Array(width * (HEX_ROWS + 2)).fill(UNUSABLE);
  const seen = new Uint8Array(grid.length).fill(1);
  for (let row = 0; row < HEX_ROWS; row++) {
    const start = row * HEX_COLUMNS;
    const framed = (row + 1) * width + 1;
    grid.set(heights.subarray(start, start + HEX_COLUMNS), framed);
    seen.fill(0, framed, framed + HEX_COLUMNS);
  }
  const steps = [EVEN_ROW, ODD_ROW].map((row) => row.map(([dx, dy]) => dy * width + dx));
  const neighbours = (i: number) => steps[(Math.floor(i / width) - 1) & 1];
  const usable = new Uint8Array(grid.length);
  const area = new Int32Array(grid.length);
  const marked = new Int32Array(grid.length);

  // Column by column
  for (let column = 1; column <= HEX_COLUMNS; column++) {
    for (let row = 1; row <= HEX_ROWS; row++) {
      const start = row * width + column;
      if (seen[start] || grid[start] === UNUSABLE) continue;

      // First everything that is about level, for the average height
      let lowest = grid[start];
      let highest = lowest;
      let sum = lowest;
      let size = 1;
      let markedCount = 1;
      area[0] = marked[0] = start;
      seen[start] = 1;
      let limit = tolerance(size);
      for (let i = 0; i < size; i++) {
        for (const step of neighbours(area[i])) {
          const next = area[i] + step;
          if (seen[next]) continue;
          seen[next] = 1;
          marked[markedCount++] = next;
          const height = grid[next];
          if (height === UNUSABLE) continue;
          if (Math.max(highest, height) - Math.min(lowest, height) > limit) continue;
          lowest = Math.min(lowest, height);
          highest = Math.max(highest, height);
          sum += height;
          area[size++] = next;
          limit = tolerance(size);
        }
      }
      for (let i = 0; i < markedCount; i++) seen[marked[i]] = 0;

      // Then everything that is close to the average
      const average = Math.floor(sum / size);
      const expected = size;
      size = 1;
      seen[start] = 1;
      for (let i = 0; i < size; i++) {
        for (const step of neighbours(area[i])) {
          const next = area[i] + step;
          if (seen[next]) continue;
          seen[next] = 1;
          const height = grid[next];
          const half = tolerance(Math.max(expected, size)) >> 1;
          if (height === UNUSABLE || Math.abs(height - average) > half) continue;
          area[size++] = next;
        }
      }
      if (size > MIN_HEXAGONS) for (let i = 1; i < size; i++) usable[area[i]] = 1;
    }
  }
  return Uint8Array.from(
    heights,
    (_, hex) => usable[(rowOf(hex) + 1) * width + (hex % HEX_COLUMNS) + 1],
  );
}

const float = Math.fround;
const DIAGONAL = float(0.7071);
/** 4096 times the slope between two cells on both sides */
const SLOPE = float(4096 / 4 / CELL);
/** 3 degrees */
const MAX_SLOPE = 214;
const MIN_CELLS = 78;
const MIN_WIDTH = 5;

/**
 * How far every open cell is from the edge of its area, in cells; 0 for all others
 * (PrefabEvalPlayableArea)
 */
export function openGround(
  ground: Uint16Array,
  owner: Uint16Array,
  placed: readonly PlacedPiece[],
  /** The base map: 0 for its mountains */
  levels: Uint8Array,
  { byMetre, byCell }: ReturnType<typeof findHexagons>,
  shapes: readonly Int32Array[],
): Uint16Array {
  const heights = flatHexagons(ground, byMetre);
  blockAtRocks(heights, ground, owner, placed, shapes);
  const usable = levelHexagons(heights);

  const isOpen = new Uint8Array(CELLS);
  const at = (column: number, row: number) =>
    ground[(8 * row - FIRST_METRE) * METRES + 8 * column - FIRST_METRE];
  for (let y = BORDER; y < SIZE - BORDER; y++) {
    for (let x = BORDER; x < SIZE - BORDER; x++) {
      const cell = y * SIZE + x;
      if (!levels[cell] || !usable[byCell[cell]]) continue;
      const parts = [
        at(x, y - 1) - at(x, y + 1),
        at(x - 1, y) - at(x + 1, y),
        float((at(x - 1, y - 1) - at(x + 1, y + 1)) * DIAGONAL),
        float((at(x - 1, y + 1) - at(x + 1, y - 1)) * DIAGONAL),
      ];
      const square = parts.reduce((sum, part) => float(sum + float(part * part)), 0);
      if (float(float(Math.sqrt(square)) * SLOPE) <= MAX_SLOPE) isOpen[cell] = 1;
    }
  }

  const area = new Int32Array(CELLS);
  const sizes = [0];
  const stack = new Int32Array(CELLS);
  for (let start = 0; start < CELLS; start++) {
    if (!isOpen[start] || area[start]) continue;
    const id = sizes.length;
    let length = 1;
    let size = 0;
    stack[0] = start;
    area[start] = id;
    while (length) {
      const cell = stack[--length];
      size++;
      for (const step of [1, -1, SIZE, -SIZE]) {
        const next = cell + step;
        if (!isOpen[next] || area[next]) continue;
        area[next] = id;
        stack[length++] = next;
      }
    }
    sizes.push(size);
  }
  const isLarge = (cell: number) => isOpen[cell] === 1 && sizes[area[cell]] >= MIN_CELLS;

  // Steps of 1, and of 1.414 on one of the two diagonals
  const distance = Float32Array.from(isOpen, (_, cell) => (isLarge(cell) ? 4 * SIZE : 0));
  const across = float(1.4142135);
  for (let y = 1; y < SIZE; y++) {
    for (let i = y * SIZE + 1; i < (y + 1) * SIZE; i++) {
      if (distance[i])
        distance[i] = Math.min(
          float(distance[i - SIZE] + 1),
          float(distance[i - SIZE - 1] + across),
          float(distance[i - 1] + 1),
        );
    }
  }
  for (let y = SIZE - 2; y >= 0; y--) {
    for (let i = (y + 1) * SIZE - 2; i >= y * SIZE; i--) {
      if (distance[i])
        distance[i] = Math.min(
          distance[i],
          float(distance[i + SIZE] + 1),
          float(distance[i + SIZE + 1] + across),
          float(distance[i + 1] + 1),
        );
    }
  }
  const widest = new Float32Array(sizes.length);
  for (let i = 0; i < CELLS; i++) widest[area[i]] = Math.max(widest[area[i]], distance[i]);
  return Uint16Array.from(distance, (steps, i) =>
    steps && widest[area[i]] >= MIN_WIDTH ? Math.round(steps) : 0,
  );
}
