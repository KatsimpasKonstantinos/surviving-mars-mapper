import type { Text } from '../../i18n/de';
import type { FindKind } from '../../data/colonyMaps';
import Breakthrough from '../../assets/MapSigns/Breakthrough.webp';
import ColdArea from '../../assets/MapSigns/ColdArea.webp';
import Concrete from '../../assets/MapSigns/Concrete.webp';
import Event from '../../assets/MapSigns/Event.webp';
import FreeTech from '../../assets/MapSigns/FreeTech.webp';
import Metals from '../../assets/MapSigns/Metals.webp';
import PreciousMetals from '../../assets/MapSigns/PreciousMetals.webp';
import ResearchSite from '../../assets/MapSigns/ResearchSite.webp';
import SurfaceMetals from '../../assets/MapSigns/SurfaceMetals.webp';
import SurfacePolymers from '../../assets/MapSigns/SurfacePolymers.webp';
import TechUnlock from '../../assets/MapSigns/TechUnlock.webp';
import Vista from '../../assets/MapSigns/Vista.webp';
import Water from '../../assets/MapSigns/Water.webp';

/** Everything that can be shown on a colony map */
export type Layer = FindKind | 'ColdArea';

interface LayerInfo {
  /** Of all of them */
  label: Text;
  /** Of one of them, if that is not the same */
  single?: Text;
  /** The game's own sign (Data-extraction/map_signs.py) */
  sign: string;
}

/** In the order of the list: anomalies, deposits, and what lies on the surface */
export const LAYERS: Record<Layer, LayerInfo> = {
  Breakthrough: { label: 'Breakthroughs', single: 'Breakthrough', sign: Breakthrough },
  TechUnlock: { label: 'Tech unlocks', single: 'Tech unlock', sign: TechUnlock },
  FreeTech: { label: 'Research boosts', single: 'Research boost', sign: FreeTech },
  Event: { label: 'Events', single: 'Event', sign: Event },
  Metals: { label: 'Metals', sign: Metals },
  PreciousMetals: { label: 'Rare Metals', sign: PreciousMetals },
  Water: { label: 'Water', sign: Water },
  Concrete: { label: 'Concrete', sign: Concrete },
  SurfaceMetals: { label: 'Surface metals', sign: SurfaceMetals },
  SurfacePolymers: { label: 'Surface polymers', sign: SurfacePolymers },
  Vista: { label: 'Vistas', single: 'Vista', sign: Vista },
  ResearchSite: { label: 'Research sites', single: 'Research site', sign: ResearchSite },
  ColdArea: { label: 'Cold areas', single: 'Cold area', sign: ColdArea },
};

export const nameOfOne = (layer: Layer) => LAYERS[layer].single ?? LAYERS[layer].label;
