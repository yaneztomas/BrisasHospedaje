import { formatSantiagoDateTime } from '../../../lib/dates.js';
import { escapeHtml, renderEmailLayout } from './layout.js';

const CATEGORY_LABELS = {
  agua_caliente: 'Agua caliente / Calefont',
  acceso_llaves: 'Acceso y llaves',
  urgente: 'Emergencia / Urgente',
  wifi_tv: 'WiFi / TV cable',
  electricidad: 'Electricidad / Luz',
  limpieza: 'Limpieza',
  equipamiento: 'Equipamiento y mobiliario',
  otro: 'Otro',
};

function sanitizeHeaderValue(value) {
  return String(value ?? '').replace(/[\r\n]+/g, ' ').trim();
}

function formatCategoryLabel(category) {
  const key = String(category || '').trim().toLowerCase();
  return CATEGORY_LABELS[key] || sanitizeHeaderValue(category) || 'General';
}

function buildCustomerWhatsappLink(phone, ticketCode) {
  const digits = String(phone || '').replace(/\D/g, '');
  if (!digits) return '';
  const normalized =
    digits.startsWith('56')
      ? digits
      : digits.length === 9 && digits.startsWith('9')
        ? `56${digits}`
        : digits.length === 8
          ? `569${digits}`
          : digits;
  const text = encodeURIComponent(
    `Hola, te escribimos de Cabañas Brisas Quisqueñas por tu reporte ${ticketCode}.`
  );
  return `https://wa.me/${normalized}?text=${text}`;
}

export function renderOwnerIncidentAlert(data) {
  const {
    ticketCode,
    category,
    priority = 'normal',
    customerName,
    customerPhone,
    customerEmail = null,
    bookingCode = null,
    description,
    whatsappUrl = null,
    createdAt = null,
    clientPublicUrl = 'http://localhost:5173',
  } = data;

  const categoryLabel = formatCategoryLabel(category);
  const normalizedPriority = String(priority || 'normal').trim().toLowerCase();
  const isHighPriority = normalizedPriority === 'alta' || normalizedPriority === 'high' || normalizedPriority === 'urgente';
  const priorityLabel = isHighPriority ? 'ALTA' : 'Normal';

  const resolvedWhatsappUrl =
    whatsappUrl || buildCustomerWhatsappLink(customerPhone, ticketCode) || 'https://wa.me/56962505955';

  const safeTicketCode = sanitizeHeaderValue(ticketCode);
  const safeCustomerName = sanitizeHeaderValue(customerName);
  const safeCategoryLabel = sanitizeHeaderValue(categoryLabel);
  const subject = `[Incidencia ${priorityLabel}] ${safeTicketCode} · ${safeCategoryLabel} (${safeCustomerName})`;

  const bannerBg = isHighPriority ? '#fef2f2' : '#fffbeb';
  const bannerBorder = isHighPriority ? '#fecaca' : '#fde68a';
  const bannerLabelColor = isHighPriority ? '#991b1b' : '#92400e';
  const reportedAtText = createdAt ? formatSantiagoDateTime(createdAt) : '';

  const bodyHtml = `
    <p style="margin:0 0 12px 0;font-size:15px;color:#0f2c42;">
      Se ha registrado una nueva incidencia o solicitud de soporte desde el asistente web de <strong>Cabañas Brisas Quisqueñas</strong>.
    </p>

    <div style="background-color:${bannerBg};border:1px solid ${bannerBorder};border-radius:10px;padding:16px 18px;margin-bottom:18px;">
      <p style="margin:0 0 4px 0;font-size:12px;text-transform:uppercase;color:${bannerLabelColor};font-weight:700;">
        Ticket de Incidencia · Prioridad ${escapeHtml(priorityLabel)}
      </p>
      <p style="margin:0;font-size:22px;font-weight:800;color:#0f2c42;">${escapeHtml(ticketCode)}</p>
      <p style="margin:6px 0 0 0;font-size:13px;color:#334155;">
        <strong>Categoría:</strong> ${escapeHtml(categoryLabel)}${reportedAtText ? ` · <strong>Reportado:</strong> ${escapeHtml(reportedAtText)}` : ''}
      </p>
    </div>

    <h2 style="margin:0 0 8px 0;font-size:15px;color:#0f2c42;border-bottom:2px solid #e9c46a;padding-bottom:5px;">Datos del Huésped</h2>
    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="margin-bottom:18px;font-size:14px;color:#334155;">
      <tr><td style="padding:4px 0;color:#64748b;width:150px;">Nombre:</td><td style="padding:4px 0;font-weight:600;color:#0f2c42;">${escapeHtml(customerName)}</td></tr>
      <tr><td style="padding:4px 0;color:#64748b;">Teléfono:</td><td style="padding:4px 0;font-weight:600;">${escapeHtml(customerPhone)}</td></tr>
      ${
        customerEmail
          ? `<tr><td style="padding:4px 0;color:#64748b;">Correo:</td><td style="padding:4px 0;">${escapeHtml(customerEmail)}</td></tr>`
          : ''
      }
      <tr><td style="padding:4px 0;color:#64748b;">Código de reserva:</td><td style="padding:4px 0;font-weight:600;color:#0f2c42;">${escapeHtml(bookingCode || 'No informado')}</td></tr>
      <tr><td style="padding:4px 0;color:#64748b;">Prioridad:</td><td style="padding:4px 0;font-weight:700;color:${bannerLabelColor};">${escapeHtml(priorityLabel)}</td></tr>
    </table>

    <h2 style="margin:0 0 8px 0;font-size:15px;color:#0f2c42;border-bottom:2px solid #e9c46a;padding-bottom:5px;">Detalle del Problema</h2>
    <div style="background-color:#f8fafc;border:1px solid #e2e8f0;border-radius:8px;padding:14px 16px;margin-bottom:20px;font-size:14px;line-height:1.6;color:#1e293b;white-space:pre-line;">${escapeHtml(description)}</div>

    <div style="text-align:center;margin:20px 0 8px 0;">
      <a href="${escapeHtml(resolvedWhatsappUrl)}" style="display:inline-block;background-color:#16a34a;color:#ffffff;text-decoration:none;font-weight:700;font-size:14px;padding:12px 24px;border-radius:8px;">
        Contactar al Huésped por WhatsApp
      </a>
    </div>
    <p style="margin:8px 0 0 0;font-size:12px;color:#64748b;text-align:center;">
      Enlace directo: <a href="${escapeHtml(resolvedWhatsappUrl)}" style="color:#0f2c42;">${escapeHtml(resolvedWhatsappUrl)}</a>
    </p>
  `;

  const html = renderEmailLayout({
    title: subject,
    preheader: `Ticket ${ticketCode} (${priorityLabel}) - ${customerName}`,
    bodyHtml,
    clientPublicUrl,
  });

  const textLines = [
    `ALERTA DE INCIDENCIA: ${ticketCode}`,
    `Prioridad: ${priorityLabel}`,
    `Categoría: ${categoryLabel} (${category})`,
    reportedAtText ? `Reportado: ${reportedAtText}` : '',
    '',
    'DATOS DEL HUÉSPED:',
    `Nombre: ${customerName}`,
    `Teléfono: ${customerPhone}`,
    customerEmail ? `Correo: ${customerEmail}` : '',
    `Código de reserva: ${bookingCode || 'No informado'}`,
    `WhatsApp directo: ${resolvedWhatsappUrl}`,
    '',
    'DESCRIPCIÓN:',
    description,
  ].filter((line) => line !== '');

  return {
    subject,
    html,
    text: textLines.join('\n'),
  };
}
