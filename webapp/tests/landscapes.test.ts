import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { beforeAll, describe, expect, test, vi } from 'vite-plus/test';
import { parseMarsData } from '../src/data/marsData';
import { onPicture, parseTemplate } from '../src/data/mapTemplates';
import { parsePieces, parseShapes, ROCK_STYLES } from '../src/data/terrainPieces';
import { coordinateStringTocoordinate } from '../src/helper';
import { buildGround, GROUND_POINTS } from '../src/helper/landscapeGround';
import { paintGround } from '../src/helper/landscapePicture';
import {
  findLandscapes,
  NORMAL_TERRAIN,
  Placement,
  type Landscape,
} from '../src/helper/piecePlacement';
import type { coordinateString, MapData } from '../src/types';

const read = (path: string) => readFileSync(new URL(path, import.meta.url));

/**
 * Read out of the game with a test version of the mod Colony Map Export. Each site has one or
 * two maps, the likeliest first: chance in 1/10000, number of pieces and their checksum.
 */
const real = JSON.parse(read('./fixtures/landscapes.json').toString()) as {
  sites: Record<coordinateString, [chance: number, pieces: number, checksum: number][]>;
  /** In the order of the pieces */
  rotation: Record<coordinateString, number[]>;
  /** Column and row of a cell of 8 m, and the metres at its corner */
  heights: Record<coordinateString, [x: number, y: number, metres: number][]>;
};

const list = parsePieces(JSON.parse(read('../public/terrain_pieces/pieces.json').toString()));
let data: MapData;
beforeAll(async () => {
  data = await parseMarsData(new Uint8Array(read('../public/mars_data.bin')));
});

const template = (site: coordinateString) => {
  const id = data[site].MapTemplateID;
  return parseTemplate(id, new Uint8Array(read(`../public/map_templates/${id}.bin`)));
};

const known = new Map<coordinateString, Landscape[]>();

async function search(site: coordinateString) {
  const coord = coordinateStringTocoordinate(site)!;
  const { grids } = await template(site);
  const altitude = data[site].Altitude;
  return findLandscapes({ coord, altitude, base: grids, list, terrain: NORMAL_TERRAIN });
}

async function landscapesOf(site: coordinateString): Promise<Landscape[]> {
  let landscapes = known.get(site);
  if (!landscapes) {
    landscapes = [...(await search(site))];
    known.set(site, landscapes);
  }
  return landscapes;
}

const checksum = ({ pieces }: Landscape) =>
  pieces
    .flatMap(({ piece, x, y, replaces }) => [piece, x, y, Number(replaces)])
    .reduce((sum, value) => (sum * 31 + value) % 1000003, 0);

/**
 * All 41 take a minute; add the others here after a change to the placement. 68S32E is on the only
 * base map with a cell that is not painted.
 */
const SITES: coordinateString[] = ['38N79W', '9N75W', '40N81W', '37N77W', '68S32E'];

test.each(SITES)(
  '%s gets the same pieces as in the game',
  async (site) => {
    const landscapes = await landscapesOf(site);
    const maps = landscapes.map((map) => [
      Math.floor(map.chance * 10000),
      map.pieces.length,
      checksum(map),
    ]);
    // Maps with the same chance come in any order
    const sorted = (rows: number[][]) => rows.toSorted((a, b) => b[0] - a[0] || a[2] - b[2]);
    expect(sorted(maps)).toEqual(sorted(real.sites[site]));
  },
  20_000,
);

test('knows the likeliest landscape before it has built all others', async () => {
  const landscapes = await search('20S80E'); // has 16
  const run = vi.spyOn(Placement.prototype, 'run');
  const first = landscapes.next().value!;
  const second = landscapes.next().value!;
  expect(run.mock.calls.length).toBeLessThan(6);
  run.mockRestore();
  expect(first.chance).toBeCloseTo(0.266, 3);
  expect(second.chance).toBeCloseTo(0.117, 3);
}, 30_000);

describe('the finished landscape of 38N79W', () => {
  const site: coordinateString = '38N79W';
  let landscape: Landscape;
  let ground: Float32Array;
  let levels: Uint8Array;
  beforeAll(async () => {
    [landscape] = await landscapesOf(site);
    const { heights, grids } = await template(site);
    const shapes = new Map(
      ROCK_STYLES.flatMap((style) => {
        const file = gunzipSync(read(`../public/terrain_pieces/${style}.bin`));
        return [...parseShapes(new Uint8Array(file), style, list)];
      }),
    );
    ground = buildGround(heights, landscape.pieces, list, shapes);
    levels = grids.levels;
  }, 20_000);

  test('has its pieces turned like in the game', () => {
    expect(landscape.pieces.map(({ angle }) => angle)).toEqual(real.rotation[site]);
  });

  test('is as high as in the game', () => {
    const errors = real.heights[site]
      .map(([x, y, metres]) => {
        // The corner of a cell lies in the middle between four points of the ground
        const place = onPicture({ x: x * 8, y: y * 8 });
        const [column, row] = [place.x * GROUND_POINTS, place.y * GROUND_POINTS];
        const around = [0, 1, GROUND_POINTS, GROUND_POINTS + 1].map(
          (step) => ground[row * GROUND_POINTS + column - step],
        );
        return Math.abs(around.reduce((sum, height) => sum + height) / 4 - metres);
      })
      .toSorted((a, b) => a - b);
    const share = (part: number) => errors[Math.floor(errors.length * part)];
    // The ground has a point every 4 m, so it is a little smoother than in the game
    expect(share(0.5)).toBeLessThan(0.3);
    expect(share(0.9)).toBeLessThan(1.4);
    expect(share(0.99)).toBeLessThan(3.2);
  });

  test('is painted in the colours of its levels', () => {
    const picture = paintGround(ground, levels);
    const colorAt = (column: number, row: number) => {
      const i = 4 * (row * GROUND_POINTS + column);
      return [...picture.subarray(i, i + 4)];
    };
    expect(picture).toHaveLength(4 * GROUND_POINTS ** 2);
    // Flat ground on the lower and on the upper level
    const [yellow, orange] = [colorAt(300, 740), colorAt(700, 700)];
    for (const [i, value] of [238, 211, 60, 255].entries())
      expect(Math.abs(yellow[i] - value)).toBeLessThan(12);
    for (const [i, value] of [240, 163, 66, 255].entries())
      expect(Math.abs(orange[i] - value)).toBeLessThan(12);
  });
});
