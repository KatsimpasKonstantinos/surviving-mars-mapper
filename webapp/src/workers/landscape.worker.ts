/// <reference lib="webworker" />
// Builds the landscape of a site like the game: decides where all of its pieces go, puts them
// onto the base map and paints the result. Takes one to three seconds, and longer for the less
// likely maps of a site that has several.
//
// Only the latest request matters. Older ones are answered with null as soon as possible.
import { isFlatTemplate, loadTemplateData } from '../data/mapTemplates';
import { loadPieces, loadShapes, type PieceShape, type RockStyle } from '../data/terrainPieces';
import { coordinateStringTocoordinate } from '../helper';
import { buildGround, GROUND_POINTS, reduceGround } from '../helper/landscapeGround';
import { paintGround } from '../helper/landscapePicture';
import {
  findLandscapes,
  NORMAL_TERRAIN,
  ROUGH_TERRAIN,
  type Landscape,
} from '../helper/piecePlacement';
import type { coordinateString } from '../types';

export interface LandscapeRequest {
  id: number;
  site: coordinateString;
  altitude: number;
  template: string;
  /** The game rule Rough Terrain */
  isRough: boolean;
  /** Which of the site's landscapes, in the order of its colony maps */
  version: number;
}

export interface BuiltLandscape {
  /** Laid out like those of a base map */
  heights: Float32Array<ArrayBuffer>;
  picture: ImageBitmap;
}

export interface LandscapeResponse {
  id: number;
  /** null if there is a newer request */
  result: BuiltLandscape | null;
  error?: string;
}

declare const self: DedicatedWorkerGlobalScope;

let latest = 0;
/** Of the last site, for its other maps: those that are built, and how to get the next one */
let known: {
  site: string;
  isRough: boolean;
  built: Landscape[];
  others: Generator<Landscape, void>;
} | null = null;

/** Lets a newer request arrive between two long steps; whether there is one */
async function isOutdated(id: number): Promise<boolean> {
  await new Promise((resolve) => setTimeout(resolve));
  return id !== latest;
}

const post = (message: LandscapeResponse, transfer: Transferable[] = []) =>
  self.postMessage(message, transfer);

async function build(request: LandscapeRequest): Promise<BuiltLandscape | null> {
  const { id, site, altitude, template, isRough, version } = request;
  // These are always needed
  const early = (['any', 'red', 'dark'] as const).map(loadShapes);
  const [base, list] = await Promise.all([loadTemplateData(template), loadPieces()]);
  if (await isOutdated(id)) return null;

  if (known?.site !== site || known.isRough !== isRough) {
    const coord = coordinateStringTocoordinate(site)!;
    const terrain = isRough ? ROUGH_TERRAIN : NORMAL_TERRAIN;
    const input = { coord, altitude, base: base.grids, list, terrain };
    known = { site, isRough, built: [], others: findLandscapes(input) };
  }
  const { built, others } = known;
  while (built.length <= version) {
    const { value } = others.next();
    if (!value) throw new Error(`${site} has only ${built.length} landscapes`);
    built.push(value);
    if (await isOutdated(id)) return null;
  }
  const { pieces } = built[version];
  const styles = new Set<RockStyle>(pieces.map(({ piece }) => list.pieces[piece].style));
  await Promise.all(early);
  const shapes = new Map<number, PieceShape>(
    (await Promise.all([...styles].map(loadShapes))).flatMap((style) => [...style]),
  );
  if (await isOutdated(id)) return null;

  const heights = isFlatTemplate(template) ? null : base.heights;
  const ground = buildGround(heights, pieces, list, shapes);
  if (await isOutdated(id)) return null;

  const pixels = new ImageData(
    paintGround(ground, base.grids.levels),
    GROUND_POINTS,
    GROUND_POINTS,
  );
  return {
    heights: reduceGround(ground) as Float32Array<ArrayBuffer>,
    picture: await createImageBitmap(pixels),
  };
}

self.onmessage = async ({ data: request }: MessageEvent<LandscapeRequest>) => {
  const { id } = request;
  latest = id;
  try {
    const result = await build(request);
    post({ id, result }, result ? [result.heights.buffer, result.picture] : []);
  } catch (error) {
    post({ id, result: null, error: String(error) });
  }
};
