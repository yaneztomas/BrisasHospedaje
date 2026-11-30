import { notFound } from '../../lib/errors.js';
import { calculateQuote } from '../../lib/money.js';
import {
  getActiveAccommodationBySlug,
  listActiveExtras,
} from '../accommodations/accommodations.repository.js';
import {
  getSeasonalRatesForAccommodation,
  getUnavailableNightsForAccommodation,
} from '../availability/availability.service.js';
import { getBusinessSettings } from '../settings/settings.repository.js';

export async function quoteStay(payload, dbClient = null) {
  const {
    accommodationSlug,
    checkIn,
    checkOut,
    guests,
    extras = [],
    paymentMode,
  } = payload;

  const accommodation = await getActiveAccommodationBySlug(accommodationSlug, dbClient);
  if (!accommodation) {
    throw notFound('Alojamiento no encontrado.');
  }

  const [catalogExtras, seasonalRates, unavailableNights, settings] = await Promise.all([
    listActiveExtras(dbClient),
    getSeasonalRatesForAccommodation(accommodation.id, checkIn, checkOut, dbClient),
    getUnavailableNightsForAccommodation(accommodation.id, checkIn, checkOut, dbClient),
    getBusinessSettings(dbClient),
  ]);

  const quote = calculateQuote({
    accommodation: {
      id: accommodation.id,
      slug: accommodation.slug,
      type: accommodation.type,
      name: accommodation.name,
      capacityMin: accommodation.capacityMin,
      capacityMax: accommodation.capacityMax,
      basePricePerNight: accommodation.pricePerNight,
      minNights: accommodation.minNights,
    },
    checkIn,
    checkOut,
    guests,
    requestedExtras: extras,
    catalogExtras,
    seasonalRates,
    unavailableNights,
    settings,
    requestedPaymentMode: paymentMode,
  });

  return {
    quote,
    accommodation,
    settings,
  };
}
