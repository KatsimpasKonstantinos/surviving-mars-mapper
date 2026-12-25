/** Calculates all maps that the game can build for a site */
import { readFileSync } from 'node:fs';
import type { ColonyMap } from '../../src/data/colonyMaps.ts';
import { parseTemplate, type MapTemplate } from '../../src/data/mapTemplates.ts';
import { parseMarsData } from '../../src/data/marsData.ts';
import { parsePieces } from '../../src/data/terrainPieces.ts';
import { coordinateStringTocoordinate } from '../../src/helper.ts';
import { findPlacements } from '../../src/helper/piecePlacement.ts';
import type { coordinateString, MapData } from '../../src/types.ts';
import { decorate } from './decorations.ts';
import { placeFinds } from './finds.ts';
import { Pack } from './gameFiles.ts';
import { CELLS, FIRST_METRE, MAP, METRES } from './grids.ts';
import { raiseGround } from './ground.ts';
import { findHexagons, openGround } from './openGround.ts';
import { loadPieces, type Pieces } from './pieces.ts';
import { readRules, type Rules } from './rules.ts';

const PUBLIC = new URL('../../public/', import.meta.url);
const readPublic = (path: string) => new Uint8Array(readFileSync(new URL(path, PUBLIC)));

/** Everything that all threads share */
export interface GameData {
  pieces: Pieces;
  rules: Rules;
  hexagons: ReturnType<typeof findHexagons>;
  /** The heights of every base map in centimetres, only the metres that matter */
  bases: Record<string, Uint16Array>;
  sites: MapData;
}

/** Everything that these sites need. Takes a few seconds. */
export async function loadGameData(needed: readonly coordinateString[]): Promise<GameData> {
  const sites = await parseMarsData(readPublic('mars_data.bin'));
  const templates = new Set(needed.map((site) => sites[site].MapTemplateID));
  const side = MAP / 100;
  const bases = [...templates].map((template) => {
    const data = new Pack('Maps', `${template}.fpk`).read('height.grid');
    const whole = new Uint16Array(data.buffer, data.byteOffset, data.length / 2);
    const part = new Uint16Array(new SharedArrayBuffer(2 * METRES * METRES));
    for (let row = 0; row < METRES; row++) {
      const start = (row + FIRST_METRE) * side + FIRST_METRE;
      part.set(whole.subarray(start, start + METRES), row * METRES);
    }
    return [template, part];
  });
  return {
    pieces: loadPieces(),
    rules: readRules(),
    hexagons: findHexagons(),
    bases: Object.fromEntries(bases),
    sites,
  };
}

const appPieces = parsePieces(
  JSON.parse(new TextDecoder().decode(readPublic('terrain_pieces/pieces.json'))),
);
const known = new Map<string, MapTemplate>();

async function templateOf(id: string): Promise<MapTemplate> {
  const template =
    known.get(id) ?? (await parseTemplate(id, readPublic(`map_templates/${id}.bin`)));
  known.set(id, template);
  return template;
}

/** The likeliest first, in the same order as the landscapes in the app */
export async function calculateSite(
  site: coordinateString,
  { pieces, rules, hexagons, bases, sites }: GameData,
): Promise<ColonyMap[]> {
  const coord = coordinateStringTocoordinate(site)!;
  const entry = sites[site];
  const { grids } = await templateOf(entry.MapTemplateID);
  const altitude = entry.Altitude;
  const placements = [...findPlacements({ coord, altitude, base: grids, list: appPieces })];
  const shapes = {
    masks: new Uint8Array(pieces.masks),
    heights: new Uint16Array(pieces.heights),
  };
  return placements.map(({ chance, result }) => {
    const landscape = decorate(coord, altitude, result, pieces);
    const ground = new Uint16Array(bases[entry.MapTemplateID]);
    const owner = new Uint16Array(CELLS);
    raiseGround(ground, landscape.pieces, shapes, owner);
    const open = openGround(ground, owner, landscape.pieces, grids.levels, hexagons, pieces.shapes);
    return {
      chance,
      ...placeFinds(coord, entry, open, landscape, result.styles, pieces.all, rules),
    };
  });
}
