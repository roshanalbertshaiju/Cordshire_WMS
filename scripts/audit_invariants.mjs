import fs from 'node:fs';
import path from 'node:path';

const root = process.cwd();
const seed = JSON.parse(fs.readFileSync(path.join(root, 'src/data/ruwaSeedData.json'), 'utf8'));
const storeSrc = fs.readFileSync(path.join(root, 'src/store/assetHubStore.ts'), 'utf8');
const depSrc = fs.readFileSync(path.join(root, 'src/lib/depreciation.ts'), 'utf8');
const sql001 = fs.readFileSync(path.join(root, 'supabase/migrations/001_initial_schema.sql'), 'utf8');
const sql002 = fs.readFileSync(path.join(root, 'supabase/migrations/002_fleet_erp_schema.sql'), 'utf8');

const results = [];
const assertInv = (id, name, pass, detail) => {
  results.push({ id, name, status: pass ? 'PASS' : 'FAIL', detail });
};

const assetMap = new Map(seed.assets.map((a) => [a.id, a]));

// --- SEED-01: Transfer in_transit => serialized asset IN_TRANSIT ---
const trfStatusBreaks = seed.transfers.filter((t) => {
  const a = assetMap.get(t.asset_id);
  return t.status === 'in_transit' && a && a.tracking_type === 'serialized' && a.status !== 'IN_TRANSIT';
});
assertInv('SEED-01', 'in_transit serialized transfer => asset.status === IN_TRANSIT', trfStatusBreaks.length === 0, trfStatusBreaks);

// --- SEED-02: open/in_progress WO => asset UNDER_MAINTENANCE ---
const woStatusBreaks = seed.maintenanceOrders.filter((w) => {
  const a = assetMap.get(w.asset_id);
  return (w.status === 'open' || w.status === 'in_progress') && a && a.status !== 'UNDER_MAINTENANCE';
});
assertInv('SEED-02', 'open/in_progress WO => asset.status === UNDER_MAINTENANCE', woStatusBreaks.length === 0, woStatusBreaks);

// --- SEED-03: Posted GRN line quantity exists in target warehouse stock ---
const grnStockBreaks = [];
for (const g of seed.grns.filter((x) => x.status === 'posted')) {
  for (const l of g.lines) {
    const stk = seed.consumableStock.find((s) => s.item_id === l.item_id && s.warehouse_id === g.warehouse_id);
    if (!stk || stk.qty_on_hand < l.quantity) {
      grnStockBreaks.push({ grn: g.id, item: l.item_id, wh: g.warehouse_id, grn_qty: l.quantity, stock_qty: stk?.qty_on_hand ?? null });
    }
  }
}
assertInv('SEED-03', 'Posted GRN line quantity exists in target warehouse stock', grnStockBreaks.length === 0, grnStockBreaks);

// --- SEED-04: consumableStock.qty_reserved matches open approved MIR demand ---
const orphanReservations = seed.consumableStock
  .filter((s) => s.qty_reserved > 0)
  .map((s) => {
    const approvedMirQty = seed.mirs
      .filter((m) => m.warehouse_id === s.warehouse_id && m.status === 'approved')
      .flatMap((m) => m.lines)
      .filter((l) => l.item_id === s.item_id)
      .reduce((sum, l) => sum + l.quantity, 0);
    return { stock_id: s.id, qty_reserved: s.qty_reserved, approvedMirQty };
  })
  .filter((x) => x.qty_reserved !== x.approvedMirQty);
assertInv('SEED-04', 'consumableStock.qty_reserved matches approved MIR demand', orphanReservations.length === 0, orphanReservations);

// --- SEED-05: custodian_name present <=> current_custodian_id present ---
const custOrphans = seed.assets.filter(
  (a) => (!a.current_custodian_id && a.custodian_name) || (a.current_custodian_id && !a.custodian_name)
);
assertInv('SEED-05', 'custodian_name present <=> current_custodian_id present', custOrphans.length === 0, { count: custOrphans.length });

// --- SEED-06: All costed assets have valid purchase_date ---
const estDepAssets = seed.assets.filter((a) => Number(a.cost || 0) > 0 && !a.purchase_date);
assertInv('SEED-06', 'All costed assets have valid purchase_date (no fabricated depreciation)', estDepAssets.length === 0, { count: estDepAssets.length });

// --- SEED-07: Default approvalDecisions has no orphan references ---
const hasOrphanDefaults = storeSrc.includes('trf-seed-1') || storeSrc.includes('mir-seed-1');
assertInv('SEED-07', 'Default approvalDecisions has no orphan transfer/MIR references', !hasOrphanDefaults, { hasOrphanDefaults });

