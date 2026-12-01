import { config } from '@/config';
import { ApiError } from '@/api/apiError';

let mockApiPromise = null;

async function loadMockApi() {
  if (import.meta.env.PROD && import.meta.env.MODE !== 'test') {
    throw new ApiError(503, 'API_UNAVAILABLE', 'El servidor no está disponible en este momento.');
  }
  if (!mockApiPromise) {
    mockApiPromise = import('@/api/mockApi').then((mod) => mod.mockApi);
  }
  return mockApiPromise;
}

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

  if (res.status === 204 || res.status === 205) {
    return null;
  }

  if (!isJson && config.allowLocalFallback) {
    const invalidErr = new Error('Non-JSON response from API');
    invalidErr.isFallbackTrigger = true;
    throw invalidErr;
  }

  return body;
}

function buildQueryString(params = {}) {
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value === undefined || value === null || value === '') continue;
    search.set(key, String(value));
  }
  const qs = search.toString();
  return qs ? `?${qs}` : '';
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
      async () => (await loadMockApi()).getLocations()
    );
  },

  getAccommodations() {
    return withFallback(
      () => fetchJson('/accommodations'),
      async () => (await loadMockApi()).getAccommodations()
    );
  },

  getAccommodation(slug) {
    return withFallback(
      () => fetchJson(`/accommodations/${encodeURIComponent(slug)}`),
      async () => (await loadMockApi()).getAccommodation(slug)
    );
  },

  getAvailability(slug, from, to) {
    const params = new URLSearchParams();
    if (from) params.set('from', from);
    if (to) params.set('to', to);
    const qs = params.toString() ? `?${params.toString()}` : '';
    return withFallback(
      () => fetchJson(`/accommodations/${encodeURIComponent(slug)}/availability${qs}`),
      async () => (await loadMockApi()).getAvailability(slug, from, to)
    );
  },

  getExtras() {
    return withFallback(
      () => fetchJson('/extras'),
      async () => (await loadMockApi()).getExtras()
    );
  },

  getReviews() {
    return withFallback(
      () => fetchJson('/reviews'),
      async () => (await loadMockApi()).getReviews()
    );
  },

  getConfig() {
    return withFallback(
      () => fetchJson('/config'),
      async () => (await loadMockApi()).getPublicConfig()
    );
  },

  postQuote(payload) {
    return withFallback(
      () =>
        fetchJson('/quote', {
          method: 'POST',
          body: JSON.stringify(payload),
        }),
      async () => (await loadMockApi()).postQuote(payload)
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
      async () => (await loadMockApi()).createBooking(payload, idempotencyKey)
    );
  },

  establishBookingSession(code, token) {
    return withTransactionalFallback(
      () =>
        fetchJson(`/bookings/${encodeURIComponent(code)}/session`, {
          method: 'POST',
          body: JSON.stringify({ token }),
        }),
      async () => (await loadMockApi()).establishBookingSession(code, token)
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
      async () => (await loadMockApi()).retryBookingPayment(code, accessToken)
    );
  },

  simulateFlowPayment(payload) {
    return withTransactionalFallback(
      () =>
        fetchJson('/payments/flow/simulate', {
          method: 'POST',
          body: JSON.stringify(payload),
        }),
      async () => (await loadMockApi()).simulateFlowPayment(payload)
    );
  },

  getBooking(code, accessToken) {
    const headers = accessToken ? { 'X-Booking-Token': accessToken } : {};
    return withTransactionalFallback(
      () => fetchJson(`/bookings/${encodeURIComponent(code)}`, { headers }),
      async () => (await loadMockApi()).getBooking(code, accessToken)
    );
  },

  sendChatMessage(payload) {
    return withChatFallback(
      () =>
        fetchJson('/chat/messages', {
          method: 'POST',
          body: JSON.stringify(payload),
        }),
      async () => (await loadMockApi()).sendChatMessage(payload)
    );
  },

  getChatSession(token) {
    return withChatFallback(
      () => fetchJson(`/chat/sessions/${encodeURIComponent(token)}`),
      async () => (await loadMockApi()).getChatSession(token)
    );
  },

  createChatIncident(payload) {
    return withChatFallback(
      () =>
        fetchJson('/chat/incidents', {
          method: 'POST',
          body: JSON.stringify(payload),
        }),
      async () => (await loadMockApi()).createChatIncident(payload)
    );
  },

  admin: {
    login(payload) {
      return withTransactionalFallback(
        () =>
          fetchJson('/admin/auth/login', {
            method: 'POST',
            body: JSON.stringify(payload),
          }),
        async () => (await loadMockApi()).admin.login(payload)
      );
    },

    devLogin(payload = {}) {
      return withTransactionalFallback(
        () =>
          fetchJson('/admin/auth/dev-login', {
            method: 'POST',
            body: JSON.stringify(payload),
          }),
        async () => (await loadMockApi()).admin.devLogin(payload)
      );
    },

    getMe() {
      return withTransactionalFallback(
        () => fetchJson('/admin/auth/me'),
        async () => (await loadMockApi()).admin.getMe()
      );
    },

    logout() {
      return withTransactionalFallback(
        () =>
          fetchJson('/admin/auth/logout', {
            method: 'POST',
            body: JSON.stringify({}),
          }),
        async () => (await loadMockApi()).admin.logout()
      );
    },

    getProfile() {
      return withTransactionalFallback(
        () => fetchJson('/admin/profile'),
        async () => (await loadMockApi()).admin.getProfile()
      );
    },

    updateProfile(payload) {
      return withTransactionalFallback(
        () =>
          fetchJson('/admin/profile', {
            method: 'PATCH',
            body: JSON.stringify(payload),
          }),
        async () => (await loadMockApi()).admin.updateProfile(payload)
      );
    },

    changePassword(payload) {
      return withTransactionalFallback(
        () =>
          fetchJson('/admin/profile/password', {
            method: 'POST',
            body: JSON.stringify(payload),
          }),
        async () => (await loadMockApi()).admin.changePassword(payload)
      );
    },

    getTeam() {
      return withTransactionalFallback(
        () => fetchJson('/admin/team'),
        async () => (await loadMockApi()).admin.getTeam()
      );
    },

    createTeamMember(payload) {
      return withTransactionalFallback(
        () =>
          fetchJson('/admin/team', {
            method: 'POST',
            body: JSON.stringify(payload),
          }),
        async () => (await loadMockApi()).admin.createTeamMember(payload)
      );
    },

    updateTeamMember(id, payload) {
      return withTransactionalFallback(
        () =>
          fetchJson(`/admin/team/${encodeURIComponent(id)}`, {
            method: 'PATCH',
            body: JSON.stringify(payload),
          }),
        async () => (await loadMockApi()).admin.updateTeamMember(id, payload)
      );
    },

    getOverview() {
      return withTransactionalFallback(
        () => fetchJson('/admin/overview'),
        async () => (await loadMockApi()).admin.getOverview()
      );
    },

    getBookings(filters = {}) {
      const qs = buildQueryString(filters);
      return withTransactionalFallback(
        () => fetchJson(`/admin/bookings${qs}`),
        async () => (await loadMockApi()).admin.getBookings(filters)
      );
    },

    getBooking(id) {
      return withTransactionalFallback(
        () => fetchJson(`/admin/bookings/${encodeURIComponent(id)}`),
        async () => (await loadMockApi()).admin.getBooking(id)
      );
    },

    updateBooking(id, payload) {
      return withTransactionalFallback(
        () =>
          fetchJson(`/admin/bookings/${encodeURIComponent(id)}`, {
            method: 'PATCH',
            body: JSON.stringify(payload),
          }),
        async () => (await loadMockApi()).admin.updateBooking(id, payload)
      );
    },

    changeBookingStatus(id, payload) {
      return withTransactionalFallback(
        () =>
          fetchJson(`/admin/bookings/${encodeURIComponent(id)}/status`, {
            method: 'POST',
            body: JSON.stringify(payload),
          }),
        async () => (await loadMockApi()).admin.changeBookingStatus(id, payload)
      );
    },

    createManualPayment(id, payload) {
      return withTransactionalFallback(
        () =>
          fetchJson(`/admin/bookings/${encodeURIComponent(id)}/payments`, {
            method: 'POST',
            body: JSON.stringify(payload),
          }),
        async () => (await loadMockApi()).admin.createManualPayment(id, payload)
      );
    },

    resendBookingEmail(id, payload) {
      return withTransactionalFallback(
        () =>
          fetchJson(`/admin/bookings/${encodeURIComponent(id)}/emails`, {
            method: 'POST',
            body: JSON.stringify(payload),
          }),
        async () => (await loadMockApi()).admin.resendBookingEmail(id, payload)
      );
    },

    getPayments(filters = {}) {
      const qs = buildQueryString(filters);
      return withTransactionalFallback(
        () => fetchJson(`/admin/payments${qs}`),
        async () => (await loadMockApi()).admin.getPayments(filters)
      );
    },

    voidPayment(id, payload) {
      return withTransactionalFallback(
        () =>
          fetchJson(`/admin/payments/${encodeURIComponent(id)}/void`, {
            method: 'POST',
            body: JSON.stringify(payload),
          }),
        async () => (await loadMockApi()).admin.voidPayment(id, payload)
      );
    },

    refundPayment(id, payload) {
      return withTransactionalFallback(
        () =>
          fetchJson(`/admin/payments/${encodeURIComponent(id)}/refund`, {
            method: 'POST',
            body: JSON.stringify(payload),
          }),
        async () => (await loadMockApi()).admin.refundPayment(id, payload)
      );
    },

    getEmails(filters = {}) {
      const qs = buildQueryString(filters);
      return withTransactionalFallback(
        () => fetchJson(`/admin/emails${qs}`),
        async () => (await loadMockApi()).admin.getEmails(filters)
      );
    },

    getEmail(id) {
      return withTransactionalFallback(
        () => fetchJson(`/admin/emails/${encodeURIComponent(id)}`),
        async () => (await loadMockApi()).admin.getEmail(id)
      );
    },

    sendEmail(payload) {
      return withTransactionalFallback(
        () =>
          fetchJson('/admin/emails/send', {
            method: 'POST',
            body: JSON.stringify(payload),
          }),
        async () => (await loadMockApi()).admin.sendEmail(payload)
      );
    },

    retryEmail(id) {
      return withTransactionalFallback(
        () =>
          fetchJson(`/admin/emails/${encodeURIComponent(id)}/retry`, {
            method: 'POST',
            body: JSON.stringify({}),
          }),
        async () => (await loadMockApi()).admin.retryEmail(id)
      );
    },
  },
};

export { ApiError };
