/**
 * The files in public/colony_maps: where everything lies on the maps of a site, for all game rules.
 * scripts/colonyMaps writes them, the app reads them, both with the same functions: with a value
 * they write it, without one they read it.
 *
 * Each file has FILE_SITES sites next to each other: <row>-<block>.bin, rows from 70°N to the
 * south, blocks from 180°W to the east. It begins with the number of the format, then come the
 * lengths of its sites in bytes (two bytes each, the lower one first).
 *
 * Everything else follows from the seed of the site, see helper/findDetails.ts.
 */
import {
  MOST_ROOM,
  type AnomalyType,
  type DepositSpot,
  type Layer,
  type Resource,
  type Spots,
} from '../helper/findDetails.ts';
import { cellOf, columnOf, rowOfCell } from '../helper/mapCells.ts';

/** Sites next to each other share a file */
export const FILE_SITES = 19;

/** The spots on one landscape. Game rules and the sponsor only change what lies on it. */
export interface LandscapeSpots {
  /** How often the game builds this landscape, 0 to 1 */
  chance: number;
  /** With the site's own level of cold waves, with the lowest and with the highest one */
  own: SpotsBySponsor;
  lowest: SpotsBySponsor;
  highest: SpotsBySponsor;
}
export interface SpotsBySponsor {
  usual: Spots;
  /** The sponsor Paradox gets more breakthroughs, and that moves everything that comes later */
  paradox: Spots;
}
/** All landscapes of a site, the likeliest first */
export interface SiteSpots {
  normal: LandscapeSpots[];
  /** With the game rule Rough Terrain */
  rough: LandscapeSpots[];
}

/* ------------------------------------------------------------------ */
/*  Numbers                                                           */
/* ------------------------------------------------------------------ */

/** Whole numbers with any number of bits, one directly after another, the lowest bit first */
class Bits {
  /** Whether cells can also be in the outer part of the map */
  isWide = false;
  private at = 0;
  private readonly bytes: number[] | Uint8Array;
  private readonly isReading: boolean;

  constructor(source?: Uint8Array) {
    this.bytes = source ?? [];
    this.isReading = source !== undefined;
  }

  /** Writes this number, or reads one */
  number(bits: number, value?: number): number {
    const { bytes, isReading } = this;
    if (!isReading && !(value !== undefined && value >= 0 && value < 2 ** bits))
      throw new Error(`Colony map: ${value} does not fit into ${bits} bits`);
    let result = 0;
    for (let i = 0; i < bits; i++, this.at++) {
      const byte = this.at >> 3;
      const mask = 1 << (this.at & 7);
      if (isReading) {
        if (byte >= bytes.length) throw new Error('Colony map: unexpected end');
        if (bytes[byte] & mask) result += 2 ** i;
      } else if (Math.floor(value! / 2 ** i) % 2) {
        bytes[byte] = (bytes[byte] ?? 0) | mask;
      } else {
        bytes[byte] ??= 0;
      }
    }
    return isReading ? result : value!;
  }

  flag(value?: boolean): boolean {
    return this.number(1, value === undefined ? undefined : Number(value)) === 1;
  }

  written(): Uint8Array<ArrayBuffer> {
    return Uint8Array.from(this.bytes);
  }
}

/* ------------------------------------------------------------------ */
/*  Spots                                                             */
/* ------------------------------------------------------------------ */

/** Nearly everything lies in the inner part of a map: the first column and row, and their bits */
const INNER = { first: 128, bits: 9 };
/** At a few sites, a mistake of the game puts a surface deposit just outside of it */
const WHOLE = { first: 0, bits: 10 };

const isInner = (cell: number) =>
  [columnOf(cell), rowOfCell(cell)].every(
    (place) => place >= INNER.first && place < INNER.first + 2 ** INNER.bits,
  );

/**
 * A cell. If another one is given, it is probably close to that: then its distance needs fewer
 * bits. `sizes` are the numbers of bits for each direction that can be used for that.
 */
function codeCell(
  bits: Bits,
  cell?: number,
  other?: number,
  [sizes, choice]: readonly [sizes: readonly number[], bits: number] = [[], 0],
): number {
  const isWriting = cell !== undefined;
  if (other !== undefined) {
    const from = [columnOf(other), rowOfCell(other)];
    const steps = isWriting && [columnOf(cell) - from[0], rowOfCell(cell) - from[1]];
    const lowest = (size: number) => -Math.floor(2 ** (size - 1));
    const fits = (size: number) =>
      steps && steps.every((step) => step >= lowest(size) && step < lowest(size) + 2 ** size);
    const best = isWriting ? sizes.findIndex(fits) : undefined;
    const picked = bits.number(choice, best === -1 ? sizes.length : best);
    if (picked < sizes.length) {
      const size = sizes[picked];
      const [column, row] = from.map(
        (start, i) =>
          start + lowest(size) + bits.number(size, steps ? steps[i] - lowest(size) : undefined),
      );
      return cellOf(column, row);
    }
  }
  const area = bits.isWide ? WHOLE : INNER;
  const [column, row] = [columnOf, rowOfCell].map(
    (part) => area.first + bits.number(area.bits, isWriting ? part(cell) - area.first : undefined),
  );
  return cellOf(column, row);
}

