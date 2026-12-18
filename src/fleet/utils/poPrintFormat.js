// Formatting helpers for the printed Purchase Order (material and subcontract).

const ONES = ['', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine', 'Ten', 'Eleven', 'Twelve',
  'Thirteen', 'Fourteen', 'Fifteen', 'Sixteen', 'Seventeen', 'Eighteen', 'Nineteen'];
const TENS = ['', '', 'Twenty', 'Thirty', 'Forty', 'Fifty', 'Sixty', 'Seventy', 'Eighty', 'Ninety'];
const SCALES = ['', 'Thousand', 'Million', 'Billion', 'Trillion'];

function threeDigits(n) {
  const parts = [];
  const h = Math.floor(n / 100);
  const rest = n % 100;
  if (h) parts.push(`${ONES[h]} Hundred`);
  if (rest) {
    if (rest < 20) parts.push(ONES[rest]);
    else parts.push(TENS[Math.floor(rest / 10)] + (rest % 10 ? ` ${ONES[rest % 10]}` : ''));
  }
  return parts.join(' ');
}

// A whole number (>= 0) in English words. 0 -> 'Zero'.
export function integerToWords(n) {
  let x = Math.floor(Math.abs(Number(n) || 0));
  if (x === 0) return 'Zero';
  const groups = [];
  let scale = 0;
  while (x > 0) {
    const chunk = x % 1000;
    if (chunk) groups.unshift(`${threeDigits(chunk)}${SCALES[scale] ? ` ${SCALES[scale]}` : ''}`);
    x = Math.floor(x / 1000);
    scale += 1;
  }
  return groups.join(' ');
}

// 24667.5 -> 'SR: Twenty Four Thousand Six Hundred Sixty Seven Saudi Riyals and Fifty Halalas Only'
// Riyals and halalas come from the amount rounded to 2 decimals, so the words always agree with the printed total.
export function amountInWordsSar(amount) {
  const cents = Math.round((Number(amount) || 0) * 100);
  const negative = cents < 0;
  const abs = Math.abs(cents);
  const riyals = Math.floor(abs / 100);
  const halalas = abs % 100;
  let text = `${integerToWords(riyals)} Saudi Riyal${riyals === 1 ? '' : 's'}`;
  if (halalas) text += ` and ${integerToWords(halalas)} Halala${halalas === 1 ? '' : 's'}`;
  return `SR: ${negative ? 'Minus ' : ''}${text} Only`;
}

// Fixed format, independent of the browser locale: 11400 -> '11,400.00'.
export function fmtMoney(value) {
  const n = Number(value);
  const v = Number.isFinite(n) ? n : 0;
  return v.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

// Quantities: whole numbers stay whole, fractions keep up to 3 decimals ('150', '2.5').
export function fmtQty(value) {
  const n = Number(value);
  if (!Number.isFinite(n)) return '';
  return n.toLocaleString('en-US', { maximumFractionDigits: 3 });
}

// dd/mm/yyyy, fixed, independent of the browser locale. Accepts a Date or anything Date can parse; '' when invalid.
export function fmtDocDate(value) {
  if (!value) return '';
  const d = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(d.getTime())) return '';
  const dd = String(d.getDate()).padStart(2, '0');
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  return `${dd}/${mm}/${d.getFullYear()}`;
}
