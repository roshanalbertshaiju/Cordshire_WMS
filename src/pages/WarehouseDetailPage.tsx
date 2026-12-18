import React, { useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowLeft,
  ArrowLeftRight,
  Boxes,
  CheckCircle2,
  ClipboardCheck,
  Coins,
  Edit3,
  FileDown,
  FileUp,
  MapPin,
  PackageCheck,
  PackageOpen,
  Printer,
  RefreshCw,
  SlidersHorizontal,
  Truck,
  User,
  Warehouse as WarehouseIcon,
} from 'lucide-react';
import { useAssetHub } from '../store/assetHubStore';
import { useLanguage } from '../context/LanguageContext';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { StatCard } from '../components/common/StatCard';
import { DataTable, Column } from '../components/common/DataTable';
import { StatusBadge } from '../components/common/StatusBadge';
import { Modal } from '../components/common/Modal';
import {
  IssueMirModal,
  PrintableStoreDoc,
  ReceiveGrnModal,
  ReceiveTransferModal,
  StockTransferModal,
  StoreDocumentPrintModal,
} from '../components/stores/StoreModals';
import { formatSar } from '../lib/depreciation';
import {
  Asset,
  GoodsReceiptNote,
  LocationType,
  MaterialIssueRequest,
  StockAdjustmentReason,
  StockTransfer,
} from '../types/assetHub';

type WorkspaceTab = 'stock' | 'transfers' | 'grn' | 'mir' | 'assets';

interface ScopedStockRow {
  id: string;
  itemId: string;
  sku: string;
  name: string;
  category: string;
  unit: string;
  bin: string;
  qtyOnHand: number;
  qtyReserved: number;
  available: number;
  reorderLevel: number;
  unitCost: number;
  totalValue: number;
  isLow: boolean;
}

function getWorkspaceRoleLabel(type: LocationType): string {
  switch (type) {
    case 'warehouse':
      return 'Central Warehouse (Hub)';
    case 'project_site':
      return 'Project Site Store';
    case 'head_office':
      return 'Head Office';
    case 'accommodation':
      return 'Accommodation';
  }
}

