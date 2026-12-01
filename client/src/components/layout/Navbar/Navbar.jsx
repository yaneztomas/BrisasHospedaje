import { useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { SITE_INFO } from '@/data/fallbackData';
import { useScrolled } from '@/hooks/useScrolled';
import { useSmoothScroll } from '@/hooks/useSmoothScroll';
import './Navbar.css';

const NAV_ITEMS = [
  { label: 'Inicio', hash: '#inicio' },
  { label: 'El Lugar', hash: '#nosotros' },
  { label: 'Ubicaciones', hash: '#cabanas' },
  { label: 'Servicios', hash: '#servicios' },
  { label: 'Valoraciones', hash: '#valoraciones' },
  { label: 'Galería', hash: '#galeria' },
];

export function Navbar() {
  const [menuOpen, setMenuOpen] = useState(false);
  const scrolled = useScrolled(40);
  const smoothScroll = useSmoothScroll();
  const location = useLocation();
  const navigate = useNavigate();

  const handleHashClick = (e, hash) => {
    e.preventDefault();
    setMenuOpen(false);
    if (location.pathname === '/') {
      smoothScroll(hash);
    } else {
      navigate(`/${hash}`);
    }
  };

  return (
    <nav className={`navbar${scrolled ? ' scrolled' : ''}`} id="navbar">
      <div className="container">
        <a
          href="#inicio"
          className="navbar-brand"
          onClick={(e) => handleHashClick(e, '#inicio')}
        >
          <img
            src="/img/logo.webp"
            alt={`Logo ${SITE_INFO.name}`}
            className="brand-logo-img"
            width="48"
            height="48"
            decoding="async"
          />
          <div className="brand-text-wrap">
            <span className="brand-title">{SITE_INFO.brandTitle}</span>
            <span className="brand-subtitle">{SITE_INFO.brandSubtitle}</span>
          </div>
        </a>

        <button
          type="button"
          className={`nav-toggle${menuOpen ? ' open' : ''}`}
          id="navToggle"
          aria-label="Abrir menú de navegación"
          aria-expanded={menuOpen}
          onClick={() => setMenuOpen((prev) => !prev)}
        >
          <span />
          <span />
          <span />
        </button>

        <ul className={`nav-links${menuOpen ? ' active' : ''}`} id="navLinks">
          {NAV_ITEMS.map((item) => (
            <li key={item.hash}>
              <a href={item.hash} onClick={(e) => handleHashClick(e, item.hash)}>
                {item.label}
              </a>
            </li>
          ))}
          <li>
            <Link
              to="/reservar"
              className="btn-nav-reserve"
              onClick={() => setMenuOpen(false)}
            >
              Agendar Ahora
            </Link>
          </li>
        </ul>
      </div>
    </nav>
  );
}
