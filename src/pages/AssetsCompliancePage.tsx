import React, { useMemo, useState } from 'react';
import * as XLSX from 'xlsx';
import {
  ShieldCheck,
  ShieldAlert,
  Clock,
  AlertTriangle,
  Plus,
  Download,
  Printer,
  Wrench,
  History,
  Search,
} from 'lucide-react';
import { useAssetHub } from '../store/assetHubStore';
import { useWarehouseScope } from '../context/WarehouseContext';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { DataTable, Column } from '../components/common/DataTable';
import { Modal } from '../components/common/Modal';
import { AssetCombobox } from '../components/common/AssetCombobox';
import { A4DocumentSheet } from '../components/documents/A4DocumentSheet';
import { ComplianceDelta, formatSar, getComplianceDelta } from '../lib/depreciation';
import { Asset, AssetCertType, AssetComplianceRecord, isFleetAsset } from '../types/assetHub';

const CERT_LABELS: Record<AssetCertType, string> = {
  third_party_cert: '3rd-Party / TUV Cert',
  insurance: 'Plant & Equip Insurance',
  load_test: 'Load Test Cert',
  calibration: 'Calibration Cert',
  safety_inspection: 'Safety Inspection',
  warranty: 'OEM Warranty',
};

const DELTA_TEXT_COLOR: Record<string, string> = {
  expired: '#ef4444',
  expiring_soon: '#f97316',
  warning: '#f59e0b',
  valid: '#059669',
};

const REQUIRED_CATEGORIES = new Set(['Machinery & Heavy Equipment', 'Scaffolding']);

interface EffectiveCert {
  certType: AssetCertType;
  label: string;
  expiryDate: string;
  certNumber: string;
  issuingBody: string;
  delta: ComplianceDelta;
}

interface ComplianceRow {
  id: string;
  asset: Asset;
  siteCode: string;
  certs: EffectiveCert[];
  hasExpired: boolean;
  hasExpiring: boolean;
  readiness: 'expired' | 'expiring' | 'valid';
}

