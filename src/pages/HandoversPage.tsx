import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { FileSignature, Plus, Printer, Eraser } from 'lucide-react';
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
import { GovernanceBanner } from '../components/common/GovernanceBanner';
import { A4DocumentSheet } from '../components/documents/A4DocumentSheet';
import { AssetHandover, AssetStatus } from '../types/assetHub';

export const HandoversPage: React.FC = () => {
  const { data, recordBatchHandover } = useAssetHub();
  const { selectedWarehouseId } = useWarehouseScope();
  const { t } = useLanguage();
  const { currentUser, canManageTransfers } = useAuth();
  const { showToast } = useToast();
  const [searchParams, setSearchParams] = useSearchParams();

  const [modalOpen, setModalOpen] = useState(false);
  const [receiptHo, setReceiptHo] = useState<AssetHandover | null>(null);

  const [selectedAssetIds, setSelectedAssetIds] = useState<string[]>(() =>
    data.assets[0]?.id ? [data.assets[0].id] : []
  );
  const [assetPickerQuery, setAssetPickerQuery] = useState('');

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
  const [actionType, setActionType] = useState<'handover' | 'takeover' | 'reassignment'>('handover');
  const [selectedUserId, setSelectedUserId] = useState<string>(data.endUsers[0]?.id || 'CUSTOM');
  const [toUserName, setToUserName] = useState(data.endUsers[0]?.full_name || '');
  const [deptName, setDeptName] = useState(data.endUsers[0]?.department_name || 'Operations');
  const [condition, setCondition] = useState<AssetStatus>('WORKING');
  const [remarks, setRemarks] = useState('');

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const drawingRef = useRef(false);
  const [hasSigned, setHasSigned] = useState(false);

  const whMap = useMemo(() => new Map(data.warehouses.map((w) => [w.id, w])), [data.warehouses]);

  const filteredHandovers = useMemo(
    () =>
      data.handovers.filter(
        (h) => selectedWarehouseId === 'ALL' || h.warehouse_id === selectedWarehouseId
      ),
    [data.handovers, selectedWarehouseId]
  );

  const startDraw = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const rect = canvas.getBoundingClientRect();
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 2;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(e.clientX - rect.left, e.clientY - rect.top);
    drawingRef.current = true;
    setHasSigned(true);
  };

  const moveDraw = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!drawingRef.current || !canvasRef.current) return;
    const ctx = canvasRef.current.getContext('2d');
    if (!ctx) return;
    const rect = canvasRef.current.getBoundingClientRect();
    ctx.lineTo(e.clientX - rect.left, e.clientY - rect.top);
    ctx.stroke();
  };

  const endDraw = () => {
    drawingRef.current = false;
  };

  const clearCanvas = () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    ctx?.clearRect(0, 0, canvas.width, canvas.height);
    setHasSigned(false);
  };

  const selectableAssets = useMemo(() => {
    const q = assetPickerQuery.trim().toLowerCase();
    return data.assets
      .filter((a) => a.status !== 'DISPOSED' && a.status !== 'IN_TRANSIT' && a.status !== 'UNDER_MAINTENANCE')
      .filter((a) => selectedWarehouseId === 'ALL' || a.warehouse_id === selectedWarehouseId)
      .filter(
        (a) =>
          !q ||
          a.asset_code.toLowerCase().includes(q) ||
          (a.old_code && a.old_code.toLowerCase().includes(q)) ||
          a.description.toLowerCase().includes(q) ||
          (a.custodian_name && a.custodian_name.toLowerCase().includes(q))
      )
      .slice(0, 50);
  }, [data.assets, assetPickerQuery, selectedWarehouseId]);

  const toggleAssetId = (id: string) => {
    setSelectedAssetIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  };

  const handleUserSelect = (uidVal: string) => {
    setSelectedUserId(uidVal);
    if (uidVal === 'CUSTOM') {
      setToUserName('');
      return;
    }
    const found = data.endUsers.find((u) => u.id === uidVal);
    if (found) {
      setToUserName(found.full_name);
      if (found.department_name) setDeptName(found.department_name);
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (selectedAssetIds.length === 0) return;
    if (!hasSigned) {
      showToast({ type: 'error', title: 'Signature Required', message: 'Custodian digital signature is required before saving.' });
      return;
    }
    const sigUrl = canvasRef.current ? canvasRef.current.toDataURL('image/png') : null;
    const resolvedUserId = actionType === 'takeover' || selectedUserId === 'CUSTOM' ? null : selectedUserId;
    const createdList = recordBatchHandover({
      assetIds: selectedAssetIds,
      actionType,
      toUserId: resolvedUserId,
      toUserName: actionType === 'takeover' ? null : toUserName || 'Site Foreman',
      departmentName: deptName,
      conditionAtHandover: condition,
      signatureDataUrl: sigUrl,
      remarks,
      actor: currentUser.fullName,
    });
    if (createdList.length === 0) {
      showToast({ type: 'error', title: 'Handover Blocked', message: 'Selected assets are ineligible (disposed, in transit, or under maintenance).' });
      return;
    }
    setHasSigned(false);
    setModalOpen(false);
    if (createdList.length > 0) {
      showToast({
        type: 'success',
        title: `Recorded ${createdList[0].handover_no}`,
        message: `${createdList.length} asset(s) — ${createdList[0].action_type}`,
      });
      setReceiptHo(createdList[0]);
    }
  };

  const columns: Column<AssetHandover>[] = [
    {
      key: 'no',
      header: 'Handover No.',
      render: (h) => <span className="font-mono font-bold text-orange-500">{h.handover_no}</span>,
    },
    {
      key: 'asset',
      header: 'Asset',
      render: (h) => (
        <div>
          <span className="font-mono font-semibold me-1.5">{h.asset_code}</span>
          <span className="text-slate-600 dark:text-slate-300">{h.asset_description}</span>
        </div>
      ),
    },
    {
      key: 'type',
      header: 'Action',
      render: (h) => (
        <span className="px-2 py-0.5 rounded text-[10px] font-bold uppercase bg-sky-500/10 text-sky-500">
          {h.action_type}
        </span>
      ),
    },
    {
      key: 'custody',
      header: 'From → To',
      render: (h) => (
        <span>
          {h.from_user_name || 'Store'} → <strong>{h.to_user_name || 'Store'}</strong>
        </span>
      ),
    },
    {
      key: 'site',
      header: t('siteLocation'),
      render: (h) => <span className="font-mono">{whMap.get(h.warehouse_id)?.code}</span>,
    },
    {
      key: 'date',
      header: 'Date',
      render: (h) => <span className="font-mono">{h.handover_date}</span>,
    },
    {
      key: 'cond',
      header: 'Condition',
      render: (h) => <StatusBadge value={h.condition_at_handover} />,
    },
    {
      key: 'receipt',
      header: 'Receipt',
      render: (h) => (
        <button
          type="button"
          onClick={() => setReceiptHo(h)}
          className="px-2.5 py-1 rounded border border-wms-border-subtle hover:border-orange-500/50 text-xs font-semibold flex items-center gap-1"
        >
          <Printer size={12} /> {t('printReceipt')}
        </button>
      ),
    },
  ];

  return (
    <div className="space-y-4">
      <PageHeader
        icon={FileSignature}
        title={t('handoversTitle')}
        subtitle={t('handoversSubtitle')}
        actions={
          canManageTransfers && (
            <button
              type="button"
              onClick={() => setModalOpen(true)}
              className="glass-button"
            >
              <Plus size={15} />
              <span>{t('newHandover')}</span>
            </button>
          )
        }
      />

      <GovernanceBanner
        title="Custodian Accountability & Digital Sign-Off"
        description="Every handover, takeover, or reassignment requires condition verification and digital signature capture, updating the employee clearance ledger automatically."
      />

      <DataTable data={filteredHandovers} columns={columns} keyExtractor={(h) => h.id} />

      {/* Digital Sign-Off Modal */}
      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={t('digitalSignOff')}
        subtitle="Capture custodian signature to transfer or clear asset custody"
        maxWidthClass="max-w-xl"
      >
        <form onSubmit={handleSubmit} className="space-y-3 text-xs">
          <div>
            <div className="flex items-center justify-between mb-1">
              <label className="font-semibold">
                Select Assets ({selectedAssetIds.length} selected) *
              </label>
              <button
                type="button"
                onClick={() => setSelectedAssetIds([])}
                className="text-[11px] text-slate-500 hover:text-orange-500"
              >
                Clear selection
              </button>
            </div>
            <div className="mb-1.5">
              <AssetCombobox
                value={selectedAssetIds[0] || ''}
                onChange={(id) => {
                  if (id && !selectedAssetIds.includes(id)) {
                    setSelectedAssetIds((prev) => [id, ...prev]);
                  }
                }}
              />
            </div>
            <input
              value={assetPickerQuery}
              onChange={(e) => setAssetPickerQuery(e.target.value)}
              placeholder="Filter list to multi-select tools/furniture (code, old code, description)..."
              className="glass-input w-full mb-1.5"
            />
            <div className="max-h-32 overflow-y-auto rounded-lg border border-wms-border-subtle divide-y divide-wms-border-subtle">
              {selectableAssets.map((a) => (
                <label
                  key={a.id}
                  className="flex items-center gap-2 px-2.5 py-1.5 hover:bg-slate-500/5 cursor-pointer"
                >
                  <input
                    type="checkbox"
                    checked={selectedAssetIds.includes(a.id)}
                    onChange={() => toggleAssetId(a.id)}
                    className="rounded border-slate-300 text-orange-500"
                  />
                  <span className="font-mono font-bold text-orange-500 w-24 shrink-0">{a.asset_code}</span>
                  <span className="truncate flex-1">{a.description}</span>
                  <span className="text-[10px] text-slate-500 shrink-0">{whMap.get(a.warehouse_id)?.code}</span>
                </label>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="fleet-form-label">Action Type</label>
              <select
                value={actionType}
                onChange={(e) => setActionType(e.target.value as 'handover' | 'takeover' | 'reassignment')}
                className="glass-select"
              >
                <option value="handover">Handover (Issue to Staff)</option>
                <option value="takeover">Takeover (Return to Store)</option>
                <option value="reassignment">Reassignment</option>
              </select>
            </div>
            <div>
              <label className="fleet-form-label">Condition at Handover</label>
              <select
                value={condition}
                onChange={(e) => setCondition(e.target.value as AssetStatus)}
                className="glass-select"
              >
                <option value="WORKING">WORKING</option>
                <option value="GOOD_CONDITION">GOOD CONDITION</option>
                <option value="BAD_CONDITION">BAD CONDITION</option>
              </select>
            </div>
          </div>

          {actionType !== 'takeover' && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="fleet-form-label">Receiving Custodian *</label>
                <select
                  value={selectedUserId}
                  onChange={(e) => handleUserSelect(e.target.value)}
                  className="glass-select mb-1.5"
                >
                  {data.endUsers.map((u) => (
                    <option key={u.id} value={u.id}>
                      {u.full_name} ({u.employee_no})
                    </option>
                  ))}
                  <option value="CUSTOM">+ Other / External Name...</option>
                </select>
                {selectedUserId === 'CUSTOM' && (
                  <input
                    required
                    value={toUserName}
                    onChange={(e) => setToUserName(e.target.value)}
                    placeholder="Employee / Foreman Name"
                    className="glass-input w-full"
                  />
                )}
              </div>
              <div>
                <label className="block font-semibold mb-1">Department</label>
                <input value={deptName} onChange={(e) => setDeptName(e.target.value)} className="glass-input w-full" />
              </div>
            </div>
          )}

          <div>
            <div className="flex items-center justify-between mb-1">
              <label className="font-semibold">Custodian Digital Signature</label>
              <button
                type="button"
                onClick={clearCanvas}
                className="text-orange-500 flex items-center gap-1 font-semibold"
              >
                <Eraser size={12} /> {t('clearSignature')}
              </button>
            </div>
            <canvas
              ref={canvasRef}
              width={480}
              height={130}
              onPointerDown={startDraw}
              onPointerMove={moveDraw}
              onPointerUp={endDraw}
              onPointerLeave={endDraw}
              className="w-full h-32 bg-white border border-slate-300 rounded-lg touch-none cursor-crosshair"
            />
          </div>

          <div>
            <label className="fleet-form-label">Remarks</label>
            <input value={remarks} onChange={(e) => setRemarks(e.target.value)} className="glass-input w-full" />
          </div>

          <div className="flex justify-end gap-2.5 pt-3.5 border-t border-[var(--border-light)]">
            <button type="button" onClick={() => setModalOpen(false)} className="glass-button-secondary">
              {t('cancel')}
            </button>
            <button type="submit" className="glass-button">
              Save & Generate Receipt
            </button>
          </div>
        </form>
      </Modal>

      {/* Printable A4 Handover Receipt Modal */}
      <Modal
        open={Boolean(receiptHo)}
        onClose={() => setReceiptHo(null)}
        title={`Asset Handover Receipt — ${receiptHo?.handover_no || ''}`}
        maxWidthClass="max-w-3xl"
      >
        {receiptHo && (
          <div className="space-y-4 text-xs">
            <A4DocumentSheet
              docTitleEn="Official Custody Handover / Takeover Receipt"
              docTitleAr="محضر تسليم واستلام عهدة أصل"
              docNumber={receiptHo.handover_no}
              docDate={receiptHo.handover_date}
              statusLabel={receiptHo.action_type.toUpperCase()}
              meta={[
                { label: 'Action Type / النوع', value: receiptHo.action_type.toUpperCase() },
                { label: 'Site / الموقع', value: whMap.get(receiptHo.warehouse_id)?.code || 'HQ' },
                { label: 'From Custodian / من', value: receiptHo.from_user_name || 'Site Store' },
                { label: 'To Custodian / إلى', value: receiptHo.to_user_name || 'Site Store' },
              ]}
              columns={[
                { header: 'Asset Code', headerAr: 'رمز الأصل' },
                { header: 'Description', headerAr: 'الوصف' },
                { header: 'Department', headerAr: 'القسم', align: 'center' },
                { header: 'Condition', headerAr: 'الحالة', align: 'center' },
              ]}
              rows={data.handovers
                .filter((h) => h.handover_no === receiptHo.handover_no)
                .map((h) => [
                  <span key={h.id} className="font-mono font-bold text-orange-600">{h.asset_code}</span>,
                  h.asset_description,
                  h.department_name || 'Operations',
                  h.condition_at_handover,
                ])}
              signatureBlocks={[
                { role: 'Prepared By', roleAr: 'أعده', name: receiptHo.created_by },
                { role: 'Approved By', roleAr: 'اعتمده', name: 'Warehouse / Site Manager', showStamp: true },
                { role: 'Custodian / Receiver', roleAr: 'المستلم', name: receiptHo.to_user_name || 'Storekeeper', signatureImageUrl: receiptHo.signature_data_url },
              ]}
              remarks={receiptHo.remarks}
              termsText="By signing, the custodian acknowledges receipt in the stated condition and accepts responsibility for safekeeping, proper use, and return upon request."
            />

            <div className="flex justify-end gap-2 no-print">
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

export default HandoversPage;
