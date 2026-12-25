/**
 * Which breakthroughs the game shuffles, depending on the active DLCs.
 *
 * Mirrors the "Breakthroughs" group of the game's Tech presets (Data/Tech.lua and
 * DLC/<id>/Presets/Tech.lua). The game sorts that group by id, and the order matters:
 * the shuffle works on positions, so one tech more or less moves the others too.
 * About 60% of the sites get a different first choice.
 */

/**
 * DLCs that change the breakthroughs, with the ids the game uses. A new one only needs an
 * entry here and its techs below; menu, links and saved settings follow.
 */
export const DLCS = [
  { id: 'norman', name: 'Feeding the Future' },
  { id: 'alan', name: 'Machine Utopia' },
] as const;

export type Dlc = (typeof DLCS)[number]['id'];

interface Tech {
  id: string;
  /** Only in the game with this DLC */
  dlc?: Dlc;
  /** Still shuffled with this DLC, but never offered */
  notWith?: Dlc;
  /** Only offered by underground anomalies, never on the surface */
  underground?: boolean;
}

const TECHS: readonly Tech[] = [
  { id: 'AdvancedDroneDrive' },
  { id: 'AlienImprints' },
  { id: 'AncientTerraformingDevice' },
  { id: 'ArtificialMuscles' },
  { id: 'AutonomousHubs' },
  { id: 'CargobayOfHolding' },
  { id: 'Cloning' },
  { id: 'ConstructionNanites' },
  { id: 'CoreMetals', underground: true },
  { id: 'CoreRareMetals', underground: true },
  { id: 'CoreWater', underground: true },
  { id: 'CryoSleep' },
  { id: 'DesignedForestation' },
  { id: 'DomeStreamlining' },
  { id: 'DryFarming' },
  { id: 'EternalFusion' },
  { id: 'ExtractorAI' },
  { id: 'FactoryAutomation' },
  { id: 'ForeverYoung' },
  { id: 'FrictionlessComposites' },
  { id: 'GemArchitecture' },
  { id: 'GeneSelection' },
  { id: 'GiantCrops' },
  { id: 'GlobalSupport' },
  { id: 'GoodVibrations' },
  { id: 'HiveMind' },
  { id: 'HullPolarization' },
  { id: 'HypersensitivePhotovoltaics' },
  { id: 'InspiringArchitecture' },
  { id: 'InterplanetaryLearning' },
  { id: 'LakeVaporators' },
  { id: 'LandscapingNanites' },
  { id: 'MagneticExtraction' },
  { id: 'MarsMarketing' },
  { id: 'MartianDiet' },
  { id: 'MartianSteel' },
  { id: 'MartianbornIngenuity' },
  { id: 'MolePeople', underground: true },
  { id: 'MultispiralArchitecture' },
  { id: 'NanoRefinement' },
  { id: 'NeoConcrete' },
  { id: 'NeuralEmpathy' },
  { id: 'NocturnalAdaptation' },
  { id: 'OverchargeAmplification' },
  { id: 'PlasmaRocket' },
  { id: 'PlutoniumSynthesis' },
  { id: 'PrefabCompression' },
  { id: 'PrintedElectronics' },
  { id: 'ProjectPhoenix' },
  { id: 'RapidSleep' },
  { id: 'Replicator', dlc: 'norman' },
  { id: 'ResilientVegetation' },
  { id: 'RobotServiceProtocols', dlc: 'alan' },
  { id: 'SafeMode' },
  { id: 'ServiceBots', notWith: 'alan' },
  { id: 'SoylentGreen' },
  { id: 'SpaceRehabilitation' },
  { id: 'SuperconductingComputing' },
  { id: 'Superfungus' },
  { id: 'SuperiorCables' },
  { id: 'SuperiorPipes' },
  { id: 'SustainedWorkload' },
  { id: 'ThePositronicBrain' },
  { id: 'VectorPump' },
  { id: 'Vocation-Oriented Society' },
  { id: 'WirelessPower' },
  { id: 'ZeroSpaceComputing' },
];

export interface BreakthroughPool {
  /** Identifies the DLC combination, e.g. "norman,alan" or "none" */
  key: string;
  dlcs: readonly Dlc[];
  /** Everything the game shuffles, in its order */
  techs: readonly string[];
  /** The techs a surface anomaly can offer */
  offered: ReadonlySet<string>;
  /** Positions in `techs` of those never offered (the fast search works on positions) */
  excluded: ReadonlySet<number>;
}

function createPool(dlcs: readonly Dlc[]): BreakthroughPool {
  const shuffled = TECHS.filter((t) => !t.dlc || dlcs.includes(t.dlc));
  const isOffered = (t: Tech) => !t.underground && !(t.notWith && dlcs.includes(t.notWith));
  return {
    key: dlcs.join(',') || 'none',
    dlcs,
    techs: shuffled.map((t) => t.id),
    offered: new Set(shuffled.filter(isOffered).map((t) => t.id)),
    excluded: new Set(shuffled.flatMap((t, i) => (isOffered(t) ? [] : [i]))),
  };
}

/** One pool per DLC combination; the last one has every DLC */
export const POOLS: readonly BreakthroughPool[] = Array.from({ length: 2 ** DLCS.length }, (_, n) =>
  createPool(DLCS.filter((_dlc, bit) => n & (1 << bit)).map((d) => d.id)),
);

export const ALL_DLCS_POOL = POOLS.at(-1)!;

/** The pool for a set of active DLCs. The same DLCs always give the same object. */
export const poolFor = (dlcs: readonly string[]): BreakthroughPool =>
  POOLS.find((p) => DLCS.every((d) => p.dlcs.includes(d.id) === dlcs.includes(d.id)))!;

/** The pool for a `key` ; unknown DLCs are ignored */
export const poolFromKey = (key: string): BreakthroughPool => poolFor(key.split(','));
