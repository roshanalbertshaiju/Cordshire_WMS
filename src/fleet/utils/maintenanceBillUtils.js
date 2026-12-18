import { roundHalalas, DEFAULT_TAX_RATE } from './taxCalculator.js';
import { decodeZatcaTlv } from './zatcaHelper.js';
import { matchesEquipmentInvoiceRef } from './equipmentRefUtils.js';

export const MAINT_ENTRY_MODES = {
  QUICK: 'quick',
  DEALER_BILL: 'dealer_bill'
};

export const DEALER_PAYMENT_TYPES = [
  { value: 'CASH', label: 'Cash', labelAr: 'نقدي', settlesImmediately: true },
  { value: 'CARD', label: 'Card / Mada', labelAr: 'بطاقة / مدى', settlesImmediately: true },
  { value: 'BANK_TRANSFER', label: 'Bank Transfer', labelAr: 'تحويل بنكي', settlesImmediately: true },
  { value: 'CREDIT', label: 'Credit / On Account', labelAr: 'آجل', settlesImmediately: false }
];

export const PAYMENT_TYPE_MAP = Object.fromEntries(
  DEALER_PAYMENT_TYPES.map((p) => [p.value, p])
);

export const WORKSHOP_WORK_DONE_OPTIONS = [
  'Parts & Service',
  'Parts Only',
  'Service / Labor Only',
  'Parts Supply',
  'Mechanical Repair',
  'Electrical / AC',
  'Tires / Alignment',
  'Bodywork / Glass',
  'Inspection / Diagnostics'
];

let billLineCounter = 0;
function nextBillLineId() {
  billLineCounter += 1;
  return `bill-line-${Date.now().toString(36)}-${billLineCounter}`;
}

export function createEmptyBillItem(slNo = 1, defaultTaxRate = DEFAULT_TAX_RATE) {
  const parsedRate = Number(defaultTaxRate);
  const safeRate = Number.isFinite(parsedRate) && parsedRate >= 0 ? parsedRate : DEFAULT_TAX_RATE;
  return {
    id: nextBillLineId(),
    sl_no: slNo,
    item_code: '',
    description: '',
    qty: '1',
    unit_price: '',
    tax_rate: safeRate,
    tax_amount: 0,
    amount: 0,
    gross_amount: 0
  };
}

/**
 * Normalizes raw bill items into canonical numeric lines with auto-numbered Sl.No.
 */
export function normalizeBillItems(rawItems = [], defaultTaxRate = DEFAULT_TAX_RATE) {
  if (!Array.isArray(rawItems)) return [];
  const parsedDefault = (defaultTaxRate === '' || defaultTaxRate === null || defaultTaxRate === undefined)
    ? DEFAULT_TAX_RATE
    : Number(defaultTaxRate);
  const fallbackTaxRate = Number.isFinite(parsedDefault) && parsedDefault >= 0 ? parsedDefault : DEFAULT_TAX_RATE;

  const cleaned = [];
  for (const raw of rawItems) {
    if (!raw || typeof raw !== 'object') continue;
    const itemCode = String(raw.item_code ?? raw.itemCode ?? '').trim();
    const description = String(raw.description ?? raw.name ?? '').trim();
    const qtyNum = Number(raw.qty ?? raw.quantity);
    const unitPriceNum = Number(raw.unit_price ?? raw.unitPrice);

    const qty = Number.isFinite(qtyNum) && qtyNum >= 0 ? qtyNum : 0;
    const unitPrice = Number.isFinite(unitPriceNum) && unitPriceNum >= 0 ? unitPriceNum : 0;
    const hasContent = Boolean(itemCode || description || unitPrice > 0);
    if (!hasContent) continue;

    const rawTax = raw.tax_rate ?? raw.taxRate;
    const parsedTax = (rawTax === '' || rawTax === null || rawTax === undefined) ? fallbackTaxRate : Number(rawTax);
    const taxRate = Number.isFinite(parsedTax) && parsedTax >= 0 ? parsedTax : fallbackTaxRate;

    const amount = roundHalalas(qty * unitPrice);
    const taxAmount = roundHalalas((amount * taxRate) / 100);
    const grossAmount = roundHalalas(amount + taxAmount);

    cleaned.push({
      id: raw.id || nextBillLineId(),
      sl_no: cleaned.length + 1,
      item_code: itemCode,
      description,
      qty,
      unit_price: roundHalalas(unitPrice),
      amount,
      tax_rate: taxRate,
      tax_amount: taxAmount,
      gross_amount: grossAmount
    });
  }
  return cleaned;
}

