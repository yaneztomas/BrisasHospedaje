import { Link, useLocation, useNavigate } from 'react-router-dom';
import { SITE_INFO } from '@/data/fallbackData';
import { useLocations } from '@/hooks/useLocations';
import { useSmoothScroll } from '@/hooks/useSmoothScroll';
import { buildWhatsAppUrl } from '@/utils/whatsapp';
import './Footer.css';

const NAV_LINKS = [
  { label: 'Inicio', hash: '#inicio' },
  { label: 'El Lugar', hash: '#nosotros' },
  { label: 'Ubicaciones', hash: '#cabanas' },
  { label: 'Servicios', hash: '#servicios' },
  { label: 'Valoraciones', hash: '#valoraciones' },
  { label: 'Galería', hash: '#galeria' },
];

export function Footer() {
  const { accommodations } = useLocations();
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

  const cabins = accommodations.filter((a) => a.type === 'cabin');
  const house = accommodations.find((a) => a.type === 'house');

  return (
    <footer className="footer">
      <div className="container">
        <div className="footer-top-grid">
          <div className="footer-brand-wrap">
            <img src="/img/logo.webp" alt={`Logo ${SITE_INFO.name}`} />
            <h4>{SITE_INFO.brandTitle}</h4>
            <p>
              Tu escape perfecto frente al mar en el litoral de Chile. Cabañas y casa
              independiente pensadas para tu descanso, rodeadas de naturaleza, piscina y tinaja
              caliente.
            </p>
          </div>

          <div className="footer-col">
            <h5>Navegación</h5>
            <ul>
              {NAV_LINKS.map((item) => (
                <li key={item.hash}>
                  <a href={item.hash} onClick={(e) => handleHashNav(e, item.hash)}>
                    {item.label}
                  </a>
                </li>
              ))}
              <li>
                <Link to="/reservar">Agendar en Línea</Link>
              </li>
            </ul>
          </div>

          <div className="footer-col">
            <h5>Alojamientos</h5>
            <ul>
              {house && (
                <li>
                  <Link to={`/reservar/${house.slug}`}>Casa Independiente (10 pers.)</Link>
                </li>
              )}
              {cabins.map((cabin) => (
                <li key={cabin.slug}>
                  <Link to={`/reservar/${cabin.slug}`}>
                    {cabin.slug === 'cabana-sector-playa'
                      ? cabin.name
                      : cabin.name.replace(/^Cabaña\s+/i, '')}
                  </Link>
                </li>
              ))}
            </ul>
          </div>

          <div className="footer-col">
            <h5>Contacto</h5>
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
        </div>
      </div>
    </footer>
  );
}
