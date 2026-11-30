import crypto from 'node:crypto';
import { env } from '../../config/env.js';
import { AppError } from '../../lib/errors.js';
import { verifyFlowSignature } from './flow.signature.js';

const mockPayments = new Map();
let nextFlowOrder = 900001;

export function createMockPayment(params) {
  if (!verifyFlowSignature(params, env.FLOW_SECRET_KEY)) {
    throw new AppError(502, 'PAYMENT_PROVIDER_ERROR', 'Firma inválida en solicitud Flow mock.');
  }

  const token = `mock_${crypto.randomBytes(16).toString('hex')}`;
  const flowOrder = nextFlowOrder++;
  const nowIso = new Date().toISOString();

  mockPayments.set(token, {
    token,
    flowOrder,
    commerceOrder: String(params.commerceOrder),
    subject: String(params.subject || ''),
    currency: String(params.currency || 'CLP'),
    amount: Number(params.amount),
    email: String(params.email || ''),
    status: 1,
    methodDetail: null,
    paidAt: null,
    requestDate: nowIso,
  });

  const url = `${env.API_PUBLIC_URL}/api/dev/flow/pay`;
  return {
    url,
    token,
    flowOrder,
    redirectUrl: `${url}?token=${encodeURIComponent(token)}`,
  };
}

export function hydrateMockPayment({
  token,
  flowOrder,
  commerceOrder,
  amount,
  currency = 'CLP',
  email = '',
  status = 1,
  methodDetail = null,
  paidAt = null,
}) {
  if (!token || mockPayments.has(token)) {
    return mockPayments.get(token) || null;
  }

  const entry = {
    token,
    flowOrder: Number(flowOrder || nextFlowOrder++),
    commerceOrder: String(commerceOrder),
    subject: `Reserva ${commerceOrder}`,
    currency: String(currency || 'CLP'),
    amount: Number(amount),
    email: String(email || ''),
    status: Number(status || 1),
    methodDetail,
    paidAt: paidAt ? new Date(paidAt).toISOString() : null,
    requestDate: new Date().toISOString(),
  };
  mockPayments.set(token, entry);
  return entry;
}

export function setMockOutcome(token, outcome, methodDetail = null) {
  const entry = mockPayments.get(token);
  if (!entry) {
    return null;
  }

  if (outcome === 'paid') {
    entry.status = 2;
    entry.paidAt = new Date().toISOString();
    entry.methodDetail = methodDetail || 'Webpay Plus (Simulado)';
  } else if (outcome === 'rejected') {
    entry.status = 3;
    entry.paidAt = null;
    entry.methodDetail = methodDetail || 'Pago rechazado (Simulado)';
  } else {
    entry.status = 4;
    entry.paidAt = null;
    entry.methodDetail = methodDetail || 'Pago anulado (Simulado)';
  }

  return entry;
}

export function getMockPaymentStatus(params) {
  if (!verifyFlowSignature(params, env.FLOW_SECRET_KEY)) {
    throw new AppError(502, 'PAYMENT_PROVIDER_ERROR', 'Firma inválida en getStatus Flow mock.');
  }

  const entry = mockPayments.get(params.token);
  if (!entry) {
    return null;
  }

  return {
    flowOrder: entry.flowOrder,
    commerceOrder: entry.commerceOrder,
    requestDate: entry.requestDate,
    status: entry.status,
    subject: entry.subject,
    currency: entry.currency,
    amount: entry.amount,
    payer: entry.email,
    paymentData:
      entry.status === 2
        ? {
            date: entry.paidAt,
            media: entry.methodDetail || 'Webpay Plus (Simulado)',
            conversionDate: entry.paidAt,
            conversionRate: 1,
            amount: entry.amount,
            currency: entry.currency,
            fee: 0,
            balance: entry.amount,
            transferDate: null,
          }
        : null,
  };
}
