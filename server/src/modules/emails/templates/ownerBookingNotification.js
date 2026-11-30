import { formatDateCL, formatDateRangeCL } from '../../../lib/dates.js';
import { formatCLP } from '../../../lib/money.js';
import { escapeHtml, renderEmailLayout } from './layout.js';

export function renderOwnerBookingNotification(data) {
  const {
    code,
    accommodationName,
    locationName,
    locationAddress,
    checkIn,
    checkOut,
    nights,
    guests,
    extras = [],
    customerName,
    customerEmail,
    customerPhone,
    customerRut,
    customerNotes,
    paymentMode,
    amountPaid,
    balanceDue,
    totalAmount,
    methodDetail,
    commerceOrder,
    clientPublicUrl = 'http://localhost:5173',
  } = data;

  const dateRangeLabel = formatDateRangeCL(checkIn, checkOut);
  const subject = `Nueva reserva pagada ${code} · ${accommodationName} (${dateRangeLabel})`;

  const extrasHtml =
    extras.length > 0
      ? extras
          .map(
            (ex) =>
              `<li style="margin-bottom:4px;">${escapeHtml(ex.name)} x${Number(ex.quantity)} — <strong>${escapeHtml(formatCLP(ex.subtotal))}</strong></li>`
          )
          .join('')
      : '<li>Sin servicios adicionales</li>';

  const bodyHtml = `
    <p style="margin:0 0 12px 0;font-size:15px;color:#0f2c42;">
      Se ha confirmado un nuevo pago y reserva en línea en <strong>Cabañas Brisas Quisqueñas</strong>.
    </p>

    <div style="background-color:#eff6ff;border:1px solid #bfdbfe;border-radius:10px;padding:14px 18px;margin-bottom:18px;">
      <p style="margin:0 0 4px 0;font-size:12px;text-transform:uppercase;color:#1e40af;font-weight:700;">Reserva Confirmada</p>
      <p style="margin:0;font-size:22px;font-weight:800;color:#0f2c42;">${escapeHtml(code)}</p>
      <p style="margin:4px 0 0 0;font-size:13px;color:#334155;">Orden Flow: ${escapeHtml(commerceOrder || '-')}</p>
    </div>

    <h2 style="margin:0 0 8px 0;font-size:15px;color:#0f2c42;border-bottom:2px solid #e9c46a;padding-bottom:5px;">Datos del Cliente</h2>
    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="margin-bottom:18px;font-size:14px;color:#334155;">
      <tr><td style="padding:4px 0;color:#64748b;width:140px;">Nombre:</td><td style="padding:4px 0;font-weight:600;color:#0f2c42;">${escapeHtml(customerName)}</td></tr>
      <tr><td style="padding:4px 0;color:#64748b;">Correo:</td><td style="padding:4px 0;">${escapeHtml(customerEmail)}</td></tr>
      <tr><td style="padding:4px 0;color:#64748b;">Teléfono / WhatsApp:</td><td style="padding:4px 0;">${escapeHtml(customerPhone)}</td></tr>
      <tr><td style="padding:4px 0;color:#64748b;">RUT:</td><td style="padding:4px 0;">${escapeHtml(customerRut || 'No informado')}</td></tr>
      <tr><td style="padding:4px 0;color:#64748b;">Comentarios:</td><td style="padding:4px 0;">${escapeHtml(customerNotes || 'Sin comentarios')}</td></tr>
    </table>

    <h2 style="margin:0 0 8px 0;font-size:15px;color:#0f2c42;border-bottom:2px solid #e9c46a;padding-bottom:5px;">Detalle de Alojamiento y Fechas</h2>
    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="margin-bottom:18px;font-size:14px;color:#334155;">
      <tr><td style="padding:4px 0;color:#64748b;width:140px;">Alojamiento:</td><td style="padding:4px 0;font-weight:600;color:#0f2c42;">${escapeHtml(accommodationName)}</td></tr>
      <tr><td style="padding:4px 0;color:#64748b;">Ubicación:</td><td style="padding:4px 0;">${escapeHtml(locationName || '-')} (${escapeHtml(locationAddress || '-')})</td></tr>
      <tr><td style="padding:4px 0;color:#64748b;">Check-in:</td><td style="padding:4px 0;font-weight:600;">${escapeHtml(formatDateCL(checkIn))}</td></tr>
      <tr><td style="padding:4px 0;color:#64748b;">Check-out:</td><td style="padding:4px 0;font-weight:600;">${escapeHtml(formatDateCL(checkOut))}</td></tr>
      <tr><td style="padding:4px 0;color:#64748b;">Noches / Personas:</td><td style="padding:4px 0;">${Number(nights)} noche(s) · ${Number(guests)} huésped(es)</td></tr>
    </table>

    <h2 style="margin:0 0 8px 0;font-size:15px;color:#0f2c42;border-bottom:2px solid #e9c46a;padding-bottom:5px;">Extras y Pago Recibido</h2>
    <ul style="margin:0 0 14px 18px;padding:0;font-size:14px;color:#334155;">${extrasHtml}</ul>
    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="font-size:14px;background-color:#f8fafc;border:1px solid #e2e8f0;border-radius:8px;">
      <tr><td style="padding:8px 14px;color:#64748b;">Medio de pago:</td><td style="padding:8px 14px;text-align:right;font-weight:600;">${escapeHtml(methodDetail || 'Flow')}</td></tr>
      <tr><td style="padding:8px 14px;color:#166534;">Monto pagado ahora (${paymentMode === 'deposit' ? 'Abono' : 'Total'}):</td><td style="padding:8px 14px;text-align:right;font-weight:700;color:#166534;">${escapeHtml(formatCLP(amountPaid))} CLP</td></tr>
      <tr><td style="padding:8px 14px;color:#b45309;">Saldo por cobrar al llegar:</td><td style="padding:8px 14px;text-align:right;font-weight:700;color:#b45309;">${escapeHtml(formatCLP(balanceDue))} CLP</td></tr>
      <tr><td style="padding:8px 14px;color:#0f2c42;border-top:1px solid #e2e8f0;">Total reserva:</td><td style="padding:8px 14px;text-align:right;font-weight:800;color:#0f2c42;border-top:1px solid #e2e8f0;">${escapeHtml(formatCLP(totalAmount))} CLP</td></tr>
    </table>
  `;

  const html = renderEmailLayout({
    title: subject,
    preheader: `Pago confirmado ${code} - ${customerName}`,
    bodyHtml,
    clientPublicUrl,
  });

  const textLines = [
    `NUEVA RESERVA CONFIRMADA: ${code}`,
    `Orden Flow: ${commerceOrder || '-'}`,
    '',
    'CLIENTE:',
    `Nombre: ${customerName}`,
    `Email: ${customerEmail}`,
    `Teléfono: ${customerPhone}`,
    `RUT: ${customerRut || 'No informado'}`,
    `Comentarios: ${customerNotes || 'Sin comentarios'}`,
    '',
    'ESTADÍA:',
    `Alojamiento: ${accommodationName} (${locationName || ''})`,
    `Check-in: ${formatDateCL(checkIn)} | Check-out: ${formatDateCL(checkOut)} (${nights} noches, ${guests} huéspedes)`,
    '',
    'EXTRAS:',
    ...(extras.length > 0
      ? extras.map((e) => `- ${e.name} x${e.quantity}: ${formatCLP(e.subtotal)}`)
      : ['- Sin servicios adicionales']),
    '',
    'PAGO:',
    `Medio: ${methodDetail || 'Flow'}`,
    `Pagado: ${formatCLP(amountPaid)} CLP`,
    `Saldo por cobrar: ${formatCLP(balanceDue)} CLP`,
    `Total: ${formatCLP(totalAmount)} CLP`,
  ];

  return {
    subject,
    html,
    text: textLines.join('\n'),
  };
}
