-- 002_fleet_erp_schema.sql
-- Production schema for the ported SSC ERP Fleet module (9 tables + indexes + RLS).
-- Idempotent so it can be applied safely once Supabase is initialized.

CREATE TABLE IF NOT EXISTS ssc_equipment (
  id TEXT PRIMARY KEY,
  organization_id TEXT NOT NULL DEFAULT 'ssc',
  asset_id TEXT UNIQUE,
  name TEXT NOT NULL,
  type TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'Active',
  plate_number TEXT,
  plate_arabic TEXT,
  chassis_number TEXT,
  vin TEXT,
  serial_no TEXT,
  brand TEXT,
  model TEXT,
  year INTEGER,
  color TEXT,
  current_location TEXT,
  project_id TEXT,
  assigned_to_user_id TEXT,
  assigned_to_user_email TEXT,
  assigned_to_user_name TEXT,
  assigned_at TIMESTAMPTZ,
  last_transferred_at TIMESTAMPTZ,
  purchase_date DATE,
  purchase_cost NUMERIC(14,2) DEFAULT 0,
  useful_life_years INTEGER DEFAULT 8,
  salvage_value NUMERIC(14,2) DEFAULT 0,
  current_book_value NUMERIC(14,2),
  accumulated_depreciation NUMERIC(14,2) DEFAULT 0,
  hourly_rate NUMERIC(12,2) DEFAULT 0,
  daily_rate NUMERIC(12,2) DEFAULT 0,
  monthly_rate NUMERIC(12,2) DEFAULT 0,
  odometer_km NUMERIC(14,2) DEFAULT 0,
  engine_hours NUMERIC(14,2) DEFAULT 0,
  last_meter_update TIMESTAMPTZ,
  warranty_expiry DATE,
  istimara_expiry DATE,
  istimara_number TEXT,
  fahas_expiry DATE,
  insurance_expiry DATE,
  insurance_company TEXT,
  insurance_policy_no TEXT,
  third_party_cert_expiry DATE,
  tamm_authorized BOOLEAN DEFAULT FALSE,
  tamm_auth_expiry DATE,
  tamm_driver_iqama TEXT,
  tamm_driver_name TEXT,
  ownership_type TEXT DEFAULT 'Company Owned',
  co_owner_name TEXT,
  co_owner_share_pct NUMERIC(5,2),
  regularization_status TEXT,
  regularization_notes TEXT,
  doc_vault JSONB DEFAULT '[]'::jsonb,
  notes TEXT,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS ssc_equipment_maintenance (
  id TEXT PRIMARY KEY,
  organization_id TEXT NOT NULL DEFAULT 'ssc',
  equipment_id TEXT NOT NULL REFERENCES ssc_equipment(id) ON DELETE RESTRICT,
  equipment_name TEXT,
  asset_id TEXT,
  date DATE NOT NULL DEFAULT CURRENT_DATE,
  service_type TEXT,
  description TEXT,
  cost NUMERIC(14,2) DEFAULT 0,
  amount NUMERIC(14,2) DEFAULT 0,
  net_amount NUMERIC(14,2) DEFAULT 0,
  tax_rate NUMERIC(5,2) DEFAULT 15,
  vat_amount NUMERIC(14,2) DEFAULT 0,
  gross_total NUMERIC(14,2) DEFAULT 0,
  subtotal_amount NUMERIC(14,2) DEFAULT 0,
  discount_amount NUMERIC(14,2) DEFAULT 0,
  net_after_discount NUMERIC(14,2) DEFAULT 0,
  status TEXT DEFAULT 'Scheduled',
  service_provider TEXT,
  tech_name TEXT,
  odometer_km NUMERIC(14,2),
  engine_hours NUMERIC(14,2),
  trigger_source TEXT,
  trigger_signal_id TEXT,
  entry_mode TEXT DEFAULT 'standard',
  invoice_no TEXT,
  invoice_date DATE,
  payment_type TEXT,
  payment_account TEXT,
  dealer_name TEXT,
  dealer_vat TEXT,
  dealer_cr TEXT,
  dealer_phone TEXT,
  dealer_address TEXT,
  bill_items JSONB DEFAULT '[]'::jsonb,
  service_items JSONB DEFAULT '[]'::jsonb,
  battery_tracking JSONB,
  brake_pads_tracking JSONB,
  oil_service_tracking JSONB,
  zatca_qr_raw TEXT,
  linked_invoice_id TEXT,
  linked_invoice_ref TEXT,
  workshop_work_done TEXT,
  secondary_dealer_name TEXT,
  secondary_workshop_work_done TEXT,
  financial_sync_status TEXT DEFAULT 'PENDING',
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS ssc_equipment_fuel (
  id TEXT PRIMARY KEY,
  organization_id TEXT NOT NULL DEFAULT 'ssc',
  equipment_id TEXT NOT NULL REFERENCES ssc_equipment(id) ON DELETE RESTRICT,
  equipment_name TEXT,
  asset_id TEXT,
  date DATE NOT NULL DEFAULT CURRENT_DATE,
  liters NUMERIC(12,2) DEFAULT 0,
  cost NUMERIC(14,2) DEFAULT 0,
  odometer_km NUMERIC(14,2) DEFAULT 0,
  engine_hours NUMERIC(14,2),
  fuel_type TEXT DEFAULT 'Diesel',
  station TEXT,
  driver_name TEXT,
  receipt_no TEXT,
  financial_sync_status TEXT DEFAULT 'PENDING',
  notes TEXT,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS ssc_equipment_transfers (
  id TEXT PRIMARY KEY,
  organization_id TEXT NOT NULL DEFAULT 'ssc',
  equipment_id TEXT NOT NULL REFERENCES ssc_equipment(id) ON DELETE RESTRICT,
  equipment_name TEXT,
  asset_id TEXT,
  from_location TEXT,
  to_location TEXT,
  from_project_id TEXT,
  to_project_id TEXT,
  transfer_date TIMESTAMPTZ DEFAULT NOW(),
  timestamp TIMESTAMPTZ DEFAULT NOW(),
  driver_name TEXT,
  requested_by TEXT,
  approved_by TEXT,
  status TEXT DEFAULT 'Completed',
  gate_pass_no TEXT,
  notes TEXT,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS ssc_equipment_person_assignments (
  id TEXT PRIMARY KEY,
  organization_id TEXT NOT NULL DEFAULT 'ssc',
  equipment_id TEXT NOT NULL REFERENCES ssc_equipment(id) ON DELETE RESTRICT,
  equipment_name TEXT,
  asset_id TEXT,
  user_id TEXT,
  user_email TEXT,
  user_name TEXT,
  assigned_at TIMESTAMPTZ DEFAULT NOW(),
  unassigned_at TIMESTAMPTZ,
  assigned_by TEXT,
  notes TEXT
);

CREATE TABLE IF NOT EXISTS ssc_equipment_traffic_violations (
  id TEXT PRIMARY KEY,
  organization_id TEXT NOT NULL DEFAULT 'ssc',
  equipment_id TEXT REFERENCES ssc_equipment(id) ON DELETE RESTRICT,
  equipment_name TEXT,
  asset_id TEXT,
  plate_number TEXT,
  violation_number TEXT NOT NULL,
  violation_date TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  violation_type TEXT NOT NULL,
  location TEXT,
  fine_amount NUMERIC(12,2) NOT NULL DEFAULT 0,
  violator_name TEXT,
  violator_iqama TEXT,
  payment_status TEXT NOT NULL DEFAULT 'UNPAID',
  paid_at TIMESTAMPTZ,
  payroll_deduction_month TEXT,
  notes TEXT,
  logged_by_name TEXT,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS ssc_equipment_custody_handovers (
  id TEXT PRIMARY KEY,
  organization_id TEXT NOT NULL DEFAULT 'ssc',
  equipment_id TEXT NOT NULL REFERENCES ssc_equipment(id) ON DELETE RESTRICT,
  equipment_name TEXT,
  asset_id TEXT,
  plate_number TEXT,
  handover_type TEXT NOT NULL DEFAULT 'HANDOVER',
  handover_date TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  dispatcher_name TEXT,
  recipient_name TEXT,
  recipient_iqama TEXT,
  recipient_role TEXT,
  project_name TEXT,
  odometer_km NUMERIC(14,2) DEFAULT 0,
  fuel_level TEXT,
  spare_tire BOOLEAN DEFAULT TRUE,
  tools_and_jack BOOLEAN DEFAULT TRUE,
  fire_extinguisher BOOLEAN DEFAULT TRUE,
  first_aid_kit BOOLEAN DEFAULT TRUE,
  cleanliness_status TEXT DEFAULT 'Normal',
  body_condition_notes TEXT,
  recipient_signature_ack BOOLEAN DEFAULT FALSE,
  notes TEXT,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS ssc_equipment_cost_recovery_entries (
  id TEXT PRIMARY KEY,
  organization_id TEXT NOT NULL DEFAULT 'ssc',
  equipment_id TEXT NOT NULL REFERENCES ssc_equipment(id) ON DELETE RESTRICT,
  equipment_name TEXT,
  asset_id TEXT,
  project_id TEXT,
  project_name TEXT,
  period TEXT NOT NULL,
  period_start DATE,
  period_end DATE,
  days_used INTEGER DEFAULT 0,
  amount NUMERIC(14,2) DEFAULT 0,
  notes TEXT,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS ssc_depreciation_entries (
  id TEXT PRIMARY KEY,
  organization_id TEXT NOT NULL DEFAULT 'ssc',
  equipment_id TEXT NOT NULL REFERENCES ssc_equipment(id) ON DELETE RESTRICT,
  equipment_name TEXT,
  asset_id TEXT,
  period TEXT NOT NULL,
  depreciation_amount NUMERIC(14,2) DEFAULT 0,
  accumulated_after NUMERIC(14,2) DEFAULT 0,
  book_value_after NUMERIC(14,2) DEFAULT 0,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_ssc_equipment_type ON ssc_equipment(type);
CREATE INDEX IF NOT EXISTS idx_ssc_equipment_status ON ssc_equipment(status);
CREATE INDEX IF NOT EXISTS idx_ssc_maint_equipment_id ON ssc_equipment_maintenance(equipment_id);
CREATE INDEX IF NOT EXISTS idx_ssc_fuel_equipment_id ON ssc_equipment_fuel(equipment_id);
CREATE INDEX IF NOT EXISTS idx_ssc_transfers_equipment_id ON ssc_equipment_transfers(equipment_id);
CREATE INDEX IF NOT EXISTS idx_ssc_violations_equipment_id ON ssc_equipment_traffic_violations(equipment_id);
CREATE INDEX IF NOT EXISTS idx_ssc_custody_equipment_id ON ssc_equipment_custody_handovers(equipment_id);

ALTER TABLE ssc_equipment ENABLE ROW LEVEL SECURITY;
ALTER TABLE ssc_equipment_maintenance ENABLE ROW LEVEL SECURITY;
ALTER TABLE ssc_equipment_fuel ENABLE ROW LEVEL SECURITY;
ALTER TABLE ssc_equipment_transfers ENABLE ROW LEVEL SECURITY;
ALTER TABLE ssc_equipment_person_assignments ENABLE ROW LEVEL SECURITY;
ALTER TABLE ssc_equipment_traffic_violations ENABLE ROW LEVEL SECURITY;
ALTER TABLE ssc_equipment_custody_handovers ENABLE ROW LEVEL SECURITY;
ALTER TABLE ssc_equipment_cost_recovery_entries ENABLE ROW LEVEL SECURITY;
ALTER TABLE ssc_depreciation_entries ENABLE ROW LEVEL SECURITY;

DO $$
DECLARE
  tbl TEXT;
BEGIN
  FOREACH tbl IN ARRAY ARRAY[
    'ssc_equipment',
    'ssc_equipment_maintenance',
    'ssc_equipment_fuel',
    'ssc_equipment_transfers',
    'ssc_equipment_person_assignments',
    'ssc_equipment_traffic_violations',
    'ssc_equipment_custody_handovers',
    'ssc_equipment_cost_recovery_entries',
    'ssc_depreciation_entries'
  ]
  LOOP
    EXECUTE format('DROP POLICY IF EXISTS authenticated_all_access ON %I', tbl);

    EXECUTE format(
      'CREATE POLICY read_authenticated ON %I FOR SELECT TO authenticated USING (true)',
      tbl
    );

    EXECUTE format(
      'CREATE POLICY insert_ops_roles ON %I FOR INSERT TO authenticated WITH CHECK ((auth.jwt() -> ''app_metadata'' ->> ''role'') IN (''admin'', ''warehouse_manager'', ''maintenance_tech''))',
      tbl
    );

    EXECUTE format(
      'CREATE POLICY update_ops_roles ON %I FOR UPDATE TO authenticated USING ((auth.jwt() -> ''app_metadata'' ->> ''role'') IN (''admin'', ''warehouse_manager'', ''maintenance_tech'')) WITH CHECK ((auth.jwt() -> ''app_metadata'' ->> ''role'') IN (''admin'', ''warehouse_manager'', ''maintenance_tech''))',
      tbl
    );

    IF tbl NOT IN ('ssc_depreciation_entries', 'ssc_equipment_custody_handovers') THEN
      EXECUTE format(
        'CREATE POLICY delete_admin_only ON %I FOR DELETE TO authenticated USING ((auth.jwt() -> ''app_metadata'' ->> ''role'') = ''admin'')',
        tbl
      );
    END IF;
  END LOOP;
END $$;
