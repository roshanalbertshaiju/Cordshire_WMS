import { useMemo } from 'react';
import { X, Printer, FileText, ShieldCheck } from 'lucide-react';
import { roundHalalas } from '../utils/taxCalculator.js';
import { amountInWordsSar, fmtMoney, fmtQty, fmtDocDate } from '../utils/poPrintFormat.js';
import { generateQrSvg } from '../utils/zatcaHelper.js';
import { COMPANY_PROFILE } from '../../config/companyProfile';
import {
  normalizeBillItems,
  PAYMENT_TYPE_MAP
} from '../utils/maintenanceBillUtils.js';

export default function DealerMaintenanceBillModal({
  maintenance,
  equipment = null,
  linkedInvoice = null,
  companyProfile = {},
  onClose
}) {
  const billItems = useMemo(
    () => normalizeBillItems(maintenance?.bill_items || [], maintenance?.tax_rate),
    [maintenance?.bill_items, maintenance?.tax_rate]
  );

  const qrSvg = useMemo(() => {
    if (!maintenance?.zatca_qr_raw) return '';
    return generateQrSvg(maintenance.zatca_qr_raw, 128);
  }, [maintenance?.zatca_qr_raw]);

  if (!maintenance) return null;

  const dealerName = maintenance.dealer_name || maintenance.service_provider || maintenance.tech_name || 'Vehicle Maintenance Workshop';
  const dealerVat = maintenance.dealer_vat || '—';
  const dealerCr = maintenance.dealer_cr || '—';
  const dealerPhone = maintenance.dealer_phone || '—';
  const dealerAddress = maintenance.dealer_address || '—';

  const customerName = companyProfile.company_name || companyProfile.companyName || COMPANY_PROFILE.nameEn;
  const customerVat = companyProfile.vatNumber || companyProfile.vat_number || COMPANY_PROFILE.vatNumber;
  const customerAddress = companyProfile.national_address || companyProfile.nationalAddress || COMPANY_PROFILE.addressEn;

  const taxRate = maintenance.tax_rate != null ? Number(maintenance.tax_rate) : 15;
  const subtotal = maintenance.subtotal_amount != null
    ? roundHalalas(maintenance.subtotal_amount)
    : (billItems.length > 0
      ? roundHalalas(billItems.reduce((s, it) => s + Number(it.amount || 0), 0))
      : roundHalalas(maintenance.net_amount ?? (Number(maintenance.cost || 0) / (1 + taxRate / 100))));
  const discount = roundHalalas(maintenance.discount_amount || 0);
  const totalAfterDiscount = maintenance.net_after_discount != null
    ? roundHalalas(maintenance.net_after_discount)
    : roundHalalas(Math.max(0, subtotal - discount));
  const vatAmount = maintenance.vat_amount != null
    ? roundHalalas(maintenance.vat_amount)
    : roundHalalas((totalAfterDiscount * taxRate) / 100);
  const grossTotal = maintenance.gross_total != null
    ? roundHalalas(maintenance.gross_total)
    : roundHalalas(maintenance.cost ?? (totalAfterDiscount + vatAmount));

  const payMeta = maintenance.payment_type
    ? (PAYMENT_TYPE_MAP[maintenance.payment_type] || { label: maintenance.payment_type, labelAr: '' })
    : null;
  const paymentDisplay = payMeta ? `${payMeta.label}${payMeta.labelAr ? ` / ${payMeta.labelAr}` : ''}` : '—';
  const invoiceDateRaw = maintenance.invoice_date || maintenance.date || '';
  const invoiceDateDisplay = fmtDocDate(invoiceDateRaw) || invoiceDateRaw || '—';
  const invoiceNoDisplay = maintenance.invoice_no || maintenance.linked_invoice_ref || maintenance.id?.slice(-6).toUpperCase() || '—';

  const assetLabel = equipment
    ? `${equipment.name} (${equipment.asset_id || ''})${equipment.plate_number ? ` — Plate: ${equipment.plate_number}` : ''}`
    : (maintenance.equipment_name || maintenance.equipment_tag || 'Vehicle / Asset');
  const meterUnit = equipment?.tracking_type === 'KM' ? 'KM' : 'Hrs';

  const displayRows = billItems.length > 0
    ? billItems
    : [
        {
          id: 'summary-1',
          sl_no: 1,
          item_code: '—',
          description: maintenance.service_type || maintenance.maintenance_type || 'Maintenance Service',
          qty: 1,
          unit_price: totalAfterDiscount,
          tax_rate: taxRate,
          amount: totalAfterDiscount,
          gross_amount: grossTotal
        }
      ];

  return (
    <div style={styles.overlay} onClick={onClose}>
      <style>{`
        @media print {
          body * { visibility: hidden; }
          .dealer-bill-printable-area, .dealer-bill-printable-area * { visibility: visible; }
          .dealer-bill-printable-area {
            position: absolute !important;
            left: 0 !important;
            top: 0 !important;
            width: 100% !important;
            max-width: none !important;
            background: #ffffff !important;
            color: #0f172a !important;
            padding: 20px !important;
            box-shadow: none !important;
            border: none !important;
          }
          .dealer-bill-printable-area .no-print { display: none !important; }
        }
      `}</style>

      <div
        className="dealer-bill-printable-area"
        style={styles.modalCard}
        onClick={(e) => e.stopPropagation()}
      >
        {/* Top Action Bar */}
        <div className="no-print" style={styles.actionBar}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
            <div style={styles.iconBadge}>
              <FileText size={18} color="#ea580c" />
            </div>
            <div>
              <div style={{ fontSize: '14px', fontWeight: 700, color: '#0f172a' }}>
                Dealer Maintenance Tax Invoice #{invoiceNoDisplay}
              </div>
              <div style={{ fontSize: '11.5px', color: '#64748b', display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                <span>{assetLabel}</span>
                {linkedInvoice && (
                  <span style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '4px',
                    padding: '1px 7px',
                    borderRadius: '999px',
                    background: '#ecfdf5',
                    color: '#047857',
                    border: '1px solid #a7f3d0',
                    fontWeight: 600,
                    fontSize: '10.5px'
                  }}>
                    <ShieldCheck size={11} />
                    Finance {linkedInvoice.ref} ({linkedInvoice.status})
                  </span>
                )}
              </div>
            </div>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
            <button type="button" onClick={() => window.print()} style={styles.printBtn}>
              <Printer size={15} /> Print / Save PDF
            </button>
            <button type="button" onClick={onClose} style={styles.closeBtn} title="Close">
              <X size={18} />
            </button>
          </div>
        </div>

        {/* Printable Tax Invoice Sheet */}
        <div style={styles.sheet}>
          {/* Dealer Header */}
          <div style={styles.dealerHeader}>
            <div>
              <div style={{ fontSize: '18px', fontWeight: 800, color: '#0f172a' }}>{dealerName}</div>
              {maintenance.workshop_work_done && (
                <div style={{ fontSize: '11.5px', fontWeight: 600, color: '#ea580c', marginTop: '2px' }}>
                  Scope: {maintenance.workshop_work_done}
                </div>
              )}
              <div style={{ fontSize: '12px', color: '#334155', marginTop: '4px', display: 'flex', flexWrap: 'wrap', gap: '12px' }}>
                <span><strong>VAT REG:</strong> {dealerVat}</span>
                <span><strong>CR:</strong> {dealerCr}</span>
                <span><strong>MOB:</strong> {dealerPhone}</span>
              </div>
              {dealerAddress !== '—' && (
                <div style={{ fontSize: '11.5px', color: '#475569', marginTop: '2px' }}>{dealerAddress}</div>
              )}
            </div>
            <div style={{ textAlign: 'right' }}>
              <div style={{ fontSize: '16px', fontWeight: 800, color: '#0f172a' }}>فاتورة ضريبية</div>
              <div style={{ fontSize: '13px', fontWeight: 700, color: '#334155' }}>Tax Invoice</div>
            </div>
          </div>

          {/* Customer + Invoice Meta Split */}
          <div style={styles.splitBoxes}>
            <div style={styles.infoBox}>
              <div style={styles.boxHeading}>CUSTOMER NAME &amp; ADDRESS / اسم العميل والعنوان</div>
              <div style={{ fontSize: '13px', fontWeight: 700, color: '#0f172a', marginTop: '4px' }}>{customerName}</div>
              {customerAddress && (
                <div style={{ fontSize: '11px', color: '#475569', marginTop: '2px' }}>{customerAddress}</div>
              )}
              <div style={{ fontSize: '11.5px', color: '#0f172a', marginTop: '8px' }}>
                <span style={{ color: '#475569' }}>CUSTOMER TAX ID / الرقم الضريبي للعميل: </span>
                <strong>{customerVat}</strong>
              </div>
            </div>

            <div style={styles.metaBox}>
              <table style={{ width: '100%', borderCollapse: 'collapse', textAlign: 'center', fontSize: '12px' }}>
                <thead>
                  <tr style={{ borderBottom: '1px solid #cbd5e1', background: '#f8fafc' }}>
                    <th style={styles.metaTh}>شروط الدفع<br />PAYMENT TYPE</th>
                    <th style={styles.metaTh}>تاريخ الفاتورة<br />INVOICE DATE</th>
                    <th style={styles.metaTh}>رقم الفاتورة<br />INVOICE NO</th>
                  </tr>
                </thead>
                <tbody>
                  <tr>
                    <td style={styles.metaTd}>{paymentDisplay}</td>
                    <td style={styles.metaTd}>{invoiceDateDisplay}</td>
                    <td style={{ ...styles.metaTd, fontWeight: 800, fontSize: '14px' }}>{invoiceNoDisplay}</td>
                  </tr>
                </tbody>
              </table>
            </div>
          </div>

          {/* Vehicle / Service Strip */}
          <div style={styles.assetStrip}>
            <span><strong>Vehicle / Asset:</strong> {assetLabel}</span>
            <span><strong>Service Type:</strong> {maintenance.service_type || maintenance.maintenance_type || '—'}</span>
            {maintenance.meter_reading != null && maintenance.meter_reading !== '' && (
              <span><strong>Meter:</strong> {maintenance.meter_reading} {meterUnit}</span>
            )}
            {maintenance.secondary_dealer_name && (
              <span>
                <strong>2nd Workshop / Vendor:</strong> {maintenance.secondary_dealer_name}
                {maintenance.secondary_workshop_work_done ? ` (${maintenance.secondary_workshop_work_done})` : ''}
              </span>
            )}
          </div>

          {/* Line Items Table */}
          <table style={styles.itemsTable}>
            <thead>
              <tr style={{ background: '#f1f5f9', borderTop: '1px solid #94a3b8', borderBottom: '1px solid #94a3b8' }}>
                <th style={{ ...styles.itemTh, width: '56px', textAlign: 'center' }}>رقم<br />Sl.No</th>
                <th style={{ ...styles.itemTh, width: '110px' }}>رمز الصنف<br />ITEM CODE</th>
                <th style={styles.itemTh}>وصف<br />DESCRIPTION</th>
                <th style={{ ...styles.itemTh, width: '80px', textAlign: 'right' }}>كمية<br />QTY</th>
                <th style={{ ...styles.itemTh, width: '100px', textAlign: 'right' }}>سعر الوحدة<br />U/PRICE</th>
                <th style={{ ...styles.itemTh, width: '74px', textAlign: 'right' }}>الضريبة %<br />TAX %</th>
                <th style={{ ...styles.itemTh, width: '110px', textAlign: 'right' }}>مجموع<br />AMOUNT</th>
              </tr>
            </thead>
            <tbody>
              {displayRows.map((row, idx) => (
                <tr key={row.id || idx} style={{ borderBottom: '1px solid #e2e8f0' }}>
                  <td style={{ ...styles.itemTd, textAlign: 'center' }}>{row.sl_no || idx + 1}</td>
                  <td style={{ ...styles.itemTd, fontFamily: 'monospace' }}>{row.item_code || '—'}</td>
                  <td style={styles.itemTd}>{row.description || '—'}</td>
                  <td style={{ ...styles.itemTd, textAlign: 'right' }}>{fmtQty(row.qty)}</td>
                  <td style={{ ...styles.itemTd, textAlign: 'right' }}>{fmtMoney(row.unit_price)}</td>
                  <td style={{ ...styles.itemTd, textAlign: 'right' }}>{row.tax_rate ?? taxRate}%</td>
                  <td style={{ ...styles.itemTd, textAlign: 'right', fontWeight: 600 }}>{fmtMoney(row.gross_amount ?? row.amount)}</td>
                </tr>
              ))}
            </tbody>
          </table>

          {/* Totals + Amount in Words + QR */}
          <div style={styles.footerGrid}>
            <div style={styles.wordsAndQr}>
              {qrSvg && (
                <div
                  style={{ flexShrink: 0, border: '1px solid #e2e8f0', padding: '4px', borderRadius: '4px', background: '#fff' }}
                  dangerouslySetInnerHTML={{ __html: qrSvg }}
                />
              )}
              <div style={{ flex: 1 }}>
                <div style={{ fontSize: '11px', fontWeight: 700, color: '#475569' }}>
                  Amount In Words / المبلغ في كلمات :
                </div>
                <div style={{ fontSize: '12px', fontWeight: 600, color: '#0f172a', marginTop: '6px', lineHeight: 1.5 }}>
                  {amountInWordsSar(grossTotal)}
                </div>
                {maintenance.description && (
                  <div style={{ fontSize: '11px', color: '#475569', marginTop: '8px' }}>
                    <strong>Notes:</strong> {maintenance.description}
                  </div>
                )}
              </div>
            </div>

            <table style={styles.totalsTable}>
              <tbody>
                <tr>
                  <td style={styles.totalLabelTd}>Total Amount / الإجمالي دون ضريبة</td>
                  <td style={styles.totalValTd}>{fmtMoney(subtotal)}</td>
                </tr>
                <tr>
                  <td style={styles.totalLabelTd}>Discount / خصم</td>
                  <td style={styles.totalValTd}>{fmtMoney(discount)}</td>
                </tr>
                <tr>
                  <td style={styles.totalLabelTd}>Total After Discount / المجموع بعد الخصم</td>
                  <td style={styles.totalValTd}>{fmtMoney(totalAfterDiscount)}</td>
                </tr>
                <tr>
                  <td style={styles.totalLabelTd}>Total Tax / إجمالي الضريبة</td>
                  <td style={styles.totalValTd}>{fmtMoney(vatAmount)}</td>
                </tr>
                <tr style={{ background: '#f8fafc' }}>
                  <td style={{ ...styles.totalLabelTd, fontWeight: 800, fontSize: '12.5px' }}>
                    Net Amount / المبلغ الإجمالي
                  </td>
                  <td style={{ ...styles.totalValTd, fontWeight: 800, fontSize: '14px', color: '#0f172a' }}>
                    SAR {fmtMoney(grossTotal)}
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </div>
  );
}

