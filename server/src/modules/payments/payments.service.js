import { query as defaultQuery } from '../../db/pool.js';
import { withTransaction } from '../../db/tx.js';
import { env } from '../../config/env.js';
import { createSignedBookingSessionToken } from '../../lib/bookingCookie.js';
import { notFound } from '../../lib/errors.js';
import { randomToken, sha256 } from '../../lib/tokens.js';
import {
  findBookingWithRelationsById,
  formatBookingDetailResponse,
} from '../bookings/bookings.repository.js';
import { sendConfirmedBookingEmails } from '../emails/email.service.js';
import { getBusinessSettings } from '../settings/settings.repository.js';
import { getFlowPaymentStatus } from './flow.client.js';
import { hydrateMockPayment, setMockOutcome } from './flow.mock.js';

async function ensureMockHydrated(flowToken) {
  const { rows } = await defaultQuery(
    `
    SELECT p.*, b.contact_email
    FROM payments p
    INNER JOIN bookings b ON b.id = p.booking_id
    WHERE p.flow_token = $1
    `,
    [flowToken]
  );

  if (rows.length > 0) {
    const p = rows[0];
    hydrateMockPayment({
      token: p.flow_token,
      flowOrder: p.flow_order,
      commerceOrder: p.commerce_order,
      amount: p.amount,
      currency: p.currency,
      email: p.contact_email,
      status: p.flow_status || 1,
      methodDetail: p.method_detail,
      paidAt: p.paid_at,
    });
  }
}

function mapFlowStatusToResult(flowStatusNumber) {
  if (flowStatusNumber === 2) return 'paid';
  if (flowStatusNumber === 3) return 'rejected';
  if (flowStatusNumber === 4) return 'cancelled';
  if (flowStatusNumber === 1) return 'pending';
  return 'error';
}

function formatPaymentSummary(p) {
  if (!p) return null;
  return {
    id: p.id,
    bookingId: p.booking_id || p.bookingId,
    provider: p.provider,
    status: p.status,
    amount: Number(p.amount),
    currency: p.currency,
    commerceOrder: p.commerce_order || p.commerceOrder,
    flowToken: p.flow_token || p.flowToken,
    flowOrder:
      p.flow_order !== undefined && p.flow_order !== null
        ? Number(p.flow_order)
        : p.flowOrder ?? null,
    flowStatus:
      p.flow_status !== undefined && p.flow_status !== null
        ? Number(p.flow_status)
        : p.flowStatus ?? null,
    methodDetail: p.method_detail ?? p.methodDetail ?? null,
    paidAt: p.paid_at ?? p.paidAt ?? null,
  };
}

