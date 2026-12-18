/**
 * Core Tax Engine & VAT Standardization Utility (Saudi Arabia ZATCA Compliance)
 * 
 * Provides deterministic 2-decimal Halala rounding and canonical 4-field financial breakdown:
 * - net_amount: Subtotal before VAT
 * - tax_rate: VAT percentage (default 15%)
 * - vat_amount: Value Added Tax amount
 * - gross_total: Total inclusive of VAT
 * - amount: Backward-compatible alias = gross_total
 */

export const DEFAULT_TAX_RATE = 15;

/**
 * Standard rounding to 2 decimal places (Saudi Halalas)
 * Handles floats, numerical strings, and falsy inputs deterministically.
 * 
 * @param {number|string} val
 * @returns {number}
 */
export function roundHalalas(val) {
  const num = Number(val);
  if (isNaN(num) || !isFinite(num)) return 0;
  // Scale-safe rounding to 2 decimal places (avoids Number.EPSILON underflow above ~16 where
  // 100.005 * 100 === 10000.499999999998 would otherwise round down to 100.00).
  const sign = num < 0 ? -1 : 1;
  const rounded = sign * Math.round((Math.abs(num) + 1e-12) * 100) / 100;
  return Object.is(rounded, -0) ? 0 : rounded;
}

/**
 * Computes canonical 4-field financial breakdown from either Net or Gross amount.
 * 
 * When isGrossInclusive is true or grossAmount is provided without netAmount:
 *   net = roundHalalas(gross / (1 + taxRate/100))
 *   vat = roundHalalas(gross - net)
 * When netAmount is provided:
 *   vat = roundHalalas((net * taxRate)/100)
 *   gross = roundHalalas(net + vat)
 * Always returns amount = gross_total for legal invoice face value consistency.
 * 
 * @param {Object} params
 * @param {number|string} [params.netAmount] - Net subtotal before tax
 * @param {number|string} [params.grossAmount] - Gross total inclusive of tax
 * @param {number|string} [params.taxRate=15] - VAT percentage
 * @param {boolean} [params.isGrossInclusive=false] - Whether amount represents gross
 * @returns {{ net_amount: number, tax_rate: number, vat_amount: number, gross_total: number, amount: number }}
 */
export function computeTaxBreakdown({
  netAmount,
  grossAmount,
  taxRate = DEFAULT_TAX_RATE,
  isGrossInclusive = false
} = {}) {
  const parsedRate = (taxRate === '' || taxRate === null || taxRate === undefined) ? DEFAULT_TAX_RATE : Number(taxRate);
  const rate = Number.isFinite(parsedRate) && parsedRate >= 0 ? parsedRate : DEFAULT_TAX_RATE;

  // Gross-inclusive mode: extract net & vat from gross total
  if (isGrossInclusive || (grossAmount != null && netAmount == null)) {
    const gross = roundHalalas(grossAmount != null ? grossAmount : netAmount);
    const net = roundHalalas(gross / (1 + (rate / 100)));
    const vat = roundHalalas(gross - net);
    return {
      net_amount: net,
      tax_rate: rate,
      vat_amount: vat,
      gross_total: gross,
      amount: gross
    };
  }

  // Net-exclusive mode: calculate vat & gross from net subtotal
  const net = roundHalalas(netAmount != null ? netAmount : grossAmount);
  const vat = roundHalalas((net * rate) / 100);
  const gross = roundHalalas(net + vat);
  return {
    net_amount: net,
    tax_rate: rate,
    vat_amount: vat,
    gross_total: gross,
    amount: gross
  };
}

/**
 * Normalizes multi-line items and calculates precise document-level aggregates
 * without 1-halala rounding drift.
 * 
 * @param {Array<Object>} [rawItems=[]] - Raw line items
 * @param {number|string} [fallbackGross=0] - Fallback gross total if items empty
 * @param {number|string} [defaultTaxRate=15] - Default VAT percentage
 * @returns {{ items: Array<Object>, net_amount: number, tax_rate: number, vat_amount: number, gross_total: number, amount: number }}
 */
