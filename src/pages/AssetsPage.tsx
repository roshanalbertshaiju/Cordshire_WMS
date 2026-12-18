import React, { useEffect, useMemo, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import * as XLSX from 'xlsx';
import {
  Boxes,
  Search,
  Plus,
  Upload,
  X,
  Printer,
  ArrowLeftRight,
  FileSignature,
  Wrench,
  Edit3,
  CheckCircle2,
  Copy,
  Check,
  Trash2,
  Download,
  RotateCcw,
  Paperclip,
  FileText,
} from 'lucide-react';
import { useAssetHub } from '../store/assetHubStore';
import { useWarehouseScope } from '../context/WarehouseContext';
import { useLanguage } from '../context/LanguageContext';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { PageHeader } from '../components/common/PageHeader';
import { DataTable, Column } from '../components/common/DataTable';
import { CollapsibleFilters } from '../components/common/CollapsibleFilters';
import { StatusBadge } from '../components/common/StatusBadge';
import { Modal } from '../components/common/Modal';
import { QrCodeSvg } from '../components/documents/QrCodeSvg';
import { A4DocumentSheet } from '../components/documents/A4DocumentSheet';
import { calculateDepreciation, formatSar } from '../lib/depreciation';
import { Asset, AssetAttachment, AssetCategory, AssetStatus, TrackingType, isFleetAsset } from '../types/assetHub';

const CATEGORIES: AssetCategory[] = [
  'Furniture & Fixtures',
  'IT Equipment',
  'Software & Licenses',
  'Facility Appliances',
  'Machinery & Heavy Equipment',
  'Vehicles',
  'Power Tools',
  'Scaffolding',
];

const STATUSES: AssetStatus[] = [
  'WORKING',
  'GOOD_CONDITION',
  'UNDER_MAINTENANCE',
  'IN_TRANSIT',
  'BAD_CONDITION',
  'DAMAGED',
  'DISPOSED',
];

const BULK_UPDATABLE_STATUSES: AssetStatus[] = [
  'WORKING',
  'GOOD_CONDITION',
  'BAD_CONDITION',
  'DAMAGED',
];

type QuickChip = 'all' | 'heavy_fleet' | 'bulk_scaff' | 'under_maint' | 'unassigned' | 'high_value';

interface AssetsPageProps {
  excludeFleet?: boolean;
}

export const AssetsPage: React.FC<AssetsPageProps> = ({ excludeFleet = false }) => {
  const { data, addAsset, updateAsset, bulkImportAssets, bulkUpdateAssetStatus, disposeAsset, addAssetAttachment, removeAssetAttachment } = useAssetHub();
  const { selectedWarehouseId } = useWarehouseScope();
  const { lang, t } = useLanguage();
  const { currentUser, canWriteAssets } = useAuth();
  const { showToast } = useToast();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();

  const [search, setSearch] = useState('');
  const [quickChip, setQuickChip] = useState<QuickChip>('all');
  const [trackingFilter, setTrackingFilter] = useState<'all' | TrackingType>('all');
  const [categoryFilter, setCategoryFilter] = useState<string>('all');
  const [statusFilter, setStatusFilter] = useState<string>('all');

  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [bulkStatusTarget, setBulkStatusTarget] = useState<AssetStatus>('WORKING');

  const [drawerAssetState, setDrawerAsset] = useState<Asset | null>(null);
  const drawerAsset = useMemo(
    () => (drawerAssetState ? data.assets.find((a) => a.id === drawerAssetState.id) || drawerAssetState : null),
    [drawerAssetState, data.assets]
  );
  const [attKind, setAttKind] = useState<AssetAttachment['kind']>('photo');
  const [copiedCode, setCopiedCode] = useState(false);
  const [formOpen, setFormOpen] = useState(false);
  const [editingAsset, setEditingAsset] = useState<Asset | null>(null);
  const [importOpen, setImportOpen] = useState(false);

  // Disposal modal + A4 certificate
  const [disposalOpen, setDisposalOpen] = useState(false);
  const [dispReason, setDispReason] = useState('End of useful life / Beyond economic repair');
  const [dispProceeds, setDispProceeds] = useState('0');
  const [dispCert, setDispCert] = useState<{
    asset: Asset;
    reason: string;
    proceeds: number;
    nbv: number;
  } | null>(null);

  // Add/Edit form state
  const [fCode, setFCode] = useState('');
  const [fOldCode, setFOldCode] = useState('');
  const [fSerial, setFSerial] = useState('');
  const [fTracking, setFTracking] = useState<TrackingType>('serialized');
  const [fCategory, setFCategory] = useState<AssetCategory>('IT Equipment');
  const [fDesc, setFDesc] = useState('');
  const [fBrand, setFBrand] = useState('');
  const [fModel, setFModel] = useState('');
  const [fWarehouse, setFWarehouse] = useState('wh-hq');
  const [fCustodian, setFCustodian] = useState('');
  const [fDept, setFDept] = useState('');
  const [fQty, setFQty] = useState('1');
  const [fUnit, setFUnit] = useState('EA');
  const [fStatus, setFStatus] = useState<AssetStatus>('WORKING');
  const [fCost, setFCost] = useState('');
  const [fSupplier, setFSupplier] = useState('');
  const [fPo, setFPo] = useState('');
  const [fInvoiceNo, setFInvoiceNo] = useState('');
  const [fJrdNo, setFJrdNo] = useState('');
  const [fBranch, setFBranch] = useState('');
  const [fDate, setFDate] = useState('');
  const [fLife, setFLife] = useState('5');
  const [fPlate, setFPlate] = useState('');

  // Excel import preview state
  const [importWorkbook, setImportWorkbook] = useState<XLSX.WorkBook | null>(null);
  const [importSheetNames, setImportSheetNames] = useState<string[]>([]);
  const [selectedImportSheet, setSelectedImportSheet] = useState<string>('ALL');
  const [importMode, setImportMode] = useState<'upsert' | 'append'>('upsert');
  const [importPreview, setImportPreview] = useState<Omit<Asset, 'id' | 'asset_number' | 'updated_at'>[]>([]);
  const [importFileName, setImportFileName] = useState('');
  const [importStats, setImportStats] = useState({ total: 0, sanitized: 0, mergedFilled: 0 });

  useEffect(() => {
    const inspectId = searchParams.get('inspect');
    if (inspectId) {
      const found = data.assets.find((a) => a.id === inspectId);
      if (found) setDrawerAsset(found);
      setSearchParams({}, { replace: true });
    }
  }, [searchParams, data.assets, setSearchParams]);

  const whMap = useMemo(() => new Map(data.warehouses.map((w) => [w.id, w])), [data.warehouses]);

  const filteredAssets = useMemo(() => {
    const q = search.trim().toLowerCase();
    return data.assets.filter((a) => {
      if (excludeFleet && isFleetAsset(a)) return false;
      if (selectedWarehouseId !== 'ALL' && a.warehouse_id !== selectedWarehouseId) return false;
      if (trackingFilter !== 'all' && a.tracking_type !== trackingFilter) return false;
      if (categoryFilter !== 'all' && a.category !== categoryFilter) return false;
      if (statusFilter !== 'all' && a.status !== statusFilter) return false;

      if (quickChip === 'heavy_fleet' && a.category !== 'Vehicles' && a.category !== 'Machinery & Heavy Equipment') return false;
      if (quickChip === 'bulk_scaff' && a.tracking_type !== 'bulk') return false;
      if (quickChip === 'under_maint' && a.status !== 'UNDER_MAINTENANCE') return false;
      if (quickChip === 'unassigned' && Boolean(a.custodian_name)) return false;
      if (quickChip === 'high_value' && Number(a.cost || 0) < 50000) return false;

      if (!q) return true;
      return (
        a.asset_code.toLowerCase().includes(q) ||
        (a.old_code && a.old_code.toLowerCase().includes(q)) ||
        (a.serial_no && a.serial_no.toLowerCase().includes(q)) ||
        (a.plate_no && a.plate_no.toLowerCase().includes(q)) ||
        a.description.toLowerCase().includes(q) ||
        (a.custodian_name && a.custodian_name.toLowerCase().includes(q)) ||
        (a.brand && a.brand.toLowerCase().includes(q)) ||
        (a.model && a.model.toLowerCase().includes(q)) ||
        (a.branch && a.branch.toLowerCase().includes(q)) ||
        (a.po_no && a.po_no.toLowerCase().includes(q)) ||
        (a.invoice_no && a.invoice_no.toLowerCase().includes(q)) ||
        (a.jrd_no && a.jrd_no.toLowerCase().includes(q)) ||
        (a.supplier && a.supplier.toLowerCase().includes(q))
      );
    });
  }, [data.assets, excludeFleet, selectedWarehouseId, trackingFilter, categoryFilter, statusFilter, quickChip, search]);

  const clearAllFilters = () => {
    setSearch('');
    setQuickChip('all');
    setTrackingFilter('all');
    setCategoryFilter('all');
    setStatusFilter('all');
  };

  const toggleSelect = (id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const toggleSelectAll = (ids: string[], checked: boolean) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      ids.forEach((id) => (checked ? next.add(id) : next.delete(id)));
      return next;
    });
  };

  const toAssetExcelRow = (a: Asset) => ({
    Number: a.asset_number,
    'Asset Code': a.asset_code,
    'Old Code': a.old_code || '',
    'Serial No.': a.serial_no || '',
    Location: whMap.get(a.warehouse_id)?.code || a.warehouse_id,
    Category: a.category,
    Description: a.description,
    Model: a.model || '',
    'End User': a.custodian_name || '',
    Department: a.department_name || '',
    Status: a.status,
    Brand: a.brand || '',
    Branch: a.branch || '',
    'PO No.': a.po_no || '',
    Supplier: a.supplier || '',
    'Invoice No.': a.invoice_no || '',
    'Purchase Date': a.purchase_date || '',
    'JRD No.': a.jrd_no || '',
    'Cost (SAR)': a.cost ?? 0,
    'Last Handover': a.last_handover_at ? a.last_handover_at.slice(0, 10) : '',
    'Last Takeover': a.last_takeover_at ? a.last_takeover_at.slice(0, 10) : '',
  });

  const exportSelectedExcel = () => {
    const chosen = data.assets.filter((a) => selectedIds.has(a.id));
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(
      wb,
      XLSX.utils.json_to_sheet(chosen.map(toAssetExcelRow)),
      'Selected Assets'
    );
    XLSX.writeFile(wb, `RUWA_Selected_${chosen.length}_Assets.xlsx`);
    showToast({ type: 'success', title: 'Exported Selection', message: `${chosen.length} assets exported to .xlsx` });
  };

  const exportFilteredExcel = () => {
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(
      wb,
      XLSX.utils.json_to_sheet(filteredAssets.map(toAssetExcelRow)),
      'Asset Register'
    );
    XLSX.writeFile(wb, `Asset_Register_${filteredAssets.length}_Assets.xlsx`);
    showToast({ type: 'success', title: 'Exported Register', message: `${filteredAssets.length} assets exported to .xlsx` });
  };

  const openAddModal = () => {
    setEditingAsset(null);
    setFCode(`AST-${String(data.assets.length + 1001).padStart(5, '0')}`);
    setFOldCode('');
    setFSerial('');
    setFTracking('serialized');
    setFCategory('IT Equipment');
    setFDesc('');
    setFBrand('');
    setFModel('');
    setFWarehouse(selectedWarehouseId === 'ALL' ? 'wh-hq' : selectedWarehouseId);
    setFCustodian('');
    setFDept('');
    setFQty('1');
    setFUnit('EA');
    setFStatus('WORKING');
    setFCost('');
    setFSupplier('');
    setFPo('');
    setFInvoiceNo('');
    setFJrdNo('');
    const initWh = selectedWarehouseId === 'ALL' ? 'wh-hq' : selectedWarehouseId;
    setFWarehouse(initWh);
    setFBranch(whMap.get(initWh)?.branch || whMap.get(initWh)?.code || 'HQ');
    setFDate(new Date().toISOString().slice(0, 10));
    setFLife('5');
    setFPlate('');
    setFormOpen(true);
  };

  const openEditModal = (a: Asset) => {
    setEditingAsset(a);
    setFCode(a.asset_code);
    setFOldCode(a.old_code || '');
    setFSerial(a.serial_no || '');
    setFTracking(a.tracking_type);
    setFCategory(a.category);
    setFDesc(a.description);
    setFBrand(a.brand || '');
    setFModel(a.model || '');
    setFWarehouse(a.warehouse_id);
    setFCustodian(a.custodian_name || '');
    setFDept(a.department_name || '');
    setFQty(String(a.quantity));
    setFUnit(a.unit);
    setFStatus(a.status);
    setFCost(a.cost ? String(a.cost) : '');
    setFSupplier(a.supplier || '');
    setFPo(a.po_no || '');
    setFInvoiceNo(a.invoice_no || '');
    setFJrdNo(a.jrd_no || '');
    setFBranch(a.branch || whMap.get(a.warehouse_id)?.branch || whMap.get(a.warehouse_id)?.code || '');
    setFDate(a.purchase_date || '');
    setFLife(String(a.useful_life_years));
    setFPlate(a.plate_no || '');
    setFormOpen(true);
  };

  const handleSaveAsset = (e: React.FormEvent) => {
    e.preventDefault();
    const costNum = fCost ? Number(fCost) : null;
    const payload: Omit<Asset, 'id' | 'asset_number' | 'updated_at'> = {
      asset_code: fCode.trim().toUpperCase(),
      old_code: fOldCode.trim() || null,
      serial_no: fSerial.trim() || null,
      tracking_type: fTracking,
      category: fCategory,
      description: fDesc.trim(),
      model: fModel.trim() || null,
      brand: fBrand.trim() || null,
      condition_age: 'USED',
      warehouse_id: fWarehouse,
      branch: fBranch.trim() || whMap.get(fWarehouse)?.branch || whMap.get(fWarehouse)?.code || 'HQ',
      department_id: null,
      department_name: fDept.trim() || null,
      current_custodian_id: null,
      custodian_name: fCustodian.trim() || null,
      quantity: Math.max(1, Number(fQty) || 1),
      unit: fUnit.trim() || 'EA',
      status: fStatus,
      po_no: fPo.trim() || null,
      supplier: fSupplier.trim() || null,
      invoice_no: fInvoiceNo.trim() || null,
      purchase_date: fDate || null,
      jrd_no: fJrdNo.trim() || null,
      cost: costNum,
      useful_life_years: Math.max(1, Number(fLife) || 5),
      salvage_value: costNum ? Math.round(costNum * 0.1 * 100) / 100 : 0,
      depreciation_method: 'straight_line',
      plate_no: fPlate.trim() || null,
      istimara_expiry: null,
      fahas_expiry: null,
      insurance_expiry: null,
      third_party_cert_expiry: null,
      last_handover_at: editingAsset?.last_handover_at || null,
      last_takeover_at: editingAsset?.last_takeover_at || null,
      notes: editingAsset?.notes || null,
    };

    if (editingAsset) {
      const res = updateAsset(editingAsset.id, payload, currentUser.fullName);
      if (!res.ok) {
        showToast({ type: 'error', title: 'Update Blocked', message: res.error });
        return;
      }
      if (drawerAsset?.id === editingAsset.id) {
        setDrawerAsset({ ...editingAsset, ...payload, updated_at: new Date().toISOString() });
      }
      showToast({ type: 'success', title: `Updated ${payload.asset_code}` });
    } else {
      addAsset(payload, currentUser.fullName);
      showToast({ type: 'success', title: `Registered ${payload.asset_code}` });
    }
    setFormOpen(false);
  };

  const handleConfirmDisposal = (e: React.FormEvent) => {
    e.preventDefault();
    if (!drawerAsset || !drawerDep) return;
    const proceeds = Number(dispProceeds) || 0;
    const res = disposeAsset({
      assetId: drawerAsset.id,
      reason: dispReason,
      proceedsSar: proceeds,
      nbvAtDisposal: drawerDep.netBookValue,
      actor: currentUser.fullName,
    });
    if (!res.ok) {
      showToast({ type: 'error', title: 'Disposal Blocked', message: res.error });
      return;
    }
    showToast({
      type: 'warning',
      title: `Disposed ${drawerAsset.asset_code}`,
      message: `Gain/Loss vs NBV: ${formatSar(proceeds - drawerDep.netBookValue)}`,
    });
    setDispCert({
      asset: { ...drawerAsset, status: 'DISPOSED' },
      reason: dispReason,
      proceeds,
      nbv: drawerDep.netBookValue,
    });
    setDisposalOpen(false);
    setDrawerAsset(null);
  };

  const parseWorkbookSheets = (wb: XLSX.WorkBook, sheetChoice: string) => {
    let sanitized = 0;
    let mergedFilled = 0;

    const cleanVal = (v: unknown): string | null => {
      const s = String(v ?? '').replace(/\s+/g, ' ').trim();
      if (!s || /^[#?*\\/-]+$/.test(s) || ['N/A', 'NA', 'NONE', '0'].includes(s.toUpperCase())) {
        if (s) sanitized++;
        return null;
      }
      return s;
    };

    const normalizeCategory = (rawCat: string | null, sheetName: string): AssetCategory => {
      const s = (rawCat || '').toLowerCase();
      const sh = sheetName.toLowerCase();
      if (sh.includes('vehicle') || s.includes('car') || s.includes('bus') || s.includes('pickup')) return 'Vehicles';
      if (sh.includes('scaffold') || s.includes('scaffold')) return 'Scaffolding';
      if (sh.includes('machinery') || sh.includes('heavy') || s.includes('crane') || s.includes('generator')) return 'Machinery & Heavy Equipment';
      if (sh.includes('appliance') || s.includes('appliance')) return 'Facility Appliances';
      if (s.includes('software') || s.includes('license')) return 'Software & Licenses';
      if (sh.includes('it ') || s.includes('it ')) return 'IT Equipment';
      if (sh.includes('furniture') || s.includes('furniture')) return 'Furniture & Fixtures';
      return 'Power Tools';
    };

    const normalizeDate = (raw: unknown): string | null => {
      if (typeof raw === 'number' && raw > 20000 && raw < 70000) {
        const dt = XLSX.SSF.parse_date_code(raw);
        if (dt) return `${dt.y}-${String(dt.m).padStart(2, '0')}-${String(dt.d).padStart(2, '0')}`;
      }
      const s = cleanVal(raw);
      if (!s) return null;
      const dmy = s.match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{2,4})$/);
      if (dmy) {
        const y = dmy[3].length === 2 ? `20${dmy[3]}` : dmy[3];
        return `${y}-${dmy[2].padStart(2, '0')}-${dmy[1].padStart(2, '0')}`;
      }
      const ymd = s.match(/^(\d{4})[/.-](\d{1,2})[/.-](\d{1,2})$/);
      if (ymd) return `${ymd[1]}-${ymd[2].padStart(2, '0')}-${ymd[3].padStart(2, '0')}`;
      return null;
    };

    const normalizeStatus = (raw: string | null): AssetStatus => {
      const u = (raw || '').toUpperCase();
      if (u.includes('MAINT') || u.includes('REPAIR')) return 'UNDER_MAINTENANCE';
      if (u.includes('TRANSIT')) return 'IN_TRANSIT';
      if (u.includes('DAMAG') || u.includes('BROKEN')) return 'DAMAGED';
      if (u.includes('BAD') || u.includes('NOT WORK')) return 'BAD_CONDITION';
      if (u.includes('GOOD')) return 'GOOD_CONDITION';
      return 'WORKING';
    };

    const sheetsToRead = sheetChoice === 'ALL' ? wb.SheetNames : [sheetChoice];
    const mapped: Omit<Asset, 'id' | 'asset_number' | 'updated_at'>[] = [];

    for (const sheetName of sheetsToRead) {
      const ws = wb.Sheets[sheetName];
      if (!ws || !ws['!ref']) continue;

      // Forward-fill merged cells in a 2D array
      const grid = XLSX.utils.sheet_to_json<unknown[]>(ws, { header: 1, defval: '' });
      for (const m of ws['!merges'] || []) {
        const topVal = grid[m.s.r]?.[m.s.c];
        if (topVal !== undefined && topVal !== '') {
          for (let r = m.s.r; r <= m.e.r; r++) {
            if (!grid[r]) continue;
            for (let c = m.s.c; c <= m.e.c; c++) {
              if (r !== m.s.r || c !== m.s.c) {
                grid[r][c] = topVal;
                mergedFilled++;
              }
            }
          }
        }
      }
      if (grid.length < 2) continue;

      // Detect header row (row 0 or row 1)
      let headerIdx = -1;
      for (const tryIdx of [0, 1]) {
        const rowStr = (grid[tryIdx] || []).map((c) => String(c || '').toLowerCase());
        if (rowStr.some((c) => c.includes('asset id') || c.includes('asset code') || c.includes('description') || c === 'type')) {
          headerIdx = tryIdx;
          break;
        }
      }

      const colMap: Record<string, number> = {};
      if (headerIdx >= 0) {
        (grid[headerIdx] || []).forEach((cell, cIdx) => {
          const k = String(cell || '').trim().toLowerCase();
          if (k) colMap[k] = cIdx;
        });
      } else if (sheetName.toLowerCase().includes('mews')) {
        // Headerless MEWS sheet starts directly at row 1 (index 1)
        Object.assign(colMap, {
          'asset id': 0, 'old code': 1, location: 2, category: 3, 'asset description': 4,
          model: 5, custodian: 6, department: 7, status: 8, 'serial no.': 10, brand: 11,
          supplier: 12, 'po no.': 13, 'invoice no.': 14, 'purchase date': 15, cost: 16,
        });
      } else {
        continue;
      }

      const getCol = (row: unknown[], ...names: string[]): unknown => {
        for (const n of names) {
          if (colMap[n] !== undefined) return row[colMap[n]];
        }
        return '';
      };

      const startRow = headerIdx >= 0 ? headerIdx + 1 : 1;
      for (let r = startRow; r < grid.length; r++) {
        const row = grid[r] || [];
        const desc = cleanVal(getCol(row, 'asset description', 'description', 'type'));
        if (!desc || desc.toLowerCase().includes('total without vat')) continue;

        const rawCode = cleanVal(getCol(row, 'asset id', 'asset code', 'asset_code'));
        const code = rawCode || `IMP-${sheetName.slice(0, 3).toUpperCase().replace(/[^A-Z]/g, 'X')}-${r + 1}`;
        const rawCat = cleanVal(getCol(row, 'category'));
        const category = normalizeCategory(rawCat, sheetName);
        const isBulk = category === 'Scaffolding' || desc.toLowerCase().includes('scaffold');

        const loc = (cleanVal(getCol(row, 'location', 'site')) || 'HQ').toUpperCase();
        const matchedWh =
          data.warehouses.find((w) => loc.includes(w.code.toUpperCase()) || w.name.toUpperCase().includes(loc))?.id ||
          'wh-hq';

        const costRaw = Number(String(getCol(row, 'cost') || '').replace(/[^\d.]/g, ''));
        const cost = Number.isFinite(costRaw) && costRaw > 0 ? Math.round(costRaw * 100) / 100 : null;
        const qtyRaw = Number(getCol(row, 'quantity', 'quintity')) || 1;

        mapped.push({
          asset_code: code.toUpperCase(),
          old_code: cleanVal(getCol(row, 'old code')),
          serial_no: cleanVal(getCol(row, 'serial no.', 'serial')),
          tracking_type: isBulk ? 'bulk' : 'serialized',
          category,
          description: desc,
          model: cleanVal(getCol(row, 'model')),
          brand: cleanVal(getCol(row, 'brand')),
          condition_age: 'USED',
          warehouse_id: matchedWh,
          branch: cleanVal(getCol(row, 'branch')) || loc,
          department_id: null,
          department_name: cleanVal(getCol(row, 'department')),
          current_custodian_id: null,
          custodian_name: cleanVal(getCol(row, 'custodian', 'end user', 'end users')),
          quantity: qtyRaw > 0 ? qtyRaw : 1,
          unit: isBulk ? 'PCS' : 'EA',
          status: normalizeStatus(cleanVal(getCol(row, 'status'))),
          po_no: cleanVal(getCol(row, 'po no.', 'po', 'purchase order no.')),
          supplier: cleanVal(getCol(row, 'supplier')),
          invoice_no: cleanVal(getCol(row, 'invoice no.', 'invoce', 'invoice')),
          purchase_date: normalizeDate(getCol(row, 'purchase date', 'date')),
          jrd_no: cleanVal(getCol(row, 'jrd no.', 'jrd')),
          cost,
          useful_life_years: category === 'Vehicles' || category === 'Machinery & Heavy Equipment' ? 8 : 5,
          salvage_value: cost ? Math.round(cost * 0.1 * 100) / 100 : 0,
          depreciation_method: 'straight_line',
          plate_no: null,
          istimara_expiry: null,
          fahas_expiry: null,
          insurance_expiry: null,
          third_party_cert_expiry: null,
          last_handover_at: null,
          last_takeover_at: null,
          notes: `Imported from ${sheetName}`,
          source_sheet: sheetName,
        });
      }
    }

    setImportPreview(mapped);
    setImportStats({ total: mapped.length, sanitized, mergedFilled });
  };

  const handleExcelFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setImportFileName(file.name);
    const buf = await file.arrayBuffer();
    const wb = XLSX.read(buf);
    setImportWorkbook(wb);
    setImportSheetNames(wb.SheetNames);
    setSelectedImportSheet('ALL');
    parseWorkbookSheets(wb, 'ALL');
  };

  const confirmImport = () => {
    if (importPreview.length === 0) return;
    const res = bulkImportAssets(importPreview, currentUser.fullName, importMode);
    showToast({
      type: 'success',
      title: 'Excel Import Complete',
      message: `${res.inserted} added, ${res.updated} updated (${importStats.sanitized} tokens sanitized).`,
    });
    setImportPreview([]);
    setImportWorkbook(null);
    setImportSheetNames([]);
    setImportFileName('');
    setImportOpen(false);
  };

  const handleAttachmentUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !drawerAsset) return;
    const reader = new FileReader();
    reader.onload = () => {
      addAssetAttachment(
        drawerAsset.id,
        {
          name: file.name,
          kind: attKind,
          mimeType: file.type || 'application/octet-stream',
          dataUrl: String(reader.result || ''),
        },
        currentUser.fullName
      );
      showToast({ type: 'success', title: 'Attachment Added', message: file.name });
    };
    reader.readAsDataURL(file);
    e.target.value = '';
  };

  const columns: Column<Asset>[] = [
    {
      key: 'code',
      header: t('assetCode'),
      sortValue: (a) => a.asset_code,
      render: (a) => (
        <div>
          <div className="font-mono font-bold text-orange-500">{a.asset_code}</div>
          {a.old_code && <div className="text-[10px] font-mono text-slate-400">Old: {a.old_code}</div>}
        </div>
      ),
    },
    {
      key: 'desc',
      header: t('description'),
      sortValue: (a) => a.description,
      render: (a) => (
        <div className="max-w-xs">
          <div className="font-semibold text-slate-900 dark:text-slate-100 line-clamp-1">{a.description}</div>
          <div className="text-[10.5px] text-slate-500 truncate">
            {[a.brand, a.model, a.serial_no ? `SN: ${a.serial_no}` : null].filter(Boolean).join(' • ') || '—'}
          </div>
        </div>
      ),
    },
    {
      key: 'type',
      header: 'Track',
      render: (a) => (
        <span
          className={`px-2 py-0.5 rounded text-[10px] font-bold uppercase ${
            a.tracking_type === 'bulk' ? 'bg-purple-500/15 text-purple-500' : 'bg-sky-500/10 text-sky-500'
          }`}
        >
          {a.tracking_type === 'bulk' ? `${a.quantity} ${a.unit}` : '1 EA'}
        </span>
      ),
    },
    {
      key: 'cat',
      header: t('category'),
      sortValue: (a) => a.category,
      render: (a) => <span className="text-slate-600 dark:text-slate-300 whitespace-nowrap">{a.category}</span>,
    },
    {
      key: 'site',
      header: t('siteLocation'),
      sortValue: (a) => whMap.get(a.warehouse_id)?.code || a.warehouse_id,
      render: (a) => {
        const w = whMap.get(a.warehouse_id);
        return <span className="font-mono text-xs font-semibold">{w ? `${w.code}` : a.warehouse_id}</span>;
      },
    },
    {
      key: 'custodian',
      header: t('custodian'),
      render: (a) => (
        <div className="max-w-[140px] truncate">
          <div className="truncate">{a.custodian_name || '—'}</div>
          {a.department_name && <div className="text-[10px] text-slate-400 truncate">{a.department_name}</div>}
        </div>
      ),
    },
    {
      key: 'cost',
      header: t('costSar'),
      sortValue: (a) => Number(a.cost || 0),
      render: (a) => <span className="font-mono">{a.cost ? formatSar(a.cost) : '—'}</span>,
    },
    {
      key: 'status',
      header: t('status'),
      sortValue: (a) => a.status,
      render: (a) => <StatusBadge value={a.status} />,
    },
  ];

  const drawerDep = drawerAsset ? calculateDepreciation(drawerAsset) : null;
  const drawerTransfers = useMemo(
    () => (drawerAsset ? data.transfers.filter((tr) => tr.asset_id === drawerAsset.id) : []),
    [drawerAsset, data.transfers]
  );
  const drawerOrders = useMemo(
    () => (drawerAsset ? data.maintenanceOrders.filter((wo) => wo.asset_id === drawerAsset.id) : []),
    [drawerAsset, data.maintenanceOrders]
  );

  return (
    <div className="space-y-4 pb-16">
      <PageHeader
        icon={Boxes}
        title={t('assetsTitle')}
        subtitle={t('assetsSubtitle')}
        badge={`${filteredAssets.length.toLocaleString()} ASSETS`}
        actions={
          <div className="flex items-center gap-2.5 flex-wrap">
            <button
              type="button"
              onClick={exportFilteredExcel}
              className="fleet-export-btn"
            >
              <Download size={14} />
              <span>Export .xlsx</span>
            </button>
            {canWriteAssets && (
              <>
                <button
                  type="button"
                  onClick={() => setImportOpen(true)}
                  className="fleet-export-btn"
                >
                  <Upload size={14} />
                  <span>{t('importExcel')}</span>
                </button>
                <button
                  type="button"
                  onClick={openAddModal}
                  className="glass-button"
                >
                  <Plus size={15} />
                  <span>{t('addAsset')}</span>
                </button>
              </>
            )}
          </div>
        }
      />

      {/* Collapsible Mobile Filter Bar / Inline Desktop Toolbar */}
      <CollapsibleFilters
        activeCount={
          (quickChip !== 'all' ? 1 : 0) +
          (trackingFilter !== 'all' ? 1 : 0) +
          (categoryFilter !== 'all' ? 1 : 0) +
          (statusFilter !== 'all' ? 1 : 0)
        }
        onReset={clearAllFilters}
        searchSlot={
          <div className="relative w-full">
            <Search size={15} className="absolute start-3 top-1/2 -translate-y-1/2 text-[var(--text-muted)]" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={t('searchPlaceholder')}
              className="fleet-search-input ps-9 h-10 sm:h-auto"
            />
          </div>
        }
        chipsSlot={(
          [
            ['all', 'All Assets'],
            ['heavy_fleet', 'Heavy Fleet & Vehicles'],
            ['bulk_scaff', 'Bulk Scaffolding'],
            ['under_maint', 'Under Maintenance'],
            ['unassigned', 'Unassigned Custody'],
            ['high_value', 'High Value (>50k SAR)'],
          ] as [QuickChip, string][]
        ).map(([k, label]) => (
          <button
            key={k}
            type="button"
            onClick={() => setQuickChip(k)}
            className={`fleet-filter-btn ${quickChip === k ? 'active' : ''}`}
          >
            {label}
          </button>
        ))}
      >
        <select
          value={trackingFilter}
          onChange={(e) => setTrackingFilter(e.target.value as 'all' | TrackingType)}
          className="fleet-select-filter"
        >
          <option value="all">All Tracking Types</option>
          <option value="serialized">{t('serialized')}</option>
          <option value="bulk">{t('bulk')} (Scaffolding)</option>
        </select>

        <select value={categoryFilter} onChange={(e) => setCategoryFilter(e.target.value)} className="fleet-select-filter">
          <option value="all">All Categories</option>
          {CATEGORIES.map((c) => (
            <option key={c} value={c}>{c}</option>
          ))}
        </select>

        <select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)} className="fleet-select-filter">
          <option value="all">All Statuses</option>
          {STATUSES.map((s) => (
            <option key={s} value={s}>{s.replace(/_/g, ' ')}</option>
          ))}
        </select>
      </CollapsibleFilters>

      <DataTable
        data={filteredAssets}
        columns={columns}
        keyExtractor={(a) => a.id}
        onRowClick={(a) => setDrawerAsset(a)}
        pageSize={25}
        selectable
        selectedIds={selectedIds}
        onToggleSelect={toggleSelect}
        onToggleSelectAll={toggleSelectAll}
        emptyMessage="No assets matched your active filters."
        emptyAction={
          <button
            type="button"
            onClick={clearAllFilters}
            className="glass-button-sm"
          >
            <RotateCcw size={13} /> Clear All Filters
          </button>
        }
      />

      {/* Floating Bulk Action Bar */}
      {selectedIds.size > 0 && (
        <div className="fixed bottom-4 start-1/2 -translate-x-1/2 z-40 px-4 py-2.5 rounded-2xl bg-[#0f172a] text-white shadow-2xl border border-orange-500/40 flex flex-wrap items-center gap-3 text-xs no-print">
          <span className="font-mono font-bold text-orange-400">{selectedIds.size} selected</span>
          <button
            type="button"
            onClick={() => navigate(`/transfers?assetIds=${Array.from(selectedIds).join(',')}`)}
            className="px-2.5 py-1 rounded-lg bg-sky-600 hover:bg-sky-700 font-semibold flex items-center gap-1"
          >
            <ArrowLeftRight size={12} /> Batch Transfer
          </button>
          <button
            type="button"
            onClick={() => navigate('/scanner')}
            className="px-2.5 py-1 rounded-lg bg-white/10 hover:bg-white/20 font-semibold flex items-center gap-1"
          >
            <Printer size={12} /> QR Labels
          </button>
          {canWriteAssets && (
            <div className="flex items-center gap-1">
              <select
                value={bulkStatusTarget}
                onChange={(e) => setBulkStatusTarget(e.target.value as AssetStatus)}
                className="bg-slate-800 border border-slate-600 rounded px-2 py-1 text-xs"
              >
                {BULK_UPDATABLE_STATUSES.map((s) => (
                  <option key={s} value={s}>{s}</option>
                ))}
              </select>
              <button
                type="button"
                onClick={() => {
                  const res = bulkUpdateAssetStatus(Array.from(selectedIds), bulkStatusTarget, currentUser.fullName);
                  if (!res.ok) {
                    showToast({ type: 'error', title: 'Bulk Update Blocked', message: res.error });
                    return;
                  }
                  showToast({
                    type: 'success',
                    title: 'Bulk Status Updated',
                    message: `${res.updated} updated${res.skipped > 0 ? `, ${res.skipped} locked/disposed skipped` : ''} → ${bulkStatusTarget}`,
                  });
                  setSelectedIds(new Set());
                }}
                className="px-2.5 py-1 rounded-lg bg-orange-500 hover:bg-orange-600 font-semibold"
              >
                Apply
              </button>
            </div>
          )}
          <button
            type="button"
            onClick={exportSelectedExcel}
            className="px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 font-semibold flex items-center gap-1"
          >
            <Download size={12} /> Export .xlsx
          </button>
          <button type="button" onClick={() => setSelectedIds(new Set())} className="p-1 text-slate-400 hover:text-white">
            <X size={14} />
          </button>
        </div>
      )}

      {/* Asset Detail Slide-Over Drawer */}
      {drawerAsset && drawerDep && (
        <div className="fixed inset-0 z-50 flex justify-end bg-[#090c15]/80 backdrop-blur-md">
          <div className="w-full max-w-xl h-full bg-[var(--bg-surface)] border-s border-[rgba(249,115,22,0.25)] shadow-2xl flex flex-col overflow-hidden">
            <div className="flex items-center justify-between px-6 py-4 border-b border-[var(--border-light)]">
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      navigator.clipboard?.writeText(drawerAsset.asset_code);
                      setCopiedCode(true);
                      setTimeout(() => setCopiedCode(false), 1500);
                    }}
                    className="inline-flex items-center gap-1.5 font-mono font-extrabold text-orange-500 text-base hover:underline"
                    title="Click to copy Asset Code"
                  >
                    <span>{drawerAsset.asset_code}</span>
                    {copiedCode ? <Check size={13} className="text-emerald-500" /> : <Copy size={13} className="text-slate-400" />}
                  </button>
                  <StatusBadge value={drawerAsset.status} />
                </div>
                <p className="text-xs text-slate-500 truncate mt-0.5">{drawerAsset.description}</p>
              </div>
              <div className="flex items-center gap-1.5">
                {canWriteAssets && drawerAsset.status !== 'DISPOSED' && (
                  <>
                    <button
                      type="button"
                      onClick={() => openEditModal(drawerAsset)}
                      className="p-1.5 rounded-lg border border-wms-border-subtle text-slate-500 hover:text-orange-500"
                      title={t('edit')}
                    >
                      <Edit3 size={16} />
                    </button>
                    <button
                        type="button"
                        onClick={() => {
                          setDispProceeds('0');
                          setDisposalOpen(true);
                        }}
                        className="p-1.5 rounded-lg border border-rose-500/30 text-rose-500 hover:bg-rose-500/10"
                        title="Dispose / Write-Off Asset"
                      >
                        <Trash2 size={16} />
                      </button>
                  </>
                )}
                <button
                  type="button"
                  onClick={() => setDrawerAsset(null)}
                  className="p-1.5 rounded-lg text-slate-400 hover:text-orange-500"
                >
                  <X size={18} />
                </button>
              </div>
            </div>

            <div className="flex-1 overflow-y-auto p-5 space-y-5 text-xs">
              <div className="p-3.5 rounded-xl border border-wms-border-subtle bg-slate-50 dark:bg-white/[0.03] flex items-center justify-between gap-4">
                <div className="flex items-center gap-3.5">
                  <QrCodeSvg value={drawerAsset.asset_code} size={72} />
                  <div>
                    <div className="font-mono font-bold text-sm text-slate-900 dark:text-white">{drawerAsset.asset_code}</div>
                    <div className="text-[11px] text-slate-500">
                      Site: {whMap.get(drawerAsset.warehouse_id)?.code} • {drawerAsset.category}
                    </div>
                    {drawerAsset.serial_no && (
                      <div className="text-[10.5px] font-mono text-slate-400">SN: {drawerAsset.serial_no}</div>
                    )}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => navigate('/scanner')}
                  className="px-3 py-1.5 rounded-lg border border-wms-border-subtle text-xs font-semibold hover:border-orange-500/50 flex items-center gap-1.5"
                >
                  <Printer size={13} />
                  <span>Label</span>
                </button>
              </div>

              {/* Quick Actions */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                <button
                  type="button"
                  onClick={() => navigate(`/transfers?assetId=${drawerAsset.id}`)}
                  className="flex items-center justify-center gap-1.5 py-2 rounded-lg border border-wms-border-subtle font-semibold hover:border-orange-500/50 text-sky-500"
                >
                  <ArrowLeftRight size={14} /> Transfer
                </button>
                <button
                  type="button"
                  onClick={() => navigate(`/handovers?assetId=${drawerAsset.id}`)}
                  className="flex items-center justify-center gap-1.5 py-2 rounded-lg border border-wms-border-subtle font-semibold hover:border-orange-500/50 text-emerald-500"
                >
                  <FileSignature size={14} /> Handover
                </button>
                <button
                  type="button"
                  onClick={() => navigate(`/maintenance?assetId=${drawerAsset.id}`)}
                  className="flex items-center justify-center gap-1.5 py-2 rounded-lg border border-wms-border-subtle font-semibold hover:border-orange-500/50 text-amber-500"
                >
                  <Wrench size={14} /> Maintain
                </button>
              </div>

              {/* Depreciation Card */}
              <div className="p-4 rounded-xl border border-wms-border-subtle space-y-2.5">
                <div className="flex items-center justify-between">
                  <span className="font-bold text-slate-900 dark:text-white">Straight-Line Depreciation & NBV</span>
                  <span className="font-mono text-[11px] text-slate-500">
                    {drawerDep.usefulLifeYears} yrs • {drawerDep.depreciatedPercent}% depreciated
                  </span>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 pt-1">
                  <div>
                    <div className="text-[10px] text-slate-500">Acquisition Cost</div>
                    <div className="font-mono font-bold text-sm">{formatSar(drawerDep.cost)}</div>
                  </div>
                  <div>
                    <div className="text-[10px] text-slate-500">Accum. Deprec.</div>
                    <div className="font-mono font-bold text-sm text-amber-500">
                      {formatSar(drawerDep.accumulatedDepreciation)}
                    </div>
                  </div>
                  <div>
                    <div className="text-[10px] text-slate-500">Net Book Value</div>
                    <div className="font-mono font-bold text-sm text-emerald-500">
                      {formatSar(drawerDep.netBookValue)}
                    </div>
                  </div>
                </div>
              </div>

              {/* Profile Attributes */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 p-3.5 sm:p-4 rounded-xl border border-wms-border-subtle">
                <div>
                  <div className="text-[10px] text-slate-500">Asset No. / Legacy Code</div>
                  <div className="font-mono font-semibold">
                    #{drawerAsset.asset_number} • {drawerAsset.old_code || '—'}
                  </div>
                </div>
                <div>
                  <div className="text-[10px] text-slate-500">Site / Warehouse & Branch</div>
                  <div className="font-semibold">
                    {whMap.get(drawerAsset.warehouse_id)?.code} —{' '}
                    {lang === 'ar'
                      ? whMap.get(drawerAsset.warehouse_id)?.name_ar
                      : whMap.get(drawerAsset.warehouse_id)?.name}
                    {drawerAsset.branch ? ` (${drawerAsset.branch})` : ''}
                  </div>
                </div>
                <div>
                  <div className="text-[10px] text-slate-500">End User & Department</div>
                  <div className="font-semibold">
                    {drawerAsset.custodian_name || 'Unassigned'} ({drawerAsset.department_name || '—'})
                  </div>
                </div>
                <div>
                  <div className="text-[10px] text-slate-500">Brand / Model</div>
                  <div className="font-semibold">
                    {drawerAsset.brand || '—'} / {drawerAsset.model || '—'}
                  </div>
                </div>
                <div>
                  <div className="text-[10px] text-slate-500">Supplier & PO No.</div>
                  <div className="font-semibold">
                    {drawerAsset.supplier || '—'} ({drawerAsset.po_no || '—'})
                  </div>
                </div>
                <div>
                  <div className="text-[10px] text-slate-500">Invoice No. & JRD No.</div>
                  <div className="font-mono font-semibold">
                    {drawerAsset.invoice_no || '—'} / {drawerAsset.jrd_no || '—'}
                  </div>
                </div>
                <div>
                  <div className="text-[10px] text-slate-500">Purchase Date</div>
                  <div className="font-mono">{drawerAsset.purchase_date || '—'}</div>
                </div>
                <div>
                  <div className="text-[10px] text-slate-500">Quantity / Tracking</div>
                  <div className="font-mono">
                    {drawerAsset.quantity} {drawerAsset.unit} ({drawerAsset.tracking_type})
                  </div>
                </div>
                <div>
                  <div className="text-[10px] text-slate-500">Last Handover</div>
                  <div className="font-mono">
                    {drawerAsset.last_handover_at ? drawerAsset.last_handover_at.slice(0, 10) : '—'}
                  </div>
                </div>
                <div>
                  <div className="text-[10px] text-slate-500">Last Takeover</div>
                  <div className="font-mono">
                    {drawerAsset.last_takeover_at ? drawerAsset.last_takeover_at.slice(0, 10) : '—'}
                  </div>
                </div>
              </div>

              {/* Transfers & Maintenance History */}
              <div className="space-y-2">
                <h4 className="font-bold text-slate-900 dark:text-white">Recent Transfers & Maintenance</h4>
                {drawerTransfers.length === 0 && drawerOrders.length === 0 ? (
                  <p className="text-slate-500">No transfer or work order history recorded yet.</p>
                ) : (
                  <div className="space-y-1.5">
                    {drawerTransfers.map((tr) => (
                      <div key={tr.id} className="p-2.5 rounded-lg border border-wms-border-subtle flex justify-between">
                        <span>
                          <strong className="font-mono text-orange-500">{tr.transfer_no}</strong> •{' '}
                          {whMap.get(tr.from_warehouse_id)?.code} → {whMap.get(tr.to_warehouse_id)?.code}
                        </span>
                        <StatusBadge value={tr.status} />
                      </div>
                    ))}
                    {drawerOrders.map((wo) => (
                      <div key={wo.id} className="p-2.5 rounded-lg border border-wms-border-subtle flex justify-between">
                        <span>
                          <strong className="font-mono text-amber-500">{wo.order_no}</strong> • {wo.reported_issue}
                        </span>
                        <StatusBadge value={wo.status} />
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Photos & Compliance Document Attachments */}
              <div className="space-y-2.5 pt-2 border-t border-wms-border-subtle">
                <div className="flex items-center justify-between gap-2">
                  <h4 className="font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
                    <Paperclip size={13} className="text-orange-500" />
                    <span>{t('attachments')} ({drawerAsset.attachments?.length || 0})</span>
                  </h4>
                  {canWriteAssets && (
                    <div className="flex items-center gap-1.5">
                      <select
                        value={attKind}
                        onChange={(e) => setAttKind(e.target.value as AssetAttachment['kind'])}
                        className="glass-input py-1 px-2 text-[11px]"
                      >
                        <option value="photo">Photo</option>
                        <option value="invoice">Invoice</option>
                        <option value="certificate">Certificate</option>
                        <option value="other">Other</option>
                      </select>
                      <label className="px-2.5 py-1 rounded-lg bg-orange-500 hover:bg-orange-600 text-white font-semibold cursor-pointer">
                        Upload
                        <input type="file" accept="image/*,.pdf" onChange={handleAttachmentUpload} className="hidden" />
                      </label>
                    </div>
                  )}
                </div>

                {!drawerAsset.attachments || drawerAsset.attachments.length === 0 ? (
                  <p className="text-slate-500">No photos, invoices, or compliance certificates attached yet.</p>
                ) : (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    {drawerAsset.attachments.map((att) => (
                      <div
                        key={att.id}
                        className="p-2 rounded-lg border border-wms-border-subtle flex items-center justify-between gap-2 bg-slate-50 dark:bg-white/[0.02]"
                      >
                        <div className="flex items-center gap-2 min-w-0">
                          {att.mimeType.startsWith('image/') ? (
                            <img src={att.dataUrl} alt={att.name} className="w-9 h-9 rounded object-cover shrink-0 border" />
                          ) : (
                            <div className="w-9 h-9 rounded bg-orange-500/10 text-orange-500 flex items-center justify-center shrink-0">
                              <FileText size={16} />
                            </div>
                          )}
                          <div className="min-w-0">
                            <div className="font-semibold truncate">{att.name}</div>
                            <div className="text-[10px] uppercase text-slate-400">{att.kind}</div>
                          </div>
                        </div>
                        {canWriteAssets && (
                          <button
                            type="button"
                            onClick={() => removeAssetAttachment(drawerAsset.id, att.id, currentUser.fullName)}
                            className="p-1 text-rose-500 hover:bg-rose-500/10 rounded shrink-0"
                          >
                            <Trash2 size={12} />
                          </button>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Guided Asset Disposal Modal */}
      <Modal
        open={disposalOpen}
        onClose={() => setDisposalOpen(false)}
        title={`Dispose / Write-Off — ${drawerAsset?.asset_code || ''}`}
        subtitle="Retire asset from active service and compute Gain/Loss vs. Net Book Value"
        maxWidthClass="max-w-md"
      >
        {drawerAsset && drawerDep && (
          <form onSubmit={handleConfirmDisposal} className="space-y-3 text-xs">
            <div className="p-3 rounded-lg bg-slate-50 dark:bg-white/5 border border-wms-border-subtle grid grid-cols-1 sm:grid-cols-2 gap-2">
              <div><span className="text-slate-500">Current NBV:</span> <strong className="font-mono">{formatSar(drawerDep.netBookValue)}</strong></div>
              <div>
                <span className="text-slate-500">Gain / Loss:</span>{' '}
                <strong className={`font-mono ${(Number(dispProceeds) || 0) - drawerDep.netBookValue >= 0 ? 'text-emerald-500' : 'text-rose-500'}`}>
                  {formatSar((Number(dispProceeds) || 0) - drawerDep.netBookValue)}
                </strong>
              </div>
            </div>
            <div>
              <label className="block font-semibold mb-1">Disposal Reason *</label>
              <input required value={dispReason} onChange={(e) => setDispReason(e.target.value)} className="glass-input w-full" />
            </div>
            <div>
              <label className="block font-semibold mb-1">Scrap / Sale Proceeds (SAR)</label>
              <input type="number" step="0.01" min="0" value={dispProceeds} onChange={(e) => setDispProceeds(e.target.value)} className="glass-input w-full" />
            </div>
            <div className="flex justify-end gap-2 pt-3 border-t border-[var(--border-light)]">
              <button type="button" onClick={() => setDisposalOpen(false)} className="glass-button-secondary">{t('cancel')}</button>
              <button type="submit" className="px-5 py-2.5 rounded-[8px] bg-rose-600 hover:bg-rose-700 text-white text-[13px] font-display font-semibold">
                Confirm Disposal
              </button>
            </div>
          </form>
        )}
      </Modal>

      {/* A4 Asset Disposal Certificate */}
      <Modal
        open={Boolean(dispCert)}
        onClose={() => setDispCert(null)}
        title={`Asset Disposal Certificate — ${dispCert?.asset.asset_code || ''}`}
        maxWidthClass="max-w-3xl"
      >
        {dispCert && (
          <div className="space-y-4 text-xs">
            <A4DocumentSheet
              docTitleEn="Fixed Asset Disposal & Write-Off Certificate"
              docTitleAr="شهادة إتلاف واستبعاد أصل"
              docNumber={`DSP-${dispCert.asset.asset_code}`}
              docDate={new Date().toISOString().slice(0, 10)}
              statusLabel="DISPOSED"
              summaryBar={[
                { label: 'Original Cost', value: formatSar(dispCert.asset.cost) },
                { label: 'NBV at Disposal', value: formatSar(dispCert.nbv) },
                { label: 'Proceeds', value: formatSar(dispCert.proceeds) },
                { label: 'Gain / (Loss)', value: formatSar(dispCert.proceeds - dispCert.nbv) },
              ]}
              meta={[
                { label: 'Asset Code / رمز الأصل', value: dispCert.asset.asset_code },
                { label: 'Category / الفئة', value: dispCert.asset.category },
                { label: 'Serial / Ref', value: dispCert.asset.serial_no || dispCert.asset.old_code || '—' },
                { label: 'Disposal Reason', value: dispCert.reason },
              ]}
              columns={[
                { header: 'Asset Code', headerAr: 'رمز الأصل' },
                { header: 'Description', headerAr: 'الوصف' },
                { header: 'Disposal Reason', headerAr: 'سبب الاستبعاد' },
                { header: 'Proceeds (SAR)', headerAr: 'قيمة البيع', align: 'end' },
              ]}
              rows={[
                [
                  <span key="c" className="font-mono font-bold text-rose-600">{dispCert.asset.asset_code}</span>,
                  dispCert.asset.description,
                  dispCert.reason,
                  <span key="p" className="font-mono font-bold">{formatSar(dispCert.proceeds)}</span>,
                ],
              ]}
              signatureBlocks={[
                { role: 'Prepared By', roleAr: 'أعده', name: currentUser.fullName },
                { role: 'Disposal Committee', roleAr: 'لجنة الاستبعاد', name: 'Operations & Asset Control' },
                { role: 'Approved By', roleAr: 'اعتمده', name: 'Finance Director', showStamp: true },
              ]}
              printedBy={currentUser.fullName}
              termsText="Asset has been permanently derecognized from the active Fixed Asset Register in accordance with company capitalization and disposal policy."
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

      {/* Add / Edit Asset Modal */}
      <Modal
        open={formOpen}
        onClose={() => setFormOpen(false)}
        title={editingAsset ? `Edit ${editingAsset.asset_code}` : t('addAsset')}
        maxWidthClass="max-w-3xl"
      >
        <form onSubmit={handleSaveAsset} className="space-y-3 text-xs">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block font-semibold mb-1">Asset Code *</label>
              <input required value={fCode} onChange={(e) => setFCode(e.target.value)} className="glass-input w-full" />
            </div>
            <div>
              <label className="block font-semibold mb-1">Legacy Code</label>
              <input value={fOldCode} onChange={(e) => setFOldCode(e.target.value)} className="glass-input w-full" />
            </div>
            <div>
              <label className="block font-semibold mb-1">Serial No.</label>
              <input value={fSerial} onChange={(e) => setFSerial(e.target.value)} className="glass-input w-full" />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block font-semibold mb-1">Tracking Type</label>
              <select value={fTracking} onChange={(e) => setFTracking(e.target.value as TrackingType)} className="glass-input w-full">
                <option value="serialized">Serialized (1 EA)</option>
                <option value="bulk">Bulk (Scaffolding)</option>
              </select>
            </div>
            <div>
              <label className="block font-semibold mb-1">Category</label>
              <select value={fCategory} onChange={(e) => setFCategory(e.target.value as AssetCategory)} className="glass-input w-full">
                {CATEGORIES.map((c) => (
                  <option key={c} value={c}>{c}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="block font-semibold mb-1">Status</label>
              <select value={fStatus} onChange={(e) => setFStatus(e.target.value as AssetStatus)} className="glass-input w-full">
                {STATUSES.map((s) => (
                  <option key={s} value={s}>{s}</option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <label className="block font-semibold mb-1">Description *</label>
            <input required value={fDesc} onChange={(e) => setFDesc(e.target.value)} className="glass-input w-full" />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block font-semibold mb-1">Site / Warehouse</label>
              <select value={fWarehouse} onChange={(e) => setFWarehouse(e.target.value)} className="glass-input w-full">
                {data.warehouses.map((w) => (
                  <option key={w.id} value={w.id}>{w.code} — {w.name}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="block font-semibold mb-1">Custodian</label>
              <input value={fCustodian} onChange={(e) => setFCustodian(e.target.value)} className="glass-input w-full" />
            </div>
            <div>
              <label className="block font-semibold mb-1">Department</label>
              <input value={fDept} onChange={(e) => setFDept(e.target.value)} className="glass-input w-full" />
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div>
              <label className="block font-semibold mb-1">Brand</label>
              <input value={fBrand} onChange={(e) => setFBrand(e.target.value)} className="glass-input w-full" />
            </div>
            <div>
              <label className="block font-semibold mb-1">Model</label>
              <input value={fModel} onChange={(e) => setFModel(e.target.value)} className="glass-input w-full" />
            </div>
            <div>
              <label className="block font-semibold mb-1">Quantity</label>
              <input type="number" min="1" value={fQty} onChange={(e) => setFQty(e.target.value)} className="glass-input w-full" />
            </div>
            <div>
              <label className="block font-semibold mb-1">Unit</label>
              <input value={fUnit} onChange={(e) => setFUnit(e.target.value)} className="glass-input w-full" />
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div>
              <label className="block font-semibold mb-1">Branch</label>
              <input value={fBranch} onChange={(e) => setFBranch(e.target.value)} placeholder="e.g. Riyadh" className="glass-input w-full" />
            </div>
            <div>
              <label className="block font-semibold mb-1">Supplier</label>
              <input value={fSupplier} onChange={(e) => setFSupplier(e.target.value)} className="glass-input w-full" />
            </div>
            <div>
              <label className="block font-semibold mb-1">PO No.</label>
              <input value={fPo} onChange={(e) => setFPo(e.target.value)} className="glass-input w-full" />
            </div>
            <div>
              <label className="block font-semibold mb-1">Invoice No.</label>
              <input value={fInvoiceNo} onChange={(e) => setFInvoiceNo(e.target.value)} className="glass-input w-full" />
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
            <div>
              <label className="block font-semibold mb-1">JRD No.</label>
              <input value={fJrdNo} onChange={(e) => setFJrdNo(e.target.value)} className="glass-input w-full" />
            </div>
            <div>
              <label className="block font-semibold mb-1">Cost (SAR)</label>
              <input type="number" step="0.01" value={fCost} onChange={(e) => setFCost(e.target.value)} className="glass-input w-full" />
            </div>
            <div>
              <label className="block font-semibold mb-1">Useful Life (Yrs)</label>
              <input type="number" min="1" value={fLife} onChange={(e) => setFLife(e.target.value)} className="glass-input w-full" />
            </div>
            <div>
              <label className="block font-semibold mb-1">Purchase Date</label>
              <input type="date" value={fDate} onChange={(e) => setFDate(e.target.value)} className="glass-input w-full" />
            </div>
            <div>
              <label className="block font-semibold mb-1">Plate No. (Fleet)</label>
              <input value={fPlate} onChange={(e) => setFPlate(e.target.value)} className="glass-input w-full" />
            </div>
          </div>

          <div className="flex justify-end gap-2.5 pt-3.5 border-t border-[var(--border-light)]">
            <button type="button" onClick={() => setFormOpen(false)} className="glass-button-secondary">
              {t('cancel')}
            </button>
            <button type="submit" className="glass-button">
              {t('save')}
            </button>
          </div>
        </form>
      </Modal>

      {/* Excel Import Wizard Modal */}
      <Modal
        open={importOpen}
        onClose={() => setImportOpen(false)}
        title="Excel Import & Cleansing Wizard"
        subtitle="Upload an .xlsx sheet to auto-sanitize ####/N/A tokens, map sites, and preview before importing"
        maxWidthClass="max-w-3xl"
      >
        <div className="space-y-4 text-xs">
          <label className="flex flex-col items-center justify-center p-6 border-2 border-dashed border-wms-border-subtle rounded-xl cursor-pointer hover:border-orange-500/60">
            <Upload size={24} className="text-orange-500 mb-2" />
            <span className="font-semibold text-slate-700 dark:text-slate-200">
              {importFileName || 'Click to select .xlsx workbook'}
            </span>
            <input type="file" accept=".xlsx,.xls" onChange={handleExcelFile} className="hidden" />
          </label>

          {importWorkbook && importSheetNames.length > 0 && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block font-semibold mb-1">Sheet Selection ({importSheetNames.length} sheets)</label>
                <select
                  value={selectedImportSheet}
                  onChange={(e) => {
                    setSelectedImportSheet(e.target.value);
                    parseWorkbookSheets(importWorkbook, e.target.value);
                  }}
                  className="glass-input w-full"
                >
                  <option value="ALL">All Sheets ({importSheetNames.length})</option>
                  {importSheetNames.map((sn) => (
                    <option key={sn} value={sn}>
                      {sn}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block font-semibold mb-1">Import Mode</label>
                <select
                  value={importMode}
                  onChange={(e) => setImportMode(e.target.value as 'upsert' | 'append')}
                  className="glass-input w-full"
                >
                  <option value="upsert">Upsert / Reconcile (Update existing Asset IDs)</option>
                  <option value="append">Append Only (Auto-suffix duplicates)</option>
                </select>
              </div>
            </div>
          )}

          {importPreview.length > 0 && (
            <div className="space-y-3">
              <div className="flex items-center justify-between p-3 rounded-lg bg-emerald-500/10 border border-emerald-500/25 text-emerald-600 dark:text-emerald-400">
                <div className="flex items-center gap-2 font-semibold">
                  <CheckCircle2 size={16} />
                  <span>
                    Ready: {importStats.total} assets ({importStats.sanitized} tokens sanitized, {importStats.mergedFilled} merged cells filled)
                  </span>
                </div>
                <button
                  type="button"
                  onClick={confirmImport}
                  className="px-3.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-semibold"
                >
                  Import All
                </button>
              </div>
              <div className="max-h-60 overflow-y-auto border border-wms-border-subtle rounded-lg">
                <table className="w-full text-start">
                  <thead className="bg-slate-50 dark:bg-white/5 text-[10px] uppercase">
                    <tr>
                      <th className="p-2 text-start">Code</th>
                      <th className="p-2 text-start">Description</th>
                      <th className="p-2 text-start">Site</th>
                      <th className="p-2 text-start">Cost</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-wms-border-subtle">
                    {importPreview.slice(0, 20).map((r, i) => (
                      <tr key={i}>
                        <td className="p-2 font-mono text-orange-500">{r.asset_code}</td>
                        <td className="p-2">{r.description}</td>
                        <td className="p-2">{r.branch}</td>
                        <td className="p-2 font-mono">{r.cost ? formatSar(r.cost) : '—'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      </Modal>
    </div>
  );
};

export default AssetsPage;
