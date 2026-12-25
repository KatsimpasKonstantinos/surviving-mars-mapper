import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { expect, test } from 'vite-plus/test';
import { removedBreakthroughs } from '../scripts/colonyMaps/finds';
import { packFile } from '../scripts/colonyMaps/format';
import { GAME } from '../scripts/colonyMaps/gameFiles';
import { calculateSite, loadGameData } from '../scripts/colonyMaps/site';
import {
  FILE_SITES,
  locateSite,
  parseColonyMaps,
  POSITION_STEP,
  type ColonyMap,
  type Find,
} from '../src/data/colonyMaps';
import { onMap, type Position } from '../src/data/mapTemplates';
import { parseMarsData } from '../src/data/marsData';
import {
  coordinateStringTocoordinate,
  coordinateTocoordinateString,
  LAT_LIMIT,
  LONG_LIMIT,
} from '../src/helper';
import { countFinds } from '../src/helper/colonyFinds';
import { siteSeed } from '../src/helper/mapGenerator';
import {
  SECTOR_METRES,
  sectorAt,
  sectorIndex,
  sectorName,
  SECTORS,
  SECTORS_START,
} from '../src/helper/sectors';
import type { coordinateString } from '../src/types';

const readFile = (path: string) => new Uint8Array(readFileSync(new URL(path, import.meta.url)));

const shippedMaps = (site: coordinateString) => {
  const { file, place } = locateSite(site);
  return parseColonyMaps(readFile(`../public/colony_maps/${file}.bin`), place);
};

test('every site has its place in a file', () => {
  expect(locateSite('70N180W')).toEqual({ file: '0-0', place: 0 });
  expect(locateSite('38N79W')).toEqual({ file: '32-5', place: 6 });
  expect(locateSite('70S180E')).toEqual({ file: '140-18', place: 18 });
});

test('a page instead of a file is an error', () => {
  const page = new TextEncoder().encode('<!doctype html><html lang="en"></html>'.repeat(20));
  expect(() => parseColonyMaps(page, 3)).toThrow('unexpected file');
  expect(() => parseColonyMaps(new Uint8Array(), 0)).toThrow('unexpected file');
});

test('the app reads what the calculator writes', () => {
  const metals: Find = {
    kind: 'Metals',
    deep: true,
    x: 1500,
    y: 6000,
    amount: 40_000,
    grade: 5,
  };
  const unlock: Find = { kind: 'TechUnlock', deep: false, x: 3001.5, y: 0 };
  const rock = (x: number, y: number): Find => ({ kind: 'SurfaceMetals', deep: false, x, y });
  const coldAreas = [{ x: 4500, y: 4500, radius: 1024 }];
  const maps: ColonyMap[] = [
    { chance: 0.75, finds: [metals, unlock, rock(900, 900), rock(0, 0), rock(0, 150)], coldAreas },
    { chance: 0.25, finds: [unlock], coldAreas: [] },
  ];
  const other: ColonyMap[] = [{ chance: 1, finds: [unlock], coldAreas: [] }];
  const file = packFile(Array.from({ length: FILE_SITES }, (_, i) => (i === 3 ? maps : other)));
  expect(parseColonyMaps(file, 2)).toEqual(other);
  expect(parseColonyMaps(file, 3)).toEqual([
    {
      chance: 0.75,
      finds: [metals, unlock, { ...rock(0, 75), rocks: 2 }, { ...rock(900, 900), rocks: 1 }],
      coldAreas,
    },
    maps[1],
  ]);
});

test('the sectors are named like in the game', () => {
  const nameAt = (place: Position) => sectorName(sectorAt(place));
  // On the picture: 80 % of it is divided, and it is seen from the other side
  const onPictureAt = (x: number, y: number) => nameAt(onMap({ x, y }));
  expect(onPictureAt(0.101, 0.899)).toBe('A0');
  expect(onPictureAt(0.899, 0.899)).toBe('J0');
  expect(onPictureAt(0.101, 0.101)).toBe('A9');
  expect(onPictureAt(0.899, 0.101)).toBe('J9');
  expect(onPictureAt(0.1 + 0.08 * 2.5, 0.9 - 0.08 * 6.5)).toBe('C6');
  // What is further out counts for the nearest one
  expect(nameAt({ x: 0, y: 0 })).toBe('J0');
  expect(nameAt({ x: 6144, y: 6144 })).toBe('A9');
  // Each begins exactly at its edge
  for (let i = 1; i < SECTORS; i++) {
    const edge = SECTORS_START + i * SECTOR_METRES;
    expect([edge - 0.01, edge].map(sectorIndex)).toEqual([i - 1, i]);
  }
});

test('a find stays in its sector, even at the very edge of it', () => {
  // The first edge is at 1433.6 m, in the middle of a step
  const at = (x: number, y: number): Find => ({ kind: 'Event', deep: false, x, y });
  const finds = [at(1433.59, 5000), at(1433.6, 5000), at(5000, 1433.59), at(5000, 1433.6)];
  const maps = [{ chance: 1, finds, coldAreas: [] }];
  const file = packFile(Array.from({ length: FILE_SITES }, () => maps));
  const [read] = parseColonyMaps(file, 0);
  expect(read.finds.map(({ x, y }) => [x, y])).toEqual([
    [1432.5, 4999.5],
    [1434, 4999.5],
    [4999.5, 1432.5],
    [4999.5, 1434],
  ]);
  const names = ['J9', 'I9', 'A0', 'A1'];
  expect(finds.map((find) => sectorName(sectorAt(find)))).toEqual(names);
  expect(read.finds.map((find) => sectorName(sectorAt(find)))).toEqual(names);
});

