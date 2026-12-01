import { ACCOMMODATIONS, SITE_INFO } from '@/data/fallbackData';
import { addDays, formatDisplayDate, todayInSantiago } from '@/utils/dates';
import { formatCLP } from '@/utils/formatCLP';

function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function renderMockEmailHtml({ title, subtitle, customerName, bodyHtml }) {
  return `<!DOCTYPE html>
<html lang="es">
<head><meta charset="UTF-8" /><title>${escapeHtml(title)}</title></head>
<body style="margin:0;padding:20px;background:#f8fafc;font-family:Inter,Arial,sans-serif;color:#1e293b;">
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:560px;margin:0 auto;background:#ffffff;border:1px solid #e2e8f0;border-radius:12px;overflow:hidden;">
    <tr>
      <td style="background:#0f2c42;padding:20px 24px;color:#ffffff;">
        <div style="font-size:12px;letter-spacing:1px;text-transform:uppercase;color:#e9c46a;font-weight:700;">Cabañas Brisas Quisqueñas</div>
        <h1 style="margin:6px 0 2px;font-size:18px;color:#ffffff;">${escapeHtml(title)}</h1>
        ${subtitle ? `<p style="margin:0;font-size:13px;color:#cbd5e1;">${escapeHtml(subtitle)}</p>` : ''}
      </td>
    </tr>
    <tr>
      <td style="padding:22px 24px;font-size:14px;line-height:1.6;">
        ${customerName ? `<p style="margin:0 0 12px;">Hola <strong>${escapeHtml(customerName)}</strong>,</p>` : ''}
        ${bodyHtml}
      </td>
    </tr>
    <tr>
      <td style="padding:14px 24px;background:#f8fafc;border-top:1px solid #e2e8f0;font-size:12px;color:#64748b;text-align:center;">
        ${escapeHtml(SITE_INFO.shortAddress)} · WhatsApp ${escapeHtml(SITE_INFO.phone)}
      </td>
    </tr>
  </table>
</body>
</html>`;
}

export function buildBookingEmailContent(booking, template) {
  const accName = booking.accommodation?.name || 'Cabaña';
  const checkInLabel = formatDisplayDate(booking.checkIn);
  const checkOutLabel = formatDisplayDate(booking.checkOut);
  const totalLabel = formatCLP(booking.totals?.total || 0, true);
  const paidLabel = formatCLP(booking.totals?.amountPaid || 0, true);
  const balanceLabel = formatCLP(booking.totals?.balanceDue || 0, true);

  if (template === 'customer_booking_cancelled') {
    const subject = `Reserva Anulada ${booking.code} — ${accName}`;
    const reasonText = booking.cancellationReason || 'Anulación procesada desde administración.';
    const htmlBody = renderMockEmailHtml({
      title: `Reserva ${booking.code} Anulada`,
      subtitle: `${accName} · ${checkInLabel} al ${checkOutLabel}`,
      customerName: booking.customer?.fullName,
      bodyHtml: `
        <p style="margin:0 0 12px;">Te informamos que tu reserva <strong>${escapeHtml(booking.code)}</strong> para <strong>${escapeHtml(accName)}</strong> ha sido anulada.</p>
        <p style="margin:0 0 12px;"><strong>Motivo registrado:</strong> ${escapeHtml(reasonText)}</p>
        <p style="margin:0;">Si necesitas reagendar fechas o consultar por devoluciones, contáctanos por WhatsApp al ${escapeHtml(SITE_INFO.phone)}.</p>
      `,
    });
    const textBody = [
      `Hola ${booking.customer?.fullName || ''},`,
      `Tu reserva ${booking.code} en ${accName} (${checkInLabel} al ${checkOutLabel}) fue anulada.`,
      `Motivo: ${reasonText}`,
      `Contacto: ${SITE_INFO.phone}`,
    ].join('\n');
    return { subject, htmlBody, textBody };
  }

  const subject = `Comprobante de Reserva ${booking.code} — Cabañas Brisas Quisqueñas`;
  const htmlBody = renderMockEmailHtml({
    title: `Reserva Confirmada ${booking.code}`,
    subtitle: `${accName} · ${checkInLabel} al ${checkOutLabel}`,
    customerName: booking.customer?.fullName,
    bodyHtml: `
      <p style="margin:0 0 12px;">Tu estadía en <strong>${escapeHtml(accName)}</strong> está confirmada.</p>
      <table role="presentation" width="100%" cellspacing="0" cellpadding="6" style="background:#f8fafc;border:1px solid #e2e8f0;border-radius:8px;margin-bottom:14px;font-size:13px;">
        <tr><td><strong>Check-in:</strong></td><td align="right">${escapeHtml(checkInLabel)} (15:00 hrs)</td></tr>
        <tr><td><strong>Check-out:</strong></td><td align="right">${escapeHtml(checkOutLabel)} (12:00 hrs)</td></tr>
        <tr><td><strong>Total estadía:</strong></td><td align="right">${escapeHtml(totalLabel)}</td></tr>
        <tr><td><strong>Monto pagado:</strong></td><td align="right" style="color:#166534;font-weight:700;">${escapeHtml(paidLabel)}</td></tr>
        <tr><td><strong>Saldo al check-in:</strong></td><td align="right">${escapeHtml(balanceLabel)}</td></tr>
      </table>
      <p style="margin:0;">¡Te esperamos en El Quisco!</p>
    `,
  });
  const textBody = [
    `Hola ${booking.customer?.fullName || ''},`,
    `Tu reserva ${booking.code} en ${accName} está confirmada.`,
    `Check-in: ${checkInLabel} desde las 15:00 hrs.`,
    `Check-out: ${checkOutLabel} hasta las 12:00 hrs.`,
    `Total: ${totalLabel} | Pagado: ${paidLabel} | Saldo: ${balanceLabel}`,
  ].join('\n');
  return { subject, htmlBody, textBody };
}

