-- =============================================================================
-- RUWA Asset Hub — 003 Stores ERP Upgrade Migration
-- Reconciles TypeScript Stores entities (POs, Bins, Lots/Expiry, STOs,
-- Cycle Counts, Stock Adjustments, Stock Card Ledger) with PostgreSQL.
-- Additive & idempotent.
-- =============================================================================

-- 1. Reconcile warehouses project metadata
ALTER TABLE warehouses
  ADD COLUMN IF NOT EXISTS client_name TEXT,
  ADD COLUMN IF NOT EXISTS project_ref TEXT,
  ADD COLUMN IF NOT EXISTS start_date DATE,
  ADD COLUMN IF NOT EXISTS end_date DATE,
  ADD COLUMN IF NOT EXISTS notes TEXT;

-- 2. Reconcile consumable_items barcode, lots & expiry flags
ALTER TABLE consumable_items
  ADD COLUMN IF NOT EXISTS barcode TEXT,
  ADD COLUMN IF NOT EXISTS track_lots BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS track_expiry BOOLEAN NOT NULL DEFAULT FALSE;

-- 3. Reconcile consumable_stock bin_type, lot_number & expiry_date
ALTER TABLE consumable_stock
  ADD COLUMN IF NOT EXISTS bin_type TEXT NOT NULL DEFAULT 'storage'
    CHECK (bin_type IN ('storage', 'quarantine', 'hold', 'damage')),
  ADD COLUMN IF NOT EXISTS lot_number TEXT,
  ADD COLUMN IF NOT EXISTS expiry_date DATE;

-- 4. Purchase Orders (PO) & PO Lines
CREATE TABLE IF NOT EXISTS purchase_orders (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  po_no TEXT NOT NULL UNIQUE,
  supplier_id UUID NOT NULL REFERENCES suppliers(id),
  warehouse_id UUID NOT NULL REFERENCES warehouses(id),
  status TEXT NOT NULL DEFAULT 'approved'
    CHECK (status IN ('approved', 'partially_received', 'received', 'cancelled')),
  order_date DATE NOT NULL DEFAULT CURRENT_DATE,
  expected_date DATE,
  notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS purchase_order_lines (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  po_id UUID NOT NULL REFERENCES purchase_orders(id) ON DELETE CASCADE,
  item_id UUID NOT NULL REFERENCES consumable_items(id),
  sku TEXT NOT NULL,
  item_name TEXT NOT NULL,
  ordered_qty NUMERIC NOT NULL CHECK (ordered_qty > 0),
  received_qty NUMERIC NOT NULL DEFAULT 0 CHECK (received_qty >= 0),
  unit_cost NUMERIC(12,2) NOT NULL DEFAULT 0
);

ALTER TABLE goods_receipt_notes
  ADD COLUMN IF NOT EXISTS po_id UUID REFERENCES purchase_orders(id);

-- 5. Inter-Warehouse Stock Transfers (STO)
CREATE TABLE IF NOT EXISTS stock_transfers (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  transfer_no TEXT NOT NULL UNIQUE,
  from_warehouse_id UUID NOT NULL REFERENCES warehouses(id),
  to_warehouse_id UUID NOT NULL REFERENCES warehouses(id),
  status TEXT NOT NULL DEFAULT 'requested'
    CHECK (status IN ('requested', 'in_transit', 'received', 'cancelled')),
  requested_by TEXT NOT NULL,
  requested_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  dispatched_by TEXT,
  dispatched_at TIMESTAMPTZ,
  received_by TEXT,
  received_at TIMESTAMPTZ,
  driver_or_vehicle TEXT,
  notes TEXT,
  has_variance BOOLEAN NOT NULL DEFAULT FALSE
);

CREATE TABLE IF NOT EXISTS stock_transfer_lines (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  transfer_id UUID NOT NULL REFERENCES stock_transfers(id) ON DELETE CASCADE,
  item_id UUID NOT NULL REFERENCES consumable_items(id),
  sku TEXT NOT NULL,
  item_name TEXT NOT NULL,
  quantity NUMERIC NOT NULL CHECK (quantity > 0),
  unit TEXT NOT NULL DEFAULT 'PCS',
  received_quantity NUMERIC,
  variance_reason TEXT
);

-- 6. Cycle Count Sessions & Stock Adjustments
CREATE TABLE IF NOT EXISTS stock_counts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  count_no TEXT NOT NULL UNIQUE,
  title TEXT NOT NULL,
  warehouse_id UUID NOT NULL REFERENCES warehouses(id),
  blind BOOLEAN NOT NULL DEFAULT TRUE,
  status TEXT NOT NULL DEFAULT 'open'
    CHECK (status IN ('open', 'pending_approval', 'completed', 'cancelled')),
  started_by TEXT NOT NULL,
  started_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  completed_at TIMESTAMPTZ
);

