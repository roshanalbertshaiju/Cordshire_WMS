import React, { useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import * as XLSX from 'xlsx';
import { Download, BookOpen, Search } from 'lucide-react';
import { useAssetHub } from '../../store/assetHubStore';
import { DataTable, Column } from '../common/DataTable';
import { StockLedgerEntry, StockLedgerType } from '../../types/assetHub';
import { formatSar } from '../../lib/depreciation';

const TYPE_STYLES: Record<StockLedgerType, string> = {
  GRN_IN: 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 border-emerald-500/30',
  GRN_REVERSAL: 'bg-rose-500/15 text-rose-600 dark:text-rose-400 border-rose-500/30',
  MIR_OUT: 'bg-orange-500/15 text-orange-600 dark:text-orange-400 border-orange-500/30',
  MIR_RETURN: 'bg-sky-500/15 text-sky-600 dark:text-sky-400 border-sky-500/30',
  STO_OUT: 'bg-amber-500/15 text-amber-600 dark:text-amber-400 border-amber-500/30',
  STO_IN: 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 border-emerald-500/30',
  STO_CANCEL: 'bg-slate-500/15 text-slate-600 dark:text-slate-300 border-slate-500/30',
  ADJUSTMENT: 'bg-purple-500/15 text-purple-600 dark:text-purple-400 border-purple-500/30',
  OPENING_BALANCE: 'bg-sky-500/15 text-sky-600 dark:text-sky-400 border-sky-500/30',
};

export const StockCardView: React.FC = () => {
  const { data } = useAssetHub();
  const [searchParams] = useSearchParams();

  const [whFilter, setWhFilter] = useState<string>(searchParams.get('warehouseId') || 'all');
  const [skuFilter, setSkuFilter] = useState<string>(searchParams.get('sku') || 'all');
  const [typeFilter, setTypeFilter] = useState<string>('all');
  const [query, setQuery] = useState<string>('');

  const whMap = useMemo(() => new Map(data.warehouses.map((w) => [w.id, w])), [data.warehouses]);

  const rows = useMemo(() => {
    const q = query.trim().toLowerCase();
    return (data.stockLedger || []).filter((e) => {
      if (whFilter !== 'all' && e.warehouse_id !== whFilter) return false;
      if (skuFilter !== 'all' && e.sku !== skuFilter) return false;
      if (typeFilter !== 'all' && e.transaction_type !== typeFilter) return false;
      if (!q) return true;
      return (
        e.ref_no.toLowerCase().includes(q) ||
        e.sku.toLowerCase().includes(q) ||
        e.item_name.toLowerCase().includes(q) ||
        e.performed_by.toLowerCase().includes(q) ||
        (e.notes || '').toLowerCase().includes(q)
      );
    });
  }, [data.stockLedger, whFilter, skuFilter, typeFilter, query]);

  const exportExcel = () => {
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(
      wb,
      XLSX.utils.json_to_sheet(
        rows.map((e) => ({
          'Date / Time': e.created_at.slice(0, 19).replace('T', ' '),
          'Ref #': e.ref_no,
          Type: e.transaction_type,
          Warehouse: whMap.get(e.warehouse_id)?.code || e.warehouse_id,
          SKU: e.sku,
          Item: e.item_name,
          Delta: e.delta_qty,
          'Balance After': e.balance_after,
          'Unit Cost (SAR)': e.unit_cost,
          'Lot #': e.lot_number || '',
          'Performed By': e.performed_by,
          Notes: e.notes || '',
        }))
      ),
      'Stock Card'
    );
    XLSX.writeFile(wb, `RUWA_Stock_Card_${new Date().toISOString().slice(0, 10)}.xlsx`);
  };

  const columns: Column<StockLedgerEntry>[] = [
    {
      key: 'date',
      header: 'Date / Time',
      sortValue: (e) => e.created_at,
      render: (e) => (
        <span className="font-mono text-[11px] text-[var(--text-secondary)]">
          {e.created_at.slice(0, 16).replace('T', ' ')}
        </span>
      ),
    },
    {
      key: 'ref',
      header: 'Ref #',
      sortValue: (e) => e.ref_no,
      render: (e) => <span className="font-mono font-bold text-orange-500">{e.ref_no}</span>,
    },
    {
      key: 'type',
      header: 'Type',
      sortValue: (e) => e.transaction_type,
      render: (e) => (
        <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold border ${TYPE_STYLES[e.transaction_type]}`}>
          {e.transaction_type}
        </span>
      ),
    },
    {
      key: 'wh',
      header: 'Warehouse',
      sortValue: (e) => whMap.get(e.warehouse_id)?.code || e.warehouse_id,
      render: (e) => (
        <span className="font-mono text-xs font-semibold">
          {whMap.get(e.warehouse_id)?.code || e.warehouse_id}
        </span>
      ),
    },
    {
      key: 'sku',
      header: 'SKU & Item',
      sortValue: (e) => e.sku,
      render: (e) => (
        <div className="min-w-0">
          <div className="font-mono text-xs font-bold text-[var(--text-primary)]">{e.sku}</div>
          <div className="text-[11px] text-[var(--text-secondary)] truncate max-w-[200px]">{e.item_name}</div>
        </div>
      ),
    },
    {
      key: 'delta',
      header: 'Delta',
      sortValue: (e) => e.delta_qty,
      render: (e) => (
        <span
          className={`font-mono font-bold text-xs ${
            e.delta_qty >= 0 ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400'
          }`}
        >
          {e.delta_qty >= 0 ? `+${e.delta_qty}` : e.delta_qty}
        </span>
      ),
    },
    {
      key: 'bal',
      header: 'Balance',
      sortValue: (e) => e.balance_after,
      render: (e) => <span className="font-mono text-xs font-semibold">{e.balance_after}</span>,
    },
    {
      key: 'cost',
      header: 'Unit Cost',
      sortValue: (e) => e.unit_cost,
      render: (e) => <span className="font-mono text-xs">{formatSar(e.unit_cost)}</span>,
    },
    {
      key: 'lot',
      header: 'Lot #',
      render: (e) => <span className="font-mono text-[11px] text-[var(--text-secondary)]">{e.lot_number || '—'}</span>,
    },
    {
      key: 'by',
      header: 'Performed By',
      render: (e) => <span className="text-xs">{e.performed_by}</span>,
    },
  ];

  return (
    <div className="space-y-4">
      <div className="glass-panel rounded-[12px] p-3.5 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2.5 flex-1">
          <div className="relative min-w-[200px] flex-1 max-w-xs">
            <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search ref #, SKU, actor, notes..."
              className="w-full pl-8 pr-3 py-1.5 rounded-lg border border-wms-border-subtle bg-transparent text-xs"
            />
          </div>
          <select
            value={whFilter}
            onChange={(e) => setWhFilter(e.target.value)}
            className="px-2.5 py-1.5 rounded-lg border border-wms-border-subtle bg-white dark:bg-slate-900 text-xs"
          >
            <option value="all">All Warehouses</option>
            {data.warehouses.map((w) => (
              <option key={w.id} value={w.id}>
                {w.code} — {w.name}
              </option>
            ))}
          </select>
          <select
            value={skuFilter}
            onChange={(e) => setSkuFilter(e.target.value)}
            className="px-2.5 py-1.5 rounded-lg border border-wms-border-subtle bg-white dark:bg-slate-900 text-xs"
          >
            <option value="all">All SKUs</option>
            {data.consumableItems.map((i) => (
              <option key={i.id} value={i.sku}>
                {i.sku} — {i.name}
              </option>
            ))}
          </select>
          <select
            value={typeFilter}
            onChange={(e) => setTypeFilter(e.target.value)}
            className="px-2.5 py-1.5 rounded-lg border border-wms-border-subtle bg-white dark:bg-slate-900 text-xs"
          >
            <option value="all">All Types</option>
            {(Object.keys(TYPE_STYLES) as StockLedgerType[]).map((t) => (
              <option key={t} value={t}>
                {t}
              </option>
            ))}
          </select>
        </div>

        <button type="button" onClick={exportExcel} className="glass-button-secondary">
          <Download size={14} /> Export Stock Card
        </button>
      </div>

      {rows.length === 0 ? (
        <div className="glass-panel rounded-[12px] p-10 text-center space-y-2">
          <BookOpen size={28} className="mx-auto text-slate-400" />
          <div className="text-sm font-semibold text-[var(--text-primary)]">No Stock Card entries match filters</div>
          <div className="text-xs text-[var(--text-secondary)]">
            Adjust filters or post a GRN, MIR, Stock Transfer, or Cycle Count adjustment to record movements.
          </div>
        </div>
      ) : (
        <DataTable data={rows} columns={columns} keyExtractor={(e) => e.id} pageSize={15} />
      )}
    </div>
  );
};

export default StockCardView;
