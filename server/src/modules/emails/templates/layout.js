export function escapeHtml(value) {
  if (value === null || value === undefined) return '';
  return String(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function renderEmailLayout({
  title,
  preheader = '',
  bodyHtml,
  clientPublicUrl = 'http://localhost:5173',
}) {
  const safeTitle = escapeHtml(title);
  const safePreheader = escapeHtml(preheader);
  const logoUrl = `${String(clientPublicUrl).replace(/\/+$/, '')}/img/logo.webp`;

  return `<!DOCTYPE html>
<html lang="es">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>${safeTitle}</title>
</head>
<body style="margin:0;padding:0;background-color:#f4f6f8;font-family:'Inter',Arial,Helvetica,sans-serif;color:#1e293b;">
  <span style="display:none;max-height:0;overflow:hidden;opacity:0;color:transparent;">${safePreheader}</span>
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background-color:#f4f6f8;padding:24px 12px;">
    <tr>
      <td align="center">
        <table role="presentation" width="600" cellspacing="0" cellpadding="0" style="max-width:600px;width:100%;background-color:#ffffff;border-radius:12px;overflow:hidden;border:1px solid #e2e8f0;">
          <tr>
            <td style="background-color:#0f2c42;padding:24px 28px;text-align:center;">
              <img src="${escapeHtml(logoUrl)}" alt="Brisas Quisqueñas" width="64" height="64" style="display:inline-block;border-radius:50%;background:#ffffff;border:3px solid #e9c46a;object-fit:cover;">
              <h1 style="margin:12px 0 4px 0;font-size:20px;line-height:1.3;color:#ffffff;font-weight:700;letter-spacing:0.4px;">Cabañas Brisas Quisqueñas</h1>
              <p style="margin:0;font-size:13px;color:#e9c46a;">El Quisco, Litoral Central de Chile</p>
            </td>
          </tr>
          <tr>
            <td style="padding:28px;">
              ${bodyHtml}
            </td>
          </tr>
          <tr>
            <td style="background-color:#f8fafc;padding:20px 28px;border-top:1px solid #e2e8f0;font-size:12px;line-height:1.6;color:#64748b;text-align:center;">
              <strong style="color:#0f2c42;">Cabañas Brisas Quisqueñas</strong><br>
              Av. Francia 0149, El Quisco, Valparaíso, Chile<br>
              WhatsApp: <a href="https://wa.me/56962505955" style="color:#0f2c42;text-decoration:none;font-weight:600;">+56 9 6250 5955</a> ·
              Correo: <a href="mailto:riquelmeana214@gmail.com" style="color:#0f2c42;text-decoration:none;">riquelmeana214@gmail.com</a>
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;
}
