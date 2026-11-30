export function formatCLP(amount, withCurrency = false) {
  const numeric = Math.round(Number(amount || 0));
  const sign = numeric < 0 ? '-' : '';
  const abs = Math.abs(numeric);
  const formatted = String(abs).replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  return withCurrency ? `${sign}$${formatted} CLP` : `${sign}$${formatted}`;
}
