import { useEffect, useEffectEvent, useLayoutEffect } from 'react';
import { useLocation, useNavigate, useSearchParams } from 'react-router';
import type { coordinateString } from '../types';
import { getPool, showDlcs, toggleDlc } from '../data/dlc';
import { showRules, toggleRule } from '../data/mapRules';
import type { Dlc } from '../helper/breakthroughPool';
import { NO_RULES, type MapRule } from '../helper/mapRules';
import {
  breakthroughUrl,
  isSitePage,
  mapUrl,
  readDlcs,
  readPath,
  readPicks,
  readRules,
  searchString,
  withRules,
} from '../helper/urls';

/** One query parameter as state; setting it replaces the history entry. Empty = removed. */
export function useSearchParam(key: string): [string | null, (value: string | null) => void] {
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const set = (value: string | null) => {
    const next = new URLSearchParams(window.location.search);
    if (value) next.set(key, value);
    else next.delete(key);
    void navigate({ search: searchString(next) }, { replace: true });
  };
  return [params.get(key), set];
}

/**
 * Keeps the selected coordinate and the address in sync on the pages that show one site
 * (both maps and breakthroughs):
 * - state → URL: debounced `replaceState`, so dragging across the 2D map does not
 *   flood the history (Safari throttles more than 100 updates per 30 s).
 * - URL → state: whenever the site in the address changes, whether by a link, back/forward
 *   or a typed URL. So any link to a site selects it; no extra click handler needed.
 */
export function useCoordinateUrlSync(
  coord: coordinateString | null,
  setCoord: (c: coordinateString | null) => void,
) {
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const { page, rawSite, site } = readPath(pathname);

  useEffect(() => {
    if (!isSitePage(page) || rawSite === coord) return;
    const id = window.setTimeout(() => {
      const picks = site === coord ? readPicks(readPath(pathname).rest) : [];
      // Picks only make sense for the site they were made on; map layer, view and rules stay
      const { search } = window.location;
      const to =
        page === 'breakthrough'
          ? breakthroughUrl(coord, getPool(), picks)
          : page === 'colony' && coord
            ? `/colony/${coord}${search}`
            : mapUrl(coord) + withRules(search, NO_RULES);
      void navigate(to, { replace: true });
    }, 300);
    return () => window.clearTimeout(id);
  }, [coord, page, rawSite, site, pathname, navigate]);

  // Only reacts to the URL changing; our own write above lands on the same value.
  const adoptUrlSite = useEffectEvent((fromUrl: coordinateString | null) => {
    if (fromUrl && fromUrl !== coord) setCoord(fromUrl);
  });
  useEffect(() => {
    adoptUrlSite(site);
  }, [site]);
}

/**
 * A breakthrough link shows the tree for the DLCs it was made with. The visitor's own
 * setting stays as it is and is back on every other page.
 */
export function useDlcUrlSync() {
  const { pathname, search } = useLocation();
  const { page, site } = readPath(pathname);
  const linked = page === 'breakthrough' && site ? readDlcs(search) : null;
  useLayoutEffect(() => showDlcs(linked), [linked]);
}

/** Changes the visitor's DLCs, and the address where it names them */
export function useToggleDlc() {
  const { pathname } = useLocation();
  const navigate = useNavigate();
  return (dlc: Dlc) => {
    const pool = toggleDlc(dlc);
    const { page, site, rest } = readPath(pathname);
    if (page === 'breakthrough' && site) {
      void navigate(breakthroughUrl(site, pool, readPicks(rest)), { replace: true });
    }
  };
}

/** The same for the game rules of a link to a colony map */
export function useRulesUrlSync() {
  const { pathname, search } = useLocation();
  const linked = readPath(pathname).page === 'colony' ? readRules(search) : null;
  useLayoutEffect(() => showRules(linked), [linked]);
}

/** Changes the visitor's game rules, and the address of the colony map */
export function useToggleRule() {
  const navigate = useNavigate();
  return (rule: MapRule) => {
    const rules = toggleRule(rule);
    void navigate({ search: withRules(window.location.search, rules) }, { replace: true });
  };
}
