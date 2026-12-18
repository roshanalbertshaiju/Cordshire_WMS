// One way to show dates to people (demo polish A, item 11): day-month-year, the Saudi / en-GB convention, never ISO.
//   formatDate('2026-12-31')            -> '31 Dec 2026'
//   formatDate('2026-12-31', 'numeric') -> '31/12/2026'
//   formatMonth('2026-11')              -> 'Nov 2026'
// Values that are not dates come back unchanged ('—' for empty), so a bad value is visible rather than 'Invalid Date'.
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

function toParts(value) {
  if (value === null || value === undefined || value === '') return null;
  if (value instanceof Date) {
    return Number.isNaN(value.getTime()) ? null : { y: value.getFullYear(), m: value.getMonth() + 1, d: value.getDate() };
  }
  // a plain calendar date (YYYY-MM-DD, optionally with a time) is read as written, without a time-zone shift
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(value));
  if (m) return { y: Number(m[1]), m: Number(m[2]), d: Number(m[3]) };
  const dt = new Date(value);
  return Number.isNaN(dt.getTime()) ? null : { y: dt.getFullYear(), m: dt.getMonth() + 1, d: dt.getDate() };
}

export function formatDate(value, style = 'medium') {
  if (value === null || value === undefined || value === '') return '—';
  const p = toParts(value);
  if (!p || p.m < 1 || p.m > 12) return String(value);
  if (style === 'numeric') return `${String(p.d).padStart(2, '0')}/${String(p.m).padStart(2, '0')}/${p.y}`;
  return `${p.d} ${MONTHS[p.m - 1]} ${p.y}`;
}

export function formatMonth(value) {
  if (value === null || value === undefined || value === '') return '—';
  const m = /^(\d{4})-(\d{2})/.exec(String(value));
  if (m && Number(m[2]) >= 1 && Number(m[2]) <= 12) return `${MONTHS[Number(m[2]) - 1]} ${m[1]}`;
  const p = toParts(value);
  return p ? `${MONTHS[p.m - 1]} ${p.y}` : String(value);
}

// The Hijri date as Saudi Arabia uses it: the Umm al-Qura calendar, in Arabic, for the day in Riyadh.
//   formatHijriDate(new Date('2026-11-13T09:00:00Z')) -> '٣ جمادى الآخرة ١٤٤٨ هـ'
// The calendar is named in the locale (-u-ca-islamic-umalqura) AND checked: an engine without it would otherwise fall
// back silently to the Gregorian calendar in Arabic (what the navbar showed before), so then this returns '' instead.
export function formatHijriDate(date = new Date()) {
  const d = date instanceof Date ? date : new Date(date);
  if (Number.isNaN(d.getTime())) return '';
  const fmt = new Intl.DateTimeFormat('ar-SA-u-ca-islamic-umalqura', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Asia/Riyadh' });
  return fmt.resolvedOptions().calendar === 'islamic-umalqura' ? fmt.format(d) : '';
}
