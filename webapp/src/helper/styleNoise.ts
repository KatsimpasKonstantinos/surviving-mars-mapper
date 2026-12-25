/**
 * The noise with which the game mixes the two styles that every map has.
 *
 * It only shows where a base map is not painted, and that is a single cell at the edge of one of
 * them (BlankTerraceBig_05). But that cell decides whether a style covers the whole map, and with
 * it how many random numbers the game uses up.
 *
 * An exact copy of GetStyleMixingGrid in the game's RandomMapGenerator.lua and of the functions it
 * calls (GridPerlin, GridNormalize, GridLevelMars), with their 32-bit numbers.
 */
import { BraidRandom } from './SurvivingMarsRNG.ts';

const float = Math.fround;

/** How strong the noise is with 2 x 2 random values, 4 x 4, 8 x 8... */
const STRENGTHS = [23, 154, 1024, 154, 23];
const SCALE = 1024;
/** 50 parts of the first style and 47 of the second */
const FIRST_STYLE = 528 / SCALE;
const STEPS = 1024;

/** Twice as wide and high. Opposite edges lie next to each other. */
function enlarge(grid: Float32Array, size: number): Float32Array<ArrayBuffer> {
  const larger = new Float32Array(4 * grid.length);
  const nearest = (i: number) => ((i >> 1) + (i & 1 ? 1 : size - 1)) % size;
  for (let y = 0; y < 2 * size; y++) {
    const row = (y >> 1) * size;
    const otherRow = nearest(y) * size;
    for (let x = 0; x < 2 * size; x++) {
      const column = x >> 1;
      const otherColumn = nearest(x);
      const sides = float(grid[otherRow + column] + grid[row + otherColumn]);
      const near = float(float(sides * (3 / 16)) + float(grid[row + column] * (9 / 16)));
      larger[2 * size * y + x] = near + float(grid[otherRow + otherColumn] / 16);
    }
  }
  return larger;
}

function limitsOf(grid: Float32Array) {
  let [min, max] = [Infinity, -Infinity];
  for (const value of grid) {
    if (value < min) min = value;
    if (value > max) max = value;
  }
  return { min, max, range: float(max - min) };
}

/** From 0 to SCALE */
function normalize(grid: Float32Array): Float32Array<ArrayBuffer> {
  const { min, range } = limitsOf(grid);
  const factor = float(SCALE / range);
  const offset = float(-float(min * SCALE) / range);
  return grid.map((value) => float(value * factor) + offset);
}

/** The value that this share of all cells is below, in steps and with whole numbers * SCALE */
function levelOf(grid: Float32Array, part: number): number {
  const { min, range } = limitsOf(grid);
  const factor = float((STEPS - 1) / range);
  const offset = float(-min * factor);
  const counts = new Uint32Array(STEPS);
  for (const value of grid) counts[Math.round(float(float(value * factor) + offset))]++;
  let step = 0;
  for (let below = counts[0]; below <= grid.length * part;) below += counts[++step];
  return Math.trunc(float(SCALE * float(float((step / STEPS) * range) + min)));
}

/** 0 or 1 for each cell of a square grid: which of the two styles it gets */
export function mixStyles(seed: number, size: number): Uint8Array {
  let random = BigInt(seed);
  const draw = (strength: number) => {
    random = BraidRandom(random);
    return Number((BigInt(strength) * BigInt.asUintN(64, random)) >> 64n) / SCALE;
  };
  let width = 2;
  let noise = Float32Array.from({ length: width ** 2 }, () => draw(STRENGTHS[0]));
  for (let i = 1; width < size; i++) {
    noise = enlarge(noise, width);
    width *= 2;
    if (i < STRENGTHS.length) noise = noise.map((value) => value + draw(STRENGTHS[i]));
  }
  const part = new Float32Array(size ** 2);
  for (let row = 0; row < size; row++) {
    part.set(noise.subarray(row * width, row * width + size), row * size);
  }
  // The game does this twice, which changes the last digits
  const values = normalize(normalize(part));
  const limit = float((levelOf(values, FIRST_STYLE) + 1) / SCALE);
  return Uint8Array.from(values, (value) => (value >= limit ? 1 : 0));
}
