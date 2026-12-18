export type LocationType = 'head_office' | 'warehouse' | 'project_site' | 'accommodation';

export type TrackingType = 'serialized' | 'bulk';

export type AssetCategory =
  | 'Furniture & Fixtures'
  | 'IT Equipment'
  | 'Software & Licenses'
  | 'Facility Appliances'
  | 'Machinery & Heavy Equipment'
  | 'Vehicles'
  | 'Power Tools'
  | 'Scaffolding';

export type AssetStatus =
  | 'WORKING'
  | 'GOOD_CONDITION'
  | 'UNDER_MAINTENANCE'
  | 'IN_TRANSIT'
  | 'BAD_CONDITION'
  | 'DAMAGED'
  | 'DISPOSED';

export type ConditionAge = 'NEW' | 'OLD' | 'USED';

export interface Warehouse {
  id: string;
  code: string;
  name: string;
  name_ar: string;
  branch: string;
  location_type: LocationType;
  city: string;
  manager_name: string;
  is_active: boolean;
  client_name?: string | null;
  project_ref?: string | null;
  start_date?: string | null;
  end_date?: string | null;
  notes?: string | null;
}

export interface Department {
  id: string;
  code: string;
  name: string;
  name_ar: string;
  warehouse_id: string | null;
}

export interface EndUser {
  id: string;
  employee_no: string;
  full_name: string;
  role_title: string;
  department_id: string | null;
  department_name?: string;
  warehouse_id: string | null;
  phone: string | null;
  email: string | null;
  is_active: boolean;
}

export interface Asset {
  id: string;
  asset_number: number;
  asset_code: string;
  old_code: string | null;
  serial_no: string | null;
  tracking_type: TrackingType;
  category: AssetCategory;
  description: string;
  description_ar?: string | null;
  model: string | null;
  brand: string | null;
  condition_age: ConditionAge;
  warehouse_id: string;
  branch: string | null;
  department_id: string | null;
  department_name?: string | null;
  current_custodian_id: string | null;
  custodian_name?: string | null;
  quantity: number;
  unit: string;
  status: AssetStatus;
  po_no: string | null;
  supplier: string | null;
  invoice_no: string | null;
  purchase_date: string | null;
  jrd_no: string | null;
  cost: number | null;
  useful_life_years: number;
  salvage_value: number;
  depreciation_method: 'straight_line';
  plate_no: string | null;
  istimara_expiry: string | null;
  fahas_expiry: string | null;
  insurance_expiry: string | null;
  third_party_cert_expiry: string | null;
  last_handover_at: string | null;
  last_takeover_at: string | null;
  disposal_date?: string | null;
  disposal_proceeds_sar?: number | null;
  nbv_at_disposal_sar?: number | null;
  notes: string | null;
  source_sheet?: string | null;
  attachments?: AssetAttachment[];
  updated_at: string;
}

export interface AssetAttachment {
  id: string;
  name: string;
  kind: 'photo' | 'invoice' | 'certificate' | 'other';
  mimeType: string;
  dataUrl: string;
  uploadedAt: string;
  uploadedBy: string;
}

export type AuditItemStatus = 'pending' | 'verified' | 'missing' | 'damaged' | 'wrong_site' | 'overage';

export interface SiteAuditItem {
  asset_id: string;
  asset_code: string;
  description: string;
  tracking_type?: TrackingType;
  expected_qty?: number;
  counted_qty?: number | null;
  expected_status: AssetStatus;
  result: AuditItemStatus;
  note: string | null;
  checked_at: string | null;
}

export interface SiteAudit {
  id: string;
  audit_no: string;
  title: string;
  warehouse_id: string;
  status: 'in_progress' | 'completed';
  started_by: string;
  started_at: string;
  completed_at: string | null;
  items: SiteAuditItem[];
}

export type TransferStatus = 'requested' | 'in_transit' | 'received' | 'cancelled';