export function createSeedUsers() {
  const now = new Date().toISOString();
  return [
    {
      id: 'adm-owner-1',
      email: 'riquelmeana214@gmail.com',
      fullName: 'Ana Riquelme',
      role: 'owner',
      phone: '+56 9 6250 5955',
      jobTitle: 'Propietaria y Administradora',
      pictureUrl: '/img/logo.webp',
      notes: 'Administradora principal del complejo Av. Francia y Sector Playa.',
      isActive: true,
      lastLoginAt: now,
      createdAt: '2026-01-10T12:00:00.000Z',
      password: 'Brisas2026!',
    },
    {
      id: 'adm-staff-1',
      email: 'recepcion@brisasquisquenas.cl',
      fullName: 'Camila Fuentes',
      role: 'staff',
      phone: '+56 9 7744 2211',
      jobTitle: 'Encargada de Recepción y Check-in',
      pictureUrl: '',
      notes: 'Apoyo en recepción de huéspedes, tinaja y pagos presenciales.',
      isActive: true,
      lastLoginAt: '2026-11-28T16:40:00.000Z',
      createdAt: '2026-03-15T14:30:00.000Z',
      password: 'Staff2026!',
    },
  ];
}

function accSnapshot(slug) {
  const acc = ACCOMMODATIONS.find((item) => item.slug === slug) || ACCOMMODATIONS[0];
  return {
    id: acc.id,
    slug: acc.slug,
    name: acc.name,
    coverImage: acc.images?.[0]?.url || '/img/hero-bg.jpg',
    locationName: acc.locationName,
    locationAddress: acc.locationAddress,
  };
}

