// One way to write money in the app: "SAR 1,234.56" (two decimals, grouped, the currency first), "SAR -98.96" when negative,
// and rates as "SAR 1,234.00/day". Colour follows the sign through moneyColor (red when negative).
const group = (n) => Math.abs(Number(n) || 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

export const formatAmount = (value) => `${Number(value) < 0 && group(value) !== '0.00' ? '-' : ''}${group(value)}`;
export const formatCurrency = (value, currency = 'SAR') => `${currency} ${formatAmount(value)}`;
export const formatRate = (value, per, currency = 'SAR') => `${formatCurrency(value, currency)}/${per}`;

export const MONEY_NEGATIVE = 'var(--accent-ruby, #e11d48)';
export const MONEY_POSITIVE = 'var(--accent-emerald, #059669)';
// red when negative, green when positive, nothing (inherit) at zero or when the value is not a number
export const moneyColor = (value) => {
  const n = Number(value);
  if (!Number.isFinite(n) || n === 0) return undefined;
  return n < 0 ? MONEY_NEGATIVE : MONEY_POSITIVE;
};
// the same for a badge: border and background tinted by sign
export const signedBadgeStyle = (value) => (Number(value) < 0
  ? { color: MONEY_NEGATIVE, border: '1px solid rgba(225, 29, 72, 0.25)', background: 'rgba(225, 29, 72, 0.06)' }
  : { color: MONEY_POSITIVE, border: '1px solid rgba(16, 185, 129, 0.2)', background: 'rgba(16, 185, 129, 0.05)' });
