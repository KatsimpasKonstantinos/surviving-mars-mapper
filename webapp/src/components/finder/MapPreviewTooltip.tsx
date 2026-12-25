import type { CustomTooltipProps } from 'ag-grid-react';
import { useTranslate } from '../../i18n';
import { getMapImageSrc } from '../../helper/MapPreview';

/**
 * Map template preview for the Map ID column. Rendered by the grid's tooltip
 * layer, so it is never clipped by the header or covered by neighbouring rows.
 */
export default function MapPreviewTooltip({ value }: CustomTooltipProps<unknown, string>) {
  const t = useTranslate();
  if (!value) return null;
  return (
    <div className="map-preview-tooltip">
      <img src={getMapImageSrc(value)} alt={t('Map template {id}', { id: value })} />
      <span>{value}</span>
    </div>
  );
}
