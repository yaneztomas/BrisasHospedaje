import { Link } from 'react-router-dom';
import { SITE_INFO } from '@/data/fallbackData';
import { useSmoothScroll } from '@/hooks/useSmoothScroll';
import './Hero.css';

export function Hero() {
  const smoothScroll = useSmoothScroll();

  const handleAnchor = (e, targetId) => {
    e.preventDefault();
    smoothScroll(targetId);
  };

  return (
    <header className="hero-panoramic" id="inicio">
      <div className="container">
        <div className="hero-brand-emblem">
          <img
            src="/img/logo.webp"
            alt={`Logo ${SITE_INFO.name}`}
            className="hero-logo-img"
            width="120"
            height="120"
            fetchPriority="high"
            decoding="async"
          />
        </div>

        <h1 className="hero-title">
          Cabañas <span className="highlight">Brisas Quisqueñas</span>
        </h1>

        <p className="hero-subtitle">
          Tu refugio frente al océano para descansar y renovarte
        </p>

        <div className="hero-actions">
          <a
            href="#cabanas"
            className="btn-secondary-hero"
            onClick={(e) => handleAnchor(e, '#cabanas')}
          >
            Ver cabañas
          </a>
          <Link to="/reservar" className="btn-primary-hero">
            Consultar Disponibilidad
          </Link>
        </div>
      </div>

      <a
        href="#nosotros"
        className="hero-scroll-btn"
        aria-label="Bajar a la sección sobre el lugar"
        onClick={(e) => handleAnchor(e, '#nosotros')}
      >
        <span>Descubrir</span>
        <div className="scroll-arrow" />
      </a>
    </header>
  );
}
