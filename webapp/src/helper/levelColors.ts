type Color = readonly [red: number, green: number, blue: number];

/** Of the ground, by the number of the level; 0 are the mountains */
export const LEVEL_COLORS: readonly Color[] = [
  [158, 149, 196],
  [238, 211, 60],
  [240, 163, 66],
  [219, 88, 78],
  [150, 199, 104],
];

/** A texel for every cell of a map: the level it belongs to is one of four parts, mountains none */
export function levelPixels(levels: Uint8Array): Uint8Array<ArrayBuffer> {
  const pixels = new Uint8Array(4 * levels.length);
  levels.forEach((level, i) => {
    if (level) pixels[4 * i + level - 1] = 255;
  });
  return pixels;
}
