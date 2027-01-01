/**
 * Calculates the maps of all landing sites like the game, for all game rules, and writes them to
 * public/colony_maps. Reads the files of the installed game, and takes about five hours with 16
 * threads.
 *
 *     npm run colony-maps                  all files that are missing
 *     npm run colony-maps -- 38N79W ...    only the files with these sites, also if they exist
 *
 * Stop it at any time; the next run goes on. After a game update, first delete public/colony_maps.
 */
import { existsSync, mkdirSync, renameSync, writeFileSync } from 'node:fs';
import { availableParallelism, constants, setPriority } from 'node:os';
import process from 'node:process';
import { fileURLToPath } from 'node:url';
import { isMainThread, parentPort, Worker, workerData } from 'node:worker_threads';
import { locateSite } from '../../src/data/colonyMaps.ts';
import { FILE_SITES, packSpots, type SiteSpots } from '../../src/data/spotFiles.ts';
import {
  coordinateTocoordinateString,
  LAT_LIMIT,
  LONG_LIMIT,
  normalizeCoordinateInput,
} from '../../src/helper.ts';
import type { coordinateString } from '../../src/types.ts';
import { calculateSite, loadGameData, type GameData } from './site.ts';

const OUTPUT = new URL('../../public/colony_maps/', import.meta.url);
/** Leaves something for everything else on this computer */
const THREADS = Math.max(1, availableParallelism() - 4);

const pathOf = (file: string) => fileURLToPath(new URL(`${file}.bin`, OUTPUT));

function allFiles(): string[] {
  const blocks = (2 * LONG_LIMIT + 1) / FILE_SITES;
  return Array.from({ length: (2 * LAT_LIMIT + 1) * blocks }, (_, i) =>
    [Math.floor(i / blocks), i % blocks].join('-'),
  );
}

function sitesIn(file: string): coordinateString[] {
  const [row, block] = file.split('-').map(Number);
  return Array.from({ length: FILE_SITES }, (_, i) =>
    coordinateTocoordinateString({
      lat: row - LAT_LIMIT,
      long: block * FILE_SITES + i - LONG_LIMIT,
    }),
  );
}

/** What a thread answers: the number of landscapes in a file, or why it could not be written */
type Answer = { file: string; landscapes: number; error?: string };

async function writeFile(file: string, data: GameData): Promise<number> {
  const sites: SiteSpots[] = [];
  for (const site of sitesIn(file)) {
    try {
      sites.push(await calculateSite(site, data));
    } catch (error) {
      throw new Error(`${site}: ${String(error)}`, { cause: error });
    }
  }
  // Never leaves half a file behind
  writeFileSync(`${pathOf(file)}.new`, packSpots(sites));
  renameSync(`${pathOf(file)}.new`, pathOf(file));
  return sites.flatMap(({ normal, rough }) => [...normal, ...rough]).length;
}

async function main() {
  const wanted = process.argv.slice(2).map((input) => {
    const site = normalizeCoordinateInput(input);
    if (!site) throw new Error(`Not a site: ${input}`);
    return site;
  });
  const files = wanted.length
    ? [...new Set(wanted.map((site) => locateSite(site).file))]
    : allFiles().filter((file) => !existsSync(pathOf(file)));
  mkdirSync(OUTPUT, { recursive: true });
  setPriority(constants.priority.PRIORITY_BELOW_NORMAL);
  const threads = Math.min(THREADS, files.length);
  console.log(`${files.length} files with ${threads} threads`);
  if (!files.length) return;

  const data = await loadGameData(files.flatMap(sitesIn));
  writeFileSync(new URL('deposits.json', OUTPUT), JSON.stringify(data.deposits));
  const start = Date.now();
  let next = 0;
  let done = 0;
  let maps = 0;
  const failed: string[] = [];
  const work = () =>
    new Promise<void>((resolve, reject) => {
      const worker = new Worker(new URL(import.meta.url), { workerData: data });
      const goOn = () => {
        if (next < files.length) worker.postMessage(files[next++]);
        else void worker.terminate().then(() => resolve());
      };
      worker.on('error', reject);
      worker.on('message', ({ file, landscapes, error }: Answer) => {
        done++;
        maps += landscapes;
        // The others go on
        if (error) {
          failed.push(file);
          console.error(`${file}: ${error}`);
        }
        if (done % 50 === 0 || done === files.length) {
          const minutes = (Date.now() - start) / 60_000;
          const rest = Math.ceil((minutes / done) * (files.length - done));
          console.log(`${done} of ${files.length} files, ${maps} landscapes, ${rest} minutes left`);
        }
        goOn();
      });
      goOn();
    });
  await Promise.all(Array.from({ length: threads }, work));
  if (failed.length) {
    console.error(`${failed.length} files are missing: ${failed.join(', ')}`);
    process.exitCode = 1;
  }
}

if (isMainThread) await main();
else {
  parentPort!.on('message', async (file: string) => {
    const answer: Answer = { file, landscapes: 0 };
    try {
      answer.landscapes = await writeFile(file, workerData);
    } catch (error) {
      answer.error = String(error);
    }
    parentPort!.postMessage(answer);
  });
}
