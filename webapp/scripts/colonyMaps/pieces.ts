/**
 * Everything the game builds its maps from, with every metre of ground and all that stands on
 * it: mountains, craters, decorations, and the rocks of deposits.
 */
import { Buffer } from 'node:buffer';
import { TURN } from '../../src/helper/mapNumbers.ts';
import { Pack, Point, readTable, type Saved, type SavedTable } from './gameFiles.ts';
import { findBlockingRocks } from './rockShapes.ts';

/** Something on a piece; places are in centimetres from its middle */
interface OnPiece {
  x: number;
  y: number;
}

/** A rock that nobody can build on or below */
export interface Rock extends OnPiece {
  /** Index in the list of shapes */
  shape: number;
  /** Above the ground */
  z: number;
  angle: number;
  axis: readonly [x: number, y: number, z: number];
  /** In percent */
  scale: number;
  mirrored: boolean;
  /** Index in the formations of its piece, -1 if it stands alone */
  formation: number;
}

/** Attracts finds or keeps them away */
export interface Feature extends OnPiece {
  type: string;
  radius: number;
}

/** A place where the game may put a decoration */
export interface DecorMarker extends OnPiece {
  radius: number;
  styles: string[];
  kinds: string[];
  operations: string[];
  tags: string[];
}

/** A rock on the surface that can be collected */
export interface SurfaceRock extends OnPiece {
  resource: string;
}

export interface FullPiece {
  /** Index in the list of all pieces */
  id: number;
  /** Index in the app's list (public/terrain_pieces), or null for what the app leaves out */
  appId: number | null;
  style: string;
  kind: string;
  weight: number;
  /** In metres */
  minRadius: number;
  maxRadius: number;
  playArea: number;
  /** Added to all heights, in centimetres */
  offset: number;
  /** How it changes the ground: = + > ~, or ! for not at all */
  operation: string;
  groups: string[];
  tags: string[];
  /** Keeps other decorations away */
  obstructs: boolean;
  angle: number;
  /** The longer side in centimetres */
  size: number;
  /** In metres */
  width: number;
  height: number;
  /** Where its metres begin in the shared grids, null if it does not change the ground */
  start: number | null;
  /** Only marks its place, without changing the heights */
  isFlat: boolean;
  rocks: Rock[];
  /** Rocks that only disappear together: where all of them are, the small ones, too */
  formations: OnPiece[][];
  features: Feature[];
  decorMarkers: DecorMarker[];
  surfaceRocks: SurfaceRock[];
}

export interface Pieces {
  all: FullPiece[];
  /** Of the pieces of all maps, also of those that are left out here */
  smallestRadius: number;
  smallestPlayArea: number;
  /** Per metre: how much a piece covers the ground, 0 to 255, and its height in centimetres */
  masks: SharedArrayBuffer;
  heights: SharedArrayBuffer;
  /** Three corners after another, in centimetres */
  shapes: Int32Array[];
}

const STYLES = ['', 'Dark', 'Light', 'Red', 'Slate'];
const APP_KINDS = ['Mountain', 'Playable', 'Plain', 'PlainDecor', 'Fill', 'Base', 'Unfilled'];
const KINDS = [...APP_KINDS, 'Decor', 'Deposit'];

const isTable = (value: Saved | undefined): value is SavedTable =>
  value instanceof Object && 'fields' in value;

const textOf = (value: Saved | undefined) => (typeof value === 'string' ? value : '');

/** The members of a set, saved as name, true, name, true... */
const setOf = (value: Saved | undefined): string[] =>
  isTable(value)
    ? value.list.filter(
        (name, i): name is string => typeof name === 'string' && value.list[i + 1] === true,
      )
    : [];

interface SavedObject {
  type: string;
  place: Point;
  angle: number;
  axis: Point | null;
  scale: number;
  groundOffset: number;
  /** The number of its group, 0 if it has none */
  group: number;
  mirrored: boolean;
  properties: Map<Saved, Saved>;
}

function readObject(saved: Saved): SavedObject {
  const { list } = saved as SavedTable;
  // Fixed values, then names and values in turn. If there are not 12 fixed values, the list begins
  // with the place where they end.
  const [first] = list;
  const [start, end] = typeof first === 'number' ? [1, first] : [0, 12];
  const fixed = list.slice(start, end);
  const properties = new Map<Saved, Saved>();
  for (let i = end; i < list.length; i += 2) properties.set(list[i], list[i + 1]);
  const [type, place, angle, axis, scale, , , groundOffset, , group, , mirrored] = fixed;
  return {
    type: type as string,
    place: place as Point,
    angle: Number(angle || 0),
    axis: axis instanceof Point ? axis : null,
    scale: Number(scale || 100),
    groundOffset: Number(groundOffset || 0),
    group: Number(group || 0),
    mirrored: !!mirrored,
    properties,
  };
}

/** The game has a table with 128 steps for the first 45 degrees */
const STEEPNESS = Array.from({ length: 130 }, (_, i) =>
  Math.round((Math.atan(i / 128) / Math.PI) * 180 * 60),
);

