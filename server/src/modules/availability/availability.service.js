import { query as defaultQuery } from '../../db/pool.js';
import { addDays, diffDays, eachNight, todayInSantiago } from '../../lib/dates.js';
import { notFound, validationError } from '../../lib/errors.js';
import { calculateQuote } from '../../lib/money.js';
import {
  getActiveAccommodationBySlug,
  listActiveAccommodations,
} from '../accommodations/accommodations.repository.js';
import { getBusinessSettings } from '../settings/settings.repository.js';

export async function getUnavailableNightsForAccommodation(
  accommodationId,
  from,
  to,
  dbClient = null
) {
  const executor = dbClient || { query: defaultQuery };

  const { rows: bookingRows } = await executor.query(
    `
    SELECT check_in, check_out
    FROM bookings
    WHERE accommodation_id = $1
      AND (
        status IN ('confirmed', 'completed')
        OR (status = 'pending_payment' AND (expires_at IS NULL OR expires_at > now()))
      )
      AND stay && daterange($2::date, $3::date, '[)')
    ORDER BY check_in ASC
    `,
    [accommodationId, from, to]
  );

  const { rows: blockRows } = await executor.query(
    `
    SELECT
      lower(period) AS block_start,
      upper(period) AS block_end
    FROM date_blocks
    WHERE accommodation_id = $1
      AND period && daterange($2::date, $3::date, '[)')
    ORDER BY start_date ASC
    `,
    [accommodationId, from, to]
  );

  const nightsSet = new Set();

  for (const row of bookingRows) {
    const start = row.check_in > from ? row.check_in : from;
    const end = row.check_out < to ? row.check_out : to;
    if (end > start) {
      for (const night of eachNight(start, end)) {
        nightsSet.add(night);
      }
    }
  }

  for (const row of blockRows) {
    const start = row.block_start > from ? row.block_start : from;
    const end = row.block_end < to ? row.block_end : to;
    if (end > start) {
      for (const night of eachNight(start, end)) {
        nightsSet.add(night);
      }
    }
  }

  return Array.from(nightsSet).sort();
}

export async function getSeasonalRatesForAccommodation(
  accommodationId,
  from,
  to,
  dbClient = null
) {
  const executor = dbClient || { query: defaultQuery };
  const { rows } = await executor.query(
    `
    SELECT id, name, start_date, end_date, price_per_night, min_nights, is_active
    FROM seasonal_rates
    WHERE accommodation_id = $1
      AND is_active = true
      AND period && daterange($2::date, $3::date, '[)')
    ORDER BY start_date ASC
    `,
    [accommodationId, from, to]
  );

  return rows.map((row) => ({
    id: row.id,
    name: row.name,
    startDate: row.start_date,
    endDate: row.end_date,
    pricePerNight: Number(row.price_per_night),
    minNights: row.min_nights !== null ? Number(row.min_nights) : null,
    isActive: row.is_active,
  }));
}

export async function getAccommodationAvailability(slug, queryParams = {}) {
  const from = queryParams.from || todayInSantiago();
  const to = queryParams.to || addDays(from, 180);

  if (to <= from) {
    throw validationError('El parámetro "to" debe ser posterior a "from".');
  }
  if (diffDays(from, to) > 400) {
    throw validationError('El rango de disponibilidad no puede superar 400 días.');
  }

  const accommodation = await getActiveAccommodationBySlug(slug);
  if (!accommodation) {
    throw notFound('Alojamiento no encontrado.');
  }

  const [unavailableNights, seasonalRates] = await Promise.all([
    getUnavailableNightsForAccommodation(accommodation.id, from, to),
    getSeasonalRatesForAccommodation(accommodation.id, from, to),
  ]);

  return {
    slug: accommodation.slug,
    from,
    to,
    minNights: accommodation.minNights,
    pricePerNight: accommodation.pricePerNight,
    unavailableNights,
    seasonalRates: seasonalRates.map((r) => ({
      startDate: r.startDate,
      endDate: r.endDate,
      pricePerNight: r.pricePerNight,
      minNights: r.minNights,
      name: r.name,
    })),
  };
}

export async function searchGlobalAvailability({ checkIn, checkOut, guests }) {
  const [accommodations, settings] = await Promise.all([
    listActiveAccommodations(),
    getBusinessSettings(),
  ]);

  const items = await Promise.all(
    accommodations.map(async (acc) => {
      const [unavailableNights, seasonalRates] = await Promise.all([
        getUnavailableNightsForAccommodation(acc.id, checkIn, checkOut),
        getSeasonalRatesForAccommodation(acc.id, checkIn, checkOut),
      ]);

      const quote = calculateQuote({
        accommodation: {
          id: acc.id,
          slug: acc.slug,
          type: acc.type,
          name: acc.name,
          capacityMin: acc.capacityMin,
          capacityMax: acc.capacityMax,
          basePricePerNight: acc.pricePerNight,
          minNights: acc.minNights,
        },
        checkIn,
        checkOut,
        guests,
        seasonalRates,
        unavailableNights,
        settings,
      });

      const primaryIssue = quote.issues[0] || null;
      return {
        slug: acc.slug,
        name: acc.name,
        available: quote.available,
        reason: primaryIssue ? primaryIssue.code : null,
        lodgingTotal: quote.available ? quote.lodgingTotal : null,
      };
    })
  );

  return {
    checkIn,
    checkOut,
    guests,
    items,
  };
}
