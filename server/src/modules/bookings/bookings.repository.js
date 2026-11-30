import { query as defaultQuery } from '../../db/pool.js';

export async function expireOverdueBookingsForAccommodation(accommodationId, client) {
  const { rows: expiredRows } = await client.query(
    `
    UPDATE bookings
    SET status = 'expired'::booking_status,
        expired_at = now()
    WHERE accommodation_id = $1
      AND status = 'pending_payment'::booking_status
      AND expires_at IS NOT NULL
      AND expires_at < now()
    RETURNING id
    `,
    [accommodationId]
  );

  if (expiredRows.length === 0) {
    return [];
  }

  const expiredIds = expiredRows.map((row) => row.id);

  await client.query(
    `
    UPDATE payments
    SET status = 'cancelled'::payment_status
    WHERE booking_id = ANY($1::uuid[])
      AND status = 'pending'::payment_status
    `,
    [expiredIds]
  );

  for (const bookingId of expiredIds) {
    await client.query(
      `
      INSERT INTO booking_events (
        booking_id, event_type, from_status, to_status, actor_type, data
      )
      VALUES (
        $1, 'status_changed', 'pending_payment'::booking_status,
        'expired'::booking_status, 'system', '{"reason":"lazy_expiration"}'::jsonb
      )
      `,
      [bookingId]
    );
  }

  return expiredIds;
}

export async function findBookingWithRelationsById(bookingId, dbClient = null) {
  const executor = dbClient || { query: defaultQuery };
  const { rows } = await executor.query(
    `
    SELECT
      b.*,
      a.slug AS accommodation_slug,
      a.name AS accommodation_name,
      l.id AS location_id,
      l.slug AS location_slug,
      l.name AS location_name,
      l.address AS location_address,
      (
        SELECT img.url
        FROM accommodation_images img
        WHERE img.accommodation_id = a.id
        ORDER BY img.is_cover DESC, img.sort_order ASC
        LIMIT 1
      ) AS cover_image
    FROM bookings b
    INNER JOIN accommodations a ON a.id = b.accommodation_id
    INNER JOIN locations l ON l.id = a.location_id
    WHERE b.id = $1
    `,
    [bookingId]
  );
  if (rows.length === 0) return null;
  const bookingRow = rows[0];

  const [extrasRes, paymentsRes] = await Promise.all([
    executor.query(
      `
      SELECT be.id, e.slug, be.name_snapshot AS name, be.pricing_unit, be.unit_price, be.quantity, be.subtotal
      FROM booking_extras be
      INNER JOIN extras e ON e.id = be.extra_id
      WHERE be.booking_id = $1
      ORDER BY e.sort_order ASC
      `,
      [bookingId]
    ),
    executor.query(
      `
      SELECT id, provider, status, amount, currency, commerce_order, flow_token, flow_order,
             flow_status, payment_url, method_detail, reference, paid_at, created_at
      FROM payments
      WHERE booking_id = $1
      ORDER BY created_at DESC
      `,
      [bookingId]
    ),
  ]);

  return {
    booking: bookingRow,
    extras: extrasRes.rows.map((r) => ({
      id: r.id,
      slug: r.slug,
      name: r.name,
      pricingUnit: r.pricing_unit,
      unitPrice: Number(r.unit_price),
      quantity: Number(r.quantity),
      subtotal: Number(r.subtotal),
    })),
    payments: paymentsRes.rows.map((p) => ({
      id: p.id,
      provider: p.provider,
      status: p.status,
      amount: Number(p.amount),
      currency: p.currency,
      commerceOrder: p.commerce_order,
      flowToken: p.flow_token,
      flowOrder: p.flow_order !== null ? Number(p.flow_order) : null,
      flowStatus: p.flow_status !== null ? Number(p.flow_status) : null,
      paymentUrl: p.payment_url,
      methodDetail: p.method_detail,
      reference: p.reference,
      paidAt: p.paid_at,
      createdAt: p.created_at,
    })),
  };
}

export async function findBookingRowByCode(code, dbClient = null) {
  const executor = dbClient || { query: defaultQuery };
  const { rows } = await executor.query(
    `SELECT * FROM bookings WHERE code = $1`,
    [code]
  );
  return rows[0] || null;
}

export function formatBookingDetailResponse({ booking, extras, payments }, settings) {
  const totalAmount = Number(booking.total_amount);
  const amountPaid = Number(booking.amount_paid);
  const balanceDue = Math.max(0, totalAmount - amountPaid);

  const isExpiredPending =
    booking.status === 'pending_payment' &&
    booking.expires_at !== null &&
    new Date(booking.expires_at).getTime() < Date.now();

  const effectiveStatus = isExpiredPending ? 'expired' : booking.status;

  return {
    id: booking.id,
    code: booking.code,
    status: effectiveStatus,
    accommodation: {
      slug: booking.accommodation_slug,
      name: booking.accommodation_name,
      coverImage: booking.cover_image || null,
      locationName: booking.location_name,
      locationAddress: booking.location_address,
    },
    checkIn: booking.check_in,
    checkOut: booking.check_out,
    nights: Number(booking.nights),
    guests: Number(booking.guests),
    extras,
    totals: {
      lodgingTotal: Number(booking.lodging_total),
      extrasTotal: Number(booking.extras_total),
      discountTotal: Number(booking.discount_total),
      total: totalAmount,
      amountDueNow: Number(booking.amount_due_now),
      amountPaid,
      balanceDue,
      currency: booking.currency,
    },
    paymentMode: booking.payment_mode,
    depositPercent:
      booking.deposit_percent !== null ? Number(booking.deposit_percent) : null,
    expiresAt: booking.expires_at,
    confirmedAt: booking.confirmed_at,
    customer: {
      fullName: booking.contact_name,
      email: booking.contact_email,
      phone: booking.contact_phone,
      rut: booking.contact_rut,
    },
    notes: booking.customer_notes,
    payments: payments.map((p) => ({
      id: p.id,
      provider: p.provider,
      status: p.status,
      amount: p.amount,
      commerceOrder: p.commerceOrder,
      methodDetail: p.methodDetail,
      paidAt: p.paidAt,
    })),
    stayInfo: {
      checkInTime: settings.checkInTime,
      checkOutTime: settings.checkOutTime,
      address: booking.location_address || 'Av. Francia 0149, El Quisco, Valparaíso, Chile',
      locationName: booking.location_name,
      whatsapp: '56962505955',
    },
    conditions: settings.conditions,
    prohibitions: settings.prohibitions,
    policy: {
      cancellationText: settings.cancellationText,
      conditions: settings.conditions,
      prohibitions: settings.prohibitions,
    },
    canRetryPayment:
      effectiveStatus === 'pending_payment' || effectiveStatus === 'expired',
    createdAt: booking.created_at,
  };
}
