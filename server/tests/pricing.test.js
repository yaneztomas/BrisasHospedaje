import assert from 'node:assert/strict';
import test from 'node:test';
import { addDays, diffDays, eachNight } from '../src/lib/dates.js';
import { calculateQuote, formatCLP } from '../src/lib/money.js';

const BASE_ACCOMMODATION = {
  id: 'acc-1',
  slug: 'brisa-marina',
  type: 'cabin',
  name: 'Cabaña Brisa Marina',
  capacityMin: 2,
  capacityMax: 3,
  basePricePerNight: 45000,
  minNights: 1,
};

const HOUSE_ACCOMMODATION = {
  id: 'acc-5',
  slug: 'casa-independiente',
  type: 'house',
  name: 'Casa Independiente El Quisco',
  capacityMin: 1,
  capacityMax: 10,
  basePricePerNight: 120000,
  minNights: 1,
};

const CATALOG_EXTRAS = [
  {
    id: 'ext-piscina',
    slug: 'piscina',
    name: 'Piscina Privada',
    price: 10000,
    pricingUnit: 'per_stay',
    maxQuantity: 1,
    allowedAccommodationTypes: ['cabin'],
    isActive: true,
  },
  {
    id: 'ext-tinaja',
    slug: 'tinaja',
    name: 'Tinaja Caliente a Leña',
    price: 25000,
    pricingUnit: 'per_unit',
    maxQuantity: 5,
    allowedAccommodationTypes: null,
    isActive: true,
  },
  {
    id: 'ext-petfriendly',
    slug: 'pet-friendly',
    name: 'Servicio PetFriendly',
    price: 30000,
    pricingUnit: 'per_stay',
    maxQuantity: 1,
    allowedAccommodationTypes: null,
    isActive: true,
  },
  {
    id: 'ext-desayuno',
    slug: 'desayuno',
    name: 'Desayuno Costero',
    price: 7500,
    pricingUnit: 'per_night',
    maxQuantity: 4,
    allowedAccommodationTypes: null,
    isActive: true,
  },
];

const DEFAULT_SETTINGS = {
  paymentMode: 'customer_choice',
  depositPercent: 50,
  minLeadDays: 0,
  maxAdvanceDays: 365,
  today: '2026-11-27',
};

test('date helpers compute YYYY-MM-DD ranges accurately without timezone drift', () => {
  assert.equal(addDays('2026-12-30', 3), '2027-01-02');
  assert.equal(diffDays('2026-12-30', '2027-01-02'), 3);
  assert.deepEqual(eachNight('2027-01-10', '2027-01-13'), [
    '2027-01-10',
    '2027-01-11',
    '2027-01-12',
  ]);
  assert.equal(formatCLP(122500), '$122.500');
});

test('calculates base lodging, extras (per_stay, per_unit, per_night) and 50% deposit', () => {
  const quote = calculateQuote({
    accommodation: BASE_ACCOMMODATION,
    checkIn: '2027-01-10',
    checkOut: '2027-01-13',
    guests: 2,
    requestedExtras: [
      { slug: 'piscina', quantity: 1 },
      { slug: 'tinaja', quantity: 2 },
      { slug: 'desayuno', quantity: 2 },
    ],
    catalogExtras: CATALOG_EXTRAS,
    seasonalRates: [],
    unavailableNights: [],
    settings: DEFAULT_SETTINGS,
  });

  assert.equal(quote.available, true);
  assert.equal(quote.nights, 3);
  assert.equal(quote.lodgingTotal, 135000);
  assert.equal(quote.extrasTotal, 105000);
  assert.equal(quote.total, 240000);
  assert.equal(quote.paymentMode, 'deposit');
  assert.equal(quote.depositPercent, 50);
  assert.equal(quote.amountDueNow, 120000);
  assert.equal(quote.balanceDue, 120000);
  assert.equal(quote.currency, 'CLP');
});

