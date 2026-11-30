import { SITE_INFO } from '@/data/fallbackData';
import './LocationMap.css';

export function LocationMap() {
  return (
    <section className="map-embed-section" id="mapa">
      <div className="container">
        <div className="map-wrapper-card">
          <div className="map-header-info">
            <div>
              <h4>Ubicación {SITE_INFO.name}</h4>
              <p>{SITE_INFO.address}</p>
            </div>
            <a
              href={SITE_INFO.mapsUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="btn-open-map"
            >
              Abrir en Google Maps
            </a>
          </div>
          <div className="map-iframe-container">
            <iframe
              src={SITE_INFO.mapsEmbedUrl}
              width="100%"
              height="380"
              style={{ border: 0 }}
              allowFullScreen
              loading="lazy"
              referrerPolicy="no-referrer-when-downgrade"
              title={`Mapa de ubicación ${SITE_INFO.shortAddress}`}
            />
          </div>
        </div>
      </div>
    </section>
  );
}
