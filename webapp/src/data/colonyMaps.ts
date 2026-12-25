import { coordinateStringTocoordinate, LAT_LIMIT, LONG_LIMIT } from '../helper';
import type { coordinateString } from '../types';
import type { Position } from './mapTemplates';

// Reader for public/colony_maps: what the game puts on the map of every landing site, and where.
// Calculated by scripts/colonyMaps, see format.ts there for the layout.

/** Sites next to each other share a file */
export const FILE_SITES = 19;
/** Positions come in steps of this many metres */
export const POSITION_STEP = 1.5;

export const FIND_KINDS = [
  'Breakthrough',
  'TechUnlock',
  'FreeTech',
  'Event',
  'Metals',
  'PreciousMetals',
  'Water',
  'Concrete',
  'SurfaceMetals',
  'SurfacePolymers',
  'Vista',
  'ResearchSite',
] as const;
export type FindKind = (typeof FIND_KINDS)[number];

export interface Find extends Position {
  kind: FindKind;
  deep: boolean;
  /** Of deposits, in the game's units */
  amount?: number;
  /** Of deposits: 1 (very low) to 5 (very high) */
  grade?: number;
  /** Of rocks: how many lie together here */
  rocks?: number;
}

/** Some sites have several maps: the game picks one each time the program starts */
export interface ColonyMap {
  /** How often the game picks this one, 0 to 1 */
  chance: number;
  /** Each kind in the order in which the game placed it, rocks by the size of their group */
  finds: Find[];
  /** Radius in metres */
  coldAreas: (Position & { radius: number })[];
}

/** What the numbers of the groups stand for */
export const GROUPS: readonly { kind: FindKind; deep: boolean }[] = [
  { kind: 'Metals', deep: false },
  { kind: 'Metals', deep: true },
  { kind: 'PreciousMetals', deep: false },
  { kind: 'PreciousMetals', deep: true },
  { kind: 'Water', deep: false },
  { kind: 'Water', deep: true },
  { kind: 'Concrete', deep: false },
  { kind: 'Breakthrough', deep: false },
  { kind: 'Breakthrough', deep: true },
  { kind: 'TechUnlock', deep: false },
  { kind: 'TechUnlock', deep: true },
  { kind: 'FreeTech', deep: false },
  { kind: 'FreeTech', deep: true },
  { kind: 'Event', deep: false },
  { kind: 'Event', deep: true },
  { kind: 'Vista', deep: false },
  { kind: 'ResearchSite', deep: false },
  { kind: 'SurfaceMetals', deep: false },
  { kind: 'SurfacePolymers', deep: false },
];
export const COLD_AREAS = GROUPS.length;
export const NEXT_MAP = 255;
export const isDeposit = (group: number) => group <= 6;
export const isRocks = (group: number) => group === 17 || group === 18;

function parseSite(bytes: Uint8Array): ColonyMap[] {
  let map: ColonyMap = { chance: 1, finds: [], coldAreas: [] };
  const maps = [map];
  let at = 0;
  const next = (length: number) => {
    let value = 0;
    for (let i = 0; i < length; i++) value |= bytes[at++] << (8 * i);
    return value;
  };
  while (at < bytes.length) {
    const group = next(1);
    if (group === NEXT_MAP) {
      // The first one also begins with this if there are several
      if (at > 1) maps.push((map = { chance: 1, finds: [], coldAreas: [] }));
      map.chance = next(1) / 100;
      continue;
    }
    if (group > COLD_AREAS) throw new Error(`Colony map: unknown group ${group}`);
    for (let left = next(1); left > 0; left--) {
      const position = next(3);
      const place = { x: (position >> 12) * POSITION_STEP, y: (position & 4095) * POSITION_STEP };
      if (group === COLD_AREAS) {
        map.coldAreas.push({ ...place, radius: next(2) });
        continue;
      }
      const find: Find = { ...place, ...GROUPS[group] };
      if (isDeposit(group)) {
        const deposit = next(3);
        find.amount = deposit >> 3;
        find.grade = deposit & 7;
      } else if (isRocks(group)) {
        find.rocks = next(1);
      }
      map.finds.push(find);
    }
  }
  return maps;
}

/** The maps of one of the sites in a file, likeliest first */
export function parseColonyMaps(file: Uint8Array, place: number): ColonyMap[] {
  const lengths = Array.from(
    { length: FILE_SITES },
    (_, i) => file[2 * i] | (file[2 * i + 1] << 8),
  );
  const end = (count: number) =>
    2 * FILE_SITES + lengths.slice(0, count).reduce((sum, length) => sum + length, 0);
  // Some servers answer with the start page if a file is missing
  if (!lengths[place] || file.length !== end(FILE_SITES))
    throw new Error('Colony map: unexpected file');
  return parseSite(file.subarray(end(place), end(place + 1)));
}

/** The file of a site and its place in there. Rows go south from 70°N, columns east from 180°W. */
export function locateSite(site: coordinateString) {
  const coord = coordinateStringTocoordinate(site);
  if (!coord) throw new Error(`Not a site: ${site}`);
  const column = coord.long + LONG_LIMIT;
  return {
    file: `${coord.lat + LAT_LIMIT}-${Math.floor(column / FILE_SITES)}`,
    place: column % FILE_SITES,
  };
}

/** All maps the game can build for a site, likeliest first */
export async function loadColonyMaps(site: coordinateString): Promise<ColonyMap[]> {
  const { file, place } = locateSite(site);
  const response = await fetch(`/colony_maps/${file}.bin`);
  if (!response.ok) throw new Error(`${file}.bin: HTTP ${response.status}`);
  return parseColonyMaps(new Uint8Array(await response.arrayBuffer()), place);
}
