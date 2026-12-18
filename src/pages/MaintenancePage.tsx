import React, { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Wrench, Plus, CheckCircle2, CalendarClock, ShieldAlert, RefreshCw, Trash2, Play } from 'lucide-react';
import { useAssetHub } from '../store/assetHubStore';
import { useWarehouseScope } from '../context/WarehouseContext';
import { useLanguage } from '../context/LanguageContext';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { PageHeader } from '../components/common/PageHeader';
import { DataTable, Column } from '../components/common/DataTable';
import { StatusBadge } from '../components/common/StatusBadge';
import { Modal } from '../components/common/Modal';
import { AssetCombobox } from '../components/common/AssetCombobox';
import { formatDualPlate, formatSar, getComplianceDelta } from '../lib/depreciation';
import { MaintenanceOrder, MaintenanceSchedule, isFleetAsset } from '../types/assetHub';

type ComplianceField = 'istimara_expiry' | 'fahas_expiry' | 'insurance_expiry' | 'third_party_cert_expiry';

interface ComplianceAssetRow {
  id: string;
  assetCode: string;
  description: string;
  plateNo: string | null;
  siteCode: string;
  certs: {
    label: string;
    field: ComplianceField;
    expiryDate: string;
    delta: ReturnType<typeof getComplianceDelta>;
  }[];
  hasUrgent: boolean;
}

const DELTA_STYLES: Record<string, string> = {
  expired: 'bg-rose-500/10 text-rose-600 dark:text-rose-400 border-rose-500/30 hover:bg-rose-500/20',
  expiring_soon: 'bg-amber-500/10 text-amber-600 dark:text-amber-400 border-amber-500/30 hover:bg-amber-500/20',
  warning: 'bg-sky-500/10 text-sky-600 dark:text-sky-400 border-sky-500/30 hover:bg-sky-500/20',
  valid: 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border-emerald-500/25 hover:bg-emerald-500/20',
};

interface MaintenancePageProps {
  forcedTab?: 'orders' | 'schedules' | 'compliance';
  excludeFleet?: boolean;
}