/**
 * Computes dealer Tax Invoice summary totals from line items, discount, and per-line tax rates.
 * Line unit prices on dealer bills are VAT-exclusive (Net); each line carries its own tax_rate (%).
 */
export function computeDealerBillTotals(rawItems = [], { discountAmount = 0, taxRate = DEFAULT_TAX_RATE } = {}) {
  const parsedRate = (taxRate === '' || taxRate === null || taxRate === undefined) ? DEFAULT_TAX_RATE : Number(taxRate);
  const safeTaxRate = Number.isFinite(parsedRate) && parsedRate >= 0 ? parsedRate : DEFAULT_TAX_RATE;
  const items = normalizeBillItems(rawItems, safeTaxRate);

  let subtotal = 0;
  for (const item of items) {
    subtotal = roundHalalas(subtotal + item.amount);
  }

  const parsedDiscount = Number(discountAmount);
  const safeDiscount = Number.isFinite(parsedDiscount) && parsedDiscount > 0
    ? roundHalalas(Math.min(parsedDiscount, subtotal))
    : 0;

  const netAfterDiscount = roundHalalas(Math.max(0, subtotal - safeDiscount));

  let vatAmount = 0;
  if (items.length === 0) {
    vatAmount = roundHalalas((netAfterDiscount * safeTaxRate) / 100);
  } else {
    const netByRate = new Map();
    let remainingDiscount = safeDiscount;
    const lastDiscountableIdx = items.reduce((acc, it, idx) => (it.amount > 0 ? idx : acc), -1);
    items.forEach((item, idx) => {
      let lineDiscount = 0;
      if (safeDiscount > 0 && item.amount > 0) {
        if (idx === lastDiscountableIdx) {
          lineDiscount = roundHalalas(remainingDiscount);
        } else {
          lineDiscount = roundHalalas((item.amount / subtotal) * safeDiscount);
          remainingDiscount = roundHalalas(remainingDiscount - lineDiscount);
        }
      }
      const lineNet = roundHalalas(Math.max(0, item.amount - lineDiscount));
      netByRate.set(item.tax_rate, roundHalalas((netByRate.get(item.tax_rate) || 0) + lineNet));
    });
    for (const [rate, bucketNet] of netByRate.entries()) {
      vatAmount = roundHalalas(vatAmount + roundHalalas((bucketNet * rate) / 100));
    }
  }

  const uniqueRates = [...new Set(items.map((it) => it.tax_rate))];
  const resolvedTaxRate = uniqueRates.length === 1
    ? uniqueRates[0]
    : (uniqueRates.length > 1
      ? (netAfterDiscount > 0 ? roundHalalas((vatAmount / netAfterDiscount) * 100) : safeTaxRate)
      : safeTaxRate);

  const grossTotal = roundHalalas(netAfterDiscount + vatAmount);

  return {
    items,
    subtotal_amount: subtotal,
    discount_amount: safeDiscount,
    net_after_discount: netAfterDiscount,
    net_amount: netAfterDiscount,
    tax_rate: resolvedTaxRate,
    has_mixed_tax_rates: uniqueRates.length > 1,
    vat_amount: vatAmount,
    gross_total: grossTotal,
    amount: grossTotal
  };
}

/**
 * Maps dealer bill lines into ssc_invoices.items format.
 * When a bill-level discount exists, allocates discount proportionally (with halala remainder
 * absorbed on the last positive line) so invoice line net totals match net_after_discount.
 */
