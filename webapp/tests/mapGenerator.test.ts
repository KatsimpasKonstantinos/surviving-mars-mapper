import { readFileSync } from 'node:fs';
import { expect, test } from 'vite-plus/test';
import { EVENTS } from '../src/data/mapEvents';
import { coordinateStringTocoordinate } from '../src/helper';
import { mapEvents, siteSeed } from '../src/helper/mapGenerator';
import type { coordinateString } from '../src/types';

const read = (path: string) => readFileSync(new URL(path, import.meta.url), 'utf8');

const eventsOf = (site: coordinateString, count: number) =>
  mapEvents(coordinateStringTocoordinate(site)!, count);

test('the seed of every site matches the one exported from the game', () => {
  const [header, ...rows] = read('../public/mars_data.csv').trim().split(/\r?\n/);
  expect(header).toMatch(/^Coords,Lat,Long,Seed,/);
  expect(rows).toHaveLength(141 * 361);
  const wrong = rows.filter((row) => {
    const [, lat, long, seed] = row.split(',');
    return siteSeed({ lat: Number(lat), long: Number(long) }) !== BigInt(seed);
  });
  expect(wrong).toEqual([]);
});

test('the events of 9N75W are those of a savegame', () => {
  expect(eventsOf('9N75W', 9)).toEqual([
    { event: 'Ice XV', deep: false },
    { event: 'Electromagnetic Concentration', deep: false },
    { event: 'Stunning Vista', deep: false },
    { event: 'Natural Gas Pocket', deep: false },
    { event: 'Scientific Find', deep: true },
    { event: 'Alien Artifact', deep: false },
    { event: 'Asteroid Impact Site', deep: false },
    { event: 'Beagle 2', deep: true },
    { event: 'Dust Devil', deep: false },
  ]);
});

/** From an independent Python version that was checked against savegames */
const fixtures = JSON.parse(read('./fixtures/mapGenerator.json')) as [coordinateString, string][];

test.each(fixtures)('the events of %s match the reference', (site, events) => {
  const all = events.split(' ');
  expect(
    eventsOf(site, all.length).map(
      ({ event, deep }) => `${EVENTS.indexOf(event)}${deep ? 'd' : 's'}`,
    ),
  ).toEqual(all);
});
