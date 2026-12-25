/// <reference lib="webworker" />
// Finds every site with a pick path that gets all target breakthroughs within N choices.
//
// The shuffled list of every site is computed once per DLC combination (the slow part)
// and kept until a query asks for other DLCs. Each query then only walks the pick paths.
// Work runs in chunks, so a newer query replaces one that is still running instead of
// queueing behind it.
import { poolFromKey } from '../helper/breakthroughPool';
import { findPickPath, shuffleSite, type SiteShuffle } from '../helper/fastBreakthroughs';

export type PathRequest =
  | { type: 'init'; seeds: BigInt64Array }
  | {
      type: 'query';
      key: string;
      /** DLC combination (BreakthroughPool.key) */
      pool: string;
      targets: string[];
      maxChoices: number;
    };

export type PathResponse =
  | { type: 'progress'; progress: number }
  | { type: 'result'; key: string; sites: Uint32Array };

declare const self: DedicatedWorkerGlobalScope;

const CHUNK = 2500;

let seeds: BigInt64Array = new BigInt64Array();
let shuffles: { pool: string; sites: SiteShuffle[] } = { pool: '', sites: [] };
let latest: Extract<PathRequest, { type: 'query' }> | null = null;
let running = false;

const post = (message: PathResponse, transfer: Transferable[] = []) =>
  self.postMessage(message, transfer);
/** Lets queued messages (a newer query) arrive between chunks */
const yieldToMessages = () => new Promise((resolve) => setTimeout(resolve));

/** Answers the latest query; restarts when a newer one arrives mid-way */
async function run() {
  running = true;
  while (latest) {
    const query = latest;
    const pool = poolFromKey(query.pool);
    if (shuffles.pool !== pool.key) shuffles = { pool: pool.key, sites: [] };
    const { sites } = shuffles;
    const targets = query.targets.map((t) => pool.techs.indexOf(t));

    const matches: number[] = [];
    let superseded = false;
    for (let site = 0; site < seeds.length; site++) {
      if (site === sites.length) {
        sites.push(shuffleSite(seeds[site], pool.techs.length));
      }
      if (findPickPath(sites[site], pool.excluded, query.maxChoices, targets)) matches.push(site);
      if (site % CHUNK === CHUNK - 1) {
        post({ type: 'progress', progress: site / seeds.length });
        await yieldToMessages();
        if (latest !== query) {
          superseded = true;
          break;
        }
      }
    }
    if (superseded) continue;
    const result = Uint32Array.from(matches);
    post({ type: 'result', key: query.key, sites: result }, [result.buffer]);
    if (latest === query) latest = null;
  }
  running = false;
}

self.onmessage = (event: MessageEvent<PathRequest>) => {
  const message = event.data;
  if (message.type === 'init') {
    seeds = message.seeds;
    return;
  }
  latest = message;
  if (!running) void run();
};
