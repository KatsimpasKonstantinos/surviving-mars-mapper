/**
 * Every address of the site is built and read here:
 *
 *   /12N45E?layer=dust-devils&view=2d            map of Mars
 *   /colony/12N45E?rules=no-disasters&view=2d    map of the colony there, on the same page
 *   /breakthrough/12N45E/hive-mind/cloning?dlc=all  breakthrough tree with its picks
 *   /compare/12N45E/22N33W                       comparison
 *   /finder, /faq
 */
import type { coordinateString } from '../types.ts';
import { normalizeCoordinateInput } from '../helper.ts';
import { ALL_DLCS_POOL, DLCS, poolFor, type BreakthroughPool } from './breakthroughPool.ts';
import { formatBreakthroughName } from './BreakthroughTiers.ts';
import { MAP_RULES, ruleSet, type MapRule } from './mapRules.ts';

/** Map heatmap layer, e.g. `?layer=metals` */
export const LAYER_PARAM = 'layer';
/** View of either map, `?view=2d` (3D otherwise) */
export const VIEW_PARAM = 'view';
/** DLCs a breakthrough tree was made for: `?dlc=all`, `?dlc=machine-utopia`; none = left out */
export const DLC_PARAM = 'dlc';
/** Game rules of a colony map: `?rules=rough-terrain,no-disasters`; none = left out */
export const RULES_PARAM = 'rules';

const ALL_DLCS = 'all';

/** "Feeding the Future" -> "feeding-the-future", "DustDevils" -> "dust-devils" */
export const slugify = (name: string) =>
  formatBreakthroughName(name)
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-');

const TECH_BY_SLUG = new Map(ALL_DLCS_POOL.techs.map((id) => [slugify(id), id]));

/* ---- Building ---- */

/** Commas are fine in a query; URLSearchParams would turn them into %2C */
export function searchString(params: URLSearchParams): string {
  const s = params.toString().replaceAll('%2C', ',');
  return s ? `?${s}` : '';
}

export function mapUrl(site: coordinateString | null, layer?: string): string {
  const params = new URLSearchParams(layer ? { [LAYER_PARAM]: slugify(layer) } : undefined);
  return `/${site ?? ''}${searchString(params)}`;
}

/** The DLCs are part of the link: they decide what the tree looks like */
export function breakthroughUrl(
  site: coordinateString | null,
  pool: BreakthroughPool,
  picks: readonly string[] = [],
): string {
  if (!site) return '/breakthrough';
  const params = new URLSearchParams();
  if (pool === ALL_DLCS_POOL) params.set(DLC_PARAM, ALL_DLCS);
  else if (pool.dlcs.length) {
    const active = DLCS.filter((d) => pool.dlcs.includes(d.id));
    params.set(DLC_PARAM, active.map((d) => slugify(d.name)).join(','));
  }
  return ['/breakthrough', site, ...picks.map(slugify)].join('/') + searchString(params);
}

/** Puts the game rules of a colony map into a query, or takes them out */
export function withRules(search: string, rules: readonly MapRule[]): string {
  const params = new URLSearchParams(search);
  const active = MAP_RULES.filter(({ id }) => rules.includes(id));
  if (active.length) params.set(RULES_PARAM, active.map(({ name }) => slugify(name)).join(','));
  else params.delete(RULES_PARAM);
  return searchString(params);
}

/**
 * The game rules are part of the link: they decide what the map looks like. `search` is the query
 * of the planet's map, to keep its view.
 */
export const colonyUrl = (site: coordinateString, rules: readonly MapRule[], search = '') =>
  `/colony/${site}${withRules(search, rules)}`;

export const compareUrl = (sites: readonly coordinateString[]) => ['/compare', ...sites].join('/');

/* ---- Reading ---- */

export type Page = 'map' | 'colony' | 'finder' | 'compare' | 'breakthrough' | 'faq';

/** The pages that show one site */
export const isSitePage = (page: Page | null) =>
  page === 'map' || page === 'colony' || page === 'breakthrough';

