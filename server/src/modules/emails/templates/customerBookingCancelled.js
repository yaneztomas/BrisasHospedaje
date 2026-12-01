import { formatDateCL, formatDateRangeCL } from '../../../lib/dates.js';
import { formatCLP } from '../../../lib/money.js';
import { escapeHtml, renderEmailLayout } from './layout.js';

/**
 * Renders the customer booking cancellation email template.
 */
export function renderCustomerBookingCancelled(data) {
  const {
    code,
    accommodationName,
    locationName,
    locationAddress,
    checkIn,
    checkOut,
    nights,
    guests,
    customerName,
    totalAmount = 0,
    amountPaid = 0,
    cancellationReason = null,
    cancellationText = '',
    clientPublicUrl = 'http://localhost:5173',
  } = data;

  const dateRangeLabel = formatDateRangeCL(checkIn, checkOut);
  const subject = `Reserva cancelada ${code} · ${accommodationName} (${dateRangeLabel})`;

  const paidNum = Number(amountPaid || 0);
  const totalNum = Number(totalAmount || 0);

  const reasonHtml = cancellationReason
    ? `<div style="background-color:#f8fafc;border:1px solid #e2e8f0;border-radius:8px;padding:12px 16px;margin-bottom:18px;font-size:13px;color:#334155;">
         <strong>Motivo registrado:</strong> ${escapeHtml(cancellationReason)}
       </div>`
    : '';

  const paymentNoteHtml =
    paidNum > 0
      ? `<div style="background-color:#fffbeb;border:1px solid #fde68a;border-radius:10px;padding:14px 16px;margin-bottom:18px;font-size:13px;line-height:1.6;color:#475569;">
           <p style="margin:0 0 6px 0;color:#92400e;font-weight:700;">Resumen de pagos registrados</p>
           <p style="margin:0 0 4px 0;">Total de la reserva: <strong>${escapeHtml(formatCLP(totalNum))} CLP</strong></p>
           <p style="margin:0 0 6px 0;">Monto abonado: <strong>${escapeHtml(formatCLP(paidNum))} CLP</strong></p>
           ${
             cancellationText
               ? `<p style="margin:0;border-top:1px solid #fde68a;padding-top:6px;">${escapeHtml(cancellationText)}</p>`
               : ''
           }
         </div>`
      : '';

  const bodyHtml = `
    <p style="margin:0 0 12px 0;font-size:16px;color:#0f2c42;">Hola <strong>${escapeHtml(customerName)}</strong>,</p>
    <p style="margin:0 0 18px 0;font-size:14px;line-height:1.6;color:#334155;">
      Te confirmamos que tu reserva en <strong>Cabañas Brisas Quisqueñas</strong> ha sido <strong>cancelada</strong> y las fechas han quedado liberadas.
    </p>

    <div style="background-color:#fef2f2;border:1px solid #fecaca;border-radius:10px;padding:16px 18px;margin-bottom:20px;">
      <p style="margin:0 0 4px 0;font-size:12px;text-transform:uppercase;letter-spacing:0.8px;color:#991b1b;font-weight:700;">Reserva Cancelada</p>
      <p style="margin:0;font-size:24px;font-weight:800;color:#0f2c42;letter-spacing:1px;">${escapeHtml(code)}</p>
    </div>

    ${reasonHtml}

    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="border-collapse:collapse;margin-bottom:20px;background-color:#f8fafc;border-radius:10px;border:1px solid #e2e8f0;">
      <tr>
        <td style="padding:14px 18px;">
          <p style="margin:0 0 6px 0;font-size:15px;font-weight:700;color:#0f2c42;">${escapeHtml(accommodationName)}</p>
          <p style="margin:0 0 4px 0;font-size:13px;color:#475569;"><strong>Ubicación:</strong> ${escapeHtml(locationName || 'Brisas Quisqueñas')}</p>
          <p style="margin:0 0 10px 0;font-size:13px;color:#475569;"><strong>Dirección:</strong> ${escapeHtml(locationAddress || 'Av. Francia 0149, El Quisco, Valparaíso')}</p>
          <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="border-top:1px solid #e2e8f0;padding-top:10px;">
            <tr>
              <td style="padding:4px 0;font-size:13px;color:#64748b;">Check-in original</td>
              <td style="padding:4px 0;font-size:13px;color:#0f2c42;font-weight:600;text-align:right;">${escapeHtml(formatDateCL(checkIn))}</td>
            </tr>
            <tr>
              <td style="padding:4px 0;font-size:13px;color:#64748b;">Check-out original</td>
              <td style="padding:4px 0;font-size:13px;color:#0f2c42;font-weight:600;text-align:right;">${escapeHtml(formatDateCL(checkOut))}</td>
            </tr>
            <tr>
              <td style="padding:4px 0;font-size:13px;color:#64748b;">Estadía</td>
              <td style="padding:4px 0;font-size:13px;color:#0f2c42;font-weight:600;text-align:right;">${Number(nights)} noche${Number(nights) === 1 ? '' : 's'} · ${Number(guests)} huésped${Number(guests) === 1 ? '' : 'es'}</td>
            </tr>
          </table>
        </td>
      </tr>
    </table>

    ${paymentNoteHtml}

    <p style="margin:0;font-size:13px;line-height:1.6;color:#475569;">
      Si tienes dudas sobre esta cancelación, reembolsos o deseas reagendar para otra fecha, escríbenos por WhatsApp al
      <a href="https://wa.me/56962505955" style="color:#0f2c42;font-weight:600;">+56 9 6250 5955</a>
      o responde directamente a este correo.
    </p>
  `;

  const html = renderEmailLayout({
    title: subject,
    preheader: `Reserva ${code} cancelada — ${accommodationName}`,
    bodyHtml,
    clientPublicUrl,
  });

  const textLines = [
    `Hola ${customerName},`,
    '',
    `Tu reserva ${code} en ${accommodationName} ha sido CANCELADA.`,
    cancellationReason ? `Motivo: ${cancellationReason}` : '',
    `Ubicación: ${locationName || 'Brisas Quisqueñas'} (${locationAddress || 'Av. Francia 0149, El Quisco'})`,
    `Fechas originales: ${formatDateCL(checkIn)} al ${formatDateCL(checkOut)} (${nights} noches, ${guests} huéspedes)`,
    paidNum > 0 ? `Total reserva: ${formatCLP(totalNum)} CLP | Monto abonado: ${formatCLP(paidNum)} CLP` : '',
    paidNum > 0 && cancellationText ? `Política de cancelación: ${cancellationText}` : '',
    '',
    'Para dudas o reagendamientos contáctanos por WhatsApp al +56 9 6250 5955.',
  ].filter(Boolean);

  return {
    subject,
    html,
    text: textLines.join('\n'),
  };
}
