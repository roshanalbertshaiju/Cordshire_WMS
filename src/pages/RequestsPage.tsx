import React, { useEffect, useMemo, useState } from 'react';
import {
  ClipboardList,
  CheckCircle2,
  XCircle,
  ShieldCheck,
  History,
  Sliders,
  AlertTriangle,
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

export const RequestsPage: React.FC<RequestsPageProps> = ({ activeTab }) => {
  const { data, recordApprovalDecision, updateGovernanceSettings } = useAssetHub();
  const { currentUser, canApproveRequests, canManageGovernance } = useAuth();
  const { showToast } = useToast();

  const [typeFilter, setTypeFilter] = useState<'all' | ApprovalDecision['request_type']>('all');
  const [historySearch, setHistorySearch] = useState('');
  const [historyDecisionFilter, setHistoryDecisionFilter] = useState<'all' | 'approved' | 'rejected'>('all');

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

  const pendingQueue = useMemo<PendingQueueItem[]>(() => {
    const items: PendingQueueItem[] = [];

    // 1. Requested Transfers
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

    // 1b. Requested Inter-Warehouse Stock Transfers (STO)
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

    // 2. Requested MIRs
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

    // 2b. Pending Stock Adjustments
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

    // 3. Pending Fleet Renewals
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

    // 4. Flagged Fuel Anomalies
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

    return typeFilter === 'all' ? items : items.filter((i) => i.requestType === typeFilter);
  }, [data, typeFilter]);

  const queueColumns: Column<PendingQueueItem>[] = [
    { key: 'ref', header: 'Ref #', render: (r) => <span className="font-mono font-bold text-orange-500">{r.refNo}</span> },
    {
      key: 'cat',
      header: 'Type',
      render: (r) => (
        <span className="px-2 py-0.5 rounded-md text-[11px] font-semibold bg-slate-100 dark:bg-white/10">
          {r.categoryLabel}
        </span>
      ),
    },
    { key: 'title', header: 'Request Details', render: (r) => <span className="text-xs font-medium">{r.title}</span> },
    { key: 'by', header: 'Requested By', render: (r) => <span className="text-xs">{r.requestedBy}</span> },
    { key: 'dt', header: 'Date', render: (r) => <span className="font-mono text-xs">{r.createdAt}</span> },
    { key: 'amt', header: 'Est. Value', render: (r) => <span className="font-mono text-xs font-bold">{formatSar(r.amountSar)}</span> },
    {
      key: 'act',
      header: 'Decision',
      render: (r) => {
        const isSelf = gov.enforce_maker_checker && r.requestedBy === currentUser.fullName;
        return (
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              disabled={!canApprove || isSelf}
              onClick={() => {
                const res = recordApprovalDecision({
                  requestType: r.requestType,
                  refId: r.refId,
                  refNo: r.refNo,
                  title: r.title,
                  amountSar: r.amountSar,
                  decision: 'approved',
                  actor: currentUser.fullName,
                });
                if (!res.ok) {
                  showToast({ type: 'error', title: 'Approval Blocked', message: res.error });
                  return;
                }
                showToast({ type: 'success', title: `Approved ${r.refNo}` });
              }}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-emerald-600 hover:bg-emerald-700 disabled:opacity-40 text-white text-[11px] font-semibold"
              title={isSelf ? 'Maker-Checker: cannot approve own request' : 'Approve'}
            >
              <CheckCircle2 size={12} /> Approve
            </button>
            <button
              type="button"
              disabled={!canApprove || isSelf}
              onClick={() => {
                const res = recordApprovalDecision({
                  requestType: r.requestType,
                  refId: r.refId,
                  refNo: r.refNo,
                  title: r.title,
                  amountSar: r.amountSar,
                  decision: 'rejected',
                  actor: currentUser.fullName,
                });
                if (!res.ok) {
                  showToast({ type: 'error', title: 'Rejection Blocked', message: res.error });
                  return;
                }
                showToast({ type: 'info', title: `Rejected ${r.refNo}` });
              }}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-rose-600 hover:bg-rose-700 disabled:opacity-40 text-white text-[11px] font-semibold"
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
        d.request_type.toLowerCase().includes(q)
      );
    });
  }, [data.approvalDecisions, historySearch, historyDecisionFilter]);

  const titleMeta = {
    queue: {
      title: 'Pending Approval Queue',
      subtitle: 'Centralized approvals for Inter-Site Transfers, Material Issues (MIR), Fleet Renewals & Fuel Anomalies',
      icon: ClipboardList,
    },
    history: {
      title: 'Audit Trail & Approval History',
      subtitle: 'Immutable decision log with approver identity, SAR value, and timestamps',
      icon: History,
    },
    governance: {
      title: 'Governance & Approval Thresholds',
      subtitle: 'Configure Maker-Checker enforcement and SAR thresholds across Ruwa Asset Hub',
      icon: Sliders,
    },
  }[activeTab];

  return (
    <div className="space-y-4">
      <PageHeader
        icon={titleMeta.icon}
        title={titleMeta.title}
        subtitle={titleMeta.subtitle}
        badge={activeTab === 'queue' ? `${pendingQueue.length} Pending` : undefined}
      />

      {activeTab === 'queue' && (
        <div className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <StatCard label="Pending Approvals" value={pendingQueue.length} icon={ClipboardList} accent="orange" />
            <StatCard
              label="Maker-Checker Policy"
              value={gov.enforce_maker_checker ? 'Enforced' : 'Relaxed'}
              icon={ShieldCheck}
              accent="emerald"
            />
            <StatCard
              label="Decisions Recorded"
              value={historyRows.length}
              icon={History}
              accent="sky"
            />
          </div>

          <div className="flex flex-wrap gap-1.5">
            {(
              [
                ['all', 'All Pending'],
                ['transfer', 'Asset Transfers'],
                ['stock_transfer', 'Stock Transfers (STO)'],
                ['mir', 'Material Issues (MIR)'],
                ['stock_adjustment', 'Stock Adjustments'],
                ['renewal', 'Fleet Renewals'],
                ['fuel', 'Fuel Anomalies'],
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

          {!canApprove && (
            <div className="flex items-center gap-2 p-3 rounded-xl bg-amber-500/10 border border-amber-500/30 text-xs text-amber-600 dark:text-amber-400">
              <AlertTriangle size={15} />
              <span>Your current role ({currentUser.role}) is view-only for approvals. Switch to Admin or Warehouse Manager in Users to approve.</span>
            </div>
          )}

          <DataTable data={pendingQueue} columns={queueColumns} keyExtractor={(r) => r.id} />
        </div>
      )}

      {activeTab === 'history' && (
        <div className="space-y-3">
          <div className="flex flex-wrap items-center gap-2">
            <input
              type="text"
              value={historySearch}
              onChange={(e) => setHistorySearch(e.target.value)}
              placeholder="Search ref #, summary, approver..."
              className="glass-input text-xs w-64"
            />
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
          <DataTable
            data={historyRows}
            keyExtractor={(d) => d.id}
            columns={[
              { key: 'ref', header: 'Ref #', render: (d) => <span className="font-mono font-bold text-orange-500">{d.ref_no}</span> },
              { key: 'tp', header: 'Category', render: (d) => <span className="uppercase text-xs font-semibold">{d.request_type}</span> },
              { key: 'ttl', header: 'Summary', render: (d) => <span className="text-xs">{d.title}</span> },
              { key: 'amt', header: 'Amount', render: (d) => <span className="font-mono text-xs">{formatSar(d.amount_sar)}</span> },
              { key: 'dec', header: 'Decision', render: (d) => <StatusBadge value={d.decision} /> },
              { key: 'by', header: 'Decided By', render: (d) => <span className="text-xs font-medium">{d.decided_by}</span> },
              { key: 'at', header: 'Timestamp', render: (d) => <span className="font-mono text-xs">{d.decided_at.slice(0, 16).replace('T', ' ')}</span> },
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
              <span>Governance settings are Admin-only ({currentUser.role} is read-only).</span>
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
            <button
              type="submit"
              disabled={!canManageGovernance}
              className="glass-button"
            >
              Save Governance Policy
            </button>
          </div>
        </form>
      )}
    </div>
  );
};

export default RequestsPage;
