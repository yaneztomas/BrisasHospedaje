import { SITE_INFO } from '@/data/fallbackData';
import { buildWhatsAppUrl } from '@/utils/whatsapp';

export function ContactInfo() {
  const waUrl = buildWhatsAppUrl(
    'Hola! Quisiera consultar por disponibilidad para agendar en Cabañas Brisas Quisqueñas',
    SITE_INFO.whatsapp
  );

  return (
    <div className="contact-info-col">
      <h3>Hablemos de tus próximas vacaciones</h3>
      <p className="contact-intro-text">
        Si buscas una fecha especial, fin de semana largo o temporada de verano, contáctanos para
        coordinar tu reserva con atención directa de sus dueños.
      </p>

      <div className="contact-cards-list">
        <div className="contact-mini-card">
          <span className="contact-mini-icon">📍</span>
          <div className="contact-mini-details">
            <h4>Ubicación</h4>
            <p>
              <a
                href={SITE_INFO.mapsUrl}
                target="_blank"
                rel="noopener noreferrer"
                style={{ color: 'inherit', textDecoration: 'none' }}
              >
                <strong>{SITE_INFO.streetAddress}</strong>
                <br />
                <span>{SITE_INFO.cityRegion}</span>
              </a>
            </p>
          </div>
        </div>

        <div className="contact-mini-card">
          <span className="contact-mini-icon">📱</span>
          <div className="contact-mini-details">
            <h4>Teléfono &amp; WhatsApp para Agendar</h4>
            <p>
              <a href={waUrl} target="_blank" rel="noopener noreferrer">
                {SITE_INFO.phone}
              </a>
            </p>
          </div>
        </div>

        <div className="contact-mini-card">
          <span className="contact-mini-icon">✉️</span>
          <div className="contact-mini-details">
            <h4>Correo Electrónico</h4>
            <p>
              <a href={`mailto:${SITE_INFO.email}`}>{SITE_INFO.email}</a>
            </p>
          </div>
        </div>

        <div className="contact-mini-card">
          <span className="contact-mini-icon">⏰</span>
          <div className="contact-mini-details">
            <h4>Atención de Consultas</h4>
            <p>{SITE_INFO.hours}</p>
          </div>
        </div>
      </div>
    </div>
  );
}
