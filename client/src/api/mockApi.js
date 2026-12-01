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
import {
  buildBookingEmailContent,
  createSeedBookings,
  createSeedEmails,
  createSeedUsers,
  renderMockEmailHtml,
} from './mockAdminSeed';

const STORAGE_KEY = 'brisas_mock_bookings_v1';
const CHAT_STORAGE_KEY = 'brisas_mock_chat_sessions_v1';
const ADMIN_STORAGE_KEY = 'brisas_mock_admin_v1';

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
    if (typeof sessionStorage === 'undefined') return null;
    const raw = sessionStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : null;
  } catch {
    return null;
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

function createInitialAdminState(bookings) {
  return {
    users: createSeedUsers(),
    sessionUserId: null,
    emails: createSeedEmails(bookings),
    statsByUserId: {
      'adm-owner-1': {
        totalBookingsHandled: 14,
        totalManualPaymentsRegistered: 5,
        totalEmailsSent: 18,
      },
      'adm-staff-1': {
        totalBookingsHandled: 6,
        totalManualPaymentsRegistered: 3,
        totalEmailsSent: 4,
      },
    },
  };
}

function readPersistedAdminState(bookings) {
  try {
    if (typeof sessionStorage === 'undefined') {
      return createInitialAdminState(bookings);
    }
    const raw = sessionStorage.getItem(ADMIN_STORAGE_KEY);
    if (!raw) {
      return createInitialAdminState(bookings);
    }
    const parsed = JSON.parse(raw);
    if (!parsed || !Array.isArray(parsed.users) || !Array.isArray(parsed.emails)) {
      return createInitialAdminState(bookings);
    }
    return parsed;
  } catch {
    return createInitialAdminState(bookings);
  }
}

function writePersistedAdminState(state) {
  try {
    if (typeof sessionStorage !== 'undefined') {
      sessionStorage.setItem(ADMIN_STORAGE_KEY, JSON.stringify(state));
    }
  } catch {
  }
}

let memoryBookings = readPersistedBookings() || createSeedBookings();
let memoryChatSessions = readPersistedChatSessions();
let memoryAdminState = readPersistedAdminState(memoryBookings);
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
  if (stored && stored.length >= memoryBookings.length) {
    memoryBookings = stored;
  }
  return memoryBookings;
}

function saveBookings(list) {
  memoryBookings = list;
  writePersistedBookings(list);
}

function syncAdminState() {
  if (typeof sessionStorage !== 'undefined') {
    const raw = sessionStorage.getItem(ADMIN_STORAGE_KEY);
    if (raw) {
      try {
        const parsed = JSON.parse(raw);
        if (parsed && Array.isArray(parsed.users) && Array.isArray(parsed.emails)) {
          memoryAdminState = parsed;
        }
      } catch {
      }
    }
  }
  return memoryAdminState;
}

function saveAdminState(nextState) {
  memoryAdminState = nextState;
  writePersistedAdminState(nextState);
}

