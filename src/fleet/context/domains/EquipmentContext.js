// EquipmentContext — fleet, maintenance, fuel, transfers (data only, not UI).
// Extracted verbatim from AppContextProvider.jsx ("Splitting the God Files" refactor, step 3).
// No behavior changes. `createInvoice`/`createJournalEntry` (Finance, step 5) and
// `submitApprovalRequest` (Governance, composed *after* this domain because Governance
// itself needs Equipment's setters) are injected as forwarding functions bound once the
// real implementations exist. `getGovernanceSettings` is a lazy getter for the same reason
// — governanceSettings is a plain value, not a function, so it can't be forwarded the same way.
import { useState } from 'react';
import { supabase } from '../../supabaseClient';
import { roundHalalas } from '../../utils/taxCalculator.js';
import { formatServiceItemsSummary } from '../../utils/serviceLogUtils.js';
import { formatEquipmentLogRef, matchesEquipmentInvoiceRef } from '../../utils/equipmentRefUtils.js';
import {
  buildMaintenanceInvoicePayload,
  formatDealerBillSummary,
  findLinkedMaintenanceInvoice,
  isMaintFinancialLocked
} from '../../utils/maintenanceBillUtils.js';
import { generateEntityId, enqueueOfflineMutation, OFFLINE_NOT_SAVED, OFFLINE } from './contextHelpers';

const OPTIONAL_MAINT_JSONB_COLS = [
  'service_items', 'battery_tracking', 'brake_pads_tracking', 'oil_service_tracking',
  'entry_mode', 'invoice_no', 'invoice_date', 'payment_type', 'payment_account',
  'dealer_name', 'dealer_vat', 'dealer_cr', 'dealer_phone', 'dealer_address',
  'subtotal_amount', 'discount_amount', 'net_after_discount', 'bill_items',
  'zatca_qr_raw', 'linked_invoice_id', 'linked_invoice_ref',
  'workshop_work_done', 'secondary_dealer_name', 'secondary_workshop_work_done'
];

const LOCKED_MAINT_FINANCIAL_FIELDS = [
  'entry_mode', 'invoice_no', 'invoice_date', 'payment_type', 'payment_account',
  'subtotal_amount', 'discount_amount', 'net_after_discount', 'net_amount',
  'tax_rate', 'vat_amount', 'gross_total', 'cost', 'amount', 'bill_items'
];

const isMissingColumnSchemaError = (err) => {
  const code = err?.code || '';
  const msg = String(err?.message || '');
  return code === 'PGRST204' || /Could not find the '.*' column/i.test(msg);
};

const buildLegacyMaintFallbackPayload = (payload) => {
  const stripped = { ...payload };
  OPTIONAL_MAINT_JSONB_COLS.forEach((col) => { delete stripped[col]; });
  const parts = [];
  const billSummary = formatDealerBillSummary(payload);
  if (billSummary) parts.push(billSummary);
  const serviceSummary = formatServiceItemsSummary(payload.service_items);
  if (serviceSummary) parts.push(serviceSummary);
  for (const summary of parts) {
    if (summary && !String(stripped.description || '').includes(summary)) {
      const baseDesc = String(stripped.description || '').trim();
      stripped.description = baseDesc ? `${baseDesc}\n${summary}` : summary;
    }
  }
  return stripped;
};

const updateMaintenanceRowWithFallback = async (id, updates) => {
  const res = await supabase.from('ssc_equipment_maintenance').update(updates).eq('id', id);
  if (res.error && isMissingColumnSchemaError(res.error)) {
    return supabase.from('ssc_equipment_maintenance').update(buildLegacyMaintFallbackPayload(updates)).eq('id', id);
  }
  return res;
};

export const INITIAL_TRAFFIC_VIOLATIONS = [
  {
    id: 'viol-6634-01',
    organization_id: 'ssc',
    equipment_id: 'eq-pu-6634',
    equipment_name: 'SAIC Motor T60 Pickup 2020',
    asset_id: 'PU-6634',
    plate_number: '6634 JSB',
    violation_number: '1092837411',
    violation_date: '2026-11-10T05:45:00.000Z',
    violation_type: 'Speeding',
    location: 'King Fahd Road, Riyadh (Exit 7)',
    fine_amount: 500,
    violator_name: 'Muhammad Imran',
    violator_iqama: '2359352545',
    payment_status: 'UNPAID',
    notes: 'Captured by Saher camera at 94 km/h in 80 km/h zone. Unpaid fine blocks Moroor Istimara renewal.',
    logged_by_name: 'Roshan Albert Shaiju'
  },
  {
    id: 'viol-8113-01',
    organization_id: 'ssc',
    equipment_id: 'eq-tr-8113',
    equipment_name: 'Mahindra Scorpio 2023',
    asset_id: 'TR-8113',
    plate_number: '8113 BEB',
    violation_number: '1088471920',
    violation_date: '2026-11-04T11:20:00.000Z',
    violation_type: 'Mobile Phone / Seatbelt',
    location: 'Northern Ring Branch Rd, Riyadh',
    fine_amount: 300,
    violator_name: 'Mohammed Driver',
    violator_iqama: '2498765432',
    payment_status: 'UNPAID',
    notes: 'Seatbelt infraction flagged in Absher / Tamm portal.',
    logged_by_name: 'Roshan Albert Shaiju'
  },
  {
    id: 'viol-2886-01',
    organization_id: 'ssc',
    equipment_id: 'eq-ca-2886',
    equipment_name: 'Toyota Camry 2024',
    asset_id: 'CA-2886',
    plate_number: '2886 RLR',
    violation_number: '1077291038',
    violation_date: '2026-10-18T08:30:00.000Z',
    violation_type: 'Illegal Parking',
    location: 'Olaya Commercial District, Riyadh',
    fine_amount: 150,
    violator_name: 'Akshay Suresh',
    violator_iqama: '2576723312',
    payment_status: 'DEDUCTED_FROM_PAYROLL',
    paid_at: '2026-10-31T12:00:00.000Z',
    payroll_deduction_month: '2026-10',
    payment_reference: 'SADAD-9912048',
    notes: 'Paid by SSC via SADAD ref SADAD-9912048; deducted from driver October 2026 payroll.',
    logged_by_name: 'Roshan Albert Shaiju'
  }
];

export const INITIAL_CUSTODY_HANDOVERS = [
  {
    id: 'cust-2886-01',
    organization_id: 'ssc',
    equipment_id: 'eq-ca-2886',
    equipment_name: 'Toyota Camry 2024',
    asset_id: 'CA-2886',
    plate_number: '2886 RLR',
    handover_type: 'HANDOVER',
    handover_date: '2026-11-01T04:30:00.000Z',
    dispatcher_name: 'Roshan Albert Shaiju',
    recipient_name: 'Akshay Suresh',
    recipient_iqama: '2576723312',
    recipient_role: 'Duty Driver',
    project_name: 'Ahmed Rubei private Villa-1',
    odometer_km: 14250,
    fuel_level: 'FULL',
    spare_tire: true,
    tools_and_jack: true,
    fire_extinguisher: true,
    first_aid_kit: true,
    cleanliness_status: 'Clean',
    body_condition_notes: 'Vehicle in pristine condition. Zero body dents or scratches.',
    recipient_signature_ack: true,
    notes: 'Initial site handover for executive transport.'
  },
  {
    id: 'cust-8113-01',
    organization_id: 'ssc',
    equipment_id: 'eq-tr-8113',
    equipment_name: 'Mahindra Scorpio 2023',
    asset_id: 'TR-8113',
    plate_number: '8113 BEB',
    handover_type: 'HANDOVER',
    handover_date: '2026-11-05T05:00:00.000Z',
    dispatcher_name: 'Roshan Albert Shaiju',
    recipient_name: 'Mohammed Driver',
    recipient_iqama: '2498765432',
    recipient_role: 'Site Operator',
    project_name: 'Riyadh Central Warehouse',
    odometer_km: 38400,
    fuel_level: '3/4',
    spare_tire: true,
    tools_and_jack: true,
    fire_extinguisher: true,
    first_aid_kit: true,
    cleanliness_status: 'Normal',
    body_condition_notes: 'Rear number plate missing (police report filed). Minor front bumper stone chips.',
    recipient_signature_ack: true,
    notes: 'Handed over for site logistics with temporary police report on board.'
  },
  {
    id: 'cust-2524-01',
    organization_id: 'ssc',
    equipment_id: 'eq-vn-2524',
    equipment_name: 'Toyota Hiace 2009',
    asset_id: 'VN-2524',
    plate_number: '2524 BXB',
    handover_type: 'RETURN',
    handover_date: '2026-11-12T14:30:00.000Z',
    dispatcher_name: 'Roshan Albert Shaiju',
    recipient_name: 'Muhammad Imran',
    recipient_iqama: '2359352545',
    recipient_role: 'Staff Transport Driver',
    project_name: 'Riyadh Central Warehouse',
    odometer_km: 198420,
    fuel_level: '1/2',
    spare_tire: true,
    tools_and_jack: true,
    fire_extinguisher: true,
    first_aid_kit: true,
    cleanliness_status: 'Normal',
    body_condition_notes: 'Returned after shift completion. Routine oil change due in ~250 km.',
    recipient_signature_ack: true,
    notes: 'Safe return to central storage yard.'
  }
];

