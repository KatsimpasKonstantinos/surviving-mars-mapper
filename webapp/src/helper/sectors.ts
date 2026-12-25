import type { Position } from '../data/mapTemplates.ts';

/**
 * The game divides a map into 10 × 10 sectors, which are scanned one by one (Exploration.lua).
 * Seen from the game's camera, their names go from A0 at the bottom left to J9 at the top right.
 */

/** Along each side of the map */
export const SECTORS = 10;
/** In metres; the outer part of the map is not divided */
export const SECTORS_START = 1024;
export const SECTOR_METRES = 409.6;

export interface Sector {
  /** From the left: A is 0 */
  column: number;
  /** From the bottom */
  row: number;
}

/** Which one it is along one side, from the origin of the map on. In whole cm like in the game. */
export function sectorIndex(metres: number): number {
  const from = Math.round(100 * (metres - SECTORS_START));
  return Math.min(Math.max(Math.floor(from / Math.round(100 * SECTOR_METRES)), 0), SECTORS - 1);
}

/** The origin of the map is at the bottom right */
export const sectorAt = ({ x, y }: Position): Sector => ({
  column: SECTORS - 1 - sectorIndex(x),
  row: sectorIndex(y),
});

export const columnName = (column: number) => String.fromCharCode(65 + column);
export const sectorName = ({ column, row }: Sector) => `${columnName(column)}${row}`;
