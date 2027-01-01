import { FIND_KINDS, type Find, type FindKind } from '../data/colonyMaps';

export const DEPTH_FILTERS = ['all', 'shallow', 'deep'] as const;
export type DepthFilter = (typeof DEPTH_FILTERS)[number];

/** What lies on the surface counts as shallow */
export const isShownAt = (filter: DepthFilter, { deep }: Pick<Find, 'deep'>) =>
  filter === 'all' || deep === (filter === 'deep');

/** Rocks this close to each other form one group, in metres */
const ROCK_DISTANCE = 160;

const isRock = ({ kind }: Find) => kind === 'SurfaceMetals' || kind === 'SurfacePolymers';

/** One find for all rocks of a kind that lie together, in their middle, the largest group first */
export function groupRocks(finds: readonly Find[], distance = ROCK_DISTANCE): Find[] {
  const groups: Find[] = [];
  let left = finds.filter(isRock);
  while (left.length) {
    const group = [left.pop()!];
    // Grows while it is being read
    for (const { x, y, kind } of group) {
      const isNear = (rock: Find) =>
        rock.kind === kind && Math.hypot(rock.x - x, rock.y - y) <= distance;
      group.push(...left.filter(isNear));
      left = left.filter((rock) => !isNear(rock));
    }
    const middle = (axis: 'x' | 'y') =>
      group.reduce((sum, rock) => sum + rock[axis], 0) / group.length;
    groups.push({ ...group[0], x: middle('x'), y: middle('y'), rocks: group.length });
  }
  const order = ({ rocks = 1 }: Find) => rocks;
  return [
    ...finds.filter((find) => !isRock(find)),
    ...groups.sort((a, b) => order(b) - order(a) || a.x - b.x || a.y - b.y),
  ];
}

/** How many of each kind there are, with every single rock */
export function countFinds(finds: readonly Find[]): Record<FindKind, number> {
  const counts = Object.fromEntries(FIND_KINDS.map((kind) => [kind, 0])) as Record<
    FindKind,
    number
  >;
  for (const { kind, rocks = 1 } of finds) counts[kind] += rocks;
  return counts;
}
