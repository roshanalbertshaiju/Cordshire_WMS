import React, { useMemo } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  LayoutDashboard,
  PackageCheck,
  Boxes,
  CheckCircle2,
  Coins,
  AlertTriangle,
  ShoppingCart,
  ClipboardCheck,
  Clock,
  FileDown,
  FileUp,
  ArrowLeftRight,
  ArrowRight,
  Warehouse as WarehouseIcon,
} from 'lucide-react';
import { useAssetHub } from '../store/assetHubStore';
import { PageHeader } from '../components/common/PageHeader';
import { StatCard } from '../components/common/StatCard';
import { formatSar } from '../lib/depreciation';

export const StoresOverviewPage: React.FC = () => {
  const { data } = useAssetHub();
  const navigate = useNavigate();

  const whMap = useMemo(() => new Map(data.warehouses.map((w) => [w.id, w])), [data.warehouses]);
  const supMap = useMemo(() => new Map(data.suppliers.map((s) => [s.id, s])), [data.suppliers]);
  const itemMap = useMemo(() => new Map(data.consumableItems.map((i) => [i.id, i])), [data.consumableItems]);

  const kpis = useMemo(() => {
    const activeSkus = data.consumableItems.filter((i) => i.is_active).length;
    let unitsOnHand = 0;
    let unitsReserved = 0;
    let stockValue = 0;
    let lowStockCount = 0;

    for (const s of data.consumableStock) {
      const item = itemMap.get(s.item_id);
      unitsOnHand += s.qty_on_hand;
      unitsReserved += s.qty_reserved;
      stockValue += s.qty_on_hand * (item?.unit_cost || 0);
      if (item && s.qty_on_hand <= item.reorder_level) {
        lowStockCount += 1;
      }
    }

    const openPos = (data.purchaseOrders || []).filter(
      (po) => po.status === 'approved' || po.status === 'partially_received'
    );
    const openCounts = (data.stockCounts || []).filter(
      (c) => c.status === 'open' || c.status === 'pending_approval'
    ).length;
    const pendingAdj = (data.stockAdjustments || []).filter((a) => a.status === 'pending_approval').length;

    return {
      activeSkus,
      unitsOnHand,
      unitsAvailable: Math.max(0, unitsOnHand - unitsReserved),
      stockValue,
      lowStockCount,
      openPos,
      openCounts,
      pendingAdj,
    };
  }, [data.consumableItems, data.consumableStock, data.purchaseOrders, data.stockCounts, data.stockAdjustments, itemMap]);

  const stockByWarehouse = useMemo(() => {
    const grouped = new Map<string, { skuCount: number; units: number; value: number }>();
    for (const s of data.consumableStock) {
      const item = itemMap.get(s.item_id);
      const cur = grouped.get(s.warehouse_id) || { skuCount: 0, units: 0, value: 0 };
      cur.skuCount += 1;
      cur.units += s.qty_on_hand;
      cur.value += s.qty_on_hand * (item?.unit_cost || 0);
      grouped.set(s.warehouse_id, cur);
    }

    return data.warehouses
      .filter((w) => w.is_active)
      .map((w) => {
        const agg = grouped.get(w.id) || { skuCount: 0, units: 0, value: 0 };
        return { warehouse: w, ...agg };
      })
      .sort((a, b) => b.value - a.value);
  }, [data.warehouses, data.consumableStock, itemMap]);

  const recentLedger = useMemo(() => (data.stockLedger || []).slice(0, 10), [data.stockLedger]);

  return (
    <div className="space-y-5">
      <PageHeader
        icon={LayoutDashboard}
        title="Stores Overview"
        subtitle="Inventory health, open purchase orders to receive, warehouse stock valuation, and live stock movements"
        badge="STORES ERP"
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Link to="/stores/movements?tab=grn&newGrn=1" className="glass-button">
              <FileDown size={14} /> Receive GRN
            </Link>
            <Link to="/stores/movements?tab=mir&newMir=1" className="glass-button-secondary">
              <FileUp size={14} /> Issue MIR
            </Link>
            <Link to="/stores/movements?tab=transfers" className="glass-button-secondary">
              <ArrowLeftRight size={14} /> Stock Transfer
            </Link>
            <Link to="/stores/audits?view=consumables" className="glass-button-secondary">
              <ClipboardCheck size={14} /> Start Cycle Count
            </Link>
          </div>
        }
      />

      {/* 8 KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3.5">
        <StatCard
          label="Active SKUs"
          value={kpis.activeSkus}
          sub="Catalog items enabled"
          icon={PackageCheck}
          accent="sky"
          onClick={() => navigate('/stores/stock')}
        />
        <StatCard
          label="Units On Hand"
          value={kpis.unitsOnHand.toLocaleString()}
          sub="Across all active sites"
          icon={Boxes}
          accent="blue"
        />
        <StatCard
          label="Units Available"
          value={kpis.unitsAvailable.toLocaleString()}
          sub="On hand less MIR reserved"
          icon={CheckCircle2}
          accent="emerald"
        />
        <StatCard
          label="Stock Value"
          value={formatSar(kpis.stockValue)}
          sub="At weighted average cost"
          icon={Coins}
          accent="orange"
        />
        <StatCard
          label="Low Stock Alerts"
          value={kpis.lowStockCount}
          sub="At or below reorder level"
          icon={AlertTriangle}
          accent={kpis.lowStockCount > 0 ? 'rose' : 'emerald'}
          onClick={() => navigate('/stores/stock')}
        />
        <StatCard
          label="Open POs to Receive"
          value={kpis.openPos.length}
          sub="Approved / partial delivery"
          icon={ShoppingCart}
          accent="amber"
          onClick={() => navigate('/stores/movements?tab=grn')}
        />
        <StatCard
          label="Open Cycle Counts"
          value={kpis.openCounts}
          sub="In-progress or awaiting sign-off"
          icon={ClipboardCheck}
          accent="sky"
          onClick={() => navigate('/stores/audits?view=consumables')}
        />
        <StatCard
          label="Pending Adjustments"
          value={kpis.pendingAdj}
          sub="Queued in Requests approvals"
          icon={Clock}
          accent={kpis.pendingAdj > 0 ? 'amber' : 'emerald'}
          onClick={() => navigate('/requests/queue')}
        />
      </div>

      {/* Open Purchase Orders */}
      <div className="glass-panel rounded-[12px] p-4 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-bold text-[var(--text-primary)] m-0">Open Purchase Orders to Receive</h2>
            <p className="text-xs text-[var(--text-secondary)] m-0">
              Select an approved or partially received PO to post a linked Goods Receipt Note (GRN)
            </p>
          </div>
          <Link to="/stores/movements?tab=grn" className="text-xs font-semibold text-orange-500 hover:underline flex items-center gap-1">
            All GRNs <ArrowRight size={13} />
          </Link>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="border-b border-wms-border-subtle text-[10.5px] uppercase tracking-wider text-[var(--text-secondary)]">
                <th className="py-2 pr-3">PO #</th>
                <th className="py-2 pr-3">Supplier</th>
                <th className="py-2 pr-3">Target Site</th>
                <th className="py-2 pr-3">Status</th>
                <th className="py-2 pr-3">Progress</th>
                <th className="py-2 pr-3 text-right">Est. Value</th>
                <th className="py-2 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-wms-border-subtle">
              {kpis.openPos.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-6 text-center text-[var(--text-secondary)]">
                    All purchase orders have been fully received.
                  </td>
                </tr>
              ) : (
                kpis.openPos.map((po) => {
                  const sup = supMap.get(po.supplier_id);
                  const wh = whMap.get(po.warehouse_id);
                  const ordered = po.lines.reduce((s, l) => s + l.ordered_qty, 0);
                  const received = po.lines.reduce((s, l) => s + l.received_qty, 0);
                  const estVal = po.lines.reduce((s, l) => s + (l.ordered_qty - l.received_qty) * l.unit_cost, 0);
                  return (
                    <tr key={po.id} className="hover:bg-slate-50/70 dark:hover:bg-white/[0.02]">
                      <td className="py-2.5 pr-3 font-mono font-bold text-orange-500">{po.po_no}</td>
                      <td className="py-2.5 pr-3 font-medium">{sup?.name || po.supplier_id}</td>
                      <td className="py-2.5 pr-3 font-mono text-[11px]">{wh?.code || po.warehouse_id}</td>
                      <td className="py-2.5 pr-3">
                        <span
                          className={`px-2 py-0.5 rounded-full text-[10px] font-bold uppercase ${
                            po.status === 'partially_received'
                              ? 'bg-amber-500/15 text-amber-600 dark:text-amber-400'
                              : 'bg-sky-500/15 text-sky-600 dark:text-sky-400'
                          }`}
                        >
                          {po.status.replace('_', ' ')}
                        </span>
                      </td>
                      <td className="py-2.5 pr-3 font-mono">
                        {received} / {ordered} units
                      </td>
                      <td className="py-2.5 pr-3 text-right font-mono font-semibold">{formatSar(estVal)}</td>
                      <td className="py-2.5 text-right">
                        <button
                          type="button"
                          onClick={() => navigate(`/stores/movements?tab=grn&poId=${po.id}`)}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-orange-500 hover:bg-orange-600 text-white text-[11px] font-semibold"
                        >
                          <FileDown size={12} /> Receive PO
                        </button>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* 2-Column Bottom Summary */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {/* Stock by Warehouse */}
        <div className="glass-panel rounded-[12px] p-4 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-bold text-[var(--text-primary)] m-0 flex items-center gap-1.5">
                <WarehouseIcon size={15} className="text-orange-500" /> Stock by Warehouse
              </h2>
              <p className="text-xs text-[var(--text-secondary)] m-0">Click any site to open its dedicated store cockpit</p>
            </div>
            <Link to="/stores/warehouses" className="text-xs font-semibold text-orange-500 hover:underline flex items-center gap-1">
              All Sites <ArrowRight size={13} />
            </Link>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-wms-border-subtle text-[10.5px] uppercase tracking-wider text-[var(--text-secondary)]">
                  <th className="py-2 pr-2">Site</th>
                  <th className="py-2 pr-2">Type</th>
                  <th className="py-2 pr-2 text-right">SKUs</th>
                  <th className="py-2 pr-2 text-right">Units</th>
                  <th className="py-2 text-right">Value</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-wms-border-subtle">
                {stockByWarehouse.slice(0, 8).map((row) => (
                  <tr
                    key={row.warehouse.id}
                    onClick={() => navigate(`/stores/warehouses/${row.warehouse.id}`)}
                    className="cursor-pointer hover:bg-slate-50/70 dark:hover:bg-white/[0.02]"
                  >
                    <td className="py-2 pr-2">
                      <span className="font-mono font-bold text-orange-500 mr-1.5">{row.warehouse.code}</span>
                      <span className="text-[var(--text-primary)] font-medium">{row.warehouse.name}</span>
                    </td>
                    <td className="py-2 pr-2 text-[11px] text-[var(--text-secondary)] capitalize">
                      {row.warehouse.location_type.replace('_', ' ')}
                    </td>
                    <td className="py-2 pr-2 text-right font-mono">{row.skuCount}</td>
                    <td className="py-2 pr-2 text-right font-mono font-semibold">{row.units.toLocaleString()}</td>
                    <td className="py-2 text-right font-mono font-semibold">{formatSar(row.value)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        {/* Recent Stock Movements */}
        <div className="glass-panel rounded-[12px] p-4 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-bold text-[var(--text-primary)] m-0">Recent Stock Movements</h2>
              <p className="text-xs text-[var(--text-secondary)] m-0">Latest 10 entries from the chronological Stock Card</p>
            </div>
            <Link to="/stores/movements?tab=ledger" className="text-xs font-semibold text-orange-500 hover:underline flex items-center gap-1">
              View Full Stock Card <ArrowRight size={13} />
            </Link>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-wms-border-subtle text-[10.5px] uppercase tracking-wider text-[var(--text-secondary)]">
                  <th className="py-2 pr-2">Date</th>
                  <th className="py-2 pr-2">Type</th>
                  <th className="py-2 pr-2">Site</th>
                  <th className="py-2 pr-2">SKU</th>
                  <th className="py-2 pr-2 text-right">Delta</th>
                  <th className="py-2 text-right">Bal</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-wms-border-subtle">
                {recentLedger.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="py-6 text-center text-[var(--text-secondary)]">
                      No stock ledger movements recorded yet.
                    </td>
                  </tr>
                ) : (
                  recentLedger.map((entry) => (
                    <tr key={entry.id} className="hover:bg-slate-50/70 dark:hover:bg-white/[0.02]">
                      <td className="py-2 pr-2 font-mono text-[11px] text-[var(--text-secondary)]">
                        {entry.created_at.slice(0, 10)}
                      </td>
                      <td className="py-2 pr-2">
                        <span className="px-1.5 py-0.5 rounded text-[10px] font-bold bg-slate-100 dark:bg-white/10">
                          {entry.transaction_type}
                        </span>
                      </td>
                      <td className="py-2 pr-2 font-mono text-[11px]">
                        {whMap.get(entry.warehouse_id)?.code || entry.warehouse_id}
                      </td>
                      <td className="py-2 pr-2 font-mono font-semibold">{entry.sku}</td>
                      <td
                        className={`py-2 pr-2 text-right font-mono font-bold ${
                          entry.delta_qty >= 0 ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400'
                        }`}
                      >
                        {entry.delta_qty >= 0 ? `+${entry.delta_qty}` : entry.delta_qty}
                      </td>
                      <td className="py-2 text-right font-mono">{entry.balance_after}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </div>
  );
};

export default StoresOverviewPage;