export const MaintenancePage: React.FC<MaintenancePageProps> = ({ forcedTab, excludeFleet = false }) => {
  const {
    data,
    createMaintenanceOrder,
    startMaintenanceOrder,
    cancelMaintenanceOrder,
    completeMaintenanceOrder,
    generateWoFromSchedule,
    renewComplianceCert,
  } = useAssetHub();
  const { selectedWarehouseId } = useWarehouseScope();
  const { t } = useLanguage();
  const { currentUser, canManageMaintenance } = useAuth();
  const { showToast } = useToast();
  const [searchParams, setSearchParams] = useSearchParams();

  const [tab, setTab] = useState<'orders' | 'schedules' | 'compliance'>(forcedTab || 'orders');

  useEffect(() => {
    if (forcedTab) setTab(forcedTab);
  }, [forcedTab]);
  const [compFilter, setCompFilter] = useState<'all' | 'expired' | 'expiring_soon' | 'valid'>('all');

  // New WO modal
  const [woOpen, setWoOpen] = useState(false);
  const [woAssetId, setWoAssetId] = useState(
    data.assets.find((a) => a.category === 'Vehicles' || a.category === 'Machinery & Heavy Equipment')?.id ||
      data.assets[0]?.id ||
      ''
  );
  const [woType, setWoType] = useState<MaintenanceOrder['order_type']>('corrective');
  const [woPriority, setWoPriority] = useState<MaintenanceOrder['priority']>('medium');
  const [woIssue, setWoIssue] = useState('');
  const [woAssignee, setWoAssignee] = useState('Khalid Al-Otaibi');

  useEffect(() => {
    const qAssetId = searchParams.get('assetId');
    const qNew = searchParams.get('new');
    if (qAssetId && data.assets.some((a) => a.id === qAssetId)) {
      setWoAssetId(qAssetId);
      setTab('orders');
      setWoOpen(true);
      setSearchParams({}, { replace: true });
    } else if (qNew === '1') {
      setTab('orders');
      setWoOpen(true);
      setSearchParams({}, { replace: true });
    }
  }, [searchParams, data.assets, setSearchParams]);

  // Complete WO modal (+ Spare Parts deduction)
  const [completingWo, setCompletingWo] = useState<MaintenanceOrder | null>(null);
  const [partsCost, setPartsCost] = useState('0');
  const [laborCost, setLaborCost] = useState('0');
  const [resNotes, setResNotes] = useState('');
  const [usedParts, setUsedParts] = useState<{ itemId: string; quantity: number }[]>([]);

  // Renew Cert modal
  const [renewTarget, setRenewTarget] = useState<{
    assetId: string;
    assetCode: string;
    certLabel: string;
    field: ComplianceField;
  } | null>(null);
  const [newExpiry, setNewExpiry] = useState('2027-12-31');

  const whMap = useMemo(() => new Map(data.warehouses.map((w) => [w.id, w])), [data.warehouses]);

  const fleetAssetIds = useMemo(
    () => new Set(data.assets.filter(isFleetAsset).map((a) => a.id)),
    [data.assets]
  );

  const filteredOrders = useMemo(
    () =>
      data.maintenanceOrders.filter(
        (wo) =>
          (selectedWarehouseId === 'ALL' || wo.warehouse_id === selectedWarehouseId) &&
          (!excludeFleet || !fleetAssetIds.has(wo.asset_id))
      ),
    [data.maintenanceOrders, selectedWarehouseId, excludeFleet, fleetAssetIds]
  );

  const filteredSchedules = useMemo(
    () =>
      data.maintenanceSchedules.filter(
        (s) =>
          (selectedWarehouseId === 'ALL' || s.warehouse_id === selectedWarehouseId) &&
          (!excludeFleet || !fleetAssetIds.has(s.asset_id))
      ),
    [data.maintenanceSchedules, selectedWarehouseId, excludeFleet, fleetAssetIds]
  );

  const complianceAssetRows = useMemo(() => {
    const rows: ComplianceAssetRow[] = [];
    for (const a of data.assets) {
      if (excludeFleet && isFleetAsset(a)) continue;
      if (selectedWarehouseId !== 'ALL' && a.warehouse_id !== selectedWarehouseId) continue;
      const checks: [string, ComplianceField, string | null][] = [
        ['Istimara', 'istimara_expiry', a.istimara_expiry],
        ['MVPI / Fahas', 'fahas_expiry', a.fahas_expiry],
        ['Insurance', 'insurance_expiry', a.insurance_expiry],
        ['3rd-Party Crane Cert', 'third_party_cert_expiry', a.third_party_cert_expiry],
      ];
      const certs = checks
        .map(([label, field, dt]) => ({
          label,
          field,
          expiryDate: dt || '',
          delta: getComplianceDelta(dt),
        }))
        .filter((c) => c.delta.status !== 'none');

      if (certs.length === 0) continue;
      const hasUrgent = certs.some((c) => c.delta.status === 'expired' || c.delta.status === 'expiring_soon');
      if (compFilter === 'valid') {
        if (hasUrgent) continue;
      } else if (compFilter !== 'all' && !certs.some((c) => c.delta.status === compFilter)) {
        continue;
      }
      rows.push({
        id: a.id,
        assetCode: a.asset_code,
        description: a.description,
        plateNo: a.plate_no,
        siteCode: whMap.get(a.warehouse_id)?.code || 'HQ',
        certs,
        hasUrgent,
      });
    }
    return rows.sort((a, b) => Number(b.hasUrgent) - Number(a.hasUrgent));
  }, [data.assets, selectedWarehouseId, compFilter, whMap]);

  const urgentComplianceCount = useMemo(
    () => complianceAssetRows.filter((r) => r.hasUrgent).length,
    [complianceAssetRows]
  );

  const autoPartsSubtotal = useMemo(
    () =>
      usedParts.reduce((sum, p) => {
        const item = data.consumableItems.find((i) => i.id === p.itemId);
        return sum + (item?.unit_cost || 0) * p.quantity;
      }, 0),
    [usedParts, data.consumableItems]
  );

  const handleCreateWo = (e: React.FormEvent) => {
    e.preventDefault();
    const res = createMaintenanceOrder({
      assetId: woAssetId,
      orderType: woType,
      priority: woPriority,
      reportedIssue: woIssue,
      assignedTo: woAssignee,
      actor: currentUser.fullName,
    });
    if (!res.ok) {
      showToast({ type: 'error', title: 'Work Order Blocked', message: res.error });
      return;
    }
    showToast({ type: 'info', title: 'Work Order Opened', message: woIssue });
    setWoIssue('');
    setWoOpen(false);
  };

  const handleCompleteWo = (e: React.FormEvent) => {
    e.preventDefault();
    if (!completingWo) return;
    const res = completeMaintenanceOrder(
      completingWo.id,
      Number(partsCost) || 0,
      Number(laborCost) || 0,
      resNotes,
      currentUser.fullName,
      usedParts
    );
    if (!res.ok) {
      showToast({ type: 'error', title: 'Cannot Complete Work Order', message: res.error });
      return;
    }
    showToast({
      type: 'success',
      title: `Completed ${completingWo.order_no}`,
      message:
        usedParts.length > 0
          ? `${completingWo.asset_code} restored to WORKING • ${usedParts.length} spare part(s) deducted via MIR`
          : `${completingWo.asset_code} restored to WORKING`,
    });
    setUsedParts([]);
    setCompletingWo(null);
  };

  const handleRenew = (e: React.FormEvent) => {
    e.preventDefault();
    if (!renewTarget) return;
    renewComplianceCert(renewTarget.assetId, renewTarget.field, newExpiry, currentUser.fullName);
    showToast({
      type: 'success',
      title: `${renewTarget.certLabel} Renewed`,
      message: `${renewTarget.assetCode} valid until ${newExpiry}`,
    });
    setRenewTarget(null);
  };

  const woColumns: Column<MaintenanceOrder>[] = [
    { key: 'no', header: 'Order No.', render: (w) => <span className="font-mono font-bold text-orange-500">{w.order_no}</span> },
    {
      key: 'asset',
      header: 'Asset',
      render: (w) => (
        <div>
          <div className="font-semibold">
            <span className="font-mono me-1.5">{w.asset_code}</span>
            {w.asset_description}
          </div>
          <div className="text-[10.5px] text-slate-500">{w.reported_issue}</div>
        </div>
      ),
    },
    { key: 'type', header: 'Type / Priority', render: (w) => <span className="uppercase text-[10.5px] font-semibold">{w.order_type} • {w.priority}</span> },
    { key: 'tech', header: 'Assigned To', render: (w) => w.assigned_to },
    { key: 'cost', header: 'Total Cost', render: (w) => <span className="font-mono">{formatSar(w.parts_cost + w.labor_cost)}</span> },
    { key: 'status', header: t('status'), render: (w) => <StatusBadge value={w.status} /> },
    {
      key: 'act',
      header: t('actions'),
      render: (w) =>
        canManageMaintenance && (w.status === 'open' || w.status === 'in_progress') ? (
          <div className="flex items-center gap-1.5">
            {w.status === 'open' && (
              <button
                type="button"
                onClick={() => {
                  const res = startMaintenanceOrder(w.id, currentUser.fullName);
                  if (!res.ok) showToast({ type: 'error', title: 'Start Failed', message: res.error });
                  else showToast({ type: 'info', title: `Started ${w.order_no}`, message: 'Status set to In Progress' });
                }}
                className="px-2.5 py-1 rounded bg-sky-500/15 text-sky-600 dark:text-sky-400 hover:bg-sky-500/25 font-semibold flex items-center gap-1"
              >
                <Play size={11} /> Start
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                setCompletingWo(w);
                setPartsCost(String(w.parts_cost));
                setLaborCost(String(w.labor_cost));
                setResNotes(w.resolution_notes || '');
                setUsedParts([]);
              }}
              className="px-2.5 py-1 rounded bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 hover:bg-emerald-500/25 font-semibold flex items-center gap-1"
            >
              <CheckCircle2 size={11} /> {t('completeOrder')}
            </button>
            <button
              type="button"
              onClick={() => {
                const res = cancelMaintenanceOrder(w.id, 'Cancelled from workshop queue', currentUser.fullName);
                if (!res.ok) showToast({ type: 'error', title: 'Cancel Failed', message: res.error });
                else showToast({ type: 'info', title: `Cancelled ${w.order_no}` });
              }}
              className="px-2 py-1 rounded bg-rose-500/15 text-rose-500 hover:bg-rose-500/25 font-semibold"
            >
              Cancel
            </button>
          </div>
        ) : null,
    },
  ];

  const schColumns: Column<MaintenanceSchedule>[] = [
    { key: 'asset', header: 'Asset', render: (s) => <span className="font-mono font-bold text-orange-500">{s.asset_code}</span> },
    { key: 'task', header: 'PM Task', render: (s) => <span className="font-semibold">{s.task_title}</span> },
    { key: 'interval', header: 'Interval', render: (s) => <span className="font-mono">{s.interval_days} days</span> },
    { key: 'last', header: 'Last Done', render: (s) => <span className="font-mono">{s.last_performed_at}</span> },
    { key: 'next', header: 'Next Due', render: (s) => <span className="font-mono text-amber-500 font-bold">{s.next_due_at}</span> },
    {
      key: 'act',
      header: t('actions'),
      render: (s) =>
        canManageMaintenance ? (
          <button
            type="button"
            onClick={() => {
              const res = generateWoFromSchedule(s.id, currentUser.fullName);
              if (!res.ok) {
                showToast({ type: 'error', title: 'PM Generation Blocked', message: res.error });
                return;
              }
              showToast({ type: 'info', title: 'PM Work Order Generated', message: s.asset_code });
            }}
            className="px-2.5 py-1 rounded bg-orange-500/15 text-orange-500 hover:bg-orange-500/25 font-semibold"
          >
            Generate WO
          </button>
        ) : null,
    },
  ];

  const compColumns: Column<ComplianceAssetRow>[] = [
    {
      key: 'asset',
      header: 'Vehicle / Heavy Equipment',
      render: (r) => (
        <div>
          <div className="flex items-center gap-2">
            <span className="font-mono font-bold text-orange-500">{r.assetCode}</span>
            <span className="px-1.5 py-0.5 rounded bg-slate-100 dark:bg-white/5 font-mono text-[10px]">
              {r.siteCode}
            </span>
          </div>
          <div className="font-semibold line-clamp-1 max-w-xs mt-0.5">{r.description}</div>
          {r.plateNo && <div className="text-[10.5px] font-mono text-slate-500 mt-0.5">{formatDualPlate(r.plateNo)}</div>}
        </div>
      ),
    },
    {
      key: 'matrix',
      header: 'Statutory Action Matrix (Click to Renew)',
      render: (r) => (
        <div className="flex flex-wrap gap-1.5 max-w-md">
          {r.certs.map((c) => (
            <button
              key={c.field}
              type="button"
              disabled={!canManageMaintenance}
              onClick={() => {
                setRenewTarget({ assetId: r.id, assetCode: r.assetCode, certLabel: c.label, field: c.field });
                setNewExpiry('2027-12-31');
              }}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[10.5px] font-mono font-bold border transition-colors ${
                DELTA_STYLES[c.delta.status] || ''
              }`}
              title={`Expiry: ${c.expiryDate} — Click to renew`}
            >
              <span>{c.label}:</span>
              <span>{c.delta.label}</span>
              {canManageMaintenance && <RefreshCw size={10} />}
            </button>
          ))}
        </div>
      ),
    },
    {
      key: 'act',
      header: t('actions'),
      render: (r) =>
        canManageMaintenance ? (
          <button
            type="button"
            onClick={() => {
              setWoAssetId(r.id);
              setWoType('inspection');
              setWoIssue('Statutory compliance / pre-inspection service');
              setWoOpen(true);
            }}
            className="px-2.5 py-1.5 rounded-lg bg-orange-500/15 text-orange-600 dark:text-orange-400 hover:bg-orange-500/25 font-semibold text-xs whitespace-nowrap"
          >
            + Work Order
          </button>
        ) : null,
    },
  ];

  return (
    <div className="space-y-4">
      <PageHeader
        icon={Wrench}
        title={t('maintenanceTitle')}
        subtitle={t('maintenanceSubtitle')}
        actions={
          canManageMaintenance && (
            <button
              type="button"
              onClick={() => setWoOpen(true)}
              className="glass-button"
            >
              <Plus size={15} />
              <span>{t('newWorkOrder')}</span>
            </button>
          )
        }
      />

      <div className="flex flex-wrap items-center justify-between gap-3">
        {forcedTab !== 'compliance' && (
          <div className="flex flex-wrap gap-1.5">
            <button
              type="button"
              onClick={() => setTab('orders')}
              className={`fleet-filter-btn ${tab === 'orders' ? 'active' : ''}`}
            >
              <Wrench size={13} /> {t('workOrders')}
              <span className="px-1.5 py-0.2 rounded-full text-[10px] font-mono bg-black/15">{filteredOrders.length}</span>
            </button>
            <button
              type="button"
              onClick={() => setTab('schedules')}
              className={`fleet-filter-btn ${tab === 'schedules' ? 'active' : ''}`}
            >
              <CalendarClock size={13} /> {t('preventiveSchedules')}
              <span className="px-1.5 py-0.2 rounded-full text-[10px] font-mono bg-black/15">{filteredSchedules.length}</span>
            </button>
            {!forcedTab && (
              <button
                type="button"
                onClick={() => setTab('compliance')}
                className={`fleet-filter-btn ${tab === 'compliance' ? 'active' : ''}`}
              >
                <ShieldAlert size={13} /> {t('complianceAlerts')}
                {urgentComplianceCount > 0 && (
                  <span className="px-1.5 py-0.2 rounded-full text-[10px] font-mono font-bold bg-rose-500 text-white">
                    {urgentComplianceCount}
                  </span>
                )}
              </button>
            )}
          </div>
        )}

        {tab === 'compliance' && (
          <select
            value={compFilter}
            onChange={(e) => setCompFilter(e.target.value as 'all' | 'expired' | 'expiring_soon' | 'valid')}
            className="fleet-select-filter"
          >
            <option value="all">All Certificates</option>
            <option value="expired">Expired</option>
            <option value="expiring_soon">Critical (&le;14d)</option>
            <option value="valid">Valid</option>
          </select>
        )}
      </div>

      {tab === 'orders' && <DataTable data={filteredOrders} columns={woColumns} keyExtractor={(w) => w.id} />}
      {tab === 'schedules' && <DataTable data={filteredSchedules} columns={schColumns} keyExtractor={(s) => s.id} />}
      {tab === 'compliance' && <DataTable data={complianceAssetRows} columns={compColumns} keyExtractor={(r) => r.id} />}

      {/* New Work Order Modal */}
      <Modal open={woOpen} onClose={() => setWoOpen(false)} title={t('newWorkOrder')} maxWidthClass="max-w-lg">
        <form onSubmit={handleCreateWo} className="space-y-3 text-xs">
          <div>
            <label className="block font-semibold mb-1">Asset (Search all 1,689+ assets) *</label>
            <AssetCombobox value={woAssetId} onChange={setWoAssetId} />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="fleet-form-label">Order Type</label>
              <select value={woType} onChange={(e) => setWoType(e.target.value as MaintenanceOrder['order_type'])} className="glass-select">
                <option value="corrective">Corrective</option>
                <option value="preventive">Preventive</option>
                <option value="inspection">Inspection</option>
                <option value="calibration">Calibration</option>
              </select>
            </div>
            <div>
              <label className="fleet-form-label">Priority</label>
              <select value={woPriority} onChange={(e) => setWoPriority(e.target.value as MaintenanceOrder['priority'])} className="glass-select">
                <option value="low">Low</option>
                <option value="medium">Medium</option>
                <option value="high">High</option>
                <option value="critical">Critical</option>
              </select>
            </div>
          </div>
          <div>
            <label className="fleet-form-label">Reported Issue *</label>
            <input required value={woIssue} onChange={(e) => setWoIssue(e.target.value)} className="glass-input w-full" />
          </div>
          <div>
            <label className="fleet-form-label">Assigned Technician</label>
            <input value={woAssignee} onChange={(e) => setWoAssignee(e.target.value)} className="glass-input w-full" />
          </div>
          <div className="flex justify-end gap-2.5 pt-3.5 border-t border-[var(--border-light)]">
            <button type="button" onClick={() => setWoOpen(false)} className="glass-button-secondary">{t('cancel')}</button>
            <button type="submit" className="glass-button">Open Work Order</button>
          </div>
        </form>
      </Modal>

      {/* Complete WO Modal + Spare Parts Deduction */}
      <Modal
        open={Boolean(completingWo)}
        onClose={() => setCompletingWo(null)}
        title={`Complete ${completingWo?.order_no || ''}`}
        subtitle="Record labor, external parts, and deduct warehouse spare parts"
        maxWidthClass="max-w-xl"
      >
        <form onSubmit={handleCompleteWo} className="space-y-3 text-xs">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block font-semibold mb-1">External Parts Cost (SAR)</label>
              <input type="number" step="0.01" value={partsCost} onChange={(e) => setPartsCost(e.target.value)} className="glass-input w-full" />
            </div>
            <div>
              <label className="block font-semibold mb-1">Labor Cost (SAR)</label>
              <input type="number" step="0.01" value={laborCost} onChange={(e) => setLaborCost(e.target.value)} className="glass-input w-full" />
            </div>
          </div>

          {/* Warehouse Spare Parts Picker */}
          <div className="p-3 rounded-xl border border-wms-border-subtle bg-slate-50 dark:bg-white/[0.02] space-y-2">
            <div className="flex items-center justify-between">
              <span className="font-bold">Consume Warehouse Spare Parts (Auto-MIR)</span>
              <button
                type="button"
                onClick={() =>
                  setUsedParts((p) => [...p, { itemId: data.consumableItems[7]?.id || data.consumableItems[0]?.id || '', quantity: 1 }])
                }
                className="text-orange-500 font-semibold flex items-center gap-1"
              >
                <Plus size={12} /> Add Part
              </button>
            </div>
            {usedParts.length === 0 ? (
              <p className="text-slate-500">No warehouse spare parts selected.</p>
            ) : (
              <div className="space-y-2">
                {usedParts.map((up, idx) => (
                  <div key={idx} className="flex items-center gap-2">
                    <select
                      value={up.itemId}
                      onChange={(e) =>
                        setUsedParts((prev) => prev.map((x, i) => (i === idx ? { ...x, itemId: e.target.value } : x)))
                      }
                      className="glass-input flex-1"
                    >
                      {data.consumableItems.map((ci) => (
                        <option key={ci.id} value={ci.id}>
                          {ci.sku} — {ci.name} ({ci.unit_cost} SAR)
                        </option>
                      ))}
                    </select>
                    <input
                      type="number"
                      min="1"
                      value={up.quantity}
                      onChange={(e) =>
                        setUsedParts((prev) =>
                          prev.map((x, i) => (i === idx ? { ...x, quantity: Math.max(1, Number(e.target.value) || 1) } : x))
                        )
                      }
                      className="glass-input w-20"
                    />
                    <button
                      type="button"
                      onClick={() => setUsedParts((prev) => prev.filter((_, i) => i !== idx))}
                      className="p-1.5 text-rose-500 hover:bg-rose-500/10 rounded"
                    >
                      <Trash2 size={13} />
                    </button>
                  </div>
                ))}
                <div className="text-end font-mono text-[11px] text-emerald-600 dark:text-emerald-400 font-semibold">
                  Warehouse Parts Value: {formatSar(autoPartsSubtotal)}
                </div>
              </div>
            )}
          </div>

          <div>
            <label className="block font-semibold mb-1">Resolution Notes</label>
            <input value={resNotes} onChange={(e) => setResNotes(e.target.value)} className="glass-input w-full" />
          </div>
          <div className="flex justify-end gap-2.5 pt-3.5 border-t border-[var(--border-light)]">
            <button type="button" onClick={() => setCompletingWo(null)} className="glass-button-secondary">{t('cancel')}</button>
            <button type="submit" className="glass-button">Complete & Restore Asset</button>
          </div>
        </form>
      </Modal>

      {/* Renew Certificate Modal */}
      <Modal open={Boolean(renewTarget)} onClose={() => setRenewTarget(null)} title={`Renew ${renewTarget?.certLabel || ''}`} maxWidthClass="max-w-sm">
        <form onSubmit={handleRenew} className="space-y-3 text-xs">
          <p className="text-[var(--text-secondary)]">Asset: <strong className="font-mono text-[var(--accent-orange)]">{renewTarget?.assetCode}</strong></p>
          <div>
            <label className="fleet-form-label">New Expiry Date *</label>
            <input type="date" required value={newExpiry} onChange={(e) => setNewExpiry(e.target.value)} className="glass-input w-full" />
          </div>
          <div className="flex justify-end gap-2.5 pt-3.5 border-t border-[var(--border-light)]">
            <button type="button" onClick={() => setRenewTarget(null)} className="glass-button-secondary">{t('cancel')}</button>
            <button type="submit" className="glass-button">{t('save')}</button>
          </div>
        </form>
      </Modal>
    </div>
  );
};

export default MaintenancePage;