const DEPOSIT_KINDS: readonly [layer: Layer, resource: Resource][] = [
  ['surf', 'Metals'],
  ['surf', 'Polymers'],
  ['subs', 'Metals'],
  ['subs', 'PreciousMetals'],
  ['subs', 'Water'],
  ['terr', 'Concrete'],
];
const kindOf = ({ layer, resource }: DepositSpot) =>
  DEPOSIT_KINDS.findIndex((kind) => kind[0] === layer && kind[1] === resource);

/** Surface deposits often lie in the same cluster as the one before */
const IN_CLUSTER = [[6], 1] as const;

/** The room of all surface deposits. Mostly, all of them have enough. */
function codeRooms(
  bits: Bits,
  deposits: readonly Omit<DepositSpot, 'room'>[],
  written?: readonly DepositSpot[],
): DepositSpot[] {
  const isEnough = bits.flag(written && written.every(({ room }) => room === MOST_ROOM));
  return deposits.map((deposit, i) => ({
    ...deposit,
    room: isEnough || deposit.layer !== 'surf' ? MOST_ROOM : bits.number(2, written?.[i].room),
  }));
}

function codeDeposits(bits: Bits, deposits?: readonly DepositSpot[]): DepositSpot[] {
  const result: Omit<DepositSpot, 'room'>[] = [];
  const count = bits.number(8, deposits?.length);
  let kind = 0;
  let lastRocks: number | undefined;
  for (let i = 0; i < count; i++) {
    const deposit = deposits?.[i];
    const own = deposit && kindOf(deposit);
    if (!bits.flag(own === undefined ? undefined : own === kind)) kind = bits.number(3, own);
    const [layer, resource] = DEPOSIT_KINDS[kind];
    const isRocks = layer === 'surf';
    const cell = codeCell(bits, deposit?.cell, isRocks ? lastRocks : undefined, IN_CLUSTER);
    if (isRocks) lastRocks = cell;
    result.push({ cell, layer, resource });
  }
  return codeRooms(bits, result, deposits);
}

const codeCells = (bits: Bits, countBits: number, cells?: readonly number[]): number[] =>
  Array.from({ length: bits.number(countBits, cells?.length) }, (_, i) =>
    codeCell(bits, cells?.[i]),
  );

const ANOMALIES: readonly AnomalyType[] = ['Breakthrough', 'TechUnlock', 'FreeTech', 'Event'];

function codeSpots(bits: Bits, spots?: Spots): Spots {
  return {
    coldAreas: codeCells(bits, 2, spots?.coldAreas),
    deposits: codeDeposits(bits, spots?.deposits),
    anomalies: Object.fromEntries(
      ANOMALIES.map((type) => [type, codeCells(bits, 5, spots?.anomalies[type])]),
    ) as Spots['anomalies'],
    vistas: codeCells(bits, 3, spots?.vistas),
    researchSites: codeCells(bits, 4, spots?.researchSites),
  };
}

/** The same cell, or not far from it */
const SIMILAR = [[0, 3, 5], 2] as const;

/** Cells that are similar to others: the first ones are the same, then most are close to them */
function codeSimilar(
  bits: Bits,
  countBits: number,
  others: readonly number[],
  cells?: readonly number[],
): number[] {
  const hasOtherCount = bits.flag(cells && cells.length !== others.length);
  const count = hasOtherCount ? bits.number(countBits, cells?.length) : others.length;
  const firstOther = cells?.findIndex((cell, i) => cell !== others[i]);
  const same = bits.number(countBits, firstOther === -1 ? cells!.length : firstOther);
  return Array.from({ length: count }, (_, i) =>
    i < same ? others[i] : codeCell(bits, cells?.[i], others[i], SIMILAR),
  );
}

function codeSimilarDeposits(
  bits: Bits,
  others: readonly DepositSpot[],
  deposits?: readonly DepositSpot[],
): DepositSpot[] {
  const hasSameKinds =
    deposits &&
    deposits.length === others.length &&
    deposits.every((deposit, i) => kindOf(deposit) === kindOf(others[i]));
  if (!bits.flag(hasSameKinds)) return codeDeposits(bits, deposits);
  const cellsOf = (list: readonly DepositSpot[]) => list.map(({ cell }) => cell);
  const cells = codeSimilar(bits, 8, cellsOf(others), deposits && cellsOf(deposits));
  const result = cells.map((cell, i) => ({ ...others[i], cell }));
  return codeRooms(bits, result, deposits);
}

