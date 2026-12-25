/** What the game wants to have on a map: numbers, sizes and distances, from its data files */
import { readPresets, type LuaValue } from './gameFiles.ts';
import { CELL } from './grids.ts';

export type Range = [from: number, to: number];
/** On the surface, underground, or in the ground itself (concrete) */
export type Layer = 'surf' | 'subs' | 'terr';
export const LAYERS: readonly Layer[] = ['surf', 'subs', 'terr'];

/** The game goes through them in this order */
export const RESOURCES = ['Metals', 'Concrete', 'PreciousMetals', 'Polymers', 'Water'] as const;
export type Resource = (typeof RESOURCES)[number];

/** Distances to other finds in cells. Those to other kinds are the sum of both sides. */
export interface Spacing {
  same: number;
  /** To others in the same layer, and to those in other layers */
  layer: number;
  other: number;
}
/** Of anomalies, and of vistas and research sites */
export const DEFAULT_SPACING: Spacing = { same: 25, layer: 4, other: 4 };

export interface ResourceRules {
  /** Metals and polymers lie in clusters, the big ones first: how many, and deposits in each */
  clusters: { count: Range; size: Range }[];
  spacing: Spacing;
  /** Between the deposits of a cluster, in cells */
  clusterSpacing: number;
  /** Share of small deposits, and of small and medium ones, in percent */
  sizes: Range;
  /** Small, medium, large. Weights for grades from very low to very high. */
  concrete: { count: Range; amount: Range }[];
  concreteGrades: number[];
  /** Shallow, deep */
  underground: { count: Range; amount: Range; grades: number[] }[];
}

const GRADES = ['Very Low', 'Low', 'Average', 'High', 'Very High'];

function readResourceRules(): Map<string, ResourceRules> {
  const presets = readPresets('Data/ResourcePreset.lua');
  return new Map(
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
  resources: Map<string, ResourceRules>;
  features: Map<string, FeatureRule[]>;
}

export const readRules = (): Rules => ({
  resources: readResourceRules(),
  features: readFeatureRules(),
});
