/** The large rocks and cliffs that block the ground, and their shapes */
import { Pack, readLua } from './gameFiles.ts';

interface RockType {
  parents: string[];
  /** The name of its shape */
  shape: string;
}

/** What the game knows about a kind of object: first its list, then what its scripts change */
function readTypes(): Map<string, RockType> {
  const types = new Map<string, RockType>();
  const list = readLua('Lua/_EntityData.generated.lua');
  for (const [, name, body] of list.matchAll(/^EntityData\["([^"]+)"\] = \{(.*?)^\}/gms)) {
    const parents = /class_parent = "([^"]*)"/.exec(body)?.[1].split(',') ?? [];
    types.set(name, { parents: parents.map((parent) => parent.trim()), shape: name });
  }
  const scripts = readLua('Lua/Decor.lua');
  for (const [, name, body] of scripts.matchAll(/^DefineClass\.(\w+) = ?\s*\{(.*?)^\}/gms)) {
    const parents = /__parents = \{([^}]*)\}/.exec(body)?.[1] ?? '';
    types.set(name, {
      parents: [...parents.matchAll(/"([^"]+)"/g)].map(([, parent]) => parent),
      shape: /^\tentity = "([^"]+)"/m.exec(body)?.[1] ?? name,
    });
  }
  return types;
}

/** The game goes through the corners of a triangle in this order. It matters where it rounds. */
const CORNERS = [1, 0, 2];

/** Reads the collision shapes from the game's list of 3D models */
class Models {
  private readonly data = new Pack('BinAssets.fpk').read('entities.dat');
  private readonly starts = new Map<string, number>();

  constructor() {
    const { data } = this;
    // Two lists of texts, each new or a number of an earlier one
    const texts: string[] = [];
    let at = 8;
    for (let list = 0; list < 2; list++) {
      const count = data.readUInt32LE(at);
      at += 4;
      for (let i = 0; i < count; i++) {
        const kind = data[at++];
        if (kind === 0) continue;
        const value = data.readUInt32LE(at);
        at += 4;
        if (kind === 1) continue;
        texts.push(data.toString('latin1', at, at + value));
        at += value;
      }
    }
    for (let start = data.indexOf('ttne'); start >= 0; start = data.indexOf('ttne', start + 4)) {
      this.starts.set(texts[data.readUInt32LE(start + 5)], start + 4);
    }
  }

  /** The corners of all triangles in centimetres, or null if it has no collision shape */
  shapeOf(name: string): Int32Array | null {
    const { data } = this;
    const start = this.starts.get(name);
    if (start === undefined || !data.readUInt32LE(start + 50)) return null;
    const cornerCount = Number(data.readBigUInt64LE(start + 98));
    const corners = start + 106;
    const indexStart = corners + 12 * cornerCount;
    const indexCount = Number(data.readBigUInt64LE(indexStart));
    // The indices have one or two bytes. Only one of the two fits with what comes after them.
    for (const bytes of [1, 2]) {
      const indexAt = (i: number) => data.readUIntLE(indexStart + 8 + i * bytes, bytes);
      let at = indexStart + 8 + indexCount * bytes;
      if (at + 8 > data.length) continue;
      const partCount = Number(data.readBigUInt64LE(at));
      at += 8;
      if (partCount < 1 || partCount > 64) continue;
      const triangles: number[] = [];
      let total = 0;
      for (let part = 0; part < partCount; part++) {
        const [type, first, count] = [
          data[at],
          data.readUInt16LE(at + 1),
          data.readUInt16LE(at + 3),
        ];
        const nameLength = data.readUInt32LE(at + 9);
        if (type > 10 || nameLength > 40) break;
        at += 17 + nameLength;
        total += count;
        // 0 is what units collide with
        if (type === 0) for (let i = 0; i < count; i++) triangles.push(first + i);
      }
      if (3 * total !== indexCount) continue;
      return Int32Array.from({ length: 9 * triangles.length }, (_, i) => {
        const corner = indexAt(3 * triangles[Math.floor(i / 9)] + CORNERS[Math.floor(i / 3) % 3]);
        return data.readInt32LE(corners + 12 * corner + 4 * (i % 3));
      });
    }
    throw new Error(`Unknown shape of ${name}`);
  }
}

/** Waste rocks and small stones do not count: they also have other parents */
const isBlocking = ({ parents }: RockType) => parents.length === 1 && parents[0] === 'Deposition';

export function findBlockingRocks() {
  const models = new Models();
  const typeToShape = new Map<string, number>();
  const shapes: Int32Array[] = [];
  const known = new Map<string, number>();
  for (const [name, type] of readTypes()) {
    if (!isBlocking(type)) continue;
    let index = known.get(type.shape);
    if (index === undefined) {
      const shape = models.shapeOf(type.shape);
      if (!shape?.length) continue;
      known.set(type.shape, (index = shapes.length));
      shapes.push(shape);
    }
    typeToShape.set(name, index);
  }
  return { typeToShape, shapes };
}