function codeParadox(bits: Bits, usual: Spots, spots?: Spots): Spots {
  return {
    coldAreas: usual.coldAreas,
    deposits: codeSimilarDeposits(bits, usual.deposits, spots?.deposits),
    anomalies: Object.fromEntries(
      ANOMALIES.map((type) => [
        type,
        codeSimilar(bits, 5, usual.anomalies[type], spots?.anomalies[type]),
      ]),
    ) as Spots['anomalies'],
    vistas: codeSimilar(bits, 3, usual.vistas, spots?.vistas),
    researchSites: codeSimilar(bits, 4, usual.researchSites, spots?.researchSites),
  };
}

/** Halves go to the even number, so 62.5 % and 37.5 % still add up to 100 % */
function inPercent(chance: number): number {
  const percent = 100 * chance;
  const whole = Math.round(percent);
  return Math.max(1, whole - percent === 0.5 && whole % 2 ? whole - 1 : whole);
}

function codeLandscape(bits: Bits, isOnly: boolean, spots?: LandscapeSpots): LandscapeSpots {
  const chance = isOnly ? 1 : bits.number(7, spots && inPercent(spots.chance)) / 100;
  const codeBoth = (both?: SpotsBySponsor): SpotsBySponsor => {
    const usual = codeSpots(bits, both?.usual);
    return { usual, paradox: codeParadox(bits, usual, both?.paradox) };
  };
  const own = codeBoth(spots?.own);
  // Often the same: the level of cold waves only decides about the cold areas
  const codeOther = (both?: SpotsBySponsor) =>
    bits.flag(both && both === spots?.own) ? own : codeBoth(both);
  return { chance, own, lowest: codeOther(spots?.lowest), highest: codeOther(spots?.highest) };
}

const allCells = ({ normal, rough }: SiteSpots): number[] =>
  [...normal, ...rough]
    .flatMap(({ own, lowest, highest }) => [own, lowest, highest])
    .flatMap(({ usual, paradox }) => [usual, paradox])
    .flatMap(({ coldAreas, deposits, anomalies, vistas, researchSites }) => [
      ...coldAreas,
      ...deposits.map(({ cell }) => cell),
      ...Object.values(anomalies).flat(),
      ...vistas,
      ...researchSites,
    ]);

function codeSite(bits: Bits, site?: SiteSpots): SiteSpots {
  bits.isWide = bits.flag(site && !allCells(site).every(isInner));
  const codeAll = (landscapes?: LandscapeSpots[]) => {
    const count = bits.number(6, landscapes?.length);
    return Array.from({ length: count }, (_, i) =>
      codeLandscape(bits, count === 1, landscapes?.[i]),
    );
  };
  return { normal: codeAll(site?.normal), rough: codeAll(site?.rough) };
}

/* ------------------------------------------------------------------ */
/*  Files                                                             */
/* ------------------------------------------------------------------ */

/**
 * Count this up when the format changes, and calculate or convert all files. A page that was opened
 * before then shows an error instead of a wrong map.
 */
const FORMAT = 2;
const HEADER = 1 + 2 * FILE_SITES;

export function packSpots(sites: readonly SiteSpots[]): Uint8Array<ArrayBuffer> {
  const packed = sites.map((site) => {
    const bits = new Bits();
    codeSite(bits, site);
    return bits.written();
  });
  if (packed.some(({ length }) => length > 0xffff)) throw new Error('A site has too many maps');
  const file = new Uint8Array(packed.reduce((sum, { length }) => sum + length, HEADER));
  file[0] = FORMAT;
  let at = HEADER;
  packed.forEach((site, i) => {
    file.set([site.length & 255, site.length >> 8], 1 + 2 * i);
    file.set(site, at);
    at += site.length;
  });
  return file;
}

/** The spots of one of the sites in a file */
export function parseSpots(file: Uint8Array, place: number): SiteSpots {
  const lengths = Array.from(
    { length: FILE_SITES },
    (_, i) => file[1 + 2 * i] | (file[2 + 2 * i] << 8),
  );
  const start = (count: number) =>
    HEADER + lengths.slice(0, count).reduce((sum, length) => sum + length, 0);
  // Some servers answer with the start page if a file is missing
  if (file[0] !== FORMAT || !lengths[place] || file.length !== start(FILE_SITES))
    throw new Error('Colony map: unexpected file');
  return codeSite(new Bits(file.subarray(start(place), start(place + 1))));
}