export function createSeedBookings() {
  const today = todayInSantiago();
  const nowIso = new Date().toISOString();

  const b1CheckIn = addDays(today, 2);
  const b1CheckOut = addDays(today, 5);
  const b2CheckIn = addDays(today, 4);
  const b2CheckOut = addDays(today, 7);
  const b3CheckIn = addDays(today, 6);
  const b3CheckOut = addDays(today, 8);
  const b4CheckIn = addDays(today, -12);
  const b4CheckOut = addDays(today, -9);
  const b5CheckIn = addDays(today, -5);
  const b5CheckOut = addDays(today, -3);
  const b6CheckIn = addDays(today, 90);
  const b6CheckOut = addDays(today, 92);

  return [
    {
      id: 'bkg-2601',
      code: 'BQ-2601',
      accessToken: 'seed-tok-2601',
      status: 'confirmed',
      source: 'web',
      accommodation: accSnapshot('ola-serena'),
      checkIn: b1CheckIn,
      checkOut: b1CheckOut,
      nights: 3,
      guests: 3,
      extras: [
        {
          slug: 'tinaja',
          name: 'Tinaja Caliente a Leña',
          pricingUnit: 'per_unit',
          unitPrice: 25000,
          quantity: 1,
          subtotal: 25000,
        },
      ],
      totals: {
        lodgingTotal: 150000,
        extrasTotal: 25000,
        discountTotal: 0,
        total: 175000,
        amountDueNow: 87500,
        amountPaid: 87500,
        balanceDue: 87500,
        currency: 'CLP',
      },
      paymentMode: 'deposit',
      depositPercent: 50,
      expiresAt: null,
      customer: {
        fullName: 'Matías Fernández',
        email: 'matias.fernandez@ejemplo.cl',
        phone: '+56 9 8451 2210',
        rut: '16.432.891-4',
      },
      notes: 'Llegamos alrededor de las 16:30 hrs.',
      customerNotes: 'Llegamos alrededor de las 16:30 hrs.',
      adminNotes: 'Preparar tinaja para la segunda noche a las 20:00 hrs.',
      requiresAttention: false,
      attentionReason: null,
      cancellationReason: null,
      payments: [
        {
          id: 'pay-2601-1',
          bookingId: 'bkg-2601',
          bookingCode: 'BQ-2601',
          provider: 'flow',
          status: 'paid',
          amount: 87500,
          currency: 'CLP',
          commerceOrder: 'BQ-2601-1',
          flowToken: 'FLOW-SEED-2601',
          flowOrder: 942180,
          flowStatus: 2,
          methodDetail: 'Webpay Plus',
          reference: 'FLOW-942180',
          notes: 'Abono inicial 50% en línea',
          paidAt: '2026-11-28T15:20:00.000Z',
          createdAt: '2026-11-28T15:18:00.000Z',
          recordedByEmail: 'sistema@brisasquisquenas.cl',
        },
      ],
      emails: [],
      events: [
        {
          id: 'evt-2601-1',
          type: 'created',
          label: 'Reserva creada desde web',
          description: 'Solicitud de reserva creada con abono 50%.',
          fromStatus: null,
          toStatus: 'pending_payment',
          actorEmail: 'matias.fernandez@ejemplo.cl',
          actorName: 'Sitio Web',
          reason: null,
          createdAt: '2026-11-28T15:18:00.000Z',
        },
        {
          id: 'evt-2601-2',
          type: 'status_changed',
          label: 'Pago Flow confirmado',
          description: 'Pago recibido vía Webpay Plus por $87.500 CLP.',
          fromStatus: 'pending_payment',
          toStatus: 'confirmed',
          actorEmail: 'sistema@brisasquisquenas.cl',
          actorName: 'Flow Webhook',
          reason: null,
          createdAt: '2026-11-28T15:20:00.000Z',
        },
      ],
      confirmedAt: '2026-11-28T15:20:00.000Z',
      createdAt: '2026-11-28T15:18:00.000Z',
      updatedAt: nowIso,
    },
    {
      id: 'bkg-2602',
      code: 'BQ-2602',
      accessToken: 'seed-tok-2602',
      status: 'pending_payment',
      source: 'web',
      accommodation: accSnapshot('sol-poniente'),
      checkIn: b2CheckIn,
      checkOut: b2CheckOut,
      nights: 3,
      guests: 5,
      extras: [
        {
          slug: 'pet-friendly',
          name: 'Servicio PetFriendly',
          pricingUnit: 'per_stay',
          unitPrice: 30000,
          quantity: 1,
          subtotal: 30000,
        },
      ],
      totals: {
        lodgingTotal: 210000,
        extrasTotal: 30000,
        discountTotal: 0,
        total: 240000,
        amountDueNow: 120000,
        amountPaid: 0,
        balanceDue: 240000,
        currency: 'CLP',
      },
      paymentMode: 'deposit',
      depositPercent: 50,
      expiresAt: new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString(),
      customer: {
        fullName: 'Francisca Muñoz',
        email: 'francisca.munoz@ejemplo.cl',
        phone: '+56 9 9123 4501',
        rut: '18.210.445-K',
      },
      notes: 'Viajamos con perro mediano tranquilo.',
      customerNotes: 'Viajamos con perro mediano tranquilo.',
      adminNotes: 'Solicitó datos de cuenta para transferir abono.',
      requiresAttention: true,
      attentionReason: 'Cliente pidió transferir el abono manualmente antes de que venza la reserva.',
      cancellationReason: null,
      payments: [
        {
          id: 'pay-2602-1',
          bookingId: 'bkg-2602',
          bookingCode: 'BQ-2602',
          provider: 'flow',
          status: 'pending',
          amount: 120000,
          currency: 'CLP',
          commerceOrder: 'BQ-2602-1',
          flowToken: 'FLOW-SEED-2602',
          flowOrder: null,
          flowStatus: 1,
          methodDetail: null,
          reference: 'BQ-2602-1',
          notes: 'Intento pendiente en Flow',
          paidAt: null,
          createdAt: '2026-11-30T11:05:00.000Z',
          recordedByEmail: 'sistema@brisasquisquenas.cl',
        },
      ],
      emails: [],
      events: [
        {
          id: 'evt-2602-1',
          type: 'created',
          label: 'Reserva creada pendiente de pago',
          description: 'Bloqueo temporal generado desde formulario web.',
          fromStatus: null,
          toStatus: 'pending_payment',
          actorEmail: 'francisca.munoz@ejemplo.cl',
          actorName: 'Sitio Web',
          reason: null,
          createdAt: '2026-11-30T11:05:00.000Z',
        },
      ],
      confirmedAt: null,
      createdAt: '2026-11-30T11:05:00.000Z',
      updatedAt: nowIso,
    },
    {
      id: 'bkg-2603',
      code: 'BQ-2603',
      accessToken: 'seed-tok-2603',
      status: 'confirmed',
      source: 'whatsapp',
      accommodation: accSnapshot('arena-dorada'),
      checkIn: b3CheckIn,
      checkOut: b3CheckOut,
      nights: 2,
      guests: 4,
      extras: [
        {
          slug: 'piscina',
          name: 'Piscina Privada',
          pricingUnit: 'per_stay',
          unitPrice: 10000,
          quantity: 1,
          subtotal: 10000,
        },
      ],
      totals: {
        lodgingTotal: 120000,
        extrasTotal: 10000,
        discountTotal: 0,
        total: 130000,
        amountDueNow: 130000,
        amountPaid: 130000,
        balanceDue: 0,
        currency: 'CLP',
      },
      paymentMode: 'full',
      depositPercent: 50,
      expiresAt: null,
      customer: {
        fullName: 'Cristóbal Herrera',
        email: 'cristobal.h@ejemplo.cl',
        phone: '+56 9 7781 9044',
        rut: '15.987.321-2',
      },
      notes: 'Reserva coordinada por WhatsApp.',
      customerNotes: 'Reserva coordinada por WhatsApp.',
      adminNotes: 'Transferencia verificada en BancoEstado.',
      requiresAttention: false,
      attentionReason: null,
      cancellationReason: null,
      payments: [
        {
          id: 'pay-2603-1',
          bookingId: 'bkg-2603',
          bookingCode: 'BQ-2603',
          provider: 'transfer',
          status: 'paid',
          amount: 130000,
          currency: 'CLP',
          commerceOrder: null,
          flowToken: null,
          flowOrder: null,
          flowStatus: null,
          methodDetail: 'Transferencia Bancaria',
          reference: 'TRF-884210',
          notes: 'Pago total vía transferencia BancoEstado',
          paidAt: '2026-11-27T18:10:00.000Z',
          createdAt: '2026-11-27T18:10:00.000Z',
          recordedByEmail: 'riquelmeana214@gmail.com',
        },
      ],
      emails: [],
      events: [
        {
          id: 'evt-2603-1',
          type: 'created',
          label: 'Reserva ingresada (WhatsApp)',
          description: 'Registrada manualmente tras confirmación por WhatsApp.',
          fromStatus: null,
          toStatus: 'confirmed',
          actorEmail: 'riquelmeana214@gmail.com',
          actorName: 'Ana Riquelme',
          reason: null,
          createdAt: '2026-11-27T18:10:00.000Z',
        },
      ],
      confirmedAt: '2026-11-27T18:10:00.000Z',
      createdAt: '2026-11-27T18:05:00.000Z',
      updatedAt: nowIso,
    },
    {
      id: 'bkg-2604',
      code: 'BQ-2604',
      accessToken: 'seed-tok-2604',
      status: 'completed',
      source: 'web',
      accommodation: accSnapshot('brisa-marina'),
      checkIn: b4CheckIn,
      checkOut: b4CheckOut,
      nights: 3,
      guests: 2,
      extras: [],
      totals: {
        lodgingTotal: 135000,
        extrasTotal: 0,
        discountTotal: 0,
        total: 135000,
        amountDueNow: 67500,
        amountPaid: 135000,
        balanceDue: 0,
        currency: 'CLP',
      },
      paymentMode: 'deposit',
      depositPercent: 50,
      expiresAt: null,
      customer: {
        fullName: 'Valentina Paredes',
        email: 'valentina.p@ejemplo.cl',
        phone: '+56 9 6532 1190',
        rut: '19.120.880-6',
      },
      notes: 'Escapada de fin de semana.',
      customerNotes: 'Escapada de fin de semana.',
      adminNotes: 'Saldo cancelado en efectivo al llegar. Excelente evaluación.',
      requiresAttention: false,
      attentionReason: null,
      cancellationReason: null,
      payments: [
        {
          id: 'pay-2604-1',
          bookingId: 'bkg-2604',
          bookingCode: 'BQ-2604',
          provider: 'flow',
          status: 'paid',
          amount: 67500,
          currency: 'CLP',
          commerceOrder: 'BQ-2604-1',
          flowToken: 'FLOW-SEED-2604',
          flowOrder: 910442,
          flowStatus: 2,
          methodDetail: 'Mach / Webpay',
          reference: 'FLOW-910442',
          notes: 'Abono 50% web',
          paidAt: '2026-11-10T14:20:00.000Z',
          createdAt: '2026-11-10T14:15:00.000Z',
          recordedByEmail: 'sistema@brisasquisquenas.cl',
        },
        {
          id: 'pay-2604-2',
          bookingId: 'bkg-2604',
          bookingCode: 'BQ-2604',
          provider: 'cash',
          status: 'paid',
          amount: 67500,
          currency: 'CLP',
          commerceOrder: null,
          flowToken: null,
          flowOrder: null,
          flowStatus: null,
          methodDetail: 'Efectivo en recinto',
          reference: 'CAJA-014',
          notes: 'Saldo cancelado en check-in',
          paidAt: '2026-11-18T15:30:00.000Z',
          createdAt: '2026-11-18T15:30:00.000Z',
          recordedByEmail: 'recepcion@brisasquisquenas.cl',
        },
      ],
      emails: [],
      events: [
        {
          id: 'evt-2604-1',
          type: 'status_changed',
          label: 'Estadía completada',
          description: 'Check-out realizado sin novedades.',
          fromStatus: 'confirmed',
          toStatus: 'completed',
          actorEmail: 'recepcion@brisasquisquenas.cl',
          actorName: 'Camila Fuentes',
          reason: null,
          createdAt: '2026-11-21T12:10:00.000Z',
        },
      ],
      confirmedAt: '2026-11-10T14:20:00.000Z',
      createdAt: '2026-11-10T14:15:00.000Z',
      updatedAt: nowIso,
    },
    {
      id: 'bkg-2605',
      code: 'BQ-2605',
      accessToken: 'seed-tok-2605',
      status: 'expired',
      source: 'web',
      accommodation: accSnapshot('casa-independiente'),
      checkIn: b5CheckIn,
      checkOut: b5CheckOut,
      nights: 2,
      guests: 8,
      extras: [],
      totals: {
        lodgingTotal: 240000,
        extrasTotal: 0,
        discountTotal: 0,
        total: 240000,
        amountDueNow: 120000,
        amountPaid: 0,
        balanceDue: 240000,
        currency: 'CLP',
      },
      paymentMode: 'deposit',
      depositPercent: 50,
      expiresAt: '2026-11-20T12:30:00.000Z',
      customer: {
        fullName: 'Ignacio Tapia',
        email: 'ignacio.tapia@ejemplo.cl',
        phone: '+56 9 5490 8821',
        rut: '17.654.321-8',
      },
      notes: '',
      customerNotes: '',
      adminNotes: 'Expiró el plazo de 30 minutos sin completar el pago en Flow.',
      requiresAttention: false,
      attentionReason: null,
      cancellationReason: null,
      payments: [
        {
          id: 'pay-2605-1',
          bookingId: 'bkg-2605',
          bookingCode: 'BQ-2605',
          provider: 'flow',
          status: 'rejected',
          amount: 120000,
          currency: 'CLP',
          commerceOrder: 'BQ-2605-1',
          flowToken: 'FLOW-SEED-2605',
          flowOrder: null,
          flowStatus: 3,
          methodDetail: 'Webpay Plus',
          reference: 'BQ-2605-1',
          notes: 'Pago rechazado por banco emisor',
          paidAt: null,
          createdAt: '2026-11-20T12:02:00.000Z',
          recordedByEmail: 'sistema@brisasquisquenas.cl',
        },
      ],
      emails: [],
      events: [
        {
          id: 'evt-2605-1',
          type: 'status_changed',
          label: 'Reserva expirada automáticamente',
          description: 'Venció la retención de 30 minutos sin confirmación de pago.',
          fromStatus: 'pending_payment',
          toStatus: 'expired',
          actorEmail: 'sistema@brisasquisquenas.cl',
          actorName: 'Sistema',
          reason: 'Plazo vencido',
          createdAt: '2026-11-20T12:35:00.000Z',
        },
      ],
      confirmedAt: null,
      createdAt: '2026-11-20T12:00:00.000Z',
      updatedAt: nowIso,
    },
    {
      id: 'bkg-2606',
      code: 'BQ-2606',
      accessToken: 'seed-tok-2606',
      status: 'cancelled',
      source: 'web',
      accommodation: accSnapshot('cabana-sector-playa'),
      checkIn: b6CheckIn,
      checkOut: b6CheckOut,
      nights: 2,
      guests: 2,
      extras: [],
      totals: {
        lodgingTotal: 110000,
        extrasTotal: 0,
        discountTotal: 0,
        total: 110000,
        amountDueNow: 110000,
        amountPaid: 0,
        balanceDue: 110000,
        currency: 'CLP',
      },
      paymentMode: 'full',
      depositPercent: 50,
      expiresAt: null,
      customer: {
        fullName: 'Sofía Castro',
        email: 'sofia.castro@ejemplo.cl',
        phone: '+56 9 4321 7766',
        rut: '20.111.333-5',
      },
      notes: 'Cambio de planes familiares.',
      customerNotes: 'Cambio de planes familiares.',
      adminNotes: 'Se aprobó reembolso completo por aviso con > 7 días.',
      requiresAttention: false,
      attentionReason: null,
      cancellationReason: 'Cancelación solicitada con más de 7 días de anticipación.',
      payments: [
        {
          id: 'pay-2606-1',
          bookingId: 'bkg-2606',
          bookingCode: 'BQ-2606',
          provider: 'flow',
          status: 'refunded',
          amount: 110000,
          currency: 'CLP',
          commerceOrder: 'BQ-2606-1',
          flowToken: 'FLOW-SEED-2606',
          flowOrder: 905112,
          flowStatus: 2,
          methodDetail: 'Webpay Plus',
          reference: 'FLOW-905112',
          notes: 'Reembolsado por cancelación anticipada',
          paidAt: '2026-11-15T10:12:00.000Z',
          refundedAt: '2026-11-22T09:45:00.000Z',
          refundReason: 'Política de cancelación 7+ días.',
          createdAt: '2026-11-15T10:10:00.000Z',
          recordedByEmail: 'sistema@brisasquisquenas.cl',
        },
      ],
      emails: [],
      events: [
        {
          id: 'evt-2606-1',
          type: 'status_changed',
          label: 'Reserva cancelada',
          description: 'Cancelación solicitada con más de 7 días de anticipación.',
          fromStatus: 'confirmed',
          toStatus: 'cancelled',
          actorEmail: 'riquelmeana214@gmail.com',
          actorName: 'Ana Riquelme',
          reason: 'Cancelación solicitada con más de 7 días de anticipación.',
          createdAt: '2026-11-22T09:45:00.000Z',
        },
      ],
      confirmedAt: '2026-11-15T10:12:00.000Z',
      createdAt: '2026-11-15T10:10:00.000Z',
      updatedAt: nowIso,
    },
  ];
}

