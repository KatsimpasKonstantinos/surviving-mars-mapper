/** Puts all pieces onto the base map, metre by metre and in whole numbers like the game */
import type { Range } from '../../src/helper/findDetails.ts';
import { FIRST_METRE, METRES, SIZE } from '../../src/helper/mapCells.ts';
import { cosine, sine } from '../../src/helper/mapNumbers.ts';
import type { PlacedPiece } from './decorations.ts';

/** Fractions of a metre have 12 bits, and places are counted in half metres */
const METRE = 1 << 12;
const HALF = METRE / 2;
const LAST_METRE = FIRST_METRE + METRES - 1;
/** Pieces begin almost a metre before their first point */
const BEFORE = 1 - 2 * METRE;

/** How much a covered metre changes the ground, of 8192: the edges fade along a sine */
const BLEND = Int32Array.from({ length: 256 }, (_, cover) =>
  cover === 255 ? 8192 : 4096 + sine(Math.trunc((cover * 10800 - 1377000) / 255)),
);

/** The value between four points; fractions have 12 bits */
const between = (a: number, right: number, below: number, across: number, x: number, y: number) =>
  a +
  ((((below - a) * y + (right - a) * x) / METRE) | 0) +
  ((((across - below - right + a) * (x * y)) / METRE ** 2) | 0);

/** The columns in which BEFORE < value + distance to the middle * slope < end, and a few more */
function columnsOn(value: number, slope: number, end: number, middle: number): Range {
  if (slope === 0) return value > BEFORE && value < end ? [0, LAST_METRE] : [1, 0];
  const edges = [BEFORE, end].map((edge) => ((edge - value) / slope + middle) / 2);
  return [Math.floor(Math.min(...edges)) - 1, Math.ceil(Math.max(...edges)) + 1];
}

/**
 * Changes `ground` (centimetres, the metres from FIRST_METRE on) and notes in `owner` which piece
 * was the last to cover a part of each cell: its place in the list, from 1.
 */
export function raiseGround(
  ground: Uint16Array,
  placed: readonly PlacedPiece[],
  { masks, heights }: Record<'masks' | 'heights', Uint8Array | Uint16Array>,
  owner: Uint16Array,
) {
  // Playable pieces replace the ground, beginning at the height of the base map
  const levels = placed.map(({ step, x, y }) =>
    step === 'playable' ? ground[(y / 100 - FIRST_METRE) * METRES + x / 100 - FIRST_METRE] : 0,
  );
  placed.forEach(({ piece, x, y, angle, step }, k) => {
    if (piece.start === null) return;
    const { width, height, start, isFlat, offset } = piece;
    const [s, c] = [sine(angle), cosine(angle)];
    const middleX = Math.trunc((2 * x) / 100);
    const middleY = Math.trunc((2 * y) / 100);
    const reach = ((Math.abs(s) + Math.abs(c)) * Math.max(width, height) + HALF) >> 12;
    const from = (middle: number) => Math.max(FIRST_METRE, Math.trunc((middle - reach - 1) / 2));
    const to = (middle: number) => Math.min(LAST_METRE, Math.trunc((middle + reach + 1) / 2));
    const replaces = step === 'playable';
    const rise = offset + levels[k];
    const [endU, endV] = [2 * METRE * width, 2 * METRE * height];

    for (let row = from(middleY); row <= to(middleY); row++) {
      // Where the metres of this row lie on the piece, in halves of 1/4096 m
      const down = 2 * row - middleY;
      const startU = down * s + METRE * width;
      const startV = down * c + METRE * height;
      const across = columnsOn(startU, c, endU, middleX);
      const along = columnsOn(startV, -s, endV, middleX);
      const first = Math.max(from(middleX), across[0], along[0]);
      const last = Math.min(to(middleX), across[1], along[1]);

      let u = startU + (2 * first - middleX) * c;
      let v = startV - (2 * first - middleX) * s;
      const line = (row - FIRST_METRE) * METRES - FIRST_METRE;
      const cells = (row >> 3) * SIZE;
      for (let column = first; column <= last; column++, u += 2 * c, v -= 2 * s) {
        if (u <= BEFORE || v <= BEFORE || u + 1 >= endU || v + 1 >= endV) continue;
        // The metre on the piece and the fraction behind it. Just before the first metre, the
        // game goes backwards from there.
        const i = Math.max(0, (u + 1) >> 13);
        const j = Math.max(0, (v + 1) >> 13);
        const x4096 = u < 0 ? -((1 - u) >> 1) : ((u + 1) >> 1) & (METRE - 1);
        const y4096 = v < 0 ? -((1 - v) >> 1) : ((v + 1) >> 1) & (METRE - 1);
        const at = start + j * width + i;
        const isBetween = i < width - 1 && j < height - 1 && (x4096 !== 0 || y4096 !== 0);
        let cover = masks[at];
        if (isBetween) {
          const right = masks[at + 1];
          const below = masks[at + width];
          const across = masks[at + width + 1];
          if (!cover && !right && !below && !across) continue;
          cover = between(cover, right, below, across, x4096, y4096);
        }
        if (!cover) continue;
        owner[cells + (column >> 3)] = k + 1;
        if (isFlat) continue;
        let value = heights[at];
        if (isBetween) {
          value = between(
            value,
            heights[at + 1],
            heights[at + width],
            heights[at + width + 1],
            x4096,
            y4096,
          );
        }
        const old = ground[line + column];
        const next = Math.min(Math.max(value + (replaces ? rise : offset + old), 0), 65535);
        ground[line + column] = old + ((((next - old) * BLEND[cover]) / 8192) | 0);
      }
    }
  });
}

/** The height at a place in centimetres, on the triangle between the three nearest metres */
export function heightAt(ground: Uint16Array, x: number, y: number): number {
  const [column, row] = [Math.floor(x / 100), Math.floor(y / 100)];
  const [dx, dy] = [x - 100 * column, y - 100 * row];
  const at = (row - FIRST_METRE) * METRES + column - FIRST_METRE;
  const [a, right, below, across] = [
    ground[at],
    ground[at + 1],
    ground[at + METRES],
    ground[at + METRES + 1],
  ];
  return Math.floor(
    (dx > dy
      ? right * (dx - dy) + across * dy + a * (100 - dx)
      : below * (dy - dx) + a * (100 - dy) + across * dx) / 100,
  );
}

/** The height of the metre nearest to a place in centimetres */
export const nearestHeight = (ground: Uint16Array, x: number, y: number) =>
  ground[
    (Math.trunc((y + 50) / 100) - FIRST_METRE) * METRES + Math.trunc((x + 50) / 100) - FIRST_METRE
  ];
