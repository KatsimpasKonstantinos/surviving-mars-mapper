/**
 * The two pieces of the game's code behind every random number of the map generator:
 * its hash function (XXH64) and its number stream (a Mersenne Twister without the
 * final scrambling). Exact copies; the tests compare them with values from the game.
 */
import { BraidRandom } from './SurvivingMarsRNG.ts';

const u64 = (x: bigint) => BigInt.asUintN(64, x);
const rotl = (x: bigint, n: bigint) => u64((x << n) | (x >> (64n - n)));

const P1 = 0x9e3779b185ebca87n;
const P2 = 0xc2b2ae3d27d4eb4fn;
const P3 = 0x165667b19e3779f9n;
const P4 = 0x85ebca77c2b2ae63n;
const P5 = 0x27d4eb2f165667c5n;

const HASH_SEED = 0x12345678n;

const round = (acc: bigint, input: bigint) => u64(rotl(u64(acc + input * P2), 31n) * P1);

function xxh64(bytes: Uint8Array): bigint {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const { length } = bytes;
  let at = 0;
  let h: bigint;
  if (length >= 32) {
    const lanes = [HASH_SEED + P1 + P2, HASH_SEED + P2, HASH_SEED, HASH_SEED - P1].map(u64);
    for (; at + 32 <= length; at += 32) {
      for (let i = 0; i < 4; i++) {
        lanes[i] = round(lanes[i], view.getBigUint64(at + 8 * i, true));
      }
    }
    h = u64([1n, 7n, 12n, 18n].reduce((sum, bits, i) => sum + rotl(lanes[i], bits), 0n));
    for (const lane of lanes) h = u64((h ^ round(0n, lane)) * P1 + P4);
  } else {
    h = u64(HASH_SEED + P5);
  }
  h = u64(h + BigInt(length));
  for (; at + 8 <= length; at += 8) {
    h = u64(rotl(h ^ round(0n, view.getBigUint64(at, true)), 27n) * P1 + P4);
  }
  if (at + 4 <= length) {
    h = u64(rotl(h ^ u64(BigInt(view.getUint32(at, true)) * P1), 23n) * P2 + P3);
    at += 4;
  }
  for (; at < length; at++) h = u64(rotl(h ^ u64(BigInt(bytes[at]) * P5), 11n) * P1);
  h = u64((h ^ (h >> 33n)) * P2);
  h = u64((h ^ (h >> 29n)) * P3);
  return h ^ (h >> 32n);
}

/** What the game writes after each hashed value: the type of the value */
const INTEGER = 19;
const STRING = 4;

/** The game's `xxhash(a, b, …)` for whole numbers and plain ASCII texts, as a signed number */
export function gameHash(...values: (bigint | string)[]): bigint {
  const size = (v: bigint | string) => (typeof v === 'string' ? v.length : 8) + 4;
  const bytes = new Uint8Array(values.reduce((sum, v) => sum + size(v), 0));
  const view = new DataView(bytes.buffer);
  let at = 0;
  for (const value of values) {
    if (typeof value === 'string') {
      bytes.set(new TextEncoder().encode(value), at);
      view.setUint32(at + value.length, STRING, true);
    } else {
      view.setBigUint64(at, u64(value), true);
      view.setUint32(at + 8, INTEGER, true);
    }
    at += size(value);
  }
  return BigInt.asIntN(64, xxh64(bytes));
}

const STATE_SIZE = 624;

/** One of the game's number streams. The same seed always gives the same numbers. */
export class RandomStream {
  private readonly state = new Uint32Array(STATE_SIZE);
  private at = STATE_SIZE;

  constructor(seed: bigint) {
    this.state[0] = Number(BigInt.asUintN(32, seed));
    for (let i = 1; i < STATE_SIZE; i++) {
      this.state[i] = Number(BigInt.asUintN(32, BraidRandom(BigInt(this.state[i - 1]))));
    }
  }

  /** The next number, 0 to 2^31 */
  next(): number {
    if (this.at === STATE_SIZE) this.refill();
    return Math.abs(this.state[this.at++] | 0);
  }

  /** From `min` to `max`, both included. Uses up a number even if there is only one choice. */
  range(min: number, max: number): number {
    // Below 2^53 for every range the generator uses, so this is exact
    return min + Math.floor((this.next() * (max - min + 1)) / 0x80000000);
  }

  chance(percent: number): boolean {
    return this.next() % 100 < percent;
  }

  private refill() {
    const { state } = this;
    for (let i = 0; i < STATE_SIZE; i++) {
      const y = (state[i] & 0x80000000) | (state[(i + 1) % STATE_SIZE] & 0x7fffffff);
      state[i] = state[(i + 397) % STATE_SIZE] ^ (y >>> 1) ^ (y & 1 ? 0x9908b0df : 0);
    }
    this.at = 0;
  }
}
