import { useCallback, useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { api } from '@/api/client';
import {
  formatSantiagoDate,
  formatSantiagoDateTime,
  getBookingSourceLabel,
  getBookingStatusMeta,
  getEmailStatusMeta,
  getEmailTemplateLabel,
  getPaymentProviderLabel,
  getPaymentStatusMeta,
} from '@/components/admin/adminFormatters';
import { StatusBadge } from '@/components/admin/StatusBadge';
import { SITE_INFO } from '@/data/fallbackData';
import { formatCLP } from '@/utils/formatCLP';
import { buildWhatsAppUrl } from '@/utils/whatsapp';
import styles from '@/components/admin/AdminPanel.module.css';

export function AdminBookingDetailPage() {
  const { id } = useParams();
  const [booking, setBooking] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [feedback, setFeedback] = useState({ type: '', text: '' });

  // Status form state
  const [nextStatus, setNextStatus] = useState('');
  const [statusReason, setStatusReason] = useState('');
  const [notifyCustomer, setNotifyCustomer] = useState(true);
  const [savingStatus, setSavingStatus] = useState(false);

  // Notes & attention form state
  const [adminNotes, setAdminNotes] = useState('');
  const [customerNotes, setCustomerNotes] = useState('');
  const [requiresAttention, setRequiresAttention] = useState(false);
  const [attentionReason, setAttentionReason] = useState('');
  const [savingNotes, setSavingNotes] = useState(false);

  // Manual payment form state
  const [payProvider, setPayProvider] = useState('transfer');
  const [payAmount, setPayAmount] = useState('');
  const [payPaidAt, setPayPaidAt] = useState('');
  const [payReference, setPayReference] = useState('');
  const [payNotes, setPayNotes] = useState('');
  const [savingPayment, setSavingPayment] = useState(false);

  // Email resend state
  const [sendingEmail, setSendingEmail] = useState('');

  const hydrateForms = useCallback((detail) => {
    const allowed = detail?.allowedNextStatuses || [];
    setNextStatus(allowed[0]?.status || '');
    setStatusReason('');
    setAdminNotes(detail?.adminNotes || '');
    setCustomerNotes(detail?.customerNotes ?? detail?.notes ?? '');
    setRequiresAttention(Boolean(detail?.requiresAttention));
    setAttentionReason(detail?.attentionReason || '');
    const balance = detail?.totals?.balanceDue ?? detail?.balanceDue ?? 0;
    setPayAmount(balance > 0 ? String(balance) : '');
    setPayPaidAt('');
    setPayReference('');
    setPayNotes('');
  }, []);

  const loadDetail = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const detail = await api.admin.getBooking(id);
      setBooking(detail);
      hydrateForms(detail);
    } catch (err) {
      setError(err?.message || 'No pudimos cargar el detalle de la reserva.');
    } finally {
      setLoading(false);
    }
  }, [id, hydrateForms]);

  useEffect(() => {
    loadDetail();
  }, [loadDetail]);

  const handleStatusSubmit = async (e) => {
    e.preventDefault();
    if (!nextStatus) return;
    setFeedback({ type: '', text: '' });
    setSavingStatus(true);
    try {
      const updated = await api.admin.changeBookingStatus(booking.id || id, {
        status: nextStatus,
        reason: statusReason.trim() || undefined,
        notifyCustomer,
      });
      setBooking(updated);
      hydrateForms(updated);
      setFeedback({
        type: 'success',
        text: `Estado actualizado a "${getBookingStatusMeta(updated.status).label}".`,
      });
    } catch (err) {
      setFeedback({
        type: 'error',
        text: err?.message || 'No se pudo aplicar el cambio de estado.',
      });
    } finally {
      setSavingStatus(false);
    }
  };

  const handleNotesSubmit = async (e) => {
    e.preventDefault();
    setFeedback({ type: '', text: '' });
    setSavingNotes(true);
    try {
      const updated = await api.admin.updateBooking(booking.id || id, {
        adminNotes,
        customerNotes,
        requiresAttention,
        attentionReason: requiresAttention ? attentionReason.trim() : null,
      });
      setBooking(updated);
      hydrateForms(updated);
      setFeedback({
        type: 'success',
        text: 'Notas internas y estado de alerta guardados correctamente.',
      });
    } catch (err) {
      setFeedback({
        type: 'error',
        text: err?.message || 'No se pudieron guardar las notas.',
      });
    } finally {
      setSavingNotes(false);
    }
  };

  const handleManualPaymentSubmit = async (e) => {
    e.preventDefault();
    setFeedback({ type: '', text: '' });
    const numericAmount = Math.round(Number(payAmount));
    if (!Number.isFinite(numericAmount) || numericAmount <= 0) {
      setFeedback({ type: 'error', text: 'Ingresa un monto válido mayor a $0 CLP.' });
      return;
    }

    setSavingPayment(true);
    try {
      const res = await api.admin.createManualPayment(booking.id || id, {
        provider: payProvider,
        amount: numericAmount,
        paidAt: payPaidAt ? new Date(`${payPaidAt}T12:00:00`).toISOString() : undefined,
        reference: payReference.trim() || undefined,
        notes: payNotes.trim() || undefined,
      });
      const updated = res?.booking || (await api.admin.getBooking(id));
      setBooking(updated);
      hydrateForms(updated);
      setFeedback({
        type: 'success',
        text: `Pago manual de ${formatCLP(numericAmount, true)} registrado.`,
      });
    } catch (err) {
      setFeedback({
        type: 'error',
        text: err?.message || 'No fue posible registrar el pago manual.',
      });
    } finally {
      setSavingPayment(false);
    }
  };

  const handleResendEmail = async (template) => {
    setFeedback({ type: '', text: '' });
    setSendingEmail(template);
    try {
      const res = await api.admin.resendBookingEmail(booking.id || id, { template });
      const updated = res?.booking || (await api.admin.getBooking(id));
      setBooking(updated);
      setFeedback({
        type: 'success',
        text: `Correo "${getEmailTemplateLabel(template)}" enviado a ${booking.customer?.email}.`,
      });
    } catch (err) {
      setFeedback({
        type: 'error',
        text: err?.message || 'Error al enviar el correo de la reserva.',
      });
    } finally {
      setSendingEmail('');
    }
  };

  if (loading) {
    return (
      <div className={styles.card}>
        <div className={styles.loadingState}>Cargando detalle de la reserva...</div>
      </div>
    );
  }

  if (error || !booking) {
    return (
      <div className={styles.formStack}>
        <div role="alert" className={`${styles.alertBanner} ${styles.alertError}`}>
          <span>{error || 'Reserva no encontrada.'}</span>
          <button type="button" className={`${styles.btnSecondary} ${styles.btnSm}`} onClick={loadDetail}>
            Reintentar
          </button>
        </div>
        <div>
          <Link to="/admin/reservas" className={styles.codeLink}>
            ← Volver a reservas
          </Link>
        </div>
      </div>
    );
  }

  const statusMeta = getBookingStatusMeta(booking.status);
  const totals = booking.totals || {};
  const breakdown = booking.priceBreakdown || totals;
  const totalAmount = totals.total ?? breakdown.total ?? 0;
  const amountPaid = totals.amountPaid ?? 0;
  const balanceDue = totals.balanceDue ?? Math.max(0, totalAmount - amountPaid);
  const allowedNext = booking.allowedNextStatuses || [];
  const selectedTransition = allowedNext.find((item) => item.status === nextStatus);
  const stayInfo = booking.stayInfo || {};
  const whatsappUrl = booking.customer?.phone
    ? buildWhatsAppUrl(
        `Hola ${booking.customer.fullName}, te escribimos desde ${SITE_INFO.name} por tu reserva ${booking.code}.`,
        booking.customer.phone
      )
    : null;

  return (
    <>
      <div className={styles.actionRow} style={{ justifyContent: 'space-between' }}>
        <Link to="/admin/reservas" className={styles.codeLink}>
          ← Volver a reservas y estados
        </Link>
        <span className={styles.cellSecondary}>
          Creada el {formatSantiagoDateTime(booking.createdAt)} · Origen:{' '}
          {getBookingSourceLabel(booking.source)}
        </span>
      </div>

      {feedback.text && (
        <div
          role={feedback.type === 'error' ? 'alert' : 'status'}
          className={`${styles.alertBanner} ${
            feedback.type === 'error' ? styles.alertError : styles.alertSuccess
          }`}
        >
          <span>{feedback.text}</span>
        </div>
      )}

      <section className={styles.card}>
        <div className={styles.cardHeader}>
          <div>
            <div className={styles.actionRow}>
              <h2 className={styles.cardTitle} style={{ fontSize: '1.4rem' }}>
                Reserva {booking.code}
              </h2>
              <StatusBadge label={statusMeta.label} tone={statusMeta.tone} />
              {booking.requiresAttention && (
                <StatusBadge label="Requiere atención" tone="attention" />
              )}
            </div>
            <p className={styles.cardSubtitle}>
              {booking.accommodation?.name} · {formatSantiagoDate(booking.checkIn)} al{' '}
              {formatSantiagoDate(booking.checkOut)} ({booking.nights}{' '}
              {booking.nights === 1 ? 'noche' : 'noches'}) · {booking.guests}{' '}
              {booking.guests === 1 ? 'huésped' : 'huéspedes'}
            </p>
          </div>

          <div className={styles.profileStatsGrid}>
            <div className={styles.statMiniBox}>
              <div className={styles.statMiniValue}>{formatCLP(totalAmount)}</div>
              <div className={styles.statMiniLabel}>Total reserva</div>
            </div>
            <div className={styles.statMiniBox}>
              <div className={styles.statMiniValue}>{formatCLP(amountPaid)}</div>
              <div className={styles.statMiniLabel}>Pagado</div>
            </div>
            <div className={styles.statMiniBox}>
              <div className={styles.statMiniValue}>{formatCLP(balanceDue)}</div>
              <div className={styles.statMiniLabel}>Saldo pendiente</div>
            </div>
          </div>
        </div>

        {booking.cancellationReason && (
          <div className={`${styles.alertBanner} ${styles.alertWarning}`}>
            <span>
              <strong>Motivo de cancelación:</strong> {booking.cancellationReason}
            </span>
          </div>
        )}
      </section>

      <div className={styles.twoColGrid}>
        <div className={styles.formStack}>
          <section className={styles.card} aria-labelledby="guest-stay-heading">
            <div className={styles.cardHeader}>
              <h3 id="guest-stay-heading" className={styles.cardTitle}>
                Huésped, Estadía y Desglose
              </h3>
              {whatsappUrl && (
                <a
                  href={whatsappUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className={`${styles.btnSecondary} ${styles.btnSm}`}
                >
                  Abrir WhatsApp ↗
                </a>
              )}
            </div>

            <div className={styles.kvList}>
              <div className={styles.kvRow}>
                <span className={styles.kvLabel}>Titular</span>
                <span className={styles.kvValue}>{booking.customer?.fullName}</span>
              </div>
              <div className={styles.kvRow}>
                <span className={styles.kvLabel}>Correo</span>
                <span className={styles.kvValue}>{booking.customer?.email}</span>
              </div>
              <div className={styles.kvRow}>
                <span className={styles.kvLabel}>Teléfono</span>
                <span className={styles.kvValue}>{booking.customer?.phone}</span>
              </div>
              {booking.customer?.rut && (
                <div className={styles.kvRow}>
                  <span className={styles.kvLabel}>RUT</span>
                  <span className={styles.kvValue}>{booking.customer.rut}</span>
                </div>
              )}
              <div className={styles.kvRow}>
                <span className={styles.kvLabel}>Check-in / Check-out</span>
                <span className={styles.kvValue}>
                  {formatSantiagoDate(booking.checkIn)} ({stayInfo.checkInTime || '15:00'} hrs) →{' '}
                  {formatSantiagoDate(booking.checkOut)} ({stayInfo.checkOutTime || '12:00'} hrs)
                </span>
              </div>
              <div className={styles.kvRow}>
                <span className={styles.kvLabel}>Alojamiento</span>
                <span className={styles.kvValue}>
                  {booking.accommodation?.name} ·{' '}
                  {formatCLP(totals.lodgingTotal ?? breakdown.lodgingTotal ?? 0, true)}
                </span>
              </div>
              <div className={styles.kvRow}>
                <span className={styles.kvLabel}>Servicios adicionales</span>
                <span className={styles.kvValue}>
                  {booking.extras?.length > 0
                    ? booking.extras
                        .map(
                          (ex) =>
                            `${ex.name}${ex.quantity > 1 ? ` ×${ex.quantity}` : ''} (${formatCLP(
                              ex.subtotal
                            )})`
                        )
                        .join(', ')
                    : 'Sin extras'}
                </span>
              </div>
              <div className={styles.kvRow}>
                <span className={styles.kvLabel}>Modalidad</span>
                <span className={styles.kvValue}>
                  {booking.paymentMode === 'full'
                    ? 'Pago Total 100%'
                    : `Abono ${booking.depositPercent || 50}%`}
                </span>
              </div>
            </div>
          </section>

          <section className={styles.card} aria-labelledby="booking-payments-heading">
            <div className={styles.cardHeader}>
              <div>
                <h3 id="booking-payments-heading" className={styles.cardTitle}>
                  Pagos de esta Reserva
                </h3>
                <p className={styles.cardSubtitle}>
                  Historial de intentos Flow y abonos manuales registrados
                </p>
              </div>
              <Link to="/admin/pagos" className={styles.codeLink}>
                Ir a Pagos
              </Link>
            </div>

            {booking.payments?.length > 0 ? (
              <div className={styles.tableWrap} style={{ marginBottom: 20 }}>
                <table className={styles.table}>
                  <thead>
                    <tr>
                      <th>Medio</th>
                      <th>Referencia</th>
                      <th>Monto</th>
                      <th>Estado</th>
                      <th>Fecha</th>
                    </tr>
                  </thead>
                  <tbody>
                    {booking.payments.map((p) => {
                      const pMeta = getPaymentStatusMeta(p.status);
                      return (
                        <tr key={p.id || p.commerceOrder}>
                          <td>
                            <div className={styles.cellPrimary}>
                              {getPaymentProviderLabel(p.provider)}
                            </div>
                            {p.methodDetail && (
                              <div className={styles.cellSecondary}>{p.methodDetail}</div>
                            )}
                          </td>
                          <td>{p.reference || p.commerceOrder || '—'}</td>
                          <td>
                            <strong>{formatCLP(p.amount, true)}</strong>
                          </td>
                          <td>
                            <StatusBadge label={pMeta.label} tone={pMeta.tone} />
                          </td>
                          <td>{formatSantiagoDateTime(p.paidAt || p.createdAt)}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            ) : (
              <div className={styles.emptyState}>Sin pagos registrados aún.</div>
            )}

            <form
              onSubmit={handleManualPaymentSubmit}
              className={styles.formStack}
              style={{
                paddingTop: 16,
                borderTop: '1px solid var(--border-subtle)',
              }}
            >
              <h4 style={{ fontSize: '0.98rem', color: 'var(--ocean-dark)', margin: 0 }}>
                Registrar pago manual (Transferencia / Efectivo)
              </h4>

              <div className={styles.formGrid}>
                <div className={styles.field}>
                  <label htmlFor="manual-pay-provider" className={styles.label}>
                    Medio de pago
                  </label>
                  <select
                    id="manual-pay-provider"
                    className={styles.select}
                    value={payProvider}
                    onChange={(e) => setPayProvider(e.target.value)}
                  >
                    <option value="transfer">Transferencia bancaria</option>
                    <option value="cash">Efectivo en recinto</option>
                  </select>
                </div>

                <div className={styles.field}>
                  <label htmlFor="manual-pay-amount" className={styles.label}>
                    Monto (CLP)
                  </label>
                  <input
                    id="manual-pay-amount"
                    type="number"
                    min="1"
                    className={styles.input}
                    value={payAmount}
                    onChange={(e) => setPayAmount(e.target.value)}
                    placeholder="Ej: 87500"
                    required
                  />
                </div>
              </div>

              <div className={styles.formGrid}>
                <div className={styles.field}>
                  <label htmlFor="manual-pay-ref" className={styles.label}>
                    Referencia / N° comprobante
                  </label>
                  <input
                    id="manual-pay-ref"
                    type="text"
                    className={styles.input}
                    value={payReference}
                    onChange={(e) => setPayReference(e.target.value)}
                    placeholder="Ej: TRF-99182 o Boleta"
                  />
                </div>

                <div className={styles.field}>
                  <label htmlFor="manual-pay-date" className={styles.label}>
                    Fecha de pago (opcional)
                  </label>
                  <input
                    id="manual-pay-date"
                    type="date"
                    className={styles.input}
                    value={payPaidAt}
                    onChange={(e) => setPayPaidAt(e.target.value)}
                  />
                </div>
              </div>

              <div className={styles.field}>
                <label htmlFor="manual-pay-notes" className={styles.label}>
                  Observación del pago
                </label>
                <input
                  id="manual-pay-notes"
                  type="text"
                  className={styles.input}
                  value={payNotes}
                  onChange={(e) => setPayNotes(e.target.value)}
                  placeholder="Saldo al check-in o abono"
                />
              </div>

              <div>
                <button type="submit" className={styles.btnPrimary} disabled={savingPayment}>
                  {savingPayment ? 'Registrando...' : 'Registrar pago manual'}
                </button>
              </div>
            </form>
          </section>

          <section className={styles.card} aria-labelledby="booking-emails-heading">
            <div className={styles.cardHeader}>
              <div>
                <h3 id="booking-emails-heading" className={styles.cardTitle}>
                  Correos de esta Reserva
                </h3>
                <p className={styles.cardSubtitle}>
                  Notificaciones enviadas o reenvío manual al cliente
                </p>
              </div>
              <Link to="/admin/correos" className={styles.codeLink}>
                Centro de Correos
              </Link>
            </div>

            <div className={styles.actionRow} style={{ marginBottom: 14 }}>
              <button
                type="button"
                className={`${styles.btnSecondary} ${styles.btnSm}`}
                disabled={Boolean(sendingEmail)}
                onClick={() => handleResendEmail('customer_booking_confirmed')}
              >
                {sendingEmail === 'customer_booking_confirmed'
                  ? 'Enviando...'
                  : 'Reenviar comprobante (Confirmada)'}
              </button>
              <button
                type="button"
                className={`${styles.btnSecondary} ${styles.btnSm}`}
                disabled={Boolean(sendingEmail)}
                onClick={() => handleResendEmail('customer_booking_cancelled')}
              >
                {sendingEmail === 'customer_booking_cancelled'
                  ? 'Enviando...'
                  : 'Enviar aviso de cancelación'}
              </button>
            </div>

            {booking.emails?.length > 0 ? (
              <div className={styles.kvList}>
                {booking.emails.map((em, index) => {
                  const eMeta = getEmailStatusMeta(em.status);
                  return (
                    <div key={em.id || `${em.template}-${index}`} className={styles.kvRow}>
                      <div>
                        <div className={styles.cellPrimary}>{em.subject}</div>
                        <div className={styles.cellSecondary}>
                          {em.toEmail || em.to} · {getEmailTemplateLabel(em.template)}
                        </div>
                      </div>
                      <div style={{ textAlign: 'right' }}>
                        <StatusBadge label={eMeta.label} tone={eMeta.tone} />
                        <div className={styles.cellSecondary}>
                          {formatSantiagoDateTime(em.sentAt || em.createdAt)}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            ) : (
              <div className={styles.emptyState}>
                Aún no se han enviado correos asociados a esta reserva.
              </div>
            )}
          </section>
        </div>

        <div className={styles.formStack}>
          <section className={styles.card} aria-labelledby="booking-state-heading">
            <div className={styles.cardHeader}>
              <div>
                <h3 id="booking-state-heading" className={styles.cardTitle}>
                  Gestión de Estado
                </h3>
                <p className={styles.cardSubtitle}>
                  Estado actual: <strong>{statusMeta.label}</strong>
                </p>
              </div>
            </div>

            {allowedNext.length === 0 ? (
              <div className={`${styles.alertBanner} ${styles.alertInfo}`}>
                No hay transiciones de estado disponibles para esta reserva.
              </div>
            ) : (
              <form onSubmit={handleStatusSubmit} className={styles.formStack}>
                <div className={styles.field}>
                  <label htmlFor="booking-next-status" className={styles.label}>
                    Nuevo estado
                  </label>
                  <select
                    id="booking-next-status"
                    className={styles.select}
                    value={nextStatus}
                    onChange={(e) => setNextStatus(e.target.value)}
                  >
                    {allowedNext.map((opt) => (
                      <option key={opt.status} value={opt.status}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                  {selectedTransition?.description && (
                    <span className={styles.cellSecondary}>
                      {selectedTransition.description}
                    </span>
                  )}
                </div>

                <div className={styles.field}>
                  <label htmlFor="booking-status-reason" className={styles.label}>
                    Motivo o comentario {nextStatus === 'cancelled' ? '(requerido)' : '(opcional)'}
                  </label>
                  <textarea
                    id="booking-status-reason"
                    className={styles.textarea}
                    value={statusReason}
                    onChange={(e) => setStatusReason(e.target.value)}
                    placeholder="Ej: Pago confirmado por transferencia / Solicitud del huésped"
                    required={nextStatus === 'cancelled'}
                  />
                </div>

                <label className={styles.checkboxRow}>
                  <input
                    type="checkbox"
                    checked={notifyCustomer}
                    onChange={(e) => setNotifyCustomer(e.target.checked)}
                  />
                  <span>Notificar al cliente por correo electrónico</span>
                </label>

                <button type="submit" className={styles.btnAccent} disabled={savingStatus}>
                  {savingStatus ? 'Aplicando cambio...' : 'Aplicar cambio de estado'}
                </button>
              </form>
            )}
          </section>

          <section className={styles.card} aria-labelledby="booking-notes-heading">
            <div className={styles.cardHeader}>
              <h3 id="booking-notes-heading" className={styles.cardTitle}>
                Notas Internas y Alerta de Atención
              </h3>
            </div>

            <form onSubmit={handleNotesSubmit} className={styles.formStack}>
              <div className={styles.field}>
                <label htmlFor="booking-admin-notes" className={styles.label}>
                  Notas internas del equipo
                </label>
                <textarea
                  id="booking-admin-notes"
                  className={styles.textarea}
                  value={adminNotes}
                  onChange={(e) => setAdminNotes(e.target.value)}
                  placeholder="Instrucciones de check-in, tinaja, estacionamiento, etc."
                />
              </div>

              <div className={styles.field}>
                <label htmlFor="booking-customer-notes" className={styles.label}>
                  Notas del huésped
                </label>
                <textarea
                  id="booking-customer-notes"
                  className={styles.textarea}
                  value={customerNotes}
                  onChange={(e) => setCustomerNotes(e.target.value)}
                  placeholder="Comentarios o solicitudes enviadas por el cliente"
                />
              </div>

              <label className={styles.checkboxRow}>
                <input
                  type="checkbox"
                  checked={requiresAttention}
                  onChange={(e) => setRequiresAttention(e.target.checked)}
                />
                <span>Marcar reserva con alerta de atención</span>
              </label>

              {requiresAttention && (
                <div className={styles.field}>
                  <label htmlFor="booking-attention-reason" className={styles.label}>
                    Motivo de la alerta
                  </label>
                  <input
                    id="booking-attention-reason"
                    type="text"
                    className={styles.input}
                    value={attentionReason}
                    onChange={(e) => setAttentionReason(e.target.value)}
                    placeholder="Ej: Confirmar comprobante de transferencia"
                  />
                </div>
              )}

              <button type="submit" className={styles.btnPrimary} disabled={savingNotes}>
                {savingNotes ? 'Guardando...' : 'Guardar notas y alerta'}
              </button>
            </form>
          </section>

          <section className={styles.card} aria-labelledby="booking-events-heading">
            <div className={styles.cardHeader}>
              <h3 id="booking-events-heading" className={styles.cardTitle}>
                Historial de Estados y Eventos
              </h3>
            </div>

            {booking.events?.length > 0 ? (
              <div className={styles.timeline}>
                {booking.events.map((evt) => (
                  <div key={evt.id} className={styles.timelineItem}>
                    <span className={styles.timelineDot} aria-hidden="true" />
                    <div className={styles.timelineTitle}>
                      {evt.label || evt.eventType || evt.type}
                    </div>
                    {evt.description && (
                      <div className={styles.timelineDesc}>{evt.description}</div>
                    )}
                    {(evt.reason || evt.data?.reason) && (
                      <div className={styles.timelineDesc}>
                        <strong>Motivo:</strong> {evt.reason || evt.data?.reason}
                      </div>
                    )}
                    <div className={styles.timelineMeta}>
                      {formatSantiagoDateTime(evt.createdAt)} ·{' '}
                      {evt.actorName || evt.adminName || evt.actorEmail || evt.adminEmail || 'Sistema'}
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <div className={styles.emptyState}>Sin eventos registrados.</div>
            )}
          </section>
        </div>
      </div>
    </>
  );
}