/** Direction of a vector */
function angleOf(vector: Saved | undefined): number {
  if (!(vector instanceof Point)) return 0;
  const [x, y] = vector;
  const [short, long] = [Math.abs(x), Math.abs(y)].sort((a, b) => a - b);
  if (!long) return 0;
  const slope = Math.floor((4096 * short + (long >> 1)) / long);
  const low = STEEPNESS[slope >> 5];
  let angle = low + (((STEEPNESS[(slope >> 5) + 1] - low) * (slope & 31) + 15) >> 5);
  if (Math.abs(y) > Math.abs(x)) angle = TURN / 4 - angle;
  if (x < 0) angle = TURN / 2 - angle;
  return ((y < 0 ? -angle : angle) + TURN) % TURN;
}

export function loadPieces(): Pieces {
  const pack = new Pack('Prefabs.fpk');
  const { typeToShape, shapes } = findBlockingRocks();
  const names = [...pack.files.keys()]
    .filter((name) => name.endsWith('.bin'))
    .map((name) => name.slice(0, -4))
    // The order matters to the generator
    .sort((a, b) => Buffer.compare(Buffer.from(a), Buffer.from(b)));

  const all: FullPiece[] = [];
  const masks: Uint8Array[] = [];
  const heights: Uint16Array[] = [];
  let metres = 0;
  let appId = 0;
  let smallestRadius = Infinity;
  let smallestPlayArea = Infinity;
  for (const name of names) {
    const objects = readTable(pack.read(`${name}.bin`)).list.map(readObject);
    const marker = objects.find(({ type }) => type === 'PrefabMarker')!.properties;
    const number = (key: string, missing = 0) => Number(marker.get(key) ?? missing);
    const text = (key: string) => textOf(marker.get(key));
    const maxRadius = number('RadiusMax');
    const playArea = number('PlayArea');
    if (maxRadius) smallestRadius = Math.min(smallestRadius, maxRadius);
    if (playArea) smallestPlayArea = Math.min(smallestPlayArea, playArea);
    const style = text('PrefabType');
    const kind = text('PoiType');
    if (!STYLES.includes(style) || !KINDS.includes(kind)) continue;

    const mask = pack.readGrid(`${name}.m.grid`);
    const height = pack.readGrid(`${name}.h.grid`);
    const size = marker.get('CaptureSize');
    const piece: FullPiece = {
      id: all.length,
      appId: APP_KINDS.includes(kind) ? appId++ : null,
      style: style.toLowerCase() || 'any',
      kind,
      weight: number('PrefabWeight', 100),
      minRadius: number('RadiusMin'),
      maxRadius,
      playArea,
      offset: number('HeightOffset'),
      operation: text('HeightOp') || '=',
      groups: setOf(marker.get('GroupTags')),
      tags: setOf(marker.get('FilterTags')),
      obstructs: marker.get('DecorObstruct') === true,
      angle: angleOf(marker.get('PrefabOrient')),
      size: size instanceof Point ? Math.max(...size) : 0,
      width: mask?.width ?? 0,
      height: mask?.height ?? 0,
      start: mask && metres,
      isFlat: !height || text('HeightOp') === '!',
      rocks: [],
      formations: [],
      features: [],
      decorMarkers: [],
      surfaceRocks: [],
    };
    all.push(piece);
    if (mask) {
      masks.push(mask.values as Uint8Array);
      heights.push((height?.values as Uint16Array) ?? new Uint16Array(mask.values.length));
      metres += mask.values.length;
    }

    // The game only keeps the groups of pieces that say so
    const hasFormations = marker.get('SaveCollections') === true;
    const groups: number[] = [];
    for (const { type, place, properties, group, ...object } of objects) {
      const [x, y] = place;
      let formation = -1;
      if (hasFormations && group) {
        formation = groups.indexOf(group);
        if (formation < 0) {
          formation = groups.push(group) - 1;
          piece.formations.push([]);
        }
        piece.formations[formation].push({ x, y });
      }
      const shape = typeToShape.get(type);
      if (shape !== undefined) {
        const { angle, axis, scale, groundOffset: z, mirrored } = object;
        const [ax, ay, az] = axis ?? [0, 0, 0];
        // The axis is saved as its difference from straight up
        const upright = [ax, ay, az + 4096] as const;
        piece.rocks.push({ x, y, z, shape, angle, axis: upright, scale, mirrored, formation });
      } else if (type === 'PrefabFeatureMarker') {
        const radius = Number(properties.get('FeatureRadius') ?? 6400);
        piece.features.push({ x, y, radius, type: textOf(properties.get('FeatureType')) });
      } else if (type === 'PrefabDecorMarker') {
        piece.decorMarkers.push({
          x,
          y,
          radius: Number(properties.get('DecorRadius') ?? 0),
          styles: setOf(properties.get('DecorStyle')).map((name) => name.toLowerCase()),
          kinds: setOf(properties.get('DecorType')),
          operations: setOf(properties.get('DecorOp')),
          tags: setOf(properties.get('DecorTags')),
        });
      } else if (type === 'SurfaceDepositMarker') {
        piece.surfaceRocks.push({ x, y, resource: textOf(properties.get('resource')) });
      }
    }
  }

  const shared = {
    masks: new SharedArrayBuffer(metres),
    heights: new SharedArrayBuffer(2 * metres),
  };
  let at = 0;
  masks.forEach((mask, i) => {
    new Uint8Array(shared.masks).set(mask, at);
    new Uint16Array(shared.heights).set(heights[i], at);
    at += mask.length;
  });
  return { all, smallestRadius, smallestPlayArea, ...shared, shapes };
}
