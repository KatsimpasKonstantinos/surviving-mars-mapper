import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { beforeAll, describe, expect, test } from 'vite-plus/test';
import { GAME } from '../scripts/colonyMaps/gameFiles';
import { calculateSite, loadGameData } from '../scripts/colonyMaps/site';
import {
  colonyMapOf,
  everythingOn,
  landscapesOf,
  locateSite,
  type ColonyMap,
  type Find,
  type SiteMaps,
} from '../src/data/colonyMaps';
import { onMap, type Position } from '../src/data/mapTemplates';
import { parseMarsData } from '../src/data/marsData';
import { FILE_SITES, packSpots, parseSpots, type SiteSpots } from '../src/data/spotFiles';
import { coordinateStringTocoordinate, LAT_LIMIT, LONG_LIMIT } from '../src/helper';
import { countFinds, groupRocks } from '../src/helper/colonyFinds';
import { removedBreakthroughs, type Spots } from '../src/helper/findDetails';
import { siteSeed } from '../src/helper/mapGenerator';
import { MAP_RULES, NO_RULES, ruleSet, type MapRule } from '../src/helper/mapRules';
import { cellOf } from '../src/helper/mapCells';
import {
  SECTOR_METRES,
  sectorAt,
  sectorIndex,
  sectorName,
  SECTORS,
  SECTORS_START,
} from '../src/helper/sectors';
import type { coordinateString, MapData } from '../src/types';
import { exportedSites, likeExported } from './exportedMaps';

const readFile = (path: string) => new Uint8Array(readFileSync(new URL(path, import.meta.url)));
const readMaps = (name: string) => readFile(`../public/colony_maps/${name}`);
const deposits = JSON.parse(new TextDecoder().decode(readMaps('deposits.json')));

function shippedMaps(site: coordinateString): SiteMaps {
  const { file, place } = locateSite(site);
  return { spots: parseSpots(readMaps(`${file}.bin`), place), deposits };
}

let sites: MapData;
beforeAll(async () => {
  sites = await parseMarsData(readFile('../public/mars_data.bin'));
});

/* ---- Files ---- */

test('every site has its place in a file', () => {
  expect(locateSite('70N180W')).toEqual({ file: '0-0', place: 0 });
  expect(locateSite('38N79W')).toEqual({ file: '32-5', place: 6 });
  expect(locateSite('70S180E')).toEqual({ file: '140-18', place: 18 });
});

test('a page or another format instead of a file is an error', () => {
  const page = new TextEncoder().encode('<!doctype html><html lang="en"></html>'.repeat(20));
  expect(() => parseSpots(page, 3)).toThrow('unexpected file');
  expect(() => parseSpots(new Uint8Array(), 0)).toThrow('unexpected file');
  const file = readMaps('0-0.bin');
  expect(() => parseSpots(file, 3)).not.toThrow();
  file[0]++;
  expect(() => parseSpots(file, 3)).toThrow('unexpected file');
});

test('the app reads what the calculator writes', () => {
  const spotsWith = (first: number): Spots => ({
    coldAreas: [cellOf(300, 301)],
    deposits: [
      { cell: first, layer: 'surf', resource: 'Metals', room: 3 },
      // Close to the one before, in another cluster, and something else in between
      { cell: first - 12, layer: 'surf', resource: 'Metals', room: 3 },
      { cell: cellOf(639, 128), layer: 'subs', resource: 'Water', room: 3 },
      { cell: cellOf(200, 600), layer: 'surf', resource: 'Polymers', room: 3 },
      { cell: cellOf(128, 639), layer: 'terr', resource: 'Concrete', room: 3 },
    ],
    anomalies: {
      Breakthrough: [cellOf(400, 401), cellOf(500, 501)],
      TechUnlock: [cellOf(402, 403)],
      FreeTech: [],
      Event: [cellOf(404, 405)],
    },
    vistas: [cellOf(406, 407)],
    researchSites: [cellOf(408, 409), cellOf(410, 411)],
  });
  const usual = spotsWith(cellOf(320, 320));
  // Another number of breakthroughs, and what comes later moved a little, a bit more or far away
  const paradox = structuredClone(usual);
  paradox.deposits[1].cell += 2;
  paradox.deposits[3].cell -= 13;
  paradox.anomalies.Breakthrough = [cellOf(400, 401), cellOf(500, 501), cellOf(150, 151)];
  paradox.anomalies.TechUnlock = [cellOf(602, 203)];
  // At the edge of open ground, and right on it
  paradox.deposits[0].room = 2;
  const fewer = structuredClone(usual);
  fewer.deposits.pop();
  fewer.deposits[3].room = 0;
  fewer.anomalies.Event = [];
  const own = { usual, paradox };
  const site: SiteSpots = {
    normal: [
      { chance: 0.75, own, lowest: own, highest: { usual: fewer, paradox: usual } },
      { chance: 0.25, own: { usual: fewer, paradox: fewer }, lowest: own, highest: own },
    ],
    rough: [{ chance: 1, own: { usual, paradox: fewer }, lowest: own, highest: own }],
  };
  const other: SiteSpots = { normal: site.rough, rough: site.rough };
  const file = packSpots(Array.from({ length: FILE_SITES }, (_, i) => (i === 3 ? site : other)));
  expect(parseSpots(file, 2)).toEqual(other);
  expect(parseSpots(file, 3)).toEqual(site);
});