export const AssetsCompliancePage: React.FC = () => {
  const { data, upsertComplianceCertificate, createMaintenanceOrder } = useAssetHub();
  const { selectedWarehouseId } = useWarehouseScope();
  const { currentUser, canManageMaintenance } = useAuth();
  const { showToast } = useToast();

  const [subTab, setSubTab] = useState<'register' | 'uncertified' | 'history'>('register');
  const [statusFilter, setStatusFilter] = useState<'all' | 'expired' | 'expiring' | 'valid'>('all');
  const [catFilter, setCatFilter] = useState<string>('all');
  const [certTypeFilter, setCertTypeFilter] = useState<string>('all');
  const [siteChipFilter, setSiteChipFilter] = useState<string>('all');
  const [query, setQuery] = useState<string>('');
  const [printOpen, setPrintOpen] = useState<boolean>(false);

  // Add / Renew Certificate Modal State
  const [certModalOpen, setCertModalOpen] = useState<boolean>(false);
  const [formAssetId, setFormAssetId] = useState<string>('');
  const [formCertType, setFormCertType] = useState<AssetCertType>('third_party_cert');
  const [formCertNumber, setFormCertNumber] = useState<string>('');
  const [formIssuingBody, setFormIssuingBody] = useState<string>('TUV Middle East');
  const [formIssueDate, setFormIssueDate] = useState<string>(new Date().toISOString().slice(0, 10));
  const [formExpiryDate, setFormExpiryDate] = useState<string>('2027-12-31');
  const [formCostSar, setFormCostSar] = useState<string>('1450');
  const [formNotes, setFormNotes] = useState<string>('');

  const whMap = useMemo(() => new Map(data.warehouses.map((w) => [w.id, w])), [data.warehouses]);

  const scopedAssets = useMemo(
    () =>
      data.assets.filter(
        (a) =>
          !isFleetAsset(a) &&
          a.status !== 'DISPOSED' &&
          (selectedWarehouseId === 'ALL' || a.warehouse_id === selectedWarehouseId)
      ),
    [data.assets, selectedWarehouseId]
  );

  const scopedAssetIds = useMemo(() => new Set(scopedAssets.map((a) => a.id)), [scopedAssets]);

  const latestRecordMap = useMemo(() => {
    const map = new Map<string, AssetComplianceRecord>();
    for (const rec of data.complianceRecords || []) {
      const key = `${rec.asset_id}::${rec.cert_type}`;
      if (!map.has(key)) map.set(key, rec);
    }
    return map;
  }, [data.complianceRecords]);

  const { allCertifiedRows, uncertifiedRequiredAssets, stats, siteReadiness } = useMemo(() => {
    const certified: ComplianceRow[] = [];
    const uncertified: Asset[] = [];
    let expiredCerts = 0;
    let expiringCerts = 0;
    let totalCerts = 0;

    const siteAgg = new Map<string, { siteCode: string; expired: number; expiring: number; uncertified: number }>();
    const getSiteBucket = (whId: string) => {
      let cur = siteAgg.get(whId);
      if (!cur) {
        cur = { siteCode: whMap.get(whId)?.code || whId, expired: 0, expiring: 0, uncertified: 0 };
        siteAgg.set(whId, cur);
      }
      return cur;
    };

    for (const a of scopedAssets) {
      const certMap = new Map<AssetCertType, EffectiveCert>();

      // 1. Pull latest structured complianceRecords for this asset
      (Object.keys(CERT_LABELS) as AssetCertType[]).forEach((ct) => {
        const rec = latestRecordMap.get(`${a.id}::${ct}`);
        if (rec) {
          const delta = getComplianceDelta(rec.expiry_date);
          if (delta.status !== 'none') {
            certMap.set(ct, {
              certType: ct,
              label: CERT_LABELS[ct],
              expiryDate: rec.expiry_date,
              certNumber: rec.cert_number,
              issuingBody: rec.issuing_body,
              delta,
            });
          }
        }
      });

      // 2. Fallback to legacy expiry columns if not yet in complianceRecords
      if (!certMap.has('third_party_cert') && a.third_party_cert_expiry) {
        const delta = getComplianceDelta(a.third_party_cert_expiry);
        if (delta.status !== 'none') {
          certMap.set('third_party_cert', {
            certType: 'third_party_cert',
            label: CERT_LABELS.third_party_cert,
            expiryDate: a.third_party_cert_expiry,
            certNumber: `TUV-${a.asset_code}`,
            issuingBody: 'TUV Middle East',
            delta,
          });
        }
      }
      if (!certMap.has('insurance') && a.insurance_expiry) {
        const delta = getComplianceDelta(a.insurance_expiry);
        if (delta.status !== 'none') {
          certMap.set('insurance', {
            certType: 'insurance',
            label: CERT_LABELS.insurance,
            expiryDate: a.insurance_expiry,
            certNumber: `INS-${a.asset_code}`,
            issuingBody: 'Tawuniya Plant Insurance',
            delta,
          });
        }
      }
      if (!certMap.has('safety_inspection') && a.fahas_expiry) {
        const delta = getComplianceDelta(a.fahas_expiry);
        if (delta.status !== 'none') {
          certMap.set('safety_inspection', {
            certType: 'safety_inspection',
            label: CERT_LABELS.safety_inspection,
            expiryDate: a.fahas_expiry,
            certNumber: `INSP-${a.asset_code}`,
            issuingBody: 'Site HSE',
            delta,
          });
        }
      }

      const certs = Array.from(certMap.values());
      if (certs.length === 0) {
        if (REQUIRED_CATEGORIES.has(a.category)) {
          uncertified.push(a);
          getSiteBucket(a.warehouse_id).uncertified += 1;
        }
        continue;
      }

      totalCerts += certs.length;
      const expCount = certs.filter((c) => c.delta.status === 'expired').length;
      const soonCount = certs.filter(
        (c) => c.delta.status === 'expiring_soon' || c.delta.status === 'warning'
      ).length;
      expiredCerts += expCount;
      expiringCerts += soonCount;

      const bucket = getSiteBucket(a.warehouse_id);
      bucket.expired += expCount;
      bucket.expiring += soonCount;

      const hasExpired = expCount > 0;
      const hasExpiring = soonCount > 0;
      certified.push({
        id: a.id,
        asset: a,
        siteCode: whMap.get(a.warehouse_id)?.code || 'HQ',
        certs,
        hasExpired,
        hasExpiring,
        readiness: hasExpired ? 'expired' : hasExpiring ? 'expiring' : 'valid',
      });
    }

    certified.sort((a, b) => {
      const rank = { expired: 0, expiring: 1, valid: 2 };
      return rank[a.readiness] - rank[b.readiness];
    });

    const validAssetsCount = certified.filter((r) => !r.hasExpired).length;
    const complianceRate = certified.length > 0 ? Math.round((validAssetsCount / certified.length) * 100) : 100;

    const totalSpendSar = (data.complianceRecords || [])
      .filter((r) => scopedAssetIds.has(r.asset_id))
      .reduce((s, r) => s + (r.cost_sar || 0), 0);

    const siteList = Array.from(siteAgg.entries())
      .map(([whId, val]) => ({ whId, ...val }))
      .filter((s) => s.expired > 0 || s.expiring > 0 || s.uncertified > 0)
      .sort((a, b) => b.expired * 10 + b.expiring * 3 + b.uncertified - (a.expired * 10 + a.expiring * 3 + a.uncertified));

    return {
      allCertifiedRows: certified,
      uncertifiedRequiredAssets: uncertified,
      stats: {
        complianceRate,
        expiredCerts,
        expiringCerts,
        uncertifiedCount: uncertified.length,
        totalCerts,
        totalSpendSar,
      },
      siteReadiness: siteList,
    };
  }, [scopedAssets, latestRecordMap, whMap, data.complianceRecords, scopedAssetIds]);

  const filteredRegister = useMemo(() => {
    const q = query.trim().toLowerCase();
    return allCertifiedRows.filter((r) => {
      if (statusFilter !== 'all' && r.readiness !== statusFilter) return false;
      if (catFilter !== 'all' && r.asset.category !== catFilter) return false;
      if (siteChipFilter !== 'all' && r.asset.warehouse_id !== siteChipFilter) return false;
      if (certTypeFilter !== 'all' && !r.certs.some((c) => c.certType === certTypeFilter)) return false;
      if (!q) return true;
      return (
        r.asset.asset_code.toLowerCase().includes(q) ||
        r.asset.description.toLowerCase().includes(q) ||
        r.siteCode.toLowerCase().includes(q) ||
        r.certs.some((c) => c.certNumber.toLowerCase().includes(q) || c.issuingBody.toLowerCase().includes(q))
      );
    });
  }, [allCertifiedRows, statusFilter, catFilter, siteChipFilter, certTypeFilter, query]);

  const filteredUncertified = useMemo(() => {
    const q = query.trim().toLowerCase();
    return uncertifiedRequiredAssets.filter((a) => {
      if (siteChipFilter !== 'all' && a.warehouse_id !== siteChipFilter) return false;
      if (catFilter !== 'all' && a.category !== catFilter) return false;
      if (!q) return true;
      return (
        a.asset_code.toLowerCase().includes(q) ||
        a.description.toLowerCase().includes(q) ||
        (whMap.get(a.warehouse_id)?.code || '').toLowerCase().includes(q)
      );
    });
  }, [uncertifiedRequiredAssets, siteChipFilter, catFilter, query, whMap]);

  const historyRows = useMemo(() => {
    const q = query.trim().toLowerCase();
    return (data.complianceRecords || []).filter((rec) => {
      if (!scopedAssetIds.has(rec.asset_id)) return false;
      if (certTypeFilter !== 'all' && rec.cert_type !== certTypeFilter) return false;
      if (!q) return true;
      return (
        rec.asset_code.toLowerCase().includes(q) ||
        rec.cert_number.toLowerCase().includes(q) ||
        rec.issuing_body.toLowerCase().includes(q)
      );
    });
  }, [data.complianceRecords, scopedAssetIds, certTypeFilter, query]);

  const openCertModal = (assetId?: string, certType: AssetCertType = 'third_party_cert') => {
    const fallbackAsset = scopedAssets.find((a) => REQUIRED_CATEGORIES.has(a.category)) || scopedAssets[0];
    const targetId = assetId || fallbackAsset?.id || '';
    const targetAsset = data.assets.find((a) => a.id === targetId);
    setFormAssetId(targetId);
    setFormCertType(certType);
    setFormCertNumber(targetAsset ? `${certType === 'insurance' ? 'INS' : 'CERT'}-2027-${targetAsset.asset_code}` : '');
    setFormIssuingBody(certType === 'insurance' ? 'Tawuniya Plant Insurance' : 'TUV Middle East');
    setFormIssueDate(new Date().toISOString().slice(0, 10));
    setFormExpiryDate('2027-12-31');
    setFormCostSar(certType === 'insurance' ? '2200' : '1450');
    setFormNotes('');
    setCertModalOpen(true);
  };

  const handleSaveCert = (e: React.FormEvent) => {
    e.preventDefault();
    const res = upsertComplianceCertificate({
      assetId: formAssetId,
      certType: formCertType,
      certNumber: formCertNumber,
      issuingBody: formIssuingBody,
      issueDate: formIssueDate,
      expiryDate: formExpiryDate,
      costSar: Number(formCostSar) || 0,
      notes: formNotes,
      actor: currentUser.fullName,
    });
    if (!res.ok) {
      showToast({ type: 'error', title: 'Certificate Blocked', message: res.error || '' });
      return;
    }
    showToast({
      type: 'success',
      title: 'Certificate Recorded',
      message: `${CERT_LABELS[formCertType]} valid until ${formExpiryDate}`,
    });
    setCertModalOpen(false);
  };

  const handleQuickInspectionWo = (asset: Asset) => {
    const res = createMaintenanceOrder({
      assetId: asset.id,
      orderType: 'inspection',
      priority: 'high',
      reportedIssue: 'Statutory compliance / 3rd-party inspection renewal',
      assignedTo: 'HSE & Workshop Team',
      actor: currentUser.fullName,
    });
    if (!res.ok) {
      showToast({ type: 'error', title: 'Inspection WO Blocked', message: res.error || '' });
      return;
    }
    showToast({
      type: 'info',
      title: 'Inspection WO Opened',
      message: `Created high-priority inspection work order for ${asset.asset_code}`,
    });
  };

  const exportExcel = () => {
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(
      wb,
      XLSX.utils.json_to_sheet(
        allCertifiedRows.map((r) => ({
          'Asset Code': r.asset.asset_code,
          Description: r.asset.description,
          Category: r.asset.category,
          Site: r.siteCode,
          Readiness: r.readiness.toUpperCase(),
          Certificates: r.certs.map((c) => `${c.label}: ${c.expiryDate} (${c.delta.label})`).join(' | '),
        }))
      ),
      'Compliance Register'
    );
    XLSX.utils.book_append_sheet(
      wb,
      XLSX.utils.json_to_sheet(
        historyRows.map((h) => ({
          'Cert #': h.cert_number,
          'Asset Code': h.asset_code,
          Type: CERT_LABELS[h.cert_type],
          'Issuing Body': h.issuing_body,
          'Issue Date': h.issue_date,
          'Expiry Date': h.expiry_date,
          'Cost (SAR)': h.cost_sar,
          'Recorded By': h.recorded_by,
        }))
      ),
      'Certificate History'
    );
    XLSX.writeFile(wb, `RUWA_Assets_Compliance_${new Date().toISOString().slice(0, 10)}.xlsx`);
  };

  const renderDocCell = (r: ComplianceRow, certTypes: AssetCertType[], fallbackType: AssetCertType) => {
    const matched = r.certs.find((c) => certTypes.includes(c.certType));
    if (!matched) {
      return canManageMaintenance ? (
        <button
          type="button"
          onClick={() => openCertModal(r.asset.id, fallbackType)}
          className="text-[11px] text-[var(--text-muted)] hover:text-[var(--accent-orange)] transition-colors bg-transparent border-0 p-0 cursor-pointer"
        >
          Not Set
        </button>
      ) : (
        <span className="text-[11px] text-[var(--text-muted)]">Not Set</span>
      );
    }
    const color = DELTA_TEXT_COLOR[matched.delta.status] || 'var(--text-muted)';
    return (
      <button
        type="button"
        disabled={!canManageMaintenance}
        onClick={() => openCertModal(r.asset.id, matched.certType)}
        title={`${matched.label} • ${matched.certNumber} • ${matched.issuingBody}`}
        className="text-start bg-transparent border-0 p-0 cursor-pointer disabled:cursor-default group"
      >
        <div className="text-[12px] font-semibold text-[var(--text-primary)] group-hover:text-[var(--accent-orange)] transition-colors font-mono">
          {matched.expiryDate}
        </div>
        <span className="inline-block text-[10px] font-bold mt-0.5" style={{ color }}>
          {matched.delta.label}
        </span>
      </button>
    );
  };

  const registerColumns: Column<ComplianceRow>[] = [
    {
      key: 'asset',
      header: 'Asset & Tag',
      sortValue: (r) => r.asset.asset_code,
      render: (r) => (
        <div>
          <div className="font-semibold text-[13px] text-[var(--text-primary)] line-clamp-1 max-w-xs">
            {r.asset.description}
          </div>
          <div className="flex items-center gap-1.5 mt-0.5 text-[11px] text-[var(--text-muted)]">
            <span className="font-mono font-bold text-[var(--accent-orange)]">{r.asset.asset_code}</span>
            <span>•</span>
            <span className="font-mono">{r.siteCode}</span>
            <span>•</span>
            <span className="truncate max-w-[160px]">{r.asset.category}</span>
          </div>
        </div>
      ),
    },
    {
      key: 'tuv',
      header: '3rd-Party / TUV',
      render: (r) => renderDocCell(r, ['third_party_cert'], 'third_party_cert'),
    },
    {
      key: 'insurance',
      header: 'Insurance',
      render: (r) => renderDocCell(r, ['insurance'], 'insurance'),
    },
    {
      key: 'other',
      header: 'Load Test / Other',
      render: (r) =>
        renderDocCell(r, ['load_test', 'calibration', 'safety_inspection', 'warranty'], 'load_test'),
    },
    {
      key: 'act',
      header: 'Work Order',
      render: (r) =>
        canManageMaintenance ? (
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => openCertModal(r.asset.id, 'third_party_cert')}
              className="px-2.5 py-1 rounded-[6px] border border-[var(--border-light)] bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:border-[var(--accent-orange)] hover:text-[var(--accent-orange)] text-[11px] font-semibold whitespace-nowrap transition-colors"
            >
              + Cert
            </button>
            <button
              type="button"
              onClick={() => handleQuickInspectionWo(r.asset)}
              className="px-2.5 py-1 rounded-[6px] border border-orange-500/30 bg-orange-500/8 text-[var(--accent-orange)] hover:bg-orange-500/15 text-[11px] font-semibold whitespace-nowrap inline-flex items-center gap-1 transition-colors"
            >
              <Wrench size={11} /> Inspection WO
            </button>
          </div>
        ) : null,
    },
  ];

  const uncertifiedColumns: Column<Asset>[] = [
    {
      key: 'code',
      header: 'Asset Code',
      sortValue: (a) => a.asset_code,
      render: (a) => <span className="font-mono font-bold text-orange-500">{a.asset_code}</span>,
    },
    {
      key: 'desc',
      header: 'Equipment / Scaffolding Description',
      render: (a) => <span className="font-medium text-xs">{a.description}</span>,
    },
    {
      key: 'cat',
      header: 'Category',
      render: (a) => <span className="text-xs text-slate-500">{a.category}</span>,
    },
    {
      key: 'site',
      header: 'Site',
      render: (a) => (
        <span className="font-mono text-xs font-semibold">{whMap.get(a.warehouse_id)?.code || a.warehouse_id}</span>
      ),
    },
    {
      key: 'act',
      header: 'Action',
      render: (a) =>
        canManageMaintenance ? (
          <button
            type="button"
            onClick={() => openCertModal(a.id, 'third_party_cert')}
            className="px-2.5 py-1 rounded bg-orange-500 hover:bg-orange-600 text-white text-[11px] font-semibold inline-flex items-center gap-1"
          >
            <Plus size={12} /> Assign Certificate
          </button>
        ) : null,
    },
  ];

  const historyColumns: Column<AssetComplianceRecord>[] = [
    {
      key: 'num',
      header: 'Cert #',
      sortValue: (h) => h.cert_number,
      render: (h) => <span className="font-mono font-bold text-orange-500">{h.cert_number}</span>,
    },
    {
      key: 'asset',
      header: 'Asset',
      sortValue: (h) => h.asset_code,
      render: (h) => <span className="font-mono font-semibold">{h.asset_code}</span>,
    },
    {
      key: 'type',
      header: 'Certificate Type',
      render: (h) => <span className="text-xs font-medium">{CERT_LABELS[h.cert_type]}</span>,
    },
    {
      key: 'body',
      header: 'Issuing Body',
      render: (h) => <span className="text-xs">{h.issuing_body}</span>,
    },
    {
      key: 'issue',
      header: 'Issued',
      render: (h) => <span className="font-mono text-xs">{h.issue_date}</span>,
    },
    {
      key: 'exp',
      header: 'Expiry & Status',
      sortValue: (h) => h.expiry_date,
      render: (h) => {
        const d = getComplianceDelta(h.expiry_date);
        const color = DELTA_TEXT_COLOR[d.status] || 'var(--text-muted)';
        return (
          <div>
            <div className="font-mono text-[12px] font-semibold text-[var(--text-primary)]">{h.expiry_date}</div>
            <span className="inline-block text-[10px] font-bold mt-0.5" style={{ color }}>
              {d.label}
            </span>
          </div>
        );
      },
    },
    {
      key: 'cost',
      header: 'Cost',
      sortValue: (h) => h.cost_sar,
      render: (h) => <span className="font-mono text-xs font-semibold">{formatSar(h.cost_sar)}</span>,
    },
    {
      key: 'by',
      header: 'Recorded By',
      render: (h) => <span className="text-xs text-slate-500">{h.recorded_by}</span>,
    },
  ];

  return (
    <div className="space-y-5">
      {/* Fleet-Style Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="font-display font-bold tracking-[-0.01em] text-[var(--text-primary)] m-0" style={{ fontSize: 22 }}>
            Compliance &amp; Certifications
          </h2>
          <p className="text-[13px] text-[var(--text-secondary)] mt-1 m-0">
            3rd-party TUV/load-test inspections, plant insurance, calibration &amp; safety certificates for non-fleet assets.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button type="button" onClick={exportExcel} className="glass-button-secondary h-9 px-3.5 text-xs">
            <Download size={14} /> Export .xlsx
          </button>
          <button type="button" onClick={() => setPrintOpen(true)} className="glass-button-secondary h-9 px-3.5 text-xs">
            <Printer size={14} /> A4 Register
          </button>
          {canManageMaintenance && (
            <button type="button" onClick={() => openCertModal()} className="glass-button h-9 px-4 text-xs">
              <Plus size={14} /> Add / Renew Certificate
            </button>
          )}
        </div>
      </div>

      {/* Fleet-Style 4-Card KPI Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <button
          type="button"
          onClick={() => {
            setSubTab('register');
            setStatusFilter('expired');
          }}
          className="glass-panel rounded-[12px] p-5 flex items-center gap-4 text-start transition-all hover:border-rose-500/40 cursor-pointer"
        >
          <div className="w-11 h-11 rounded-[10px] flex items-center justify-center shrink-0" style={{ background: 'rgba(239, 68, 68, 0.1)' }}>
            <ShieldAlert size={20} color="#ef4444" />
          </div>
          <div className="min-w-0">
            <p className="text-[11px] font-semibold uppercase tracking-[0.04em] text-[var(--text-muted)] m-0">Expired Documents</p>
            <h3 className="text-[24px] font-extrabold font-display leading-tight m-0 mt-0.5" style={{ color: '#ef4444' }}>{stats.expiredCerts}</h3>
            <p className="text-[11px] text-[var(--text-muted)] m-0">Immediate Renewal Required</p>
          </div>
        </button>

        <button
          type="button"
          onClick={() => {
            setSubTab('register');
            setStatusFilter('expiring');
          }}
          className="glass-panel rounded-[12px] p-5 flex items-center gap-4 text-start transition-all hover:border-orange-500/40 cursor-pointer"
        >
          <div className="w-11 h-11 rounded-[10px] flex items-center justify-center shrink-0" style={{ background: 'rgba(249, 115, 22, 0.1)' }}>
            <Clock size={20} color="#f97316" />
          </div>
          <div className="min-w-0">
            <p className="text-[11px] font-semibold uppercase tracking-[0.04em] text-[var(--text-muted)] m-0">Expiring ≤ 30 Days</p>
            <h3 className="text-[24px] font-extrabold font-display leading-tight m-0 mt-0.5" style={{ color: '#f97316' }}>{stats.expiringCerts}</h3>
            <p className="text-[11px] text-[var(--text-muted)] m-0">Upcoming Inspection Window</p>
          </div>
        </button>

        <button
          type="button"
          onClick={() => setSubTab('uncertified')}
          className="glass-panel rounded-[12px] p-5 flex items-center gap-4 text-start transition-all hover:border-amber-500/40 cursor-pointer"
        >
          <div className="w-11 h-11 rounded-[10px] flex items-center justify-center shrink-0" style={{ background: 'rgba(245, 158, 11, 0.1)' }}>
            <AlertTriangle size={20} color="#f59e0b" />
          </div>
          <div className="min-w-0">
            <p className="text-[11px] font-semibold uppercase tracking-[0.04em] text-[var(--text-muted)] m-0">Uncertified Heavy Gear</p>
            <h3 className="text-[24px] font-extrabold font-display leading-tight m-0 mt-0.5" style={{ color: '#f59e0b' }}>{stats.uncertifiedCount}</h3>
            <p className="text-[11px] text-[var(--text-muted)] m-0">Machinery &amp; Scaffolding Gaps</p>
          </div>
        </button>

        <button
          type="button"
          onClick={() => {
            setSubTab('register');
            setStatusFilter('valid');
          }}
          className="glass-panel rounded-[12px] p-5 flex items-center gap-4 text-start transition-all hover:border-emerald-500/40 cursor-pointer"
        >
          <div className="w-11 h-11 rounded-[10px] flex items-center justify-center shrink-0" style={{ background: 'rgba(5, 150, 105, 0.1)' }}>
            <ShieldCheck size={20} color="#059669" />
          </div>
          <div className="min-w-0">
            <p className="text-[11px] font-semibold uppercase tracking-[0.04em] text-[var(--text-muted)] m-0">Compliance Rate</p>
            <h3 className="text-[24px] font-extrabold font-display leading-tight m-0 mt-0.5" style={{ color: '#059669' }}>{stats.complianceRate}%</h3>
            <p className="text-[11px] text-[var(--text-muted)] m-0">{stats.totalCerts} Tracked • {formatSar(stats.totalSpendSar)}</p>
          </div>
        </button>
      </div>

      {/* Fleet-Style Filter Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="relative flex-1 min-w-[220px] max-w-sm">
          <Search size={15} className="absolute start-3 top-1/2 -translate-y-1/2 text-[var(--text-muted)] pointer-events-none" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search by asset, cert #, or issuing body..."
            className="glass-input w-full h-9 text-xs"
            style={{ paddingLeft: 34, paddingRight: 12 }}
          />
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {subTab === 'register' && (
            <>
              <button
                type="button"
                onClick={() => setStatusFilter('all')}
                className={`fleet-filter-btn ${statusFilter === 'all' ? 'active' : ''}`}
              >
                All ({allCertifiedRows.length})
              </button>
              <button
                type="button"
                onClick={() => setStatusFilter('expired')}
                className="fleet-filter-btn"
                style={statusFilter === 'expired' ? { background: '#ef4444', borderColor: '#ef4444', color: '#fff' } : undefined}
              >
                Expired ({stats.expiredCerts})
              </button>
              <button
                type="button"
                onClick={() => setStatusFilter('expiring')}
                className="fleet-filter-btn"
                style={statusFilter === 'expiring' ? { background: '#f97316', borderColor: '#f97316', color: '#fff' } : undefined}
              >
                Expiring 30d ({stats.expiringCerts})
              </button>
              <button
                type="button"
                onClick={() => setStatusFilter('valid')}
                className="fleet-filter-btn"
                style={statusFilter === 'valid' ? { background: '#059669', borderColor: '#059669', color: '#fff' } : undefined}
              >
                Compliant
              </button>
              <span className="w-px h-5 bg-[var(--border-light)] mx-1 hidden sm:inline-block" />
            </>
          )}
          <button
            type="button"
            onClick={() => setSubTab('register')}
            className={`fleet-filter-btn ${subTab === 'register' ? 'active' : ''}`}
          >
            <ShieldCheck size={12} /> Register
          </button>
          <button
            type="button"
            onClick={() => setSubTab('uncertified')}
            className={`fleet-filter-btn ${subTab === 'uncertified' ? 'active' : ''}`}
          >
            <AlertTriangle size={12} /> Uncertified ({uncertifiedRequiredAssets.length})
          </button>
          <button
            type="button"
            onClick={() => setSubTab('history')}
            className={`fleet-filter-btn ${subTab === 'history' ? 'active' : ''}`}
          >
            <History size={12} /> History ({historyRows.length})
          </button>
        </div>
      </div>

      {subTab === 'register' && (
        <DataTable data={filteredRegister} columns={registerColumns} keyExtractor={(r) => r.id} pageSize={15} />
      )}
      {subTab === 'uncertified' && (
        <DataTable data={filteredUncertified} columns={uncertifiedColumns} keyExtractor={(a) => a.id} pageSize={15} />
      )}
      {subTab === 'history' && (
        <DataTable data={historyRows} columns={historyColumns} keyExtractor={(h) => h.id} pageSize={15} />
      )}

      {/* Add / Renew Certificate Modal */}
      <Modal
        open={certModalOpen}
        onClose={() => setCertModalOpen(false)}
        title="Add / Renew Asset Compliance Certificate"
        maxWidthClass="max-w-lg"
      >
        <form onSubmit={handleSaveCert} className="space-y-3 text-xs">
          <div>
            <label className="fleet-form-label">Asset *</label>
            <AssetCombobox value={formAssetId} onChange={setFormAssetId} />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="fleet-form-label">Certificate Type *</label>
              <select
                value={formCertType}
                onChange={(e) => setFormCertType(e.target.value as AssetCertType)}
                className="glass-select"
              >
                {(Object.keys(CERT_LABELS) as AssetCertType[]).map((ct) => (
                  <option key={ct} value={ct}>
                    {CERT_LABELS[ct]}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="fleet-form-label">Certificate Number *</label>
              <input
                required
                value={formCertNumber}
                onChange={(e) => setFormCertNumber(e.target.value)}
                placeholder="e.g. TUV-2027-HE-00013"
                className="glass-input w-full font-mono"
              />
            </div>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="fleet-form-label">Issuing Body / Inspector *</label>
              <input
                required
                list="issuing-bodies"
                value={formIssuingBody}
                onChange={(e) => setFormIssuingBody(e.target.value)}
                className="glass-input w-full"
              />
              <datalist id="issuing-bodies">
                <option value="TUV Middle East" />
                <option value="Bureau Veritas KSA" />
                <option value="SGS Saudi Arabia" />
                <option value="SASO" />
                <option value="Tawuniya Plant Insurance" />
                <option value="Al Rajhi Takaful" />
              </datalist>
            </div>
            <div>
              <label className="fleet-form-label">Certification Cost (SAR)</label>
              <input
                type="number"
                min={0}
                step="0.01"
                value={formCostSar}
                onChange={(e) => setFormCostSar(e.target.value)}
                className="glass-input w-full font-mono"
              />
            </div>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="fleet-form-label">Issue Date *</label>
              <input
                type="date"
                required
                value={formIssueDate}
                onChange={(e) => setFormIssueDate(e.target.value)}
                className="glass-input w-full"
              />
            </div>
            <div>
              <label className="fleet-form-label">Expiry Date *</label>
              <input
                type="date"
                required
                value={formExpiryDate}
                onChange={(e) => setFormExpiryDate(e.target.value)}
                className="glass-input w-full"
              />
            </div>
          </div>
          <div>
            <label className="fleet-form-label">Notes / Inspection Remarks</label>
            <input
              value={formNotes}
              onChange={(e) => setFormNotes(e.target.value)}
              placeholder="Optional inspector notes or conditions"
              className="glass-input w-full"
            />
          </div>
          <div className="flex justify-end gap-2.5 pt-3 border-t border-[var(--border-light)]">
            <button type="button" onClick={() => setCertModalOpen(false)} className="glass-button-secondary">
              Cancel
            </button>
            <button type="submit" className="glass-button">
              Save Certificate
            </button>
          </div>
        </form>
      </Modal>

      {/* A4 Printable Compliance Register */}
      <Modal
        open={printOpen}
        onClose={() => setPrintOpen(false)}
        title="Assets Statutory & HSE Compliance Register"
        maxWidthClass="max-w-4xl"
      >
        <div className="space-y-4 text-xs">
          <A4DocumentSheet
            docTitleEn="Assets Statutory & HSE Compliance Register"
            docTitleAr="سجل الامتثال والشهادات للأصول"
            docNumber={`CMP-${new Date().toISOString().slice(0, 10)}`}
            docDate={new Date().toISOString().slice(0, 10)}
            orientation="landscape"
            statusLabel={stats.expiredCerts > 0 ? 'ACTION REQUIRED' : 'COMPLIANT'}
            summaryBar={[
              { label: 'Compliance Rate', value: `${stats.complianceRate}%` },
              { label: 'Tracked Certs', value: String(stats.totalCerts) },
              { label: 'Expired', value: String(stats.expiredCerts) },
              { label: 'Uncertified Heavy Gear', value: String(stats.uncertifiedCount) },
            ]}
            meta={[
              { label: 'Register Scope', value: 'All Filtered Assets' },
              { label: 'Total Records', value: String(filteredRegister.length) },
              { label: 'Prepared By', value: currentUser.fullName },
              { label: 'Standard', value: 'HSE / Statutory KSA' },
            ]}
            columns={[
              { header: 'Asset Code', headerAr: 'رمز الأصل' },
              { header: 'Description', headerAr: 'الوصف' },
              { header: 'Site', headerAr: 'الموقع', align: 'center' },
              { header: 'Certificates & Expiry', headerAr: 'الشهادات وتاريخ الانتهاء' },
              { header: 'Readiness', headerAr: 'الجاهزية', align: 'center' },
            ]}
            rows={filteredRegister.map((r) => [
              <span key="c" className="font-mono font-bold text-orange-600">{r.asset.asset_code}</span>,
              r.asset.description,
              r.siteCode,
              r.certs.map((c) => `${c.label}: ${c.expiryDate}`).join(' | '),
              <span
                key="rd"
                className={`px-1.5 py-0.5 rounded text-[9px] font-bold uppercase ${
                  r.readiness === 'valid'
                    ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                    : r.readiness === 'expired'
                    ? 'bg-rose-50 text-rose-700 border border-rose-200'
                    : 'bg-amber-50 text-amber-700 border border-amber-200'
                }`}
              >
                {r.readiness.toUpperCase()}
              </span>,
            ])}
            preparedBy={currentUser.fullName}
            approvedBy="HSE & Operations Manager"
            receiverName="Quality & Compliance"
            printedBy={currentUser.fullName}
            remarks={`Full statutory compliance register (${filteredRegister.length} assets). Expired or missing certificates must be renewed immediately prior to mobilization.`}
          />
          <div className="flex justify-end no-print">
            <button type="button" onClick={() => window.print()} className="glass-button">
              <Printer size={14} /> Print Register
            </button>
          </div>
        </div>
      </Modal>
    </div>
  );
};

export default AssetsCompliancePage;
