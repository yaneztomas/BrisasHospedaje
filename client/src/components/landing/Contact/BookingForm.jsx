import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useBookingPrefill } from '@/context/BookingPrefillContext';
import { SITE_INFO } from '@/data/fallbackData';
import { useLocations } from '@/hooks/useLocations';
import { buildWhatsAppUrl } from '@/utils/whatsapp';
import './BookingForm.css';

export function BookingForm() {
  const { accommodations } = useLocations();
  const { selectedSlug, selectedLabel } = useBookingPrefill();

  const [formState, setFormState] = useState({
    nombre: '',
    email: '',
    telefono: '',
    cabana: selectedLabel || 'Cualquiera disponible',
    fechaEntrada: '',
    fechaSalida: '',
    mensaje: '',
  });
  const [submitting, setSubmitting] = useState(false);
  const [feedback, setFeedback] = useState('');

  useEffect(() => {
    if (selectedLabel) {
      setFormState((prev) => ({ ...prev, cabana: selectedLabel }));
    }
  }, [selectedLabel]);

  const handleChange = (e) => {
    const { name, value } = e.target;
    setFormState((prev) => ({ ...prev, [name]: value }));
  };

  const handleSubmit = (e) => {
    e.preventDefault();
    setSubmitting(true);
    setFeedback('');

    const entrada = formState.fechaEntrada || 'Por definir';
    const salida = formState.fechaSalida || 'Por definir';
    const messageLines = [
      '¡Hola Cabañas Brisas Quisqueñas!',
      'Quisiera cotizar/agendar una estadía:',
      `• Nombre: ${formState.nombre}`,
      `• Cabaña: ${formState.cabana}`,
      `• Llegada: ${entrada}`,
      `• Salida: ${salida}`,
      `• Teléfono: ${formState.telefono}`,
      `• Email: ${formState.email}`,
    ];
    if (formState.mensaje) {
      messageLines.push(`• Mensaje: ${formState.mensaje}`);
    }

    const waUrl = buildWhatsAppUrl(messageLines.join('\n'), SITE_INFO.whatsapp);

    window.setTimeout(() => {
      window.open(waUrl, '_blank', 'noopener,noreferrer');
      setFeedback(
        `¡Muchas gracias! Tu solicitud ha sido preparada para WhatsApp (${SITE_INFO.phone}).`
      );
      setFormState({
        nombre: '',
        email: '',
        telefono: '',
        cabana: 'Cualquiera disponible',
        fechaEntrada: '',
        fechaSalida: '',
        mensaje: '',
      });
      setSubmitting(false);
    }, 300);
  };

  const matchedAcc = accommodations.find(
    (a) =>
      a.legacySelectValue === formState.cabana ||
      a.name === formState.cabana ||
      a.slug === selectedSlug
  );
  const wizardParams = new URLSearchParams();
  if (formState.fechaEntrada) wizardParams.set('checkIn', formState.fechaEntrada);
  if (formState.fechaSalida) wizardParams.set('checkOut', formState.fechaSalida);
  const wizardQs = wizardParams.toString() ? `?${wizardParams.toString()}` : '';
  const wizardPath = matchedAcc ? `/reservar/${matchedAcc.slug}${wizardQs}` : `/reservar${wizardQs}`;

  return (
    <div className="booking-form-card">
      <h3>Solicitar Cotización</h3>
      <p className="form-subtitle">
        Completa los datos y te enviaremos la disponibilidad de inmediato.
      </p>

      <form id="contactForm" onSubmit={handleSubmit}>
        <div className="form-row">
          <div className="form-group">
            <label htmlFor="nombre">Nombre y Apellido *</label>
            <input
              type="text"
              id="nombre"
              name="nombre"
              placeholder="Ej: Marcela Gómez"
              value={formState.nombre}
              onChange={handleChange}
              required
            />
          </div>
          <div className="form-group">
            <label htmlFor="email">Email *</label>
            <input
              type="email"
              id="email"
              name="email"
              placeholder="correo@ejemplo.com"
              value={formState.email}
              onChange={handleChange}
              required
            />
          </div>
        </div>

        <div className="form-row">
          <div className="form-group">
            <label htmlFor="telefono">Teléfono / WhatsApp *</label>
            <input
              type="tel"
              id="telefono"
              name="telefono"
              placeholder="+56 9 1234 5678"
              value={formState.telefono}
              onChange={handleChange}
              required
            />
          </div>
          <div className="form-group">
            <label htmlFor="cabanaSelect">Alojamiento de Preferencia</label>
            <select
              id="cabanaSelect"
              name="cabana"
              value={formState.cabana}
              onChange={handleChange}
            >
              <option value="Cualquiera disponible">Cualquiera disponible</option>
              {accommodations.map((acc) => {
                const value = acc.legacySelectValue || acc.name;
                return (
                  <option key={acc.slug} value={value}>
                    {value}
                  </option>
                );
              })}
            </select>
          </div>
        </div>

        <div className="form-row">
          <div className="form-group">
            <label htmlFor="fechaEntrada">Fecha de Llegada</label>
            <input
              type="date"
              id="fechaEntrada"
              name="fechaEntrada"
              value={formState.fechaEntrada}
              onChange={handleChange}
            />
          </div>
          <div className="form-group">
            <label htmlFor="fechaSalida">Fecha de Salida</label>
            <input
              type="date"
              id="fechaSalida"
              name="fechaSalida"
              value={formState.fechaSalida}
              onChange={handleChange}
            />
          </div>
        </div>

        <div className="form-group">
          <label htmlFor="mensaje">Comentarios o número de personas</label>
          <textarea
            id="mensaje"
            name="mensaje"
            placeholder="¿Cuántas personas viajan? ¿Deseas agregar uso de tinaja? Cuéntanos aquí..."
            value={formState.mensaje}
            onChange={handleChange}
          />
        </div>

        <button type="submit" className="btn-form-submit" disabled={submitting}>
          {submitting ? 'Enviando...' : 'Enviar Solicitud de Reserva'}
        </button>

        {feedback && (
          <p className="form-feedback-ok" role="status">
            {feedback}
          </p>
        )}

        <p className="form-wizard-link-wrap">
          ¿Prefieres agendar en línea con calendario y confirmación inmediata?{' '}
          <Link to={wizardPath} className="form-wizard-link">
            Ir al módulo de agendamiento
          </Link>
        </p>
      </form>
    </div>
  );
}
