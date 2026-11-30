import { useEffect, useRef, useState } from 'react';
import { api } from '@/api/client';
import { SITE_INFO } from '@/data/fallbackData';
import { buildWhatsAppUrl } from '@/utils/whatsapp';
import styles from './WhatsAppChatBot.module.css';

const QUICK_REPLIES = [
  'Cabañas y precios',
  'Piscina, Tinaja y PetFriendly',
  '¿Cómo agendar?',
  'Ubicación y horarios',
  'Reportar incidencia',
];

const INCIDENT_CATEGORIES = [
  { value: 'agua_caliente', label: 'Agua caliente / Calefont' },
  { value: 'wifi_tv', label: 'WiFi / TV cable' },
  { value: 'acceso_llaves', label: 'Acceso / Llaves' },
  { value: 'limpieza', label: 'Limpieza / Equipamiento' },
  { value: 'reserva_pago', label: 'Reserva / Pago' },
  { value: 'otro', label: 'Otro inconveniente' },
];

const INITIAL_MESSAGES = [
  {
    id: 'welcome-1',
    role: 'bot',
    text: '¡Hola! Bienvenido al asistente de Cabañas Brisas Quisqueñas. Puedo ayudarte con cabañas y precios, Piscina, Tinaja y Servicio PetFriendly ($30.000), cómo agendar, ubicación u horarios, o reportar una incidencia.',
  },
];

const EMPTY_INCIDENT_FORM = {
  category: 'agua_caliente',
  fullName: '',
  phone: '',
  bookingCode: '',
  description: '',
};