const styles = {
  overlay: {
    position: 'fixed',
    inset: 0,
    background: 'rgba(15, 23, 42, 0.72)',
    backdropFilter: 'blur(4px)',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    padding: '20px',
    zIndex: 1200
  },
  modalCard: {
    width: '100%',
    maxWidth: '860px',
    maxHeight: '92vh',
    overflowY: 'auto',
    background: '#ffffff',
    color: '#0f172a',
    borderRadius: '14px',
    boxShadow: '0 25px 50px -12px rgba(0, 0, 0, 0.45)',
    border: '1px solid #e2e8f0'
  },
  actionBar: {
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: '12px',
    padding: '14px 20px',
    borderBottom: '1px solid #e2e8f0',
    background: '#f8fafc',
    position: 'sticky',
    top: 0,
    zIndex: 2
  },
  iconBadge: {
    width: '34px',
    height: '34px',
    borderRadius: '8px',
    background: 'rgba(234, 88, 12, 0.12)',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0
  },
  printBtn: {
    display: 'inline-flex',
    alignItems: 'center',
    gap: '6px',
    padding: '7px 14px',
    borderRadius: '8px',
    border: 'none',
    background: '#ea580c',
    color: '#ffffff',
    fontSize: '12.5px',
    fontWeight: 600,
    cursor: 'pointer'
  },
  closeBtn: {
    width: '32px',
    height: '32px',
    borderRadius: '8px',
    border: '1px solid #cbd5e1',
    background: '#ffffff',
    color: '#334155',
    display: 'inline-flex',
    alignItems: 'center',
    justifyContent: 'center',
    cursor: 'pointer'
  },
  sheet: {
    padding: '24px'
  },
  dealerHeader: {
    display: 'flex',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    gap: '16px',
    paddingBottom: '14px',
    borderBottom: '2px solid #0f172a'
  },
  splitBoxes: {
    display: 'grid',
    gridTemplateColumns: '1.15fr 1fr',
    gap: '12px',
    marginTop: '14px'
  },
  infoBox: {
    border: '1px solid #94a3b8',
    borderRadius: '4px',
    padding: '10px 12px'
  },
  boxHeading: {
    fontSize: '10.5px',
    fontWeight: 700,
    color: '#334155',
    borderBottom: '1px solid #cbd5e1',
    paddingBottom: '4px'
  },
  metaBox: {
    border: '1px solid #94a3b8',
    borderRadius: '4px',
    overflow: 'hidden',
    display: 'flex',
    alignItems: 'stretch'
  },
  metaTh: {
    padding: '6px 8px',
    fontSize: '10.5px',
    fontWeight: 700,
    color: '#334155',
    borderRight: '1px solid #cbd5e1'
  },
  metaTd: {
    padding: '10px 8px',
    fontSize: '12px',
    color: '#0f172a',
    borderRight: '1px solid #e2e8f0'
  },
  assetStrip: {
    marginTop: '10px',
    padding: '7px 12px',
    background: '#f8fafc',
    border: '1px solid #e2e8f0',
    borderRadius: '4px',
    fontSize: '11.5px',
    color: '#334155',
    display: 'flex',
    flexWrap: 'wrap',
    gap: '16px'
  },
  itemsTable: {
    width: '100%',
    borderCollapse: 'collapse',
    marginTop: '12px',
    border: '1px solid #94a3b8'
  },
  itemTh: {
    padding: '7px 8px',
    fontSize: '11px',
    fontWeight: 700,
    color: '#1e293b',
    textAlign: 'left',
    borderRight: '1px solid #cbd5e1'
  },
  itemTd: {
    padding: '8px',
    fontSize: '12px',
    color: '#0f172a',
    borderRight: '1px solid #e2e8f0'
  },
  footerGrid: {
    display: 'grid',
    gridTemplateColumns: '1.2fr 1fr',
    border: '1px solid #94a3b8',
    borderTop: 'none'
  },
  wordsAndQr: {
    padding: '12px',
    borderRight: '1px solid #94a3b8',
    display: 'flex',
    gap: '12px',
    alignItems: 'flex-start'
  },
  totalsTable: {
    width: '100%',
    borderCollapse: 'collapse'
  },
  totalLabelTd: {
    padding: '6px 10px',
    fontSize: '11.5px',
    fontWeight: 600,
    color: '#334155',
    borderBottom: '1px solid #e2e8f0',
    borderRight: '1px solid #e2e8f0'
  },
  totalValTd: {
    padding: '6px 10px',
    fontSize: '12px',
    fontWeight: 700,
    color: '#0f172a',
    textAlign: 'right',
    borderBottom: '1px solid #e2e8f0',
    fontVariantNumeric: 'tabular-nums'
  }
};
