/** Small rocks, dunes and craters that the game adds to the pieces of a landscape (PlaceDecors) */
import {
  CELL,
  CELLS,
  columnOf,
  forCircle,
  MAP,
  rowOfCell,
  SIZE,
  type Place,
} from '../../src/helper/mapCells.ts';
import { siteSeed, stepStream } from '../../src/helper/mapGenerator.ts';
import { floatCosine, floatSine, round, turn, TURN } from '../../src/helper/mapNumbers.ts';
import {
  addPull,
  divide,
  fillCircle,
  mulDiv,
  noPull,
  pickWeight,
  repeatedWeight,
  type Placement,
  type Step,
} from '../../src/helper/piecePlacement.ts';
import type { coordinate } from '../../src/types.ts';
import type { DecorMarker, FullPiece, Pieces } from './pieces.ts';

export interface PlacedPiece extends Place {
  piece: FullPiece;
  step: Step | 'decoration';
  /** In minutes, and not brought down to one turn: that changes how the game rounds */
  angle: number;
}

/** Of all places for decorations, in percent */
const SHARE = 25;
/** High up, the game places fewer */
const HIGH_SHARE = 10;
const isHigh = (altitude: number) => mulDiv(altitude + 8200, 255, 29429) > 150;
const PASSES = 2;

export function decorate(
  coord: coordinate,
  altitude: number,
  placement: Placement,
  pieces: Pieces,
): PlacedPiece[] {
  const seed = siteSeed(coord);
  const orientation = stepStream(seed, 'InitPlayZone').range(0, TURN - 1);
  const byAppId = new Map(pieces.all.map((piece) => [piece.appId, piece]));
  const turns = stepStream(seed, 'PlacePrefabs');
  const placed = placement.placed.map(({ piece: { id }, x, y, step }): PlacedPiece => {
    const piece = byAppId.get(id)!;
    const angle = turns.range(0, TURN - 1) + orientation - piece.angle;
    return { piece, step, x: x * CELL, y: y * CELL, angle };
  });
  const counts = new Map<FullPiece, number>();
  for (const [{ id }, count] of placement.counts) counts.set(byAppId.get(id)!, count);

  const random = stepStream(seed, 'PlaceDecors');
  const pulls = new Map(placement.pulls);
  /** No decorations at all, and no others */
  const blocked = new Uint8Array(CELLS);
  const decorated = new Uint8Array(CELLS);
  for (const { piece, step, x, y } of placed) {
    if (step === 'border' || step === 'slope')
      fillCircle(blocked, 1, x / CELL, y / CELL, divide(piece.maxRadius, 8));
  }

  type Spot = Place & { marker: DecorMarker };
  const spotsOn = ({ piece, x, y, angle }: PlacedPiece): Spot[] =>
    piece.decorMarkers.flatMap((marker) => {
      const [dx, dy] = turn(marker.x, marker.y, angle);
      const spot = { x: x + dx, y: y + dy, marker };
      return spot.x >= 0 && spot.y >= 0 && spot.x < MAP && spot.y < MAP ? [spot] : [];
    });
  const isTaken = (grid: Uint8Array, { x, y, marker }: Spot) => {
    let taken = false;
    const look = (first: number, last: number) => {
      for (let cell = first; cell <= last && !taken; cell++) taken = grid[cell] !== 0;
    };
    forCircle({ x, y }, marker.radius, look, { withEdge: false });
    return taken;
  };
  const fitsTo = ({ radius, styles, kinds, operations, tags }: DecorMarker) => {
    const metres = divide(radius, 100);
    return (piece: FullPiece) =>
      (piece.style === 'any' || styles.includes(piece.style)) &&
      kinds.includes(piece.kind) &&
      operations.includes(piece.operation) &&
      (metres === 0 || (piece.maxRadius > 0 && piece.maxRadius <= metres)) &&
      (tags.length ? piece.tags.some((tag) => tags.includes(tag)) : !piece.tags.length);
  };

  // Similar decorations attract each other too. But the game looks at the place of the one before.
  let lastCell = 0;
  const { pull, repeatPenalty } = placement.terrain;
  const weigh = (piece: FullPiece) => {
    const weight = placement.weightByArea(
      repeatedWeight(piece.weight, counts.get(piece) ?? 0, repeatPenalty),
      piece.playArea,
      pieces.smallestPlayArea,
    );
    const base = mulDiv(weight, piece.maxRadius, pieces.smallestRadius);
    const attraction = piece.groups.reduce(
      (sum, group) => sum + (pulls.has(group) ? pulls.get(group)![lastCell] - 1 : 0),
      0,
    );
    return base + mulDiv(base, attraction, 100);
  };

  const share = isHigh(altitude) ? HIGH_SHARE : SHARE;
  let waiting = placed.flatMap(spotsOn);
  for (let pass = 0; pass < PASSES; pass++) {
    const spots = waiting;
    waiting = [];
    for (let left = mulDiv(spots.length, share, 100); left > 0;) {
      // Uses up a number even if there are no more spots
      const [spot] = spots.splice(random.range(0, spots.length - 1), 1);
      if (!spot) break;
      const { marker } = spot;
      if (isTaken(blocked, spot)) continue;
      let candidates = pieces.all.filter(fitsTo(marker));
      while (candidates.length) {
        const piece = candidates[pickWeight(candidates.map(weigh), random.next())];
        if (!piece) break;
        if (isTaken(decorated, spot)) {
          candidates = candidates.filter((other) => other !== piece);
          continue;
        }
        const radius = piece.maxRadius * 100;
        const away = random.range(0, Math.max(0, marker.radius - radius) - 1);
        const direction = random.range(0, TURN - 1);
        const decoration: PlacedPiece = {
          piece,
          step: 'decoration',
          x: spot.x + round(away * floatCosine(direction)),
          y: spot.y + round(away * floatSine(direction)),
          angle: random.range(0, TURN - 1) + orientation - piece.angle,
        };
        placed.push(decoration);
        waiting.push(...spotsOn(decoration));
        counts.set(piece, (counts.get(piece) ?? 0) + 1);
        lastCell = divide(spot.y, CELL) * SIZE + divide(spot.x, CELL);
        for (const group of piece.groups) {
          // A copy, because the landscape still belongs to the placement
          const grid = pulls.get(group)?.slice() ?? noPull();
          addPull(grid, pull, columnOf(lastCell), rowOfCell(lastCell), piece.maxRadius);
          pulls.set(group, grid);
        }
        const mark = (first: number, last: number, grid: Uint8Array) =>
          grid.fill(1, first, last + 1);
        if (piece.obstructs) forCircle(decoration, radius, (a, b) => mark(a, b, blocked));
        forCircle(decoration, radius, (a, b) => mark(a, b, decorated));
        left--;
        break;
      }
    }
  }
  return placed;
}