export function mapBillItemsToInvoiceItems(billItems = [], taxRate = DEFAULT_TAX_RATE, discountAmount = 0) {
  const normalized = normalizeBillItems(billItems, taxRate);
  if (normalized.length === 0) return [];

  const subtotal = normalized.reduce((sum, it) => roundHalalas(sum + it.amount), 0);
  const discount = Number(discountAmount) > 0 && subtotal > 0
    ? roundHalalas(Math.min(Number(discountAmount), subtotal))
    : 0;

  let remainingDiscount = discount;
  const lastDiscountableIdx = normalized.reduce((acc, it, idx) => (it.amount > 0 ? idx : acc), -1);

  return normalized.map((item, idx) => {
    let lineDiscount = 0;
    if (discount > 0 && item.amount > 0) {
      if (idx === lastDiscountableIdx) {
        lineDiscount = roundHalalas(remainingDiscount);
      } else {
        lineDiscount = roundHalalas((item.amount / subtotal) * discount);
        remainingDiscount = roundHalalas(remainingDiscount - lineDiscount);
      }
    }

    const lineNet = roundHalalas(Math.max(0, item.amount - lineDiscount));
    const lineTaxRate = item.tax_rate;
    const lineVat = roundHalalas((lineNet * lineTaxRate) / 100);
    const lineGross = roundHalalas(lineNet + lineVat);
    const effectiveUnitPrice = item.qty > 0 ? roundHalalas(lineNet / item.qty) : lineNet;

    return {
      id: item.id || `bill-item-${idx + 1}`,
      sl_no: item.sl_no,
      item_code: item.item_code,
      name: item.item_code ? `[${item.item_code}] ${item.description || 'Service Item'}` : (item.description || `Item #${idx + 1}`),
      description: item.description || (item.item_code ? `Item Code ${item.item_code}` : `Line Item #${idx + 1}`),
      quantity: item.qty,
      qty: item.qty,
      unit: 'Units',
      unit_price: lineDiscount > 0 ? effectiveUnitPrice : item.unit_price,
      original_unit_price: item.unit_price,
      unitPrice: effectiveUnitPrice,
      discount_amount: lineDiscount,
      net_amount: lineNet,
      tax_rate: lineTaxRate,
      vat_amount: lineVat,
      gross_total: lineGross,
      amount: lineNet,
      total: lineGross
    };
  });
}

/**
 * Returns up to 2 workshop entries ({ index: 1 | 2, name, workDone }) for a maintenance record.
 */
export function formatWorkshopsSummary(record) {
  if (!record || typeof record !== 'object') return [];
  const entries = [];
  const primaryName = String(
    record.dealer_name || record.service_provider || record.tech_name || ''
  ).trim();
  const primaryWork = String(record.workshop_work_done || '').trim();
  if (primaryName) {
    entries.push({ index: 1, name: primaryName, workDone: primaryWork });
  }

  const secondaryName = String(record.secondary_dealer_name || '').trim();
  const secondaryWork = String(record.secondary_workshop_work_done || '').trim();
  if (secondaryName) {
    entries.push({ index: 2, name: secondaryName, workDone: secondaryWork });
  }
  return entries;
}

/**
 * Formats a concise human-readable summary of dealer bill lines for legacy fallback or audit descriptions.
 */
export function formatDealerBillSummary(record) {
  if (!record) return '';
  const parts = [];
  if (record.invoice_no) parts.push(`Bill #${record.invoice_no}`);
  const workshops = formatWorkshopsSummary(record);
  const hasWorkMeta = Boolean(
    String(record.workshop_work_done || '').trim() ||
    String(record.secondary_dealer_name || '').trim()
  );
  if (hasWorkMeta && workshops.length > 0) {
    for (const w of workshops) {
      parts.push(`Workshop ${w.index}: ${w.name}${w.workDone ? ` (${w.workDone})` : ''}`);
    }
  } else if (record.dealer_name) {
    parts.push(record.dealer_name);
  }
  const items = normalizeBillItems(record.bill_items || []);
  if (items.length > 0) {
    const itemText = items
      .map((it) => `${it.item_code ? `[${it.item_code}] ` : ''}${it.description || 'Item'} x${it.qty} @ ${it.unit_price.toFixed(2)}`)
      .join(' | ');
    parts.push(itemText);
  }
  return parts.join(' — ');
}

/**
 * Parses a Base64 ZATCA TLV QR string pasted from a dealer invoice into header & total fields.
 * Tags: 1=Seller Name, 2=VAT Number, 3=Timestamp, 4=Invoice Total (incl. VAT), 5=VAT Total.
 */
export function parseDealerZatcaQr(qrString) {
  const decoded = decodeZatcaTlv(qrString);
  if (!decoded.success) {
    return { success: false, error: decoded.error || 'Could not decode ZATCA QR payload.' };
  }
  const tags = decoded.tags || {};
  const rawTimestamp = tags[3]?.value || '';
  const dateMatch = rawTimestamp.match(/(\d{4}-\d{2}-\d{2})/);

  const grossTotal = tags[4]?.value != null ? roundHalalas(parseFloat(tags[4].value)) : null;
  const vatTotal = tags[5]?.value != null ? roundHalalas(parseFloat(tags[5].value)) : null;

  return {
    success: true,
    dealer_name: (tags[1]?.value || '').trim(),
    dealer_vat: (tags[2]?.value || '').trim(),
    invoice_date: dateMatch ? dateMatch[1] : '',
    gross_total: Number.isFinite(grossTotal) ? grossTotal : null,
    vat_amount: Number.isFinite(vatTotal) ? vatTotal : null
  };
}

