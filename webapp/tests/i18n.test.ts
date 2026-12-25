import { readFileSync } from 'node:fs';
import { beforeAll, describe, expect, test } from 'vite-plus/test';
import { parseMarsData } from '../src/data/marsData';
import { getBreakthroughInfo } from '../src/data/breakthroughDescriptions';
import { ALL_DLCS_POOL } from '../src/helper/breakthroughPool';
import { TRANSLATE } from '../src/i18n';
import { de } from '../src/i18n/de';
import { deBreakthroughs } from '../src/i18n/deBreakthroughs';
import type { MapData } from '../src/types';

const { en: enT, de: deT } = TRANSLATE;
const placeholders = (text: string) => (text.match(/\{\w+\}/g) ?? []).sort();

describe('translations', () => {
  test('German texts fill in the same values as the English ones', () => {
    for (const [en, german] of Object.entries(de)) {
      expect(placeholders(german), en).toEqual(placeholders(en));
    }
  });

  test('values and numbers', () => {
    const values = { n: 1, total: 2 };
    expect(enT('{n} of {total}', values)).toBe('1 of 2');
    expect(deT('{n} of {total}', values)).toBe('1 von 2');
    expect(enT.number(50901)).toBe('50,901');
    expect(deT.number(50901)).toBe('50.901');
    expect(deT.number(80, 1)).toBe('80,0');
    expect([enT.ordinal(3), enT.ordinal(4), deT.ordinal(3)]).toEqual(['3rd', '4th', '3.']);
  });

  test('every breakthrough has a German name, description and the same number of notes', () => {
    const ids = ALL_DLCS_POOL.techs;
    expect(Object.keys(deBreakthroughs).sort()).toEqual([...ids].sort());
    for (const id of ids) {
      expect(deT.tech(id), id).toBe(deBreakthroughs[id].name);
      expect(getBreakthroughInfo(id, 'de')?.notes?.length, id).toBe(
        getBreakthroughInfo(id, 'en')?.notes?.length,
      );
    }
  });

  describe('site data', () => {
    let data: MapData;
    beforeAll(async () => {
      const bytes = readFileSync(new URL('../public/mars_data.bin', import.meta.url));
      data = await parseMarsData(new Uint8Array(bytes));
    });

    test('every terrain and every descriptive site name is translated', () => {
      const entries = Object.values(data);
      for (const terrain of new Set(entries.map((e) => e.Topography))) {
        expect(de).toHaveProperty([terrain]);
      }
      const names = new Set(entries.map((e) => e.SiteName));
      for (const name of names) {
        if (/ (Area|Cap|Crater|Site)$/.test(name)) expect(de).toHaveProperty([name]);
      }
      // Latin names stay as they are
      expect(deT.data('Olympus Mons')).toBe('Olympus Mons');
    });
  });
});
