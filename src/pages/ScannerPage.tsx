import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { QrCode, Search, Printer, ArrowLeftRight, FileSignature, Wrench, Camera, CameraOff } from 'lucide-react';
import { useAssetHub } from '../store/assetHubStore';
import { useLanguage } from '../context/LanguageContext';
import { useToast } from '../context/ToastContext';
import { PageHeader } from '../components/common/PageHeader';
import { StatusBadge } from '../components/common/StatusBadge';
import { QrCodeSvg } from '../components/documents/QrCodeSvg';
import { formatSar } from '../lib/depreciation';

export const ScannerPage: React.FC = () => {
  const { data } = useAssetHub();
  const { t } = useLanguage();
  const { showToast } = useToast();
  const navigate = useNavigate();

  const [scanInput, setScanInput] = useState(data.assets[0]?.asset_code || '');
  const [selectedIds, setSelectedIds] = useState<string[]>(() => data.assets.slice(0, 6).map((a) => a.id));
  const [stickerSiteFilter, setStickerSiteFilter] = useState<string>('ALL');
  const [stickerCatFilter, setStickerCatFilter] = useState<string>('ALL');

  // Live Camera Scanner state
  const [cameraActive, setCameraActive] = useState(false);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);

  const whMap = useMemo(() => new Map(data.warehouses.map((w) => [w.id, w])), [data.warehouses]);

  const stopCamera = () => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((tr) => tr.stop());
      streamRef.current = null;
    }
    setCameraActive(false);
  };

  useEffect(() => () => stopCamera(), []);

  const startCamera = async () => {
    setCameraError(null);
    if (!navigator.mediaDevices?.getUserMedia) {
      setCameraError('Camera API is not available in this browser context. Use manual or USB/Bluetooth barcode input.');
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' } });
      streamRef.current = stream;
      setCameraActive(true);
      setTimeout(() => {
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          videoRef.current.play().catch(() => {});
        }
      }, 50);

      // Optional native BarcodeDetector loop (supported in Chrome/Edge/Android)
      const DetectorCtor = (window as unknown as { BarcodeDetector?: new (opts?: { formats: string[] }) => { detect: (el: HTMLVideoElement) => Promise<{ rawValue: string }[]> } }).BarcodeDetector;
      if (DetectorCtor) {
        const detector = new DetectorCtor({ formats: ['qr_code', 'code_128', 'ean_13'] });
        const tick = async () => {
          if (!streamRef.current || !videoRef.current) return;
          try {
            const codes = await detector.detect(videoRef.current);
            if (codes.length > 0 && codes[0].rawValue) {
              setScanInput(codes[0].rawValue);
              showToast({ type: 'success', title: 'QR Scanned', message: codes[0].rawValue });
              stopCamera();
              return;
            }
          } catch {
            // ignore frame decode errors
          }
          if (streamRef.current) requestAnimationFrame(tick);
        };
        requestAnimationFrame(tick);
      } else {
        setCameraError('Camera preview active. Native BarcodeDetector not supported on this browser — type/paste code below.');
      }
    } catch {
      setCameraError('Camera permission denied or no camera device detected.');
    }
  };

  const matchedAsset = useMemo(() => {
    const q = scanInput.trim().toLowerCase();
    if (!q) return null;
    return (
      data.assets.find(
        (a) =>
          a.asset_code.toLowerCase() === q ||
          (a.old_code && a.old_code.toLowerCase() === q) ||
          (a.serial_no && a.serial_no.toLowerCase() === q)
      ) ||
      data.assets.find((a) => a.asset_code.toLowerCase().includes(q)) ||
      null
    );
  }, [data.assets, scanInput]);

  const demoChips = useMemo(() => data.assets.slice(0, 6), [data.assets]);
  const filteredStickerPool = useMemo(
    () =>
      data.assets.filter(
        (a) =>
          (stickerSiteFilter === 'ALL' || a.warehouse_id === stickerSiteFilter) &&
          (stickerCatFilter === 'ALL' || a.category === stickerCatFilter)
      ),
    [data.assets, stickerSiteFilter, stickerCatFilter]
  );
  const stickerAssets = useMemo(
    () => data.assets.filter((a) => selectedIds.includes(a.id)),
    [data.assets, selectedIds]
  );

  const toggleSticker = (id: string) => {
    setSelectedIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  };

  return (
    <div className="space-y-5">
      <PageHeader
        icon={QrCode}
        title={t('scannerTitle')}
        subtitle={t('scannerSubtitle')}
        actions={
          <div className="flex items-center gap-2.5 no-print">
            <button
              type="button"
              onClick={cameraActive ? stopCamera : startCamera}
              className={
                cameraActive
                  ? 'px-4 py-2 rounded-[8px] border border-rose-500/40 bg-rose-500/10 text-rose-500 text-xs font-semibold flex items-center gap-1.5'
                  : 'glass-button-secondary'
              }
            >
              {cameraActive ? <CameraOff size={14} /> : <Camera size={14} />}
              <span>{cameraActive ? 'Stop Camera' : t('cameraScan')}</span>
            </button>
            <button
              type="button"
              onClick={() => window.print()}
              className="glass-button"
            >
              <Printer size={15} /> Print Sticker Sheet ({stickerAssets.length})
            </button>
          </div>
        }
      />

      {/* Live Camera Preview (when active or error) */}
      {(cameraActive || cameraError) && (
        <div className="glass-panel p-4 flex flex-col sm:flex-row items-center gap-4 no-print">
          {cameraActive && (
            <video
              ref={videoRef}
              playsInline
              muted
              className="w-64 h-44 object-cover rounded-lg border border-orange-500/40 bg-black"
            />
          )}
          <div className="text-xs space-y-1">
            <div className="font-bold text-slate-900 dark:text-white">Live Camera QR / Barcode Scanner</div>
            <p className="text-slate-500">
              {cameraError || 'Point your device camera at any RUWA Asset Hub QR sticker to auto-lookup.'}
            </p>
          </div>
        </div>
      )}

      {/* Scanner Lookup */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 no-print">
        <div className="lg:col-span-5 glass-panel p-5 space-y-3">
          <h2 className="text-sm font-bold">Instant QR / Barcode Lookup</h2>
          <div className="relative">
            <Search size={14} className="absolute start-3 top-1/2 -translate-y-1/2 text-slate-400" />
            <input
              value={scanInput}
              onChange={(e) => setScanInput(e.target.value)}
              placeholder="Scan or type Asset ID (e.g. FF-00001, VH-00001, HE-00001)..."
              className="glass-input w-full ps-8 font-mono"
            />
          </div>
          <div className="flex flex-wrap gap-1.5">
            {demoChips.map((a) => (
              <button
                key={a.id}
                type="button"
                onClick={() => setScanInput(a.asset_code)}
                className="px-2 py-1 rounded text-[10.5px] font-mono bg-slate-100 dark:bg-white/5 hover:bg-orange-500/15 hover:text-orange-500"
              >
                {a.asset_code}
              </button>
            ))}
          </div>
        </div>

        <div className="lg:col-span-7 glass-panel p-5">
          {matchedAsset ? (
            <div className="flex flex-col sm:flex-row items-start justify-between gap-4">
              <div className="flex items-start gap-4">
                <QrCodeSvg value={matchedAsset.asset_code} size={92} />
                <div className="space-y-1 text-xs">
                  <div className="flex items-center gap-2">
                    <span className="font-mono font-extrabold text-base text-orange-500">
                      {matchedAsset.asset_code}
                    </span>
                    <StatusBadge value={matchedAsset.status} />
                  </div>
                  <div className="font-bold text-sm text-slate-900 dark:text-white">{matchedAsset.description}</div>
                  <div className="text-slate-500">
                    Site: <strong>{whMap.get(matchedAsset.warehouse_id)?.code}</strong> • Custodian:{' '}
                    <strong>{matchedAsset.custodian_name || 'Unassigned'}</strong>
                  </div>
                  <div className="font-mono text-emerald-500 font-semibold">{formatSar(matchedAsset.cost)}</div>
                </div>
              </div>
              <div className="flex sm:flex-col gap-2 w-full sm:w-auto">
                <button
                  type="button"
                  onClick={() => navigate(`/transfers?assetId=${matchedAsset.id}`)}
                  className="px-3 py-1.5 rounded-lg border border-wms-border-subtle text-xs font-semibold flex items-center gap-1.5 text-sky-500"
                >
                  <ArrowLeftRight size={13} /> Transfer
                </button>
                <button
                  type="button"
                  onClick={() => navigate(`/handovers?assetId=${matchedAsset.id}`)}
                  className="px-3 py-1.5 rounded-lg border border-wms-border-subtle text-xs font-semibold flex items-center gap-1.5 text-emerald-500"
                >
                  <FileSignature size={13} /> Handover
                </button>
                <button
                  type="button"
                  onClick={() => navigate(`/maintenance?assetId=${matchedAsset.id}`)}
                  className="px-3 py-1.5 rounded-lg border border-wms-border-subtle text-xs font-semibold flex items-center gap-1.5 text-amber-500"
                >
                  <Wrench size={13} /> Report Fault
                </button>
              </div>
            </div>
          ) : (
            <div className="text-xs text-slate-500 py-8 text-center">No asset matched "{scanInput}".</div>
          )}
        </div>
      </div>

      {/* Batch QR Sticker Sheet */}
      <div className="glass-panel p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2 no-print">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="text-sm font-bold">Batch QR Asset Sticker Sheet ({stickerAssets.length})</h2>
            <select
              value={stickerSiteFilter}
              onChange={(e) => setStickerSiteFilter(e.target.value)}
              className="fleet-select-filter"
            >
              <option value="ALL">All Sites</option>
              {data.warehouses.map((w) => (
                <option key={w.id} value={w.id}>
                  {w.code}
                </option>
              ))}
            </select>
            <select
              value={stickerCatFilter}
              onChange={(e) => setStickerCatFilter(e.target.value)}
              className="fleet-select-filter"
            >
              <option value="ALL">All Categories</option>
              {Array.from(new Set(data.assets.map((a) => a.category))).map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
            <button
              type="button"
              onClick={() => setSelectedIds(filteredStickerPool.slice(0, 30).map((a) => a.id))}
              className="px-2.5 py-1 rounded text-[11px] font-semibold bg-orange-500/15 text-orange-500 hover:bg-orange-500/25"
            >
              Select Top {Math.min(30, filteredStickerPool.length)}
            </button>
            <button
              type="button"
              onClick={() => setSelectedIds([])}
              className="px-2.5 py-1 rounded text-[11px] font-semibold border border-wms-border-subtle text-slate-500"
            >
              Clear
            </button>
          </div>
          <div className="flex flex-wrap gap-1.5">
            {filteredStickerPool.slice(0, 12).map((a) => (
              <button
                key={a.id}
                type="button"
                onClick={() => toggleSticker(a.id)}
                className={`px-2 py-1 rounded text-[10px] font-mono border ${
                  selectedIds.includes(a.id)
                    ? 'bg-orange-500 text-white border-orange-500'
                    : 'border-wms-border-subtle text-slate-500'
                }`}
              >
                {a.asset_code}
              </button>
            ))}
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
          {stickerAssets.map((a) => (
            <div
              key={a.id}
              className="p-3 rounded-lg border border-slate-300 dark:border-wms-border-subtle bg-white text-slate-900 flex items-center gap-3"
            >
              <QrCodeSvg value={a.asset_code} size={68} />
              <div className="min-w-0 text-[11px]">
                <div className="font-extrabold text-[10px] text-orange-600 tracking-wider">RUWA ASSET HUB</div>
                <div className="flex items-center gap-1.5">
                  <span className="font-mono font-extrabold text-sm">{a.asset_code}</span>
                  {a.old_code && (
                    <span className="font-mono text-[9.5px] px-1 rounded bg-slate-100 text-slate-600">
                      {a.old_code}
                    </span>
                  )}
                </div>
                <div className="font-semibold truncate">{a.description}</div>
                <div className="text-[10px] text-slate-500 font-mono">
                  {whMap.get(a.warehouse_id)?.code} • {a.category}
                </div>
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};

export default ScannerPage;
