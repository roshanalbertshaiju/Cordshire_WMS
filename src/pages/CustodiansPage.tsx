import React, { useMemo, useRef, useState } from 'react';
import { Users, Search, CheckCircle2, Eraser, Printer, FileSignature } from 'lucide-react';
import { useAssetHub } from '../store/assetHubStore';
import { useWarehouseScope } from '../context/WarehouseContext';
import { useLanguage } from '../context/LanguageContext';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { PageHeader } from '../components/common/PageHeader';
import { Modal } from '../components/common/Modal';
import { StatusBadge } from '../components/common/StatusBadge';
import { A4DocumentSheet } from '../components/documents/A4DocumentSheet';
import { formatSar } from '../lib/depreciation';
import { Asset } from '../types/assetHub';

export const CustodiansPage: React.FC = () => {
  const { data, bulkClearCustodian } = useAssetHub();
  const { selectedWarehouseId } = useWarehouseScope();
  const { t } = useLanguage();
  const { currentUser, canManageTransfers } = useAuth();
  const { showToast } = useToast();

  const [search, setSearch] = useState('');
  const [selectedCustodian, setSelectedCustodian] = useState<string | null>(null);
  const [checkedAssetIds, setCheckedAssetIds] = useState<string[]>([]);
  const [clearanceRemarks, setClearanceRemarks] = useState('');

  // Consolidated A4 Certificate modal
  const [certResult, setCertResult] = useState<{
    handoverNo: string;
    custodianName: string;
    assets: Asset[];
    remainingCount: number;
    sigUrl: string | null;
  } | null>(null);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const drawingRef = useRef(false);
  const [hasSigned, setHasSigned] = useState(false);

  const whMap = useMemo(() => new Map(data.warehouses.map((w) => [w.id, w.code])), [data.warehouses]);

  const custodianSummaries = useMemo(() => {
    const map = new Map<
      string,
      { name: string; dept: string; siteCode: string; assets: Asset[]; totalValue: number }
    >();

    for (const a of data.assets) {
      if (selectedWarehouseId !== 'ALL' && a.warehouse_id !== selectedWarehouseId) continue;
      if (!a.custodian_name) continue;
      const key = a.custodian_name.trim();
      const entry = map.get(key) || {
        name: key,
        dept: a.department_name || 'Operations',
        siteCode: whMap.get(a.warehouse_id) || 'HQ',
        assets: [],
        totalValue: 0,
      };
      entry.assets.push(a);
      entry.totalValue += Number(a.cost || 0);
      map.set(key, entry);
    }

    const q = search.trim().toLowerCase();
    return Array.from(map.values())
      .filter((c) => !q || c.name.toLowerCase().includes(q) || c.dept.toLowerCase().includes(q))
      .sort((a, b) => b.assets.length - a.assets.length);
  }, [data.assets, selectedWarehouseId, search, whMap]);

  const activeGroup = custodianSummaries.find((c) => c.name === selectedCustodian) || null;

  const openCustodianModal = (name: string, assets: Asset[]) => {
    setSelectedCustodian(name);
    setCheckedAssetIds(assets.map((a) => a.id));
    setClearanceRemarks('');
    setHasSigned(false);
  };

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
    canvas.getContext('2d')?.clearRect(0, 0, canvas.width, canvas.height);
    setHasSigned(false);
  };

  const handleBulkClear = () => {
    if (!activeGroup || checkedAssetIds.length === 0) return;
    if (!hasSigned) {
      showToast({ type: 'error', title: 'Signature Required', message: 'Employee or storekeeper clearance signature is required.' });
      return;
    }
    const sigUrl = canvasRef.current ? canvasRef.current.toDataURL('image/png') : null;
    const res = bulkClearCustodian({
      custodianName: activeGroup.name,
      assetIds: checkedAssetIds,
      signatureDataUrl: sigUrl,
      remarks: clearanceRemarks,
      actor: currentUser.fullName,
    });
    if (res.clearedAssets.length === 0) {
      showToast({ type: 'error', title: 'Clearance Blocked', message: 'Selected assets cannot be cleared while in transit or under maintenance.' });
      return;
    }
    const remainingCount = Math.max(0, activeGroup.assets.length - res.clearedAssets.length);
    showToast({
      type: remainingCount === 0 ? 'success' : 'warning',
      title: `Custodian ${remainingCount === 0 ? 'Cleared' : 'Partially Cleared'} (${res.handoverNo})`,
      message: `${res.clearedAssets.length} asset(s) returned (${remainingCount} remaining)`,
    });
    setCertResult({
      handoverNo: res.handoverNo,
      custodianName: activeGroup.name,
      assets: res.clearedAssets,
      remainingCount,
      sigUrl,
    });
    setHasSigned(false);
    setSelectedCustodian(null);
  };

  return (
    <div className="space-y-4">
      <PageHeader
        icon={Users}
        title={t('custodiansTitle')}
        subtitle={t('custodiansSubtitle')}
        badge={`${custodianSummaries.length} CUSTODIANS`}
      />

      <div className="relative max-w-md">
        <Search size={15} className="absolute start-3 top-1/2 -translate-y-1/2 text-[var(--text-muted)]" />
        <input
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search employee, foreman, or department..."
          className="fleet-search-input ps-9"
        />
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
        {custodianSummaries.map((c) => (
          <div
            key={c.name}
            onClick={() => openCustodianModal(c.name, c.assets)}
            className="glass-panel p-4 cursor-pointer hover:border-orange-500/50 transition-all flex flex-col justify-between gap-3"
          >
            <div>
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-sm font-bold text-slate-900 dark:text-white truncate">{c.name}</h3>
                <span className="px-2 py-0.5 rounded font-mono text-[10.5px] font-bold bg-orange-500/10 text-orange-500">
                  {c.siteCode}
                </span>
              </div>
              <p className="text-xs text-slate-500 mt-0.5">{c.dept}</p>
            </div>
            <div className="flex items-center justify-between pt-3 border-t border-wms-border-subtle text-xs">
              <span>
                <strong className="text-base font-display text-slate-900 dark:text-white">{c.assets.length}</strong>{' '}
                assigned assets
              </span>
              <span className="font-mono font-semibold text-emerald-500">{formatSar(c.totalValue)}</span>
            </div>
          </div>
        ))}
      </div>

      {/* Bulk Employee Clearance Modal */}
      <Modal
        open={Boolean(activeGroup)}
        onClose={() => setSelectedCustodian(null)}
        title={activeGroup ? `Custody Clearance — ${activeGroup.name}` : ''}
        subtitle={
          activeGroup
            ? `${activeGroup.dept} • ${activeGroup.assets.length} assets • ${formatSar(activeGroup.totalValue)}`
            : ''
        }
        maxWidthClass="max-w-4xl"
      >
        {activeGroup && (
          <div className="space-y-4 text-xs">
            {activeGroup.assets.length === 0 ? (
              <div className="p-6 text-center text-emerald-500 font-semibold flex items-center justify-center gap-2">
                <CheckCircle2 size={18} /> All assets cleared (0 Pending)!
              </div>
            ) : (
              <>
                <div className="flex items-center justify-between">
                  <span className="font-bold">
                    Select Assets to Clear ({checkedAssetIds.length} / {activeGroup.assets.length})
                  </span>
                  <button
                    type="button"
                    onClick={() =>
                      setCheckedAssetIds(
                        checkedAssetIds.length === activeGroup.assets.length
                          ? []
                          : activeGroup.assets.map((a) => a.id)
                      )
                    }
                    className="text-orange-500 font-semibold"
                  >
                    {checkedAssetIds.length === activeGroup.assets.length ? 'Deselect All' : 'Select All'}
                  </button>
                </div>

                <div className="max-h-56 overflow-y-auto divide-y divide-wms-border-subtle border border-wms-border-subtle rounded-lg">
                  {activeGroup.assets.map((a) => {
                    const checked = checkedAssetIds.includes(a.id);
                    return (
                      <label
                        key={a.id}
                        className={`p-2.5 flex items-center justify-between gap-3 cursor-pointer hover:bg-orange-500/5 ${
                          checked ? 'bg-orange-500/8' : ''
                        }`}
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={() =>
                              setCheckedAssetIds((prev) =>
                                prev.includes(a.id) ? prev.filter((x) => x !== a.id) : [...prev, a.id]
                              )
                            }
                            className="accent-orange-500"
                          />
                          <div className="min-w-0">
                            <div className="font-semibold truncate">
                              <span className="font-mono text-orange-500 me-2">{a.asset_code}</span>
                              {a.description}
                            </div>
                            <div className="text-[10.5px] text-slate-500">
                              {a.category} • {whMap.get(a.warehouse_id)} • {formatSar(a.cost)}
                            </div>
                          </div>
                        </div>
                        <StatusBadge value={a.status} />
                      </label>
                    );
                  })}
                </div>

                {canManageTransfers && (
                  <div className="space-y-3 pt-2 border-t border-wms-border-subtle">
                    <div>
                      <div className="flex items-center justify-between mb-1">
                        <label className="font-semibold">Employee / Storekeeper Clearance Signature</label>
                        <button type="button" onClick={clearCanvas} className="text-orange-500 flex items-center gap-1 font-semibold">
                          <Eraser size={12} /> Clear
                        </button>
                      </div>
                      <canvas
                        ref={canvasRef}
                        width={520}
                        height={110}
                        onPointerDown={startDraw}
                        onPointerMove={moveDraw}
                        onPointerUp={endDraw}
                        onPointerLeave={endDraw}
                        className="w-full h-28 bg-white border border-slate-300 rounded-lg touch-none cursor-crosshair"
                      />
                    </div>
                    <div className="flex items-center justify-between gap-3">
                      <input
                        value={clearanceRemarks}
                        onChange={(e) => setClearanceRemarks(e.target.value)}
                        placeholder="Clearance remarks (e.g. End of contract / Site reassignment)..."
                        className="glass-input flex-1"
                      />
                      <button
                        type="button"
                        disabled={checkedAssetIds.length === 0}
                        onClick={handleBulkClear}
                        className="glass-button shrink-0"
                      >
                        <FileSignature size={14} /> Clear Selected ({checkedAssetIds.length}) & Print Certificate
                      </button>
                    </div>
                  </div>
                )}
              </>
            )}
          </div>
        )}
      </Modal>

      {/* Consolidated A4 Clearance Certificate Modal */}
      <Modal
        open={Boolean(certResult)}
        onClose={() => setCertResult(null)}
        title={`Consolidated Employee Clearance — ${certResult?.handoverNo || ''}`}
        maxWidthClass="max-w-3xl"
      >
        {certResult && (
          <div className="space-y-4 text-xs">
            <A4DocumentSheet
              docTitleEn="Consolidated Employee Asset Clearance Certificate"
              docTitleAr="شهادة إخلاء طرف عهدة موظف"
              docNumber={certResult.handoverNo}
              docDate={new Date().toISOString().slice(0, 10)}
              statusLabel={certResult.remainingCount === 0 ? 'FINAL CLEARANCE' : 'PARTIAL'}
              meta={[
                { label: 'Cleared Employee / الموظف', value: certResult.custodianName },
                { label: 'Assets Returned / المستلمة', value: `${certResult.assets.length} Items` },
                {
                  label: 'Clearance Status / الحالة',
                  value: certResult.remainingCount === 0 ? 'CLEARED (0 PENDING)' : `PARTIAL (${certResult.remainingCount} PENDING)`,
                },
                { label: 'Total Returned Value', value: formatSar(certResult.assets.reduce((s, a) => s + (a.cost ?? 0), 0)) },
              ]}
              columns={[
                { header: 'Asset Code', headerAr: 'رمز الأصل' },
                { header: 'Description', headerAr: 'الوصف' },
                { header: 'Site', headerAr: 'الموقع', align: 'center' },
                { header: 'Value (SAR)', headerAr: 'القيمة', align: 'end' },
              ]}
              rows={certResult.assets.map((a) => [
                <span key="c" className="font-mono font-bold text-orange-600">{a.asset_code}</span>,
                a.description,
                whMap.get(a.warehouse_id) || 'HQ',
                <span key="v" className="font-mono">{formatSar(a.cost)}</span>,
              ])}
              signatureBlocks={[
                { role: 'Verified By (Store)', roleAr: 'المستودع', name: currentUser.fullName },
                { role: 'IT / Asset Control', roleAr: 'الأصول', name: 'Asset Controller' },
                { role: 'HR / Operations', roleAr: 'الموارد البشرية', name: 'HR Manager', showStamp: true },
                { role: 'Cleared Employee', roleAr: 'الموظف', name: certResult.custodianName, signatureImageUrl: certResult.sigUrl },
              ]}
              printedBy={currentUser.fullName}
              remarks="All listed company assets have been inspected and returned to store custody."
              termsText="Final payroll settlement may proceed only when Clearance Status shows FINAL CLEARANCE (0 Pending)."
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

export default CustodiansPage;