CREATE TABLE IF NOT EXISTS stock_count_lines (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  count_id UUID NOT NULL REFERENCES stock_counts(id) ON DELETE CASCADE,
  item_id UUID NOT NULL REFERENCES consumable_items(id),
  sku TEXT NOT NULL,
  item_name TEXT NOT NULL,
  bin_location TEXT NOT NULL,
  system_qty NUMERIC NOT NULL DEFAULT 0,
  counted_qty NUMERIC,
  variance NUMERIC,
  notes TEXT
);

CREATE TABLE IF NOT EXISTS stock_adjustments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  adjustment_no TEXT NOT NULL UNIQUE,
  warehouse_id UUID NOT NULL REFERENCES warehouses(id),
  item_id UUID NOT NULL REFERENCES consumable_items(id),
  sku TEXT NOT NULL,
  item_name TEXT NOT NULL,
  previous_qty NUMERIC NOT NULL,
  counted_qty NUMERIC NOT NULL CHECK (counted_qty >= 0),
  delta NUMERIC NOT NULL,
  reason TEXT NOT NULL
    CHECK (reason IN ('cycle_count', 'damaged', 'expired', 'shrinkage', 'found', 'correction')),
  status TEXT NOT NULL DEFAULT 'pending_approval'
    CHECK (status IN ('pending_approval', 'approved', 'rejected')),
  count_session_id UUID REFERENCES stock_counts(id),
  approved_by TEXT,
  approved_at TIMESTAMPTZ,
  notes TEXT,
  performed_by TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 7. Chronological Stock Card Ledger & View
CREATE TABLE IF NOT EXISTS stock_ledger (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  warehouse_id UUID NOT NULL REFERENCES warehouses(id),
  item_id UUID NOT NULL REFERENCES consumable_items(id),
  sku TEXT NOT NULL,
  item_name TEXT NOT NULL,
  transaction_type TEXT NOT NULL
    CHECK (transaction_type IN (
      'GRN_IN', 'GRN_REVERSAL', 'MIR_OUT', 'MIR_RETURN',
      'STO_OUT', 'STO_IN', 'STO_CANCEL', 'ADJUSTMENT', 'OPENING_BALANCE'
    )),
  ref_no TEXT NOT NULL,
  delta_qty NUMERIC NOT NULL,
  balance_after NUMERIC NOT NULL,
  unit_cost NUMERIC(12,2) NOT NULL DEFAULT 0,
  lot_number TEXT,
  performed_by TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  notes TEXT
);

CREATE INDEX IF NOT EXISTS idx_stock_ledger_wh_item_date
  ON stock_ledger (warehouse_id, item_id, created_at DESC);

CREATE OR REPLACE VIEW v_stock_card AS
SELECT
  l.id,
  l.warehouse_id,
  w.code AS warehouse_code,
  w.name AS warehouse_name,
  l.item_id,
  l.sku,
  l.item_name,
  l.transaction_type,
  l.ref_no,
  l.delta_qty,
  l.balance_after,
  l.unit_cost,
  l.lot_number,
  l.performed_by,
  l.created_at,
  l.notes
FROM stock_ledger l
JOIN warehouses w ON w.id = l.warehouse_id
ORDER BY l.created_at DESC;

-- 8. Row-Level Security (RLS)
ALTER TABLE purchase_orders ENABLE ROW LEVEL SECURITY;
ALTER TABLE purchase_order_lines ENABLE ROW LEVEL SECURITY;
ALTER TABLE stock_transfers ENABLE ROW LEVEL SECURITY;
ALTER TABLE stock_transfer_lines ENABLE ROW LEVEL SECURITY;
ALTER TABLE stock_counts ENABLE ROW LEVEL SECURITY;
ALTER TABLE stock_count_lines ENABLE ROW LEVEL SECURITY;
ALTER TABLE stock_adjustments ENABLE ROW LEVEL SECURITY;
ALTER TABLE stock_ledger ENABLE ROW LEVEL SECURITY;

DO $$
DECLARE
  tbl TEXT;
BEGIN
  FOREACH tbl IN ARRAY ARRAY[
    'purchase_orders',
    'purchase_order_lines',
    'stock_transfers',
    'stock_transfer_lines',
    'stock_counts',
    'stock_count_lines',
    'stock_adjustments',
    'stock_ledger'
  ]
  LOOP
    EXECUTE format('DROP POLICY IF EXISTS "read_all_authenticated" ON %I;', tbl);
    EXECUTE format('CREATE POLICY "read_all_authenticated" ON %I FOR SELECT TO authenticated USING (TRUE);', tbl);

    EXECUTE format('DROP POLICY IF EXISTS "write_ops_roles" ON %I;', tbl);
    EXECUTE format(
      'CREATE POLICY "write_ops_roles" ON %I FOR ALL TO authenticated USING (current_app_role() IN (''admin'', ''warehouse_manager'', ''storekeeper'')) WITH CHECK (current_app_role() IN (''admin'', ''warehouse_manager'', ''storekeeper''));',
      tbl
    );
  END LOOP;
END $$;
