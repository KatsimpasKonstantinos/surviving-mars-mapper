/**
 * Builds the finished landscape of a site: the base map with all pieces on it. Compared with the
 * heights in the game on 46 maps, half of all points are within 25 cm, five of six within 1 m
 * and 99 % within about 3 m.
 *
 * Everything is laid out like the picture of the map: without the outer part, and turned by 180
 * degrees, because the game's camera looks at it from the other side.
 */
import { FULL_SHARE, UNIT_METRES, type PieceList, type PieceShape } from '../data/terrainPieces.ts';
import { heightAt, HEIGHT_POINTS, onPicture, SHOWN_METRES } from '../data/mapTemplates.ts';
import { CELL_METRES, FULL_TURN, type PlacedPiece } from './piecePlacement.ts';

/** The ground is a grid of this many points along each side */
export const GROUND_POINTS = 1280;
export const POINT_METRES = SHOWN_METRES / GROUND_POINTS;

/** In metres; `base` has HEIGHT_POINTS along each side, or is null for completely flat maps */
export function buildGround(
  base: Float32Array | null,
  placed: readonly PlacedPiece[],
  { pieces }: PieceList,
  shapes: ReadonlyMap<number, PieceShape>,
): Float32Array {
  const ground = new Float32Array(GROUND_POINTS ** 2);
  if (base) {
    for (let i = 0; i < ground.length; i++) {
      const x = ((i % GROUND_POINTS) + 0.5) / GROUND_POINTS;
      const y = (Math.floor(i / GROUND_POINTS) + 0.5) / GROUND_POINTS;
      ground[i] = heightAt(base, { x, y });
    }
  }
  for (const { piece, x, y, angle, replaces } of placed) {
    const shape = shapes.get(piece);
    if (!shape) continue;
    const { width, height } = pieces[piece];
    const middle = onPicture({ x: x * CELL_METRES, y: y * CELL_METRES });
    addPiece(ground, shape, {
      column: middle.x * GROUND_POINTS - 0.5,
      row: middle.y * GROUND_POINTS - 0.5,
      width,
      height,
      turn: (angle / FULL_TURN) * 2 * Math.PI,
      // Playable pieces bring their own ground, as high as the base map in their middle
      level: replaces ? (base ? heightAt(base, middle) : 0) : null,
    });
  }
  return ground;
}

interface Spot {
  /** Its middle on the ground */
  column: number;
  row: number;
  /** In metres */
  width: number;
  height: number;
  /** In radians */
  turn: number;
  level: number | null;
}

function addPiece(ground: Float32Array, shape: PieceShape, spot: Spot) {
  const { step, columns, rows, raise, share } = shape;
  const { column, row, width, height, level } = spot;
  // From a step on the ground to a step on the shape; the ground is seen from the other side
  const scale = -POINT_METRES / step;
  const cos = Math.cos(spot.turn) * scale;
  const sin = Math.sin(spot.turn) * scale;
  const middleX = width / 2 / step - 0.5;
  const middleY = height / 2 / step - 0.5;
  const reach = Math.hypot(width, height) / 2 / POINT_METRES + 1;
  const last = GROUND_POINTS - 1;
  const left = Math.max(0, Math.ceil(column - reach));
  const right = Math.min(last, Math.floor(column + reach));
  const bottom = Math.min(last, Math.floor(row + reach));

  for (let r = Math.max(0, Math.ceil(row - reach)); r <= bottom; r++) {
    for (let c = left; c <= right; c++) {
      const u = (c - column) * cos + (r - row) * sin + middleX;
      const v = (row - r) * -cos - (c - column) * sin + middleY;
      const u0 = Math.floor(u);
      const v0 = Math.floor(v);
      if (u0 < 0 || v0 < 0 || u0 >= columns - 1 || v0 >= rows - 1) continue;
      const at = v0 * columns + u0;
      const fu = u - u0;
      const fv = v - v0;
      const a = (1 - fu) * (1 - fv);
      const b = fu * (1 - fv);
      const d = (1 - fu) * fv;
      const e = fu * fv;
      const mix = (values: Int16Array | Uint8Array) =>
        values[at] * a +
        values[at + 1] * b +
        values[at + columns] * d +
        values[at + columns + 1] * e;
      const i = r * GROUND_POINTS + c;
      if (level !== null && share) ground[i] += ((level - ground[i]) * mix(share)) / FULL_SHARE;
      ground[i] += mix(raise) * UNIT_METRES;
    }
  }
}

/** Fewer points for the 3D model, laid out like the heights of a base map */
export function reduceGround(ground: Float32Array): Float32Array {
  return Float32Array.from({ length: HEIGHT_POINTS ** 2 }, (_, i) => {
    const toPoint = (n: number) =>
      Math.min(GROUND_POINTS - 1, Math.round((n / (HEIGHT_POINTS - 1)) * GROUND_POINTS));
    return ground[
      toPoint(Math.floor(i / HEIGHT_POINTS)) * GROUND_POINTS + toPoint(i % HEIGHT_POINTS)
    ];
  });
}
