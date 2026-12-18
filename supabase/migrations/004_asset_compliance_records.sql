-- =============================================================================
-- RUWA Asset Hub — 004 Asset Compliance & Certifications Migration
-- Adds structured compliance certificate history for non-fleet fixed assets
-- (3rd-party TUV, plant insurance, load tests, calibrations, safety, warranty).
-- Additive & idempotent.
-- =============================================================================

CREATE TABLE IF NOT EXISTS asset_compliance_records (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  asset_id UUID NOT NULL REFERENCES assets(id) ON DELETE CASCADE,
  asset_code TEXT NOT NULL,
  cert_type TEXT NOT NULL
    CHECK (cert_type IN (
      'third_party_cert',
      'insurance',
      'calibration',
      'safety_inspection',
      'load_test',
      'warranty'
    )),
  cert_number TEXT NOT NULL,
  issuing_body TEXT NOT NULL,
  issue_date DATE NOT NULL,
  expiry_date DATE NOT NULL,
  cost_sar NUMERIC(12,2) NOT NULL DEFAULT 0,
  notes TEXT,
  recorded_by TEXT NOT NULL,
  recorded_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_asset_compliance_asset_type_exp
  ON asset_compliance_records (asset_id, cert_type, expiry_date DESC);

ALTER TABLE asset_compliance_records ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "read_all_authenticated" ON asset_compliance_records;
CREATE POLICY "read_all_authenticated"
  ON asset_compliance_records FOR SELECT TO authenticated USING (TRUE);

DROP POLICY IF EXISTS "write_ops_roles" ON asset_compliance_records;
CREATE POLICY "write_ops_roles"
  ON asset_compliance_records FOR ALL TO authenticated
  USING (current_app_role() IN ('admin', 'warehouse_manager', 'maintenance_tech'))
  WITH CHECK (current_app_role() IN ('admin', 'warehouse_manager', 'maintenance_tech'));
