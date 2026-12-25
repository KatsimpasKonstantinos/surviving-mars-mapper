/**
 * Compares the prediction with exports from the real game, one per DLC combination.
 * See Data-extraction/README.md for how to create them.
 */
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { beforeAll, describe, expect, test } from 'vite-plus/test';
import { parseMarsData } from '../src/data/marsData';
import { poolFor } from '../src/helper/breakthroughPool';
import { computeBreakthroughTiers } from '../src/helper/BreakthroughTiers';
import { shuffleSite } from '../src/helper/fastBreakthroughs';
import type { MapData } from '../src/types';

interface GameExport {
  dlcs: string[];
  techs: { id: string; offered: boolean; maps: string[] }[];
  sites: {
    coords: string;
    hash: string;
    Metals: number;
    Concrete: number;
    Water: number;
    order: string[];
    choices: { offered: string[]; picked: string }[];
  }[];
}

const folder = new URL('./fixtures/breakthroughs/', import.meta.url);
const files = existsSync(folder) ? readdirSync(folder).filter((f) => f.endsWith('.json')) : [];

describe.skipIf(files.length === 0)('prediction matches the game', () => {
  let data: MapData;
  beforeAll(async () => {
    const bytes = readFileSync(new URL('../public/mars_data.bin', import.meta.url));
    data = await parseMarsData(new Uint8Array(bytes));
  });

  describe.each(files)('%s', (file) => {
    const game: GameExport = JSON.parse(readFileSync(new URL(file, folder), 'utf8'));
    const pool = poolFor(game.dlcs);

    test('same breakthroughs in the same order', () => {
      expect(pool.techs).toEqual(game.techs.map((t) => t.id));
      const onSurface = game.techs.filter(
        (t) => t.offered && (t.maps.includes('*') || t.maps.includes('Surface')),
      );
      expect([...pool.offered]).toEqual(onSurface.map((t) => t.id));
    });

    test('same site data', () => {
      for (const { coords, hash, Metals, Concrete, Water } of game.sites) {
        const site = data[coords];
        expect(
          [site.xxhashShuffleBreakThroughTech, site.Metals, site.Concrete, site.Water],
          coords,
        ).toEqual([hash, Metals, Concrete, Water]);
      }
    });

    test('same shuffle', () => {
      for (const { coords, hash, order } of game.sites) {
        const shuffle = shuffleSite(BigInt(hash), pool.techs.length);
        expect(
          Array.from(shuffle.order, (i) => pool.techs[i]),
          coords,
        ).toEqual(order);
      }
    });

    test('same choices', () => {
      for (const { coords, hash, choices } of game.sites) {
        const path = choices.slice(0, -1).map((c) => c.picked);
        expect(computeBreakthroughTiers(BigInt(hash), pool, path), coords).toEqual(
          choices.map((c) => c.offered),
        );
      }
    });
  });
});
