import { gunzipIfNeeded } from './marsData.ts';

// Reader for public/terrain_pieces (written by Data-extraction/terrain_pieces.py; see there
// for the layout).

export const ROCK_STYLES = ['any', 'dark', 'light', 'red', 'slate'] as const;
export type RockStyle = (typeof ROCK_STYLES)[number];

const PIECE_KINDS = [
  'mountain',
  'playable',
  'plain',
  'plainDecor',
  'fill',
  'base',
  'unfilled',
] as const;
export type PieceKind = (typeof PIECE_KINDS)[number];

/** What the map generator knows about a mountain, a crater, a dune… */
export interface Piece {
  /** Its place in the list of all pieces */
  id: number;
  style: RockStyle;
  kind: PieceKind;
  weight: number;
  /** In metres */
  minRadius: number;
  maxRadius: number;
  /** In square metres */
  playArea: number;
  /** Number of rocks and stones on it */
  objects: number;
  /** Its highest point in centimetres */
  highest: number;
  /** Pieces with a group in common attract each other */
  groups: readonly string[];
  /** Size of its shape in metres */
  width: number;
  height: number;
  /** How it is turned from the start, in minutes of arc */
  angle: number;
}

export interface PieceList {
  /** Sorted by name, like in the game */
  pieces: readonly Piece[];
  /** Of any piece in the game, also of those that are not in the list */
  smallestPlayArea: number;
}

interface PieceFile {
  smallestPlayArea: number;
  step: number;
  bigStep: number;
  unit: number;
  groups: string[];
  pieces: number[][];
}

export function parsePieces({ smallestPlayArea, groups, pieces }: PieceFile): PieceList {
  return {
    smallestPlayArea,
    pieces: pieces.map((values, id) => {
      const [style, kind, weight, minRadius, maxRadius, playArea, objects, highest] = values;
      const [members, width, height, angle] = values.slice(8);
      return {
        id,
        style: ROCK_STYLES[style],
        kind: PIECE_KINDS[kind],
        weight,
        minRadius,
        maxRadius,
        playArea,
        objects,
        highest,
        groups: groups.filter((_, i) => (members >> i) & 1),
        width,
        height,
        angle,
      };
    }),
  };
}

/** The shape of a piece: a grid of points */
export interface PieceShape {
  /** Metres between two points */
  step: number;
  columns: number;
  rows: number;
  /** How much it raises the ground, in steps of UNIT_METRES */
  raise: Int16Array;
  /** Of playable pieces: how much they replace the ground below them, 0 to 63 */
  share?: Uint8Array;
}

const STEP = 4;
const BIG_STEP = 8;
export const UNIT_METRES = 0.2;
export const FULL_SHARE = 63;

/** Undoes the differences to the neighbours */
function restore<T extends Int16Array | Uint8Array>(
  read: (i: number) => number,
  columns: number,
  result: T,
): T {
  for (let i = 0; i < result.length; i++) {
    const zigzag = read(i);
    const difference = zigzag & 1 ? -(zigzag + 1) / 2 : zigzag / 2;
    const left = i % columns ? result[i - 1] : 0;
    const above = i >= columns ? result[i - columns] : 0;
    const corner = i % columns && i >= columns ? result[i - columns - 1] : 0;
    result[i] = left + above - corner + difference;
  }
  return result;
}

/** The shapes of all pieces of a rock style, by the id of the piece */
export function parseShapes(
  data: Uint8Array,
  style: RockStyle,
  { pieces }: PieceList,
): Map<number, PieceShape> {
  const own = pieces.filter((piece) => piece.style === style);
  const sizes = own.map(({ kind, width, height }) => {
    const step = kind === 'mountain' ? BIG_STEP : STEP;
    return { step, columns: Math.ceil(width / step), rows: Math.ceil(height / step) };
  });
  const points = sizes.reduce((sum, { columns, rows }) => sum + columns * rows, 0);
  const shapes = new Map<number, PieceShape>();
  let at = 0;
  let shareAt = 2 * points;
  own.forEach(({ id, kind }, i) => {
    const { step, columns, rows } = sizes[i];
    const start = at;
    const raise = restore(
      (n) => data[start + n] | (data[points + start + n] << 8),
      columns,
      new Int16Array(columns * rows),
    );
    at += raise.length;
    const shape: PieceShape = { step, columns, rows, raise };
    if (kind === 'playable') {
      const first = shareAt;
      shape.share = restore((n) => data[first + n], columns, new Uint8Array(columns * rows));
      shareAt += columns * rows;
    }
    shapes.set(id, shape);
  });
  if (shareAt !== data.length) throw new Error(`${style}.bin: unexpected file size`);
  return shapes;
}

async function download(file: string): Promise<Response> {
  const response = await fetch(`/terrain_pieces/${file}`);
  if (!response.ok) throw new Error(`${file}: HTTP ${response.status}`);
  return response;
}

const requests = new Map<string, Promise<unknown>>();

/** Every file only once, but a failed download may work the next time */
function once<T>(file: string, load: () => Promise<T>): Promise<T> {
  let request = requests.get(file) as Promise<T> | undefined;
  if (!request) {
    request = load();
    request.catch(() => requests.delete(file));
    requests.set(file, request);
  }
  return request;
}

export const loadPieces = (): Promise<PieceList> =>
  once('pieces.json', async () =>
    parsePieces((await (await download('pieces.json')).json()) as PieceFile),
  );

export const loadShapes = (style: RockStyle): Promise<Map<number, PieceShape>> =>
  once(`${style}.bin`, async () => {
    const [list, response] = await Promise.all([loadPieces(), download(`${style}.bin`)]);
    const bytes = await gunzipIfNeeded(new Uint8Array(await response.arrayBuffer()));
    return parseShapes(new Uint8Array(bytes), style, list);
  });
