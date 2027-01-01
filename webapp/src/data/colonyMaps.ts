import { coordinateStringTocoordinate, LAT_LIMIT, LONG_LIMIT } from '../helper';
import { groupRocks } from '../helper/colonyFinds';
import { describeSpots, type DepositData } from '../helper/findDetails';
import { coldWavesWith, type MapRule } from '../helper/mapRules';
import type { coordinateString, MapDataEntry } from '../types';
import type { Position } from './mapTemplates';
import { FILE_SITES, parseSpots, type SiteSpots } from './spotFiles';

// What the game puts on the map of every landing site, and where, for all game rules. The spots
// come from public/colony_maps, calculated by scripts/colonyMaps.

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

export interface ColonyMap {
  /** Each kind in the order in which the game placed it, rocks by the size of their group */
  finds: Find[];
  /** Radius in metres */
  coldAreas: (Position & { radius: number })[];
}

/** Everything that is needed for the maps of a site */
export interface SiteMaps {
  spots: SiteSpots;
  deposits: DepositData;
}

/** The landscapes of a site, the likeliest first. The game picks one each time it starts. */
export const landscapesOf = ({ spots }: SiteMaps, rules: readonly MapRule[]) =>
  rules.includes('RoughTerrain') ? spots.rough : spots.normal;

/** What lies on one of the landscapes of a site with these game rules, with every single rock */
export function everythingOn(
  site: coordinateString,
  entry: MapDataEntry,
  maps: SiteMaps,
  rules: readonly MapRule[],
  version = 0,
): ColonyMap {
  const landscape = landscapesOf(maps, rules)[version];
  const bySponsor = rules.includes('NoDisasters')
    ? landscape.lowest
    : rules.includes('WinterIsComing')
      ? landscape.highest
      : landscape.own;
  return describeSpots(
    coordinateStringTocoordinate(site)!,
    entry,
    {
      isRough: rules.includes('RoughTerrain'),
      coldWaves: coldWavesWith(rules, entry),
      allBreakthroughs: rules.includes('ChaosTheory'),
    },
    rules.includes('Paradox') ? bySponsor.paradox : bySponsor.usual,
    maps.deposits,
  );
}

/** The same with groups of rocks */
export function colonyMapOf(...map: Parameters<typeof everythingOn>): ColonyMap {
  const { finds, coldAreas } = everythingOn(...map);
  return { finds: groupRocks(finds), coldAreas };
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

async function download(file: string): Promise<Response> {
  const response = await fetch(`/colony_maps/${file}`);
  if (!response.ok) throw new Error(`${file}: HTTP ${response.status}`);
  return response;
}

let deposits: Promise<DepositData> | undefined;

/** The same for all sites. A failed download may work the next time. */
function loadDeposits(): Promise<DepositData> {
  if (!deposits) {
    deposits = download('deposits.json').then((response) => response.json());
    deposits.catch(() => (deposits = undefined));
  }
  return deposits;
}

export async function loadSiteMaps(site: coordinateString): Promise<SiteMaps> {
  const { file, place } = locateSite(site);
  const [response, data] = await Promise.all([download(`${file}.bin`), loadDeposits()]);
  return {
    spots: parseSpots(new Uint8Array(await response.arrayBuffer()), place),
    deposits: data,
  };
}