export function normalizeLineItemsAndTotals(rawItems = [], fallbackGross = 0, defaultTaxRate = DEFAULT_TAX_RATE) {
  const parsedDefaultRate = (defaultTaxRate === '' || defaultTaxRate === null || defaultTaxRate === undefined) ? DEFAULT_TAX_RATE : Number(defaultTaxRate);
  const taxRateNum = Number.isFinite(parsedDefaultRate) && parsedDefaultRate >= 0 ? parsedDefaultRate : DEFAULT_TAX_RATE;

  // Fallback single item when no items provided
  if (!Array.isArray(rawItems) || rawItems.length === 0) {
    const breakdown = computeTaxBreakdown({
      grossAmount: fallbackGross,
      taxRate: taxRateNum,
      isGrossInclusive: true
    });

    const singleItem = {
      id: 'item-1',
      name: 'General Deliverables & Services',
      description: 'Standard operational deliverable',
      quantity: 1,
      qty: 1,
      unit: 'Units',
      unit_price: breakdown.net_amount,
      unitPrice: breakdown.net_amount,
      net_amount: breakdown.net_amount,
      tax_rate: breakdown.tax_rate,
      vat_amount: breakdown.vat_amount,
      gross_total: breakdown.gross_total,
      amount: breakdown.net_amount,
      total: breakdown.gross_total
    };

    return {
      items: [singleItem],
      net_amount: breakdown.net_amount,
      tax_rate: breakdown.tax_rate,
      vat_amount: breakdown.vat_amount,
      gross_total: breakdown.gross_total,
      amount: breakdown.gross_total
    };
  }

  let totalNet = 0;
  let totalVat = 0;
  let totalGross = 0;

  const normalizedItems = rawItems.map((it, idx) => {
    const quantity = Number(it.quantity != null ? it.quantity : (it.qty != null ? it.qty : 1)) || 1;
    
    // Determine unit price
    let unitPrice = 0;
    if (it.unit_price != null) {
      unitPrice = Number(it.unit_price) || 0;
    } else if (it.unitPrice != null) {
      unitPrice = Number(it.unitPrice) || 0;
    } else if (it.net_amount != null) {
      unitPrice = Number(it.net_amount) / quantity;
    } else if (it.amount != null) {
      unitPrice = Number(it.amount) / quantity;
    } else if (it.total != null) {
      // If total was given, infer net unit price
      const rate = Number(it.tax_rate != null ? it.tax_rate : taxRateNum);
      const gross = Number(it.total) || 0;
      const net = gross / (1 + (rate / 100));
      unitPrice = net / quantity;
    }

    const rate = Number(it.tax_rate != null ? it.tax_rate : (it.vat_rate != null ? it.vat_rate : taxRateNum));
    const itemNet = roundHalalas(quantity * unitPrice);
    // Preserve exact gross-inclusive breakdown when the caller already computed canonical
    // net + vat = gross (prevents 1-halala drift like GROSS 1,000.00 -> 869.57 + 130.44 = 1,000.01).
    const hasExactBreakdown = it.net_amount != null && it.vat_amount != null && it.gross_total != null
      && Math.abs(roundHalalas(it.net_amount) - itemNet) <= 0.001
      && Math.abs(roundHalalas(roundHalalas(it.net_amount) + roundHalalas(it.vat_amount)) - roundHalalas(it.gross_total)) <= 0.001
      && Math.abs(roundHalalas((itemNet * rate) / 100) - roundHalalas(it.vat_amount)) <= 0.01;
    const itemVat = hasExactBreakdown ? roundHalalas(it.vat_amount) : roundHalalas((itemNet * rate) / 100);
    const itemGross = hasExactBreakdown ? roundHalalas(it.gross_total) : roundHalalas(itemNet + itemVat);

    totalNet = roundHalalas(totalNet + itemNet);
    totalVat = roundHalalas(totalVat + itemVat);
    totalGross = roundHalalas(totalGross + itemGross);

    return {
      id: it.id || `item-${idx + 1}`,
      name: it.name || it.description || `Line Item #${idx + 1}`,
      description: it.description || it.details || it.notes || '',
      quantity,
      qty: quantity,
      unit: it.unit || 'Units',
      unit_price: roundHalalas(unitPrice),
      unitPrice: roundHalalas(unitPrice),
      net_amount: itemNet,
      tax_rate: rate,
      vat_amount: itemVat,
      gross_total: itemGross,
      amount: itemNet,
      total: itemGross
    };
  });

  return {
    items: normalizedItems,
    net_amount: totalNet,
    tax_rate: taxRateNum,
    vat_amount: totalVat,
    gross_total: totalGross,
    amount: totalGross
  };
}

export default {
  DEFAULT_TAX_RATE,
  roundHalalas,
  computeTaxBreakdown,
  normalizeLineItemsAndTotals
};