export interface PageLocation {
  /** null: there is no such page */
  page: Page | null;
  /** The site in the address, as written there and as a valid coordinate */
  rawSite: string | null;
  site: coordinateString | null;
  /** What follows the page (and, for breakthroughs, the site) */
  rest: string[];
}

function decode(segment: string) {
  try {
    return decodeURIComponent(segment);
  } catch {
    return segment;
  }
}

export function readPath(pathname: string): PageLocation {
  const [first, ...rest] = pathname.split('/').filter(Boolean).map(decode);
  const none = { rawSite: null, site: null };
  switch (first) {
    case undefined:
      return { page: 'map', ...none, rest };
    case 'breakthrough': {
      const [rawSite = null, ...picks] = rest;
      return { page: first, rawSite, site: normalizeCoordinateInput(rawSite), rest: picks };
    }
    case 'colony': {
      const [rawSite = null] = rest;
      const site = normalizeCoordinateInput(rawSite);
      // Without a site there is only the planet
      const page = site ? first : 'map';
      return { page: rest.length > 1 ? null : page, rawSite, site, rest: [] };
    }
    case 'compare':
      return { page: first, ...none, rest };
    case 'finder':
    case 'faq':
      return { page: rest.length ? null : first, ...none, rest };
    default: {
      const site = rest.length ? null : normalizeCoordinateInput(first);
      return { page: site ? 'map' : null, rawSite: site && first, site, rest };
    }
  }
}

/** Breakthrough ids from the address; stops at the first unknown one */
export function readPicks(segments: readonly string[]): string[] {
  const picks = segments.map((s) => TECH_BY_SLUG.get(slugify(s)));
  const unknown = picks.indexOf(undefined);
  return (unknown < 0 ? picks : picks.slice(0, unknown)) as string[];
}

/** The DLCs of a breakthrough link. No parameter means none; unknown DLCs are ignored. */
export function readDlcs(search: string): BreakthroughPool {
  const names = new URLSearchParams(search).get(DLC_PARAM)?.split(',') ?? [];
  if (names.includes(ALL_DLCS)) return ALL_DLCS_POOL;
  return poolFor(DLCS.filter((d) => names.includes(slugify(d.name))).map((d) => d.id));
}

/** The game rules of a link to a colony map. No parameter means none; unknown ones are ignored. */
export function readRules(search: string): readonly MapRule[] {
  const names = new URLSearchParams(search).get(RULES_PARAM)?.split(',') ?? [];
  return ruleSet(MAP_RULES.filter(({ name }) => names.includes(slugify(name))).map(({ id }) => id));
}

/** Finds the key a slug in the address stands for */
export const keyFromSlug = (slug: string | null, keys: readonly string[]) =>
  (slug && keys.find((k) => slugify(k) === slugify(slug))) || null;

/* ---- Links from before ---- */

/**
 * Translates the addresses used until 2026 (`/?c=12N45E`, `/breakthrough?c=…&bt=A,B`,
 * `/compare?sites=…`), so that shared links and bookmarks keep working.
 * They did not say for which DLCs they were made: `pool` fills that in.
 */
export function upgradeUrl(pathname: string, search: string, pool: BreakthroughPool) {
  const params = new URLSearchParams(search);
  const legacy = ['c', 'bt', 'sites', 'prefs'];
  if (!legacy.some((key) => params.has(key))) return null;

  const site = normalizeCoordinateInput(params.get('c'));
  const list = (key: string) => params.get(key)?.split(',').filter(Boolean) ?? [];
  const { page } = readPath(pathname);
  if (page === 'breakthrough') return breakthroughUrl(site, pool, readPicks(list('bt')));
  if (page === 'compare') {
    const sites = list('sites').map((s) => normalizeCoordinateInput(s));
    return compareUrl(sites.filter((s) => s !== null));
  }
  for (const key of legacy) params.delete(key);
  const layer = params.get(LAYER_PARAM);
  if (layer) params.set(LAYER_PARAM, slugify(layer));
  return (page === 'map' ? mapUrl(site) : pathname) + searchString(params);
}
