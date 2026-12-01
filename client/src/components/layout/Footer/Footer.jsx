import { Link, useLocation, useNavigate } from 'react-router-dom';
import { SITE_INFO } from '@/data/fallbackData';
import { useSmoothScroll } from '@/hooks/useSmoothScroll';
import { buildWhatsAppUrl } from '@/utils/whatsapp';
import './Footer.css';

const NAV_LINKS = [
  { label: 'Inicio', hash: '#inicio' },
  { label: 'Pagar en Línea', to: '/reservar' },
  { label: 'El Lugar', hash: '#nosotros' },
  { label: 'Ubicaciones', hash: '#cabanas' },
  { label: 'Servicios', hash: '#servicios' },
  { label: 'Valoraciones', hash: '#valoraciones' },
  { label: 'Galería', hash: '#galeria' },
];

export function Footer() {
  const smoothScroll = useSmoothScroll();
  const location = useLocation();
  const navigate = useNavigate();

  const handleHashNav = (e, hash) => {
    e.preventDefault();
    if (location.pathname === '/') {
      const found = smoothScroll(hash);
      if (!found) {
        navigate(`/${hash}`);
      } else {
        window.history.replaceState(null, '', hash);
        window.dispatchEvent(new HashChangeEvent('hashchange'));
      }
    } else {
      navigate(`/${hash}`);
    }
  };

  const whatsappReserveUrl = buildWhatsAppUrl(
    'Hola! Quisiera agendar en Cabañas Brisas Quisqueñas',
    SITE_INFO.whatsapp
  );

  return (
    <footer className="footer">
      <div className="container">
        <div className="footer-top-grid">
          <div className="footer-brand-wrap">
            <img
              src="/img/logo.webp"
              alt={`Logo ${SITE_INFO.name}`}
              width="70"
              height="70"
              loading="lazy"
              decoding="async"
            />
            <p className="footer-brand-title">{SITE_INFO.brandTitle}</p>
            <p>
              Tu escape perfecto frente al mar en el litoral de Chile. Cabañas y casa
              independiente pensadas para tu descanso, rodeadas de naturaleza, piscina y tinaja
              caliente.
            </p>
          </div>

          <div className="footer-col">
            <h2 className="footer-col-title">Navegación</h2>
            <ul>
              {NAV_LINKS.map((item) => (
                <li key={item.to || item.hash}>
                  {item.to ? (
                    <Link to={item.to}>{item.label}</Link>
                  ) : (
                    <a href={item.hash} onClick={(e) => handleHashNav(e, item.hash)}>
                      {item.label}
                    </a>
                  )}
                </li>
              ))}
            </ul>
          </div>

          <div className="footer-col">
            <h2 className="footer-col-title">Contacto</h2>
            <ul>
              <li>
                <a href={SITE_INFO.mapsUrl} target="_blank" rel="noopener noreferrer">
                  {SITE_INFO.shortAddress}
                </a>
              </li>
              <li>
                <a href={whatsappReserveUrl} target="_blank" rel="noopener noreferrer">
                  {SITE_INFO.phone}
                </a>
              </li>
              <li>
                <a href={`mailto:${SITE_INFO.email}`}>{SITE_INFO.email}</a>
              </li>
            </ul>
          </div>
        </div>

        <div className="footer-bottom-bar">
          <p>© 2026 {SITE_INFO.name}. Todos los derechos reservados.</p>
          <Link to="/admin" className="footer-admin-link">
            Panel Admin
          </Link>
        </div>
      </div>
    </footer>
  );
}
