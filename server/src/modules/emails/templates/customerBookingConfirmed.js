import { formatDateCL, formatDateRangeCL } from '../../../lib/dates.js';
import { formatCLP } from '../../../lib/money.js';
import { escapeHtml, renderEmailLayout } from './layout.js';

export function renderCustomerBookingConfirmed(data) {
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
    paymentMode,
    amountPaid,
    balanceDue,
    totalAmount,
    methodDetail,
    checkInTime = '15:00',
    checkOutTime = '12:00',
    cancellationText = '',
    conditions = [],
    prohibitions = [],
    accessToken,
    clientPublicUrl = 'http://localhost:5173',
  } = data;

  const baseUrl = String(clientPublicUrl).replace(/\/+$/, '');
  const bookingUrl = accessToken
    ? `${baseUrl}/reserva/${encodeURIComponent(code)}?t=${encodeURIComponent(accessToken)}`
    : `${baseUrl}/reserva/${encodeURIComponent(code)}`;

  const dateRangeLabel = formatDateRangeCL(checkIn, checkOut);
  const subject = `Reserva confirmada ${code} · ${accommodationName} (${dateRangeLabel})`;

  const extrasHtml =
    extras.length > 0
      ? extras
          .map(
            (ex) =>
              `<tr>
                <td style="padding:6px 0;font-size:14px;color:#334155;">${escapeHtml(ex.name)} (x${Number(ex.quantity)})</td>
                <td style="padding:6px 0;font-size:14px;color:#0f2c42;text-align:right;font-weight:600;">${escapeHtml(formatCLP(ex.subtotal))}</td>
              </tr>`
          )
          .join('')
      : `<tr><td colspan="2" style="padding:6px 0;font-size:14px;color:#64748b;">Sin servicios adicionales contratados</td></tr>`;

  const conditionsHtml = conditions
    .map((item) => `<li style="margin-bottom:6px;">${escapeHtml(item)}</li>`)
    .join('');

  const prohibitionsHtml = prohibitions
    .map((item) => `<li style="margin-bottom:6px;">${escapeHtml(item)}</li>`)
    .join('');

  const bodyHtml = `
    <p style="margin:0 0 12px 0;font-size:16px;color:#0f2c42;">Hola <strong>${escapeHtml(customerName)}</strong>,</p>
    <p style="margin:0 0 18px 0;font-size:14px;line-height:1.6;color:#334155;">
      Tu pago fue confirmado exitosamente y tu estadía en <strong>Cabañas Brisas Quisqueñas</strong> ya está asegurada.
    </p>

    <div style="background-color:#f0fdf4;border:1px solid #bbf7d0;border-radius:10px;padding:16px 18px;margin-bottom:20px;">
      <p style="margin:0 0 4px 0;font-size:12px;text-transform:uppercase;letter-spacing:0.8px;color:#166534;font-weight:700;">Código de Reserva Confirmada</p>
      <p style="margin:0;font-size:24px;font-weight:800;color:#0f2c42;letter-spacing:1px;">${escapeHtml(code)}</p>
    </div>

    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="border-collapse:collapse;margin-bottom:20px;background-color:#f8fafc;border-radius:10px;border:1px solid #e2e8f0;">
      <tr>
        <td style="padding:14px 18px;">
          <p style="margin:0 0 6px 0;font-size:15px;font-weight:700;color:#0f2c42;">${escapeHtml(accommodationName)}</p>
          <p style="margin:0 0 4px 0;font-size:13px;color:#475569;"><strong>Ubicación:</strong> ${escapeHtml(locationName || 'Brisas Quisqueñas')}</p>
          <p style="margin:0 0 10px 0;font-size:13px;color:#475569;"><strong>Dirección:</strong> ${escapeHtml(locationAddress || 'Av. Francia 0149, El Quisco, Valparaíso')}</p>
          <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="border-top:1px solid #e2e8f0;padding-top:10px;">
            <tr>
              <td style="padding:4px 0;font-size:13px;color:#64748b;">Check-in</td>
              <td style="padding:4px 0;font-size:13px;color:#0f2c42;font-weight:600;text-align:right;">${escapeHtml(formatDateCL(checkIn))} desde las ${escapeHtml(checkInTime)} hrs</td>
            </tr>
            <tr>
              <td style="padding:4px 0;font-size:13px;color:#64748b;">Check-out</td>
              <td style="padding:4px 0;font-size:13px;color:#0f2c42;font-weight:600;text-align:right;">${escapeHtml(formatDateCL(checkOut))} hasta las ${escapeHtml(checkOutTime)} hrs</td>
            </tr>
            <tr>
              <td style="padding:4px 0;font-size:13px;color:#64748b;">Estadía y huéspedes</td>
              <td style="padding:4px 0;font-size:13px;color:#0f2c42;font-weight:600;text-align:right;">${Number(nights)} noche${Number(nights) === 1 ? '' : 's'} · ${Number(guests)} huésped${Number(guests) === 1 ? '' : 'es'}</td>
            </tr>
          </table>
        </td>
      </tr>
    </table>

    <h2 style="margin:0 0 10px 0;font-size:15px;color:#0f2c42;border-bottom:2px solid #e9c46a;padding-bottom:6px;">Servicios Adicionales y Resumen de Pago</h2>
    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="border-collapse:collapse;margin-bottom:20px;">
      ${extrasHtml}
      <tr>
        <td style="padding:10px 0 4px 0;border-top:1px solid #e2e8f0;font-size:14px;color:#334155;">Total reserva</td>
        <td style="padding:10px 0 4px 0;border-top:1px solid #e2e8f0;font-size:14px;color:#0f2c42;font-weight:700;text-align:right;">${escapeHtml(formatCLP(totalAmount))} CLP</td>
      </tr>
      <tr>
        <td style="padding:4px 0;font-size:14px;color:#166534;font-weight:600;">Monto pagado (${escapeHtml(methodDetail || 'Flow')})</td>
        <td style="padding:4px 0;font-size:14px;color:#166534;font-weight:700;text-align:right;">${escapeHtml(formatCLP(amountPaid))} CLP</td>
      </tr>
      <tr>
        <td style="padding:4px 0;font-size:14px;color:#b45309;font-weight:600;">Saldo pendiente al llegar (${paymentMode === 'deposit' ? 'Abono 50%' : 'Pago total'})</td>
        <td style="padding:4px 0;font-size:14px;color:#b45309;font-weight:700;text-align:right;">${escapeHtml(formatCLP(balanceDue))} CLP</td>
      </tr>
    </table>

    <div style="text-align:center;margin:22px 0;">
      <a href="${escapeHtml(bookingUrl)}" style="display:inline-block;background-color:#e76f51;color:#ffffff;text-decoration:none;font-weight:700;font-size:14px;padding:12px 24px;border-radius:8px;">
        Ver Comprobante de Reserva
      </a>
    </div>

    <div style="background-color:#fffbeb;border:1px solid #fde68a;border-radius:10px;padding:18px;margin-top:20px;">
      <h2 style="margin:0 0 10px 0;font-size:15px;color:#0f2c42;">Condiciones y Prohibiciones de Brisas Quisqueñas</h2>
      ${
        conditionsHtml
          ? `<p style="margin:0 0 6px 0;font-size:13px;font-weight:700;color:#0f2c42;">Condiciones de Estadía:</p>
             <ul style="margin:0 0 12px 18px;padding:0;font-size:13px;line-height:1.5;color:#334155;">${conditionsHtml}</ul>`
          : ''
      }
      ${
        prohibitionsHtml
          ? `<p style="margin:0 0 6px 0;font-size:13px;font-weight:700;color:#991b1b;">Prohibiciones del Recinto:</p>
             <ul style="margin:0 0 12px 18px;padding:0;font-size:13px;line-height:1.5;color:#334155;">${prohibitionsHtml}</ul>`
          : ''
      }
      ${
        cancellationText
          ? `<p style="margin:0;font-size:12px;line-height:1.5;color:#475569;border-top:1px solid #fde68a;padding-top:8px;"><strong>Política de cancelación:</strong> ${escapeHtml(cancellationText)}</p>`
          : ''
      }
    </div>
  `;

  const html = renderEmailLayout({
    title: subject,
    preheader: `Reserva confirmada ${code} en ${accommodationName}`,
    bodyHtml,
    clientPublicUrl,
  });

  const textLines = [
    `Hola ${customerName},`,
    '',
    `Tu reserva ${code} en ${accommodationName} ha sido CONFIRMADA.`,
    `Ubicación: ${locationName || 'Brisas Quisqueñas'} (${locationAddress || 'Av. Francia 0149, El Quisco'})`,
    `Check-in: ${formatDateCL(checkIn)} desde ${checkInTime} hrs`,
    `Check-out: ${formatDateCL(checkOut)} hasta ${checkOutTime} hrs`,
    `Noches: ${nights} | Huéspedes: ${guests}`,
    '',
    'Extras:',
    ...(extras.length > 0
      ? extras.map((e) => `- ${e.name} x${e.quantity}: ${formatCLP(e.subtotal)}`)
      : ['- Sin extras']),
    '',
    `Total: ${formatCLP(totalAmount)} CLP`,
    `Pagado (${methodDetail || 'Flow'}): ${formatCLP(amountPaid)} CLP`,
    `Saldo pendiente: ${formatCLP(balanceDue)} CLP`,
    '',
    `Ver comprobante: ${bookingUrl}`,
    '',
    'CONDICIONES Y PROHIBICIONES DE BRISAS QUISQUEÑAS:',
    ...conditions.map((c) => `* ${c}`),
    ...prohibitions.map((p) => `! ${p}`),
    cancellationText ? `Política de cancelación: ${cancellationText}` : '',
  ].filter(Boolean);

  return {
    subject,
    html,
    text: textLines.join('\n'),
  };
}
