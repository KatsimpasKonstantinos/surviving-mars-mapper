/** The whole numbers, angles and hexagons of the game */

/** A full turn; the game measures angles in minutes */
export const TURN = 360 * 60;
const QUARTER = TURN / 4;

const float = Math.fround;
/** The game has a table with 8 digits for the first quarter */
const SINES = Float32Array.from({ length: QUARTER + 1 }, (_, angle) =>
  Number(Math.sin((angle * 2 * Math.PI) / TURN).toFixed(8)),
);
/** The same times 4096 */
const WHOLE_SINES = Int16Array.from(SINES, (value) => Math.floor(4096 * value + 0.5));

function lookUp(table: Float32Array | Int16Array, angle: number): number {
  const a = ((angle % TURN) + TURN) % TURN;
  const half = a % (2 * QUARTER);
  const value = table[half <= QUARTER ? half : 2 * QUARTER - half];
  return a < 2 * QUARTER ? value : -value;
}

export const sine = (angle: number) => lookUp(WHOLE_SINES, angle);
export const cosine = (angle: number) => lookUp(WHOLE_SINES, angle + QUARTER);
export const floatSine = (angle: number) => lookUp(SINES, angle);
export const floatCosine = (angle: number) => lookUp(SINES, angle + QUARTER);

/** Away from zero */
export const round = (value: number) => {
  const size = Math.floor(Math.abs(float(value)) + 0.5);
  return value < 0 ? -size : size;
};

/** Turns a place on a piece */
export function turn(x: number, y: number, angle: number): [x: number, y: number] {
  const s = sine(angle);
  const c = cosine(angle);
  const reduce = (value: number) => Math.trunc((value + (value < 0 ? -2048 : 2048)) / 4096);
  return [reduce(x * c - y * s), reduce(x * s + y * c)];
}

/* ------------------------------------------------------------------ */
/*  Hexagons: 10 m wide, every second row half a hexagon further      */
/* ------------------------------------------------------------------ */

export const HEX_COLUMNS = 615;
export const HEX_ROWS = 710;
export const HEXES = HEX_COLUMNS * HEX_ROWS;

export const rowOf = (hex: number) => Math.floor(hex / HEX_COLUMNS);
/** The middle of a hexagon in centimetres */
export const hexX = (hex: number) => {
  const row = rowOf(hex);
  return 1000 * ((hex % HEX_COLUMNS) - (row >> 1)) + 500 * row;
};
export const hexY = (hex: number) => 866 * rowOf(hex);

// 2/3 and 1/3 of the square root of 3, times 10000 and 3000, in 32 bits
const WIDTH = 11547.005859375;
const HEIGHT = 1732.05078125;

/** The hexagon around a place, with the rounding of the game */
export function hexAt(x: number, y: number): number {
  const scaled = (factor: number, divisor: number) =>
    Math.trunc(float(float(float(float(y) * factor) / divisor) + 0.5));
  const r = scaled(WIDTH, 10000);
  const q = x - scaled(HEIGHT, 3000);
  const s = -q - r;
  // To the nearest of three whole coordinates whose sum is 0
  const nearest = (value: number) => Math.trunc((value + (value > 0 ? 500 : -500)) / 1000);
  let [column, row] = [nearest(q), nearest(r)];
  const third = nearest(s);
  const error = [column * 1000 - q, row * 1000 - r, third * 1000 - s].map(Math.abs);
  if (error[0] > error[1] && error[0] > error[2]) column = -row - third;
  else if (error[1] > error[2]) row = -column - third;
  return row * HEX_COLUMNS + column + (row >> 1);
}