export function createSeedEmails(bookings) {
  const b1 = bookings.find((b) => b.code === 'BQ-2601');
  const b3 = bookings.find((b) => b.code === 'BQ-2603');
  const b6 = bookings.find((b) => b.code === 'BQ-2606');

  const e1 = b1
    ? buildBookingEmailContent(b1, 'customer_booking_confirmed')
    : { subject: 'Comprobante BQ-2601', htmlBody: '<p>Reserva BQ-2601</p>', textBody: 'BQ-2601' };
  const e3 = b3
    ? buildBookingEmailContent(b3, 'customer_booking_confirmed')
    : { subject: 'Comprobante BQ-2603', htmlBody: '<p>Reserva BQ-2603</p>', textBody: 'BQ-2603' };
  const e6 = b6
    ? buildBookingEmailContent(b6, 'customer_booking_cancelled')
    : { subject: 'Anulación BQ-2606', htmlBody: '<p>Anulación BQ-2606</p>', textBody: 'BQ-2606' };

  return [
    {
      id: 'eml-seed-1',
      bookingId: b1?.id || 'bkg-2601',
      bookingCode: 'BQ-2601',
      template: 'customer_booking_confirmed',
      toEmail: 'matias.fernandez@ejemplo.cl',
      subject: e1.subject,
      status: 'sent',
      error: null,
      providerMessageId: '<msg-2601-cust@brisas.cl>',
      metadata: { recipientRole: 'customer', accommodation: 'Cabaña Ola Serena' },
      htmlBody: e1.htmlBody,
      textBody: e1.textBody,
      sentAt: '2026-11-28T15:20:15.000Z',
      createdAt: '2026-11-28T15:20:10.000Z',
    },
    {
      id: 'eml-seed-2',
      bookingId: b1?.id || 'bkg-2601',
      bookingCode: 'BQ-2601',
      template: 'owner_payment_confirmed',
      toEmail: 'riquelmeana214@gmail.com',
      subject: 'Nueva Reserva Confirmada BQ-2601 — Cabaña Ola Serena',
      status: 'sent',
      error: null,
      providerMessageId: '<msg-2601-own@brisas.cl>',
      metadata: { recipientRole: 'owner', amountPaid: 87500 },
      htmlBody: renderMockEmailHtml({
        title: 'Nueva Reserva Confirmada BQ-2601',
        subtitle: 'Cabaña Ola Serena · Matías Fernández',
        customerName: 'Ana Riquelme',
        bodyHtml:
          '<p>Se confirmó el pago vía Webpay Plus por <strong>$87.500 CLP</strong> para la reserva <strong>BQ-2601</strong>.</p>',
      }),
      textBody:
        'Nueva reserva confirmada BQ-2601 (Cabaña Ola Serena) para Matías Fernández. Abono recibido: $87.500 CLP.',
      sentAt: '2026-11-28T15:20:18.000Z',
      createdAt: '2026-11-28T15:20:12.000Z',
    },
    {
      id: 'eml-seed-3',
      bookingId: b3?.id || 'bkg-2603',
      bookingCode: 'BQ-2603',
      template: 'customer_booking_confirmed',
      toEmail: 'cristobal.h@ejemplo.cl',
      subject: e3.subject,
      status: 'failed',
      error: 'Error SMTP 550: Tiempo de espera agotado al conectar con smtp.gmail.com:587',
      providerMessageId: null,
      metadata: { recipientRole: 'customer', attempt: 1 },
      htmlBody: e3.htmlBody,
      textBody: e3.textBody,
      sentAt: null,
      createdAt: '2026-11-27T18:11:00.000Z',
    },
    {
      id: 'eml-seed-4',
      bookingId: b6?.id || 'bkg-2606',
      bookingCode: 'BQ-2606',
      template: 'customer_booking_cancelled',
      toEmail: 'sofia.castro@ejemplo.cl',
      subject: e6.subject,
      status: 'skipped',
      error: 'Envío omitido en modo simulación local (SMTP en espera).',
      providerMessageId: null,
      metadata: { recipientRole: 'customer', reason: 'SMTP_DISABLED' },
      htmlBody: e6.htmlBody,
      textBody: e6.textBody,
      sentAt: null,
      createdAt: '2026-11-22T09:46:00.000Z',
    },
  ];
}
