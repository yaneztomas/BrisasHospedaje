import {
  ACCOMMODATIONS,
  EXTRAS,
  LOCATIONS,
  PUBLIC_CONFIG_FALLBACK,
  REVIEWS,
  REVIEWS_SUMMARY,
  SITE_INFO,
} from '@/data/fallbackData';
import {
  addDays,
  diffDays,
  eachNight,
  todayInSantiago,
} from '@/utils/dates';
import { validateRut } from '@/utils/rut';
import { buildWhatsAppUrl } from '@/utils/whatsapp';

const STORAGE_KEY = 'brisas_mock_bookings_v1';
const CHAT_STORAGE_KEY = 'brisas_mock_chat_sessions_v1';

export class ApiError extends Error {
  constructor(status, code, message, details = null) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

function readPersistedBookings() {
  try {
    if (typeof sessionStorage === 'undefined') return [];
    const raw = sessionStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function writePersistedBookings(bookings) {
  try {
    if (typeof sessionStorage !== 'undefined') {
      sessionStorage.setItem(STORAGE_KEY, JSON.stringify(bookings));
    }
  } catch {
  }
}

let memoryBookings = readPersistedBookings();
let memoryChatSessions = readPersistedChatSessions();
const idempotencyStore = new Map();
const authorizedBookingSessions = new Map();

function readPersistedChatSessions() {
  try {
    if (typeof sessionStorage === 'undefined') return {};
    const raw = sessionStorage.getItem(CHAT_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

function writePersistedChatSessions(sessions) {
  try {
    if (typeof sessionStorage !== 'undefined') {
      sessionStorage.setItem(CHAT_STORAGE_KEY, JSON.stringify(sessions));
    }
  } catch {
  }
}

function syncBookingsFromStorage() {
  const stored = readPersistedBookings();
  if (stored.length >= memoryBookings.length) {
    memoryBookings = stored;
  }
  return memoryBookings;
}

function saveBookings(list) {
  memoryBookings = list;
  writePersistedBookings(list);
}

export function resetMockStore() {
  memoryBookings = [];
  memoryChatSessions = {};
  idempotencyStore.clear();
  authorizedBookingSessions.clear();
  try {
    if (typeof sessionStorage !== 'undefined') {
      sessionStorage.removeItem(STORAGE_KEY);
      sessionStorage.removeItem(CHAT_STORAGE_KEY);
    }
  } catch {
  }
}

function generateBookingCode(existingCodes) {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  for (let attempt = 0; attempt < 20; attempt += 1) {
    let suffix = '';
    for (let i = 0; i < 6; i += 1) {
      suffix += alphabet[Math.floor(Math.random() * alphabet.length)];
    }
    const code = `BQ-${suffix}`;
    if (!existingCodes.has(code)) return code;
  }
  return `BQ-${Date.now().toString(36).toUpperCase().slice(-6)}`;
}

function randomToken() {
  const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789_-';
  let out = '';
  for (let i = 0; i < 32; i += 1) {
    out += chars[Math.floor(Math.random() * chars.length)];
  }
  return out;
}

function findAccommodation(slug) {
  return ACCOMMODATIONS.find((item) => item.slug === slug) || null;
}

function getActiveUnavailableNights(slug) {
  const nowMs = Date.now();
  const bookings = syncBookingsFromStorage();

  const bookedNights = bookings
    .filter((b) => {
      if (b.accommodation.slug !== slug) return false;
      if (b.status === 'confirmed' || b.status === 'completed') return true;
      if (b.status === 'pending_payment') {
        return !b.expiresAt || new Date(b.expiresAt).getTime() > nowMs;
      }
      return false;
    })
    .flatMap((b) => eachNight(b.checkIn, b.checkOut));

  return Array.from(new Set(bookedNights)).sort();
}

function formatBookingOutput(record) {
  return {
    code: record.code,
    status: record.status,
    accommodation: {
      slug: record.accommodation.slug,
      name: record.accommodation.name,
      coverImage: record.accommodation.coverImage,
      locationName: record.accommodation.locationName,
      locationAddress: record.accommodation.locationAddress,
    },
    checkIn: record.checkIn,
    checkOut: record.checkOut,
    nights: record.nights,
    guests: record.guests,
    extras: record.extras,
    totals: record.totals,
    paymentMode: record.paymentMode,
    expiresAt: record.expiresAt,
    customer: record.customer,
    notes: record.notes || '',
    payments: record.payments,
    emails: record.emails || [],
    stayInfo: {
      checkInTime: SITE_INFO.checkInTime,
      checkOutTime: SITE_INFO.checkOutTime,
      address: record.accommodation.locationAddress || SITE_INFO.address,
      whatsapp: SITE_INFO.whatsapp,
    },
    canRetryPayment: record.status === 'pending_payment' || record.status === 'expired',
    confirmedAt: record.confirmedAt || null,
    createdAt: record.createdAt,
  };
}

export const mockApi = {
  async getLocations() {
    return { items: LOCATIONS };
  },

  async getAccommodations() {
    return { items: ACCOMMODATIONS };
  },

  async getAccommodation(slug) {
    const acc = findAccommodation(slug);
    if (!acc) {
      throw new ApiError(404, 'NOT_FOUND', 'Alojamiento no encontrado.');
    }
    return acc;
  },

  async getAvailability(slug, from, to) {
    const acc = findAccommodation(slug);
    if (!acc) {
      throw new ApiError(404, 'NOT_FOUND', 'Alojamiento no encontrado.');
    }
    const today = todayInSantiago();
    const rangeFrom = from || today;
    const rangeTo = to || addDays(rangeFrom, 180);
    const unavailableNights = getActiveUnavailableNights(slug).filter(
      (dateStr) => dateStr >= rangeFrom && dateStr < rangeTo
    );

    return {
      slug: acc.slug,
      from: rangeFrom,
      to: rangeTo,
      minNights: acc.minNights,
      unavailableNights,
      seasonalRates: [],
    };
  },

  async getExtras() {
    return { items: EXTRAS };
  },

  async getReviews() {
    return {
      summary: REVIEWS_SUMMARY,
      items: REVIEWS,
    };
  },

  async getPublicConfig() {
    return {
      ...PUBLIC_CONFIG_FALLBACK,
      today: todayInSantiago(),
    };
  },

  async postQuote(payload) {
    const acc = findAccommodation(payload?.accommodationSlug);
    if (!acc) {
      throw new ApiError(404, 'NOT_FOUND', 'Alojamiento no encontrado.');
    }

    const { checkIn, checkOut } = payload;
    const guests = Number(payload.guests || 1);
    const requestedExtras = Array.isArray(payload.extras) ? payload.extras : [];
    const paymentMode = payload.paymentMode === 'full' ? 'full' : 'deposit';
    const today = todayInSantiago();
    const nights = diffDays(checkIn, checkOut);
    const issues = [];

    if (!checkIn || !checkOut || checkIn < today || nights <= 0) {
      issues.push({
        code: 'DATE_OUT_OF_RANGE',
        message: 'Las fechas seleccionadas no son válidas.',
      });
    } else if (nights < acc.minNights) {
      issues.push({
        code: 'MIN_NIGHTS',
        message: `La estadía mínima para ${acc.name} es de ${acc.minNights} ${
          acc.minNights === 1 ? 'noche' : 'noches'
        }.`,
      });
    }

    if (guests < 1 || guests > acc.capacityMax) {
      issues.push({
        code: 'CAPACITY_EXCEEDED',
        message: `La capacidad máxima de ${acc.name} es de ${acc.capacityMax} personas.`,
      });
    }

    const stayNights = nights > 0 ? eachNight(checkIn, checkOut) : [];
    const occupiedSet = new Set(getActiveUnavailableNights(acc.slug));
    const conflictingNights = stayNights.filter((d) => occupiedSet.has(d));
    if (conflictingNights.length > 0) {
      issues.push({
        code: 'DATES_UNAVAILABLE',
        message: 'Algunas noches del rango seleccionado ya se encuentran ocupadas.',
      });
    }

    const nightly = stayNights.map((date) => ({
      date,
      price: acc.pricePerNight,
      rateName: 'Tarifa Base',
    }));
    const lodgingTotal = nightly.reduce((sum, item) => sum + item.price, 0);

    const extrasQuote = [];
    for (const reqExtra of requestedExtras) {
      const qty = Number(reqExtra.quantity || 0);
      if (qty <= 0) continue;
      const catalogExtra = EXTRAS.find((e) => e.slug === reqExtra.slug);
      if (!catalogExtra) {
        issues.push({
          code: 'EXTRA_UNAVAILABLE',
          message: `El servicio adicional "${reqExtra.slug}" no está disponible.`,
        });
        continue;
      }
      if (
        Array.isArray(catalogExtra.allowedAccommodationTypes) &&
        !catalogExtra.allowedAccommodationTypes.includes(acc.type)
      ) {
        issues.push({
          code: 'EXTRA_UNAVAILABLE',
          message: `${catalogExtra.name} es exclusivo para cabañas y no está disponible para ${acc.name}.`,
        });
        continue;
      }
      if (qty > catalogExtra.maxQuantity) {
        issues.push({
          code: 'EXTRA_UNAVAILABLE',
          message: `Cantidad máxima para ${catalogExtra.name} es ${catalogExtra.maxQuantity}.`,
        });
        continue;
      }
      let subtotal = catalogExtra.price * qty;
      if (catalogExtra.pricingUnit === 'per_night') {
        subtotal = catalogExtra.price * Math.max(1, nights) * qty;
      }
      extrasQuote.push({
        slug: catalogExtra.slug,
        name: catalogExtra.name,
        pricingUnit: catalogExtra.pricingUnit,
        unitPrice: catalogExtra.price,
        quantity: qty,
        subtotal,
      });
    }

    const extrasTotal = extrasQuote.reduce((sum, item) => sum + item.subtotal, 0);
    const discountTotal = 0;
    const total = lodgingTotal + extrasTotal - discountTotal;
    const depositPercent = PUBLIC_CONFIG_FALLBACK.payment.depositPercent;
    const amountDueNow =
      paymentMode === 'full' ? total : Math.ceil((total * depositPercent) / 100);
    const balanceDue = total - amountDueNow;

    return {
      accommodation: {
        slug: acc.slug,
        name: acc.name,
      },
      checkIn,
      checkOut,
      nights: Math.max(0, nights),
      guests,
      available: issues.length === 0,
      issues,
      nightly,
      extras: extrasQuote,
      minNights: acc.minNights,
      lodgingTotal,
      extrasTotal,
      discountTotal,
      total,
      paymentMode,
      depositPercent,
      amountDueNow,
      balanceDue,
      currency: 'CLP',
    };
  },

  async createBooking(payload, idempotencyKey) {
    const serializedBody = JSON.stringify(payload);
    if (idempotencyKey && idempotencyStore.has(idempotencyKey)) {
      const cached = idempotencyStore.get(idempotencyKey);
      if (cached.body !== serializedBody) {
        throw new ApiError(
          409,
          'IDEMPOTENCY_CONFLICT',
          'Esta solicitud ya fue procesada con datos distintos.'
        );
      }
      return cached.response;
    }

    const customer = payload?.customer || {};
    if (!customer.fullName || customer.fullName.trim().length < 3) {
      throw new ApiError(400, 'VALIDATION_ERROR', 'Ingresa tu nombre y apellido completo.');
    }
    if (!customer.email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(customer.email.trim())) {
      throw new ApiError(400, 'VALIDATION_ERROR', 'Ingresa un email válido.');
    }
    if (!customer.phone || customer.phone.trim().length < 8) {
      throw new ApiError(400, 'VALIDATION_ERROR', 'Ingresa un teléfono / WhatsApp válido.');
    }
    if (customer.rut && !validateRut(customer.rut)) {
      throw new ApiError(400, 'VALIDATION_ERROR', 'El RUT ingresado no es válido.');
    }

    const quote = await this.postQuote(payload);
    if (!quote.available) {
      const conflictIssue = quote.issues.find((i) => i.code === 'DATES_UNAVAILABLE');
      if (conflictIssue) {
        throw new ApiError(409, 'DATES_UNAVAILABLE', conflictIssue.message, {
          issues: quote.issues,
        });
      }
      throw new ApiError(
        422,
        quote.issues[0]?.code || 'VALIDATION_ERROR',
        quote.issues[0]?.message || 'No pudimos validar los datos de la reserva.',
        { issues: quote.issues }
      );
    }

    const acc = findAccommodation(payload.accommodationSlug);
    const bookings = syncBookingsFromStorage();
    const existingCodes = new Set(bookings.map((b) => b.code));
    const code = generateBookingCode(existingCodes);
    const accessToken = randomToken();
    const flowToken = `MOCK-FLOW-${code}-${Date.now()}`;
    const nowIso = new Date().toISOString();
    const expiresAt = new Date(Date.now() + 30 * 60 * 1000).toISOString();

    const record = {
      code,
      accessToken,
      status: 'pending_payment',
      accommodation: {
        slug: acc.slug,
        name: acc.name,
        coverImage: acc.images?.[0]?.url || '/img/hero-bg.jpg',
        locationName: acc.locationName,
        locationAddress: acc.locationAddress,
      },
      checkIn: quote.checkIn,
      checkOut: quote.checkOut,
      nights: quote.nights,
      guests: quote.guests,
      extras: quote.extras,
      totals: {
        lodgingTotal: quote.lodgingTotal,
        extrasTotal: quote.extrasTotal,
        discountTotal: quote.discountTotal,
        total: quote.total,
        amountDueNow: quote.amountDueNow,
        amountPaid: 0,
        balanceDue: quote.total,
        currency: 'CLP',
      },
      paymentMode: quote.paymentMode,
      depositPercent: quote.depositPercent,
      expiresAt,
      customer: {
        fullName: customer.fullName.trim(),
        email: customer.email.trim().toLowerCase(),
        phone: customer.phone.trim(),
        rut: customer.rut ? customer.rut.trim() : null,
      },
      notes: payload.notes ? payload.notes.trim() : '',
      payments: [
        {
          provider: 'flow',
          status: 'pending',
          amount: quote.amountDueNow,
          commerceOrder: `${code}-1`,
          flowToken,
          flowOrder: null,
          flowStatus: 1,
          methodDetail: null,
          paidAt: null,
        },
      ],
      emails: [],
      confirmedAt: null,
      createdAt: nowIso,
    };

    saveBookings([...bookings, record]);
    authorizedBookingSessions.set(record.code, accessToken);

    const response = {
      booking: {
        code: record.code,
        status: record.status,
        accommodation: {
          slug: record.accommodation.slug,
          name: record.accommodation.name,
        },
        checkIn: record.checkIn,
        checkOut: record.checkOut,
        nights: record.nights,
        guests: record.guests,
        total: record.totals.total,
        amountDueNow: record.totals.amountDueNow,
        balanceDue: quote.balanceDue,
        currency: 'CLP',
        expiresAt: record.expiresAt,
      },
      accessToken,
      payment: {
        provider: 'flow',
        flowToken,
        redirectUrl: `/reserva/${record.code}`,
      },
    };

    if (idempotencyKey) {
      idempotencyStore.set(idempotencyKey, { body: serializedBody, response });
    }

    return response;
  },

  async establishBookingSession(code, token) {
    const bookings = syncBookingsFromStorage();
    const record = bookings.find((b) => b.code === code);
    if (!record || !token || record.accessToken !== token) {
      throw new ApiError(404, 'NOT_FOUND', 'Reserva no encontrada.');
    }
    authorizedBookingSessions.set(code, token);
    return { ok: true, code };
  },

  async retryBookingPayment(code, accessToken) {
    const bookings = syncBookingsFromStorage();
    const idx = bookings.findIndex((b) => b.code === code);
    const effectiveToken = accessToken || authorizedBookingSessions.get(code) || '';
    if (idx === -1 || !effectiveToken || bookings[idx].accessToken !== effectiveToken) {
      throw new ApiError(404, 'NOT_FOUND', 'Reserva no encontrada.');
    }

    const record = { ...bookings[idx] };
    const attemptNumber = record.payments.length + 1;
    const flowToken = `MOCK-FLOW-${code}-${Date.now()}-${attemptNumber}`;
    const updatedPayments = record.payments.map((p) =>
      p.status === 'pending' ? { ...p, status: 'cancelled' } : p
    );
    updatedPayments.push({
      provider: 'flow',
      status: 'pending',
      amount: record.totals.amountDueNow,
      commerceOrder: `${code}-${attemptNumber}`,
      flowToken,
      flowOrder: null,
      flowStatus: 1,
      methodDetail: null,
      paidAt: null,
    });

    const expiresAt = new Date(Date.now() + 30 * 60 * 1000).toISOString();
    record.status = 'pending_payment';
    record.expiresAt = expiresAt;
    record.payments = updatedPayments;

    const nextList = [...bookings];
    nextList[idx] = record;
    saveBookings(nextList);

    return {
      payment: {
        provider: 'flow',
        flowToken,
        redirectUrl: `/reserva/${code}`,
      },
      expiresAt,
    };
  },

  async simulateFlowPayment({ flowToken, outcome = 'paid', methodDetail = 'Webpay Plus' }) {
    const bookings = syncBookingsFromStorage();
    const bookingIndex = bookings.findIndex((b) =>
      b.payments.some((p) => p.flowToken === flowToken)
    );
    if (bookingIndex === -1) {
      throw new ApiError(404, 'NOT_FOUND', 'Intento de pago Flow no encontrado.');
    }

    const record = { ...bookings[bookingIndex] };
    const paymentIndex = record.payments.findIndex((p) => p.flowToken === flowToken);
    const currentPayment = { ...record.payments[paymentIndex] };
    const nowIso = new Date().toISOString();

    if (outcome === 'rejected') {
      currentPayment.status = 'rejected';
      currentPayment.flowStatus = 3;
      currentPayment.methodDetail = methodDetail;
      const nextPayments = [...record.payments];
      nextPayments[paymentIndex] = currentPayment;
      record.payments = nextPayments;

      const nextList = [...bookings];
      nextList[bookingIndex] = record;
      saveBookings(nextList);

      return {
        result: 'rejected',
        message:
          'El pago simulado fue rechazado por el medio seleccionado. Puedes reintentar con otro medio o aprobar el pago.',
        booking: formatBookingOutput(record),
        payment: currentPayment,
        emails: [],
      };
    }

    if (currentPayment.status !== 'paid') {
      currentPayment.status = 'paid';
      currentPayment.flowStatus = 2;
      currentPayment.flowOrder =
        currentPayment.flowOrder || Math.floor(100000 + Math.random() * 899999);
      currentPayment.methodDetail = methodDetail;
      currentPayment.paidAt = nowIso;

      const nextPayments = [...record.payments];
      nextPayments[paymentIndex] = currentPayment;
      record.payments = nextPayments;

      record.status = 'confirmed';
      record.confirmedAt = nowIso;
      record.expiresAt = null;
      record.totals = {
        ...record.totals,
        amountPaid: currentPayment.amount,
        balanceDue: Math.max(0, record.totals.total - currentPayment.amount),
      };

      record.emails = [
        {
          recipientType: 'customer',
          to: record.customer.email,
          template: 'customer_booking_confirmed',
          subject: `Comprobante de Reserva ${record.code} — Cabañas Brisas Quisqueñas`,
          status: 'sent',
          sentAt: nowIso,
        },
        {
          recipientType: 'owner',
          to: SITE_INFO.email,
          template: 'owner_payment_confirmed',
          subject: `Nueva Reserva Confirmada ${record.code} — ${record.accommodation.name}`,
          status: 'sent',
          sentAt: nowIso,
        },
      ];

      const nextList = [...bookings];
      nextList[bookingIndex] = record;
      saveBookings(nextList);
    }

    authorizedBookingSessions.set(record.code, record.accessToken);

    return {
      result: 'paid',
      booking: formatBookingOutput(record),
      payment: currentPayment,
      emails: record.emails,
    };
  },

  async getBooking(code, accessToken) {
    const bookings = syncBookingsFromStorage();
    const record = bookings.find((b) => b.code === code);
    const effectiveToken = accessToken || authorizedBookingSessions.get(code) || '';
    if (!record || !effectiveToken || record.accessToken !== effectiveToken) {
      throw new ApiError(404, 'NOT_FOUND', 'Reserva no encontrada.');
    }
    return formatBookingOutput(record);
  },

  async sendChatMessage(payload = {}) {
    const rawText = String(payload.message ?? payload.text ?? '').trim();
    if (!rawText) {
      throw new ApiError(400, 'VALIDATION_ERROR', 'Escribe un mensaje para continuar.');
    }

    const sessions = { ...readPersistedChatSessions(), ...memoryChatSessions };
    const existingToken = payload.sessionToken;
    const sessionToken =
      existingToken && sessions[existingToken]
        ? existingToken
        : `chat-${randomToken().slice(0, 16)}`;

    const session = sessions[sessionToken] || {
      sessionToken,
      messages: [],
      incidents: [],
      createdAt: new Date().toISOString(),
    };

    const userMsg = {
      id: `msg-${Date.now()}-u`,
      role: 'user',
      text: rawText,
      createdAt: new Date().toISOString(),
    };

    const replyData = buildChatBotReply(rawText);
    const botMsg = {
      id: `msg-${Date.now()}-b`,
      role: 'bot',
      text: replyData.text,
      intent: replyData.intent,
      openIncidentForm: replyData.openIncidentForm,
      createdAt: new Date().toISOString(),
    };

    const updatedSession = {
      ...session,
      messages: [...session.messages, userMsg, botMsg],
    };

    memoryChatSessions = {
      ...sessions,
      [sessionToken]: updatedSession,
    };
    writePersistedChatSessions(memoryChatSessions);

    return {
      sessionToken,
      reply: botMsg,
      messages: updatedSession.messages,
    };
  },

  async getChatSession(token) {
    const sessions = { ...readPersistedChatSessions(), ...memoryChatSessions };
    const session = sessions[token];
    if (!session) {
      throw new ApiError(404, 'NOT_FOUND', 'Sesión de chat no encontrada.');
    }
    return {
      sessionToken: session.sessionToken,
      messages: session.messages || [],
      incidents: session.incidents || [],
    };
  },

  async createChatIncident(payload = {}) {
    const allowedCategories = {
      agua_caliente: 'Agua caliente / Calefont',
      wifi_tv: 'WiFi / TV cable',
      acceso_llaves: 'Acceso / Llaves',
      limpieza: 'Limpieza / Equipamiento',
      reserva_pago: 'Reserva / Pago',
      otro: 'Otro inconveniente',
    };

    const category = allowedCategories[payload.category] ? payload.category : null;
    if (!category) {
      throw new ApiError(400, 'VALIDATION_ERROR', 'Selecciona una categoría de incidencia.');
    }

    const fullName = String(payload.customerName ?? payload.fullName ?? '').trim();
    const phone = String(payload.customerPhone ?? payload.phone ?? '').trim();
    const bookingCode = String(payload.bookingCode || '')
      .trim()
      .toUpperCase();
    const description = String(payload.description || '').trim();

    if (fullName.length < 3) {
      throw new ApiError(400, 'VALIDATION_ERROR', 'Ingresa tu nombre completo (mínimo 3 caracteres).');
    }
    if (phone.length < 8) {
      throw new ApiError(400, 'VALIDATION_ERROR', 'Ingresa un teléfono / WhatsApp válido.');
    }
    if (description.length < 5) {
      throw new ApiError(
        400,
        'VALIDATION_ERROR',
        'Describe brevemente la incidencia (mínimo 5 caracteres).'
      );
    }

    const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
    let suffix = '';
    for (let i = 0; i < 6; i += 1) {
      suffix += alphabet[Math.floor(Math.random() * alphabet.length)];
    }
    const ticketCode = `INC-${suffix}`;
    const categoryLabel = allowedCategories[category];
    const createdAt = new Date().toISOString();

    const waLines = [
      `Reporte de Incidencia ${ticketCode}`,
      `• Categoría: ${categoryLabel}`,
      `• Nombre: ${fullName}`,
      `• Teléfono: ${phone}`,
      `• Código de reserva: ${bookingCode || 'No especificado'}`,
      `• Descripción: ${description}`,
    ];
    const whatsappUrl = buildWhatsAppUrl(waLines.join('\n'), SITE_INFO.whatsapp);

    const incidentRecord = {
      ticketCode,
      status: 'open',
      category,
      categoryLabel,
      fullName,
      phone,
      bookingCode: bookingCode || null,
      description,
      ownerNotified: true,
      ownerEmail: SITE_INFO.email,
      whatsappUrl,
      createdAt,
    };

    const sessions = { ...readPersistedChatSessions(), ...memoryChatSessions };
    if (payload.sessionToken && sessions[payload.sessionToken]) {
      const target = sessions[payload.sessionToken];
      const botConfirmation = {
        id: `msg-${Date.now()}-inc`,
        role: 'bot',
        text: `Incidencia registrada con el ticket ${ticketCode}. El dueño (${SITE_INFO.email}) fue notificado y puedes enviarla directo por WhatsApp si deseas atención inmediata.`,
        intent: 'incident_created',
        openIncidentForm: false,
        createdAt,
      };
      memoryChatSessions = {
        ...sessions,
        [payload.sessionToken]: {
          ...target,
          messages: [...(target.messages || []), botConfirmation],
          incidents: [...(target.incidents || []), incidentRecord],
        },
      };
      writePersistedChatSessions(memoryChatSessions);
    }

    return incidentRecord;
  },
};

function normalizeChatText(text) {
  return String(text || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');
}

function buildChatBotReply(rawText) {
  const norm = normalizeChatText(rawText);

  const incidentTriggers = [
    'incidencia',
    'reportar',
    'problema',
    'falla',
    'fuga',
    'no funciona',
    'roto',
    'sin agua',
    'agua fria',
    'sin luz',
    'sin wifi',
    'sin internet',
    'internet caido',
    'averia',
    'desperfecto',
    'reclamo',
    'queja',
    'emergencia',
    'calefont',
    'llave perdida',
    'no abre',
  ];
  if (incidentTriggers.some((kw) => norm.includes(kw))) {
    return {
      intent: 'incident',
      openIncidentForm: true,
      text: 'Lamentamos cualquier inconveniente. Completa el formulario que abrimos aquí abajo para generar tu ticket INC y notificar al dueño de inmediato.',
    };
  }

  if (
    ['pet', 'mascota', 'perro', 'gato', 'petfriendly', 'piscina', 'tinaja', 'adicional', 'extra'].some(
      (kw) => norm.includes(kw)
    )
  ) {
    return {
      intent: 'extras',
      openIncidentForm: false,
      text: [
        'Nuestros servicios adicionales opcionales:',
        '• Piscina Privada: $10.000 CLP por estadía (exclusivo para cabañas; no disponible para Casa Independiente).',
        '• Tinaja Caliente a Leña: $25.000 CLP por sesión (hasta 5 sesiones, en cabañas y casa).',
        '• Servicio PetFriendly: abono de $30.000 CLP por estadía para ingresar con tu mascota (disponible en cabañas y casa).',
      ].join('\n'),
    };
  }

  if (
    [
      'cabana',
      'casa',
      'precio',
      'valor',
      'tarifa',
      'cuanto',
      'persona',
      'capacidad',
      'alojamiento',
      'sector playa',
    ].some((kw) => norm.includes(kw))
  ) {
    return {
      intent: 'accommodations',
      openIncidentForm: false,
      text: [
        'Alojamientos disponibles (estadía mínima desde 1 noche):',
        'Complejo Av. Francia (Av. Francia 0149):',
        '• Cabaña Brisa Marina (2-3 pers.): $45.000 CLP/noche',
        '• Cabaña Ola Serena (2-4 pers.): $50.000 CLP/noche',
        '• Cabaña Arena Dorada (4-5 pers.): $60.000 CLP/noche',
        '• Cabaña Sol Poniente (4-6 pers.): $70.000 CLP/noche',
        'Sector Playa El Quisco (a 4 min de la playa):',
        '• Cabaña Independiente Sector Playa (2-4 pers.): $55.000 CLP/noche',
        '• Casa Independiente El Quisco (hasta 10 pers.): $120.000 CLP/noche',
      ].join('\n'),
    };
  }

  if (
    ['agendar', 'reservar', 'reserva', 'pago', 'abono', 'flow', 'webpay', 'cancelacion', 'reembolso'].some(
      (kw) => norm.includes(kw)
    )
  ) {
    return {
      intent: 'booking',
      openIncidentForm: false,
      text: [
        'Agendar en línea toma menos de 2 minutos en /reservar:',
        '1. Elige alojamiento, fechas en el calendario real, huéspedes y extras.',
        '2. Ingresa tus datos de contacto.',
        '3. Elige Abono 50% o Pago Total 100% vía Flow / Webpay.',
        '4. Recibe tu código BQ-XXXXXX y comprobante al instante. Cancelaciones con 7+ días tienen 100% de devolución del abono.',
      ].join('\n'),
    };
  }

  if (
    [
      'ubicacion',
      'direccion',
      'donde',
      'llegar',
      'mapa',
      'horario',
      'check-in',
      'check-out',
      'checkin',
      'checkout',
      'hora',
      'playa',
      'telefono',
      'contacto',
    ].some((kw) => norm.includes(kw))
  ) {
    return {
      intent: 'location',
      openIncidentForm: false,
      text: [
        `Ubicaciones en El Quisco: Complejo Av. Francia (${SITE_INFO.shortAddress}) y Sector Playa El Quisco (a 4 minutos de la playa).`,
        `Check-in: desde las ${SITE_INFO.checkInTime} hrs • Check-out: hasta las ${SITE_INFO.checkOutTime} hrs.`,
        `Atención: ${SITE_INFO.hours} • Tel/WhatsApp: ${SITE_INFO.phone}.`,
      ].join('\n'),
    };
  }

  if (['hola', 'buenas', 'buenos dias', 'buenas tardes', 'gracias'].some((kw) => norm.includes(kw))) {
    return {
      intent: 'greeting',
      openIncidentForm: false,
      text: '¡Hola! Bienvenido a Cabañas Brisas Quisqueñas. Puedo ayudarte con tarifas de cabañas y casa, Piscina/Tinaja/PetFriendly, cómo agendar, ubicación u horarios, o registrar una incidencia.',
    };
  }

  return {
    intent: 'fallback',
    openIncidentForm: false,
    text: 'Puedo responder dudas sobre cabañas y precios, Piscina Privada, Tinaja y Servicio PetFriendly ($30.000), cómo agendar, ubicación/horarios o ayudarte a reportar una incidencia. También puedes escribirnos directo por WhatsApp.',
  };
}
