/** The game's grid of 768 x 768 cells, 8 m each */
export const SIZE = 768;
export const CELLS = SIZE * SIZE;
/** In centimetres */
export const CELL = 800;
export const MAP = SIZE * CELL;

/**
 * The part of the map that matters, in metres: open ground begins 1024 m from the edge. The rest
 * is only there for rocks and shapes that reach over.
 */
export const FIRST_METRE = 928;
export const METRES = 5216 - FIRST_METRE;

export interface Place {
  x: number;
  y: number;
}

export const cellAt = (x: number, y: number) => Math.floor(y / CELL) * SIZE + Math.floor(x / CELL);
export const columnOf = (cell: number) => cell % SIZE;
export const rowOfCell = (cell: number) => Math.floor(cell / SIZE);
export const cellOf = (column: number, row: number) => row * SIZE + column;
/** Where a cell begins, in centimetres */
export const placeOf = (cell: number): Place => ({
  x: columnOf(cell) * CELL,
  y: rowOfCell(cell) * CELL,
});

/** All cells in a circle, row by row. In centimetres; the radius grows to the next half cell. */
export function forCircle(
  { x, y }: Place,
  radius: number,
  each: (first: number, last: number) => void,
  { withEdge = true } = {},
) {
  const wide = Math.ceil(radius / (CELL / 2)) * (CELL / 2);
  const isOutside = (column: number, row: number) => {
    const distance = (column * CELL - x) ** 2 + (row * CELL - y) ** 2;
    return withEdge ? distance > wide ** 2 : distance >= wide ** 2;
  };
  const end = Math.min(SIZE - 1, Math.floor((y + wide) / CELL));
  for (let row = Math.max(0, Math.ceil((y - wide) / CELL)); row <= end; row++) {
    const half = Math.sqrt(wide ** 2 - (row * CELL - y) ** 2);
    let first = Math.max(0, Math.ceil((x - half) / CELL));
    let last = Math.min(SIZE - 1, Math.floor((x + half) / CELL));
    while (first <= last && isOutside(first, row)) first++;
    while (last >= first && isOutside(last, row)) last--;
    if (first <= last) each(row * SIZE + first, row * SIZE + last);
  }
}
