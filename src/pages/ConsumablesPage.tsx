import React, { useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import {
  PackageCheck,
  AlertTriangle,
  Plus,
  Printer,
  CheckCircle2,
  Building2,
  FileDown,
  FileUp,
  Trash2,
  BookOpen,
  ArrowLeftRight,
} from 'lucide-react';
import { RowActionMenu } from '../components/common/RowActionMenu';
import { useAssetHub } from '../store/assetHubStore';
import { useLanguage } from '../context/LanguageContext';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { PageHeader } from '../components/common/PageHeader';
import { DataTable, Column } from '../components/common/DataTable';
import { StatusBadge } from '../components/common/StatusBadge';
import { Modal } from '../components/common/Modal';
import { GovernanceBanner } from '../components/common/GovernanceBanner';
import { A4DocumentSheet } from '../components/documents/A4DocumentSheet';
import { formatSar } from '../lib/depreciation';
import { BinType, ConsumableCategory, ConsumableItem, GoodsReceiptNote, MaterialIssueRequest, Supplier } from '../types/assetHub';

interface StockRow {
  id: string;
  itemId: string;
  sku: string;
  name: string;
  category: string;
  unit: string;
  warehouseId: string;
  siteCode: string;
  bin: string;
  binType: BinType;
  lotNumber?: string | null;
  expiryDate?: string | null;
  qtyOnHand: number;
  qtyReserved: number;
  available: number;
  reorderLevel: number;
  unitCost: number;
  isLow: boolean;
}

interface ConsumablesPageProps {
  forcedTab?: 'stock' | 'grn' | 'mir' | 'suppliers';
  embedded?: boolean;
}

export const ConsumablesPage: React.FC<ConsumablesPageProps> = ({ forcedTab, embedded = false }) => {
  const { data, createGrn, postGrn, reverseGrn, createMir, approveMir, rejectMir, issueMir, returnMir, addSupplier, addConsumableItem, updateConsumableItem } = useAssetHub();
  const { lang, t } = useLanguage();
  const { currentUser, canManageConsumables, canApproveRequests } = useAuth();
  const { showToast } = useToast();
  const [searchParams, setSearchParams] = useSearchParams();

  const [tab, setTab] = useState<'stock' | 'grn' | 'mir' | 'suppliers'>(forcedTab || 'stock');

  useEffect(() => {
    if (forcedTab) setTab(forcedTab);
  }, [forcedTab]);
  const [mirError, setMirError] = useState<string | null>(null);

  // Multi-line GRN Modal
  const [grnOpen, setGrnOpen] = useState(false);
  const [grnPoId, setGrnPoId] = useState<string>('');
  const [grnPo, setGrnPo] = useState('POD-2026/27-950');
  const [grnSupplier, setGrnSupplier] = useState(data.suppliers[0]?.id || '');
  const [grnWh, setGrnWh] = useState('wh-tph');
  const [grnInvoice, setGrnInvoice] = useState('');
  const [grnLines, setGrnLines] = useState<{ itemId: string; quantity: number; unitCost: number; lotNumber?: string; expiryDate?: string }[]>([
    { itemId: data.consumableItems[0]?.id || '', quantity: 50, unitCost: data.consumableItems[0]?.unit_cost || 28 },
  ]);

  // Multi-line MIR Modal
  const [mirOpen, setMirOpen] = useState(false);
  const [mirWh, setMirWh] = useState('wh-tph');
  const [mirDept, setMirDept] = useState('Electrical Team');
  const [mirProj, setMirProj] = useState('TPH-BLDG-02');
  const [mirLines, setMirLines] = useState<{ itemId: string; quantity: number }[]>([
    { itemId: data.consumableItems[0]?.id || '', quantity: 5 },
  ]);

  // Supplier Modal
  const [supOpen, setSupOpen] = useState(false);
  const [supName, setSupName] = useState('');
  const [supCity, setSupCity] = useState('Riyadh');
  const [supPhone, setSupPhone] = useState('');
  const [supTerms, setSupTerms] = useState('Net 30');

  // SKU Item Master Modal
  const [skuModalOpen, setSkuModalOpen] = useState(false);
  const [editingSku, setEditingSku] = useState<ConsumableItem | null>(null);
  const [skuCode, setSkuCode] = useState('');
  const [skuName, setSkuName] = useState('');
  const [skuNameAr, setSkuNameAr] = useState('');
  const [skuCat, setSkuCat] = useState<ConsumableCategory>('Site Supplies');
  const [skuUnit, setSkuUnit] = useState('PCS');
  const [skuCost, setSkuCost] = useState(25);
  const [skuReorder, setSkuReorder] = useState(10);
  const [skuMoq, setSkuMoq] = useState(25);
  const [skuSupplier, setSkuSupplier] = useState(data.suppliers[0]?.id || '');
  const [skuBarcode, setSkuBarcode] = useState('');
  const [skuTrackLots, setSkuTrackLots] = useState(false);
  const [skuTrackExpiry, setSkuTrackExpiry] = useState(false);

  // Print Slip Modal
  const [printSlip, setPrintSlip] = useState<{ kind: 'GRN' | 'MIR'; doc: GoodsReceiptNote | MaterialIssueRequest } | null>(null);

  const openRestockFor = (itemId: string, warehouseId: string) => {
    const item = data.consumableItems.find((i) => i.id === itemId);
    if (!item) return;
    setGrnSupplier(item.preferred_supplier_id || data.suppliers[0]?.id || '');
    setGrnWh(warehouseId);
    setGrnLines([{ itemId: item.id, quantity: item.min_order_qty || 50, unitCost: item.unit_cost }]);
    setGrnOpen(true);
  };

  const openIssueFor = (itemId: string, warehouseId: string) => {
    setMirWh(warehouseId);
    setMirLines([{ itemId, quantity: 1 }]);
    setMirOpen(true);
  };

  const openPurchaseOrders = useMemo(
    () => (data.purchaseOrders || []).filter((p) => p.status === 'approved' || p.status === 'partially_received'),
    [data.purchaseOrders]
  );

  const selectPurchaseOrder = (poId: string) => {
    setGrnPoId(poId);
    if (!poId) return;
    const po = (data.purchaseOrders || []).find((p) => p.id === poId);
    if (!po) return;
    setGrnPo(po.po_no);
    setGrnSupplier(po.supplier_id);
    setGrnWh(po.warehouse_id);
    const remLines = po.lines
      .filter((l) => l.ordered_qty - l.received_qty > 0)
      .map((l) => ({
        itemId: l.item_id,
        quantity: l.ordered_qty - l.received_qty,
        unitCost: l.unit_cost,
      }));
    if (remLines.length > 0) setGrnLines(remLines);
  };

  useEffect(() => {
    const rItem = searchParams.get('restockItemId');
    const rWh = searchParams.get('whId');
    const qGrn = searchParams.get('newGrn');
    const qMir = searchParams.get('newMir');
    const qPoId = searchParams.get('poId');
    if (rItem && rWh) {
      openRestockFor(rItem, rWh);
      setSearchParams({}, { replace: true });
    } else if (qPoId) {
      selectPurchaseOrder(qPoId);
      setGrnOpen(true);
      setSearchParams({ tab: 'grn' }, { replace: true });
    } else if (qGrn === '1') {
      setGrnOpen(true);
      setSearchParams({}, { replace: true });
    } else if (qMir === '1') {
      setMirOpen(true);
      setSearchParams({}, { replace: true });
    }
  }, [searchParams, setSearchParams]);

  const whMap = useMemo(() => new Map(data.warehouses.map((w) => [w.id, w])), [data.warehouses]);
  const supMap = useMemo(() => new Map(data.suppliers.map((s) => [s.id, s])), [data.suppliers]);
  const itemMap = useMemo(() => new Map(data.consumableItems.map((i) => [i.id, i])), [data.consumableItems]);

  const stockRows = useMemo<StockRow[]>(() => {
    return data.consumableStock
      .map((s) => {
        const item = itemMap.get(s.item_id);
        return {
          id: s.id,
          itemId: s.item_id,
          sku: item?.sku || 'SKU',
          name: lang === 'ar' ? item?.name_ar || item?.name || '' : item?.name || '',
          category: item?.category || 'Site Supplies',
          unit: item?.unit || 'PCS',
          warehouseId: s.warehouse_id,
          siteCode: whMap.get(s.warehouse_id)?.code || 'HQ',
          bin: s.bin_location,
          binType: s.bin_type || 'storage',
          lotNumber: s.lot_number || null,
          expiryDate: s.expiry_date || null,
          qtyOnHand: s.qty_on_hand,
          qtyReserved: s.qty_reserved,
          available: Math.max(0, s.qty_on_hand - s.qty_reserved),
          reorderLevel: item?.reorder_level || 10,
          unitCost: item?.unit_cost || 0,
          isLow: item ? s.qty_on_hand <= item.reorder_level : false,
        };
      })
      .sort((a, b) => Number(b.isLow) - Number(a.isLow));
  }, [data.consumableStock, itemMap, whMap, lang]);

  const filteredGrns = data.grns;
  const filteredMirs = data.mirs;

  const grnSubtotal = useMemo(
    () => grnLines.reduce((sum, l) => sum + l.quantity * l.unitCost, 0),
    [grnLines]
  );

  const handleCreateGrn = (e: React.FormEvent) => {
    e.preventDefault();
    const res = createGrn({
      poId: grnPoId || null,
      poNo: grnPo,
      supplierId: grnSupplier,
      warehouseId: grnWh,
      invoiceNo: grnInvoice,
      notes: 'Received via Consumables Desk',
      lines: grnLines,
      postImmediately: true,
      actor: currentUser.fullName,
    });
    if (!res.ok) {
      showToast({ type: 'error', title: 'GRN Blocked', message: res.error });
      return;
    }
    const grnGrandTotal = Math.round(grnSubtotal * 1.15 * 100) / 100;
    showToast({
      type: 'success',
      title: 'GRN Posted to Stock',
      message: `${grnLines.length} SKU line(s) added to ${whMap.get(grnWh)?.code || 'site'} (${formatSar(grnGrandTotal)} inc. VAT)`,
    });
    setGrnPoId('');
    setGrnOpen(false);
  };

  const handleCreateMir = (e: React.FormEvent) => {
    e.preventDefault();
    const res = createMir({
      warehouseId: mirWh,
      departmentName: mirDept,
      projectRef: mirProj,
      notes: 'Site material request',
      lines: mirLines,
      actor: currentUser.fullName,
    });
    if (!res.ok) {
      showToast({ type: 'error', title: 'MIR Blocked', message: res.error });
      return;
    }
    showToast({ type: 'info', title: 'MIR Submitted', message: `${mirLines.length} item(s) requested for ${mirDept}` });
    setMirOpen(false);
  };

  const handleIssueMir = (id: string) => {
    const res = issueMir(id, currentUser.fullName);
    if (!res.ok) {
      setMirError(res.error || 'Failed to issue MIR');
      showToast({ type: 'error', title: 'Cannot Issue MIR', message: res.error });
    } else {
      setMirError(null);
      if (res.lowStockItems && res.lowStockItems.length > 0) {
        const first = res.lowStockItems[0];
        showToast({
          type: 'warning',
          title: 'MIR Issued • Reorder Alert',
          message: `${first.name} dropped to or below reorder threshold.`,
          actionLabel: 'Restock Now',
          onAction: () => openRestockFor(first.itemId, first.warehouseId),
        });
      } else {
        showToast({ type: 'success', title: 'MIR Issued', message: 'Warehouse stock decremented.' });
      }
    }
  };

  const handleAddSupplier = (e: React.FormEvent) => {
    e.preventDefault();
    addSupplier(
      {
        name: supName,
        contact_person: 'Sales Desk',
        phone: supPhone || '+966 11 400 0000',
        email: 'orders@supplier.sa',
        vat_no: '310000000000003',
        city: supCity,
        payment_terms: supTerms,
        lead_time_days: 5,
      },
      currentUser.fullName
    );
    showToast({ type: 'success', title: 'Supplier Added', message: supName });
    setSupName('');
    setSupOpen(false);
  };

  const openAddSku = () => {
    setEditingSku(null);
    setSkuCode(`CON-${String(data.consumableItems.length + 1).padStart(3, '0')}`);
    setSkuName('');
    setSkuNameAr('');
    setSkuCat('Site Supplies');
    setSkuUnit('PCS');
    setSkuCost(25);
    setSkuReorder(10);
    setSkuMoq(25);
    setSkuSupplier(data.suppliers[0]?.id || '');
    setSkuBarcode('');
    setSkuTrackLots(false);
    setSkuTrackExpiry(false);
    setSkuModalOpen(true);
  };

  const openEditSku = (itemId: string) => {
    const it = itemMap.get(itemId);
    if (!it) return;
    setEditingSku(it);
    setSkuCode(it.sku);
    setSkuName(it.name);
    setSkuNameAr(it.name_ar);
    setSkuCat(it.category);
    setSkuUnit(it.unit);
    setSkuCost(it.unit_cost);
    setSkuReorder(it.reorder_level);
    setSkuMoq(it.min_order_qty);
    setSkuSupplier(it.preferred_supplier_id || '');
    setSkuBarcode(it.barcode || '');
    setSkuTrackLots(Boolean(it.track_lots));
    setSkuTrackExpiry(Boolean(it.track_expiry));
    setSkuModalOpen(true);
  };

  const handleSaveSku = (e: React.FormEvent) => {
    e.preventDefault();
    if (editingSku) {
      const res = updateConsumableItem(
        editingSku.id,
        {
          name: skuName.trim(),
          name_ar: skuNameAr.trim() || skuName.trim(),
          category: skuCat,
          unit: skuUnit.trim() || 'PCS',
          unit_cost: Number(skuCost) || 0,
          reorder_level: Math.max(0, Number(skuReorder) || 0),
          min_order_qty: Math.max(1, Number(skuMoq) || 1),
          preferred_supplier_id: skuSupplier || null,
          barcode: skuBarcode.trim() || null,
          track_lots: skuTrackLots,
          track_expiry: skuTrackLots && skuTrackExpiry,
        },
        currentUser.fullName
      );
      if (!res.ok) {
        showToast({ type: 'error', title: 'Update Failed', message: res.error || '' });
        return;
      }
      showToast({ type: 'success', title: 'SKU Updated', message: `${editingSku.sku} saved.` });
    } else {
      const res = addConsumableItem(
        {
          sku: skuCode,
          name: skuName,
          name_ar: skuNameAr,
          category: skuCat,
          unit: skuUnit.trim() || 'PCS',
          unit_cost: Number(skuCost) || 0,
          reorder_level: Math.max(0, Number(skuReorder) || 0),
          min_order_qty: Math.max(1, Number(skuMoq) || 1),
          preferred_supplier_id: skuSupplier || null,
          barcode: skuBarcode.trim() || null,
          track_lots: skuTrackLots,
          track_expiry: skuTrackLots && skuTrackExpiry,
        },
        currentUser.fullName
      );
      if (!res.ok) {
        showToast({ type: 'error', title: 'Create SKU Failed', message: res.error || '' });
        return;
      }
      showToast({ type: 'success', title: 'SKU Created', message: `${skuCode.toUpperCase()} added to catalog.` });
    }
    setSkuModalOpen(false);
  };

  const stockColumns: Column<StockRow>[] = [
    { key: 'sku', header: 'SKU', render: (r) => <span className="font-mono font-bold text-orange-500">{r.sku}</span> },
    {
      key: 'name',
      header: 'Consumable Item',
      render: (r) => (
        <div>
          <div className="font-semibold">{r.name}</div>
          <div className="text-[10.5px] text-slate-500">{r.category}</div>
        </div>
      ),
    },
    {
      key: 'site',
      header: 'Site / Bin',
      render: (r) => (
        <div className="space-y-0.5">
          <div className="font-mono flex items-center gap-1.5 flex-wrap">
            <Link
              to={`/stores/warehouses/${r.warehouseId}`}
              className="text-orange-500 hover:underline font-bold"
            >
              {r.siteCode}
            </Link>
            <span>• {r.bin}</span>
            {r.binType !== 'storage' && (
              <span
                className={`px-1.5 py-0.5 rounded text-[9px] font-bold uppercase ${
                  r.binType === 'quarantine'
                    ? 'bg-amber-500/15 text-amber-600'
                    : r.binType === 'hold'
                    ? 'bg-purple-500/15 text-purple-600'
                    : 'bg-rose-500/15 text-rose-600'
                }`}
              >
                {r.binType}
              </span>
            )}
          </div>
          {(r.lotNumber || r.expiryDate) && (
            <div className="text-[10px] font-mono text-slate-400">
              {r.lotNumber ? `Lot: ${r.lotNumber}` : ''}
              {r.lotNumber && r.expiryDate ? ' • ' : ''}
              {r.expiryDate ? `Exp: ${r.expiryDate}` : ''}
            </div>
          )}
        </div>
      ),
    },
    {
      key: 'qty',
      header: 'On Hand',
      render: (r) => (
        <span className={`font-mono font-bold ${r.isLow ? 'text-rose-500' : 'text-emerald-500'}`}>
          {r.qtyOnHand} {r.unit}
        </span>
      ),
    },
    {
      key: 'res',
      header: 'Reserved / Avail',
      render: (r) => (
        <span className="font-mono text-xs">
          <span className={r.qtyReserved > 0 ? 'text-amber-500 font-bold' : 'text-slate-400'}>
            {r.qtyReserved}
          </span>
          {' / '}
          <strong className="text-slate-700 dark:text-slate-200">{r.available}</strong>
        </span>
      ),
    },
    { key: 'reorder', header: 'Reorder Lvl', render: (r) => <span className="font-mono">{r.reorderLevel} {r.unit}</span> },
    { key: 'val', header: 'Stock Value', render: (r) => <span className="font-mono">{formatSar(r.qtyOnHand * r.unitCost)}</span> },
    {
      key: 'alert',
      header: t('status'),
      render: (r) =>
        r.isLow ? (
          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-rose-500/15 text-rose-500 border border-rose-500/30">
            <AlertTriangle size={11} /> REORDER
          </span>
        ) : (
          <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-500/10 text-emerald-500 border border-emerald-500/25">
            OPTIMAL
          </span>
        ),
    },
    {
      key: 'actions',
      header: t('actions'),
      render: (r) => (
        <RowActionMenu
          items={[
            {
              key: 'receive',
              label: r.isLow ? 'Restock (GRN)' : 'Receive (GRN)',
              icon: FileDown,
              tone: 'success',
              onClick: () => openRestockFor(r.itemId, r.warehouseId),
              hidden: !canManageConsumables,
            },
            {
              key: 'issue',
              label: 'Issue MIR',
              icon: FileUp,
              tone: 'primary',
              onClick: () => openIssueFor(r.itemId, r.warehouseId),
              disabled: r.available <= 0,
              hidden: !canManageConsumables,
            },
            {
              key: 'transfer',
              label: 'Transfer (Site Cockpit)',
              icon: ArrowLeftRight,
              to: `/stores/warehouses/${r.warehouseId}`,
              hidden: !canManageConsumables,
            },
            {
              key: 'edit',
              label: 'Edit SKU',
              icon: PackageCheck,
              onClick: () => openEditSku(r.itemId),
              hidden: !canManageConsumables,
            },
            {
              key: 'card',
              label: 'View Stock Card',
              icon: BookOpen,
              to: `/stores/movements?tab=ledger&sku=${encodeURIComponent(r.sku)}&warehouseId=${encodeURIComponent(r.warehouseId)}`,
            },
          ]}
        />
      ),
    },
  ];

  const grnColumns: Column<GoodsReceiptNote>[] = [
    { key: 'no', header: 'GRN No.', render: (g) => <span className="font-mono font-bold text-orange-500">{g.grn_no}</span> },
    { key: 'sup', header: 'Supplier', render: (g) => supMap.get(g.supplier_id)?.name || g.supplier_id },
    {
      key: 'site',
      header: 'Site',
      render: (g) => (
        <Link
          to={`/stores/warehouses/${g.warehouse_id}`}
          className="font-mono font-bold text-orange-500 hover:underline"
        >
          {whMap.get(g.warehouse_id)?.code}
        </Link>
      ),
    },
    { key: 'po', header: 'PO / Invoice', render: (g) => <span className="font-mono text-[11px]">{g.po_no} / {g.invoice_no || '—'}</span> },
    { key: 'amt', header: 'Total (SAR)', render: (g) => <span className="font-mono font-bold">{formatSar(g.total_amount)}</span> },
    { key: 'st', header: t('status'), render: (g) => <StatusBadge value={g.status} /> },
    {
      key: 'act',
      header: t('actions'),
      render: (g) => (
        <div className="flex items-center gap-1.5">
          {canManageConsumables && g.status === 'draft' && (
            <button
              type="button"
              onClick={() => {
                const res = postGrn(g.id, currentUser.fullName);
                if (!res.ok) showToast({ type: 'error', title: 'Post GRN Failed', message: res.error });
              }}
              className="px-2 py-1 rounded bg-emerald-500/15 text-emerald-500 font-semibold"
            >
              {t('postGrn')}
            </button>
          )}
          {canApproveRequests && g.status === 'posted' && (
            <button
              type="button"
              onClick={() => {
                const res = reverseGrn(g.id, currentUser.fullName);
                if (!res.ok) showToast({ type: 'error', title: 'Reverse GRN Blocked', message: res.error });
                else showToast({ type: 'info', title: `Reversed ${g.grn_no}` });
              }}
              className="px-2 py-1 rounded bg-rose-500/15 text-rose-500 font-semibold"
            >
              Reverse
            </button>
          )}
          <button
            type="button"
            onClick={() => setPrintSlip({ kind: 'GRN', doc: g })}
            className="px-2 py-1 rounded border border-wms-border-subtle flex items-center gap-1"
          >
            <Printer size={11} /> Slip
          </button>
        </div>
      ),
    },
  ];

  const mirColumns: Column<MaterialIssueRequest>[] = [
    { key: 'no', header: 'MIR No.', render: (m) => <span className="font-mono font-bold text-orange-500">{m.mir_no}</span> },
    { key: 'dept', header: 'Dept / Project', render: (m) => <span>{m.department_name} ({m.project_ref})</span> },
    {
      key: 'site',
      header: 'Site',
      render: (m) => (
        <Link
          to={`/stores/warehouses/${m.warehouse_id}`}
          className="font-mono font-bold text-orange-500 hover:underline"
        >
          {whMap.get(m.warehouse_id)?.code}
        </Link>
      ),
    },
    { key: 'req', header: 'Requested By', render: (m) => m.requested_by },
    { key: 'st', header: t('status'), render: (m) => <StatusBadge value={m.status} /> },
    {
      key: 'act',
      header: t('actions'),
      render: (m) => {
        const requireApproval = data.governanceSettings?.require_mir_approval ?? true;
        const canIssue = m.status === 'approved' || (!requireApproval && m.status === 'requested');
        return (
          <div className="flex items-center gap-1.5">
            {canApproveRequests && m.status === 'requested' && (
              <button
                type="button"
                onClick={() => {
                  const res = approveMir(m.id, currentUser.fullName);
                  if (!res.ok) showToast({ type: 'error', title: 'Approval Blocked', message: res.error });
                  else showToast({ type: 'success', title: `Approved ${m.mir_no}` });
                }}
                className="px-2 py-1 rounded bg-sky-500/15 text-sky-500 font-semibold"
              >
                Approve
              </button>
            )}
            {canApproveRequests && (m.status === 'requested' || m.status === 'approved') && (
              <button
                type="button"
                onClick={() => {
                  const res = rejectMir(m.id, 'Rejected by supervisor', currentUser.fullName);
                  if (!res.ok) showToast({ type: 'error', title: 'Rejection Blocked', message: res.error });
                  else showToast({ type: 'info', title: `Rejected ${m.mir_no}` });
                }}
                className="px-2 py-1 rounded bg-rose-500/15 text-rose-500 font-semibold"
              >
                Reject
              </button>
            )}
            {canManageConsumables && canIssue && (
              <button
                type="button"
                onClick={() => handleIssueMir(m.id)}
                className="px-2 py-1 rounded bg-emerald-500/15 text-emerald-500 font-semibold flex items-center gap-1"
              >
                <CheckCircle2 size={11} /> {t('issueMir')}
              </button>
            )}
            {canApproveRequests && m.status === 'issued' && (
              <button
                type="button"
                onClick={() => {
                  const res = returnMir(m.id, currentUser.fullName);
                  if (!res.ok) showToast({ type: 'error', title: 'Return Failed', message: res.error });
                  else showToast({ type: 'info', title: `Returned ${m.mir_no} to Store` });
                }}
                className="px-2 py-1 rounded bg-amber-500/15 text-amber-500 font-semibold"
              >
                Return
              </button>
            )}
            <button
              type="button"
              onClick={() => setPrintSlip({ kind: 'MIR', doc: m })}
              className="px-2 py-1 rounded border border-wms-border-subtle flex items-center gap-1"
            >
              <Printer size={11} /> Slip
            </button>
          </div>
        );
      },
    },
  ];

  const supColumns: Column<Supplier>[] = [
    { key: 'code', header: 'Code', render: (s) => <span className="font-mono font-bold text-orange-500">{s.code}</span> },
    { key: 'name', header: 'Supplier Name', render: (s) => <span className="font-semibold">{s.name}</span> },
    { key: 'city', header: 'City', render: (s) => s.city },
    { key: 'terms', header: 'Terms', render: (s) => s.payment_terms },
    { key: 'lead', header: 'Lead Time', render: (s) => <span className="font-mono">{s.lead_time_days} days</span> },
    { key: 'vat', header: 'VAT No.', render: (s) => <span className="font-mono text-[11px]">{s.vat_no}</span> },
  ];

  const headerMeta = {
    stock: {
      icon: PackageCheck,
      title: 'Stock Levels & SKU Catalog',
      subtitle: 'Cross-site consumable inventory, reserved quantities, reorder alerts, and SKU master',
      actions: canManageConsumables ? (
        <>
          <button type="button" onClick={openAddSku} className="glass-button-secondary">
            <Plus size={14} /> New SKU
          </button>
          <button type="button" onClick={() => setGrnOpen(true)} className="glass-button">
            <FileDown size={14} /> {t('newGrn')}
          </button>
        </>
      ) : null,
    },
    grn: {
      icon: FileDown,
      title: 'Goods Receipt Notes (GRN)',
      subtitle: 'Supplier receiving ledger, PO/invoice matching, and stock posting',
      actions: canManageConsumables ? (
        <button type="button" onClick={() => setGrnOpen(true)} className="glass-button">
          <FileDown size={14} /> {t('newGrn')}
        </button>
      ) : null,
    },
    mir: {
      icon: FileUp,
      title: 'Material Issue Requests (MIR)',
      subtitle: 'Site crew material requests, manager approvals, and issuance ledger',
      actions: canManageConsumables ? (
        <button type="button" onClick={() => setMirOpen(true)} className="glass-button">
          <FileUp size={14} /> {t('newMir')}
        </button>
      ) : null,
    },
    suppliers: {
      icon: Building2,
      title: 'Supplier Directory',
      subtitle: 'Approved vendors, VAT numbers, payment terms, and lead times',
      actions: canManageConsumables ? (
        <button type="button" onClick={() => setSupOpen(true)} className="glass-button">
          <Plus size={14} /> Add Supplier
        </button>
      ) : null,
    },
  }[tab];

  return (
    <div className="space-y-4">
      {!embedded ? (
        <>
          <PageHeader
            icon={headerMeta.icon}
            title={headerMeta.title}
            subtitle={headerMeta.subtitle}
            actions={headerMeta.actions}
          />

          {tab !== 'suppliers' && (
            <GovernanceBanner
              title="Consumables Stock Protection & Reorder Governance"
              description="Posting a GRN atomically increments site stock. Issuing an MIR validates available on-hand quantities and triggers REORDER alerts with one-click Restock whenever stock drops to or below threshold."
            />
          )}
        </>
      ) : (
        canManageConsumables && (
          <div className="flex justify-end">{headerMeta.actions}</div>
        )
      )}

      {mirError && (
        <div className="p-3 rounded-lg bg-rose-500/10 border border-rose-500/30 text-rose-500 text-xs font-semibold">
          {mirError}
        </div>
      )}

      {!forcedTab && (
        <div className="flex flex-wrap gap-1.5">
          {(
            [
              ['stock', t('stockLevels'), PackageCheck],
              ['grn', `${t('grnTab')} (${filteredGrns.length})`, FileDown],
              ['mir', `${t('mirTab')} (${filteredMirs.length})`, FileUp],
              ['suppliers', `${t('suppliersTab')} (${data.suppliers.length})`, Building2],
            ] as const
          ).map(([k, label, Icon]) => (
            <button
              key={k}
              type="button"
              onClick={() => setTab(k)}
              className={`fleet-filter-btn ${tab === k ? 'active' : ''}`}
            >
              <Icon size={13} /> {label}
            </button>
          ))}
        </div>
      )}

      {tab === 'stock' && <DataTable data={stockRows} columns={stockColumns} keyExtractor={(r) => r.id} />}
      {tab === 'grn' && <DataTable data={filteredGrns} columns={grnColumns} keyExtractor={(g) => g.id} />}
      {tab === 'mir' && <DataTable data={filteredMirs} columns={mirColumns} keyExtractor={(m) => m.id} />}
      {tab === 'suppliers' && <DataTable data={data.suppliers} columns={supColumns} keyExtractor={(s) => s.id} />}

      {/* Multi-Line GRN Modal */}
      <Modal open={grnOpen} onClose={() => setGrnOpen(false)} title="Create & Post Multi-Line GRN" maxWidthClass="max-w-2xl">
        <form onSubmit={handleCreateGrn} className="space-y-3 text-xs">
          {openPurchaseOrders.length > 0 && (
            <div>
              <label className="block font-semibold mb-1">Link Open Purchase Order (Optional)</label>
              <select
                value={grnPoId}
                onChange={(e) => selectPurchaseOrder(e.target.value)}
                className="glass-input w-full"
              >
                <option value="">— Standalone GRN (No PO Linked) —</option>
                {openPurchaseOrders.map((po) => (
                  <option key={po.id} value={po.id}>
                    {po.po_no} ({whMap.get(po.warehouse_id)?.code || po.warehouse_id} • {po.status.replace('_', ' ')})
                  </option>
                ))}
              </select>
            </div>
          )}
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block font-semibold mb-1">Supplier *</label>
              <select value={grnSupplier} onChange={(e) => setGrnSupplier(e.target.value)} className="glass-input w-full">
                {data.suppliers.map((s) => (
                  <option key={s.id} value={s.id}>{s.name}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="block font-semibold mb-1">Receiving Site *</label>
              <select value={grnWh} onChange={(e) => setGrnWh(e.target.value)} className="glass-input w-full">
                {data.warehouses.filter((w) => w.is_active).map((w) => (
                  <option key={w.id} value={w.id}>{w.code} — {w.name}</option>
                ))}
              </select>
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block font-semibold mb-1">PO Number</label>
              <input value={grnPo} onChange={(e) => setGrnPo(e.target.value)} className="glass-input w-full" />
            </div>
            <div>
              <label className="block font-semibold mb-1">Supplier Invoice No.</label>
              <input value={grnInvoice} onChange={(e) => setGrnInvoice(e.target.value)} className="glass-input w-full" />
            </div>
          </div>

          <div className="p-3 rounded-xl border border-wms-border-subtle space-y-2">
            <div className="flex items-center justify-between">
              <span className="font-bold">Line Items</span>
              <button
                type="button"
                onClick={() =>
                  setGrnLines((prev) => [
                    ...prev,
                    { itemId: data.consumableItems[0]?.id || '', quantity: 10, unitCost: data.consumableItems[0]?.unit_cost || 0 },
                  ])
                }
                className="text-orange-500 font-semibold flex items-center gap-1"
              >
                <Plus size={12} /> Add Line
              </button>
            </div>
            {grnLines.map((line, idx) => {
              const selItem = itemMap.get(line.itemId);
              const needsLot = Boolean(selItem?.track_lots);
              const needsExp = Boolean(selItem?.track_expiry);
              return (
                <div key={idx} className="space-y-1.5">
                  <div className="grid grid-cols-12 gap-2 items-center">
                    <select
                      value={line.itemId}
                      onChange={(e) => {
                        const item = itemMap.get(e.target.value);
                        setGrnLines((prev) =>
                          prev.map((x, i) => (i === idx ? { ...x, itemId: e.target.value, unitCost: item?.unit_cost || x.unitCost } : x))
                        );
                      }}
                      className="glass-input col-span-6"
                    >
                      {data.consumableItems.map((i) => (
                        <option key={i.id} value={i.id}>{i.sku} — {i.name}</option>
                      ))}
                    </select>
                    <input
                      type="number"
                      min="1"
                      required
                      value={line.quantity}
                      onChange={(e) =>
                        setGrnLines((prev) =>
                          prev.map((x, i) => (i === idx ? { ...x, quantity: Math.max(1, Number(e.target.value) || 1) } : x))
                        )
                      }
                      className="glass-input col-span-2"
                      placeholder="Qty"
                    />
                    <input
                      type="number"
                      step="0.01"
                      value={line.unitCost}
                      onChange={(e) =>
                        setGrnLines((prev) =>
                          prev.map((x, i) => (i === idx ? { ...x, unitCost: Number(e.target.value) || 0 } : x))
                        )
                      }
                      className="glass-input col-span-3"
                      placeholder="Cost"
                    />
                    <button
                      type="button"
                      disabled={grnLines.length === 1}
                      onClick={() => setGrnLines((prev) => prev.filter((_, i) => i !== idx))}
                      className="col-span-1 p-1.5 text-rose-500 disabled:opacity-30"
                    >
                      <Trash2 size={13} />
                    </button>
                  </div>
                  {(needsLot || needsExp) && (
                    <div className="grid grid-cols-2 gap-2 pl-2">
                      {needsLot && (
                        <input
                          value={line.lotNumber || ''}
                          onChange={(e) =>
                            setGrnLines((prev) =>
                              prev.map((x, i) => (i === idx ? { ...x, lotNumber: e.target.value } : x))
                            )
                          }
                          placeholder="Lot / Batch #"
                          className="glass-input text-[11px]"
                        />
                      )}
                      {needsExp && (
                        <input
                          type="date"
                          value={line.expiryDate || ''}
                          onChange={(e) =>
                            setGrnLines((prev) =>
                              prev.map((x, i) => (i === idx ? { ...x, expiryDate: e.target.value } : x))
                            )
                          }
                          className="glass-input text-[11px]"
                        />
                      )}
                    </div>
                  )}
                </div>
              );
            })}
            <div className="pt-2 border-t border-wms-border-subtle flex justify-end gap-4 font-mono text-[11px]">
              <span>Subtotal: <strong>{formatSar(grnSubtotal)}</strong></span>
              <span>VAT (15%): <strong>{formatSar(grnSubtotal * 0.15)}</strong></span>
              <span className="text-emerald-600 dark:text-emerald-400">Total: <strong>{formatSar(grnSubtotal * 1.15)}</strong></span>
            </div>
          </div>

          <div className="flex justify-end gap-2.5 pt-3.5 border-t border-[var(--border-light)]">
            <button type="button" onClick={() => setGrnOpen(false)} className="glass-button-secondary">{t('cancel')}</button>
            <button type="submit" className="glass-button">Post GRN & Increment Stock</button>
          </div>
        </form>
      </Modal>

      {/* Multi-Line MIR Modal */}
      <Modal open={mirOpen} onClose={() => setMirOpen(false)} title="New Multi-Line Material Issue Request (MIR)" maxWidthClass="max-w-2xl">
        <form onSubmit={handleCreateMir} className="space-y-3 text-xs">
          <div className="grid grid-cols-3 gap-3">
            <div>
              <label className="block font-semibold mb-1">Issuing Site *</label>
              <select value={mirWh} onChange={(e) => setMirWh(e.target.value)} className="glass-input w-full">
                {data.warehouses.filter((w) => w.is_active).map((w) => (
                  <option key={w.id} value={w.id}>{w.code} — {w.name}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="block font-semibold mb-1">Department</label>
              <input value={mirDept} onChange={(e) => setMirDept(e.target.value)} className="glass-input w-full" />
            </div>
            <div>
              <label className="block font-semibold mb-1">Project Reference</label>
              <input value={mirProj} onChange={(e) => setMirProj(e.target.value)} className="glass-input w-full" />
            </div>
          </div>

          <div className="p-3 rounded-xl border border-wms-border-subtle space-y-2">
            <div className="flex items-center justify-between">
              <span className="font-bold">Requested Items</span>
              <button
                type="button"
                onClick={() => setMirLines((prev) => [...prev, { itemId: data.consumableItems[0]?.id || '', quantity: 1 }])}
                className="text-orange-500 font-semibold flex items-center gap-1"
              >
                <Plus size={12} /> Add Line
              </button>
            </div>
            {mirLines.map((line, idx) => {
              const stk = data.consumableStock.find((s) => s.item_id === line.itemId && s.warehouse_id === mirWh);
              const avail = stk ? stk.qty_on_hand - stk.qty_reserved : 0;
              return (
                <div key={idx} className="grid grid-cols-12 gap-2 items-center">
                  <select
                    value={line.itemId}
                    onChange={(e) =>
                      setMirLines((prev) => prev.map((x, i) => (i === idx ? { ...x, itemId: e.target.value } : x)))
                    }
                    className="glass-input col-span-7"
                  >
                    {data.consumableItems.map((i) => (
                      <option key={i.id} value={i.id}>{i.sku} — {i.name}</option>
                    ))}
                  </select>
                  <input
                    type="number"
                    min="1"
                    required
                    value={line.quantity}
                    onChange={(e) =>
                      setMirLines((prev) =>
                        prev.map((x, i) => (i === idx ? { ...x, quantity: Math.max(1, Number(e.target.value) || 1) } : x))
                      )
                    }
                    className="glass-input col-span-2"
                  />
                  <span className={`col-span-2 font-mono text-[10.5px] text-center ${avail < line.quantity ? 'text-rose-500 font-bold' : 'text-emerald-500'}`}>
                    Avail: {avail}
                  </span>
                  <button
                    type="button"
                    disabled={mirLines.length === 1}
                    onClick={() => setMirLines((prev) => prev.filter((_, i) => i !== idx))}
                    className="col-span-1 p-1.5 text-rose-500 disabled:opacity-30"
                  >
                    <Trash2 size={13} />
                  </button>
                </div>
              );
            })}
          </div>

          <div className="flex justify-end gap-2.5 pt-3.5 border-t border-[var(--border-light)]">
            <button type="button" onClick={() => setMirOpen(false)} className="glass-button-secondary">{t('cancel')}</button>
            <button type="submit" className="glass-button">Submit MIR</button>
          </div>
        </form>
      </Modal>

      {/* Add / Edit SKU Modal */}
      <Modal
        open={skuModalOpen}
        onClose={() => setSkuModalOpen(false)}
        title={editingSku ? `Edit SKU — ${editingSku.sku}` : 'Add Consumable SKU'}
        maxWidthClass="max-w-lg"
      >
        <form onSubmit={handleSaveSku} className="space-y-3 text-xs">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block font-semibold mb-1">SKU Code *</label>
              <input
                required
                disabled={Boolean(editingSku)}
                value={skuCode}
                onChange={(e) => setSkuCode(e.target.value)}
                className="glass-input w-full font-mono uppercase"
              />
            </div>
            <div>
              <label className="block font-semibold mb-1">Category</label>
              <select
                value={skuCat}
                onChange={(e) => setSkuCat(e.target.value as ConsumableCategory)}
                className="glass-select"
              >
                <option value="Safety & PPE">Safety & PPE</option>
                <option value="Electrical">Electrical</option>
                <option value="Plumbing">Plumbing</option>
                <option value="Fasteners & Hardware">Fasteners & Hardware</option>
                <option value="Maintenance Parts">Maintenance Parts</option>
                <option value="Site Supplies">Site Supplies</option>
              </select>
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block font-semibold mb-1">Name (English) *</label>
              <input required value={skuName} onChange={(e) => setSkuName(e.target.value)} className="glass-input w-full" />
            </div>
            <div>
              <label className="block font-semibold mb-1">Name (Arabic)</label>
              <input value={skuNameAr} onChange={(e) => setSkuNameAr(e.target.value)} className="glass-input w-full" />
            </div>
          </div>
          <div className="grid grid-cols-4 gap-2">
            <div>
              <label className="block font-semibold mb-1">Unit</label>
              <input value={skuUnit} onChange={(e) => setSkuUnit(e.target.value)} className="glass-input w-full" />
            </div>
            <div>
              <label className="block font-semibold mb-1">Unit Cost</label>
              <input type="number" min={0} step="0.01" value={skuCost} onChange={(e) => setSkuCost(Number(e.target.value))} className="glass-input w-full" />
            </div>
            <div>
              <label className="block font-semibold mb-1">Reorder Lvl</label>
              <input type="number" min={0} value={skuReorder} onChange={(e) => setSkuReorder(Number(e.target.value))} className="glass-input w-full" />
            </div>
            <div>
              <label className="block font-semibold mb-1">Min Order</label>
              <input type="number" min={1} value={skuMoq} onChange={(e) => setSkuMoq(Number(e.target.value))} className="glass-input w-full" />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3 items-end">
            <div>
              <label className="block font-semibold mb-1">Preferred Supplier</label>
              <select value={skuSupplier} onChange={(e) => setSkuSupplier(e.target.value)} className="glass-select">
                <option value="">None</option>
                {data.suppliers.map((s) => (
                  <option key={s.id} value={s.id}>{s.name}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="block font-semibold mb-1">Barcode (Optional)</label>
              <input
                value={skuBarcode}
                onChange={(e) => setSkuBarcode(e.target.value)}
                placeholder="EAN / Code-128"
                className="glass-input w-full font-mono"
              />
            </div>
          </div>
          <div className="flex items-center gap-5 pt-1">
            <label className="inline-flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={skuTrackLots}
                onChange={(e) => {
                  setSkuTrackLots(e.target.checked);
                  if (!e.target.checked) setSkuTrackExpiry(false);
                }}
              />
              <span className="font-semibold">Track Lots / Batches</span>
            </label>
            <label className={`inline-flex items-center gap-2 ${skuTrackLots ? 'cursor-pointer' : 'opacity-40 cursor-not-allowed'}`}>
              <input
                type="checkbox"
                disabled={!skuTrackLots}
                checked={skuTrackExpiry}
                onChange={(e) => setSkuTrackExpiry(e.target.checked)}
              />
              <span className="font-semibold">Track Expiry Date</span>
            </label>
          </div>
          <div className="flex justify-end gap-2.5 pt-3.5 border-t border-[var(--border-light)]">
            <button type="button" onClick={() => setSkuModalOpen(false)} className="glass-button-secondary">{t('cancel')}</button>
            <button type="submit" className="glass-button">{t('save')}</button>
          </div>
        </form>
      </Modal>

      {/* Add Supplier Modal */}
      <Modal open={supOpen} onClose={() => setSupOpen(false)} title="Add Supplier" maxWidthClass="max-w-md">
        <form onSubmit={handleAddSupplier} className="space-y-3 text-xs">
          <div>
            <label className="block font-semibold mb-1">Supplier Name *</label>
            <input required value={supName} onChange={(e) => setSupName(e.target.value)} className="glass-input w-full" />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block font-semibold mb-1">City</label>
              <input value={supCity} onChange={(e) => setSupCity(e.target.value)} className="glass-input w-full" />
            </div>
            <div>
              <label className="block font-semibold mb-1">Payment Terms</label>
              <input value={supTerms} onChange={(e) => setSupTerms(e.target.value)} className="glass-input w-full" />
            </div>
          </div>
          <div>
            <label className="block font-semibold mb-1">Phone</label>
            <input value={supPhone} onChange={(e) => setSupPhone(e.target.value)} className="glass-input w-full" />
          </div>
          <div className="flex justify-end gap-2.5 pt-3.5 border-t border-[var(--border-light)]">
            <button type="button" onClick={() => setSupOpen(false)} className="glass-button-secondary">{t('cancel')}</button>
            <button type="submit" className="glass-button">{t('save')}</button>
          </div>
        </form>
      </Modal>

      {/* Printable A4 GRN / MIR Slip Modal */}
      <Modal
        open={Boolean(printSlip)}
        onClose={() => setPrintSlip(null)}
        title={printSlip ? `${printSlip.kind} Document Preview` : ''}
        maxWidthClass="max-w-3xl"
      >
        {printSlip && (
          <div className="space-y-4 text-xs">
            {printSlip.kind === 'GRN' ? (
              (() => {
                const g = printSlip.doc as GoodsReceiptNote;
                return (
                  <A4DocumentSheet
                    docTitleEn="Goods Receipt Note (GRN)"
                    docTitleAr="سند استلام بضاعة"
                    docNumber={g.grn_no}
                    docDate={g.received_date}
                    meta={[
                      { label: 'Supplier', value: supMap.get(g.supplier_id)?.name || g.supplier_id },
                      { label: 'Receiving Site', value: whMap.get(g.warehouse_id)?.code || 'HQ' },
                      { label: 'PO Reference', value: g.po_no || '—' },
                      { label: 'Invoice No.', value: g.invoice_no || '—' },
                    ]}
                    columns={[
                      { header: 'SKU' },
                      { header: 'Item Description' },
                      { header: 'Qty', align: 'end' },
                      { header: 'Unit Cost', align: 'end' },
                      { header: 'Line Total', align: 'end' },
                    ]}
                    rows={g.lines.map((l) => [
                      <span key="s" className="font-mono font-bold text-orange-600">{l.sku}</span>,
                      l.item_name,
                      <span key="q" className="font-mono font-bold">{l.quantity}</span>,
                      <span key="u" className="font-mono">{formatSar(l.unit_cost)}</span>,
                      <span key="t" className="font-mono font-bold">{formatSar(l.quantity * l.unit_cost)}</span>,
                    ])}
                    subtotalSar={g.subtotal_amount ?? g.total_amount}
                    includeVat
                    preparedBy={g.received_by}
                    approvedBy="Warehouse Manager"
                    receiverName={g.received_by}
                    remarks={g.notes}
                  />
                );
              })()
            ) : (
              (() => {
                const m = printSlip.doc as MaterialIssueRequest;
                return (
                  <A4DocumentSheet
                    docTitleEn="Material Issue Request (MIR)"
                    docTitleAr="طلب صرف مواد"
                    docNumber={m.mir_no}
                    docDate={m.requested_at.slice(0, 10)}
                    meta={[
                      { label: 'Issuing Site', value: whMap.get(m.warehouse_id)?.code || 'HQ' },
                      { label: 'Department', value: m.department_name },
                      { label: 'Project Ref', value: m.project_ref },
                      { label: 'Status', value: m.status.toUpperCase() },
                    ]}
                    columns={[
                      { header: 'SKU' },
                      { header: 'Item Description' },
                      { header: 'Issued Qty', align: 'end' },
                    ]}
                    rows={m.lines.map((l) => [
                      <span key="s" className="font-mono font-bold text-orange-600">{l.sku}</span>,
                      l.item_name,
                      <span key="q" className="font-mono font-bold">{l.quantity}</span>,
                    ])}
                    preparedBy={m.requested_by}
                    approvedBy="Site Engineer / Manager"
                    receiverName={m.issued_by || m.requested_by}
                    remarks={m.notes}
                  />
                );
              })()
            )}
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
    </div>
  );
};

export default ConsumablesPage;
