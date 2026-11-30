import { env } from '../../config/env.js';
import { badGateway } from '../../lib/errors.js';
import { createMockPayment, getMockPaymentStatus } from './flow.mock.js';
import { signFlowParams } from './flow.signature.js';

export async function createFlowPayment({
  commerceOrder,
  subject,
  amount,
  email,
  bookingCode,
  timeoutSeconds = 1800,
}) {
  const params = {
    apiKey: env.FLOW_API_KEY,
    commerceOrder,
    subject: String(subject).slice(0, 255),
    currency: 'CLP',
    amount: Math.trunc(Number(amount)),
    email,
    urlConfirmation: `${env.API_PUBLIC_URL}/api/payments/flow/confirm`,
    urlReturn: `${env.API_PUBLIC_URL}/api/payments/flow/return`,
    paymentMethod: env.FLOW_PAYMENT_METHOD,
    timeout: Math.max(60, Math.trunc(Number(timeoutSeconds))),
    optional: JSON.stringify({ bookingCode }),
  };
  params.s = signFlowParams(params, env.FLOW_SECRET_KEY);

  if (env.FLOW_MOCK) {
    return createMockPayment(params);
  }

  try {
    const body = new URLSearchParams(
      Object.entries(params).map(([k, v]) => [k, String(v)])
    );

    const response = await fetch(`${env.FLOW_API_URL}/payment/create`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded',
      },
      body: body.toString(),
    });

    const data = await response.json().catch(() => null);
    if (!response.ok || !data || !data.url || !data.token) {
      throw badGateway('Flow rechazó la creación del intento de pago.', data || undefined);
    }

    return {
      url: data.url,
      token: data.token,
      flowOrder: Number(data.flowOrder),
      redirectUrl: `${data.url}?token=${encodeURIComponent(data.token)}`,
    };
  } catch (err) {
    if (err?.statusCode === 502) throw err;
    throw badGateway(`No fue posible conectar con Flow: ${err.message}`);
  }
}

export async function getFlowPaymentStatus(token) {
  const params = {
    apiKey: env.FLOW_API_KEY,
    token: String(token),
  };
  params.s = signFlowParams(params, env.FLOW_SECRET_KEY);

  if (env.FLOW_MOCK) {
    return getMockPaymentStatus(params);
  }

  try {
    const qs = new URLSearchParams(
      Object.entries(params).map(([k, v]) => [k, String(v)])
    ).toString();

    const response = await fetch(`${env.FLOW_API_URL}/payment/getStatus?${qs}`, {
      method: 'GET',
    });

    const data = await response.json().catch(() => null);
    if (!response.ok || !data) {
      if (response.status === 404 || response.status === 400) {
        return null;
      }
      throw badGateway('Error consultando estado de pago en Flow.', data || undefined);
    }
    return data;
  } catch (err) {
    if (err?.statusCode === 502) throw err;
    throw badGateway(`Error de red consultando Flow getStatus: ${err.message}`);
  }
}
