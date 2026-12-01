import { env } from '../../config/env.js';
import { query as defaultQuery } from '../../db/pool.js';
import { withTransaction } from '../../db/tx.js';
import { generateBookingCode } from '../../lib/bookingCode.js';
import { verifySignedBookingSessionToken } from '../../lib/bookingCookie.js';
import { formatDateRangeCL } from '../../lib/dates.js';
import { conflict, gone, notFound, unprocessable } from '../../lib/errors.js';
import { calculateQuote } from '../../lib/money.js';
import { normalizeRut } from '../../lib/rut.js';
import { randomToken, safeEqualHex, sha256 } from '../../lib/tokens.js';
import { listActiveExtras } from '../accommodations/accommodations.repository.js';
import {
  getSeasonalRatesForAccommodation,
  getUnavailableNightsForAccommodation,
} from '../availability/availability.service.js';
import { createFlowPayment } from '../payments/flow.client.js';
import { getBusinessSettings } from '../settings/settings.repository.js';
import {
  expireOverdueBookingsForAccommodation,
  findBookingRowByCode,
  findBookingWithRelationsById,
  formatBookingDetailResponse,
} from './bookings.repository.js';

function isFlowMockMode() {
  return Boolean(env.FLOW_MOCK && env.NODE_ENV !== 'production');
}

function computeRequestHash(payload) {
  const canonical = {
    accommodationSlug: payload.accommodationSlug,
    checkIn: payload.checkIn,
    checkOut: payload.checkOut,
    guests: payload.guests,
    extras: payload.extras || [],
    paymentMode: payload.paymentMode || null,
    customer: {
      fullName: payload.customer.fullName,
      email: payload.customer.email,
      phone: payload.customer.phone,
      rut: payload.customer.rut ? normalizeRut(payload.customer.rut) : null,
    },
    notes: payload.notes || null,
  };
  return sha256(JSON.stringify(canonical));
}

function throwForQuoteIssue(issues) {
  const first = issues[0];
  if (!first) return;
  if (first.code === 'DATES_UNAVAILABLE') {
    throw conflict('DATES_UNAVAILABLE', first.message, issues);
  }
  throw unprocessable(first.code, first.message, issues);
}

async function loadExistingIdempotentBooking(bookingId) {
  const full = await findBookingWithRelationsById(bookingId);
  const pendingPayment = full.payments.find((p) => p.status === 'pending') || full.payments[0];

  return {
    booking: {
      id: full.booking.id,
      code: full.booking.code,
      status: full.booking.status,
      accommodation: {
        slug: full.booking.accommodation_slug,
        name: full.booking.accommodation_name,
      },
      checkIn: full.booking.check_in,
      checkOut: full.booking.check_out,
      nights: Number(full.booking.nights),
      guests: Number(full.booking.guests),
      lodgingTotal: Number(full.booking.lodging_total),
      extrasTotal: Number(full.booking.extras_total),
      discountTotal: Number(full.booking.discount_total),
      total: Number(full.booking.total_amount),
      paymentMode: full.booking.payment_mode,
      depositPercent:
        full.booking.deposit_percent !== null
          ? Number(full.booking.deposit_percent)
          : null,
      amountDueNow: Number(full.booking.amount_due_now),
      balanceDue: Math.max(
        0,
        Number(full.booking.total_amount) - Number(full.booking.amount_paid)
      ),
      currency: full.booking.currency,
      expiresAt: full.booking.expires_at,
    },
    accessToken: null,
    payment: pendingPayment
      ? {
          provider: pendingPayment.provider,
          mock: isFlowMockMode(),
          flowToken: pendingPayment.flowToken,
          redirectUrl: pendingPayment.paymentUrl,
        }
      : null,
  };
}

