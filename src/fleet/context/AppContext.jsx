import React, { createContext, useCallback, useEffect, useMemo, useState } from 'react';
import { useAuth, DEMO_USERS } from '../../context/AuthContext';
import { useAssetHub } from '../../store/assetHubStore';
import { useEquipmentDomain } from './domains/EquipmentContext';
import { supabase, isSupabaseConfigured } from '../supabaseClient';

export const AppContext = createContext(null);

const INVOICES_STORAGE_KEY = 'ruwa_fleet_invoices_v1';
const DB_PREFIX = 'ruwa_fleet_db_';

const mapAuthRoleToErpRole = (role) => {
  switch (role) {
    case 'executive_director':
      return 'Managing Director';
    case 'admin':
      return 'General Manager';
    case 'maintenance_tech':
    case 'warehouse_manager':
      return 'Fleet Manager';
    case 'storekeeper':
      return 'Site Engineer';
    default:
      return 'Viewer';
  }
};

const inferFleetType = (asset) => {
  const desc = `${asset.description || ''} ${asset.model || ''} ${asset.brand || ''}`.toLowerCase();
  if (/bus|coaster|oyster/.test(desc)) return 'Bus';
  if (/pickup|hilux|t60|t70|d-max|ranger|navara/.test(desc)) return 'Pickup';
  if (/van|hiace|urvan/.test(desc)) return 'Van';
  if (/forklift/.test(desc)) return 'Forklift';
  if (/crane/.test(desc)) return 'Crane';
  if (/excavator/.test(desc)) return 'Excavator';
  if (/loader/.test(desc)) return 'Loader';
  if (/bulldozer/.test(desc)) return 'Bulldozer';
  if (/truck|tipper|dump|isuzu|dyna|actros|man\b|volvo/.test(desc)) return 'Truck';
  return 'Car';
};

const mapStatusToErp = (status) => {
  switch (status) {
    case 'UNDER_MAINTENANCE':
      return 'Under Maintenance';
    case 'DISPOSED':
      return 'Disposed';
    case 'IN_TRANSIT':
      return 'In Transit';
    default:
      return 'Active';
  }
};

const mapViolationStatus = (status) => {
  switch (status) {
    case 'paid':
      return 'PAID';
    case 'deducted':
      return 'DEDUCTED_FROM_PAYROLL';
    case 'disputed':
      return 'DISPUTED';
    default:
      return 'UNPAID';
  }
};

const writeLocalDbTable = (table, rows) => {
  try {
    localStorage.setItem(`${DB_PREFIX}${table}`, JSON.stringify(rows));
  } catch {
    // ignore
  }
};

const writeFallbackCache = (key, rows) => {
  try {
    localStorage.setItem(key, JSON.stringify(rows));
  } catch {
    // ignore
  }
};

