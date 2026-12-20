import React from 'react';
import { X, Printer, ShieldCheck, Truck, MapPin, User, FileText, CheckCircle2, AlertTriangle, AlertCircle, Calendar, Clock } from 'lucide-react';
import { COMPANY_PROFILE } from '../../config/companyProfile';
import { QrCodeSvg } from '../../components/documents/QrCodeSvg';

export default function EquipmentGatePassModal({ transfer, equipment, onClose, companyProfile = {} }) {
  if (!transfer) return null;

  const handlePrint = () => {
    window.print();
  };

  const matchedEq = equipment || {};
  const companyName = companyProfile.company_name || companyProfile.companyName || COMPANY_PROFILE.nameEn;
  const companyLogo = companyProfile.logoUrl || companyProfile.logo_url || COMPANY_PROFILE.logoUrl;
  const companyCr = companyProfile.crNumber || companyProfile.cr_number || COMPANY_PROFILE.crNumber;
  const companyVat = companyProfile.vatNumber || companyProfile.vat_number || COMPANY_PROFILE.vatNumber;
  const passDate = transfer.timestamp ? transfer.timestamp.split('T')[0] : new Date().toISOString().split('T')[0];
  const passTime = transfer.timestamp && transfer.timestamp.includes('T')
    ? transfer.timestamp.split('T')[1].substring(0, 5)
    : '08:00';

  const today = passDate || new Date().toISOString().split('T')[0];
  const getDocStatus = (expiryDate, label) => {
    if (!expiryDate) {
      return {
        label,
        statusText: 'NOT RECORDED',
        valid: false,
        warning: true,
        bg: '#fff7ed',
        border: '#fed7aa',
        color: '#c2410c'
      };
    }
    if (expiryDate < today) {
      return {
        label,
        statusText: `EXPIRED (${expiryDate})`,
        valid: false,
        warning: false,
        expired: true,
        bg: '#fef2f2',
        border: '#fecaca',
        color: '#b91c1c'
      };
    }
    const diffDays = Math.ceil((new Date(expiryDate) - new Date(today)) / (1000 * 60 * 60 * 24));
    if (diffDays <= 30) {
      return {
        label,
        statusText: `EXPIRING SOON (${expiryDate})`,
        valid: true,
        warning: true,
        bg: '#fefce8',
        border: '#fef08a',
        color: '#a16207'
      };
    }
    return {
      label,
      statusText: `VALID (Exp: ${expiryDate})`,
      valid: true,
      warning: false,
      bg: '#f0fdf4',
      border: '#bbf7d0',
      color: '#166534'
    };
  };

  const istimaraStat = getDocStatus(matchedEq.istimara_expiry, 'Istimara / Registration');
  const fahasStat = getDocStatus(matchedEq.fahas_expiry, 'MVPI Periodic Fahas');
  const insuranceStat = getDocStatus(matchedEq.insurance_expiry, 'Commercial Insurance');
  const loadTestStat = getDocStatus(matchedEq.load_test_expiry, '3rd-Party Safety Load Test');
  const hasExpiredDocs = [istimaraStat, fahasStat, insuranceStat, loadTestStat].some(s => s.expired);

  return (
    <div style={styles.modalOverlay}>
      <div style={styles.modalCard} onClick={(e) => e.stopPropagation()} className="glass-panel gatepass-printable-card">
        {/* Modal Controls (Hidden in Print) */}
        <div style={styles.controlHeader} className="no-print">
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
            <ShieldCheck size={20} color="var(--accent-orange)" />
            <h3 style={{ margin: 0, fontSize: '15px', fontWeight: '700', color: 'var(--text-primary)' }}>
              Equipment Site Movement & Security Gate Pass
            </h3>
          </div>
          <div style={{ display: 'flex', gap: '8px' }}>
            <button onClick={handlePrint} className="glass-button" style={{ display: 'flex', alignItems: 'center', gap: '6px', padding: '6px 14px', fontSize: '12px' }}>
              <Printer size={14} /> Print Pass
            </button>
            <button onClick={onClose} style={styles.closeBtn}><X size={18} /></button>
          </div>
        </div>

        {/* Printable Document Body */}
        <div style={styles.documentSheet} className="gatepass-sheet">
          {/* Header */}
          <div style={styles.docHeader}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '14px' }}>
              {companyLogo && (
                <img src={companyLogo} alt={companyName} style={{ height: '48px', objectFit: 'contain' }} />
              )}
              <div>
                <h2 style={{ margin: 0, fontSize: '16px', fontWeight: '800', color: '#0f172a' }}>{companyName}</h2>
                <p style={{ margin: '2px 0 0 0', fontSize: '11px', color: '#64748b' }}>
                  CR: {companyCr} • VAT: {companyVat} • Heavy Fleet Logistics Division
                </p>
              </div>
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
              <div style={{ textAlign: 'right' }}>
                <div style={styles.badgePass}>SECURITY GATE CLEARANCE</div>
                <p style={{ margin: '4px 0 0 0', fontSize: '12px', fontWeight: '700', color: '#0f172a', fontFamily: 'monospace' }}>
                  REF: {transfer.gate_pass_ref || `GP-${transfer.id || '2026'}`}
                </p>
              </div>
              <QrCodeSvg value={`EQ-GATEPASS|${transfer.gate_pass_ref || transfer.id || '2026'}|${matchedEq.asset_id || matchedEq.plate_number || 'FLEET'}`} size={54} />
            </div>
          </div>

          <div style={styles.docTitleBanner}>
            <h1 style={{ margin: 0, fontSize: '16px', fontWeight: '800', letterSpacing: '0.05em', color: '#0f172a', textAlign: 'center' }}>
              EQUIPMENT MOVEMENT & MOBILIZATION GATE PASS
            </h1>
            <p style={{ margin: '2px 0 0 0', fontSize: '12px', textAlign: 'center', color: '#475569', fontWeight: '600' }}>
              تصريح خروج ونقل معدات ثقيلة بين مواقع المشاريع
            </p>
          </div>

          {/* Logistics Routing Details */}
          <div style={styles.routingGrid}>
            <div style={styles.routeBox}>
              <span style={styles.routeLabel}>FROM (ORIGIN / CURRENT SITE)</span>
              <strong style={styles.routeValue}>{transfer.from_location || 'Warehouse Storage'}</strong>
              <span style={styles.routeMeta}>Departure: {passDate} at {passTime}</span>
            </div>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#f97316', fontWeight: '800', fontSize: '20px' }}>
              ➔
            </div>
            <div style={styles.routeBox}>
              <span style={styles.routeLabel}>TO (DESTINATION PROJECT)</span>
              <strong style={{ ...styles.routeValue, color: '#0369a1' }}>{transfer.to_location || 'Project Site'}</strong>
              <span style={styles.routeMeta}>Authorized Movement</span>
            </div>
          </div>

          {/* Asset & Transport Specs Grid */}
          <div style={styles.sectionHeading}>1. MACHINERY ASSET IDENTIFICATION</div>
          <table style={styles.infoTable}>
            <tbody>
              <tr>
                <td style={styles.infoKey}>Asset Name</td>
                <td style={styles.infoVal}><strong>{transfer.equipment_name || matchedEq.name || 'Heavy Equipment'}</strong></td>
                <td style={styles.infoKey}>Asset Tag / ID</td>
                <td style={styles.infoVal}><strong>{transfer.asset_id || matchedEq.asset_id || 'EQ-001'}</strong></td>
              </tr>
              <tr>
                <td style={styles.infoKey}>Category / Type</td>
                <td style={styles.infoVal}>{matchedEq.type || 'Heavy Machinery'}</td>
                <td style={styles.infoKey}>Ownership</td>
                <td style={styles.infoVal}>{matchedEq.ownership || 'OWNED'}</td>
              </tr>
              <tr>
                <td style={styles.infoKey}>Plate Number</td>
                <td style={styles.infoVal}><strong>{matchedEq.plate_number || 'N/A'}</strong></td>
                <td style={styles.infoKey}>Sequence No (Moroor)</td>
                <td style={{ ...styles.infoVal, fontFamily: 'monospace' }}>{matchedEq.sequence_number || 'N/A'}</td>
              </tr>
              <tr>
                <td style={styles.infoKey}>Chassis / VIN</td>
                <td style={{ ...styles.infoVal, fontFamily: 'monospace' }}>{matchedEq.chassis_number || 'N/A'}</td>
                <td style={styles.infoKey}>Model Year</td>
                <td style={styles.infoVal}>{matchedEq.model_year || 'N/A'}</td>
              </tr>
              <tr>
                <td style={styles.infoKey}>Legal Titleholder</td>
                <td style={styles.infoVal}>
                  {matchedEq.legal_owner_name
                    ? `${matchedEq.legal_owner_name} ${matchedEq.legal_owner_id_700 ? `(700: ${matchedEq.legal_owner_id_700})` : ''}`
                    : (matchedEq.ownership === 'OWNED' ? companyName : 'N/A')}
                </td>
                <td style={styles.infoKey}>Current Meter Reading</td>
                <td style={styles.infoVal}>
                  {matchedEq.current_hours
                    ? `${matchedEq.current_hours} ${matchedEq.tracking_type === 'KM' ? 'KM' : 'Operating Hours'}`
                    : 'Operational'}
                </td>
              </tr>
            </tbody>
          </table>

          {/* Transport & Driver Details */}
          <div style={styles.sectionHeading}>2. TRANSPORTATION & DRIVER LOGISTICS</div>
          <table style={styles.infoTable}>
            <tbody>
              <tr>
                <td style={styles.infoKey}>Transport Operator / Driver</td>
                <td style={styles.infoVal}><strong>{transfer.driver_name || transfer.operator_name || 'Authorized Lowbed Transporter'}</strong></td>
                <td style={styles.infoKey}>Driver Iqama / National ID</td>
                <td style={styles.infoVal}>{transfer.driver_id || 'Verified on Gate Entry'}</td>
              </tr>
              <tr>
                <td style={styles.infoKey}>Lowbed / Transport Vehicle Plate</td>
                <td style={styles.infoVal}>{transfer.transport_vehicle || 'Lowbed Trailer SSC-902'}</td>
                <td style={styles.infoKey}>Transfer Authorization Reason</td>
                <td style={styles.infoVal}>{transfer.notes || 'Scheduled Project Mobilization / Site Redeployment'}</td>
              </tr>
            </tbody>
          </table>

          {/* Statutory Compliance Clearances */}
          <div style={styles.sectionHeading}>3. STATUTORY SAFETY & COMPLIANCE VERIFICATION</div>
          {hasExpiredDocs && (
            <div style={{ padding: '8px 12px', background: '#fef2f2', border: '1px solid #fecaca', borderRadius: '6px', marginBottom: '10px', display: 'flex', alignItems: 'center', gap: '8px', color: '#991b1b', fontSize: '11px', fontWeight: '700' }}>
              <AlertTriangle size={15} color="#dc2626" />
              <span>STATUTORY NOTICE: One or more vehicle registration documents are expired. Checkpoint road transit restricted under Saudi Moroor regulations.</span>
            </div>
          )}
          <div style={styles.complianceRow}>
            {[istimaraStat, fahasStat, insuranceStat, loadTestStat].map((stat, idx) => (
              <div key={idx} style={{ ...styles.compPill, background: stat.bg, borderColor: stat.border, color: stat.color }}>
                {stat.expired ? (
                  <AlertTriangle size={13} color="#dc2626" />
                ) : stat.warning ? (
                  <AlertCircle size={13} color="#d97706" />
                ) : (
                  <CheckCircle2 size={13} color="#16a34a" />
                )}
                <span>{stat.label}: <strong>{stat.statusText}</strong></span>
              </div>
            ))}
          </div>

          {/* Security Gate & Authorization Signatures */}
          <div style={styles.sectionHeading}>4. GATE CLEARANCE & HANDOVER SIGN-OFF</div>
          <div style={styles.signGrid}>
            <div style={styles.signBox}>
              <span style={styles.signRole}>DISPATCHING SITE ENGINEER</span>
              <div style={styles.signLine}></div>
              <span style={styles.signName}>{transfer.transferred_by_name || 'Site Logistics In-Charge'}</span>
              <span style={styles.signDate}>Date: {passDate}</span>
            </div>
            <div style={styles.signBox}>
              <span style={styles.signRole}>TRANSPORT DRIVER</span>
              <div style={styles.signLine}></div>
              <span style={styles.signName}>{transfer.driver_name || 'Carrier Sign'}</span>
              <span style={styles.signDate}>Date: {passDate}</span>
            </div>
            <div style={styles.signBox}>
              <span style={styles.signRole}>RECEIVING SITE IN-CHARGE</span>
              <div style={styles.signLine}></div>
              <span style={styles.signName}>Site Project Manager</span>
              <span style={styles.signDate}>Date: ____________</span>
            </div>
            <div style={styles.signBox}>
              <span style={styles.signRole}>SECURITY CHECKPOST</span>
              <div style={styles.signLine}></div>
              <span style={styles.signName}>Gate Officer On-Duty</span>
              <span style={styles.signDate}>Exit Time: {passTime}</span>
            </div>
          </div>

          <div style={styles.docFooter}>
            <span>Official Asset Hub Security Document • Generated electronically under authorized corporate login.</span>
            <span>Validity: 24 Hours from Dispatch Time</span>
          </div>
        </div>
      </div>
    </div>
  );
}

