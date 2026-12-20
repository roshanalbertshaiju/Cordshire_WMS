import React, { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import * as XLSX from 'xlsx';
import { ClipboardCheck, Plus, CheckCircle2, AlertTriangle, Printer, Download, QrCode, SlidersHorizontal, EyeOff } from 'lucide-react';
import { useAssetHub } from '../store/assetHubStore';
import { useLanguage } from '../context/LanguageContext';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { PageHeader } from '../components/common/PageHeader';
import { DataTable, Column } from '../components/common/DataTable';
import { Modal } from '../components/common/Modal';
import { A4DocumentSheet } from '../components/documents/A4DocumentSheet';
import { AuditItemStatus, SiteAudit, SiteAuditItem, StockAdjustment, StockAdjustmentReason } from '../types/assetHub';

const RESULT_BADGES: Record<AuditItemStatus, string> = {
  pending: 'bg-slate-500/10 text-slate-500 border-slate-500/20',
  verified: 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 border-emerald-500/30',
  missing: 'bg-rose-500/15 text-rose-600 dark:text-rose-400 border-rose-500/30',
  damaged: 'bg-amber-500/15 text-amber-600 dark:text-amber-400 border-amber-500/30',
  wrong_site: 'bg-purple-500/15 text-purple-600 dark:text-purple-400 border-purple-500/30',
  overage: 'bg-sky-500/15 text-sky-600 dark:text-sky-400 border-sky-500/30',
};

export const AuditPage: React.FC = () => {
  const {
    data,
    startSiteAudit,
    markAuditItem,
    completeSiteAudit,
    recordStockAdjustment,
    startStockCount,
    updateStockCountLine,
    submitStockCount,
  } = useAssetHub();
  const { lang, t } = useLanguage();
  const { currentUser, canManageTransfers, canManageConsumables } = useAuth();
  const { showToast } = useToast();
  const [searchParams] = useSearchParams();

  const [auditView, setAuditView] = useState<'assets' | 'consumables'>(
    searchParams.get('view') === 'consumables' ? 'consumables' : 'assets'
  );
  useEffect(() => {
    if (searchParams.get('view') === 'consumables') setAuditView('consumables');
  }, [searchParams]);
  const audits = useMemo(() => data.siteAudits || [], [data.siteAudits]);
  const [activeAuditId, setActiveAuditId] = useState<string>(audits[0]?.id || '');
  const [newOpen, setNewOpen] = useState(false);
  const [auditTitle, setAuditTitle] = useState('Q4 Physical Asset Verification');
  const [auditWhId, setAuditWhId] = useState('wh-dewan');
  const [scanCode, setScanCode] = useState('');
  const [filterResult, setFilterResult] = useState<'all' | AuditItemStatus>('all');
  const [printOpen, setPrintOpen] = useState(false);

  // Consumable Stock Adjustment Modal state
  const [adjOpen, setAdjOpen] = useState(false);
  const [adjWhId, setAdjWhId] = useState('wh-glf');
  const [adjItemId, setAdjItemId] = useState(data.consumableItems[0]?.id || '');
  const [adjCounted, setAdjCounted] = useState(0);
  const [adjReason, setAdjReason] = useState<StockAdjustmentReason>('cycle_count');
  const [adjNotes, setAdjNotes] = useState('');

  // Consumable Cycle Count Session state
  const stockCounts = useMemo(() => data.stockCounts || [], [data.stockCounts]);
  const [activeCountId, setActiveCountId] = useState<string>(stockCounts[0]?.id || '');
  const [cntOpen, setCntOpen] = useState(false);
  const [cntTitle, setCntTitle] = useState('Monthly Store Cycle Count');
  const [cntWhId, setCntWhId] = useState('wh-glf');
  const [cntBlind, setCntBlind] = useState(true);

  const activeCount = useMemo(
    () => stockCounts.find((c) => c.id === activeCountId) || stockCounts[0] || null,
    [stockCounts, activeCountId]
  );

  const scopedAdjustments = useMemo(() => data.stockAdjustments || [], [data.stockAdjustments]);

  const whMap = useMemo(() => new Map(data.warehouses.map((w) => [w.id, w])), [data.warehouses]);

  const activeAudit: SiteAudit | null = useMemo(
    () => audits.find((a) => a.id === activeAuditId) || audits[0] || null,
    [audits, activeAuditId]
  );

  const stats = useMemo(() => {
    if (!activeAudit) return { total: 0, verified: 0, missing: 0, damaged: 0, wrongSite: 0, pending: 0, pct: 0 };
    const total = activeAudit.items.length;
    const verified = activeAudit.items.filter((i) => i.result === 'verified').length;
    const missing = activeAudit.items.filter((i) => i.result === 'missing').length;
    const damaged = activeAudit.items.filter((i) => i.result === 'damaged').length;
    const wrongSite = activeAudit.items.filter((i) => i.result === 'wrong_site').length;
    const pending = activeAudit.items.filter((i) => i.result === 'pending').length;
    const checked = total - pending;
    return {
      total,
      verified,
      missing,
      damaged,
      wrongSite,
      pending,
      pct: total > 0 ? Math.round((checked / total) * 100) : 0,
    };
  }, [activeAudit]);

  const filteredItems = useMemo(() => {
    if (!activeAudit) return [];
    return activeAudit.items.filter((i) => filterResult === 'all' || i.result === filterResult);
  }, [activeAudit, filterResult]);

  const handleStartAudit = (e: React.FormEvent) => {
    e.preventDefault();
    const created = startSiteAudit({ title: auditTitle, warehouseId: auditWhId, actor: currentUser.fullName });
    if (!created) {
      showToast({
        type: 'error',
        title: 'Access Denied',
        message: 'Insufficient role to start a site audit.',
      });
      return;
    }
    setActiveAuditId(created.id);
    setNewOpen(false);
    showToast({
      type: 'info',
      title: `Started ${created.audit_no}`,
      message: `${created.items.length} assets queued for physical verification`,
    });
  };

  const assetLookup = useMemo(() => {
    const map = new Map<string, (typeof data.assets)[number]>();
    for (const a of data.assets) map.set(a.id, a);
    return map;
  }, [data.assets]);

  const handleQuickScan = (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeAudit || !scanCode.trim()) return;
    const q = scanCode.trim().toLowerCase();
    const item = activeAudit.items.find((i) => {
      if (i.asset_code.toLowerCase() === q) return true;
      const full = assetLookup.get(i.asset_id);
      if (!full) return false;
      return (
        (full.old_code && full.old_code.toLowerCase() === q) ||
        (full.serial_no && full.serial_no.toLowerCase() === q)
      );
    });
    if (!item) {
      showToast({ type: 'warning', title: 'Asset Not in This Site Audit', message: `${scanCode} is not expected at ${whMap.get(activeAudit.warehouse_id)?.code}` });
      return;
    }
    markAuditItem(activeAudit.id, item.asset_id, 'verified', 'Scanned on-site', item.expected_qty ?? null);
    showToast({ type: 'success', title: `Verified ${item.asset_code}`, message: item.description });
    setScanCode('');
  };

  const exportReconciliation = () => {
    if (!activeAudit) return;
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(
      wb,
      XLSX.utils.json_to_sheet(
        activeAudit.items.map((i) => ({
          'Asset Code': i.asset_code,
          Description: i.description,
          'Tracking Type': i.tracking_type || 'serialized',
          'Expected Qty': i.expected_qty ?? 1,
          'Counted Qty': i.counted_qty ?? (i.result === 'verified' ? i.expected_qty ?? 1 : ''),
          'Expected Status': i.expected_status,
          'Audit Result': i.result.toUpperCase(),
          'Checked At': i.checked_at || '',
          Note: i.note || '',
        }))
      ),
      'Audit Reconciliation'
    );
    XLSX.writeFile(wb, `${activeAudit.audit_no}_Reconciliation.xlsx`);
  };

  const columns: Column<SiteAuditItem>[] = [
    { key: 'code', header: 'Asset Code', sortValue: (i) => i.asset_code, render: (i) => <span className="font-mono font-bold text-orange-500">{i.asset_code}</span> },
    { key: 'desc', header: 'Description', render: (i) => <span className="font-medium line-clamp-1 max-w-xs">{i.description}</span> },
    {
      key: 'qty',
      header: 'Qty / Counted',
      render: (i) => {
        const exp = i.expected_qty ?? 1;
        const isBulk = i.tracking_type === 'bulk' || exp > 1;
        if (!isBulk) return <span className="font-mono text-xs text-slate-500">1</span>;
        return (
          <div className="flex items-center gap-1.5">
            {activeAudit?.status === 'in_progress' && canManageTransfers ? (
              <input
                type="number"
                min={0}
                value={i.counted_qty ?? ''}
                placeholder={String(exp)}
                onChange={(e) => {
                  const raw = e.target.value;
                  if (raw === '') {
                    markAuditItem(activeAudit.id, i.asset_id, 'pending', '', null);
                    return;
                  }
                  const counted = Math.max(0, Number(raw));
                  const nextStatus: AuditItemStatus = counted > exp ? 'overage' : counted === exp ? 'verified' : 'missing';
                  const diff = counted - exp;
                  markAuditItem(
                    activeAudit.id,
                    i.asset_id,
                    nextStatus,
                    diff < 0
                      ? `Shortage of ${Math.abs(diff)} (counted ${counted}/${exp})`
                      : diff > 0
                      ? `Overage of ${diff} (counted ${counted}/${exp})`
                      : `Counted ${counted}/${exp}`,
                    counted
                  );
                }}
                className="w-16 px-1.5 py-0.5 rounded border border-wms-border-subtle bg-transparent font-mono text-xs"
              />
            ) : (
              <span className="font-mono text-xs">{i.counted_qty ?? '—'}</span>
            )}
            <span className="font-mono text-[11px] text-slate-400">/ {exp}</span>
          </div>
        );
      },
    },
    {
      key: 'res',
      header: 'Audit Result',
      sortValue: (i) => i.result,
      render: (i) => (
        <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold uppercase border ${RESULT_BADGES[i.result]}`}>
          {i.result.replace('_', ' ')}
        </span>
      ),
    },
    {
      key: 'act',
      header: 'Mark Physical Status',
      render: (i) =>
        activeAudit?.status === 'in_progress' && canManageTransfers ? (
          <div className="flex flex-wrap gap-1">
            {(
              [
                ['verified', 'Verified', 'bg-emerald-500/15 text-emerald-600 hover:bg-emerald-500/25'],
                ['missing', 'Missing', 'bg-rose-500/15 text-rose-600 hover:bg-rose-500/25'],
                ['damaged', 'Damaged', 'bg-amber-500/15 text-amber-600 hover:bg-amber-500/25'],
                ['wrong_site', 'Wrong Site', 'bg-purple-500/15 text-purple-600 hover:bg-purple-500/25'],
              ] as [AuditItemStatus, string, string][]
            ).map(([st, label, cls]) => (
              <button
                key={st}
                type="button"
                onClick={() => markAuditItem(activeAudit.id, i.asset_id, st)}
                className={`px-2 py-1 rounded text-[10.5px] font-semibold ${cls}`}
              >
                {label}
              </button>
            ))}
          </div>
        ) : (
          <span className="text-[10.5px] font-mono text-slate-400">{i.checked_at ? i.checked_at.slice(0, 10) : '—'}</span>
        ),
    },
  ];

  return (
    <div className="space-y-4">
      <PageHeader
        icon={ClipboardCheck}
        title={t('auditsTitle')}
        subtitle={t('auditsSubtitle')}
        badge="CYCLE COUNT"
        actions={
          auditView === 'assets'
            ? canManageTransfers && (
                <button
                  type="button"
                  onClick={() => setNewOpen(true)}
                  className="glass-button"
                >
                  <Plus size={15} /> {t('startAudit')}
                </button>
              )
            : canManageConsumables && (
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setCntOpen(true)}
                    className="glass-button"
                  >
                    <Plus size={15} /> Start Cycle Count
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      const stk = data.consumableStock.find(
                        (s) => s.item_id === adjItemId && s.warehouse_id === adjWhId
                      );
                      setAdjCounted(stk?.qty_on_hand ?? 0);
                      setAdjOpen(true);
                    }}
                    className="glass-button-secondary"
                  >
                    <SlidersHorizontal size={14} /> Single-SKU Adjustment
                  </button>
                </div>
              )
        }
      />

      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={() => setAuditView('assets')}
          className={`fleet-filter-btn ${auditView === 'assets' ? 'active' : ''}`}
        >
          <ClipboardCheck size={13} /> Fixed Asset Audits ({audits.length})
        </button>
        <button
          type="button"
          onClick={() => setAuditView('consumables')}
          className={`fleet-filter-btn ${auditView === 'consumables' ? 'active' : ''}`}
        >
          <SlidersHorizontal size={13} /> Consumable Stock Adjustments ({scopedAdjustments.length})
        </button>
      </div>

      {auditView === 'consumables' ? (
        <div className="space-y-5">
          {/* Cycle Count Sessions Panel */}
          <div className="glass-panel rounded-[12px] p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-sm font-bold m-0">Consumable Cycle Count Sessions</h2>
                <p className="text-xs text-slate-500 m-0">
                  Run full-warehouse or blind counts; variances generate adjustments routed for approval
                </p>
              </div>
              {stockCounts.length > 0 && (
                <div className="flex flex-wrap items-center gap-2">
                  <select
                    value={activeCount?.id || ''}
                    onChange={(e) => setActiveCountId(e.target.value)}
                    className="fleet-select-filter font-semibold"
                  >
                    {stockCounts.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.count_no} — {whMap.get(c.warehouse_id)?.code || c.warehouse_id} ({c.title})
                      </option>
                    ))}
                  </select>
                  {activeCount?.blind && (
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-purple-500/15 text-purple-600 dark:text-purple-400">
                      <EyeOff size={11} /> BLIND COUNT
                    </span>
                  )}
                  {activeCount && (
                    <span
                      className={`px-2 py-0.5 rounded-full text-[10px] font-bold uppercase ${
                        activeCount.status === 'completed'
                          ? 'bg-emerald-500/15 text-emerald-600'
                          : activeCount.status === 'pending_approval'
                          ? 'bg-amber-500/15 text-amber-600'
                          : 'bg-sky-500/15 text-sky-600'
                      }`}
                    >
                      {activeCount.status.replace('_', ' ')}
                    </span>
                  )}
                  {activeCount?.status === 'open' && canManageConsumables && (
                    <button
                      type="button"
                      onClick={() => {
                        const res = submitStockCount(activeCount.id, currentUser.fullName);
                        if (!res.ok) {
                          showToast({ type: 'error', title: 'Cannot Submit Count', message: res.error || '' });
                          return;
                        }
                        showToast({
                          type: 'success',
                          title: `Submitted ${activeCount.count_no}`,
                          message:
                            data.governanceSettings?.require_adjustment_approval ?? true
                              ? 'Any variances have been queued in Requests for manager approval.'
                              : 'Variances reconciled to stock.',
                        });
                      }}
                      className="glass-button-sm"
                    >
                      <CheckCircle2 size={13} /> Submit Count for Reconciliation
                    </button>
                  )}
                </div>
              )}
            </div>

            {!activeCount ? (
              <div className="py-6 text-center text-xs text-slate-500">
                No consumable cycle count sessions yet. Click <strong>Start Cycle Count</strong> above to launch one.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="border-b border-wms-border-subtle text-[10.5px] uppercase tracking-wider text-slate-500">
                      <th className="py-2 pr-3">SKU</th>
                      <th className="py-2 pr-3">Item</th>
                      <th className="py-2 pr-3">Bin</th>
                      <th className="py-2 pr-3 text-right">System Qty</th>
                      <th className="py-2 pr-3">Counted Qty</th>
                      <th className="py-2 pr-3 text-right">Variance</th>
                      <th className="py-2">Notes</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-wms-border-subtle">
                    {activeCount.lines.map((line) => {
                      const hideSystem = activeCount.blind && activeCount.status === 'open';
                      return (
                        <tr key={line.id}>
                          <td className="py-2 pr-3 font-mono font-bold text-orange-500">{line.sku}</td>
                          <td className="py-2 pr-3 font-medium">{line.item_name}</td>
                          <td className="py-2 pr-3 font-mono text-[11px]">{line.bin_location}</td>
                          <td className="py-2 pr-3 text-right font-mono">
                            {hideSystem ? <span className="text-slate-400 italic">Hidden (Blind)</span> : line.system_qty}
                          </td>
                          <td className="py-2 pr-3">
                            {activeCount.status === 'open' && canManageConsumables ? (
                              <input
                                type="number"
                                min={0}
                                value={line.counted_qty ?? ''}
                                placeholder="Enter qty"
                                onChange={(e) => {
                                  const raw = e.target.value;
                                  updateStockCountLine(
                                    activeCount.id,
                                    line.id,
                                    raw === '' ? null : Math.max(0, Number(raw)),
                                    line.notes || undefined
                                  );
                                }}
                                className="w-24 px-2 py-1 rounded border border-wms-border-subtle bg-transparent font-mono text-xs"
                              />
                            ) : (
                              <span className="font-mono font-bold">{line.counted_qty ?? '—'}</span>
                            )}
                          </td>
                          <td className="py-2 pr-3 text-right font-mono font-bold">
                            {hideSystem || line.variance === null ? (
                              '—'
                            ) : (
                              <span
                                className={
                                  line.variance > 0
                                    ? 'text-emerald-500'
                                    : line.variance < 0
                                    ? 'text-rose-500'
                                    : 'text-slate-400'
                                }
                              >
                                {line.variance > 0 ? `+${line.variance}` : line.variance}
                              </span>
                            )}
                          </td>
                          <td className="py-2">
                            {activeCount.status === 'open' && canManageConsumables ? (
                              <input
                                type="text"
                                value={line.notes || ''}
                                placeholder="Optional note"
                                onChange={(e) =>
                                  updateStockCountLine(
                                    activeCount.id,
                                    line.id,
                                    line.counted_qty,
                                    e.target.value
                                  )
                                }
                                className="w-full min-w-[140px] px-2 py-1 rounded border border-wms-border-subtle bg-transparent text-xs"
                              />
                            ) : (
                              <span className="text-[11px] text-slate-400">{line.notes || '—'}</span>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          <DataTable
            data={scopedAdjustments}
            columns={[
              {
                key: 'no',
                header: 'Adjustment No',
                render: (r: StockAdjustment) => (
                  <span className="font-mono font-bold text-orange-500">{r.adjustment_no}</span>
                ),
              },
              {
                key: 'site',
                header: 'Location',
                render: (r: StockAdjustment) => (
                  <span className="font-mono font-semibold">{whMap.get(r.warehouse_id)?.code || r.warehouse_id}</span>
                ),
              },
              {
                key: 'item',
                header: 'SKU / Item',
                render: (r: StockAdjustment) => (
                  <span className="text-xs">
                    <strong className="font-mono text-orange-500">{r.sku}</strong> — {r.item_name}
                  </span>
                ),
              },
              {
                key: 'prev',
                header: 'System Qty',
                render: (r: StockAdjustment) => <span className="font-mono">{r.previous_qty}</span>,
              },
              {
                key: 'cnt',
                header: 'Counted Qty',
                render: (r: StockAdjustment) => <span className="font-mono font-bold">{r.counted_qty}</span>,
              },
              {
                key: 'delta',
                header: 'Variance',
                render: (r: StockAdjustment) => (
                  <span
                    className={`font-mono font-bold ${
                      r.delta > 0 ? 'text-emerald-500' : r.delta < 0 ? 'text-rose-500' : 'text-slate-400'
                    }`}
                  >
                    {r.delta > 0 ? `+${r.delta}` : r.delta}
                  </span>
                ),
              },
              {
                key: 'reason',
                header: 'Reason',
                render: (r: StockAdjustment) => (
                  <span className="uppercase text-[10px] font-bold px-2 py-0.5 rounded bg-slate-100 dark:bg-white/5">
                    {r.reason.replace('_', ' ')}
                  </span>
                ),
              },
              {
                key: 'status',
                header: 'Status',
                render: (r: StockAdjustment) => {
                  const st = r.status || 'approved';
                  return (
                    <span
                      className={`uppercase text-[10px] font-bold px-2 py-0.5 rounded-full ${
                        st === 'pending_approval'
                          ? 'bg-amber-500/15 text-amber-600'
                          : st === 'rejected'
                          ? 'bg-rose-500/15 text-rose-600'
                          : 'bg-emerald-500/15 text-emerald-600'
                      }`}
                    >
                      {st.replace('_', ' ')}
                    </span>
                  );
                },
              },
              { key: 'by', header: 'By', render: (r: StockAdjustment) => <span className="text-xs">{r.performed_by}</span> },
            ]}
            keyExtractor={(r) => r.id}
            pageSize={15}
          />
        </div>
      ) : audits.length === 0 ? (
        <div className="glass-panel p-10 text-center space-y-3">
          <ClipboardCheck size={36} className="mx-auto text-orange-500 opacity-80" />
          <div className="text-sm font-bold">No Physical Site Audits Started Yet</div>
          <p className="text-xs text-slate-500 max-w-md mx-auto">
            Launch a physical cycle count for any of the 14 RUWA sites to verify assets on the ground via QR scan or checklist.
          </p>
          {canManageTransfers && (
            <button
              type="button"
              onClick={() => setNewOpen(true)}
              className="glass-button"
            >
              {t('startAudit')}
            </button>
          )}
        </div>
      ) : (
        <>
          {/* Audit Selector + Progress Card */}
          {activeAudit && (
            <div className="glass-panel p-4 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-3">
                  <select
                    value={activeAudit.id}
                    onChange={(e) => setActiveAuditId(e.target.value)}
                    className="fleet-select-filter font-semibold"
                  >
                    {audits.map((a) => (
                      <option key={a.id} value={a.id}>
                        {a.audit_no} — {whMap.get(a.warehouse_id)?.code} ({a.title})
                      </option>
                    ))}
                  </select>
                  <span className="px-2 py-0.5 rounded-[4px] text-[10px] font-bold uppercase tracking-[0.05em] bg-orange-500/15 text-[var(--accent-orange)]">
                    {activeAudit.status.replace('_', ' ')}
                  </span>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={exportReconciliation}
                    className="fleet-export-btn"
                  >
                    <Download size={13} /> Export .xlsx
                  </button>
                  <button
                    type="button"
                    onClick={() => setPrintOpen(true)}
                    className="fleet-export-btn"
                  >
                    <Printer size={13} /> A4 Report
                  </button>
                  {activeAudit.status === 'in_progress' && canManageTransfers && (
                    <button
                      type="button"
                      onClick={() => {
                        const res = completeSiteAudit(activeAudit.id, currentUser.fullName);
                        if (!res.ok) {
                          showToast({ type: 'error', title: 'Cannot Complete Audit', message: res.error });
                          return;
                        }
                        showToast({ type: 'success', title: `Completed ${activeAudit.audit_no}` });
                      }}
                      className="glass-button-sm"
                    >
                      <CheckCircle2 size={13} /> Complete Audit
                    </button>
                  )}
                </div>
              </div>

              {/* Progress Bar */}
              <div className="space-y-1.5">
                <div className="flex justify-between text-xs">
                  <span className="font-semibold">
                    Audit Progress: {stats.total - stats.pending} / {stats.total} checked ({stats.pct}%)
                  </span>
                  <div className="flex items-center gap-3 font-mono text-[11px]">
                    <span className="text-emerald-500">Verified: {stats.verified}</span>
                    <span className="text-rose-500">Missing: {stats.missing}</span>
                    <span className="text-amber-500">Damaged: {stats.damaged}</span>
                    <span className="text-purple-500">Wrong Site: {stats.wrongSite}</span>
                  </div>
                </div>
                <div className="h-2.5 w-full rounded-full bg-slate-100 dark:bg-white/5 overflow-hidden">
                  <div className="h-full bg-emerald-500 transition-all" style={{ width: `${stats.pct}%` }} />
                </div>
              </div>

              {/* Quick Scan Input */}
              <div className="flex flex-wrap items-center gap-3">
                {activeAudit.status === 'in_progress' && canManageTransfers && (
                  <form onSubmit={handleQuickScan} className="flex items-center gap-2 flex-1 min-w-[240px]">
                    <div className="relative flex-1">
                      <QrCode size={14} className="absolute start-3 top-1/2 -translate-y-1/2 text-orange-500" />
                      <input
                        value={scanCode}
                        onChange={(e) => setScanCode(e.target.value)}
                        placeholder="Scan or type Asset Code & press Enter to verify..."
                        className="glass-input w-full ps-8 font-mono"
                      />
                    </div>
                    <button type="submit" className="glass-button-sm">
                      Verify
                    </button>
                  </form>
                )}

                <select
                  value={filterResult}
                  onChange={(e) => setFilterResult(e.target.value as 'all' | AuditItemStatus)}
                  className="fleet-select-filter"
                >
                  <option value="all">All Items ({stats.total})</option>
                  <option value="pending">Pending ({stats.pending})</option>
                  <option value="verified">Verified ({stats.verified})</option>
                  <option value="missing">Missing ({stats.missing})</option>
                  <option value="damaged">Damaged ({stats.damaged})</option>
                  <option value="wrong_site">Wrong Site ({stats.wrongSite})</option>
                  <option value="overage">Overage ({activeAudit.items.filter((i) => i.result === 'overage').length})</option>
                </select>
              </div>
            </div>
          )}

          <DataTable data={filteredItems} columns={columns} keyExtractor={(i) => i.asset_id} pageSize={25} />
        </>
      )}

      {/* Start Site Audit Modal */}
      <Modal open={newOpen} onClose={() => setNewOpen(false)} title={t('startAudit')} maxWidthClass="max-w-md">
        <form onSubmit={handleStartAudit} className="space-y-3 text-xs">
          <div>
            <label className="fleet-form-label">Audit Title *</label>
            <input required value={auditTitle} onChange={(e) => setAuditTitle(e.target.value)} className="glass-input w-full" />
          </div>
          <div>
            <label className="fleet-form-label">Site / Warehouse *</label>
            <select value={auditWhId} onChange={(e) => setAuditWhId(e.target.value)} className="glass-select">
              {data.warehouses.map((w) => (
                <option key={w.id} value={w.id}>
                  {w.code} — {lang === 'ar' ? w.name_ar : w.name}
                </option>
              ))}
            </select>
          </div>
          <div className="flex justify-end gap-2.5 pt-3.5 border-t border-[var(--border-light)]">
            <button type="button" onClick={() => setNewOpen(false)} className="glass-button-secondary">
              {t('cancel')}
            </button>
            <button type="submit" className="glass-button">
              Create Audit Checklist
            </button>
          </div>
        </form>
      </Modal>

      {/* A4 Audit Reconciliation Report */}
      <Modal
        open={printOpen}
        onClose={() => setPrintOpen(false)}
        title={`Audit Reconciliation — ${activeAudit?.audit_no || ''}`}
        maxWidthClass="max-w-3xl"
      >
        {activeAudit && (
          <div className="space-y-4 text-xs">
            <A4DocumentSheet
              docTitleEn="Physical Site Audit Reconciliation Report"
              docTitleAr="تقرير تسوية الجرد الفعلي للأصول"
              docNumber={activeAudit.audit_no}
              docDate={activeAudit.started_at.slice(0, 10)}
              statusLabel={stats.missing > 0 ? 'DISCREPANCIES' : 'VERIFIED'}
              summaryBar={[
                { label: 'Total Expected', value: String(stats.total) },
                { label: 'Verified Present', value: String(stats.verified) },
                { label: 'Discrepancies', value: String(stats.missing + stats.damaged + stats.wrongSite) },
                { label: 'Match Rate', value: `${stats.total > 0 ? Math.round((stats.verified / stats.total) * 100) : 0}%` },
              ]}
              meta={[
                { label: 'Site Audited / الموقع', value: whMap.get(activeAudit.warehouse_id)?.code || 'HQ' },
                { label: 'Missing / مفقود', value: `${stats.missing} Assets` },
                { label: 'Damaged / تالف', value: `${stats.damaged} Assets` },
                { label: 'Wrong Site / موقع خاطئ', value: `${stats.wrongSite} Assets` },
              ]}
              columns={[
                { header: 'Asset Code', headerAr: 'رمز الأصل' },
                { header: 'Description', headerAr: 'الوصف' },
                { header: 'Expected Status', headerAr: 'الحالة المتوقعة', align: 'center' },
                { header: 'Audit Result', headerAr: 'نتيجة الجرد', align: 'center' },
              ]}
              rows={activeAudit.items.map((i) => [
                <span key="c" className="font-mono font-bold text-orange-600">{i.asset_code}</span>,
                i.description,
                i.expected_status,
                <span
                  key="r"
                  className={`px-1.5 py-0.5 rounded text-[9px] font-bold uppercase ${
                    i.result === 'verified'
                      ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                      : i.result === 'pending'
                      ? 'bg-slate-100 text-slate-600 border border-slate-200'
                      : 'bg-rose-50 text-rose-700 border border-rose-200'
                  }`}
                >
                  {i.result.replace('_', ' ')}
                </span>,
              ])}
              preparedBy={activeAudit.started_by}
              approvedBy="Internal Audit / Finance"
              receiverName="Site Manager"
              remarks={
                stats.missing > 0
                  ? `Action required: ${stats.missing} asset(s) marked MISSING. Escalate to Finance & Operations within 48 hours.`
                  : 'Full physical audit reconciliation complete with all assets accounted for.'
              }
            />
            <div className="flex justify-end no-print">
              <button
                type="button"
                onClick={() => window.print()}
                className="glass-button"
              >
                <Printer size={14} /> {t('print')}
              </button>
            </div>
          </div>
        )}
      </Modal>

      {/* Consumable Stock Adjustment Modal */}
      <Modal
        open={adjOpen}
        onClose={() => setAdjOpen(false)}
        title="Record Consumable Stock Count / Adjustment"
        subtitle="Update system on-hand quantity after physical verification or damage"
        maxWidthClass="max-w-md"
      >
        <form
          onSubmit={(e) => {
            e.preventDefault();
            const res = recordStockAdjustment({
              warehouseId: adjWhId,
              itemId: adjItemId,
              countedQty: adjCounted,
              reason: adjReason,
              notes: adjNotes,
              actor: currentUser.fullName,
            });
            if (!res.ok) {
              showToast({ type: 'error', title: 'Adjustment Failed', message: res.error || '' });
              return;
            }
            showToast({ type: 'success', title: 'Stock Adjusted', message: 'Consumable stock updated.' });
            setAdjOpen(false);
          }}
          className="space-y-3 text-xs"
        >
          <div>
            <label className="fleet-form-label">Location *</label>
            <select
              value={adjWhId}
              onChange={(e) => {
                const nextWh = e.target.value;
                setAdjWhId(nextWh);
                const stk = data.consumableStock.find(
                  (s) => s.item_id === adjItemId && s.warehouse_id === nextWh
                );
                setAdjCounted(stk?.qty_on_hand ?? 0);
              }}
              className="glass-select"
            >
              {data.warehouses.filter((w) => w.is_active).map((w) => (
                <option key={w.id} value={w.id}>
                  {w.code} — {lang === 'ar' ? w.name_ar : w.name}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="fleet-form-label">Consumable SKU *</label>
            <select
              value={adjItemId}
              onChange={(e) => {
                const nextItem = e.target.value;
                setAdjItemId(nextItem);
                const stk = data.consumableStock.find(
                  (s) => s.item_id === nextItem && s.warehouse_id === adjWhId
                );
                setAdjCounted(stk?.qty_on_hand ?? 0);
              }}
              className="glass-select"
            >
              {data.consumableItems.map((it) => (
                <option key={it.id} value={it.id}>
                  {it.sku} — {it.name}
                </option>
              ))}
            </select>
          </div>
          {(() => {
            const stk = data.consumableStock.find(
              (s) => s.item_id === adjItemId && s.warehouse_id === adjWhId
            );
            const prevQty = stk?.qty_on_hand ?? 0;
            const resQty = stk?.qty_reserved ?? 0;
            const delta = adjCounted - prevQty;
            return (
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 sm:items-end">
                <div>
                  <label className="fleet-form-label">On Hand (Res: {resQty})</label>
                  <div className="glass-input font-mono font-bold text-slate-500">{prevQty}</div>
                </div>
                <div>
                  <label className="fleet-form-label">Counted Qty *</label>
                  <input
                    type="number"
                    min={0}
                    required
                    value={adjCounted}
                    onChange={(e) => setAdjCounted(Math.max(0, Number(e.target.value)))}
                    className="glass-input w-full font-mono"
                  />
                </div>
                <div>
                  <label className="fleet-form-label">Variance</label>
                  <div
                    className={`glass-input font-mono font-bold ${
                      delta > 0 ? 'text-emerald-500' : delta < 0 ? 'text-rose-500' : 'text-slate-400'
                    }`}
                  >
                    {delta > 0 ? `+${delta}` : delta}
                  </div>
                </div>
              </div>
            );
          })()}
          <div>
            <label className="fleet-form-label">Reason *</label>
            <select
              value={adjReason}
              onChange={(e) => setAdjReason(e.target.value as StockAdjustmentReason)}
              className="glass-select"
            >
              <option value="cycle_count">Cycle Count Reconciliation</option>
              <option value="damaged">Damaged / Spoiled</option>
              <option value="expired">Expired</option>
              <option value="shrinkage">Shrinkage / Missing</option>
              <option value="found">Found Surplus</option>
              <option value="correction">Clerical Correction</option>
            </select>
          </div>
          <div>
            <label className="fleet-form-label">Notes</label>
            <input value={adjNotes} onChange={(e) => setAdjNotes(e.target.value)} className="glass-input w-full" />
          </div>
          <div className="flex justify-end gap-2 pt-3 border-t border-[var(--border-light)]">
            <button type="button" onClick={() => setAdjOpen(false)} className="glass-button-secondary">
              {t('cancel')}
            </button>
            <button type="submit" className="glass-button">
              {data.governanceSettings?.require_adjustment_approval ?? true ? 'Submit for Approval' : 'Post Adjustment'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Start Consumable Cycle Count Modal */}
      <Modal
        open={cntOpen}
        onClose={() => setCntOpen(false)}
        title="Start Consumable Cycle Count Session"
        maxWidthClass="max-w-md"
      >
        <form
          onSubmit={(e) => {
            e.preventDefault();
            const created = startStockCount({
              title: cntTitle,
              warehouseId: cntWhId,
              blind: cntBlind,
              actor: currentUser.fullName,
            });
            if (!created) {
              showToast({ type: 'error', title: 'Cannot Start Count', message: 'Check warehouse access or role.' });
              return;
            }
            setActiveCountId(created.id);
            setCntOpen(false);
            showToast({
              type: 'success',
              title: `Started ${created.count_no}`,
              message: `${created.lines.length} SKU(s) snapshotted for counting.`,
            });
          }}
          className="space-y-3 text-xs"
        >
          <div>
            <label className="fleet-form-label">Count Title *</label>
            <input required value={cntTitle} onChange={(e) => setCntTitle(e.target.value)} className="glass-input w-full" />
          </div>
          <div>
            <label className="fleet-form-label">Warehouse / Site *</label>
            <select value={cntWhId} onChange={(e) => setCntWhId(e.target.value)} className="glass-select">
              {data.warehouses.filter((w) => w.is_active).map((w) => (
                <option key={w.id} value={w.id}>
                  {w.code} — {lang === 'ar' ? w.name_ar : w.name}
                </option>
              ))}
            </select>
          </div>
          <label className="flex items-center gap-2 pt-1 cursor-pointer">
            <input type="checkbox" checked={cntBlind} onChange={(e) => setCntBlind(e.target.checked)} />
            <span className="font-semibold">Blind Count (hide System Qty while counting)</span>
          </label>
          <div className="flex justify-end gap-2.5 pt-3 border-t border-[var(--border-light)]">
            <button type="button" onClick={() => setCntOpen(false)} className="glass-button-secondary">
              {t('cancel')}
            </button>
            <button type="submit" className="glass-button">
              Create Count Sheet
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
};

export default AuditPage;