export interface AssetTransfer {
  id: string;
  transfer_no: string;
  asset_id: string;
  asset_code: string;
  asset_description: string;
  tracking_type: TrackingType;
  from_warehouse_id: string;
  to_warehouse_id: string;
  quantity: number;
  status: TransferStatus;
  pre_transfer_status?: AssetStatus | null;
  requested_by: string;
  requested_at: string;
  approved_by?: string | null;
  approved_at?: string | null;
  dispatched_by?: string | null;
  dispatched_at: string | null;
  received_by: string | null;
  received_at: string | null;
  received_qty?: number | null;
  transit_variance_qty?: number | null;
  vehicle_or_driver: string | null;
  notes: string | null;
}

export type HandoverActionType = 'handover' | 'takeover' | 'reassignment';

export interface AssetHandover {
  id: string;
  handover_no: string;
  asset_id: string;
  asset_code: string;
  asset_description: string;
  action_type: HandoverActionType;
  from_user_name: string | null;
  to_user_id: string | null;
  to_user_name: string | null;
  department_name: string | null;
  warehouse_id: string;
  handover_date: string;
  condition_at_handover: AssetStatus;
  signature_data_url: string | null;
  remarks: string | null;
  created_by: string;
}

export type MaintenanceOrderType = 'corrective' | 'preventive' | 'inspection' | 'calibration';
export type MaintenanceOrderStatus = 'open' | 'in_progress' | 'completed' | 'cancelled';

export interface MaintenanceOrder {
  id: string;
  order_no: string;
  asset_id: string;
  asset_code: string;
  asset_description: string;
  warehouse_id: string;
  order_type: MaintenanceOrderType;
  priority: 'low' | 'medium' | 'high' | 'critical';
  status: 'open' | 'in_progress' | 'completed' | 'cancelled';
  reported_issue: string;
  assigned_to: string;
  parts_cost: number;
  labor_cost: number;
  opened_at: string;
  completed_at: string | null;
  cancelled_at?: string | null;
  cancelled_by?: string | null;
  resolution_notes: string | null;
}

export interface MaintenanceSchedule {
  id: string;
  asset_id: string;
  asset_code: string;
  asset_description: string;
  warehouse_id: string;
  task_title: string;
  interval_days: number;
  last_performed_at: string;
  next_due_at: string;
  assigned_team: string;
}

export interface AuditDiff {
  field: string;
  before: string;
  after: string;
}

export interface AssetActivityLog {
  id: string;
  asset_id: string | null;
  asset_code: string | null;
  event_type: string;
  summary: string;
  diffs?: AuditDiff[];
  performed_by: string;
  created_at: string;
}

export interface Supplier {
  id: string;
  code: string;
  name: string;
  contact_person: string;
  phone: string;
  email: string;
  vat_no: string;
  city: string;
  payment_terms: string;
  lead_time_days: number;
  is_active: boolean;
}

export type ConsumableCategory =
  | 'Safety & PPE'
  | 'Electrical'
  | 'Plumbing'
  | 'Fasteners & Hardware'
  | 'Maintenance Parts'
  | 'Site Supplies';

export type BinType = 'storage' | 'quarantine' | 'hold' | 'damage';

export interface ConsumableItem {
  id: string;
  sku: string;
  name: string;
  name_ar: string;
  category: ConsumableCategory;
  unit: string;
  unit_cost: number;
  reorder_level: number;
  min_order_qty: number;
  preferred_supplier_id: string | null;
  barcode?: string | null;
  track_lots?: boolean;
  track_expiry?: boolean;
  is_active: boolean;
}

export interface ConsumableStock {
  id: string;
  item_id: string;
  warehouse_id: string;
  qty_on_hand: number;
  qty_reserved: number;
  bin_location: string;
  bin_type?: BinType;
  lot_number?: string | null;
  expiry_date?: string | null;
  updated_at: string;
}

export interface GrnLine {
  id: string;
  item_id: string;
  sku: string;
  item_name: string;
  quantity: number;
  unit_cost: number;
  lot_number?: string | null;
  expiry_date?: string | null;
}

export interface GoodsReceiptNote {
  id: string;
  grn_no: string;
  po_id?: string | null;
  po_no: string;
  supplier_id: string;
  warehouse_id: string;
  invoice_no: string;
  received_by: string;
  received_date: string;
  status: 'draft' | 'posted' | 'reversed';
  subtotal_amount?: number;
  vat_amount?: number;
  total_amount: number;
  reversed_at?: string | null;
  reversed_by?: string | null;
  notes: string | null;
  lines: GrnLine[];
}

