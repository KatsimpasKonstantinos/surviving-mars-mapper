import { expect, test } from 'vite-plus/test';
import { coldWavesWith, NO_RULES, ruleSet, toggled } from '../src/helper/mapRules';
import type { MapDataEntry } from '../src/types';

test('the same rules are always the same list', () => {
  expect(ruleSet(['ChaosTheory', 'RoughTerrain'])).toBe(ruleSet(['RoughTerrain', 'ChaosTheory']));
  expect(ruleSet(['unknown', ''])).toBe(NO_RULES);
});

test('rules can be switched on and off', () => {
  const rough = toggled(NO_RULES, 'RoughTerrain');
  expect(rough).toEqual(['RoughTerrain']);
  expect(toggled(rough, 'Paradox')).toEqual(['RoughTerrain', 'Paradox']);
  expect(toggled(rough, 'RoughTerrain')).toBe(NO_RULES);
});

test('Winter is Coming and No Disasters do not go together', () => {
  const winter = ruleSet(['RoughTerrain', 'WinterIsComing']);
  expect(toggled(winter, 'NoDisasters')).toEqual(['RoughTerrain', 'NoDisasters']);
  expect(toggled(ruleSet(['NoDisasters']), 'WinterIsComing')).toEqual(['WinterIsComing']);
  expect(ruleSet(['WinterIsComing', 'NoDisasters'])).toHaveLength(1);
});

test('they set the level of cold waves', () => {
  const site = { ColdWaveBars: 2 } as MapDataEntry;
  expect(coldWavesWith(NO_RULES, site)).toBe(2);
  expect(coldWavesWith(ruleSet(['NoDisasters', 'RoughTerrain']), site)).toBe(1);
  expect(coldWavesWith(ruleSet(['WinterIsComing']), site)).toBe(4);
});
