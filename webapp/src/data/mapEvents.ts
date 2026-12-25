/**
 * The events an anomaly can hold, in the order of the game's lists (GenericAnomalies,
 * MarsAnomalies). The generator picks by position, so the order matters. The game shows
 * no names for them; these are the ones from its files, with typos corrected.
 */
export const EVENTS = [
  'Sulphides',
  'Chromium',
  'Beryllium',
  'Tellurium',
  'Magnesium Sulphates',
  'Underground Cavity',
  'Iridium',
  'Electromagnetic Concentration',
  'Rare Metals in a Meteor',
  'Geological Composition',
  'Alien Artifact',
  'Nothing',
  'Dust Devil',
  'Curiosity',
  'Static Dust Charge',
  'Asteroid Impact Site',
  'Beagle 2',
  'Phobos 2 Crash Site',
  'Crust Fault',
  'Natural Beauty',
  'Scientific Find',
  'Stunning Vista',
  'Germanium',
  'Ice XV',
  'Natural Gas Pocket',
  'Radiation Pocket',
  'Past Life on Mars',
  'Atypical Debris',
] as const;

export type EventId = (typeof EVENTS)[number];