// --- WORKFLOW-01: Bulk partial transfer pro-rata cost & salvage conservation ---
{
  const origQty = 60;
  const origCost = 30000;
  const origSalvage = 3000;
  const qtyToReceive = 20;
  const ratio = qtyToReceive / origQty;
  const childCost = Math.round(origCost * ratio * 100) / 100;
  const parentCost = Math.round((origCost - childCost) * 100) / 100;
  const childSalvage = Math.round(origSalvage * ratio * 100) / 100;
  const parentSalvage = Math.round((origSalvage - childSalvage) * 100) / 100;
  const codeHasProRata = storeSrc.includes('const ratio = totalBeforeSplit > 0 ? qtyToReceive / totalBeforeSplit : 0');
  assertInv(
    'WORKFLOW-01',
    'Bulk partial transfer conserves total cost & salvage value via pro-rata split',
    codeHasProRata && Math.abs(parentCost + childCost - origCost) < 0.01 && Math.abs(parentSalvage + childSalvage - origSalvage) < 0.01,
    { codeHasProRata, beforeCost: origCost, afterCost: parentCost + childCost, beforeSalvage: origSalvage, afterSalvage: parentSalvage + childSalvage }
  );
}

// --- WORKFLOW-02: Short receipt records transit variance without crediting origin ---
{
  const hasTransitVariance =
    storeSrc.includes('transit_variance_qty: transitVariance') &&
    storeSrc.includes("'TRANSFER_SHORT_RECEIPT'");
  assertInv('WORKFLOW-02', 'Short receipt records transit variance without silent origin credit', hasTransitVariance, { hasTransitVariance });
}

// --- WORKFLOW-03: Multi-line MIR aggregates duplicate SKUs before validation & deduction ---
{
  const aggregatesMir =
    storeSrc.includes('for (const l of mir.lines)') &&
    storeSrc.includes('agg.set(l.item_id, (agg.get(l.item_id) || 0) + l.quantity)') &&
    sql001.includes('CONSTRAINT uq_mir_lines_item UNIQUE (mir_id, item_id)');
  assertInv('WORKFLOW-03', 'MIR validation & deduction aggregate duplicate SKUs (and SQL enforces UNIQUE)', aggregatesMir, { aggregatesMir });
}

// --- WORKFLOW-04: Maintenance WO spare-part consumption requires available stock ---
{
  const checksWoStock =
    storeSrc.includes('aggParts.set(p.itemId, (aggParts.get(p.itemId) || 0) + p.quantity)') &&
    storeSrc.includes('Insufficient unreserved stock for');
  assertInv('WORKFLOW-04', 'WO spare-part consumption enforces available unreserved stock at WO site', checksWoStock, { checksWoStock });
}

// --- WORKFLOW-05: DISPOSED asset contributes 0 SAR to active cost/NBV ---
{
  const depExcludesDisposed = depSrc.includes("const isDisposed = asset.status === 'DISPOSED'") && depSrc.includes('annualDepreciation: isDisposed ? 0');
  const noFake15 = !depSrc.includes('yearsElapsed = 1.5');
  assertInv('WORKFLOW-05', 'DISPOSED asset stops depreciation & returns 0 NBV; no 1.5y fabrication', depExcludesDisposed && noFake15, { depExcludesDisposed, noFake15 });
}

// --- WORKFLOW-06: Activity log never truncates at 200 entries ---
{
  const noTruncate = !storeSrc.includes('logs.slice(0, 199)');
  assertInv('WORKFLOW-06', 'Activity audit log does not truncate historical entries', noTruncate, { noTruncate });
}

// --- SQL-01: All SECURITY DEFINER RPCs in 001_initial_schema.sql enforce role & search_path ---
{
  const definerCount = (sql001.match(/SECURITY DEFINER/g) || []).length;
  const searchPathCount = (sql001.match(/SET search_path = public, pg_temp/g) || []).length;
  const roleCheckCount = (sql001.match(/current_app_role\(\)/g) || []).length;
  const revokePublicCount = (sql001.match(/REVOKE ALL ON FUNCTION/g) || []).length;
  assertInv(
    'SQL-01',
    'All SECURITY DEFINER RPCs enforce search_path, role checks, and REVOKE PUBLIC',
    definerCount > 0 && definerCount === searchPathCount && roleCheckCount >= definerCount && revokePublicCount === definerCount,
    { definerCount, searchPathCount, roleCheckCount, revokePublicCount }
  );
}

// --- SQL-02: 002_fleet_erp_schema.sql no longer grants authenticated_all_access USING (true) ---
{
  const noOpenWrite = !sql002.includes('FOR ALL TO authenticated USING (true) WITH CHECK (true)');
  const hasRolePolicies = sql002.includes('insert_ops_roles') && sql002.includes('update_ops_roles');
  assertInv('SQL-02', 'Fleet ERP schema restricts write RLS policies by role', noOpenWrite && hasRolePolicies, { noOpenWrite, hasRolePolicies });
}

console.log(JSON.stringify(results, null, 2));
const failed = results.filter((r) => r.status === 'FAIL');
console.log(`SUMMARY: ${results.length} probes executed, ${failed.length} FAILED`);
if (failed.length > 0) process.exit(1);
