import React, { useEffect, useMemo, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { ArrowLeftRight, Plus, Send, CheckCircle, XCircle, Printer } from 'lucide-react';
import { useAssetHub } from '../store/assetHubStore';
import { useWarehouseScope } from '../context/WarehouseContext';
import { useLanguage } from '../context/LanguageContext';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { PageHeader } from '../components/common/PageHeader';
import { DataTable, Column } from '../components/common/DataTable';
import { StatusBadge } from '../components/common/StatusBadge';
import { Modal } from '../components/common/Modal';
import { GovernanceBanner } from '../components/common/GovernanceBanner';
import { A4DocumentSheet } from '../components/documents/A4DocumentSheet';
import { QrCodeSvg } from '../components/documents/QrCodeSvg';
import { AssetTransfer, TransferStatus } from '../types/assetHub';

export const TransfersPage: React.FC = () => {
  const { data, createTransfer, dispatchTransfer, receiveTransfer, cancelTransfer } = useAssetHub();
  const { selectedWarehouseId } = useWarehouseScope();
  const { t } = useLanguage();
  const { currentUser, canManageTransfers, canApproveRequests } = useAuth();
  const { showToast } = useToast();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();

  const [tab, setTab] = useState<'all' | TransferStatus>('all');
  const [modalOpen, setModalOpen] = useState(false);

  // Batch transfer modal state
  const [assetSearch, setAssetSearch] = useState('');
  const [selectedAssetIds, setSelectedAssetIds] = useState<string[]>([]);
  const [toWhId, setToWhId] = useState('wh-tph');
  const [bulkQty, setBulkQty] = useState('10');
  const [driver, setDriver] = useState('');
  const [notes, setNotes] = useState('');

  // Gate pass A4 modal
  const [gatePassTrf, setGatePassTrf] = useState<AssetTransfer | null>(null);

  // Arrival condition check modal
  const [receivingTrf, setReceivingTrf] = useState<AssetTransfer | null>(null);
  const [arrivalCond, setArrivalCond] = useState<'GOOD' | 'DAMAGED'>('GOOD');
  const [receivedQty, setReceivedQty] = useState('1');

  useEffect(() => {
    const qAssetId = searchParams.get('assetId');
    const qAssetIds = searchParams.get('assetIds');
    const qNew = searchParams.get('new');
    if (qAssetIds) {
      const ids = qAssetIds.split(',').filter((id) => data.assets.some((a) => a.id === id));
      if (ids.length > 0) {
        setSelectedAssetIds(ids);
        setModalOpen(true);
      }
      setSearchParams({}, { replace: true });
    } else if (qAssetId && data.assets.some((a) => a.id === qAssetId)) {
      setSelectedAssetIds([qAssetId]);
      setModalOpen(true);
      setSearchParams({}, { replace: true });
    } else if (qNew === '1') {
      setModalOpen(true);
      setSearchParams({}, { replace: true });
    }
  }, [searchParams, data.assets, setSearchParams]);

  const whMap = useMemo(() => new Map(data.warehouses.map((w) => [w.id, w])), [data.warehouses]);

  const filteredTransfers = useMemo(() => {
    return data.transfers.filter((tr) => {
      if (tab !== 'all' && tr.status !== tab) return false;
      if (
        selectedWarehouseId !== 'ALL' &&
        tr.from_warehouse_id !== selectedWarehouseId &&
        tr.to_warehouse_id !== selectedWarehouseId
      ) {
        return false;
      }
      return true;
    });
  }, [data.transfers, tab, selectedWarehouseId]);

  const selectableAssets = useMemo(() => {
    const q = assetSearch.trim().toLowerCase();
    return data.assets
      .filter((a) => a.status !== 'DISPOSED' && a.status !== 'IN_TRANSIT' && a.status !== 'UNDER_MAINTENANCE')
      .filter((a) => !q || a.asset_code.toLowerCase().includes(q) || a.description.toLowerCase().includes(q))
      .slice(0, 40);
  }, [data.assets, assetSearch]);

  const toggleAssetSelection = (id: string) => {
    setSelectedAssetIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  };

  const handleCreateTransfer = (e: React.FormEvent) => {
    e.preventDefault();
    if (selectedAssetIds.length === 0) return;
    const res = createTransfer({
      assetIds: selectedAssetIds,
      toWarehouseId: toWhId,
      quantity: Number(bulkQty) || 1,
      vehicleOrDriver: driver,
      notes,
      actor: currentUser.fullName,
    });
    if (!res.ok) {
      showToast({ type: 'error', title: 'Transfer Blocked', message: res.error });
      return;
    }
    showToast({
      type: 'success',
      title: 'Transfer Requested',
      message: `${res.created} asset(s) queued for dispatch to ${whMap.get(toWhId)?.code || ''}`,
    });
    setSelectedAssetIds([]);
    setDriver('');
    setNotes('');
    setModalOpen(false);
  };

  const handleDispatch = (tr: AssetTransfer) => {
    const res = dispatchTransfer(tr.id, currentUser.fullName);
    if (!res.ok) {
      showToast({ type: 'error', title: 'Dispatch Blocked', message: res.error });
      return;
    }
    showToast({
      type: 'info',
      title: `Dispatched ${tr.transfer_no}`,
      message: `${tr.asset_code} is now IN_TRANSIT`,
      actionLabel: 'Print Gate Pass',
      onAction: () => setGatePassTrf(tr),
    });
  };

  const handleConfirmReceive = (e: React.FormEvent) => {
    e.preventDefault();
    if (!receivingTrf) return;
    const res = receiveTransfer(receivingTrf.id, currentUser.fullName, {
      arrivalCondition: arrivalCond,
      receivedQty: Number(receivedQty) || receivingTrf.quantity,
    });
    if (!res.ok) {
      showToast({ type: 'error', title: 'Receipt Blocked', message: res.error });
      return;
    }
    const trf = receivingTrf;
    setReceivingTrf(null);

    if (res.damagedAssetId) {
      showToast({
        type: 'warning',
        title: `Received ${trf.transfer_no} (Damaged)`,
        message: `${trf.asset_code} flagged as DAMAGED on arrival.`,
        actionLabel: 'Open Work Order',
        onAction: () => navigate(`/maintenance?assetId=${res.damagedAssetId}`),
      });
    } else {
      showToast({
        type: 'success',
        title: `Received ${trf.transfer_no}`,
        message: `${trf.asset_code} moved to ${whMap.get(trf.to_warehouse_id)?.code || ''}`,
      });
    }
  };

  const columns: Column<AssetTransfer>[] = [
    {
      key: 'no',
      header: 'Transfer No.',
      render: (tr) => <span className="font-mono font-bold text-orange-500">{tr.transfer_no}</span>,
    },
    {
      key: 'asset',
      header: 'Asset / Scaffolding',
      render: (tr) => (
        <div>
          <div className="font-semibold">
            <span className="font-mono text-xs me-1.5">{tr.asset_code}</span>
            {tr.asset_description}
          </div>
          {tr.vehicle_or_driver && <div className="text-[10.5px] text-slate-500">Driver: {tr.vehicle_or_driver}</div>}
        </div>
      ),
    },
    {
      key: 'route',
      header: 'From → To',
      render: (tr) => (
        <span className="font-mono font-semibold">
          {whMap.get(tr.from_warehouse_id)?.code} → {whMap.get(tr.to_warehouse_id)?.code}
        </span>
      ),
    },
    {
      key: 'qty',
      header: t('qty'),
      render: (tr) => <span className="font-mono">{tr.quantity}</span>,
    },
    {
      key: 'req',
      header: 'Requested By',
      render: (tr) => (
        <div>
          <div>{tr.requested_by}</div>
          <div className="text-[10px] text-slate-400 font-mono">{tr.requested_at.slice(0, 10)}</div>
        </div>
      ),
    },
    {
      key: 'status',
      header: t('status'),
      render: (tr) => <StatusBadge value={tr.status} />,
    },
    {
      key: 'actions',
      header: t('actions'),
      render: (tr) => (
        <div className="flex items-center gap-1.5" onClick={(e) => e.stopPropagation()}>
          {(tr.status === 'requested' || tr.status === 'in_transit') && (
            <button
              type="button"
              onClick={() => setGatePassTrf(tr)}
              className="px-2 py-1 rounded border border-wms-border-subtle hover:border-orange-500/50 font-semibold flex items-center gap-1"
              title="Print Dispatch Gate Pass"
            >
              <Printer size={11} /> Gate Pass
            </button>
          )}
          {canManageTransfers && tr.status === 'requested' && (
            <>
              <button
                type="button"
                onClick={() => handleDispatch(tr)}
                className="px-2.5 py-1 rounded bg-sky-500/15 text-sky-600 dark:text-sky-400 hover:bg-sky-500/25 font-semibold flex items-center gap-1"
              >
                <Send size={11} /> {t('dispatch')}
              </button>
              <button
                type="button"
                onClick={() => {
                  const res = cancelTransfer(tr.id, currentUser.fullName);
                  if (!res.ok) showToast({ type: 'error', title: 'Cancel Blocked', message: res.error });
                }}
                className="p-1 rounded text-rose-500 hover:bg-rose-500/10"
                title="Cancel"
              >
                <XCircle size={14} />
              </button>
            </>
          )}
          {canManageTransfers && tr.status === 'in_transit' && (
            <>
              <button
                type="button"
                onClick={() => {
                  setReceivingTrf(tr);
                  setArrivalCond('GOOD');
                  setReceivedQty(String(tr.quantity));
                }}
                className="px-2.5 py-1 rounded bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 hover:bg-emerald-500/25 font-semibold flex items-center gap-1"
              >
                <CheckCircle size={11} /> {t('receive')}
              </button>
              {canApproveRequests && (
                <button
                  type="button"
                  onClick={() => {
                    const res = cancelTransfer(tr.id, currentUser.fullName);
                    if (!res.ok) showToast({ type: 'error', title: 'Cancel Blocked', message: res.error });
                    else showToast({ type: 'info', title: `Cancelled ${tr.transfer_no}` });
                  }}
                  className="p-1 rounded text-rose-500 hover:bg-rose-500/10"
                  title="Cancel In-Transit Transfer (Manager)"
                >
                  <XCircle size={14} />
                </button>
              )}
            </>
          )}
        </div>
      ),
    },
  ];

  return (
    <div className="space-y-4">
      <PageHeader
        icon={ArrowLeftRight}
        title={t('transfersTitle')}
        subtitle={t('transfersSubtitle')}
        actions={
          canManageTransfers && (
            <button
              type="button"
              onClick={() => setModalOpen(true)}
              className="glass-button"
            >
              <Plus size={15} />
              <span>{t('newTransfer')}</span>
            </button>
          )
        }
      />

      <GovernanceBanner
        title="Dual-Confirmation Site Transfer Policy Active"
        description="Assets under maintenance or disposal cannot be transferred. Serialized assets lock to IN_TRANSIT upon dispatch, and receiving site storekeepers verify arrival condition before updating custody."
      />

      <div className="flex flex-wrap gap-1.5">
        {(['all', 'requested', 'in_transit', 'received', 'cancelled'] as const).map((st) => (
          <button
            key={st}
            type="button"
            onClick={() => setTab(st)}
            className={`fleet-filter-btn ${tab === st ? 'active' : ''}`}
          >
            {st === 'all' ? t('all') : st === 'requested' ? t('pending') : st === 'in_transit' ? t('inTransit') : st === 'received' ? t('received') : 'Cancelled'}
          </button>
        ))}
      </div>

      <DataTable data={filteredTransfers} columns={columns} keyExtractor={(tr) => tr.id} />

      {/* New Batch Transfer Modal */}
      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title="New Inter-Site Batch Transfer"
        subtitle="Select one or more serialized assets or bulk scaffolding items to move"
        maxWidthClass="max-w-3xl"
      >
        <form onSubmit={handleCreateTransfer} className="space-y-4 text-xs">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="fleet-form-label">Destination Site *</label>
              <select value={toWhId} onChange={(e) => setToWhId(e.target.value)} className="glass-select">
                {data.warehouses.filter((w) => w.is_active).map((w) => (
                  <option key={w.id} value={w.id}>{w.code} — {w.name}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="fleet-form-label">Bulk Qty (if Scaffolding)</label>
              <input type="number" min="1" value={bulkQty} onChange={(e) => setBulkQty(e.target.value)} className="glass-input w-full" />
            </div>
            <div>
              <label className="fleet-form-label">Vehicle / Driver</label>
              <input value={driver} onChange={(e) => setDriver(e.target.value)} placeholder="e.g. Pickup #2 / Ahmed" className="glass-input w-full" />
            </div>
          </div>

          <div>
            <label className="fleet-form-label">Select Assets ({selectedAssetIds.length} selected)</label>
            <input
              value={assetSearch}
              onChange={(e) => setAssetSearch(e.target.value)}
              placeholder="Filter assets by code or description..."
              className="glass-input w-full mb-2"
            />
            <div className="max-h-52 overflow-y-auto border border-wms-border-subtle rounded-lg divide-y divide-wms-border-subtle">
              {selectableAssets.map((a) => {
                const checked = selectedAssetIds.includes(a.id);
                return (
                  <label
                    key={a.id}
                    className={`flex items-center justify-between p-2.5 cursor-pointer hover:bg-orange-500/5 ${
                      checked ? 'bg-orange-500/10' : ''
                    }`}
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => toggleAssetSelection(a.id)}
                        className="accent-orange-500"
                      />
                      <span className="font-mono font-bold text-orange-500">{a.asset_code}</span>
                      <span className="truncate">{a.description}</span>
                    </div>
                    <span className="text-[10.5px] font-mono text-slate-500 shrink-0 ms-2">
                      {whMap.get(a.warehouse_id)?.code} • {a.quantity} {a.unit}
                    </span>
                  </label>
                );
              })}
            </div>
          </div>

          <div>
            <label className="fleet-form-label">Notes</label>
            <input value={notes} onChange={(e) => setNotes(e.target.value)} className="glass-input w-full" />
          </div>

          <div className="flex justify-end gap-2.5 pt-3.5 border-t border-[var(--border-light)]">
            <button type="button" onClick={() => setModalOpen(false)} className="glass-button-secondary">
              {t('cancel')}
            </button>
            <button
              type="submit"
              disabled={selectedAssetIds.length === 0}
              className="glass-button"
            >
              Create Transfer ({selectedAssetIds.length})
            </button>
          </div>
        </form>
      </Modal>

      {/* Arrival Condition Check Modal */}
      <Modal
        open={Boolean(receivingTrf)}
        onClose={() => setReceivingTrf(null)}
        title={`Confirm Receipt — ${receivingTrf?.transfer_no || ''}`}
        subtitle="Verify asset physical condition on arrival"
        maxWidthClass="max-w-md"
      >
        {receivingTrf && (
          <form onSubmit={handleConfirmReceive} className="space-y-3 text-xs">
            <div className="p-3 rounded-lg bg-slate-50 dark:bg-white/5 border border-wms-border-subtle">
              <div className="font-mono font-bold text-orange-500">{receivingTrf.asset_code}</div>
              <div className="font-semibold mt-0.5">{receivingTrf.asset_description}</div>
              <div className="text-slate-500 mt-0.5">
                Route: {whMap.get(receivingTrf.from_warehouse_id)?.code} → {whMap.get(receivingTrf.to_warehouse_id)?.code}
              </div>
            </div>

            <div>
              <label className="fleet-form-label">Arrival Condition *</label>
              <select
                value={arrivalCond}
                onChange={(e) => setArrivalCond(e.target.value as 'GOOD' | 'DAMAGED')}
                className="glass-select"
              >
                <option value="GOOD">Good Condition (Set WORKING)</option>
                <option value="DAMAGED">Damaged in Transit (Flag DAMAGED + Prompt WO)</option>
              </select>
            </div>

            {receivingTrf.tracking_type === 'bulk' && (
              <div>
                <label className="fleet-form-label">Received Quantity (Dispatched: {receivingTrf.quantity})</label>
                <input
                  type="number"
                  min="1"
                  max={receivingTrf.quantity}
                  value={receivedQty}
                  onChange={(e) => setReceivedQty(e.target.value)}
                  className="glass-input w-full"
                />
              </div>
            )}

            <div className="flex justify-end gap-2.5 pt-3.5 border-t border-[var(--border-light)]">
              <button type="button" onClick={() => setReceivingTrf(null)} className="glass-button-secondary">
                {t('cancel')}
              </button>
              <button type="submit" className="glass-button">
                Confirm Site Receipt
              </button>
            </div>
          </form>
        )}
      </Modal>

      {/* A4 Dispatch Gate Pass Modal */}
      <Modal
        open={Boolean(gatePassTrf)}
        onClose={() => setGatePassTrf(null)}
        title={`Dispatch Gate Pass — ${gatePassTrf?.transfer_no || ''}`}
        maxWidthClass="max-w-3xl"
      >
        {gatePassTrf && (
          <div className="space-y-4 text-xs">
            <A4DocumentSheet
              docTitleEn="Inter-Site Asset Gate Pass"
              docTitleAr="تصريح خروج ونقل أصل"
              docNumber={gatePassTrf.transfer_no}
              docDate={gatePassTrf.requested_at.slice(0, 10)}
              statusLabel={gatePassTrf.status.toUpperCase()}
              qrValue={`GATEPASS|${gatePassTrf.transfer_no}|${gatePassTrf.asset_code}`}
              meta={[
                { label: 'From Site / من', value: whMap.get(gatePassTrf.from_warehouse_id)?.code || 'HQ' },
                { label: 'To Site / إلى', value: whMap.get(gatePassTrf.to_warehouse_id)?.code || 'TPH' },
                { label: 'Vehicle / Driver', value: gatePassTrf.vehicle_or_driver || 'Company Fleet' },
                { label: 'Gate Out / In Time', value: 'Out: ____:____  |  In: ____:____' },
              ]}
              columns={[
                { header: 'Asset Code', headerAr: 'رمز الأصل' },
                { header: 'Description', headerAr: 'الوصف' },
                { header: 'Tracking', headerAr: 'التتبع', align: 'center' },
                { header: 'Qty', headerAr: 'الكمية', align: 'end' },
              ]}
              rows={[
                [
                  <span key="c" className="font-mono font-bold text-orange-600">{gatePassTrf.asset_code}</span>,
                  gatePassTrf.asset_description,
                  gatePassTrf.tracking_type.toUpperCase(),
                  <span key="q" className="font-mono font-bold">{gatePassTrf.quantity}</span>,
                ],
              ]}
              signatureBlocks={[
                { role: 'Requested By', roleAr: 'مقدم الطلب', name: gatePassTrf.requested_by },
                { role: 'Security Exit', roleAr: 'أمن البوابة', name: 'Gate Security Officer', showStamp: true },
                { role: 'Driver / Carrier', roleAr: 'السائق', name: gatePassTrf.vehicle_or_driver || 'Fleet Driver' },
                { role: 'Received By', roleAr: 'المستلم', name: gatePassTrf.received_by || 'Receiving Storekeeper' },
              ]}
              remarks={gatePassTrf.notes}
              termsText="Gate security must verify asset code and physical condition prior to exit. Pass is valid only for the stated destination."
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
    </div>
  );
};

export default TransfersPage;
