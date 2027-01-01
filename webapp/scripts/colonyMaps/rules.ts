/** What the game wants to have on a map: numbers, sizes and distances, from its data files */
import {
  presetOf,
  RESOURCES,
  type DepositData,
  type DepositNumbers,
  type Layer,
  type Range,
} from '../../src/helper/findDetails.ts';
import { CELL } from '../../src/helper/mapCells.ts';
import { readPresets, type LuaValue } from './gameFiles.ts';
import type { FullPiece } from './pieces.ts';

export const LAYERS: readonly Layer[] = ['surf', 'subs', 'terr'];

/** Distances to other finds in cells. Those to other kinds are the sum of both sides. */
export interface Spacing {
  same: number;
  /** To others in the same layer, and to those in other layers */
  layer: number;
  other: number;
}
/** Of anomalies, and of vistas and research sites */
export const DEFAULT_SPACING: Spacing = { same: 25, layer: 4, other: 4 };

export interface ResourceRules extends DepositNumbers {
  spacing: Spacing;
  /** Between the deposits of a cluster, in cells */
  clusterSpacing: number;
}

const GRADES = ['Very Low', 'Low', 'Average', 'High', 'Very High'];

/** By the name of the preset */
function readResourceRules(): Record<string, ResourceRules> {
  const presets = readPresets('Data/ResourcePreset.lua');
  return Object.fromEntries(
    presets.map(({ values }) => {
      // The values that are missing in the file, from ResourcePreset.lua
      const range = (key: string, missing: Range = [0, 0]) => (values[key] ?? missing) as Range;
      const weight = (key: string) => Number(values[key] ?? 50);
      const cells = (key: string) => Math.floor(Number(values[key] ?? 3200) / CELL);
      const same = cells('RepulseSame');
      return [
        String(values.Id),
        {
          clusters: ['Big', 'Small'].map((size) => ({
            count: range(`${size}ClustersCount`),
            size: range(`${size}ClusterDeposits`),
          })),
          spacing: { same, layer: cells('RepulseSameLayer'), other: cells('RepulseAll') },
          clusterSpacing: values.ClusterSpacing ? cells('ClusterSpacing') : same,
          sizes: range('PrefabSizeDistrib', [50, 80]),
          concrete: [1, 2, 3].map((n) => ({
            count: range(`TerrSizeCount${n}`),
            amount: range(`TerrSizeVol${n}`),
          })),
          concreteGrades: GRADES.map((_, i) => weight(`TerrWeightGrade${i + 1}`)),
          underground: [1, 2].map((depth) => ({
            count: range(`Subs${depth}Count`),
            amount: range(`Subs${depth}Volume`),
            grades: GRADES.map((grade) => weight(`Subs${depth}Weight${grade}`)),
          })),
        },
      ];
    }),
  );
}

/** What a kind of crater, plain or rock formation does with the finds around it */
export interface FeatureRule {
  /** Deposit, Anomaly, Effect or RepulseDeposits */
  effect: string;
  weight: number;
  layer?: Layer;
  resource?: string;
  anomaly?: string;
  /** Vista or research site */
  site?: string;
  /** Around the feature itself, in centimetres */
  distance: number;
}

function readFeatureRules(): Map<string, FeatureRule[]> {
  const text = (value: LuaValue | undefined) => (value ? String(value) : undefined);
  const rules = new Map(
    readPresets('Data/PrefabFeatureCharPreset.lua').map(({ type, values }) => [
      String(values.id),
      {
        effect: type.replace('PrefabFeatureCharPreset_', ''),
        weight: Number(values.Weight ?? 100),
        layer: text(values.DepositLayer) as Layer | undefined,
        resource: text(values.DepositResource),
        anomaly: text(values.AnomalyType),
        site: text(values.EffectType),
        distance: Number(values.RepulseDist ?? 0),
      },
    ]),
  );
  return new Map(
    readPresets('Data/PrefabFeaturePreset.lua').map(({ values }) => [
      String(values.id),
      ((values.chars ?? []) as string[]).map((id) => rules.get(id)!),
    ]),
  );
}

export interface Rules {
  resources: Record<string, ResourceRules>;
  features: Map<string, FeatureRule[]>;
}

export const readRules = (): Rules => ({
  resources: readResourceRules(),
  features: readFeatureRules(),
});

/** The part of the game's data that the app needs to describe the finds */
export function depositData({ resources }: Rules, pieces: readonly FullPiece[]): DepositData {
  const levels = [1, 2, 3, 4].map((bars) => ({
    MetalsBars: bars,
    ConcreteBars: bars,
    WaterBars: bars,
  }));
  const presets = new Set(RESOURCES.flatMap((name) => levels.map((bars) => presetOf(name, bars))));
  return {
    resources: Object.fromEntries(
      [...presets].map((preset) => {
        const { clusters, sizes, concrete, concreteGrades, underground } = resources[preset];
        return [preset, { clusters, sizes, concrete, concreteGrades, underground }];
      }),
    ),
    layouts: pieces
      .filter(({ kind }) => kind === 'Deposit')
      .map(({ tags, weight, size, angle, surfaceRocks }) => ({
        tags,
        weight,
        size,
        angle,
        rocks: surfaceRocks.map(({ x, y }) => [x, y]),
      })),
  };
}