export const WarehouseDetailPage: React.FC = () => {
  const { warehouseId } = useParams<{ warehouseId: string }>();
  const navigate = useNavigate();
  const {
    data,
    postGrn,
    reverseGrn,
    approveMir,
    issueMir,
    returnMir,
    dispatchStockTransfer,
    cancelStockTransfer,
    updateStockBin,
    recordStockAdjustment,
  } = useAssetHub();
  const { lang, t } = useLanguage();
  const { currentUser, canManageConsumables, canApproveRequests, canAccessWarehouse } = useAuth();
  const { showToast } = useToast();

  const [tab, setTab] = useState<WorkspaceTab>('stock');

  // Shared modals state
  const [grnOpen, setGrnOpen] = useState(false);
  const [grnPrefillItem, setGrnPrefillItem] = useState<string | undefined>(undefined);
  const [trfOpen, setTrfOpen] = useState(false);
  const [trfDir, setTrfDir] = useState<'out' | 'in'>('out');
  const [trfCounterparty, setTrfCounterparty] = useState<string | undefined>(undefined);
  const [trfPrefillItem, setTrfPrefillItem] = useState<string | undefined>(undefined);
  const [mirOpen, setMirOpen] = useState(false);
  const [receivingTransfer, setReceivingTransfer] = useState<StockTransfer | null>(null);
  const [printDoc, setPrintDoc] = useState<PrintableStoreDoc | null>(null);

  // Bin edit modal state
  const [binEditRow, setBinEditRow] = useState<{ id: string; sku: string; bin: string } | null>(null);
  const [binDraft, setBinDraft] = useState('');

  // Stock adjustment modal state
  const [adjOpen, setAdjOpen] = useState(false);
  const [adjItemId, setAdjItemId] = useState(data.consumableItems[0]?.id || '');
  const [adjCounted, setAdjCounted] = useState(0);
  const [adjReason, setAdjReason] = useState<StockAdjustmentReason>('cycle_count');
  const [adjNotes, setAdjNotes] = useState('');

  const warehouse = useMemo(
    () => data.warehouses.find((w) => w.id === warehouseId) || null,
    [data.warehouses, warehouseId]
  );

  const whMap = useMemo(() => new Map(data.warehouses.map((w) => [w.id, w])), [data.warehouses]);
  const supMap = useMemo(() => new Map(data.suppliers.map((s) => [s.id, s])), [data.suppliers]);
  const itemMap = useMemo(
    () => new Map(data.consumableItems.map((i) => [i.id, i])),
    [data.consumableItems]
  );

  const centralHubs = useMemo(
    () => data.warehouses.filter((w) => w.location_type === 'warehouse' && w.is_active),
    [data.warehouses]
  );

  const hasSiteAccess = warehouse ? canAccessWarehouse(warehouse.id) : false;
  const canWriteHere = canManageConsumables && hasSiteAccess;
  const requireMirApproval = data.governanceSettings?.require_mir_approval ?? true;

  const stockRows: ScopedStockRow[] = useMemo(() => {
    if (!warehouse) return [];
    return data.consumableStock
      .filter((s) => s.warehouse_id === warehouse.id)
      .map((s) => {
        const item = itemMap.get(s.item_id);
        const unitCost = item?.unit_cost || 0;
        const reorderLevel = item?.reorder_level || 0;
        const available = Math.max(0, s.qty_on_hand - s.qty_reserved);
        return {
          id: s.id,
          itemId: s.item_id,
          sku: item?.sku || 'SKU',
          name: item ? (lang === 'ar' ? item.name_ar : item.name) : 'Consumable',
          category: item?.category || 'General',
          unit: item?.unit || 'PCS',
          bin: s.bin_location || 'MAIN',
          qtyOnHand: s.qty_on_hand,
          qtyReserved: s.qty_reserved,
          available,
          reorderLevel,
          unitCost,
          totalValue: s.qty_on_hand * unitCost,
          isLow: s.qty_on_hand <= reorderLevel,
        };
      });
  }, [warehouse, data.consumableStock, itemMap, lang]);

  const scopedTransfers = useMemo(() => {
    if (!warehouse) return [];
    return (data.stockTransfers || []).filter(
      (tr) => tr.from_warehouse_id === warehouse.id || tr.to_warehouse_id === warehouse.id
    );
  }, [warehouse, data.stockTransfers]);

  const scopedGrns = useMemo(() => {
    if (!warehouse) return [];
    return data.grns.filter((g) => g.warehouse_id === warehouse.id);
  }, [warehouse, data.grns]);

  const scopedMirs = useMemo(() => {
    if (!warehouse) return [];
    return data.mirs.filter((m) => m.warehouse_id === warehouse.id);
  }, [warehouse, data.mirs]);

  const siteAssets = useMemo(() => {
    if (!warehouse) return [];
    return data.assets.filter((a) => a.warehouse_id === warehouse.id && a.status !== 'DISPOSED');
  }, [warehouse, data.assets]);

  const siteAudits = useMemo(() => {
    if (!warehouse) return [];
    return (data.siteAudits || []).filter((a) => a.warehouse_id === warehouse.id);
  }, [warehouse, data.siteAudits]);

  const kpis = useMemo(() => {
    const totalUnits = stockRows.reduce((s, r) => s + r.qtyOnHand, 0);
    const stockValuation = stockRows.reduce((s, r) => s + r.totalValue, 0);
    const lowStockCount = stockRows.filter((r) => r.isLow).length;
    const activeTransfers = scopedTransfers.filter(
      (tr) => tr.status === 'requested' || tr.status === 'in_transit'
    );
    const incomingCount = activeTransfers.filter((tr) => tr.to_warehouse_id === warehouse?.id).length;
    const outgoingCount = activeTransfers.filter((tr) => tr.from_warehouse_id === warehouse?.id).length;
    const assetValuation = siteAssets.reduce((s, a) => s + Number(a.cost || 0), 0);
    return {
      skuCount: stockRows.length,
      totalUnits,
      stockValuation,
      lowStockCount,
      activeTransfersCount: activeTransfers.length,
      incomingCount,
      outgoingCount,
      assetValuation,
    };
  }, [stockRows, scopedTransfers, siteAssets, warehouse?.id]);

  if (!warehouse) {
    return (
      <div className="glass-panel p-10 text-center space-y-4">
        <WarehouseIcon size={36} className="mx-auto text-slate-400" />
        <div>
          <h2 className="text-lg font-bold text-slate-900 dark:text-white">Location Not Found</h2>
          <p className="text-xs text-slate-500 mt-1">
            The requested warehouse or project site could not be found.
          </p>
        </div>
        <button
          type="button"
          onClick={() => navigate('/stores/warehouses')}
          className="glass-button mx-auto"
        >
          <ArrowLeft size={14} /> Back to Warehouses & Sites
        </button>
      </div>
    );
  }

  const findHubWithStock = (itemId: string) => {
    for (const hub of centralHubs) {
      if (hub.id === warehouse.id) continue;
      const stk = data.consumableStock.find((s) => s.item_id === itemId && s.warehouse_id === hub.id);
      if (stk && stk.qty_on_hand - stk.qty_reserved > 0) return hub;
    }
    return null;
  };

  const openGrnModal = (itemId?: string) => {
    setGrnPrefillItem(itemId);
    setGrnOpen(true);
  };

  const openTransferModal = (opts?: { dir?: 'out' | 'in'; counterpartyId?: string; itemId?: string }) => {
    setTrfDir(opts?.dir || 'out');
    setTrfCounterparty(opts?.counterpartyId);
    setTrfPrefillItem(opts?.itemId);
    setTrfOpen(true);
  };

  const openAdjustModal = (itemId?: string, currentQty?: number) => {
    const chosenId = itemId || data.consumableItems[0]?.id || '';
    const existing = data.consumableStock.find(
      (s) => s.item_id === chosenId && s.warehouse_id === warehouse.id
    );
    setAdjItemId(chosenId);
    setAdjCounted(currentQty ?? existing?.qty_on_hand ?? 0);
    setAdjReason('cycle_count');
    setAdjNotes('');
    setAdjOpen(true);
  };

  const handleSaveBin = (e: React.FormEvent) => {
    e.preventDefault();
    if (!binEditRow) return;
    const res = updateStockBin(binEditRow.id, binDraft, currentUser.fullName);
    if (!res.ok) {
      showToast({ type: 'error', title: 'Bin Update Failed', message: res.error || '' });
      return;
    }
    showToast({ type: 'success', title: 'Bin Updated', message: `${binEditRow.sku} → ${binDraft.toUpperCase()}` });
    setBinEditRow(null);
  };

  const handleSaveAdjustment = (e: React.FormEvent) => {
    e.preventDefault();
    const res = recordStockAdjustment({
      warehouseId: warehouse.id,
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
    showToast({ type: 'success', title: 'Stock Adjusted', message: `Updated ${warehouse.code} stock count.` });
    setAdjOpen(false);
  };

  const stockColumns: Column<ScopedStockRow>[] = [
    {
      key: 'sku',
      header: 'SKU',
      sortValue: (r) => r.sku,
      render: (r) => <span className="font-mono font-bold text-orange-500">{r.sku}</span>,
    },
    {
      key: 'name',
      header: 'Item',
      sortValue: (r) => r.name,
      render: (r) => <span className="font-semibold">{r.name}</span>,
    },
    {
      key: 'bin',
      header: 'Bin',
      render: (r) =>
        canWriteHere ? (
          <button
            type="button"
            onClick={() => {
              setBinEditRow({ id: r.id, sku: r.sku, bin: r.bin });
              setBinDraft(r.bin);
            }}
            className="inline-flex items-center gap-1 px-2 py-0.5 rounded font-mono text-[11px] bg-slate-100 dark:bg-white/5 hover:bg-orange-500/15 hover:text-orange-500 transition-colors"
            title="Edit Bin Location"
          >
            {r.bin} <Edit3 size={10} />
          </button>
        ) : (
          <span className="px-2 py-0.5 rounded font-mono text-[11px] bg-slate-100 dark:bg-white/5">
            {r.bin}
          </span>
        ),
    },
    {
      key: 'qty',
      header: 'On Hand',
      sortValue: (r) => r.qtyOnHand,
      render: (r) => (
        <span className={`font-mono font-bold ${r.isLow ? 'text-rose-500' : 'text-emerald-500'}`}>
          {r.qtyOnHand} {r.unit}
        </span>
      ),
    },
    {
      key: 'reserved',
      header: 'Reserved',
      sortValue: (r) => r.qtyReserved,
      render: (r) => (
        <span className={`font-mono text-xs ${r.qtyReserved > 0 ? 'text-amber-500 font-bold' : 'text-slate-400'}`}>
          {r.qtyReserved}
        </span>
      ),
    },
    {
      key: 'avail',
      header: 'Available',
      sortValue: (r) => r.available,
      render: (r) => <span className="font-mono font-semibold">{r.available}</span>,
    },
    {
      key: 'val',
      header: 'Value (SAR)',
      sortValue: (r) => r.totalValue,
      render: (r) => <span className="font-mono font-semibold">{formatSar(r.totalValue)}</span>,
    },
    {
      key: 'actions',
      header: 'Actions',
      render: (r) => {
        if (!canWriteHere) return null;
        const hubWithStock =
          warehouse.location_type === 'project_site' ? findHubWithStock(r.itemId) : null;
        return (
          <div className="flex flex-wrap items-center gap-1.5">
            {hubWithStock && (
              <button
                type="button"
                onClick={() =>
                  openTransferModal({ dir: 'in', counterpartyId: hubWithStock.id, itemId: r.itemId })
                }
                className="px-2 py-1 rounded text-[11px] font-bold bg-orange-500/15 text-orange-600 dark:text-orange-400 hover:bg-orange-500/25"
                title={`Request stock from ${hubWithStock.code}`}
              >
                From {hubWithStock.code}
              </button>
            )}
            <button
              type="button"
              onClick={() => openGrnModal(r.itemId)}
              className="px-2 py-1 rounded text-[11px] font-bold bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 hover:bg-emerald-500/20"
            >
              GRN
            </button>
            <button
              type="button"
              onClick={() => openTransferModal({ dir: 'out', itemId: r.itemId })}
              className="px-2 py-1 rounded text-[11px] font-bold bg-sky-500/10 text-sky-600 dark:text-sky-400 hover:bg-sky-500/20"
            >
              Transfer
            </button>
            <button
              type="button"
              onClick={() => openAdjustModal(r.itemId, r.qtyOnHand)}
              className="px-2 py-1 rounded text-[11px] font-bold bg-slate-500/10 text-slate-600 dark:text-slate-300 hover:bg-slate-500/20"
            >
              Adjust
            </button>
          </div>
        );
      },
    },
  ];

  const transferColumns: Column<StockTransfer>[] = [
    {
      key: 'no',
      header: 'Transfer No',
      sortValue: (tr) => tr.transfer_no,
      render: (tr) => (
        <div className="flex items-center gap-1.5">
          <span className="font-mono font-bold text-orange-500">{tr.transfer_no}</span>
          {tr.has_variance && (
            <span className="px-1.5 py-0.5 rounded text-[9px] font-bold uppercase bg-amber-500/15 text-amber-600 dark:text-amber-400">
              Variance
            </span>
          )}
        </div>
      ),
    },
    {
      key: 'dir',
      header: 'Direction',
      render: (tr) => {
        const isIncoming = tr.to_warehouse_id === warehouse.id;
        return (
          <span
            className={`px-2 py-0.5 rounded text-[10px] font-bold uppercase ${
              isIncoming
                ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 border border-emerald-500/30'
                : 'bg-sky-500/15 text-sky-600 dark:text-sky-400 border border-sky-500/30'
            }`}
          >
            {isIncoming ? 'Incoming' : 'Outgoing'}
          </span>
        );
      },
    },
    {
      key: 'counterparty',
      header: 'Counterparty',
      render: (tr) => {
        const isIncoming = tr.to_warehouse_id === warehouse.id;
        const other = whMap.get(isIncoming ? tr.from_warehouse_id : tr.to_warehouse_id);
        return (
          <span className="text-xs font-medium">
            {isIncoming ? 'From: ' : 'To: '}
            {other ? (
              <Link
                to={`/stores/warehouses/${other.id}`}
                className="font-bold text-slate-900 dark:text-white hover:text-orange-500 underline-offset-2 hover:underline"
              >
                {other.code} — {lang === 'ar' ? other.name_ar : other.name}
              </Link>
            ) : (
              <strong>Unknown</strong>
            )}
          </span>
        );
      },
    },
    {
      key: 'items',
      header: 'Items',
      render: (tr) => (
        <span className="text-xs text-slate-600 dark:text-slate-300">
          {tr.lines.map((l) => `${l.item_name} (${l.quantity} ${l.unit})`).join(', ')}
        </span>
      ),
    },
    {
      key: 'driver',
      header: 'Driver / Vehicle',
      render: (tr) => <span className="text-xs text-slate-500">{tr.driver_or_vehicle || '—'}</span>,
    },
    {
      key: 'status',
      header: 'Status',
      render: (tr) => <StatusBadge value={tr.status} />,
    },
    {
      key: 'actions',
      header: 'Actions',
      render: (tr) => {
        const isIncoming = tr.to_warehouse_id === warehouse.id;
        const isOutgoing = tr.from_warehouse_id === warehouse.id;
        const canDispatch = canManageConsumables && isOutgoing && canAccessWarehouse(tr.from_warehouse_id);
        const canReceive = canManageConsumables && isIncoming && canAccessWarehouse(tr.to_warehouse_id);
        const canCancel =
          canManageConsumables &&
          (canAccessWarehouse(tr.from_warehouse_id) || canAccessWarehouse(tr.to_warehouse_id));
        return (
          <div className="flex items-center gap-1.5">
            {tr.status === 'requested' && canDispatch && (
              <button
                type="button"
                onClick={() => {
                  const res = dispatchStockTransfer(tr.id, currentUser.fullName);
                  if (!res.ok) {
                    showToast({ type: 'error', title: 'Dispatch Failed', message: res.error || '' });
                  } else {
                    showToast({ type: 'success', title: 'Dispatched', message: `${tr.transfer_no} is in transit.` });
                  }
                }}
                className="px-2 py-1 rounded text-[11px] font-bold bg-sky-500/15 text-sky-600 dark:text-sky-400 hover:bg-sky-500/25"
              >
                Dispatch
              </button>
            )}
            {tr.status === 'in_transit' && canReceive && (
              <button
                type="button"
                onClick={() => setReceivingTransfer(tr)}
                className="px-2 py-1 rounded text-[11px] font-bold bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 hover:bg-emerald-500/25"
              >
                Confirm Receipt
              </button>
            )}
            {(tr.status === 'requested' || tr.status === 'in_transit') && canCancel && (
              <button
                type="button"
                onClick={() => {
                  const res = cancelStockTransfer(tr.id, currentUser.fullName);
                  if (!res.ok) {
                    showToast({ type: 'error', title: 'Cancel Failed', message: res.error || '' });
                  } else {
                    showToast({ type: 'info', title: 'Cancelled', message: `${tr.transfer_no} cancelled.` });
                  }
                }}
                className="px-2 py-1 rounded text-[11px] font-bold bg-rose-500/10 text-rose-500 hover:bg-rose-500/20"
              >
                Cancel
              </button>
            )}
            <button
              type="button"
              onClick={() => setPrintDoc({ kind: 'STO', data: tr })}
              className="p-1 rounded text-slate-400 hover:text-orange-500"
              title="Print Delivery Note"
            >
              <Printer size={13} />
            </button>
          </div>
        );
      },
    },
  ];

  const grnColumns: Column<GoodsReceiptNote>[] = [
    {
      key: 'no',
      header: 'GRN No',
      render: (g) => <span className="font-mono font-bold text-orange-500">{g.grn_no}</span>,
    },
    { key: 'po', header: 'PO No', render: (g) => <span className="font-mono">{g.po_no}</span> },
    {
      key: 'sup',
      header: 'Supplier',
      render: (g) => supMap.get(g.supplier_id)?.name || 'Supplier',
    },
    { key: 'date', header: 'Date', render: (g) => <span className="font-mono text-xs">{g.received_date}</span> },
    {
      key: 'total',
      header: 'Total (SAR)',
      render: (g) => <span className="font-mono font-semibold">{formatSar(g.total_amount)}</span>,
    },
    { key: 'status', header: 'Status', render: (g) => <StatusBadge value={g.status} /> },
    {
      key: 'actions',
      header: 'Actions',
      render: (g) => (
        <div className="flex items-center gap-1.5">
          {canWriteHere && g.status === 'draft' && (
            <button
              type="button"
              onClick={() => {
                const res = postGrn(g.id, currentUser.fullName);
                if (!res.ok) showToast({ type: 'error', title: 'Post Failed', message: res.error || '' });
                else showToast({ type: 'success', title: 'GRN Posted', message: `${g.grn_no} posted to stock.` });
              }}
              className="px-2 py-1 rounded text-[11px] font-bold bg-emerald-500/15 text-emerald-600 dark:text-emerald-400"
            >
              Post
            </button>
          )}
          {canWriteHere && g.status === 'posted' && (
            <button
              type="button"
              onClick={() => {
                const res = reverseGrn(g.id, currentUser.fullName);
                if (!res.ok) showToast({ type: 'error', title: 'Reverse Failed', message: res.error || '' });
                else showToast({ type: 'info', title: 'GRN Reversed', message: `${g.grn_no} reversed.` });
              }}
              className="px-2 py-1 rounded text-[11px] font-bold bg-rose-500/10 text-rose-500"
            >
              Reverse
            </button>
          )}
          <button
            type="button"
            onClick={() => setPrintDoc({ kind: 'GRN', data: g })}
            className="p-1 rounded text-slate-400 hover:text-orange-500"
            title="Print GRN Slip"
          >
            <Printer size={13} />
          </button>
        </div>
      ),
    },
  ];

  const mirColumns: Column<MaterialIssueRequest>[] = [
    {
      key: 'no',
      header: 'MIR No',
      render: (m) => <span className="font-mono font-bold text-orange-500">{m.mir_no}</span>,
    },
    { key: 'dept', header: 'Department', render: (m) => m.department_name },
    { key: 'proj', header: 'Project Ref', render: (m) => <span className="font-mono text-xs">{m.project_ref}</span> },
    { key: 'req', header: 'Requested By', render: (m) => m.requested_by },
    {
      key: 'lines',
      header: 'Items',
      render: (m) => (
        <span className="text-xs text-slate-600 dark:text-slate-300">
          {m.lines.map((l) => `${l.item_name} (${l.quantity})`).join(', ')}
        </span>
      ),
    },
    { key: 'status', header: 'Status', render: (m) => <StatusBadge value={m.status} /> },
    {
      key: 'actions',
      header: 'Actions',
      render: (m) => {
        const canIssueNow = m.status === 'approved' || (!requireMirApproval && m.status === 'requested');
        return (
          <div className="flex items-center gap-1.5">
            {m.status === 'requested' && canApproveRequests && (
              <button
                type="button"
                onClick={() => {
                  const res = approveMir(m.id, currentUser.fullName);
                  if (!res.ok) showToast({ type: 'error', title: 'Approve Failed', message: res.error || '' });
                  else showToast({ type: 'success', title: 'MIR Approved', message: `${m.mir_no} approved.` });
                }}
                className="px-2 py-1 rounded text-[11px] font-bold bg-emerald-500/15 text-emerald-600 dark:text-emerald-400"
              >
                Approve
              </button>
            )}
            {m.status === 'requested' && requireMirApproval && !canApproveRequests && (
              <span className="text-[10px] font-semibold text-amber-500">Awaiting Approval</span>
            )}
            {canIssueNow && canWriteHere && (
              <button
                type="button"
                onClick={() => {
                  const res = issueMir(m.id, currentUser.fullName);
                  if (!res.ok) showToast({ type: 'error', title: 'Issue Failed', message: res.error || '' });
                  else showToast({ type: 'success', title: 'MIR Issued', message: `${m.mir_no} issued from stock.` });
                }}
                className="px-2 py-1 rounded text-[11px] font-bold bg-sky-500/15 text-sky-600 dark:text-sky-400"
              >
                Issue
              </button>
            )}
            {m.status === 'issued' && canWriteHere && (
              <button
                type="button"
                onClick={() => {
                  const res = returnMir(m.id, currentUser.fullName);
                  if (!res.ok) showToast({ type: 'error', title: 'Return Failed', message: res.error || '' });
                  else showToast({ type: 'info', title: 'MIR Returned', message: `${m.mir_no} returned to stock.` });
                }}
                className="px-2 py-1 rounded text-[11px] font-bold bg-amber-500/15 text-amber-600 dark:text-amber-400 flex items-center gap-1"
              >
                <RefreshCw size={10} /> Return
              </button>
            )}
            <button
              type="button"
              onClick={() => setPrintDoc({ kind: 'MIR', data: m })}
              className="p-1 rounded text-slate-400 hover:text-orange-500"
              title="Print MIR Slip"
            >
              <Printer size={13} />
            </button>
          </div>
        );
      },
    },
  ];

  const assetColumns: Column<Asset>[] = [
    {
      key: 'code',
      header: t('assetCode'),
      render: (a) => <span className="font-mono font-bold text-orange-500">{a.asset_code}</span>,
    },
    {
      key: 'desc',
      header: t('description'),
      render: (a) => <span className="font-medium line-clamp-1 max-w-xs">{a.description}</span>,
    },
    { key: 'cat', header: t('category'), render: (a) => <span className="text-slate-500">{a.category}</span> },
    { key: 'qty', header: t('qty'), render: (a) => <span className="font-mono">{a.quantity} {a.unit}</span> },
    { key: 'cust', header: t('custodian'), render: (a) => a.custodian_name || '—' },
    { key: 'cost', header: t('costSar'), render: (a) => <span className="font-mono">{formatSar(a.cost)}</span> },
    { key: 'status', header: t('status'), render: (a) => <StatusBadge value={a.status} /> },
  ];

  const adjItemStock = data.consumableStock.find(
    (s) => s.item_id === adjItemId && s.warehouse_id === warehouse.id
  );
  const adjPrevQty = adjItemStock?.qty_on_hand ?? 0;
  const adjDelta = adjCounted - adjPrevQty;

  return (
    <div className="space-y-5">
      {/* Read-Only Scope Banner */}
      {canManageConsumables && !hasSiteAccess && (
        <div className="p-3 rounded-xl border border-amber-500/30 bg-amber-500/10 flex items-center gap-2.5 text-xs text-amber-700 dark:text-amber-300">
          <AlertTriangle size={16} className="shrink-0" />
          <span>
            <strong>Read-Only View:</strong> {warehouse.code} is outside your assigned site scope (
            {currentUser.siteScope}). You can inspect stock and documents, or request an incoming transfer.
          </span>
        </div>
      )}

      {/* Workspace Header */}
      <div className="glass-panel p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => navigate('/stores/warehouses')}
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-500 hover:text-orange-500 transition-colors"
            >
              <ArrowLeft size={14} /> All Warehouses & Sites
            </button>
            <span className="text-xs text-slate-400 hidden sm:inline">
              Stores / Locations / <strong className="text-slate-700 dark:text-slate-200">{warehouse.code}</strong>
            </span>
          </div>

          <span
            className={`px-2.5 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wider border ${
              warehouse.is_active
                ? 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border-emerald-500/25'
                : 'bg-slate-500/10 text-slate-500 border-slate-500/25'
            }`}
          >
            {warehouse.is_active ? 'Active' : 'Inactive'}
          </span>
        </div>

        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <span className="px-2.5 py-1 rounded font-mono text-xs font-extrabold bg-orange-500/15 text-orange-500 border border-orange-500/30">
                {warehouse.code}
              </span>
              <span className="px-2.5 py-1 rounded text-[11px] font-bold uppercase tracking-wider bg-slate-100 dark:bg-white/5 text-slate-600 dark:text-slate-300">
                {getWorkspaceRoleLabel(warehouse.location_type)}
              </span>
            </div>
            <h1 className="text-xl font-extrabold font-display text-slate-900 dark:text-white">
              {lang === 'ar' ? warehouse.name_ar : warehouse.name}
            </h1>
            <div className="flex flex-wrap items-center gap-4 text-xs text-slate-500">
              <span className="inline-flex items-center gap-1">
                <MapPin size={13} className="text-orange-500" /> {warehouse.city} ({warehouse.branch})
              </span>
              <span className="inline-flex items-center gap-1">
                <User size={13} className="text-orange-500" /> Storekeeper / Manager: {warehouse.manager_name}
              </span>
            </div>
          </div>

          {canWriteHere && (
            <div className="flex flex-wrap items-center gap-2">
              <button type="button" onClick={() => openGrnModal()} className="glass-button-secondary">
                <FileDown size={14} /> + Receive GRN
              </button>
              <button type="button" onClick={() => openTransferModal()} className="glass-button-secondary">
                <ArrowLeftRight size={14} /> + Transfer Stock
              </button>
              <button type="button" onClick={() => openAdjustModal()} className="glass-button-secondary">
                <SlidersHorizontal size={14} /> Adjust Stock
              </button>
              <button type="button" onClick={() => setMirOpen(true)} className="glass-button">
                <FileUp size={14} /> + Issue MIR
              </button>
            </div>
          )}
        </div>
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <StatCard
          label="Stock Valuation"
          value={formatSar(kpis.stockValuation)}
          sub={`${kpis.skuCount} SKUs • ${kpis.totalUnits} units on hand`}
          icon={Coins}
          accent="emerald"
        />
        <StatCard
          label="Low Stock Alerts"
          value={kpis.lowStockCount}
          sub={kpis.lowStockCount > 0 ? 'Items at or below reorder level' : 'All stocked SKUs healthy'}
          icon={PackageOpen}
          accent={kpis.lowStockCount > 0 ? 'rose' : 'emerald'}
        />
        <StatCard
          label="Active Stock Transfers"
          value={kpis.activeTransfersCount}
          sub={`${kpis.incomingCount} incoming • ${kpis.outgoingCount} outgoing`}
          icon={Truck}
          accent="sky"
        />
        <StatCard
          label="Stationed Fixed Assets"
          value={siteAssets.length}
          sub={formatSar(kpis.assetValuation)}
          icon={Boxes}
          accent="orange"
        />
      </div>

      {/* Workspace Tabs */}
      <div className="flex flex-wrap items-center gap-2 border-b border-wms-border-subtle pb-2">
        {(
          [
            { key: 'stock', label: `Stock & Bins (${stockRows.length})`, icon: PackageCheck },
            { key: 'transfers', label: `Stock Transfers (${scopedTransfers.length})`, icon: ArrowLeftRight },
            { key: 'grn', label: `GRN Inbound (${scopedGrns.length})`, icon: FileDown },
            { key: 'mir', label: `MIR Outbound (${scopedMirs.length})`, icon: FileUp },
            { key: 'assets', label: `Fixed Assets & Audits (${siteAssets.length})`, icon: Boxes },
          ] as { key: WorkspaceTab; label: string; icon: React.ElementType }[]
        ).map((tb) => {
          const Icon = tb.icon;
          return (
            <button
              key={tb.key}
              type="button"
              onClick={() => setTab(tb.key)}
              className={`fleet-filter-btn ${tab === tb.key ? 'active' : ''}`}
            >
              <Icon size={13} /> {tb.label}
            </button>
          );
        })}
      </div>

      {/* Tab Content */}
      {tab === 'stock' && (
        stockRows.length === 0 ? (
          <div className="glass-panel p-8 text-center space-y-3">
            <PackageOpen size={32} className="mx-auto text-slate-400" />
            <div>
              <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                No Consumable Stock at {warehouse.code}
              </h3>
              <p className="text-xs text-slate-500 mt-1">
                Replenish this location from a central warehouse hub or record a direct supplier GRN.
              </p>
            </div>
            {canWriteHere && (
              <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
                {centralHubs[0] && centralHubs[0].id !== warehouse.id && (
                  <button
                    type="button"
                    onClick={() =>
                      openTransferModal({ dir: 'in', counterpartyId: centralHubs[0].id })
                    }
                    className="glass-button"
                  >
                    <ArrowLeftRight size={14} /> Request from {centralHubs[0].code}
                  </button>
                )}
                <button type="button" onClick={() => openGrnModal()} className="glass-button-secondary">
                  <FileDown size={14} /> Receive First GRN
                </button>
              </div>
            )}
          </div>
        ) : (
          <DataTable
            data={stockRows}
            columns={stockColumns}
            keyExtractor={(r) => r.id}
            pageSize={15}
          />
        )
      )}

      {tab === 'transfers' && (
        <DataTable
          data={scopedTransfers}
          columns={transferColumns}
          keyExtractor={(tr) => tr.id}
          pageSize={15}
        />
      )}

      {tab === 'grn' && (
        <DataTable
          data={scopedGrns}
          columns={grnColumns}
          keyExtractor={(g) => g.id}
          pageSize={15}
        />
      )}

      {tab === 'mir' && (
        <DataTable
          data={scopedMirs}
          columns={mirColumns}
          keyExtractor={(m) => m.id}
          pageSize={15}
        />
      )}

      {tab === 'assets' && (
        <div className="space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-sm font-bold text-slate-900 dark:text-white">
              Fixed Assets Stationed at {warehouse.code}
            </h3>
            <div className="flex items-center gap-2">
              <Link to="/assets/register" className="glass-button-secondary text-xs">
                Open Full Asset Register
              </Link>
              <Link to="/stores/audits" className="glass-button-secondary text-xs">
                <ClipboardCheck size={13} /> Open Physical Audits
              </Link>
            </div>
          </div>

          <DataTable
            data={siteAssets}
            columns={assetColumns}
            keyExtractor={(a) => a.id}
            pageSize={10}
          />

          <div className="space-y-2.5">
            <h3 className="text-sm font-bold text-slate-900 dark:text-white">
              Site Audits ({siteAudits.length})
            </h3>
            {siteAudits.length === 0 ? (
              <div className="glass-panel p-5 text-xs text-slate-500">
                No physical audits recorded for {warehouse.code} yet.
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {siteAudits.map((aud) => {
                  const total = aud.items.length;
                  const checked = aud.items.filter((i) => i.result !== 'pending').length;
                  const pct = total > 0 ? Math.round((checked / total) * 100) : 0;
                  return (
                    <div key={aud.id} className="glass-panel p-4 flex items-center justify-between gap-3">
                      <div>
                        <div className="flex items-center gap-2">
                          <span className="font-mono text-xs font-bold text-orange-500">{aud.audit_no}</span>
                          <StatusBadge value={aud.status} />
                        </div>
                        <div className="text-xs font-semibold text-slate-900 dark:text-white mt-1">
                          {aud.title}
                        </div>
                        <div className="text-[11px] text-slate-500 mt-0.5">
                          {checked}/{total} assets verified ({pct}%)
                        </div>
                      </div>
                      <CheckCircle2
                        size={18}
                        className={aud.status === 'completed' ? 'text-emerald-500' : 'text-slate-400'}
                      />
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Shared Modals */}
      <ReceiveGrnModal
        open={grnOpen}
        onClose={() => setGrnOpen(false)}
        lockedWarehouseId={warehouse.id}
        prefillItemId={grnPrefillItem}
      />

      <StockTransferModal
        open={trfOpen}
        onClose={() => setTrfOpen(false)}
        lockedWarehouseId={warehouse.id}
        defaultDirection={trfDir}
        prefillCounterpartyId={trfCounterparty}
        prefillItemId={trfPrefillItem}
      />

      <IssueMirModal
        open={mirOpen}
        onClose={() => setMirOpen(false)}
        lockedWarehouseId={warehouse.id}
      />

      <ReceiveTransferModal
        transfer={receivingTransfer}
        onClose={() => setReceivingTransfer(null)}
      />

      <StoreDocumentPrintModal
        doc={printDoc}
        onClose={() => setPrintDoc(null)}
      />

      {/* Bin Edit Modal */}
      <Modal
        open={Boolean(binEditRow)}
        onClose={() => setBinEditRow(null)}
        title={`Edit Bin Location — ${binEditRow?.sku || ''}`}
        maxWidthClass="max-w-sm"
      >
        <form onSubmit={handleSaveBin} className="space-y-3 text-xs">
          <div>
            <label className="fleet-form-label">Bin / Rack Code *</label>
            <input
              required
              value={binDraft}
              onChange={(e) => setBinDraft(e.target.value)}
              placeholder="e.g. A-01-R2"
              className="glass-input w-full font-mono uppercase"
            />
          </div>
          <div className="flex justify-end gap-2 pt-3 border-t border-[var(--border-light)]">
            <button type="button" onClick={() => setBinEditRow(null)} className="glass-button-secondary">
              {t('cancel')}
            </button>
            <button type="submit" className="glass-button">
              {t('save')}
            </button>
          </div>
        </form>
      </Modal>

      {/* Stock Adjustment Modal */}
      <Modal
        open={adjOpen}
        onClose={() => setAdjOpen(false)}
        title={`Stock Adjustment — ${warehouse.code}`}
        subtitle="Record cycle count variance, damage, or shrinkage"
        maxWidthClass="max-w-md"
      >
        <form onSubmit={handleSaveAdjustment} className="space-y-3 text-xs">
          <div>
            <label className="fleet-form-label">Consumable SKU *</label>
            <select
              value={adjItemId}
              onChange={(e) => {
                const nextId = e.target.value;
                setAdjItemId(nextId);
                const stk = data.consumableStock.find(
                  (s) => s.item_id === nextId && s.warehouse_id === warehouse.id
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

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 sm:items-end">
            <div>
              <label className="fleet-form-label">System On Hand</label>
              <div className="glass-input font-mono font-bold text-slate-500">{adjPrevQty}</div>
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
                  adjDelta > 0 ? 'text-emerald-500' : adjDelta < 0 ? 'text-rose-500' : 'text-slate-400'
                }`}
              >
                {adjDelta > 0 ? `+${adjDelta}` : adjDelta}
              </div>
            </div>
          </div>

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
              Post Adjustment
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
};

export default WarehouseDetailPage;
