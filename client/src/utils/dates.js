export const MONTH_NAMES_ES = [
  'Enero',
  'Febrero',
  'Marzo',
  'Abril',
  'Mayo',
  'Junio',
  'Julio',
  'Agosto',
  'Septiembre',
  'Octubre',
  'Noviembre',
  'Diciembre',
];

export const MONTH_SHORT_ES = [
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

export const WEEKDAYS_SHORT_ES = ['Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb', 'Dom'];

export function pad2(n) {
  return String(n).padStart(2, '0');
}

export function todayInSantiago() {
  try {
    const formatted = new Intl.DateTimeFormat('en-CA', {
      timeZone: 'America/Santiago',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(new Date());
    if (/^\d{4}-\d{2}-\d{2}$/.test(formatted)) {
      return formatted;
    }
  } catch {
  }
  const now = new Date();
  return `${now.getFullYear()}-${pad2(now.getMonth() + 1)}-${pad2(now.getDate())}`;
}

export function parseIsoDate(isoStr) {
  const [year, month, day] = String(isoStr).split('-').map(Number);
  return new Date(year, month - 1, day, 12, 0, 0, 0);
}

export function formatIsoDate(date) {
  return `${date.getFullYear()}-${pad2(date.getMonth() + 1)}-${pad2(date.getDate())}`;
}

export function addDays(isoStr, days) {
  const d = parseIsoDate(isoStr);
  d.setDate(d.getDate() + days);
  return formatIsoDate(d);
}

export function addMonths(year, monthIndex, delta) {
  const d = new Date(year, monthIndex + delta, 1, 12, 0, 0, 0);
  return {
    year: d.getFullYear(),
    monthIndex: d.getMonth(),
  };
}

export function diffDays(fromIso, toIso) {
  if (!fromIso || !toIso) return 0;
  const [y1, m1, d1] = fromIso.split('-').map(Number);
  const [y2, m2, d2] = toIso.split('-').map(Number);
  const utc1 = Date.UTC(y1, m1 - 1, d1);
  const utc2 = Date.UTC(y2, m2 - 1, d2);
  return Math.round((utc2 - utc1) / 86400000);
}

export function eachNight(checkIn, checkOut) {
  const nights = [];
  const total = diffDays(checkIn, checkOut);
  if (total <= 0) return nights;
  for (let i = 0; i < total; i += 1) {
    nights.push(addDays(checkIn, i));
  }
  return nights;
}

export function formatDisplayDate(isoStr) {
  if (!isoStr || !/^\d{4}-\d{2}-\d{2}$/.test(isoStr)) return 'Por definir';
  const [year, month, day] = isoStr.split('-').map(Number);
  return `${day} de ${MONTH_NAMES_ES[month - 1].toLowerCase()} de ${year}`;
}

export function formatShortDate(isoStr) {
  if (!isoStr || !/^\d{4}-\d{2}-\d{2}$/.test(isoStr)) return 'Por definir';
  const [year, month, day] = isoStr.split('-').map(Number);
  return `${pad2(day)} ${MONTH_SHORT_ES[month - 1]} ${year}`;
}

export function getMonthGrid(year, monthIndex) {
  const firstDay = new Date(year, monthIndex, 1, 12, 0, 0, 0);
  const daysInMonth = new Date(year, monthIndex + 1, 0, 12, 0, 0, 0).getDate();
  const startOffset = (firstDay.getDay() + 6) % 7;

  const cells = [];
  for (let i = 0; i < startOffset; i += 1) {
    cells.push(null);
  }
  for (let day = 1; day <= daysInMonth; day += 1) {
    const dateStr = `${year}-${pad2(monthIndex + 1)}-${pad2(day)}`;
    cells.push({
      dateStr,
      day,
      inCurrentMonth: true,
    });
  }
  while (cells.length % 7 !== 0) {
    cells.push(null);
  }
  return cells;
}
