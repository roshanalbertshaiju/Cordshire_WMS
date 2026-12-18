/**
 * Pure reference formatting helpers for equipment logs (maintenance, fuel, custody)
 * and stock-card movement references.
 */

/**
 * Format a clean, unique short reference for equipment logs from entity IDs:
 *   - "maint-1796627099268-hb6p3" -> "MAINT-HB6P3"
 *   - "maint-abc123"              -> "MAINT-ABC123"
 *   - "fuel-1796627099268-cgzbm"  -> "FUEL-CGZBM"
 *   - "cust-1796627099268"        -> "CUST-099268"
 *
 * Avoids slicing timestamp prefixes ("MAINT-17") and avoids double hyphens
 * ("MAINT--HB6P3") when IDs follow `${prefix}-${Date.now()}-${rand5}`.
 */
export function formatEquipmentLogRef(prefix, id, maxLen = 6) {
  const upperPrefix = String(prefix || 'LOG').toUpperCase();
  const raw = String(id || '').trim();
  if (!raw) return `${upperPrefix}-NEW`;

  const prefixPattern = new RegExp(`^${upperPrefix}-`, 'i');
  const body = raw.replace(prefixPattern, '');

  // If the ID has a trailing "-<entropy>" segment (e.g. "<timestamp>-<rand5>"),
  // use that trailing segment so we never slice into the separator hyphen.
  const segments = body.split('-').filter(Boolean);
  const tail = segments.length > 1 ? segments[segments.length - 1] : body;
  const code = tail.replace(/^-+/, '').slice(-maxLen).toUpperCase();
  return `${upperPrefix}-${code || 'NEW'}`;
}

/**
 * Legacy invoice reference formula previously used by EquipmentContext/GovernanceContext.
 * Kept solely so approval/rejection lookups still match existing DB invoices
 * created with the old double-hyphen format (e.g. "MAINT--HB6P3").
 */
export function legacyEquipmentLogRef(prefix, id) {
  const upperPrefix = String(prefix || 'LOG').toUpperCase();
  const lowerPrefix = `${upperPrefix.toLowerCase()}-`;
  const raw = String(id || '');
  return `${upperPrefix}-${raw.replace(lowerPrefix, '').slice(-6).toUpperCase()}`;
}

/**
 * Check whether an invoice `ref` matches either the clean or legacy ref for an equipment log.
 */
export function matchesEquipmentInvoiceRef(invoiceRef, prefix, id) {
  if (!invoiceRef || !id) return false;
  if (invoiceRef === formatEquipmentLogRef(prefix, id)) return true;
  return invoiceRef === legacyEquipmentLogRef(prefix, id);
}

/**
 * Format a stock-card movement reference without truncating colon-prefixed IDs
 * such as "opening:<uuid>:<batch>" or "opening-undo:<uuid>:<batch>" down to "opening:".
 */
export function formatStockCardRef(referenceType, referenceId, friendlyFn = (s) => String(s || '')) {
  const label = friendlyFn(referenceType);
  const raw = String(referenceId || '').trim();
  if (!raw) return label;

  const colonIdx = raw.indexOf(':');
  if (colonIdx > 0) {
    const prefix = raw.slice(0, colonIdx);
    const rest = raw.slice(colonIdx + 1);
    const parts = rest.split(':').filter(Boolean);
    const shortKey = (parts[0] || '').slice(0, 8);
    const suffix = parts.length > 1 ? `:${parts.slice(1).join(':')}` : '';
    return `${label} ${prefix}:${shortKey}${suffix}`;
  }

  return `${label} ${raw.slice(0, 8)}`;
}
