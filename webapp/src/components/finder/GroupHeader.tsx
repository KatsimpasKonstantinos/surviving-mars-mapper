import { useEffect, useState } from 'react';
import type { CustomHeaderGroupProps } from 'ag-grid-react';
import { useTranslate } from '../../i18n';

/** Heading above several columns: a click shows all of them, or only the first one again */
export default function GroupHeader({
  displayName,
  columnGroup,
  setExpanded,
}: CustomHeaderGroupProps) {
  const t = useTranslate();
  const [group] = useState(() => columnGroup.getProvidedColumnGroup());
  const [isOpen, setOpen] = useState(() => group.isExpanded());
  useEffect(() => {
    const update = () => setOpen(group.isExpanded());
    group.addEventListener('expandedChanged', update);
    return () => group.removeEventListener('expandedChanged', update);
  }, [group]);

  return (
    <button
      type="button"
      className="group-header"
      aria-expanded={isOpen}
      title={t(isOpen ? 'Show fewer columns' : 'Show single columns')}
      onClick={() => setExpanded(!isOpen)}
    >
      {displayName}
      <svg viewBox="0 0 24 24" aria-hidden="true">
        <path d="m9 6 6 6-6 6" />
      </svg>
    </button>
  );
}
