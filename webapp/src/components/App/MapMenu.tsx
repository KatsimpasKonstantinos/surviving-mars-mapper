import { useRef, useState, type ReactNode } from 'react';
import { useDismiss } from '../../hooks/useDismiss';
import './MapMenu.css';

interface MapMenuProps {
  /** In front of the name */
  sign: ReactNode;
  /** What is chosen, or what can be chosen */
  name: string;
  /** In place of the sign and the name on a small map. Without it, there is only the sign. */
  shortName?: string;
  isActive: boolean;
  /** Of the panel, for screen readers */
  label: string;
  children: (close: () => void) => ReactNode;
}

/** Button above the map that opens a panel with choices */
export default function MapMenu({
  sign,
  name,
  shortName,
  isActive,
  label,
  children,
}: MapMenuProps) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const close = () => setOpen(false);
  useDismiss(rootRef, open, close);

  return (
    <div className="map-menu" ref={rootRef}>
      <button
        type="button"
        className={`map-menu-button${isActive ? ' is-active' : ''}`}
        aria-haspopup="true"
        aria-expanded={open}
        aria-label={name}
        onClick={() => setOpen((o) => !o)}
      >
        {sign}
        <span className="map-menu-name">{name}</span>
        {shortName && <span className="map-menu-short-name">{shortName}</span>}
        <svg className="map-menu-chevron" viewBox="0 0 24 24" aria-hidden="true">
          <path d="m6 9 6 6 6-6" />
        </svg>
      </button>

      {open && (
        <div className="map-menu-panel" role="menu" aria-label={label}>
          {children(close)}
        </div>
      )}
    </div>
  );
}