const styles = {
  modalOverlay: {
    position: 'fixed',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    background: 'rgba(9, 12, 21, 0.85)',
    backdropFilter: 'blur(8px)',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 99999,
    padding: '20px'
  },
  modalCard: {
    maxWidth: '840px',
    width: '100%',
    maxHeight: '92vh',
    overflowY: 'auto',
    borderRadius: '16px',
    padding: '24px',
    background: 'var(--bg-surface)',
    border: '1px solid rgba(249, 115, 22, 0.3)'
  },
  controlHeader: {
    display: 'flex',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: '20px',
    paddingBottom: '14px',
    borderBottom: '1px solid var(--border-light)'
  },
  closeBtn: {
    background: 'none',
    border: 'none',
    color: 'var(--text-secondary)',
    cursor: 'pointer',
    padding: '4px',
    display: 'inline-flex',
    alignItems: 'center'
  },
  documentSheet: {
    background: '#ffffff',
    color: '#0f172a',
    borderRadius: '8px',
    padding: '32px',
    boxShadow: '0 10px 30px rgba(0,0,0,0.3)',
    fontFamily: 'Inter, system-ui, -apple-system, sans-serif'
  },
  docHeader: {
    display: 'flex',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingBottom: '16px',
    borderBottom: '2px solid #0f172a'
  },
  badgePass: {
    display: 'inline-block',
    background: '#ea580c',
    color: '#ffffff',
    fontSize: '10px',
    fontWeight: '800',
    padding: '4px 10px',
    borderRadius: '4px',
    letterSpacing: '0.05em'
  },
  docTitleBanner: {
    margin: '16px 0',
    padding: '10px',
    background: '#f8fafc',
    borderRadius: '6px',
    border: '1px solid #e2e8f0'
  },
  routingGrid: {
    display: 'grid',
    gridTemplateColumns: '1fr auto 1fr',
    gap: '16px',
    alignItems: 'center',
    margin: '16px 0',
    background: '#f1f5f9',
    padding: '16px',
    borderRadius: '8px',
    border: '1px solid #cbd5e1'
  },
  routeBox: {
    display: 'flex',
    flexDirection: 'column',
    gap: '2px'
  },
  routeLabel: {
    fontSize: '10px',
    fontWeight: '700',
    color: '#64748b',
    letterSpacing: '0.05em'
  },
  routeValue: {
    fontSize: '14px',
    fontWeight: '800',
    color: '#0f172a'
  },
  routeMeta: {
    fontSize: '11px',
    color: '#475569',
    marginTop: '2px'
  },
  sectionHeading: {
    fontSize: '11px',
    fontWeight: '800',
    color: '#334155',
    textTransform: 'uppercase',
    letterSpacing: '0.05em',
    marginTop: '16px',
    marginBottom: '8px',
    borderBottom: '1px solid #e2e8f0',
    paddingBottom: '4px'
  },
  infoTable: {
    width: '100%',
    borderCollapse: 'collapse',
    fontSize: '12px',
    marginBottom: '8px'
  },
  infoKey: {
    padding: '6px 10px',
    background: '#f8fafc',
    color: '#475569',
    fontWeight: '600',
    width: '22%',
    border: '1px solid #e2e8f0'
  },
  infoVal: {
    padding: '6px 10px',
    color: '#0f172a',
    border: '1px solid #e2e8f0'
  },
  complianceRow: {
    display: 'flex',
    flexWrap: 'wrap',
    gap: '10px',
    marginBottom: '16px'
  },
  compPill: {
    display: 'flex',
    alignItems: 'center',
    gap: '6px',
    background: '#f0fdf4',
    border: '1px solid #bbf7d0',
    padding: '5px 10px',
    borderRadius: '6px',
    fontSize: '11px',
    color: '#166534'
  },
  signGrid: {
    display: 'grid',
    gridTemplateColumns: 'repeat(4, 1fr)',
    gap: '12px',
    marginTop: '16px'
  },
  signBox: {
    border: '1px solid #cbd5e1',
    borderRadius: '6px',
    padding: '10px',
    display: 'flex',
    flexDirection: 'column',
    minHeight: '90px'
  },
  signRole: {
    fontSize: '9px',
    fontWeight: '800',
    color: '#64748b',
    textTransform: 'uppercase',
    letterSpacing: '0.04em'
  },
  signLine: {
    flex: 1,
    borderBottom: '1px dashed #cbd5e1',
    margin: '16px 0 6px 0'
  },
  signName: {
    fontSize: '11px',
    fontWeight: '700',
    color: '#0f172a'
  },
  signDate: {
    fontSize: '10px',
    color: '#64748b'
  },
  docFooter: {
    display: 'flex',
    justifyContent: 'space-between',
    marginTop: '20px',
    paddingTop: '10px',
    borderTop: '1px solid #e2e8f0',
    fontSize: '10px',
    color: '#94a3b8'
  }
};
