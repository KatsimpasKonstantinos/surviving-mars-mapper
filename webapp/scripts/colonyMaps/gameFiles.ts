/** Reads the files of the installed game: its packs, its Lua data and its saved tables */
import { Buffer } from 'node:buffer';
import { closeSync, openSync, readFileSync, readSync } from 'node:fs';
import { join } from 'node:path';
import process from 'node:process';
import { zstdDecompressSync } from 'node:zlib';

export const GAME =
  process.env.GAME ?? 'C:/Program Files (x86)/Steam/steamapps/common/Project Spark';

/** Zstandard in blocks; blocks that do not shrink are stored as they are */
function unzip(data: Buffer): Buffer {
  if (data.toString('latin1', 0, 4) !== 'ZSTD') return data;
  const total = data.readUInt32LE(4);
  const blockSize = data.readUInt32LE(8);
  const starts = Array.from({ length: Math.ceil(total / blockSize) }, (_, i) =>
    data.readUInt32LE(12 + 4 * i),
  );
  return Buffer.concat(
    starts.map((start, i) => {
      const size = Math.min(blockSize, total - i * blockSize);
      const block = data.subarray(start, starts[i + 1] ?? data.length);
      return (block.length === size ? block : zstdDecompressSync(block)).subarray(0, size);
    }),
  );
}

/** One of the .fpk files with many others inside */
export class Pack {
  /** Name -> offset and size */
  readonly files = new Map<string, [offset: number, size: number]>();
  private readonly path: string;

  constructor(...name: string[]) {
    this.path = join(GAME, 'Packs', ...name);
    const header = this.readAt(0, 32);
    const list = this.readAt(header.readUInt32LE(12), header.readUInt32LE(20));
    for (let at = 0; at + 12 <= list.length;) {
      const nameEnd = at + 12 + list[at + 7];
      this.files.set(list.toString('utf8', at + 12, nameEnd), [
        list.readUInt32LE(at),
        list.readUInt32LE(at + 8),
      ]);
      at = nameEnd + 4;
    }
  }

  read(name: string): Buffer {
    const file = this.files.get(name);
    if (!file) throw new Error(`${this.path}: no ${name}`);
    return unzip(this.readAt(...file));
  }

  /** A grid of numbers with one or two bytes each; null if there is none */
  readGrid(name: string) {
    if (!this.files.has(name)) return null;
    const data = this.read(name);
    const kind = data.toString('latin1', 8, 12);
    const width = data.readUInt32LE(12);
    const height = data.readUInt32LE(16);
    const bytes = data.buffer.slice(data.byteOffset + 24, data.byteOffset + data.length);
    if (kind === 'CGU8') return { width, height, values: new Uint8Array(bytes) };
    if (kind === 'CGUA') return { width, height, values: new Uint16Array(bytes) };
    throw new Error(`${name}: unknown grid ${kind}`);
  }

  private readAt(offset: number, size: number): Buffer {
    const data = Buffer.alloc(size);
    const file = openSync(this.path, 'r');
    readSync(file, data, 0, size, offset);
    closeSync(file);
    return data;
  }
}

/* ------------------------------------------------------------------ */
/*  Lua                                                               */
/* ------------------------------------------------------------------ */

export const readLua = (path: string) =>
  readFileSync(join(GAME, 'ModTools', 'Src', path), 'utf8').replaceAll('\r', '');

export type LuaValue = string | number | boolean | [from: number, to: number] | string[];

/** The presets in one of the game's data files. Only knows the kinds of values that are needed. */
export function readPresets(path: string): { type: string; values: Record<string, LuaValue> }[] {
  const text = readLua(path);
  return [...text.matchAll(/^PlaceObj\('(\w+)', \{\n(.*?)\n\}\)/gms)].map(([, type, body]) => {
    const values: Record<string, LuaValue> = {};
    // 'Name', value,   or   name = value,
    const lines = /^\t(?:'([^']+)',|(\w+) =) (.*?),$(?=\n\t\S|$(?![^]))/gms;
    for (const [, quoted, plain, value] of body.matchAll(lines)) {
      const range = /^range\((-?\d+), (-?\d+)\)$/.exec(value);
      values[quoted ?? plain] = range
        ? [Number(range[1]), Number(range[2])]
        : value.startsWith('{')
          ? [...value.matchAll(/"([^"]*)"/g)].map(([, item]) => item)
          : /^-?\d+$/.test(value)
            ? Number(value)
            : value === 'true' || value === 'false'
              ? value === 'true'
              : value.replace(/^"(.*)"$/s, '$1');
    }
    return { type, values };
  });
}

/* ------------------------------------------------------------------ */
/*  Tables as the game saves them                                     */
/* ------------------------------------------------------------------ */

export type Saved = null | boolean | number | bigint | string | Point | SavedTable;
export class Point extends Array<number> {}
export interface SavedTable {
  list: Saved[];
  fields: Map<Saved, Saved>;
}

const END_OF_LIST = 0x1f;
const END_OF_TABLE = 0x20;

export function readTable(data: Buffer): SavedTable {
  let at = 0;
  const unsigned = (bytes: number) => {
    at += bytes;
    return data.readUIntLE(at - bytes, bytes);
  };
  const signed = (bytes: number) => unsigned(bytes) - 2 ** (8 * bytes - 1);
  const text = (length: number) => {
    at += length;
    return data.toString('latin1', at - length, at);
  };
  const next = (): Saved => {
    const code = data[at++];
    if (code >= 0x3c) return text(code - 0x3c);
    if (code >= 0x0a && code <= 0x0d) return signed(code - 9);
    if (code >= 0x0f && code <= 0x11) return code - 0x0f;
    switch (code) {
      case 0x00:
      case 0x01:
        return null;
      case 0x02:
        return true;
      case 0x03:
        return false;
      case 0x05: // A table of a special kind, after the name of the kind
        next();
        return next();
      case 0x12:
        return signed(6);
      case 0x13:
        at += 8;
        return data.readBigUInt64LE(at - 8);
      case 0x15:
        return text(data[at++]);
      case 0x1e: {
        const table: SavedTable = { list: [], fields: new Map() };
        while (data[at] !== END_OF_LIST) table.list.push(next());
        at++;
        while (data[at] !== END_OF_TABLE) {
          const key = next();
          table.fields.set(key, next());
        }
        at++;
        return table;
      }
      case 0x28:
        return Point.of(signed(2), signed(2));
      case 0x29:
        return Point.of(signed(2), signed(2), signed(2));
      case 0x2b:
        return Point.of(signed(4), signed(4), signed(4));
      case 0x2c: {
        // Two numbers with 20 bits each
        const [xHigh, yLow, rest] = [unsigned(1), unsigned(2), unsigned(2)];
        const parts = [(xHigh << 12) | (rest >> 4), ((rest & 15) << 16) | yLow];
        return Point.from(parts, (part) => (part << 12) >> 12);
      }
      default:
        throw new Error(`Unknown code ${code} at ${at - 1}`);
    }
  };
  return next() as SavedTable;
}
