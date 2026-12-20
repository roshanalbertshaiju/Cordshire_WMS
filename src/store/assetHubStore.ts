import React, { createContext, useContext, useState, useEffect, useCallback, ReactNode } from 'react';
import rawSeed from '../data/ruwaSeedData.json';
import { useAuth } from '../context/AuthContext';
import {
  ApprovalDecision,
  Asset,
  AssetActivityLog,
  AssetAttachment,
  AssetCertType,
  AssetComplianceRecord,
  AssetHandover,
  AssetHubSeedData,
  isFleetAsset,
  AssetStatus,
  AssetTransfer,
  AuditDiff,
  AuditItemStatus,
  BinType,
  ConsumableItem,
  FleetFuelLog,
  FleetRenewalTicket,
  FleetTrafficViolation,
  GoodsReceiptNote,
  GovernanceSettings,
  MaintenanceOrder,
  MaintenanceSchedule,
  MaterialIssueRequest,
  PurchaseOrder,
  SiteAudit,
  StockAdjustment,
  StockAdjustmentReason,
  StockCountLine,
  StockCountSession,
  StockLedgerEntry,
  StockTransfer,
  StockTransferLine,
  Supplier,
  Warehouse,
} from '../types/assetHub';

const STORAGE_KEY = 'ruwa_asset_hub_state_v1';

const DEFAULT_GOVERNANCE_SETTINGS: GovernanceSettings = {
  enforce_maker_checker: true,
  require_transfer_approval: true,
  transfer_approval_threshold_sar: 10000,
  maintenance_approval_threshold_sar: 5000,
  fuel_anomaly_threshold_sar: 650,
  require_mir_approval: true,
  require_adjustment_approval: true,
};

const DEFAULT_FUEL_LOGS: FleetFuelLog[] = [
  {
    id: 'fuel-001',
    log_no: 'FUL-2026-001',
    asset_id: 'ast-0904',
    asset_code: 'VH-00001',
    plate_no: 'KSA 1002 RUW',
    date: '2026-12-12',
    liters: 68,
    cost_sar: 148.24,
    odometer_km: 18420,
    station: 'SASCO Riyadh North',
    driver_name: 'Fahad Al-Harbi',
    flagged_anomaly: false,
    notes: 'Regular diesel refill',
  },
  {
    id: 'fuel-002',
    log_no: 'FUL-2026-002',
    asset_id: 'ast-0905',
    asset_code: 'VH-00002',
    plate_no: 'KSA 1003 RUW',
    date: '2026-12-13',
    liters: 72,
    cost_sar: 156.96,
    odometer_km: 22190,
    station: 'Aldrees Al-Khobar',
    driver_name: 'Tariq Al-Qahtani',
    flagged_anomaly: false,
    notes: 'Site patrol & delivery',
  },
  {
    id: 'fuel-003',
    log_no: 'FUL-2026-003',
    asset_id: 'ast-0908',
    asset_code: 'VH-00005',
    plate_no: 'KSA 1006 RUW',
    date: '2026-12-14',
    liters: 145,
    cost_sar: 316.10,
    odometer_km: 41300,
    station: 'Petromin Jeddah Hwy',
    driver_name: 'Saeed Al-Zahrani',
    flagged_anomaly: false,
    notes: '32-seater crew bus full tank',
  },
  {
    id: 'fuel-004',
    log_no: 'FUL-2026-004',
    asset_id: 'ast-0906',
    asset_code: 'VH-00003',
    plate_no: 'KSA 1004 RUW',
    date: '2026-12-15',
    liters: 320,
    cost_sar: 742.00,
    odometer_km: 19880,
    station: 'External Cash Pump - Diriyah',
    driver_name: 'Majed Al-Dosari',
    flagged_anomaly: true,
    notes: 'Above SAR 650 single-fill threshold — requires audit',
  },
  {
    id: 'fuel-005',
    log_no: 'FUL-2026-005',
    asset_id: 'ast-0907',
    asset_code: 'VH-00004',
    plate_no: 'KSA 1005 RUW',
    date: '2026-12-16',
    liters: 64,
    cost_sar: 139.52,
    odometer_km: 15640,
    station: 'SASCO Dammam Rd',
    driver_name: 'Omar Al-Shammari',
    flagged_anomaly: false,
    notes: null,
  },
  {
    id: 'fuel-006',
    log_no: 'FUL-2026-006',
    asset_id: 'ast-0904',
    asset_code: 'VH-00001',
    plate_no: 'KSA 1002 RUW',
    date: '2026-12-17',
    liters: 70,
    cost_sar: 152.60,
    odometer_km: 19010,
    station: 'SASCO Riyadh North',
    driver_name: 'Fahad Al-Harbi',
    flagged_anomaly: false,
    notes: null,
  },
];

const DEFAULT_VIOLATIONS: FleetTrafficViolation[] = [
  {
    id: 'vio-001',
    violation_no: 'SAH-2026-8812',
    asset_id: 'ast-0904',
    asset_code: 'VH-00001',
    plate_no: 'KSA 1002 RUW',
    driver_name: 'Fahad Al-Harbi',
    violation_date: '2026-12-09',
    violation_type: 'Exceeding Speed Limit (Saher)',
    fine_sar: 500,
    status: 'unpaid',
    notes: 'King Fahd Rd northbound — pending driver acknowledgment',
  },
  {
    id: 'vio-002',
    violation_no: 'SAH-2026-8904',
    asset_id: 'ast-0908',
    asset_code: 'VH-00005',
    plate_no: 'KSA 1006 RUW',
    driver_name: 'Saeed Al-Zahrani',
    violation_date: '2026-12-11',
    violation_type: 'Improper Lane / Heavy Vehicle Timing',
    fine_sar: 1000,
    status: 'disputed',
    notes: 'Site entry permit submitted for dispute',
  },
  {
    id: 'vio-003',
    violation_no: 'SAH-2026-8410',
    asset_id: 'ast-0905',
    asset_code: 'VH-00002',
    plate_no: 'KSA 1003 RUW',
    driver_name: 'Tariq Al-Qahtani',
    violation_date: '2026-11-28',
    violation_type: 'No Seatbelt Camera Detection',
    fine_sar: 150,
    status: 'deducted',
    notes: 'Deducted in December payroll cycle',
  },
];

const DEFAULT_RENEWAL_TICKETS: FleetRenewalTicket[] = [
  {
    id: 'ren-001',
    ticket_no: 'GRO-2026-011',
    asset_id: 'ast-0906',
    asset_code: 'VH-00003',
    plate_no: 'KSA 1004 RUW',
    doc_type: 'istimara',
    current_expiry: '2026-12-10',
    target_renewal_date: '2027-12-10',
    estimated_cost_sar: 1200,
    status: 'in_progress',
    gro_assignee: 'Nader Al-Hussaini',
    notes: 'Absher Tam renewal submitted — awaiting Fahas clearance',
  },
  {
    id: 'ren-002',
    ticket_no: 'GRO-2026-012',
    asset_id: 'ast-0904',
    asset_code: 'VH-00001',
    plate_no: 'KSA 1002 RUW',
    doc_type: 'fahas',
    current_expiry: '2026-12-28',
    target_renewal_date: '2027-12-28',
    estimated_cost_sar: 450,
    status: 'pending',
    gro_assignee: 'Khalid Al-Otaibi',
    notes: 'Scheduled for MVPI inspection Riyadh East',
  },
  {
    id: 'ren-003',
    ticket_no: 'GRO-2026-013',
    asset_id: 'ast-0907',
    asset_code: 'VH-00004',
    plate_no: 'KSA 1005 RUW',
    doc_type: 'insurance',
    current_expiry: '2027-01-05',
    target_renewal_date: '2028-01-05',
    estimated_cost_sar: 2850,
    status: 'pending',
    gro_assignee: 'Musa Al-Saadi',
    notes: 'Tawuniya fleet policy renewal quote requested',
  },
];

const DEFAULT_APPROVAL_DECISIONS: ApprovalDecision[] = [];

function buildDefaultStockTransfers(seed: AssetHubSeedData): StockTransfer[] {
  const item0 = seed.consumableItems[0];
  const item1 = seed.consumableItems[1] || item0;
  if (!item0) return [];
  return [
    {
      id: 'sto-001',
      transfer_no: 'STO-2026-001',
      from_warehouse_id: 'wh-glf',
      to_warehouse_id: 'wh-tph',
      status: 'in_transit',
      requested_by: 'Ahmed Rob',
      requested_at: '2026-12-16T08:30:00Z',
      dispatched_by: 'Ripon Miah',
      dispatched_at: '2026-12-16T10:15:00Z',
      received_by: null,
      received_at: null,
      driver_or_vehicle: 'RUWA Flatbed #2 (KSA 1004)',
      notes: 'Site replenishment for TPH Building 02 electrical & safety crew',
      lines: [
        {
          id: 'stol-001a',
          item_id: item0.id,
          sku: item0.sku,
          item_name: item0.name,
          quantity: 15,
          unit: item0.unit,
        },
        ...(item1 && item1.id !== item0.id
          ? [
              {
                id: 'stol-001b',
                item_id: item1.id,
                sku: item1.sku,
                item_name: item1.name,
                quantity: 20,
                unit: item1.unit,
              },
            ]
          : []),
      ],
    },
    {
      id: 'sto-002',
      transfer_no: 'STO-2026-002',
      from_warehouse_id: 'wh-glf',
      to_warehouse_id: 'wh-dewan',
      status: 'received',
      requested_by: 'Muhammad Zakir Ullah',
      requested_at: '2026-12-11T09:00:00Z',
      dispatched_by: 'Ripon Miah',
      dispatched_at: '2026-12-11T11:30:00Z',
      received_by: 'Muhammad Zakir Ullah',
      received_at: '2026-12-11T15:45:00Z',
      driver_or_vehicle: 'RUWA Pickup #1 (KSA 1002)',
      notes: 'Weekly central warehouse dispatch to DEWAN site store',
      lines: [
        {
          id: 'stol-002a',
          item_id: item0.id,
          sku: item0.sku,
          item_name: item0.name,
          quantity: 25,
          unit: item0.unit,
        },
      ],
    },
  ];
}

function buildDefaultPurchaseOrders(seed: AssetHubSeedData): PurchaseOrder[] {
  const items = seed.consumableItems;
  const sups = seed.suppliers;
  if (items.length === 0 || sups.length === 0) return [];
  const i0 = items[0];
  const i1 = items[1] || i0;
  const i2 = items[2] || i0;
  const i3 = items[3] || i1;
  return [
    {
      id: 'po-001',
      po_no: 'PO-2026-0412',
      supplier_id: i0.preferred_supplier_id || sups[0].id,
      warehouse_id: 'wh-glf',
      status: 'approved',
      order_date: '2026-12-10',
      expected_date: '2026-12-22',
      notes: 'Q4 central warehouse safety & PPE replenishment',
      lines: [
        { id: 'pol-001a', item_id: i0.id, sku: i0.sku, item_name: i0.name, ordered_qty: 100, received_qty: 0, unit_cost: i0.unit_cost },
        { id: 'pol-001b', item_id: i1.id, sku: i1.sku, item_name: i1.name, ordered_qty: 60, received_qty: 0, unit_cost: i1.unit_cost },
      ],
    },
    {
      id: 'po-002',
      po_no: 'PO-2026-0418',
      supplier_id: i2.preferred_supplier_id || sups[1 % sups.length].id,
      warehouse_id: 'wh-tph',
      status: 'partially_received',
      order_date: '2026-12-12',
      expected_date: '2026-12-20',
      notes: 'TPH Building 02 electrical & hardware supply',
      lines: [
        { id: 'pol-002a', item_id: i2.id, sku: i2.sku, item_name: i2.name, ordered_qty: 80, received_qty: 30, unit_cost: i2.unit_cost },
      ],
    },
    {
      id: 'po-003',
      po_no: 'PO-2026-0421',
      supplier_id: i3.preferred_supplier_id || sups[2 % sups.length].id,
      warehouse_id: 'wh-dewan',
      status: 'approved',
      order_date: '2026-12-15',
      expected_date: '2026-12-24',
      notes: 'DEWAN site consumables replenishment',
      lines: [
        { id: 'pol-003a', item_id: i3.id, sku: i3.sku, item_name: i3.name, ordered_qty: 50, received_qty: 0, unit_cost: i3.unit_cost },
      ],
    },
  ];
}

function buildInitialStockLedger(seed: AssetHubSeedData): StockLedgerEntry[] {
  const entries: StockLedgerEntry[] = [];
  const itemMap = new Map(seed.consumableItems.map((i) => [i.id, i]));
  const stockMap = new Map(seed.consumableStock.map((s) => [`${s.warehouse_id}::${s.item_id}`, s.qty_on_hand]));

  for (const g of seed.grns) {
    if (g.status !== 'posted') continue;
    for (const l of g.lines) {
      entries.push({
        id: `led-grn-${g.id}-${l.id}`,
        warehouse_id: g.warehouse_id,
        item_id: l.item_id,
        sku: l.sku,
        item_name: l.item_name,
        transaction_type: 'GRN_IN',
        ref_no: g.grn_no,
        delta_qty: l.quantity,
        balance_after: stockMap.get(`${g.warehouse_id}::${l.item_id}`) ?? l.quantity,
        unit_cost: l.unit_cost,
        lot_number: l.lot_number ?? null,
        performed_by: g.received_by,
        created_at: `${g.received_date}T09:00:00Z`,
        notes: g.po_no ? `PO ${g.po_no}` : null,
      });
    }
  }

  for (const m of seed.mirs) {
    if (m.status !== 'issued') continue;
    for (const l of m.lines) {
      const item = itemMap.get(l.item_id);
      entries.push({
        id: `led-mir-${m.id}-${l.id}`,
        warehouse_id: m.warehouse_id,
        item_id: l.item_id,
        sku: l.sku,
        item_name: l.item_name,
        transaction_type: 'MIR_OUT',
        ref_no: m.mir_no,
        delta_qty: -l.quantity,
        balance_after: stockMap.get(`${m.warehouse_id}::${l.item_id}`) ?? 0,
        unit_cost: item?.unit_cost ?? 0,
        performed_by: m.issued_by || m.requested_by,
        created_at: m.issued_at || m.requested_at,
        notes: `${m.department_name}${m.project_ref ? ` (${m.project_ref})` : ''}`,
      });
    }
  }

  for (const sto of seed.stockTransfers || []) {
    if (sto.status === 'in_transit' || sto.status === 'received') {
      for (const l of sto.lines) {
        const item = itemMap.get(l.item_id);
        entries.push({
          id: `led-sto-out-${sto.id}-${l.id}`,
          warehouse_id: sto.from_warehouse_id,
          item_id: l.item_id,
          sku: l.sku,
          item_name: l.item_name,
          transaction_type: 'STO_OUT',
          ref_no: sto.transfer_no,
          delta_qty: -l.quantity,
          balance_after: stockMap.get(`${sto.from_warehouse_id}::${l.item_id}`) ?? 0,
          unit_cost: item?.unit_cost ?? 0,
          performed_by: sto.dispatched_by || sto.requested_by,
          created_at: sto.dispatched_at || sto.requested_at,
          notes: `Transfer out to ${sto.to_warehouse_id}`,
        });
        if (sto.status === 'received') {
          const recvQty = l.received_quantity ?? l.quantity;
          entries.push({
            id: `led-sto-in-${sto.id}-${l.id}`,
            warehouse_id: sto.to_warehouse_id,
            item_id: l.item_id,
            sku: l.sku,
            item_name: l.item_name,
            transaction_type: 'STO_IN',
            ref_no: sto.transfer_no,
            delta_qty: recvQty,
            balance_after: stockMap.get(`${sto.to_warehouse_id}::${l.item_id}`) ?? recvQty,
            unit_cost: item?.unit_cost ?? 0,
            performed_by: sto.received_by || sto.requested_by,
            created_at: sto.received_at || sto.requested_at,
            notes: `Transfer in from ${sto.from_warehouse_id}`,
          });
        }
      }
    }
  }

  return entries.sort((a, b) => b.created_at.localeCompare(a.created_at));
}

function buildInitialComplianceRecords(seed: AssetHubSeedData): AssetComplianceRecord[] {
  const records: AssetComplianceRecord[] = [];
  const oneYearBefore = (dt: string) => {
    const parsed = new Date(dt);
    if (Number.isNaN(parsed.getTime())) return '2026-01-01';
    parsed.setFullYear(parsed.getFullYear() - 1);
    return parsed.toISOString().slice(0, 10);
  };

  for (const a of seed.assets) {
    if (isFleetAsset(a) || a.status === 'DISPOSED') continue;
    if (a.third_party_cert_expiry) {
      records.push({
        id: `cmp-tpc-${a.id}`,
        asset_id: a.id,
        asset_code: a.asset_code,
        cert_type: 'third_party_cert',
        cert_number: `TUV-2026-${a.asset_code}`,
        issuing_body: 'TUV Middle East',
        issue_date: oneYearBefore(a.third_party_cert_expiry),
        expiry_date: a.third_party_cert_expiry,
        cost_sar: 1450,
        notes: 'Initial 3rd-party statutory inspection certificate',
        recorded_by: 'System Migration',
        recorded_at: `${oneYearBefore(a.third_party_cert_expiry)}T08:00:00Z`,
      });
    }
    if (a.insurance_expiry) {
      records.push({
        id: `cmp-ins-${a.id}`,
        asset_id: a.id,
        asset_code: a.asset_code,
        cert_type: 'insurance',
        cert_number: `INS-2026-${a.asset_code}`,
        issuing_body: 'Tawuniya Plant Insurance',
        issue_date: oneYearBefore(a.insurance_expiry),
        expiry_date: a.insurance_expiry,
        cost_sar: 2200,
        notes: 'Plant & machinery insurance policy',
        recorded_by: 'System Migration',
        recorded_at: `${oneYearBefore(a.insurance_expiry)}T08:00:00Z`,
      });
    }
  }
  return records;
}

function hydrateDefaults(seed: AssetHubSeedData): AssetHubSeedData {
  const stockTransfers =
    seed.stockTransfers && seed.stockTransfers.length > 0
      ? seed.stockTransfers
      : buildDefaultStockTransfers(seed);
  const purchaseOrders =
    seed.purchaseOrders && seed.purchaseOrders.length > 0
      ? seed.purchaseOrders
      : buildDefaultPurchaseOrders(seed);
  const stockLedger =
    seed.stockLedger && seed.stockLedger.length > 0
      ? seed.stockLedger
      : buildInitialStockLedger({ ...seed, stockTransfers });
  return {
    ...seed,
    siteAudits: seed.siteAudits || [],
    stockAdjustments: seed.stockAdjustments || [],
    stockTransfers,
    purchaseOrders,
    stockLedger,
    stockCounts: seed.stockCounts || [],
    complianceRecords:
      seed.complianceRecords && seed.complianceRecords.length > 0
        ? seed.complianceRecords
        : buildInitialComplianceRecords(seed),
    fleetFuelLogs: seed.fleetFuelLogs && seed.fleetFuelLogs.length > 0 ? seed.fleetFuelLogs : DEFAULT_FUEL_LOGS,
    fleetViolations: seed.fleetViolations && seed.fleetViolations.length > 0 ? seed.fleetViolations : DEFAULT_VIOLATIONS,
    fleetRenewalTickets:
      seed.fleetRenewalTickets && seed.fleetRenewalTickets.length > 0
        ? seed.fleetRenewalTickets
        : DEFAULT_RENEWAL_TICKETS,
    governanceSettings: { ...DEFAULT_GOVERNANCE_SETTINGS, ...(seed.governanceSettings || {}) },
    approvalDecisions: seed.approvalDecisions ?? DEFAULT_APPROVAL_DECISIONS,
  };
}

const initialSeed = hydrateDefaults(rawSeed as unknown as AssetHubSeedData);

function loadState(): AssetHubSeedData {
  try {
    const saved = localStorage.getItem(STORAGE_KEY);
    if (saved) {
      const parsed = JSON.parse(saved) as AssetHubSeedData;
      if (parsed && Array.isArray(parsed.assets) && parsed.assets.length > 0) {
        return hydrateDefaults(parsed);
      }
    }
  } catch {
    // fallback to seed
  }
  return initialSeed;
}

function uid(prefix: string): string {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
}

interface ActionResult {
  ok: boolean;
  error?: string;
}

