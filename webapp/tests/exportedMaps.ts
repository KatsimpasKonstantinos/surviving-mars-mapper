/**
 * Reads the maps that were read out of the game with the mod Colony Map Export
 * (fixtures/exported_maps, written by Data-extraction/log2colonymaps.py), and brings the app's maps
 * into the same form.
 *
 * There is a folder for each combination of game rules, named like in a link to a colony map. Its
 * files have the same names and sites as the app's: first the lengths of their 19 sites (two bytes
 * each, 0 = not exported), then the sites. A map consists of groups, each with one byte for its kind
 * (index in GROUPS), one byte for the number of items, and the items:
 *     deposits      position, 3 bytes: amount * 8 + grade
 *     rocks         position, 1 byte: how many lie together
 *     cold areas    position, 2 bytes: radius in metres
 *     all others    position
 * Positions are 3 bytes: x * 4096 + y in steps of 1.5 m, rounded down. All numbers are little
 * endian. If a site has several maps, each begins with the byte NEXT_MAP and one byte for its chance
 * in percent.
 */
import { readdirSync, readFileSync } from 'node:fs';
import type { ColonyMap, Find, FindKind } from '../src/data/colonyMaps';
import { FILE_SITES } from '../src/data/spotFiles';
import { coordinateTocoordinateString, LAT_LIMIT, LONG_LIMIT } from '../src/helper';
import { groupRocks } from '../src/helper/colonyFinds';
import { NO_RULES, type MapRule } from '../src/helper/mapRules';
import { readRules } from '../src/helper/urls';
import type { coordinateString } from '../src/types';

const GROUPS: readonly { kind: FindKind; deep: boolean }[] = [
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
const COLD_AREAS = GROUPS.length;
const NEXT_MAP = 255;
const isDeposit = (group: number) => group <= 6;
const isRocks = (group: number) => group === 17 || group === 18;

/** With positions in steps */
export interface ExportedMap extends ColonyMap {
  /** In percent */
  chance: number;
}

function readMaps(bytes: Uint8Array): ExportedMap[] {
  let map: ExportedMap = { chance: 100, finds: [], coldAreas: [] };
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
      if (at > 1) maps.push((map = { chance: 100, finds: [], coldAreas: [] }));
      map.chance = next(1);
      continue;
    }
    for (let left = next(1); left > 0; left--) {
      const position = next(3);
      const place = { x: position >> 12, y: position & 4095 };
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

export interface ExportedSite {
  site: coordinateString;
  rules: readonly MapRule[];
  maps: ExportedMap[];
}

const FOLDER = new URL('./fixtures/exported_maps/', import.meta.url);

/** All sites that were read out of the game, with all of their maps */
export const exportedSites: ExportedSite[] = readdirSync(FOLDER).flatMap((folder) => {
  const rules = folder === 'no-rules' ? NO_RULES : readRules(`?rules=${folder}`);
  return readdirSync(new URL(`${folder}/`, FOLDER)).flatMap((name) => {
    const file = new Uint8Array(readFileSync(new URL(`${folder}/${name}`, FOLDER)));
    const [row, block] = name.split(/\D/).map(Number);
    let at = 2 * FILE_SITES;
    return Array.from({ length: FILE_SITES }, (_, place) => {
      const start = at;
      at += file[2 * place] | (file[2 * place + 1] << 8);
      const long = block * FILE_SITES + place - LONG_LIMIT;
      return {
        site: coordinateTocoordinateString({ lat: row - LAT_LIMIT, long }),
        rules,
        maps: at > start ? readMaps(file.subarray(start, at)) : [],
      };
    }).filter(({ maps }) => maps.length);
  });
});

const STEP = 1.5;
/** In metres, see groupRocks */
const ROCK_DISTANCE = 160;
const roundDown = (metres: number) => Math.floor(Math.round(100 * metres) / (100 * STEP));
/** Halves go to the even number, like in Python */
function round(value: number): number {
  const whole = Math.round(value);
  return whole - value === 0.5 && whole % 2 ? whole - 1 : whole;
}

/** A map of the app like in the export: with rounded positions, and in the same order */
export function likeExported({ finds, coldAreas }: ColonyMap): ColonyMap {
  const inSteps = <Item extends { x: number; y: number }>(item: Item): Item => ({
    ...item,
    x: roundDown(item.x),
    y: roundDown(item.y),
  });
  const rounded = finds.map(inSteps);
  const inOrder = (all: Find[]) =>
    all.toSorted((a, b) => (b.rocks ?? 0) - (a.rocks ?? 0) || a.x - b.x || a.y - b.y);
  return {
    finds: GROUPS.flatMap(({ kind, deep }, group) => {
      const all = rounded.filter((find) => find.kind === kind && find.deep === deep);
      if (!isRocks(group)) return all;
      const middles = groupRocks(all, ROCK_DISTANCE / STEP);
      return inOrder(middles.map((find) => ({ ...find, x: round(find.x), y: round(find.y) })));
    }),
    coldAreas: coldAreas.map(inSteps),
  };
}
