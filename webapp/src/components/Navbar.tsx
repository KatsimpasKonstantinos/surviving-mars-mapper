import { useEffect, useState, useRef } from 'react';
import { Link, useLocation } from 'react-router';
import DarkModeToggle from './DarkModeToggle';
import { useTranslate } from '../i18n';
import DlcSelector from './DlcSelector';
import LanguageToggle from './LanguageToggle';
import type { coordinateString } from '../types';
import { breakthroughUrl, mapUrl, readPath } from '../helper/urls';
import { usePool } from '../data/dlc';
import { useCompareSites } from '../data/compare';
import { readStorage, writeStorage } from '../data/store';
import { useDismiss } from '../hooks/useDismiss';
import './Navbar.css';

/** Also read by the inline script in index.html, to apply the theme before first paint */
const THEME_KEY = 'theme';

interface NavbarProps {
  coordString: coordinateString | null;
}

function Navbar({ coordString }: NavbarProps) {
  const t = useTranslate();
  const pool = usePool();
  const { page } = readPath(useLocation().pathname);
  // The colony map is a part of the map page
  const currentPage = page === 'colony' ? 'map' : page;
  // The pages about one site open with the selected one
  const navItems = [
    { page: 'map', to: mapUrl(coordString), label: 'Map' },
    { page: 'finder', to: '/finder', label: 'Finder' },
    { page: 'compare', to: '/compare', label: 'Compare' },
    { page: 'breakthrough', to: breakthroughUrl(coordString, pool), label: 'Breakthroughs' },
    { page: 'faq', to: '/faq', label: 'FAQ' },
  ] as const;
  const compareCount = useCompareSites().length;
  const [isLightMode, setIsLightMode] = useState(() => readStorage(THEME_KEY) === 'light');

  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false);

  const navRef = useRef<HTMLElement | null>(null);
  useDismiss(navRef, isMobileMenuOpen, () => setIsMobileMenuOpen(false));

  useEffect(() => {
    const root = document.documentElement;
    root.classList.toggle('light', isLightMode);
    writeStorage(THEME_KEY, isLightMode ? 'light' : 'dark');
    // Browsers on phones colour their own bar like this
    document
      .querySelector('meta[name="theme-color"]')
      ?.setAttribute('content', getComputedStyle(root).backgroundColor);
  }, [isLightMode]);

  const closeMobileMenu = () => setIsMobileMenuOpen(false);

  return (
    <header className="navbar-wrapper">
      <nav className="navbar" ref={navRef}>
        <div className="navbar-header">
          <Link to={mapUrl(coordString)} className="navbar-logo" onClick={closeMobileMenu}>
            <span className="navbar-title">Surviving Mars Mapper</span>
          </Link>

          <DlcSelector onOpen={closeMobileMenu} />

          <button
            className="hamburger-btn"
            onClick={() => setIsMobileMenuOpen(!isMobileMenuOpen)}
            aria-label={t('Toggle navigation menu')}
            aria-expanded={isMobileMenuOpen}
            aria-controls="navbar-menu"
          >
            <svg viewBox="0 0 24 24" width="28" height="28" fill="currentColor">
              <path d="M3 6h18v2H3V6zm0 5h18v2H3v-2zm0 5h18v2H3v-2z" />
            </svg>
          </button>
        </div>

        <div id="navbar-menu" className={`right-section ${isMobileMenuOpen ? 'open' : ''}`}>
          {navItems.map(({ page, to, label }) => (
            <Link
              key={page}
              to={to}
              className={`nav-button ${page === currentPage ? 'active' : ''}`}
              aria-current={page === currentPage ? 'page' : undefined}
              onClick={closeMobileMenu}
            >
              {t(label)}
              {page === 'compare' && compareCount > 0 && (
                <span className="nav-badge" aria-label={t('{n} pinned', { n: compareCount })}>
                  {compareCount}
                </span>
              )}
            </Link>
          ))}

          <a
            className="nav-button"
            href="https://konsti.zip/"
            target="_blank"
            rel="noopener noreferrer"
            onClick={closeMobileMenu}
          >
            {t('Other Projects')}
          </a>

          <div className="navbar-settings">
            <LanguageToggle />
            <DarkModeToggle checked={isLightMode} onChange={() => setIsLightMode(!isLightMode)} />
          </div>
        </div>
      </nav>
    </header>
  );
}

export default Navbar;
