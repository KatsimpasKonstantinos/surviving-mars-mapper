import { describe, expect, test } from 'vite-plus/test';
import { ALL_DLCS_POOL, DLCS, poolFor, POOLS } from '../src/helper/breakthroughPool';
import { MAP_RULES, NO_RULES, ruleSet } from '../src/helper/mapRules';
import {
  breakthroughUrl,
  colonyUrl,
  compareUrl,
  keyFromSlug,
  mapUrl,
  readDlcs,
  readPath,
  readPicks,
  readRules,
  slugify,
  upgradeUrl,
  withRules,
} from '../src/helper/urls';
import { LAYERS } from '../src/data/layers';

const NONE = poolFor([]);
const parse = (url: string) => new URL(url, 'https://example.test');

describe('addresses', () => {
  test('look like this', () => {
    expect(mapUrl(null)).toBe('/');
    expect(mapUrl('12N45E')).toBe('/12N45E');
    expect(mapUrl('12N45E', 'DustDevils')).toBe('/12N45E?layer=dust-devils');
    expect(compareUrl(['12N45E', '22N33W'])).toBe('/compare/12N45E/22N33W');
    expect(colonyUrl('12N45E', NO_RULES)).toBe('/colony/12N45E');
    expect(colonyUrl('12N45E', ruleSet(['Paradox', 'RoughTerrain']), '?view=2d')).toBe(
      '/colony/12N45E?view=2d&rules=rough-terrain,paradox-interactive',
    );
    expect(breakthroughUrl(null, NONE)).toBe('/breakthrough');
    expect(breakthroughUrl('12N45E', ALL_DLCS_POOL)).toBe('/breakthrough/12N45E?dlc=all');
    expect(breakthroughUrl('12N45E', poolFor(['alan']), ['HiveMind', 'ExtractorAI'])).toBe(
      '/breakthrough/12N45E/hive-mind/extractor-ai?dlc=machine-utopia',
    );
  });

  test('no DLCs leave the parameter out', () => {
    expect(breakthroughUrl('12N45E', NONE, ['HiveMind'])).toBe('/breakthrough/12N45E/hive-mind');
    expect(readDlcs('')).toBe(NONE);
  });

  test('every DLC combination and breakthrough survives the round trip', () => {
    for (const pool of POOLS) {
      const { pathname, search } = parse(breakthroughUrl('12N45E', pool, pool.techs));
      expect(readDlcs(search)).toBe(pool);
      const { page, site, rest } = readPath(pathname);
      expect([page, site]).toEqual(['breakthrough', '12N45E']);
      expect(readPicks(rest)).toEqual(pool.techs);
    }
  });

  test('all DLCs can also be listed by name', () => {
    expect(readDlcs(`?dlc=${DLCS.map((d) => slugify(d.name)).join(',')},unknown`)).toBe(
      ALL_DLCS_POOL,
    );
  });

  test('every map layer has its own slug', () => {
    const keys = Object.keys(LAYERS);
    for (const key of keys) {
      expect(keyFromSlug(slugify(key), keys)).toBe(key);
      // Written like this in links from before
      expect(keyFromSlug(key, keys)).toBe(key);
    }
    expect(keyFromSlug('nonsense', keys)).toBeNull();
  });

  test('the game rules of a colony map', () => {
    for (const { id } of MAP_RULES) {
      const { search } = parse(colonyUrl('12N45E', [id]));
      expect(readRules(search)).toEqual([id]);
    }
    expect(readRules('')).toBe(NO_RULES);
    expect(readRules('?rules=unknown,chaos-theory')).toEqual(['ChaosTheory']);
    // The planet's map has none, but keeps the view
    expect(withRules('?view=2d&rules=chaos-theory', NO_RULES)).toBe('?view=2d');
  });

  test('pages', () => {
    expect(readPath('/')).toMatchObject({ page: 'map', site: null });
    expect(readPath('/12n45e')).toMatchObject({ page: 'map', rawSite: '12n45e', site: '12N45E' });
    expect(readPath('/colony/12n45e')).toMatchObject({ page: 'colony', site: '12N45E' });
    expect(readPath('/colony')).toMatchObject({ page: 'map', site: null });
    expect(readPath('/colony/nonsense')).toMatchObject({ page: 'map', site: null });
    expect(readPath('/finder').page).toBe('finder');
    for (const path of [
      '/nonsense',
      '/12N45E/more',
      '/colony/12N45E/more',
      '/99N45E',
      '/faq/more',
      '/%E0%A4%A',
    ]) {
      expect(readPath(path).page, path).toBeNull();
    }
  });

  test('picks stop at the first unknown breakthrough', () => {
    expect(readPicks(['hive-mind', 'nonsense', 'cloning'])).toEqual(['HiveMind']);
  });
});

describe('links from before', () => {
  test.each([
    ['/?c=12N45E', '/12N45E'],
    ['/?c=12N45E&layer=Metals&view=2d', '/12N45E?layer=metals&view=2d'],
    ['/breakthrough?c=12N45E', '/breakthrough/12N45E?dlc=all'],
    [
      '/breakthrough?c=12N45E&bt=HiveMind%2CCloning',
      '/breakthrough/12N45E/hive-mind/cloning?dlc=all',
    ],
    ['/compare?c=1N1E&sites=12N45E,22N33W', '/compare/12N45E/22N33W'],
    ['/finder?c=12N45E&prefs=1', '/finder'],
  ])('%s', (from, to) => {
    const { pathname, search } = parse(from);
    expect(upgradeUrl(pathname, search, ALL_DLCS_POOL)).toBe(to);
  });

  test('current addresses are left alone', () => {
    for (const url of ['/', '/12N45E?view=2d', '/breakthrough/12N45E?dlc=all', '/finder']) {
      const { pathname, search } = parse(url);
      expect(upgradeUrl(pathname, search, ALL_DLCS_POOL)).toBeNull();
    }
  });
});
