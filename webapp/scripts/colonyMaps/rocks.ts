/**
 * Where the corners of a rock are, and which hexagons it blocks. The game does this with 32-bit
 * numbers and whole centimetres, and one centimetre can decide about a hexagon.
 */
import type { Place } from '../../src/helper/mapCells.ts';
import { TURN } from '../../src/helper/mapNumbers.ts';
import type { Rock } from './pieces.ts';

const float = Math.fround;
const HALF_MINUTE = float(Math.PI / TURN);
const MINUTE = float((2 * Math.PI) / TURN);
const PERCENT = float(0.01);
/** Axes closer than this to straight up count as straight up */
const UPRIGHT = float(0.9999);

const oneTurn = (angle: number) => ((angle % TURN) + TURN) % TURN;

type Rotation = [angle: number, x: number, y: number, z: number];

/** The rotation of a rock on a piece that is itself turned around the vertical axis */
export function combine({ angle, axis: [x, y, z] }: Rock, turned: number): Rotation {
  if (x === 0 && y === 0) return [oneTurn(z > 0 ? angle + turned : angle - turned), 0, 0, 4096];
  if (angle % TURN === 0) return [oneTurn(turned), 0, 0, 4096];
  if (turned % TURN === 0) return [oneTurn(angle), x, y, z];
  const length = float(Math.sqrt(float(float(float(y * y) + float(x * x)) + float(z * z))));
  const scale = float(1 / length);
  const [ux, uy, up] = [float(scale * x), float(y * scale), float(z * scale)];
  if (Math.abs(up) >= UPRIGHT)
    return [oneTurn(up > 0 ? angle + turned : angle - turned), 0, 0, 4096];

  // Two quaternions
  const half = (minutes: number) => float(float(minutes) * HALF_MINUTE);
  const sin = (radians: number) => float(Math.sin(radians));
  const cos = (radians: number) => float(Math.cos(radians));
  const [s1, c1] = [sin(half(angle)), cos(half(angle))];
  const [s2, c2] = [sin(half(turned)), cos(half(turned))];
  const both = float(s2 * s1);
  const w = float(float(c2 * c1) - float(both * up));
  if (Math.abs(w) >= 1) return [0, x, y, z];
  const [a, b] = [float(c2 * s1), float(s2 * c1)];
  const vz = float(b + float(a * up));
  const radians = vz < 0 ? -float(Math.acos(w)) : float(Math.acos(w));
  const stretch = float(4096 / sin(radians));
  const axis = [
    float(float(a * ux) + float(-uy * both)),
    float(float(ux * both) + float(a * uy)),
    vz,
  ].map((part) => Math.trunc(float(part * stretch)));
  // Close enough to 4096 stays as it is
  const square = axis.reduce((sum, part) => sum + part ** 2, 0);
  const size = Math.trunc(Math.sqrt(square));
  const [ax, ay, az] =
    square >= 4095 ** 2 && square <= 4097 ** 2
      ? axis
      : axis.map((part) => Math.trunc((part * 4096) / size));
  return [oneTurn(Math.trunc(float(radians * TURN) / Math.PI)), ax, ay, az];
}

/** The game's own sine for matrices, a short series */
function seriesSine(radians: number): number {
  let x = radians - Math.floor(radians / (2 * Math.PI)) * 2 * Math.PI;
  const sign = x > Math.PI ? -1 : 1;
  if (x > Math.PI) x -= Math.PI;
  if (x > Math.PI / 2) x = Math.PI - x;
  const s = x * x;
  return sign * x * (1 + s * (-1 / 6 + s * (1 / 120 + s * (-1 / 5040 + s / 362880))));
}

const toCentimetres = (metres: number) => {
  const value = float(metres * 100);
  return Math.trunc(float(value < 0 ? value - 0.5 : value + 0.5));
};

/** Writes the corners of a rock to `out`: x, y, z after another, in centimetres on the map */
export function placeCorners(
  shape: Int32Array,
  { scale, mirrored }: Rock,
  [angle, ...axis]: Rotation,
  at: Place & { z: number },
  out: Int32Array,
) {
  const [ax, ay, az] = axis.map((part) => float(part / 4096));
  const length = float(Math.sqrt(float(float(float(ax * ax) + float(az * az)) + float(ay * ay))));
  const [x, y, z] = [float(ax / length), float(ay / length), float(az / length)];
  const radians = float(float(angle) * MINUTE);
  const c = float(seriesSine(radians + Math.PI / 2));
  const s = float(seriesSine(radians));
  const rest = float(1 - c);
  const [tx, ty, tz] = [float(rest * x), float(rest * y), float(rest * z)];
  const [sx, sy, sz] = [float(s * x), float(s * y), float(s * z)];
  const size = float(scale * PERCENT);
  const side = mirrored ? -1 : 1;
  const rows = [
    [float(c + float(tx * x)), side * float(float(tx * y) - sz), float(float(tx * z) + sy)],
    [float(float(ty * x) + sz), side * float(c + float(ty * y)), float(float(ty * z) - sx)],
    [float(float(tz * x) - sy), side * float(float(tz * y) + sx), float(c + float(tz * z))],
  ].map((row) => row.map((part) => float(part * size)));
  const start = [at.x, at.y, at.z].map((part) => float(part * PERCENT));
  for (let i = 0; i < shape.length; i += 3) {
    // The first two corners of a triangle change places if it is mirrored
    const to = mirrored ? i + [3, -3, 0][(i / 3) % 3] : i;
    const px = float(shape[i] * PERCENT);
    const py = float(shape[i + 1] * PERCENT);
    const pz = float(shape[i + 2] * PERCENT);
    for (let k = 0; k < 3; k++) {
      const [a, b, d] = rows[k];
      out[to + k] = toCentimetres(
        float(float(float(a * px) + float(d * pz)) + float(float(b * py) + start[k])),
      );
    }
  }
}

