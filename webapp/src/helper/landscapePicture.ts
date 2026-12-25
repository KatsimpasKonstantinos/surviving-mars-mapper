/**
 * Paints a landscape as seen from above, in the style of the base maps (paint in
 * Data-extraction/map_templates.py): a clear colour for each level to build on, violet mountains
 * around them, sunlight from the top left.
 */
import { onMap } from '../data/mapTemplates.ts';
import { GROUND_POINTS, POINT_METRES } from './landscapeGround.ts';
import { LEVEL_COLORS } from './levelColors.ts';
import { CELL_METRES, GRID_SIZE } from './piecePlacement.ts';

const SIZE = GROUND_POINTS;

/** How much of each colour is left in the shade */
const SHADE = [82 / 235, 74 / 235, 128 / 235];
const GLOW = [255, 246, 238];

const length = Math.hypot(0.62, 0.48, 0.62);
const SUN = { x: -0.62 / length, y: -0.48 / length, up: 0.62 / length };
/** Makes hills stand out more */
const RELIEF = 1.6;
const SHADOW_METRES = 360;

const limit = (value: number, low: number, high: number) => Math.min(Math.max(value, low), high);

/** Blurs a square grid; three times a moving average is close to a bell curve */
function blur(values: Float32Array, size: number, sigma: number): Float32Array {
  const radius = Math.max(1, Math.round((Math.sqrt(4 * sigma ** 2 + 1) - 1) / 2));
  let from: Float32Array = values;
  let to: Float32Array = new Float32Array(values.length);
  const spare = new Float32Array(values.length);
  const pass = (stride: number, next: number) => {
    const last = size - 1;
    for (let line = 0; line < size; line++) {
      const start = line * next;
      const at = (i: number) => from[start + limit(i, 0, last) * stride];
      let sum = 0;
      for (let i = -radius; i <= radius; i++) sum += at(i);
      for (let i = 0; i < size; i++) {
        to[start + i * stride] = sum / (2 * radius + 1);
        sum += at(i + radius + 1) - at(i - radius);
      }
    }
    [from, to] = [to, from === values ? spare : from];
  };
  for (let i = 0; i < 3; i++) {
    pass(1, size);
    pass(size, 1);
  }
  return from;
}

/** 1 on flat ground, less in the shade, more on slopes towards the sun */
function sunlight(ground: Float32Array): Float32Array {
  const high = ground.map((metres) => metres * RELIEF);
  const flat = Math.hypot(SUN.x, SUN.y);

  // Is anything higher on the way to the sun?
  const shadow = new Float32Array(high.length);
  for (let metres = 8; metres < SHADOW_METRES; metres += 8) {
    const dx = Math.round((-SUN.x / flat) * (metres / POINT_METRES));
    const dy = Math.round((-SUN.y / flat) * (metres / POINT_METRES));
    const rise = (metres * SUN.up) / flat;
    for (let y = dy; y < SIZE; y++) {
      for (let x = dx; x < SIZE; x++) {
        const i = y * SIZE + x;
        const over = (high[i - dy * SIZE - dx] - high[i] - rise) / 14;
        if (over > shadow[i]) shadow[i] = Math.min(over, 1);
      }
    }
  }
  const softShadow = blur(shadow, SIZE, 10 / POINT_METRES);
  // Valleys and the foot of a cliff get less light from the sky
  const around = blur(ground, SIZE, 60 / POINT_METRES);

  return ground.map((metres, i) => {
    const x = i % SIZE;
    const y = Math.floor(i / SIZE);
    const left = x > 0 ? i - 1 : i;
    const right = x < SIZE - 1 ? i + 1 : i;
    const above = y > 0 ? i - SIZE : i;
    const below = y < SIZE - 1 ? i + SIZE : i;
    const slopeX = (high[right] - high[left]) / ((right - left) * POINT_METRES);
    const slopeY = (high[below] - high[above]) / (((below - above) / SIZE) * POINT_METRES);
    const light =
      (-slopeX * SUN.x - slopeY * SUN.y + SUN.up) / Math.sqrt(slopeX ** 2 + slopeY ** 2 + 1);
    const hollow = limit((around[i] - metres) / 60, -0.2, 0.45);
    return limit(light / SUN.up, 0, 1.5) * (1 - 0.45 * softShadow[i]) * (1 - hollow);
  });
}

/** How much of every point belongs to a level, 0 to 1, with a smooth edge */
function levelShares(levels: Uint8Array): (Float32Array | null)[] {
  return LEVEL_COLORS.map((_, level) => {
    if (level === 0 || !levels.includes(level)) return null;
    const cells = blur(
      Float32Array.from(levels, (value) => (value === level ? 1 : 0)),
      GRID_SIZE,
      1,
    );
    return Float32Array.from({ length: SIZE ** 2 }, (__, i) => {
      const place = onMap({
        x: ((i % SIZE) + 0.5) / SIZE,
        y: (Math.floor(i / SIZE) + 0.5) / SIZE,
      });
      const x = place.x / CELL_METRES - 0.5;
      const y = place.y / CELL_METRES - 0.5;
      const at = Math.floor(y) * GRID_SIZE + Math.floor(x);
      const fx = x % 1;
      const fy = y % 1;
      const share =
        (cells[at] * (1 - fx) + cells[at + 1] * fx) * (1 - fy) +
        (cells[at + GRID_SIZE] * (1 - fx) + cells[at + GRID_SIZE + 1] * fx) * fy;
      return limit((share - 0.5) * 3 + 0.5, 0, 1);
    });
  });
}

/** Red, green, blue and opacity of every point */
export function paintGround(
  ground: Float32Array,
  levels: Uint8Array,
): Uint8ClampedArray<ArrayBuffer> {
  const light = sunlight(ground);
  const shares = levelShares(levels);
  const middle = ground.toSorted()[ground.length >> 1];
  const picture = new Uint8ClampedArray(4 * ground.length);
  for (let i = 0; i < ground.length; i++) {
    const open = shares.reduce((sum, share) => sum + (share ? share[i] : 0), 0);
    const peak = 1 + 0.16 * limit((ground[i] - middle) / 260, -0.4, 0.8);
    const dark = limit(1 - light[i], 0, 1) ** 1.15 * 0.88;
    const glow = limit(light[i] - 1, 0, 0.5) * 0.85;
    // A darker rim keeps the levels apart, a bright line inside it makes them crisp
    const rim = open > 0.01 ? 1 - 0.28 * Math.exp(-(((Math.min(open, 1) - 0.2) / 0.2) ** 2)) : 1;
    for (let part = 0; part < 3; part++) {
      let color = Math.max(0, 1 - open) * LEVEL_COLORS[0][part] * peak;
      for (let level = 1; level < LEVEL_COLORS.length; level++) {
        const share = shares[level];
        if (share) color += share[i] * LEVEL_COLORS[level][part];
      }
      color *= 1 - dark + SHADE[part] * dark;
      color += (GLOW[part] - color) * glow;
      picture[4 * i + part] = color * rim;
    }
    picture[4 * i + 3] = 255;
  }
  return picture;
}