/**
 * Collects unique previously entered workshops/dealers from maintenance history
 * for autocomplete without mixing workshops into ssc_suppliers.
 */
export function extractSavedWorkshops(equipmentMaintenance = []) {
  const byKey = new Map();
  for (const m of equipmentMaintenance || []) {
    const name = String(m?.dealer_name || m?.service_provider || m?.tech_name || '').trim();
    if (!name || name === 'Workshop / Tech Service') continue;
    const nameLower = name.toLowerCase();
    const vat = String(m?.dealer_vat || '').trim();
    const key = vat ? `${nameLower}::${vat}` : nameLower;
    if (vat) {
      byKey.delete(nameLower);
    }
    const existing = byKey.get(key);
    const candidate = {
      dealer_name: name,
      dealer_vat: vat,
      dealer_cr: String(m?.dealer_cr || '').trim(),
      dealer_phone: String(m?.dealer_phone || '').trim(),
      dealer_address: String(m?.dealer_address || '').trim()
    };
    if (!existing) {
      const hasVatEntryForSameName = !vat && Array.from(byKey.values()).some(
        (w) => w.dealer_name.toLowerCase() === nameLower && Boolean(w.dealer_vat)
      );
      if (!hasVatEntryForSameName) {
        byKey.set(key, candidate);
      }
    } else {
      // Prefer whichever entry carries richer metadata (VAT / CR / phone / address)
      const existingScore = [existing.dealer_vat, existing.dealer_cr, existing.dealer_phone, existing.dealer_address].filter(Boolean).length;
      const candidateScore = [candidate.dealer_vat, candidate.dealer_cr, candidate.dealer_phone, candidate.dealer_address].filter(Boolean).length;
      if (candidateScore > existingScore) {
        byKey.set(key, candidate);
      }
    }

    const secondaryName = String(m?.secondary_dealer_name || '').trim();
    if (secondaryName && secondaryName !== 'Workshop / Tech Service') {
      const secLower = secondaryName.toLowerCase();
      const alreadyKnown = Array.from(byKey.values()).some(
        (w) => w.dealer_name.toLowerCase() === secLower
      );
      if (!alreadyKnown) {
        byKey.set(secLower, {
          dealer_name: secondaryName,
          dealer_vat: '',
          dealer_cr: '',
          dealer_phone: '',
          dealer_address: ''
        });
      }
    }
  }
  return Array.from(byKey.values()).sort((a, b) => a.dealer_name.localeCompare(b.dealer_name));
}

/**
 * Finds the linked ssc_invoices record for a maintenance log, if any.
 */
export function findLinkedMaintenanceInvoice(maintRecord, invoices = []) {
  if (!maintRecord) return null;
  const list = invoices || [];
  if (maintRecord.linked_invoice_id) {
    const byId = list.find((inv) => inv.id === maintRecord.linked_invoice_id);
    if (byId) return byId;
  }
  if (maintRecord.linked_invoice_ref) {
    const byRef = list.find((inv) => inv.ref === maintRecord.linked_invoice_ref);
    if (byRef) return byRef;
  }
  if (maintRecord.id) {
    return list.find((inv) => matchesEquipmentInvoiceRef(inv.ref, 'MAINT', maintRecord.id)) || null;
  }
  return null;
}

/**
 * Financial fields on a maintenance log become locked once the linked Finance invoice
 * has been ISSUED or PAID (matching post-issuance ZATCA/GL immutability).
 */
export function isMaintFinancialLocked(maintRecord, invoices = []) {
  if (!maintRecord) return false;
  const linkedInv = findLinkedMaintenanceInvoice(maintRecord, invoices);
  if (!linkedInv) return false;
  const status = String(linkedInv.status || '').toUpperCase();
  return status === 'ISSUED' || status === 'PAID';
}

export function getPaymentTypeLabel(paymentType) {
  return PAYMENT_TYPE_MAP[paymentType]?.label || paymentType || 'Cash';
}