export async function createBooking(payload, { idempotencyKey = null, deps = {} } = {}) {
  const runQuery = deps.query || defaultQuery;
  const runTx = deps.withTransaction || withTransaction;
  const createFlowFn = deps.createFlowPayment || createFlowPayment;
  const loadExtrasFn = deps.listActiveExtras || listActiveExtras;
  const loadSettingsFn = deps.getBusinessSettings || getBusinessSettings;
  const loadRatesFn = deps.getSeasonalRatesForAccommodation || getSeasonalRatesForAccommodation;
  const loadUnavailableFn =
    deps.getUnavailableNightsForAccommodation || getUnavailableNightsForAccommodation;
  const expireOverdueFn =
    deps.expireOverdueBookingsForAccommodation || expireOverdueBookingsForAccommodation;
  const codeGenFn = deps.generateBookingCode || generateBookingCode;

  const cleanIdempotencyKey =
    typeof idempotencyKey === 'string' && idempotencyKey.trim()
      ? idempotencyKey.trim().slice(0, 128)
      : null;
  const requestHash = computeRequestHash(payload);

  if (cleanIdempotencyKey) {
    const { rows: existingRows } = await runQuery(
      'SELECT id, price_breakdown FROM bookings WHERE idempotency_key = $1',
      [cleanIdempotencyKey]
    );

    if (existingRows.length > 0) {
      const existing = existingRows[0];
      if (existing.price_breakdown?._requestHash !== requestHash) {
        throw conflict(
          'IDEMPOTENCY_CONFLICT',
          'La clave Idempotency-Key ya fue utilizada con datos diferentes.'
        );
      }

      if (deps.loadIdempotentBooking) {
        return deps.loadIdempotentBooking(existing.id, requestHash);
      }
      return loadExistingIdempotentBooking(existing.id, requestHash, runQuery);
    }
  }

  const [catalogExtras, settings] = await Promise.all([loadExtrasFn(), loadSettingsFn()]);

  const accessToken = randomToken(32);
  const accessTokenHash = sha256(accessToken);
  const normalizedRut = payload.customer.rut ? normalizeRut(payload.customer.rut) : null;

  const txResult = await runTx(async (client) => {
    const { rows: accRows } = await client.query(
      `
      SELECT
        a.*,
        l.slug AS location_slug,
        l.name AS location_name
      FROM accommodations a
      INNER JOIN locations l ON l.id = a.location_id
      WHERE a.slug = $1 AND a.is_active = true AND l.is_active = true
      FOR UPDATE OF a
      `,
      [payload.accommodationSlug]
    );

    if (accRows.length === 0) {
      throw notFound('El alojamiento seleccionado no existe o no está activo.');
    }
    const acc = accRows[0];

    if (cleanIdempotencyKey) {
      const { rows: idemRows } = await client.query(
        'SELECT id, price_breakdown FROM bookings WHERE idempotency_key = $1',
        [cleanIdempotencyKey]
      );
      if (idemRows.length > 0) {
        const existing = idemRows[0];
        if (existing.price_breakdown?._requestHash !== requestHash) {
          throw conflict(
            'IDEMPOTENCY_CONFLICT',
            'La clave Idempotency-Key ya fue utilizada con datos diferentes.'
          );
        }
        return { idempotentBookingId: existing.id };
      }
    }

    await expireOverdueFn(acc.id, client);

    const seasonalRates = await loadRatesFn(acc.id, payload.checkIn, payload.checkOut, client);
    const unavailableNights = await loadUnavailableFn(
      acc.id,
      payload.checkIn,
      payload.checkOut,
      client
    );

    const quote = calculateQuote({
      accommodation: {
        id: acc.id,
        slug: acc.slug,
        type: acc.type,
        name: acc.name,
        capacityMin: Number(acc.capacity_min),
        capacityMax: Number(acc.capacity_max),
        basePricePerNight: Number(acc.base_price_per_night),
        minNights: Number(acc.min_nights),
      },
      checkIn: payload.checkIn,
      checkOut: payload.checkOut,
      guests: payload.guests,
      requestedExtras: payload.extras,
      catalogExtras,
      seasonalRates,
      unavailableNights,
      settings,
      requestedPaymentMode: payload.paymentMode,
    });

    if (!quote.available) {
      throwForQuoteIssue(quote.issues);
    }

    const { rows: customerRows } = await client.query(
      `
      INSERT INTO customers (email, full_name, phone, rut)
      VALUES ($1, $2, $3, $4)
      ON CONFLICT (email) DO UPDATE SET
        full_name = EXCLUDED.full_name,
        phone = EXCLUDED.phone,
        rut = COALESCE(EXCLUDED.rut, customers.rut)
      RETURNING id
      `,
      [payload.customer.email, payload.customer.fullName, payload.customer.phone, normalizedRut]
    );
    const customerId = customerRows[0].id;

    const expiresAt = new Date(Date.now() + settings.holdMinutes * 60_000);
    const breakdownSnapshot = {
      nightly: quote.nightly,
      extras: quote.extras,
      _requestHash: requestHash,
    };

    let insertedBooking = null;
    for (let attempt = 0; attempt < 5; attempt += 1) {
      const code = codeGenFn();
      try {
        const { rows: bookingRows } = await client.query(
          `
          INSERT INTO bookings (
            code, customer_id, accommodation_id,
            check_in, check_out, guests, status, source, payment_mode,
            contact_name, contact_email, contact_phone, contact_rut, customer_notes,
            currency, lodging_total, extras_total, discount_total, total_amount,
            deposit_percent, amount_due_now, amount_paid, price_breakdown,
            access_token_hash, idempotency_key, expires_at
          )
          VALUES (
            $1, $2, $3,
            $4::date, $5::date, $6, 'pending_payment'::booking_status, 'web'::booking_source, $7::payment_mode,
            $8, $9, $10, $11, $12,
            'CLP', $13, $14, $15, $16,
            $17, $18, 0, $19::jsonb,
            $20, $21, $22
          )
          ON CONFLICT (code) DO NOTHING
          RETURNING *
          `,
          [
            code,
            customerId,
            acc.id,
            payload.checkIn,
            payload.checkOut,
            payload.guests,
            quote.paymentMode,
            payload.customer.fullName,
            payload.customer.email,
            payload.customer.phone,
            normalizedRut,
            payload.notes || null,
            quote.lodgingTotal,
            quote.extrasTotal,
            quote.discountTotal,
            quote.total,
            quote.depositPercent,
            quote.amountDueNow,
            JSON.stringify(breakdownSnapshot),
            accessTokenHash,
            cleanIdempotencyKey,
            expiresAt,
          ]
        );
        if (bookingRows.length === 0) {
          continue;
        }
        insertedBooking = bookingRows[0];
        break;
      } catch (err) {
        if (err.code === '23P01') {
          throw conflict(
            'DATES_UNAVAILABLE',
            'Las fechas seleccionadas acaban de ser reservadas por otro huésped.'
          );
        }
        if (
          err.code === '23505' &&
          cleanIdempotencyKey &&
          (err.constraint === 'bookings_idempotency_key_key' ||
            String(err.detail || '').includes('idempotency_key'))
        ) {
          const { rows: dupRows } = await client.query(
            'SELECT id, price_breakdown FROM bookings WHERE idempotency_key = $1',
            [cleanIdempotencyKey]
          );
          if (dupRows.length > 0) {
            if (dupRows[0].price_breakdown?._requestHash !== requestHash) {
              throw conflict(
                'IDEMPOTENCY_CONFLICT',
                'La clave Idempotency-Key ya fue utilizada con datos diferentes.'
              );
            }
            return { idempotentBookingId: dupRows[0].id };
          }
        }
        throw err;
      }
    }

    if (!insertedBooking) {
      throw new Error('No fue posible generar un código de reserva único.');
    }

    if (quote.extras.length > 0) {
      await client.query(
        `
        INSERT INTO booking_extras (
          booking_id, extra_id, name_snapshot, pricing_unit, unit_price, quantity, subtotal
        )
        SELECT
          $1::uuid,
          t.extra_id,
          t.name_snapshot,
          t.pricing_unit::extra_pricing_unit,
          t.unit_price,
          t.quantity,
          t.subtotal
        FROM unnest(
          $2::uuid[],
          $3::text[],
          $4::text[],
          $5::integer[],
          $6::smallint[],
          $7::integer[]
        ) AS t(extra_id, name_snapshot, pricing_unit, unit_price, quantity, subtotal)
        ON CONFLICT (booking_id, extra_id) DO UPDATE SET
          name_snapshot = EXCLUDED.name_snapshot,
          pricing_unit = EXCLUDED.pricing_unit,
          unit_price = EXCLUDED.unit_price,
          quantity = EXCLUDED.quantity,
          subtotal = EXCLUDED.subtotal
        `,
        [
          insertedBooking.id,
          quote.extras.map((e) => e.extraId),
          quote.extras.map((e) => e.name),
          quote.extras.map((e) => e.pricingUnit),
          quote.extras.map((e) => e.unitPrice),
          quote.extras.map((e) => e.quantity),
          quote.extras.map((e) => e.subtotal),
        ]
      );
    }

    await client.query(
      `
      INSERT INTO booking_events (
        booking_id, event_type, from_status, to_status, actor_type, data
      )
      VALUES (
        $1, 'created', NULL, 'pending_payment'::booking_status, 'customer', $2::jsonb
      )
      `,
      [
        insertedBooking.id,
        JSON.stringify({
          source: 'web',
          paymentMode: quote.paymentMode,
          amountDueNow: quote.amountDueNow,
          total: quote.total,
        }),
      ]
    );

    const commerceOrder = `${insertedBooking.code}-1`;
    const { rows: paymentRows } = await client.query(
      `
      INSERT INTO payments (
        booking_id, provider, status, amount, currency, commerce_order
      )
      VALUES ($1, 'flow'::payment_provider, 'pending'::payment_status, $2, 'CLP', $3)
      ON CONFLICT (commerce_order) DO NOTHING
      RETURNING *
      `,
      [insertedBooking.id, quote.amountDueNow, commerceOrder]
    );

    if (paymentRows.length === 0) {
      throw conflict(
        'BOOKING_PAYMENT_CONFLICT',
        'Conflicto al registrar el intento de pago de la reserva.'
      );
    }

    return {
      booking: insertedBooking,
      payment: paymentRows[0],
      accommodation: acc,
      quote,
      settings,
    };
  });

  if (txResult.idempotentBookingId) {
    if (deps.loadIdempotentBooking) {
      return deps.loadIdempotentBooking(txResult.idempotentBookingId, requestHash);
    }
    return loadExistingIdempotentBooking(txResult.idempotentBookingId, requestHash, runQuery);
  }

  const subject = `Reserva ${txResult.booking.code} · ${txResult.accommodation.name} · ${formatDateRangeCL(
    payload.checkIn,
    payload.checkOut
  )}`;

  let flowResponse;
  try {
    flowResponse = await createFlowFn({
      commerceOrder: txResult.payment.commerce_order,
      subject,
      amount: txResult.payment.amount,
      email: payload.customer.email,
      bookingCode: txResult.booking.code,
      timeoutSeconds: txResult.settings.holdMinutes * 60,
    });

    await runQuery(
      `
      UPDATE payments
      SET flow_token = $1,
          flow_order = $2,
          payment_url = $3,
          flow_status = 1
      WHERE id = $4
      `,
      [flowResponse.token, flowResponse.flowOrder, flowResponse.redirectUrl, txResult.payment.id]
    );
  } catch (err) {
    await runTx(async (client) => {
      await client.query(
        `
        UPDATE bookings
        SET status = 'expired'::booking_status, expired_at = now()
        WHERE id = $1 AND status = 'pending_payment'::booking_status
        `,
        [txResult.booking.id]
      );
      await client.query(
        `UPDATE payments SET status = 'cancelled'::payment_status WHERE id = $1`,
        [txResult.payment.id]
      );
      await client.query(
        `
        INSERT INTO booking_events (
          booking_id, event_type, from_status, to_status, actor_type, data
        )
        VALUES (
          $1, 'status_changed', 'pending_payment'::booking_status,
          'expired'::booking_status, 'system', $2::jsonb
        )
        `,
        [txResult.booking.id, JSON.stringify({ reason: 'flow_create_failed', error: err.message })]
      );
    }).catch(() => {});

    throw err;
  }

  return {
    booking: {
      id: txResult.booking.id,
      code: txResult.booking.code,
      status: txResult.booking.status,
      accommodation: {
        slug: txResult.accommodation.slug,
        name: txResult.accommodation.name,
      },
      checkIn: txResult.booking.check_in,
      checkOut: txResult.booking.check_out,
      nights: Number(txResult.booking.nights),
      guests: Number(txResult.booking.guests),
      lodgingTotal: Number(txResult.booking.lodging_total),
      extrasTotal: Number(txResult.booking.extras_total),
      discountTotal: Number(txResult.booking.discount_total),
      total: Number(txResult.booking.total_amount),
      paymentMode: txResult.booking.payment_mode,
      depositPercent:
        txResult.booking.deposit_percent !== null
          ? Number(txResult.booking.deposit_percent)
          : null,
      amountDueNow: Number(txResult.booking.amount_due_now),
      balanceDue: Math.max(
        0,
        Number(txResult.booking.total_amount) - Number(txResult.booking.amount_paid)
      ),
      currency: txResult.booking.currency,
      expiresAt: txResult.booking.expires_at,
    },
    accessToken,
    payment: {
      provider: 'flow',
      mock: isFlowMockMode(),
      flowToken: flowResponse.token,
      redirectUrl: flowResponse.redirectUrl,
    },
  };
}