/** Read out of the game with the mod Colony Map Export, in files like the app's */
const exported = readdirSync(new URL('./fixtures/exported_maps', import.meta.url)).flatMap(
  (name) => {
    const file = readFile(`./fixtures/exported_maps/${name}`);
    const [row, block] = name.split(/\D/).map(Number);
    return Array.from({ length: FILE_SITES }, (_, place) => ({
      site: coordinateTocoordinateString({
        lat: row - LAT_LIMIT,
        long: block * FILE_SITES + place - LONG_LIMIT,
      }),
      // Most sites in these files are empty
      maps: file[2 * place] || file[2 * place + 1] ? parseColonyMaps(file, place) : [],
    })).filter(({ maps }) => maps.length);
  },
);

test('has maps from the game for every base map', async () => {
  const data = await parseMarsData(readFile('../public/mars_data.bin'));
  const all = new Set(Object.values(data).map(({ MapTemplateID }) => MapTemplateID));
  expect(new Set(exported.map(({ site }) => data[site].MapTemplateID))).toEqual(all);
  expect(exported.flatMap(({ maps }) => maps)).toHaveLength(275);
});

test.each(exported)('$site has everything exactly where the game puts it', ({ site, maps }) => {
  // The export sees the map before the game takes away four breakthroughs
  const isBreakthrough = ({ kind }: Find) => kind === 'Breakthrough';
  const rest = ({ finds, ...map }: ColonyMap) => ({
    ...map,
    finds: finds.filter((find) => !isBreakthrough(find)),
  });
  // The exports are always rounded down, the app's maps not at the edge of a sector
  const down = (metres: number) =>
    sectorIndex(metres - POSITION_STEP) === sectorIndex(metres) ? metres : metres - POSITION_STEP;
  const roundDown = ({ finds, ...map }: ColonyMap): ColonyMap => ({
    ...map,
    finds: finds.map((find) => (find.rocks ? find : { ...find, x: down(find.x), y: down(find.y) })),
  });
  maps = maps.map(roundDown);
  const shipped = shippedMaps(site).map(roundDown);
  // Maps with the same chance come in any order
  const sorted = (list: ColonyMap[]) => list.map((map) => JSON.stringify(rest(map))).toSorted();
  expect(sorted(shipped)).toEqual(sorted(maps));
  for (const map of shipped) {
    const same = maps.find((other) => JSON.stringify(rest(other)) === JSON.stringify(rest(map)))!;
    const all = same.finds.filter(isBreakthrough);
    const left = map.finds.filter(isBreakthrough);
    expect(all).toHaveLength(13);
    expect(left).toHaveLength(9);
    for (const find of left) expect(all).toContainEqual(find);
  }
});

test.each<[coordinateString, number[]]>([
  ['38N79W', [1, 3, 4, 11]],
  ['9N75W', [3, 4, 11, 12]],
  ['2N35W', [3, 4, 6, 7]],
  ['31S126E', [0, 4, 10, 12]],
])('takes away the same breakthroughs as in a savegame of %s', (site, missing) => {
  const removed = removedBreakthroughs(siteSeed(coordinateStringTocoordinate(site)!), 13);
  expect(removed.toSorted((a, b) => a - b)).toEqual(missing);
});

test('there is a sensible map for every site', () => {
  const names = readdirSync(new URL('../public/colony_maps', import.meta.url));
  const rows = 2 * LAT_LIMIT + 1;
  const blocks = (2 * LONG_LIMIT + 1) / FILE_SITES;
  expect(names).toHaveLength(rows * blocks);
  // All of them would take too long
  for (const name of names.filter((_, i) => i % 40 === 0)) {
    const file = readFile(`../public/colony_maps/${name}`);
    for (let place = 0; place < FILE_SITES; place++) {
      const maps = parseColonyMaps(file, place);
      const chances = maps.reduce((sum, { chance }) => sum + chance, 0);
      expect(chances).toBeGreaterThan(0.9);
      expect(chances).toBeLessThan(1.05);
      for (const map of maps) {
        const { Breakthrough, FreeTech } = countFinds(map.finds);
        expect({ Breakthrough, FreeTech }).toEqual({ Breakthrough: 9, FreeTech: 7 });
      }
    }
  }
});

/** Only where the game is installed */
test.skipIf(!existsSync(GAME))(
  'the calculator still comes to the same maps',
  async () => {
    const site: coordinateString = '41N81W';
    const data = await loadGameData([site]);
    const maps = await calculateSite(site, data);
    const file = packFile(Array.from({ length: FILE_SITES }, () => maps));
    expect(parseColonyMaps(file, 0)).toEqual(shippedMaps(site));
  },
  60_000,
);
