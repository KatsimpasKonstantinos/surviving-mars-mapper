import type { BaseGrids } from '../helper/piecePlacement.ts';
import { gunzipIfNeeded } from './marsData.ts';

// Reader for public/map_templates (written by Data-extraction/map_templates.py; see there
// for the layout).

/** Length of a map side in metres */
export const MAP_METRES = 6144;
/** The generator divides the map into squares of 8 m */
const CELLS = 768 ** 2;
/** Heights along each side */
export const HEIGHT_POINTS = 257;
/** The outer part of a map is only mountains and not shown */
const CUT_METRES = 512;
/** Side of the part of the map that is shown */
export const SHOWN_METRES = MAP_METRES - 2 * CUT_METRES;

/** In metres from the origin of the map */
export interface Position {
  x: number;
  y: number;
}

export interface MapTemplate {
  id: string;
  /** In metres, row by row, laid out like the picture */
  heights: Float32Array;
  /** For placing the pieces of the landscape */
  grids: BaseGrids;
}

export interface LoadedTemplate extends MapTemplate {
  /** The ground from above */
  picture: HTMLImageElement | ImageBitmap;
}

export async function parseTemplate(id: string, bytes: Uint8Array): Promise<MapTemplate> {
  const data = new Uint8Array(await gunzipIfNeeded(bytes));
  const points = HEIGHT_POINTS ** 2;
  const levelStart = 2 * points;
  const flatStart = levelStart + CELLS + 1;
  if (data.length !== flatStart + (2 * CELLS) / 8)
    throw new Error(`${id}.bin: unexpected file size`);

  const mask = (start: number) =>
    Uint8Array.from({ length: CELLS }, (_, i) => (data[(start + i) >> 3] >> (7 - (i & 7))) & 1);

  const heights = new Float32Array(points);
  let decimetres = 0;
  for (let i = 0; i < points; i++) {
    const step = data[i] | (data[points + i] << 8);
    decimetres += (step << 16) >> 16; // signed
    heights[i] = decimetres / 10;
  }
  return {
    id,
    heights,
    grids: {
      levels: data.slice(levelStart, levelStart + CELLS),
      largestLevel: data[flatStart - 1],
      flat: mask(8 * flatStart),
      wellInside: mask(8 * flatStart + CELLS),
    },
  };
}

/** Without the picture, for the worker that builds the landscapes */
export async function loadTemplateData(id: string): Promise<MapTemplate> {
  const response = await fetch(`/map_templates/${id}.bin`);
  if (!response.ok) throw new Error(`${id}.bin: HTTP ${response.status}`);
  return parseTemplate(id, new Uint8Array(await response.arrayBuffer()));
}

const requests = new Map<string, Promise<LoadedTemplate>>();

export function loadTemplate(id: string): Promise<LoadedTemplate> {
  let request = requests.get(id);
  if (!request) {
    const picture = new Image();
    picture.src = `/map_templates/${id}.webp`;
    request = Promise.all([loadTemplateData(id), picture.decode()]).then(([template]) => ({
      ...template,
      picture,
    }));
    // A failed download may work the next time
    request.catch(() => requests.delete(id));
    requests.set(id, request);
  }
  return request;
}

/** Place on the picture, 0 to 1 from its top left corner. The game's camera looks at the map
 * from the other side, so the origin is at the bottom right. */
export const onPicture = ({ x, y }: Position): Position => ({
  x: (MAP_METRES - CUT_METRES - x) / SHOWN_METRES,
  y: (MAP_METRES - CUT_METRES - y) / SHOWN_METRES,
});

/** The other way round: from the picture to the map */
export const onMap = ({ x, y }: Position): Position => ({
  x: MAP_METRES - CUT_METRES - x * SHOWN_METRES,
  y: MAP_METRES - CUT_METRES - y * SHOWN_METRES,
});

/** Height in metres at a place on the picture */
export function heightAt(heights: Float32Array, { x, y }: Position): number {
  const last = HEIGHT_POINTS - 1;
  const column = Math.min(Math.max(x, 0), 1) * last;
  const row = Math.min(Math.max(y, 0), 1) * last;
  const left = Math.min(Math.floor(column), last - 1);
  const top = Math.min(Math.floor(row), last - 1);
  const at = (r: number, c: number) => heights[r * HEIGHT_POINTS + c];
  const mix = (a: number, b: number, share: number) => a + (b - a) * share;
  return mix(
    mix(at(top, left), at(top, left + 1), column - left),
    mix(at(top + 1, left), at(top + 1, left + 1), column - left),
    row - top,
  );
}

/** These templates have no mountains of their own, so the picture only sketches some */
export const isFlatTemplate = (id: string) => /^BlankBig_0[1-4]$/.test(id);
