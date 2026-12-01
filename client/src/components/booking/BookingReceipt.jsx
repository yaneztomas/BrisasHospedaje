import { Link } from 'react-router-dom';
import { SITE_INFO } from '@/data/fallbackData';
import { formatDisplayDate } from '@/utils/dates';
import { formatCLP } from '@/utils/formatCLP';
import styles from './BookingWizard.module.css';

const STATUS_LABELS = {
  confirmed: 'Confirmada',
  pending_payment: 'Pendiente de Pago',
  cancelled: 'Anulada',
  expired: 'Expirada',
  completed: 'Completada',
};

export function BookingReceipt({ booking, payment, emails = [], accessToken }) {
  const paidPayment =
    payment ||
    booking.payments?.find((p) => p.status === 'paid') ||
    booking.payments?.[booking.payments.length - 1];

  const totals = booking.totals || {};
  const stayInfo = booking.stayInfo || {};
  const emailNotifications =
    emails.length > 0
      ? emails
      : booking.emails && booking.emails.length > 0
        ? booking.emails
        : booking.status === 'confirmed'
          ? [
              {
                recipientType: 'customer',
                to: booking.customer?.email,
                status: 'sent',
                subject: `Comprobante de Reserva ${booking.code}`,
              },
              {
                recipientType: 'owner',
                to: SITE_INFO.email,
                status: 'sent',
                subject: `Nueva Reserva Confirmada ${booking.code}`,
              },
            ]
          : [];

  const statusText = STATUS_LABELS[booking.status] || booking.status;

  return (
    <div className={styles.receiptDocument}>
      <div className={styles.printBrandHeader}>
        <div className={styles.printBrandLeft}>
          <img
            src="/img/logo.webp"
            alt={SITE_INFO.name}
            className={styles.printBrandLogo}
            width="38"
            height="38"
            decoding="async"
          />
          <div>
            <strong className={styles.printBrandTitle}>{SITE_INFO.name}</strong>
            <span className={styles.printBrandSubtitle}>{SITE_INFO.brandSubtitle}</span>
          </div>
        </div>
        <div className={styles.printBrandMeta}>
          <div>{SITE_INFO.shortAddress}</div>
          <div>
            {SITE_INFO.phone} · {SITE_INFO.email}
          </div>
        </div>
      </div>

      <div className={styles.confirmBanner}>
        <div>
          <span className={styles.confirmStatusLabel}>
            Estado de la Reserva: {statusText}
          </span>
          <h2 className={styles.confirmTitle}>
            Comprobante Consolidado de Reserva
          </h2>
        </div>

        <div className={styles.confirmCode} data-testid="booking-code">
          {booking.code}
        </div>
      </div>

      <div className={styles.receiptGrid}>
        <div className={styles.receiptBox}>
          <h4>Alojamiento y Estadía</h4>
          <div className={styles.receiptRow}>
            <span>Alojamiento</span>
            <strong>{booking.accommodation?.name}</strong>
          </div>
          <div className={styles.receiptRow}>
            <span>Ubicación</span>
            <strong>
              {booking.accommodation?.locationName || 'El Quisco'} —{' '}
              {booking.accommodation?.locationAddress || stayInfo.address || SITE_INFO.address}
            </strong>
          </div>
          <div className={styles.receiptRow}>
            <span>Check-in</span>
            <strong>
              {formatDisplayDate(booking.checkIn)} • {stayInfo.checkInTime || SITE_INFO.checkInTime}{' '}
              hrs
            </strong>
          </div>
          <div className={styles.receiptRow}>
            <span>Check-out</span>
            <strong>
              {formatDisplayDate(booking.checkOut)} •{' '}
              {stayInfo.checkOutTime || SITE_INFO.checkOutTime} hrs
            </strong>
          </div>
          <div className={styles.receiptRow}>
            <span>Duración</span>
            <strong>
              {booking.nights} {booking.nights === 1 ? 'noche' : 'noches'} • {booking.guests}{' '}
              {booking.guests === 1 ? 'huésped' : 'huéspedes'}
            </strong>
          </div>
          <div className={styles.receiptRow}>
            <span>Extras contratados</span>
            <strong>
              {booking.extras?.length > 0
                ? booking.extras
                    .map(
                      (ex) =>
                        `${ex.name}${ex.quantity > 1 ? ` (×${ex.quantity})` : ''}: ${formatCLP(
                          ex.subtotal,
                          true
                        )}`
                    )
                    .join(', ')
                : 'Sin servicios adicionales'}
            </strong>
          </div>
        </div>

        <div className={styles.receiptBox}>
          <h4>Datos del Cliente</h4>
          <div className={styles.receiptRow}>
            <span>Nombre completo</span>
            <strong>{booking.customer?.fullName}</strong>
          </div>
          <div className={styles.receiptRow}>
            <span>Email</span>
            <strong>{booking.customer?.email}</strong>
          </div>
          <div className={styles.receiptRow}>
            <span>Teléfono / WhatsApp</span>
            <strong>{booking.customer?.phone}</strong>
          </div>
          {booking.customer?.rut && (
            <div className={styles.receiptRow}>
              <span>RUT</span>
              <strong>{booking.customer.rut}</strong>
            </div>
          )}
          {booking.notes && (
            <div className={styles.receiptRow}>
              <span>Comentarios</span>
              <strong>{booking.notes}</strong>
            </div>
          )}
        </div>
      </div>

      <div className={styles.receiptGrid}>
        <div className={styles.receiptBox}>
          <h4>Detalle del Pago</h4>
          <div className={styles.receiptRow}>
            <span>Modalidad</span>
            <strong>
              {booking.paymentMode === 'full' ? 'Pago Total 100%' : 'Abono 50%'}
            </strong>
          </div>
          <div className={styles.receiptRow}>
            <span>Medio de pago</span>
            <strong>{paidPayment?.methodDetail || 'Flow / Webpay Plus'}</strong>
          </div>
          {paidPayment?.flowOrder && (
            <div className={styles.receiptRow}>
              <span>Orden Flow</span>
              <strong>#{paidPayment.flowOrder}</strong>
            </div>
          )}
          <div className={styles.receiptRow}>
            <span>Monto pagado</span>
            <strong>{formatCLP(totals.amountPaid ?? paidPayment?.amount ?? 0, true)}</strong>
          </div>
          <div className={styles.receiptRow}>
            <span>Saldo pendiente al check-in</span>
            <strong>{formatCLP(totals.balanceDue ?? 0, true)}</strong>
          </div>
          <div className={styles.receiptRow}>
            <span>Total estadía</span>
            <strong>{formatCLP(totals.total ?? 0, true)}</strong>
          </div>
        </div>

        <div className={styles.receiptBox}>
          <h4>Notificaciones de Correo Electrónico</h4>
          {emailNotifications.length > 0 ? (
            <div className={styles.emailStatusList}>
              {emailNotifications.map((emailItem, idx) => {
                const role = emailItem.recipientRole || emailItem.recipientType;
                const recipientAddress = emailItem.toEmail || emailItem.to || '-';
                const statusLabel =
                  emailItem.status === 'failed'
                    ? 'No enviado (error SMTP)'
                    : emailItem.status === 'skipped'
                    ? 'Omitido / deshabilitado'
                    : 'Correo enviado';

                return (
                  <div key={`${recipientAddress}-${idx}`} className={styles.emailStatusItem}>
                    <div>
                      <strong style={{ display: 'block', color: 'var(--ocean-dark)' }}>
                        {role === 'owner'
                          ? 'Administración / Propietario'
                          : 'Comprobante al Cliente'}
                      </strong>
                      <span style={{ color: 'var(--text-muted)' }}>{recipientAddress}</span>
                    </div>
                    <span className={styles.emailStatusBadge}>{statusLabel}</span>
                  </div>
                );
              })}
            </div>
          ) : (
            <p style={{ margin: 0, fontSize: '0.9rem', color: 'var(--text-muted)' }}>
              Los comprobantes por correo se enviarán automáticamente al confirmarse el pago.
            </p>
          )}
          {booking?.code && (
            <div className="no-print" style={{ marginTop: 12, fontSize: '0.84rem' }}>
              Enlace directo de seguimiento:{' '}
              <Link
                to={`/reserva/${booking.code}`}
                style={{ color: 'var(--ocean-mid)', fontWeight: 700, textDecoration: 'underline' }}
              >
                Ver estado de reserva {booking.code}
              </Link>
            </div>
          )}
        </div>
      </div>

      <div className={styles.printFooterNote}>
        Check-in: {stayInfo.checkInTime || SITE_INFO.checkInTime} hrs · Check-out:{' '}
        {stayInfo.checkOutTime || SITE_INFO.checkOutTime} hrs · Dirección:{' '}
        {booking.accommodation?.locationAddress || stayInfo.address || SITE_INFO.address} ·
        WhatsApp: {SITE_INFO.phone}
      </div>
    </div>
  );
}
