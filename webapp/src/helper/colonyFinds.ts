import { FIND_KINDS, type Find, type FindKind } from '../data/colonyMaps';

export const DEPTH_FILTERS = ['all', 'shallow', 'deep'] as const;
export type DepthFilter = (typeof DEPTH_FILTERS)[number];

/** What lies on the surface counts as shallow */
export const isShownAt = (filter: DepthFilter, { deep }: Pick<Find, 'deep'>) =>
  filter === 'all' || deep === (filter === 'deep');

/** How many of each kind there are, with every single rock */
export function countFinds(finds: readonly Find[]): Record<FindKind, number> {
  const counts = Object.fromEntries(FIND_KINDS.map((kind) => [kind, 0])) as Record<
    FindKind,
    number
  >;
  for (const { kind, rocks = 1 } of finds) counts[kind] += rocks;
  return counts;
}