export function WhatsAppChatBot({ isOpen, onClose }) {
  const [sessionToken, setSessionToken] = useState('');
  const [messages, setMessages] = useState(INITIAL_MESSAGES);
  const [inputValue, setInputValue] = useState('');
  const [sending, setSending] = useState(false);

  const [showIncidentForm, setShowIncidentForm] = useState(false);
  const [incidentForm, setIncidentForm] = useState(EMPTY_INCIDENT_FORM);
  const [incidentError, setIncidentError] = useState('');
  const [submittingIncident, setSubmittingIncident] = useState(false);
  const [incidentReceipt, setIncidentReceipt] = useState(null);

  const messagesEndRef = useRef(null);

  useEffect(() => {
    if (!isOpen) return undefined;
    const handleKey = (e) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [isOpen, onClose]);

  useEffect(() => {
    if (isOpen) {
      messagesEndRef.current?.scrollIntoView?.({ behavior: 'smooth', block: 'end' });
    }
  }, [isOpen, messages, showIncidentForm, incidentReceipt]);

  if (!isOpen) return null;

  const directWhatsappUrl = buildWhatsAppUrl(
    'Hola! Quisiera consultar por disponibilidad para agendar en Cabañas Brisas Quisqueñas',
    SITE_INFO.whatsapp
  );

  const handleSendText = async (rawText) => {
    const cleanText = String(rawText || '').trim();
    if (!cleanText || sending) return;

    const optimisticUserMsg = {
      id: `local-user-${Date.now()}`,
      role: 'user',
      text: cleanText,
    };
    setMessages((prev) => [...prev, optimisticUserMsg]);
    setSending(true);

    try {
      const res = await api.sendChatMessage({
        sessionToken: sessionToken || undefined,
        message: cleanText,
      });

      if (res?.sessionToken) {
        setSessionToken(res.sessionToken);
      }

      if (res?.reply) {
        setMessages((prev) => [...prev, res.reply]);
        if (res.reply.openIncidentForm === true) {
          setShowIncidentForm(true);
          setIncidentReceipt(null);
          setIncidentError('');
        }
      }
    } catch (err) {
      setMessages((prev) => [
        ...prev,
        {
          id: `local-err-${Date.now()}`,
          role: 'bot',
          text:
            err?.message ||
            'No pudimos procesar tu mensaje en este momento. Puedes escribirnos directamente por WhatsApp.',
        },
      ]);
    } finally {
      setSending(false);
    }
  };

  const handleFormSubmit = (e) => {
    e.preventDefault();
    if (!inputValue.trim()) return;
    const text = inputValue;
    setInputValue('');
    handleSendText(text);
  };

  const handleQuickReply = (label) => {
    if (label === 'Reportar incidencia') {
      setShowIncidentForm(true);
      setIncidentReceipt(null);
      setIncidentError('');
    }
    handleSendText(label);
  };

  const handleIncidentSubmit = async (e) => {
    e.preventDefault();
    setIncidentError('');

    const fullName = incidentForm.fullName.trim();
    const phone = incidentForm.phone.trim();
    const bookingCode = incidentForm.bookingCode.trim();
    const description = incidentForm.description.trim();

    if (fullName.length < 3) {
      setIncidentError('Ingresa tu nombre completo (mínimo 3 caracteres).');
      return;
    }
    if (phone.length < 8) {
      setIncidentError('Ingresa un teléfono o WhatsApp válido.');
      return;
    }
    if (description.length < 5) {
      setIncidentError('Describe brevemente el problema (mínimo 5 caracteres).');
      return;
    }

    setSubmittingIncident(true);
    try {
      const created = await api.createChatIncident({
        sessionToken: sessionToken || undefined,
        category: incidentForm.category,
        customerName: fullName,
        customerPhone: phone,
        fullName,
        phone,
        bookingCode: bookingCode || undefined,
        description,
      });

      const ticketInfo = created.ticket || created;
      const ticketCode = created.ticketCode || ticketInfo.ticketCode;

      const categoryLabel =
        created.categoryLabel ||
        INCIDENT_CATEGORIES.find((c) => c.value === incidentForm.category)?.label ||
        incidentForm.category;

      const fallbackWaUrl = buildWhatsAppUrl(
        [
          `Reporte de Incidencia ${ticketCode}`,
          `• Categoría: ${categoryLabel}`,
          `• Nombre: ${fullName}`,
          `• Teléfono: ${phone}`,
          `• Código de reserva: ${bookingCode || 'No especificado'}`,
          `• Descripción: ${description}`,
        ].join('\n'),
        SITE_INFO.whatsapp
      );

      setIncidentReceipt({
        ...ticketInfo,
        ticketCode,
        ownerEmail: created.ownerEmail || created.email?.toEmail || SITE_INFO.email,
        whatsappUrl: created.whatsappUrl || fallbackWaUrl,
      });
      setShowIncidentForm(false);
      setIncidentForm(EMPTY_INCIDENT_FORM);

      setMessages((prev) => [
        ...prev,
        {
          id: `bot-inc-${Date.now()}`,
          role: 'bot',
          text: `Tu reporte fue registrado con el ticket ${ticketCode}. Confirmamos que el dueño fue notificado automáticamente.`,
        },
      ]);
    } catch (err) {
      setIncidentError(
        err?.message || 'No pudimos registrar la incidencia. Intenta nuevamente o usa WhatsApp directo.'
      );
    } finally {
      setSubmittingIncident(false);
    }
  };

  return (
    <section
      className={styles.chatPanel}
      role="dialog"
      aria-label="Asistente Brisas Quisqueñas"
    >
      <header className={styles.chatHeader}>
        <div className={styles.headerIdentity}>
          <img
            src="/img/logo.webp"
            alt="Logo Brisas Quisqueñas"
            className={styles.headerLogo}
          />
          <div>
            <h2 className={styles.headerTitle}>Asistente Brisas Quisqueñas</h2>
            <p className={styles.headerSubtitle}>Consultas e incidencias • WhatsApp</p>
          </div>
        </div>

        <div className={styles.headerActions}>
          <a
            href={directWhatsappUrl}
            target="_blank"
            rel="noopener noreferrer"
            className={styles.directWhatsappLink}
          >
            WhatsApp directo
          </a>
          <button
            type="button"
            className={styles.closeBtn}
            aria-label="Cerrar chat"
            onClick={onClose}
          >
            &times;
          </button>
        </div>
      </header>

      <div className={styles.chatBody} aria-live="polite">
        {messages.map((msg) => (
          <div
            key={msg.id}
            className={`${styles.msgRow} ${
              msg.role === 'user' ? styles.msgRowUser : styles.msgRowBot
            }`}
          >
            <div
              className={`${styles.msgBubble} ${
                msg.role === 'user' ? styles.msgBubbleUser : styles.msgBubbleBot
              }`}
            >
              {msg.text}
            </div>
          </div>
        ))}

        {showIncidentForm && (
          <form className={styles.incidentCard} onSubmit={handleIncidentSubmit} noValidate>
            <h3 className={styles.incidentTitle}>Registrar Incidencia</h3>

            <div className={styles.incidentField}>
              <label htmlFor="chat-inc-category">Categoría *</label>
              <select
                id="chat-inc-category"
                name="category"
                value={incidentForm.category}
                onChange={(e) =>
                  setIncidentForm((prev) => ({ ...prev, category: e.target.value }))
                }
              >
                {INCIDENT_CATEGORIES.map((cat) => (
                  <option key={cat.value} value={cat.value}>
                    {cat.label}
                  </option>
                ))}
              </select>
            </div>

            <div className={styles.incidentField}>
              <label htmlFor="chat-inc-name">Nombre completo *</label>
              <input
                id="chat-inc-name"
                name="fullName"
                type="text"
                placeholder="Ej: Marcela Gómez"
                value={incidentForm.fullName}
                onChange={(e) =>
                  setIncidentForm((prev) => ({ ...prev, fullName: e.target.value }))
                }
                required
              />
            </div>

            <div className={styles.incidentField}>
              <label htmlFor="chat-inc-phone">Teléfono / WhatsApp *</label>
              <input
                id="chat-inc-phone"
                name="phone"
                type="tel"
                placeholder="+56 9 1234 5678"
                value={incidentForm.phone}
                onChange={(e) =>
                  setIncidentForm((prev) => ({ ...prev, phone: e.target.value }))
                }
                required
              />
            </div>

            <div className={styles.incidentField}>
              <label htmlFor="chat-inc-code">Código de reserva (opcional)</label>
              <input
                id="chat-inc-code"
                name="bookingCode"
                type="text"
                placeholder="Ej: BQ-7K3M9P"
                value={incidentForm.bookingCode}
                onChange={(e) =>
                  setIncidentForm((prev) => ({ ...prev, bookingCode: e.target.value }))
                }
              />
            </div>

            <div className={styles.incidentField}>
              <label htmlFor="chat-inc-desc">Descripción *</label>
              <textarea
                id="chat-inc-desc"
                name="description"
                rows={2}
                placeholder="Describe qué ocurrió y en qué cabaña o casa..."
                value={incidentForm.description}
                onChange={(e) =>
                  setIncidentForm((prev) => ({ ...prev, description: e.target.value }))
                }
                required
              />
            </div>

            {incidentError && (
              <div className={styles.incidentError} role="alert">
                {incidentError}
              </div>
            )}

            <div className={styles.incidentActions}>
              <button
                type="button"
                className={styles.incidentCancelBtn}
                disabled={submittingIncident}
                onClick={() => setShowIncidentForm(false)}
              >
                Cancelar
              </button>
              <button
                type="submit"
                className={styles.incidentSubmitBtn}
                disabled={submittingIncident}
              >
                {submittingIncident ? 'Enviando...' : 'Enviar Reporte'}
              </button>
            </div>
          </form>
        )}

        {incidentReceipt && (
          <div className={styles.receiptCard} role="status">
            <div className={styles.receiptTicketRow}>
              <strong>Incidencia Registrada</strong>
              <span className={styles.receiptTicketBadge} data-testid="incident-ticket">
                {incidentReceipt.ticketCode}
              </span>
            </div>
            <p className={styles.receiptSubtext}>
              Confirmamos la notificación al dueño ({incidentReceipt.ownerEmail || SITE_INFO.email}
              ). Si necesitas atención inmediata, puedes enviar el reporte directo por WhatsApp:
            </p>
            <a
              href={incidentReceipt.whatsappUrl}
              target="_blank"
              rel="noopener noreferrer"
              className={styles.whatsappReportBtn}
            >
              Enviar reporte por WhatsApp
            </a>
          </div>
        )}

        <div ref={messagesEndRef} />
      </div>

      <div className={styles.quickRepliesWrap}>
        {QUICK_REPLIES.map((label) => (
          <button
            key={label}
            type="button"
            disabled={sending}
            className={`${styles.quickReplyBtn} ${
              label === 'Reportar incidencia' ? styles.quickReplyIncident : ''
            }`}
            onClick={() => handleQuickReply(label)}
          >
            {label}
          </button>
        ))}
      </div>

      <form className={styles.inputBar} onSubmit={handleFormSubmit}>
        <input
          type="text"
          className={styles.textInput}
          placeholder="Escribe tu consulta o incidencia..."
          aria-label="Escribe tu mensaje"
          value={inputValue}
          onChange={(e) => setInputValue(e.target.value)}
        />
        <button
          type="submit"
          className={styles.sendBtn}
          disabled={sending || !inputValue.trim()}
        >
          Enviar
        </button>
      </form>
    </section>
  );
}
