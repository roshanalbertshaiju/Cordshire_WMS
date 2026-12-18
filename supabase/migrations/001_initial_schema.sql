-- ============================================================================
-- RUWA Asset Hub — Option C (Full Suite + Consumables Inventory)
-- PostgreSQL / Supabase Initial Schema, RLS Policies & Atomic RPC Functions
-- ============================================================================

CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- 1. Warehouses / Sites (14 Canonical RUWA Locations)
CREATE TABLE IF NOT EXISTS warehouses (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  code TEXT UNIQUE NOT NULL,
  name TEXT NOT NULL,
  name_ar TEXT NOT NULL,
  branch TEXT,
  location_type TEXT NOT NULL CHECK (location_type IN ('head_office', 'warehouse', 'project_site', 'accommodation')),
  city TEXT DEFAULT 'Riyadh',
  manager_name TEXT,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 2. Departments
CREATE TABLE IF NOT EXISTS departments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  code TEXT UNIQUE NOT NULL,
  name TEXT NOT NULL,
  name_ar TEXT NOT NULL,
  warehouse_id UUID REFERENCES warehouses(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 3. End Users / Custodians / Foremen
CREATE TABLE IF NOT EXISTS end_users (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  employee_no TEXT UNIQUE NOT NULL,
  full_name TEXT NOT NULL,
  role_title TEXT,
  department_id UUID REFERENCES departments(id) ON DELETE SET NULL,
  warehouse_id UUID REFERENCES warehouses(id) ON DELETE SET NULL,
  phone TEXT,
  email TEXT,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 4. Assets (Serialized Fixed Assets + Bulk Scaffolding)
CREATE TABLE IF NOT EXISTS assets (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  asset_number SERIAL,
  asset_code TEXT UNIQUE NOT NULL,
  old_code TEXT,
  serial_no TEXT,
  tracking_type TEXT NOT NULL DEFAULT 'serialized' CHECK (tracking_type IN ('serialized', 'bulk')),
  category TEXT NOT NULL,
  description TEXT NOT NULL,
  description_ar TEXT,
  model TEXT,
  brand TEXT,
  condition_age TEXT NOT NULL DEFAULT 'USED' CHECK (condition_age IN ('NEW', 'OLD', 'USED')),
  warehouse_id UUID NOT NULL REFERENCES warehouses(id),
  branch TEXT,
  department_id UUID REFERENCES departments(id) ON DELETE SET NULL,
  current_custodian_id UUID REFERENCES end_users(id) ON DELETE SET NULL,
  quantity NUMERIC(12, 2) NOT NULL DEFAULT 1 CHECK (quantity >= 0),
  unit TEXT NOT NULL DEFAULT 'EA',
  status TEXT NOT NULL DEFAULT 'WORKING' CHECK (
    status IN ('WORKING', 'GOOD_CONDITION', 'UNDER_MAINTENANCE', 'IN_TRANSIT', 'BAD_CONDITION', 'DAMAGED', 'DISPOSED')
  ),
  po_no TEXT,
  supplier TEXT,
  invoice_no TEXT,
  purchase_date DATE,
  jrd_no TEXT,
  cost NUMERIC(12, 2) CHECK (cost IS NULL OR cost >= 0),
  useful_life_years INTEGER NOT NULL DEFAULT 5 CHECK (useful_life_years >= 1),
  salvage_value NUMERIC(12, 2) NOT NULL DEFAULT 0 CHECK (salvage_value >= 0),
  depreciation_method TEXT NOT NULL DEFAULT 'straight_line',
  plate_no TEXT,
  istimara_expiry DATE,
  fahas_expiry DATE,
  insurance_expiry DATE,
  third_party_cert_expiry DATE,
  last_handover_at TIMESTAMPTZ,
  last_takeover_at TIMESTAMPTZ,
  disposal_date DATE,
  disposal_proceeds_sar NUMERIC(12, 2),
  nbv_at_disposal_sar NUMERIC(12, 2),
  notes TEXT,
  photo_url TEXT,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT chk_costed_asset_has_date CHECK (cost IS NULL OR cost = 0 OR purchase_date IS NOT NULL)
);

CREATE INDEX IF NOT EXISTS idx_assets_warehouse ON assets(warehouse_id);
CREATE INDEX IF NOT EXISTS idx_assets_category ON assets(category);
CREATE INDEX IF NOT EXISTS idx_assets_status ON assets(status);
CREATE INDEX IF NOT EXISTS idx_assets_custodian ON assets(current_custodian_id);
CREATE INDEX IF NOT EXISTS idx_assets_tracking ON assets(tracking_type);

-- 5. Inter-Site Asset Transfers
CREATE TABLE IF NOT EXISTS asset_transfers (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  transfer_no TEXT UNIQUE NOT NULL,
  asset_id UUID NOT NULL REFERENCES assets(id) ON DELETE CASCADE,
  from_warehouse_id UUID NOT NULL REFERENCES warehouses(id),
  to_warehouse_id UUID NOT NULL REFERENCES warehouses(id),
  quantity NUMERIC(12, 2) NOT NULL DEFAULT 1 CHECK (quantity > 0),
  status TEXT NOT NULL DEFAULT 'requested' CHECK (status IN ('requested', 'in_transit', 'received', 'cancelled')),
  pre_transfer_status TEXT,
  requested_by TEXT NOT NULL,
  requested_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  approved_by TEXT,
  approved_at TIMESTAMPTZ,
  dispatched_by TEXT,
  dispatched_at TIMESTAMPTZ,
  received_by TEXT,
  received_at TIMESTAMPTZ,
  received_qty NUMERIC(12, 2),
  transit_variance_qty NUMERIC(12, 2),
  vehicle_or_driver TEXT,
  notes TEXT,
  CHECK (from_warehouse_id <> to_warehouse_id)
);

CREATE INDEX IF NOT EXISTS idx_transfers_status ON asset_transfers(status);

-- 6. Handover & Takeover (Custody Sign-Off)
CREATE TABLE IF NOT EXISTS asset_handovers (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  handover_no TEXT UNIQUE NOT NULL,
  asset_id UUID NOT NULL REFERENCES assets(id) ON DELETE CASCADE,
  action_type TEXT NOT NULL CHECK (action_type IN ('handover', 'takeover', 'reassignment')),
  from_user_id UUID REFERENCES end_users(id) ON DELETE SET NULL,
  to_user_id UUID REFERENCES end_users(id) ON DELETE SET NULL,
  department_id UUID REFERENCES departments(id) ON DELETE SET NULL,
  warehouse_id UUID NOT NULL REFERENCES warehouses(id),
  handover_date DATE NOT NULL DEFAULT CURRENT_DATE,
  takeover_date DATE,
  condition_at_handover TEXT NOT NULL,
  signature_data_url TEXT,
  signed_document_url TEXT,
  remarks TEXT,
  created_by TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 7. Maintenance Schedules & Orders (CMMS)
CREATE TABLE IF NOT EXISTS maintenance_schedules (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  asset_id UUID NOT NULL REFERENCES assets(id) ON DELETE CASCADE,
  task_title TEXT NOT NULL,
  interval_days INTEGER NOT NULL DEFAULT 90,
  last_performed_at DATE,
  next_due_at DATE NOT NULL,
  assigned_team TEXT
);

CREATE TABLE IF NOT EXISTS maintenance_orders (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  order_no TEXT UNIQUE NOT NULL,
  asset_id UUID NOT NULL REFERENCES assets(id) ON DELETE CASCADE,
  warehouse_id UUID NOT NULL REFERENCES warehouses(id),
  order_type TEXT NOT NULL CHECK (order_type IN ('corrective', 'preventive', 'inspection', 'calibration')),
  priority TEXT NOT NULL DEFAULT 'medium' CHECK (priority IN ('low', 'medium', 'high', 'critical')),
  status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'in_progress', 'completed', 'cancelled')),
  reported_issue TEXT NOT NULL,
  assigned_to TEXT,
  parts_cost NUMERIC(12, 2) NOT NULL DEFAULT 0,
  labor_cost NUMERIC(12, 2) NOT NULL DEFAULT 0,
  opened_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  completed_at TIMESTAMPTZ,
  cancelled_at TIMESTAMPTZ,
  cancelled_by TEXT,
  resolution_notes TEXT
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_open_wo_per_asset
  ON maintenance_orders(asset_id) WHERE status IN ('open', 'in_progress');

-- 8. Immutable Asset Activity Audit Trail
CREATE TABLE IF NOT EXISTS asset_activity_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  asset_id UUID REFERENCES assets(id) ON DELETE SET NULL,
  event_type TEXT NOT NULL,
  summary TEXT NOT NULL,
  old_values JSONB,
  new_values JSONB,
  performed_by TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_activity_created ON asset_activity_logs(created_at DESC);

-- 9. Option C: Consumables Inventory, Suppliers, GRN & MIR
CREATE TABLE IF NOT EXISTS suppliers (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  code TEXT UNIQUE NOT NULL,
  name TEXT NOT NULL,
  contact_person TEXT,
  phone TEXT,
  email TEXT,
  vat_no TEXT,
  city TEXT DEFAULT 'Riyadh',
  payment_terms TEXT DEFAULT 'Net 30',
  lead_time_days INTEGER NOT NULL DEFAULT 5,
  is_active BOOLEAN NOT NULL DEFAULT TRUE
);

CREATE TABLE IF NOT EXISTS consumable_items (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  sku TEXT UNIQUE NOT NULL,
  name TEXT NOT NULL,
  name_ar TEXT,
  category TEXT NOT NULL CHECK (
    category IN ('Safety & PPE', 'Electrical', 'Plumbing', 'Fasteners & Hardware', 'Maintenance Parts', 'Site Supplies')
  ),
  unit TEXT NOT NULL DEFAULT 'PCS',
  unit_cost NUMERIC(12, 2) NOT NULL DEFAULT 0,
  reorder_level NUMERIC(12, 2) NOT NULL DEFAULT 10,
  min_order_qty NUMERIC(12, 2) NOT NULL DEFAULT 25,
  preferred_supplier_id UUID REFERENCES suppliers(id) ON DELETE SET NULL,
  is_active BOOLEAN NOT NULL DEFAULT TRUE
);

CREATE TABLE IF NOT EXISTS consumable_stock (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  item_id UUID NOT NULL REFERENCES consumable_items(id) ON DELETE CASCADE,
  warehouse_id UUID NOT NULL REFERENCES warehouses(id) ON DELETE CASCADE,
  qty_on_hand NUMERIC(12, 2) NOT NULL DEFAULT 0,
  qty_reserved NUMERIC(12, 2) NOT NULL DEFAULT 0,
  bin_location TEXT,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE(item_id, warehouse_id),
  CONSTRAINT chk_stock_nonneg_reserved CHECK (qty_on_hand >= 0 AND qty_reserved >= 0 AND qty_reserved <= qty_on_hand)
);

CREATE TABLE IF NOT EXISTS goods_receipt_notes (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  grn_no TEXT UNIQUE NOT NULL,
  po_no TEXT,
  supplier_id UUID REFERENCES suppliers(id),
  warehouse_id UUID NOT NULL REFERENCES warehouses(id),
  invoice_no TEXT,
  received_by TEXT NOT NULL,
  received_date DATE NOT NULL DEFAULT CURRENT_DATE,
  status TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'posted', 'reversed')),
  subtotal_amount NUMERIC(12, 2) NOT NULL DEFAULT 0,
  vat_amount NUMERIC(12, 2) NOT NULL DEFAULT 0,
  total_amount NUMERIC(12, 2) NOT NULL DEFAULT 0,
  reversed_at TIMESTAMPTZ,
  reversed_by TEXT,
  notes TEXT
);

CREATE TABLE IF NOT EXISTS grn_lines (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  grn_id UUID NOT NULL REFERENCES goods_receipt_notes(id) ON DELETE CASCADE,
  item_id UUID NOT NULL REFERENCES consumable_items(id),
  quantity NUMERIC(12, 2) NOT NULL CHECK (quantity > 0),
  unit_cost NUMERIC(12, 2) NOT NULL DEFAULT 0 CHECK (unit_cost >= 0)
);

CREATE TABLE IF NOT EXISTS material_issue_requests (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  mir_no TEXT UNIQUE NOT NULL,
  warehouse_id UUID NOT NULL REFERENCES warehouses(id),
  department_id UUID REFERENCES departments(id),
  requested_by TEXT NOT NULL,
  project_ref TEXT,
  status TEXT NOT NULL DEFAULT 'requested' CHECK (status IN ('requested', 'approved', 'issued', 'rejected', 'returned')),
  requested_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  approved_by TEXT,
  approved_at TIMESTAMPTZ,
  issued_by TEXT,
  issued_at TIMESTAMPTZ,
  returned_by TEXT,
  returned_at TIMESTAMPTZ,
  notes TEXT
);

CREATE TABLE IF NOT EXISTS mir_lines (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  mir_id UUID NOT NULL REFERENCES material_issue_requests(id) ON DELETE CASCADE,
  item_id UUID NOT NULL REFERENCES consumable_items(id),
  quantity NUMERIC(12, 2) NOT NULL CHECK (quantity > 0),
  CONSTRAINT uq_mir_lines_item UNIQUE (mir_id, item_id)
);

-- 10. Site Audits, Governance & Warehouse Scope Tables (Client-Store Parity)
CREATE TABLE IF NOT EXISTS site_audits (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  audit_no TEXT UNIQUE NOT NULL,
  title TEXT NOT NULL,
  warehouse_id UUID NOT NULL REFERENCES warehouses(id),
  status TEXT NOT NULL DEFAULT 'in_progress' CHECK (status IN ('in_progress', 'completed')),
  started_by TEXT NOT NULL,
  started_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  completed_at TIMESTAMPTZ
);

CREATE TABLE IF NOT EXISTS site_audit_items (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  audit_id UUID NOT NULL REFERENCES site_audits(id) ON DELETE CASCADE,
  asset_id UUID NOT NULL REFERENCES assets(id) ON DELETE CASCADE,
  expected_qty NUMERIC(12, 2) NOT NULL DEFAULT 1,
  counted_qty NUMERIC(12, 2),
  expected_status TEXT NOT NULL,
  result TEXT NOT NULL DEFAULT 'pending' CHECK (result IN ('pending', 'verified', 'missing', 'damaged', 'wrong_site', 'overage')),
  note TEXT,
  checked_at TIMESTAMPTZ,
  UNIQUE(audit_id, asset_id)
);

CREATE TABLE IF NOT EXISTS governance_settings (
  id BOOLEAN PRIMARY KEY DEFAULT TRUE CHECK (id = TRUE),
  enforce_maker_checker BOOLEAN NOT NULL DEFAULT TRUE,
  require_transfer_approval BOOLEAN NOT NULL DEFAULT TRUE,
  transfer_approval_threshold_sar NUMERIC(12, 2) NOT NULL DEFAULT 10000,
  maintenance_approval_threshold_sar NUMERIC(12, 2) NOT NULL DEFAULT 5000,
  fuel_anomaly_threshold_sar NUMERIC(12, 2) NOT NULL DEFAULT 650,
  require_mir_approval BOOLEAN NOT NULL DEFAULT TRUE,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS approval_decisions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  request_type TEXT NOT NULL CHECK (request_type IN ('transfer', 'mir', 'maintenance', 'renewal', 'fuel')),
  ref_id UUID NOT NULL,
  ref_no TEXT NOT NULL,
  title TEXT NOT NULL,
  amount_sar NUMERIC(12, 2) NOT NULL DEFAULT 0,
  decision TEXT NOT NULL CHECK (decision IN ('approved', 'rejected')),
  decided_by TEXT NOT NULL,
  decided_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  reason TEXT
);

CREATE TABLE IF NOT EXISTS user_warehouse_scopes (
  user_id UUID NOT NULL,
  warehouse_id UUID NOT NULL REFERENCES warehouses(id) ON DELETE CASCADE,
  PRIMARY KEY (user_id, warehouse_id)
);

-- Prevent resurrection or mutation of DISPOSED assets
CREATE OR REPLACE FUNCTION prevent_disposed_resurrection()
RETURNS TRIGGER LANGUAGE plpgsql AS $$
BEGIN
  IF OLD.status = 'DISPOSED' AND NEW.status <> 'DISPOSED' THEN
    RAISE EXCEPTION 'DISPOSED is a terminal asset status and cannot be reversed';
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_prevent_disposed_resurrection ON assets;
CREATE TRIGGER trg_prevent_disposed_resurrection
  BEFORE UPDATE ON assets
  FOR EACH ROW EXECUTE FUNCTION prevent_disposed_resurrection();

-- ============================================================================
-- Authorization Helpers & Atomic ACID RPC Functions (Hardened)
-- ============================================================================

CREATE OR REPLACE FUNCTION current_app_role()
RETURNS TEXT LANGUAGE sql STABLE AS $$
  SELECT COALESCE(auth.jwt() -> 'app_metadata' ->> 'role', 'viewer');
$$;

CREATE OR REPLACE FUNCTION current_app_actor()
RETURNS TEXT LANGUAGE sql STABLE AS $$
  SELECT COALESCE(
    auth.jwt() -> 'user_metadata' ->> 'full_name',
    auth.jwt() ->> 'email',
    auth.uid()::TEXT,
    'system'
  );
$$;

CREATE OR REPLACE FUNCTION has_warehouse_scope(p_warehouse_id UUID)
RETURNS BOOLEAN LANGUAGE sql STABLE AS $$
  SELECT current_app_role() IN ('admin', 'warehouse_manager')
    OR NOT EXISTS (SELECT 1 FROM user_warehouse_scopes WHERE user_id = auth.uid())
    OR EXISTS (SELECT 1 FROM user_warehouse_scopes WHERE user_id = auth.uid() AND warehouse_id = p_warehouse_id);
$$;

CREATE OR REPLACE FUNCTION dispatch_asset_transfer(p_transfer_id UUID, p_actor TEXT DEFAULT NULL)
RETURNS VOID LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
  v_transfer RECORD;
  v_asset RECORD;
  v_gov RECORD;
  v_role TEXT := current_app_role();
  v_actor TEXT := current_app_actor();
BEGIN
  IF v_role NOT IN ('admin', 'warehouse_manager', 'storekeeper') THEN
    RAISE EXCEPTION 'Forbidden: role % cannot dispatch transfers', v_role;
  END IF;

  SELECT * INTO v_transfer FROM asset_transfers WHERE id = p_transfer_id FOR UPDATE;
  IF NOT FOUND OR v_transfer.status <> 'requested' THEN
    RAISE EXCEPTION 'Transfer not eligible for dispatch';
  END IF;
  IF NOT has_warehouse_scope(v_transfer.from_warehouse_id) THEN
    RAISE EXCEPTION 'Forbidden: no warehouse scope for origin site';
  END IF;

  SELECT * INTO v_asset FROM assets WHERE id = v_transfer.asset_id FOR UPDATE;
  IF NOT FOUND OR v_asset.status IN ('DISPOSED', 'IN_TRANSIT', 'UNDER_MAINTENANCE') THEN
    RAISE EXCEPTION 'Asset is not eligible for dispatch (status: %)', v_asset.status;
  END IF;

  SELECT * INTO v_gov FROM governance_settings WHERE id = TRUE;
  IF FOUND THEN
    IF (v_gov.require_transfer_approval OR COALESCE(v_asset.cost, 0) >= v_gov.transfer_approval_threshold_sar)
       AND v_transfer.approved_by IS NULL THEN
      RAISE EXCEPTION 'Transfer % requires manager approval before dispatch', v_transfer.transfer_no;
    END IF;
    IF v_gov.enforce_maker_checker AND v_transfer.requested_by = v_actor AND v_role <> 'admin' THEN
      RAISE EXCEPTION 'Maker-Checker: requestor cannot dispatch own transfer';
    END IF;
  END IF;

  IF v_asset.tracking_type = 'bulk' AND v_asset.quantity < v_transfer.quantity THEN
    RAISE EXCEPTION 'Insufficient bulk quantity at origin';
  END IF;

  UPDATE asset_transfers
  SET status = 'in_transit',
      pre_transfer_status = v_asset.status,
      dispatched_by = v_actor,
      dispatched_at = NOW()
  WHERE id = p_transfer_id;

  IF v_asset.tracking_type = 'serialized' THEN
    UPDATE assets SET status = 'IN_TRANSIT', updated_at = NOW() WHERE id = v_transfer.asset_id;
  ELSE
    UPDATE assets SET quantity = quantity - v_transfer.quantity, updated_at = NOW() WHERE id = v_transfer.asset_id;
  END IF;

  INSERT INTO asset_activity_logs(asset_id, event_type, summary, performed_by)
  VALUES (v_transfer.asset_id, 'TRANSFER_DISPATCHED', 'Dispatched transfer ' || v_transfer.transfer_no, v_actor);
END;
$$;

CREATE OR REPLACE FUNCTION complete_asset_transfer(
  p_transfer_id UUID,
  p_receiver TEXT DEFAULT NULL,
  p_arrival_condition TEXT DEFAULT 'GOOD',
  p_received_qty NUMERIC DEFAULT NULL
)
RETURNS VOID LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
  v_transfer RECORD;
  v_asset RECORD;
  v_gov RECORD;
  v_role TEXT := current_app_role();
  v_actor TEXT := current_app_actor();
  v_qty NUMERIC;
  v_variance NUMERIC;
  v_target_status TEXT;
  v_total_before NUMERIC;
  v_ratio NUMERIC;
  v_child_cost NUMERIC;
  v_child_salvage NUMERIC;
BEGIN
  IF v_role NOT IN ('admin', 'warehouse_manager', 'storekeeper') THEN
    RAISE EXCEPTION 'Forbidden: role % cannot receive transfers', v_role;
  END IF;

  SELECT * INTO v_transfer FROM asset_transfers WHERE id = p_transfer_id FOR UPDATE;
  IF NOT FOUND OR v_transfer.status <> 'in_transit' THEN
    RAISE EXCEPTION 'Transfer not in transit';
  END IF;
  IF NOT has_warehouse_scope(v_transfer.to_warehouse_id) THEN
    RAISE EXCEPTION 'Forbidden: no warehouse scope for destination site';
  END IF;

  SELECT * INTO v_gov FROM governance_settings WHERE id = TRUE;
  IF FOUND AND v_gov.enforce_maker_checker AND v_transfer.dispatched_by = v_actor AND v_role <> 'admin' THEN
    RAISE EXCEPTION 'Maker-Checker: dispatcher cannot confirm receipt';
  END IF;

  v_qty := COALESCE(p_received_qty, v_transfer.quantity);
  IF v_qty <= 0 OR v_qty > v_transfer.quantity THEN
    RAISE EXCEPTION 'Received quantity must be between 1 and %', v_transfer.quantity;
  END IF;

  v_variance := v_transfer.quantity - v_qty;
  v_target_status := CASE WHEN UPPER(COALESCE(p_arrival_condition, 'GOOD')) = 'DAMAGED' THEN 'DAMAGED' ELSE 'WORKING' END;

  SELECT * INTO v_asset FROM assets WHERE id = v_transfer.asset_id FOR UPDATE;

  UPDATE asset_transfers
  SET status = 'received',
      received_by = v_actor,
      received_at = NOW(),
      received_qty = v_qty,
      transit_variance_qty = v_variance
  WHERE id = p_transfer_id;

  IF v_asset.tracking_type = 'serialized' THEN
    UPDATE assets
    SET warehouse_id = v_transfer.to_warehouse_id, status = v_target_status, updated_at = NOW()
    WHERE id = v_transfer.asset_id;
  ELSE
    v_total_before := v_asset.quantity + v_transfer.quantity;
    IF v_asset.quantity = 0 AND v_variance = 0 THEN
      UPDATE assets
      SET warehouse_id = v_transfer.to_warehouse_id, quantity = v_qty, status = v_target_status, updated_at = NOW()
      WHERE id = v_transfer.asset_id;
    ELSE
      v_ratio := CASE WHEN v_total_before > 0 THEN v_qty / v_total_before ELSE 0 END;
      v_child_cost := CASE WHEN v_asset.cost IS NOT NULL THEN ROUND(v_asset.cost * v_ratio, 2) ELSE NULL END;
      v_child_salvage := ROUND(v_asset.salvage_value * v_ratio, 2);

      UPDATE assets
      SET cost = CASE WHEN cost IS NOT NULL THEN ROUND(cost - v_child_cost, 2) ELSE NULL END,
          salvage_value = ROUND(salvage_value - v_child_salvage, 2),
          updated_at = NOW()
      WHERE id = v_asset.id;

      INSERT INTO assets(
        asset_code, old_code, serial_no, tracking_type, category, description, description_ar,
        model, brand, condition_age, warehouse_id, branch, department_id, quantity, unit, status,
        po_no, supplier, invoice_no, purchase_date, jrd_no, cost, useful_life_years, salvage_value,
        depreciation_method, notes
      ) VALUES (
        v_asset.asset_code || '-T' || TO_CHAR(NOW(), 'YYMMDDHH24MISS'),
        v_asset.old_code, v_asset.serial_no, 'bulk', v_asset.category, v_asset.description, v_asset.description_ar,
        v_asset.model, v_asset.brand, v_asset.condition_age, v_transfer.to_warehouse_id, v_asset.branch,
        v_asset.department_id, v_qty, v_asset.unit, v_target_status, v_asset.po_no, v_asset.supplier,
        v_asset.invoice_no, v_asset.purchase_date, v_asset.jrd_no, v_child_cost, v_asset.useful_life_years,
        v_child_salvage, v_asset.depreciation_method, v_asset.notes
      );
    END IF;
  END IF;

  INSERT INTO asset_activity_logs(asset_id, event_type, summary, performed_by)
  VALUES (v_transfer.asset_id, 'TRANSFER_RECEIVED', 'Received transfer ' || v_transfer.transfer_no, v_actor);
END;
$$;

CREATE OR REPLACE FUNCTION cancel_asset_transfer(p_transfer_id UUID)
RETURNS VOID LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
  v_transfer RECORD;
  v_asset RECORD;
  v_role TEXT := current_app_role();
  v_actor TEXT := current_app_actor();
BEGIN
  IF v_role NOT IN ('admin', 'warehouse_manager', 'storekeeper') THEN
    RAISE EXCEPTION 'Forbidden: role % cannot cancel transfers', v_role;
  END IF;

  SELECT * INTO v_transfer FROM asset_transfers WHERE id = p_transfer_id FOR UPDATE;
  IF NOT FOUND OR v_transfer.status NOT IN ('requested', 'in_transit') THEN
    RAISE EXCEPTION 'Transfer not eligible for cancellation';
  END IF;
  IF v_transfer.status = 'in_transit' AND v_role NOT IN ('admin', 'warehouse_manager') THEN
    RAISE EXCEPTION 'Only Admin or Warehouse Manager can cancel an in-transit transfer';
  END IF;

  SELECT * INTO v_asset FROM assets WHERE id = v_transfer.asset_id FOR UPDATE;
  UPDATE asset_transfers SET status = 'cancelled' WHERE id = p_transfer_id;

  IF v_transfer.status = 'in_transit' THEN
    IF v_asset.tracking_type = 'serialized' THEN
      UPDATE assets SET status = COALESCE(v_transfer.pre_transfer_status, 'WORKING'), updated_at = NOW()
      WHERE id = v_asset.id AND status = 'IN_TRANSIT';
    ELSE
      UPDATE assets SET quantity = quantity + v_transfer.quantity, updated_at = NOW()
      WHERE id = v_asset.id;
    END IF;
  END IF;

  INSERT INTO asset_activity_logs(asset_id, event_type, summary, performed_by)
  VALUES (v_transfer.asset_id, 'TRANSFER_CANCELLED', 'Cancelled transfer ' || v_transfer.transfer_no, v_actor);
END;
$$;

CREATE OR REPLACE FUNCTION record_asset_handover(
  p_asset_id UUID,
  p_action_type TEXT,
  p_to_user_id UUID,
  p_warehouse_id UUID,
  p_condition TEXT,
  p_signature TEXT,
  p_actor TEXT DEFAULT NULL
) RETURNS UUID LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
  v_id UUID;
  v_no TEXT;
  v_asset RECORD;
  v_role TEXT := current_app_role();
  v_actor TEXT := current_app_actor();
BEGIN
  IF v_role NOT IN ('admin', 'warehouse_manager', 'storekeeper') THEN
    RAISE EXCEPTION 'Forbidden: role % cannot record handovers', v_role;
  END IF;
  IF p_condition IN ('DISPOSED', 'IN_TRANSIT', 'UNDER_MAINTENANCE') THEN
    RAISE EXCEPTION 'Invalid handover condition: %', p_condition;
  END IF;

  SELECT * INTO v_asset FROM assets WHERE id = p_asset_id FOR UPDATE;
  IF NOT FOUND OR v_asset.status IN ('DISPOSED', 'IN_TRANSIT', 'UNDER_MAINTENANCE') THEN
    RAISE EXCEPTION 'Asset not eligible for handover (status: %)', v_asset.status;
  END IF;

  v_no := 'HO-' || TO_CHAR(NOW(), 'YYYYMMDD-HH24MISS') || '-' || SUBSTR(gen_random_uuid()::TEXT, 1, 4);
  INSERT INTO asset_handovers(
    handover_no, asset_id, action_type, to_user_id, warehouse_id,
    condition_at_handover, signature_data_url, created_by
  ) VALUES (
    v_no, p_asset_id, p_action_type, p_to_user_id, p_warehouse_id,
    p_condition, p_signature, v_actor
  ) RETURNING id INTO v_id;

  UPDATE assets
  SET current_custodian_id = CASE WHEN p_action_type = 'takeover' THEN NULL ELSE p_to_user_id END,
      status = p_condition,
      last_handover_at = CASE WHEN p_action_type <> 'takeover' THEN NOW() ELSE last_handover_at END,
      last_takeover_at = CASE WHEN p_action_type = 'takeover' THEN NOW() ELSE last_takeover_at END,
      updated_at = NOW()
  WHERE id = p_asset_id;

  INSERT INTO asset_activity_logs(asset_id, event_type, summary, performed_by)
  VALUES (p_asset_id, UPPER(p_action_type), 'Recorded ' || p_action_type || ' ' || v_no, v_actor);

  RETURN v_id;
END;
$$;

CREATE OR REPLACE FUNCTION complete_maintenance_order(
  p_order_id UUID,
  p_parts_cost NUMERIC,
  p_labor_cost NUMERIC,
  p_notes TEXT,
  p_actor TEXT DEFAULT NULL
) RETURNS VOID LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
  v_order RECORD;
  v_role TEXT := current_app_role();
  v_actor TEXT := current_app_actor();
BEGIN
  IF v_role NOT IN ('admin', 'warehouse_manager', 'maintenance_tech') THEN
    RAISE EXCEPTION 'Forbidden: role % cannot complete maintenance orders', v_role;
  END IF;

  SELECT * INTO v_order FROM maintenance_orders WHERE id = p_order_id FOR UPDATE;
  IF NOT FOUND OR v_order.status NOT IN ('open', 'in_progress') THEN
    RAISE EXCEPTION 'Maintenance order not eligible for completion';
  END IF;

  UPDATE maintenance_orders
  SET status = 'completed', parts_cost = p_parts_cost, labor_cost = p_labor_cost,
      resolution_notes = p_notes, completed_at = NOW()
  WHERE id = p_order_id;

  UPDATE assets SET status = 'WORKING', updated_at = NOW()
  WHERE id = v_order.asset_id AND status <> 'DISPOSED';

  INSERT INTO asset_activity_logs(asset_id, event_type, summary, performed_by)
  VALUES (v_order.asset_id, 'MAINTENANCE_COMPLETED', 'Completed WO ' || v_order.order_no, v_actor);
END;
$$;

CREATE OR REPLACE FUNCTION post_grn(p_grn_id UUID, p_actor TEXT DEFAULT NULL)
RETURNS VOID LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
  v_grn RECORD;
  v_line RECORD;
  v_role TEXT := current_app_role();
  v_actor TEXT := current_app_actor();
BEGIN
  IF v_role NOT IN ('admin', 'warehouse_manager', 'storekeeper') THEN
    RAISE EXCEPTION 'Forbidden: role % cannot post GRNs', v_role;
  END IF;

  SELECT * INTO v_grn FROM goods_receipt_notes WHERE id = p_grn_id FOR UPDATE;
  IF NOT FOUND OR v_grn.status <> 'draft' THEN
    RAISE EXCEPTION 'GRN must be in draft status to post';
  END IF;
  IF NOT has_warehouse_scope(v_grn.warehouse_id) THEN
    RAISE EXCEPTION 'Forbidden: no warehouse scope for GRN site';
  END IF;

  FOR v_line IN SELECT * FROM grn_lines WHERE grn_id = p_grn_id LOOP
    INSERT INTO consumable_stock(item_id, warehouse_id, qty_on_hand, updated_at)
    VALUES (v_line.item_id, v_grn.warehouse_id, v_line.quantity, NOW())
    ON CONFLICT (item_id, warehouse_id)
    DO UPDATE SET qty_on_hand = consumable_stock.qty_on_hand + EXCLUDED.qty_on_hand, updated_at = NOW();
  END LOOP;

  UPDATE goods_receipt_notes SET status = 'posted' WHERE id = p_grn_id;

  INSERT INTO asset_activity_logs(event_type, summary, performed_by)
  VALUES ('GRN_POSTED', 'Posted GRN ' || v_grn.grn_no, v_actor);
END;
$$;

CREATE OR REPLACE FUNCTION reverse_grn(p_grn_id UUID)
RETURNS VOID LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
  v_grn RECORD;
  v_line RECORD;
  v_avail NUMERIC;
  v_role TEXT := current_app_role();
  v_actor TEXT := current_app_actor();
BEGIN
  IF v_role NOT IN ('admin', 'warehouse_manager') THEN
    RAISE EXCEPTION 'Only Admin or Warehouse Manager can reverse a posted GRN';
  END IF;

  SELECT * INTO v_grn FROM goods_receipt_notes WHERE id = p_grn_id FOR UPDATE;
  IF NOT FOUND OR v_grn.status <> 'posted' THEN
    RAISE EXCEPTION 'Only posted GRNs can be reversed';
  END IF;

  FOR v_line IN SELECT * FROM grn_lines WHERE grn_id = p_grn_id LOOP
    SELECT (qty_on_hand - qty_reserved) INTO v_avail FROM consumable_stock
    WHERE item_id = v_line.item_id AND warehouse_id = v_grn.warehouse_id FOR UPDATE;
    IF v_avail IS NULL OR v_avail < v_line.quantity THEN
      RAISE EXCEPTION 'Insufficient unreserved stock to reverse item %', v_line.item_id;
    END IF;
    UPDATE consumable_stock SET qty_on_hand = qty_on_hand - v_line.quantity, updated_at = NOW()
    WHERE item_id = v_line.item_id AND warehouse_id = v_grn.warehouse_id;
  END LOOP;

  UPDATE goods_receipt_notes SET status = 'reversed', reversed_at = NOW(), reversed_by = v_actor WHERE id = p_grn_id;
  INSERT INTO asset_activity_logs(event_type, summary, performed_by)
  VALUES ('GRN_REVERSED', 'Reversed GRN ' || v_grn.grn_no, v_actor);
END;
$$;

CREATE OR REPLACE FUNCTION approve_mir(p_mir_id UUID)
RETURNS VOID LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
  v_mir RECORD;
  v_line RECORD;
  v_gov RECORD;
  v_avail NUMERIC;
  v_role TEXT := current_app_role();
  v_actor TEXT := current_app_actor();
BEGIN
  IF v_role NOT IN ('admin', 'warehouse_manager') THEN
    RAISE EXCEPTION 'Only Admin or Warehouse Manager can approve MIRs';
  END IF;

  SELECT * INTO v_mir FROM material_issue_requests WHERE id = p_mir_id FOR UPDATE;
  IF NOT FOUND OR v_mir.status <> 'requested' THEN
    RAISE EXCEPTION 'MIR is not in requested state';
  END IF;

  SELECT * INTO v_gov FROM governance_settings WHERE id = TRUE;
  IF FOUND AND v_gov.enforce_maker_checker AND v_mir.requested_by = v_actor AND v_role <> 'admin' THEN
    RAISE EXCEPTION 'Maker-Checker: cannot approve own MIR';
  END IF;

  FOR v_line IN SELECT * FROM mir_lines WHERE mir_id = p_mir_id LOOP
    SELECT (qty_on_hand - qty_reserved) INTO v_avail FROM consumable_stock
    WHERE item_id = v_line.item_id AND warehouse_id = v_mir.warehouse_id FOR UPDATE;
    IF v_avail IS NULL OR v_avail < v_line.quantity THEN
      RAISE EXCEPTION 'Insufficient unreserved stock to reserve item %', v_line.item_id;
    END IF;
    UPDATE consumable_stock SET qty_reserved = qty_reserved + v_line.quantity, updated_at = NOW()
    WHERE item_id = v_line.item_id AND warehouse_id = v_mir.warehouse_id;
  END LOOP;

  UPDATE material_issue_requests
  SET status = 'approved', approved_by = v_actor, approved_at = NOW()
  WHERE id = p_mir_id;

  INSERT INTO asset_activity_logs(event_type, summary, performed_by)
  VALUES ('MIR_APPROVED', 'Approved MIR ' || v_mir.mir_no, v_actor);
END;
$$;

CREATE OR REPLACE FUNCTION issue_mir(p_mir_id UUID, p_actor TEXT DEFAULT NULL)
RETURNS VOID LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
  v_mir RECORD;
  v_line RECORD;
  v_gov RECORD;
  v_avail NUMERIC;
  v_role TEXT := current_app_role();
  v_actor TEXT := current_app_actor();
  v_require_approval BOOLEAN := TRUE;
BEGIN
  IF v_role NOT IN ('admin', 'warehouse_manager', 'storekeeper') THEN
    RAISE EXCEPTION 'Forbidden: role % cannot issue MIRs', v_role;
  END IF;

  SELECT * INTO v_mir FROM material_issue_requests WHERE id = p_mir_id FOR UPDATE;
  IF NOT FOUND OR v_mir.status IN ('issued', 'rejected', 'returned') THEN
    RAISE EXCEPTION 'MIR not eligible for issuance';
  END IF;
  IF NOT has_warehouse_scope(v_mir.warehouse_id) THEN
    RAISE EXCEPTION 'Forbidden: no warehouse scope for MIR site';
  END IF;

  SELECT * INTO v_gov FROM governance_settings WHERE id = TRUE;
  IF FOUND THEN
    v_require_approval := v_gov.require_mir_approval;
    IF v_gov.enforce_maker_checker AND v_mir.requested_by = v_actor AND v_role <> 'admin' THEN
      RAISE EXCEPTION 'Maker-Checker: requestor cannot issue own MIR';
    END IF;
  END IF;

  IF v_require_approval AND v_mir.status <> 'approved' THEN
    RAISE EXCEPTION 'MIR % must be approved before issuance', v_mir.mir_no;
  END IF;

  FOR v_line IN SELECT * FROM mir_lines WHERE mir_id = p_mir_id LOOP
    SELECT CASE WHEN v_mir.status = 'approved' THEN qty_on_hand ELSE (qty_on_hand - qty_reserved) END
    INTO v_avail
    FROM consumable_stock
    WHERE item_id = v_line.item_id AND warehouse_id = v_mir.warehouse_id FOR UPDATE;

    IF v_avail IS NULL OR v_avail < v_line.quantity THEN
      RAISE EXCEPTION 'Insufficient stock for item %', v_line.item_id;
    END IF;

    UPDATE consumable_stock
    SET qty_on_hand = qty_on_hand - v_line.quantity,
        qty_reserved = CASE WHEN v_mir.status = 'approved' THEN GREATEST(0, qty_reserved - v_line.quantity) ELSE qty_reserved END,
        updated_at = NOW()
    WHERE item_id = v_line.item_id AND warehouse_id = v_mir.warehouse_id;
  END LOOP;

  UPDATE material_issue_requests
  SET status = 'issued', issued_by = v_actor, issued_at = NOW()
  WHERE id = p_mir_id;

  INSERT INTO asset_activity_logs(event_type, summary, performed_by)
  VALUES ('MIR_ISSUED', 'Issued MIR ' || v_mir.mir_no, v_actor);
END;
$$;

REVOKE ALL ON FUNCTION dispatch_asset_transfer(UUID, TEXT) FROM PUBLIC;
REVOKE ALL ON FUNCTION complete_asset_transfer(UUID, TEXT, TEXT, NUMERIC) FROM PUBLIC;
REVOKE ALL ON FUNCTION cancel_asset_transfer(UUID) FROM PUBLIC;
REVOKE ALL ON FUNCTION record_asset_handover(UUID, TEXT, UUID, UUID, TEXT, TEXT, TEXT) FROM PUBLIC;
REVOKE ALL ON FUNCTION complete_maintenance_order(UUID, NUMERIC, NUMERIC, TEXT, TEXT) FROM PUBLIC;
REVOKE ALL ON FUNCTION post_grn(UUID, TEXT) FROM PUBLIC;
REVOKE ALL ON FUNCTION reverse_grn(UUID) FROM PUBLIC;
REVOKE ALL ON FUNCTION approve_mir(UUID) FROM PUBLIC;
REVOKE ALL ON FUNCTION issue_mir(UUID, TEXT) FROM PUBLIC;

GRANT EXECUTE ON FUNCTION dispatch_asset_transfer(UUID, TEXT) TO authenticated;
GRANT EXECUTE ON FUNCTION complete_asset_transfer(UUID, TEXT, TEXT, NUMERIC) TO authenticated;
GRANT EXECUTE ON FUNCTION cancel_asset_transfer(UUID) TO authenticated;
GRANT EXECUTE ON FUNCTION record_asset_handover(UUID, TEXT, UUID, UUID, TEXT, TEXT, TEXT) TO authenticated;
GRANT EXECUTE ON FUNCTION complete_maintenance_order(UUID, NUMERIC, NUMERIC, TEXT, TEXT) TO authenticated;
GRANT EXECUTE ON FUNCTION post_grn(UUID, TEXT) TO authenticated;
GRANT EXECUTE ON FUNCTION reverse_grn(UUID) TO authenticated;
GRANT EXECUTE ON FUNCTION approve_mir(UUID) TO authenticated;
GRANT EXECUTE ON FUNCTION issue_mir(UUID, TEXT) TO authenticated;

-- ============================================================================
-- Row Level Security (RLS)
-- ============================================================================
ALTER TABLE warehouses ENABLE ROW LEVEL SECURITY;
ALTER TABLE departments ENABLE ROW LEVEL SECURITY;
ALTER TABLE end_users ENABLE ROW LEVEL SECURITY;
ALTER TABLE assets ENABLE ROW LEVEL SECURITY;
ALTER TABLE asset_transfers ENABLE ROW LEVEL SECURITY;
ALTER TABLE asset_handovers ENABLE ROW LEVEL SECURITY;
ALTER TABLE maintenance_schedules ENABLE ROW LEVEL SECURITY;
ALTER TABLE maintenance_orders ENABLE ROW LEVEL SECURITY;
ALTER TABLE asset_activity_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE suppliers ENABLE ROW LEVEL SECURITY;
ALTER TABLE consumable_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE consumable_stock ENABLE ROW LEVEL SECURITY;
ALTER TABLE goods_receipt_notes ENABLE ROW LEVEL SECURITY;
ALTER TABLE grn_lines ENABLE ROW LEVEL SECURITY;
ALTER TABLE material_issue_requests ENABLE ROW LEVEL SECURITY;
ALTER TABLE mir_lines ENABLE ROW LEVEL SECURITY;
ALTER TABLE site_audits ENABLE ROW LEVEL SECURITY;
ALTER TABLE site_audit_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE governance_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE approval_decisions ENABLE ROW LEVEL SECURITY;
ALTER TABLE user_warehouse_scopes ENABLE ROW LEVEL SECURITY;

-- Read access for all authenticated users
CREATE POLICY "read_all_authenticated" ON assets FOR SELECT TO authenticated USING (TRUE);
CREATE POLICY "read_warehouses" ON warehouses FOR SELECT TO authenticated USING (TRUE);
CREATE POLICY "read_departments" ON departments FOR SELECT TO authenticated USING (TRUE);
CREATE POLICY "read_end_users" ON end_users FOR SELECT TO authenticated USING (TRUE);
CREATE POLICY "read_transfers" ON asset_transfers FOR SELECT TO authenticated USING (TRUE);
CREATE POLICY "read_handovers" ON asset_handovers FOR SELECT TO authenticated USING (TRUE);
CREATE POLICY "read_maint_schedules" ON maintenance_schedules FOR SELECT TO authenticated USING (TRUE);
CREATE POLICY "read_maint_orders" ON maintenance_orders FOR SELECT TO authenticated USING (TRUE);
CREATE POLICY "read_activity_logs" ON asset_activity_logs FOR SELECT TO authenticated USING (TRUE);
CREATE POLICY "read_suppliers" ON suppliers FOR SELECT TO authenticated USING (TRUE);
CREATE POLICY "read_consumables" ON consumable_items FOR SELECT TO authenticated USING (TRUE);
CREATE POLICY "read_stock" ON consumable_stock FOR SELECT TO authenticated USING (TRUE);
CREATE POLICY "read_grns" ON goods_receipt_notes FOR SELECT TO authenticated USING (TRUE);
CREATE POLICY "read_grn_lines" ON grn_lines FOR SELECT TO authenticated USING (TRUE);
CREATE POLICY "read_mirs" ON material_issue_requests FOR SELECT TO authenticated USING (TRUE);
CREATE POLICY "read_mir_lines" ON mir_lines FOR SELECT TO authenticated USING (TRUE);
CREATE POLICY "read_site_audits" ON site_audits FOR SELECT TO authenticated USING (TRUE);
CREATE POLICY "read_site_audit_items" ON site_audit_items FOR SELECT TO authenticated USING (TRUE);
CREATE POLICY "read_governance" ON governance_settings FOR SELECT TO authenticated USING (TRUE);
CREATE POLICY "read_approval_decisions" ON approval_decisions FOR SELECT TO authenticated USING (TRUE);
CREATE POLICY "read_own_scopes" ON user_warehouse_scopes FOR SELECT TO authenticated USING (user_id = auth.uid() OR current_app_role() = 'admin');

-- Append-only audit logs: INSERT allowed for operational roles, UPDATE/DELETE forbidden
CREATE POLICY "insert_activity_logs" ON asset_activity_logs FOR INSERT TO authenticated
  WITH CHECK (current_app_role() IN ('admin', 'warehouse_manager', 'storekeeper', 'maintenance_tech'));

-- Role & scope-based write policies
CREATE POLICY "write_assets_managers" ON assets FOR INSERT TO authenticated
  WITH CHECK (current_app_role() IN ('admin', 'warehouse_manager'));
CREATE POLICY "update_assets_managers" ON assets FOR UPDATE TO authenticated
  USING (current_app_role() IN ('admin', 'warehouse_manager'))
  WITH CHECK (current_app_role() IN ('admin', 'warehouse_manager'));

CREATE POLICY "manage_warehouses_managers" ON warehouses FOR ALL TO authenticated
  USING (current_app_role() IN ('admin', 'warehouse_manager'))
  WITH CHECK (current_app_role() IN ('admin', 'warehouse_manager'));

CREATE POLICY "manage_transfers_ops" ON asset_transfers FOR ALL TO authenticated
  USING (current_app_role() IN ('admin', 'warehouse_manager', 'storekeeper') AND (has_warehouse_scope(from_warehouse_id) OR has_warehouse_scope(to_warehouse_id)))
  WITH CHECK (current_app_role() IN ('admin', 'warehouse_manager', 'storekeeper') AND (has_warehouse_scope(from_warehouse_id) OR has_warehouse_scope(to_warehouse_id)));

CREATE POLICY "manage_handovers_ops" ON asset_handovers FOR INSERT TO authenticated
  WITH CHECK (current_app_role() IN ('admin', 'warehouse_manager', 'storekeeper') AND has_warehouse_scope(warehouse_id));

CREATE POLICY "manage_maintenance_techs" ON maintenance_orders FOR ALL TO authenticated
  USING (current_app_role() IN ('admin', 'warehouse_manager', 'maintenance_tech'))
  WITH CHECK (current_app_role() IN ('admin', 'warehouse_manager', 'maintenance_tech'));

CREATE POLICY "manage_maint_schedules" ON maintenance_schedules FOR ALL TO authenticated
  USING (current_app_role() IN ('admin', 'warehouse_manager', 'maintenance_tech'))
  WITH CHECK (current_app_role() IN ('admin', 'warehouse_manager', 'maintenance_tech'));

CREATE POLICY "manage_suppliers_store" ON suppliers FOR ALL TO authenticated
  USING (current_app_role() IN ('admin', 'warehouse_manager', 'storekeeper'))
  WITH CHECK (current_app_role() IN ('admin', 'warehouse_manager', 'storekeeper'));

CREATE POLICY "manage_consumables_store" ON consumable_stock FOR ALL TO authenticated
  USING (current_app_role() IN ('admin', 'warehouse_manager', 'storekeeper') AND has_warehouse_scope(warehouse_id))
  WITH CHECK (current_app_role() IN ('admin', 'warehouse_manager', 'storekeeper') AND has_warehouse_scope(warehouse_id));

CREATE POLICY "manage_grns_store" ON goods_receipt_notes FOR ALL TO authenticated
  USING (current_app_role() IN ('admin', 'warehouse_manager', 'storekeeper') AND has_warehouse_scope(warehouse_id))
  WITH CHECK (current_app_role() IN ('admin', 'warehouse_manager', 'storekeeper') AND has_warehouse_scope(warehouse_id));

CREATE POLICY "manage_grn_lines_store" ON grn_lines FOR ALL TO authenticated
  USING (current_app_role() IN ('admin', 'warehouse_manager', 'storekeeper'))
  WITH CHECK (current_app_role() IN ('admin', 'warehouse_manager', 'storekeeper'));

CREATE POLICY "manage_mirs_store" ON material_issue_requests FOR ALL TO authenticated
  USING (current_app_role() IN ('admin', 'warehouse_manager', 'storekeeper') AND has_warehouse_scope(warehouse_id))
  WITH CHECK (current_app_role() IN ('admin', 'warehouse_manager', 'storekeeper') AND has_warehouse_scope(warehouse_id));

CREATE POLICY "manage_mir_lines_store" ON mir_lines FOR ALL TO authenticated
  USING (current_app_role() IN ('admin', 'warehouse_manager', 'storekeeper'))
  WITH CHECK (current_app_role() IN ('admin', 'warehouse_manager', 'storekeeper'));

CREATE POLICY "manage_site_audits" ON site_audits FOR ALL TO authenticated
  USING (current_app_role() IN ('admin', 'warehouse_manager', 'storekeeper') AND has_warehouse_scope(warehouse_id))
  WITH CHECK (current_app_role() IN ('admin', 'warehouse_manager', 'storekeeper') AND has_warehouse_scope(warehouse_id));

CREATE POLICY "manage_site_audit_items" ON site_audit_items FOR ALL TO authenticated
  USING (current_app_role() IN ('admin', 'warehouse_manager', 'storekeeper'))
  WITH CHECK (current_app_role() IN ('admin', 'warehouse_manager', 'storekeeper'));

CREATE POLICY "manage_governance_admin" ON governance_settings FOR ALL TO authenticated
  USING (current_app_role() = 'admin')
  WITH CHECK (current_app_role() = 'admin');

CREATE POLICY "manage_approvals_managers" ON approval_decisions FOR INSERT TO authenticated
  WITH CHECK (current_app_role() IN ('admin', 'warehouse_manager'));

-- Enable Realtime on key operational tables
ALTER PUBLICATION supabase_realtime ADD TABLE assets, asset_transfers, maintenance_orders, consumable_stock;