test('applies seasonal rates per night and uses Math.ceil for deposit rounding', () => {
  const quote = calculateQuote({
    accommodation: BASE_ACCOMMODATION,
    checkIn: '2027-01-10',
    checkOut: '2027-01-13',
    guests: 2,
    requestedExtras: [],
    catalogExtras: CATALOG_EXTRAS,
    seasonalRates: [
      {
        name: 'Temporada alta',
        startDate: '2027-01-11',
        endDate: '2027-01-20',
        pricePerNight: 65001,
        minNights: 2,
        isActive: true,
      },
    ],
    unavailableNights: [],
    settings: { ...DEFAULT_SETTINGS, depositPercent: 50 },
  });

  assert.equal(quote.lodgingTotal, 45000 + 65001 + 65001);
  assert.equal(quote.nightly[0].rateName, 'Tarifa base');
  assert.equal(quote.nightly[1].rateName, 'Temporada alta');
  assert.equal(quote.minNights, 1);

  const oddQuote = calculateQuote({
    accommodation: { ...BASE_ACCOMMODATION, basePricePerNight: 45001 },
    checkIn: '2027-01-10',
    checkOut: '2027-01-11',
    guests: 2,
    settings: { ...DEFAULT_SETTINGS, depositPercent: 50 },
  });
  assert.equal(oddQuote.total, 45001);
  assert.equal(oddQuote.amountDueNow, Math.ceil((45001 * 50) / 100));
  assert.equal(oddQuote.balanceDue, 22500);
});

test('respects customer_choice full payment vs forced deposit mode', () => {
  const fullQuote = calculateQuote({
    accommodation: BASE_ACCOMMODATION,
    checkIn: '2027-01-10',
    checkOut: '2027-01-12',
    guests: 2,
    settings: { ...DEFAULT_SETTINGS, paymentMode: 'customer_choice' },
    requestedPaymentMode: 'full',
  });
  assert.equal(fullQuote.paymentMode, 'full');
  assert.equal(fullQuote.depositPercent, null);
  assert.equal(fullQuote.amountDueNow, 90000);
  assert.equal(fullQuote.balanceDue, 0);

  const forcedDeposit = calculateQuote({
    accommodation: BASE_ACCOMMODATION,
    checkIn: '2027-01-10',
    checkOut: '2027-01-12',
    guests: 2,
    settings: { ...DEFAULT_SETTINGS, paymentMode: 'deposit', depositPercent: 50 },
    requestedPaymentMode: 'full',
  });
  assert.equal(forcedDeposit.paymentMode, 'deposit');
  assert.equal(forcedDeposit.amountDueNow, 45000);
  assert.equal(forcedDeposit.balanceDue, 45000);
});

test('allows checkout on an occupied day and blocks overlapping nights', () => {
  const consecutiveAllowed = calculateQuote({
    accommodation: BASE_ACCOMMODATION,
    checkIn: '2027-01-10',
    checkOut: '2027-01-13',
    guests: 2,
    unavailableNights: ['2027-01-13', '2027-01-14'],
    settings: DEFAULT_SETTINGS,
  });
  assert.equal(consecutiveAllowed.available, true);
  assert.deepEqual(consecutiveAllowed.issues, []);

  const overlapping = calculateQuote({
    accommodation: BASE_ACCOMMODATION,
    checkIn: '2027-01-10',
    checkOut: '2027-01-13',
    guests: 2,
    unavailableNights: ['2027-01-12'],
    settings: DEFAULT_SETTINGS,
  });
  assert.equal(overlapping.available, false);
  assert.equal(overlapping.issues[0].code, 'DATES_UNAVAILABLE');
});

