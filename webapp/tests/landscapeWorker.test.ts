import { readFileSync } from 'node:fs';
import { expect, test, vi } from 'vite-plus/test';
import { locateSite, parseColonyMaps } from '../src/data/colonyMaps';
import { parseMarsData } from '../src/data/marsData';
import { HEIGHT_POINTS } from '../src/data/mapTemplates';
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
  const shipped = parseColonyMaps(new Uint8Array(read(`../public/colony_maps/${file}.bin`)), place);
  expect(shipped.map(({ chance }) => chance)).toEqual([0.5, 0.5]);

  const real = shipped.map(({ finds }) => {
    const places = new Set(finds.map(({ x, y }) => `${x},${y}`));
    return maps.findIndex((map) => map.finds.every(([x, y]) => places.has(`${x},${y}`)));
  });
  expect(new Set(real)).toEqual(new Set([0, 1]));

  for (const [version, index] of real.entries()) {
    const { result, error } = await ask({ id: version + 1, site, altitude, template, version });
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
