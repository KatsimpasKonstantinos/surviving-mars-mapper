import { expect, test } from 'vite-plus/test';
import { coordinateStringTocoordinate } from '../src/helper';
import { siteSeed, stepStream } from '../src/helper/mapGenerator';
import { mixStyles } from '../src/helper/styleNoise';
import type { coordinateString } from '../src/types';

const SIZE = 768;

/** Read out of the game: how many cells get the second style */
test.each([
  [1025997362, 286264],
  [53808202, 286573],
  [1515559809, 285729],
])('mixes the styles for the number %i like the game', (seed, count) => {
  expect(mixStyles(seed, SIZE).reduce((sum, style) => sum + style, 0)).toBe(count);
});

/** Read out of the game for the cell without paint; all 2,350 sites with this map were right */
test('knows the style of the cell that is not painted', () => {
  const styles: [coordinateString, number][] = [
    ['70N127W', 1],
    ['70N78W', 0],
    ['70N56W', 1],
    ['70N17W', 0],
    ['34S23E', 0],
    ['10S60E', 1],
  ];
  const calculated = styles.map(([site]) => {
    const seed = siteSeed(coordinateStringTocoordinate(site)!);
    return [site, mixStyles(stepStream(seed, 'SetupStyles').next(), SIZE)[193]];
  });
  expect(calculated).toEqual(styles);
});