export interface PurchaseOrderLine {
  id: string;
  item_id: string;
  sku: string;
  item_name: string;
  ordered_qty: number;
  received_qty: number;
  unit_cost: number;
}

export interface PurchaseOrder {
  id: string;
  po_no: string;
  supplier_id: string;
  warehouse_id: string;
  status: 'approved' | 'partially_received' | 'received' | 'cancelled';
  order_date: string;
  expected_date: string;
  notes: string | null;
  lines: PurchaseOrderLine[];
}

export type StockLedgerType =
  | 'GRN_IN'
  | 'GRN_REVERSAL'
  | 'MIR_OUT'
  | 'MIR_RETURN'
  | 'STO_OUT'
  | 'STO_IN'
  | 'STO_CANCEL'
  | 'ADJUSTMENT'
  | 'OPENING_BALANCE';

export interface StockLedgerEntry {
  id: string;
  warehouse_id: string;
  item_id: string;
  sku: string;
  item_name: string;
  transaction_type: StockLedgerType;
  ref_no: string;
  delta_qty: number;
  balance_after: number;
  unit_cost: number;
  lot_number?: string | null;
  performed_by: string;
  created_at: string;
  notes?: string | null;
}

export interface StockCountLine {
  id: string;
  item_id: string;
  sku: string;
  item_name: string;
  bin_location: string;
  system_qty: number;
  counted_qty: number | null;
  variance: number | null;
  notes: string | null;
}

export interface StockCountSession {
  id: string;
  count_no: string;
  title: string;
  warehouse_id: string;
  blind: boolean;
  status: 'open' | 'pending_approval' | 'completed' | 'cancelled';
  started_by: string;
  started_at: string;
  completed_at: string | null;
  lines: StockCountLine[];
}

export interface MirLine {
  id: string;
  item_id: string;
  sku: string;
  item_name: string;
  quantity: number;
}

export interface MaterialIssueRequest {
  id: string;
  mir_no: string;
  warehouse_id: string;
  department_name: string;
  requested_by: string;
  project_ref: string;
  status: 'requested' | 'approved' | 'issued' | 'rejected' | 'returned';
  requested_at: string;
  approved_by?: string | null;
  approved_at?: string | null;
  issued_by: string | null;
  issued_at: string | null;
  returned_by?: string | null;
  returned_at?: string | null;
  notes: string | null;
  lines: MirLine[];
}

export type StockTransferStatus = 'requested' | 'in_transit' | 'received' | 'cancelled';

export interface StockTransferLine {
  id: string;
  item_id: string;
  sku: string;
  item_name: string;
  quantity: number;
  unit: string;
  received_quantity?: number | null;
  variance_reason?: string | null;
}

export interface StockTransfer {
  id: string;
  transfer_no: string;
  from_warehouse_id: string;
  to_warehouse_id: string;
  status: StockTransferStatus;
  requested_by: string;
  requested_at: string;
  dispatched_by: string | null;
  dispatched_at: string | null;
  received_by: string | null;
  received_at: string | null;
  driver_or_vehicle: string | null;
  notes: string | null;
  has_variance?: boolean;
  lines: StockTransferLine[];
}

export type StockAdjustmentReason =
  | 'cycle_count'
  | 'damaged'
  | 'expired'
  | 'shrinkage'
  | 'found'
  | 'correction';

export interface StockAdjustment {
  id: string;
  adjustment_no: string;
  warehouse_id: string;
  item_id: string;
  sku: string;
  item_name: string;
  previous_qty: number;
  counted_qty: number;
  delta: number;
  reason: StockAdjustmentReason;
  status?: 'pending_approval' | 'approved' | 'rejected';
  count_session_id?: string | null;
  approved_by?: string | null;
  approved_at?: string | null;
  notes: string | null;
  performed_by: string;
  created_at: string;
}

