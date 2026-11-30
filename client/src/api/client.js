import { config } from '@/config';
import { ApiError, mockApi } from '@/api/mockApi';

async function fetchJson(path, options = {}) {
  const url = `${config.apiBaseUrl}${path}`;
  const res = await fetch(url, {
    credentials: 'include',
    ...options,
    headers: {
      'Content-Type': 'application/json',
      'X-Requested-With': 'fetch',
      ...(options.headers || {}),
    },
  });

  const contentType = res.headers.get('content-type') || '';
  const isJson = contentType.includes('application/json');
  const body = isJson ? await res.json().catch(() => null) : null;

  if (!res.ok) {
    if ((res.status >= 502 || (res.status >= 500 && !isJson)) && config.allowLocalFallback) {
      const proxyErr = new Error(`Backend unavailable (${res.status})`);
      proxyErr.isFallbackTrigger = true;
      throw proxyErr;
    }

    const errData = body?.error || {};
    throw new ApiError(
      res.status,
      errData.code || 'API_ERROR',
      errData.message || `Error ${res.status} al comunicarse con el servidor.`,
      errData.details || null
    );
  }

  if (!isJson && config.allowLocalFallback) {
    const invalidErr = new Error('Non-JSON response from API');
    invalidErr.isFallbackTrigger = true;
    throw invalidErr;
  }

  return body;
}

function shouldFallback(err) {
  if (!config.allowLocalFallback) return false;
  if (err instanceof ApiError) return false;
  if (err?.isFallbackTrigger) return true;
  return err instanceof TypeError || err?.name === 'TypeError' || err?.name === 'FetchError';
}

async function withFallback(remoteFn, localFn) {
  if (config.useMocks) {
    return localFn();
  }
  try {
    return await remoteFn();
  } catch (err) {
    if (shouldFallback(err)) {
      return localFn();
    }
    throw err;
  }
}

async function withTransactionalFallback(remoteFn, localFn) {
  if (config.useMocks || config.isTestMode) {
    return localFn();
  }
  return remoteFn();
}

async function withChatFallback(remoteFn, localFn) {
  if (config.useMocks) {
    return localFn();
  }
  try {
    return await remoteFn();
  } catch (err) {
    if (
      shouldFallback(err) ||
      (config.allowLocalFallback && err instanceof ApiError && err.status === 404)
    ) {
      return localFn();
    }
    throw err;
  }
}

export const api = {
  getLocations() {
    return withFallback(
      () => fetchJson('/locations'),
      () => mockApi.getLocations()
    );
  },

  getAccommodations() {
    return withFallback(
      () => fetchJson('/accommodations'),
      () => mockApi.getAccommodations()
    );
  },

  getAccommodation(slug) {
    return withFallback(
      () => fetchJson(`/accommodations/${encodeURIComponent(slug)}`),
      () => mockApi.getAccommodation(slug)
    );
  },

  getAvailability(slug, from, to) {
    const params = new URLSearchParams();
    if (from) params.set('from', from);
    if (to) params.set('to', to);
    const qs = params.toString() ? `?${params.toString()}` : '';
    return withFallback(
      () => fetchJson(`/accommodations/${encodeURIComponent(slug)}/availability${qs}`),
      () => mockApi.getAvailability(slug, from, to)
    );
  },

  getExtras() {
    return withFallback(
      () => fetchJson('/extras'),
      () => mockApi.getExtras()
    );
  },

  getReviews() {
    return withFallback(
      () => fetchJson('/reviews'),
      () => mockApi.getReviews()
    );
  },

  getConfig() {
    return withFallback(
      () => fetchJson('/config'),
      () => mockApi.getPublicConfig()
    );
  },

  postQuote(payload) {
    return withFallback(
      () =>
        fetchJson('/quote', {
          method: 'POST',
          body: JSON.stringify(payload),
        }),
      () => mockApi.postQuote(payload)
    );
  },

  createBooking(payload, idempotencyKey) {
    const headers = idempotencyKey ? { 'Idempotency-Key': idempotencyKey } : {};
    return withTransactionalFallback(
      () =>
        fetchJson('/bookings', {
          method: 'POST',
          headers,
          body: JSON.stringify(payload),
        }),
      () => mockApi.createBooking(payload, idempotencyKey)
    );
  },

  establishBookingSession(code, token) {
    return withTransactionalFallback(
      () =>
        fetchJson(`/bookings/${encodeURIComponent(code)}/session`, {
          method: 'POST',
          body: JSON.stringify({ token }),
        }),
      () => mockApi.establishBookingSession(code, token)
    );
  },

  retryBookingPayment(code, accessToken) {
    const headers = accessToken ? { 'X-Booking-Token': accessToken } : {};
    return withTransactionalFallback(
      () =>
        fetchJson(`/bookings/${encodeURIComponent(code)}/pay`, {
          method: 'POST',
          headers,
        }),
      () => mockApi.retryBookingPayment(code, accessToken)
    );
  },

  simulateFlowPayment(payload) {
    return withTransactionalFallback(
      () =>
        fetchJson('/payments/flow/simulate', {
          method: 'POST',
          body: JSON.stringify(payload),
        }),
      () => mockApi.simulateFlowPayment(payload)
    );
  },

  getBooking(code, accessToken) {
    const headers = accessToken ? { 'X-Booking-Token': accessToken } : {};
    return withTransactionalFallback(
      () => fetchJson(`/bookings/${encodeURIComponent(code)}`, { headers }),
      () => mockApi.getBooking(code, accessToken)
    );
  },

  sendChatMessage(payload) {
    return withChatFallback(
      () =>
        fetchJson('/chat/messages', {
          method: 'POST',
          body: JSON.stringify(payload),
        }),
      () => mockApi.sendChatMessage(payload)
    );
  },

  getChatSession(token) {
    return withChatFallback(
      () => fetchJson(`/chat/sessions/${encodeURIComponent(token)}`),
      () => mockApi.getChatSession(token)
    );
  },

  createChatIncident(payload) {
    return withChatFallback(
      () =>
        fetchJson('/chat/incidents', {
          method: 'POST',
          body: JSON.stringify(payload),
        }),
      () => mockApi.createChatIncident(payload)
    );
  },
};

export { ApiError };