export const useEquipmentDomain = ({
  dbConnected, invoices, user,
  createInvoice, updatePendingInvoice, updateInvoiceStatus, createJournalEntry, submitApprovalRequest, getGovernanceSettings,
  setApprovalRequests
}) => {
  const [equipment, setEquipment] = useState(() => {
    try {
      const saved = localStorage.getItem('ssc_fallback_equipment');
      return saved ? JSON.parse(saved) : [];
    } catch { return []; }
  });
  const [equipmentMaintenance, setEquipmentMaintenance] = useState(() => {
    try {
      const saved = localStorage.getItem('ssc_fallback_equipment_maintenance');
      return saved ? JSON.parse(saved) : [];
    } catch { return []; }
  });
  const [equipmentFuel, setEquipmentFuel] = useState(() => {
    try {
      const saved = localStorage.getItem('ssc_fallback_equipment_fuel');
      return saved ? JSON.parse(saved) : [];
    } catch { return []; }
  });
  const [equipmentTransfers, setEquipmentTransfers] = useState(() => {
    try {
      const saved = localStorage.getItem('ssc_fallback_equipment_transfers');
      return saved ? JSON.parse(saved) : [];
    } catch { return []; }
  });
  const [equipmentPersonAssignments, setEquipmentPersonAssignments] = useState(() => {
    try {
      const saved = localStorage.getItem('ssc_fallback_equipment_person_assignments');
      return saved ? JSON.parse(saved) : [];
    } catch { return []; }
  });
  const [depreciationEntries, setDepreciationEntries] = useState(() => {
    try {
      const saved = localStorage.getItem('ssc_fallback_depreciation_entries');
      return saved ? JSON.parse(saved) : [];
    } catch { return []; }
  });
  const [equipmentCostRecoveryEntries, setEquipmentCostRecoveryEntries] = useState(() => {
    try {
      const saved = localStorage.getItem('ssc_fallback_equipment_cost_recovery_entries');
      return saved ? JSON.parse(saved) : [];
    } catch { return []; }
  });
  const [equipmentTrafficViolations, setEquipmentTrafficViolations] = useState(() => {
    try {
      const saved = localStorage.getItem('ssc_fallback_equipment_traffic_violations');
      return saved ? JSON.parse(saved) : [];
    } catch { return []; }
  });
  const [equipmentCustodyHandovers, setEquipmentCustodyHandovers] = useState(() => {
    try {
      const saved = localStorage.getItem('ssc_fallback_equipment_custody_handovers');
      return saved ? JSON.parse(saved) : [];
    } catch { return []; }
  });

  // ── Equipment CRUD ────────────────────────────────────────────────────────
  // All three mutations below follow the same shape: apply the optimistic UI
  // update, then actually await the Supabase call. On failure, roll the
  // optimistic change back (so the UI reflects reality instead of a ghost
  // record that silently vanishes on the next resync), queue the mutation
  // for offline retry, and return a real { success: false, error } the
  // caller can surface — instead of unconditionally resolving success:true
  // regardless of whether the write ever reached the database.
  // Derives the next free asset tag for a prefix from the SERVER rather than the local equipment
  // array. The generator in Equipment.jsx numbers against the local cache, which is exactly how two
  // machines ended up sharing 'HM-002': the second was created while the first was still queued
  // offline and absent from that cache. Used only to recover from a unique-violation, so it costs
  // one extra round-trip on the rare collision rather than on every insert.
  const nextAssetIdForPrefix = async (prefix) => {
    const { data, error } = await supabase
      .from('ssc_equipment')
      .select('asset_id')
      .like('asset_id', `${prefix}-%`);
    if (error) return null;
    const maxNum = (data || []).reduce((max, row) => {
      const n = parseInt(String(row.asset_id).slice(prefix.length + 1), 10);
      return !isNaN(n) && n > max ? n : max;
    }, 0);
    return `${prefix}-${String(maxNum + 1).padStart(3, '0')}`;
  };

  const createEquipment = async (eqData, options = {}) => {
    // Defaults to true because the offline outbox replays inserts with no caller and no one to
    // prompt -- there, silently renumbering a collision is far better than dropping the record.
    const { assetIdAutoGenerated = true } = options;
    const newEq = { ...eqData, id: eqData.id || `eq-${Date.now()}` };

    // 1. Instant Optimistic UI Update
    setEquipment(prev => {
      const updated = [newEq, ...prev];
      localStorage.setItem('ssc_fallback_equipment', JSON.stringify(updated));
      return updated;
    });

    // 2. DB Sync — actually awaited so callers get the real outcome
    if (dbConnected) {
      try {
        let { error, status } = await supabase.from('ssc_equipment').insert([newEq]);

        // 23505 = unique_violation on asset_id: another row already claimed this tag, because the
        // client-side generator numbered against a stale local cache. Re-derive the next free tag
        // from the server and retry once. Queueing this in the offline outbox instead would be
        // wrong twice over -- the collision is deterministic, so every retry re-fails, and once the
        // attempt cap is reached the record is dropped and the user's equipment is lost entirely.
        if (error && error.code === '23505' && String(error.message).includes('asset_id') && assetIdAutoGenerated) {
          const prefix = String(newEq.asset_id || '').split('-')[0];
          const freshAssetId = prefix ? await nextAssetIdForPrefix(prefix) : null;
          if (freshAssetId && freshAssetId !== newEq.asset_id) {
            console.warn(`Asset ID ${newEq.asset_id} was already taken; retrying as ${freshAssetId}.`);
            newEq.asset_id = freshAssetId;
            ({ error, status } = await supabase.from('ssc_equipment').insert([newEq]));
            if (!error) {
              // Keep the optimistic row in sync with the tag that actually landed, otherwise the
              // register shows the colliding ID until the next full refresh.
              setEquipment(prev => {
                const synced = prev.map(e => (e.id === newEq.id ? { ...e, asset_id: freshAssetId } : e));
                localStorage.setItem('ssc_fallback_equipment', JSON.stringify(synced));
                return synced;
              });
            }
          }
        }

        if (error) {
          // A surviving unique violation is permanent, not transient -- retrying it via the outbox
          // would burn every attempt and then discard the record. Roll back and report instead.
          if (error.code === '23505') {
            console.warn('Equipment insert refused: asset ID already in use.', error.message);
            setEquipment(prev => {
              const rolledBack = prev.filter(e => e.id !== newEq.id);
              localStorage.setItem('ssc_fallback_equipment', JSON.stringify(rolledBack));
              return rolledBack;
            });
            return {
              success: false,
              duplicateAssetId: true,
              error: `Asset ID ${newEq.asset_id} is already in use by another item. Give this one a different Asset ID / Tag and save again.`
            };
          }
          if (enqueueOfflineMutation({ table: 'ssc_equipment', action: 'INSERT', payload: newEq }, { error, status })) return { success: true, queued: true, data: newEq };
          console.warn('Equipment insert failed, rolling back:', error.message);
          setEquipment(prev => {
            const rolledBack = prev.filter(e => e.id !== newEq.id);
            localStorage.setItem('ssc_fallback_equipment', JSON.stringify(rolledBack));
            return rolledBack;
          });
          return { success: false, error: error.message };
        }
      } catch (err) {
        console.warn('Network error inserting equipment:', err);
        setEquipment(prev => {
          const rolledBack = prev.filter(e => e.id !== newEq.id);
          localStorage.setItem('ssc_fallback_equipment', JSON.stringify(rolledBack));
          return rolledBack;
        });
        return { success: false, error: err?.message || 'Network error — change not saved.' };
      }
    } else if (!enqueueOfflineMutation({ table: 'ssc_equipment', action: 'INSERT', payload: newEq }, OFFLINE)) {
      setEquipment(prev => {
        const rolledBack = prev.filter(e => e.id !== newEq.id);
        localStorage.setItem('ssc_fallback_equipment', JSON.stringify(rolledBack));
        return rolledBack;
      });
      return { success: false, error: OFFLINE_NOT_SAVED };
    }

    return { success: true, data: newEq };
  };

  // See ProjectsContext.updateProject for the `options.awaitConfirmation` contract.
  // Both modes now await the real DB outcome and roll back on failure; the flag
  // just controls whether the caller waits for that outcome before doing
  // anything else, or lets it resolve in the background (fire-and-forget).
  const updateEquipment = async (id, updates, options = {}) => {
    const { awaitConfirmation = false } = options;
    let previousEq;

    // 1. Instant Optimistic UI Update (captures the pre-update record for rollback)
    setEquipment(prev => {
      previousEq = prev.find(e => e.id === id);
      const updated = prev.map(e => e.id === id ? { ...e, ...updates } : e);
      localStorage.setItem('ssc_fallback_equipment', JSON.stringify(updated));
      return updated;
    });

    const rollback = () => {
      setEquipment(prev => {
        const reverted = previousEq ? prev.map(e => e.id === id ? previousEq : e) : prev;
        localStorage.setItem('ssc_fallback_equipment', JSON.stringify(reverted));
        return reverted;
      });
    };

    const syncUpdate = async () => {
      try {
        const { error } = await supabase.from('ssc_equipment').update(updates).eq('id', id);
        if (error) {
          // 23505 = unique_violation on asset_id. Unlike the insert path this is NOT auto-corrected:
          // on an edit the user typed the tag deliberately, so silently renumbering it would
          // override an explicit choice. Tell them it is taken and let them pick. Either way it is
          // a permanent refusal, so it must not go to the offline outbox to be retried and dropped.
          if (error.code === '23505') {
            console.warn('Equipment update refused: asset ID already in use.', error.message);
            rollback();
            return {
              success: false,
              duplicateAssetId: true,
              error: `Asset ID ${updates.asset_id || ''} is already in use by another item. Give this one a different Asset ID / Tag and save again.`
            };
          }
          console.warn('Equipment update failed, rolling back:', error.message);
          rollback();
          return { success: false, error: error.message };
        }
        return { success: true };
      } catch (err) {
        console.warn('Network error updating equipment, rolling back:', err);
        rollback();
        return { success: false, error: err?.message || 'Network error' };
      }
    };

    // 2. DB Sync
    if (dbConnected) {
      if (awaitConfirmation) {
        return await syncUpdate();
      }
      // Fire-and-forget, but still rolls back / surfaces via console on failure
      syncUpdate();
    } else {
      // Offline edits are not queued (S5-D3): undo the optimistic change and report it.
      rollback();
      return { success: false, error: OFFLINE_NOT_SAVED };
    }

    return { success: true };
  };

  const deleteEquipment = async (id) => {
    let previousEq;
    let previousIndex = -1;

    // 1. Instant Optimistic UI Update (captures the removed record + position for rollback)
    setEquipment(prev => {
      previousIndex = prev.findIndex(e => e.id === id);
      previousEq = previousIndex >= 0 ? prev[previousIndex] : undefined;
      const filtered = prev.filter(e => e.id !== id);
      localStorage.setItem('ssc_fallback_equipment', JSON.stringify(filtered));
      return filtered;
    });

    // 2. DB Deletion — actually awaited so callers get the real outcome
    if (dbConnected) {
      try {
        const { error } = await supabase.from('ssc_equipment').delete().eq('id', id);
        if (error) {
          const restoreOptimisticRemoval = () => {
            if (!previousEq) return;
            setEquipment(prev => {
              const restored = [...prev];
              restored.splice(Math.min(previousIndex, restored.length), 0, previousEq);
              localStorage.setItem('ssc_fallback_equipment', JSON.stringify(restored));
              return restored;
            });
          };

          // 23503 = foreign_key_violation: the asset still has service, fuel, transfer or
          // depreciation history (ON DELETE RESTRICT, see 20260921120000). That is a PERMANENT
          // refusal, not a transient network failure -- queueing it in the offline outbox would
          // just burn every retry attempt re-failing against the same constraint. Surface it as
          // an actionable message instead, and point at Dispose, which is the correct way to
          // retire an asset that has history.
          if (error.code === '23503') {
            console.warn('Equipment delete refused: asset still has linked history.', error.message);
            restoreOptimisticRemoval();
            return {
              success: false,
              blockedByHistory: true,
              error: 'This asset has service, fuel, transfer or depreciation history linked to it, so it cannot be deleted — that history feeds the general ledger and cost reports. Use Dispose instead to retire it properly.'
            };
          }

          console.warn('Equipment delete failed, restoring:', error.message);
          restoreOptimisticRemoval();
          return { success: false, error: error.message };
        }
      } catch (err) {
        console.warn('Network error deleting equipment, restoring:', err);
        if (previousEq) {
          setEquipment(prev => {
            const restored = [...prev];
            restored.splice(Math.min(previousIndex, restored.length), 0, previousEq);
            localStorage.setItem('ssc_fallback_equipment', JSON.stringify(restored));
            return restored;
          });
        }
        return { success: false, error: err?.message || 'Network error — change not saved.' };
      }
    } else {
      // Offline deletes are not queued (S5-D3): restore the optimistically removed row.
      if (previousEq) {
        setEquipment(prev => {
          const restored = [...prev];
          restored.splice(Math.min(previousIndex, restored.length), 0, previousEq);
          localStorage.setItem('ssc_fallback_equipment', JSON.stringify(restored));
          return restored;
        });
      }
      return { success: false, error: OFFLINE_NOT_SAVED };
    }

    return { success: true };
  };

  // ── Fixed Asset Depreciation (straight-line) ─────────────────────────────
  // Only OWNED assets with a purchase_cost and useful_life_years are depreciable -- rented
  // equipment isn't a company asset. One journal entry + one ssc_depreciation_entries row is
  // posted per eligible asset per call; the table's unique(equipment_id, period) constraint is
  // what actually prevents double-posting the same period, this check just avoids a wasted
  // round-trip and gives a clean per-asset skip reason in the summary.
  const runDepreciation = async (period) => {
    const targetPeriod = period || new Date().toISOString().slice(0, 7); // 'YYYY-MM'
    // Frozen authoritative table (Phase 2 S5.2): nothing is posted or queued offline.
    if (!dbConnected) return { success: false, error: OFFLINE_NOT_SAVED, period: targetPeriod, posted: [], skipped: [], failed: [] };
    const alreadyPosted = new Set(
      (depreciationEntries || []).filter(d => d.period === targetPeriod).map(d => d.equipment_id)
    );

    const eligible = (equipment || []).filter(eq =>
      (eq.ownership === 'OWNED' || eq.ownership === 'CO-OWNER' || eq.ownership === 'CO-OWNED') &&
      eq.status !== 'RETIRED' &&
      Number(eq.purchase_cost) > 0 &&
      Number(eq.useful_life_years) > 0 &&
      !alreadyPosted.has(eq.id)
    );

    const posted = [];
    const skipped = [];
    const failed = [];

    for (const eq of eligible) {
      const cost = Number(eq.purchase_cost) || 0;
      const salvage = Number(eq.salvage_value) || 0;
      const usefulLifeYears = Number(eq.useful_life_years) || 1;
      const depreciableBase = Math.max(0, cost - salvage);
      const monthlyAmount = roundHalalas(depreciableBase / usefulLifeYears / 12);
      const currentAccum = Number(eq.accumulated_depreciation) || 0;
      const remaining = Math.max(0, depreciableBase - currentAccum);

      if (remaining <= 0) {
        skipped.push({ equipment_id: eq.id, name: eq.name, reason: 'Fully depreciated' });
        continue;
      }

      const amount = Math.min(monthlyAmount, remaining);
      if (amount <= 0) {
        skipped.push({ equipment_id: eq.id, name: eq.name, reason: 'Nothing to post this period' });
        continue;
      }

      const newAccum = roundHalalas(currentAccum + amount);
      const bookValue = roundHalalas(cost - newAccum);
      const ref = `DEPR-${(eq.asset_id || eq.id).replace(/[^a-zA-Z0-9-]/g, '')}-${targetPeriod}`;
      // Post depreciation on the period's end date (YYYY-MM last day), not blindly today, so
      // backdated period runs land in the correct fiscal period and P&L month.
      const [depYr, depMo] = String(targetPeriod).split('-').map(Number);
      const periodEndDate = (depYr && depMo)
        ? new Date(Date.UTC(depYr, depMo, 0)).toISOString().split('T')[0]
        : new Date().toISOString().split('T')[0];

      const jeRes = await createJournalEntry({
        ref,
        date: periodEndDate,
        description: `Straight-line depreciation — ${eq.name} (${eq.asset_id || eq.id}), period ${targetPeriod}`,
        site: 'HEAD OFFICE',
        legs: [
          { account: 'Depreciation Expense', debit: amount, credit: null },
          { account: 'Accumulated Depreciation', debit: null, credit: amount }
        ]
      });

      if (!jeRes?.success) {
        skipped.push({ equipment_id: eq.id, name: eq.name, reason: jeRes?.message || 'Journal posting failed' });
        continue;
      }

      await updateEquipment(eq.id, { accumulated_depreciation: newAccum });

      const entryId = `deprentry-${eq.id}-${targetPeriod}`;
      const newEntry = {
        id: entryId,
        equipment_id: eq.id,
        equipment_name: eq.name,
        period: targetPeriod,
        depreciation_amount: amount,
        accumulated_depreciation_after: newAccum,
        book_value_after: bookValue,
        journal_ref: ref,
        posted_by_name: user?.name || '',
        posted_by_email: user?.email || ''
      };

      setDepreciationEntries(prev => {
        const updated = [newEntry, ...prev];
        localStorage.setItem('ssc_fallback_depreciation_entries', JSON.stringify(updated));
        return updated;
      });

      let saveError = null;
      try {
        const { error } = await supabase.from('ssc_depreciation_entries').insert([newEntry]);
        if (error) saveError = error.message;
      } catch (err) {
        saveError = err?.message || 'Network error';
      }
      if (saveError) {
        // Not queued (frozen). The journal and the asset's accumulated depreciation were already
        // updated above, so say exactly that instead of reporting the entry as posted.
        console.warn('Depreciation entry insert failed:', saveError);
        setDepreciationEntries(prev => {
          const reverted = prev.filter(d => d.id !== entryId);
          localStorage.setItem('ssc_fallback_depreciation_entries', JSON.stringify(reverted));
          return reverted;
        });
        failed.push({ equipment_id: eq.id, name: eq.name, reason: `${saveError} — journal ${ref} was posted but the depreciation record was not saved` });
        continue;
      }

      posted.push(newEntry);
    }

    // Truthful batch result (Phase 2 S5.2): success only when every eligible entry was saved.
    if (failed.length > 0) {
      return {
        success: false,
        period: targetPeriod,
        posted,
        skipped,
        failed,
        error: `Saved ${posted.length} entr${posted.length === 1 ? 'y' : 'ies'}; ${failed.length} could not be saved: ${failed.map(f => `${f.name || f.equipment_id} (${f.reason})`).join('; ')}`
      };
    }
    return { success: true, period: targetPeriod, posted, skipped, failed };
  };

  // ── Fixed Asset Disposal ──────────────────────────────────────────────────
  // Removes the asset's cost and accumulated depreciation from the books in one balanced entry
  // and recognizes any gain/loss versus its net book value -- deleting the equipment row alone
  // (the only option before this) left the GL still carrying the asset forever.
  const disposeEquipment = async (equipmentId, disposalData = {}) => {
    const eq = (equipment || []).find(e => e.id === equipmentId);
    if (!eq) return { success: false, error: 'Equipment not found.' };
    if (eq.status === 'RETIRED') return { success: false, error: 'Asset is already retired.' };

    const cost = Number(eq.purchase_cost) || 0;
    const accumDep = Number(eq.accumulated_depreciation) || 0;
    const proceeds = Number(disposalData.proceeds) || 0;
    const disposalDate = disposalData.disposal_date || new Date().toISOString().split('T')[0];
    const bookValue = roundHalalas(cost - accumDep);
    const gainLoss = roundHalalas(proceeds - bookValue);

    const legs = [];
    if (accumDep > 0) legs.push({ account: 'Accumulated Depreciation', debit: accumDep, credit: null });
    if (proceeds > 0) legs.push({ account: 'Bank - Al Rajhi', debit: proceeds, credit: null });
    if (cost > 0) legs.push({ account: 'Machinery & Equipment', debit: null, credit: cost });
    if (gainLoss > 0) legs.push({ account: 'Gain on Asset Disposal', debit: null, credit: gainLoss });
    if (gainLoss < 0) legs.push({ account: 'Loss on Asset Disposal', debit: Math.abs(gainLoss), credit: null });

    let jeRes = { success: true };
    if (legs.length > 0 && cost > 0) {
      jeRes = await createJournalEntry({
        ref: `DISP-${(eq.asset_id || eq.id).replace(/[^a-zA-Z0-9-]/g, '')}`,
        date: disposalDate,
        description: `Disposal of asset — ${eq.name} (${eq.asset_id || eq.id})`,
        site: 'HEAD OFFICE',
        legs
      });
      if (!jeRes?.success) return { success: false, error: jeRes?.message || 'Disposal journal entry failed to post.' };
    }

    const updRes = await updateEquipment(equipmentId, {
      status: 'RETIRED',
      disposal_date: disposalDate,
      disposal_proceeds: proceeds
    }, { awaitConfirmation: true });
    if (!updRes?.success) return { success: false, error: updRes?.error || 'Failed to update asset status.' };

    return { success: true, bookValue, gainLoss };
  };

  // ── Internal Equipment Cost-Recovery Billing ─────────────────────────────
  // Charges equipment usage back to the project(s) it sat on during the period, the same way a
  // 3rd-party rental would hit job costing — except OWNED equipment never had a rate to charge at
  // all, and RENTED equipment's rate only ever drove a display-only "daily burn" figure that never
  // reached a project's actual cost. This is job-costing-only (mirrors how committed PO cost is
  // computed, not GL-posted) — it does not touch the GL, since no real cash or AP obligation is
  // created by moving cost between an asset and the project it served.
  //
  // Deliberately its own table rather than an ssc_invoices row: createInvoice chains a
  // cryptographic ICV/PIH sequence and government doc numbering for real ZATCA e-invoicing —
  // routing synthetic internal charges through that pipeline would mix non-VAT internal
  // allocations into the same audit trail used for tax-authority compliance reporting.
  const runEquipmentCostRecovery = async (periodStart, periodEnd) => {
    if (!periodStart || !periodEnd) return { success: false, error: 'periodStart and periodEnd are required (YYYY-MM-DD).' };
    const period = periodStart.slice(0, 7); // 'YYYY-MM', matches depreciation's period key
    const startMs = new Date(periodStart).getTime();
    const endMs = new Date(periodEnd).getTime();
    if (!(endMs > startMs)) return { success: false, error: 'periodEnd must be after periodStart.' };
    // Frozen authoritative table (Phase 2 S5.2): nothing is posted or queued offline.
    if (!dbConnected) return { success: false, error: OFFLINE_NOT_SAVED, period, posted: [], skipped: [], failed: [] };
    const msPerDay = 1000 * 60 * 60 * 24;

    const dailyRateFor = (eq) => {
      if (eq.ownership === 'OWNED' || eq.ownership === 'CO-OWNER' || eq.ownership === 'CO-OWNED') return Number(eq.internal_daily_rate) || 0;
      const rate = Number(eq.rental_rate) || 0;
      if (eq.rental_period === 'MONTHLY') return rate / 30;
      if (eq.rental_period === 'HOURLY') return rate * 8;
      return rate; // DAILY, or unspecified — treat the figure as already daily
    };

    // Proportional day-allocation per project: walk this asset's transfer history for
    // project-bound moves, clip each resulting interval to the billing period, sum by project_id.
    // An asset with no project-tagged transfer overlapping the period at all falls back to
    // "whichever project it's on right now, for the full period" — the simpler v1 rule, but only
    // as a fallback once transfer history exists to do better.
    const allocateProjectDays = (eq) => {
      const eqTransfers = (equipmentTransfers || [])
        .filter(t => t.equipment_id === eq.id)
        .sort((a, b) => new Date(a.timestamp) - new Date(b.timestamp));

      const segments = [];
      for (let i = 0; i < eqTransfers.length; i++) {
        const t = eqTransfers[i];
        if (!t.project_id) continue;
        const segStart = new Date(t.timestamp).getTime();
        const next = eqTransfers[i + 1];
        const segEnd = next ? new Date(next.timestamp).getTime() : Date.now();
        segments.push({ projectId: t.project_id, start: segStart, end: segEnd });
      }

      const daysByProject = {};
      let coveredAny = false;
      segments.forEach(seg => {
        const clipStart = Math.max(seg.start, startMs);
        const clipEnd = Math.min(seg.end, endMs);
        if (clipEnd > clipStart) {
          coveredAny = true;
          daysByProject[seg.projectId] = (daysByProject[seg.projectId] || 0) + (clipEnd - clipStart) / msPerDay;
        }
      });

      if (!coveredAny && eq.current_project_id) {
        daysByProject[eq.current_project_id] = (endMs - startMs) / msPerDay;
      }
      return daysByProject;
    };

    const alreadyPosted = new Set(
      (equipmentCostRecoveryEntries || [])
        .filter(c => c.period === period)
        .map(c => `${c.equipment_id}::${c.project_id}`)
    );

    const posted = [];
    const skipped = [];
    const failed = [];

    for (const eq of (equipment || [])) {
      if (eq.status === 'RETIRED') continue;
      const rate = dailyRateFor(eq);
      if (rate <= 0) { skipped.push({ equipment_id: eq.id, name: eq.name, reason: 'No rate set' }); continue; }

      const daysByProject = allocateProjectDays(eq);
      const projectIds = Object.keys(daysByProject);
      if (projectIds.length === 0) { skipped.push({ equipment_id: eq.id, name: eq.name, reason: 'Not assigned to a project in this period' }); continue; }

      for (const projectId of projectIds) {
        if (alreadyPosted.has(`${eq.id}::${projectId}`)) continue;
        const days = daysByProject[projectId];
        if (days <= 0) continue;
        const amount = roundHalalas(rate * days);
        if (amount <= 0) continue;

        const entryId = `eqcr-${eq.id}-${projectId}-${period}`;
        const newEntry = {
          id: entryId,
          equipment_id: eq.id,
          equipment_name: eq.name,
          project_id: projectId,
          period,
          days_allocated: roundHalalas(days),
          daily_rate: rate,
          amount,
          ownership: eq.ownership,
          posted_by_name: user?.name || '',
          posted_by_email: user?.email || ''
        };

        setEquipmentCostRecoveryEntries(prev => {
          const updated = [newEntry, ...prev];
          localStorage.setItem('ssc_fallback_equipment_cost_recovery_entries', JSON.stringify(updated));
          return updated;
        });

        let saveError = null;
        try {
          const { error } = await supabase.from('ssc_equipment_cost_recovery_entries').insert([newEntry]);
          if (error) saveError = error.message;
        } catch (err) {
          saveError = err?.message || 'Network error';
        }
        if (saveError) {
          // Not queued (frozen): drop the optimistic entry and report the failure.
          console.warn('Cost recovery entry insert failed:', saveError);
          setEquipmentCostRecoveryEntries(prev => {
            const reverted = prev.filter(c => c.id !== entryId);
            localStorage.setItem('ssc_fallback_equipment_cost_recovery_entries', JSON.stringify(reverted));
            return reverted;
          });
          failed.push({ equipment_id: eq.id, name: eq.name, project_id: projectId, reason: saveError });
          continue;
        }

        posted.push(newEntry);
      }
    }

    // Truthful batch result (Phase 2 S5.2): success only when every eligible entry was saved.
    if (failed.length > 0) {
      return {
        success: false,
        period: period,
        posted,
        skipped,
        failed,
        error: `Saved ${posted.length} entr${posted.length === 1 ? 'y' : 'ies'}; ${failed.length} could not be saved: ${failed.map(f => `${f.name || f.equipment_id} (${f.reason})`).join('; ')}`
      };
    }
    return { success: true, period: period, posted, skipped, failed };
  };

  // ── Maintenance Logs CRUD ──────────────────────────────────────────────────
  const buildMaintApprovalPayload = (maintRow) => ({
    category: 'EQUIPMENT_MAINTENANCE',
    title: `Equipment Maintenance: ${maintRow.equipment_tag} (SAR ${Number(maintRow.cost || 0).toLocaleString()})`,
    description: `${maintRow.maintenance_type} for asset ${maintRow.equipment_tag}. Cost: SAR ${Number(maintRow.cost || 0).toLocaleString()}`,
    amount: Number(maintRow.cost || 0),
    currency: 'SAR',
    entity_type: 'equipment_maintenance',
    entity_id: maintRow.id,
    diff_payload: {
      equipmentId: maintRow.equipment_id,
      equipment_tag: maintRow.equipment_tag,
      service_provider: maintRow.service_provider,
      dealer_name: maintRow.dealer_name || maintRow.service_provider,
      dealer_vat: maintRow.dealer_vat || '',
      invoice_no: maintRow.invoice_no || '',
      payment_type: maintRow.payment_type || '',
      maintenance_type: maintRow.maintenance_type,
      cost: Number(maintRow.cost || 0),
      discount_amount: Number(maintRow.discount_amount || 0),
      tax_rate: maintRow.tax_rate ?? 15,
      vat_amount: maintRow.vat_amount != null ? Number(maintRow.vat_amount) : null,
      bill_items: Array.isArray(maintRow.bill_items) ? maintRow.bill_items : [],
      scheduled_date: maintRow.scheduled_date,
      description: maintRow.description
    }
  });

  const syncLinkedMaintenanceInvoice = async (maintRow, matchedEq, requiresApproval, { isOffline = false } = {}) => {
    const cost = Number(maintRow.cost) || 0;
    if (cost <= 0) return { financialSyncFailed: false, financialSyncError: null, invoice: null };

    const invoiceRef = maintRow.linked_invoice_ref || formatEquipmentLogRef('MAINT', maintRow.id);
    const existingInv = findLinkedMaintenanceInvoice({ ...maintRow, linked_invoice_ref: invoiceRef }, invoices);
    if (existingInv) {
      return { financialSyncFailed: false, financialSyncError: null, invoice: existingInv };
    }

    const invPayload = buildMaintenanceInvoicePayload(maintRow, matchedEq, {
      invoiceRef,
      requiresApproval
    });
    const invRes = await createInvoice(invPayload);

    if (!invRes?.success) {
      const errMsg = `Invoice create failed for ${invoiceRef}: ${invRes?.error || invRes?.message || 'unknown error'}`;
      console.error('[EquipmentContext] Maintenance invoice creation failed:', { maintId: maintRow.id, invoiceRef, error: invRes?.error || invRes?.message });
      if (!isOffline) {
        supabase.from('ssc_equipment_maintenance')
          .update({ financial_sync_status: 'FAILED' })
          .eq('id', maintRow.id)
          .then(({ error }) => {
            if (error) console.warn('[EquipmentContext] Could not set financial_sync_status FAILED:', error.message);
          });
      }
      return { financialSyncFailed: true, financialSyncError: errMsg, invoice: null };
    }

    const createdInv = invRes?.data || null;
    const linkUpdates = {
      linked_invoice_ref: createdInv?.ref || invoiceRef,
      ...(createdInv?.id ? { linked_invoice_id: createdInv.id } : {})
    };

    if (!isOffline && dbConnected) {
      updateMaintenanceRowWithFallback(maintRow.id, linkUpdates).catch((err) => {
        console.warn('[EquipmentContext] Could not persist linked invoice ref:', err?.message || err);
      });
    }
    setEquipmentMaintenance(prev => {
      const updated = prev.map(m => m.id === maintRow.id ? { ...m, ...linkUpdates } : m);
      localStorage.setItem('ssc_fallback_equipment_maintenance', JSON.stringify(updated));
      return updated;
    });

    return { financialSyncFailed: false, financialSyncError: null, invoice: createdInv };
  };

  const createEquipmentMaintenance = async (maintData) => {
    const maintId = maintData.id || generateEntityId('maint');
    const matchedEq = (equipment || []).find(e => e.id === maintData.equipment_id);
    const eqTag = maintData.equipment_tag || (matchedEq ? (matchedEq.tag || matchedEq.name || matchedEq.asset_id || `EQ-${matchedEq.id}`) : 'EQ-UNKNOWN');
    const eqName = maintData.equipment_name || (matchedEq ? matchedEq.name : 'Heavy Machinery');
    const serviceProvider = maintData.dealer_name || maintData.service_provider || maintData.tech_name || 'Workshop / Tech Service';
    const maintType = maintData.maintenance_type || maintData.service_type || 'General Maintenance';
    const scheduledDate = maintData.scheduled_date || maintData.date || new Date().toISOString().split('T')[0];
    const cost = Number(maintData.cost) || 0;
    const governanceSettings = getGovernanceSettings();
    const threshold = Number(governanceSettings?.finance_payment_threshold ?? governanceSettings?.disbursement_threshold ?? 20000);
    const requiresApproval = cost >= threshold;
    const description = (maintData.description || '').trim() || `${maintType} for asset ${eqTag}`;

    const newMaint = {
      ...maintData,
      id: maintId,
      equipment_id: maintData.equipment_id || '',
      equipment_name: eqName,
      equipment_tag: eqTag,
      tech_name: serviceProvider,
      service_provider: serviceProvider,
      service_type: maintType,
      maintenance_type: maintType,
      date: scheduledDate,
      scheduled_date: scheduledDate,
      cost: cost,
      description: description,
      status: requiresApproval ? 'Pending Approval' : (maintData.status || 'Completed'),
      created_at: new Date().toISOString()
    };

    let maintWriteError = null;
    if (dbConnected) {
      try {
        let { data, error } = await supabase.from('ssc_equipment_maintenance').insert([newMaint]).select();
        if (error && isMissingColumnSchemaError(error)) {
          const fallbackPayload = buildLegacyMaintFallbackPayload(newMaint);
          const retry = await supabase.from('ssc_equipment_maintenance').insert([fallbackPayload]).select();
          data = retry.data;
          error = retry.error;
          if (!error && data?.[0]) {
            data[0] = {
              ...newMaint,
              ...data[0]
            };
          }
        }
        if (error) {
          console.warn('Maintenance insert error:', error.message);
          maintWriteError = error.message;
        } else if (data?.[0]) {
          setEquipmentMaintenance(prev => {
            const updated = [data[0], ...prev];
            localStorage.setItem('ssc_fallback_equipment_maintenance', JSON.stringify(updated));
            return updated;
          });

          const syncRes = await syncLinkedMaintenanceInvoice(newMaint, matchedEq, requiresApproval, { isOffline: false });

          if (requiresApproval) {
            await submitApprovalRequest(buildMaintApprovalPayload(newMaint));
          }

          if (syncRes.financialSyncFailed) {
            return { success: true, data: data[0], financialSyncFailed: true, financialSyncError: syncRes.financialSyncError };
          }
          return { success: true, data: data[0] };
        } else {
          maintWriteError = 'The maintenance record was not saved (no row returned).';
        }
      } catch (e) {
        console.warn('Maintenance insert exception:', e);
        maintWriteError = e?.message || 'Network error.';
      }
    }

    if (maintWriteError) {
      return { success: false, error: maintWriteError, message: `Maintenance record not saved: ${maintWriteError}` };
    }

    setEquipmentMaintenance(prev => {
      const updated = [newMaint, ...prev];
      localStorage.setItem('ssc_fallback_equipment_maintenance', JSON.stringify(updated));
      return updated;
    });

    const offlineSyncRes = await syncLinkedMaintenanceInvoice(newMaint, matchedEq, requiresApproval, { isOffline: true });
    if (offlineSyncRes.financialSyncFailed) {
      setEquipmentMaintenance(prev => {
        const updated = prev.map(m => m.id === newMaint.id ? { ...m, financial_sync_status: 'FAILED' } : m);
        localStorage.setItem('ssc_fallback_equipment_maintenance', JSON.stringify(updated));
        return updated;
      });
    }

    if (requiresApproval) {
      await submitApprovalRequest(buildMaintApprovalPayload(newMaint));
    }

    if (offlineSyncRes.financialSyncFailed) {
      return { success: true, data: newMaint, financialSyncFailed: true, financialSyncError: offlineSyncRes.financialSyncError };
    }

    return { success: true, data: newMaint };
  };

  const requestEquipmentMaintenance = async (maintenanceData) => {
    return await createEquipmentMaintenance(maintenanceData);
  };

  // ── Usage/Date-Triggered Maintenance Work Order ─────────────────────────────
  // Deliberately user-triggered (click "Create Work Order" off the Maintenance Due badge),
  // not an auto-INSERT on every render of the due-signal memo — there's no cron in this app,
  // so re-evaluating that memo every page load would otherwise create a duplicate row per visit.
  // Dedupe check below is the second guard: one open auto-flagged work order per asset at a time.
  const createMaintenanceFromDueSignal = async (equipmentId, triggerReason) => {
    const eq = (equipment || []).find(e => e.id === equipmentId);
    if (!eq) return { success: false, error: 'Equipment not found.' };

    const hasOpenAutoRequest = (equipmentMaintenance || []).some(m =>
      m.equipment_id === equipmentId &&
      ['Scheduled', 'In Progress'].includes(m.status) &&
      m.triggered_by && m.triggered_by !== 'manual'
    );
    if (hasOpenAutoRequest) {
      return { success: false, error: 'An auto-flagged work order is already open for this asset.' };
    }

    const currentH = parseFloat(eq.current_hours) || 0;
    return await createEquipmentMaintenance({
      equipment_id: equipmentId,
      equipment_name: eq.name,
      service_type: triggerReason === 'hours' ? 'Usage-Triggered Service' : 'Scheduled Service (Date Due)',
      date: new Date().toISOString().split('T')[0],
      status: 'Scheduled',
      meter_reading: currentH,
      cost: 0,
      triggered_by: triggerReason === 'hours' ? 'hours' : 'date'
    });
  };

  const prepareMaintUpdateContext = (id, updates) => {
    const existing = (equipmentMaintenance || []).find(m => m.id === id);
    const locked = existing ? isMaintFinancialLocked(existing, invoices) : false;
    const sanitizedUpdates = { ...updates };
    if (locked) {
      LOCKED_MAINT_FINANCIAL_FIELDS.forEach((col) => { delete sanitizedUpdates[col]; });
    }
    const merged = existing ? { ...existing, ...sanitizedUpdates } : sanitizedUpdates;
    const matchedEq = (equipment || []).find(e => e.id === merged.equipment_id);
    const prevCost = Number(existing?.cost) || 0;
    const nextCost = Number(merged.cost) || 0;
    const linkedInv = existing ? findLinkedMaintenanceInvoice(existing, invoices) : null;
    const governanceSettings = getGovernanceSettings();
    const threshold = Number(governanceSettings?.finance_payment_threshold ?? governanceSettings?.disbursement_threshold ?? 20000);
    const needsLateInvoice = !locked && !linkedInv && nextCost > 0 && prevCost <= 0;
    const hasPendingLinkedInv = !locked && Boolean(linkedInv) && String(linkedInv.status || '').toUpperCase() === 'PENDING';
    const crossedThreshold = !locked && nextCost >= threshold && existing?.status !== 'Pending Approval' && prevCost < threshold;
    const requiresApproval = (needsLateInvoice || crossedThreshold) && nextCost >= threshold;
    if (requiresApproval) {
      sanitizedUpdates.status = 'Pending Approval';
      merged.status = 'Pending Approval';
    }
    return { sanitizedUpdates, merged, matchedEq, linkedInv, needsLateInvoice, hasPendingLinkedInv, crossedThreshold, requiresApproval };
  };

  const syncPendingMaintenanceInvoice = async (linkedInv, enrichedMaint, matchedEq, requiresApproval) => {
    const nextPayload = buildMaintenanceInvoicePayload(enrichedMaint, matchedEq, {
      invoiceRef: linkedInv.ref,
      requiresApproval
    });

    let updatedInv = { ...linkedInv, ...nextPayload };
    if (typeof updatePendingInvoice === 'function') {
      const updRes = await updatePendingInvoice(linkedInv.id, nextPayload);
      if (updRes && updRes.success === false) {
        return { financialSyncFailed: true, financialSyncError: `Could not update pending invoice ${linkedInv.ref}: ${updRes.error || updRes.message}` };
      }
      if (updRes?.data) updatedInv = updRes.data;
    }

    if (!requiresApproval && enrichedMaint.status === 'Completed' && Number(enrichedMaint.cost) > 0 && typeof updateInvoiceStatus === 'function') {
      const targetStatus = nextPayload.status === 'ISSUED' ? 'ISSUED' : 'PAID';
      const statusRes = await updateInvoiceStatus(linkedInv.id, targetStatus, '', { invoiceOverride: updatedInv });
      if (statusRes && statusRes.success === false) {
        return { financialSyncFailed: true, financialSyncError: `Invoice ${linkedInv.ref} updated, but settling to ${targetStatus} failed: ${statusRes.error || statusRes.message}` };
      }
    }

    return { financialSyncFailed: false, financialSyncError: null };
  };

  const updateEquipmentMaintenance = async (id, updates) => {
    const ctx = prepareMaintUpdateContext(id, updates);
    let dbConfirmed = true;
    let dbError = null;
    if (dbConnected) {
      try {
        const { error } = await updateMaintenanceRowWithFallback(id, ctx.sanitizedUpdates);
        if (error) {
          console.warn('Maintenance update error:', error.message);
          dbConfirmed = false;
          dbError = error.message;
        }
      } catch (e) {
        console.warn('Maintenance update exception:', e);
        dbConfirmed = false;
        dbError = e?.message || 'Network error';
      }
    }
    if (!dbConfirmed) return { success: false, error: dbError };

    const { sanitizedUpdates, merged, matchedEq, linkedInv, needsLateInvoice, hasPendingLinkedInv, crossedThreshold, requiresApproval } = ctx;

    setEquipmentMaintenance(prev => {
      const updated = prev.map(m => m.id === id ? { ...m, ...sanitizedUpdates } : m);
      localStorage.setItem('ssc_fallback_equipment_maintenance', JSON.stringify(updated));
      return updated;
    });
    if (typeof setApprovalRequests === 'function' && (sanitizedUpdates.gross_total != null || sanitizedUpdates.cost != null || sanitizedUpdates.net_amount != null || sanitizedUpdates.vat_amount != null)) {
      const newAmount = Number(sanitizedUpdates.gross_total ?? sanitizedUpdates.cost ?? updates.gross_total ?? updates.cost);
      if (Number.isFinite(newAmount)) {
        setApprovalRequests(prev => {
          const updated = prev.map(req => {
            if (req.status === 'PENDING' && req.category === 'EQUIPMENT_MAINTENANCE' && req.entity_id === id) {
              return {
                ...req,
                amount: newAmount,
                diff_payload: {
                  ...(req.diff_payload || {}),
                  cost: newAmount,
                  gross_total: newAmount,
                  ...(sanitizedUpdates.net_amount != null ? { net_amount: sanitizedUpdates.net_amount } : {}),
                  ...(sanitizedUpdates.vat_amount != null ? { vat_amount: sanitizedUpdates.vat_amount } : {}),
                  amount: newAmount
                }
              };
            }
            return req;
          });
          localStorage.setItem('ssc_fallback_approval_requests', JSON.stringify(updated));
          return updated;
        });
      }
    }

    if (needsLateInvoice || hasPendingLinkedInv) {
      const eqTag = merged.equipment_tag || matchedEq?.tag || matchedEq?.asset_id || matchedEq?.name || `EQ-${merged.equipment_id}`;
      const enriched = {
        ...merged,
        id,
        equipment_tag: eqTag,
        service_provider: merged.dealer_name || merged.service_provider || merged.tech_name || 'Workshop / Tech Service',
        maintenance_type: merged.maintenance_type || merged.service_type || 'General Maintenance',
        scheduled_date: merged.scheduled_date || merged.date
      };
      const syncRes = needsLateInvoice
        ? await syncLinkedMaintenanceInvoice(enriched, matchedEq, requiresApproval, { isOffline: !dbConnected })
        : await syncPendingMaintenanceInvoice(linkedInv, enriched, matchedEq, requiresApproval);
      if (requiresApproval && (needsLateInvoice || crossedThreshold)) {
        const aprRes = await submitApprovalRequest(buildMaintApprovalPayload(enriched));
        if (aprRes && aprRes.success === false) {
          return {
            success: true,
            data: enriched,
            financialSyncFailed: true,
            financialSyncError: `Approval request failed: ${aprRes.error || 'Unknown error'}`
          };
        }
      }
      if (syncRes.financialSyncFailed) {
        return { success: true, data: enriched, financialSyncFailed: true, financialSyncError: syncRes.financialSyncError };
      }
      return { success: true, data: enriched };
    }

    return { success: true, data: merged };
  };

  const deleteEquipmentMaintenance = async (id) => {
    let dbConfirmed = true;
    let dbError = null;
    if (dbConnected) {
      try {
        const { error } = await supabase.from('ssc_equipment_maintenance').delete().eq('id', id);
        if (error) {
          console.warn('Maintenance delete error:', error.message);
          dbConfirmed = false;
          dbError = error.message;
        }
      } catch (e) {
        console.warn('Maintenance delete exception:', e);
        dbConfirmed = false;
        dbError = e?.message || 'Network error';
      }
    }
    if (!dbConfirmed) return { success: false, error: dbError };
    setEquipmentMaintenance(prev => {
      const updated = prev.filter(m => m.id !== id);
      localStorage.setItem('ssc_fallback_equipment_maintenance', JSON.stringify(updated));
      return updated;
    });
    if (typeof setApprovalRequests === 'function') {
      setApprovalRequests(prev => {
        const updated = prev.map(req => {
          if (req.status === 'PENDING' && req.category === 'EQUIPMENT_MAINTENANCE' && req.entity_id === id) {
            return { ...req, status: 'REJECTED', review_notes: 'Source record deleted', reviewed_at: new Date().toISOString() };
          }
          return req;
        });
        localStorage.setItem('ssc_fallback_approval_requests', JSON.stringify(updated));
        return updated;
      });
    }
    return { success: true };
  };

  // ── Fuel Logs CRUD ─────────────────────────────────────────────────────────
  const createEquipmentFuel = async (fuelData) => {
    const newFuel = { ...fuelData, id: fuelData.id || generateEntityId('fuel') };
    const fuelEq = (equipment || []).find(e => e.id === newFuel.equipment_id);
    const fuelProjectId = newFuel.project_id || fuelEq?.current_project_id || null;
    let fuelWriteError = null;
    if (dbConnected) {
      try {
        const { data, error } = await supabase.from('ssc_equipment_fuel').insert([newFuel]).select();
        if (error) {
          console.warn('Fuel insert error:', error.message);
          fuelWriteError = error.message;
        } else if (data?.[0]) {
          setEquipmentFuel(prev => [data[0], ...prev]);

          // Automatically create financial records on success
          let fuelFinancialSyncFailed = false;
          let fuelFinancialSyncError = null;

          if (newFuel.cost && Number(newFuel.cost) > 0) {
            const timeStr = String(newFuel.time || '');
            const fuelDate = timeStr ? (timeStr.includes('T') ? timeStr.split('T')[0] : timeStr.split(' ')[0]) : new Date().toISOString().split('T')[0];
            const fuelIdStr = String(newFuel.id || 'fuel-temp');
            const invoiceRef = formatEquipmentLogRef('FUEL', fuelIdStr);
            const invoiceExists = invoices.some(inv => matchesEquipmentInvoiceRef(inv.ref, 'FUEL', fuelIdStr));
            if (!invoiceExists) {
              const fuelCostVal = Number(newFuel.cost || 0);
              const netFuel = roundHalalas(fuelCostVal / 1.15);
              const vatFuel = roundHalalas(fuelCostVal - netFuel);
              const invRes = await createInvoice({
                ref: invoiceRef,
                client_supplier: `${newFuel.equipment_name || 'Equipment'} Fuel`,
                type: 'PAYABLE',
                category: 'EQUIPMENT_FUEL',
                project_id: fuelProjectId,
                skipApproval: true,
                net_amount: netFuel,
                tax_rate: 15,
                vat_amount: vatFuel,
                gross_total: fuelCostVal,
                amount: fuelCostVal,
                due_date: fuelDate,
                status: 'PAID',
                description: `Fuel refill - ${newFuel.equipment_name || 'Equipment'} (${newFuel.volume || 0}L)`,
                items: [
                  {
                    id: 'fuel-item-1',
                    name: `Fuel Refill (${newFuel.volume || 0}L)`,
                    description: `Refill for ${newFuel.equipment_name || 'Equipment'} at ${newFuel.location || 'Site'}`,
                    quantity: 1,
                    qty: 1,
                    unit: 'Liters',
                    unit_price: netFuel,
                    unitPrice: netFuel,
                    net_amount: netFuel,
                    tax_rate: 15,
                    vat_amount: vatFuel,
                    gross_total: fuelCostVal,
                    amount: netFuel,
                    total: fuelCostVal
                  }
                ]
              });

              if (!invRes?.success) {
                fuelFinancialSyncFailed = true;
                fuelFinancialSyncError = `Invoice create failed for ${invoiceRef}: ${invRes?.error || invRes?.message || 'unknown error'}`;
                console.error('[EquipmentContext] Fuel invoice creation failed:', { fuelId: newFuel.id, invoiceRef, error: invRes?.error || invRes?.message });
              } else {
                // No separate JV-FUEL entry: the invoice's own accrual (and payment, when paid) is the
                // ledger posting. Posting both doubled the expense and left a phantom Accounts Payable.
              }

              if (fuelFinancialSyncFailed) {
                supabase.from('ssc_equipment_fuel')
                  .update({ financial_sync_status: 'FAILED' })
                  .eq('id', newFuel.id)
                  .then(({ error }) => {
                    if (error) console.warn('[EquipmentContext] Could not set fuel financial_sync_status FAILED:', error.message);
                  });
              }
            }
          }

          if (fuelFinancialSyncFailed) {
            return { success: true, financialSyncFailed: true, financialSyncError: fuelFinancialSyncError };
          }
          return { success: true };
        } else {
          fuelWriteError = 'The fuel log was not saved (no row returned).';
        }
      } catch (e) {
        console.warn('Fuel insert exception:', e);
        fuelWriteError = e?.message || 'Network error.';
      }
    }

    // Do not fall through to local invoice creation when the DB fuel insert failed.
    if (fuelWriteError) {
      return { success: false, error: fuelWriteError, message: `Fuel log not saved: ${fuelWriteError}` };
    }

    // Offline mode / Fallback
    setEquipmentFuel(prev => [newFuel, ...prev]);
    let offlineFuelSyncFailed = false;
    let offlineFuelSyncError = null;

    if (newFuel.cost && Number(newFuel.cost) > 0) {
      const timeStr = String(newFuel.time || '');
      const fuelDate = timeStr ? (timeStr.includes('T') ? timeStr.split('T')[0] : timeStr.split(' ')[0]) : new Date().toISOString().split('T')[0];
      const fuelIdStr = String(newFuel.id || 'fuel-temp');
      const invoiceRef = formatEquipmentLogRef('FUEL', fuelIdStr);
      const invoiceExists = invoices.some(inv => matchesEquipmentInvoiceRef(inv.ref, 'FUEL', fuelIdStr));
      if (!invoiceExists) {
        const fuelCostVal = Number(newFuel.cost || 0);
        const netFuel = roundHalalas(fuelCostVal / 1.15);
        const vatFuel = roundHalalas(fuelCostVal - netFuel);
        const invRes = await createInvoice({
          ref: invoiceRef,
          client_supplier: `${newFuel.equipment_name || 'Equipment'} Fuel`,
          type: 'PAYABLE',
          category: 'EQUIPMENT_FUEL',
          project_id: fuelProjectId,
          skipApproval: true,
          net_amount: netFuel,
          tax_rate: 15,
          vat_amount: vatFuel,
          gross_total: fuelCostVal,
          amount: fuelCostVal,
          due_date: fuelDate,
          status: 'PAID',
          description: `Fuel refill - ${newFuel.equipment_name || 'Equipment'} (${newFuel.volume || 0}L)`,
          items: [
            {
              id: 'fuel-item-1',
              name: `Fuel Refill (${newFuel.volume || 0}L)`,
              description: `Refill for ${newFuel.equipment_name || 'Equipment'} at ${newFuel.location || 'Site'}`,
              quantity: 1,
              qty: 1,
              unit: 'Liters',
              unit_price: netFuel,
              unitPrice: netFuel,
              net_amount: netFuel,
              tax_rate: 15,
              vat_amount: vatFuel,
              gross_total: fuelCostVal,
              amount: netFuel,
              total: fuelCostVal
            }
          ]
        });

        if (!invRes?.success) {
          offlineFuelSyncFailed = true;
          offlineFuelSyncError = `Invoice create failed for ${invoiceRef}: ${invRes?.error || invRes?.message || 'unknown error'}`;
          console.error('[EquipmentContext] Offline fuel invoice creation failed:', { fuelId: newFuel.id, invoiceRef, error: invRes?.error || invRes?.message });
        } else {
          // No separate JV-FUEL entry: the invoice's own accrual (and payment, when paid) is the
          // ledger posting. Posting both doubled the expense and left a phantom Accounts Payable.
        }
      }
    }

    if (offlineFuelSyncFailed) {
      return { success: true, financialSyncFailed: true, financialSyncError: offlineFuelSyncError };
    }
    return { success: true };
  };


  const updateEquipmentFuel = async (id, updates) => {
    let dbConfirmed = true;
    let dbError = null;
    if (dbConnected) {
      try {
        const { error } = await supabase.from('ssc_equipment_fuel').update(updates).eq('id', id);
        if (error) {
          console.warn('Fuel update error:', error.message);
          dbConfirmed = false;
          dbError = error.message;
        }
      } catch (e) {
        console.warn('Fuel update exception:', e);
        dbConfirmed = false;
        dbError = e?.message || 'Network error';
      }
    }
    if (!dbConfirmed) return { success: false, error: dbError };
    setEquipmentFuel(prev => prev.map(f => f.id === id ? { ...f, ...updates } : f));
    return { success: true };
  };

  const deleteEquipmentFuel = async (id) => {
    let dbConfirmed = true;
    let dbError = null;
    if (dbConnected) {
      try {
        const { error } = await supabase.from('ssc_equipment_fuel').delete().eq('id', id);
        if (error) {
          console.warn('Fuel delete error:', error.message);
          dbConfirmed = false;
          dbError = error.message;
        }
      } catch (e) {
        console.warn('Fuel delete exception:', e);
        dbConfirmed = false;
        dbError = e?.message || 'Network error';
      }
    }
    if (!dbConfirmed) return { success: false, error: dbError };
    setEquipmentFuel(prev => prev.filter(f => f.id !== id));
    return { success: true };
  };

  // ── Equipment Movement & Transfers CRUD ─────────────────────────────────────
  const createEquipmentTransfer = async (transferData) => {
    const transferId = transferData.id || `tr-${Date.now()}`;
    const dateStr = new Date().toISOString().split('T')[0].replace(/-/g, '');
    const randSuffix = Math.floor(1000 + Math.random() * 9000);
    const gatePassRef = transferData.gate_pass_ref || `GP-${dateStr}-${randSuffix}`;

    // destination_type is an internal routing hint for the status flip below, not a real
    // ssc_equipment_transfers column — same class of bug as skipApproval on ssc_invoices, so
    // strip it before building the row that actually gets inserted.
    const { destination_type: _destinationType, ...transferDataForDb } = transferData;

    const newTransfer = {
      ...transferDataForDb,
      id: transferId,
      gate_pass_ref: gatePassRef,
      timestamp: transferData.timestamp || new Date().toISOString(),
      created_at: new Date().toISOString()
    };

    // 1. Instant Optimistic UI Update
    setEquipmentTransfers(prev => {
      const updated = [newTransfer, ...prev];
      localStorage.setItem('ssc_fallback_equipment_transfers', JSON.stringify(updated));
      return updated;
    });

    // 2. Also update target equipment location — awaited with awaitConfirmation so we get the
    // real DB outcome instead of firing-and-forgetting it. This used to be an un-awaited-result
    // background call: if the write failed (e.g. a column the payload references doesn't exist
    // on ssc_equipment), updateEquipment's own rollback silently reverted the equipment record
    // — location AND status — back to its pre-transfer values a moment later, while this
    // function still reported the transfer as a full success. That's exactly the "gate pass
    // printed, then the asset instantly showed IDLE again" bug: the audit-log transfer row
    // really was saved, but the equipment's live location/status never actually moved.
    let locationUpdateFailed = false;
    let locationUpdateError = null;
    if (transferData.equipment_id && transferData.to_location) {
      // destination_type ('PROJECT' | 'WAREHOUSE'), set by the caller (it's the one that knows
      // the site taxonomy), also flips operational status: deployed-to-a-project reads as
      // in-use, back-at-a-warehouse reads as idle. Omit it to leave status untouched.
      // Exception: a unit already flagged MAINTENANCE stays MAINTENANCE through a transfer —
      // moving location doesn't mean the repair finished, so we don't clobber that state.
      const currentEq = (equipment || []).find(e => e.id === transferData.equipment_id);
      const statusUpdate = currentEq?.status === 'MAINTENANCE'
        ? {}
        : transferData.destination_type === 'PROJECT'
          ? { status: 'ACTIVE' }
          : transferData.destination_type === 'WAREHOUSE'
            ? { status: 'IDLE' }
            : {};

      // current_project_id mirrors the transfer's destination the same way `location` already
      // does — cleared on a move back to a warehouse (destination_type 'WAREHOUSE'), set on a
      // move to a project. Left untouched (undefined key, no-op on updateEquipment) when
      // destination_type is neither, matching how statusUpdate above already treats that case.
      const projectIdUpdate = transferData.destination_type === 'PROJECT'
        ? { current_project_id: transferData.project_id || null }
        : transferData.destination_type === 'WAREHOUSE'
          ? { current_project_id: null }
          : {};

      const locRes = await updateEquipment(transferData.equipment_id, {
        location: transferData.to_location,
        last_transferred_at: new Date().toISOString(),
        ...statusUpdate,
        ...projectIdUpdate
      }, { awaitConfirmation: true });
      if (!locRes?.success) {
        locationUpdateFailed = true;
        locationUpdateError = locRes?.error || 'Equipment location update failed';
        console.error('[EquipmentContext] Transfer logged but equipment location update failed — asset will show its previous location/status:', { equipmentId: transferData.equipment_id, error: locationUpdateError });
      }
    }

    // 3. DB Sync — actually awaited so callers get the real outcome
    if (dbConnected) {
      try {
        const { error, status } = await supabase.from('ssc_equipment_transfers').insert([newTransfer]);
        if (error) {
          if (enqueueOfflineMutation({ table: 'ssc_equipment_transfers', action: 'INSERT', payload: newTransfer }, { error, status })) {
            return { success: true, queued: true, data: newTransfer, ...(locationUpdateFailed ? { locationUpdateFailed: true, locationUpdateError } : {}) };
          }
          console.warn('Equipment transfer insert failed, rolling back:', error.message);
          setEquipmentTransfers(prev => {
            const rolledBack = prev.filter(t => t.id !== newTransfer.id);
            localStorage.setItem('ssc_fallback_equipment_transfers', JSON.stringify(rolledBack));
            return rolledBack;
          });
          return { success: false, error: error.message };
        }
      } catch (err) {
        console.warn('Network error inserting equipment transfer:', err);
        setEquipmentTransfers(prev => {
          const rolledBack = prev.filter(t => t.id !== newTransfer.id);
          localStorage.setItem('ssc_fallback_equipment_transfers', JSON.stringify(rolledBack));
          return rolledBack;
        });
        return { success: false, error: err?.message || 'Network error — change not saved.' };
      }
    } else if (!enqueueOfflineMutation({ table: 'ssc_equipment_transfers', action: 'INSERT', payload: newTransfer }, OFFLINE)) {
      setEquipmentTransfers(prev => {
        const rolledBack = prev.filter(t => t.id !== newTransfer.id);
        localStorage.setItem('ssc_fallback_equipment_transfers', JSON.stringify(rolledBack));
        return rolledBack;
      });
      return { success: false, error: OFFLINE_NOT_SAVED };
    }

    if (locationUpdateFailed) {
      return { success: true, data: newTransfer, locationUpdateFailed: true, locationUpdateError };
    }
    return { success: true, data: newTransfer };
  };

  const updateEquipmentTransfer = async (id, updates) => {
    let previousTransfer;

    setEquipmentTransfers(prev => {
      previousTransfer = prev.find(t => t.id === id);
      const updated = prev.map(t => t.id === id ? { ...t, ...updates } : t);
      localStorage.setItem('ssc_fallback_equipment_transfers', JSON.stringify(updated));
      return updated;
    });

    if (dbConnected) {
      try {
        const { error } = await supabase.from('ssc_equipment_transfers').update(updates).eq('id', id);
        if (error) {
          console.warn('Equipment transfer update failed, rolling back:', error.message);
          setEquipmentTransfers(prev => {
            const reverted = previousTransfer ? prev.map(t => t.id === id ? previousTransfer : t) : prev;
            localStorage.setItem('ssc_fallback_equipment_transfers', JSON.stringify(reverted));
            return reverted;
          });
          return { success: false, error: error.message };
        }
      } catch (err) {
        console.warn('Network error updating equipment transfer, rolling back:', err);
        setEquipmentTransfers(prev => {
          const reverted = previousTransfer ? prev.map(t => t.id === id ? previousTransfer : t) : prev;
          localStorage.setItem('ssc_fallback_equipment_transfers', JSON.stringify(reverted));
          return reverted;
        });
        return { success: false, error: err?.message || 'Network error' };
      }
    } else {
      // Offline edits are not queued (S5-D3): undo the optimistic change and report it.
      setEquipmentTransfers(prev => {
        const reverted = previousTransfer ? prev.map(t => t.id === id ? previousTransfer : t) : prev;
        localStorage.setItem('ssc_fallback_equipment_transfers', JSON.stringify(reverted));
        return reverted;
      });
      return { success: false, error: OFFLINE_NOT_SAVED };
    }
    return { success: true };
  };

  const deleteEquipmentTransfer = async (id) => {
    let previousTransfer;
    let previousIndex = -1;

    setEquipmentTransfers(prev => {
      previousIndex = prev.findIndex(t => t.id === id);
      previousTransfer = previousIndex >= 0 ? prev[previousIndex] : undefined;
      const filtered = prev.filter(t => t.id !== id);
      localStorage.setItem('ssc_fallback_equipment_transfers', JSON.stringify(filtered));
      return filtered;
    });
    if (dbConnected) {
      try {
        const { error } = await supabase.from('ssc_equipment_transfers').delete().eq('id', id);
        if (error) {
          console.warn('Equipment transfer delete failed, restoring:', error.message);
          if (previousTransfer) {
            setEquipmentTransfers(prev => {
              const restored = [...prev];
              restored.splice(Math.min(previousIndex, restored.length), 0, previousTransfer);
              localStorage.setItem('ssc_fallback_equipment_transfers', JSON.stringify(restored));
              return restored;
            });
          }
          return { success: false, error: error.message };
        }
      } catch (err) {
        console.warn('Network error deleting equipment transfer:', err);
        return { success: false, error: err?.message || 'Network error' };
      }
    }
    return { success: true };
  };

  // ── Equipment ↔ Person Assignment ───────────────────────────────────────────
  // Separate concept from location/project transfers above: this tracks *who* currently
  // has custody of an asset (driver/operator), independent of which project/warehouse it's
  // physically at. Mirrors the transfer pattern — a "current" pointer on ssc_equipment
  // (assigned_to_user_email/assigned_to_user_at) plus a history log
  // (ssc_equipment_person_assignments), with only one active (unassigned_at IS NULL) row
  // per asset enforced by a DB partial unique index.
  //
  // Keyed by email, not a user id: get_users_safe() (the only way the frontend reads
  // ssc_users) never exposes the uuid `id` column — the whole app identifies users by email
  // (see updateUser(editingEmployee.email, ...) in App.jsx) — so email is what's actually
  // available client-side, and it's UNIQUE on ssc_users.
  const assignEquipmentToPerson = async (equipmentId, userEmail, options = {}) => {
    const { userName, notes, assignedByName, assignedByEmail, driverIqamaNationalId, tammAuthorizationRef, tammAuthorizationExpiry } = options;
    const nowIso = new Date().toISOString();
    const eq = (equipment || []).find(e => e.id === equipmentId);
    const activeAssignment = (equipmentPersonAssignments || []).find(
      a => a.equipment_id === equipmentId && !a.unassigned_at
    );

    // 1. Close any existing active assignment for this asset (DB partial unique index only
    // allows one row with unassigned_at IS NULL per equipment_id, so this must land first).
    if (activeAssignment) {
      let previousAssignment;
      setEquipmentPersonAssignments(prev => {
        previousAssignment = prev.find(a => a.id === activeAssignment.id);
        const updated = prev.map(a => a.id === activeAssignment.id ? { ...a, unassigned_at: nowIso } : a);
        localStorage.setItem('ssc_fallback_equipment_person_assignments', JSON.stringify(updated));
        return updated;
      });
      if (dbConnected) {
        try {
          const { error } = await supabase
            .from('ssc_equipment_person_assignments')
            .update({ unassigned_at: nowIso })
            .eq('id', activeAssignment.id);
          if (error) {
            console.warn('Closing previous equipment person assignment failed:', error.message);
            setEquipmentPersonAssignments(prev => {
              const reverted = previousAssignment ? prev.map(a => a.id === activeAssignment.id ? previousAssignment : a) : prev;
              localStorage.setItem('ssc_fallback_equipment_person_assignments', JSON.stringify(reverted));
              return reverted;
            });
            return { success: false, error: error.message };
          }
        } catch (err) {
          console.warn('Network error closing previous equipment person assignment:', err);
          return { success: false, error: err?.message || 'Network error' };
        }
      }
    }

    // 2. Insert the new active assignment
    const newAssignment = {
      id: `epa-${Date.now()}`,
      equipment_id: equipmentId,
      equipment_name: eq?.name || null,
      asset_id: eq?.asset_id || null,
      user_name: userName || null,
      user_email: userEmail,
      driver_iqama_national_id: driverIqamaNationalId || null,
      tamm_authorization_ref: tammAuthorizationRef || null,
      tamm_authorization_expiry: tammAuthorizationExpiry || null,
      notes: notes || null,
      assigned_by_name: assignedByName || null,
      assigned_by_email: assignedByEmail || null,
      assigned_at: nowIso,
      unassigned_at: null,
      created_at: nowIso
    };

    setEquipmentPersonAssignments(prev => {
      const updated = [newAssignment, ...prev];
      localStorage.setItem('ssc_fallback_equipment_person_assignments', JSON.stringify(updated));
      return updated;
    });

    if (dbConnected) {
      try {
        const { error } = await supabase.from('ssc_equipment_person_assignments').insert([newAssignment]);
        if (error) {
          console.warn('Equipment person assignment insert failed, rolling back:', error.message);
          setEquipmentPersonAssignments(prev => {
            const rolledBack = prev.filter(a => a.id !== newAssignment.id);
            localStorage.setItem('ssc_fallback_equipment_person_assignments', JSON.stringify(rolledBack));
            return rolledBack;
          });
          return { success: false, error: error.message };
        }
      } catch (err) {
        console.warn('Network error inserting equipment person assignment:', err);
        setEquipmentPersonAssignments(prev => {
          const rolledBack = prev.filter(a => a.id !== newAssignment.id);
          localStorage.setItem('ssc_fallback_equipment_person_assignments', JSON.stringify(rolledBack));
          return rolledBack;
        });
        return { success: false, error: err?.message || 'Network error' };
      }
    }

    // 3. Point the equipment record at its new assignee
    const eqUpdateRes = await updateEquipment(equipmentId, {
      assigned_to_user_email: userEmail,
      assigned_to_user_at: nowIso
    }, { awaitConfirmation: true });
    if (!eqUpdateRes?.success) {
      return { success: false, error: eqUpdateRes?.error || 'Equipment assignment pointer update failed', data: newAssignment };
    }

    return { success: true, data: newAssignment };
  };

  const unassignEquipmentFromPerson = async (equipmentId, options = {}) => {
    const { unassignedByName, unassignedByEmail } = options;
    const nowIso = new Date().toISOString();
    const activeAssignment = (equipmentPersonAssignments || []).find(
      a => a.equipment_id === equipmentId && !a.unassigned_at
    );

    if (activeAssignment) {
      let previousAssignment;
      setEquipmentPersonAssignments(prev => {
        previousAssignment = prev.find(a => a.id === activeAssignment.id);
        const updated = prev.map(a => a.id === activeAssignment.id
          ? { ...a, unassigned_at: nowIso, unassigned_by_name: unassignedByName || null, unassigned_by_email: unassignedByEmail || null }
          : a);
        localStorage.setItem('ssc_fallback_equipment_person_assignments', JSON.stringify(updated));
        return updated;
      });
      if (dbConnected) {
        try {
          const { error } = await supabase
            .from('ssc_equipment_person_assignments')
            .update({ unassigned_at: nowIso, unassigned_by_name: unassignedByName || null, unassigned_by_email: unassignedByEmail || null })
            .eq('id', activeAssignment.id);
          if (error) {
            console.warn('Equipment person unassignment failed, rolling back:', error.message);
            setEquipmentPersonAssignments(prev => {
              const reverted = previousAssignment ? prev.map(a => a.id === activeAssignment.id ? previousAssignment : a) : prev;
              localStorage.setItem('ssc_fallback_equipment_person_assignments', JSON.stringify(reverted));
              return reverted;
            });
            return { success: false, error: error.message };
          }
        } catch (err) {
          console.warn('Network error unassigning equipment person:', err);
          return { success: false, error: err?.message || 'Network error' };
        }
      }
    }

    const eqUpdateRes = await updateEquipment(equipmentId, {
      assigned_to_user_email: null,
      assigned_to_user_at: null
    }, { awaitConfirmation: true });
    if (!eqUpdateRes?.success) {
      return { success: false, error: eqUpdateRes?.error || 'Equipment assignment pointer update failed' };
    }

    return { success: true };
  };

  // ── Traffic Violations ───────────────────────────────────────────────────
  const createTrafficViolation = async (violationData) => {
    const newViolation = {
      id: violationData.id || `viol-${Date.now()}`,
      ...(violationData.organization_id ? { organization_id: violationData.organization_id } : {}),
      equipment_id: violationData.equipment_id,
      equipment_name: violationData.equipment_name || null,
      asset_id: violationData.asset_id || null,
      plate_number: violationData.plate_number || null,
      violation_number: String(violationData.violation_number).trim(),
      violation_date: violationData.violation_date || new Date().toISOString(),
      violation_type: violationData.violation_type || 'Speeding',
      location: violationData.location || null,
      fine_amount: Number(violationData.fine_amount) || 0,
      violator_name: violationData.violator_name || null,
      violator_iqama: violationData.violator_iqama || null,
      payment_status: violationData.payment_status || 'UNPAID',
      paid_at: violationData.paid_at || null,
      payment_reference: violationData.payment_reference || null,
      payroll_deduction_month: violationData.payroll_deduction_month || null,
      notes: violationData.notes || null,
      logged_by_name: user?.name || user?.email || 'Fleet Officer',
      logged_by_email: user?.email || null,
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString()
    };

    setEquipmentTrafficViolations(prev => {
      const updated = [newViolation, ...prev];
      localStorage.setItem('ssc_fallback_equipment_traffic_violations', JSON.stringify(updated));
      return updated;
    });

    const rollbackViolationInsert = () => {
      setEquipmentTrafficViolations(prev => {
        const rolledBack = prev.filter(v => v.id !== newViolation.id);
        localStorage.setItem('ssc_fallback_equipment_traffic_violations', JSON.stringify(rolledBack));
        return rolledBack;
      });
    };

    if (dbConnected) {
      try {
        const { error } = await supabase.from('ssc_equipment_traffic_violations').insert([newViolation]);
        if (error) {
          console.warn('Traffic violation DB insert failed, rolling back:', error.message);
          rollbackViolationInsert();
          return { success: false, error: error.message };
        }
      } catch (err) {
        console.warn('Traffic violation network error, rolling back:', err);
        rollbackViolationInsert();
        return { success: false, error: err?.message || 'Network error — violation not saved.' };
      }
    } else {
      rollbackViolationInsert();
      return { success: false, error: OFFLINE_NOT_SAVED };
    }
    return { success: true, violation: newViolation };
  };

  const updateTrafficViolation = async (id, updates) => {
    const nowIso = new Date().toISOString();
    let previousViolation;
    setEquipmentTrafficViolations(prev => {
      previousViolation = prev.find(v => v.id === id);
      const updated = prev.map(v => v.id === id ? { ...v, ...updates, updated_at: nowIso } : v);
      localStorage.setItem('ssc_fallback_equipment_traffic_violations', JSON.stringify(updated));
      return updated;
    });

    const rollbackViolationUpdate = () => {
      setEquipmentTrafficViolations(prev => {
        const reverted = previousViolation ? prev.map(v => v.id === id ? previousViolation : v) : prev;
        localStorage.setItem('ssc_fallback_equipment_traffic_violations', JSON.stringify(reverted));
        return reverted;
      });
    };

    if (dbConnected) {
      try {
        const { error } = await supabase.from('ssc_equipment_traffic_violations').update({ ...updates, updated_at: nowIso }).eq('id', id);
        if (error) {
          console.warn('Traffic violation DB update failed, rolling back:', error.message);
          rollbackViolationUpdate();
          return { success: false, error: error.message };
        }
      } catch (err) {
        console.warn('Traffic violation network error on update, rolling back:', err);
        rollbackViolationUpdate();
        return { success: false, error: err?.message || 'Network error — update not saved.' };
      }
    } else {
      rollbackViolationUpdate();
      return { success: false, error: OFFLINE_NOT_SAVED };
    }
    return { success: true };
  };

  const settleTrafficViolation = async (id, settlementData = {}) => {
    const { payment_status, payment_reference, payroll_deduction_month } = settlementData;
    const nowIso = new Date().toISOString();
    return updateTrafficViolation(id, {
      payment_status: payment_status || 'PAID_BY_COMPANY',
      payment_reference: payment_reference || null,
      payroll_deduction_month: payroll_deduction_month || null,
      paid_at: nowIso
    });
  };

  const deleteTrafficViolation = async (id) => {
    let previousViolation;
    let previousIndex = -1;
    setEquipmentTrafficViolations(prev => {
      previousIndex = prev.findIndex(v => v.id === id);
      previousViolation = previousIndex >= 0 ? prev[previousIndex] : undefined;
      const updated = prev.filter(v => v.id !== id);
      localStorage.setItem('ssc_fallback_equipment_traffic_violations', JSON.stringify(updated));
      return updated;
    });

    const rollbackViolationDelete = () => {
      if (!previousViolation) return;
      setEquipmentTrafficViolations(prev => {
        const restored = [...prev];
        restored.splice(Math.min(previousIndex, restored.length), 0, previousViolation);
        localStorage.setItem('ssc_fallback_equipment_traffic_violations', JSON.stringify(restored));
        return restored;
      });
    };

    if (dbConnected) {
      try {
        const { error } = await supabase.from('ssc_equipment_traffic_violations').delete().eq('id', id);
        if (error) {
          console.warn('Traffic violation DB delete failed, restoring:', error.message);
          rollbackViolationDelete();
          return { success: false, error: error.message };
        }
      } catch (err) {
        console.warn('Traffic violation DB delete network error, restoring:', err);
        rollbackViolationDelete();
        return { success: false, error: err?.message || 'Network error — delete failed.' };
      }
    } else {
      rollbackViolationDelete();
      return { success: false, error: OFFLINE_NOT_SAVED };
    }
    return { success: true };
  };

  // ── Vehicle Custody Handovers ────────────────────────────────────────────
  const createCustodyHandover = async (handoverData) => {
    const newHandover = {
      id: handoverData.id || `cust-${Date.now()}`,
      ...(handoverData.organization_id ? { organization_id: handoverData.organization_id } : {}),
      equipment_id: handoverData.equipment_id,
      equipment_name: handoverData.equipment_name || null,
      asset_id: handoverData.asset_id || null,
      plate_number: handoverData.plate_number || null,
      handover_type: handoverData.handover_type || 'HANDOVER',
      handover_date: handoverData.handover_date || new Date().toISOString(),
      dispatcher_name: handoverData.dispatcher_name || user?.name || 'Fleet Dispatcher',
      dispatcher_email: handoverData.dispatcher_email || user?.email || null,
      recipient_name: handoverData.recipient_name,
      recipient_iqama: handoverData.recipient_iqama,
      recipient_role: handoverData.recipient_role || 'Driver',
      project_id: handoverData.project_id || null,
      project_name: handoverData.project_name || null,
      odometer_km: Number(handoverData.odometer_km) || 0,
      fuel_level: handoverData.fuel_level || 'FULL',
      spare_tire: handoverData.spare_tire !== false,
      tools_and_jack: handoverData.tools_and_jack !== false,
      fire_extinguisher: handoverData.fire_extinguisher !== false,
      first_aid_kit: handoverData.first_aid_kit !== false,
      cleanliness_status: handoverData.cleanliness_status || 'Clean',
      body_condition_notes: handoverData.body_condition_notes || null,
      recipient_signature_ack: handoverData.recipient_signature_ack !== false,
      notes: handoverData.notes || null,
      created_at: new Date().toISOString()
    };

    setEquipmentCustodyHandovers(prev => {
      const updated = [newHandover, ...prev];
      localStorage.setItem('ssc_fallback_equipment_custody_handovers', JSON.stringify(updated));
      return updated;
    });

    const rollbackCustodyInsert = () => {
      setEquipmentCustodyHandovers(prev => {
        const rolledBack = prev.filter(h => h.id !== newHandover.id);
        localStorage.setItem('ssc_fallback_equipment_custody_handovers', JSON.stringify(rolledBack));
        return rolledBack;
      });
    };

    if (dbConnected) {
      try {
        const { error } = await supabase.from('ssc_equipment_custody_handovers').insert([newHandover]);
        if (error) {
          console.warn('Custody handover DB insert failed, rolling back:', error.message);
          rollbackCustodyInsert();
          return { success: false, error: error.message };
        }
      } catch (err) {
        console.warn('Custody handover network error, rolling back:', err);
        rollbackCustodyInsert();
        return { success: false, error: err?.message || 'Network error — custody handover not saved.' };
      }
    } else {
      rollbackCustodyInsert();
      return { success: false, error: OFFLINE_NOT_SAVED };
    }

    if (newHandover.odometer_km > 0 && newHandover.equipment_id) {
      const matchedEq = (equipment || []).find(e => e.id === newHandover.equipment_id);
      const isKmTracked = !matchedEq?.tracking_type || matchedEq.tracking_type === 'KM';
      const currentReading = Number(matchedEq?.current_hours) || 0;
      if (isKmTracked && newHandover.odometer_km > currentReading) {
        await updateEquipment(newHandover.equipment_id, {
          current_hours: newHandover.odometer_km
        });
      }
    }
    return { success: true, handover: newHandover };
  };

  const deleteCustodyHandover = async (id) => {
    let previousHandover;
    let previousIndex = -1;
    setEquipmentCustodyHandovers(prev => {
      previousIndex = prev.findIndex(h => h.id === id);
      previousHandover = previousIndex >= 0 ? prev[previousIndex] : undefined;
      const updated = prev.filter(h => h.id !== id);
      localStorage.setItem('ssc_fallback_equipment_custody_handovers', JSON.stringify(updated));
      return updated;
    });

    const rollbackCustodyDelete = () => {
      if (!previousHandover) return;
      setEquipmentCustodyHandovers(prev => {
        const restored = [...prev];
        restored.splice(Math.min(previousIndex, restored.length), 0, previousHandover);
        localStorage.setItem('ssc_fallback_equipment_custody_handovers', JSON.stringify(restored));
        return restored;
      });
    };

    if (dbConnected) {
      try {
        const { error } = await supabase.from('ssc_equipment_custody_handovers').delete().eq('id', id);
        if (error) {
          console.warn('Custody handover DB delete failed, restoring:', error.message);
          rollbackCustodyDelete();
          return { success: false, error: error.message };
        }
      } catch (err) {
        console.warn('Custody handover DB delete network error, restoring:', err);
        rollbackCustodyDelete();
        return { success: false, error: err?.message || 'Network error — delete failed.' };
      }
    } else {
      rollbackCustodyDelete();
      return { success: false, error: OFFLINE_NOT_SAVED };
    }
    return { success: true };
  };

  return {
    equipment, setEquipment,
    equipmentMaintenance, setEquipmentMaintenance,
    equipmentFuel, setEquipmentFuel,
    equipmentTransfers, setEquipmentTransfers,
    equipmentPersonAssignments, setEquipmentPersonAssignments,
    depreciationEntries, setDepreciationEntries,
    equipmentCostRecoveryEntries, setEquipmentCostRecoveryEntries,
    equipmentTrafficViolations, setEquipmentTrafficViolations,
    equipmentCustodyHandovers, setEquipmentCustodyHandovers,
    createEquipment, updateEquipment, deleteEquipment,
    runDepreciation, disposeEquipment, runEquipmentCostRecovery,
    createEquipmentMaintenance, requestEquipmentMaintenance, updateEquipmentMaintenance, deleteEquipmentMaintenance,
    createMaintenanceFromDueSignal,
    createEquipmentFuel, updateEquipmentFuel, deleteEquipmentFuel,
    createEquipmentTransfer, updateEquipmentTransfer, deleteEquipmentTransfer,
    assignEquipmentToPerson, unassignEquipmentFromPerson,
    createTrafficViolation, updateTrafficViolation, settleTrafficViolation, deleteTrafficViolation,
    createCustodyHandover, deleteCustodyHandover
  };
};