describe('a file', () => {
  const fileWith = (vistas: number[]) => {
    const anomalies = { Breakthrough: [], TechUnlock: [], FreeTech: [], Event: [] };
    const usual: Spots = { coldAreas: [], deposits: [], anomalies, vistas, researchSites: [] };
    const own = { usual, paradox: usual };
    const landscape = { chance: 1, own, lowest: own, highest: own };
    const site: SiteSpots = { normal: [landscape], rough: [landscape] };
    return { site, file: () => packSpots(Array.from({ length: FILE_SITES }, () => site)) };
  };

  test('can also have something in the outer part of the map', () => {
    const { site, file } = fileWith([cellOf(509, 126), cellOf(767, 0), cellOf(300, 300)]);
    expect(parseSpots(file(), 7)).toEqual(site);
  });

  test('is an error if something does not fit into it', () => {
    const { file } = fileWith(Array.from({ length: 8 }, () => cellOf(300, 300)));
    expect(file).toThrow('does not fit');
  });
});

/* ---- Finds ---- */

test('rocks that lie together are one find', () => {
  const rock = (x: number, y: number, kind: Find['kind'] = 'SurfaceMetals'): Find => ({
    kind,
    deep: false,
    x,
    y,
  });
  const unlock = rock(150, 0, 'TechUnlock');
  const rocks = [rock(900, 900), rock(0, 0), rock(0, 150), rock(0, 300)];
  expect(groupRocks([...rocks, unlock, rock(0, 100, 'SurfacePolymers')])).toEqual([
    unlock,
    { ...rock(0, 150), rocks: 3 },
    { ...rock(0, 100, 'SurfacePolymers'), rocks: 1 },
    { ...rock(900, 900), rocks: 1 },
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

/* ---- Compared with the game ---- */

test('has maps from the game for every base map, also with Rough Terrain', () => {
  const all = new Set(Object.values(sites).map(({ MapTemplateID }) => MapTemplateID));
  for (const terrain of [NO_RULES, ruleSet(['RoughTerrain'])]) {
    const exported = exportedSites.filter(({ rules }) => rules === terrain);
    expect(new Set(exported.map(({ site }) => sites[site].MapTemplateID))).toEqual(all);
  }
  expect(exportedSites.flatMap(({ maps }) => maps)).toHaveLength(472);
});

test.each(exportedSites)(
  '$site has everything exactly where the game puts it, with rules: $rules',
  ({ site, rules, maps }) => {
    const shipped = shippedMaps(site);
    // The export sees the map before the game takes away four breakthroughs
    const seen = ruleSet([...rules, 'ChaosTheory']);
    const own = landscapesOf(shipped, rules).map(({ chance }, version) => ({
      ...likeExported(everythingOn(site, sites[site], shipped, seen, version)),
      chance: Math.round(100 * chance),
    }));
    // Maps with the same chance come in any order
    const sorted = (list: object[]) =>
      list
        .map((map) => JSON.stringify(Object.entries(map).toSorted(([a], [b]) => (a < b ? -1 : 1))))
        .toSorted();
    expect(sorted(own)).toEqual(sorted(maps));
  },
);

test.each<[coordinateString, number[]]>([
  ['38N79W', [1, 3, 4, 11]],
  ['9N75W', [3, 4, 11, 12]],
  ['2N35W', [3, 4, 6, 7]],
  ['31S126E', [0, 4, 10, 12]],
])('takes away the same breakthroughs as in a savegame of %s', (site, missing) => {
  const removed = removedBreakthroughs(siteSeed(coordinateStringTocoordinate(site)!), 13);
  expect(removed.toSorted((a, b) => a - b)).toEqual(missing);
});

/* ---- Game rules ---- */

describe('the game rules of 70S42W, a site with many cold waves', () => {
  const site: coordinateString = '70S42W';
  const mapWith = (...rules: MapRule[]): ColonyMap =>
    colonyMapOf(site, sites[site], shippedMaps(site), ruleSet(rules));
  const places = ({ finds }: ColonyMap) =>
    finds.map(({ kind, deep, x, y }) => [kind, deep, x, y].join());
  const breakthroughs = (map: ColonyMap) => countFinds(map.finds).Breakthrough;

  test('change its map', () => {
    const usual = mapWith();
    expect(usual.coldAreas).toHaveLength(2);
    expect(breakthroughs(usual)).toBe(9);
    // It already has the highest level
    expect(mapWith('WinterIsComing')).toEqual(usual);
    expect(mapWith('NoDisasters').coldAreas).toHaveLength(0);
    const known = new Set(places(usual));
    for (const rule of ['RoughTerrain', 'NoDisasters'] as const) {
      const same = places(mapWith(rule)).filter((place) => known.has(place));
      expect(same.length, rule).toBeLessThan(10);
    }
  });

  test('can be combined', () => {
    const all = MAP_RULES.map(({ id }) => id).filter((id) => id !== 'WinterIsComing');
    const map = mapWith(...all);
    for (const rule of all) {
      const without = mapWith(...all.filter((other) => other !== rule));
      expect(map, rule).not.toEqual(without);
    }
  });

  test('Chaos Theory leaves all breakthroughs on the map, the sponsor Paradox adds some', () => {
    const all = mapWith('ChaosTheory');
    expect(breakthroughs(all)).toBe(13);
    expect(places(all)).toEqual(expect.arrayContaining(places(mapWith())));
    const more = breakthroughs(mapWith('Paradox', 'ChaosTheory'));
    expect(more).toBeGreaterThanOrEqual(15);
    expect(more).toBeLessThanOrEqual(17);
    expect(breakthroughs(mapWith('Paradox'))).toBe(more - 4);
  });
});

/** All of them would take too long */
test('there is a sensible map for every site', () => {
  const names = readdirSync(new URL('../public/colony_maps', import.meta.url)).filter((name) =>
    name.endsWith('.bin'),
  );
  const rows = 2 * LAT_LIMIT + 1;
  const blocks = (2 * LONG_LIMIT + 1) / FILE_SITES;
  expect(names).toHaveLength(rows * blocks);
  for (const name of names.filter((_, i) => i % 40 === 0)) {
    const file = readMaps(name);
    for (let place = 0; place < FILE_SITES; place++) {
      const spots = parseSpots(file, place);
      for (const landscapes of [spots.normal, spots.rough]) {
        const chances = landscapes.reduce((sum, { chance }) => sum + chance, 0);
        expect(chances).toBeGreaterThan(0.9);
        expect(chances).toBeLessThan(1.05);
        for (const { own, lowest, highest } of landscapes) {
          for (const { usual, paradox } of [own, lowest, highest]) {
            const { Breakthrough, FreeTech } = usual.anomalies;
            expect([Breakthrough.length, FreeTech.length]).toEqual([13, 7]);
            expect(paradox.anomalies.Breakthrough.length).toBeGreaterThanOrEqual(15);
          }
          expect(highest.usual.coldAreas.length).toBeGreaterThan(0);
        }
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
    expect(data.deposits).toEqual(deposits);
    const spots = await calculateSite(site, data);
    const file = packSpots(Array.from({ length: FILE_SITES }, () => spots));
    expect(parseSpots(file, 0)).toEqual(shippedMaps(site).spots);
  },
  60_000,
);
