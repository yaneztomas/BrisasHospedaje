const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

const MONTHS_ES_SHORT = [
  'ene',
  'feb',
  'mar',
  'abr',
  'may',
  'jun',
  'jul',
  'ago',
  'sep',
  'oct',
  'nov',
  'dic',
];

function parseIsoParts(isoDate) {
  if (typeof isoDate !== 'string' || !ISO_DATE_RE.test(isoDate)) {
    return null;
  }
  const [y, m, d] = isoDate.split('-').map(Number);
  const utc = Date.UTC(y, m - 1, d);
  const check = new Date(utc);
  if (
    check.getUTCFullYear() !== y ||
    check.getUTCMonth() !== m - 1 ||
    check.getUTCDate() !== d
  ) {
    return null;
  }
  return { year: y, month: m, day: d, utcMs: utc };
}

export function isValidIsoDate(isoDate) {
  return parseIsoParts(isoDate) !== null;
}

export function todayInSantiago(now = new Date()) {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Santiago',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(now);
}

export function addDays(isoDate, days) {
  const parsed = parseIsoParts(isoDate);
  if (!parsed) {
    throw new Error(`Fecha ISO inválida: ${isoDate}`);
  }
  const d = new Date(parsed.utcMs + Number(days) * 86_400_000);
  const year = d.getUTCFullYear();
  const month = String(d.getUTCMonth() + 1).padStart(2, '0');
  const day = String(d.getUTCDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function diffDays(fromIso, toIso) {
  const from = parseIsoParts(fromIso);
  const to = parseIsoParts(toIso);
  if (!from || !to) {
    throw new Error(`Rango de fechas inválido: ${fromIso} .. ${toIso}`);
  }
  return Math.round((to.utcMs - from.utcMs) / 86_400_000);
}

export function eachNight(checkIn, checkOut) {
  const nightsCount = diffDays(checkIn, checkOut);
  if (nightsCount <= 0) {
    return [];
  }
  const nights = [];
  for (let i = 0; i < nightsCount; i += 1) {
    nights.push(addDays(checkIn, i));
  }
  return nights;
}

export function formatDateCL(isoDate) {
  const parsed = parseIsoParts(isoDate);
  if (!parsed) return String(isoDate || '');
  return `${parsed.day} ${MONTHS_ES_SHORT[parsed.month - 1]} ${parsed.year}`;
}

export function formatDateRangeCL(checkIn, checkOut) {
  const start = parseIsoParts(checkIn);
  const end = parseIsoParts(checkOut);
  if (!start || !end) return `${checkIn} – ${checkOut}`;

  if (start.year === end.year && start.month === end.month) {
    return `${start.day}–${end.day} ${MONTHS_ES_SHORT[start.month - 1]} ${start.year}`;
  }
  if (start.year === end.year) {
    return `${start.day} ${MONTHS_ES_SHORT[start.month - 1]} – ${end.day} ${MONTHS_ES_SHORT[end.month - 1]} ${start.year}`;
  }
  return `${formatDateCL(checkIn)} – ${formatDateCL(checkOut)}`;
}

export function formatSantiagoDateTime(value) {
  if (!value) return '';
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) return String(value);

  const formatted = new Intl.DateTimeFormat('es-CL', {
    timeZone: 'America/Santiago',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).format(date);
  return `${formatted} hrs`;
}
