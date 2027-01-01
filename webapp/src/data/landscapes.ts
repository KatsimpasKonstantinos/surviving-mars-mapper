import type {
  BuiltLandscape,
  LandscapeRequest,
  LandscapeResponse,
} from '../workers/landscape.worker';

export type { BuiltLandscape };
/** Which landscape to build */
export type SiteLandscape = Omit<LandscapeRequest, 'id'>;

/** The finished landscapes of sites, built in a Web Worker */

/** Kept for going back to a site or to another of its maps, also with other game rules */
const CACHE_SIZE = 4;

let worker: Worker | null = null;
let lastId = 0;
const waiting = new Map<number, (response: LandscapeResponse) => void>();
const results = new Map<string, BuiltLandscape>();

function answer(response: LandscapeResponse) {
  waiting.get(response.id)?.(response);
  waiting.delete(response.id);
}

function startWorker(): Worker {
  const started = new Worker(new URL('../workers/landscape.worker.ts', import.meta.url), {
    type: 'module',
  });
  started.onmessage = ({ data }: MessageEvent<LandscapeResponse>) => answer(data);
  // It could not be loaded, or ran out of memory. The next landscape gets a new one.
  started.onerror = ({ message }) => {
    started.terminate();
    worker = null;
    const error = message || 'The worker for landscapes stopped';
    for (const id of waiting.keys()) answer({ id, result: null, error });
  };
  return started;
}

function ask(request: LandscapeRequest): Promise<LandscapeResponse> {
  const current = (worker ??= startWorker());
  return new Promise((resolve) => {
    waiting.set(request.id, resolve);
    current.postMessage(request);
  });
}

/** null if another landscape was asked for in the meantime */
export async function loadLandscape(site: SiteLandscape): Promise<BuiltLandscape | null> {
  const key = [site.site, site.isRough, site.version].join();
  const known = results.get(key);
  if (known) return known;
  const { result, error } = await ask({ ...site, id: ++lastId });
  if (error) throw new Error(error);
  if (result) {
    results.set(key, result);
    if (results.size > CACHE_SIZE) results.delete(results.keys().next().value!);
  }
  return result;
}
