import React, { useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  DollarSign,
  TrendingDown,
  MapPin,
  AlertTriangle,
  ChevronRight,
} from 'lucide-react';
import { useAssetHub } from '../store/assetHubStore';
import { useWarehouseScope } from '../context/WarehouseContext';
import { calculateDepreciation, formatSar, getComplianceDelta } from '../lib/depreciation';

export const DashboardPage: React.FC = () => {
  const { data } = useAssetHub();
  const { selectedWarehouseId } = useWarehouseScope();
  const navigate = useNavigate();

  const currentMonthLabel = new Date()
    .toLocaleDateString('en-US', { month: 'long', year: 'numeric' })
    .toUpperCase();

  const scopedAssets = useMemo(
    () =>
      data.assets.filter(
        (a) =>
          a.status !== 'DISPOSED' &&
          (selectedWarehouseId === 'ALL' || a.warehouse_id === selectedWarehouseId)
      ),
    [data.assets, selectedWarehouseId]
  );

  const metrics = useMemo(() => {
    let totalCost = 0;
    let totalNbv = 0;
    let underMaint = 0;
    let complianceIssues = 0;

    for (const a of scopedAssets) {
      const qty = a.tracking_type === 'bulk' ? a.quantity : 1;
      const lineCost = (a.cost || 0) * qty;
      totalCost += lineCost;
      const dep = calculateDepreciation({
        cost: lineCost,
        purchase_date: a.purchase_date,
        useful_life_years: a.useful_life_years,
        salvage_value: a.salvage_value,
      });
      totalNbv += dep.netBookValue;
      if (a.status === 'UNDER_MAINTENANCE') underMaint++;

      const checks = [a.istimara_expiry, a.fahas_expiry, a.insurance_expiry, a.third_party_cert_expiry];
      for (const dt of checks) {
        if (!dt) continue;
        const delta = getComplianceDelta(dt);
        if (delta.status === 'expired' || delta.status === 'expiring_soon') {
          complianceIssues++;
          break;
        }
      }
    }

    const lowStockCount = data.consumableStock.filter((stk) => {
      if (selectedWarehouseId !== 'ALL' && stk.warehouse_id !== selectedWarehouseId) return false;
      const item = data.consumableItems.find((i) => i.id === stk.item_id);
      return item ? stk.qty_on_hand <= item.reorder_level : false;
    }).length;

    const nbvPct = totalCost > 0 ? Math.round((totalNbv / totalCost) * 100) : 0;

    return {
      totalCost,
      totalNbv,
      nbvPct,
      underMaint,
      complianceIssues,
      lowStockCount,
      totalAlerts: underMaint + complianceIssues + lowStockCount,
      activeSites: selectedWarehouseId === 'ALL' ? data.warehouses.filter((w) => w.is_active).length : 1,
    };
  }, [scopedAssets, data.consumableStock, data.consumableItems, data.warehouses, selectedWarehouseId]);

  const siteRows = useMemo(() => {
    const map = new Map<
      string,
      { id: string; code: string; name: string; count: number; cost: number; nbv: number; alerts: number; isActive: boolean }
    >();

    for (const w of data.warehouses) {
      if (selectedWarehouseId !== 'ALL' && w.id !== selectedWarehouseId) continue;
      map.set(w.id, {
        id: w.id,
        code: w.code,
        name: w.name,
        count: 0,
        cost: 0,
        nbv: 0,
        alerts: 0,
        isActive: w.is_active,
      });
    }

    for (const a of scopedAssets) {
      const entry = map.get(a.warehouse_id);
      if (!entry) continue;
      const qty = a.tracking_type === 'bulk' ? a.quantity : 1;
      const lineCost = (a.cost || 0) * qty;
      entry.count += 1;
      entry.cost += lineCost;
      entry.nbv += calculateDepreciation({
        cost: lineCost,
        purchase_date: a.purchase_date,
        useful_life_years: a.useful_life_years,
        salvage_value: a.salvage_value,
      }).netBookValue;

      const hasUrgentCert = [
        a.istimara_expiry,
        a.fahas_expiry,
        a.insurance_expiry,
        a.third_party_cert_expiry,
      ].some((dt) => {
        if (!dt) return false;
        const st = getComplianceDelta(dt).status;
        return st === 'expired' || st === 'expiring_soon';
      });
      if (hasUrgentCert || a.status === 'UNDER_MAINTENANCE') {
        entry.alerts += 1;
      }
    }

    return Array.from(map.values()).sort((a, b) => b.cost - a.cost);
  }, [data.warehouses, scopedAssets, selectedWarehouseId]);

  const topChartSites = siteRows.slice(0, 8);
  const maxSiteCost = Math.max(1, ...topChartSites.map((s) => s.cost));
  const yTicks = [maxSiteCost, maxSiteCost * 0.75, maxSiteCost * 0.5, maxSiteCost * 0.25, 0];

  const pendingPreview = useMemo(() => {
    const items: { id: string; refNo: string; label: string; type: string; value: number }[] = [];
    data.transfers
      .filter((tr) => tr.status === 'requested')
      .forEach((tr) => {
        const asset = data.assets.find((a) => a.id === tr.asset_id);
        items.push({
          id: `tr-${tr.id}`,
          refNo: tr.transfer_no,
          label: tr.asset_description,
          type: 'Transfer',
          value: Number(asset?.cost || 0),
        });
      });
    (data.stockTransfers || [])
      .filter((sto) => sto.status === 'requested')
      .forEach((sto) => {
        const est = sto.lines.reduce((s, l) => {
          const item = data.consumableItems.find((i) => i.id === l.item_id);
          return s + (item ? item.unit_cost * l.quantity : 0);
        }, 0);
        items.push({
          id: `sto-${sto.id}`,
          refNo: sto.transfer_no,
          label: `Stock Transfer (${sto.lines.length} SKU)`,
          type: 'STO',
          value: est,
        });
      });
    data.mirs
      .filter((m) => m.status === 'requested')
      .forEach((m) => {
        const est = m.lines.reduce((s, l) => {
          const item = data.consumableItems.find((i) => i.id === l.item_id);
          return s + (item ? item.unit_cost * l.quantity : 0);
        }, 0);
        items.push({
          id: `mir-${m.id}`,
          refNo: m.mir_no,
          label: `${m.department_name} (${m.lines.length} line${m.lines.length === 1 ? '' : 's'})`,
          type: 'MIR',
          value: est,
        });
      });
    (data.stockAdjustments || [])
      .filter((a) => a.status === 'pending_approval')
      .forEach((a) => {
        const item = data.consumableItems.find((i) => i.id === a.item_id);
        items.push({
          id: `adj-${a.id}`,
          refNo: a.adjustment_no,
          label: `Adjust ${a.sku}: ${a.previous_qty} → ${a.counted_qty}`,
          type: 'Adjustment',
          value: Math.abs(a.delta) * (item?.unit_cost || 0),
        });
      });
    (data.fleetRenewalTickets || [])
      .filter((t) => t.status === 'pending')
      .forEach((t) => {
        items.push({
          id: `ren-${t.id}`,
          refNo: t.ticket_no,
          label: `${t.doc_type.toUpperCase()} — ${t.asset_code}`,
          type: 'Renewal',
          value: t.estimated_cost_sar,
        });
      });
    (data.fleetFuelLogs || [])
      .filter((f) => f.flagged_anomaly)
      .forEach((f) => {
        items.push({
          id: `fuel-${f.id}`,
          refNo: f.log_no,
          label: `Fuel Anomaly (${f.liters}L) — ${f.asset_code}`,
          type: 'Fuel',
          value: f.cost_sar,
        });
      });
    return items.slice(0, 4);
  }, [
    data.transfers,
    data.stockTransfers,
    data.mirs,
    data.stockAdjustments,
    data.fleetRenewalTickets,
    data.fleetFuelLogs,
    data.assets,
    data.consumableItems,
  ]);

  const fmtShort = (val: number) => {
    if (val >= 1_000_000) return `${(val / 1_000_000).toFixed(1)}M`;
    if (val >= 1_000) return `${Math.round(val / 1_000)}k`;
    return String(Math.round(val));
  };

  return (
    <div className="space-y-6">
      {/* SSC Executive Dashboard Header */}
      <div>
        <h1 className="text-[24px] sm:text-[26px] font-bold tracking-[-0.02em] text-[var(--text-primary)] font-display m-0 leading-tight">
          Executive Dashboard
        </h1>
        <p className="text-[11px] font-semibold uppercase tracking-[0.06em] text-[var(--text-muted)] mt-1.5 m-0">
          Asset, Fleet &amp; Operations Overview • {currentMonthLabel}
        </p>
      </div>

      {/* 4 SSC-Style Top KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div
          onClick={() => navigate('/reports')}
          className="glass-panel rounded-[14px] p-5 cursor-pointer transition-all hover:border-sky-500/35 flex flex-col justify-between min-h-[136px]"
        >
          <div className="flex items-start justify-between gap-2">
            <div
              className="w-9 h-9 rounded-[10px] flex items-center justify-center shrink-0"
              style={{ background: 'rgba(2, 132, 199, 0.1)' }}
            >
              <DollarSign size={18} color="#0284c7" />
            </div>
            <span className="px-2 py-0.5 rounded-[5px] bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/20 text-[10px] font-bold uppercase tracking-[0.04em]">
              Total
            </span>
          </div>
          <div className="mt-4">
            <div className="text-[10.5px] font-semibold uppercase tracking-[0.05em] text-[var(--text-muted)]">
              Asset Valuation
            </div>
            <div className="text-[22px] font-extrabold font-display text-[var(--text-primary)] leading-tight mt-1">
              {formatSar(metrics.totalCost, true)}
            </div>
            <div className="text-[10px] font-medium uppercase tracking-[0.04em] text-[var(--text-muted)] mt-1">
              {scopedAssets.length.toLocaleString()} Active Records
            </div>
          </div>
        </div>

        <div
          onClick={() => navigate('/reports/depreciation')}
          className="glass-panel rounded-[14px] p-5 cursor-pointer transition-all hover:border-emerald-500/35 flex flex-col justify-between min-h-[136px]"
        >
          <div className="flex items-start justify-between gap-2">
            <div
              className="w-9 h-9 rounded-[10px] flex items-center justify-center shrink-0"
              style={{ background: 'rgba(5, 150, 105, 0.1)' }}
            >
              <TrendingDown size={18} color="#059669" />
            </div>
            <span className="px-2 py-0.5 rounded-[5px] bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/20 text-[10px] font-bold uppercase tracking-[0.04em]">
              {metrics.nbvPct}% Retained
            </span>
          </div>
          <div className="mt-4">
            <div className="text-[10.5px] font-semibold uppercase tracking-[0.05em] text-[var(--text-muted)]">
              Net Book Value
            </div>
            <div className="text-[22px] font-extrabold font-display text-emerald-600 dark:text-emerald-400 leading-tight mt-1">
              {formatSar(metrics.totalNbv, true)}
            </div>
            <div className="text-[10px] font-medium uppercase tracking-[0.04em] text-[var(--text-muted)] mt-1">
              Straight-Line Depreciated
            </div>
          </div>
        </div>

        <div
          onClick={() => navigate('/stores/warehouses')}
          className="glass-panel rounded-[14px] p-5 cursor-pointer transition-all hover:border-blue-500/35 flex flex-col justify-between min-h-[136px]"
        >
          <div className="flex items-start justify-between gap-2">
            <div
              className="w-9 h-9 rounded-[10px] flex items-center justify-center shrink-0"
              style={{ background: 'rgba(37, 99, 235, 0.1)' }}
            >
              <MapPin size={18} color="#2563eb" />
            </div>
          </div>
          <div className="mt-4">
            <div className="text-[10.5px] font-semibold uppercase tracking-[0.05em] text-[var(--text-muted)]">
              Active Sites
            </div>
            <div className="text-[22px] font-extrabold font-display text-[var(--text-primary)] leading-tight mt-1">
              {metrics.activeSites}
            </div>
            <div className="text-[10px] font-medium uppercase tracking-[0.04em] text-[var(--text-muted)] mt-1">
              HQ, Stores &amp; Projects
            </div>
          </div>
        </div>

        <div
          onClick={() =>
            navigate(
              metrics.underMaint + metrics.complianceIssues > 0
                ? '/assets/compliance'
                : '/stores/stock'
            )
          }
          className="glass-panel rounded-[14px] p-5 cursor-pointer transition-all hover:border-orange-500/35 flex flex-col justify-between min-h-[136px]"
        >
          <div className="flex items-start justify-between gap-2">
            <div
              className="w-9 h-9 rounded-[10px] flex items-center justify-center shrink-0"
              style={{ background: 'rgba(249, 115, 22, 0.1)' }}
            >
              <AlertTriangle size={18} color="#f97316" />
            </div>
            {metrics.totalAlerts > 0 && (
              <span className="px-2 py-0.5 rounded-[5px] bg-rose-500/10 text-rose-600 dark:text-rose-400 border border-rose-500/20 text-[10px] font-bold uppercase tracking-[0.04em]">
                Action Due
              </span>
            )}
          </div>
          <div className="mt-4">
            <div className="text-[10.5px] font-semibold uppercase tracking-[0.05em] text-[var(--text-muted)]">
              Open Alerts
            </div>
            <div className="text-[22px] font-extrabold font-display text-[var(--text-primary)] leading-tight mt-1">
              {metrics.totalAlerts}
            </div>
            <div className="text-[10px] font-medium uppercase tracking-[0.04em] text-[var(--text-muted)] mt-1">
              {metrics.underMaint + metrics.complianceIssues} Asset • {metrics.lowStockCount} Low Stock
            </div>
          </div>
        </div>
      </div>

      {/* Full-Width Performance Chart Card (mirrors SSC Financial Performance) */}
      <div className="glass-panel rounded-[14px] p-6">
        <div className="flex flex-wrap items-start justify-between gap-3 mb-6">
          <div>
            <h2 className="text-[13px] font-bold uppercase tracking-[0.05em] text-[var(--text-primary)] font-display m-0">
              Asset Valuation Overview
            </h2>
            <p className="text-[11px] uppercase tracking-[0.04em] text-[var(--text-muted)] mt-0.5 m-0">
              Acquisition Cost vs Net Book Value by Top Sites (SAR)
            </p>
          </div>
          <div className="flex items-center gap-4 text-[10.5px] font-bold uppercase tracking-[0.05em] text-[var(--text-secondary)]">
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2 h-2 rounded-full bg-[#f97316]" />
              Cost
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2 h-2 rounded-full bg-slate-400" />
              Book Value
            </span>
          </div>
        </div>

        <div className="flex gap-4">
          {/* Y-Axis Labels */}
          <div className="hidden sm:flex flex-col justify-between text-end text-[10px] font-mono text-[var(--text-muted)] pb-6 w-11 shrink-0">
            {yTicks.map((tk, i) => (
              <span key={i}>{fmtShort(tk)}</span>
            ))}
          </div>

          {/* Grouped Bars */}
          <div className="flex-1 min-w-0">
            <div className="grid grid-cols-4 sm:grid-cols-8 gap-3 sm:gap-5 items-end h-[210px] border-b border-[var(--border-light)] pb-0.5">
              {topChartSites.map((s) => {
                const costPct = Math.max(3, Math.round((s.cost / maxSiteCost) * 100));
                const nbvPct = Math.max(2, Math.round((s.nbv / maxSiteCost) * 100));
                return (
                  <div
                    key={s.id}
                    onClick={() => navigate(`/stores/warehouses/${s.id}`)}
                    title={`${s.name} — Cost: ${formatSar(s.cost)} • NBV: ${formatSar(s.nbv)}`}
                    className="flex flex-col items-center justify-end h-full cursor-pointer group"
                  >
                    <div className="flex items-end justify-center gap-1 w-full h-full">
                      <div
                        className="w-3 sm:w-4 rounded-t-[4px] bg-[#f97316] group-hover:brightness-110 transition-all"
                        style={{ height: `${costPct}%` }}
                      />
                      <div
                        className="w-3 sm:w-4 rounded-t-[4px] bg-slate-300 dark:bg-slate-600 group-hover:bg-slate-400 transition-all"
                        style={{ height: `${nbvPct}%` }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
            <div className="grid grid-cols-4 sm:grid-cols-8 gap-3 sm:gap-5 pt-2 text-center">
              {topChartSites.map((s) => (
                <span
                  key={s.id}
                  className="text-[10.5px] font-medium text-[var(--text-muted)] truncate"
                >
                  {s.code}
                </span>
              ))}
            </div>
          </div>
        </div>
      </div>

      {/* Full-Width Site & Asset Health Table (mirrors SSC Active Project Health) */}
      <div className="glass-panel rounded-[14px] overflow-hidden">
        <div className="px-6 py-4 border-b border-[var(--border-light)] flex items-center justify-between gap-3">
          <h2 className="text-[13px] font-bold uppercase tracking-[0.05em] text-[var(--text-primary)] font-display m-0">
            Active Site Health
          </h2>
          <button
            type="button"
            onClick={() => navigate('/stores/warehouses')}
            className="inline-flex items-center gap-1 text-[11px] font-bold uppercase tracking-[0.05em] text-[var(--accent-orange)] hover:opacity-80 bg-transparent border-0 cursor-pointer"
          >
            <span>View All Sites</span>
            <ChevronRight size={14} />
          </button>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-start">
            <thead>
              <tr className="border-b border-[var(--border-light)] bg-[#f8fafc] dark:bg-white/[0.02] text-[10.5px] font-semibold uppercase tracking-[0.05em] text-[var(--text-muted)]">
                <th className="py-3 px-6 text-start">Site Name</th>
                <th className="py-3 px-4 text-start">Status</th>
                <th className="py-3 px-4 text-start">Retention</th>
                <th className="py-3 px-4 text-end">Assets</th>
                <th className="py-3 px-4 text-end">Value (SAR)</th>
                <th className="py-3 px-4 text-end">Book Value</th>
                <th className="py-3 px-6 text-end">Alerts</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--border-light)] text-[13px]">
              {siteRows.slice(0, 8).map((s) => {
                const retentionPct = s.cost > 0 ? Math.round((s.nbv / s.cost) * 100) : 0;
                return (
                  <tr
                    key={s.id}
                    onClick={() => navigate(`/stores/warehouses/${s.id}`)}
                    className="cursor-pointer transition-colors hover:bg-[#f8fafc] dark:hover:bg-white/[0.03]"
                  >
                    <td className="py-3.5 px-6">
                      <div className="font-semibold text-[var(--text-primary)]">{s.name}</div>
                      <div className="text-[10.5px] font-mono text-[var(--text-muted)]">{s.code}</div>
                    </td>
                    <td className="py-3.5 px-4">
                      <span
                        className={`inline-block px-2 py-0.5 rounded-[4px] border text-[10px] font-bold uppercase tracking-[0.04em] ${
                          s.isActive
                            ? 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border-emerald-500/20'
                            : 'bg-slate-500/10 text-slate-500 border-slate-500/20'
                        }`}
                      >
                        {s.isActive ? 'Active' : 'Inactive'}
                      </span>
                    </td>
                    <td className="py-3.5 px-4">
                      <div className="flex items-center gap-2 min-w-[100px]">
                        <div className="h-1.5 flex-1 rounded-full bg-slate-200/80 dark:bg-white/10 overflow-hidden">
                          <div
                            className="h-full rounded-full bg-[#f97316]"
                            style={{ width: `${retentionPct}%` }}
                          />
                        </div>
                        <span className="text-[10.5px] font-mono text-[var(--text-muted)] w-8 text-end">
                          {retentionPct}%
                        </span>
                      </div>
                    </td>
                    <td className="py-3.5 px-4 text-end font-mono font-semibold text-[var(--text-primary)]">
                      {s.count.toLocaleString()}
                    </td>
                    <td className="py-3.5 px-4 text-end font-mono font-semibold text-[var(--text-primary)]">
                      {formatSar(s.cost)}
                    </td>
                    <td className="py-3.5 px-4 text-end font-mono text-[var(--text-secondary)]">
                      {formatSar(s.nbv)}
                    </td>
                    <td className="py-3.5 px-6 text-end">
                      {s.alerts > 0 ? (
                        <span className="inline-block px-2 py-0.5 rounded-[4px] bg-amber-500/10 text-amber-600 dark:text-amber-400 border border-amber-500/25 text-[10px] font-bold font-mono">
                          {s.alerts}
                        </span>
                      ) : (
                        <span className="text-xs font-mono text-[var(--text-muted)]">—</span>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {/* Subtle Bottom Row: Pending Approvals + Recent Activity */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <div className="lg:col-span-7 glass-panel rounded-[14px] overflow-hidden">
          <div className="px-6 py-4 border-b border-[var(--border-light)] flex items-center justify-between gap-3">
            <h2 className="text-[13px] font-bold uppercase tracking-[0.05em] text-[var(--text-primary)] font-display m-0">
              Pending Approvals
            </h2>
            <button
              type="button"
              onClick={() => navigate('/requests/queue')}
              className="inline-flex items-center gap-1 text-[11px] font-bold uppercase tracking-[0.05em] text-[var(--accent-orange)] hover:opacity-80 bg-transparent border-0 cursor-pointer"
            >
              <span>View All Requests</span>
              <ChevronRight size={14} />
            </button>
          </div>
          <div className="divide-y divide-[var(--border-light)]">
            {pendingPreview.length === 0 ? (
              <div className="px-6 py-8 text-center text-xs text-[var(--text-muted)]">
                All caught up — no requests waiting for approval.
              </div>
            ) : (
              pendingPreview.map((item) => (
                <div
                  key={item.id}
                  onClick={() => navigate('/requests/queue')}
                  className="px-6 py-3.5 flex items-center justify-between gap-4 cursor-pointer hover:bg-[#f8fafc] dark:hover:bg-white/[0.03] transition-colors"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="font-mono text-xs font-bold text-[var(--accent-orange)]">
                        {item.refNo}
                      </span>
                      <span className="text-[10px] font-semibold uppercase tracking-[0.04em] text-[var(--text-muted)]">
                        {item.type}
                      </span>
                    </div>
                    <div className="text-xs text-[var(--text-secondary)] truncate mt-0.5">
                      {item.label}
                    </div>
                  </div>
                  <span className="font-mono text-xs font-semibold text-[var(--text-primary)] whitespace-nowrap shrink-0">
                    {formatSar(item.value)}
                  </span>
                </div>
              ))
            )}
          </div>
        </div>

        <div className="lg:col-span-5 glass-panel rounded-[14px] overflow-hidden">
          <div className="px-6 py-4 border-b border-[var(--border-light)] flex items-center justify-between gap-3">
            <h2 className="text-[13px] font-bold uppercase tracking-[0.05em] text-[var(--text-primary)] font-display m-0">
              Recent Activity
            </h2>
            <span className="text-[10.5px] font-mono text-[var(--text-muted)]">Latest 4</span>
          </div>
          <div className="divide-y divide-[var(--border-light)]">
            {data.activityLogs.slice(0, 4).map((log) => (
              <div key={log.id} className="px-6 py-3.5 flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <div className="text-xs font-medium text-[var(--text-primary)] truncate">
                    {log.summary}
                  </div>
                  <div className="text-[10.5px] text-[var(--text-muted)] mt-0.5">
                    {log.performed_by}
                  </div>
                </div>
                <span className="text-[10px] font-mono text-[var(--text-muted)] shrink-0">
                  {new Date(log.created_at).toLocaleDateString()}
                </span>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
};

export default DashboardPage;