/* ------------------------------------------------------------------ */
/*  Does a triangle come too close to a hexagon?                      */
/* ------------------------------------------------------------------ */

/** Up to this far above the ground */
export const HEADROOM = 3000;
/** From the middle of a hexagon */
export const REACH = 877;

/** The part of a triangle between floor and ceiling: up to five corners, x and y in turn */
const outline = new Float64Array(10);
let corners = 0;
function add(x: number, y: number) {
  outline[corners++] = x;
  outline[corners++] = y;
}

/** Where the line from a lower to an upper corner crosses a height */
function cross(ax: number, ay: number, az: number, bx: number, by: number, bz: number, z: number) {
  add(
    ax + Math.trunc(Math.imul(bx - ax, z - az) / (bz - az)),
    ay + Math.trunc(Math.imul(by - ay, z - az) / (bz - az)),
  );
}

/** Squared distance from 0,0 to a line, with whole numbers in between */
function squareTo(ax: number, ay: number, bx: number, by: number): number {
  const [dx, dy] = [bx - ax, by - ay];
  const along = -ax * dx - ay * dy;
  if (along <= 0) return ax * ax + ay * ay;
  const length = dx * dx + dy * dy;
  if (along > length) return bx * bx + by * by;
  const x = ax + Math.trunc((dx * along) / length);
  const y = ay + Math.trunc((dy * along) / length);
  return x * x + y * y;
}

/**
 * Whether the triangle that begins at `i` comes within REACH of a vertical line above x, y,
 * somewhere between `floor` and HEADROOM above it
 */
export function isTooClose(
  places: Int32Array,
  i: number,
  x: number,
  y: number,
  floor: number,
): boolean {
  let [ax, ay, az] = [places[i] - x, places[i + 1] - y, places[i + 2] - floor];
  let [bx, by, bz] = [places[i + 3] - x, places[i + 4] - y, places[i + 5] - floor];
  let [cx, cy, cz] = [places[i + 6] - x, places[i + 7] - y, places[i + 8] - floor];
  // From the lowest to the highest
  if (az > bz) [ax, ay, az, bx, by, bz] = [bx, by, bz, ax, ay, az];
  if (bz > cz) [bx, by, bz, cx, cy, cz] = [cx, cy, cz, bx, by, bz];
  if (az > bz) [ax, ay, az, bx, by, bz] = [bx, by, bz, ax, ay, az];
  if (cz < 0 || az > HEADROOM) return false;

  corners = 0;
  if (az < 0 && cz === 0) {
    // Only touches the floor
    return (bz < 0 ? cx * cx + cy * cy : squareTo(bx, by, cx, cy)) <= REACH ** 2;
  }
  if (az === HEADROOM && cz > HEADROOM) {
    return (bz > HEADROOM ? ax * ax + ay * ay : squareTo(ax, ay, bx, by)) <= REACH ** 2;
  }
  // Around it: up along a-b-c, down along c-a
  if (az >= 0) add(ax, ay);
  else if (bz > 0) cross(ax, ay, az, bx, by, bz, 0);
  if (bz > HEADROOM) cross(ax, ay, az, bx, by, bz, HEADROOM);
  else {
    if (bz >= 0) add(bx, by);
    else cross(bx, by, bz, cx, cy, cz, 0);
    if (cz > HEADROOM && bz < HEADROOM) cross(bx, by, bz, cx, cy, cz, HEADROOM);
  }
  if (cz <= HEADROOM) add(cx, cy);
  else cross(ax, ay, az, cx, cy, cz, HEADROOM);
  if (az < 0) cross(ax, ay, az, cx, cy, cz, 0);

  let isInside = true;
  let isOutside = true;
  let [px, py] = [outline[corners - 2], outline[corners - 1]];
  for (let k = 0; k < corners; k += 2) {
    if (Math.imul(px, outline[k + 1]) >= Math.imul(outline[k], py)) isOutside = false;
    else isInside = false;
    [px, py] = [outline[k], outline[k + 1]];
  }
  // Either way around it
  if (isInside || isOutside) return true;
  for (let k = 0; k < corners; k += 2) {
    if (squareTo(px, py, outline[k], outline[k + 1]) <= REACH ** 2) return true;
    [px, py] = [outline[k], outline[k + 1]];
  }
  return false;
}
