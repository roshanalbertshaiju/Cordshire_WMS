import React, { useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  LayoutDashboard,
  Boxes,
  DollarSign,
  TrendingDown,
  Truck,
  ShieldAlert,
  PackageOpen,
  Activity,
  AlertTriangle,
  ArrowRight,
  Sparkles,
  TrendingUp,
} from 'lucide-react';
import { useAssetHub } from '../store/assetHubStore';
import { useWarehouseScope } from '../context/WarehouseContext';
import { useLanguage } from '../context/LanguageContext';
import { PageHeader } from '../components/common/PageHeader';
import { StatCard } from '../components/common/StatCard';
import { calculateDepreciation, formatSar, getComplianceDelta } from '../lib/depreciation';

export const DashboardPage: React.FC = () => {
  const { data } = useAssetHub();
  const { selectedWarehouseId } = useWarehouseScope();
  const { lang, t } = useLanguage();
  const navigate = useNavigate();

  const scopedAssets = useMemo(
    () =>
      selectedWarehouseId === 'ALL'
        ? data.assets
        : data.assets.filter((a) => a.warehouse_id === selectedWarehouseId),
    [data.assets, selectedWarehouseId]
  );

  const metrics = useMemo(() => {
    let totalCost = 0;
    let totalNbv = 0;
    let totalAnnualDep = 0;
    let totalSalvage = 0;
    let bulkUnits = 0;
    let serializedCount = 0;
    let underMaint = 0;
    let inTransit = 0;
    let complianceIssues = 0;

    for (const a of scopedAssets) {
      if (a.status === 'DISPOSED') continue;
      const dep = calculateDepreciation(a);
      totalCost += dep.cost;
      totalNbv += dep.netBookValue;
      totalAnnualDep += dep.annualDepreciation;
      totalSalvage += dep.salvageValue;
      if (a.tracking_type === 'bulk') bulkUnits += a.quantity;
      else serializedCount += 1;
      if (a.status === 'UNDER_MAINTENANCE') underMaint += 1;
      if (a.status === 'IN_TRANSIT') inTransit += 1;

      const certs = [a.istimara_expiry, a.fahas_expiry, a.insurance_expiry, a.third_party_cert_expiry];
      if (
        certs.some((c) => {
          const st = getComplianceDelta(c).status;
          return st === 'expired' || st === 'expiring_soon';
        })
      ) {
        complianceIssues += 1;
      }
    }

    const activeTransfers = data.transfers.filter(
      (tr) =>
        (tr.status === 'requested' || tr.status === 'in_transit') &&
        (selectedWarehouseId === 'ALL' ||
          tr.from_warehouse_id === selectedWarehouseId ||
          tr.to_warehouse_id === selectedWarehouseId)
    ).length;

    const activeStockTransfers = (data.stockTransfers || []).filter(
      (tr) =>
        (tr.status === 'requested' || tr.status === 'in_transit') &&
        (selectedWarehouseId === 'ALL' ||
          tr.from_warehouse_id === selectedWarehouseId ||
          tr.to_warehouse_id === selectedWarehouseId)
    ).length;

    const consumableValuation = data.consumableStock.reduce((sum, stk) => {
      if (selectedWarehouseId !== 'ALL' && stk.warehouse_id !== selectedWarehouseId) return sum;
      const item = data.consumableItems.find((i) => i.id === stk.item_id);
      return sum + stk.qty_on_hand * (item?.unit_cost || 0);
    }, 0);

    const lowStockAlerts = data.consumableStock.filter((stk) => {
      if (selectedWarehouseId !== 'ALL' && stk.warehouse_id !== selectedWarehouseId) return false;
      const item = data.consumableItems.find((i) => i.id === stk.item_id);
      return item ? stk.qty_on_hand <= item.reorder_level : false;
    });

    const nbvForecast = [0, 1, 2, 3, 4].map((yr) => {
      const projected = Math.max(totalSalvage, Math.round(totalNbv - totalAnnualDep * yr));
      return { yearLabel: yr === 0 ? 'Current' : `+${yr} Yr`, nbv: projected };
    });

    return {
      totalRecords: scopedAssets.length,
      serializedCount,
      bulkUnits,
      totalCost,
      totalNbv,
      underMaint,
      inTransit: inTransit + activeStockTransfers || activeTransfers + activeStockTransfers,
      activeAssetTransfers: activeTransfers,
      activeStockTransfers,
      consumableValuation,
      complianceIssues,
      lowStockAlerts,
      nbvForecast,
    };
  }, [scopedAssets, data.transfers, data.stockTransfers, data.consumableStock, data.consumableItems, selectedWarehouseId]);

  const siteValuation = useMemo(() => {
    const map = new Map<string, { id: string; code: string; name: string; count: number; cost: number }>();
    for (const w of data.warehouses) {
      map.set(w.id, {
        id: w.id,
        code: w.code,
        name: lang === 'ar' ? w.name_ar : w.name,
        count: 0,
        cost: 0,
      });
    }
    for (const a of data.assets) {
      const entry = map.get(a.warehouse_id);
      if (entry) {
        entry.count += 1;
        entry.cost += Number(a.cost || 0);
      }
    }
    return Array.from(map.values())
      .sort((a, b) => b.cost - a.cost || b.count - a.count)
      .slice(0, 8);
  }, [data.warehouses, data.assets, lang]);

  const maxSiteCost = Math.max(1, ...siteValuation.map((s) => s.cost));
  const maxForecastNbv = Math.max(1, ...metrics.nbvForecast.map((f) => f.nbv));

  const categoryBreakdown = useMemo(() => {
    const map = new Map<string, { category: string; count: number; cost: number }>();
    for (const a of scopedAssets) {
      const cur = map.get(a.category) || { category: a.category, count: 0, cost: 0 };
      cur.count += 1;
      cur.cost += Number(a.cost || 0);
      map.set(a.category, cur);
    }
    return Array.from(map.values()).sort((a, b) => b.count - a.count);
  }, [scopedAssets]);

  const complianceAlertList = useMemo(() => {
    const list: { assetCode: string; desc: string; cert: string; expiry: string; status: 'expired' | 'expiring_soon'; deltaLabel: string }[] = [];
    for (const a of scopedAssets) {
      const checks: [string, string | null][] = [
        ['Istimara', a.istimara_expiry],
        ['Fahas', a.fahas_expiry],
        ['Insurance', a.insurance_expiry],
        ['3rd-Party Cert', a.third_party_cert_expiry],
      ];
      for (const [label, dt] of checks) {
        const d = getComplianceDelta(dt);
        if ((d.status === 'expired' || d.status === 'expiring_soon') && dt) {
          list.push({ assetCode: a.asset_code, desc: a.description, cert: label, expiry: dt, status: d.status, deltaLabel: d.label });
        }
      }
    }
    return list.slice(0, 5);
  }, [scopedAssets]);

  return (
    <div className="space-y-5">
      <PageHeader
        icon={LayoutDashboard}
        title={t('dashTitle')}
        subtitle={t('dashSubtitle')}
        badge={`${metrics.totalRecords.toLocaleString()} ASSETS`}
        actions={
          <div className="flex items-center gap-2 text-[11px] font-mono px-3 py-1.5 rounded-lg bg-emerald-500/10 border border-emerald-500/25 text-emerald-600 dark:text-emerald-400">
            <Sparkles size={13} />
            <span>
              {data.migrationSummary.sheetsProcessed} Sheets Cleansed •{' '}
              {data.migrationSummary.hygieneFixes.mergedCellsForwardFilled +
                data.migrationSummary.hygieneFixes.corruptTokensSanitized}{' '}
              Auto-Fixes
            </span>
          </div>
        }
      />

      {/* KPI Row */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
        <StatCard
          label={t('kpiTotalAssets')}
          value={metrics.totalRecords.toLocaleString()}
          sub={`${metrics.serializedCount.toLocaleString()} Serialized • ${metrics.bulkUnits.toLocaleString()} Bulk`}
          icon={Boxes}
          accent="orange"
          onClick={() => navigate('/assets')}
        />
        <StatCard
          label={t('kpiAcquisitionCost')}
          value={formatSar(metrics.totalCost, true)}
          sub="Cleaned RUWA Valuation"
          icon={DollarSign}
          accent="emerald"
          onClick={() => navigate('/reports')}
        />
        <StatCard
          label={t('kpiNetBookValue')}
          value={formatSar(metrics.totalNbv, true)}
          sub="Straight-Line NBV"
          icon={TrendingDown}
          accent="sky"
          onClick={() => navigate('/reports')}
        />
        <StatCard
          label={t('kpiInTransit')}
          value={metrics.inTransit}
          sub={`${metrics.activeAssetTransfers} Asset • ${metrics.activeStockTransfers} Stock (STO)`}
          icon={Truck}
          accent="blue"
          onClick={() => navigate('/stores/transfers')}
        />
        <StatCard
          label={t('kpiMaintCompliance')}
          value={metrics.underMaint + metrics.complianceIssues}
          sub={`${metrics.underMaint} WO • ${metrics.complianceIssues} Cert Alerts`}
          icon={ShieldAlert}
          accent="amber"
          onClick={() => navigate('/maintenance')}
        />
        <StatCard
          label={t('kpiLowStock')}
          value={metrics.lowStockAlerts.length}
          sub={`Below Reorder • Store Val: ${formatSar(metrics.consumableValuation, true)}`}
          icon={PackageOpen}
          accent="rose"
          onClick={() => navigate('/stores/stock')}
        />
      </div>

      {/* Charts Row */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        <div className="lg:col-span-5 glass-panel p-5">
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-[13px] font-bold font-display text-[var(--text-primary)]">{t('siteValuationChart')}</h2>
            <button
              type="button"
              onClick={() => navigate('/warehouses')}
              className="text-xs font-semibold text-orange-500 hover:text-orange-400 flex items-center gap-1"
            >
              <span>14 Sites</span>
              <ArrowRight size={13} />
            </button>
          </div>
          <div className="space-y-2.5">
            {siteValuation.map((site) => {
              const pct = Math.max(4, Math.round((site.cost / maxSiteCost) * 100));
              return (
                <div key={site.id} className="space-y-1">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-semibold text-slate-700 dark:text-slate-200 truncate">
                      <span className="font-mono text-orange-500 me-1.5">{site.code}</span>
                      {site.name}
                    </span>
                    <span className="font-mono text-[11px] text-slate-500 dark:text-slate-400 shrink-0">
                      {site.count} • {formatSar(site.cost, true)}
                    </span>
                  </div>
                  <div className="h-2 w-full rounded-full bg-slate-100 dark:bg-white/5 overflow-hidden">
                    <div
                      className="h-full rounded-full bg-gradient-to-r from-orange-500 to-amber-400 transition-all duration-500"
                      style={{ width: `${pct}%` }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* 5-Year NBV Forecast Curve */}
        <div className="lg:col-span-3 glass-panel p-5 flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between mb-1">
              <h2 className="text-[13px] font-bold font-display text-[var(--text-primary)] flex items-center gap-1.5">
                <TrendingUp size={15} className="text-[var(--accent-cyan)]" />
                <span>5-Year NBV Forecast</span>
              </h2>
            </div>
            <p className="text-[11px] text-[var(--text-secondary)] mb-4">Projected Straight-Line Book Value (SAR)</p>
          </div>

          <div className="flex items-end justify-between gap-2 h-44 pt-4">
            {metrics.nbvForecast.map((pt) => {
              const hPct = Math.max(12, Math.round((pt.nbv / maxForecastNbv) * 100));
              return (
                <div key={pt.yearLabel} className="flex-1 flex flex-col items-center gap-1.5 h-full justify-end">
                  <span className="text-[9.5px] font-mono font-bold text-slate-600 dark:text-slate-300">
                    {formatSar(pt.nbv, true).replace(' SAR', '')}
                  </span>
                  <div
                    className="w-full rounded-t-md bg-gradient-to-t from-sky-600 to-cyan-400 transition-all duration-500"
                    style={{ height: `${hPct}%` }}
                  />
                  <span className="text-[10px] font-mono text-slate-500">{pt.yearLabel}</span>
                </div>
              );
            })}
          </div>
        </div>

        {/* Category Breakdown */}
        <div className="lg:col-span-4 glass-panel p-5">
          <div className="flex items-center justify-between mb-3">
            <h2 className="text-[13px] font-bold font-display text-[var(--text-primary)]">{t('categoryBreakdown')}</h2>
            <span className="text-[11px] font-mono text-[var(--text-muted)]">{scopedAssets.length} items</span>
          </div>
          <div className="space-y-2 max-h-[260px] overflow-y-auto pe-1">
            {categoryBreakdown.map((cat) => {
              const pct = Math.round((cat.count / Math.max(1, scopedAssets.length)) * 100);
              return (
                <div
                  key={cat.category}
                  className="flex items-center justify-between p-2.5 rounded-[8px] bg-slate-50/80 dark:bg-white/[0.02] border border-[var(--border-light)]"
                >
                  <div className="min-w-0">
                    <div className="text-xs font-semibold text-slate-800 dark:text-slate-200 truncate">
                      {cat.category}
                    </div>
                    <div className="text-[10.5px] text-slate-500 font-mono">{formatSar(cat.cost)}</div>
                  </div>
                  <div className="text-end shrink-0 ms-3">
                    <div className="text-sm font-extrabold font-display text-orange-500">{cat.count}</div>
                    <div className="text-[10px] text-slate-500">{pct}%</div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>

      {/* Bottom Row: Actionable Alerts + Live Activity Feed with Diffs */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        <div className="lg:col-span-6 glass-panel p-5">
          <div className="flex items-center justify-between mb-3">
            <h2 className="text-[13px] font-bold font-display text-[var(--text-primary)] flex items-center gap-2">
              <AlertTriangle size={16} className="text-[var(--accent-amber)]" />
              <span>{t('actionableAlerts')}</span>
            </h2>
          </div>
          <div className="space-y-2">
            {complianceAlertList.map((al, i) => (
              <div
                key={`${al.assetCode}-${al.cert}-${i}`}
                onClick={() => navigate('/maintenance')}
                className="flex items-center justify-between p-2.5 rounded-[8px] border border-[var(--border-light)] hover:border-[var(--accent-orange)] cursor-pointer transition-colors"
              >
                <div className="min-w-0">
                  <div className="text-xs font-semibold text-[var(--text-primary)] truncate">
                    <span className="font-mono text-[var(--accent-orange)] me-1.5">{al.assetCode}</span>
                    {al.cert} — {al.desc}
                  </div>
                  <div className="text-[10.5px] text-[var(--text-muted)] font-mono">Expiry: {al.expiry}</div>
                </div>
                <span
                  className={`px-2 py-0.5 rounded-[4px] text-[10px] font-mono font-bold uppercase tracking-[0.04em] border shrink-0 ${
                    al.status === 'expired'
                      ? 'bg-rose-500/10 text-rose-600 dark:text-rose-400 border-rose-500/25'
                      : 'bg-amber-500/10 text-amber-600 dark:text-amber-400 border-amber-500/25'
                  }`}
                >
                  {al.deltaLabel}
                </span>
              </div>
            ))}
            {metrics.lowStockAlerts.slice(0, 4).map((stk) => {
              const item = data.consumableItems.find((i) => i.id === stk.item_id);
              const wh = data.warehouses.find((w) => w.id === stk.warehouse_id);
              if (!item) return null;
              return (
                <div
                  key={stk.id}
                  onClick={() => navigate(`/consumables?restockItemId=${item.id}&whId=${stk.warehouse_id}`)}
                  className="flex items-center justify-between p-2.5 rounded-lg border border-rose-500/20 bg-rose-500/5 hover:border-rose-500/50 cursor-pointer"
                >
                  <div className="min-w-0">
                    <div className="text-xs font-semibold text-slate-800 dark:text-slate-200 truncate">
                      <span className="font-mono text-rose-500 me-1.5">{item.sku}</span>
                      {lang === 'ar' ? item.name_ar : item.name}
                    </div>
                    <div className="text-[10.5px] text-slate-500">
                      {wh?.code} • On hand: <strong>{stk.qty_on_hand}</strong> / Reorder: {item.reorder_level} {item.unit}
                    </div>
                  </div>
                  <span className="px-2 py-0.5 rounded-[4px] text-[10px] font-bold uppercase bg-emerald-600 text-white shrink-0">
                    Restock →
                  </span>
                </div>
              );
            })}
          </div>
        </div>

        {/* Live Activity Feed with Before -> After Diffs */}
        <div className="lg:col-span-6 glass-panel p-5">
          <div className="flex items-center justify-between mb-3">
            <h2 className="text-[13px] font-bold font-display text-[var(--text-primary)] flex items-center gap-2">
              <Activity size={16} className="text-[var(--accent-orange)]" />
              <span>{t('liveActivityFeed')}</span>
            </h2>
            <span className="text-[10.5px] font-mono text-[var(--text-muted)]">{data.activityLogs.length} events</span>
          </div>
          <div className="space-y-2 max-h-[340px] overflow-y-auto pe-1">
            {data.activityLogs.slice(0, 12).map((log) => (
              <div
                key={log.id}
                className="p-2.5 rounded-[8px] bg-slate-50/80 dark:bg-white/[0.02] border border-[var(--border-light)] space-y-1.5"
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="px-1.5 py-0.5 rounded text-[9.5px] font-mono font-bold bg-orange-500/10 text-orange-500">
                        {log.event_type}
                      </span>
                      <span className="text-[10.5px] text-slate-500">{log.performed_by}</span>
                    </div>
                    <p className="text-xs text-slate-700 dark:text-slate-200 mt-1">{log.summary}</p>
                  </div>
                  <span className="text-[10px] font-mono text-slate-400 shrink-0">
                    {new Date(log.created_at).toLocaleDateString()}
                  </span>
                </div>
                {log.diffs && log.diffs.length > 0 && (
                  <div className="flex flex-wrap gap-1.5 pt-0.5">
                    {log.diffs.map((d, idx) => (
                      <span
                        key={idx}
                        className="px-2 py-0.5 rounded bg-white dark:bg-white/5 border border-wms-border-subtle font-mono text-[10px] text-slate-600 dark:text-slate-300"
                      >
                        <strong>{d.field}:</strong> {d.before} → <span className="text-orange-500 font-bold">{d.after}</span>
                      </span>
                    ))}
                  </div>
                )}
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Data Completeness & Tagging Queue */}
      {(() => {
        const missingSerial = scopedAssets.filter((a) => a.tracking_type === 'serialized' && !a.serial_no).length;
        const missingCost = scopedAssets.filter((a) => !a.cost).length;
        const missingDate = scopedAssets.filter((a) => !a.purchase_date).length;
        const genericCustodian = scopedAssets.filter((a) => {
          const c = (a.custodian_name || '').trim().toUpperCase();
          return !c || ['SITE', 'STORE KEEPER', 'STOREKEEPER', 'STORE', 'EMPTY', 'NOBODY', 'EMTY'].includes(c);
        }).length;
        return (
          <div className="glass-panel p-5 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-[13px] font-bold font-display text-[var(--text-primary)]">
                  Data Completeness & Accountability Queue
                </h2>
                <p className="text-[11px] text-[var(--text-secondary)]">
                  Gaps carried over from Excel sheets — resolve during site audits and handovers
                </p>
              </div>
              <button
                type="button"
                onClick={() => navigate('/assets')}
                className="text-xs font-semibold text-[var(--accent-orange)] hover:opacity-80 flex items-center gap-1"
              >
                <span>Open Asset Register</span>
                <ArrowRight size={13} />
              </button>
            </div>
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
              <div className="p-3 rounded-[8px] border border-[var(--border-light)] bg-slate-50/80 dark:bg-white/[0.02]">
                <div className="text-[10px] uppercase tracking-[0.04em] text-[var(--text-secondary)] font-semibold">Missing Serial No.</div>
                <div className="text-lg font-extrabold font-mono text-[var(--accent-amber)] mt-0.5">{missingSerial}</div>
              </div>
              <div className="p-3 rounded-[8px] border border-[var(--border-light)] bg-slate-50/80 dark:bg-white/[0.02]">
                <div className="text-[10px] uppercase tracking-[0.04em] text-[var(--text-secondary)] font-semibold">Unassigned / Generic Custodian</div>
                <div className="text-lg font-extrabold font-mono text-[var(--accent-ruby)] mt-0.5">{genericCustodian}</div>
              </div>
              <div className="p-3 rounded-[8px] border border-[var(--border-light)] bg-slate-50/80 dark:bg-white/[0.02]">
                <div className="text-[10px] uppercase tracking-[0.04em] text-[var(--text-secondary)] font-semibold">Missing Acquisition Cost</div>
                <div className="text-lg font-extrabold font-mono text-[var(--accent-cyan)] mt-0.5">{missingCost}</div>
              </div>
              <div className="p-3 rounded-[8px] border border-[var(--border-light)] bg-slate-50/80 dark:bg-white/[0.02]">
                <div className="text-[10px] uppercase tracking-[0.04em] text-[var(--text-secondary)] font-semibold">Missing Purchase Date</div>
                <div className="text-lg font-extrabold font-mono text-[var(--text-primary)] mt-0.5">{missingDate}</div>
              </div>
            </div>
          </div>
        );
      })()}
    </div>
  );
};

export default DashboardPage;
