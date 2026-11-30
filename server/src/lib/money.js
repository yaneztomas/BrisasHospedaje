import { addDays, eachNight, todayInSantiago } from './dates.js';
import { AppError } from './errors.js';

export function formatCLP(amount) {
  const intAmount = Math.trunc(Number(amount) || 0);
  const sign = intAmount < 0 ? '-' : '';
  const digits = Math.abs(intAmount)
    .toString()
    .replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  return `${sign}$${digits}`;
}

export function calculateQuote({
  accommodation,
  checkIn,
  checkOut,
  guests,
  requestedExtras = [],
  catalogExtras = [],
  seasonalRates = [],
  unavailableNights = [],
  settings = {},
  requestedPaymentMode = undefined,
  discountTotal = 0,
}) {
  const nights = eachNight(checkIn, checkOut);
  if (nights.length === 0) {
    throw new AppError(
      400,
      'VALIDATION_ERROR',
      'La fecha de salida debe ser posterior a la fecha de llegada.'
    );
  }

  const unavailableSet =
    unavailableNights instanceof Set ? unavailableNights : new Set(unavailableNights);

  const activeRates = seasonalRates.filter((r) => r.isActive !== false);
  const issues = [];

  const nightly = nights.map((date) => {
    const rate = activeRates.find((r) => r.startDate <= date && date <= r.endDate);
    return {
      date,
      price: Math.trunc(Number(rate ? rate.pricePerNight : accommodation.basePricePerNight)),
      rateName: rate ? rate.name : 'Tarifa base',
    };
  });

  const checkInRate = activeRates.find((r) => r.startDate <= checkIn && checkIn <= r.endDate);
  const minNights = Number(checkInRate?.minNights ?? accommodation.minNights ?? 1);
  const lodgingTotal = nightly.reduce((sum, n) => sum + n.price, 0);

  const mergedRequested = new Map();
  for (const item of requestedExtras) {
    if (!item || !item.slug) continue;
    const prev = mergedRequested.get(item.slug) || 0;
    mergedRequested.set(item.slug, prev + Number(item.quantity || 0));
  }

  const catalogBySlug = new Map(
    catalogExtras.filter((e) => e.isActive !== false).map((e) => [e.slug, e])
  );

  const extras = [];
  for (const [slug, quantity] of mergedRequested.entries()) {
    const extra = catalogBySlug.get(slug);
    if (!extra) {
      issues.push({
        code: 'EXTRA_UNAVAILABLE',
        message: `El servicio adicional "${slug}" no está disponible.`,
      });
      continue;
    }
    if (
      Array.isArray(extra.allowedAccommodationTypes) &&
      extra.allowedAccommodationTypes.length > 0 &&
      accommodation.type &&
      !extra.allowedAccommodationTypes.includes(accommodation.type)
    ) {
      issues.push({
        code: 'EXTRA_UNAVAILABLE',
        message: `El servicio "${extra.name}" no está disponible para ${accommodation.name}.`,
      });
      continue;
    }
    if (!Number.isInteger(quantity) || quantity < 1 || quantity > Number(extra.maxQuantity)) {
      issues.push({
        code: 'EXTRA_UNAVAILABLE',
        message: `La cantidad para "${extra.name}" debe estar entre 1 y ${extra.maxQuantity}.`,
      });
      continue;
    }

    const unitPrice = Math.trunc(Number(extra.price));
    let subtotal = 0;
    if (extra.pricingUnit === 'per_stay') {
      subtotal = unitPrice * quantity;
    } else if (extra.pricingUnit === 'per_night') {
      subtotal = unitPrice * nights.length * quantity;
    } else {
      subtotal = unitPrice * quantity;
    }

    extras.push({
      extraId: extra.id,
      slug: extra.slug,
      name: extra.name,
      pricingUnit: extra.pricingUnit,
      unitPrice,
      quantity,
      subtotal,
    });
  }

  const extrasTotal = extras.reduce((sum, item) => sum + item.subtotal, 0);
  const cleanDiscount = Math.max(0, Math.trunc(Number(discountTotal) || 0));
  const total = Math.max(0, lodgingTotal + extrasTotal - cleanDiscount);

  const configuredMode = settings.paymentMode || 'customer_choice';
  const configuredDepositPct = Number(settings.depositPercent ?? 50);

  let paymentMode;
  if (configuredMode === 'customer_choice') {
    paymentMode = requestedPaymentMode === 'full' ? 'full' : 'deposit';
  } else if (configuredMode === 'full') {
    paymentMode = 'full';
  } else {
    paymentMode = 'deposit';
  }

  const depositPercent = paymentMode === 'deposit' ? configuredDepositPct : null;
  const amountDueNow =
    paymentMode === 'deposit' ? Math.ceil((total * configuredDepositPct) / 100) : total;
  const balanceDue = total - amountDueNow;

  const today = settings.today || todayInSantiago();
  const minLeadDays = Number(settings.minLeadDays ?? 0);
  const maxAdvanceDays = Number(settings.maxAdvanceDays ?? 365);
  const earliestCheckIn = addDays(today, minLeadDays);
  const latestCheckIn = addDays(today, maxAdvanceDays);

  if (checkIn < earliestCheckIn || checkIn > latestCheckIn) {
    issues.push({
      code: 'DATE_OUT_OF_RANGE',
      message: `Las fechas deben estar entre ${earliestCheckIn} y ${latestCheckIn}.`,
    });
  }

  if (nights.length < minNights) {
    issues.push({
      code: 'MIN_NIGHTS',
      message: `La estadía mínima para estas fechas es de ${minNights} noche${minNights === 1 ? '' : 's'}.`,
    });
  }

  if (guests > Number(accommodation.capacityMax)) {
    issues.push({
      code: 'CAPACITY_EXCEEDED',
      message: `${accommodation.name} admite hasta ${accommodation.capacityMax} huéspedes.`,
    });
  }

  const occupiedInStay = nights.filter((d) => unavailableSet.has(d));
  if (occupiedInStay.length > 0) {
    issues.push({
      code: 'DATES_UNAVAILABLE',
      message: 'Algunas noches seleccionadas ya no se encuentran disponibles.',
    });
  }

  return {
    accommodation: {
      slug: accommodation.slug,
      name: accommodation.name,
    },
    checkIn,
    checkOut,
    nights: nights.length,
    guests,
    available: issues.length === 0,
    issues,
    nightly,
    extras,
    minNights,
    lodgingTotal,
    extrasTotal,
    discountTotal: cleanDiscount,
    total,
    paymentMode,
    depositPercent,
    amountDueNow,
    balanceDue,
    currency: 'CLP',
  };
}
