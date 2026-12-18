import React, { useEffect, useMemo, useState } from 'react';
import { Plus, Printer, Trash2 } from 'lucide-react';
import { useAssetHub } from '../../store/assetHubStore';
import { useLanguage } from '../../context/LanguageContext';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import { Modal } from '../common/Modal';
import { A4DocumentSheet } from '../documents/A4DocumentSheet';
import { formatSar } from '../../lib/depreciation';
import { GoodsReceiptNote, MaterialIssueRequest, StockTransfer } from '../../types/assetHub';

/* 1. Receive GRN Modal */
interface ReceiveGrnModalProps {
  open: boolean;
  onClose: () => void;
  lockedWarehouseId?: string;
  prefillItemId?: string;
}

export const ReceiveGrnModal: React.FC<ReceiveGrnModalProps> = ({
  open,
  onClose,
  lockedWarehouseId,
  prefillItemId,
}) => {
  const { data, createGrn } = useAssetHub();
  const { lang, t } = useLanguage();
  const { currentUser } = useAuth();
  const { showToast } = useToast();

  const activeWarehouses = useMemo(
    () => data.warehouses.filter((w) => w.is_active),
    [data.warehouses]
  );
  const itemMap = useMemo(
    () => new Map(data.consumableItems.map((i) => [i.id, i])),
    [data.consumableItems]
  );

  const [whId, setWhId] = useState(lockedWarehouseId || activeWarehouses[0]?.id || 'wh-glf');
  const [poNo, setPoNo] = useState('POD-2026/27-955');
  const [supplierId, setSupplierId] = useState(data.suppliers[0]?.id || '');
  const [invoiceNo, setInvoiceNo] = useState('');
  const [notes, setNotes] = useState('');
  const [postNow, setPostNow] = useState(true);
  const [lines, setLines] = useState<{ itemId: string; quantity: number; unitCost: number }[]>([
    {
      itemId: data.consumableItems[0]?.id || '',
      quantity: 25,
      unitCost: data.consumableItems[0]?.unit_cost || 25,
    },
  ]);

  useEffect(() => {
    if (!open) return;
    if (lockedWarehouseId) setWhId(lockedWarehouseId);
    const item = prefillItemId ? itemMap.get(prefillItemId) : data.consumableItems[0];
    if (item) {
      setSupplierId(item.preferred_supplier_id || data.suppliers[0]?.id || '');
      setLines([
        {
          itemId: item.id,
          quantity: item.min_order_qty || 25,
          unitCost: item.unit_cost || 25,
        },
      ]);
    }
  }, [open, lockedWarehouseId, prefillItemId, itemMap, data.consumableItems, data.suppliers]);

  const targetWh = data.warehouses.find((w) => w.id === whId);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const res = createGrn({
      poNo,
      supplierId,
      warehouseId: whId,
      invoiceNo,
      notes,
      lines,
      postImmediately: postNow,
      actor: currentUser.fullName,
    });
    if (!res.ok) {
      showToast({ type: 'error', title: 'GRN Failed', message: res.error || 'Could not create GRN.' });
      return;
    }
    showToast({
      type: 'success',
      title: postNow ? 'GRN Posted' : 'GRN Saved as Draft',
      message: `Stock received at ${targetWh?.code || whId}.`,
    });
    onClose();
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={`Receive Goods (GRN)${targetWh ? ` — ${targetWh.code}` : ''}`}
      subtitle={targetWh ? (lang === 'ar' ? targetWh.name_ar : targetWh.name) : 'Supplier Goods Receipt'}
      maxWidthClass="max-w-2xl"
    >
      <form onSubmit={handleSubmit} className="space-y-3 text-xs">
        {!lockedWarehouseId && (
          <div>
            <label className="fleet-form-label">Receiving Location *</label>
            <select value={whId} onChange={(e) => setWhId(e.target.value)} className="glass-select">
              {activeWarehouses.map((w) => (
                <option key={w.id} value={w.id}>
                  {w.code} — {lang === 'ar' ? w.name_ar : w.name}
                </option>
              ))}
            </select>
          </div>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div>
            <label className="fleet-form-label">PO Number *</label>
            <input required value={poNo} onChange={(e) => setPoNo(e.target.value)} className="glass-input w-full" />
          </div>
          <div>
            <label className="fleet-form-label">Supplier *</label>
            <select value={supplierId} onChange={(e) => setSupplierId(e.target.value)} className="glass-select">
              {data.suppliers.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="fleet-form-label">Supplier Invoice #</label>
            <input
              value={invoiceNo}
              onChange={(e) => setInvoiceNo(e.target.value)}
              placeholder="INV-2026-..."
              className="glass-input w-full"
            />
          </div>
        </div>

        <div className="space-y-2">
          <div className="flex items-center justify-between">
            <span className="fleet-form-label m-0">Line Items</span>
            <button
              type="button"
              onClick={() =>
                setLines((prev) => [
                  ...prev,
                  {
                    itemId: data.consumableItems[0]?.id || '',
                    quantity: 10,
                    unitCost: data.consumableItems[0]?.unit_cost || 10,
                  },
                ])
              }
              className="text-orange-500 font-bold flex items-center gap-1"
            >
              <Plus size={12} /> Add Line
            </button>
          </div>
          {lines.map((line, idx) => (
            <div key={idx} className="grid grid-cols-12 gap-2 items-center">
              <select
                value={line.itemId}
                onChange={(e) => {
                  const it = itemMap.get(e.target.value);
                  setLines((prev) =>
                    prev.map((l, i) =>
                      i === idx ? { ...l, itemId: e.target.value, unitCost: it?.unit_cost || l.unitCost } : l
                    )
                  );
                }}
                className="glass-select col-span-6"
              >
                {data.consumableItems.map((it) => (
                  <option key={it.id} value={it.id}>
                    {it.sku} — {it.name}
                  </option>
                ))}
              </select>
              <input
                type="number"
                min={1}
                value={line.quantity}
                onChange={(e) =>
                  setLines((prev) =>
                    prev.map((l, i) => (i === idx ? { ...l, quantity: Number(e.target.value) } : l))
                  )
                }
                className="glass-input col-span-2"
                placeholder="Qty"
              />
              <input
                type="number"
                min={0}
                step="0.01"
                value={line.unitCost}
                onChange={(e) =>
                  setLines((prev) =>
                    prev.map((l, i) => (i === idx ? { ...l, unitCost: Number(e.target.value) } : l))
                  )
                }
                className="glass-input col-span-3"
                placeholder="Cost"
              />
              {lines.length > 1 && (
                <button
                  type="button"
                  onClick={() => setLines((prev) => prev.filter((_, i) => i !== idx))}
                  className="col-span-1 text-rose-500 flex justify-center"
                >
                  <Trash2 size={14} />
                </button>
              )}
            </div>
          ))}
        </div>

        <div>
          <label className="fleet-form-label">Notes</label>
          <input value={notes} onChange={(e) => setNotes(e.target.value)} className="glass-input w-full" />
        </div>

        <label className="flex items-center gap-2 text-xs font-medium cursor-pointer">
          <input type="checkbox" checked={postNow} onChange={(e) => setPostNow(e.target.checked)} />
          Post immediately to {targetWh?.code || 'warehouse'} stock
        </label>

        <div className="flex justify-end gap-2 pt-3 border-t border-[var(--border-light)]">
          <button type="button" onClick={onClose} className="glass-button-secondary">
            {t('cancel')}
          </button>
          <button type="submit" className="glass-button">
            Create GRN
          </button>
        </div>
      </form>
    </Modal>
  );
};

/* 2. Stock Transfer Modal */
interface StockTransferModalProps {
  open: boolean;
  onClose: () => void;
  lockedWarehouseId?: string;
  defaultDirection?: 'out' | 'in';
  prefillCounterpartyId?: string;
  prefillItemId?: string;
}

export const StockTransferModal: React.FC<StockTransferModalProps> = ({
  open,
  onClose,
  lockedWarehouseId,
  defaultDirection = 'out',
  prefillCounterpartyId,
  prefillItemId,
}) => {
  const { data, createStockTransfer } = useAssetHub();
  const { lang, t } = useLanguage();
  const { currentUser } = useAuth();
  const { showToast } = useToast();

  const activeWarehouses = useMemo(
    () => data.warehouses.filter((w) => w.is_active),
    [data.warehouses]
  );
  const whMap = useMemo(() => new Map(data.warehouses.map((w) => [w.id, w])), [data.warehouses]);

  const [direction, setDirection] = useState<'out' | 'in'>(defaultDirection);
  const [fromWhId, setFromWhId] = useState(lockedWarehouseId || activeWarehouses[0]?.id || 'wh-glf');
  const [toWhId, setToWhId] = useState(
    activeWarehouses.find((w) => w.id !== (lockedWarehouseId || activeWarehouses[0]?.id))?.id || ''
  );
  const [counterpartyId, setCounterpartyId] = useState('');
  const [driverOrVehicle, setDriverOrVehicle] = useState('');
  const [notes, setNotes] = useState('');
  const [dispatchNow, setDispatchNow] = useState(true);
  const [lines, setLines] = useState<{ itemId: string; quantity: number }[]>([
    { itemId: data.consumableItems[0]?.id || '', quantity: 10 },
  ]);

  const otherWarehouses = useMemo(
    () => activeWarehouses.filter((w) => w.id !== lockedWarehouseId),
    [activeWarehouses, lockedWarehouseId]
  );

  useEffect(() => {
    if (!open) return;
    setDirection(defaultDirection);
    setDispatchNow(defaultDirection === 'out');
    if (lockedWarehouseId) {
      const nextCounterparty =
        prefillCounterpartyId && prefillCounterpartyId !== lockedWarehouseId
          ? prefillCounterpartyId
          : otherWarehouses[0]?.id || '';
      setCounterpartyId(nextCounterparty);
    } else {
      const initialFrom = activeWarehouses[0]?.id || 'wh-glf';
      setFromWhId(initialFrom);
      setToWhId(activeWarehouses.find((w) => w.id !== initialFrom)?.id || '');
    }
    if (prefillItemId) {
      setLines([{ itemId: prefillItemId, quantity: 10 }]);
    } else {
      setLines([{ itemId: data.consumableItems[0]?.id || '', quantity: 10 }]);
    }
  }, [
    open,
    lockedWarehouseId,
    defaultDirection,
    prefillCounterpartyId,
    prefillItemId,
    otherWarehouses,
    activeWarehouses,
    data.consumableItems,
  ]);

  const effectiveFromId = lockedWarehouseId
    ? direction === 'out'
      ? lockedWarehouseId
      : counterpartyId
    : fromWhId;
  const effectiveToId = lockedWarehouseId
    ? direction === 'out'
      ? counterpartyId
      : lockedWarehouseId
    : toWhId;

  const getAvailableQty = (itemId: string, whId: string): number => {
    const stk = data.consumableStock.find((s) => s.item_id === itemId && s.warehouse_id === whId);
    return stk ? Math.max(0, stk.qty_on_hand - stk.qty_reserved) : 0;
  };

  const handleGlobalFromChange = (nextFrom: string) => {
    setFromWhId(nextFrom);
    if (nextFrom === toWhId) {
      const alt = activeWarehouses.find((w) => w.id !== nextFrom);
      if (alt) setToWhId(alt.id);
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const res = createStockTransfer({
      fromWarehouseId: effectiveFromId,
      toWarehouseId: effectiveToId,
      lines,
      driverOrVehicle,
      notes,
      dispatchImmediately: dispatchNow,
      actor: currentUser.fullName,
    });
    if (!res.ok) {
      showToast({ type: 'error', title: 'Transfer Failed', message: res.error || 'Could not create transfer.' });
      return;
    }
    showToast({
      type: 'success',
      title: dispatchNow ? 'Transfer Dispatched' : 'Transfer Requested',
      message: `${whMap.get(effectiveFromId)?.code} → ${whMap.get(effectiveToId)?.code}`,
    });
    setDriverOrVehicle('');
    setNotes('');
    onClose();
  };

  const lockedWh = lockedWarehouseId ? whMap.get(lockedWarehouseId) : null;

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={lockedWh ? `Stock Transfer (STO) — ${lockedWh.code}` : 'New Inter-Warehouse Stock Transfer'}
      subtitle="Move unreserved consumable stock between warehouses and project sites"
      maxWidthClass="max-w-2xl"
    >
      <form onSubmit={handleSubmit} className="space-y-3 text-xs">
        {lockedWarehouseId && lockedWh ? (
          <>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setDirection('out')}
                className={`fleet-filter-btn justify-center ${direction === 'out' ? 'active' : ''}`}
              >
                Dispatch Out (From {lockedWh.code})
              </button>
              <button
                type="button"
                onClick={() => {
                  setDirection('in');
                  setDispatchNow(false);
                }}
                className={`fleet-filter-btn justify-center ${direction === 'in' ? 'active' : ''}`}
              >
                Request In (To {lockedWh.code})
              </button>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="fleet-form-label">
                  {direction === 'out' ? 'Destination Location *' : 'Source Location *'}
                </label>
                <select
                  value={counterpartyId}
                  onChange={(e) => setCounterpartyId(e.target.value)}
                  className="glass-select"
                >
                  {otherWarehouses.map((w) => (
                    <option key={w.id} value={w.id}>
                      {w.code} — {lang === 'ar' ? w.name_ar : w.name}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="fleet-form-label">Driver / Vehicle</label>
                <input
                  value={driverOrVehicle}
                  onChange={(e) => setDriverOrVehicle(e.target.value)}
                  placeholder="e.g. RUWA Flatbed #2"
                  className="glass-input w-full"
                />
              </div>
            </div>
          </>
        ) : (
          <>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="fleet-form-label">From Location *</label>
                <select
                  value={fromWhId}
                  onChange={(e) => handleGlobalFromChange(e.target.value)}
                  className="glass-select"
                >
                  {activeWarehouses.map((w) => (
                    <option key={w.id} value={w.id}>
                      {w.code} — {lang === 'ar' ? w.name_ar : w.name}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="fleet-form-label">To Location *</label>
                <select value={toWhId} onChange={(e) => setToWhId(e.target.value)} className="glass-select">
                  {activeWarehouses
                    .filter((w) => w.id !== fromWhId)
                    .map((w) => (
                      <option key={w.id} value={w.id}>
                        {w.code} — {lang === 'ar' ? w.name_ar : w.name}
                      </option>
                    ))}
                </select>
              </div>
            </div>
            <div>
              <label className="fleet-form-label">Driver / Vehicle</label>
              <input
                value={driverOrVehicle}
                onChange={(e) => setDriverOrVehicle(e.target.value)}
                placeholder="e.g. RUWA Flatbed #2"
                className="glass-input w-full"
              />
            </div>
          </>
        )}

        <div className="space-y-2">
          <div className="flex items-center justify-between">
            <span className="fleet-form-label m-0">
              Items (available unreserved at {whMap.get(effectiveFromId)?.code || 'source'})
            </span>
            <button
              type="button"
              onClick={() =>
                setLines((prev) => [...prev, { itemId: data.consumableItems[0]?.id || '', quantity: 5 }])
              }
              className="text-orange-500 font-bold flex items-center gap-1"
            >
              <Plus size={12} /> Add Line
            </button>
          </div>
          {lines.map((line, idx) => {
            const avail = getAvailableQty(line.itemId, effectiveFromId);
            return (
              <div key={idx} className="grid grid-cols-12 gap-2 items-center">
                <select
                  value={line.itemId}
                  onChange={(e) =>
                    setLines((prev) =>
                      prev.map((l, i) => (i === idx ? { ...l, itemId: e.target.value } : l))
                    )
                  }
                  className="glass-select col-span-7"
                >
                  {data.consumableItems.map((it) => (
                    <option key={it.id} value={it.id}>
                      {it.sku} — {it.name} (Avail: {getAvailableQty(it.id, effectiveFromId)})
                    </option>
                  ))}
                </select>
                <input
                  type="number"
                  min={1}
                  value={line.quantity}
                  onChange={(e) =>
                    setLines((prev) =>
                      prev.map((l, i) => (i === idx ? { ...l, quantity: Number(e.target.value) } : l))
                    )
                  }
                  className="glass-input col-span-2"
                />
                <span className="col-span-2 text-[11px] font-mono text-slate-500">Avail: {avail}</span>
                {lines.length > 1 && (
                  <button
                    type="button"
                    onClick={() => setLines((prev) => prev.filter((_, i) => i !== idx))}
                    className="col-span-1 text-rose-500 flex justify-center"
                  >
                    <Trash2 size={14} />
                  </button>
                )}
              </div>
            );
          })}
        </div>

        <div>
          <label className="fleet-form-label">Notes</label>
          <input value={notes} onChange={(e) => setNotes(e.target.value)} className="glass-input w-full" />
        </div>

        <label className="flex items-center gap-2 text-xs font-medium cursor-pointer">
          <input
            type="checkbox"
            checked={dispatchNow}
            onChange={(e) => setDispatchNow(e.target.checked)}
          />
          Dispatch immediately (deduct from {whMap.get(effectiveFromId)?.code} and mark In Transit)
        </label>

        <div className="flex justify-end gap-2 pt-3 border-t border-[var(--border-light)]">
          <button type="button" onClick={onClose} className="glass-button-secondary">
            {t('cancel')}
          </button>
          <button type="submit" className="glass-button">
            {dispatchNow ? 'Dispatch Transfer' : 'Request Transfer'}
          </button>
        </div>
      </form>
    </Modal>
  );
};

/* 3. Issue MIR Modal */
interface IssueMirModalProps {
  open: boolean;
  onClose: () => void;
  lockedWarehouseId?: string;
}

export const IssueMirModal: React.FC<IssueMirModalProps> = ({ open, onClose, lockedWarehouseId }) => {
  const { data, createMir } = useAssetHub();
  const { lang, t } = useLanguage();
  const { currentUser } = useAuth();
  const { showToast } = useToast();

  const activeWarehouses = useMemo(
    () => data.warehouses.filter((w) => w.is_active),
    [data.warehouses]
  );
  const [whId, setWhId] = useState(lockedWarehouseId || activeWarehouses[0]?.id || 'wh-tph');
  const [dept, setDept] = useState('Site Operations');
  const [projRef, setProjRef] = useState('');
  const [notes, setNotes] = useState('');
  const [lines, setLines] = useState<{ itemId: string; quantity: number }[]>([
    { itemId: data.consumableItems[0]?.id || '', quantity: 5 },
  ]);

  useEffect(() => {
    if (open && lockedWarehouseId) setWhId(lockedWarehouseId);
  }, [open, lockedWarehouseId]);

  const targetWh = data.warehouses.find((w) => w.id === whId);

  const getAvailableQty = (itemId: string): number => {
    const stk = data.consumableStock.find((s) => s.item_id === itemId && s.warehouse_id === whId);
    return stk ? Math.max(0, stk.qty_on_hand - stk.qty_reserved) : 0;
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const res = createMir({
      warehouseId: whId,
      departmentName: dept,
      projectRef: projRef || `${targetWh?.code || 'SITE'}-OPS`,
      notes,
      lines,
      actor: currentUser.fullName,
    });
    if (!res.ok) {
      showToast({ type: 'error', title: 'MIR Failed', message: res.error || 'Could not create MIR.' });
      return;
    }
    showToast({
      type: 'success',
      title: 'MIR Submitted',
      message: `Material issue request submitted for ${targetWh?.code || whId}.`,
    });
    onClose();
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={`Issue Material (MIR)${targetWh ? ` — ${targetWh.code}` : ''}`}
      subtitle={targetWh ? (lang === 'ar' ? targetWh.name_ar : targetWh.name) : 'Material Issue Request'}
      maxWidthClass="max-w-2xl"
    >
      <form onSubmit={handleSubmit} className="space-y-3 text-xs">
        {!lockedWarehouseId && (
          <div>
            <label className="fleet-form-label">Issuing Location *</label>
            <select value={whId} onChange={(e) => setWhId(e.target.value)} className="glass-select">
              {activeWarehouses.map((w) => (
                <option key={w.id} value={w.id}>
                  {w.code} — {lang === 'ar' ? w.name_ar : w.name}
                </option>
              ))}
            </select>
          </div>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label className="fleet-form-label">Department / Crew *</label>
            <input required value={dept} onChange={(e) => setDept(e.target.value)} className="glass-input w-full" />
          </div>
          <div>
            <label className="fleet-form-label">Project / Cost Ref</label>
            <input
              value={projRef}
              onChange={(e) => setProjRef(e.target.value)}
              placeholder={`${targetWh?.code || 'SITE'}-OPS`}
              className="glass-input w-full"
            />
          </div>
        </div>

        <div className="space-y-2">
          <div className="flex items-center justify-between">
            <span className="fleet-form-label m-0">
              Items (available unreserved at {targetWh?.code || 'site'})
            </span>
            <button
              type="button"
              onClick={() =>
                setLines((prev) => [...prev, { itemId: data.consumableItems[0]?.id || '', quantity: 5 }])
              }
              className="text-orange-500 font-bold flex items-center gap-1"
            >
              <Plus size={12} /> Add Line
            </button>
          </div>
          {lines.map((line, idx) => (
            <div key={idx} className="grid grid-cols-12 gap-2 items-center">
              <select
                value={line.itemId}
                onChange={(e) =>
                  setLines((prev) =>
                    prev.map((l, i) => (i === idx ? { ...l, itemId: e.target.value } : l))
                  )
                }
                className="glass-select col-span-8"
              >
                {data.consumableItems.map((it) => (
                  <option key={it.id} value={it.id}>
                    {it.sku} — {it.name} (Avail: {getAvailableQty(it.id)})
                  </option>
                ))}
              </select>
              <input
                type="number"
                min={1}
                value={line.quantity}
                onChange={(e) =>
                  setLines((prev) =>
                    prev.map((l, i) => (i === idx ? { ...l, quantity: Number(e.target.value) } : l))
                  )
                }
                className="glass-input col-span-3"
              />
              {lines.length > 1 && (
                <button
                  type="button"
                  onClick={() => setLines((prev) => prev.filter((_, i) => i !== idx))}
                  className="col-span-1 text-rose-500 flex justify-center"
                >
                  <Trash2 size={14} />
                </button>
              )}
            </div>
          ))}
        </div>

        <div>
          <label className="fleet-form-label">Notes</label>
          <input value={notes} onChange={(e) => setNotes(e.target.value)} className="glass-input w-full" />
        </div>

        <div className="flex justify-end gap-2 pt-3 border-t border-[var(--border-light)]">
          <button type="button" onClick={onClose} className="glass-button-secondary">
            {t('cancel')}
          </button>
          <button type="submit" className="glass-button">
            Submit MIR
          </button>
        </div>
      </form>
    </Modal>
  );
};

/* 4. Receive Stock Transfer Modal (with Partial/Variance support) */
interface ReceiveTransferModalProps {
  transfer: StockTransfer | null;
  onClose: () => void;
}

export const ReceiveTransferModal: React.FC<ReceiveTransferModalProps> = ({ transfer, onClose }) => {
  const { data, receiveStockTransfer } = useAssetHub();
  const { currentUser } = useAuth();
  const { showToast } = useToast();
  const { t } = useLanguage();

  const whMap = useMemo(() => new Map(data.warehouses.map((w) => [w.id, w])), [data.warehouses]);

  const [entries, setEntries] = useState<
    { lineId: string; itemName: string; sku: string; dispatchedQty: number; unit: string; receivedQty: number; varianceReason: string }[]
  >([]);

  useEffect(() => {
    if (!transfer) return;
    setEntries(
      transfer.lines.map((l) => ({
        lineId: l.id,
        itemName: l.item_name,
        sku: l.sku,
        dispatchedQty: l.quantity,
        unit: l.unit,
        receivedQty: l.quantity,
        varianceReason: '',
      }))
    );
  }, [transfer]);

  if (!transfer) return null;

  const fromCode = whMap.get(transfer.from_warehouse_id)?.code || transfer.from_warehouse_id;
  const toCode = whMap.get(transfer.to_warehouse_id)?.code || transfer.to_warehouse_id;

  const handleConfirm = (e: React.FormEvent) => {
    e.preventDefault();
    const res = receiveStockTransfer(transfer.id, currentUser.fullName, {
      receivedLines: entries.map((en) => ({
        lineId: en.lineId,
        receivedQty: en.receivedQty,
        varianceReason: en.varianceReason,
      })),
    });
    if (!res.ok) {
      showToast({ type: 'error', title: 'Receipt Failed', message: res.error || '' });
      return;
    }
    const hasVar = entries.some((en) => en.receivedQty !== en.dispatchedQty);
    showToast({
      type: hasVar ? 'warning' : 'success',
      title: hasVar ? 'Received with Variance' : 'Stock Received',
      message: `${transfer.transfer_no} added to ${toCode} stock.`,
    });
    onClose();
  };

  return (
    <Modal
      open={Boolean(transfer)}
      onClose={onClose}
      title={`Confirm Receipt — ${transfer.transfer_no}`}
      subtitle={`${fromCode} → ${toCode} • Verify arrived quantities`}
      maxWidthClass="max-w-2xl"
    >
      <form onSubmit={handleConfirm} className="space-y-3 text-xs">
        <div className="space-y-2.5">
          {entries.map((en, idx) => {
            const hasDiff = en.receivedQty !== en.dispatchedQty;
            return (
              <div key={en.lineId} className="p-3 rounded-lg border border-[var(--border-light)] space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <span className="font-mono font-bold text-orange-500 mr-2">{en.sku}</span>
                    <span className="font-semibold text-slate-900 dark:text-white">{en.itemName}</span>
                  </div>
                  <div className="flex items-center gap-3">
                    <span className="text-slate-500">
                      Dispatched: <strong className="font-mono">{en.dispatchedQty} {en.unit}</strong>
                    </span>
                    <label className="flex items-center gap-1.5 font-semibold">
                      Received:
                      <input
                        type="number"
                        min={0}
                        value={en.receivedQty}
                        onChange={(e) =>
                          setEntries((prev) =>
                            prev.map((row, i) =>
                              i === idx ? { ...row, receivedQty: Math.max(0, Number(e.target.value)) } : row
                            )
                          )
                        }
                        className="glass-input w-20 font-mono"
                      />
                    </label>
                  </div>
                </div>
                {hasDiff && (
                  <div>
                    <input
                      required
                      value={en.varianceReason}
                      onChange={(e) =>
                        setEntries((prev) =>
                          prev.map((row, i) =>
                            i === idx ? { ...row, varianceReason: e.target.value } : row
                          )
                        )
                      }
                      placeholder="Explain variance (e.g. 2 units damaged in transit, short-shipped)"
                      className="glass-input w-full border-amber-500/40"
                    />
                  </div>
                )}
              </div>
            );
          })}
        </div>

        <div className="flex justify-end gap-2 pt-3 border-t border-[var(--border-light)]">
          <button type="button" onClick={onClose} className="glass-button-secondary">
            {t('cancel')}
          </button>
          <button type="submit" className="glass-button">
            Confirm Receipt
          </button>
        </div>
      </form>
    </Modal>
  );
};

/* 5. Printable A4 Document Modal (GRN, MIR, STO) */
export type PrintableStoreDoc =
  | { kind: 'GRN'; data: GoodsReceiptNote }
  | { kind: 'MIR'; data: MaterialIssueRequest }
  | { kind: 'STO'; data: StockTransfer };

interface StoreDocumentPrintModalProps {
  doc: PrintableStoreDoc | null;
  onClose: () => void;
}

export const StoreDocumentPrintModal: React.FC<StoreDocumentPrintModalProps> = ({ doc, onClose }) => {
  const { data } = useAssetHub();
  const { t } = useLanguage();

  const whMap = useMemo(() => new Map(data.warehouses.map((w) => [w.id, w])), [data.warehouses]);
  const supMap = useMemo(() => new Map(data.suppliers.map((s) => [s.id, s])), [data.suppliers]);

  return (
    <Modal
      open={Boolean(doc)}
      onClose={onClose}
      title={doc ? `${doc.kind} Document Preview` : ''}
      maxWidthClass="max-w-3xl"
    >
      {doc && (
        <div className="space-y-4 text-xs">
          {doc.kind === 'GRN' && (
            <A4DocumentSheet
              docTitleEn="Goods Receipt Note (GRN)"
              docTitleAr="سند استلام بضاعة"
              docNumber={doc.data.grn_no}
              docDate={doc.data.received_date}
              statusLabel="RECEIVED"
              meta={[
                { label: 'Supplier / المورد', value: supMap.get(doc.data.supplier_id)?.name || doc.data.supplier_id },
                { label: 'Receiving Site / الموقع', value: whMap.get(doc.data.warehouse_id)?.code || 'HQ' },
                { label: 'PO Reference / رقم أمر الشراء', value: doc.data.po_no || '—' },
                { label: 'Invoice No. / رقم الفاتورة', value: doc.data.invoice_no || '—' },
              ]}
              columns={[
                { header: 'SKU', headerAr: 'الرمز' },
                { header: 'Item Description', headerAr: 'وصف المادة' },
                { header: 'Qty', headerAr: 'الكمية', align: 'end' },
                { header: 'Unit Cost', headerAr: 'سعر الوحدة', align: 'end' },
                { header: 'Line Total', headerAr: 'الإجمالي', align: 'end' },
              ]}
              rows={doc.data.lines.map((l) => [
                <span key="s" className="font-mono font-bold text-orange-600">{l.sku}</span>,
                l.item_name,
                <span key="q" className="font-mono font-bold">{l.quantity}</span>,
                <span key="u" className="font-mono">{formatSar(l.unit_cost)}</span>,
                <span key="t" className="font-mono font-bold">{formatSar(l.quantity * l.unit_cost)}</span>,
              ])}
              subtotalSar={doc.data.subtotal_amount ?? doc.data.total_amount}
              includeVat
              signatureBlocks={[
                { role: 'Received By', roleAr: 'استلمه', name: doc.data.received_by },
                { role: 'Inspected By', roleAr: 'فحصه', name: 'QA / Storekeeper' },
                { role: 'Approved By', roleAr: 'اعتمده', name: 'Warehouse Manager', showStamp: true },
              ]}
              remarks={doc.data.notes}
              termsText="All goods listed above have been physically inspected and received in good order unless otherwise noted in remarks."
            />
          )}

          {doc.kind === 'MIR' && (
            <A4DocumentSheet
              docTitleEn="Material Issue Request (MIR)"
              docTitleAr="طلب صرف مواد"
              docNumber={doc.data.mir_no}
              docDate={doc.data.requested_at.slice(0, 10)}
              statusLabel={doc.data.status.toUpperCase()}
              meta={[
                { label: 'Issuing Site / الموقع', value: whMap.get(doc.data.warehouse_id)?.code || 'HQ' },
                { label: 'Department / القسم', value: doc.data.department_name },
                { label: 'Project Ref / المشروع', value: doc.data.project_ref },
                { label: 'Status / الحالة', value: doc.data.status.toUpperCase() },
              ]}
              columns={[
                { header: 'SKU', headerAr: 'الرمز' },
                { header: 'Item Description', headerAr: 'وصف المادة' },
                { header: 'Qty Issued', headerAr: 'الكمية المصروفة', align: 'end' },
              ]}
              rows={doc.data.lines.map((l) => [
                <span key="s" className="font-mono font-bold text-orange-600">{l.sku}</span>,
                l.item_name,
                <span key="q" className="font-mono font-bold">{l.quantity}</span>,
              ])}
              signatureBlocks={[
                { role: 'Requested By', roleAr: 'مقدم الطلب', name: doc.data.requested_by },
                { role: 'Approved By', roleAr: 'اعتمده', name: doc.data.approved_by || 'Site Engineer / Manager', showStamp: true },
                { role: 'Issued / Received', roleAr: 'الصرف / الاستلام', name: doc.data.issued_by || doc.data.requested_by },
              ]}
              remarks={doc.data.notes}
              termsText="Issued materials are charged to the stated department/project cost center."
            />
          )}

          {doc.kind === 'STO' && (
            <A4DocumentSheet
              docTitleEn="Stock Transfer Delivery Note (STO)"
              docTitleAr="إشعار تسليم وتحويل مخزون"
              docNumber={doc.data.transfer_no}
              docDate={(doc.data.dispatched_at || doc.data.requested_at).slice(0, 10)}
              statusLabel={doc.data.status.replace('_', ' ').toUpperCase()}
              meta={[
                {
                  label: 'From Location / من',
                  value: whMap.get(doc.data.from_warehouse_id)?.code || doc.data.from_warehouse_id,
                },
                {
                  label: 'To Location / إلى',
                  value: whMap.get(doc.data.to_warehouse_id)?.code || doc.data.to_warehouse_id,
                },
                { label: 'Driver / Vehicle', value: doc.data.driver_or_vehicle || '—' },
                { label: 'Status / الحالة', value: doc.data.status.replace('_', ' ').toUpperCase() },
              ]}
              columns={[
                { header: 'SKU', headerAr: 'الرمز' },
                { header: 'Item Description', headerAr: 'وصف المادة' },
                { header: 'Dispatched', headerAr: 'المرسل', align: 'end' },
                { header: 'Received', headerAr: 'المستلم', align: 'end' },
                { header: 'Variance', headerAr: 'الفرق', align: 'end' },
                { header: 'Unit', headerAr: 'الوحدة', align: 'center' },
              ]}
              rows={doc.data.lines.map((l) => {
                const hasRecv = l.received_quantity !== undefined && l.received_quantity !== null;
                const variance = hasRecv ? l.received_quantity! - l.quantity : null;
                return [
                  <span key="s" className="font-mono font-bold text-orange-600">{l.sku}</span>,
                  l.item_name,
                  <span key="dq" className="font-mono font-bold">{l.quantity}</span>,
                  <span key="rq" className="font-mono font-bold">
                    {hasRecv ? l.received_quantity : '—'}
                  </span>,
                  <span
                    key="vr"
                    className={`font-mono font-bold ${
                      variance === null ? 'text-slate-400' : variance === 0 ? 'text-emerald-700' : 'text-rose-600'
                    }`}
                  >
                    {variance === null ? '—' : variance === 0 ? '0' : variance > 0 ? `+${variance}` : variance}
                  </span>,
                  <span key="u" className="font-mono">{l.unit}</span>,
                ];
              })}
              signatureBlocks={[
                { role: 'Requested By', roleAr: 'طالب التحويل', name: doc.data.requested_by },
                { role: 'Dispatched By', roleAr: 'المرسل', name: doc.data.dispatched_by || 'Warehouse Storekeeper', showStamp: true },
                { role: 'Carrier / Driver', roleAr: 'السائق', name: doc.data.driver_or_vehicle || 'Fleet Driver' },
                { role: 'Received By', roleAr: 'المستلم', name: doc.data.received_by || 'Pending Site Receipt' },
              ]}
              remarks={doc.data.notes}
              termsText="Verify seal integrity and quantities upon arrival. Report any variance within 24 hours."
            />
          )}

          <div className="flex justify-end no-print">
            <button type="button" onClick={() => window.print()} className="glass-button">
              <Printer size={14} /> {t('print')}
            </button>
          </div>
        </div>
      )}
    </Modal>
  );
};
