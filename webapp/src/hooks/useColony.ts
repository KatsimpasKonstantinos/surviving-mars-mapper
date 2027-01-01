import { useEffect, useMemo, useState } from 'react';
import type { Layer } from '../components/colony/finds';
import { colonyMapOf, landscapesOf, loadSiteMaps } from '../data/colonyMaps';
import { useChosenLayers, useDepth } from '../data/colonyView';
import { loadLandscape } from '../data/landscapes';
import { useRules } from '../data/mapRules';
import { loadTemplate } from '../data/mapTemplates';
import { countFinds, isShownAt } from '../helper/colonyFinds';
import type { coordinateString, MapDataEntry } from '../types';

/** What `load` finds for a key; undefined while it is loading or if there is no key */
function useLoaded<Key extends string | object, Value>(
  key: Key | null | undefined,
  load: (key: Key) => Promise<Value>,
): Value | 'failed' | undefined {
  const [result, setResult] = useState<{ key: Key; value: Value | 'failed' }>();
  useEffect(() => {
    if (!key) return;
    let current = true;
    void load(key)
      .catch((error: unknown) => {
        console.error(error);
        return 'failed' as const;
      })
      .then((value) => {
        if (current) setResult({ key, value });
      });
    return () => {
      current = false;
    };
  }, [key, load]);
  return result && result.key === key ? result.value : undefined;
}

/**
 * Everything about the colony map of a site with the chosen game rules, for the map itself and the
 * list next to it. Without a site, there is nothing to load.
 */
export function useColony(site: coordinateString | null, entry: MapDataEntry | null) {
  const depth = useDepth();
  const chosen = useChosenLayers();
  const rules = useRules();
  const isRough = rules.includes('RoughTerrain');
  /** The pointer is on it in the list: everything else on the map steps back */
  const [pointed, setPointed] = useState<Layer | null>(null);

  // Its code is loaded separately, with Three.js
  useEffect(() => {
    if (site) void import('../components/colony/ColonyTerrain');
  }, [site]);
  const base = useLoaded(site && entry?.MapTemplateID, loadTemplate);
  const loaded = useLoaded(site, loadSiteMaps);
  const maps = loaded && loaded !== 'failed' ? loaded : null;
  const versions = maps ? landscapesOf(maps, rules) : [];
  const [picked, setPicked] = useState<{
    site: string | null;
    isRough: boolean;
    version: number;
  } | null>(null);
  const version = picked?.site === site && picked.isRough === isRough ? picked.version : 0;
  const map = useMemo(
    () => site && entry && maps && colonyMapOf(site, entry, maps, rules, version),
    [site, entry, maps, rules, version],
  );

  const request = useMemo(
    () =>
      site &&
      entry && {
        site,
        altitude: entry.Altitude,
        template: entry.MapTemplateID,
        isRough,
        version,
      },
    [site, entry, isRough, version],
  );
  const landscape = useLoaded(request, loadLandscape);
  /** The base map, or as soon as possible with everything that the game adds to it */
  const template = useMemo(() => {
    if (!base || base === 'failed') return null;
    if (!landscape || landscape === 'failed') return base;
    return { ...base, heights: landscape.heights, picture: landscape.picture };
  }, [base, landscape]);

  /** What lies at the chosen depth, and how many of each kind */
  const shown = useMemo(() => {
    if (!map) return null;
    const finds = map.finds.filter((find) => isShownAt(depth, find));
    const coldAreas = depth === 'deep' ? [] : map.coldAreas;
    const counts: Record<Layer, number> = { ...countFinds(finds), ColdArea: coldAreas.length };
    return { finds, coldAreas, counts };
  }, [map, depth]);

  return {
    /** How likely each of the site's maps is, if there are several */
    versions: versions.length > 1 ? versions.map(({ chance }) => chance) : [],
    version,
    setVersion: (next: number) => setPicked({ site, isRough, version: next }),
    /** null while it loads */
    template,
    /** null while it loads */
    shown,
    /** Whether the map already shows the finished landscape, or only the base map */
    landscape: landscape === 'failed' ? landscape : landscape ? 'finished' : 'building',
    failed: base === 'failed' || loaded === 'failed',
    depth,
    chosen,
    pointed,
    point: setPointed,
  } as const;
}

export type Colony = ReturnType<typeof useColony>;
