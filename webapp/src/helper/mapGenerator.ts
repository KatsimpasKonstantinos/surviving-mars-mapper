/**
 * The random numbers of the game's map generator (RandomMapGenerator.lua). Every step starts its
 * own number stream from the site's seed and the name of the step, so the steps can be repeated
 * one by one: the landscape in piecePlacement.ts, the finds in scripts/colonyMaps.
 */
import { EVENTS, type EventId } from '../data/mapEvents.ts';
import type { coordinate } from '../types.ts';
import { gameHash, RandomStream } from './mapRandom.ts';

/** The seed of a site is the hash of its coordinate, in minutes */
export const siteSeed = ({ lat, long }: coordinate) =>
  gameHash(BigInt(lat * 60), BigInt(long * 60));

export const stepStream = (seed: bigint, step: string) => new RandomStream(gameHash(seed, step));

/** In percent */
const DEEP_EVENTS = 20;

export interface MapEvent {
  event: EventId;
  deep: boolean;
}

/** What the first `count` event anomalies on the map of a site are about */
export function mapEvents(coord: coordinate, count: number): MapEvent[] {
  const random = stepStream(siteSeed(coord), 'PlaceAnomalies_PlaceEventAnomalies');
  const left = [...EVENTS];
  return Array.from({ length: count }, () => {
    const deep = random.chance(DEEP_EVENTS);
    // Every event appears once at most
    const [event] = left.splice(random.range(0, left.length - 1), 1);
    return { event, deep };
  });
}