interface AssetHubContextType {
  data: AssetHubSeedData;
  resetDemoData: () => void;
  // Assets
  addAsset: (asset: Omit<Asset, 'id' | 'asset_number' | 'updated_at'>, actor: string) => Asset | null;
  // Warehouses
  addWarehouse: (input: Omit<Warehouse, 'id'>, actor: string) => Warehouse | null;
  updateWarehouse: (id: string, patch: Partial<Omit<Warehouse, 'id'>>, actor: string) => void;
  toggleWarehouseActive: (id: string, actor: string) => ActionResult;
  updateAsset: (id: string, patch: Partial<Asset>, actor: string) => ActionResult;
  bulkImportAssets: (
    rows: Omit<Asset, 'id' | 'asset_number' | 'updated_at'>[],
    actor: string,
    mode?: 'append' | 'upsert'
  ) => { inserted: number; updated: number };
  bulkUpdateAssetStatus: (
    assetIds: string[],
    status: AssetStatus,
    actor: string
  ) => { ok: boolean; updated: number; skipped: number; error?: string };
  disposeAsset: (input: {
    assetId: string;
    reason: string;
    proceedsSar: number;
    nbvAtDisposal: number;
    actor: string;
  }) => ActionResult;
  // Transfers
  createTransfer: (input: {
    assetIds: string[];
    toWarehouseId: string;
    quantity?: number;
    vehicleOrDriver?: string;
    notes?: string;
    actor: string;
  }) => { ok: boolean; created: number; error?: string };
  dispatchTransfer: (transferId: string, actor: string) => ActionResult;
  receiveTransfer: (
    transferId: string,
    actor: string,
    options?: { arrivalCondition?: 'GOOD' | 'DAMAGED'; receivedQty?: number }
  ) => { ok: boolean; error?: string; damagedAssetId?: string };
  cancelTransfer: (transferId: string, actor: string) => ActionResult;
  // Handovers & Bulk Clearance
  recordHandover: (input: {
    assetId: string;
    actionType: 'handover' | 'takeover' | 'reassignment';
    toUserId: string | null;
    toUserName: string | null;
    departmentName: string | null;
    conditionAtHandover: AssetStatus;
    signatureDataUrl: string | null;
    remarks: string;
    actor: string;
  }) => AssetHandover | null;
  recordBatchHandover: (input: {
    assetIds: string[];
    actionType: 'handover' | 'takeover' | 'reassignment';
    toUserId: string | null;
    toUserName: string | null;
    departmentName: string | null;
    conditionAtHandover: AssetStatus;
    signatureDataUrl: string | null;
    remarks: string;
    actor: string;
  }) => AssetHandover[];
  bulkClearCustodian: (input: {
    custodianName: string;
    assetIds: string[];
    signatureDataUrl: string | null;
    remarks: string;
    actor: string;
  }) => { handoverNo: string; clearedAssets: Asset[]; skippedCount: number };
  // Maintenance & Compliance
  createMaintenanceOrder: (input: {
    assetId: string;
    orderType: MaintenanceOrder['order_type'];
    priority: MaintenanceOrder['priority'];
    reportedIssue: string;
    assignedTo: string;
    actor: string;
  }) => ActionResult;
  startMaintenanceOrder: (orderId: string, actor: string) => ActionResult;
  cancelMaintenanceOrder: (orderId: string, reason: string, actor: string) => ActionResult;
  completeMaintenanceOrder: (
    orderId: string,
    partsCost: number,
    laborCost: number,
    resolutionNotes: string,
    actor: string,
    usedParts?: { itemId: string; quantity: number }[]
  ) => ActionResult;
  generateWoFromSchedule: (scheduleId: string, actor: string) => ActionResult;
  renewComplianceCert: (
    assetId: string,
    field: 'istimara_expiry' | 'fahas_expiry' | 'insurance_expiry' | 'third_party_cert_expiry',
    newExpiryDate: string,
    actor: string
  ) => void;
  upsertComplianceCertificate: (input: {
    assetId: string;
    certType: AssetCertType;
    certNumber: string;
    issuingBody: string;
    issueDate: string;
    expiryDate: string;
    costSar: number;
    notes?: string;
    actor: string;
  }) => ActionResult;
  // Consumables (Option C)
  addSupplier: (supplier: Omit<Supplier, 'id' | 'code' | 'is_active'>, actor: string) => void;
  createGrn: (input: {
    poId?: string | null;
    poNo: string;
    supplierId: string;
    warehouseId: string;
    invoiceNo: string;
    notes: string;
    lines: { itemId: string; quantity: number; unitCost: number; lotNumber?: string | null; expiryDate?: string | null }[];
    postImmediately: boolean;
    actor: string;
  }) => ActionResult;
  postGrn: (grnId: string, actor: string) => ActionResult;
  reverseGrn: (grnId: string, actor: string) => ActionResult;
  createMir: (input: {
    warehouseId: string;
    departmentName: string;
    projectRef: string;
    notes: string;
    lines: { itemId: string; quantity: number }[];
    actor: string;
  }) => ActionResult;
  approveMir: (mirId: string, actor: string) => ActionResult;
  rejectMir: (mirId: string, reason: string, actor: string) => ActionResult;
  issueMir: (
    mirId: string,
    actor: string
  ) => { ok: boolean; error?: string; lowStockItems?: { itemId: string; warehouseId: string; name: string }[] };
  returnMir: (mirId: string, actor: string) => ActionResult;
  // Inter-Warehouse Stock Transfers
  createStockTransfer: (input: {
    fromWarehouseId: string;
    toWarehouseId: string;
    lines: { itemId: string; quantity: number }[];
    driverOrVehicle?: string;
    notes?: string;
    dispatchImmediately?: boolean;
    actor: string;
  }) => ActionResult;
  dispatchStockTransfer: (transferId: string, actor: string) => ActionResult;
  receiveStockTransfer: (
    transferId: string,
    actor: string,
    options?: { receivedLines?: { lineId: string; receivedQty: number; varianceReason?: string }[] }
  ) => ActionResult;
  cancelStockTransfer: (transferId: string, actor: string) => ActionResult;
  // Item Master, Bins & Stock Adjustments
  addConsumableItem: (input: Omit<ConsumableItem, 'id' | 'is_active'>, actor: string) => ActionResult;
  updateConsumableItem: (itemId: string, patch: Partial<Omit<ConsumableItem, 'id'>>, actor: string) => ActionResult;
  updateStockBin: (stockId: string, binLocation: string, actor: string, binType?: BinType) => ActionResult;
  recordStockAdjustment: (input: {
    warehouseId: string;
    itemId: string;
    countedQty: number;
    reason: StockAdjustmentReason;
    notes?: string;
    actor: string;
  }) => ActionResult;
  // Consumable Cycle Count Sessions
  startStockCount: (input: { title: string; warehouseId: string; blind: boolean; actor: string }) => StockCountSession | null;
  updateStockCountLine: (sessionId: string, lineId: string, countedQty: number | null, notes?: string) => ActionResult;
  submitStockCount: (sessionId: string, actor: string) => ActionResult;
  // Attachments & Physical Site Audits (Phase C)
  addAssetAttachment: (
    assetId: string,
    attachment: Omit<AssetAttachment, 'id' | 'uploadedAt' | 'uploadedBy'>,
    actor: string
  ) => void;
  removeAssetAttachment: (assetId: string, attachmentId: string, actor: string) => void;
  startSiteAudit: (input: { title: string; warehouseId: string; actor: string }) => SiteAudit | null;
  markAuditItem: (auditId: string, assetId: string, result: AuditItemStatus, note?: string, countedQty?: number | null) => ActionResult;
  completeSiteAudit: (auditId: string, actor: string) => ActionResult;
  // Fleet (Fuel, Traffic Violations, Regularization & Renewals)
  addFleetFuelLog: (input: {
    assetId: string;
    date: string;
    liters: number;
    costSar: number;
    odometerKm: number;
    station: string;
    driverName: string;
    notes?: string;
    actor: string;
  }) => void;
  deleteFleetFuelLog: (logId: string, actor: string) => void;
  addFleetViolation: (input: {
    assetId: string;
    driverName: string;
    violationDate: string;
    violationType: string;
    fineSar: number;
    notes?: string;
    actor: string;
  }) => void;
  updateFleetViolationStatus: (
    violationId: string,
    status: FleetTrafficViolation['status'],
    actor: string
  ) => void;
  addFleetRenewalTicket: (input: {
    assetId: string;
    docType: FleetRenewalTicket['doc_type'];
    targetRenewalDate: string;
    estimatedCostSar: number;
    groAssignee: string;
    notes?: string;
    actor: string;
  }) => void;
  completeFleetRenewalTicket: (ticketId: string, newExpiryDate: string, actor: string) => void;
  // Requests & Governance
  updateGovernanceSettings: (patch: Partial<GovernanceSettings>, actor: string) => ActionResult;
  recordApprovalDecision: (input: {
    requestType: ApprovalDecision['request_type'];
    refId: string;
    refNo: string;
    title: string;
    amountSar: number;
    decision: 'approved' | 'rejected';
    reason?: string;
    actor: string;
  }) => ActionResult;
}

const AssetHubContext = createContext<AssetHubContextType | undefined>(undefined);