export interface MigrationSummary {
  workbookName: string;
  processedAt: string;
  sheetsProcessed: number;
  totalAssetsImported: number;
  serializedAssets: number;
  bulkScaffoldingItems: number;
  totalAcquisitionCostSar: number;
  hygieneFixes: {
    mergedCellsForwardFilled: number;
    vehicleCodesNormalized: number;
    duplicateIdsDisambiguated: number;
    blankIdsAutoGenerated: number;
    corruptTokensSanitized: number;
    datesNormalized: number;
    straySummaryRowsSkipped: number;
  };
}

export type AssetCertType =
  | 'third_party_cert'
  | 'insurance'
  | 'calibration'
  | 'safety_inspection'
  | 'load_test'
  | 'warranty';

export interface AssetComplianceRecord {
  id: string;
  asset_id: string;
  asset_code: string;
  cert_type: AssetCertType;
  cert_number: string;
  issuing_body: string;
  issue_date: string;
  expiry_date: string;
  cost_sar: number;
  notes: string | null;
  recorded_by: string;
  recorded_at: string;
}

export interface AssetHubSeedData {
  migrationSummary: MigrationSummary;
  warehouses: Warehouse[];
  departments: Department[];
  endUsers: EndUser[];
  assets: Asset[];
  transfers: AssetTransfer[];
  handovers: AssetHandover[];
  maintenanceOrders: MaintenanceOrder[];
  maintenanceSchedules: MaintenanceSchedule[];
  activityLogs: AssetActivityLog[];
  suppliers: Supplier[];
  consumableItems: ConsumableItem[];
  consumableStock: ConsumableStock[];
  grns: GoodsReceiptNote[];
  mirs: MaterialIssueRequest[];
  stockTransfers?: StockTransfer[];
  stockAdjustments?: StockAdjustment[];
  purchaseOrders?: PurchaseOrder[];
  stockLedger?: StockLedgerEntry[];
  stockCounts?: StockCountSession[];
  siteAudits?: SiteAudit[];
  complianceRecords?: AssetComplianceRecord[];
  fleetFuelLogs?: FleetFuelLog[];
  fleetViolations?: FleetTrafficViolation[];
  fleetRenewalTickets?: FleetRenewalTicket[];
  governanceSettings?: GovernanceSettings;
  approvalDecisions?: ApprovalDecision[];
}

export interface FleetFuelLog {
  id: string;
  log_no: string;
  asset_id: string;
  asset_code: string;
  plate_no: string | null;
  date: string;
  liters: number;
  cost_sar: number;
  odometer_km: number;
  station: string;
  driver_name: string;
  flagged_anomaly: boolean;
  notes: string | null;
}

export interface FleetTrafficViolation {
  id: string;
  violation_no: string;
  asset_id: string;
  asset_code: string;
  plate_no: string | null;
  driver_name: string;
  violation_date: string;
  violation_type: string;
  fine_sar: number;
  status: 'unpaid' | 'disputed' | 'deducted' | 'paid';
  notes: string | null;
}

export interface FleetRenewalTicket {
  id: string;
  ticket_no: string;
  asset_id: string;
  asset_code: string;
  plate_no: string | null;
  doc_type: 'istimara' | 'fahas' | 'insurance' | 'third_party';
  current_expiry: string | null;
  target_renewal_date: string;
  estimated_cost_sar: number;
  status: 'pending' | 'in_progress' | 'completed';
  gro_assignee: string;
  notes: string | null;
}

export interface GovernanceSettings {
  enforce_maker_checker: boolean;
  require_transfer_approval: boolean;
  transfer_approval_threshold_sar: number;
  maintenance_approval_threshold_sar: number;
  fuel_anomaly_threshold_sar: number;
  require_mir_approval: boolean;
  require_adjustment_approval?: boolean;
}

export interface ApprovalDecision {
  id: string;
  request_type: 'transfer' | 'stock_transfer' | 'mir' | 'stock_adjustment' | 'maintenance' | 'renewal' | 'fuel';
  ref_id: string;
  ref_no: string;
  title: string;
  amount_sar: number;
  decision: 'approved' | 'rejected';
  decided_by: string;
  decided_at: string;
  reason: string | null;
}

export function isFleetAsset(asset: Asset): boolean {
  return asset.category === 'Vehicles' || Boolean(asset.plate_no && asset.plate_no.trim() !== '');
}
