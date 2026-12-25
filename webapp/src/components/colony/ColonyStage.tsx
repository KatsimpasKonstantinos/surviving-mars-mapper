import { lazy, Suspense, useMemo } from 'react';
import type { Colony } from '../../hooks/useColony';
import { sectorAt } from '../../helper/sectors';
import { useTranslate } from '../../i18n';
import type { Text } from '../../i18n/de';
import Loading from '../Loading';
import type { Pin, TerrainView } from './ColonyTerrain';
import { nameOfOne, type Layer } from './finds';
import './ColonyStage.css';

// Three.js stays out of the main bundle
const ColonyTerrain = lazy(() => import('./ColonyTerrain'));

const GRADES: readonly Text[] = [
  'Very low grade',
  'Low grade',
  'Average grade',
  'High grade',
  'Very high grade',
];

interface ColonyStageProps {
  colony: Colony;
  view: TerrainView;
  /** On the way from or to the planet */
  isMoving: boolean;
  /** On the way back */
  isLeaving: boolean;
}

/** The colony map of a site, shown in place of the planet */
export default function ColonyStage({ colony, view, ...way }: ColonyStageProps) {
  const t = useTranslate();
  const { template, shown, failed, landscape, chosen, pointed } = colony;

  const pins = useMemo(() => {
    if (!shown) return [];
    const finds = shown.finds.map((find, i): Pin => {
      const { x, y, kind, deep, amount, grade, rocks } = find;
      const name = t(nameOfOne(kind)) + (rocks && rocks > 1 ? ` × ${rocks}` : '');
      const label = deep ? t('{name} (deep)', { name }) : name;
      const facts = [amount && t.number(amount), grade && t(GRADES[grade - 1])];
      return {
        x,
        y,
        key: `${kind} ${i}`,
        layer: kind,
        sector: sectorAt(find),
        deep,
        scale: rocks && Math.min(0.55 + 0.1 * Math.log2(rocks), 0.9),
        label: [label, ...facts].filter(Boolean).join(' · '),
      };
    });
    const cold = shown.coldAreas.map(({ x, y }, i): Pin => ({
      x,
      y,
      key: `ColdArea ${i}`,
      layer: 'ColdArea',
      deep: false,
      label: t(nameOfOne('ColdArea')),
    }));
    return [...cold, ...finds];
  }, [shown, t]);

  // What was not chosen still shows up while the pointer is on it in the list
  const isShown = (layer: Layer) => !chosen.length || chosen.includes(layer) || layer === pointed;
  const loading = (
    <div className="colony-message">
      <Loading />
    </div>
  );

  return (
    <div className="colony-stage">
      {template && shown ? (
        <Suspense fallback={loading}>
          <ColonyTerrain
            key={template.id}
            template={template}
            pins={pins.filter(({ layer }) => isShown(layer))}
            coldAreas={isShown('ColdArea') ? shown.coldAreas : []}
            pointed={pointed}
            view={view}
            {...way}
          />
        </Suspense>
      ) : failed ? (
        <p className="colony-message" role="alert">
          {t('The map could not be loaded.')}
        </p>
      ) : (
        loading
      )}
      {template && shown && view === '3d' && landscape !== 'finished' && (
        <p className="colony-note" role="status">
          {landscape === 'building'
            ? t('Building the landscape…')
            : t('Only the base of the map: its mountains and craters could not be built.')}
        </p>
      )}
    </div>
  );
}
