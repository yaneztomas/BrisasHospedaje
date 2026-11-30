export function cleanRut(raw) {
  if (typeof raw !== 'string') return '';
  return raw.replace(/[^0-9kK]/g, '').toUpperCase();
}

export function computeRutVerifier(bodyDigits) {
  let sum = 0;
  let multiplier = 2;
  for (let i = bodyDigits.length - 1; i >= 0; i -= 1) {
    sum += Number(bodyDigits[i]) * multiplier;
    multiplier = multiplier === 7 ? 2 : multiplier + 1;
  }
  const remainder = 11 - (sum % 11);
  if (remainder === 11) return '0';
  if (remainder === 10) return 'K';
  return String(remainder);
}

export function validateRut(raw) {
  const cleaned = cleanRut(raw);
  if (!/^[1-9]\d{5,7}[0-9K]$/.test(cleaned)) {
    return false;
  }
  const body = cleaned.slice(0, -1);
  const verifier = cleaned.slice(-1);
  return computeRutVerifier(body) === verifier;
}

export function normalizeRut(raw) {
  const cleaned = cleanRut(raw);
  if (cleaned.length < 2) return '';
  return `${cleaned.slice(0, -1)}-${cleaned.slice(-1)}`;
}

export function formatRut(raw) {
  const cleaned = cleanRut(raw);
  if (cleaned.length < 2) return '';
  const body = cleaned.slice(0, -1);
  const verifier = cleaned.slice(-1);
  const grouped = body.replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  return `${grouped}-${verifier}`;
}