export const AssetHubProvider: React.FC<{ children: ReactNode }> = ({ children }) => {
  const [data, setData] = useState<AssetHubSeedData>(loadState);
  const {
    currentUser,
    isAdmin,
    canWriteAssets,
    canManageTransfers,
    canManageMaintenance,
    canManageConsumables,
    canApproveRequests,
    canManageGovernance,
    canAccessWarehouse,
  } = useAuth();

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
    } catch {
      // ignore quota errors if very large
    }
  }, [data]);

  const appendLog = (
    logs: AssetActivityLog[],
    eventType: string,
    summary: string,
    performedBy: string,
    assetId: string | null = null,
    assetCode: string | null = null,
    diffs?: AuditDiff[]
  ): AssetActivityLog[] => [
    {
      id: uid('log'),
      asset_id: assetId,
      asset_code: assetCode,
      event_type: eventType,
      summary,
      diffs,
      performed_by: performedBy,
      created_at: new Date().toISOString(),
    },
    ...logs,
  ];

  const appendStockLedger = (
    ledger: StockLedgerEntry[] | undefined,
    entry: Omit<StockLedgerEntry, 'id'>
  ): StockLedgerEntry[] => [
    { ...entry, id: uid('led') },
    ...(ledger || []),
  ];

  const resetDemoData = useCallback(() => {
    localStorage.removeItem(STORAGE_KEY);
    setData(initialSeed);
  }, []);

  const addWarehouse = useCallback((input: Omit<Warehouse, 'id'>, actor: string): Warehouse | null => {
    if (!canWriteAssets) return null;
    const created: Warehouse = {
      ...input,
      id: uid('wh'),
      code: input.code.trim().toUpperCase(),
    };
    setData((prev) => ({
      ...prev,
      warehouses: [...prev.warehouses, created],
      activityLogs: appendLog(
        prev.activityLogs,
        'WAREHOUSE_CREATED',
        `Added warehouse/site ${created.code} — ${created.name}`,
        actor
      ),
    }));
    return created;
  }, [canWriteAssets]);

  const updateWarehouse = useCallback((id: string, patch: Partial<Omit<Warehouse, 'id'>>, actor: string) => {
    if (!canWriteAssets) return;
    setData((prev) => {
      const target = prev.warehouses.find((w) => w.id === id);
      if (!target) return prev;
      const updatedCode = patch.code ? patch.code.trim().toUpperCase() : target.code;
      return {
        ...prev,
        warehouses: prev.warehouses.map((w) =>
          w.id === id ? { ...w, ...patch, code: updatedCode } : w
        ),
        activityLogs: appendLog(
          prev.activityLogs,
          'WAREHOUSE_UPDATED',
          `Updated warehouse/site ${updatedCode}`,
          actor
        ),
      };
    });
  }, [canWriteAssets]);

  const toggleWarehouseActive = useCallback((id: string, actor: string): ActionResult => {
    if (!canWriteAssets) return { ok: false, error: 'Insufficient role to toggle warehouse status.' };
    const target = data.warehouses.find((w) => w.id === id);
    if (!target) return { ok: false, error: 'Warehouse not found.' };
    if (target.is_active) {
      const activeAssets = data.assets.filter((a) => a.warehouse_id === id && a.status !== 'DISPOSED').length;
      const openTransfers = data.transfers.filter(
        (tr) =>
          (tr.status === 'requested' || tr.status === 'in_transit') &&
          (tr.from_warehouse_id === id || tr.to_warehouse_id === id)
      ).length;
      const activeStock = data.consumableStock.filter((s) => s.warehouse_id === id && s.qty_on_hand > 0).length;
      const openWos = data.maintenanceOrders.filter(
        (w) => w.warehouse_id === id && (w.status === 'open' || w.status === 'in_progress')
      ).length;
      const openMirs = data.mirs.filter(
        (m) => m.warehouse_id === id && (m.status === 'requested' || m.status === 'approved')
      ).length;
      const openAudits = (data.siteAudits || []).filter(
        (aud) => aud.warehouse_id === id && aud.status === 'in_progress'
      ).length;
      if (activeAssets > 0 || openTransfers > 0 || activeStock > 0 || openWos > 0 || openMirs > 0 || openAudits > 0) {
        return {
          ok: false,
          error: `Cannot deactivate ${target.code}: ${activeAssets} asset(s), ${openTransfers} transfer(s), ${activeStock} stock SKU(s), ${openWos} WO(s), ${openMirs} MIR(s), ${openAudits} audit(s) remain.`,
        };
      }
    }
    const nextActive = !target.is_active;
    setData((prev) => ({
      ...prev,
      warehouses: prev.warehouses.map((w) => (w.id === id ? { ...w, is_active: nextActive } : w)),
      activityLogs: appendLog(
        prev.activityLogs,
        nextActive ? 'WAREHOUSE_ACTIVATED' : 'WAREHOUSE_DEACTIVATED',
        `${nextActive ? 'Activated' : 'Deactivated'} warehouse/site ${target.code}`,
        actor
      ),
    }));
    return { ok: true };
  }, [canWriteAssets, data.warehouses, data.assets, data.transfers, data.consumableStock, data.maintenanceOrders, data.mirs, data.siteAudits]);

  const addAsset = useCallback((input: Omit<Asset, 'id' | 'asset_number' | 'updated_at'>, actor: string): Asset | null => {
    if (!canWriteAssets) return null;
    let created!: Asset;
    setData((prev) => {
      const nextNum = prev.assets.reduce((m, a) => Math.max(m, a.asset_number), 0) + 1;
      created = {
        ...input,
        id: uid('ast'),
        asset_number: nextNum,
        updated_at: new Date().toISOString(),
      };
      return {
        ...prev,
        assets: [created, ...prev.assets],
        activityLogs: appendLog(
          prev.activityLogs,
          'ASSET_CREATED',
          `Registered asset ${created.asset_code} (${created.description})`,
          actor,
          created.id,
          created.asset_code
        ),
      };
    });
    return created;
  }, [canWriteAssets]);

  const updateAsset = useCallback((id: string, patch: Partial<Asset>, actor: string): ActionResult => {
    if (!canWriteAssets) return { ok: false, error: 'Insufficient role to edit assets.' };
    const target = data.assets.find((a) => a.id === id);
    if (!target) return { ok: false, error: 'Asset not found.' };
    if (target.status === 'DISPOSED') {
      return { ok: false, error: `Asset ${target.asset_code} is DISPOSED and cannot be edited or reactivated.` };
    }
    if (patch.status && patch.status !== target.status) {
      if (patch.status === 'DISPOSED' || patch.status === 'IN_TRANSIT' || patch.status === 'UNDER_MAINTENANCE') {
        return { ok: false, error: `Use the dedicated Disposal, Transfer, or Maintenance workflow to set ${patch.status}.` };
      }
      if (target.status === 'IN_TRANSIT' || target.status === 'UNDER_MAINTENANCE') {
        return { ok: false, error: `Cannot manually override ${target.status} while workflow lock is active.` };
      }
    }
    setData((prev) => {
      const current = prev.assets.find((a) => a.id === id);
      if (!current || current.status === 'DISPOSED') return prev;
      const updated = { ...current, ...patch, updated_at: new Date().toISOString() };
      return {
        ...prev,
        assets: prev.assets.map((a) => (a.id === id ? updated : a)),
        activityLogs: appendLog(
          prev.activityLogs,
          'ASSET_UPDATED',
          `Updated ${current.asset_code}`,
          actor,
          current.id,
          current.asset_code
        ),
      };
    });
    return { ok: true };
  }, [canWriteAssets, data.assets]);

  const bulkImportAssets = useCallback(
    (
      rows: Omit<Asset, 'id' | 'asset_number' | 'updated_at'>[],
      actor: string,
      mode: 'append' | 'upsert' = 'upsert'
    ) => {
      if (!canWriteAssets) return { inserted: 0, updated: 0 };
      let inserted = 0;
      let updated = 0;
      setData((prev) => {
        let nextNum = prev.assets.reduce((m, a) => Math.max(m, a.asset_number), 0) + 1;
        const existingByCode = new Map(prev.assets.map((a) => [a.asset_code.toUpperCase(), a]));
        const updatedAssetsMap = new Map<string, Asset>();
        const newAssets: Asset[] = [];
        const nowIso = new Date().toISOString();

        for (const r of rows) {
          let code = r.asset_code.trim().toUpperCase();
          const match = existingByCode.get(code);

          if (mode === 'upsert' && match) {
            updatedAssetsMap.set(match.id, {
              ...match,
              description: r.description || match.description,
              category: r.category || match.category,
              tracking_type: r.tracking_type || match.tracking_type,
              warehouse_id: r.warehouse_id || match.warehouse_id,
              branch: r.branch ?? match.branch,
              department_name: r.department_name ?? match.department_name,
              custodian_name: r.custodian_name ?? match.custodian_name,
              model: r.model ?? match.model,
              brand: r.brand ?? match.brand,
              serial_no: r.serial_no ?? match.serial_no,
              old_code: r.old_code ?? match.old_code,
              quantity: r.quantity || match.quantity,
              status: r.status || match.status,
              po_no: r.po_no ?? match.po_no,
              supplier: r.supplier ?? match.supplier,
              invoice_no: r.invoice_no ?? match.invoice_no,
              purchase_date: r.purchase_date ?? match.purchase_date,
              cost: r.cost ?? match.cost,
              updated_at: nowIso,
            });
            updated++;
            continue;
          }

          if (existingByCode.has(code)) {
            code = `${code}-${nextNum}`;
          }
          const created: Asset = {
            ...r,
            asset_code: code,
            id: uid('ast'),
            asset_number: nextNum++,
            updated_at: nowIso,
          };
          existingByCode.set(code, created);
          newAssets.push(created);
          inserted++;
        }

        const mergedPrev = prev.assets.map((a) => updatedAssetsMap.get(a.id) || a);
        return {
          ...prev,
          assets: [...newAssets, ...mergedPrev],
          activityLogs: appendLog(
            prev.activityLogs,
            'EXCEL_IMPORT',
            `Excel Wizard (${mode}): ${inserted} added, ${updated} updated`,
            actor
          ),
        };
      });
      return { inserted, updated };
    },
    [canWriteAssets]
  );

  const createTransfer = useCallback(
    (input: {
      assetIds: string[];
      toWarehouseId: string;
      quantity?: number;
      vehicleOrDriver?: string;
      notes?: string;
      actor: string;
    }): { ok: boolean; created: number; error?: string } => {
      if (!canManageTransfers) {
        return { ok: false, created: 0, error: 'Insufficient role to create transfers.' };
      }
      const destWh = data.warehouses.find((w) => w.id === input.toWarehouseId);
      if (!destWh || !destWh.is_active) {
        return { ok: false, created: 0, error: 'Destination warehouse is missing or inactive.' };
      }

      const eligible: { asset: Asset; qty: number }[] = [];
      for (const aid of input.assetIds) {
        const asset = data.assets.find((a) => a.id === aid);
        if (!asset) continue;
        if (asset.warehouse_id === input.toWarehouseId) {
          return { ok: false, created: 0, error: `${asset.asset_code} is already at destination ${destWh.code}.` };
        }
        if (asset.status === 'DISPOSED' || asset.status === 'IN_TRANSIT' || asset.status === 'UNDER_MAINTENANCE') {
          return { ok: false, created: 0, error: `${asset.asset_code} cannot be transferred while ${asset.status}.` };
        }
        if (!canAccessWarehouse(asset.warehouse_id)) {
          return { ok: false, created: 0, error: `No warehouse scope access for ${asset.asset_code}.` };
        }
        const openTransfers = data.transfers.filter(
          (t) => t.asset_id === asset.id && (t.status === 'requested' || t.status === 'in_transit')
        );
        if (asset.tracking_type === 'serialized' && openTransfers.length > 0) {
          return { ok: false, created: 0, error: `${asset.asset_code} already has an open transfer.` };
        }
        const reservedBulkQty = openTransfers.reduce((s, t) => s + t.quantity, 0);
        const availBulk = asset.quantity - reservedBulkQty;
        const reqQty = asset.tracking_type === 'bulk' ? Math.max(1, input.quantity || 1) : 1;
        if (asset.tracking_type === 'bulk' && reqQty > availBulk) {
          return {
            ok: false,
            created: 0,
            error: `Insufficient available quantity for ${asset.asset_code} (available ${availBulk}, requested ${reqQty}).`,
          };
        }
        eligible.push({ asset, qty: reqQty });
      }

      if (eligible.length === 0) {
        return { ok: false, created: 0, error: 'No eligible assets selected for transfer.' };
      }

      setData((prev) => {
        const newTransfers: AssetTransfer[] = [];
        let logs = prev.activityLogs;
        const baseSeq = prev.transfers.length + 43;
        eligible.forEach(({ asset, qty }, idx) => {
          const trfNo = `TRF-2026-${String(baseSeq + idx).padStart(4, '0')}`;
          newTransfers.push({
            id: uid('trf'),
            transfer_no: trfNo,
            asset_id: asset.id,
            asset_code: asset.asset_code,
            asset_description: asset.description,
            tracking_type: asset.tracking_type,
            from_warehouse_id: asset.warehouse_id,
            to_warehouse_id: input.toWarehouseId,
            quantity: qty,
            status: 'requested',
            pre_transfer_status: asset.status,
            requested_by: input.actor,
            requested_at: new Date().toISOString(),
            approved_by: null,
            approved_at: null,
            dispatched_by: null,
            dispatched_at: null,
            received_by: null,
            received_at: null,
            received_qty: null,
            transit_variance_qty: null,
            vehicle_or_driver: input.vehicleOrDriver || null,
            notes: input.notes || null,
          });
          logs = appendLog(
            logs,
            'TRANSFER_REQUESTED',
            `Requested transfer ${trfNo} for ${asset.asset_code} (qty ${qty})`,
            input.actor,
            asset.id,
            asset.asset_code
          );
        });
        return { ...prev, transfers: [...newTransfers, ...prev.transfers], activityLogs: logs };
      });
      return { ok: true, created: eligible.length };
    },
    [canManageTransfers, canAccessWarehouse, data.warehouses, data.assets, data.transfers]
  );

  const bulkUpdateAssetStatus = useCallback(
    (
      assetIds: string[],
      status: AssetStatus,
      actor: string
    ): { ok: boolean; updated: number; skipped: number; error?: string } => {
      if (!canWriteAssets) {
        return { ok: false, updated: 0, skipped: assetIds.length, error: 'Insufficient role to update asset status.' };
      }
      if (status === 'DISPOSED' || status === 'IN_TRANSIT' || status === 'UNDER_MAINTENANCE') {
        return {
          ok: false,
          updated: 0,
          skipped: assetIds.length,
          error: `Bulk status cannot set ${status}; use the dedicated Disposal, Transfer, or Maintenance workflow.`,
        };
      }
      let updatedCount = 0;
      let skippedCount = 0;
      const idSet = new Set(assetIds);
      const nowIso = new Date().toISOString();
      setData((prev) => {
        const nextAssets = prev.assets.map((a) => {
          if (!idSet.has(a.id)) return a;
          if (a.status === 'DISPOSED' || a.status === 'IN_TRANSIT' || a.status === 'UNDER_MAINTENANCE') {
            skippedCount++;
            return a;
          }
          updatedCount++;
          return { ...a, status, updated_at: nowIso };
        });
        return {
          ...prev,
          assets: nextAssets,
          activityLogs:
            updatedCount > 0
              ? appendLog(
                  prev.activityLogs,
                  'BULK_STATUS_UPDATE',
                  `Updated status to ${status} for ${updatedCount} assets`,
                  actor,
                  null,
                  null,
                  [{ field: 'Status', before: 'Multiple', after: status }]
                )
              : prev.activityLogs,
        };
      });
      return { ok: true, updated: updatedCount, skipped: skippedCount };
    },
    [canWriteAssets]
  );

  const disposeAsset = useCallback(
    (input: {
      assetId: string;
      reason: string;
      proceedsSar: number;
      nbvAtDisposal: number;
      actor: string;
    }): ActionResult => {
      if (!canWriteAssets) return { ok: false, error: 'Insufficient role to dispose assets.' };
      const asset = data.assets.find((a) => a.id === input.assetId);
      if (!asset) return { ok: false, error: 'Asset not found.' };
      if (asset.status === 'DISPOSED') return { ok: false, error: `${asset.asset_code} is already DISPOSED.` };
      if (asset.status === 'IN_TRANSIT' || asset.status === 'UNDER_MAINTENANCE') {
        return { ok: false, error: `Cannot dispose ${asset.asset_code} while ${asset.status}.` };
      }
      const hasOpenTrf = data.transfers.some(
        (t) => t.asset_id === asset.id && (t.status === 'requested' || t.status === 'in_transit')
      );
      if (hasOpenTrf) return { ok: false, error: `Cannot dispose ${asset.asset_code}: open transfer exists.` };
      const hasOpenWo = data.maintenanceOrders.some(
        (w) => w.asset_id === asset.id && (w.status === 'open' || w.status === 'in_progress')
      );
      if (hasOpenWo) return { ok: false, error: `Cannot dispose ${asset.asset_code}: open work order exists.` };

      const disposalDate = new Date().toISOString().slice(0, 10);
      setData((prev) => {
        const current = prev.assets.find((a) => a.id === input.assetId);
        if (!current || current.status === 'DISPOSED') return prev;
        const gainLoss = Math.round((input.proceedsSar - input.nbvAtDisposal) * 100) / 100;
        const noteLine = `Disposed (${disposalDate}): ${input.reason} | Proceeds: ${input.proceedsSar} SAR | Gain/Loss vs NBV: ${gainLoss} SAR`;
        return {
          ...prev,
          assets: prev.assets.map((a) =>
            a.id === input.assetId
              ? {
                  ...a,
                  status: 'DISPOSED',
                  current_custodian_id: null,
                  custodian_name: null,
                  disposal_date: disposalDate,
                  disposal_proceeds_sar: input.proceedsSar,
                  nbv_at_disposal_sar: input.nbvAtDisposal,
                  notes: a.notes ? `${a.notes}; ${noteLine}` : noteLine,
                  updated_at: new Date().toISOString(),
                }
              : a
          ),
          activityLogs: appendLog(
            prev.activityLogs,
            'ASSET_DISPOSED',
            `Disposed ${current.asset_code} (${input.reason})`,
            input.actor,
            current.id,
            current.asset_code,
            [
              { field: 'Status', before: current.status, after: 'DISPOSED' },
              { field: 'Proceeds', before: `${input.nbvAtDisposal} NBV`, after: `${input.proceedsSar} SAR` },
            ]
          ),
        };
      });
      return { ok: true };
    },
    [canWriteAssets, data.assets, data.transfers, data.maintenanceOrders]
  );

  const dispatchTransfer = useCallback(
    (transferId: string, actor: string): ActionResult => {
      if (!canManageTransfers) return { ok: false, error: 'Insufficient role to dispatch transfers.' };
      const trf = data.transfers.find((t) => t.id === transferId);
      if (!trf || trf.status !== 'requested') return { ok: false, error: 'Transfer is not in requested state.' };
      if (!canAccessWarehouse(trf.from_warehouse_id)) {
        return { ok: false, error: 'You do not have warehouse scope to dispatch from this site.' };
      }
      const asset = data.assets.find((a) => a.id === trf.asset_id);
      if (!asset) return { ok: false, error: 'Source asset not found.' };

      const gov = data.governanceSettings || DEFAULT_GOVERNANCE_SETTINGS;
      const assetVal = Number(asset.cost || 0);
      const needsApproval = gov.require_transfer_approval || assetVal >= gov.transfer_approval_threshold_sar;
      if (needsApproval && !trf.approved_by) {
        return { ok: false, error: `Transfer ${trf.transfer_no} requires manager approval before dispatch.` };
      }
      if (gov.enforce_maker_checker && trf.requested_by === actor && !isAdmin) {
        return { ok: false, error: 'Maker-Checker: requestor cannot dispatch their own transfer.' };
      }
      if (asset.tracking_type === 'bulk' && asset.quantity < trf.quantity) {
        return { ok: false, error: `Insufficient bulk quantity at origin (${asset.quantity} < ${trf.quantity}).` };
      }

      setData((prev) => {
        const curTrf = prev.transfers.find((t) => t.id === transferId);
        if (!curTrf || curTrf.status !== 'requested') return prev;
        const nowIso = new Date().toISOString();
        return {
          ...prev,
          transfers: prev.transfers.map((t) =>
            t.id === transferId
              ? { ...t, status: 'in_transit', dispatched_by: actor, dispatched_at: nowIso }
              : t
          ),
          assets: prev.assets.map((a) => {
            if (a.id !== curTrf.asset_id) return a;
            if (a.tracking_type === 'serialized') {
              return { ...a, status: 'IN_TRANSIT', updated_at: nowIso };
            }
            return { ...a, quantity: Math.max(0, a.quantity - curTrf.quantity), updated_at: nowIso };
          }),
          activityLogs: appendLog(
            prev.activityLogs,
            'TRANSFER_DISPATCHED',
            `Dispatched ${curTrf.transfer_no} (${curTrf.asset_code}, qty ${curTrf.quantity})`,
            actor,
            curTrf.asset_id,
            curTrf.asset_code,
            [{ field: 'Status', before: asset.status, after: 'IN_TRANSIT' }]
          ),
        };
      });
      return { ok: true };
    },
    [canManageTransfers, canAccessWarehouse, isAdmin, data.transfers, data.assets, data.governanceSettings]
  );

  const receiveTransfer = useCallback(
    (
      transferId: string,
      actor: string,
      options?: { arrivalCondition?: 'GOOD' | 'DAMAGED'; receivedQty?: number }
    ): { ok: boolean; error?: string; damagedAssetId?: string } => {
      if (!canManageTransfers) return { ok: false, error: 'Insufficient role to receive transfers.' };
      const trf = data.transfers.find((t) => t.id === transferId);
      if (!trf || trf.status !== 'in_transit') return { ok: false, error: 'Transfer is not in transit.' };
      if (!canAccessWarehouse(trf.to_warehouse_id)) {
        return { ok: false, error: 'You do not have warehouse scope to receive at the destination site.' };
      }
      const gov = data.governanceSettings || DEFAULT_GOVERNANCE_SETTINGS;
      if (gov.enforce_maker_checker && trf.dispatched_by && trf.dispatched_by === actor && !isAdmin) {
        return { ok: false, error: 'Maker-Checker: dispatcher cannot confirm receipt at destination.' };
      }
      const qtyToReceive = options?.receivedQty !== undefined ? options.receivedQty : trf.quantity;
      if (qtyToReceive <= 0 || qtyToReceive > trf.quantity) {
        return { ok: false, error: `Received quantity must be between 1 and ${trf.quantity}.` };
      }

      const isDamaged = options?.arrivalCondition === 'DAMAGED';
      const targetStatus: AssetStatus = isDamaged ? 'DAMAGED' : 'WORKING';
      const transitVariance = Math.max(0, trf.quantity - qtyToReceive);
      let out: { ok: boolean; error?: string; damagedAssetId?: string } = {
        ok: true,
        ...(isDamaged ? { damagedAssetId: trf.asset_id } : {}),
      };

      setData((prev) => {
        const curTrf = prev.transfers.find((t) => t.id === transferId);
        if (!curTrf || curTrf.status !== 'in_transit') return prev;
        const nowIso = new Date().toISOString();
        const fromCode = prev.warehouses.find((w) => w.id === curTrf.from_warehouse_id)?.code || curTrf.from_warehouse_id;
        const toCode = prev.warehouses.find((w) => w.id === curTrf.to_warehouse_id)?.code || curTrf.to_warehouse_id;

        let nextAssets = [...prev.assets];
        const sourceAsset = nextAssets.find((a) => a.id === curTrf.asset_id);
        if (sourceAsset) {
          if (sourceAsset.tracking_type === 'serialized') {
            nextAssets = nextAssets.map((a) =>
              a.id === curTrf.asset_id
                ? { ...a, warehouse_id: curTrf.to_warehouse_id, status: targetStatus, updated_at: nowIso }
                : a
            );
          } else {
            // Bulk transfer: if dispatched_by is set, origin was already decremented by curTrf.quantity at dispatch.
            // If legacy seed transfer had no pre-decrement, decrement origin now by curTrf.quantity.
            const alreadyDecremented = Boolean(curTrf.dispatched_by);
            const totalBeforeSplit = alreadyDecremented
              ? sourceAsset.quantity + curTrf.quantity
              : sourceAsset.quantity;
            const remainingAtOrigin = alreadyDecremented
              ? sourceAsset.quantity
              : Math.max(0, sourceAsset.quantity - curTrf.quantity);

            const origCost = Number(sourceAsset.cost || 0);
            const origSalvage = Number(sourceAsset.salvage_value || 0);
            const ratio = totalBeforeSplit > 0 ? qtyToReceive / totalBeforeSplit : 0;
            const childCost = sourceAsset.cost !== null ? Math.round(origCost * ratio * 100) / 100 : null;
            const parentCost = sourceAsset.cost !== null ? Math.round((origCost - (childCost || 0)) * 100) / 100 : null;
            const childSalvage = Math.round(origSalvage * ratio * 100) / 100;
            const parentSalvage = Math.round((origSalvage - childSalvage) * 100) / 100;

            if (remainingAtOrigin === 0 && transitVariance === 0) {
              // Full lot moved to destination
              nextAssets = nextAssets.map((a) =>
                a.id === sourceAsset.id
                  ? { ...a, warehouse_id: curTrf.to_warehouse_id, quantity: qtyToReceive, status: targetStatus, updated_at: nowIso }
                  : a
              );
            } else {
              nextAssets = nextAssets.map((a) =>
                a.id === sourceAsset.id
                  ? {
                      ...a,
                      quantity: remainingAtOrigin,
                      cost: parentCost,
                      salvage_value: parentSalvage,
                      updated_at: nowIso,
                    }
                  : a
              );
              const nextNum = nextAssets.reduce((m, a) => Math.max(m, a.asset_number), 0) + 1;
              nextAssets.unshift({
                ...sourceAsset,
                id: uid('ast'),
                asset_number: nextNum,
                asset_code: `${sourceAsset.asset_code}-T${nextNum}`,
                warehouse_id: curTrf.to_warehouse_id,
                quantity: qtyToReceive,
                cost: childCost,
                salvage_value: childSalvage,
                status: targetStatus,
                updated_at: nowIso,
              });
            }
          }
        }

        let nextLogs = appendLog(
          prev.activityLogs,
          'TRANSFER_RECEIVED',
          `Received ${curTrf.transfer_no} (${curTrf.asset_code}, qty ${qtyToReceive}/${curTrf.quantity}) — ${isDamaged ? 'Damaged in Transit' : 'Good Condition'}`,
          actor,
          curTrf.asset_id,
          curTrf.asset_code,
          [
            { field: 'Site', before: fromCode, after: toCode },
            { field: 'Status', before: 'IN_TRANSIT', after: targetStatus },
          ]
        );
        if (transitVariance > 0) {
          nextLogs = appendLog(
            nextLogs,
            'TRANSFER_SHORT_RECEIPT',
            `Short receipt on ${curTrf.transfer_no}: ${transitVariance} unit(s) missing in transit`,
            actor,
            curTrf.asset_id,
            curTrf.asset_code
          );
        }

        return {
          ...prev,
          transfers: prev.transfers.map((t) =>
            t.id === transferId
              ? {
                  ...t,
                  status: 'received',
                  received_by: actor,
                  received_at: nowIso,
                  received_qty: qtyToReceive,
                  transit_variance_qty: transitVariance,
                }
              : t
          ),
          assets: nextAssets,
          activityLogs: nextLogs,
        };
      });
      return out;
    },
    [canManageTransfers, canAccessWarehouse, isAdmin, data.transfers, data.governanceSettings]
  );

  const cancelTransfer = useCallback(
    (transferId: string, actor: string): ActionResult => {
      if (!canManageTransfers) return { ok: false, error: 'Insufficient role to cancel transfers.' };
      const trf = data.transfers.find((t) => t.id === transferId);
      if (!trf || (trf.status !== 'requested' && trf.status !== 'in_transit')) {
        return { ok: false, error: 'Only requested or in-transit transfers can be cancelled.' };
      }
      if (trf.status === 'in_transit' && !canApproveRequests) {
        return { ok: false, error: 'Only Admin or Warehouse Manager can cancel an in-transit transfer.' };
      }

      setData((prev) => {
        const curTrf = prev.transfers.find((t) => t.id === transferId);
        if (!curTrf || (curTrf.status !== 'requested' && curTrf.status !== 'in_transit')) return prev;
        const wasInTransit = curTrf.status === 'in_transit';
        const otherInTransit = prev.transfers.some(
          (t) => t.id !== transferId && t.asset_id === curTrf.asset_id && t.status === 'in_transit'
        );
        const nowIso = new Date().toISOString();

        return {
          ...prev,
          transfers: prev.transfers.map((t) => (t.id === transferId ? { ...t, status: 'cancelled' } : t)),
          assets: prev.assets.map((a) => {
            if (a.id !== curTrf.asset_id) return a;
            if (wasInTransit && a.tracking_type === 'serialized' && !otherInTransit && a.status === 'IN_TRANSIT') {
              return { ...a, status: curTrf.pre_transfer_status || 'WORKING', updated_at: nowIso };
            }
            if (wasInTransit && a.tracking_type === 'bulk' && curTrf.dispatched_by) {
              return { ...a, quantity: a.quantity + curTrf.quantity, updated_at: nowIso };
            }
            return a;
          }),
          activityLogs: appendLog(
            prev.activityLogs,
            'TRANSFER_CANCELLED',
            `Cancelled transfer ${curTrf.transfer_no}`,
            actor,
            curTrf.asset_id,
            curTrf.asset_code
          ),
        };
      });
      return { ok: true };
    },
    [canManageTransfers, canApproveRequests, data.transfers]
  );

  const recordHandover = useCallback(
    (input: {
      assetId: string;
      actionType: 'handover' | 'takeover' | 'reassignment';
      toUserId: string | null;
      toUserName: string | null;
      departmentName: string | null;
      conditionAtHandover: AssetStatus;
      signatureDataUrl: string | null;
      remarks: string;
      actor: string;
    }) => {
      if (!canManageTransfers) return null;
      const target = data.assets.find((a) => a.id === input.assetId);
      if (
        !target ||
        target.status === 'DISPOSED' ||
        target.status === 'IN_TRANSIT' ||
        target.status === 'UNDER_MAINTENANCE'
      ) {
        return null;
      }
      if (input.conditionAtHandover === 'DISPOSED' || input.conditionAtHandover === 'IN_TRANSIT' || input.conditionAtHandover === 'UNDER_MAINTENANCE') {
        return null;
      }
      let created: AssetHandover | null = null;
      setData((prev) => {
        const asset = prev.assets.find((a) => a.id === input.assetId);
        if (!asset || asset.status === 'DISPOSED' || asset.status === 'IN_TRANSIT' || asset.status === 'UNDER_MAINTENANCE') {
          return prev;
        }
        const hoNo = `HO-2026-${String(prev.handovers.length + 119).padStart(4, '0')}`;
        const nowIso = new Date().toISOString();
        created = {
          id: uid('ho'),
          handover_no: hoNo,
          asset_id: asset.id,
          asset_code: asset.asset_code,
          asset_description: asset.description,
          action_type: input.actionType,
          from_user_name: asset.custodian_name || 'Site Store',
          to_user_id: input.toUserId,
          to_user_name: input.actionType === 'takeover' ? 'Site Store (Returned)' : input.toUserName,
          department_name: input.departmentName || asset.department_name || 'Operations',
          warehouse_id: asset.warehouse_id,
          handover_date: nowIso.slice(0, 10),
          condition_at_handover: input.conditionAtHandover,
          signature_data_url: input.signatureDataUrl,
          remarks: input.remarks || null,
          created_by: input.actor,
        };

        return {
          ...prev,
          handovers: [created, ...prev.handovers],
          assets: prev.assets.map((a) =>
            a.id === asset.id
              ? {
                  ...a,
                  current_custodian_id: input.actionType === 'takeover' ? null : input.toUserId,
                  custodian_name: input.actionType === 'takeover' ? null : input.toUserName,
                  department_name: input.departmentName || a.department_name,
                  status: input.conditionAtHandover,
                  last_handover_at: input.actionType !== 'takeover' ? nowIso : a.last_handover_at,
                  last_takeover_at: input.actionType === 'takeover' ? nowIso : a.last_takeover_at,
                  updated_at: nowIso,
                }
              : a
          ),
          activityLogs: appendLog(
            prev.activityLogs,
            input.actionType.toUpperCase(),
            `Recorded ${input.actionType} ${hoNo} for ${asset.asset_code}`,
            input.actor,
            asset.id,
            asset.asset_code
          ),
        };
      });
      return created;
    },
    [canManageTransfers, data.assets]
  );

  const recordBatchHandover = useCallback(
    (input: {
      assetIds: string[];
      actionType: 'handover' | 'takeover' | 'reassignment';
      toUserId: string | null;
      toUserName: string | null;
      departmentName: string | null;
      conditionAtHandover: AssetStatus;
      signatureDataUrl: string | null;
      remarks: string;
      actor: string;
    }): AssetHandover[] => {
      if (!canManageTransfers) return [];
      if (input.conditionAtHandover === 'DISPOSED' || input.conditionAtHandover === 'IN_TRANSIT' || input.conditionAtHandover === 'UNDER_MAINTENANCE') {
        return [];
      }
      const createdList: AssetHandover[] = [];
      setData((prev) => {
        const targetSet = new Set(input.assetIds);
        const targetAssets = prev.assets.filter(
          (a) =>
            targetSet.has(a.id) &&
            a.status !== 'DISPOSED' &&
            a.status !== 'IN_TRANSIT' &&
            a.status !== 'UNDER_MAINTENANCE'
        );
        if (targetAssets.length === 0) return prev;
        const eligibleIds = new Set(targetAssets.map((a) => a.id));

        const baseNo = `HO-2026-${String(prev.handovers.length + 119).padStart(4, '0')}`;
        const nowIso = new Date().toISOString();

        targetAssets.forEach((asset, idx) => {
          const rowNo = targetAssets.length === 1 ? baseNo : `${baseNo}-${idx + 1}`;
          createdList.push({
            id: uid('ho'),
            handover_no: rowNo,
            asset_id: asset.id,
            asset_code: asset.asset_code,
            asset_description: asset.description,
            action_type: input.actionType,
            from_user_name: asset.custodian_name || 'Site Store',
            to_user_id: input.toUserId,
            to_user_name: input.actionType === 'takeover' ? 'Site Store (Returned)' : input.toUserName,
            department_name: input.departmentName || asset.department_name || 'Operations',
            warehouse_id: asset.warehouse_id,
            handover_date: nowIso.slice(0, 10),
            condition_at_handover: input.conditionAtHandover,
            signature_data_url: input.signatureDataUrl,
            remarks: input.remarks || null,
            created_by: input.actor,
          });
        });

        return {
          ...prev,
          handovers: [...createdList, ...prev.handovers],
          assets: prev.assets.map((a) =>
            eligibleIds.has(a.id)
              ? {
                  ...a,
                  current_custodian_id: input.actionType === 'takeover' ? null : input.toUserId,
                  custodian_name: input.actionType === 'takeover' ? null : input.toUserName,
                  department_name: input.departmentName || a.department_name,
                  status: input.conditionAtHandover,
                  last_handover_at: input.actionType !== 'takeover' ? nowIso : a.last_handover_at,
                  last_takeover_at: input.actionType === 'takeover' ? nowIso : a.last_takeover_at,
                  updated_at: nowIso,
                }
              : a
          ),
          activityLogs: appendLog(
            prev.activityLogs,
            input.actionType.toUpperCase(),
            `Recorded batch ${input.actionType} ${baseNo} for ${createdList.length} asset(s)`,
            input.actor
          ),
        };
      });
      return createdList;
    },
    [canManageTransfers]
  );

  const createMaintenanceOrder = useCallback(
    (input: {
      assetId: string;
      orderType: MaintenanceOrder['order_type'];
      priority: MaintenanceOrder['priority'];
      reportedIssue: string;
      assignedTo: string;
      actor: string;
    }): ActionResult => {
      if (!canManageMaintenance) return { ok: false, error: 'Insufficient role to open maintenance orders.' };
      const asset = data.assets.find((a) => a.id === input.assetId);
      if (!asset) return { ok: false, error: 'Asset not found.' };
      if (asset.status === 'DISPOSED' || asset.status === 'IN_TRANSIT') {
        return { ok: false, error: `Cannot open work order for ${asset.asset_code} while ${asset.status}.` };
      }
      const hasOpenWo = data.maintenanceOrders.some(
        (w) => w.asset_id === asset.id && (w.status === 'open' || w.status === 'in_progress')
      );
      if (hasOpenWo) {
        return { ok: false, error: `${asset.asset_code} already has an open or in-progress work order.` };
      }

      setData((prev) => {
        const curAsset = prev.assets.find((a) => a.id === input.assetId);
        if (!curAsset) return prev;
        const woNo = `WO-2026-${String(prev.maintenanceOrders.length + 90).padStart(4, '0')}`;
        const wo: MaintenanceOrder = {
          id: uid('wo'),
          order_no: woNo,
          asset_id: curAsset.id,
          asset_code: curAsset.asset_code,
          asset_description: curAsset.description,
          warehouse_id: curAsset.warehouse_id,
          order_type: input.orderType,
          priority: input.priority,
          status: 'open',
          reported_issue: input.reportedIssue,
          assigned_to: input.assignedTo || 'Workshop Team',
          parts_cost: 0,
          labor_cost: 0,
          opened_at: new Date().toISOString(),
          completed_at: null,
          cancelled_at: null,
          cancelled_by: null,
          resolution_notes: null,
        };
        return {
          ...prev,
          maintenanceOrders: [wo, ...prev.maintenanceOrders],
          assets: prev.assets.map((a) =>
            a.id === curAsset.id ? { ...a, status: 'UNDER_MAINTENANCE', updated_at: new Date().toISOString() } : a
          ),
          activityLogs: appendLog(
            prev.activityLogs,
            'MAINTENANCE_OPENED',
            `Opened ${woNo} for ${curAsset.asset_code}: ${input.reportedIssue}`,
            input.actor,
            curAsset.id,
            curAsset.asset_code
          ),
        };
      });
      return { ok: true };
    },
    [canManageMaintenance, data.assets, data.maintenanceOrders]
  );

  const bulkClearCustodian = useCallback(
    (input: {
      custodianName: string;
      assetIds: string[];
      signatureDataUrl: string | null;
      remarks: string;
      actor: string;
    }) => {
      const hoNo = `CLR-2026-${String(Date.now()).slice(-4)}`;
      if (!canManageTransfers) return { handoverNo: hoNo, clearedAssets: [], skippedCount: input.assetIds.length };
      let clearedAssets: Asset[] = [];
      let skippedCount = 0;
      setData((prev) => {
        const idSet = new Set(input.assetIds);
        const nowIso = new Date().toISOString();
        const selected = prev.assets.filter((a) => idSet.has(a.id));
        clearedAssets = selected.filter(
          (a) => a.status !== 'DISPOSED' && a.status !== 'IN_TRANSIT' && a.status !== 'UNDER_MAINTENANCE'
        );
        skippedCount = selected.length - clearedAssets.length;
        const clearedIds = new Set(clearedAssets.map((a) => a.id));

        const newHandovers: AssetHandover[] = clearedAssets.map((a, idx) => ({
          id: uid('ho'),
          handover_no: `${hoNo}-${idx + 1}`,
          asset_id: a.id,
          asset_code: a.asset_code,
          asset_description: a.description,
          action_type: 'takeover',
          from_user_name: input.custodianName,
          to_user_id: null,
          to_user_name: 'Site Store (Cleared)',
          department_name: a.department_name || 'Operations',
          warehouse_id: a.warehouse_id,
          handover_date: nowIso.slice(0, 10),
          condition_at_handover: a.status,
          signature_data_url: input.signatureDataUrl,
          remarks: input.remarks || `Consolidated clearance ${hoNo}`,
          created_by: input.actor,
        }));

        return {
          ...prev,
          handovers: [...newHandovers, ...prev.handovers],
          assets: prev.assets.map((a) =>
            clearedIds.has(a.id)
              ? {
                  ...a,
                  current_custodian_id: null,
                  custodian_name: null,
                  last_takeover_at: nowIso,
                  updated_at: nowIso,
                }
              : a
          ),
          activityLogs: appendLog(
            prev.activityLogs,
            'CUSTODIAN_CLEARED',
            `Cleared ${clearedAssets.length} assets from ${input.custodianName} (${hoNo})`,
            input.actor,
            null,
            null,
            [{ field: 'Custodian', before: input.custodianName, after: `Cleared ${clearedAssets.length}` }]
          ),
        };
      });
      return { handoverNo: hoNo, clearedAssets, skippedCount };
    },
    [canManageTransfers]
  );

  const startMaintenanceOrder = useCallback(
    (orderId: string, actor: string): ActionResult => {
      if (!canManageMaintenance) return { ok: false, error: 'Insufficient role to start maintenance orders.' };
      const wo = data.maintenanceOrders.find((o) => o.id === orderId);
      if (!wo || wo.status !== 'open') {
        return { ok: false, error: 'Only open work orders can be started.' };
      }
      setData((prev) => {
        const curWo = prev.maintenanceOrders.find((o) => o.id === orderId);
        if (!curWo || curWo.status !== 'open') return prev;
        return {
          ...prev,
          maintenanceOrders: prev.maintenanceOrders.map((o) =>
            o.id === orderId ? { ...o, status: 'in_progress' } : o
          ),
          activityLogs: appendLog(
            prev.activityLogs,
            'MAINTENANCE_STARTED',
            `Started work on ${curWo.order_no} (${curWo.asset_code})`,
            actor,
            curWo.asset_id,
            curWo.asset_code
          ),
        };
      });
      return { ok: true };
    },
    [canManageMaintenance, data.maintenanceOrders]
  );

  const cancelMaintenanceOrder = useCallback(
    (orderId: string, reason: string, actor: string): ActionResult => {
      if (!canManageMaintenance) return { ok: false, error: 'Insufficient role to cancel maintenance orders.' };
      const wo = data.maintenanceOrders.find((o) => o.id === orderId);
      if (!wo || (wo.status !== 'open' && wo.status !== 'in_progress')) {
        return { ok: false, error: 'Only open or in-progress work orders can be cancelled.' };
      }
      setData((prev) => {
        const curWo = prev.maintenanceOrders.find((o) => o.id === orderId);
        if (!curWo || (curWo.status !== 'open' && curWo.status !== 'in_progress')) return prev;
        const nowIso = new Date().toISOString();
        const otherOpenWo = prev.maintenanceOrders.some(
          (o) => o.id !== orderId && o.asset_id === curWo.asset_id && (o.status === 'open' || o.status === 'in_progress')
        );
        return {
          ...prev,
          maintenanceOrders: prev.maintenanceOrders.map((o) =>
            o.id === orderId
              ? { ...o, status: 'cancelled', cancelled_at: nowIso, cancelled_by: actor, resolution_notes: reason || o.resolution_notes }
              : o
          ),
          assets: prev.assets.map((a) =>
            a.id === curWo.asset_id && a.status === 'UNDER_MAINTENANCE' && !otherOpenWo
              ? { ...a, status: 'WORKING', updated_at: nowIso }
              : a
          ),
          activityLogs: appendLog(
            prev.activityLogs,
            'MAINTENANCE_CANCELLED',
            `Cancelled ${curWo.order_no}${reason ? `: ${reason}` : ''}`,
            actor,
            curWo.asset_id,
            curWo.asset_code
          ),
        };
      });
      return { ok: true };
    },
    [canManageMaintenance, data.maintenanceOrders]
  );

  const completeMaintenanceOrder = useCallback(
    (
      orderId: string,
      partsCost: number,
      laborCost: number,
      resolutionNotes: string,
      actor: string,
      usedParts?: { itemId: string; quantity: number }[]
    ): ActionResult => {
      if (!canManageMaintenance) return { ok: false, error: 'Insufficient role to complete maintenance orders.' };
      const wo = data.maintenanceOrders.find((o) => o.id === orderId);
      if (!wo || (wo.status !== 'open' && wo.status !== 'in_progress')) {
        return { ok: false, error: 'Only open or in-progress work orders can be completed.' };
      }

      // Aggregate usedParts by itemId and verify warehouse stock availability BEFORE mutating
      const aggParts = new Map<string, number>();
      for (const p of usedParts || []) {
        if (p.quantity > 0) {
          aggParts.set(p.itemId, (aggParts.get(p.itemId) || 0) + p.quantity);
        }
      }

      for (const [itemId, qty] of aggParts.entries()) {
        const stk = data.consumableStock.find(
          (s) => s.item_id === itemId && s.warehouse_id === wo.warehouse_id
        );
        const item = data.consumableItems.find((i) => i.id === itemId);
        const avail = stk ? stk.qty_on_hand - stk.qty_reserved : 0;
        if (!stk || avail < qty) {
          return {
            ok: false,
            error: `Insufficient unreserved stock for ${item?.name || itemId} at WO site (need ${qty}, available ${avail}).`,
          };
        }
      }

      setData((prev) => {
        const curWo = prev.maintenanceOrders.find((o) => o.id === orderId);
        if (!curWo || (curWo.status !== 'open' && curWo.status !== 'in_progress')) return prev;
        const nowIso = new Date().toISOString();

        let nextStock = [...prev.consumableStock];
        let nextMirs = [...prev.mirs];
        let nextLedger = prev.stockLedger || [];
        let autoPartsValue = 0;

        if (aggParts.size > 0) {
          const woMirNo = `MIR-${curWo.order_no}`;
          const mirLines = Array.from(aggParts.entries()).map(([itemId, quantity]) => {
            const item = prev.consumableItems.find((i) => i.id === itemId);
            autoPartsValue += (item?.unit_cost || 0) * quantity;
            const stkIdx = nextStock.findIndex(
              (s) => s.item_id === itemId && s.warehouse_id === curWo.warehouse_id
            );
            let balAfter = 0;
            if (stkIdx >= 0) {
              balAfter = nextStock[stkIdx].qty_on_hand - quantity;
              nextStock[stkIdx] = {
                ...nextStock[stkIdx],
                qty_on_hand: balAfter,
                updated_at: nowIso,
              };
            }
            nextLedger = appendStockLedger(nextLedger, {
              warehouse_id: curWo.warehouse_id,
              item_id: itemId,
              sku: item?.sku || 'SKU',
              item_name: item?.name || 'Spare Part',
              transaction_type: 'MIR_OUT',
              ref_no: woMirNo,
              delta_qty: -quantity,
              balance_after: balAfter,
              unit_cost: item?.unit_cost || 0,
              performed_by: actor,
              created_at: nowIso,
              notes: `CMMS WO ${curWo.order_no} (${curWo.asset_code})`,
            });
            return {
              id: uid('mirl'),
              item_id: itemId,
              sku: item?.sku || 'SKU',
              item_name: item?.name || 'Spare Part',
              quantity,
            };
          });

          nextMirs.unshift({
            id: uid('mir'),
            mir_no: woMirNo,
            warehouse_id: curWo.warehouse_id,
            department_name: 'Workshop / CMMS',
            requested_by: actor,
            project_ref: curWo.asset_code,
            status: 'issued',
            requested_at: nowIso,
            approved_by: actor,
            approved_at: nowIso,
            issued_by: actor,
            issued_at: nowIso,
            notes: `Auto-issued for ${curWo.order_no}`,
            lines: mirLines,
          });
        }

        const finalPartsCost = Math.round((partsCost + autoPartsValue) * 100) / 100;
        return {
          ...prev,
          maintenanceOrders: prev.maintenanceOrders.map((o) =>
            o.id === orderId
              ? {
                  ...o,
                  status: 'completed',
                  parts_cost: finalPartsCost,
                  labor_cost: laborCost,
                  resolution_notes: resolutionNotes,
                  completed_at: nowIso,
                }
              : o
          ),
          assets: prev.assets.map((a) =>
            a.id === curWo.asset_id && a.status !== 'DISPOSED'
              ? { ...a, status: 'WORKING', updated_at: nowIso }
              : a
          ),
          consumableStock: nextStock,
          mirs: nextMirs,
          stockLedger: nextLedger,
          activityLogs: appendLog(
            prev.activityLogs,
            'MAINTENANCE_COMPLETED',
            `Completed ${curWo.order_no} (${(finalPartsCost + laborCost).toLocaleString()} SAR)${
              aggParts.size > 0 ? ` • ${aggParts.size} spare part(s) deducted` : ''
            }`,
            actor,
            curWo.asset_id,
            curWo.asset_code,
            [{ field: 'Status', before: 'UNDER_MAINTENANCE', after: 'WORKING' }]
          ),
        };
      });
      return { ok: true };
    },
    [canManageMaintenance, data.maintenanceOrders, data.consumableStock, data.consumableItems]
  );

  const generateWoFromSchedule = useCallback((scheduleId: string, actor: string): ActionResult => {
    if (!canManageMaintenance) return { ok: false, error: 'Insufficient role to generate PM work orders.' };
    const sch = data.maintenanceSchedules.find((s) => s.id === scheduleId);
    if (!sch) return { ok: false, error: 'Schedule not found.' };
    const asset = data.assets.find((a) => a.id === sch.asset_id);
    if (!asset || asset.status === 'DISPOSED' || asset.status === 'IN_TRANSIT') {
      return { ok: false, error: `Asset ${sch.asset_code} is not eligible for maintenance.` };
    }
    const hasOpenWo = data.maintenanceOrders.some(
      (w) => w.asset_id === sch.asset_id && (w.status === 'open' || w.status === 'in_progress')
    );
    if (hasOpenWo) {
      return { ok: false, error: `${sch.asset_code} already has an open work order.` };
    }

    setData((prev) => {
      const curSch = prev.maintenanceSchedules.find((s) => s.id === scheduleId);
      if (!curSch) return prev;
      const woNo = `WO-2026-${String(prev.maintenanceOrders.length + 90).padStart(4, '0')}`;
      const wo: MaintenanceOrder = {
        id: uid('wo'),
        order_no: woNo,
        asset_id: curSch.asset_id,
        asset_code: curSch.asset_code,
        asset_description: curSch.asset_description,
        warehouse_id: curSch.warehouse_id,
        order_type: 'preventive',
        priority: 'medium',
        status: 'open',
        reported_issue: `Scheduled PM: ${curSch.task_title}`,
        assigned_to: curSch.assigned_team,
        parts_cost: 0,
        labor_cost: 0,
        opened_at: new Date().toISOString(),
        completed_at: null,
        cancelled_at: null,
        cancelled_by: null,
        resolution_notes: null,
      };
      const nextDue = new Date(Date.now() + curSch.interval_days * 86400000).toISOString().slice(0, 10);
      return {
        ...prev,
        maintenanceOrders: [wo, ...prev.maintenanceOrders],
        maintenanceSchedules: prev.maintenanceSchedules.map((s) =>
          s.id === scheduleId
            ? { ...s, last_performed_at: new Date().toISOString().slice(0, 10), next_due_at: nextDue }
            : s
        ),
        assets: prev.assets.map((a) =>
          a.id === curSch.asset_id ? { ...a, status: 'UNDER_MAINTENANCE', updated_at: new Date().toISOString() } : a
        ),
        activityLogs: appendLog(
          prev.activityLogs,
          'PM_GENERATED',
          `Generated preventive ${woNo} from schedule for ${curSch.asset_code}`,
          actor,
          curSch.asset_id,
          curSch.asset_code
        ),
      };
    });
    return { ok: true };
  }, [canManageMaintenance, data.maintenanceSchedules, data.assets, data.maintenanceOrders]);

  const renewComplianceCert = useCallback(
    (
      assetId: string,
      field: 'istimara_expiry' | 'fahas_expiry' | 'insurance_expiry' | 'third_party_cert_expiry',
      newExpiryDate: string,
      actor: string
    ) => {
      if (!canManageMaintenance) return;
      setData((prev) => {
        const asset = prev.assets.find((a) => a.id === assetId);
        if (!asset) return prev;
        return {
          ...prev,
          assets: prev.assets.map((a) =>
            a.id === assetId ? { ...a, [field]: newExpiryDate, updated_at: new Date().toISOString() } : a
          ),
          activityLogs: appendLog(
            prev.activityLogs,
            'COMPLIANCE_RENEWED',
            `Renewed ${field.replace('_expiry', '')} for ${asset.asset_code} until ${newExpiryDate}`,
            actor,
            asset.id,
            asset.asset_code
          ),
        };
      });
    },
    [canManageMaintenance]
  );

  const upsertComplianceCertificate = useCallback(
    (input: {
      assetId: string;
      certType: AssetCertType;
      certNumber: string;
      issuingBody: string;
      issueDate: string;
      expiryDate: string;
      costSar: number;
      notes?: string;
      actor: string;
    }): ActionResult => {
      if (!canManageMaintenance) {
        return { ok: false, error: 'Insufficient role to manage compliance certificates.' };
      }
      const asset = data.assets.find((a) => a.id === input.assetId);
      if (!asset) return { ok: false, error: 'Asset not found.' };
      if (!input.expiryDate) return { ok: false, error: 'Expiry date is required.' };

      setData((prev) => {
        const cur = prev.assets.find((a) => a.id === input.assetId);
        if (!cur) return prev;
        const nowIso = new Date().toISOString();
        const rec: AssetComplianceRecord = {
          id: uid('cmp'),
          asset_id: cur.id,
          asset_code: cur.asset_code,
          cert_type: input.certType,
          cert_number: input.certNumber.trim() || `CERT-${cur.asset_code}`,
          issuing_body: input.issuingBody.trim() || 'Approved Inspector',
          issue_date: input.issueDate || nowIso.slice(0, 10),
          expiry_date: input.expiryDate,
          cost_sar: Math.max(0, Number(input.costSar) || 0),
          notes: input.notes?.trim() || null,
          recorded_by: input.actor,
          recorded_at: nowIso,
        };

        const prevExpiry =
          input.certType === 'third_party_cert'
            ? cur.third_party_cert_expiry || 'None'
            : input.certType === 'insurance'
            ? cur.insurance_expiry || 'None'
            : 'None';

        const nextAssets =
          input.certType === 'third_party_cert' || input.certType === 'insurance'
            ? prev.assets.map((a) => {
                if (a.id !== cur.id) return a;
                return {
                  ...a,
                  third_party_cert_expiry:
                    input.certType === 'third_party_cert' ? input.expiryDate : a.third_party_cert_expiry,
                  insurance_expiry:
                    input.certType === 'insurance' ? input.expiryDate : a.insurance_expiry,
                  updated_at: nowIso,
                };
              })
            : prev.assets;

        return {
          ...prev,
          assets: nextAssets,
          complianceRecords: [rec, ...(prev.complianceRecords || [])],
          activityLogs: appendLog(
            prev.activityLogs,
            'COMPLIANCE_CERT_RECORDED',
            `Recorded ${input.certType.replace('_', ' ')} ${rec.cert_number} for ${cur.asset_code} (exp ${input.expiryDate})`,
            input.actor,
            cur.id,
            cur.asset_code,
            [{ field: input.certType, before: prevExpiry, after: input.expiryDate }]
          ),
        };
      });
      return { ok: true };
    },
    [canManageMaintenance, data.assets]
  );

  const addSupplier = useCallback((supplier: Omit<Supplier, 'id' | 'code' | 'is_active'>, actor: string) => {
    if (!canManageConsumables) return;
    setData((prev) => {
      const idx = prev.suppliers.length + 1;
      const newSup: Supplier = {
        ...supplier,
        id: uid('sup'),
        code: `SUP-${String(idx).padStart(3, '0')}`,
        is_active: true,
      };
      return {
        ...prev,
        suppliers: [newSup, ...prev.suppliers],
        activityLogs: appendLog(prev.activityLogs, 'SUPPLIER_ADDED', `Added supplier ${newSup.name}`, actor),
      };
    });
  }, [canManageConsumables]);

  const createGrn = useCallback(
    (input: {
      poId?: string | null;
      poNo: string;
      supplierId: string;
      warehouseId: string;
      invoiceNo: string;
      notes: string;
      lines: { itemId: string; quantity: number; unitCost: number; lotNumber?: string | null; expiryDate?: string | null }[];
      postImmediately: boolean;
      actor: string;
    }): ActionResult => {
      if (!canManageConsumables) return { ok: false, error: 'Insufficient role to create GRN.' };
      if (!canAccessWarehouse(input.warehouseId)) return { ok: false, error: 'No warehouse scope access for this site.' };
      const wh = data.warehouses.find((w) => w.id === input.warehouseId);
      if (!wh || !wh.is_active) return { ok: false, error: 'Receiving warehouse is missing or inactive.' };

      const agg = new Map<string, { quantity: number; unitCost: number; lotNumber?: string | null; expiryDate?: string | null }>();
      for (const l of input.lines) {
        if (l.quantity <= 0) continue;
        const prev = agg.get(l.itemId);
        if (prev) {
          const totalQty = prev.quantity + l.quantity;
          const avgCost = (prev.quantity * prev.unitCost + l.quantity * l.unitCost) / totalQty;
          agg.set(l.itemId, {
            quantity: totalQty,
            unitCost: Math.round(avgCost * 100) / 100,
            lotNumber: l.lotNumber ?? prev.lotNumber,
            expiryDate: l.expiryDate ?? prev.expiryDate,
          });
        } else {
          agg.set(l.itemId, {
            quantity: l.quantity,
            unitCost: l.unitCost,
            lotNumber: l.lotNumber ?? null,
            expiryDate: l.expiryDate ?? null,
          });
        }
      }
      if (agg.size === 0) return { ok: false, error: 'GRN must have at least one positive-quantity line.' };

      setData((prev) => {
        const grnNo = `GRN-2026-${String(prev.grns.length + 302).padStart(4, '0')}`;
        const builtLines = Array.from(agg.entries()).map(([itemId, val]) => {
          const item = prev.consumableItems.find((i) => i.id === itemId);
          return {
            id: uid('grnl'),
            item_id: itemId,
            sku: item?.sku || 'SKU',
            item_name: item?.name || 'Consumable',
            quantity: val.quantity,
            unit_cost: val.unitCost,
            lot_number: val.lotNumber ?? null,
            expiry_date: val.expiryDate ?? null,
          };
        });
        const subtotal = Math.round(builtLines.reduce((sum, l) => sum + l.quantity * l.unit_cost, 0) * 100) / 100;
        const vat = Math.round(subtotal * 0.15 * 100) / 100;
        const grandTotal = Math.round((subtotal + vat) * 100) / 100;
        const grn: GoodsReceiptNote = {
          id: uid('grn'),
          grn_no: grnNo,
          po_id: input.poId ?? null,
          po_no: input.poNo,
          supplier_id: input.supplierId,
          warehouse_id: input.warehouseId,
          invoice_no: input.invoiceNo,
          received_by: input.actor,
          received_date: new Date().toISOString().slice(0, 10),
          status: input.postImmediately ? 'posted' : 'draft',
          subtotal_amount: subtotal,
          vat_amount: vat,
          total_amount: grandTotal,
          notes: input.notes || null,
          lines: builtLines,
        };

        let nextStock = [...prev.consumableStock];
        let nextItems = [...prev.consumableItems];
        let nextLedger = prev.stockLedger || [];
        let nextPOs = prev.purchaseOrders || [];
        if (input.postImmediately) {
          const nowIso = new Date().toISOString();
          for (const line of builtLines) {
            const totalExistingQty = nextStock
              .filter((s) => s.item_id === line.item_id)
              .reduce((sum, s) => sum + s.qty_on_hand, 0);
            const itemIdx = nextItems.findIndex((i) => i.id === line.item_id);
            if (itemIdx >= 0 && line.unit_cost > 0) {
              const oldCost = nextItems[itemIdx].unit_cost || 0;
              const newUnitCost =
                totalExistingQty + line.quantity > 0
                  ? Math.round(
                      ((totalExistingQty * oldCost + line.quantity * line.unit_cost) /
                        (totalExistingQty + line.quantity)) *
                        100
                    ) / 100
                  : line.unit_cost;
              nextItems[itemIdx] = { ...nextItems[itemIdx], unit_cost: newUnitCost };
            }

            const existingIdx = nextStock.findIndex(
              (s) => s.item_id === line.item_id && s.warehouse_id === input.warehouseId
            );
            let balAfter = line.quantity;
            if (existingIdx >= 0) {
              balAfter = nextStock[existingIdx].qty_on_hand + line.quantity;
              nextStock[existingIdx] = {
                ...nextStock[existingIdx],
                qty_on_hand: balAfter,
                lot_number: line.lot_number ?? nextStock[existingIdx].lot_number,
                expiry_date: line.expiry_date ?? nextStock[existingIdx].expiry_date,
                updated_at: nowIso,
              };
            } else {
              nextStock.push({
                id: uid('stk'),
                item_id: line.item_id,
                warehouse_id: input.warehouseId,
                qty_on_hand: line.quantity,
                qty_reserved: 0,
                bin_location: 'RCV-01',
                bin_type: 'storage',
                lot_number: line.lot_number ?? null,
                expiry_date: line.expiry_date ?? null,
                updated_at: nowIso,
              });
            }

            nextLedger = appendStockLedger(nextLedger, {
              warehouse_id: input.warehouseId,
              item_id: line.item_id,
              sku: line.sku,
              item_name: line.item_name,
              transaction_type: 'GRN_IN',
              ref_no: grnNo,
              delta_qty: line.quantity,
              balance_after: balAfter,
              unit_cost: line.unit_cost,
              lot_number: line.lot_number ?? null,
              performed_by: input.actor,
              created_at: nowIso,
              notes: input.poNo ? `PO ${input.poNo}` : null,
            });
          }

          if (input.poId) {
            nextPOs = nextPOs.map((po) => {
              if (po.id !== input.poId) return po;
              const updatedPoLines = po.lines.map((pl) => {
                const recLine = builtLines.find((bl) => bl.item_id === pl.item_id);
                if (!recLine) return pl;
                return { ...pl, received_qty: Math.min(pl.ordered_qty, pl.received_qty + recLine.quantity) };
              });
              const allReceived = updatedPoLines.every((pl) => pl.received_qty >= pl.ordered_qty);
              return {
                ...po,
                lines: updatedPoLines,
                status: allReceived ? 'received' : 'partially_received',
              };
            });
          }
        }

        return {
          ...prev,
          grns: [grn, ...prev.grns],
          consumableStock: nextStock,
          consumableItems: nextItems,
          stockLedger: nextLedger,
          purchaseOrders: nextPOs,
          activityLogs: appendLog(
            prev.activityLogs,
            input.postImmediately ? 'GRN_POSTED' : 'GRN_CREATED',
            `${input.postImmediately ? 'Posted' : 'Created'} ${grnNo} (${grandTotal.toLocaleString()} SAR inc. 15% VAT)`,
            input.actor
          ),
        };
      });
      return { ok: true };
    },
    [canManageConsumables, canAccessWarehouse, data.warehouses]
  );

  const postGrn = useCallback((grnId: string, actor: string): ActionResult => {
    if (!canManageConsumables) return { ok: false, error: 'Insufficient role to post GRN.' };
    const target = data.grns.find((g) => g.id === grnId);
    if (!target || target.status !== 'draft') return { ok: false, error: 'GRN is not in draft status.' };
    if (!canAccessWarehouse(target.warehouse_id)) return { ok: false, error: 'No warehouse scope access.' };

    setData((prev) => {
      const grn = prev.grns.find((g) => g.id === grnId);
      if (!grn || grn.status !== 'draft') return prev;
      let nextStock = [...prev.consumableStock];
      let nextItems = [...prev.consumableItems];
      let nextLedger = prev.stockLedger || [];
      let nextPOs = prev.purchaseOrders || [];
      const nowIso = new Date().toISOString();
      for (const line of grn.lines) {
        const totalExistingQty = nextStock
          .filter((s) => s.item_id === line.item_id)
          .reduce((sum, s) => sum + s.qty_on_hand, 0);
        const itemIdx = nextItems.findIndex((i) => i.id === line.item_id);
        if (itemIdx >= 0 && line.unit_cost > 0) {
          const oldCost = nextItems[itemIdx].unit_cost || 0;
          const newUnitCost =
            totalExistingQty + line.quantity > 0
              ? Math.round(
                  ((totalExistingQty * oldCost + line.quantity * line.unit_cost) /
                    (totalExistingQty + line.quantity)) *
                    100
                ) / 100
              : line.unit_cost;
          nextItems[itemIdx] = { ...nextItems[itemIdx], unit_cost: newUnitCost };
        }
        const idx = nextStock.findIndex((s) => s.item_id === line.item_id && s.warehouse_id === grn.warehouse_id);
        let balAfter = line.quantity;
        if (idx >= 0) {
          balAfter = nextStock[idx].qty_on_hand + line.quantity;
          nextStock[idx] = {
            ...nextStock[idx],
            qty_on_hand: balAfter,
            lot_number: line.lot_number ?? nextStock[idx].lot_number,
            expiry_date: line.expiry_date ?? nextStock[idx].expiry_date,
            updated_at: nowIso,
          };
        } else {
          nextStock.push({
            id: uid('stk'),
            item_id: line.item_id,
            warehouse_id: grn.warehouse_id,
            qty_on_hand: line.quantity,
            qty_reserved: 0,
            bin_location: 'RCV-01',
            bin_type: 'storage',
            lot_number: line.lot_number ?? null,
            expiry_date: line.expiry_date ?? null,
            updated_at: nowIso,
          });
        }
        nextLedger = appendStockLedger(nextLedger, {
          warehouse_id: grn.warehouse_id,
          item_id: line.item_id,
          sku: line.sku,
          item_name: line.item_name,
          transaction_type: 'GRN_IN',
          ref_no: grn.grn_no,
          delta_qty: line.quantity,
          balance_after: balAfter,
          unit_cost: line.unit_cost,
          lot_number: line.lot_number ?? null,
          performed_by: actor,
          created_at: nowIso,
          notes: grn.po_no ? `PO ${grn.po_no}` : null,
        });
      }
      if (grn.po_id) {
        nextPOs = nextPOs.map((po) => {
          if (po.id !== grn.po_id) return po;
          const updatedPoLines = po.lines.map((pl) => {
            const recLine = grn.lines.find((bl) => bl.item_id === pl.item_id);
            if (!recLine) return pl;
            return { ...pl, received_qty: Math.min(pl.ordered_qty, pl.received_qty + recLine.quantity) };
          });
          const allReceived = updatedPoLines.every((pl) => pl.received_qty >= pl.ordered_qty);
          return { ...po, lines: updatedPoLines, status: allReceived ? 'received' : 'partially_received' };
        });
      }
      return {
        ...prev,
        grns: prev.grns.map((g) => (g.id === grnId ? { ...g, status: 'posted' } : g)),
        consumableStock: nextStock,
        consumableItems: nextItems,
        stockLedger: nextLedger,
        purchaseOrders: nextPOs,
        activityLogs: appendLog(prev.activityLogs, 'GRN_POSTED', `Posted ${grn.grn_no} to site stock`, actor),
      };
    });
    return { ok: true };
  }, [canManageConsumables, canAccessWarehouse, data.grns]);

  const reverseGrn = useCallback((grnId: string, actor: string): ActionResult => {
    if (!canApproveRequests) return { ok: false, error: 'Only Admin or Warehouse Manager can reverse a posted GRN.' };
    const grn = data.grns.find((g) => g.id === grnId);
    if (!grn || grn.status !== 'posted') return { ok: false, error: 'Only posted GRNs can be reversed.' };
    for (const line of grn.lines) {
      const stk = data.consumableStock.find((s) => s.item_id === line.item_id && s.warehouse_id === grn.warehouse_id);
      const avail = stk ? stk.qty_on_hand - stk.qty_reserved : 0;
      if (!stk || avail < line.quantity) {
        return {
          ok: false,
          error: `Cannot reverse ${grn.grn_no}: ${line.item_name} only has ${avail} unreserved units available (need ${line.quantity}).`,
        };
      }
    }
    setData((prev) => {
      const curGrn = prev.grns.find((g) => g.id === grnId);
      if (!curGrn || curGrn.status !== 'posted') return prev;
      const nowIso = new Date().toISOString();
      let nextLedger = prev.stockLedger || [];
      const nextStock = prev.consumableStock.map((s) => {
        if (s.warehouse_id !== curGrn.warehouse_id) return s;
        const line = curGrn.lines.find((l) => l.item_id === s.item_id);
        if (!line) return s;
        const balAfter = s.qty_on_hand - line.quantity;
        nextLedger = appendStockLedger(nextLedger, {
          warehouse_id: curGrn.warehouse_id,
          item_id: line.item_id,
          sku: line.sku,
          item_name: line.item_name,
          transaction_type: 'GRN_REVERSAL',
          ref_no: curGrn.grn_no,
          delta_qty: -line.quantity,
          balance_after: balAfter,
          unit_cost: line.unit_cost,
          lot_number: line.lot_number ?? null,
          performed_by: actor,
          created_at: nowIso,
          notes: 'GRN Reversed',
        });
        return { ...s, qty_on_hand: balAfter, updated_at: nowIso };
      });
      return {
        ...prev,
        grns: prev.grns.map((g) =>
          g.id === grnId ? { ...g, status: 'reversed', reversed_at: nowIso, reversed_by: actor } : g
        ),
        consumableStock: nextStock,
        stockLedger: nextLedger,
        activityLogs: appendLog(prev.activityLogs, 'GRN_REVERSED', `Reversed ${curGrn.grn_no}`, actor),
      };
    });
    return { ok: true };
  }, [canApproveRequests, data.grns, data.consumableStock]);

  const createMir = useCallback(
    (input: {
      warehouseId: string;
      departmentName: string;
      projectRef: string;
      notes: string;
      lines: { itemId: string; quantity: number }[];
      actor: string;
    }): ActionResult => {
      if (!canManageConsumables) return { ok: false, error: 'Insufficient role to create MIR.' };
      if (!canAccessWarehouse(input.warehouseId)) return { ok: false, error: 'No warehouse scope access.' };
      const wh = data.warehouses.find((w) => w.id === input.warehouseId);
      if (!wh || !wh.is_active) return { ok: false, error: 'Issuing warehouse is missing or inactive.' };

      const agg = new Map<string, number>();
      for (const l of input.lines) {
        if (l.quantity > 0) agg.set(l.itemId, (agg.get(l.itemId) || 0) + l.quantity);
      }
      if (agg.size === 0) return { ok: false, error: 'MIR must include at least one positive-quantity item.' };

      for (const [itemId, qty] of agg.entries()) {
        const stk = data.consumableStock.find(
          (s) => s.item_id === itemId && s.warehouse_id === input.warehouseId
        );
        const avail = stk ? Math.max(0, stk.qty_on_hand - stk.qty_reserved) : 0;
        if (!stk || avail < qty) {
          const item = data.consumableItems.find((i) => i.id === itemId);
          return {
            ok: false,
            error: `Insufficient unreserved stock for ${item?.sku || itemId} at ${wh.code} (requested ${qty}, available ${avail}).`,
          };
        }
      }

      setData((prev) => {
        const mirNo = `MIR-2026-${String(prev.mirs.length + 513).padStart(4, '0')}`;
        const builtLines = Array.from(agg.entries()).map(([itemId, quantity]) => {
          const item = prev.consumableItems.find((i) => i.id === itemId);
          return {
            id: uid('mirl'),
            item_id: itemId,
            sku: item?.sku || 'SKU',
            item_name: item?.name || 'Consumable',
            quantity,
          };
        });
        const mir: MaterialIssueRequest = {
          id: uid('mir'),
          mir_no: mirNo,
          warehouse_id: input.warehouseId,
          department_name: input.departmentName,
          requested_by: input.actor,
          project_ref: input.projectRef,
          status: 'requested',
          requested_at: new Date().toISOString(),
          approved_by: null,
          approved_at: null,
          issued_by: null,
          issued_at: null,
          returned_by: null,
          returned_at: null,
          notes: input.notes || null,
          lines: builtLines,
        };
        return {
          ...prev,
          mirs: [mir, ...prev.mirs],
          activityLogs: appendLog(prev.activityLogs, 'MIR_REQUESTED', `Created ${mirNo} for ${input.departmentName}`, input.actor),
        };
      });
      return { ok: true };
    },
    [canManageConsumables, canAccessWarehouse, data.warehouses, data.consumableStock, data.consumableItems]
  );

  const approveMir = useCallback((mirId: string, actor: string): ActionResult => {
    if (!canApproveRequests) return { ok: false, error: 'Only Admin or Warehouse Manager can approve MIRs.' };
    const mir = data.mirs.find((m) => m.id === mirId);
    if (!mir || mir.status !== 'requested') return { ok: false, error: 'MIR is not in requested state.' };
    const gov = data.governanceSettings || DEFAULT_GOVERNANCE_SETTINGS;
    if (gov.enforce_maker_checker && mir.requested_by === actor) {
      return { ok: false, error: 'Maker-Checker: cannot approve your own MIR.' };
    }

    const agg = new Map<string, number>();
    for (const l of mir.lines) agg.set(l.item_id, (agg.get(l.item_id) || 0) + l.quantity);

    for (const [itemId, qty] of agg.entries()) {
      const stk = data.consumableStock.find((s) => s.item_id === itemId && s.warehouse_id === mir.warehouse_id);
      const avail = stk ? stk.qty_on_hand - stk.qty_reserved : 0;
      if (!stk || avail < qty) {
        const lineName = mir.lines.find((l) => l.item_id === itemId)?.item_name || itemId;
        return { ok: false, error: `Insufficient unreserved stock to approve/reserve ${lineName} (need ${qty}, avail ${avail}).` };
      }
    }

    setData((prev) => {
      const curMir = prev.mirs.find((m) => m.id === mirId);
      if (!curMir || curMir.status !== 'requested') return prev;
      const nowIso = new Date().toISOString();
      const nextStock = prev.consumableStock.map((s) => {
        if (s.warehouse_id !== curMir.warehouse_id) return s;
        const reqQty = agg.get(s.item_id);
        if (!reqQty) return s;
        return { ...s, qty_reserved: s.qty_reserved + reqQty, updated_at: nowIso };
      });
      return {
        ...prev,
        mirs: prev.mirs.map((m) =>
          m.id === mirId ? { ...m, status: 'approved', approved_by: actor, approved_at: nowIso } : m
        ),
        consumableStock: nextStock,
        activityLogs: appendLog(prev.activityLogs, 'MIR_APPROVED', `Approved & reserved stock for ${curMir.mir_no}`, actor),
      };
    });
    return { ok: true };
  }, [canApproveRequests, isAdmin, data.mirs, data.consumableStock, data.governanceSettings]);

  const rejectMir = useCallback((mirId: string, reason: string, actor: string): ActionResult => {
    if (!canApproveRequests) return { ok: false, error: 'Only Admin or Warehouse Manager can reject MIRs.' };
    const mir = data.mirs.find((m) => m.id === mirId);
    if (!mir || (mir.status !== 'requested' && mir.status !== 'approved')) {
      return { ok: false, error: 'Only requested or approved MIRs can be rejected.' };
    }
    const gov = data.governanceSettings || DEFAULT_GOVERNANCE_SETTINGS;
    if (gov.enforce_maker_checker && mir.requested_by === actor && !isAdmin) {
      return { ok: false, error: 'Maker-Checker: cannot reject your own MIR.' };
    }

    setData((prev) => {
      const curMir = prev.mirs.find((m) => m.id === mirId);
      if (!curMir || (curMir.status !== 'requested' && curMir.status !== 'approved')) return prev;
      const wasApproved = curMir.status === 'approved';
      const agg = new Map<string, number>();
      for (const l of curMir.lines) agg.set(l.item_id, (agg.get(l.item_id) || 0) + l.quantity);
      const nowIso = new Date().toISOString();
      const nextStock = wasApproved
        ? prev.consumableStock.map((s) => {
            if (s.warehouse_id !== curMir.warehouse_id) return s;
            const relQty = agg.get(s.item_id);
            if (!relQty) return s;
            return { ...s, qty_reserved: Math.max(0, s.qty_reserved - relQty), updated_at: nowIso };
          })
        : prev.consumableStock;
      return {
        ...prev,
        mirs: prev.mirs.map((m) =>
          m.id === mirId ? { ...m, status: 'rejected', notes: reason || m.notes } : m
        ),
        consumableStock: nextStock,
        activityLogs: appendLog(prev.activityLogs, 'MIR_REJECTED', `Rejected ${curMir.mir_no}`, actor),
      };
    });
    return { ok: true };
  }, [canApproveRequests, isAdmin, data.mirs, data.governanceSettings]);

  const issueMir = useCallback(
    (
      mirId: string,
      actor: string
    ): { ok: boolean; error?: string; lowStockItems?: { itemId: string; warehouseId: string; name: string }[] } => {
      if (!canManageConsumables) return { ok: false, error: 'Insufficient role to issue MIR.' };
      const mir = data.mirs.find((m) => m.id === mirId);
      if (!mir) return { ok: false, error: 'MIR not found.' };
      if (!canAccessWarehouse(mir.warehouse_id)) return { ok: false, error: 'No warehouse scope access.' };

      const gov = data.governanceSettings || DEFAULT_GOVERNANCE_SETTINGS;
      if (mir.status === 'issued' || mir.status === 'rejected' || mir.status === 'returned') {
        return { ok: false, error: `MIR ${mir.mir_no} cannot be issued while status is ${mir.status}.` };
      }
      if (gov.require_mir_approval && mir.status !== 'approved') {
        return { ok: false, error: `MIR ${mir.mir_no} requires manager approval before issuance.` };
      }
      if (gov.enforce_maker_checker && mir.requested_by === actor && !isAdmin) {
        return { ok: false, error: 'Maker-Checker: requestor cannot issue their own MIR.' };
      }

      // Aggregate duplicate SKU lines before checking & deducting
      const agg = new Map<string, number>();
      for (const l of mir.lines) {
        agg.set(l.item_id, (agg.get(l.item_id) || 0) + l.quantity);
      }

      const wasApproved = mir.status === 'approved';
      for (const [itemId, totalQty] of agg.entries()) {
        const stk = data.consumableStock.find(
          (s) => s.item_id === itemId && s.warehouse_id === mir.warehouse_id
        );
        const lineName = mir.lines.find((l) => l.item_id === itemId)?.item_name || itemId;
        const available = stk
          ? wasApproved
            ? stk.qty_on_hand
            : stk.qty_on_hand - stk.qty_reserved
          : 0;
        if (!stk || available < totalQty) {
          return {
            ok: false,
            error: `Insufficient stock for ${lineName} (need ${totalQty}, available ${available})`,
          };
        }
      }

      let lowStockItems: { itemId: string; warehouseId: string; name: string }[] = [];
      setData((prev) => {
        const curMir = prev.mirs.find((m) => m.id === mirId);
        if (!curMir || curMir.status === 'issued' || curMir.status === 'rejected' || curMir.status === 'returned') {
          return prev;
        }
        const nowIso = new Date().toISOString();
        let nextLedger = prev.stockLedger || [];
        const nextStock = prev.consumableStock.map((s) => {
          if (s.warehouse_id !== curMir.warehouse_id) return s;
          const totalQty = agg.get(s.item_id);
          if (!totalQty) return s;
          const nextQty = s.qty_on_hand - totalQty;
          const nextRes = wasApproved ? Math.max(0, s.qty_reserved - totalQty) : s.qty_reserved;
          const item = prev.consumableItems.find((i) => i.id === s.item_id);
          if (item && nextQty <= item.reorder_level) {
            lowStockItems.push({ itemId: item.id, warehouseId: s.warehouse_id, name: item.name });
          }
          nextLedger = appendStockLedger(nextLedger, {
            warehouse_id: curMir.warehouse_id,
            item_id: s.item_id,
            sku: item?.sku || 'SKU',
            item_name: item?.name || 'Consumable',
            transaction_type: 'MIR_OUT',
            ref_no: curMir.mir_no,
            delta_qty: -totalQty,
            balance_after: nextQty,
            unit_cost: item?.unit_cost || 0,
            performed_by: actor,
            created_at: nowIso,
            notes: `${curMir.department_name}${curMir.project_ref ? ` (${curMir.project_ref})` : ''}`,
          });
          return { ...s, qty_on_hand: nextQty, qty_reserved: nextRes, updated_at: nowIso };
        });

        return {
          ...prev,
          mirs: prev.mirs.map((m) =>
            m.id === mirId ? { ...m, status: 'issued', issued_by: actor, issued_at: nowIso } : m
          ),
          consumableStock: nextStock,
          stockLedger: nextLedger,
          activityLogs: appendLog(prev.activityLogs, 'MIR_ISSUED', `Issued ${curMir.mir_no} from warehouse stock`, actor),
        };
      });
      return { ok: true, lowStockItems };
    },
    [canManageConsumables, canAccessWarehouse, isAdmin, data.mirs, data.consumableStock, data.governanceSettings]
  );

  const returnMir = useCallback((mirId: string, actor: string): ActionResult => {
    if (!canApproveRequests) return { ok: false, error: 'Only Admin or Warehouse Manager can return an issued MIR.' };
    const mir = data.mirs.find((m) => m.id === mirId);
    if (!mir || mir.status !== 'issued') return { ok: false, error: 'Only issued MIRs can be returned to store.' };

    const agg = new Map<string, number>();
    for (const l of mir.lines) agg.set(l.item_id, (agg.get(l.item_id) || 0) + l.quantity);

    setData((prev) => {
      const curMir = prev.mirs.find((m) => m.id === mirId);
      if (!curMir || curMir.status !== 'issued') return prev;
      const nowIso = new Date().toISOString();
      let nextLedger = prev.stockLedger || [];
      const nextStock = prev.consumableStock.map((s) => {
        if (s.warehouse_id !== curMir.warehouse_id) return s;
        const retQty = agg.get(s.item_id);
        if (!retQty) return s;
        const balAfter = s.qty_on_hand + retQty;
        const item = prev.consumableItems.find((i) => i.id === s.item_id);
        nextLedger = appendStockLedger(nextLedger, {
          warehouse_id: curMir.warehouse_id,
          item_id: s.item_id,
          sku: item?.sku || 'SKU',
          item_name: item?.name || 'Consumable',
          transaction_type: 'MIR_RETURN',
          ref_no: curMir.mir_no,
          delta_qty: retQty,
          balance_after: balAfter,
          unit_cost: item?.unit_cost || 0,
          performed_by: actor,
          created_at: nowIso,
          notes: `Returned from ${curMir.department_name}`,
        });
        return { ...s, qty_on_hand: balAfter, updated_at: nowIso };
      });
      return {
        ...prev,
        mirs: prev.mirs.map((m) =>
          m.id === mirId ? { ...m, status: 'returned', returned_by: actor, returned_at: nowIso } : m
        ),
        consumableStock: nextStock,
        stockLedger: nextLedger,
        activityLogs: appendLog(prev.activityLogs, 'MIR_RETURNED', `Returned ${curMir.mir_no} to warehouse stock`, actor),
      };
    });
    return { ok: true };
  }, [canApproveRequests, data.mirs]);

  const createStockTransfer = useCallback(
    (input: {
      fromWarehouseId: string;
      toWarehouseId: string;
      lines: { itemId: string; quantity: number }[];
      driverOrVehicle?: string;
      notes?: string;
      dispatchImmediately?: boolean;
      actor: string;
    }): ActionResult => {
      if (!canManageConsumables) return { ok: false, error: 'Insufficient role to transfer stock.' };
      if (input.fromWarehouseId === input.toWarehouseId) {
        return { ok: false, error: 'Source and destination locations must be different.' };
      }
      if (input.dispatchImmediately) {
        if (!canAccessWarehouse(input.fromWarehouseId)) {
          return { ok: false, error: 'No site-scope access to dispatch from source warehouse.' };
        }
      } else if (!canAccessWarehouse(input.fromWarehouseId) && !canAccessWarehouse(input.toWarehouseId)) {
        return { ok: false, error: 'No site-scope access for source or destination warehouse.' };
      }
      const fromWh = data.warehouses.find((w) => w.id === input.fromWarehouseId);
      const toWh = data.warehouses.find((w) => w.id === input.toWarehouseId);
      if (!fromWh || !fromWh.is_active || !toWh || !toWh.is_active) {
        return { ok: false, error: 'Source or destination location is missing or inactive.' };
      }

      const agg = new Map<string, number>();
      for (const l of input.lines) {
        if (l.quantity <= 0) continue;
        agg.set(l.itemId, (agg.get(l.itemId) || 0) + l.quantity);
      }
      if (agg.size === 0) {
        return { ok: false, error: 'Stock transfer must have at least one positive-quantity line.' };
      }

      if (input.dispatchImmediately) {
        for (const [itemId, qty] of agg.entries()) {
          const stk = data.consumableStock.find(
            (s) => s.item_id === itemId && s.warehouse_id === input.fromWarehouseId
          );
          const item = data.consumableItems.find((i) => i.id === itemId);
          const available = stk ? Math.max(0, stk.qty_on_hand - stk.qty_reserved) : 0;
          if (!stk || available < qty) {
            return {
              ok: false,
              error: `Insufficient unreserved stock at ${fromWh.code} for ${item?.name || itemId} (need ${qty}, available ${available}).`,
            };
          }
        }
      }

      setData((prev) => {
        const existing = prev.stockTransfers || [];
        const stoNo = `STO-2026-${String(existing.length + 1).padStart(3, '0')}`;
        const nowIso = new Date().toISOString();
        const builtLines: StockTransferLine[] = Array.from(agg.entries()).map(([itemId, qty]) => {
          const item = prev.consumableItems.find((i) => i.id === itemId);
          return {
            id: uid('stol'),
            item_id: itemId,
            sku: item?.sku || 'SKU',
            item_name: item?.name || 'Consumable',
            quantity: qty,
            unit: item?.unit || 'PCS',
          };
        });

        const sto: StockTransfer = {
          id: uid('sto'),
          transfer_no: stoNo,
          from_warehouse_id: input.fromWarehouseId,
          to_warehouse_id: input.toWarehouseId,
          status: input.dispatchImmediately ? 'in_transit' : 'requested',
          requested_by: input.actor,
          requested_at: nowIso,
          dispatched_by: input.dispatchImmediately ? input.actor : null,
          dispatched_at: input.dispatchImmediately ? nowIso : null,
          received_by: null,
          received_at: null,
          driver_or_vehicle: input.driverOrVehicle?.trim() || null,
          notes: input.notes?.trim() || null,
          lines: builtLines,
        };

        let nextStock = [...prev.consumableStock];
        let nextLedger = prev.stockLedger || [];
        if (input.dispatchImmediately) {
          for (const line of builtLines) {
            const item = prev.consumableItems.find((i) => i.id === line.item_id);
            nextStock = nextStock.map((s) => {
              if (s.item_id !== line.item_id || s.warehouse_id !== input.fromWarehouseId) return s;
              const balAfter = Math.max(0, s.qty_on_hand - line.quantity);
              nextLedger = appendStockLedger(nextLedger, {
                warehouse_id: input.fromWarehouseId,
                item_id: line.item_id,
                sku: line.sku,
                item_name: line.item_name,
                transaction_type: 'STO_OUT',
                ref_no: stoNo,
                delta_qty: -line.quantity,
                balance_after: balAfter,
                unit_cost: item?.unit_cost || 0,
                performed_by: input.actor,
                created_at: nowIso,
                notes: `Transfer out to ${toWh.code}`,
              });
              return { ...s, qty_on_hand: balAfter, updated_at: nowIso };
            });
          }
        }

        return {
          ...prev,
          stockTransfers: [sto, ...existing],
          consumableStock: nextStock,
          stockLedger: nextLedger,
          activityLogs: appendLog(
            prev.activityLogs,
            input.dispatchImmediately ? 'STOCK_TRANSFER_DISPATCHED' : 'STOCK_TRANSFER_CREATED',
            `${input.dispatchImmediately ? 'Dispatched' : 'Requested'} ${stoNo} (${fromWh.code} → ${toWh.code})`,
            input.actor
          ),
        };
      });
      return { ok: true };
    },
    [canManageConsumables, canAccessWarehouse, data.warehouses, data.consumableStock, data.consumableItems]
  );

  const dispatchStockTransfer = useCallback(
    (transferId: string, actor: string): ActionResult => {
      if (!canManageConsumables) return { ok: false, error: 'Insufficient role to dispatch stock transfer.' };
      const sto = (data.stockTransfers || []).find((t) => t.id === transferId);
      if (!sto) return { ok: false, error: 'Stock transfer not found.' };
      if (!canAccessWarehouse(sto.from_warehouse_id)) {
        return { ok: false, error: 'No site-scope access to dispatch from source warehouse.' };
      }
      if (sto.status !== 'requested') {
        return { ok: false, error: `Transfer ${sto.transfer_no} cannot be dispatched while status is ${sto.status}.` };
      }

      const agg = new Map<string, number>();
      for (const l of sto.lines) {
        agg.set(l.item_id, (agg.get(l.item_id) || 0) + l.quantity);
      }
      for (const [itemId, qty] of agg.entries()) {
        const stk = data.consumableStock.find(
          (s) => s.item_id === itemId && s.warehouse_id === sto.from_warehouse_id
        );
        const lineName = sto.lines.find((l) => l.item_id === itemId)?.item_name || itemId;
        const available = stk ? Math.max(0, stk.qty_on_hand - stk.qty_reserved) : 0;
        if (!stk || available < qty) {
          return {
            ok: false,
            error: `Insufficient unreserved stock for ${lineName} (need ${qty}, available ${available}).`,
          };
        }
      }

      setData((prev) => {
        const cur = (prev.stockTransfers || []).find((t) => t.id === transferId);
        if (!cur || cur.status !== 'requested') return prev;
        const nowIso = new Date().toISOString();
        let nextStock = [...prev.consumableStock];
        let nextLedger = prev.stockLedger || [];
        for (const line of cur.lines) {
          const item = prev.consumableItems.find((i) => i.id === line.item_id);
          nextStock = nextStock.map((s) => {
            if (s.item_id !== line.item_id || s.warehouse_id !== cur.from_warehouse_id) return s;
            const balAfter = Math.max(0, s.qty_on_hand - line.quantity);
            nextLedger = appendStockLedger(nextLedger, {
              warehouse_id: cur.from_warehouse_id,
              item_id: line.item_id,
              sku: line.sku,
              item_name: line.item_name,
              transaction_type: 'STO_OUT',
              ref_no: cur.transfer_no,
              delta_qty: -line.quantity,
              balance_after: balAfter,
              unit_cost: item?.unit_cost || 0,
              performed_by: actor,
              created_at: nowIso,
              notes: `Transfer out to ${cur.to_warehouse_id}`,
            });
            return { ...s, qty_on_hand: balAfter, updated_at: nowIso };
          });
        }
        return {
          ...prev,
          consumableStock: nextStock,
          stockLedger: nextLedger,
          stockTransfers: (prev.stockTransfers || []).map((t) =>
            t.id === transferId
              ? { ...t, status: 'in_transit', dispatched_by: actor, dispatched_at: nowIso }
              : t
          ),
          activityLogs: appendLog(
            prev.activityLogs,
            'STOCK_TRANSFER_DISPATCHED',
            `Dispatched ${cur.transfer_no}`,
            actor
          ),
        };
      });
      return { ok: true };
    },
    [canManageConsumables, canAccessWarehouse, data.stockTransfers, data.consumableStock]
  );

  const receiveStockTransfer = useCallback(
    (
      transferId: string,
      actor: string,
      options?: { receivedLines?: { lineId: string; receivedQty: number; varianceReason?: string }[] }
    ): ActionResult => {
      if (!canManageConsumables) return { ok: false, error: 'Insufficient role to receive stock transfer.' };
      const sto = (data.stockTransfers || []).find((t) => t.id === transferId);
      if (!sto) return { ok: false, error: 'Stock transfer not found.' };
      if (!canAccessWarehouse(sto.to_warehouse_id)) {
        return { ok: false, error: 'No site-scope access to receive at destination warehouse.' };
      }
      if (sto.status !== 'in_transit') {
        return { ok: false, error: `Transfer ${sto.transfer_no} must be in transit before receipt.` };
      }

      setData((prev) => {
        const cur = (prev.stockTransfers || []).find((t) => t.id === transferId);
        if (!cur || cur.status !== 'in_transit') return prev;
        const nowIso = new Date().toISOString();
        const nextStock = [...prev.consumableStock];
        let nextLedger = prev.stockLedger || [];

        const updatedLines: StockTransferLine[] = cur.lines.map((line) => {
          const override = options?.receivedLines?.find((r) => r.lineId === line.id);
          const recvQty = override ? Math.max(0, Math.round(override.receivedQty)) : line.quantity;

          if (recvQty > 0) {
            const item = prev.consumableItems.find((i) => i.id === line.item_id);
            const idx = nextStock.findIndex(
              (s) => s.item_id === line.item_id && s.warehouse_id === cur.to_warehouse_id
            );
            let balAfter = recvQty;
            if (idx >= 0) {
              balAfter = nextStock[idx].qty_on_hand + recvQty;
              nextStock[idx] = {
                ...nextStock[idx],
                qty_on_hand: balAfter,
                updated_at: nowIso,
              };
            } else {
              nextStock.push({
                id: uid('stk'),
                item_id: line.item_id,
                warehouse_id: cur.to_warehouse_id,
                qty_on_hand: recvQty,
                qty_reserved: 0,
                bin_location: 'RECEIVING',
                bin_type: 'storage',
                updated_at: nowIso,
              });
            }
            nextLedger = appendStockLedger(nextLedger, {
              warehouse_id: cur.to_warehouse_id,
              item_id: line.item_id,
              sku: line.sku,
              item_name: line.item_name,
              transaction_type: 'STO_IN',
              ref_no: cur.transfer_no,
              delta_qty: recvQty,
              balance_after: balAfter,
              unit_cost: item?.unit_cost || 0,
              performed_by: actor,
              created_at: nowIso,
              notes: `Received from ${cur.from_warehouse_id}`,
            });
          }

          return {
            ...line,
            received_quantity: recvQty,
            variance_reason: recvQty !== line.quantity ? override?.varianceReason?.trim() || 'Shortage / Damage' : null,
          };
        });

        const hasVariance = updatedLines.some((l) => l.received_quantity !== l.quantity);

        return {
          ...prev,
          consumableStock: nextStock,
          stockLedger: nextLedger,
          stockTransfers: (prev.stockTransfers || []).map((t) =>
            t.id === transferId
              ? {
                  ...t,
                  status: 'received',
                  received_by: actor,
                  received_at: nowIso,
                  has_variance: hasVariance,
                  lines: updatedLines,
                }
              : t
          ),
          activityLogs: appendLog(
            prev.activityLogs,
            'STOCK_TRANSFER_RECEIVED',
            `Received ${cur.transfer_no} into destination store${hasVariance ? ' (with quantity variance)' : ''}`,
            actor
          ),
        };
      });
      return { ok: true };
    },
    [canManageConsumables, canAccessWarehouse, data.stockTransfers]
  );

  const cancelStockTransfer = useCallback(
    (transferId: string, actor: string): ActionResult => {
      if (!canManageConsumables) return { ok: false, error: 'Insufficient role to cancel stock transfer.' };
      const sto = (data.stockTransfers || []).find((t) => t.id === transferId);
      if (!sto) return { ok: false, error: 'Stock transfer not found.' };
      if (!canAccessWarehouse(sto.from_warehouse_id) && !canAccessWarehouse(sto.to_warehouse_id)) {
        return { ok: false, error: 'No site-scope access to cancel this stock transfer.' };
      }
      if (sto.status !== 'requested' && sto.status !== 'in_transit') {
        return { ok: false, error: `Transfer ${sto.transfer_no} cannot be cancelled while status is ${sto.status}.` };
      }

      setData((prev) => {
        const cur = (prev.stockTransfers || []).find((t) => t.id === transferId);
        if (!cur || (cur.status !== 'requested' && cur.status !== 'in_transit')) return prev;
        const nowIso = new Date().toISOString();
        let nextStock = [...prev.consumableStock];
        let nextLedger = prev.stockLedger || [];
        if (cur.status === 'in_transit') {
          for (const line of cur.lines) {
            const item = prev.consumableItems.find((i) => i.id === line.item_id);
            const idx = nextStock.findIndex(
              (s) => s.item_id === line.item_id && s.warehouse_id === cur.from_warehouse_id
            );
            if (idx >= 0) {
              const balAfter = nextStock[idx].qty_on_hand + line.quantity;
              nextStock[idx] = {
                ...nextStock[idx],
                qty_on_hand: balAfter,
                updated_at: nowIso,
              };
              nextLedger = appendStockLedger(nextLedger, {
                warehouse_id: cur.from_warehouse_id,
                item_id: line.item_id,
                sku: line.sku,
                item_name: line.item_name,
                transaction_type: 'STO_CANCEL',
                ref_no: cur.transfer_no,
                delta_qty: line.quantity,
                balance_after: balAfter,
                unit_cost: item?.unit_cost || 0,
                performed_by: actor,
                created_at: nowIso,
                notes: 'Cancelled in-transit transfer',
              });
            }
          }
        }
        return {
          ...prev,
          consumableStock: nextStock,
          stockLedger: nextLedger,
          stockTransfers: (prev.stockTransfers || []).map((t) =>
            t.id === transferId ? { ...t, status: 'cancelled' } : t
          ),
          activityLogs: appendLog(
            prev.activityLogs,
            'STOCK_TRANSFER_CANCELLED',
            `Cancelled ${cur.transfer_no}`,
            actor
          ),
        };
      });
      return { ok: true };
    },
    [canManageConsumables, canAccessWarehouse, data.stockTransfers]
  );

  const addConsumableItem = useCallback(
    (input: Omit<ConsumableItem, 'id' | 'is_active'>, actor: string): ActionResult => {
      if (!canManageConsumables) return { ok: false, error: 'Insufficient role to add SKU.' };
      const sku = input.sku.trim().toUpperCase();
      if (!sku || !input.name.trim()) return { ok: false, error: 'SKU and Name are required.' };
      if (data.consumableItems.some((i) => i.sku.toUpperCase() === sku)) {
        return { ok: false, error: `SKU ${sku} already exists.` };
      }
      setData((prev) => {
        const created: ConsumableItem = {
          ...input,
          id: uid('itm'),
          sku,
          name: input.name.trim(),
          name_ar: input.name_ar.trim() || input.name.trim(),
          is_active: true,
        };
        return {
          ...prev,
          consumableItems: [created, ...prev.consumableItems],
          activityLogs: appendLog(prev.activityLogs, 'SKU_CREATED', `Created SKU ${sku} (${created.name})`, actor),
        };
      });
      return { ok: true };
    },
    [canManageConsumables, data.consumableItems]
  );

  const updateConsumableItem = useCallback(
    (itemId: string, patch: Partial<Omit<ConsumableItem, 'id'>>, actor: string): ActionResult => {
      if (!canManageConsumables) return { ok: false, error: 'Insufficient role to update SKU.' };
      setData((prev) => {
        const target = prev.consumableItems.find((i) => i.id === itemId);
        if (!target) return prev;
        return {
          ...prev,
          consumableItems: prev.consumableItems.map((i) => (i.id === itemId ? { ...i, ...patch } : i)),
          activityLogs: appendLog(prev.activityLogs, 'SKU_UPDATED', `Updated SKU ${target.sku}`, actor),
        };
      });
      return { ok: true };
    },
    [canManageConsumables]
  );

  const updateStockBin = useCallback(
    (stockId: string, binLocation: string, actor: string, binType?: BinType): ActionResult => {
      if (!canManageConsumables) return { ok: false, error: 'Insufficient role to edit bin location.' };
      const stk = data.consumableStock.find((s) => s.id === stockId);
      if (!stk) return { ok: false, error: 'Stock record not found.' };
      if (!canAccessWarehouse(stk.warehouse_id)) return { ok: false, error: 'No site-scope access for this warehouse.' };
      const cleanBin = binLocation.trim().toUpperCase() || 'MAIN';
      setData((prev) => ({
        ...prev,
        consumableStock: prev.consumableStock.map((s) =>
          s.id === stockId
            ? { ...s, bin_location: cleanBin, bin_type: binType ?? s.bin_type ?? 'storage', updated_at: new Date().toISOString() }
            : s
        ),
        activityLogs: appendLog(prev.activityLogs, 'BIN_UPDATED', `Updated bin to ${cleanBin}${binType ? ` (${binType})` : ''}`, actor),
      }));
      return { ok: true };
    },
    [canManageConsumables, canAccessWarehouse, data.consumableStock]
  );

  const recordStockAdjustment = useCallback(
    (input: {
      warehouseId: string;
      itemId: string;
      countedQty: number;
      reason: StockAdjustmentReason;
      notes?: string;
      actor: string;
    }): ActionResult => {
      if (!canManageConsumables) return { ok: false, error: 'Insufficient role to adjust stock.' };
      if (!canAccessWarehouse(input.warehouseId)) return { ok: false, error: 'No site-scope access for this location.' };
      if (input.countedQty < 0) return { ok: false, error: 'Counted quantity cannot be negative.' };
      const existing = data.consumableStock.find(
        (s) => s.item_id === input.itemId && s.warehouse_id === input.warehouseId
      );
      if (existing && input.countedQty < existing.qty_reserved) {
        return {
          ok: false,
          error: `Counted quantity (${input.countedQty}) cannot be less than reserved MIR stock (${existing.qty_reserved}).`,
        };
      }
      const item = data.consumableItems.find((i) => i.id === input.itemId);
      if (!item) return { ok: false, error: 'Consumable item not found.' };

      const gov = data.governanceSettings || DEFAULT_GOVERNANCE_SETTINGS;
      const needsApproval = gov.require_adjustment_approval ?? true;

      setData((prev) => {
        const nowIso = new Date().toISOString();
        const prevQty = existing ? existing.qty_on_hand : 0;
        const delta = input.countedQty - prevQty;
        const list = prev.stockAdjustments || [];
        const adjNo = `ADJ-2026-${String(list.length + 1).padStart(3, '0')}`;
        const adj: StockAdjustment = {
          id: uid('adj'),
          adjustment_no: adjNo,
          warehouse_id: input.warehouseId,
          item_id: input.itemId,
          sku: item.sku,
          item_name: item.name,
          previous_qty: prevQty,
          counted_qty: input.countedQty,
          delta,
          reason: input.reason,
          status: needsApproval ? 'pending_approval' : 'approved',
          approved_by: needsApproval ? null : input.actor,
          approved_at: needsApproval ? null : nowIso,
          notes: input.notes?.trim() || null,
          performed_by: input.actor,
          created_at: nowIso,
        };

        if (needsApproval) {
          return {
            ...prev,
            stockAdjustments: [adj, ...list],
            activityLogs: appendLog(
              prev.activityLogs,
              'STOCK_ADJUSTMENT_REQUESTED',
              `Requested ${adjNo}: ${item.sku} ${prevQty} → ${input.countedQty} (${delta >= 0 ? `+${delta}` : delta}) [${input.reason}]`,
              input.actor
            ),
          };
        }

        const nextStock = existing
          ? prev.consumableStock.map((s) =>
              s.id === existing.id ? { ...s, qty_on_hand: input.countedQty, updated_at: nowIso } : s
            )
          : [
              ...prev.consumableStock,
              {
                id: uid('stk'),
                item_id: input.itemId,
                warehouse_id: input.warehouseId,
                qty_on_hand: input.countedQty,
                qty_reserved: 0,
                bin_location: 'MAIN',
                bin_type: 'storage' as BinType,
                updated_at: nowIso,
              },
            ];

        const nextLedger = appendStockLedger(prev.stockLedger, {
          warehouse_id: input.warehouseId,
          item_id: input.itemId,
          sku: item.sku,
          item_name: item.name,
          transaction_type: 'ADJUSTMENT',
          ref_no: adjNo,
          delta_qty: delta,
          balance_after: input.countedQty,
          unit_cost: item.unit_cost,
          performed_by: input.actor,
          created_at: nowIso,
          notes: input.notes?.trim() || input.reason,
        });

        return {
          ...prev,
          consumableStock: nextStock,
          stockAdjustments: [adj, ...list],
          stockLedger: nextLedger,
          activityLogs: appendLog(
            prev.activityLogs,
            'STOCK_ADJUSTED',
            `${adjNo}: ${item.sku} ${prevQty} → ${input.countedQty} (${delta >= 0 ? `+${delta}` : delta}) [${input.reason}]`,
            input.actor
          ),
        };
      });
      return { ok: true };
    },
    [canManageConsumables, canAccessWarehouse, data.consumableStock, data.consumableItems, data.governanceSettings]
  );

  const startStockCount = useCallback(
    (input: { title: string; warehouseId: string; blind: boolean; actor: string }): StockCountSession | null => {
      if (!canManageConsumables || !canAccessWarehouse(input.warehouseId)) return null;
      const whStock = data.consumableStock.filter((s) => s.warehouse_id === input.warehouseId);
      const itemMap = new Map(data.consumableItems.map((i) => [i.id, i]));
      const lines: StockCountLine[] = whStock
        .map((s) => {
          const item = itemMap.get(s.item_id);
          return {
            id: uid('cntl'),
            item_id: s.item_id,
            sku: item?.sku || 'SKU',
            item_name: item?.name || 'Consumable',
            bin_location: s.bin_location,
            system_qty: s.qty_on_hand,
            counted_qty: null,
            variance: null,
            notes: null,
          };
        })
        .sort((a, b) => a.sku.localeCompare(b.sku));

      const session: StockCountSession = {
        id: uid('cnt'),
        count_no: `CNT-2026-${String((data.stockCounts?.length || 0) + 1).padStart(3, '0')}`,
        title: input.title.trim() || 'Cycle Count',
        warehouse_id: input.warehouseId,
        blind: input.blind,
        status: 'open',
        started_by: input.actor,
        started_at: new Date().toISOString(),
        completed_at: null,
        lines,
      };

      setData((prev) => ({
        ...prev,
        stockCounts: [session, ...(prev.stockCounts || [])],
        activityLogs: appendLog(
          prev.activityLogs,
          'STOCK_COUNT_STARTED',
          `Started ${session.count_no}: ${session.title} (${lines.length} SKUs${input.blind ? ', Blind' : ''})`,
          input.actor
        ),
      }));
      return session;
    },
    [canManageConsumables, canAccessWarehouse, data.consumableStock, data.consumableItems, data.stockCounts?.length]
  );

  const updateStockCountLine = useCallback(
    (sessionId: string, lineId: string, countedQty: number | null, notes?: string): ActionResult => {
      if (!canManageConsumables) return { ok: false, error: 'Insufficient role to record stock counts.' };
      const session = (data.stockCounts || []).find((c) => c.id === sessionId);
      if (!session || session.status !== 'open') return { ok: false, error: 'Cycle count session is not open.' };
      if (!canAccessWarehouse(session.warehouse_id)) return { ok: false, error: 'No site-scope access.' };
      if (countedQty !== null && countedQty < 0) return { ok: false, error: 'Counted quantity cannot be negative.' };

      setData((prev) => ({
        ...prev,
        stockCounts: (prev.stockCounts || []).map((c) =>
          c.id === sessionId && c.status === 'open'
            ? {
                ...c,
                lines: c.lines.map((l) =>
                  l.id === lineId
                    ? {
                        ...l,
                        counted_qty: countedQty,
                        variance: countedQty !== null ? countedQty - l.system_qty : null,
                        notes: notes !== undefined ? notes : l.notes,
                      }
                    : l
                ),
              }
            : c
        ),
      }));
      return { ok: true };
    },
    [canManageConsumables, canAccessWarehouse, data.stockCounts]
  );

  const submitStockCount = useCallback(
    (sessionId: string, actor: string): ActionResult => {
      if (!canManageConsumables) return { ok: false, error: 'Insufficient role to submit cycle count.' };
      const session = (data.stockCounts || []).find((c) => c.id === sessionId);
      if (!session || session.status !== 'open') return { ok: false, error: 'Cycle count session is not open.' };
      if (!canAccessWarehouse(session.warehouse_id)) return { ok: false, error: 'No site-scope access.' };
      const uncounted = session.lines.filter((l) => l.counted_qty === null).length;
      if (uncounted > 0) {
        return { ok: false, error: `Cannot submit ${session.count_no}: ${uncounted} SKU(s) still uncounted.` };
      }

      const varianceLines = session.lines.filter((l) => l.counted_qty !== null && l.counted_qty !== l.system_qty);
      for (const l of varianceLines) {
        const stk = data.consumableStock.find(
          (s) => s.item_id === l.item_id && s.warehouse_id === session.warehouse_id
        );
        if (stk && (l.counted_qty ?? 0) < stk.qty_reserved) {
          return {
            ok: false,
            error: `Counted qty for ${l.sku} (${l.counted_qty}) is below reserved MIR qty (${stk.qty_reserved}).`,
          };
        }
      }

      const gov = data.governanceSettings || DEFAULT_GOVERNANCE_SETTINGS;
      const needsApproval = (gov.require_adjustment_approval ?? true) && varianceLines.length > 0;

      setData((prev) => {
        const cur = (prev.stockCounts || []).find((c) => c.id === sessionId);
        if (!cur || cur.status !== 'open') return prev;
        const nowIso = new Date().toISOString();
        const existingAdj = prev.stockAdjustments || [];
        let nextStock = [...prev.consumableStock];
        let nextLedger = prev.stockLedger || [];
        const newAdjs: StockAdjustment[] = [];

        varianceLines.forEach((l, idx) => {
          const counted = l.counted_qty ?? l.system_qty;
          const delta = counted - l.system_qty;
          const adjNo = `ADJ-2026-${String(existingAdj.length + idx + 1).padStart(3, '0')}`;
          const item = prev.consumableItems.find((i) => i.id === l.item_id);
          newAdjs.push({
            id: uid('adj'),
            adjustment_no: adjNo,
            warehouse_id: cur.warehouse_id,
            item_id: l.item_id,
            sku: l.sku,
            item_name: l.item_name,
            previous_qty: l.system_qty,
            counted_qty: counted,
            delta,
            reason: 'cycle_count',
            status: needsApproval ? 'pending_approval' : 'approved',
            count_session_id: cur.id,
            approved_by: needsApproval ? null : actor,
            approved_at: needsApproval ? null : nowIso,
            notes: l.notes || `From ${cur.count_no}`,
            performed_by: actor,
            created_at: nowIso,
          });

          if (!needsApproval) {
            nextStock = nextStock.map((s) =>
              s.item_id === l.item_id && s.warehouse_id === cur.warehouse_id
                ? { ...s, qty_on_hand: counted, updated_at: nowIso }
                : s
            );
            nextLedger = appendStockLedger(nextLedger, {
              warehouse_id: cur.warehouse_id,
              item_id: l.item_id,
              sku: l.sku,
              item_name: l.item_name,
              transaction_type: 'ADJUSTMENT',
              ref_no: adjNo,
              delta_qty: delta,
              balance_after: counted,
              unit_cost: item?.unit_cost || 0,
              performed_by: actor,
              created_at: nowIso,
              notes: `Cycle count ${cur.count_no}`,
            });
          }
        });

        return {
          ...prev,
          consumableStock: nextStock,
          stockLedger: nextLedger,
          stockAdjustments: [...newAdjs, ...existingAdj],
          stockCounts: (prev.stockCounts || []).map((c) =>
            c.id === sessionId
              ? {
                  ...c,
                  status: needsApproval ? 'pending_approval' : 'completed',
                  completed_at: needsApproval ? null : nowIso,
                }
              : c
          ),
          activityLogs: appendLog(
            prev.activityLogs,
            'STOCK_COUNT_SUBMITTED',
            `Submitted ${cur.count_no}: ${varianceLines.length} variance(s)${needsApproval ? ' queued for approval' : ' reconciled'}`,
            actor
          ),
        };
      });
      return { ok: true };
    },
    [canManageConsumables, canAccessWarehouse, data.stockCounts, data.consumableStock, data.governanceSettings]
  );

  const addAssetAttachment = useCallback(
    (
      assetId: string,
      attachment: Omit<AssetAttachment, 'id' | 'uploadedAt' | 'uploadedBy'>,
      actor: string
    ) => {
      if (!canWriteAssets) return;
      setData((prev) => {
        const asset = prev.assets.find((a) => a.id === assetId);
        if (!asset) return prev;
        const item: AssetAttachment = {
          ...attachment,
          id: uid('att'),
          uploadedAt: new Date().toISOString(),
          uploadedBy: actor,
        };
        return {
          ...prev,
          assets: prev.assets.map((a) =>
            a.id === assetId ? { ...a, attachments: [item, ...(a.attachments || [])] } : a
          ),
          activityLogs: appendLog(
            prev.activityLogs,
            'ATTACHMENT_ADDED',
            `Attached ${attachment.kind} "${attachment.name}" to ${asset.asset_code}`,
            actor,
            asset.id,
            asset.asset_code
          ),
        };
      });
    },
    [canWriteAssets]
  );

  const removeAssetAttachment = useCallback((assetId: string, attachmentId: string, actor: string) => {
    if (!canWriteAssets) return;
    setData((prev) => {
      const asset = prev.assets.find((a) => a.id === assetId);
      if (!asset) return prev;
      return {
        ...prev,
        assets: prev.assets.map((a) =>
          a.id === assetId
            ? { ...a, attachments: (a.attachments || []).filter((x) => x.id !== attachmentId) }
            : a
        ),
        activityLogs: appendLog(
          prev.activityLogs,
          'ATTACHMENT_REMOVED',
          `Removed attachment from ${asset.asset_code}`,
          actor,
          asset.id,
          asset.asset_code
        ),
      };
    });
  }, [canWriteAssets]);

  const startSiteAudit = useCallback(
    (input: { title: string; warehouseId: string; actor: string }): SiteAudit | null => {
      if (!canManageTransfers) return null;
      const siteAssets = data.assets.filter(
        (a) => a.warehouse_id === input.warehouseId && a.status !== 'DISPOSED'
      );
      const audit: SiteAudit = {
        id: uid('aud'),
        audit_no: `AUD-2026-${String((data.siteAudits?.length || 0) + 101).padStart(4, '0')}`,
        title: input.title,
        warehouse_id: input.warehouseId,
        status: 'in_progress',
        started_by: input.actor,
        started_at: new Date().toISOString(),
        completed_at: null,
        items: siteAssets.map((a) => ({
          asset_id: a.id,
          asset_code: a.asset_code,
          description: a.description,
          tracking_type: a.tracking_type,
          expected_qty: a.quantity,
          counted_qty: a.tracking_type === 'bulk' ? null : undefined,
          expected_status: a.status,
          result: 'pending',
          note: null,
          checked_at: null,
        })),
      };
      setData((prev) => ({
        ...prev,
        siteAudits: [audit, ...(prev.siteAudits || [])],
        activityLogs: appendLog(
          prev.activityLogs,
          'SITE_AUDIT_STARTED',
          `Started ${audit.audit_no}: ${audit.title} (${audit.items.length} assets)`,
          input.actor
        ),
      }));
      return audit;
    },
    [canManageTransfers, data.assets, data.siteAudits?.length]
  );

  const markAuditItem = useCallback(
    (auditId: string, assetId: string, result: AuditItemStatus, note?: string, countedQty?: number | null): ActionResult => {
      if (!canManageTransfers) return { ok: false, error: 'Insufficient role to record audit findings.' };
      const aud = (data.siteAudits || []).find((a) => a.id === auditId);
      if (!aud) return { ok: false, error: 'Audit not found.' };
      if (aud.status !== 'in_progress') {
        return { ok: false, error: `Audit ${aud.audit_no} is already completed and locked.` };
      }
      setData((prev) => ({
        ...prev,
        siteAudits: (prev.siteAudits || []).map((a) =>
          a.id === auditId && a.status === 'in_progress'
            ? {
                ...a,
                items: a.items.map((it) =>
                  it.asset_id === assetId
                    ? {
                        ...it,
                        result,
                        note: note ?? it.note,
                        counted_qty: countedQty !== undefined ? countedQty : it.counted_qty,
                        checked_at: new Date().toISOString(),
                      }
                    : it
                ),
              }
            : a
        ),
      }));
      return { ok: true };
    },
    [canManageTransfers, data.siteAudits]
  );

  const completeSiteAudit = useCallback((auditId: string, actor: string): ActionResult => {
    if (!canManageTransfers) return { ok: false, error: 'Insufficient role to complete site audit.' };
    const aud = (data.siteAudits || []).find((a) => a.id === auditId);
    if (!aud || aud.status !== 'in_progress') {
      return { ok: false, error: 'Audit not found or already completed.' };
    }
    const pendingCount = aud.items.filter((i) => i.result === 'pending').length;
    if (pendingCount > 0) {
      return {
        ok: false,
        error: `Cannot complete ${aud.audit_no}: ${pendingCount} item(s) are still pending verification.`,
      };
    }

    setData((prev) => {
      const curAud = (prev.siteAudits || []).find((a) => a.id === auditId);
      if (!curAud || curAud.status !== 'in_progress') return prev;
      const nowIso = new Date().toISOString();
      const verified = curAud.items.filter((i) => i.result === 'verified').length;
      const issues = curAud.items.filter(
        (i) => i.result === 'missing' || i.result === 'damaged' || i.result === 'wrong_site' || i.result === 'overage'
      ).length;

      const itemByAsset = new Map(curAud.items.map((i) => [i.asset_id, i]));
      let logs = prev.activityLogs;
      const nextAssets = prev.assets.map((a) => {
        const it = itemByAsset.get(a.id);
        if (!it || a.status === 'DISPOSED' || a.status === 'IN_TRANSIT') return a;
        if (it.result === 'damaged' && a.status !== 'DAMAGED') {
          logs = appendLog(
            logs,
            'AUDIT_VARIANCE_FLAGGED',
            `${curAud.audit_no}: ${a.asset_code} flagged DAMAGED during physical audit`,
            actor,
            a.id,
            a.asset_code,
            [{ field: 'Status', before: a.status, after: 'DAMAGED' }]
          );
          return { ...a, status: 'DAMAGED' as AssetStatus, updated_at: nowIso };
        }
        if (
          (it.result === 'missing' || it.result === 'overage') &&
          a.tracking_type === 'bulk' &&
          typeof it.counted_qty === 'number' &&
          it.counted_qty !== a.quantity
        ) {
          logs = appendLog(
            logs,
            'AUDIT_QTY_ADJUSTED',
            `${curAud.audit_no}: ${a.asset_code} bulk qty adjusted ${a.quantity} → ${it.counted_qty}`,
            actor,
            a.id,
            a.asset_code,
            [{ field: 'Quantity', before: String(a.quantity), after: String(it.counted_qty) }]
          );
          return { ...a, quantity: it.counted_qty, updated_at: nowIso };
        }
        if (it.result === 'missing' || it.result === 'wrong_site') {
          logs = appendLog(
            logs,
            'AUDIT_VARIANCE_FLAGGED',
            `${curAud.audit_no}: ${a.asset_code} marked ${it.result.toUpperCase()}`,
            actor,
            a.id,
            a.asset_code
          );
        }
        return a;
      });

      return {
        ...prev,
        assets: nextAssets,
        siteAudits: (prev.siteAudits || []).map((a) =>
          a.id === auditId ? { ...a, status: 'completed', completed_at: nowIso } : a
        ),
        activityLogs: appendLog(
          logs,
          'SITE_AUDIT_COMPLETED',
          `Completed ${curAud.audit_no}: ${verified}/${curAud.items.length} verified, ${issues} discrepancies`,
          actor
        ),
      };
    });
    return { ok: true };
  }, [canManageTransfers, data.siteAudits]);

  const addFleetFuelLog = useCallback(
    (input: {
      assetId: string;
      date: string;
      liters: number;
      costSar: number;
      odometerKm: number;
      station: string;
      driverName: string;
      notes?: string;
      actor: string;
    }) => {
      if (!canManageMaintenance) return;
      setData((prev) => {
        const asset = prev.assets.find((a) => a.id === input.assetId);
        if (!asset) return prev;
        const threshold = prev.governanceSettings?.fuel_anomaly_threshold_sar ?? 650;
        const flagged = input.costSar > threshold;
        const log: FleetFuelLog = {
          id: uid('fuel'),
          log_no: `FUL-2026-${String((prev.fleetFuelLogs?.length || 0) + 1).padStart(3, '0')}`,
          asset_id: asset.id,
          asset_code: asset.asset_code,
          plate_no: asset.plate_no,
          date: input.date,
          liters: input.liters,
          cost_sar: input.costSar,
          odometer_km: input.odometerKm,
          station: input.station,
          driver_name: input.driverName,
          flagged_anomaly: flagged,
          notes: input.notes || null,
        };
        return {
          ...prev,
          fleetFuelLogs: [log, ...(prev.fleetFuelLogs || [])],
          activityLogs: appendLog(
            prev.activityLogs,
            'FLEET_FUEL_LOGGED',
            `Logged ${input.liters}L (SAR ${input.costSar.toFixed(2)}) for ${asset.asset_code}${flagged ? ' [ANOMALY]' : ''}`,
            input.actor,
            asset.id,
            asset.asset_code
          ),
        };
      });
    },
    [canManageMaintenance]
  );

  const deleteFleetFuelLog = useCallback((logId: string, actor: string) => {
    if (!canManageMaintenance) return;
    setData((prev) => {
      const target = (prev.fleetFuelLogs || []).find((l) => l.id === logId);
      if (!target) return prev;
      return {
        ...prev,
        fleetFuelLogs: (prev.fleetFuelLogs || []).filter((l) => l.id !== logId),
        activityLogs: appendLog(
          prev.activityLogs,
          'FLEET_FUEL_DELETED',
          `Removed fuel log ${target.log_no} (${target.asset_code})`,
          actor,
          target.asset_id,
          target.asset_code
        ),
      };
    });
  }, [canManageMaintenance]);

  const addFleetViolation = useCallback(
    (input: {
      assetId: string;
      driverName: string;
      violationDate: string;
      violationType: string;
      fineSar: number;
      notes?: string;
      actor: string;
    }) => {
      if (!canManageMaintenance) return;
      setData((prev) => {
        const asset = prev.assets.find((a) => a.id === input.assetId);
        if (!asset) return prev;
        const vio: FleetTrafficViolation = {
          id: uid('vio'),
          violation_no: `SAH-2026-${String(9000 + (prev.fleetViolations?.length || 0) + 1)}`,
          asset_id: asset.id,
          asset_code: asset.asset_code,
          plate_no: asset.plate_no,
          driver_name: input.driverName,
          violation_date: input.violationDate,
          violation_type: input.violationType,
          fine_sar: input.fineSar,
          status: 'unpaid',
          notes: input.notes || null,
        };
        return {
          ...prev,
          fleetViolations: [vio, ...(prev.fleetViolations || [])],
          activityLogs: appendLog(
            prev.activityLogs,
            'FLEET_VIOLATION_LOGGED',
            `Logged traffic violation ${vio.violation_no} (SAR ${input.fineSar}) on ${asset.asset_code}`,
            input.actor,
            asset.id,
            asset.asset_code
          ),
        };
      });
    },
    [canManageMaintenance]
  );

  const updateFleetViolationStatus = useCallback(
    (violationId: string, status: FleetTrafficViolation['status'], actor: string) => {
      if (!canManageMaintenance) return;
      setData((prev) => {
        const vio = (prev.fleetViolations || []).find((v) => v.id === violationId);
        if (!vio) return prev;
        return {
          ...prev,
          fleetViolations: (prev.fleetViolations || []).map((v) =>
            v.id === violationId ? { ...v, status } : v
          ),
          activityLogs: appendLog(
            prev.activityLogs,
            'FLEET_VIOLATION_UPDATED',
            `Updated ${vio.violation_no} status to ${status.toUpperCase()}`,
            actor,
            vio.asset_id,
            vio.asset_code
          ),
        };
      });
    },
    [canManageMaintenance]
  );

  const addFleetRenewalTicket = useCallback(
    (input: {
      assetId: string;
      docType: FleetRenewalTicket['doc_type'];
      targetRenewalDate: string;
      estimatedCostSar: number;
      groAssignee: string;
      notes?: string;
      actor: string;
    }) => {
      if (!canManageMaintenance) return;
      setData((prev) => {
        const asset = prev.assets.find((a) => a.id === input.assetId);
        if (!asset) return prev;
        const currentExpiry =
          input.docType === 'istimara'
            ? asset.istimara_expiry
            : input.docType === 'fahas'
            ? asset.fahas_expiry
            : input.docType === 'insurance'
            ? asset.insurance_expiry
            : asset.third_party_cert_expiry;
        const ticket: FleetRenewalTicket = {
          id: uid('ren'),
          ticket_no: `GRO-2026-${String((prev.fleetRenewalTickets?.length || 0) + 11).padStart(3, '0')}`,
          asset_id: asset.id,
          asset_code: asset.asset_code,
          plate_no: asset.plate_no,
          doc_type: input.docType,
          current_expiry: currentExpiry,
          target_renewal_date: input.targetRenewalDate,
          estimated_cost_sar: input.estimatedCostSar,
          status: 'pending',
          gro_assignee: input.groAssignee,
          notes: input.notes || null,
        };
        return {
          ...prev,
          fleetRenewalTickets: [ticket, ...(prev.fleetRenewalTickets || [])],
          activityLogs: appendLog(
            prev.activityLogs,
            'FLEET_RENEWAL_CREATED',
            `Created renewal ticket ${ticket.ticket_no} (${input.docType}) for ${asset.asset_code}`,
            input.actor,
            asset.id,
            asset.asset_code
          ),
        };
      });
    },
    [canManageMaintenance]
  );

  const completeFleetRenewalTicket = useCallback(
    (ticketId: string, newExpiryDate: string, actor: string) => {
      if (!canManageMaintenance) return;
      setData((prev) => {
        const ticket = (prev.fleetRenewalTickets || []).find((t) => t.id === ticketId);
        if (!ticket) return prev;
        const expiryField =
          ticket.doc_type === 'istimara'
            ? 'istimara_expiry'
            : ticket.doc_type === 'fahas'
            ? 'fahas_expiry'
            : ticket.doc_type === 'insurance'
            ? 'insurance_expiry'
            : 'third_party_cert_expiry';
        return {
          ...prev,
          fleetRenewalTickets: (prev.fleetRenewalTickets || []).map((t) =>
            t.id === ticketId
              ? { ...t, status: 'completed', target_renewal_date: newExpiryDate }
              : t
          ),
          assets: prev.assets.map((a) =>
            a.id === ticket.asset_id
              ? { ...a, [expiryField]: newExpiryDate, updated_at: new Date().toISOString() }
              : a
          ),
          activityLogs: appendLog(
            prev.activityLogs,
            'FLEET_RENEWAL_COMPLETED',
            `Completed ${ticket.ticket_no} (${ticket.doc_type} → ${newExpiryDate})`,
            actor,
            ticket.asset_id,
            ticket.asset_code
          ),
        };
      });
    },
    [canManageMaintenance]
  );

  const updateGovernanceSettings = useCallback((patch: Partial<GovernanceSettings>, actor: string): ActionResult => {
    if (!canManageGovernance) {
      return { ok: false, error: 'Only System Admin can modify governance and approval policy.' };
    }
    setData((prev) => ({
      ...prev,
      governanceSettings: {
        ...(prev.governanceSettings || DEFAULT_GOVERNANCE_SETTINGS),
        ...patch,
      },
      activityLogs: appendLog(
        prev.activityLogs,
        'GOVERNANCE_UPDATED',
        `Updated approval governance thresholds & maker-checker policy`,
        actor
      ),
    }));
    return { ok: true };
  }, [canManageGovernance]);

  const recordApprovalDecision = useCallback(
    (input: {
      requestType: ApprovalDecision['request_type'];
      refId: string;
      refNo: string;
      title: string;
      amountSar: number;
      decision: 'approved' | 'rejected';
      reason?: string;
      actor: string;
    }): ActionResult => {
      if (!canApproveRequests) {
        return { ok: false, error: 'Only Admin or Warehouse Manager can approve or reject requests.' };
      }
      const gov = data.governanceSettings || DEFAULT_GOVERNANCE_SETTINGS;
      let requester: string | null = null;
      if (input.requestType === 'transfer') {
        const tr = data.transfers.find((t) => t.id === input.refId);
        if (!tr || tr.status !== 'requested') return { ok: false, error: 'Transfer is no longer pending.' };
        requester = tr.requested_by;
      } else if (input.requestType === 'stock_transfer') {
        const sto = (data.stockTransfers || []).find((t) => t.id === input.refId);
        if (!sto || sto.status !== 'requested') return { ok: false, error: 'Stock transfer is no longer pending.' };
        requester = sto.requested_by;
        if (input.decision === 'approved') {
          const agg = new Map<string, number>();
          for (const l of sto.lines) agg.set(l.item_id, (agg.get(l.item_id) || 0) + l.quantity);
          for (const [itemId, qty] of agg.entries()) {
            const stk = data.consumableStock.find((s) => s.item_id === itemId && s.warehouse_id === sto.from_warehouse_id);
            const avail = stk ? Math.max(0, stk.qty_on_hand - stk.qty_reserved) : 0;
            if (!stk || avail < qty) {
              return { ok: false, error: `Insufficient unreserved stock to dispatch ${sto.transfer_no}.` };
            }
          }
        }
      } else if (input.requestType === 'mir') {
        const mir = data.mirs.find((m) => m.id === input.refId);
        if (!mir || mir.status !== 'requested') return { ok: false, error: 'MIR is no longer pending.' };
        requester = mir.requested_by;
        if (input.decision === 'approved') {
          const agg = new Map<string, number>();
          for (const l of mir.lines) agg.set(l.item_id, (agg.get(l.item_id) || 0) + l.quantity);
          for (const [itemId, qty] of agg.entries()) {
            const stk = data.consumableStock.find((s) => s.item_id === itemId && s.warehouse_id === mir.warehouse_id);
            const avail = stk ? stk.qty_on_hand - stk.qty_reserved : 0;
            if (!stk || avail < qty) {
              return { ok: false, error: `Insufficient unreserved stock to approve ${mir.mir_no}.` };
            }
          }
        }
      } else if (input.requestType === 'stock_adjustment') {
        const adj = (data.stockAdjustments || []).find((a) => a.id === input.refId);
        if (!adj || adj.status !== 'pending_approval') {
          return { ok: false, error: 'Stock adjustment is no longer pending approval.' };
        }
        requester = adj.performed_by;
        if (input.decision === 'approved') {
          const stk = data.consumableStock.find(
            (s) => s.item_id === adj.item_id && s.warehouse_id === adj.warehouse_id
          );
          if (stk && adj.counted_qty < stk.qty_reserved) {
            return {
              ok: false,
              error: `Cannot approve ${adj.adjustment_no}: counted qty (${adj.counted_qty}) is below reserved MIR qty (${stk.qty_reserved}).`,
            };
          }
        }
      } else if (input.requestType === 'renewal') {
        const ticket = (data.fleetRenewalTickets || []).find((t) => t.id === input.refId);
        if (!ticket || ticket.status !== 'pending') return { ok: false, error: 'Renewal ticket is no longer pending.' };
        requester = ticket.gro_assignee;
      } else if (input.requestType === 'fuel') {
        const fuel = (data.fleetFuelLogs || []).find((f) => f.id === input.refId);
        if (!fuel || !fuel.flagged_anomaly) return { ok: false, error: 'Fuel anomaly is no longer flagged.' };
        requester = fuel.driver_name;
      }
      if (gov.enforce_maker_checker && requester && requester === input.actor && !isAdmin) {
        return { ok: false, error: 'Maker-Checker: cannot approve or reject your own request.' };
      }

      setData((prev) => {
        const nowIso = new Date().toISOString();
        const entry: ApprovalDecision = {
          id: uid('dec'),
          request_type: input.requestType,
          ref_id: input.refId,
          ref_no: input.refNo,
          title: input.title,
          amount_sar: input.amountSar,
          decision: input.decision,
          decided_by: input.actor,
          decided_at: nowIso,
          reason: input.reason || null,
        };

        let transfers = prev.transfers;
        let stockTransfers = prev.stockTransfers || [];
        let stockAdjustments = prev.stockAdjustments || [];
        let stockCounts = prev.stockCounts || [];
        let stockLedger = prev.stockLedger || [];
        let assets = prev.assets;
        let mirs = prev.mirs;
        let consumableStock = prev.consumableStock;
        let fleetRenewalTickets = prev.fleetRenewalTickets || [];
        let fleetFuelLogs = prev.fleetFuelLogs || [];

        if (input.requestType === 'transfer') {
          const targetTrf = prev.transfers.find((t) => t.id === input.refId);
          transfers = prev.transfers.map((tr) =>
            tr.id === input.refId
              ? {
                  ...tr,
                  status: input.decision === 'approved' ? 'in_transit' : 'cancelled',
                  approved_by: input.decision === 'approved' ? input.actor : null,
                  approved_at: input.decision === 'approved' ? nowIso : null,
                  dispatched_by: input.decision === 'approved' ? input.actor : tr.dispatched_by,
                  dispatched_at: input.decision === 'approved' ? nowIso : tr.dispatched_at,
                }
              : tr
          );
          if (targetTrf && input.decision === 'approved') {
            assets = prev.assets.map((a) => {
              if (a.id !== targetTrf.asset_id) return a;
              if (a.tracking_type === 'serialized') {
                return { ...a, status: 'IN_TRANSIT' as AssetStatus, updated_at: nowIso };
              }
              return { ...a, quantity: Math.max(0, a.quantity - targetTrf.quantity), updated_at: nowIso };
            });
          }
        } else if (input.requestType === 'stock_transfer') {
          const targetSto = (prev.stockTransfers || []).find((t) => t.id === input.refId);
          stockTransfers = (prev.stockTransfers || []).map((t) =>
            t.id === input.refId
              ? {
                  ...t,
                  status: input.decision === 'approved' ? 'in_transit' : 'cancelled',
                  dispatched_by: input.decision === 'approved' ? input.actor : t.dispatched_by,
                  dispatched_at: input.decision === 'approved' ? nowIso : t.dispatched_at,
                }
              : t
          );
          if (targetSto && input.decision === 'approved') {
            for (const line of targetSto.lines) {
              const item = prev.consumableItems.find((i) => i.id === line.item_id);
              consumableStock = consumableStock.map((s) => {
                if (s.item_id !== line.item_id || s.warehouse_id !== targetSto.from_warehouse_id) return s;
                const balAfter = Math.max(0, s.qty_on_hand - line.quantity);
                stockLedger = appendStockLedger(stockLedger, {
                  warehouse_id: targetSto.from_warehouse_id,
                  item_id: line.item_id,
                  sku: line.sku,
                  item_name: line.item_name,
                  transaction_type: 'STO_OUT',
                  ref_no: targetSto.transfer_no,
                  delta_qty: -line.quantity,
                  balance_after: balAfter,
                  unit_cost: item?.unit_cost || 0,
                  performed_by: input.actor,
                  created_at: nowIso,
                  notes: `Approved & dispatched to ${targetSto.to_warehouse_id}`,
                });
                return { ...s, qty_on_hand: balAfter, updated_at: nowIso };
              });
            }
          }
        } else if (input.requestType === 'stock_adjustment') {
          const targetAdj = stockAdjustments.find((a) => a.id === input.refId);
          stockAdjustments = stockAdjustments.map((a) =>
            a.id === input.refId
              ? {
                  ...a,
                  status: input.decision === 'approved' ? 'approved' : 'rejected',
                  approved_by: input.actor,
                  approved_at: nowIso,
                }
              : a
          );
          if (targetAdj && input.decision === 'approved') {
            const item = prev.consumableItems.find((i) => i.id === targetAdj.item_id);
            const existingIdx = consumableStock.findIndex(
              (s) => s.item_id === targetAdj.item_id && s.warehouse_id === targetAdj.warehouse_id
            );
            if (existingIdx >= 0) {
              consumableStock = consumableStock.map((s, i) =>
                i === existingIdx ? { ...s, qty_on_hand: targetAdj.counted_qty, updated_at: nowIso } : s
              );
            } else {
              consumableStock = [
                ...consumableStock,
                {
                  id: uid('stk'),
                  item_id: targetAdj.item_id,
                  warehouse_id: targetAdj.warehouse_id,
                  qty_on_hand: targetAdj.counted_qty,
                  qty_reserved: 0,
                  bin_location: 'MAIN',
                  bin_type: 'storage',
                  updated_at: nowIso,
                },
              ];
            }
            stockLedger = appendStockLedger(stockLedger, {
              warehouse_id: targetAdj.warehouse_id,
              item_id: targetAdj.item_id,
              sku: targetAdj.sku,
              item_name: targetAdj.item_name,
              transaction_type: 'ADJUSTMENT',
              ref_no: targetAdj.adjustment_no,
              delta_qty: targetAdj.delta,
              balance_after: targetAdj.counted_qty,
              unit_cost: item?.unit_cost || 0,
              performed_by: input.actor,
              created_at: nowIso,
              notes: targetAdj.notes || targetAdj.reason,
            });
          }
          if (targetAdj?.count_session_id) {
            const stillPending = stockAdjustments.some(
              (a) => a.count_session_id === targetAdj.count_session_id && a.status === 'pending_approval'
            );
            if (!stillPending) {
              stockCounts = stockCounts.map((c) =>
                c.id === targetAdj.count_session_id ? { ...c, status: 'completed', completed_at: nowIso } : c
              );
            }
          }
        } else if (input.requestType === 'mir') {
          const targetMir = prev.mirs.find((m) => m.id === input.refId);
          mirs = prev.mirs.map((m) =>
            m.id === input.refId
              ? {
                  ...m,
                  status: input.decision === 'approved' ? 'approved' : 'rejected',
                  approved_by: input.decision === 'approved' ? input.actor : null,
                  approved_at: input.decision === 'approved' ? nowIso : null,
                }
              : m
          );
          if (targetMir && input.decision === 'approved') {
            const agg = new Map<string, number>();
            for (const l of targetMir.lines) agg.set(l.item_id, (agg.get(l.item_id) || 0) + l.quantity);
            consumableStock = prev.consumableStock.map((s) => {
              if (s.warehouse_id !== targetMir.warehouse_id) return s;
              const reqQty = agg.get(s.item_id);
              if (!reqQty) return s;
              return { ...s, qty_reserved: s.qty_reserved + reqQty, updated_at: nowIso };
            });
          }
        } else if (input.requestType === 'renewal') {
          fleetRenewalTickets = fleetRenewalTickets.map((t) =>
            t.id === input.refId
              ? { ...t, status: input.decision === 'approved' ? 'in_progress' : 'pending' }
              : t
          );
        } else if (input.requestType === 'fuel') {
          fleetFuelLogs = fleetFuelLogs.map((l) =>
            l.id === input.refId && input.decision === 'approved' ? { ...l, flagged_anomaly: false } : l
          );
        }

        return {
          ...prev,
          assets,
          transfers,
          stockTransfers,
          stockAdjustments,
          stockCounts,
          stockLedger,
          mirs,
          consumableStock,
          fleetRenewalTickets,
          fleetFuelLogs,
          approvalDecisions: [entry, ...(prev.approvalDecisions || [])],
          activityLogs: appendLog(
            prev.activityLogs,
            input.decision === 'approved' ? 'REQUEST_APPROVED' : 'REQUEST_REJECTED',
            `${input.decision === 'approved' ? 'Approved' : 'Rejected'} ${input.refNo}: ${input.title}`,
            input.actor
          ),
        };
      });
      return { ok: true };
    },
    [canApproveRequests, isAdmin, data.governanceSettings, data.transfers, data.stockTransfers, data.stockAdjustments, data.mirs, data.consumableStock]
  );

  return React.createElement(
    AssetHubContext.Provider,
    {
      value: {
        data,
        resetDemoData,
        addWarehouse,
        updateWarehouse,
        toggleWarehouseActive,
        addAsset,
        updateAsset,
        bulkImportAssets,
        bulkUpdateAssetStatus,
        disposeAsset,
        createTransfer,
        dispatchTransfer,
        receiveTransfer,
        cancelTransfer,
        recordHandover,
        recordBatchHandover,
        bulkClearCustodian,
        createMaintenanceOrder,
        startMaintenanceOrder,
        cancelMaintenanceOrder,
        completeMaintenanceOrder,
        generateWoFromSchedule,
        renewComplianceCert,
        upsertComplianceCertificate,
        addSupplier,
        createGrn,
        postGrn,
        reverseGrn,
        createMir,
        approveMir,
        rejectMir,
        issueMir,
        returnMir,
        createStockTransfer,
        dispatchStockTransfer,
        receiveStockTransfer,
        cancelStockTransfer,
        addConsumableItem,
        updateConsumableItem,
        updateStockBin,
        recordStockAdjustment,
        startStockCount,
        updateStockCountLine,
        submitStockCount,
        addAssetAttachment,
        removeAssetAttachment,
        startSiteAudit,
        markAuditItem,
        completeSiteAudit,
        addFleetFuelLog,
        deleteFleetFuelLog,
        addFleetViolation,
        updateFleetViolationStatus,
        addFleetRenewalTicket,
        completeFleetRenewalTicket,
        updateGovernanceSettings,
        recordApprovalDecision,
      },
    },
    children
  );
};

export const useAssetHub = (): AssetHubContextType => {
  const ctx = useContext(AssetHubContext);
  if (!ctx) throw new Error('useAssetHub must be used within AssetHubProvider');
  return ctx;
};
