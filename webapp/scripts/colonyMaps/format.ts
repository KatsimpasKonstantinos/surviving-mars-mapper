/**
 * Writes the files in public/colony_maps for the reader in src/data/colonyMaps.ts. Each has
 * FILE_SITES sites next to each other: <row>-<block>.bin, rows from 70°N to the south, blocks from
 * 180°W to the east.
 *
 * A file begins with the lengths of its sites (two bytes each), then come the sites. A map consists
 * of groups, each with one byte for its kind (index in GROUPS), one byte for the number of items,
 * and the items:
 *     deposits      position, 3 bytes: amount * 8 + grade
 *     rocks         position, 1 byte: how many lie together
 *     cold areas    position, 2 bytes: radius in metres
 *     all others    position
 * Positions are 3 bytes: x * 4096 + y in steps of 1.5 m, rounded down, but never into another sector.
 * All numbers are little endian. Items are in the order in which the game placed them, rocks by the
 * size of their group.
 *
 * If a site has several maps, each begins with the byte NEXT_MAP and one byte for its chance in
 * percent, the likeliest first.
 */
import {
  COLD_AREAS,
  GROUPS,
  isDeposit,
  isRocks,
  NEXT_MAP,
  POSITION_STEP,
  type ColonyMap,
  type Find,
} from '../../src/data/colonyMaps.ts';
import { sectorIndex } from '../../src/helper/sectors.ts';

const MOST_ITEMS = 255;
/** Rocks this close to each other form one group, in metres */
const ROCK_DISTANCE = 160;

const roundDown = (metres: number) => Math.floor(metres / POSITION_STEP);

/** One find in 300 is so close to the edge of its sector that it would end up in the next one */
function roundInSector(metres: number): number {
  const steps = roundDown(metres);
  return sectorIndex(steps * POSITION_STEP) === sectorIndex(metres) ? steps : steps + 1;
}

const inSteps =
  (round: (metres: number) => number) =>
  <Item extends { x: number; y: number }>(item: Item): Item => ({
    ...item,
    x: round(item.x),
    y: round(item.y),
  });

/** Halves go to the even number, so 62.5 % and 37.5 % still add up to 100 % */
function round(value: number): number {
  const whole = Math.round(value);
  return whole - value === 0.5 && whole % 2 ? whole - 1 : whole;
}

const middleOf = (values: number[]) =>
  round(values.reduce((sum, value) => sum + value, 0) / values.length);

/** Middle and size of every group of rocks, largest first */
function groupRocks(rocks: readonly Find[]): Find[] {
  let left = [...rocks];
  const groups: Required<Pick<Find, 'x' | 'y' | 'rocks'>>[] = [];
  while (left.length) {
    const group = [left.pop()!];
    // Grows while it is being read
    for (const { x, y } of group) {
      const isNear = (rock: Find) =>
        Math.hypot(rock.x - x, rock.y - y) <= ROCK_DISTANCE / POSITION_STEP;
      group.push(...left.filter(isNear));
      left = left.filter((rock) => !isNear(rock));
    }
    groups.push({
      x: middleOf(group.map(({ x }) => x)),
      y: middleOf(group.map(({ y }) => y)),
      rocks: group.length,
    });
  }
  return groups
    .sort((a, b) => b.rocks - a.rocks || a.x - b.x || a.y - b.y)
    .map((group) => ({ ...rocks[0], ...group }));
}

function packMap({ finds, coldAreas }: ColonyMap): number[] {
  const bytes: number[] = [];
  const write = (value: number, size: number) => {
    for (let i = 0; i < size; i++) bytes.push((value >> (8 * i)) & 255);
  };
  const writeGroup = <Item extends { x: number; y: number }>(
    group: number,
    items: readonly Item[],
    writeRest: (item: Item) => void,
  ) => {
    if (!items.length) return;
    write(group, 1);
    write(Math.min(items.length, MOST_ITEMS), 1);
    for (const item of items.slice(0, MOST_ITEMS)) {
      write(item.x * 4096 + item.y, 3);
      writeRest(item);
    }
  };
  GROUPS.forEach(({ kind, deep }, group) => {
    const all = finds.filter((find) => find.kind === kind && find.deep === deep);
    // A group of rocks can be in several sectors
    const items = isRocks(group)
      ? groupRocks(all.map(inSteps(roundDown)))
      : all.map(inSteps(roundInSector));
    writeGroup(group, items, ({ amount, grade, rocks }) => {
      if (isDeposit(group)) write(amount! * 8 + grade!, 3);
      else if (isRocks(group)) write(Math.min(rocks!, 255), 1);
    });
  });
  writeGroup(COLD_AREAS, coldAreas.map(inSteps(roundDown)), ({ radius }) => write(radius, 2));
  return bytes;
}

const packSite = (maps: readonly ColonyMap[]): number[] =>
  maps.length === 1
    ? packMap(maps[0])
    : maps.flatMap((map) => [NEXT_MAP, Math.max(1, round(100 * map.chance)), ...packMap(map)]);

/** One file. The maps have single rocks, the file has groups of them. */
export function packFile(sites: readonly (readonly ColonyMap[])[]): Uint8Array<ArrayBuffer> {
  const packed = sites.map(packSite);
  if (packed.some(({ length }) => length > 0xffff)) throw new Error('A site has too many maps');
  const lengths = packed.flatMap(({ length }) => [length & 255, length >> 8]);
  return Uint8Array.from([...lengths, ...packed.flat()]);
}