export async function processFlowToken(flowToken, source = 'webhook') {
  if (!flowToken || typeof flowToken !== 'string') {
    return {
      found: false,
      result: 'error',
      booking: null,
      payment: null,
      emails: [],
    };
  }

  if (env.FLOW_MOCK) {
    await ensureMockHydrated(flowToken);
  }

  const flowStatus = await getFlowPaymentStatus(flowToken);
  if (!flowStatus) {
    return {
      found: false,
      result: 'error',
      booking: null,
      payment: null,
      emails: [],
    };
  }

  const txOutcome = await withTransaction(async (client) => {
    const { rows: paymentRows } = await client.query(
      `SELECT * FROM payments WHERE flow_token = $1 FOR UPDATE`,
      [flowToken]
    );

    if (paymentRows.length === 0) {
      if (env.NODE_ENV !== 'test') {
        console.warn(`[payments] Token Flow no encontrado en BD: ${flowToken}`);
      }
      return { found: false };
    }

    const payment = paymentRows[0];
    const { rows: bookingRows } = await client.query(
      `SELECT * FROM bookings WHERE id = $1 FOR UPDATE`,
      [payment.booking_id]
    );
    const booking = bookingRows[0];

    if (payment.status === 'paid') {
      return {
        found: true,
        idempotent: true,
        result: 'paid',
        bookingId: booking.id,
        paymentId: payment.id,
        shouldSendConfirmedEmails: false,
      };
    }

    const flowStatusCode = Number(flowStatus.status);
    const commerceMatches = flowStatus.commerceOrder === payment.commerce_order;
    const currencyMatches = String(flowStatus.currency || 'CLP') === 'CLP';
    const amountMatches = Number(flowStatus.amount) === Number(payment.amount);
    const hasMismatch = !commerceMatches || !currencyMatches || !amountMatches;
    const wasNonPendingAttempt = payment.status !== 'pending';
    const nextAmountPaid = Number(booking.amount_paid) + Number(payment.amount);
    const isOverpaid = nextAmountPaid > Number(booking.total_amount);

    if (flowStatusCode === 2) {
      const paidDate = flowStatus.paymentData?.date
        ? new Date(flowStatus.paymentData.date)
        : new Date();
      const validPaidAt = Number.isNaN(paidDate.getTime()) ? new Date() : paidDate;
      const methodDetail = flowStatus.paymentData?.media || 'Flow';

      await client.query(
        `
        UPDATE payments
        SET status = 'paid'::payment_status,
            flow_status = 2,
            paid_at = $2,
            method_detail = $3,
            raw_payload = $4::jsonb
        WHERE id = $1
        `,
        [payment.id, validPaidAt, methodDetail, JSON.stringify(flowStatus)]
      );

      let nextBookingStatus = booking.status;
      let requiresAttention = booking.requires_attention;
      let attentionReason = booking.attention_reason;

      if (wasNonPendingAttempt) {
        requiresAttention = true;
        attentionReason =
          'Pago recibido sobre un intento previamente anulado o rechazado: verificar posible doble pago.';
        await client.query(
          `
          UPDATE bookings
          SET amount_paid = amount_paid + $2,
              requires_attention = true,
              attention_reason = $3
          WHERE id = $1
          `,
          [booking.id, payment.amount, attentionReason]
        );
      } else if (hasMismatch) {
        requiresAttention = true;
        attentionReason =
          'El monto o commerceOrder devuelto por Flow no coincide con el pago registrado.';
        await client.query(
          `
          UPDATE bookings
          SET amount_paid = amount_paid + $2,
              requires_attention = true,
              attention_reason = $3
          WHERE id = $1
          `,
          [booking.id, payment.amount, attentionReason]
        );
      } else if (booking.status === 'pending_payment') {
        nextBookingStatus = 'confirmed';
        requiresAttention = isOverpaid;
        attentionReason = isOverpaid
          ? 'Sobrepago detectado: el monto pagado supera el total de la reserva.'
          : null;
        await client.query(
          `
          UPDATE bookings
          SET status = 'confirmed'::booking_status,
              confirmed_at = now(),
              expires_at = NULL,
              amount_paid = amount_paid + $2,
              requires_attention = $3,
              attention_reason = $4
          WHERE id = $1
          `,
          [booking.id, payment.amount, requiresAttention, attentionReason]
        );
      } else if (booking.status === 'expired') {
        await client.query('SAVEPOINT sp_reactivate_expired');
        try {
          requiresAttention = isOverpaid;
          attentionReason = isOverpaid
            ? 'Sobrepago detectado: el monto pagado supera el total de la reserva.'
            : booking.attention_reason;
          await client.query(
            `
            UPDATE bookings
            SET status = 'confirmed'::booking_status,
                confirmed_at = now(),
                expires_at = NULL,
                expired_at = NULL,
                amount_paid = amount_paid + $2,
                requires_attention = $3,
                attention_reason = $4
            WHERE id = $1
            `,
            [booking.id, payment.amount, requiresAttention, attentionReason]
          );
          await client.query('RELEASE SAVEPOINT sp_reactivate_expired');
          nextBookingStatus = 'confirmed';
        } catch (err) {
          await client.query('ROLLBACK TO SAVEPOINT sp_reactivate_expired');
          if (err.code === '23P01') {
            requiresAttention = true;
            attentionReason =
              'Pago tardío recibido sin fechas disponibles: gestionar reembolso o cambio de fecha.';
            await client.query(
              `
              UPDATE bookings
              SET amount_paid = amount_paid + $2,
                  requires_attention = true,
                  attention_reason = $3
              WHERE id = $1
              `,
              [booking.id, payment.amount, attentionReason]
            );
          } else {
            throw err;
          }
        }
      } else if (booking.status === 'cancelled') {
        requiresAttention = true;
        attentionReason = 'Pago recibido sobre una reserva previamente cancelada.';
        await client.query(
          `
          UPDATE bookings
          SET amount_paid = amount_paid + $2,
              requires_attention = true,
              attention_reason = $3
          WHERE id = $1
          `,
          [booking.id, payment.amount, attentionReason]
        );
      } else {
        if (isOverpaid) {
          requiresAttention = true;
          attentionReason = 'Sobrepago detectado: el monto pagado supera el total de la reserva.';
          await client.query(
            `
            UPDATE bookings
            SET amount_paid = amount_paid + $2,
                requires_attention = true,
                attention_reason = $3
            WHERE id = $1
            `,
            [booking.id, payment.amount, attentionReason]
          );
        } else {
          await client.query(
            `UPDATE bookings SET amount_paid = amount_paid + $2 WHERE id = $1`,
            [booking.id, payment.amount]
          );
        }
      }

      await client.query(
        `
        INSERT INTO booking_events (
          booking_id, event_type, from_status, to_status, actor_type, data
        )
        VALUES (
          $1, $2, $3::booking_status, $4::booking_status, 'flow', $5::jsonb
        )
        `,
        [
          booking.id,
          requiresAttention ? 'attention_flagged' : 'payment_confirmed',
          booking.status,
          nextBookingStatus,
          JSON.stringify({
            source,
            paymentId: payment.id,
            flowOrder: flowStatus.flowOrder,
            amount: payment.amount,
            methodDetail,
            previousPaymentStatus: payment.status,
            requiresAttention,
            attentionReason,
          }),
        ]
      );

      return {
        found: true,
        idempotent: false,
        result: 'paid',
        bookingId: booking.id,
        paymentId: payment.id,
        shouldSendConfirmedEmails:
          !wasNonPendingAttempt && nextBookingStatus === 'confirmed' && !hasMismatch,
      };
    }

    if (flowStatusCode === 3) {
      const methodDetail = flowStatus.paymentData?.media || 'Flow (Rechazado)';
      await client.query(
        `
        UPDATE payments
        SET status = 'rejected'::payment_status,
            flow_status = 3,
            method_detail = $2,
            raw_payload = $3::jsonb
        WHERE id = $1
        `,
        [payment.id, methodDetail, JSON.stringify(flowStatus)]
      );

      await client.query(
        `
        INSERT INTO booking_events (
          booking_id, event_type, from_status, to_status, actor_type, data
        )
        VALUES (
          $1, 'payment_rejected', $2::booking_status, $2::booking_status, 'flow', $3::jsonb
        )
        `,
        [
          booking.id,
          booking.status,
          JSON.stringify({ source, paymentId: payment.id, flowStatus: flowStatusCode }),
        ]
      );

      return {
        found: true,
        idempotent: false,
        result: 'rejected',
        bookingId: booking.id,
        paymentId: payment.id,
        shouldSendConfirmedEmails: false,
      };
    }

    if (flowStatusCode === 4) {
      await client.query(
        `
        UPDATE payments
        SET status = 'cancelled'::payment_status,
            flow_status = 4,
            raw_payload = $2::jsonb
        WHERE id = $1
        `,
        [payment.id, JSON.stringify(flowStatus)]
      );

      await client.query(
        `
        INSERT INTO booking_events (
          booking_id, event_type, from_status, to_status, actor_type, data
        )
        VALUES (
          $1, 'payment_cancelled', $2::booking_status, $2::booking_status, 'flow', $3::jsonb
        )
        `,
        [
          booking.id,
          booking.status,
          JSON.stringify({ source, paymentId: payment.id, flowStatus: flowStatusCode }),
        ]
      );

      return {
        found: true,
        idempotent: false,
        result: 'cancelled',
        bookingId: booking.id,
        paymentId: payment.id,
        shouldSendConfirmedEmails: false,
      };
    }

    await client.query(
      `
      UPDATE payments
      SET flow_status = $2,
          raw_payload = $3::jsonb
      WHERE id = $1
      `,
      [payment.id, flowStatusCode, JSON.stringify(flowStatus)]
    );

    return {
      found: true,
      idempotent: false,
      result: mapFlowStatusToResult(flowStatusCode),
      bookingId: booking.id,
      paymentId: payment.id,
      shouldSendConfirmedEmails: false,
    };
  });

  if (!txOutcome.found) {
    return {
      found: false,
      result: 'error',
      booking: null,
      payment: null,
      emails: [],
    };
  }

  const [relations, settings] = await Promise.all([
    findBookingWithRelationsById(txOutcome.bookingId),
    getBusinessSettings(),
  ]);

  let freshAccessToken = null;
  let emails = [];

  if (txOutcome.shouldSendConfirmedEmails && !relations.booking.access_token_hash) {
    freshAccessToken = randomToken(32);
    const tokenHash = sha256(freshAccessToken);
    await defaultQuery('UPDATE bookings SET access_token_hash = $1 WHERE id = $2', [
      tokenHash,
      txOutcome.bookingId,
    ]);
    relations.booking.access_token_hash = tokenHash;
  }

  const targetPayment =
    relations.payments.find((p) => p.id === txOutcome.paymentId) || relations.payments[0];

  if (txOutcome.shouldSendConfirmedEmails) {
    const emailAccessToken =
      freshAccessToken ||
      createSignedBookingSessionToken(
        relations.booking.code,
        relations.booking.access_token_hash
      );
    emails = await sendConfirmedBookingEmails({
      booking: {
        id: relations.booking.id,
        code: relations.booking.code,
        checkIn: relations.booking.check_in,
        checkOut: relations.booking.check_out,
        nights: Number(relations.booking.nights),
        guests: Number(relations.booking.guests),
        contactName: relations.booking.contact_name,
        contactEmail: relations.booking.contact_email,
        contactPhone: relations.booking.contact_phone,
        contactRut: relations.booking.contact_rut,
        customerNotes: relations.booking.customer_notes,
        paymentMode: relations.booking.payment_mode,
        amountPaid: Number(relations.booking.amount_paid),
        totalAmount: Number(relations.booking.total_amount),
      },
      payment: targetPayment,
      accommodation: {
        slug: relations.booking.accommodation_slug,
        name: relations.booking.accommodation_name,
      },
      location: {
        name: relations.booking.location_name,
        address: relations.booking.location_address,
      },
      extras: relations.extras,
      accessToken: emailAccessToken,
      settings,
    });
  }

  return {
    found: true,
    idempotent: Boolean(txOutcome.idempotent),
    result: txOutcome.result,
    booking: formatBookingDetailResponse(relations, settings),
    accessTokenHash: relations.booking.access_token_hash,
    ...(freshAccessToken ? { accessToken: freshAccessToken } : {}),
    payment: formatPaymentSummary(targetPayment),
    emails,
  };
}

export async function simulateFlowPayment({ flowToken, outcome, methodDetail }) {
  const { rows } = await defaultQuery(
    `
    SELECT p.*, b.contact_email
    FROM payments p
    INNER JOIN bookings b ON b.id = p.booking_id
    WHERE p.flow_token = $1
    `,
    [flowToken]
  );

  if (rows.length === 0) {
    throw notFound('No existe un intento de pago Flow con ese token.');
  }

  const p = rows[0];
  hydrateMockPayment({
    token: p.flow_token,
    flowOrder: p.flow_order,
    commerceOrder: p.commerce_order,
    amount: p.amount,
    currency: p.currency,
    email: p.contact_email,
    status: p.flow_status || 1,
    methodDetail: p.method_detail,
    paidAt: p.paid_at,
  });

  setMockOutcome(flowToken, outcome, methodDetail);
  return processFlowToken(flowToken, 'simulate');
}