export function FleetAdapterProvider({ children }) {
  const { currentUser } = useAuth();
  const { data } = useAssetHub();

  const user = useMemo(
    () => ({
      id: currentUser?.id || 'usr-admin',
      name: currentUser?.fullName || 'Administrator',
      email: currentUser?.email || 'admin@ruwa.sa',
      role: mapAuthRoleToErpRole(currentUser?.role),
      secondary_roles: [],
    }),
    [currentUser]
  );

  const projects = useMemo(
    () =>
      (data?.warehouses || [])
        .filter((w) => w.location_type === 'project_site')
        .map((w) => ({
          id: w.id,
          name: w.name,
          code: w.code,
          location: w.city,
          status: w.is_active ? 'Active' : 'Inactive',
        })),
    [data?.warehouses]
  );

  const extraWarehouses = useMemo(
    () =>
      (data?.warehouses || [])
        .filter((w) => w.location_type !== 'project_site')
        .map((w) => w.name),
    [data?.warehouses]
  );

  const allUsers = useMemo(() => {
    const endUsers = (data?.endUsers || []).map((u) => ({
      id: u.id,
      name: u.full_name,
      email: u.email || `${u.employee_no}@ruwa.sa`,
      role: u.role_title || 'Driver / Operator',
      iqama_number: u.employee_no || '',
      phone: u.phone || '',
    }));
    const demoMapped = (DEMO_USERS || []).map((u) => ({
      id: u.id,
      name: u.fullName,
      email: u.email,
      role: mapAuthRoleToErpRole(u.role),
      iqama_number: '',
      phone: '',
    }));
    const seen = new Set();
    return [...demoMapped, ...endUsers].filter((u) => {
      if (seen.has(u.id)) return false;
      seen.add(u.id);
      return true;
    });
  }, [data?.endUsers]);

  const companyProfile = useMemo(
    () => ({
      company_name: 'RUWA Enterprise',
      companyName: 'RUWA Enterprise',
      crNumber: '1010892341',
      vatNumber: '310482910400003',
      national_address: 'Riyadh, Kingdom of Saudi Arabia',
    }),
    []
  );

  const governanceSettings = useMemo(
    () => ({
      enforce_maker_checker: data?.governanceSettings?.enforce_maker_checker ?? true,
      require_transfer_approval: data?.governanceSettings?.require_transfer_approval ?? true,
      maintenance_approval_threshold: data?.governanceSettings?.maintenance_approval_threshold_sar ?? 5000,
      fuel_anomaly_threshold: data?.governanceSettings?.fuel_anomaly_threshold_sar ?? 650,
    }),
    [data?.governanceSettings]
  );

  const [invoices, setInvoices] = useState(() => {
    try {
      const saved = localStorage.getItem(INVOICES_STORAGE_KEY);
      return saved ? JSON.parse(saved) : [];
    } catch {
      return [];
    }
  });

  const persistInvoices = useCallback((updater) => {
    setInvoices((prev) => {
      const next = typeof updater === 'function' ? updater(prev) : updater;
      try {
        localStorage.setItem(INVOICES_STORAGE_KEY, JSON.stringify(next));
      } catch {
        // ignore
      }
      return next;
    });
  }, []);

  const createInvoice = useCallback(
    async (invoiceData) => {
      const created = {
        ...invoiceData,
        id: invoiceData?.id || `inv-${Date.now()}`,
        created_at: invoiceData?.created_at || new Date().toISOString(),
      };
      persistInvoices((prev) => [created, ...prev]);
      return { success: true, data: created, invoice: created };
    },
    [persistInvoices]
  );

  const updatePendingInvoice = useCallback(
    async (id, updates) => {
      persistInvoices((prev) => prev.map((inv) => (inv.id === id ? { ...inv, ...updates } : inv)));
      return { success: true };
    },
    [persistInvoices]
  );

  const updateInvoiceStatus = useCallback(
    async (id, status) => {
      persistInvoices((prev) => prev.map((inv) => (inv.id === id ? { ...inv, status } : inv)));
      return { success: true };
    },
    [persistInvoices]
  );

  const createJournalEntry = useCallback(async () => ({ success: true }), []);
  const submitApprovalRequest = useCallback(async (req) => ({ success: true, request: req }), []);
  const getGovernanceSettings = useCallback(() => governanceSettings, [governanceSettings]);
  const [, setApprovalRequests] = useState([]);

  const equipmentDomain = useEquipmentDomain({
    dbConnected: true,
    invoices,
    user,
    createInvoice,
    updatePendingInvoice,
    updateInvoiceStatus,
    createJournalEntry,
    submitApprovalRequest,
    getGovernanceSettings,
    setApprovalRequests,
  });

  const {
    setEquipment,
    setEquipmentMaintenance,
    setEquipmentFuel,
    setEquipmentTransfers,
    setEquipmentPersonAssignments,
    setDepreciationEntries,
    setEquipmentCostRecoveryEntries,
    setEquipmentTrafficViolations,
    setEquipmentCustodyHandovers,
  } = equipmentDomain;

  useEffect(() => {
    let cancelled = false;

    const hydrateFromSupabase = async () => {
      const tables = [
        ['ssc_equipment', setEquipment, 'ssc_fallback_equipment'],
        ['ssc_equipment_maintenance', setEquipmentMaintenance, 'ssc_fallback_equipment_maintenance'],
        ['ssc_equipment_fuel', setEquipmentFuel, 'ssc_fallback_equipment_fuel'],
        ['ssc_equipment_transfers', setEquipmentTransfers, 'ssc_fallback_equipment_transfers'],
        ['ssc_equipment_person_assignments', setEquipmentPersonAssignments, 'ssc_fallback_equipment_person_assignments'],
        ['ssc_depreciation_entries', setDepreciationEntries, 'ssc_fallback_depreciation_entries'],
        ['ssc_equipment_cost_recovery_entries', setEquipmentCostRecoveryEntries, 'ssc_fallback_equipment_cost_recovery_entries'],
        ['ssc_equipment_traffic_violations', setEquipmentTrafficViolations, 'ssc_fallback_equipment_traffic_violations'],
        ['ssc_equipment_custody_handovers', setEquipmentCustodyHandovers, 'ssc_fallback_equipment_custody_handovers'],
      ];

      await Promise.all(
        tables.map(async ([tableName, setter, fallbackKey]) => {
          const { data: rows, error } = await supabase.from(tableName).select('*');
          if (!cancelled && !error && Array.isArray(rows)) {
            setter(rows);
            writeFallbackCache(fallbackKey, rows);
          }
        })
      );
    };

    const hydrateFromLocalSeed = () => {
      const existingEq = localStorage.getItem('ssc_fallback_equipment');
      if (existingEq) {
        try {
          const parsed = JSON.parse(existingEq);
          if (Array.isArray(parsed) && parsed.length > 0) return;
        } catch {
          // re-seed if corrupted
        }
      }

      const whById = new Map((data?.warehouses || []).map((w) => [w.id, w]));
      const fleetAssets = (data?.assets || []).filter(
        (a) => a.category === 'Vehicles' || (a.plate_no && String(a.plate_no).trim() !== '')
      );
      const fleetAssetIds = new Set(fleetAssets.map((a) => a.id));

      const seededEquipment = fleetAssets.map((a) => {
        const wh = whById.get(a.warehouse_id);
        return {
          id: a.id,
          asset_id: a.asset_code,
          name: a.description,
          type: inferFleetType(a),
          status: mapStatusToErp(a.status),
          plate_number: a.plate_no || '',
          chassis_number: a.serial_no || '',
          vin: a.serial_no || '',
          serial_no: a.serial_no || '',
          brand: a.brand || '',
          model: a.model || '',
          current_location: wh?.name || a.branch || 'Head Office',
          project_id: a.warehouse_id || null,
          purchase_date: a.purchase_date || '2025-01-01',
          purchase_cost: Number(a.cost || 0),
          useful_life_years: Number(a.useful_life_years || 8),
          salvage_value: Number(a.salvage_value || 0),
          istimara_expiry: a.istimara_expiry || null,
          fahas_expiry: a.fahas_expiry || null,
          insurance_expiry: a.insurance_expiry || null,
          third_party_cert_expiry: a.third_party_cert_expiry || null,
          ownership_type: 'Company Owned',
          notes: a.notes || '',
        };
      });

      const eqById = new Map(seededEquipment.map((e) => [e.id, e]));

      const seededFuel = (data?.fleetFuelLogs || []).map((f) => {
        const eq = eqById.get(f.asset_id);
        return {
          id: f.id,
          equipment_id: f.asset_id,
          equipment_name: eq?.name || f.asset_code,
          asset_id: eq?.asset_id || f.asset_code,
          date: f.date,
          time: f.date,
          volume: Number(f.liters || 0),
          liters: Number(f.liters || 0),
          cost: Number(f.cost_sar || 0),
          odometer_km: Number(f.odometer_km || 0),
          station: f.station || '',
          driver_name: f.driver_name || '',
          notes: f.notes || '',
        };
      });

      const seededViolations = (data?.fleetViolations || []).map((v) => {
        const eq = eqById.get(v.asset_id);
        return {
          id: v.id,
          equipment_id: v.asset_id,
          equipment_name: eq?.name || v.asset_code,
          asset_id: eq?.asset_id || v.asset_code,
          plate_number: v.plate_no || eq?.plate_number || '',
          violation_number: v.violation_no,
          violation_date: v.violation_date,
          violation_type: v.violation_type,
          fine_amount: Number(v.fine_sar || 0),
          violator_name: v.driver_name || '',
          payment_status: mapViolationStatus(v.status),
          notes: v.notes || '',
        };
      });

      const seededMaintenance = (data?.maintenanceOrders || [])
        .filter((m) => fleetAssetIds.has(m.asset_id))
        .map((m) => {
          const eq = eqById.get(m.asset_id);
          const totalCost = Number(m.parts_cost || 0) + Number(m.labor_cost || 0);
          return {
            id: m.id,
            equipment_id: m.asset_id,
            equipment_name: eq?.name || m.asset_description,
            asset_id: eq?.asset_id || m.asset_code,
            date: m.opened_at ? m.opened_at.slice(0, 10) : new Date().toISOString().slice(0, 10),
            service_type: m.order_type || 'Corrective',
            description: m.reported_issue || '',
            cost: totalCost,
            net_amount: totalCost,
            gross_total: totalCost,
            status: m.status === 'completed' ? 'Completed' : m.status === 'in_progress' ? 'In Progress' : 'Scheduled',
            service_provider: m.assigned_to || 'Internal Workshop',
            dealer_name: m.assigned_to || 'Internal Workshop',
          };
        });

      const seededHandovers = (data?.handovers || [])
        .filter((h) => fleetAssetIds.has(h.asset_id))
        .map((h) => {
          const eq = eqById.get(h.asset_id);
          return {
            id: h.id,
            equipment_id: h.asset_id,
            equipment_name: eq?.name || h.asset_description,
            asset_id: eq?.asset_id || h.asset_code,
            plate_number: eq?.plate_number || '',
            handover_type: h.action_type === 'takeover' ? 'RETURN' : 'HANDOVER',
            handover_date: h.handover_date,
            dispatcher_name: h.from_user_name || h.created_by || 'Fleet Manager',
            recipient_name: h.to_user_name || '',
            project_name: whById.get(h.warehouse_id)?.name || '',
            notes: h.remarks || '',
          };
        });

      setEquipment(seededEquipment);
      writeFallbackCache('ssc_fallback_equipment', seededEquipment);
      writeLocalDbTable('ssc_equipment', seededEquipment);

      setEquipmentFuel(seededFuel);
      writeFallbackCache('ssc_fallback_equipment_fuel', seededFuel);
      writeLocalDbTable('ssc_equipment_fuel', seededFuel);

      setEquipmentTrafficViolations(seededViolations);
      writeFallbackCache('ssc_fallback_equipment_traffic_violations', seededViolations);
      writeLocalDbTable('ssc_equipment_traffic_violations', seededViolations);

      setEquipmentMaintenance(seededMaintenance);
      writeFallbackCache('ssc_fallback_equipment_maintenance', seededMaintenance);
      writeLocalDbTable('ssc_equipment_maintenance', seededMaintenance);

      setEquipmentCustodyHandovers(seededHandovers);
      writeFallbackCache('ssc_fallback_equipment_custody_handovers', seededHandovers);
      writeLocalDbTable('ssc_equipment_custody_handovers', seededHandovers);
    };

    if (isSupabaseConfigured) {
      hydrateFromSupabase();
    } else {
      hydrateFromLocalSeed();
    }

    return () => {
      cancelled = true;
    };
  }, [
    data,
    setEquipment,
    setEquipmentMaintenance,
    setEquipmentFuel,
    setEquipmentTransfers,
    setEquipmentPersonAssignments,
    setDepreciationEntries,
    setEquipmentCostRecoveryEntries,
    setEquipmentTrafficViolations,
    setEquipmentCustodyHandovers,
  ]);

  const contextValue = useMemo(
    () => ({
      ...equipmentDomain,
      user,
      allUsers,
      projects,
      inventoryItems: [],
      extraWarehouses,
      governanceSettings,
      companyProfile,
      invoices,
    }),
    [
      equipmentDomain,
      user,
      allUsers,
      projects,
      extraWarehouses,
      governanceSettings,
      companyProfile,
      invoices,
    ]
  );

  return <AppContext.Provider value={contextValue}>{children}</AppContext.Provider>;
}
