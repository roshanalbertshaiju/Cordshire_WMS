/**
 * Safely parse JSON strings from localStorage/sessionStorage without throwing.
 *
 * @template T
 * @param {string|null|undefined} rawValue
 * @param {T} fallback Default value to return if rawValue is null/undefined or malformed
 * @returns {T}
 */
export function safeJsonParse(rawValue, fallback = null) {
  if (!rawValue || typeof rawValue !== 'string') {
    return fallback;
  }
  try {
    const parsed = JSON.parse(rawValue);
    return parsed !== null && parsed !== undefined ? parsed : fallback;
  } catch (error) {
    console.warn('[safeJsonParse] Corrupted JSON in storage, returning safe fallback:', error);
    return fallback;
  }
}
