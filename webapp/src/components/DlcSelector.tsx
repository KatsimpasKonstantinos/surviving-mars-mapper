import { useRef, useState } from 'react';
import { ALL_DLCS_POOL, DLCS } from '../helper/breakthroughPool';
import { usePool } from '../data/dlc';
import { useTranslate } from '../i18n';
import { useDismiss } from '../hooks/useDismiss';
import { useToggleDlc } from '../hooks/useUrlSync';
import './DlcSelector.css';

/** Menu next to the logo for the player's DLCs, which decide the breakthroughs of a site. */
export default function DlcSelector({ onOpen }: { onOpen: () => void }) {
  const t = useTranslate();
  const pool = usePool();
  const toggle = useToggleDlc();
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement | null>(null);
  useDismiss(ref, open, () => setOpen(false));

  const active = pool.dlcs.length;
  const summary =
    pool === ALL_DLCS_POOL
      ? t('All')
      : active === 0
        ? t('None')
        : t('{n} of {total}', { n: active, total: DLCS.length });

  return (
    <div className="dlc-selector" ref={ref}>
      <button
        type="button"
        className="dlc-button"
        aria-expanded={open}
        aria-controls="dlc-menu"
        onClick={() => {
          if (!open) onOpen();
          setOpen(!open);
        }}
      >
        <span className="dlc-button-label">DLCs</span>
        <span className="dlc-button-value">{summary}</span>
        <svg className="dlc-chevron" viewBox="0 0 24 24" aria-hidden="true">
          <path d="m6 9 6 6 6-6" />
        </svg>
      </button>
      {open && (
        <fieldset id="dlc-menu" className="dlc-menu">
          <legend className="visually-hidden">{t('Your DLCs')}</legend>
          {DLCS.map(({ id, name }) => (
            <label key={id} className="dlc-option">
              <input type="checkbox" checked={pool.dlcs.includes(id)} onChange={() => toggle(id)} />
              {name}
            </label>
          ))}
          <p className="dlc-hint">{t('DLCs change the breakthrough order.')}</p>
        </fieldset>
      )}
    </div>
  );
}
