/** Calculates all maps that the game can build for a site */
import { readFileSync } from 'node:fs';
import { parseTemplate, type MapTemplate } from '../../src/data/mapTemplates.ts';
import { parseMarsData } from '../../src/data/marsData.ts';
import type { LandscapeSpots, SiteSpots, SpotsBySponsor } from '../../src/data/spotFiles.ts';
import { parsePieces } from '../../src/data/terrainPieces.ts';
import { coordinateStringTocoordinate } from '../../src/helper.ts';
import type { DepositData } from '../../src/helper/findDetails.ts';
import { CELLS, FIRST_METRE, MAP, METRES } from '../../src/helper/mapCells.ts';
import { findPlacements, NORMAL_TERRAIN, ROUGH_TERRAIN } from '../../src/helper/piecePlacement.ts';
import type { coordinateString, MapData } from '../../src/types.ts';
import { decorate } from './decorations.ts';
import { placeColdAreas, placeFinds } from './finds.ts';
import { Pack } from './gameFiles.ts';
import { raiseGround } from './ground.ts';
import { findHexagons, openGround } from './openGround.ts';
import { loadPieces, type Pieces } from './pieces.ts';
import { depositData, readRules, type Rules } from './rules.ts';

const PUBLIC = new URL('../../public/', import.meta.url);
const readPublic = (path: string) => new Uint8Array(readFileSync(new URL(path, PUBLIC)));

/** Everything that all threads share */
export interface GameData {
  pieces: Pieces;
  rules: Rules;
  deposits: DepositData;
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
  const pieces = loadPieces();
  const rules = readRules();
  return {
    pieces,
    rules,
    deposits: depositData(rules, pieces.all),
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

/** The levels of cold waves with the game rules No Disasters and Winter is Coming */
const [LOWEST, HIGHEST] = [1, 4];

/** The likeliest first, in the same order as the landscapes in the app */
async function calculateLandscapes(
  site: coordinateString,
  isRough: boolean,
  { pieces, rules, hexagons, bases, sites }: GameData,
): Promise<LandscapeSpots[]> {
  const coord = coordinateStringTocoordinate(site)!;
  const entry = sites[site];
  const { grids } = await templateOf(entry.MapTemplateID);
  const altitude = entry.Altitude;
  const terrain = isRough ? ROUGH_TERRAIN : NORMAL_TERRAIN;
  const placements = [
    ...findPlacements({ coord, altitude, base: grids, list: appPieces, terrain }),
  ];
  const shapes = {
    masks: new Uint8Array(pieces.masks),
    heights: new Uint16Array(pieces.heights),
  };
  return placements.map(({ chance, result }) => {
    const placed = decorate(coord, altitude, result, pieces);
    const ground = new Uint16Array(bases[entry.MapTemplateID]);
    const owner = new Uint16Array(CELLS);
    raiseGround(ground, placed, shapes, owner);
    const open = openGround(ground, owner, placed, grids.levels, hexagons, pieces.shapes);

    const known = new Map<string, SpotsBySponsor>();
    const spotsWith = (coldWaves: number): SpotsBySponsor => {
      const coldAreas = placeColdAreas(coord, coldWaves, open);
      const key = JSON.stringify(coldAreas);
      const place = (moreBreakthroughs: boolean) =>
        placeFinds(coord, entry, coldAreas, moreBreakthroughs, open, placed, rules);
      const spots = known.get(key) ?? { usual: place(false), paradox: place(true) };
      known.set(key, spots);
      return spots;
    };
    return {
      chance,
      own: spotsWith(entry.ColdWaveBars),
      lowest: spotsWith(LOWEST),
      highest: spotsWith(HIGHEST),
    };
  });
}

/** Everything that the game can make of a site */
export const calculateSite = async (
  site: coordinateString,
  data: GameData,
): Promise<SiteSpots> => ({
  normal: await calculateLandscapes(site, false, data),
  rough: await calculateLandscapes(site, true, data),
});