export function doesPaymentTypeSettleImmediately(paymentType) {
  if (!paymentType) return true;
  return PAYMENT_TYPE_MAP[paymentType]?.settlesImmediately !== false;
}

/**
 * Builds a canonical createInvoice() payload from a maintenance record (supports both
 * quick lump-sum logs and itemized dealer Tax Invoices).
 */
export function buildMaintenanceInvoicePayload(
  maintRow,
  matchedEq = null,
  { invoiceRef, requiresApproval = false, forcePaid = false } = {}
) {
  const cost = roundHalalas(maintRow?.cost ?? maintRow?.gross_total ?? 0);
  const taxRate = maintRow?.tax_rate != null && maintRow.tax_rate !== '' ? Number(maintRow.tax_rate) : DEFAULT_TAX_RATE;
  const billItemsRaw = Array.isArray(maintRow?.bill_items) ? maintRow.bill_items : [];
  const hasBillItems = billItemsRaw.length > 0;
  const discountAmount = hasBillItems ? roundHalalas(maintRow?.discount_amount || 0) : 0;

  const netMaint = (maintRow?.net_after_discount != null || maintRow?.net_amount != null)
    ? roundHalalas(maintRow.net_after_discount ?? maintRow.net_amount)
    : roundHalalas(cost / (1 + taxRate / 100));
  const vatMaint = maintRow?.vat_amount != null
    ? roundHalalas(maintRow.vat_amount)
    : roundHalalas(cost - netMaint);

  const eqTag = maintRow?.equipment_tag || matchedEq?.tag || matchedEq?.asset_id || matchedEq?.name || `EQ-${maintRow?.equipment_id || 'UNKNOWN'}`;
  const eqName = maintRow?.equipment_name || matchedEq?.name || 'Equipment';
  const maintType = maintRow?.maintenance_type || maintRow?.service_type || 'General Maintenance';
  const dealerName = maintRow?.dealer_name || maintRow?.service_provider || maintRow?.tech_name || 'Workshop / Tech Service';
  const serviceDate = maintRow?.scheduled_date || maintRow?.date || new Date().toISOString().split('T')[0];
  const issueDate = maintRow?.invoice_date || serviceDate;
  const billNoTag = maintRow?.invoice_no ? ` (Bill #${maintRow.invoice_no})` : '';
  const description = (maintRow?.description || '').trim() || `${maintType} for asset ${eqTag}`;
  const maintProjectId = maintRow?.project_id || matchedEq?.current_project_id || null;

  const settlesImmediately = doesPaymentTypeSettleImmediately(maintRow?.payment_type);
  const resolvedStatus = forcePaid
    ? 'PAID'
    : (requiresApproval
      ? 'PENDING'
      : (maintRow?.status === 'Completed' ? (settlesImmediately ? 'PAID' : 'ISSUED') : 'PENDING'));

  const billLines = hasBillItems ? mapBillItemsToInvoiceItems(billItemsRaw, taxRate, discountAmount) : [];
  const items = billLines.length > 0
    ? billLines
    : [
        {
          id: 'maint-item-1',
          name: `${eqName} Maintenance (${maintType})${billNoTag}`,
          description: `Service for ${eqTag}: ${description}`,
          quantity: 1,
          qty: 1,
          unit: 'Units',
          unit_price: netMaint,
          unitPrice: netMaint,
          net_amount: netMaint,
          tax_rate: taxRate,
          vat_amount: vatMaint,
          gross_total: cost,
          amount: netMaint,
          total: cost
        }
      ];

  return {
    ref: invoiceRef,
    client_supplier: dealerName,
    supplier_name: dealerName,
    ...(maintRow?.dealer_vat ? { supplier_vat: maintRow.dealer_vat } : {}),
    ...(maintRow?.dealer_address ? { supplier_address: maintRow.dealer_address } : {}),
    type: 'PAYABLE',
    category: 'EQUIPMENT_MAINTENANCE',
    project_id: maintProjectId,
    skipApproval: true,
    ...(maintRow?.payment_account ? { payment_account: maintRow.payment_account } : {}),
    net_amount: netMaint,
    discount_amount: discountAmount,
    tax_rate: taxRate,
    vat_amount: vatMaint,
    gross_total: cost,
    amount: cost,
    preserveTotals: hasBillItems,
    issue_date: issueDate,
    due_date: serviceDate,
    status: resolvedStatus,
    description: `${maintType} - ${eqTag}${billNoTag}`,
    items
  };
}
