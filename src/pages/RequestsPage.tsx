import React, { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  ClipboardList,
  CheckCircle2,
  XCircle,
  ShieldCheck,
  History,
  Sliders,
  AlertTriangle,
  Search,
  Coins,
  X,
  ExternalLink,
  Lock,
} from 'lucide-react';
import { useAssetHub } from '../store/assetHubStore';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { PageHeader } from '../components/common/PageHeader';
import { DataTable, Column } from '../components/common/DataTable';
import { StatusBadge } from '../components/common/StatusBadge';
import { StatCard } from '../components/common/StatCard';
import { formatSar } from '../lib/depreciation';
import { ApprovalDecision } from '../types/assetHub';

export type RequestsTab = 'queue' | 'history' | 'governance';

interface RequestsPageProps {
  activeTab: RequestsTab;
}

interface PendingQueueItem {
  id: string;
  requestType: ApprovalDecision['request_type'];
  refId: string;
  refNo: string;
  title: string;
  requestedBy: string;
  amountSar: number;
  categoryLabel: string;
  createdAt: string;
}

type InspectedRequest =
  | { kind: 'pending'; item: PendingQueueItem }
  | { kind: 'history'; decision: ApprovalDecision };

export const RequestsPage: React.FC<RequestsPageProps> = ({ activeTab }) => {
  const { data, recordApprovalDecision, updateGovernanceSettings } = useAssetHub();
  const { currentUser, isAdmin, canApproveRequests, canManageGovernance, canAccessModule } = useAuth();
  const { showToast } = useToast();
  const navigate = useNavigate();

  const [typeFilter, setTypeFilter] = useState<'all' | ApprovalDecision['request_type']>('all');
  const [queueSearch, setQueueSearch] = useState('');
  const [historySearch, setHistorySearch] = useState('');
  const [historyDecisionFilter, setHistoryDecisionFilter] = useState<'all' | 'approved' | 'rejected'>('all');

  // Slide-over inspection drawer + optional rejection reason
  const [inspected, setInspected] = useState<InspectedRequest | null>(null);
  const [rejectMode, setRejectMode] = useState(false);
  const [rejectReason, setRejectReason] = useState('');

  const gov = useMemo(
    () => ({
      enforce_maker_checker: true,
      require_transfer_approval: true,
      transfer_approval_threshold_sar: 10000,
      maintenance_approval_threshold_sar: 5000,
      fuel_anomaly_threshold_sar: 650,
      require_mir_approval: true,
      require_adjustment_approval: true,
      ...(data.governanceSettings || {}),
    }),
    [data.governanceSettings]
  );

  const [formGov, setFormGov] = useState(gov);
  useEffect(() => {
    setFormGov(gov);
  }, [gov]);

  const canApprove = canApproveRequests;

  const getSourceLink = (
    requestType: ApprovalDecision['request_type'],
    refId: string
  ): { path: string; label: string; moduleId: string } => {
    switch (requestType) {
      case 'transfer':
        return { path: '/assets/movements', label: 'Open Asset Movements', moduleId: 'assets' };
      case 'stock_transfer':
        return { path: '/stores/transfers', label: 'Open Stock Transfers', moduleId: 'stores' };
      case 'mir':
        return { path: '/stores/mir', label: 'Open Material Issues', moduleId: 'stores' };
      case 'stock_adjustment': {
        const adj = (data.stockAdjustments || []).find((a) => a.id === refId);
        return {
          path: adj ? `/stores/warehouses/${adj.warehouse_id}` : '/stores/ledger',
          label: adj ? 'Open Warehouse Stock' : 'Open Stock Ledger',
          moduleId: 'stores',
        };
      }
      case 'renewal':
        return { path: '/fleet/renewals', label: 'Open Fleet Renewals', moduleId: 'fleet' };
      case 'fuel':
        return { path: '/fleet/fuel', label: 'Open Fleet Fuel Logs', moduleId: 'fleet' };
      default:
        return { path: '/dashboard', label: 'Open Dashboard', moduleId: 'dashboard' };
    }
  };

  const pendingQueueAll = useMemo<PendingQueueItem[]>(() => {
    const items: PendingQueueItem[] = [];

    data.transfers
      .filter((tr) => tr.status === 'requested')
      .forEach((tr) => {
        const asset = data.assets.find((a) => a.id === tr.asset_id);
        items.push({
          id: `q-trf-${tr.id}`,
          requestType: 'transfer',
          refId: tr.id,
          refNo: tr.transfer_no,
          title: `Transfer ${tr.asset_code} — ${tr.asset_description}`,
          requestedBy: tr.requested_by,
          amountSar: Number(asset?.cost || 0),
          categoryLabel: 'Site Transfer',
          createdAt: tr.requested_at.slice(0, 10),
        });
      });

    (data.stockTransfers || [])
      .filter((sto) => sto.status === 'requested')
      .forEach((sto) => {
        const estCost = sto.lines.reduce((s, l) => {
          const item = data.consumableItems.find((i) => i.id === l.item_id);
          return s + (item ? item.unit_cost * l.quantity : 0);
        }, 0);
        const fromCode = data.warehouses.find((w) => w.id === sto.from_warehouse_id)?.code || sto.from_warehouse_id;
        const toCode = data.warehouses.find((w) => w.id === sto.to_warehouse_id)?.code || sto.to_warehouse_id;
        items.push({
          id: `q-sto-${sto.id}`,
          requestType: 'stock_transfer',
          refId: sto.id,
          refNo: sto.transfer_no,
          title: `Stock Transfer ${fromCode} → ${toCode} (${sto.lines.length} SKU)`,
          requestedBy: sto.requested_by,
          amountSar: estCost,
          categoryLabel: 'Stock Transfer (STO)',
          createdAt: sto.requested_at.slice(0, 10),
        });
      });

    data.mirs
      .filter((m) => m.status === 'requested')
      .forEach((m) => {
        const estCost = m.lines.reduce((s, l) => {
          const item = data.consumableItems.find((i) => i.id === l.item_id);
          return s + (item ? item.unit_cost * l.quantity : 0);
        }, 0);
        items.push({
          id: `q-mir-${m.id}`,
          requestType: 'mir',
          refId: m.id,
          refNo: m.mir_no,
          title: `MIR (${m.department_name}) — ${m.lines.length} line(s)`,
          requestedBy: m.requested_by,
          amountSar: estCost,
          categoryLabel: 'Material Issue (MIR)',
          createdAt: m.requested_at.slice(0, 10),
        });
      });

    (data.stockAdjustments || [])
      .filter((a) => a.status === 'pending_approval')
      .forEach((a) => {
        const item = data.consumableItems.find((i) => i.id === a.item_id);
        const whCode = data.warehouses.find((w) => w.id === a.warehouse_id)?.code || a.warehouse_id;
        items.push({
          id: `q-adj-${a.id}`,
          requestType: 'stock_adjustment',
          refId: a.id,
          refNo: a.adjustment_no,
          title: `Adjust ${a.sku} @ ${whCode}: ${a.previous_qty} → ${a.counted_qty} (${a.delta >= 0 ? `+${a.delta}` : a.delta})`,
          requestedBy: a.performed_by,
          amountSar: Math.abs(a.delta) * (item?.unit_cost || 0),
          categoryLabel: 'Stock Adjustment',
          createdAt: a.created_at.slice(0, 10),
        });
      });

    (data.fleetRenewalTickets || [])
      .filter((t) => t.status === 'pending')
      .forEach((t) => {
        items.push({
          id: `q-ren-${t.id}`,
          requestType: 'renewal',
          refId: t.id,
          refNo: t.ticket_no,
          title: `Fleet ${t.doc_type.toUpperCase()} Renewal — ${t.asset_code} (${t.plate_no || ''})`,
          requestedBy: t.gro_assignee,
          amountSar: t.estimated_cost_sar,
          categoryLabel: 'Fleet Renewal',
          createdAt: t.target_renewal_date,
        });
      });

    (data.fleetFuelLogs || [])
      .filter((f) => f.flagged_anomaly)
      .forEach((f) => {
        items.push({
          id: `q-fuel-${f.id}`,
          requestType: 'fuel',
          refId: f.id,
          refNo: f.log_no,
          title: `Fuel Anomaly (${f.liters}L @ ${f.station}) — ${f.asset_code}`,
          requestedBy: f.driver_name,
          amountSar: f.cost_sar,
          categoryLabel: 'Fuel Anomaly',
          createdAt: f.date,
        });
      });

    return items;
  }, [data]);

  const pendingValueSar = useMemo(
    () => pendingQueueAll.reduce((sum, i) => sum + (Number(i.amountSar) || 0), 0),
    [pendingQueueAll]
  );

  const pendingQueue = useMemo(() => {
    const q = queueSearch.trim().toLowerCase();
    return pendingQueueAll.filter((i) => {
      if (typeFilter !== 'all' && i.requestType !== typeFilter) return false;
      if (!q) return true;
      return (
        i.refNo.toLowerCase().includes(q) ||
        i.title.toLowerCase().includes(q) ||
        i.requestedBy.toLowerCase().includes(q) ||
        i.categoryLabel.toLowerCase().includes(q)
      );
    });
  }, [pendingQueueAll, typeFilter, queueSearch]);

  const openPendingDrawer = (item: PendingQueueItem, startInReject = false) => {
    setInspected({ kind: 'pending', item });
    setRejectMode(startInReject);
    setRejectReason('');
  };

  const handleDecision = (
    item: PendingQueueItem,
    decision: 'approved' | 'rejected',
    reason?: string
  ) => {
    const res = recordApprovalDecision({
      requestType: item.requestType,
      refId: item.refId,
      refNo: item.refNo,
      title: item.title,
      amountSar: item.amountSar,
      decision,
      reason: reason?.trim() || undefined,
      actor: currentUser.fullName,
    });
    if (!res.ok) {
      showToast({
        type: 'error',
        title: decision === 'approved' ? 'Approval Blocked' : 'Rejection Blocked',
        message: res.error,
      });
      return;
    }
    showToast({
      type: decision === 'approved' ? 'success' : 'info',
      title: `${decision === 'approved' ? 'Approved' : 'Rejected'} ${item.refNo}`,
      message: reason?.trim() ? `Reason: ${reason.trim()}` : undefined,
    });
    if (inspected?.kind === 'pending' && inspected.item.id === item.id) {
      setInspected(null);
      setRejectMode(false);
      setRejectReason('');
    }
  };

  const queueColumns: Column<PendingQueueItem>[] = [
    {
      key: 'ref',
      header: 'Ref #',
      render: (r) => <span className="font-mono font-bold text-orange-500">{r.refNo}</span>,
    },
    {
      key: 'cat',
      header: 'Type',
      render: (r) => (
        <span className="px-2 py-0.5 rounded-[4px] border border-[var(--border-light)] text-[10.5px] font-semibold bg-[var(--bg-deep)] whitespace-nowrap">
          {r.categoryLabel}
        </span>
      ),
    },
    {
      key: 'title',
      header: 'Request Details',
      render: (r) => <span className="text-xs font-medium">{r.title}</span>,
    },
    {
      key: 'by',
      header: 'Requested By',
      render: (r) => <span className="text-xs">{r.requestedBy}</span>,
    },
    {
      key: 'dt',
      header: 'Date',
      render: (r) => <span className="font-mono text-xs whitespace-nowrap">{r.createdAt}</span>,
    },
    {
      key: 'amt',
      header: 'Est. Value',
      render: (r) => (
        <span className="font-mono text-xs font-bold whitespace-nowrap">{formatSar(r.amountSar)}</span>
      ),
    },
    {
      key: 'act',
      header: 'Decision',
      render: (r) => {
        const isSelf = gov.enforce_maker_checker && !isAdmin && r.requestedBy === currentUser.fullName;
        return (
          <div className="flex items-center gap-1.5" onClick={(e) => e.stopPropagation()}>
            <button
              type="button"
              disabled={!canApprove || isSelf}
              onClick={() => handleDecision(r, 'approved')}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-[6px] border border-emerald-500/35 text-emerald-600 dark:text-emerald-400 hover:bg-emerald-500/10 disabled:opacity-40 text-[11px] font-semibold whitespace-nowrap transition-colors"
              title={isSelf ? 'Maker-Checker: cannot approve own request' : 'Approve'}
            >
              <CheckCircle2 size={12} /> Approve
            </button>
            <button
              type="button"
              disabled={!canApprove || isSelf}
              onClick={() => openPendingDrawer(r, true)}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-[6px] border border-rose-500/35 text-rose-600 dark:text-rose-400 hover:bg-rose-500/10 disabled:opacity-40 text-[11px] font-semibold whitespace-nowrap transition-colors"
              title={isSelf ? 'Maker-Checker: cannot reject own request' : 'Reject (optional reason)'}
            >
              <XCircle size={12} /> Reject
            </button>
          </div>
        );
      },
    },
  ];

  const historyRows = useMemo(() => {
    const q = historySearch.trim().toLowerCase();
    return (data.approvalDecisions || []).filter((d) => {
      if (historyDecisionFilter !== 'all' && d.decision !== historyDecisionFilter) return false;
      if (!q) return true;
      return (
        d.ref_no.toLowerCase().includes(q) ||
        d.title.toLowerCase().includes(q) ||
        d.decided_by.toLowerCase().includes(q) ||
        d.request_type.toLowerCase().includes(q) ||
        (d.reason || '').toLowerCase().includes(q)
      );
    });
  }, [data.approvalDecisions, historySearch, historyDecisionFilter]);

  const titleMeta = {
    queue: {
      title: 'Pending Approval Queue',
      subtitle: 'Click any row to inspect full details, line items, and source links before approving or rejecting.',
      icon: ClipboardList,
    },
    history: {
      title: 'Audit Trail & Approval History',
      subtitle: 'Immutable decision log with approver identity, SAR value, rejection reasons, and timestamps.',
      icon: History,
    },
    governance: {
      title: 'Governance & Approval Thresholds',
      subtitle: 'Configure Maker-Checker enforcement and SAR thresholds across Ruwa Asset Hub.',
      icon: Sliders,
    },
  }[activeTab];

  // Context-specific detail renderer for the Inspection Side Drawer
  const renderRecordDetails = (requestType: ApprovalDecision['request_type'], refId: string) => {
    if (requestType === 'transfer') {
      const tr = data.transfers.find((t) => t.id === refId);
      if (!tr) return null;
      const fromName = data.warehouses.find((w) => w.id === tr.from_warehouse_id)?.name || tr.from_warehouse_id;
      const toName = data.warehouses.find((w) => w.id === tr.to_warehouse_id)?.name || tr.to_warehouse_id;
      return (
        <div className="space-y-2.5">
          <div className="text-[11px] font-bold uppercase tracking-[0.05em] text-[var(--text-primary)]">
            Asset Transfer Details
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <DetailCard label="Asset" value={`${tr.asset_code} — ${tr.asset_description}`} />
            <DetailCard label="Quantity" value={String(tr.quantity)} mono />
            <DetailCard label="From Site" value={fromName} />
            <DetailCard label="To Site" value={toName} />
            <DetailCard label="Driver / Vehicle" value={tr.vehicle_or_driver || 'Not specified'} />
            <DetailCard label="Current Status" value={tr.status.toUpperCase()} />
          </div>
          {tr.notes && <DetailCard label="Notes" value={tr.notes} />}
        </div>
      );
    }

    if (requestType === 'stock_transfer') {
      const sto = (data.stockTransfers || []).find((t) => t.id === refId);
      if (!sto) return null;
      const fromName = data.warehouses.find((w) => w.id === sto.from_warehouse_id)?.name || sto.from_warehouse_id;
      const toName = data.warehouses.find((w) => w.id === sto.to_warehouse_id)?.name || sto.to_warehouse_id;
      return (
        <div className="space-y-3">
          <div className="text-[11px] font-bold uppercase tracking-[0.05em] text-[var(--text-primary)]">
            Stock Transfer Line Items ({sto.lines.length})
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <DetailCard label="From Warehouse" value={fromName} />
            <DetailCard label="To Warehouse" value={toName} />
          </div>
          <div className="rounded-[10px] border border-[var(--border-light)] overflow-hidden">
            <table className="w-full text-[11.5px] border-collapse">
              <thead>
                <tr className="bg-[var(--bg-deep)] border-b border-[var(--border-light)] text-[10px] uppercase text-[var(--text-muted)]">
                  <th className="py-2 px-3 text-start">Item</th>
                  <th className="py-2 px-3 text-end">Qty</th>
                  <th className="py-2 px-3 text-end">Est. Cost</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border-light)]">
                {sto.lines.map((l) => {
                  const item = data.consumableItems.find((i) => i.id === l.item_id);
                  const subtotal = (item?.unit_cost || 0) * l.quantity;
                  return (
                    <tr key={l.id}>
                      <td className="py-2 px-3">
                        <div className="font-semibold text-[var(--text-primary)]">{l.item_name}</div>
                        <div className="font-mono text-[10px] text-[var(--text-muted)]">{l.sku}</div>
                      </td>
                      <td className="py-2 px-3 text-end font-mono font-semibold">
                        {l.quantity} {l.unit}
                      </td>
                      <td className="py-2 px-3 text-end font-mono">{formatSar(subtotal)}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          {sto.notes && <DetailCard label="Notes" value={sto.notes} />}
        </div>
      );
    }

    if (requestType === 'mir') {
      const mir = data.mirs.find((m) => m.id === refId);
      if (!mir) return null;
      const whName = data.warehouses.find((w) => w.id === mir.warehouse_id)?.name || mir.warehouse_id;
      return (
        <div className="space-y-3">
          <div className="text-[11px] font-bold uppercase tracking-[0.05em] text-[var(--text-primary)]">
            Material Issue Request ({mir.lines.length} line{mir.lines.length === 1 ? '' : 's'})
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <DetailCard label="Warehouse" value={whName} />
            <DetailCard label="Department" value={mir.department_name} />
            <DetailCard label="Project Ref" value={mir.project_ref || 'Not Set'} mono />
            <DetailCard label="Status" value={mir.status.toUpperCase()} />
          </div>
          <div className="rounded-[10px] border border-[var(--border-light)] overflow-hidden">
            <table className="w-full text-[11.5px] border-collapse">
              <thead>
                <tr className="bg-[var(--bg-deep)] border-b border-[var(--border-light)] text-[10px] uppercase text-[var(--text-muted)]">
                  <th className="py-2 px-3 text-start">Item</th>
                  <th className="py-2 px-3 text-end">Req. Qty</th>
                  <th className="py-2 px-3 text-end">Available</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border-light)]">
                {mir.lines.map((l) => {
                  const stk = data.consumableStock.find(
                    (s) => s.item_id === l.item_id && s.warehouse_id === mir.warehouse_id
                  );
                  const avail = stk ? stk.qty_on_hand - stk.qty_reserved : 0;
                  const short = avail < l.quantity;
                  return (
                    <tr key={l.id}>
                      <td className="py-2 px-3">
                        <div className="font-semibold text-[var(--text-primary)]">{l.item_name}</div>
                        <div className="font-mono text-[10px] text-[var(--text-muted)]">{l.sku}</div>
                      </td>
                      <td className="py-2 px-3 text-end font-mono font-semibold">{l.quantity}</td>
                      <td
                        className={`py-2 px-3 text-end font-mono font-bold ${
                          short ? 'text-rose-500' : 'text-emerald-600 dark:text-emerald-400'
                        }`}
                      >
                        {avail}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      );
    }

    if (requestType === 'stock_adjustment') {
      const adj = (data.stockAdjustments || []).find((a) => a.id === refId);
      if (!adj) return null;
      const whName = data.warehouses.find((w) => w.id === adj.warehouse_id)?.name || adj.warehouse_id;
      return (
        <div className="space-y-2.5">
          <div className="text-[11px] font-bold uppercase tracking-[0.05em] text-[var(--text-primary)]">
            Stock Adjustment Details
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <DetailCard label="Warehouse" value={whName} />
            <DetailCard label="SKU" value={adj.sku} mono />
            <DetailCard label="Previous Qty" value={String(adj.previous_qty)} mono />
            <DetailCard label="Counted Qty" value={String(adj.counted_qty)} mono />
            <DetailCard
              label="Delta"
              value={adj.delta >= 0 ? `+${adj.delta}` : String(adj.delta)}
              mono
            />
            <DetailCard label="Reason" value={adj.reason.replace(/_/g, ' ')} />
          </div>
          {adj.notes && <DetailCard label="Notes" value={adj.notes} />}
        </div>
      );
    }

    if (requestType === 'renewal') {
      const ticket = (data.fleetRenewalTickets || []).find((t) => t.id === refId);
      if (!ticket) return null;
      return (
        <div className="space-y-2.5">
          <div className="text-[11px] font-bold uppercase tracking-[0.05em] text-[var(--text-primary)]">
            Fleet Renewal Details
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <DetailCard label="Vehicle" value={`${ticket.asset_code} (${ticket.plate_no || 'No Plate'})`} mono />
            <DetailCard label="Document Type" value={ticket.doc_type.toUpperCase()} />
            <DetailCard label="Current Expiry" value={ticket.current_expiry || 'Not Set'} mono />
            <DetailCard label="Target Renewal" value={ticket.target_renewal_date} mono />
            <DetailCard label="GRO Assignee" value={ticket.gro_assignee} />
            <DetailCard label="Est. Cost" value={formatSar(ticket.estimated_cost_sar)} mono />
          </div>
          {ticket.notes && <DetailCard label="Notes" value={ticket.notes} />}
        </div>
      );
    }

    if (requestType === 'fuel') {
      const fuel = (data.fleetFuelLogs || []).find((f) => f.id === refId);
      if (!fuel) return null;
      return (
        <div className="space-y-2.5">
          <div className="text-[11px] font-bold uppercase tracking-[0.05em] text-[var(--text-primary)]">
            Fuel Anomaly Details
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <DetailCard label="Vehicle" value={`${fuel.asset_code} (${fuel.plate_no || 'No Plate'})`} mono />
            <DetailCard label="Driver" value={fuel.driver_name} />
            <DetailCard label="Station" value={fuel.station} />
            <DetailCard label="Liters" value={`${fuel.liters} L`} mono />
            <DetailCard label="Odometer" value={`${fuel.odometer_km.toLocaleString()} km`} mono />
            <DetailCard
              label="Anomaly Limit"
              value={`${formatSar(fuel.cost_sar)} (Limit: ${formatSar(gov.fuel_anomaly_threshold_sar)})`}
              mono
            />
          </div>
          {fuel.notes && <DetailCard label="Notes" value={fuel.notes} />}
        </div>
      );
    }

    return null;
  };

  return (
    <div className="space-y-5">
      <PageHeader
        icon={titleMeta.icon}
        title={titleMeta.title}
        subtitle={titleMeta.subtitle}
        badge={activeTab === 'queue' ? `${pendingQueueAll.length} Pending` : undefined}
      />

      {activeTab === 'queue' && (
        <div className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <StatCard
              label="Pending Approvals"
              value={pendingQueueAll.length}
              sub="Awaiting sign-off"
              icon={ClipboardList}
              accent="orange"
            />
            <StatCard
              label="Pending Value"
              value={formatSar(pendingValueSar)}
              sub="Total estimated exposure"
              icon={Coins}
              accent="sky"
            />
            <StatCard
              label="Maker-Checker Policy"
              value={gov.enforce_maker_checker ? 'Enforced' : 'Relaxed'}
              sub="Self-approval guard"
              icon={ShieldCheck}
              accent="emerald"
            />
            <StatCard
              label="Decisions Recorded"
              value={(data.approvalDecisions || []).length}
              sub="Immutable audit trail"
              icon={History}
              accent="blue"
            />
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="relative flex-1 min-w-[220px] max-w-sm">
              <Search
                size={15}
                className="absolute start-3 top-1/2 -translate-y-1/2 text-[var(--text-muted)] pointer-events-none"
              />
              <input
                type="text"
                value={queueSearch}
                onChange={(e) => setQueueSearch(e.target.value)}
                placeholder="Search ref #, details, requester..."
                className="glass-input w-full h-9 text-xs"
                style={{ paddingLeft: 34, paddingRight: 12 }}
              />
            </div>

            <div className="flex flex-wrap gap-1.5">
              {(
                [
                  ['all', 'All Pending'],
                  ['transfer', 'Transfers'],
                  ['stock_transfer', 'STO'],
                  ['mir', 'MIR'],
                  ['stock_adjustment', 'Adjustments'],
                  ['renewal', 'Renewals'],
                  ['fuel', 'Fuel'],
                ] as const
              ).map(([k, label]) => (
                <button
                  key={k}
                  type="button"
                  onClick={() => setTypeFilter(k)}
                  className={`fleet-filter-btn ${typeFilter === k ? 'active' : ''}`}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>

          {!canApprove && (
            <div className="flex items-center gap-2 p-3 rounded-xl bg-amber-500/10 border border-amber-500/30 text-xs text-amber-600 dark:text-amber-400">
              <AlertTriangle size={15} />
              <span>
                Your current role ({currentUser.role}) is view-only for approvals. Switch to Executive Director, Admin,
                or Warehouse Manager to approve.
              </span>
            </div>
          )}

          <DataTable
            data={pendingQueue}
            columns={queueColumns}
            keyExtractor={(r) => r.id}
            onRowClick={(r) => openPendingDrawer(r, false)}
          />
        </div>
      )}

      {activeTab === 'history' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="relative flex-1 min-w-[220px] max-w-sm">
              <Search
                size={15}
                className="absolute start-3 top-1/2 -translate-y-1/2 text-[var(--text-muted)] pointer-events-none"
              />
              <input
                type="text"
                value={historySearch}
                onChange={(e) => setHistorySearch(e.target.value)}
                placeholder="Search ref #, summary, approver, reason..."
                className="glass-input w-full h-9 text-xs"
                style={{ paddingLeft: 34, paddingRight: 12 }}
              />
            </div>
            <div className="flex flex-wrap gap-1.5">
              {(['all', 'approved', 'rejected'] as const).map((dec) => (
                <button
                  key={dec}
                  type="button"
                  onClick={() => setHistoryDecisionFilter(dec)}
                  className={`fleet-filter-btn ${historyDecisionFilter === dec ? 'active' : ''}`}
                >
                  {dec === 'all' ? 'All Decisions' : dec === 'approved' ? 'Approved' : 'Rejected'}
                </button>
              ))}
            </div>
          </div>
          <DataTable
            data={historyRows}
            keyExtractor={(d) => d.id}
            onRowClick={(d) => {
              setInspected({ kind: 'history', decision: d });
              setRejectMode(false);
              setRejectReason('');
            }}
            columns={[
              { key: 'ref', header: 'Ref #', render: (d) => <span className="font-mono font-bold text-orange-500">{d.ref_no}</span> },
              { key: 'tp', header: 'Category', render: (d) => <span className="uppercase text-xs font-semibold">{d.request_type.replace(/_/g, ' ')}</span> },
              { key: 'ttl', header: 'Summary', render: (d) => <span className="text-xs">{d.title}</span> },
              { key: 'amt', header: 'Amount', render: (d) => <span className="font-mono text-xs">{formatSar(d.amount_sar)}</span> },
              { key: 'dec', header: 'Decision', render: (d) => <StatusBadge value={d.decision} /> },
              { key: 'by', header: 'Decided By', render: (d) => <span className="text-xs font-medium">{d.decided_by}</span> },
              { key: 'at', header: 'Timestamp', render: (d) => <span className="font-mono text-xs whitespace-nowrap">{d.decided_at.slice(0, 16).replace('T', ' ')}</span> },
            ]}
          />
        </div>
      )}

      {activeTab === 'governance' && (
        <form
          className="glass-panel rounded-2xl p-5 max-w-2xl space-y-4 text-xs"
          onSubmit={(e) => {
            e.preventDefault();
            const res = updateGovernanceSettings(formGov, currentUser.fullName);
            if (!res.ok) {
              showToast({ type: 'error', title: 'Access Denied', message: res.error });
              return;
            }
            showToast({ type: 'success', title: 'Governance & approval thresholds saved' });
          }}
        >
          {!canManageGovernance && (
            <div className="flex items-center gap-2 p-3 rounded-xl bg-amber-500/10 border border-amber-500/30 text-xs text-amber-600 dark:text-amber-400">
              <AlertTriangle size={15} />
              <span>Governance settings are Executive Director / Admin only ({currentUser.role} is read-only).</span>
            </div>
          )}
          <div className="space-y-3">
            <label className="flex items-center justify-between gap-3 p-3 rounded-xl border border-wms-border-subtle">
              <div>
                <div className="font-bold text-slate-900 dark:text-white">Enforce Maker-Checker Rule</div>
                <div className="text-slate-500 text-[11px]">Prevent requestors from approving their own transfers or MIRs</div>
              </div>
              <input
                type="checkbox"
                disabled={!canManageGovernance}
                checked={formGov.enforce_maker_checker}
                onChange={(e) => setFormGov((g) => ({ ...g, enforce_maker_checker: e.target.checked }))}
                className="w-4 h-4 accent-orange-500 disabled:opacity-50"
              />
            </label>

            <label className="flex items-center justify-between gap-3 p-3 rounded-xl border border-wms-border-subtle">
              <div>
                <div className="font-bold text-slate-900 dark:text-white">Require Inter-Site Transfer Approval</div>
                <div className="text-slate-500 text-[11px]">Route requested site transfers through the Approval Queue before dispatch</div>
              </div>
              <input
                type="checkbox"
                disabled={!canManageGovernance}
                checked={formGov.require_transfer_approval}
                onChange={(e) => setFormGov((g) => ({ ...g, require_transfer_approval: e.target.checked }))}
                className="w-4 h-4 accent-orange-500 disabled:opacity-50"
              />
            </label>

            <label className="flex items-center justify-between gap-3 p-3 rounded-xl border border-wms-border-subtle">
              <div>
                <div className="font-bold text-slate-900 dark:text-white">Require MIR Stock Issue Approval</div>
                <div className="text-slate-500 text-[11px]">Require supervisor approval before site storekeepers issue consumables</div>
              </div>
              <input
                type="checkbox"
                disabled={!canManageGovernance}
                checked={formGov.require_mir_approval}
                onChange={(e) => setFormGov((g) => ({ ...g, require_mir_approval: e.target.checked }))}
                className="w-4 h-4 accent-orange-500 disabled:opacity-50"
              />
            </label>

            <label className="flex items-center justify-between gap-3 p-3 rounded-xl border border-wms-border-subtle">
              <div>
                <div className="font-bold text-slate-900 dark:text-white">Require Stock Adjustment Approval</div>
                <div className="text-slate-500 text-[11px]">Route cycle-count variances and manual stock adjustments through Requests</div>
              </div>
              <input
                type="checkbox"
                disabled={!canManageGovernance}
                checked={formGov.require_adjustment_approval ?? true}
                onChange={(e) => setFormGov((g) => ({ ...g, require_adjustment_approval: e.target.checked }))}
                className="w-4 h-4 accent-orange-500 disabled:opacity-50"
              />
            </label>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-2">
            <div>
              <label className="fleet-form-label">Transfer Threshold (SAR)</label>
              <input
                type="number"
                disabled={!canManageGovernance}
                value={formGov.transfer_approval_threshold_sar}
                onChange={(e) =>
                  setFormGov((g) => ({ ...g, transfer_approval_threshold_sar: Number(e.target.value) || 0 }))
                }
                className="w-full glass-input rounded-lg px-3 py-2 font-mono disabled:opacity-50"
              />
            </div>
            <div>
              <label className="fleet-form-label">Maintenance WO Threshold (SAR)</label>
              <input
                type="number"
                disabled={!canManageGovernance}
                value={formGov.maintenance_approval_threshold_sar}
                onChange={(e) =>
                  setFormGov((g) => ({ ...g, maintenance_approval_threshold_sar: Number(e.target.value) || 0 }))
                }
                className="w-full glass-input rounded-lg px-3 py-2 font-mono disabled:opacity-50"
              />
            </div>
            <div>
              <label className="fleet-form-label">Fuel Anomaly Limit (SAR)</label>
              <input
                type="number"
                disabled={!canManageGovernance}
                value={formGov.fuel_anomaly_threshold_sar}
                onChange={(e) =>
                  setFormGov((g) => ({ ...g, fuel_anomaly_threshold_sar: Number(e.target.value) || 0 }))
                }
                className="w-full glass-input rounded-lg px-3 py-2 font-mono disabled:opacity-50"
              />
            </div>
          </div>

          <div className="flex justify-end pt-3 border-t border-[var(--border-light)]">
            <button type="submit" disabled={!canManageGovernance} className="glass-button">
              Save Governance Policy
            </button>
          </div>
        </form>
      )}

      {/* Slide-Over Request Inspection Drawer */}
      {inspected && (() => {
        const isPending = inspected.kind === 'pending';
        const refNo = isPending ? inspected.item.refNo : inspected.decision.ref_no;
        const refId = isPending ? inspected.item.refId : inspected.decision.ref_id;
        const requestType = isPending ? inspected.item.requestType : inspected.decision.request_type;
        const title = isPending ? inspected.item.title : inspected.decision.title;
        const amountSar = isPending ? inspected.item.amountSar : inspected.decision.amount_sar;
        const categoryLabel = isPending
          ? inspected.item.categoryLabel
          : inspected.decision.request_type.replace(/_/g, ' ').toUpperCase();
        const isSelf =
          isPending &&
          gov.enforce_maker_checker &&
          !isAdmin &&
          inspected.item.requestedBy === currentUser.fullName;
        const source = getSourceLink(requestType, refId);
        const canOpenSource = canAccessModule(source.moduleId);

        return (
          <div className="fixed inset-0 z-50 flex justify-end">
            <div
              className="fixed inset-0 bg-black/40 backdrop-blur-[2px]"
              onClick={() => {
                setInspected(null);
                setRejectMode(false);
                setRejectReason('');
              }}
            />
            <aside className="relative z-10 w-full max-w-[560px] h-full bg-[var(--bg-surface)] border-s border-[var(--border-light)] shadow-2xl flex flex-col">
              {/* Header */}
              <div className="flex items-start justify-between gap-3 px-6 pt-5 pb-4 border-b border-[var(--border-light)] shrink-0">
                <div className="min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="font-mono font-bold text-[15px] text-[var(--accent-orange)]">
                      {refNo}
                    </span>
                    <span className="px-2 py-0.5 rounded-[4px] border border-[var(--border-light)] bg-[var(--bg-deep)] text-[10px] font-bold uppercase tracking-[0.04em] text-[var(--text-secondary)]">
                      {categoryLabel}
                    </span>
                    <StatusBadge value={isPending ? 'requested' : inspected.decision.decision} />
                  </div>
                  <h3 className="text-[14px] font-semibold text-[var(--text-primary)] m-0 mt-1.5 leading-snug">
                    {title}
                  </h3>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setInspected(null);
                    setRejectMode(false);
                    setRejectReason('');
                  }}
                  aria-label="Close drawer"
                  className="w-8 h-8 rounded-lg flex items-center justify-center text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-slate-100 dark:hover:bg-white/10 shrink-0 transition-colors"
                >
                  <X size={18} />
                </button>
              </div>

              {/* Scrollable Body */}
              <div className="flex-1 overflow-y-auto px-6 py-5 space-y-5">
                {/* Summary Cards */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <DetailCard
                    label={isPending ? 'Requested By' : 'Decided By'}
                    value={isPending ? inspected.item.requestedBy : inspected.decision.decided_by}
                  />
                  <DetailCard
                    label={isPending ? 'Request Date' : 'Decision Timestamp'}
                    value={
                      isPending
                        ? inspected.item.createdAt
                        : inspected.decision.decided_at.slice(0, 16).replace('T', ' ')
                    }
                    mono
                  />
                  <DetailCard label="Estimated Value" value={formatSar(amountSar)} mono />
                  <DetailCard
                    label="Maker-Checker"
                    value={
                      !isPending
                        ? 'Logged in Audit Trail'
                        : isSelf
                        ? 'Self-Approval Blocked'
                        : 'Eligible to Decide'
                    }
                  />
                </div>

                {/* History Decision Reason */}
                {!isPending && inspected.decision.reason && (
                  <DetailCard label="Decision Reason" value={inspected.decision.reason} />
                )}

                {/* Underlying Record Details */}
                {renderRecordDetails(requestType, refId)}

                {/* Source Page Link */}
                <div className="pt-2 border-t border-[var(--border-light)]">
                  {canOpenSource ? (
                    <button
                      type="button"
                      onClick={() => {
                        setInspected(null);
                        navigate(source.path);
                      }}
                      className="w-full flex items-center justify-between gap-2 px-3.5 py-2.5 rounded-[10px] border border-[var(--border-light)] bg-[var(--bg-deep)]/60 hover:border-[var(--accent-orange)] text-xs font-semibold text-[var(--text-primary)] transition-colors"
                    >
                      <span>{source.label}</span>
                      <ExternalLink size={14} className="text-[var(--accent-orange)] shrink-0" />
                    </button>
                  ) : (
                    <div className="flex items-center gap-2 px-3.5 py-2.5 rounded-[10px] border border-[var(--border-light)] bg-[var(--bg-deep)]/50 text-xs text-[var(--text-muted)]">
                      <Lock size={13} />
                      <span>Source module is locked for your current role.</span>
                    </div>
                  )}
                </div>

                {/* Optional Rejection Reason Input */}
                {isPending && rejectMode && (
                  <div className="space-y-2 p-3.5 rounded-[10px] border border-rose-500/30 bg-rose-500/5">
                    <label className="block text-[11px] font-bold uppercase tracking-[0.04em] text-rose-600 dark:text-rose-400">
                      Rejection Reason (Optional)
                    </label>
                    <textarea
                      rows={3}
                      value={rejectReason}
                      onChange={(e) => setRejectReason(e.target.value)}
                      placeholder="Add context for the requester and audit trail..."
                      className="glass-input w-full text-xs resize-none"
                    />
                  </div>
                )}
              </div>

              {/* Sticky Footer */}
              <div className="px-6 py-4 border-t border-[var(--border-light)] bg-[var(--bg-surface)] flex items-center gap-2.5 shrink-0">
                {isPending && canApprove && !isSelf ? (
                  rejectMode ? (
                    <>
                      <button
                        type="button"
                        onClick={() => handleDecision(inspected.item, 'rejected', rejectReason)}
                        className="flex-1 h-10 rounded-[8px] border border-rose-500/40 bg-rose-600 hover:bg-rose-700 text-white text-[13px] font-semibold inline-flex items-center justify-center gap-1.5 transition-colors"
                      >
                        <XCircle size={14} /> Confirm Reject
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setRejectMode(false);
                          setRejectReason('');
                        }}
                        className="glass-button-secondary flex-1 h-10 text-[13px] font-semibold"
                      >
                        Cancel
                      </button>
                    </>
                  ) : (
                    <>
                      <button
                        type="button"
                        onClick={() => handleDecision(inspected.item, 'approved')}
                        className="flex-1 h-10 rounded-[8px] border border-emerald-500/40 bg-emerald-600 hover:bg-emerald-700 text-white text-[13px] font-semibold inline-flex items-center justify-center gap-1.5 transition-colors"
                      >
                        <CheckCircle2 size={14} /> Approve
                      </button>
                      <button
                        type="button"
                        onClick={() => setRejectMode(true)}
                        className="flex-1 h-10 rounded-[8px] border border-rose-500/35 text-rose-600 dark:text-rose-400 hover:bg-rose-500/10 text-[13px] font-semibold inline-flex items-center justify-center gap-1.5 transition-colors"
                      >
                        <XCircle size={14} /> Reject
                      </button>
                    </>
                  )
                ) : (
                  <button
                    type="button"
                    onClick={() => setInspected(null)}
                    className="glass-button-secondary flex-1 h-10 text-[13px] font-semibold"
                  >
                    Close
                  </button>
                )}
              </div>
            </aside>
          </div>
        );
      })()}
    </div>
  );
};

const DetailCard: React.FC<{ label: string; value: string; mono?: boolean }> = ({
  label,
  value,
  mono,
}) => (
  <div className="rounded-[10px] border border-[var(--border-light)] bg-[var(--bg-deep)]/50 px-3.5 py-2.5">
    <div className="text-[9.5px] font-bold uppercase tracking-[0.05em] text-[var(--text-muted)]">
      {label}
    </div>
    <div
      className={`text-[12.5px] font-semibold text-[var(--text-primary)] mt-1 break-words ${
        mono ? 'font-mono' : ''
      }`}
    >
      {value}
    </div>
  </div>
);

export default RequestsPage;
