import React, { useMemo, useState } from 'react';
import * as XLSX from 'xlsx';
import {
  ShieldCheck,
  ShieldAlert,
  Clock,
  AlertTriangle,
  FileCheck2,
  Plus,
  Download,
  Printer,
  RefreshCw,
  Wrench,
  History,
  Building2,
  Search,
  X,
} from 'lucide-react';
import { useAssetHub } from '../store/assetHubStore';
import { useWarehouseScope } from '../context/WarehouseContext';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { PageHeader } from '../components/common/PageHeader';
import { StatCard } from '../components/common/StatCard';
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

const DELTA_PILL_STYLES: Record<string, string> = {
  expired: 'bg-rose-500/15 text-rose-600 dark:text-rose-400 border-rose-500/30 hover:bg-rose-500/25',
  expiring_soon: 'bg-amber-500/15 text-amber-600 dark:text-amber-400 border-amber-500/30 hover:bg-amber-500/25',
  warning: 'bg-sky-500/15 text-sky-600 dark:text-sky-400 border-sky-500/30 hover:bg-sky-500/25',
  valid: 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 border-emerald-500/25 hover:bg-emerald-500/25',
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

  const registerColumns: Column<ComplianceRow>[] = [
    {
      key: 'asset',
      header: 'Asset & Location',
      sortValue: (r) => r.asset.asset_code,
      render: (r) => (
        <div>
          <div className="flex items-center gap-2">
            <span className="font-mono font-bold text-orange-500">{r.asset.asset_code}</span>
            <span className="px-1.5 py-0.5 rounded bg-slate-100 dark:bg-white/5 font-mono text-[10px] font-semibold">
              {r.siteCode}
            </span>
          </div>
          <div className="font-semibold text-xs line-clamp-1 max-w-xs mt-0.5">{r.asset.description}</div>
          <div className="text-[10.5px] text-slate-500">{r.asset.category}</div>
        </div>
      ),
    },
    {
      key: 'certs',
      header: 'Active Certificates (Click Badge to Renew)',
      render: (r) => (
        <div className="flex flex-wrap gap-1.5 max-w-lg">
          {r.certs.map((c) => (
            <button
              key={c.certType}
              type="button"
              disabled={!canManageMaintenance}
              onClick={() => openCertModal(r.asset.id, c.certType)}
              title={`${c.certNumber} • ${c.issuingBody} • Expires ${c.expiryDate}`}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[10.5px] font-mono font-bold border transition-colors ${
                DELTA_PILL_STYLES[c.delta.status] || ''
              }`}
            >
              <span>{c.label}:</span>
              <span>{c.delta.label}</span>
              {canManageMaintenance && <RefreshCw size={10} />}
            </button>
          ))}
        </div>
      ),
    },
    {
      key: 'readiness',
      header: 'Readiness',
      sortValue: (r) => r.readiness,
      render: (r) => (
        <span
          className={`px-2 py-0.5 rounded-full text-[10px] font-bold uppercase ${
            r.readiness === 'expired'
              ? 'bg-rose-500/15 text-rose-600 dark:text-rose-400'
              : r.readiness === 'expiring'
              ? 'bg-amber-500/15 text-amber-600 dark:text-amber-400'
              : 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400'
          }`}
        >
          {r.readiness === 'valid' ? 'Compliant' : r.readiness}
        </span>
      ),
    },
    {
      key: 'act',
      header: 'Actions',
      render: (r) =>
        canManageMaintenance ? (
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => openCertModal(r.asset.id, 'third_party_cert')}
              className="px-2 py-1 rounded bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 hover:bg-emerald-500/25 text-[11px] font-semibold whitespace-nowrap"
            >
              + Cert
            </button>
            <button
              type="button"
              onClick={() => handleQuickInspectionWo(r.asset)}
              className="px-2 py-1 rounded bg-orange-500/15 text-orange-600 dark:text-orange-400 hover:bg-orange-500/25 text-[11px] font-semibold whitespace-nowrap inline-flex items-center gap-1"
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
        return (
          <div className="flex items-center gap-2">
            <span className="font-mono text-xs">{h.expiry_date}</span>
            <span
              className={`px-1.5 py-0.5 rounded-full text-[9.5px] font-bold border ${
                DELTA_PILL_STYLES[d.status] || ''
              }`}
            >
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
    <div className="space-y-4">
      <PageHeader
        icon={ShieldCheck}
        title="Assets Compliance & Certifications"
        subtitle="3rd-party TUV/load-test inspections, plant insurance, calibration & safety certificates across non-fleet assets"
        badge="HSE & STATUTORY"
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <button type="button" onClick={exportExcel} className="glass-button-secondary">
              <Download size={14} /> Export .xlsx
            </button>
            <button type="button" onClick={() => setPrintOpen(true)} className="glass-button-secondary">
              <Printer size={14} /> A4 Register
            </button>
            {canManageMaintenance && (
              <button type="button" onClick={() => openCertModal()} className="glass-button">
                <Plus size={14} /> Add / Renew Certificate
              </button>
            )}
          </div>
        }
      />

      {/* 5 Clickable KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
        <StatCard
          label="Compliance Rate"
          value={`${stats.complianceRate}%`}
          sub="Certified assets non-expired"
          icon={ShieldCheck}
          accent={stats.complianceRate >= 90 ? 'emerald' : 'amber'}
          onClick={() => {
            setSubTab('register');
            setStatusFilter('valid');
          }}
        />
        <StatCard
          label="Expired Certs"
          value={stats.expiredCerts}
          sub="Immediate renewal required"
          icon={ShieldAlert}
          accent={stats.expiredCerts > 0 ? 'rose' : 'emerald'}
          onClick={() => {
            setSubTab('register');
            setStatusFilter('expired');
          }}
        />
        <StatCard
          label="Expiring ≤ 30d"
          value={stats.expiringCerts}
          sub="Upcoming inspection window"
          icon={Clock}
          accent={stats.expiringCerts > 0 ? 'amber' : 'emerald'}
          onClick={() => {
            setSubTab('register');
            setStatusFilter('expiring');
          }}
        />
        <StatCard
          label="Uncertified Heavy Gear"
          value={stats.uncertifiedCount}
          sub="Machinery & Scaffolding gaps"
          icon={AlertTriangle}
          accent={stats.uncertifiedCount > 0 ? 'orange' : 'emerald'}
          onClick={() => setSubTab('uncertified')}
        />
        <StatCard
          label="Tracked Certificates"
          value={stats.totalCerts}
          sub={`Spend: ${formatSar(stats.totalSpendSar)}`}
          icon={FileCheck2}
          accent="sky"
          onClick={() => setSubTab('history')}
        />
      </div>

      {/* Site Compliance Readiness Strip */}
      {siteReadiness.length > 0 && (
        <div className="glass-panel rounded-[12px] p-3 space-y-2">
          <div className="flex items-center justify-between">
            <div className="text-xs font-bold flex items-center gap-1.5">
              <Building2 size={14} className="text-orange-500" /> Site Compliance Readiness (Click site to filter)
            </div>
            {siteChipFilter !== 'all' && (
              <button
                type="button"
                onClick={() => setSiteChipFilter('all')}
                className="text-[11px] font-semibold text-orange-500 hover:underline flex items-center gap-1"
              >
                <X size={12} /> Clear Site Filter
              </button>
            )}
          </div>
          <div className="flex flex-wrap gap-2">
            {siteReadiness.map((s) => (
              <button
                key={s.whId}
                type="button"
                onClick={() => setSiteChipFilter(siteChipFilter === s.whId ? 'all' : s.whId)}
                className={`px-2.5 py-1.5 rounded-lg border text-[11px] flex items-center gap-2 transition-colors ${
                  siteChipFilter === s.whId
                    ? 'border-orange-500 bg-orange-500/10'
                    : 'border-wms-border-subtle hover:border-orange-500/40'
                }`}
              >
                <span className="font-mono font-bold text-orange-500">{s.siteCode}</span>
                {s.expired > 0 && <span className="text-rose-500 font-bold">{s.expired} exp</span>}
                {s.expiring > 0 && <span className="text-amber-500 font-bold">{s.expiring} due</span>}
                {s.uncertified > 0 && <span className="text-slate-500">{s.uncertified} uncert</span>}
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Sub-Tabs & Filters */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap gap-1.5">
          <button
            type="button"
            onClick={() => setSubTab('register')}
            className={`fleet-filter-btn ${subTab === 'register' ? 'active' : ''}`}
          >
            <ShieldCheck size={13} /> Compliance Register ({allCertifiedRows.length})
          </button>
          <button
            type="button"
            onClick={() => setSubTab('uncertified')}
            className={`fleet-filter-btn ${subTab === 'uncertified' ? 'active' : ''}`}
          >
            <AlertTriangle size={13} /> Uncertified Heavy Gear ({uncertifiedRequiredAssets.length})
          </button>
          <button
            type="button"
            onClick={() => setSubTab('history')}
            className={`fleet-filter-btn ${subTab === 'history' ? 'active' : ''}`}
          >
            <History size={13} /> Renewal History ({historyRows.length})
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="relative">
            <Search size={13} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search asset, cert #, body..."
              className="pl-7 pr-2.5 py-1.5 rounded-lg border border-wms-border-subtle bg-transparent text-xs w-48"
            />
          </div>
          {subTab === 'register' && (
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value as 'all' | 'expired' | 'expiring' | 'valid')}
              className="fleet-select-filter"
            >
              <option value="all">All Statuses</option>
              <option value="expired">Expired</option>
              <option value="expiring">Expiring ≤ 30d</option>
              <option value="valid">Compliant</option>
            </select>
          )}
          {subTab !== 'history' && (
            <select
              value={catFilter}
              onChange={(e) => setCatFilter(e.target.value)}
              className="fleet-select-filter"
            >
              <option value="all">All Categories</option>
              <option value="Machinery & Heavy Equipment">Machinery & Heavy Equipment</option>
              <option value="Scaffolding">Scaffolding</option>
              <option value="Power Tools">Power Tools</option>
              <option value="Facility Appliances">Facility Appliances</option>
              <option value="IT Equipment">IT Equipment</option>
              <option value="Furniture & Fixtures">Furniture & Fixtures</option>
            </select>
          )}
          {subTab !== 'uncertified' && (
            <select
              value={certTypeFilter}
              onChange={(e) => setCertTypeFilter(e.target.value)}
              className="fleet-select-filter"
            >
              <option value="all">All Cert Types</option>
              {(Object.keys(CERT_LABELS) as AssetCertType[]).map((ct) => (
                <option key={ct} value={ct}>
                  {CERT_LABELS[ct]}
                </option>
              ))}
            </select>
          )}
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
