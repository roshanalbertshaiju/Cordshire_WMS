import React, { useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { ArrowLeftRight, Plus, Printer, Send, CheckCircle2, XCircle } from 'lucide-react';
import { useAssetHub } from '../store/assetHubStore';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { PageHeader } from '../components/common/PageHeader';
import { DataTable, Column } from '../components/common/DataTable';
import { StatusBadge } from '../components/common/StatusBadge';
import { RowActionMenu } from '../components/common/RowActionMenu';
import {
  PrintableStoreDoc,
  ReceiveTransferModal,
  StockTransferModal,
  StoreDocumentPrintModal,
} from '../components/stores/StoreModals';
import { StockTransfer, StockTransferStatus } from '../types/assetHub';

type StatusFilter = 'all' | StockTransferStatus;

interface StockTransfersPageProps {
  embedded?: boolean;
}

export const StockTransfersPage: React.FC<StockTransfersPageProps> = ({ embedded = false }) => {
  const {
    data,
    dispatchStockTransfer,
    cancelStockTransfer,
  } = useAssetHub();
  const { currentUser, canManageConsumables, canAccessWarehouse } = useAuth();
  const { showToast } = useToast();
  const [searchParams, setSearchParams] = useSearchParams();

  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');
  const [modalOpen, setModalOpen] = useState(false);
  const [receivingTransfer, setReceivingTransfer] = useState<StockTransfer | null>(null);
  const [printDoc, setPrintDoc] = useState<PrintableStoreDoc | null>(null);

  useEffect(() => {
    if (searchParams.get('newSto') === '1') {
      setModalOpen(true);
      const next = new URLSearchParams(searchParams);
      next.delete('newSto');
      setSearchParams(next, { replace: true });
    }
  }, [searchParams, setSearchParams]);

  const whMap = useMemo(() => new Map(data.warehouses.map((w) => [w.id, w])), [data.warehouses]);

  const transfers = useMemo(() => {
    const list = data.stockTransfers || [];
    return list.filter((tr) => statusFilter === 'all' || tr.status === statusFilter);
  }, [data.stockTransfers, statusFilter]);

  const columns: Column<StockTransfer>[] = [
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
      key: 'route',
      header: 'Route (From → To)',
      render: (tr) => {
        const from = whMap.get(tr.from_warehouse_id);
        const to = whMap.get(tr.to_warehouse_id);
        return (
          <div className="flex items-center gap-1.5 text-xs font-semibold">
            <Link
              to={`/stores/warehouses/${tr.from_warehouse_id}`}
              className="px-1.5 py-0.5 rounded bg-slate-100 dark:bg-white/5 hover:bg-orange-500/15 hover:text-orange-500 font-mono transition-colors"
            >
              {from?.code || tr.from_warehouse_id}
            </Link>
            <span className="text-slate-400">→</span>
            <Link
              to={`/stores/warehouses/${tr.to_warehouse_id}`}
              className="px-1.5 py-0.5 rounded bg-orange-500/10 text-orange-500 hover:bg-orange-500/20 font-mono transition-colors"
            >
              {to?.code || tr.to_warehouse_id}
            </Link>
          </div>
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
      key: 'req',
      header: 'Requested By',
      render: (tr) => <span className="text-xs">{tr.requested_by}</span>,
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
        const canDispatch = canManageConsumables && canAccessWarehouse(tr.from_warehouse_id);
        const canReceive = canManageConsumables && canAccessWarehouse(tr.to_warehouse_id);
        const canCancel =
          canManageConsumables &&
          (canAccessWarehouse(tr.from_warehouse_id) || canAccessWarehouse(tr.to_warehouse_id));
        return (
          <RowActionMenu
            ariaLabel={`Actions for ${tr.transfer_no}`}
            items={[
              {
                key: 'dispatch',
                label: 'Dispatch',
                icon: Send,
                tone: 'primary',
                hidden: !(tr.status === 'requested' && canDispatch),
                onClick: () => {
                  const res = dispatchStockTransfer(tr.id, currentUser.fullName);
                  if (!res.ok) showToast({ type: 'error', title: 'Dispatch Failed', message: res.error || '' });
                  else showToast({ type: 'success', title: 'Dispatched', message: `${tr.transfer_no} is in transit.` });
                },
              },
              {
                key: 'receive',
                label: 'Confirm Receipt',
                icon: CheckCircle2,
                tone: 'success',
                hidden: !(tr.status === 'in_transit' && canReceive),
                onClick: () => setReceivingTransfer(tr),
              },
              {
                key: 'print',
                label: 'Print Delivery Note',
                icon: Printer,
                onClick: () => setPrintDoc({ kind: 'STO', data: tr }),
              },
              {
                key: 'cancel',
                label: 'Cancel Transfer',
                icon: XCircle,
                tone: 'danger',
                hidden: !((tr.status === 'requested' || tr.status === 'in_transit') && canCancel),
                onClick: () => {
                  const res = cancelStockTransfer(tr.id, currentUser.fullName);
                  if (!res.ok) showToast({ type: 'error', title: 'Cancel Failed', message: res.error || '' });
                  else showToast({ type: 'info', title: 'Cancelled', message: `${tr.transfer_no} cancelled.` });
                },
              },
            ]}
          />
        );
      },
    },
  ];

  return (
    <div className="space-y-5">
      {!embedded && (
        <PageHeader
          icon={ArrowLeftRight}
          title="Inter-Warehouse Stock Transfers"
          subtitle="Two-step Dispatch → In-Transit → Confirm Receipt workflow for consumables across hubs and project sites"
          badge={`${transfers.filter((tr) => tr.status === 'requested' || tr.status === 'in_transit').length} ACTIVE`}
          actions={
            canManageConsumables ? (
              <button type="button" onClick={() => setModalOpen(true)} className="glass-button">
                <Plus size={15} /> New Stock Transfer
              </button>
            ) : null
          }
        />
      )}

      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          {(
            [
              { key: 'all', label: 'All' },
              { key: 'requested', label: 'Requested' },
              { key: 'in_transit', label: 'In Transit' },
              { key: 'received', label: 'Received' },
              { key: 'cancelled', label: 'Cancelled' },
            ] as { key: StatusFilter; label: string }[]
          ).map((pill) => (
            <button
              key={pill.key}
              type="button"
              onClick={() => setStatusFilter(pill.key)}
              className={`fleet-filter-btn ${statusFilter === pill.key ? 'active' : ''}`}
            >
              {pill.label}
            </button>
          ))}
        </div>
        {embedded && canManageConsumables && (
          <button type="button" onClick={() => setModalOpen(true)} className="glass-button">
            <Plus size={15} /> New Stock Transfer
          </button>
        )}
      </div>

      <DataTable
        data={transfers}
        columns={columns}
        keyExtractor={(tr) => tr.id}
        pageSize={15}
      />

      <StockTransferModal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
      />

      <ReceiveTransferModal
        transfer={receivingTransfer}
        onClose={() => setReceivingTransfer(null)}
      />

      <StoreDocumentPrintModal
        doc={printDoc}
        onClose={() => setPrintDoc(null)}
      />
    </div>
  );
};

export default StockTransfersPage;
