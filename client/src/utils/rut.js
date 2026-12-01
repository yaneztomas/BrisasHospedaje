export function cleanRut(value) {
  return String(value || '')
    .replace(/[^0-9kK]/g, '')
    .toUpperCase();
}

export function formatRut(value) {
  const cleaned = cleanRut(value);
  if (cleaned.length < 2) return cleaned;
  const body = cleaned.slice(0, -1);
  const dv = cleaned.slice(-1);
  const withDots = body.replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  return `${withDots}-${dv}`;
}

export function validateRut(value) {
  const raw = String(value ?? '').trim();
  if (!raw) return true;
  const cleaned = cleanRut(raw);
  if (!cleaned) return false;
  if (!/^\d{7,8}[0-9K]$/.test(cleaned)) return false;

  const body = cleaned.slice(0, -1);
  const expectedDv = cleaned.slice(-1);

  let sum = 0;
  let multiplier = 2;
  for (let i = body.length - 1; i >= 0; i -= 1) {
    sum += Number(body[i]) * multiplier;
    multiplier = multiplier === 7 ? 2 : multiplier + 1;
  }

  const remainder = 11 - (sum % 11);
  const computedDv = remainder === 11 ? '0' : remainder === 10 ? 'K' : String(remainder);
  return computedDv === expectedDv;
}
