import { escapeHtml, renderEmailLayout } from './layout.js';

/**
 * Renders a custom message composed by an administrator with full HTML escaping.
 */
export function renderAdminCustomMessage(data) {
  const {
    subject,
    message,
    recipientName = null,
    bookingCode = null,
    accommodationName = null,
    senderName = 'Administración Brisas Quisqueñas',
    clientPublicUrl = 'http://localhost:5173',
  } = data;

  const cleanSubject = String(subject || 'Mensaje de Cabañas Brisas Quisqueñas')
    .replace(/[\r\n]+/g, ' ')
    .trim();
  const cleanMessage = String(message || '').trim();

  const greetingHtml = recipientName
    ? `<p style="margin:0 0 14px 0;font-size:15px;color:#0f2c42;">Hola <strong>${escapeHtml(recipientName)}</strong>,</p>`
    : '';

  const bookingRefHtml = bookingCode
    ? `<div style="background-color:#f8fafc;border:1px solid #e2e8f0;border-radius:8px;padding:12px 16px;margin-bottom:18px;font-size:13px;color:#334155;">
         <strong>Reserva asociada:</strong> ${escapeHtml(bookingCode)}${accommodationName ? ` · ${escapeHtml(accommodationName)}` : ''}
       </div>`
    : '';

  const bodyHtml = `
    ${greetingHtml}
    ${bookingRefHtml}
    <div style="background-color:#ffffff;border:1px solid #e2e8f0;border-radius:10px;padding:18px;margin-bottom:18px;font-size:14px;line-height:1.7;color:#1e293b;white-space:pre-line;">${escapeHtml(cleanMessage)}</div>
    <p style="margin:0;font-size:13px;color:#64748b;">
      Atentamente,<br>
      <strong style="color:#0f2c42;">${escapeHtml(senderName || 'Administración Brisas Quisqueñas')}</strong><br>
      Cabañas Brisas Quisqueñas · El Quisco
    </p>
  `;

  const html = renderEmailLayout({
    title: cleanSubject,
    preheader: cleanSubject,
    bodyHtml,
    clientPublicUrl,
  });

  const textLines = [
    recipientName ? `Hola ${recipientName},` : '',
    bookingCode
      ? `Reserva asociada: ${bookingCode}${accommodationName ? ` (${accommodationName})` : ''}`
      : '',
    '',
    cleanMessage,
    '',
    'Atentamente,',
    senderName || 'Administración Brisas Quisqueñas',
    'Cabañas Brisas Quisqueñas · Av. Francia 0149, El Quisco',
    'WhatsApp: +56 9 6250 5955',
  ].filter((line, idx, arr) => !(line === '' && arr[idx - 1] === ''));

  return {
    subject: cleanSubject,
    html,
    text: textLines.join('\n').trim(),
  };
}
