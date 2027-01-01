import { readFileSync } from 'node:fs';
import { expect, test, vi } from 'vite-plus/test';
import { everythingOn, landscapesOf, locateSite } from '../src/data/colonyMaps';
import { parseMarsData } from '../src/data/marsData';
import { HEIGHT_POINTS } from '../src/data/mapTemplates';
import { parseSpots } from '../src/data/spotFiles';
import { NO_RULES } from '../src/helper/mapRules';
import type { coordinateString } from '../src/types';
import type {
  BuiltLandscape,
  LandscapeRequest,
  LandscapeResponse,
} from '../src/workers/landscape.worker';

const read = (path: string) => readFileSync(new URL(path, import.meta.url));

/** Deposits and heights of two maps with the same chance, read out of the game */
const { site, maps } = JSON.parse(read('./fixtures/landscapes.json').toString()).sameChance as {
  site: coordinateString;
  maps: {
    finds: [x: number, y: number][];
    heights: [column: number, row: number, metres: number][];
  }[];
};

/** Starts the worker with stand-ins for what it needs from the browser */
async function startWorker() {
  let answer: (response: LandscapeResponse) => void;
  const scope: {
    postMessage: (response: LandscapeResponse) => void;
    onmessage?: (event: { data: LandscapeRequest }) => void;
  } = { postMessage: (response) => answer(response) };
  vi.stubGlobal('self', scope);
  vi.stubGlobal('fetch', async (path: string) => new Response(read(`../public${path}`)));
  vi.stubGlobal('ImageData', Object);
  vi.stubGlobal('createImageBitmap', async () => null);
  await import('../src/workers/landscape.worker');
  return (data: LandscapeRequest) =>
    new Promise<LandscapeResponse>((resolve) => {
      answer = resolve;
      scope.onmessage!({ data });
    });
}

test('each of two maps with the same chance gets the landscape that belongs to its finds', async () => {
  const ask = await startWorker();
  const sites = await parseMarsData(new Uint8Array(read('../public/mars_data.bin')));
  const { Altitude: altitude, MapTemplateID: template } = sites[site];
  const { file, place } = locateSite(site);
  const readMaps = (name: string) => read(`../public/colony_maps/${name}`);
  const shipped = {
    spots: parseSpots(new Uint8Array(readMaps(`${file}.bin`)), place),
    deposits: JSON.parse(readMaps('deposits.json').toString()),
  };
  const landscapes = landscapesOf(shipped, NO_RULES);
  expect(landscapes.map(({ chance }) => chance)).toEqual([0.5, 0.5]);

  const real = landscapes.map((_, version) => {
    const { finds } = everythingOn(site, sites[site], shipped, NO_RULES, version);
    // Those from the game are in steps of 1.5 m
    const down = (metres: number) => Math.floor(metres / 1.5) * 1.5;
    const places = new Set(finds.map(({ x, y }) => `${down(x)},${down(y)}`));
    return maps.findIndex((map) => map.finds.every(([x, y]) => places.has(`${x},${y}`)));
  });
  expect(new Set(real)).toEqual(new Set([0, 1]));

  for (const [version, index] of real.entries()) {
    const request = { id: version + 1, site, altitude, template, isRough: false, version };
    const { result, error } = await ask(request);
    expect(error).toBeUndefined();
    const built = result as BuiltLandscape;
    const { heights } = maps[index];
    const right = heights.filter(
      ([column, row, metres]) => Math.abs(built.heights[row * HEIGHT_POINTS + column] - metres) < 3,
    );
    // With the landscape of the other map, only 40 % are right
    expect(right.length / heights.length).toBeGreaterThan(0.85);
  }
}, 20_000);