export function resetMockStore() {
  memoryBookings = createSeedBookings();
  memoryChatSessions = {};
  memoryAdminState = createInitialAdminState(memoryBookings);
  idempotencyStore.clear();
  authorizedBookingSessions.clear();
  try {
    if (typeof sessionStorage !== 'undefined') {
      sessionStorage.removeItem(STORAGE_KEY);
      sessionStorage.removeItem(CHAT_STORAGE_KEY);
      sessionStorage.removeItem(ADMIN_STORAGE_KEY);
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
      id: `bkg-${code}`,
      code,
      accessToken,
      status: 'pending_payment',
      source: 'web',
      accommodation: {
        id: acc.id,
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
      customerNotes: payload.notes ? payload.notes.trim() : '',
      adminNotes: '',
      requiresAttention: false,
      attentionReason: null,
      cancellationReason: null,
      payments: [
        {
          id: `pay-${code}-1`,
          bookingId: `bkg-${code}`,
          bookingCode: code,
          provider: 'flow',
          status: 'pending',
          amount: quote.amountDueNow,
          currency: 'CLP',
          commerceOrder: `${code}-1`,
          flowToken,
          flowOrder: null,
          flowStatus: 1,
          methodDetail: null,
          reference: `${code}-1`,
          notes: 'Intento de pago en línea Flow',
          paidAt: null,
          createdAt: nowIso,
          recordedByEmail: 'sistema@brisasquisquenas.cl',
        },
      ],
      emails: [],
      events: [
        {
          id: `evt-${code}-1`,
          type: 'created',
          label: 'Reserva creada desde web',
          description: 'Solicitud de reserva creada en línea.',
          fromStatus: null,
          toStatus: 'pending_payment',
          actorEmail: customer.email.trim().toLowerCase(),
          actorName: customer.fullName.trim(),
          reason: null,
          createdAt: nowIso,
        },
      ],
      confirmedAt: null,
      createdAt: nowIso,
      updatedAt: nowIso,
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
      id: `pay-${code}-${attemptNumber}`,
      bookingId: record.id || `bkg-${code}`,
      bookingCode: code,
      provider: 'flow',
      status: 'pending',
      amount: record.totals.amountDueNow,
      currency: 'CLP',
      commerceOrder: `${code}-${attemptNumber}`,
      flowToken,
      flowOrder: null,
      flowStatus: 1,
      methodDetail: null,
      reference: `${code}-${attemptNumber}`,
      notes: 'Reintento de pago en línea Flow',
      paidAt: null,
      createdAt: new Date().toISOString(),
      recordedByEmail: 'sistema@brisasquisquenas.cl',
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
      currentPayment.reference = `FLOW-${currentPayment.flowOrder}`;
      currentPayment.paidAt = nowIso;

      const nextPayments = [...record.payments];
      nextPayments[paymentIndex] = currentPayment;
      record.payments = nextPayments;

      record.status = 'confirmed';
      record.confirmedAt = nowIso;
      record.expiresAt = null;
      record.updatedAt = nowIso;
      record.totals = {
        ...record.totals,
        amountPaid: currentPayment.amount,
        balanceDue: Math.max(0, record.totals.total - currentPayment.amount),
      };

      const emailPreview = buildBookingEmailContent(record, 'customer_booking_confirmed');
      const custEmailId = `eml-${Date.now()}-c`;
      const ownEmailId = `eml-${Date.now()}-o`;
      record.emails = [
        {
          id: custEmailId,
          recipientType: 'customer',
          to: record.customer.email,
          toEmail: record.customer.email,
          template: 'customer_booking_confirmed',
          subject: emailPreview.subject,
          status: 'sent',
          sentAt: nowIso,
        },
        {
          id: ownEmailId,
          recipientType: 'owner',
          to: SITE_INFO.email,
          toEmail: SITE_INFO.email,
          template: 'owner_payment_confirmed',
          subject: `Nueva Reserva Confirmada ${record.code} — ${record.accommodation.name}`,
          status: 'sent',
          sentAt: nowIso,
        },
      ];
      record.events = [
        ...(record.events || []),
        {
          id: `evt-${Date.now()}-flow`,
          type: 'status_changed',
          label: 'Pago Flow confirmado',
          description: `Pago confirmado vía ${methodDetail} (#${currentPayment.flowOrder}).`,
          fromStatus: 'pending_payment',
          toStatus: 'confirmed',
          actorEmail: 'sistema@brisasquisquenas.cl',
          actorName: 'Flow Webhook',
          reason: null,
          createdAt: nowIso,
        },
      ];

      const adminState = syncAdminState();
      saveAdminState({
        ...adminState,
        emails: [
          {
            id: custEmailId,
            bookingId: record.id || `bkg-${record.code}`,
            bookingCode: record.code,
            template: 'customer_booking_confirmed',
            toEmail: record.customer.email,
            subject: emailPreview.subject,
            status: 'sent',
            error: null,
            providerMessageId: `<${custEmailId}@brisas.cl>`,
            metadata: { recipientRole: 'customer' },
            htmlBody: emailPreview.htmlBody,
            textBody: emailPreview.textBody,
            sentAt: nowIso,
            createdAt: nowIso,
          },
          {
            id: ownEmailId,
            bookingId: record.id || `bkg-${record.code}`,
            bookingCode: record.code,
            template: 'owner_payment_confirmed',
            toEmail: SITE_INFO.email,
            subject: `Nueva Reserva Confirmada ${record.code} — ${record.accommodation.name}`,
            status: 'sent',
            error: null,
            providerMessageId: `<${ownEmailId}@brisas.cl>`,
            metadata: { recipientRole: 'owner' },
            htmlBody: renderMockEmailHtml({
              title: `Nueva Reserva Confirmada ${record.code}`,
              subtitle: record.accommodation.name,
              customerName: 'Ana Riquelme',
              bodyHtml: `<p>Pago recibido de ${record.customer.fullName} por $${currentPayment.amount}.</p>`,
            }),
            textBody: `Nueva reserva confirmada ${record.code} por ${record.customer.fullName}.`,
            sentAt: nowIso,
            createdAt: nowIso,
          },
          ...adminState.emails,
        ],
      });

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

  admin: {
    async login(payload = {}) {
      const email = String(payload.email || '').trim().toLowerCase();
      const password = String(payload.password || '');
      if (!email || !password) {
        throw new ApiError(400, 'VALIDATION_ERROR', 'Ingresa tu correo y contraseña.');
      }

      const state = syncAdminState();
      const idx = state.users.findIndex((u) => u.email.toLowerCase() === email);
      const user = idx >= 0 ? state.users[idx] : null;
      if (!user || !user.isActive || user.password !== password) {
        throw new ApiError(401, 'INVALID_CREDENTIALS', 'Correo o contraseña incorrectos.');
      }

      const nowIso = new Date().toISOString();
      const updatedUser = { ...user, lastLoginAt: nowIso };
      const nextUsers = [...state.users];
      nextUsers[idx] = updatedUser;
      saveAdminState({
        ...state,
        users: nextUsers,
        sessionUserId: updatedUser.id,
      });

      return { user: sanitizeAdminUser(updatedUser) };
    },

    async devLogin(payload = {}) {
      const state = syncAdminState();
      const targetEmail = String(payload?.email || '').trim().toLowerCase();
      const idx = targetEmail
        ? state.users.findIndex((u) => u.email.toLowerCase() === targetEmail && u.isActive)
        : state.users.findIndex((u) => u.role === 'owner' && u.isActive);

      const fallbackIdx = idx >= 0 ? idx : state.users.findIndex((u) => u.isActive);
      if (fallbackIdx === -1) {
        throw new ApiError(404, 'NOT_FOUND', 'No hay usuarios administradores activos.');
      }

      const nowIso = new Date().toISOString();
      const updatedUser = { ...state.users[fallbackIdx], lastLoginAt: nowIso };
      const nextUsers = [...state.users];
      nextUsers[fallbackIdx] = updatedUser;
      saveAdminState({
        ...state,
        users: nextUsers,
        sessionUserId: updatedUser.id,
      });

      return { user: sanitizeAdminUser(updatedUser) };
    },

    async getMe() {
      const { user } = requireAdminContext();
      return { user: sanitizeAdminUser(user) };
    },

    async logout() {
      const state = syncAdminState();
      saveAdminState({
        ...state,
        sessionUserId: null,
      });
      return null;
    },

    async getProfile() {
      const { state, user } = requireAdminContext();
      const stats = state.statsByUserId?.[user.id] || {
        totalBookingsHandled: 0,
        totalManualPaymentsRegistered: 0,
        totalEmailsSent: 0,
      };
      return {
        user: sanitizeAdminUser(user),
        stats,
      };
    },

    async updateProfile(payload = {}) {
      const { state, user, userIndex } = requireAdminContext();
      if (payload.fullName !== undefined && String(payload.fullName).trim().length < 2) {
        throw new ApiError(400, 'VALIDATION_ERROR', 'El nombre completo debe tener al menos 2 caracteres.');
      }
      const updatedUser = {
        ...user,
        ...(payload.fullName !== undefined ? { fullName: String(payload.fullName).trim() } : {}),
        ...(payload.phone !== undefined ? { phone: String(payload.phone || '').trim() } : {}),
        ...(payload.jobTitle !== undefined ? { jobTitle: String(payload.jobTitle || '').trim() } : {}),
        ...(payload.pictureUrl !== undefined ? { pictureUrl: String(payload.pictureUrl || '').trim() } : {}),
        ...(payload.notes !== undefined ? { notes: String(payload.notes || '').trim() } : {}),
      };
      const nextUsers = [...state.users];
      nextUsers[userIndex] = updatedUser;
      saveAdminState({ ...state, users: nextUsers });
      return { user: sanitizeAdminUser(updatedUser) };
    },

    async changePassword(payload = {}) {
      const { state, user, userIndex } = requireAdminContext();
      const currentPassword = String(payload.currentPassword || '');
      const newPassword = String(payload.newPassword || '');
      if (!currentPassword || currentPassword !== user.password) {
        throw new ApiError(400, 'INVALID_PASSWORD', 'La contraseña actual no coincide.');
      }
      if (newPassword.length < 8) {
        throw new ApiError(400, 'VALIDATION_ERROR', 'La nueva contraseña debe tener al menos 8 caracteres.');
      }
      const updatedUser = { ...user, password: newPassword };
      const nextUsers = [...state.users];
      nextUsers[userIndex] = updatedUser;
      saveAdminState({ ...state, users: nextUsers });
      return { ok: true, user: sanitizeAdminUser(updatedUser) };
    },

    async getTeam() {
      const { state } = requireOwnerContext();
      return { items: state.users.map(sanitizeAdminUser) };
    },

    async createTeamMember(payload = {}) {
      const { state } = requireOwnerContext();
      const email = String(payload.email || '').trim().toLowerCase();
      const fullName = String(payload.fullName || '').trim();
      const role = payload.role === 'owner' ? 'owner' : 'staff';
      const password = String(payload.password || '');

      if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
        throw new ApiError(400, 'VALIDATION_ERROR', 'Ingresa un correo electrónico válido.');
      }
      if (state.users.some((u) => u.email.toLowerCase() === email)) {
        throw new ApiError(409, 'EMAIL_EXISTS', 'Ya existe un integrante con ese correo.');
      }
      if (password.length < 8) {
        throw new ApiError(400, 'VALIDATION_ERROR', 'La contraseña inicial debe tener al menos 8 caracteres.');
      }

      const nowIso = new Date().toISOString();
      const newUser = {
        id: `adm-${Date.now()}`,
        email,
        fullName: fullName || email.split('@')[0],
        role,
        phone: String(payload.phone || '').trim(),
        jobTitle: String(payload.jobTitle || '').trim() || (role === 'owner' ? 'Propietario' : 'Equipo'),
        pictureUrl: '',
        notes: '',
        isActive: true,
        lastLoginAt: null,
        createdAt: nowIso,
        password,
      };
      saveAdminState({
        ...state,
        users: [...state.users, newUser],
        statsByUserId: {
          ...state.statsByUserId,
          [newUser.id]: {
            totalBookingsHandled: 0,
            totalManualPaymentsRegistered: 0,
            totalEmailsSent: 0,
          },
        },
      });
      return { user: sanitizeAdminUser(newUser) };
    },

    async updateTeamMember(id, payload = {}) {
      const { state, user: actor } = requireOwnerContext();
      const targetIdx = state.users.findIndex((u) => u.id === id);
      if (targetIdx === -1) {
        throw new ApiError(404, 'NOT_FOUND', 'Integrante no encontrado.');
      }
      const target = state.users[targetIdx];
      const nextRole = payload.role !== undefined ? (payload.role === 'owner' ? 'owner' : 'staff') : target.role;
      const nextIsActive = payload.isActive !== undefined ? Boolean(payload.isActive) : target.isActive;

      if (target.id === actor.id && !nextIsActive) {
        throw new ApiError(400, 'CANNOT_DEACTIVATE_SELF', 'No puedes desactivar tu propia cuenta activa.');
      }
      const activeOwnersAfter = state.users.filter((u) => {
        if (u.id === target.id) return nextRole === 'owner' && nextIsActive;
        return u.role === 'owner' && u.isActive;
      });
      if (activeOwnersAfter.length === 0) {
        throw new ApiError(400, 'LAST_OWNER', 'Debe existir al menos un propietario activo.');
      }

      const updated = {
        ...target,
        role: nextRole,
        isActive: nextIsActive,
        ...(payload.fullName !== undefined ? { fullName: String(payload.fullName).trim() } : {}),
        ...(payload.jobTitle !== undefined ? { jobTitle: String(payload.jobTitle).trim() } : {}),
        ...(payload.phone !== undefined ? { phone: String(payload.phone).trim() } : {}),
      };
      const nextUsers = [...state.users];
      nextUsers[targetIdx] = updated;
      saveAdminState({ ...state, users: nextUsers });
      return { user: sanitizeAdminUser(updated) };
    },

    async getOverview() {
      const { state } = requireAdminContext();
      const bookings = syncBookingsFromStorage();
      const today = todayInSantiago();
      const statusCounts = computeBookingStatusCounts(bookings);

      let revenuePaid = 0;
      let pendingBalance = 0;
      for (const b of bookings) {
        for (const p of b.payments || []) {
          if (p.status === 'paid') {
            revenuePaid += Number(p.amount || 0);
          }
        }
        if (b.status === 'confirmed' || b.status === 'pending_payment') {
          pendingBalance += Number(b.totals?.balanceDue || 0);
        }
      }

      const attentionList = bookings.filter((b) => Boolean(b.requiresAttention));
      const emailsFailed = state.emails.filter((e) => e.status === 'failed').length;

      const upcomingCheckIns = bookings
        .filter((b) => (b.status === 'confirmed' || b.status === 'pending_payment') && b.checkIn >= today)
        .sort((a, b) => a.checkIn.localeCompare(b.checkIn))
        .slice(0, 6)
        .map((b) => formatAdminBookingSummary(b));

      return {
        kpis: {
          revenuePaid,
          pendingBalance,
          totalBookings: bookings.length,
          confirmedBookings: statusCounts.confirmed,
          pendingPayment: statusCounts.pending_payment,
          completedBookings: statusCounts.completed,
          expiredBookings: statusCounts.expired,
          cancelledBookings: statusCounts.cancelled,
          attentionRequired: attentionList.length,
          emailsFailed,
        },
        statusCounts,
        upcomingCheckIns,
        attentionBookings: attentionList.map((b) => formatAdminBookingSummary(b)),
        accommodations: ACCOMMODATIONS.map((a) => ({
          id: a.id,
          slug: a.slug,
          name: a.name,
          locationName: a.locationName,
        })),
      };
    },

    async getBookings(filters = {}) {
      requireAdminContext();
      const bookings = syncBookingsFromStorage();
      const statusCounts = computeBookingStatusCounts(bookings);

      const q = String(filters.q || '').trim().toLowerCase();
      const status = String(filters.status || '').trim();
      const source = String(filters.source || '').trim();
      const accommodationId = String(filters.accommodationId || '').trim();
      const from = String(filters.from || '').trim();
      const to = String(filters.to || '').trim();
      const attentionOnly = filters.attention === true || filters.attention === 'true';

      const filtered = bookings
        .filter((b) => {
          if (status && b.status !== status) return false;
          if (source && (b.source || 'web') !== source) return false;
          if (
            accommodationId &&
            b.accommodation?.id !== accommodationId &&
            b.accommodation?.slug !== accommodationId
          ) {
            return false;
          }
          if (from && b.checkIn < from) return false;
          if (to && b.checkIn > to) return false;
          if (attentionOnly && !b.requiresAttention) return false;
          if (q) {
            const haystack = [
              b.code,
              b.customer?.fullName,
              b.customer?.email,
              b.customer?.phone,
              b.accommodation?.name,
            ]
              .filter(Boolean)
              .join(' ')
              .toLowerCase();
            if (!haystack.includes(q)) return false;
          }
          return true;
        })
        .sort((a, b) => String(b.createdAt || '').localeCompare(String(a.createdAt || '')));

      const page = Math.max(1, Number(filters.page || 1));
      const pageSize = Math.max(1, Number(filters.pageSize || 20));
      const start = (page - 1) * pageSize;
      const items = filtered.slice(start, start + pageSize).map(formatAdminBookingSummary);

      return {
        items,
        page,
        pageSize,
        total: filtered.length,
        statusCounts,
      };
    },

    async getBooking(id) {
      const { state } = requireAdminContext();
      const bookings = syncBookingsFromStorage();
      const record = findAdminBooking(bookings, id);
      if (!record) {
        throw new ApiError(404, 'NOT_FOUND', 'Reserva no encontrada.');
      }
      return formatAdminBookingDetail(record, state.emails);
    },

    async updateBooking(id, payload = {}) {
      const { state, user } = requireAdminContext();
      const bookings = syncBookingsFromStorage();
      const idx = findAdminBookingIndex(bookings, id);
      if (idx === -1) {
        throw new ApiError(404, 'NOT_FOUND', 'Reserva no encontrada.');
      }
      const record = bookings[idx];
      const nowIso = new Date().toISOString();
      const updated = {
        ...record,
        ...(payload.adminNotes !== undefined ? { adminNotes: String(payload.adminNotes || '') } : {}),
        ...(payload.customerNotes !== undefined
          ? {
              customerNotes: String(payload.customerNotes || ''),
              notes: String(payload.customerNotes || ''),
            }
          : {}),
        ...(payload.requiresAttention !== undefined
          ? { requiresAttention: Boolean(payload.requiresAttention) }
          : {}),
        ...(payload.attentionReason !== undefined
          ? { attentionReason: payload.attentionReason ? String(payload.attentionReason).trim() : null }
          : {}),
        updatedAt: nowIso,
        events: [
          {
            id: `evt-${Date.now()}-upd`,
            type: 'notes_updated',
            label: 'Notas / alerta actualizadas',
            description: payload.requiresAttention
              ? `Marcada con alerta: ${payload.attentionReason || 'Revisar reserva'}`
              : 'Notas administrativas guardadas.',
            fromStatus: record.status,
            toStatus: record.status,
            actorEmail: user.email,
            actorName: user.fullName,
            reason: null,
            createdAt: nowIso,
          },
          ...(record.events || []),
        ],
      };
      const nextBookings = [...bookings];
      nextBookings[idx] = updated;
      saveBookings(nextBookings);
      bumpAdminStat(state, user.id, 'totalBookingsHandled');
      return formatAdminBookingDetail(updated, syncAdminState().emails);
    },

    async changeBookingStatus(id, payload = {}) {
      const { state, user } = requireAdminContext();
      const bookings = syncBookingsFromStorage();
      const idx = findAdminBookingIndex(bookings, id);
      if (idx === -1) {
        throw new ApiError(404, 'NOT_FOUND', 'Reserva no encontrada.');
      }
      const record = bookings[idx];
      const nextStatus = String(payload.status || '').trim();
      const allowed = getAllowedNextStatuses(record.status);
      if (!allowed.some((opt) => opt.status === nextStatus)) {
        throw new ApiError(422, 'INVALID_TRANSITION', 'Transición de estado no permitida.');
      }

      const reason = String(payload.reason || '').trim();
      if (nextStatus === 'cancelled' && reason.length < 3) {
        throw new ApiError(400, 'VALIDATION_ERROR', 'Ingresa un motivo de cancelación.');
      }

      const nowIso = new Date().toISOString();
      const updated = {
        ...record,
        status: nextStatus,
        expiresAt:
          nextStatus === 'pending_payment'
            ? record.expiresAt || new Date(Date.now() + 30 * 60 * 1000).toISOString()
            : null,
        confirmedAt: nextStatus === 'confirmed' ? record.confirmedAt || nowIso : record.confirmedAt,
        cancellationReason: nextStatus === 'cancelled' ? reason : record.cancellationReason,
        updatedAt: nowIso,
        events: [
          {
            id: `evt-${Date.now()}-st`,
            type: 'status_changed',
            label: `Estado actualizado a ${nextStatus}`,
            description: reason || `Cambio manual de ${record.status} a ${nextStatus}.`,
            fromStatus: record.status,
            toStatus: nextStatus,
            actorEmail: user.email,
            actorName: user.fullName,
            reason: reason || null,
            createdAt: nowIso,
          },
          ...(record.events || []),
        ],
      };

      const nextBookings = [...bookings];
      nextBookings[idx] = updated;
      saveBookings(nextBookings);

      let latestState = state;
      if (
        payload.notifyCustomer &&
        (nextStatus === 'confirmed' || nextStatus === 'cancelled')
      ) {
        const template =
          nextStatus === 'confirmed'
            ? 'customer_booking_confirmed'
            : 'customer_booking_cancelled';
        const content = buildBookingEmailContent(updated, template);
        const emailEntry = {
          id: `eml-${Date.now()}-st`,
          bookingId: updated.id || `bkg-${updated.code}`,
          bookingCode: updated.code,
          template,
          toEmail: updated.customer.email,
          subject: content.subject,
          status: 'sent',
          error: null,
          providerMessageId: `<${Date.now()}@brisas.cl>`,
          metadata: { recipientRole: 'customer', trigger: 'status_change' },
          htmlBody: content.htmlBody,
          textBody: content.textBody,
          sentAt: nowIso,
          createdAt: nowIso,
        };
        latestState = {
          ...latestState,
          emails: [emailEntry, ...latestState.emails],
        };
        saveAdminState(latestState);
        bumpAdminStat(latestState, user.id, 'totalEmailsSent');
      }

      bumpAdminStat(syncAdminState(), user.id, 'totalBookingsHandled');
      return formatAdminBookingDetail(updated, syncAdminState().emails);
    },

    async createManualPayment(id, payload = {}) {
      const { state, user } = requireAdminContext();
      const bookings = syncBookingsFromStorage();
      const idx = findAdminBookingIndex(bookings, id);
      if (idx === -1) {
        throw new ApiError(404, 'NOT_FOUND', 'Reserva no encontrada.');
      }

      const provider = payload.provider === 'cash' ? 'cash' : payload.provider === 'transfer' ? 'transfer' : null;
      const amount = Math.round(Number(payload.amount || 0));
      if (!provider) {
        throw new ApiError(400, 'VALIDATION_ERROR', 'Medio de pago manual inválido.');
      }
      if (!Number.isFinite(amount) || amount <= 0) {
        throw new ApiError(400, 'VALIDATION_ERROR', 'Ingresa un monto mayor a $0 CLP.');
      }

      const record = bookings[idx];
      const nowIso = new Date().toISOString();
      const paidAt = payload.paidAt ? new Date(payload.paidAt).toISOString() : nowIso;
      const payment = {
        id: `pay-man-${Date.now()}`,
        bookingId: record.id || `bkg-${record.code}`,
        bookingCode: record.code,
        provider,
        status: 'paid',
        amount,
        currency: 'CLP',
        commerceOrder: null,
        flowToken: null,
        flowOrder: null,
        flowStatus: null,
        methodDetail: provider === 'transfer' ? 'Transferencia Bancaria' : 'Efectivo en recinto',
        reference: String(payload.reference || '').trim() || (provider === 'transfer' ? 'TRF-MANUAL' : 'EFECTIVO'),
        notes: String(payload.notes || '').trim(),
        paidAt,
        createdAt: nowIso,
        recordedByEmail: user.email,
      };

      const nextPayments = [...(record.payments || []), payment];
      const totals = recalculateBookingTotals(record.totals, nextPayments);
      const shouldConfirm = record.status === 'pending_payment' || record.status === 'expired';
      const nextStatus = shouldConfirm ? 'confirmed' : record.status;

      const updated = {
        ...record,
        status: nextStatus,
        confirmedAt: shouldConfirm ? record.confirmedAt || nowIso : record.confirmedAt,
        expiresAt: shouldConfirm ? null : record.expiresAt,
        totals,
        payments: nextPayments,
        updatedAt: nowIso,
        events: [
          {
            id: `evt-${Date.now()}-pay`,
            type: 'manual_payment',
            label: `Pago manual registrado (${provider === 'transfer' ? 'Transferencia' : 'Efectivo'})`,
            description: `Monto $${amount} CLP${payment.reference ? ` · Ref: ${payment.reference}` : ''}.`,
            fromStatus: record.status,
            toStatus: nextStatus,
            actorEmail: user.email,
            actorName: user.fullName,
            reason: payment.notes || null,
            createdAt: nowIso,
          },
          ...(record.events || []),
        ],
      };

      const nextBookings = [...bookings];
      nextBookings[idx] = updated;
      saveBookings(nextBookings);
      bumpAdminStat(state, user.id, 'totalManualPaymentsRegistered');

      return {
        payment: enrichPaymentItem(payment, updated),
        booking: formatAdminBookingDetail(updated, syncAdminState().emails),
      };
    },

    async resendBookingEmail(id, payload = {}) {
      const { state, user } = requireAdminContext();
      const bookings = syncBookingsFromStorage();
      const idx = findAdminBookingIndex(bookings, id);
      if (idx === -1) {
        throw new ApiError(404, 'NOT_FOUND', 'Reserva no encontrada.');
      }
      const template =
        payload.template === 'customer_booking_cancelled'
          ? 'customer_booking_cancelled'
          : 'customer_booking_confirmed';

      const record = bookings[idx];
      const nowIso = new Date().toISOString();
      const content = buildBookingEmailContent(record, template);
      const email = {
        id: `eml-${Date.now()}-res`,
        bookingId: record.id || `bkg-${record.code}`,
        bookingCode: record.code,
        template,
        toEmail: record.customer.email,
        subject: content.subject,
        status: 'sent',
        error: null,
        providerMessageId: `<${Date.now()}@brisas.cl>`,
        metadata: { recipientRole: 'customer', trigger: 'admin_resend' },
        htmlBody: content.htmlBody,
        textBody: content.textBody,
        sentAt: nowIso,
        createdAt: nowIso,
      };

      const nextState = {
        ...state,
        emails: [email, ...state.emails],
      };
      saveAdminState(nextState);
      bumpAdminStat(nextState, user.id, 'totalEmailsSent');

      const updated = {
        ...record,
        updatedAt: nowIso,
        events: [
          {
            id: `evt-${Date.now()}-eml`,
            type: 'email_resent',
            label: 'Correo enviado desde administración',
            description: `${content.subject} -> ${record.customer.email}`,
            fromStatus: record.status,
            toStatus: record.status,
            actorEmail: user.email,
            actorName: user.fullName,
            reason: null,
            createdAt: nowIso,
          },
          ...(record.events || []),
        ],
      };
      const nextBookings = [...bookings];
      nextBookings[idx] = updated;
      saveBookings(nextBookings);

      return {
        email,
        booking: formatAdminBookingDetail(updated, syncAdminState().emails),
      };
    },

    async getPayments(filters = {}) {
      requireAdminContext();
      const bookings = syncBookingsFromStorage();
      const allPayments = collectAllPayments(bookings);
      const summary = computePaymentsSummary(allPayments);

      const provider = String(filters.provider || '').trim();
      const status = String(filters.status || '').trim();
      const from = String(filters.from || '').trim();
      const to = String(filters.to || '').trim();
      const q = String(filters.q || '').trim().toLowerCase();

      const filtered = allPayments.filter((p) => {
        if (provider && p.provider !== provider) return false;
        if (status && p.status !== status) return false;
        const dateKey = String(p.paidAt || p.createdAt || '').slice(0, 10);
        if (from && dateKey < from) return false;
        if (to && dateKey > to) return false;
        if (q) {
          const hay = [
            p.bookingCode,
            p.customerName,
            p.customerEmail,
            p.reference,
            p.commerceOrder,
            p.methodDetail,
          ]
            .filter(Boolean)
            .join(' ')
            .toLowerCase();
          if (!hay.includes(q)) return false;
        }
        return true;
      });

      const page = Math.max(1, Number(filters.page || 1));
      const pageSize = Math.max(1, Number(filters.pageSize || 30));
      const start = (page - 1) * pageSize;

      return {
        items: filtered.slice(start, start + pageSize),
        page,
        pageSize,
        total: filtered.length,
        summary,
      };
    },

    async voidPayment(id, payload = {}) {
      const { state, user } = requireAdminContext();
      const reason = String(payload.reason || '').trim();
      if (reason.length < 3) {
        throw new ApiError(400, 'VALIDATION_ERROR', 'Ingresa el motivo de anulación.');
      }

      const bookings = syncBookingsFromStorage();
      const found = findBookingByPaymentId(bookings, id);
      if (!found) {
        throw new ApiError(404, 'NOT_FOUND', 'Pago no encontrado.');
      }
      const { bookingIndex, paymentIndex, booking, payment } = found;
      if (payment.provider === 'flow') {
        throw new ApiError(400, 'CANNOT_VOID_FLOW', 'Solo se pueden anular pagos manuales (Transferencia o Efectivo).');
      }
      if (payment.status !== 'paid') {
        throw new ApiError(400, 'INVALID_STATE', 'Solo se pueden anular pagos en estado Pagado.');
      }

      const nowIso = new Date().toISOString();
      const updatedPayment = {
        ...payment,
        status: 'voided',
        voidedAt: nowIso,
        voidReason: reason,
      };
      const nextPayments = [...booking.payments];
      nextPayments[paymentIndex] = updatedPayment;
      const totals = recalculateBookingTotals(booking.totals, nextPayments);

      const updatedBooking = {
        ...booking,
        totals,
        payments: nextPayments,
        updatedAt: nowIso,
        events: [
          {
            id: `evt-${Date.now()}-void`,
            type: 'payment_voided',
            label: 'Pago manual anulado',
            description: `Se anuló el pago de $${payment.amount} CLP. Motivo: ${reason}`,
            fromStatus: booking.status,
            toStatus: booking.status,
            actorEmail: user.email,
            actorName: user.fullName,
            reason,
            createdAt: nowIso,
          },
          ...(booking.events || []),
        ],
      };
      const nextBookings = [...bookings];
      nextBookings[bookingIndex] = updatedBooking;
      saveBookings(nextBookings);

      return {
        payment: enrichPaymentItem(updatedPayment, updatedBooking),
        booking: formatAdminBookingDetail(updatedBooking, state.emails),
      };
    },

    async refundPayment(id, payload = {}) {
      const { state, user } = requireOwnerContext();
      const reason = String(payload.reason || '').trim();
      if (reason.length < 3) {
        throw new ApiError(400, 'VALIDATION_ERROR', 'Ingresa el motivo del reembolso.');
      }

      const bookings = syncBookingsFromStorage();
      const found = findBookingByPaymentId(bookings, id);
      if (!found) {
        throw new ApiError(404, 'NOT_FOUND', 'Pago no encontrado.');
      }
      const { bookingIndex, paymentIndex, booking, payment } = found;
      if (payment.status !== 'paid') {
        throw new ApiError(400, 'INVALID_STATE', 'Solo se pueden reembolsar pagos confirmados.');
      }

      const nowIso = new Date().toISOString();
      const updatedPayment = {
        ...payment,
        status: 'refunded',
        refundedAt: nowIso,
        refundReason: reason,
      };
      const nextPayments = [...booking.payments];
      nextPayments[paymentIndex] = updatedPayment;
      const totals = recalculateBookingTotals(booking.totals, nextPayments);

      const updatedBooking = {
        ...booking,
        totals,
        payments: nextPayments,
        updatedAt: nowIso,
        events: [
          {
            id: `evt-${Date.now()}-ref`,
            type: 'payment_refunded',
            label: 'Pago reembolsado',
            description: `Reembolso por $${payment.amount} CLP. Motivo: ${reason}`,
            fromStatus: booking.status,
            toStatus: booking.status,
            actorEmail: user.email,
            actorName: user.fullName,
            reason,
            createdAt: nowIso,
          },
          ...(booking.events || []),
        ],
      };
      const nextBookings = [...bookings];
      nextBookings[bookingIndex] = updatedBooking;
      saveBookings(nextBookings);

      return {
        payment: enrichPaymentItem(updatedPayment, updatedBooking),
        booking: formatAdminBookingDetail(updatedBooking, state.emails),
      };
    },

    async getEmails(filters = {}) {
      const { state } = requireAdminContext();
      const summary = {
        total: state.emails.length,
        sent: state.emails.filter((e) => e.status === 'sent').length,
        failed: state.emails.filter((e) => e.status === 'failed').length,
        skipped: state.emails.filter((e) => e.status === 'skipped').length,
      };

      const status = String(filters.status || '').trim();
      const template = String(filters.template || '').trim();
      const bookingId = String(filters.bookingId || '').trim();
      const q = String(filters.q || '').trim().toLowerCase();

      const filtered = state.emails
        .filter((e) => {
          if (status && e.status !== status) return false;
          if (template && e.template !== template) return false;
          if (bookingId && e.bookingId !== bookingId && e.bookingCode !== bookingId) return false;
          if (q) {
            const hay = [e.toEmail, e.subject, e.bookingCode, e.template]
              .filter(Boolean)
              .join(' ')
              .toLowerCase();
            if (!hay.includes(q)) return false;
          }
          return true;
        })
        .sort((a, b) => String(b.createdAt || '').localeCompare(String(a.createdAt || '')));

      const page = Math.max(1, Number(filters.page || 1));
      const pageSize = Math.max(1, Number(filters.pageSize || 30));
      const start = (page - 1) * pageSize;

      return {
        items: filtered.slice(start, start + pageSize),
        page,
        pageSize,
        total: filtered.length,
        summary,
        smtpConfig: {
          enabled: false,
          mode: 'mock',
          host: 'smtp.gmail.com',
          port: 587,
          from: SITE_INFO.email,
        },
      };
    },

    async getEmail(id) {
      const { state } = requireAdminContext();
      const email = state.emails.find((e) => e.id === id);
      if (!email) {
        throw new ApiError(404, 'NOT_FOUND', 'Correo no encontrado.');
      }
      return email;
    },

    async sendEmail(payload = {}) {
      const { state, user } = requireAdminContext();
      const toEmail = String(payload.toEmail || '').trim();
      const subject = String(payload.subject || '').trim();
      const message = String(payload.message || '').trim();
      const bookingId = payload.bookingId ? String(payload.bookingId).trim() : null;

      if (!toEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(toEmail)) {
        throw new ApiError(400, 'VALIDATION_ERROR', 'Ingresa un destinatario válido.');
      }
      if (!subject || subject.length < 2) {
        throw new ApiError(400, 'VALIDATION_ERROR', 'Ingresa un asunto para el correo.');
      }
      if (!message || message.length < 3) {
        throw new ApiError(400, 'VALIDATION_ERROR', 'Escribe el cuerpo del mensaje.');
      }

      const bookings = syncBookingsFromStorage();
      const linkedBooking = bookingId ? findAdminBooking(bookings, bookingId) : null;
      const nowIso = new Date().toISOString();
      const paragraphs = message
        .split('\n')
        .map((line) => line.trim())
        .filter(Boolean)
        .map((line) => `<p style="margin:0 0 10px;">${line.replace(/</g, '&lt;').replace(/>/g, '&gt;')}</p>`)
        .join('');

      const email = {
        id: `eml-${Date.now()}-custom`,
        bookingId: linkedBooking ? linkedBooking.id || `bkg-${linkedBooking.code}` : null,
        bookingCode: linkedBooking ? linkedBooking.code : null,
        template: 'admin_custom_message',
        toEmail,
        subject,
        status: 'sent',
        error: null,
        providerMessageId: `<${Date.now()}@brisas.cl>`,
        metadata: { sentBy: user.email, manual: true },
        htmlBody: renderMockEmailHtml({
          title: subject,
          subtitle: linkedBooking ? `Reserva ${linkedBooking.code}` : 'Mensaje desde Administración',
          customerName: linkedBooking?.customer?.fullName || null,
          bodyHtml: paragraphs,
        }),
        textBody: message,
        sentAt: nowIso,
        createdAt: nowIso,
      };

      const nextState = {
        ...state,
        emails: [email, ...state.emails],
      };
      saveAdminState(nextState);
      bumpAdminStat(nextState, user.id, 'totalEmailsSent');

      return { email };
    },

    async retryEmail(id) {
      const { state, user } = requireAdminContext();
      const idx = state.emails.findIndex((e) => e.id === id);
      if (idx === -1) {
        throw new ApiError(404, 'NOT_FOUND', 'Correo no encontrado.');
      }
      const nowIso = new Date().toISOString();
      const updatedEmail = {
        ...state.emails[idx],
        status: 'sent',
        error: null,
        providerMessageId: `<retry-${Date.now()}@brisas.cl>`,
        sentAt: nowIso,
      };
      const nextEmails = [...state.emails];
      nextEmails[idx] = updatedEmail;
      const nextState = {
        ...state,
        emails: nextEmails,
      };
      saveAdminState(nextState);
      bumpAdminStat(nextState, user.id, 'totalEmailsSent');
      return { email: updatedEmail };
    },
  },
};

function sanitizeAdminUser(user) {
  if (!user) return null;
  const { password, ...safeUser } = user;
  return safeUser;
}

function requireAdminContext() {
  const state = syncAdminState();
  const userIndex = state.users.findIndex((u) => u.id === state.sessionUserId);
  const user = userIndex >= 0 ? state.users[userIndex] : null;
  if (!user || !user.isActive) {
    throw new ApiError(401, 'UNAUTHORIZED', 'Tu sesión expiró o no has iniciado sesión.');
  }
  return { state, user, userIndex };
}

function requireOwnerContext() {
  const ctx = requireAdminContext();
  if (ctx.user.role !== 'owner') {
    throw new ApiError(403, 'FORBIDDEN', 'Solo el propietario tiene permiso para esta acción.');
  }
  return ctx;
}

function bumpAdminStat(state, userId, statKey) {
  const current = state.statsByUserId?.[userId] || {
    totalBookingsHandled: 0,
    totalManualPaymentsRegistered: 0,
    totalEmailsSent: 0,
  };
  saveAdminState({
    ...state,
    statsByUserId: {
      ...state.statsByUserId,
      [userId]: {
        ...current,
        [statKey]: Number(current[statKey] || 0) + 1,
      },
    },
  });
}

function findAdminBooking(bookings, idOrCode) {
  return bookings.find((b) => (b.id || `bkg-${b.code}`) === idOrCode || b.code === idOrCode) || null;
}

function findAdminBookingIndex(bookings, idOrCode) {
  return bookings.findIndex((b) => (b.id || `bkg-${b.code}`) === idOrCode || b.code === idOrCode);
}

function computeBookingStatusCounts(bookings) {
  const counts = {
    all: bookings.length,
    pending_payment: 0,
    confirmed: 0,
    completed: 0,
    expired: 0,
    cancelled: 0,
  };
  for (const b of bookings) {
    if (counts[b.status] !== undefined) {
      counts[b.status] += 1;
    }
  }
  return counts;
}

function getAllowedNextStatuses(status) {
  const map = {
    pending_payment: [
      {
        status: 'confirmed',
        label: 'Confirmada',
        description: 'Confirma la reserva manualmente y mantiene las fechas bloqueadas.',
      },
      {
        status: 'cancelled',
        label: 'Cancelada',
        description: 'Anula la reserva y libera las noches en el calendario.',
      },
      {
        status: 'expired',
        label: 'Expirada',
        description: 'Marca la reserva como vencida por falta de pago.',
      },
    ],
    confirmed: [
      {
        status: 'completed',
        label: 'Completada',
        description: 'Marca la estadía como finalizada tras el check-out.',
      },
      {
        status: 'cancelled',
        label: 'Cancelada',
        description: 'Cancela una reserva confirmada y libera disponibilidad.',
      },
    ],
    expired: [
      {
        status: 'pending_payment',
        label: 'Pendiente de pago',
        description: 'Reabre la retención temporal para que el cliente pague.',
      },
      {
        status: 'confirmed',
        label: 'Confirmada',
        description: 'Confirma manualmente una reserva expirada.',
      },
      {
        status: 'cancelled',
        label: 'Cancelada',
        description: 'Cierra definitivamente la reserva como cancelada.',
      },
    ],
    completed: [
      {
        status: 'confirmed',
        label: 'Confirmada',
        description: 'Reabre la estadía al estado Confirmada.',
      },
    ],
    cancelled: [
      {
        status: 'pending_payment',
        label: 'Pendiente de pago',
        description: 'Reactiva una reserva anulada para recibir pago.',
      },
    ],
  };
  return map[status] || [];
}

function recalculateBookingTotals(currentTotals, payments) {
  const amountPaid = payments
    .filter((p) => p.status === 'paid')
    .reduce((sum, p) => sum + Number(p.amount || 0), 0);
  const total = Number(currentTotals?.total || 0);
  return {
    ...currentTotals,
    amountPaid,
    balanceDue: Math.max(0, total - amountPaid),
  };
}

function formatAdminBookingSummary(record) {
  const id = record.id || `bkg-${record.code}`;
  return {
    id,
    code: record.code,
    status: record.status,
    source: record.source || 'web',
    accommodation: record.accommodation,
    checkIn: record.checkIn,
    checkOut: record.checkOut,
    nights: record.nights,
    guests: record.guests,
    customer: record.customer,
    totals: record.totals,
    paymentMode: record.paymentMode,
    depositPercent: record.depositPercent || 50,
    requiresAttention: Boolean(record.requiresAttention),
    attentionReason: record.attentionReason || null,
    expiresAt: record.expiresAt || null,
    confirmedAt: record.confirmedAt || null,
    createdAt: record.createdAt,
    updatedAt: record.updatedAt || record.createdAt,
  };
}

function formatAdminBookingDetail(record, allEmails = []) {
  const id = record.id || `bkg-${record.code}`;
  const matchedEmails = allEmails.filter(
    (e) => e.bookingId === id || e.bookingCode === record.code
  );
  return {
    ...formatAdminBookingSummary(record),
    extras: record.extras || [],
    payments: (record.payments || []).map((p) => enrichPaymentItem(p, record)),
    events: record.events || [],
    emails: matchedEmails.length > 0 ? matchedEmails : record.emails || [],
    customerNotes: record.customerNotes ?? record.notes ?? '',
    adminNotes: record.adminNotes ?? '',
    cancellationReason: record.cancellationReason || null,
    priceBreakdown: {
      lodgingTotal: record.totals?.lodgingTotal || 0,
      extrasTotal: record.totals?.extrasTotal || 0,
      discountTotal: record.totals?.discountTotal || 0,
      total: record.totals?.total || 0,
      depositPercent: record.depositPercent || 50,
    },
    allowedNextStatuses: getAllowedNextStatuses(record.status),
    stayInfo: {
      checkInTime: SITE_INFO.checkInTime,
      checkOutTime: SITE_INFO.checkOutTime,
      address: record.accommodation?.locationAddress || SITE_INFO.address,
      whatsapp: SITE_INFO.whatsapp,
    },
  };
}

function enrichPaymentItem(p, booking) {
  const bookingId = p.bookingId || booking.id || `bkg-${booking.code}`;
  return {
    ...p,
    id: p.id || `pay-${booking.code}-${p.commerceOrder || Date.now()}`,
    bookingId,
    bookingCode: p.bookingCode || booking.code,
    customerName: booking.customer?.fullName || '',
    customerEmail: booking.customer?.email || '',
    accommodationName: booking.accommodation?.name || '',
  };
}

function collectAllPayments(bookings) {
  const list = [];
  for (const b of bookings) {
    for (const p of b.payments || []) {
      list.push(enrichPaymentItem(p, b));
    }
  }
  return list.sort((a, b) =>
    String(b.paidAt || b.createdAt || '').localeCompare(String(a.paidAt || a.createdAt || ''))
  );
}

function findBookingByPaymentId(bookings, paymentId) {
  for (let bookingIndex = 0; bookingIndex < bookings.length; bookingIndex += 1) {
    const booking = bookings[bookingIndex];
    const payments = booking.payments || [];
    const paymentIndex = payments.findIndex((p, idx) => {
      const pid = p.id || `pay-${booking.code}-${p.commerceOrder || idx}`;
      return pid === paymentId;
    });
    if (paymentIndex !== -1) {
      return {
        bookingIndex,
        paymentIndex,
        booking,
        payment: payments[paymentIndex],
      };
    }
  }
  return null;
}

function computePaymentsSummary(payments) {
  let paidTotal = 0;
  let pendingTotal = 0;
  let refundedTotal = 0;
  let paidCount = 0;
  let pendingCount = 0;
  let rejectedCount = 0;
  const byProvider = { flow: 0, transfer: 0, cash: 0 };

  for (const p of payments) {
    const amt = Number(p.amount || 0);
    if (p.status === 'paid') {
      paidTotal += amt;
      paidCount += 1;
      if (byProvider[p.provider] !== undefined) {
        byProvider[p.provider] += amt;
      }
    } else if (p.status === 'pending') {
      pendingTotal += amt;
      pendingCount += 1;
    } else if (p.status === 'rejected') {
      rejectedCount += 1;
    } else if (p.status === 'refunded') {
      refundedTotal += amt;
    }
  }

  return {
    paidTotal,
    pendingTotal,
    refundedTotal,
    paidCount,
    pendingCount,
    rejectedCount,
    count: payments.length,
    byProvider,
  };
}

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