export async function verifyBookingAccessToken(code, rawToken) {
  if (!rawToken || typeof rawToken !== 'string') {
    throw notFound('Reserva no encontrada.');
  }

  const bookingRow = await findBookingRowByCode(code);
  const isRawMatch = Boolean(
    bookingRow && safeEqualHex(sha256(rawToken), bookingRow.access_token_hash)
  );
  const isSignedMatch = Boolean(
    bookingRow &&
      verifySignedBookingSessionToken(bookingRow.code, bookingRow.access_token_hash, rawToken)
  );
  if (!isRawMatch && !isSignedMatch) {
    throw notFound('Reserva no encontrada.');
  }

  return bookingRow;
}

export async function getBookingByCodeAndToken(code, rawToken) {
  const bookingRow = await verifyBookingAccessToken(code, rawToken);

  const [relations, settings] = await Promise.all([
    findBookingWithRelationsById(bookingRow.id),
    getBusinessSettings(),
  ]);

  if (!relations) {
    throw notFound('Reserva no encontrada.');
  }

  return formatBookingDetailResponse(relations, settings);
}

export async function retryBookingPayment(code, rawToken) {
  const initialRow = await verifyBookingAccessToken(code, rawToken);

  const txResult = await withTransaction(async (client) => {
    const { rows: accRows } = await client.query(
      'SELECT id, slug, name FROM accommodations WHERE id = $1 FOR UPDATE',
      [initialRow.accommodation_id]
    );
    const acc = accRows[0];

    await expireOverdueBookingsForAccommodation(acc.id, client);

    const { rows: bookingRows } = await client.query(
      'SELECT * FROM bookings WHERE id = $1 FOR UPDATE',
      [initialRow.id]
    );
    let booking = bookingRows[0];

    if (['confirmed', 'completed', 'cancelled'].includes(booking.status)) {
      throw conflict(
        'INVALID_TRANSITION',
        'Esta reserva no admite nuevos intentos de pago en su estado actual.'
      );
    }

    const settings = await getBusinessSettings(client);
    const remainingDueNow = Number(booking.amount_due_now) - Number(booking.amount_paid);
    if (remainingDueNow <= 0) {
      throw conflict(
        'ALREADY_PAID',
        'El monto requerido para esta reserva ya fue cubierto.'
      );
    }

    const newExpiresAt = new Date(Date.now() + settings.holdMinutes * 60_000);
    const wasExpired = booking.status === 'expired';
    const previousExpiresAt = booking.expires_at;
    const previousExpiredAt = booking.expired_at;

    if (wasExpired) {
      const { rows: blockRows } = await client.query(
        `
        SELECT id FROM date_blocks
        WHERE accommodation_id = $1 AND period && daterange($2::date, $3::date, '[)')
        LIMIT 1
        `,
        [acc.id, booking.check_in, booking.check_out]
      );
      if (blockRows.length > 0) {
        throw gone(
          'BOOKING_EXPIRED',
          'La reserva expiró y las fechas ya no están disponibles.'
        );
      }

      try {
        const { rows: reactivatedRows } = await client.query(
          `
          UPDATE bookings
          SET status = 'pending_payment'::booking_status,
              expires_at = $2,
              expired_at = NULL
          WHERE id = $1
          RETURNING *
          `,
          [booking.id, newExpiresAt]
        );
        booking = reactivatedRows[0];

        await client.query(
          `
          INSERT INTO booking_events (
            booking_id, event_type, from_status, to_status, actor_type, data
          )
          VALUES (
            $1, 'status_changed', 'expired'::booking_status,
            'pending_payment'::booking_status, 'customer', '{"reason":"payment_retry"}'::jsonb
          )
          `,
          [booking.id]
        );
      } catch (err) {
        if (err.code === '23P01') {
          throw gone(
            'BOOKING_EXPIRED',
            'La reserva expiró y otro huésped reservó esas fechas.'
          );
        }
        throw err;
      }
    }

    await client.query(
      `
      UPDATE payments
      SET status = 'cancelled'::payment_status
      WHERE booking_id = $1 AND status = 'pending'::payment_status
      `,
      [booking.id]
    );

    const { rows: countRows } = await client.query(
      'SELECT COUNT(*)::int AS total FROM payments WHERE booking_id = $1',
      [booking.id]
    );
    const attemptNumber = Number(countRows[0].total) + 1;
    const commerceOrder = `${booking.code}-${attemptNumber}`;

    const amountToPay = Math.trunc(remainingDueNow);

    const { rows: paymentRows } = await client.query(
      `
      INSERT INTO payments (
        booking_id, provider, status, amount, currency, commerce_order
      )
      VALUES ($1, 'flow'::payment_provider, 'pending'::payment_status, $2, 'CLP', $3)
      RETURNING *
      `,
      [booking.id, amountToPay, commerceOrder]
    );

    return {
      booking,
      accommodation: acc,
      payment: paymentRows[0],
      settings,
      wasExpired,
      previousExpiresAt,
      previousExpiredAt,
    };
  });

  const subject = `Reserva ${txResult.booking.code} · ${txResult.accommodation.name} · ${formatDateRangeCL(
    txResult.booking.check_in,
    txResult.booking.check_out
  )}`;

  let flowResponse;
  try {
    flowResponse = await createFlowPayment({
      commerceOrder: txResult.payment.commerce_order,
      subject,
      amount: txResult.payment.amount,
      email: txResult.booking.contact_email,
      bookingCode: txResult.booking.code,
      timeoutSeconds: txResult.settings.holdMinutes * 60,
    });

    await defaultQuery(
      `
      UPDATE payments
      SET flow_token = $1,
          flow_order = $2,
          payment_url = $3,
          flow_status = 1
      WHERE id = $4
      `,
      [flowResponse.token, flowResponse.flowOrder, flowResponse.redirectUrl, txResult.payment.id]
    );
  } catch (err) {
    await withTransaction(async (client) => {
      await client.query(
        `
        UPDATE payments
        SET status = 'cancelled'::payment_status,
            raw_payload = COALESCE(raw_payload, '{}'::jsonb) || jsonb_build_object('retryError', $2::text)
        WHERE id = $1 AND status = 'pending'::payment_status
        `,
        [txResult.payment.id, String(err?.message || 'FLOW_RETRY_FAILED')]
      );

      if (txResult.wasExpired) {
        await client.query(
          `
          UPDATE bookings
          SET status = 'expired'::booking_status,
              expires_at = $2,
              expired_at = COALESCE($3, now())
          WHERE id = $1 AND status = 'pending_payment'::booking_status
          `,
          [txResult.booking.id, txResult.previousExpiresAt, txResult.previousExpiredAt]
        );
      }

      await client.query(
        `
        INSERT INTO booking_events (
          booking_id, event_type, from_status, to_status, actor_type, data
        )
        VALUES (
          $1, 'payment_retry_failed', $2::booking_status, $3::booking_status, 'system', $4::jsonb
        )
        `,
        [
          txResult.booking.id,
          txResult.booking.status,
          txResult.wasExpired ? 'expired' : txResult.booking.status,
          JSON.stringify({
            paymentId: txResult.payment.id,
            commerceOrder: txResult.payment.commerce_order,
            error: String(err?.message || 'Error al crear intento en Flow'),
          }),
        ]
      );
    }).catch(() => {});

    throw err;
  }

  return {
    payment: {
      provider: 'flow',
      mock: isFlowMockMode(),
      flowToken: flowResponse.token,
      redirectUrl: flowResponse.redirectUrl,
    },
    expiresAt: txResult.booking.expires_at,
  };
}