test('reports MIN_NIGHTS, CAPACITY_EXCEEDED, EXTRA_UNAVAILABLE and DATE_OUT_OF_RANGE', () => {
  const quote = calculateQuote({
    accommodation: { ...BASE_ACCOMMODATION, minNights: 3, capacityMax: 3 },
    checkIn: '2026-11-20',
    checkOut: '2026-11-22',
    guests: 5,
    requestedExtras: [{ slug: 'tinaja', quantity: 9 }],
    catalogExtras: CATALOG_EXTRAS,
    settings: DEFAULT_SETTINGS,
  });

  assert.equal(quote.available, false);
  const codes = quote.issues.map((i) => i.code);
  assert.ok(codes.includes('EXTRA_UNAVAILABLE'));
  assert.ok(codes.includes('DATE_OUT_OF_RANGE'));
  assert.ok(codes.includes('MIN_NIGHTS'));
  assert.ok(codes.includes('CAPACITY_EXCEEDED'));
});

test('rejects piscina on house (casa-independiente) with EXTRA_UNAVAILABLE and accepts it on cabin', () => {
  const houseQuote = calculateQuote({
    accommodation: HOUSE_ACCOMMODATION,
    checkIn: '2027-01-10',
    checkOut: '2027-01-12',
    guests: 6,
    requestedExtras: [{ slug: 'piscina', quantity: 1 }],
    catalogExtras: CATALOG_EXTRAS,
    settings: DEFAULT_SETTINGS,
  });

  assert.equal(houseQuote.available, false);
  assert.equal(houseQuote.issues.length, 1);
  assert.equal(houseQuote.issues[0].code, 'EXTRA_UNAVAILABLE');
  assert.ok(houseQuote.issues[0].message.includes('Piscina Privada'));
  assert.ok(houseQuote.issues[0].message.includes('Casa Independiente El Quisco'));
  assert.equal(houseQuote.extras.length, 0);

  const cabinQuote = calculateQuote({
    accommodation: {
      ...BASE_ACCOMMODATION,
      slug: 'cabana-sector-playa',
      name: 'Cabaña Independiente Sector Playa',
      basePricePerNight: 55000,
      capacityMax: 4,
    },
    checkIn: '2027-01-10',
    checkOut: '2027-01-12',
    guests: 2,
    requestedExtras: [{ slug: 'piscina', quantity: 1 }],
    catalogExtras: CATALOG_EXTRAS,
    settings: DEFAULT_SETTINGS,
  });

  assert.equal(cabinQuote.available, true);
  assert.deepEqual(cabinQuote.issues, []);
  assert.equal(cabinQuote.extrasTotal, 10000);
  assert.equal(cabinQuote.total, 120000);
});

test('adds pet-friendly extra ($30.000 per_stay) to both cabins and house', () => {
  const housePetQuote = calculateQuote({
    accommodation: HOUSE_ACCOMMODATION,
    checkIn: '2027-01-10',
    checkOut: '2027-01-13',
    guests: 4,
    requestedExtras: [{ slug: 'pet-friendly', quantity: 1 }],
    catalogExtras: CATALOG_EXTRAS,
    settings: DEFAULT_SETTINGS,
  });

  assert.equal(housePetQuote.available, true);
  assert.equal(housePetQuote.nights, 3);
  assert.equal(housePetQuote.lodgingTotal, 360000);
  assert.equal(housePetQuote.extrasTotal, 30000);
  assert.equal(housePetQuote.total, 390000);
  assert.equal(housePetQuote.extras[0].slug, 'pet-friendly');
  assert.equal(housePetQuote.extras[0].pricingUnit, 'per_stay');
  assert.equal(housePetQuote.extras[0].subtotal, 30000);

  const cabinPetQuote = calculateQuote({
    accommodation: BASE_ACCOMMODATION,
    checkIn: '2027-01-10',
    checkOut: '2027-01-12',
    guests: 2,
    requestedExtras: [
      { slug: 'piscina', quantity: 1 },
      { slug: 'pet-friendly', quantity: 1 },
    ],
    catalogExtras: CATALOG_EXTRAS,
    settings: DEFAULT_SETTINGS,
  });

  assert.equal(cabinPetQuote.available, true);
  assert.equal(cabinPetQuote.extrasTotal, 40000);
  assert.equal(cabinPetQuote.total, 130000);
});
