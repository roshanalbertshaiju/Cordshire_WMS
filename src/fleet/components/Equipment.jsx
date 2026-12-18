import { useContext, useState, useEffect, useMemo, useRef } from 'react';
import { formatCurrency, formatRate } from '../utils/formatCurrency';
import { formatEquipmentLogRef } from '../utils/equipmentRefUtils';
import ScrollableTabs from './ui/ScrollableTabs';
import { AppContext } from '../context/AppContext';
import { useModal } from '../context/ModalContext';
import {
  userHasAnyRole,
  FLEET_EQUIPMENT_TYPES,
  ASSET_EQUIPMENT_TYPES,
  ASSIGNABLE_FLEET_EQUIPMENT_TYPES,
  ASSIGNABLE_ASSET_EQUIPMENT_TYPES
} from '../context/domains/contextHelpers';
import {
  Truck,
  Wrench,
  Droplet,
  Search,
  Plus,
  Edit,
  Trash2,
  Download,
  Filter,
  MapPin,
  Calendar,
  Clock,
  TrendingUp,
  TrendingDown,
  X,
  Gauge,
  Activity,
  AlertTriangle,
  CheckCircle2,
  XCircle,
  FolderClosed,
  ShieldCheck,
  ShieldAlert,
  FileText,
  Send,
  Copy,
  Eye,
  Printer,
  ArrowRightLeft,
  Coins,
  Upload,
  FileCheck,
  AlertCircle,
  FileUp,
  ImageIcon,
  File as FileIcon,
  User,
  MoreVertical,
  Sliders,
  ChevronDown,
  Lock,
  Receipt,
  QrCode
} from 'lucide-react';
import {
  Chart as ChartJS,
  CategoryScale,
  LinearScale,
  PointElement,
  LineElement,
  Title,
  Tooltip,
  Legend,
  Filler
} from 'chart.js';
import { Line } from 'react-chartjs-2';
import { roundHalalas } from '../utils/taxCalculator.js';
import {
  getDocExpiryStatus,
  getEquipmentDocSummary,
  getEquipmentComplianceMetrics,
  generateEquipmentGroTicket,
  getMaintenanceDueStatus,
  getEquipmentAlertFeed
} from '../utils/docExpiryUtils.js';
import EquipmentGatePassModal from './EquipmentGatePassModal';
import DealerMaintenanceBillModal from './DealerMaintenanceBillModal';
import { EmptyTableRow } from './ui/StatusStates';
import { formatMonth } from '../utils/formatDate';
import { amountInWordsSar, fmtMoney } from '../utils/poPrintFormat.js';
import {
  MAINT_ENTRY_MODES,
  createEmptyBillItem,
  normalizeBillItems,
  computeDealerBillTotals,
  parseDealerZatcaQr,
  extractSavedWorkshops,
  findLinkedMaintenanceInvoice,
  isMaintFinancialLocked,
  getPaymentTypeLabel,
  WORKSHOP_WORK_DONE_OPTIONS,
  formatWorkshopsSummary
} from '../utils/maintenanceBillUtils.js';
import {
  CUSTOM_SERVICE_TYPE_VALUE,
  SERVICE_TYPE_PRESETS,
  SERVICE_COMPONENT_CATEGORIES,
  CATEGORY_MAP,
  GENERIC_SERVICE_ACTIONS,
  BATTERY_ACTIONS,
  BRAKE_ACTIONS,
  OIL_ACTIONS,
  resolveServiceTypeSelection,
  resolveFinalServiceType,
  createEmptyServiceItem,
  hydrateServiceItemsFromRecord,
  buildComponentTrackingPayloads,
  formatServiceItemBadge
} from '../utils/serviceLogUtils.js';

ChartJS.register(
  CategoryScale,
  LinearScale,
  PointElement,
  LineElement,
  Title,
  Tooltip,
  Legend,
  Filler
);

// CSV Helpers
const toCSV = (rows, headers) => {
  const escape = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;
  const lines = [headers.map(escape).join(',')];
  rows.forEach((r) => lines.push(headers.map((h) => escape(r[h])).join(',')));
  return lines.join('\n');
};

const downloadCSV = (csv, filename) => {
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
};

const categoryPrefixes = {
  // Fleet -- driver/operator controlled
  'Truck': 'TR',
  'Car': 'CA',
  'Van': 'VN',
  'Bus': 'BUS',
  'Pickup': 'PU',
  'Excavator': 'EXC',
  'Loader': 'LDR',
  'Bulldozer': 'DZR',
  'Mobile Crane': 'MCR',
  'Forklift': 'FLT',
  // Assets -- not driver operated
  'Generator': 'GEN',
  'Compressor': 'CMP',
  'Welding Machine': 'WLD',
  'Drill': 'DRL',
  'Power Tool': 'PT',
  'Compactor': 'CPT',
  'Tower Crane': 'TCR',
  // Legacy buckets, kept so existing asset IDs still resolve to their prefix
  'Heavy Machinery': 'HM',
  'Light Machinery': 'LM',
  'Crane': 'CR'
};

// A single maintenance job or fuel refill costing more than this is far outside
// any realistic range (even a major heavy-machinery overhaul rarely approaches
// this) and is far more likely to be a data-entry slip (an extra digit, a missing
// decimal point) than a real cost -- one such slip once silently corrupted the
// executive dashboard's Net Profit figure by hundreds of millions of SAR with
// nothing to catch it until someone noticed the number looked wrong. Fuel entries
// are especially exposed since they're always auto-posted as PAID with no
// approval gate regardless of amount (see EQUIPMENT_FUEL in GovernanceContext).
// This doesn't block the entry -- a genuinely large job is possible -- it just
// makes the person confirm they meant to type that many digits.
const EQUIPMENT_COST_SANITY_THRESHOLD = 1000000;

const generateEquipmentAssetId = (category, existingEquipment) => {
  const prefix = categoryPrefixes[category] || 'EQ';
  const sameCategory = (existingEquipment || []).filter(e => e.type === category);

  let maxNum = 0;
  sameCategory.forEach(e => {
    if (e.asset_id && e.asset_id.startsWith(prefix + '-')) {
      const numPart = e.asset_id.substring(prefix.length + 1);
      const num = parseInt(numPart, 10);
      if (!isNaN(num) && num > maxNum) {
        maxNum = num;
      }
    }
  });

  const nextNum = String(maxNum + 1).padStart(3, '0');
  return `${prefix}-${nextNum}`;
};

// Scope config for the two modules this one component backs. The Equipment module was split into
// Assets (machinery) and Fleet (vehicles) because two different people own them day to day; both
// halves still read and write the same ssc_equipment table through the same EquipmentContext, so
// this is one component rendered twice rather than a forked file -- a second copy would duplicate
// the GL-posting and offline-outbox logic and risk the two local caches drifting.
//
// The `types` whitelist here is the UI half of the separation. The real boundary is RLS:
// private.is_fleet_equipment_type() / private.is_asset_equipment_type() scope Fleet Manager and
// Asset Manager to their own rows server-side, so a scoped user's `equipment` array only contains
// their half regardless of what this filter does.
const SCOPES = {
  assets: {
    types: ASSET_EQUIPMENT_TYPES,
    assignableTypes: ASSIGNABLE_ASSET_EQUIPMENT_TYPES,
    ownerRole: 'Asset Manager',
    registerTitle: 'Asset Register',
    registerSubtitle: 'Machinery, cranes and generators — ownership, running hours, statutory status, and site deployment.',
    registerTabLabel: 'Asset Register',
    noun: 'Asset',
    namePlaceholder: 'e.g. CAT 320D Excavator'
  },
  fleet: {
    types: FLEET_EQUIPMENT_TYPES,
    assignableTypes: ASSIGNABLE_FLEET_EQUIPMENT_TYPES,
    ownerRole: 'Fleet Manager',
    registerTitle: 'Vehicle Fleet Register',
    registerSubtitle: 'Trucks, cars, vans, buses and pickups — ownership, mileage, statutory status, and site deployment.',
    registerTabLabel: 'Fleet Register',
    noun: 'Vehicle',
    namePlaceholder: 'e.g. Toyota Hilux'
  }
};

export default function Equipment({ initialTab, scope = 'assets' }) {
  const scopeConfig = SCOPES[scope] || SCOPES.assets;
  const scopeTypes = scopeConfig.types;
  const assignableScopeTypes = scopeConfig.assignableTypes;
  const {
    user,
    allUsers,
    equipment,
    createEquipment,
    updateEquipment,
    deleteEquipment,
    equipmentMaintenance,
    createEquipmentMaintenance,
    updateEquipmentMaintenance,
    deleteEquipmentMaintenance,
    equipmentFuel,
    createEquipmentFuel,
    updateEquipmentFuel,
    deleteEquipmentFuel,
    equipmentTransfers,
    createEquipmentTransfer,
    deleteEquipmentTransfer,
    equipmentPersonAssignments,
    assignEquipmentToPerson,
    unassignEquipmentFromPerson,
    depreciationEntries,
    runDepreciation,
    disposeEquipment,
    equipmentCostRecoveryEntries,
    runEquipmentCostRecovery,
    createMaintenanceFromDueSignal,
    equipmentTrafficViolations,
    createTrafficViolation,
    updateTrafficViolation,
    settleTrafficViolation,
    deleteTrafficViolation,
    equipmentCustodyHandovers,
    createCustodyHandover,
    deleteCustodyHandover,
    projects,
    inventoryItems,
    extraWarehouses,
    governanceSettings,
    companyProfile,
    invoices
  } = useContext(AppContext);

  const { showAlert, showConfirm } = useModal();
  const fileInputRef = useRef(null);

  // Sub-tab state: 'allocation' | 'register' | 'regularization' | 'violations' | 'compliance' | 'service' | 'fuel' | 'tco' | 'depreciation'
  // ('register' was called 'fleet' before the split, when there was a single mixed register.)
  const validTabs = ['allocation', 'register', 'regularization', 'violations', 'compliance', 'service', 'fuel', 'tco', 'depreciation'];
  const [activeTab, setActiveTab] = useState(() => (initialTab && validTabs.includes(initialTab)) ? initialTab : 'register');

  useEffect(() => {
    if (initialTab && validTabs.includes(initialTab)) {
      setActiveTab(initialTab);
    }
  }, [initialTab]);

  // Management Role Check
  const isManagement = useMemo(() => {
    return userHasAnyRole(user, ['General Manager', 'Managing Director', 'Financer']);
  }, [user]);

  // Who may actually mutate rows in THIS module: management, or the operational owner of this
  // scope (Fleet Manager for vehicles, Asset Manager for machinery). Matches the *_manage_operations
  // RLS branches exactly, so the UI doesn't offer controls whose writes the DB would reject.
  const canManageScope = useMemo(() => {
    return isManagement || userHasAnyRole(user, [scopeConfig.ownerRole]);
  }, [user, isManagement, scopeConfig.ownerRole]);

  // Depreciation and disposal post to the general ledger, so they stay finance-tier even inside an
  // operational module: ssc_depreciation_entries' manage_operations policy allows only General
  // Manager / Managing Director / Financer, deliberately excluding BOTH equipment owner roles. The
  // tab therefore renders in both modules (vehicles depreciate too) but only for those roles.
  const canRunDepreciation = isManagement;

  // The depreciation tab is finance-tier only, but its key is still a valid URL sub-tab and a
  // stale deep link (or an approval hand-off) can drop a non-finance user straight onto it.
  // Without this they'd get the tab bar and an empty panel below it -- the button is hidden, so
  // there'd be nothing to click to recover. Send them to the register instead.
  useEffect(() => {
    if (activeTab === 'depreciation' && !canRunDepreciation) {
      setActiveTab('register');
    }
  }, [activeTab, canRunDepreciation]);

  // Warehouses List
  const warehouses = useMemo(() => {
    const projectNames = new Set((projects || []).map(p => p.name));
    const fromItems = (inventoryItems || []).map((i) => i.warehouse).filter(w => w && !projectNames.has(w));
    const all = new Set([...fromItems, ...(extraWarehouses || [])]);
    return Array.from(all).sort();
  }, [inventoryItems, extraWarehouses, projects]);

  // Locations assignable on the Add/Edit Equipment form: every warehouse yard the Allocation
  // Hub knows about, plus every active project site. Constraining the field to this list (instead
  // of free text) is what keeps an asset's `location` matching a real hub drop zone — a location
  // string that isn't a warehouse or a live project name is invisible in Allocation & Movements
  // (see filteredAllocEquipment / the project drop-zone match below), so free text silently
  // stranded assets there.
  const assignableLocations = useMemo(() => {
    const activeProjectNames = (projects || []).filter(p => p.status !== 'COMPLETED').map(p => p.name).filter(Boolean);
    return Array.from(new Set([...warehouses, ...activeProjectNames])).sort();
  }, [warehouses, projects]);

  // ─── Allocation Hub States ─────────────────────────────────────────────────
  const [selectedEqIds, setSelectedEqIds] = useState([]);
  const [activeDropProjectId, setActiveDropProjectId] = useState(null);
  const [allocEqSearch, setAllocEqSearch] = useState('');
  const [allocProjSearch, setAllocProjSearch] = useState('');
  const [selectedProjectId, setSelectedProjectId] = useState(null);
  const [selectedWarehouseFilter, setSelectedWarehouseFilter] = useState('All Warehouses');

  // Gate Pass & Movement Modal
  const [activeGatePassTransfer, setActiveGatePassTransfer] = useState(null);
  const [showDispatchModal, setShowDispatchModal] = useState(false);
  const [dispatchFrom, setDispatchFrom] = useState('');
  const [dispatchTo, setDispatchTo] = useState('');
  const [dispatchDriverName, setDispatchDriverName] = useState('');
  const [dispatchDriverId, setDispatchDriverId] = useState('');
  const [dispatchVehicle, setDispatchVehicle] = useState('');
  const [dispatchNotes, setDispatchNotes] = useState('');

  // ─── Assign to Person State ─────────────────────────────────────────────────
  const [showAssignPersonModal, setShowAssignPersonModal] = useState(false);
  const [assignPersonTargetEq, setAssignPersonTargetEq] = useState(null);
  const [assignPersonUserEmail, setAssignPersonUserEmail] = useState('');
  const [assignPersonNotes, setAssignPersonNotes] = useState('');
  const [assignPersonDriverId, setAssignPersonDriverId] = useState('');
  const [assignPersonTammRef, setAssignPersonTammRef] = useState('');
  const [assignPersonTammExpiry, setAssignPersonTammExpiry] = useState('');
  const [assignPersonFormError, setAssignPersonFormError] = useState('');
  const [assignPersonSubmitting, setAssignPersonSubmitting] = useState(false);

  // ─── Kebab Menu State ──────────────────────────────────────────────────────
  const [openKebabId, setOpenKebabId] = useState(null);

  // Close kebab menu on outside click
  useEffect(() => {
    const handleOutsideClick = () => setOpenKebabId(null);
    window.addEventListener('click', handleOutsideClick);
    return () => window.removeEventListener('click', handleOutsideClick);
  }, []);

  // ─── Fleet Register State ──────────────────────────────────────────────────
  const [fleetSearch, setFleetSearch] = useState('');
  const [fleetCategoryFilter, setFleetCategoryFilter] = useState('ALL');
  const [fleetOwnershipFilter, setFleetOwnershipFilter] = useState('ALL');
  const [showFleetModal, setShowFleetModal] = useState(false);  const [editingEq, setEditingEq] = useState(null);

  // Fleet Form Fields
  const [eqName, setEqName] = useState('');
  const [eqAssetId, setEqAssetId] = useState('');
  // Whether the Asset ID currently in the form was typed by hand rather than produced by
  // generateEquipmentAssetId. It decides what happens if the tag turns out to be taken: a
  // machine-generated one can be silently renumbered (the number was never the point), but a
  // hand-typed one is a deliberate choice and must be reported instead of quietly overridden.
  const [eqAssetIdTouched, setEqAssetIdTouched] = useState(false);
  const [eqType, setEqType] = useState('Heavy Machinery');
  const [eqOwnership, setEqOwnership] = useState('OWNED');
  const [eqLocation, setEqLocation] = useState('');
  const [isOtherLocation, setIsOtherLocation] = useState(false);
  const [customLocationInput, setCustomLocationInput] = useState('');
  const [confirmedCustomLocation, setConfirmedCustomLocation] = useState('');
  const [eqStatus, setEqStatus] = useState('ACTIVE');
  const [eqNextService, setEqNextService] = useState('');
  const [eqPlateNo, setEqPlateNo] = useState('');
  const [eqPlateNumberAr, setEqPlateNumberAr] = useState('');
  const [eqPlateType, setEqPlateType] = useState('Private Transport'); // 'Private Transport' | 'Private Car'
  const [eqMajorColor, setEqMajorColor] = useState('');
  const [eqChassisNo, setEqChassisNo] = useState('');
  // Saudi Statutory & Moroor / Tamm Fields
  const [eqSequenceNo, setEqSequenceNo] = useState('');
  const [eqModelYear, setEqModelYear] = useState('');
  const [eqLicenseIssuedDate, setEqLicenseIssuedDate] = useState('');
  const [eqLegalOwnerName, setEqLegalOwnerName] = useState('');
  const [eqLegalOwnerId700, setEqLegalOwnerId700] = useState('');
  // Authorised Driver & Tamm Link
  const [eqAuthorizedToName, setEqAuthorizedToName] = useState('');
  const [eqAuthorizedToId, setEqAuthorizedToId] = useState('');
  // Moroor Regularization, Action Items & Renewal Budget
  const [eqNeedsTransfer, setEqNeedsTransfer] = useState(false);
  const [eqPlateLost, setEqPlateLost] = useState(false);
  const [eqPlateLostDetails, setEqPlateLostDetails] = useState('');
  const [eqNeedsInsurance, setEqNeedsInsurance] = useState(false);
  const [eqNeedsMvpi, setEqNeedsMvpi] = useState(false);
  const [eqNeedsIstimaraRenewal, setEqNeedsIstimaraRenewal] = useState(false);
  const [eqEstimatedRenewalCost, setEqEstimatedRenewalCost] = useState('');
  const [eqPreInspectionWorks, setEqPreInspectionWorks] = useState('');
  const [eqBatterySpec, setEqBatterySpec] = useState('');

  // ─── Regularization Tab State ─────────────────────────────────────────────
  const [regularizationSearch, setRegularizationSearch] = useState('');
  const [regularizationFilter, setRegularizationFilter] = useState('ALL'); // 'ALL' | 'ACTION_REQUIRED' | 'LOST_PLATE' | 'TRANSFER' | 'MVPI_DUE' | 'INSURANCE_DUE'
  // Running Hours / Odometer
  const [eqTrackingType, setEqTrackingType] = useState('HOURS'); // 'HOURS' | 'KM'
  const [eqCurrentHours, setEqCurrentHours] = useState('0');
  const [eqLastServiceHours, setEqLastServiceHours] = useState('0');
  const [eqServiceInterval, setEqServiceInterval] = useState('250');
  // Rental Fields
  const [eqRentalSupplier, setEqRentalSupplier] = useState('');
  const [eqRentalRate, setEqRentalRate] = useState('');
  const [eqRentalPeriod, setEqRentalPeriod] = useState('MONTHLY'); // 'MONTHLY' | 'DAILY' | 'HOURLY'
  const [eqRentalStartDate, setEqRentalStartDate] = useState('');
  const [eqRentalEndDate, setEqRentalEndDate] = useState('');
  // Internal Cost-Recovery Billing Fields (OWNED assets — RENTED equipment charges off rental_rate)
  const [eqCurrentProjectId, setEqCurrentProjectId] = useState('');
  const [eqInternalDailyRate, setEqInternalDailyRate] = useState('');
  // Compliance Dates
  const [eqIstimaraExpiry, setEqIstimaraExpiry] = useState('');
  const [eqFahasExpiry, setEqFahasExpiry] = useState('');
  const [eqInsuranceCompany, setEqInsuranceCompany] = useState('');
  const [eqInsuranceExpiry, setEqInsuranceExpiry] = useState('');
  const [eqLoadTestExpiry, setEqLoadTestExpiry] = useState('');
  const [eqWarrantyExpiry, setEqWarrantyExpiry] = useState('');
  const [eqWarrantyProvider, setEqWarrantyProvider] = useState('');
  const [eqFormError, setEqFormError] = useState('');
  // Fixed Asset / Depreciation Fields (OWNED assets only)
  const [eqPurchaseCost, setEqPurchaseCost] = useState('');
  const [eqPurchaseDate, setEqPurchaseDate] = useState('');
  const [eqUsefulLife, setEqUsefulLife] = useState('');
  const [eqSalvageValue, setEqSalvageValue] = useState('');

  // ─── Depreciation Tab & Disposal Modal State ────────────────────────────────
  const [deprPeriod, setDeprPeriod] = useState(() => new Date().toISOString().slice(0, 7));
  const [deprRunning, setDeprRunning] = useState(false);

  // ─── Equipment Cost-Recovery Billing State ──────────────────────────────────
  const [crPeriodStart, setCrPeriodStart] = useState(() => {
    const d = new Date();
    return new Date(d.getFullYear(), d.getMonth(), 1).toISOString().split('T')[0];
  });
  const [crPeriodEnd, setCrPeriodEnd] = useState(() => new Date().toISOString().split('T')[0]);
  const [crRunning, setCrRunning] = useState(false);
  const [showDisposeModal, setShowDisposeModal] = useState(false);
  const [disposingEq, setDisposingEq] = useState(null);
  const [disposeDate, setDisposeDate] = useState(() => new Date().toISOString().split('T')[0]);
  const [disposeProceeds, setDisposeProceeds] = useState('');
  const [disposeFormError, setDisposeFormError] = useState('');

  // ─── 360° Asset Detail & Vault Drawer ───────────────────────────────────────
  const [detailAsset, setDetailAsset] = useState(null);
  const [detailActiveTab, setDetailActiveTab] = useState('overview'); // 'overview' | 'compliance' | 'maintenance' | 'fuel' | 'transfers' | 'tco'
  const [vaultFolder, setVaultFolder] = useState('ISTIMARA'); // 'ISTIMARA' | 'FAHAS' | 'INSURANCE' | 'LOAD_TEST'
  const [newVaultDocName, setNewVaultDocName] = useState('');
  const [selectedVaultFile, setSelectedVaultFile] = useState(null);

  // ─── Quick Log Hour Meter Modal ────────────────────────────────────────────
  const [showHourModal, setShowHourModal] = useState(false);
  const [meterTargetEq, setMeterTargetEq] = useState(null);
  const [newMeterReading, setNewMeterReading] = useState('');

  // ─── Compliance Center States ──────────────────────────────────────────────
  const [complianceSearch, setComplianceSearch] = useState('');
  const [complianceSeverityFilter, setComplianceSeverityFilter] = useState('ALL'); // 'ALL' | 'EXPIRED' | 'CRITICAL' | 'WARNING' | 'UPCOMING'
  const [groModalEq, setGroModalEq] = useState(null);
  const [groDocType, setGroDocType] = useState('ISTIMARA');

  // ─── Service Logs State ────────────────────────────────────────────────────
  const [serviceSearch, setServiceSearch] = useState('');
  const [showServiceModal, setShowServiceModal] = useState(false);
  const [editingMaint, setEditingMaint] = useState(null);
  const [maintEqId, setMaintEqId] = useState('');
  const [maintType, setMaintType] = useState('250-Hour Minor Service');
  const [maintCustomType, setMaintCustomType] = useState('');
  const [maintDescription, setMaintDescription] = useState('');
  const [maintDate, setMaintDate] = useState('');
  const [maintStatus, setMaintStatus] = useState('Scheduled');
  const [maintCost, setMaintCost] = useState('');
  const [maintFormError, setMaintFormError] = useState('');
  const [maintServiceItems, setMaintServiceItems] = useState([]);
  const [showAddItemMenu, setShowAddItemMenu] = useState(false);
  const addItemMenuRef = useRef(null);

  // ─── Unified Workshop / Dealer Tax Invoice State ───────────────────────────
  const [showDealerTaxDetails, setShowDealerTaxDetails] = useState(false);
  const [maintDealerName, setMaintDealerName] = useState('');
  const [maintWorkshopWorkDone, setMaintWorkshopWorkDone] = useState('');
  const [showSecondWorkshop, setShowSecondWorkshop] = useState(false);
  const [maintSecondDealerName, setMaintSecondDealerName] = useState('');
  const [maintSecondWorkshopWorkDone, setMaintSecondWorkshopWorkDone] = useState('');
  const [maintDealerVat, setMaintDealerVat] = useState('');
  const [maintDealerCr, setMaintDealerCr] = useState('');
  const [maintDealerPhone, setMaintDealerPhone] = useState('');
  const [maintDealerAddress, setMaintDealerAddress] = useState('');
  const [maintInvoiceNo, setMaintInvoiceNo] = useState('');
  const [maintBillItems, setMaintBillItems] = useState(() => [createEmptyBillItem(1)]);
  const [maintDiscount, setMaintDiscount] = useState('0');
  const [maintTaxRate, setMaintTaxRate] = useState('15');
  const [maintZatcaQr, setMaintZatcaQr] = useState('');
  const [maintQrNotice, setMaintQrNotice] = useState('');
  const [viewingDealerBill, setViewingDealerBill] = useState(null);

  const savedWorkshops = useMemo(
    () => extractSavedWorkshops(equipmentMaintenance),
    [equipmentMaintenance]
  );

  const billTotals = useMemo(
    () => computeDealerBillTotals(maintBillItems, {
      discountAmount: maintDiscount,
      taxRate: maintTaxRate
    }),
    [maintBillItems, maintDiscount, maintTaxRate]
  );

  const editingMaintLinkedInvoice = useMemo(
    () => (editingMaint ? findLinkedMaintenanceInvoice(editingMaint, invoices) : null),
    [editingMaint, invoices]
  );

  const editingMaintFinancialLocked = useMemo(
    () => (editingMaint ? isMaintFinancialLocked(editingMaint, invoices) : false),
    [editingMaint, invoices]
  );

  useEffect(() => {
    if (!showAddItemMenu) return undefined;
    const handleOutside = (e) => {
      if (addItemMenuRef.current && !addItemMenuRef.current.contains(e.target)) {
        setShowAddItemMenu(false);
      }
    };
    const handleKey = (e) => {
      if (e.key === 'Escape') setShowAddItemMenu(false);
    };
    document.addEventListener('mousedown', handleOutside);
    document.addEventListener('keydown', handleKey);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      document.removeEventListener('keydown', handleKey);
    };
  }, [showAddItemMenu]);

  // ─── Fuel Metrics State ────────────────────────────────────────────────────
  const [fuelSearch, setFuelSearch] = useState('');
  const [showFuelModal, setShowFuelModal] = useState(false);
  const [editingFuel, setEditingFuel] = useState(null);
  const [fuelEqId, setFuelEqId] = useState('');
  const [fuelVolume, setFuelVolume] = useState('');
  const [fuelCost, setFuelCost] = useState('');
  const [fuelLocation, setFuelLocation] = useState('');
  const [fuelOperator, setFuelOperator] = useState('');
  const [fuelTime, setFuelTime] = useState('');
  const [fuelMeterReading, setFuelMeterReading] = useState('');
  const [fuelFormError, setFuelFormError] = useState('');

  // ─── Traffic Violations State ──────────────────────────────────────────────
  const [violationSearch, setViolationSearch] = useState('');
  const [violationStatusFilter, setViolationStatusFilter] = useState('ALL'); // 'ALL' | 'UNPAID' | 'PAID_BY_COMPANY' | 'DEDUCTED_FROM_PAYROLL' | 'PAID_BY_DRIVER'
  const [violationVehicleFilter, setViolationVehicleFilter] = useState('ALL');
  const [showViolationModal, setShowViolationModal] = useState(false);
  const [editingViolation, setEditingViolation] = useState(null);
  const [violEqId, setViolEqId] = useState('');
  const [violNumber, setViolNumber] = useState('');
  const [violDate, setViolDate] = useState(() => new Date().toISOString().split('T')[0]);
  const [violType, setViolType] = useState('Speeding');
  const [violLocation, setViolLocation] = useState('');
  const [violFine, setViolFine] = useState('');
  const [violDriverName, setViolDriverName] = useState('');
  const [violDriverIqama, setViolDriverIqama] = useState('');
  const [violPaymentStatus, setViolPaymentStatus] = useState('UNPAID');
  const [violPaymentRef, setViolPaymentRef] = useState('');
  const [violDeductionMonth, setViolDeductionMonth] = useState(() => new Date().toISOString().slice(0, 7));
  const [violNotes, setViolNotes] = useState('');
  const [violFormError, setViolFormError] = useState('');

  // Quick Settle Violation Modal
  const [showSettleModal, setShowSettleModal] = useState(false);
  const [settlingViolation, setSettlingViolation] = useState(null);
  const [settleMethod, setSettleMethod] = useState('DEDUCTED_FROM_PAYROLL');
  const [settleRef, setSettleRef] = useState('');
  const [settleMonth, setSettleMonth] = useState(() => new Date().toISOString().slice(0, 7));

  // ─── Vehicle Custody Handover State ────────────────────────────────────────
  const [showCustodyModal, setShowCustodyModal] = useState(false);
  const [custEqId, setCustEqId] = useState('');
  const [custType, setCustType] = useState('HANDOVER'); // 'HANDOVER' | 'RETURN'
  const [custDate, setCustDate] = useState(() => new Date().toISOString().split('T')[0]);
  const [custDispatcherName, setCustDispatcherName] = useState(() => user?.name || 'Fleet Dispatcher');
  const [custRecipientName, setCustRecipientName] = useState('');
  const [custRecipientIqama, setCustRecipientIqama] = useState('');
  const [custRecipientRole, setCustRecipientRole] = useState('Duty Driver');
  const [custProjectName, setCustProjectName] = useState('');
  const [custOdometer, setCustOdometer] = useState('');
  const [custFuelLevel, setCustFuelLevel] = useState('FULL'); // 'EMPTY' | '1/4' | '1/2' | '3/4' | 'FULL'
  const [custSpareTire, setCustSpareTire] = useState(true);
  const [custToolsJack, setCustToolsJack] = useState(true);
  const [custFireExtinguisher, setCustFireExtinguisher] = useState(true);
  const [custFirstAid, setCustFirstAid] = useState(true);
  const [custCleanliness, setCustCleanliness] = useState('Clean'); // 'Clean' | 'Normal' | 'Dirty'
  const [custBodyNotes, setCustBodyNotes] = useState('');
  const [custAck, setCustAck] = useState(true);
  const [custNotes, setCustNotes] = useState('');
  const [custFormError, setCustFormError] = useState('');
  const [showCustodySlipModal, setShowCustodySlipModal] = useState(false);
  const [viewingCustodySlip, setViewingCustodySlip] = useState(null);

  // ─── Derived Compliance Metrics ────────────────────────────────────────────
  // Rows belonging to THIS module. `equipment` from context holds every row the user's RLS grant
  // allows -- for management that is all of them, mixed -- so this category filter is what makes
  // Assets and Fleet show different registers. For a scoped owner it is a no-op (the DB already
  // returned only their half), which is the intended defense-in-depth, not the security boundary.
  // A row whose type is in NEITHER whitelist (free-text `type` has no CHECK constraint) shows up
  // in neither module -- deliberate, matching the RLS, so it surfaces as a visible gap.
  const visibleEquipment = useMemo(() => {
    return (equipment || []).filter(e => scopeTypes.includes(e.type));
  }, [equipment, scopeTypes]);

  const complianceMetrics = useMemo(() => {
    return getEquipmentComplianceMetrics(visibleEquipment);
  }, [visibleEquipment]);

  // Unified Alerts feed — document expiry + usage/date maintenance-due in one severity-sorted
  // list, replacing the old doc-expiry-only Compliance view.
  const alertFeed = useMemo(() => {
    return getEquipmentAlertFeed(visibleEquipment);
  }, [visibleEquipment]);

  // Evaluated Equipment with Compliance Summaries
  const evaluatedEquipment = useMemo(() => {
    return (visibleEquipment || []).map(eq => {
      const compSummary = getEquipmentDocSummary(eq);

      // Hour Meter Calculations
      const currentH = parseFloat(eq.current_hours) || 0;
      const lastServH = parseFloat(eq.last_service_hours) || 0;
      const intervalH = parseFloat(eq.service_interval) || 250;
      const nextServH = lastServH + intervalH;
      const hoursRemaining = Math.max(0, nextServH - currentH);
      const isOverdueHours = currentH >= nextServH;
      const isDueSoonHours = hoursRemaining <= 50;

      // Usage/date-triggered maintenance due — whichever of hours or the next_service calendar
      // date comes first. Advisory only (badge + "Create Work Order"), never blocks assignment.
      const maintDueStatus = getMaintenanceDueStatus(eq);
      const isMaintenanceDue = maintDueStatus.status === 'EXPIRED';
      const isMaintenanceDueSoon = maintDueStatus.status === 'CRITICAL';
      const hasOpenAutoMaintRequest = (equipmentMaintenance || []).some(m =>
        m.equipment_id === eq.id &&
        ['Scheduled', 'In Progress'].includes(m.status) &&
        m.triggered_by && m.triggered_by !== 'manual'
      );

      // Rental Idle Burn Rate
      const isRented = eq.ownership === 'RENTED';
      const isIdle = eq.status === 'IDLE';
      const rateVal = parseFloat(eq.rental_rate) || 0;
      let dailyBurnSar = 0;
      if (isRented) {
        if (eq.rental_period === 'MONTHLY') dailyBurnSar = rateVal / 30;
        else if (eq.rental_period === 'DAILY') dailyBurnSar = rateVal;
        else if (eq.rental_period === 'HOURLY') dailyBurnSar = rateVal * 8;
      }

      // TCO Calculation for this asset
      const eqMaintTotal = (equipmentMaintenance || [])
        .filter(m => m.equipment_id === eq.id)
        .reduce((sum, m) => sum + (parseFloat(m.cost) || 0), 0);

      const eqFuelLogs = (equipmentFuel || []).filter(f => f.equipment_id === eq.id);
      const eqFuelTotal = eqFuelLogs.reduce((sum, f) => sum + (parseFloat(f.cost) || 0), 0);
      const eqFuelLiters = eqFuelLogs.reduce((sum, f) => sum + (parseFloat(f.volume ?? f.liters) || 0), 0);

      // Total Operating Cost (Maint + Fuel + Rental)
      const tcoTotal = eqMaintTotal + eqFuelTotal + (isRented ? rateVal : 0);
      const costPerHour = currentH > 0 ? (tcoTotal / currentH).toFixed(1) : '0.0';

      return {
        ...eq,
        compSummary,
        currentH,
        lastServH,
        nextServH,
        hoursRemaining,
        isOverdueHours,
        isDueSoonHours,
        maintDueStatus,
        isMaintenanceDue,
        isMaintenanceDueSoon,
        hasOpenAutoMaintRequest,
        dailyBurnSar,
        tcoTotal,
        costPerHour,
        eqMaintTotal,
        eqFuelTotal,
        eqFuelLiters
      };
    });
  }, [visibleEquipment, equipmentMaintenance, equipmentFuel]);

  // Filtered Equipment for Fleet Register
  const filteredEquipment = useMemo(() => {
    let list = evaluatedEquipment;
    if (fleetCategoryFilter !== 'ALL') {
      list = list.filter(e => e.type === fleetCategoryFilter);
    }
    if (fleetOwnershipFilter !== 'ALL') {
      list = list.filter(e => {
        if (fleetOwnershipFilter === 'CO-OWNER') {
          return e.ownership === 'CO-OWNER' || e.ownership === 'CO-OWNED';
        }
        return e.ownership === fleetOwnershipFilter;
      });
    }
    if (!fleetSearch) return list;
    const q = fleetSearch.toLowerCase();
    return list.filter(
      (e) =>
        e.name?.toLowerCase().includes(q) ||
        e.asset_id?.toLowerCase().includes(q) ||
        e.location?.toLowerCase().includes(q) ||
        e.status?.toLowerCase().includes(q) ||
        e.plate_number?.toLowerCase().includes(q) ||
        e.plate_number_ar?.toLowerCase().includes(q) ||
        e.sequence_number?.toLowerCase().includes(q) ||
        e.chassis_number?.toLowerCase().includes(q) ||
        e.legal_owner_name?.toLowerCase().includes(q) ||
        e.major_color?.toLowerCase().includes(q) ||
        e.pre_inspection_works?.toLowerCase().includes(q)
    );
  }, [evaluatedEquipment, fleetCategoryFilter, fleetOwnershipFilter, fleetSearch]);

  // ─── Regularization & Moroor Action Matrix ─────────────────────────────────
  const regularizationKpis = useMemo(() => {
    const list = visibleEquipment || [];
    const totalBudget = list.reduce((sum, e) => sum + (parseFloat(e.estimated_renewal_cost) || 0), 0);
    const pendingTransfers = list.filter(e => e.needs_transfer || e.ownership === 'FOR-TRANSFER').length;
    const lostPlates = list.filter(e => e.plate_lost).length;
    const mvpiDue = list.filter(e => e.needs_mvpi).length;
    const insuranceDue = list.filter(e => e.needs_insurance).length;
    const istimaraDue = list.filter(e => e.needs_istimara_renewal).length;
    const actionRequiredCount = list.filter(e =>
      e.needs_transfer ||
      e.ownership === 'FOR-TRANSFER' ||
      e.plate_lost ||
      e.needs_mvpi ||
      e.needs_insurance ||
      e.needs_istimara_renewal ||
      (parseFloat(e.estimated_renewal_cost) || 0) > 0
    ).length;

    return {
      totalBudget,
      pendingTransfers,
      lostPlates,
      mvpiDue,
      insuranceDue,
      istimaraDue,
      actionRequiredCount
    };
  }, [visibleEquipment]);

  const filteredRegularizationEquipment = useMemo(() => {
    let list = visibleEquipment || [];
    if (regularizationFilter === 'ACTION_REQUIRED') {
      list = list.filter(e =>
        e.needs_transfer ||
        e.ownership === 'FOR-TRANSFER' ||
        e.plate_lost ||
        e.needs_mvpi ||
        e.needs_insurance ||
        e.needs_istimara_renewal ||
        (parseFloat(e.estimated_renewal_cost) || 0) > 0
      );
    } else if (regularizationFilter === 'LOST_PLATE') {
      list = list.filter(e => e.plate_lost);
    } else if (regularizationFilter === 'TRANSFER') {
      list = list.filter(e => e.needs_transfer || e.ownership === 'FOR-TRANSFER');
    } else if (regularizationFilter === 'MVPI_DUE') {
      list = list.filter(e => e.needs_mvpi);
    } else if (regularizationFilter === 'INSURANCE_DUE') {
      list = list.filter(e => e.needs_insurance);
    } else if (regularizationFilter === 'ISTIMARA_DUE') {
      list = list.filter(e => e.needs_istimara_renewal);
    }

    if (!regularizationSearch) return list;
    const q = regularizationSearch.toLowerCase();
    return list.filter(e =>
      e.name?.toLowerCase().includes(q) ||
      e.asset_id?.toLowerCase().includes(q) ||
      e.plate_number?.toLowerCase().includes(q) ||
      e.plate_number_ar?.toLowerCase().includes(q) ||
      e.sequence_number?.toLowerCase().includes(q) ||
      e.legal_owner_name?.toLowerCase().includes(q) ||
      e.chassis_number?.toLowerCase().includes(q) ||
      e.pre_inspection_works?.toLowerCase().includes(q)
    );
  }, [visibleEquipment, regularizationFilter, regularizationSearch]);

  // ─── Traffic Violations Derived Memos ──────────────────────────────────────
  const cleanViolationType = (type) => {
    if (!type) return 'Speeding';
    return type.replace(/\s*\([\u0600-\u06FF\s/-]+\)/g, '').trim();
  };

  const fleetViolations = useMemo(() => {
    return equipmentTrafficViolations || [];
  }, [equipmentTrafficViolations]);

  const violationKpis = useMemo(() => {
    let unpaidCount = 0;
    let unpaidSum = 0;
    let payrollSum = 0;
    let companyPaidSum = 0;

    fleetViolations.forEach(v => {
      const fine = Number(v.fine_amount) || 0;
      if (v.payment_status === 'UNPAID') {
        unpaidCount += 1;
        unpaidSum += fine;
      } else if (v.payment_status === 'DEDUCTED_FROM_PAYROLL') {
        payrollSum += fine;
      } else if (v.payment_status === 'PAID_BY_COMPANY' || v.payment_status === 'PAID_BY_DRIVER') {
        companyPaidSum += fine;
      }
    });

    return {
      totalViolations: fleetViolations.length,
      unpaidCount,
      unpaidSum,
      payrollSum,
      companyPaidSum
    };
  }, [fleetViolations]);

  const vehicleUnpaidViolationsMap = useMemo(() => {
    const map = {};
    fleetViolations.forEach(v => {
      if (v.payment_status === 'UNPAID') {
        if (!map[v.equipment_id]) {
          map[v.equipment_id] = { count: 0, totalFine: 0 };
        }
        map[v.equipment_id].count += 1;
        map[v.equipment_id].totalFine += Number(v.fine_amount) || 0;
      }
    });
    return map;
  }, [fleetViolations]);

  const filteredViolations = useMemo(() => {
    let list = fleetViolations;
    if (violationStatusFilter !== 'ALL') {
      list = list.filter(v => v.payment_status === violationStatusFilter);
    }
    if (violationVehicleFilter !== 'ALL') {
      list = list.filter(v => v.equipment_id === violationVehicleFilter);
    }
    if (!violationSearch) return list;
    const q = violationSearch.toLowerCase();
    return list.filter(v =>
      v.violation_number?.toLowerCase().includes(q) ||
      v.equipment_name?.toLowerCase().includes(q) ||
      v.asset_id?.toLowerCase().includes(q) ||
      v.plate_number?.toLowerCase().includes(q) ||
      v.violation_type?.toLowerCase().includes(q) ||
      v.location?.toLowerCase().includes(q) ||
      v.violator_name?.toLowerCase().includes(q) ||
      v.violator_iqama?.toLowerCase().includes(q) ||
      v.payment_reference?.toLowerCase().includes(q) ||
      v.notes?.toLowerCase().includes(q)
    );
  }, [fleetViolations, violationStatusFilter, violationVehicleFilter, violationSearch]);

  // ─── Vehicle Custody Handovers Derived Memos ──────────────────────────────
  const fleetCustodyRecords = useMemo(() => {
    return [...(equipmentCustodyHandovers || [])].sort((a, b) => new Date(b.handover_date) - new Date(a.handover_date));
  }, [equipmentCustodyHandovers]);

  // Filtered Equipment for Compliance Center
  const filteredComplianceEquipment = useMemo(() => {
    let list = evaluatedEquipment;
    if (complianceSeverityFilter !== 'ALL') {
      list = list.filter(e => e.compSummary.worstStatus === complianceSeverityFilter);
    }
    if (!complianceSearch) return list;
    const q = complianceSearch.toLowerCase();
    return list.filter(e =>
      e.name?.toLowerCase().includes(q) ||
      e.asset_id?.toLowerCase().includes(q) ||
      e.plate_number?.toLowerCase().includes(q) ||
      e.location?.toLowerCase().includes(q)
    );
  }, [evaluatedEquipment, complianceSeverityFilter, complianceSearch]);

  // Set of active project names — anything sitting at one of these shows as a pill inside that
  // project's drop-zone card instead of the general pickup pool below.
  const activeProjectNames = useMemo(() => {
    return new Set((projects || []).filter(p => p.status !== 'COMPLETED').map(p => p.name));
  }, [projects]);

  // Filtered for Allocation Hub. Previously this only included equipment sitting in a *known*
  // warehouse (warehouses.includes(e.location)), so any asset whose location was a typo, a
  // decommissioned warehouse, or otherwise not in that curated list simply vanished from the
  // hub — present in the Fleet Register, invisible here. Now the pool is "anything not
  // currently at a live project", which also surfaces those stray/unrecognized locations so
  // they can be picked up and reassigned instead of silently disappearing.
  const filteredAllocEquipment = useMemo(() => {
    let list = (evaluatedEquipment || []).filter(e => !activeProjectNames.has(e.location));
    if (selectedWarehouseFilter === '__OTHER_LOCATIONS__') {
      list = list.filter(e => !warehouses.includes(e.location));
    } else if (selectedWarehouseFilter !== 'All Warehouses') {
      list = list.filter(e => e.location === selectedWarehouseFilter);
    }
    if (!allocEqSearch) return list;
    const q = allocEqSearch.toLowerCase();
    return list.filter(e =>
      e.name?.toLowerCase().includes(q) ||
      e.asset_id?.toLowerCase().includes(q)
    );
  }, [evaluatedEquipment, activeProjectNames, selectedWarehouseFilter, allocEqSearch, warehouses]);

  // Gate-pass history for THIS module only. The feed renders t.equipment_name straight off the
  // transfer record, so without this filter a machinery gate pass shows up in the Fleet module
  // and vice versa -- exactly the cross-module confusion the split exists to remove. A scoped
  // owner never saw the other half here anyway (ssc_equipment_transfers is RLS-scoped for them);
  // this is what fixes it for management, who legitimately read both halves.
  // Filtering BEFORE the slice matters: slicing first would show "8 recent transfers" and then
  // blank most of them out whenever the other module had been busier.
  const scopedTransfers = useMemo(() => {
    const visibleIds = new Set((visibleEquipment || []).map(e => e.id));
    return (equipmentTransfers || []).filter(t => visibleIds.has(t.equipment_id));
  }, [equipmentTransfers, visibleEquipment]);

  // Equipment sitting at a location that is neither a recognized warehouse nor a live project —
  // the blind spot described above. Surfaced as its own "Unassigned / Other" drop-zone card
  // instead of being silently dropped from every allocation view.
  const orphanedAllocEquipment = useMemo(() => {
    return (visibleEquipment || []).filter(e => !warehouses.includes(e.location) && !activeProjectNames.has(e.location));
  }, [visibleEquipment, warehouses, activeProjectNames]);

  const filteredAllocProjects = useMemo(() => {
    const list = (projects || []).filter(p => p.status !== 'COMPLETED');
    if (!allocProjSearch) return list;
    const q = allocProjSearch.toLowerCase();
    return list.filter(p =>
      p.name?.toLowerCase().includes(q) ||
      p.location?.toLowerCase().includes(q) ||
      p.client?.toLowerCase().includes(q)
    );
  }, [projects, allocProjSearch]);

  // Maintenance and fuel records belonging to THIS module. Both context arrays are module-agnostic
  // (every row the user's RLS grant allows), so without this the Fleet module's service list and
  // its AVERAGE SERVICE COST / UPCOMING SERVICES KPIs were computed over machinery too, and vice
  // versa -- the numbers in each module described the whole company, not that module.
  //
  // Orphans (equipment_id resolving to no equipment row at all -- there is no FK cascade, so
  // deleting an asset leaves its logs behind) are deliberately kept visible in BOTH modules
  // rather than filtered out. Hiding them would silently drop real posted cost out of every
  // service KPI, which is worse than showing them in one module too many.
  const scopeOwnsLog = useMemo(() => {
    const visibleIds = new Set((visibleEquipment || []).map(e => e.id));
    const allKnownIds = new Set((equipment || []).map(e => e.id));
    return (equipmentId) => visibleIds.has(equipmentId) || !allKnownIds.has(equipmentId);
  }, [visibleEquipment, equipment]);

  const scopedMaintenance = useMemo(
    () => (equipmentMaintenance || []).filter(m => scopeOwnsLog(m.equipment_id)),
    [equipmentMaintenance, scopeOwnsLog]
  );

  const scopedFuel = useMemo(
    () => (equipmentFuel || []).filter(f => scopeOwnsLog(f.equipment_id)),
    [equipmentFuel, scopeOwnsLog]
  );

  // Filtered Maintenance Logs
  const filteredMaintenance = useMemo(() => {
    const list = scopedMaintenance;
    if (!serviceSearch) return list;
    const q = serviceSearch.toLowerCase();
    const eqById = new Map((visibleEquipment || []).map((eq) => [eq.id, eq]));
    return list.filter((m) => {
      const matchedEq = eqById.get(m.equipment_id);
      const itemMatch = hydrateServiceItemsFromRecord(m).some((item) =>
        item.name?.toLowerCase().includes(q) ||
        item.spec?.toLowerCase().includes(q) ||
        item.notes?.toLowerCase().includes(q) ||
        item.grade?.toLowerCase().includes(q) ||
        item.brand?.toLowerCase().includes(q)
      );
      const billItemMatch = Array.isArray(m.bill_items) && m.bill_items.some((b) =>
        b.item_code?.toLowerCase().includes(q) ||
        b.description?.toLowerCase().includes(q)
      );
      return (
        itemMatch ||
        billItemMatch ||
        m.invoice_no?.toLowerCase().includes(q) ||
        m.dealer_name?.toLowerCase().includes(q) ||
        m.workshop_work_done?.toLowerCase().includes(q) ||
        m.secondary_dealer_name?.toLowerCase().includes(q) ||
        m.secondary_workshop_work_done?.toLowerCase().includes(q) ||
        m.dealer_vat?.toLowerCase().includes(q) ||
        m.equipment_name?.toLowerCase().includes(q) ||
        matchedEq?.plate_number?.toLowerCase().includes(q) ||
        matchedEq?.plate_number_ar?.toLowerCase().includes(q) ||
        matchedEq?.asset_id?.toLowerCase().includes(q) ||
        m.tech_name?.toLowerCase().includes(q) ||
        m.service_type?.toLowerCase().includes(q) ||
        m.maintenance_type?.toLowerCase().includes(q) ||
        m.description?.toLowerCase().includes(q) ||
        m.status?.toLowerCase().includes(q)
      );
    });
  }, [scopedMaintenance, serviceSearch, visibleEquipment]);

  // Filtered Fuel Logs
  const filteredFuel = useMemo(() => {
    const list = scopedFuel;
    if (!fuelSearch) return list;
    const q = fuelSearch.toLowerCase();
    return list.filter(
      (f) =>
        f.equipment_name?.toLowerCase().includes(q) ||
        f.operator?.toLowerCase().includes(q) ||
        f.location?.toLowerCase().includes(q)
    );
  }, [scopedFuel, fuelSearch]);

  // ─── Stats & Aggregates ────────────────────────────────────────────────────
  const totalAssets = (visibleEquipment || []).length;
  const inOperation = (visibleEquipment || []).filter((e) => e.status === 'ACTIVE').length;
  const inMaintenance = (visibleEquipment || []).filter((e) => e.status === 'MAINTENANCE').length;
  const idleRentedAssets = evaluatedEquipment.filter(e => e.ownership === 'RENTED' && e.status === 'IDLE');
  const totalIdleBurnSar = idleRentedAssets.reduce((sum, e) => sum + e.dailyBurnSar, 0);

  const criticalAlerts = useMemo(() => {
    return evaluatedEquipment.filter((e) => {
      return (
        e.status === 'MAINTENANCE' ||
        e.isOverdueHours ||
        e.compSummary.worstStatus === 'EXPIRED' ||
        e.compSummary.worstStatus === 'CRITICAL'
      );
    }).length;
  }, [evaluatedEquipment]);

  // Service Stats
  const upcomingServices = scopedMaintenance.filter((m) => m.status === 'Scheduled').length;
  const activeRepairs = scopedMaintenance.filter((m) => m.status === 'In Progress').length;
  const avgCost = useMemo(() => {
    const list = scopedMaintenance;
    if (list.length === 0) return '0 SAR';
    const sum = list.reduce((acc, m) => acc + (parseFloat(m.cost) || 0), 0);
    return (sum / list.length).toLocaleString('en-US', { maximumFractionDigits: 0 }) + ' SAR';
  }, [scopedMaintenance]);

  // Fuel Stats
  const totalFuelLiters = useMemo(() => {
    return scopedFuel.reduce((acc, f) => acc + (parseFloat(f.volume ?? f.liters) || 0), 0);
  }, [scopedFuel]);

  const totalFuelCost = useMemo(() => {
    return scopedFuel.reduce((acc, f) => acc + (parseFloat(f.cost) || 0), 0);
  }, [scopedFuel]);

  const avgDailyConsumption = useMemo(() => {
    const logs = scopedFuel;
    if (logs.length === 0) return 0;
    const uniqueDays = new Set();
    logs.forEach(f => {
      const rawTime = f.time || f.date;
      if (rawTime) {
        try {
          const d = new Date(String(rawTime).replace(' ', 'T'));
          if (!Number.isNaN(d.getTime())) uniqueDays.add(d.toISOString().split('T')[0]);
        } catch (e) { /* skip */ }
      }
    });
    const dayCount = uniqueDays.size || 1;
    return totalFuelLiters / dayCount;
  }, [totalFuelLiters, scopedFuel]);

  const avgFuelPricePerLiter = useMemo(() => {
    let validLiters = 0;
    let validCost = 0;
    scopedFuel.forEach((f) => {
      const v = parseFloat(f.volume ?? f.liters) || 0;
      const c = parseFloat(f.cost) || 0;
      if (v > 0) {
        validLiters += v;
        validCost += c;
      }
    });
    if (validLiters === 0) return '0.00';
    return (validCost / validLiters).toFixed(2);
  }, [scopedFuel]);

  // Chart Weekly Data
  const fuelWeeklyData = useMemo(() => {
    const days = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
    const baseConsumption = { Mon: 0, Tue: 0, Wed: 0, Thu: 0, Fri: 0, Sat: 0, Sun: 0 };

    scopedFuel.forEach((f) => {
      if (!f.time) return;
      try {
        const d = new Date(f.time.replace(' ', 'T'));
        const dayIdx = d.getDay();
        const dayName = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'][dayIdx];
        if (baseConsumption[dayName] !== undefined) {
          baseConsumption[dayName] += (parseFloat(f.volume) || 0);
        }
      } catch (e) { /* ignore */ }
    });

    return days.map(day => ({ name: day, val: baseConsumption[day] }));
  }, [scopedFuel]);

  // ─── Drag & Drop Allocation Handlers ───────────────────────────────────────
  const handleDragStart = (e, eq) => {
    const idsToDrag = selectedEqIds.includes(eq.id) ? selectedEqIds : [eq.id];
    e.dataTransfer.setData('text/plain', JSON.stringify(idsToDrag));
    e.dataTransfer.effectAllowed = 'move';
  };

  const handleDragOver = (e, targetId) => {
    e.preventDefault();
    setActiveDropProjectId(targetId);
  };

  const handleDragLeave = () => {
    setActiveDropProjectId(null);
  };

  const handleDrop = async (e, targetLocationName) => {
    e.preventDefault();
    setActiveDropProjectId(null);
    // Drop targets in this hub are only ever a warehouse card or a project card, so a plain
    // name match against the live projects list is enough to tell which — drives the
    // ACTIVE/IDLE status flip in createEquipmentTransfer below.
    const destinationType = (projects || []).some(p => p.name === targetLocationName) ? 'PROJECT' : 'WAREHOUSE';
    const targetProject = destinationType === 'PROJECT' ? (projects || []).find(p => p.name === targetLocationName) : null;
    try {
      const idsRaw = e.dataTransfer.getData('text/plain');
      if (!idsRaw) return;
      const rawIds = JSON.parse(idsRaw);
      // Defense in depth: a locked (MAINTENANCE) asset's drag handle is disabled in the UI, but
      // a multi-select drag pulls in the whole selectedEqIds set, so re-check here too rather
      // than trusting whatever the drag payload happened to carry.
      const lockedCount = Array.isArray(rawIds) ? rawIds.filter(id => (visibleEquipment || []).find(eq => eq.id === id)?.status === 'MAINTENANCE').length : 0;
      const ids = Array.isArray(rawIds) ? rawIds.filter(id => (visibleEquipment || []).find(eq => eq.id === id)?.status !== 'MAINTENANCE') : rawIds;
      if (Array.isArray(ids) && ids.length > 0) {
        let successCount = 0;
        let failCount = 0;
        let locationFailCount = 0;
        for (const id of ids) {
          const matched = (visibleEquipment || []).find(eq => eq.id === id);
          const fromLoc = matched?.location || 'Warehouse Storage';

          // Log movement transfer
          const res = await createEquipmentTransfer({
            equipment_id: id,
            equipment_name: matched?.name || 'Heavy Equipment',
            asset_id: matched?.asset_id || 'EQ-001',
            from_location: fromLoc,
            to_location: targetLocationName,
            destination_type: destinationType,
            project_id: targetProject?.id || null,
            transferred_by_name: user?.name || 'Logistics Coordinator',
            transferred_by_email: user?.email || '',
            driver_name: 'Site Lowbed Transporter',
            driver_id: 'Saudi Transport Crew',
            transport_vehicle: 'Trailer Lowbed SSC-01',
            notes: `Site allocation transferred from ${fromLoc} to ${targetLocationName}.`
          });

          if (res?.success) {
            successCount++;
            if (res.locationUpdateFailed) locationFailCount++;
          } else {
            failCount++;
          }
        }
        const lockedSuffix = lockedCount > 0 ? ` (${lockedCount} asset(s) skipped — under maintenance)` : '';
        if (locationFailCount > 0) {
          showAlert(`Gate pass generated for ${successCount} asset(s), but ${locationFailCount} of them failed to actually move — the asset record reverted to its previous location and status. Check with IT/Finance before relying on this register for these assets.${lockedSuffix}`, 'Transfer Recorded, Location Not Updated');
        } else if (failCount === 0) {
          showAlert(`Successfully transferred ${successCount} asset(s) to "${targetLocationName}" and generated Security Gate Pass records.${lockedSuffix}`, 'Allocation Updated');
        } else {
          showAlert(`Transferred ${successCount} of ${successCount + failCount} asset(s) to "${targetLocationName}". ${failCount} failed — check the assets and try again.${lockedSuffix}`, 'Partial Transfer');
        }
        setSelectedEqIds([]);
      } else if (lockedCount > 0) {
        showAlert(`${lockedCount} asset(s) are under maintenance and can't be reassigned until their Service Log entry is marked Completed.`, 'Locked for Maintenance');
        setSelectedEqIds([]);
      }
    } catch (err) {
      console.error('Drop error:', err);
      showAlert(err?.message || 'Failed to complete equipment transfer.', 'Transfer Error');
    }
  };

  const toggleEqSelect = (id) => {
    setSelectedEqIds(prev =>
      prev.includes(id) ? prev.filter(x => x !== id) : [...prev, id]
    );
  };

  const selectAllFilteredEq = (filteredList) => {
    // Skip anything under active repair — see the MAINTENANCE lock in the Allocation Hub below.
    setSelectedEqIds(filteredList.filter(x => x.status !== 'MAINTENANCE').map(x => x.id));
  };

  // ─── Fleet Handlers ────────────────────────────────────────────────────────
  const resetFleetForm = () => {
    setEqName('');
    setEqAssetId('');
    setEqAssetIdTouched(false);
    setEqType(assignableScopeTypes[0]);
    setEqOwnership('OWNED');
    setEqLocation('');
    setIsOtherLocation(false);
    setCustomLocationInput('');
    setConfirmedCustomLocation('');
    setEqStatus('ACTIVE');
    setEqNextService('');
    setEqPlateNo('');
    setEqPlateNumberAr('');
    setEqPlateType('Private Transport');
    setEqMajorColor('');
    setEqChassisNo('');
    setEqSequenceNo('');
    setEqModelYear('');
    setEqLicenseIssuedDate('');
    setEqLegalOwnerName('');
    setEqLegalOwnerId700('');
    setEqAuthorizedToName('');
    setEqAuthorizedToId('');
    setEqNeedsTransfer(false);
    setEqPlateLost(false);
    setEqPlateLostDetails('');
    setEqNeedsInsurance(false);
    setEqNeedsMvpi(false);
    setEqNeedsIstimaraRenewal(false);
    setEqEstimatedRenewalCost('');
    setEqPreInspectionWorks('');
    setEqBatterySpec('');
    setEqTrackingType('HOURS');
    setEqCurrentHours('0');
    setEqLastServiceHours('0');
    setEqServiceInterval('250');
    setEqRentalSupplier('');
    setEqRentalRate('');
    setEqRentalPeriod('MONTHLY');
    setEqRentalStartDate('');
    setEqRentalEndDate('');
    setEqCurrentProjectId('');
    setEqInternalDailyRate('');
    setEqIstimaraExpiry('');
    setEqFahasExpiry('');
    setEqInsuranceCompany('');
    setEqInsuranceExpiry('');
    setEqLoadTestExpiry('');
    setEqWarrantyExpiry('');
    setEqWarrantyProvider('');
    setEqFormError('');
    setEqPurchaseCost('');
    setEqPurchaseDate('');
    setEqUsefulLife('');
    setEqSalvageValue('');
    setEditingEq(null);
  };

  const handleOpenAddFleet = () => {
    resetFleetForm();
    // Default to a category THIS module owns -- anything else isn't in the dropdown below, and
    // for a scoped owner the RLS WITH CHECK would reject the insert anyway.
    const defaultCat = assignableScopeTypes[0];
    const nextId = generateEquipmentAssetId(defaultCat, equipment);
    setEqType(defaultCat);
    setEqAssetId(nextId);
    setEqAssetIdTouched(false);
    setShowFleetModal(true);
  };

  const handleOpenEditFleet = (eq) => {
    setEditingEq(eq);
    setEqName(eq.name || '');
    setEqAssetId(eq.asset_id || '');
    setEqAssetIdTouched(true);
    setEqType(eq.type || assignableScopeTypes[0]);
    setEqOwnership(eq.ownership || 'OWNED');
    const loc = eq.location || '';
    setEqLocation(loc);
    if (loc && !assignableLocations.includes(loc)) {
      setIsOtherLocation(true);
      setCustomLocationInput(loc);
      setConfirmedCustomLocation(loc);
    } else {
      setIsOtherLocation(false);
      setCustomLocationInput('');
      setConfirmedCustomLocation('');
    }
    setEqStatus(eq.status || 'ACTIVE');
    setEqNextService(eq.next_service || '');
    setEqPlateNo(eq.plate_number || '');
    setEqPlateNumberAr(eq.plate_number_ar || '');
    setEqPlateType(eq.plate_type || 'Private Transport');
    setEqMajorColor(eq.major_color || '');
    setEqChassisNo(eq.chassis_number || '');
    setEqSequenceNo(eq.sequence_number || '');
    setEqModelYear(eq.model_year ? String(eq.model_year) : '');
    setEqLicenseIssuedDate(eq.license_issued_date || '');
    setEqLegalOwnerName(eq.legal_owner_name || '');
    setEqLegalOwnerId700(eq.legal_owner_id_700 || '');
    const activeAssign = (equipmentPersonAssignments || []).find(a => a.equipment_id === eq?.id && !a.unassigned_at);
    setEqAuthorizedToName(activeAssign?.user_name || (allUsers || []).find(u => u.email === eq?.assigned_to_user_email)?.name || '');
    setEqAuthorizedToId(activeAssign?.driver_iqama_national_id || '');
    setEqNeedsTransfer(Boolean(eq.needs_transfer));
    setEqPlateLost(Boolean(eq.plate_lost));
    setEqPlateLostDetails(eq.plate_lost_details || '');
    setEqNeedsInsurance(Boolean(eq.needs_insurance));
    setEqNeedsMvpi(Boolean(eq.needs_mvpi));
    setEqNeedsIstimaraRenewal(Boolean(eq.needs_istimara_renewal));
    setEqEstimatedRenewalCost(eq.estimated_renewal_cost != null ? String(eq.estimated_renewal_cost) : '');
    setEqPreInspectionWorks(eq.pre_inspection_works || '');
    setEqBatterySpec(eq.battery_spec || '');
    setEqTrackingType(eq.tracking_type || 'HOURS');
    setEqCurrentHours(String(eq.current_hours ?? 0));
    setEqLastServiceHours(String(eq.last_service_hours ?? 0));
    setEqServiceInterval(String(eq.service_interval ?? 250));
    setEqRentalSupplier(eq.rental_supplier || '');
    setEqRentalRate(eq.rental_rate ? String(eq.rental_rate) : '');
    setEqRentalPeriod(eq.rental_period || 'MONTHLY');
    setEqRentalStartDate(eq.rental_start_date || '');
    setEqRentalEndDate(eq.rental_end_date || '');
    setEqCurrentProjectId(eq.current_project_id || '');
    setEqInternalDailyRate(eq.internal_daily_rate != null ? String(eq.internal_daily_rate) : '');
    setEqIstimaraExpiry(eq.istimara_expiry || '');
    setEqFahasExpiry(eq.fahas_expiry || '');
    setEqInsuranceCompany(eq.insurance_company || '');
    setEqInsuranceExpiry(eq.insurance_expiry || '');
    setEqLoadTestExpiry(eq.load_test_expiry || '');
    setEqWarrantyExpiry(eq.warranty_expiry || '');
    setEqWarrantyProvider(eq.warranty_provider || '');
    setEqFormError('');
    setEqPurchaseCost(eq.purchase_cost != null ? String(eq.purchase_cost) : '');
    setEqPurchaseDate(eq.purchase_date || '');
    setEqUsefulLife(eq.useful_life_years != null ? String(eq.useful_life_years) : '');
    setEqSalvageValue(eq.salvage_value != null ? String(eq.salvage_value) : '');
    setShowFleetModal(true);
  };

  const handleSaveFleet = async (e) => {
    e.preventDefault();
    if (isOtherLocation && !confirmedCustomLocation.trim()) {
      setEqFormError('Please enter and confirm the custom location (e.g., Other → Office → Confirm)');
      return;
    }
    if (!eqName.trim() || !eqAssetId.trim() || !eqLocation.trim()) {
      setEqFormError('Please fill in required fields (Asset Name, ID, Location)');
      return;
    }

    if (eqSequenceNo && !/^[0-9]{7,10}$/.test(eqSequenceNo.trim())) {
      setEqFormError('Moroor Sequence Number must be 7 to 10 digits');
      return;
    }
    if (eqLegalOwnerId700 && !/^[0-9]{9,10}$/.test(eqLegalOwnerId700.trim())) {
      setEqFormError('Legal Owner ID / 700 Number must be 9 or 10 digits');
      return;
    }
    if (eqModelYear && (parseInt(eqModelYear, 10) < 1980 || parseInt(eqModelYear, 10) > 2100)) {
      setEqFormError('Model Year must be between 1980 and 2100');
      return;
    }
    if (eqChassisNo && !/^[A-HJ-NPR-Za-hj-npr-z0-9]{6,17}$/.test(eqChassisNo.trim())) {
      setEqFormError('Chassis Number / VIN must be 6 to 17 alphanumeric characters (omitting I, O, Q)');
      return;
    }
    if (eqAuthorizedToId && !/^[0-9]{10}$/.test(eqAuthorizedToId.trim())) {
      setEqFormError('Authorised Driver ID / Iqama must be exactly 10 digits');
      return;
    }

    // Availability invariant: status reflects where the asset actually is, not a free-standing
    // choice. MAINTENANCE is the one real manual state (a repair isn't derivable from location);
    // otherwise status is always recomputed from location — parked at a live project reads as
    // in-use (ACTIVE), anything else (a warehouse, or unrecognized) reads as available (IDLE).
    // Same rule the transfer flow and the Service Log resume-status sync already use, applied
    // here too so editing location by hand can't leave status out of sync with it.
    const trimmedLocation = eqLocation.trim();
    const derivedStatus = eqStatus === 'MAINTENANCE'
      ? 'MAINTENANCE'
      : ((projects || []).some(p => p.name === trimmedLocation) ? 'ACTIVE' : 'IDLE');

    const payload = {
      name: eqName.trim(),
      asset_id: eqAssetId.trim().toUpperCase(),
      type: eqType,
      ownership: eqOwnership,
      location: trimmedLocation,
      status: derivedStatus,
      next_service: eqNextService || new Date(Date.now() + 90 * 86400000).toISOString().split('T')[0],
      plate_number: eqPlateNo.trim().toUpperCase() || null,
      plate_number_ar: eqPlateNumberAr.trim() || null,
      plate_type: eqPlateType || 'Private Transport',
      major_color: eqMajorColor.trim() || null,
      chassis_number: eqChassisNo.trim().toUpperCase() || null,
      sequence_number: eqSequenceNo.trim() || null,
      model_year: eqModelYear ? parseInt(eqModelYear, 10) : null,
      license_issued_date: eqLicenseIssuedDate || null,
      legal_owner_name: eqLegalOwnerName.trim() || null,
      legal_owner_id_700: eqLegalOwnerId700.trim() || null,
      needs_transfer: Boolean(eqNeedsTransfer),
      plate_lost: Boolean(eqPlateLost),
      plate_lost_details: eqPlateLost ? (eqPlateLostDetails.trim() || null) : null,
      needs_insurance: Boolean(eqNeedsInsurance),
      needs_mvpi: Boolean(eqNeedsMvpi),
      needs_istimara_renewal: Boolean(eqNeedsIstimaraRenewal),
      estimated_renewal_cost: eqEstimatedRenewalCost !== '' ? parseFloat(eqEstimatedRenewalCost) : 0,
      pre_inspection_works: eqPreInspectionWorks.trim() || null,
      battery_spec: eqBatterySpec.trim() || null,
      tracking_type: eqTrackingType,
      current_hours: parseFloat(eqCurrentHours) || 0,
      last_service_hours: parseFloat(eqLastServiceHours) || 0,
      service_interval: parseFloat(eqServiceInterval) || 250,
      rental_supplier: eqRentalSupplier.trim(),
      rental_rate: parseFloat(eqRentalRate) || 0,
      rental_period: eqRentalPeriod,
      // Postgres `date` columns reject an empty string outright ("invalid input syntax for type
      // date"), so every optional date field on this form must send null, never '' — a
      // pre-existing gap (rental/compliance dates had the same bug already) that only surfaced
      // now because this was the first edit-and-save of a seed row with blank compliance dates.
      rental_start_date: eqRentalStartDate || null,
      rental_end_date: eqRentalEndDate || null,
      // current_project_id set here is a direct edit, not a logged transfer — fine for initial
      // assignment, but moving a project-assigned asset going forward should go through the
      // Allocation Hub drag/drop or Dispatch flow so ssc_equipment_transfers keeps an accurate
      // day-by-day history for cost-recovery billing's proportional allocation.
      current_project_id: eqCurrentProjectId || null,
      internal_daily_rate: (eqOwnership === 'OWNED' || eqOwnership === 'CO-OWNER' || eqOwnership === 'CO-OWNED') && eqInternalDailyRate !== '' ? parseFloat(eqInternalDailyRate) : null,
      istimara_expiry: eqIstimaraExpiry || null,
      fahas_expiry: eqFahasExpiry || null,
      insurance_company: eqInsuranceCompany.trim(),
      insurance_expiry: eqInsuranceExpiry || null,
      load_test_expiry: eqLoadTestExpiry || null,
      warranty_expiry: eqWarrantyExpiry || null,
      warranty_provider: eqWarrantyProvider.trim(),
      purchase_cost: (eqOwnership === 'OWNED' || eqOwnership === 'CO-OWNER' || eqOwnership === 'CO-OWNED') && eqPurchaseCost !== '' ? parseFloat(eqPurchaseCost) : null,
      purchase_date: (eqOwnership === 'OWNED' || eqOwnership === 'CO-OWNER' || eqOwnership === 'CO-OWNED') ? (eqPurchaseDate || null) : null,
      useful_life_years: (eqOwnership === 'OWNED' || eqOwnership === 'CO-OWNER' || eqOwnership === 'CO-OWNED') && eqUsefulLife !== '' ? parseFloat(eqUsefulLife) : null,
      salvage_value: (eqOwnership === 'OWNED' || eqOwnership === 'CO-OWNER' || eqOwnership === 'CO-OWNED') && eqSalvageValue !== '' ? parseFloat(eqSalvageValue) : 0
    };

    // Detect a fresh transition into MAINTENANCE (not a re-save while already there) so the
    // Service Logs tab gets a matching record instead of the Fleet Register and Service Logs
    // silently disagreeing about why an asset is down.
    const enteringMaintenance = payload.status === 'MAINTENANCE' && (!editingEq || editingEq.status !== 'MAINTENANCE');
    // And the reverse: someone manually pulling the asset OUT of MAINTENANCE from this form
    // (instead of completing its Service Log entry, see handleSaveService) shouldn't leave the
    // auto-created placeholder sitting there forever.
    const leavingMaintenance = editingEq?.status === 'MAINTENANCE' && payload.status !== 'MAINTENANCE';

    let res;
    if (editingEq) {
      res = await updateEquipment(editingEq.id, payload, { awaitConfirmation: true });
    } else {
      res = await createEquipment(payload, { assetIdAutoGenerated: !eqAssetIdTouched });
    }

    if (res.success) {
      if (enteringMaintenance) {
        const targetEqId = editingEq ? editingEq.id : res.data?.id;
        if (targetEqId) {
          // Cost 0 / status 'Pending' is deliberate: this is a placeholder saying "this asset
          // needs service", not a completed job — no cost means createEquipmentMaintenance
          // skips invoice/JV creation, and the real cost + status get filled in later when
          // someone opens this record in the Service tab and logs the actual work.
          await createEquipmentMaintenance({
            equipment_id: targetEqId,
            maintenance_type: 'Preventive Maintenance',
            status: 'Pending',
            cost: 0,
            meter_reading: payload.current_hours,
            scheduled_date: new Date().toISOString().split('T')[0],
            description: `Auto-logged: ${scopeConfig.noun.toLowerCase()} flagged for maintenance via the ${scopeConfig.registerTitle}. Fill in service details once work is scheduled.`
          });
        }
      } else if (leavingMaintenance) {
        // Only ever touches records still at 'Pending' — the exact sentinel this same feature
        // creates. A human-entered 'Scheduled' or 'In Progress' job is real work someone is
        // tracking; auto-closing it just because the status dropdown changed would be the wrong
        // kind of automation, so those are left alone.
        const dangling = (equipmentMaintenance || []).filter(m => m.equipment_id === editingEq.id && m.status === 'Pending');
        for (const m of dangling) {
          await updateEquipmentMaintenance(m.id, {
            status: 'Completed',
            description: `${m.description || ''} (auto-closed: fleet status changed to ${payload.status} outside the Service Log)`.trim()
          });
        }
      }

      if (editingEq && payload.current_hours !== (parseFloat(editingEq.current_hours) || 0)) {
        await syncOpenServiceLogMeters(editingEq.id, payload.current_hours);
      }

      const targetEqId = editingEq ? editingEq.id : res.data?.id;
      if (targetEqId && (eqAuthorizedToName.trim() || eqAuthorizedToId.trim())) {
        await assignEquipmentToPerson(targetEqId, null, {
          userName: eqAuthorizedToName.trim() || 'Duty Driver',
          driverIqamaNationalId: eqAuthorizedToId.trim() || undefined,
          assignedByName: user?.name,
          assignedByEmail: user?.email,
          notes: 'Assigned via Vehicle Profile & Moroor Registration'
        });
      }
      setShowFleetModal(false);
      resetFleetForm();
    } else if (res.duplicateAssetId) {
      // Keep the modal open with their input intact -- the tag is the one field they need to
      // change, and the message names it. Reported as guidance rather than a failure.
      setEqFormError(res.error);
    } else {
      setEqFormError(res.error ? `Failed to save asset: ${res.error}` : 'Failed to save asset. Try again.');
    }
  };

  const handleDeleteFleet = async (id) => {
    const confirm = await showConfirm(`Are you sure you want to delete this ${scopeConfig.noun.toLowerCase()} from the ${scopeConfig.registerTitle}?`);
    if (confirm) {
      const res = await deleteEquipment(id);
      if (res.success) {
        showAlert(`${scopeConfig.noun} removed from the ${scopeConfig.registerTitle}.`);
      } else if (res.blockedByHistory) {
        // Not a failure to report as one -- the database refused on purpose, and the user has a
        // clear next step. Titled separately so it doesn't read like something went wrong.
        showAlert(res.error, `Cannot Delete This ${scopeConfig.noun}`);
      } else {
        showAlert(res.error ? `Failed to delete asset: ${res.error}` : 'Failed to delete asset. Try again.');
      }
    }
  };

  // ── Fixed Asset Depreciation & Disposal ──────────────────────────────────
  const handleRunDepreciation = async () => {
    setDeprRunning(true);
    try {
      const res = await runDepreciation(deprPeriod);
      if (res?.success) {
        const postedCount = res.posted?.length || 0;
        const totalAmount = (res.posted || []).reduce((s, p) => s + (Number(p.depreciation_amount) || 0), 0);
        if (postedCount === 0) {
          showAlert(`No eligible assets to depreciate for ${res.period}. Assets need Purchase Cost, Useful Life, and OWNED status, and must not already have an entry posted for this period.`, 'Nothing to Post');
        } else {
          showAlert(`Posted depreciation for ${postedCount} asset(s) for ${res.period} — total ${formatCurrency(totalAmount)} charged to Depreciation Expense.`, 'Depreciation Posted');
        }
      } else {
        showAlert(res?.error || 'Failed to run depreciation.', 'Error');
      }
    } finally {
      setDeprRunning(false);
    }
  };

  const handleRunCostRecovery = async () => {
    setCrRunning(true);
    try {
      const res = await runEquipmentCostRecovery(crPeriodStart, crPeriodEnd);
      if (res?.success) {
        const postedCount = res.posted?.length || 0;
        const totalAmount = (res.posted || []).reduce((s, p) => s + (Number(p.amount) || 0), 0);
        if (postedCount === 0) {
          showAlert(`No eligible charges for ${crPeriodStart} to ${crPeriodEnd}. Equipment needs a project assignment and an Internal Daily Rate (owned) or Rental Rate (rented), and must not already have a charge posted for this period/project.`, 'Nothing to Post');
        } else {
          showAlert(`Posted ${postedCount} internal equipment charge(s) for ${crPeriodStart} to ${crPeriodEnd} — total ${formatCurrency(totalAmount)} allocated to project job costing.`, 'Charges Posted');
        }
      } else {
        showAlert(res?.error || 'Failed to run equipment cost recovery.', 'Error');
      }
    } finally {
      setCrRunning(false);
    }
  };

  // ── Usage/Date-Triggered Maintenance "Create Work Order" ───────────────────
  const handleCreateWorkOrderFromDue = async (eq) => {
    const reason = eq.maintDueStatus?.triggerReason || (eq.isOverdueHours ? 'hours' : 'date');
    const res = await createMaintenanceFromDueSignal(eq.id, reason);
    if (res?.success) {
      showAlert(`Scheduled a maintenance work order for ${eq.name} (${eq.asset_id || eq.id}).`, 'Work Order Created');
    } else {
      showAlert(res?.error || 'Failed to create work order.', 'Error');
    }
  };

  const openDisposeModal = (eq) => {
    setDisposingEq(eq);
    setDisposeDate(new Date().toISOString().split('T')[0]);
    setDisposeProceeds('');
    setDisposeFormError('');
    setShowDisposeModal(true);
  };

  const closeDisposeModal = () => {
    setShowDisposeModal(false);
    setDisposingEq(null);
    setDisposeProceeds('');
    setDisposeFormError('');
  };

  const handleDisposeSubmit = async (e) => {
    e.preventDefault();
    setDisposeFormError('');
    if (!disposingEq) return;
    const res = await disposeEquipment(disposingEq.id, {
      disposal_date: disposeDate,
      proceeds: disposeProceeds !== '' ? Number(disposeProceeds) : 0
    });
    if (res?.success) {
      closeDisposeModal();
      const glText = res.gainLoss > 0
        ? `a gain of ${formatCurrency(res.gainLoss)}`
        : res.gainLoss < 0
        ? `a loss of ${formatCurrency(Math.abs(res.gainLoss))}`
        : 'no gain or loss';
      showAlert(`Asset "${disposingEq.name}" retired. Net book value was ${formatCurrency(res.bookValue)}, recognizing ${glText} on disposal.`, 'Asset Disposed');
    } else {
      setDisposeFormError(res?.error || 'Failed to dispose of asset.');
    }
  };

  const handleExportFleet = () => {
    const headers = [
      'id', 'name', 'asset_id', 'plate_number', 'plate_number_ar', 'plate_type',
      'major_color', 'type', 'ownership', 'legal_owner_name', 'legal_owner_id_700',
      'sequence_number', 'chassis_number', 'model_year', 'location', 'status',
      'current_hours', 'needs_transfer', 'plate_lost', 'needs_mvpi', 'needs_insurance',
      'needs_istimara_renewal', 'estimated_renewal_cost', 'istimara_expiry',
      'fahas_expiry', 'insurance_expiry'
    ];
    const csv = toCSV(evaluatedEquipment, headers);
    downloadCSV(csv, `ssc_fleet_register_${new Date().toISOString().split('T')[0]}.csv`);
  };

  const handleExportRegularization = () => {
    const headers = [
      'asset_id', 'name', 'plate_number', 'plate_number_ar', 'plate_type',
      'major_color', 'ownership', 'legal_owner_name', 'legal_owner_id_700',
      'sequence_number', 'chassis_number', 'needs_transfer', 'plate_lost',
      'plate_lost_details', 'needs_mvpi', 'needs_insurance', 'needs_istimara_renewal',
      'estimated_renewal_cost', 'pre_inspection_works', 'battery_spec'
    ];
    const csv = toCSV(filteredRegularizationEquipment, headers);
    downloadCSV(csv, `ssc_fleet_regularization_matrix_${new Date().toISOString().split('T')[0]}.csv`);
  };

  const handleOpenServiceForRegularization = (eq) => {
    resetServiceForm();
    setMaintEqId(eq.id);
    setMaintDealerName('Pre-Inspection Garage / Moroor Prep');
    const { selectValue, customValue } = resolveServiceTypeSelection(
      eq.needs_mvpi ? 'MVPI (Fahas) / Safety Inspection' : 'Fleet Regularization Work Order',
      scope === 'fleet' ? 'Oil & Filter Change' : '250-Hour Minor Service'
    );
    setMaintType(selectValue);
    setMaintCustomType(customValue);
    setMaintCost(eq.estimated_renewal_cost ? String(eq.estimated_renewal_cost) : '');
    setMaintFormError('');
    setShowServiceModal(true);
  };

  // Keep open (non-finalized) service logs in sync when the Fleet Register meter changes.
  const syncOpenServiceLogMeters = async (equipmentId, meterVal) => {
    const openStatuses = new Set(['Pending', 'Scheduled', 'In Progress']);
    const openLogs = (equipmentMaintenance || []).filter(
      m => m.equipment_id === equipmentId && openStatuses.has(m.status) && Number(m.meter_reading ?? 0) !== meterVal
    );
    for (const m of openLogs) {
      await updateEquipmentMaintenance(m.id, { meter_reading: meterVal });
    }
  };

  // ─── Quick Hour Meter Update ───────────────────────────────────────────────
  const handleOpenHourMeter = (eq) => {
    setMeterTargetEq(eq);
    setNewMeterReading(String(eq.current_hours ?? 0));
    setShowHourModal(true);
  };

  const handleSaveHourMeter = async (e) => {
    e.preventDefault();
    if (!meterTargetEq) return;
    const val = parseFloat(newMeterReading) || 0;
    // awaitConfirmation so a real write failure is reported instead of the modal closing on an
    // optimistic update that silently rolls back a moment later (the last_meter_update column
    // used to not exist at all, which caused exactly that).
    const res = await updateEquipment(meterTargetEq.id, {
      current_hours: val,
      last_meter_update: new Date().toISOString()
    }, { awaitConfirmation: true });
    setShowHourModal(false);
    if (res?.success) {
      await syncOpenServiceLogMeters(meterTargetEq.id, val);
      const unitLabel = meterTargetEq.tracking_type === 'KM' ? 'KM' : 'Hours';
      showAlert(`Updated running meter for ${meterTargetEq.name} to ${val} ${unitLabel}.`, 'Meter Logged');
    } else {
      showAlert(`Failed to update running meter: ${res?.error || 'unknown error'}. Please try again.`, 'Update Failed');
    }
  };

  // ─── Assign to Person ──────────────────────────────────────────────────────
  const currentAssigneeFor = (eq) => (allUsers || []).find(u => u.email === eq?.assigned_to_user_email) || null;

  const handleOpenAssignPerson = (eq) => {
    const active = (equipmentPersonAssignments || []).find(a => a.equipment_id === eq?.id && !a.unassigned_at);
    setAssignPersonTargetEq(eq);
    setAssignPersonUserEmail('');
    setAssignPersonNotes('');
    setAssignPersonDriverId(active?.driver_iqama_national_id || '');
    setAssignPersonTammRef(active?.tamm_authorization_ref || '');
    setAssignPersonTammExpiry(active?.tamm_authorization_expiry || '');
    setAssignPersonFormError('');
    setShowAssignPersonModal(true);
  };

  const handleAssignPerson = async (e) => {
    e.preventDefault();
    if (!assignPersonTargetEq || !assignPersonUserEmail) {
      setAssignPersonFormError('Select a person to assign this asset to.');
      return;
    }
    if (assignPersonDriverId && !/^[0-9]{10}$/.test(assignPersonDriverId.trim())) {
      setAssignPersonFormError('Driver Iqama / National ID must be exactly 10 digits.');
      return;
    }
    const assignee = (allUsers || []).find(u => u.email === assignPersonUserEmail);
    setAssignPersonSubmitting(true);
    const res = await assignEquipmentToPerson(assignPersonTargetEq.id, assignPersonUserEmail, {
      userName: assignee?.name,
      notes: assignPersonNotes.trim() || undefined,
      assignedByName: user?.name,
      assignedByEmail: user?.email,
      driverIqamaNationalId: assignPersonDriverId.trim() || undefined,
      tammAuthorizationRef: assignPersonTammRef.trim() || undefined,
      tammAuthorizationExpiry: assignPersonTammExpiry || undefined
    });
    setAssignPersonSubmitting(false);
    if (res?.success) {
      setShowAssignPersonModal(false);
      showAlert(`${assignPersonTargetEq.name} assigned to ${assignee?.name || 'selected user'}.`, 'Asset Assigned');
    } else {
      setAssignPersonFormError(res?.error || 'Failed to assign asset. Please try again.');
    }
  };

  const handleUnassignPerson = async (eq) => {
    const confirm = await showConfirm(`Unassign ${eq.name} from ${currentAssigneeFor(eq)?.name || 'the current assignee'}?`);
    if (!confirm) return;
    const res = await unassignEquipmentFromPerson(eq.id, {
      unassignedByName: user?.name,
      unassignedByEmail: user?.email
    });
    if (res?.success) {
      setShowAssignPersonModal(false);
      showAlert(`${eq.name} unassigned.`, 'Asset Unassigned');
    } else {
      showAlert(`Failed to unassign asset: ${res?.error || 'unknown error'}. Please try again.`, 'Update Failed');
    }
  };

  // ─── Digital Document Vault Upload Handlers ────────────────────────────────
  const processVaultFile = (file) => {
    if (!file) return;
    if (file.size > 15 * 1024 * 1024) {
      alert('File size exceeds 15MB limit.');
      return;
    }
    const reader = new FileReader();
    reader.onload = (event) => {
      const dataUrl = event.target.result;
      const isPdf = file.type.includes('pdf') || file.name.toLowerCase().endsWith('.pdf');
      const isImg = file.type.includes('image') || /\.(jpg|jpeg|png|webp)$/i.test(file.name);

      setSelectedVaultFile({
        name: file.name,
        sizeStr: `${(file.size / 1024).toFixed(1)} KB`,
        fileType: isPdf ? 'pdf' : isImg ? 'image' : 'doc',
        dataUrl: dataUrl
      });
      if (!newVaultDocName) {
        setNewVaultDocName(file.name.replace(/\.[^/.]+$/, ''));
      }
    };
    reader.readAsDataURL(file);
  };

  const handleAddVaultDoc = async (e) => {
    e.preventDefault();
    if (!detailAsset || !selectedVaultFile) return;

    const existingVault = detailAsset.doc_vault || {};
    const folderDocs = existingVault[vaultFolder] || [];
    const newDoc = {
      id: `doc-${Date.now()}`,
      name: newVaultDocName || `${vaultFolder} Certificate`,
      url: selectedVaultFile.dataUrl,
      fileType: selectedVaultFile.fileType,
      fileSize: selectedVaultFile.sizeStr,
      uploadedAt: new Date().toISOString().split('T')[0]
    };

    const updatedVault = {
      ...existingVault,
      [vaultFolder]: [...folderDocs, newDoc]
    };

    // awaitConfirmation + only apply the local detailAsset update on real success: detailAsset is
    // a separate copy from the main `equipment` state, so it doesn't share updateEquipment's own
    // rollback -- without this, a failed write (doc_vault didn't exist as a column at all until
    // this was fixed) would show the certificate as uploaded here indefinitely while it silently
    // never reached the database, i.e. reopening this asset later would show it missing.
    const res = await updateEquipment(detailAsset.id, { doc_vault: updatedVault }, { awaitConfirmation: true });
    if (res?.success) {
      setDetailAsset(prev => ({ ...prev, doc_vault: updatedVault }));
      setNewVaultDocName('');
      setSelectedVaultFile(null);
      if (fileInputRef.current) fileInputRef.current.value = '';
      showAlert(`Uploaded certificate to ${vaultFolder} folder.`, 'Vault Updated');
    } else {
      showAlert(`Failed to upload certificate: ${res?.error || 'unknown error'}. Please try again.`, 'Upload Failed');
    }
  };

  const handleDeleteVaultDoc = async (fileId) => {
    if (!detailAsset) return;
    const existingVault = detailAsset.doc_vault || {};
    const folderDocs = existingVault[vaultFolder] || [];
    const updatedDocs = folderDocs.filter(d => d.id !== fileId);

    const updatedVault = {
      ...existingVault,
      [vaultFolder]: updatedDocs
    };

    const res = await updateEquipment(detailAsset.id, { doc_vault: updatedVault }, { awaitConfirmation: true });
    if (res?.success) {
      setDetailAsset(prev => ({ ...prev, doc_vault: updatedVault }));
    } else {
      showAlert(`Failed to delete certificate: ${res?.error || 'unknown error'}. Please try again.`, 'Delete Failed');
    }
  };

  // ─── Service Logs Handlers ─────────────────────────────────────────────────
  const resetServiceForm = () => {
    const today = new Date().toISOString().split('T')[0];
    setMaintEqId(visibleEquipment?.[0]?.id || '');
    setMaintType(scope === 'fleet' ? 'Oil & Filter Change' : '250-Hour Minor Service');
    setMaintCustomType('');
    setMaintDescription('');
    setMaintDate(today);
    setMaintStatus('Scheduled');
    setMaintCost('');
    setMaintServiceItems([]);
    setShowAddItemMenu(false);
    setShowDealerTaxDetails(false);
    setMaintDealerName('');
    setMaintWorkshopWorkDone('');
    setShowSecondWorkshop(false);
    setMaintSecondDealerName('');
    setMaintSecondWorkshopWorkDone('');
    setMaintDealerVat('');
    setMaintDealerCr('');
    setMaintDealerPhone('');
    setMaintDealerAddress('');
    setMaintInvoiceNo('');
    setMaintBillItems([createEmptyBillItem(1)]);
    setMaintDiscount('0');
    setMaintTaxRate('15');
    setMaintZatcaQr('');
    setMaintQrNotice('');
    setMaintFormError('');
    setEditingMaint(null);
  };

  const handleOpenAddService = () => {
    resetServiceForm();
    setShowServiceModal(true);
  };

  const handleOpenEditService = (m) => {
    setEditingMaint(m);
    setMaintEqId(m.equipment_id || '');
    const { selectValue, customValue } = resolveServiceTypeSelection(
      m.service_type || m.maintenance_type || '',
      scope === 'fleet' ? 'Oil & Filter Change' : '250-Hour Minor Service'
    );
    setMaintType(selectValue);
    setMaintCustomType(customValue);
    setMaintDescription(m.description || '');
    setMaintDate(m.invoice_date || m.date || '');
    setMaintStatus(m.status || 'Scheduled');
    setMaintCost(m.cost != null ? String(m.cost) : '');
    setMaintServiceItems(hydrateServiceItemsFromRecord(m));

    const hasTaxMeta = Boolean(m.dealer_vat || m.dealer_cr || m.dealer_phone || m.dealer_address || m.zatca_qr_raw);
    setShowDealerTaxDetails(hasTaxMeta);
    setMaintDealerName(m.dealer_name || m.service_provider || m.tech_name || '');
    setMaintWorkshopWorkDone(m.workshop_work_done || '');
    const hasSecond = Boolean(String(m.secondary_dealer_name || '').trim());
    setShowSecondWorkshop(hasSecond);
    setMaintSecondDealerName(m.secondary_dealer_name || '');
    setMaintSecondWorkshopWorkDone(m.secondary_workshop_work_done || '');
    setMaintDealerVat(m.dealer_vat || '');
    setMaintDealerCr(m.dealer_cr || '');
    setMaintDealerPhone(m.dealer_phone || '');
    setMaintDealerAddress(m.dealer_address || '');
    setMaintInvoiceNo(m.invoice_no || '');
    const existingLines = normalizeBillItems(m.bill_items || [], m.tax_rate);
    setMaintBillItems(
      existingLines.length > 0
        ? existingLines.map((it) => ({
            ...it,
            qty: String(it.qty),
            unit_price: String(it.unit_price),
            tax_rate: String(it.tax_rate)
          }))
        : [createEmptyBillItem(1, m.tax_rate != null ? m.tax_rate : 15)]
    );
    setMaintDiscount(m.discount_amount != null ? String(m.discount_amount) : '0');
    setMaintTaxRate(m.tax_rate != null ? String(m.tax_rate) : '15');
    setMaintZatcaQr(m.zatca_qr_raw || '');
    setMaintQrNotice('');
    setMaintFormError('');
    setShowServiceModal(true);
  };

  const handleSelectSavedWorkshop = (nameValue) => {
    setMaintDealerName(nameValue);
    const match = savedWorkshops.find(
      (w) => w.dealer_name.toLowerCase() === String(nameValue || '').trim().toLowerCase()
    );
    if (match) {
      if (match.dealer_vat && !maintDealerVat) setMaintDealerVat(match.dealer_vat);
      if (match.dealer_cr && !maintDealerCr) setMaintDealerCr(match.dealer_cr);
      if (match.dealer_phone && !maintDealerPhone) setMaintDealerPhone(match.dealer_phone);
      if (match.dealer_address && !maintDealerAddress) setMaintDealerAddress(match.dealer_address);
      if (match.dealer_vat || match.dealer_cr || match.dealer_phone || match.dealer_address) {
        setShowDealerTaxDetails(true);
      }
    }
  };

  const handleAddBillLine = () => {
    setMaintBillItems((prev) => [...prev, createEmptyBillItem(prev.length + 1, maintTaxRate)]);
  };

  const handleUpdateBillLine = (lineId, field, value) => {
    setMaintBillItems((prev) =>
      prev.map((line) => (line.id === lineId ? { ...line, [field]: value } : line))
    );
  };

  const handleRemoveBillLine = (lineId) => {
    setMaintBillItems((prev) => {
      const next = prev.filter((line) => line.id !== lineId);
      return next.length > 0 ? next : [createEmptyBillItem(1, maintTaxRate)];
    });
  };

  const handleApplyZatcaQr = () => {
    const parsed = parseDealerZatcaQr(maintZatcaQr);
    if (!parsed.success) {
      setMaintQrNotice(parsed.error || 'Invalid ZATCA QR Base64 payload.');
      return;
    }
    if (parsed.dealer_name) setMaintDealerName(parsed.dealer_name);
    if (parsed.dealer_vat) setMaintDealerVat(parsed.dealer_vat);
    if (parsed.invoice_date) {
      setMaintDate(parsed.invoice_date);
    }
    if (!editingMaintFinancialLocked && billTotals.items.length === 0 && parsed.gross_total != null) {
      setMaintCost(String(parsed.gross_total));
      if (parsed.vat_amount != null) {
        setMaintTaxRate(parsed.vat_amount === 0 ? '0' : '15');
      }
    }
    setShowDealerTaxDetails(true);
    setMaintQrNotice(
      `Decoded QR: ${parsed.dealer_name || 'Workshop'}${parsed.dealer_vat ? ` • VAT ${parsed.dealer_vat}` : ''}${parsed.gross_total != null ? ` • Total SAR ${fmtMoney(parsed.gross_total)}` : ''}`
    );
  };

  const handleAddServiceItem = (categoryKey) => {
    setMaintServiceItems((prev) => [...prev, createEmptyServiceItem(categoryKey)]);
  };

  const handleUpdateServiceItem = (itemId, field, value) => {
    setMaintServiceItems((prev) =>
      prev.map((item) => (item.id === itemId ? { ...item, [field]: value } : item))
    );
  };

  const handleRemoveServiceItem = (itemId) => {
    setMaintServiceItems((prev) => prev.filter((item) => item.id !== itemId));
  };

  const handleSaveService = async (e) => {
    e.preventDefault();
    const resolvedServiceType = resolveFinalServiceType(maintType, maintCustomType);
    const effectiveWorkshop = maintDealerName.trim();
    const effectiveDate = maintDate.trim();
    const hasBillItems = billTotals.items.length > 0;
    const effectiveCost = hasBillItems ? billTotals.gross_total : roundHalalas(parseFloat(maintCost) || 0);

    if (!maintEqId || !effectiveWorkshop || !resolvedServiceType || !effectiveDate) {
      setMaintFormError('Please fill in all required fields (Vehicle/Asset, Workshop/Technician, Service Type, and Date).');
      return;
    }

    const matchedEq = (visibleEquipment || []).find(eq => eq.id === maintEqId);
    if (!matchedEq) {
      setMaintFormError('Selected equipment not found');
      return;
    }

    const costVal = editingMaintFinancialLocked
      ? (Number(editingMaint?.cost) || 0)
      : effectiveCost;

    if (!editingMaintFinancialLocked && costVal > EQUIPMENT_COST_SANITY_THRESHOLD) {
      const confirmedHighCost = await showConfirm(
        `${formatCurrency(costVal)} is unusually high for a single maintenance job. Double-check the amount -- an extra digit here will corrupt company-wide financial totals. Proceed with this cost as entered?`,
        'Confirm Unusually High Cost'
      );
      if (!confirmedHighCost) return;
    }

    const taxRateVal = hasBillItems
      ? billTotals.tax_rate
      : (Number(maintTaxRate) === 0 ? 0 : 15);
    const netMaint = hasBillItems
      ? billTotals.net_after_discount
      : roundHalalas(costVal / (1 + taxRateVal / 100));
    const vatMaint = hasBillItems
      ? billTotals.vat_amount
      : roundHalalas(costVal - netMaint);
    const inferredEntryMode = (hasBillItems || maintInvoiceNo.trim() || maintDealerVat.trim())
      ? MAINT_ENTRY_MODES.DEALER_BILL
      : MAINT_ENTRY_MODES.QUICK;
    const meterVal = editingMaint?.meter_reading != null
      ? Number(editingMaint.meter_reading) || 0
      : (matchedEq.current_hours || 0);
    const {
      service_items,
      battery_tracking,
      brake_pads_tracking,
      oil_service_tracking,
      oilNextDue
    } = buildComponentTrackingPayloads(maintServiceItems);

    const payload = {
      equipment_id: maintEqId,
      equipment_name: matchedEq.name,
      tech_name: effectiveWorkshop,
      service_provider: effectiveWorkshop,
      service_type: resolvedServiceType,
      maintenance_type: resolvedServiceType,
      description: maintDescription.trim() || `${resolvedServiceType} for asset ${matchedEq.asset_id || matchedEq.name}`,
      date: effectiveDate,
      status: maintStatus,
      meter_reading: meterVal,
      service_items,
      battery_tracking,
      brake_pads_tracking,
      oil_service_tracking,
      dealer_name: maintDealerName.trim(),
      workshop_work_done: maintWorkshopWorkDone.trim() || null,
      secondary_dealer_name: showSecondWorkshop ? (maintSecondDealerName.trim() || null) : null,
      secondary_workshop_work_done: (showSecondWorkshop && maintSecondDealerName.trim())
        ? (maintSecondWorkshopWorkDone.trim() || null)
        : null,
      dealer_vat: maintDealerVat.trim(),
      dealer_cr: maintDealerCr.trim(),
      dealer_phone: maintDealerPhone.trim(),
      dealer_address: maintDealerAddress.trim(),
      zatca_qr_raw: maintZatcaQr.trim() || null,
      ...(!editingMaintFinancialLocked
        ? {
            entry_mode: inferredEntryMode,
            cost: costVal,
            net_amount: netMaint,
            tax_rate: taxRateVal,
            vat_amount: vatMaint,
            gross_total: costVal,
            amount: costVal,
            invoice_no: maintInvoiceNo.trim() || null,
            invoice_date: maintInvoiceNo.trim() ? effectiveDate : null,
            subtotal_amount: hasBillItems ? billTotals.subtotal_amount : netMaint,
            discount_amount: hasBillItems ? billTotals.discount_amount : 0,
            net_after_discount: netMaint,
            bill_items: hasBillItems ? billTotals.items : []
          }
        : {})
    };

    let res;
    if (editingMaint) {
      res = await updateEquipmentMaintenance(editingMaint.id, payload);
    } else {
      res = await createEquipmentMaintenance(payload);
    }
    if (!res?.success) {
      setMaintFormError(res?.message || res?.error || 'Failed to save service log.');
      return;
    }

    // The status actually persisted, not necessarily what the dropdown said: createEquipmentMaintenance
    // force-overrides a brand-new record to 'Pending Approval' when cost clears the governance
    // threshold, regardless of what was selected here (updateEquipmentMaintenance has no such
    // override, so an edit's persisted status always matches the dropdown).
    const actualStatus = res?.data?.status || maintStatus;

    // Update equipment last service hours and component thresholds if completed
    if (actualStatus === 'Completed' || actualStatus === 'Approved') {
      const updates = {
        last_service_hours: meterVal,
        current_hours: Math.max(matchedEq.current_hours || 0, meterVal)
      };
      const cleanedNextDue = String(oilNextDue || '').replace(/,/g, '');
      if (cleanedNextDue && !isNaN(parseFloat(cleanedNextDue))) {
        const nextDueNum = parseFloat(cleanedNextDue);
        updates.next_service_hours = nextDueNum > meterVal ? nextDueNum : meterVal + nextDueNum;
      }
      await updateEquipment(matchedEq.id, updates);
    }

    // Reverse of the Fleet-status-flip: finishing the actual repair should resume fleet status,
    // not leave the asset stuck at MAINTENANCE forever. Only 'Completed' counts as "the work is
    // actually done" — 'Approved' just means governance cleared it to proceed, the job itself
    // may still be in progress (and a high-cost record that got force-routed to 'Pending
    // Approval' definitely isn't done). Guarded on the equipment's status *before* this save, so
    // it's a no-op on every later re-save once it's already resumed. Resume target mirrors the
    // same rule the transfer flow uses: parked at a live project reads as in-use (ACTIVE),
    // anywhere else (a warehouse, or nothing recognized) reads as available (IDLE).
    if (actualStatus === 'Completed' && matchedEq.status === 'MAINTENANCE') {
      const isAtProject = (projects || []).some(p => p.name === matchedEq.location);
      await updateEquipment(matchedEq.id, { status: isAtProject ? 'ACTIVE' : 'IDLE' });
    }

    // The other half of the loop: work actually starting should pull the asset out of service
    // (and lock it in the Allocation Hub) without someone having to separately go flip it in the
    // Fleet Register. Deliberately only 'In Progress' — not 'Scheduled' (that's just a future
    // date, the truck may still be working until then) and not 'Pending Approval' (finance
    // hasn't signed off yet, the wrench hasn't touched it).
    if (actualStatus === 'In Progress' && matchedEq.status !== 'MAINTENANCE') {
      await updateEquipment(matchedEq.id, { status: 'MAINTENANCE' });
    }

    if (res.success) {
      setShowServiceModal(false);
      resetServiceForm();
      if (res.financialSyncFailed) {
        showAlert(
          `Maintenance logged successfully, but the linked invoice or journal entry could not be created automatically (${res.financialSyncError || 'unknown error'}). Please ask Finance to reconcile record: ${res.data?.id || editingMaint?.id || '—'}.`,
          'Financial Sync Warning'
        );
      }
    } else {
      setMaintFormError('Failed to save service log.');
    }
  };

  const handleDeleteService = async (id) => {
    const confirm = await showConfirm('Are you sure you want to delete this maintenance entry?');
    if (confirm) {
      const res = await deleteEquipmentMaintenance(id);
      if (res && res.success === false) {
        showAlert(res.error || 'Failed to delete maintenance entry.', 'Delete Failed');
      }
    }
  };

  // ─── Fuel Handlers ─────────────────────────────────────────────────────────
  const resetFuelForm = () => {
    setFuelEqId(visibleEquipment?.[0]?.id || '');
    setFuelVolume('');
    setFuelCost('');
    setFuelLocation('');
    setFuelOperator('');
    setFuelMeterReading('');
    setFuelFormError('');
    setEditingFuel(null);
  };

  const handleOpenAddFuel = () => {
    resetFuelForm();
    const now = new Date();
    const localStr = new Date(now.getTime() - now.getTimezoneOffset() * 60000)
      .toISOString()
      .slice(0, 16);
    setFuelTime(localStr);
    setShowFuelModal(true);
  };

  const handleOpenEditFuel = (f) => {
    setEditingFuel(f);
    setFuelEqId(f.equipment_id || '');
    setFuelVolume(f.volume != null ? String(f.volume) : '');
    setFuelCost(f.cost != null ? String(f.cost) : '');
    setFuelLocation(f.location || '');
    setFuelOperator(f.operator || '');
    setFuelTime(f.time ? f.time.replace(' ', 'T') : '');
    setFuelMeterReading(f.meter_reading != null ? String(f.meter_reading) : '');
    setFuelFormError('');
    setShowFuelModal(true);
  };

  const handleSaveFuel = async (e) => {
    e.preventDefault();
    if (!fuelEqId || !fuelVolume.trim() || !fuelCost.trim() || !fuelLocation.trim() || !fuelOperator.trim() || !fuelTime.trim()) {
      setFuelFormError('Please fill in all required fields');
      return;
    }

    const matchedEq = (visibleEquipment || []).find(eq => eq.id === fuelEqId);
    if (!matchedEq) {
      setFuelFormError('Selected equipment not found');
      return;
    }

    const formattedTime = fuelTime.replace('T', ' ');
    const fuelCostVal = parseFloat(fuelCost) || 0;

    if (fuelCostVal > EQUIPMENT_COST_SANITY_THRESHOLD) {
      const confirmedHighCost = await showConfirm(
        `${formatCurrency(fuelCostVal)} is unusually high for a single fuel refill. Double-check the amount -- fuel entries post as PAID immediately with no approval step, and an extra digit here will corrupt company-wide financial totals. Proceed with this cost as entered?`,
        'Confirm Unusually High Cost'
      );
      if (!confirmedHighCost) return;
    }

    const netFuel = roundHalalas(fuelCostVal / 1.15);
    const vatFuel = roundHalalas(fuelCostVal - netFuel);
    const meterVal = parseFloat(fuelMeterReading) || 0;

    const payload = {
      equipment_id: fuelEqId,
      equipment_name: matchedEq.name,
      volume: parseFloat(fuelVolume) || 0,
      cost: fuelCostVal,
      net_amount: netFuel,
      tax_rate: 15,
      vat_amount: vatFuel,
      gross_total: fuelCostVal,
      amount: fuelCostVal,
      location: fuelLocation.trim(),
      operator: fuelOperator.trim(),
      time: formattedTime,
      meter_reading: meterVal
    };

    let res;
    if (editingFuel) {
      res = await updateEquipmentFuel(editingFuel.id, payload);
    } else {
      res = await createEquipmentFuel(payload);
    }

    if (res.success) {
      // Update equipment running hours only after the fuel log actually saved
      if (meterVal > (matchedEq.current_hours || 0)) {
        await updateEquipment(matchedEq.id, { current_hours: meterVal });
        await syncOpenServiceLogMeters(matchedEq.id, meterVal);
      }
      setShowFuelModal(false);
      resetFuelForm();
      if (res.financialSyncFailed) {
        showAlert(
          `Fuel log saved successfully, but the linked invoice or journal entry could not be created automatically (${res.financialSyncError || 'unknown error'}). Please ask Finance to reconcile fuel record for: ${payload?.equipment_name || '—'} on ${payload?.time?.split(' ')[0] || '—'}.`,
          'Financial Sync Warning'
        );
      }
    } else {
      setFuelFormError('Failed to save fuel log.');
    }
  };

  const handleDeleteFuel = async (id) => {
    const confirm = await showConfirm('Are you sure you want to delete this fuel usage log entry?');
    if (confirm) {
      const res = await deleteEquipmentFuel(id);
      if (res && res.success === false) {
        showAlert(res.error || 'Failed to delete fuel log entry.', 'Delete Failed');
      }
    }
  };

  // ─── Manual Dispatch Modal Handler ─────────────────────────────────────────
  const handleOpenDispatchModal = () => {
    if (selectedEqIds.length === 0) {
      showAlert('Please select one or more equipment items on the left first.', 'Select Equipment');
      return;
    }
    setDispatchFrom(warehouses[0] || 'Riyadh Central Warehouse');
    setDispatchTo((projects && projects[0]?.name) || 'Riyadh Metro Site');
    setDispatchDriverName('');
    setDispatchDriverId('');
    setDispatchVehicle('Lowbed Trailer SSC-902');
    setDispatchNotes('Scheduled Site Mobilization & Deployment');
    setShowDispatchModal(true);
  };

  const handleConfirmDispatch = async (e) => {
    e.preventDefault();
    if (!dispatchTo || !dispatchDriverName.trim()) {
      showAlert('Please fill in Destination Site and Driver Name.', 'Missing Information');
      return;
    }
    if (dispatchDriverId.trim() && !/^[0-9]{10}$/.test(dispatchDriverId.trim())) {
      showAlert('Driver Iqama / National ID must be exactly 10 digits.', 'Invalid Driver ID');
      return;
    }

    // Check statutory registration status for dispatched assets
    const todayStr = new Date().toISOString().split('T')[0];
    const statutoryWarnings = [];
    for (const eqId of selectedEqIds) {
      const eq = (visibleEquipment || []).find(x => x.id === eqId);
      if (!eq) continue;
      if (eq.istimara_expiry && eq.istimara_expiry < todayStr) {
        statutoryWarnings.push(`${eq.name} (${eq.asset_id}): Istimara expired on ${eq.istimara_expiry}`);
      } else if (eq.fahas_expiry && eq.fahas_expiry < todayStr) {
        statutoryWarnings.push(`${eq.name} (${eq.asset_id}): MVPI Fahas expired on ${eq.fahas_expiry}`);
      }
    }
    if (statutoryWarnings.length > 0) {
      const proceed = window.confirm(
        `STATUTORY MOROOR WARNING:\n\nThe following asset(s) have expired Saudi road documents:\n\n${statutoryWarnings.join('\n')}\n\nTransit on public highways without valid Istimara/Fahas may result in vehicle impoundment or Moroor fines. Proceed with Gate Pass issuance?`
      );
      if (!proceed) return;
    }

    // Destination select offers every project (any status) plus every warehouse — a name match
    // against the live projects list is enough to classify it for the ACTIVE/IDLE status flip.
    const destinationType = (projects || []).some(p => p.name === dispatchTo) ? 'PROJECT' : 'WAREHOUSE';
    const dispatchTargetProject = destinationType === 'PROJECT' ? (projects || []).find(p => p.name === dispatchTo) : null;

    let count = 0;
    let failCount = 0;
    let locationFailCount = 0;
    let lockedCount = 0;
    for (const eqId of selectedEqIds) {
      const eq = (visibleEquipment || []).find(x => x.id === eqId);
      if (!eq) continue;
      // Defense in depth — see the matching check in handleDrop.
      if (eq.status === 'MAINTENANCE') { lockedCount++; continue; }

      const res = await createEquipmentTransfer({
        equipment_id: eq.id,
        equipment_name: eq.name,
        asset_id: eq.asset_id,
        from_location: dispatchFrom || eq.location,
        to_location: dispatchTo,
        destination_type: destinationType,
        project_id: dispatchTargetProject?.id || null,
        transferred_by_name: user?.name || 'Logistics Officer',
        transferred_by_email: user?.email || '',
        driver_name: dispatchDriverName.trim(),
        driver_id: dispatchDriverId.trim(),
        transport_vehicle: dispatchVehicle.trim(),
        notes: dispatchNotes.trim()
      });
      if (res?.success) {
        count++;
        if (res.locationUpdateFailed) locationFailCount++;
      } else {
        failCount++;
      }
    }

    setShowDispatchModal(false);
    setSelectedEqIds([]);
    const lockedSuffix = lockedCount > 0 ? ` (${lockedCount} asset(s) skipped — under maintenance)` : '';
    if (locationFailCount > 0) {
      showAlert(`Gate pass generated for ${count} asset(s), but ${locationFailCount} of them failed to actually move — the asset record reverted to its previous location and status. Check with IT/Finance before relying on this register for these assets.${lockedSuffix}`, 'Transfer Recorded, Location Not Updated');
    } else if (failCount === 0 && count > 0) {
      showAlert(`Dispatched ${count} machinery asset(s) to "${dispatchTo}" with Gate Pass clearance generated.${lockedSuffix}`, 'Mobilization Dispatched');
    } else if (count === 0 && lockedCount > 0) {
      showAlert(`${lockedCount} asset(s) are under maintenance and can't be dispatched until their Service Log entry is marked Completed.`, 'Locked for Maintenance');
    } else {
      showAlert(`Dispatched ${count} of ${count + failCount} asset(s) to "${dispatchTo}". ${failCount} failed — check the assets and try again.${lockedSuffix}`, 'Partial Dispatch');
    }
  };

  // ─── Traffic Violations Handlers ───────────────────────────────────────────
  const resetViolationForm = () => {
    setEditingViolation(null);
    setViolEqId(visibleEquipment[0]?.id || '');
    setViolNumber('');
    setViolDate(new Date().toISOString().split('T')[0]);
    setViolType('Speeding');
    setViolLocation('');
    setViolFine('');
    setViolDriverName('');
    setViolDriverIqama('');
    setViolPaymentStatus('UNPAID');
    setViolPaymentRef('');
    setViolDeductionMonth(new Date().toISOString().slice(0, 7));
    setViolNotes('');
    setViolFormError('');
  };

  const handleOpenAddViolation = (prefillEq = null) => {
    resetViolationForm();
    if (prefillEq) {
      setViolEqId(prefillEq.id);
      const activeAssign = (equipmentPersonAssignments || []).find(a => a.equipment_id === prefillEq.id && !a.unassigned_at);
      if (activeAssign) {
        setViolDriverName(activeAssign.user_name || '');
        setViolDriverIqama(activeAssign.driver_iqama_national_id || '');
      } else if (prefillEq.authorized_to_name) {
        setViolDriverName(prefillEq.authorized_to_name);
        setViolDriverIqama(prefillEq.authorized_to_id || '');
      }
    }
    setShowViolationModal(true);
  };

  const handleOpenEditViolation = (v) => {
    setEditingViolation(v);
    setViolEqId(v.equipment_id || '');
    setViolNumber(v.violation_number || '');
    setViolDate(v.violation_date ? v.violation_date.split('T')[0] : '');
    setViolType(cleanViolationType(v.violation_type || 'Speeding'));
    setViolLocation(v.location || '');
    setViolFine(v.fine_amount != null ? String(v.fine_amount) : '');
    setViolDriverName(v.violator_name || '');
    setViolDriverIqama(v.violator_iqama || '');
    setViolPaymentStatus(v.payment_status || 'UNPAID');
    setViolPaymentRef(v.payment_reference || '');
    setViolDeductionMonth(v.payroll_deduction_month || new Date().toISOString().slice(0, 7));
    setViolNotes(v.notes || '');
    setViolFormError('');
    setShowViolationModal(true);
  };

  const handleSaveViolation = async (e) => {
    e.preventDefault();
    if (!violEqId || !violNumber.trim() || !violFine) {
      setViolFormError('Please select a vehicle and enter the violation ticket number and fine amount.');
      return;
    }
    const fineVal = parseFloat(violFine) || 0;
    if (fineVal <= 0) {
      setViolFormError('Fine amount must be greater than zero.');
      return;
    }
    if (violDriverIqama.trim() && !/^[0-9]{10}$/.test(violDriverIqama.trim())) {
      setViolFormError('Driver Iqama / National ID must be exactly 10 digits.');
      return;
    }

    const matchedEq = (visibleEquipment || []).find(eq => eq.id === violEqId);
    const payload = {
      equipment_id: violEqId,
      equipment_name: matchedEq?.name || 'Vehicle',
      asset_id: matchedEq?.asset_id || null,
      plate_number: matchedEq?.plate_number || null,
      violation_number: violNumber.trim(),
      violation_date: violDate ? new Date(violDate).toISOString() : new Date().toISOString(),
      violation_type: violType,
      location: violLocation.trim(),
      fine_amount: fineVal,
      violator_name: violDriverName.trim(),
      violator_iqama: violDriverIqama.trim() || null,
      payment_status: violPaymentStatus,
      payment_reference: violPaymentRef.trim() || null,
      payroll_deduction_month: violPaymentStatus === 'DEDUCTED_FROM_PAYROLL' ? violDeductionMonth : null,
      notes: violNotes.trim()
    };

    let res;
    if (editingViolation) {
      res = await updateTrafficViolation(editingViolation.id, payload);
    } else {
      res = await createTrafficViolation(payload);
    }

    if (res?.success) {
      setShowViolationModal(false);
      resetViolationForm();
      showAlert(
        `Traffic violation #${payload.violation_number} (${formatCurrency(payload.fine_amount)}) saved successfully.`,
        'Traffic Violation Logged'
      );
    } else {
      setViolFormError(res?.error || 'Failed to save traffic violation');
    }
  };

  const handleOpenSettle = (v) => {
    setSettlingViolation(v);
    setSettleMethod(v.payment_status === 'UNPAID' ? 'DEDUCTED_FROM_PAYROLL' : v.payment_status);
    setSettleRef(v.payment_reference || '');
    setSettleMonth(v.payroll_deduction_month || new Date().toISOString().slice(0, 7));
    setShowSettleModal(true);
  };

  const handleSaveSettle = async (e) => {
    e.preventDefault();
    if (!settlingViolation) return;
    const res = await settleTrafficViolation(settlingViolation.id, {
      payment_status: settleMethod,
      payment_reference: settleRef.trim(),
      payroll_deduction_month: settleMethod === 'DEDUCTED_FROM_PAYROLL' ? settleMonth : null
    });
    if (res?.success) {
      setShowSettleModal(false);
      setSettlingViolation(null);
      showAlert(`Violation #${settlingViolation.violation_number} updated to ${settleMethod}.`, 'Settlement Recorded');
    } else {
      showAlert(res?.error || 'Failed to record violation settlement.', 'Settlement Failed');
    }
  };

  const handleDeleteViolation = async (v) => {
    const confirm = await showConfirm(`Delete traffic violation #${v.violation_number} (${formatCurrency(v.fine_amount)})?`, 'Confirm Delete');
    if (confirm) {
      const res = await deleteTrafficViolation(v.id);
      if (res && !res.success) {
        showAlert(res.error || 'Failed to delete traffic violation.', 'Delete Failed');
      }
    }
  };

  // ─── Vehicle Custody Handover Handlers ─────────────────────────────────────
  const resetCustodyForm = () => {
    setCustEqId(visibleEquipment[0]?.id || '');
    setCustType('HANDOVER');
    setCustDate(new Date().toISOString().split('T')[0]);
    setCustDispatcherName(user?.name || 'Fleet Dispatcher');
    setCustRecipientName('');
    setCustRecipientIqama('');
    setCustRecipientRole('Duty Driver');
    setCustProjectName('');
    setCustOdometer('');
    setCustFuelLevel('FULL');
    setCustSpareTire(true);
    setCustToolsJack(true);
    setCustFireExtinguisher(true);
    setCustFirstAid(true);
    setCustCleanliness('Clean');
    setCustBodyNotes('');
    setCustAck(true);
    setCustNotes('');
    setCustFormError('');
  };

  const handleOpenCustody = (prefillEq = null) => {
    resetCustodyForm();
    if (prefillEq) {
      setCustEqId(prefillEq.id);
      setCustOdometer(prefillEq.current_hours != null ? String(prefillEq.current_hours) : '');
      const activeAssign = (equipmentPersonAssignments || []).find(a => a.equipment_id === prefillEq.id && !a.unassigned_at);
      if (activeAssign) {
        setCustRecipientName(activeAssign.user_name || '');
        setCustRecipientIqama(activeAssign.driver_iqama_national_id || '');
      } else if (prefillEq.authorized_to_name) {
        setCustRecipientName(prefillEq.authorized_to_name);
        setCustRecipientIqama(prefillEq.authorized_to_id || '');
      }
      setCustProjectName(prefillEq.location || '');
    }
    setShowCustodyModal(true);
  };

  const handleSaveCustody = async (e) => {
    e.preventDefault();
    if (!custEqId || !custRecipientName.trim() || !custRecipientIqama.trim() || !custOdometer) {
      setCustFormError('Please fill in vehicle, recipient name, 10-digit Iqama, and odometer KM reading.');
      return;
    }
    if (!/^[0-9]{10}$/.test(custRecipientIqama.trim())) {
      setCustFormError('Recipient Iqama / National ID must be exactly 10 digits.');
      return;
    }
    if (!custAck) {
      setCustFormError('Please check the digital acknowledgment checkbox to certify condition verification.');
      return;
    }

    const matchedEq = (visibleEquipment || []).find(eq => eq.id === custEqId);
    const payload = {
      equipment_id: custEqId,
      equipment_name: matchedEq?.name || 'Vehicle',
      asset_id: matchedEq?.asset_id || null,
      plate_number: matchedEq?.plate_number || null,
      handover_type: custType,
      handover_date: custDate ? new Date(custDate).toISOString() : new Date().toISOString(),
      dispatcher_name: custDispatcherName.trim(),
      dispatcher_email: user?.email || null,
      recipient_name: custRecipientName.trim(),
      recipient_iqama: custRecipientIqama.trim(),
      recipient_role: custRecipientRole,
      project_name: custProjectName.trim(),
      odometer_km: parseFloat(custOdometer) || 0,
      fuel_level: custFuelLevel,
      spare_tire: custSpareTire,
      tools_and_jack: custToolsJack,
      fire_extinguisher: custFireExtinguisher,
      first_aid_kit: custFirstAid,
      cleanliness_status: custCleanliness,
      body_condition_notes: custBodyNotes.trim(),
      recipient_signature_ack: custAck,
      notes: custNotes.trim()
    };

    const res = await createCustodyHandover(payload);
    if (res?.success) {
      if (matchedEq && payload.odometer_km > (matchedEq.current_hours || 0)) {
        await updateEquipment(matchedEq.id, { current_hours: payload.odometer_km });
        await syncOpenServiceLogMeters(matchedEq.id, payload.odometer_km);
      }
      setShowCustodyModal(false);
      resetCustodyForm();
      setViewingCustodySlip(res.handover || payload);
      setShowCustodySlipModal(true);
    } else {
      setCustFormError(res?.error || 'Failed to save custody handover record');
    }
  };

  const handleDeleteCustody = async (c) => {
    const confirm = await showConfirm(`Delete custody record for ${c.equipment_name} (${c.handover_type}) on ${c.handover_date?.split('T')[0]}?`, 'Confirm Delete');
    if (confirm) {
      await deleteCustodyHandover(c.id);
    }
  };

  return (
    <div style={styles.container}>
      {/* ── Sub-Tab Navigation ── */}
      <ScrollableTabs style={styles.tabNav} className="no-print" watchKey={scope}>
        <button
          data-active={activeTab === 'register'}
          onClick={() => setActiveTab('register')}
          style={{
            ...styles.tabBtn,
            color: activeTab === 'register' ? 'var(--text-primary)' : 'var(--text-muted)',
            borderBottom: activeTab === 'register' ? '2px solid var(--accent-orange)' : '2px solid transparent',
            fontWeight: activeTab === 'register' ? '700' : '500'
          }}
        >
          {scope === 'fleet' ? <Truck size={15} style={{ marginRight: 6 }} /> : <Wrench size={15} style={{ marginRight: 6 }} />}
          {scopeConfig.registerTabLabel} ({totalAssets})
        </button>

        {scope === 'fleet' && (
          <button
            data-active={activeTab === 'regularization'}
            onClick={() => setActiveTab('regularization')}
            style={{
              ...styles.tabBtn,
              color: activeTab === 'regularization' ? 'var(--text-primary)' : 'var(--text-muted)',
              borderBottom: activeTab === 'regularization' ? '2px solid var(--accent-orange)' : '2px solid transparent',
              fontWeight: activeTab === 'regularization' ? '700' : '500'
            }}
          >
            <ShieldCheck size={15} style={{ marginRight: 6 }} /> Regularization & Renewals
            {regularizationKpis.actionRequiredCount > 0 && (
              <span style={styles.badgeDanger}>{regularizationKpis.actionRequiredCount}</span>
            )}
          </button>
        )}

        {scope === 'fleet' && (
          <button
            data-active={activeTab === 'violations'}
            onClick={() => setActiveTab('violations')}
            style={{
              ...styles.tabBtn,
              color: activeTab === 'violations' ? 'var(--text-primary)' : 'var(--text-muted)',
              borderBottom: activeTab === 'violations' ? '2px solid var(--accent-orange)' : '2px solid transparent',
              fontWeight: activeTab === 'violations' ? '700' : '500'
            }}
          >
            <AlertTriangle size={15} style={{ marginRight: 6 }} /> Traffic Violations
            {violationKpis.unpaidCount > 0 && (
              <span style={styles.badgeDanger}>{violationKpis.unpaidCount}</span>
            )}
          </button>
        )}

        <button
          data-active={activeTab === 'compliance'}
          onClick={() => setActiveTab('compliance')}
          style={{
            ...styles.tabBtn,
            color: activeTab === 'compliance' ? 'var(--text-primary)' : 'var(--text-muted)',
            borderBottom: activeTab === 'compliance' ? '2px solid var(--accent-orange)' : '2px solid transparent',
            fontWeight: activeTab === 'compliance' ? '700' : '500'
          }}
        >
          <ShieldAlert size={15} style={{ marginRight: 6 }} /> Compliance
          {complianceMetrics.expiredCount > 0 && (
            <span style={styles.badgeDanger}>{complianceMetrics.expiredCount}</span>
          )}
        </button>

        <button
          data-active={activeTab === 'allocation'}
          onClick={() => setActiveTab('allocation')}
          style={{
            ...styles.tabBtn,
            color: activeTab === 'allocation' ? 'var(--text-primary)' : 'var(--text-muted)',
            borderBottom: activeTab === 'allocation' ? '2px solid var(--accent-orange)' : '2px solid transparent',
            fontWeight: activeTab === 'allocation' ? '700' : '500'
          }}
        >
          <ArrowRightLeft size={15} style={{ marginRight: 6 }} /> Movements
        </button>

        <button
          data-active={activeTab === 'service'}
          onClick={() => setActiveTab('service')}
          style={{
            ...styles.tabBtn,
            color: activeTab === 'service' ? 'var(--text-primary)' : 'var(--text-muted)',
            borderBottom: activeTab === 'service' ? '2px solid var(--accent-orange)' : '2px solid transparent',
            fontWeight: activeTab === 'service' ? '700' : '500'
          }}
        >
          <Wrench size={15} style={{ marginRight: 6 }} /> Service
        </button>

        <button
          data-active={activeTab === 'fuel'}
          onClick={() => setActiveTab('fuel')}
          style={{
            ...styles.tabBtn,
            color: activeTab === 'fuel' ? 'var(--text-primary)' : 'var(--text-muted)',
            borderBottom: activeTab === 'fuel' ? '2px solid var(--accent-orange)' : '2px solid transparent',
            fontWeight: activeTab === 'fuel' ? '700' : '500'
          }}
        >
          <Droplet size={15} style={{ marginRight: 6 }} /> Fuel
        </button>

        <button
          data-active={activeTab === 'tco'}
          onClick={() => setActiveTab('tco')}
          style={{
            ...styles.tabBtn,
            color: activeTab === 'tco' ? 'var(--text-primary)' : 'var(--text-muted)',
            borderBottom: activeTab === 'tco' ? '2px solid var(--accent-orange)' : '2px solid transparent',
            fontWeight: activeTab === 'tco' ? '700' : '500'
          }}
        >
          <Coins size={15} style={{ marginRight: 6 }} /> Cost & Use
        </button>

        {canRunDepreciation && (
          <button
            data-active={activeTab === 'depreciation'}
            onClick={() => setActiveTab('depreciation')}
            style={{
              ...styles.tabBtn,
              color: activeTab === 'depreciation' ? 'var(--text-primary)' : 'var(--text-muted)',
              borderBottom: activeTab === 'depreciation' ? '2px solid var(--accent-orange)' : '2px solid transparent',
              fontWeight: activeTab === 'depreciation' ? '700' : '500'
            }}
          >
            <TrendingDown size={15} style={{ marginRight: 6 }} /> Depreciation
          </button>
        )}
      </ScrollableTabs>

      {/* ────────────────────────────────────────────────────────────────────────
          TAB 1: REGISTER (assets or vehicles, per `scope`)
      ──────────────────────────────────────────────────────────────────────── */}
      {activeTab === 'register' && (
        <div style={styles.panelContainer}>
          {/* Header */}
          <div style={styles.headerRow}>
            <div>
              <h2 style={styles.panelTitle}>{scopeConfig.registerTitle}</h2>
              <p style={styles.panelSubtitle}>{scopeConfig.registerSubtitle}</p>
            </div>
            <div style={{ display: 'flex', gap: '10px' }}>
              {canManageScope && (
                <button onClick={handleOpenAddFleet} className="glass-button">
                  <Plus size={16} /> Add {scopeConfig.noun}
                </button>
              )}
            </div>
          </div>

          {/* Top Metric Cards */}
          <div style={styles.statsRow}>
            <div className="glass-panel" style={styles.statCard}>
              <div style={styles.statIconContainer}>
                {scope === 'fleet'
                  ? <Truck size={22} style={{ color: 'var(--accent-cyan)' }} />
                  : <Wrench size={22} style={{ color: 'var(--accent-cyan)' }} />}
              </div>
              <div style={styles.statContent}>
                <span style={styles.statLabel}>{scope === 'fleet' ? 'Total Vehicles' : 'Total Assets'}</span>
                <strong style={styles.statValue}>{totalAssets}</strong>
              </div>
            </div>

            <div className="glass-panel" style={styles.statCard}>
              <div style={styles.statIconContainer}>
                <CheckCircle2 size={22} style={{ color: 'var(--accent-emerald)' }} />
              </div>
              <div style={styles.statContent}>
                <span style={styles.statLabel}>In Active Operation</span>
                <strong style={styles.statValue}>{inOperation}</strong>
              </div>
            </div>

            <div className="glass-panel" style={styles.statCard}>
              <div style={styles.statIconContainer}>
                <Clock size={22} style={{ color: 'var(--accent-amber)' }} />
              </div>
              <div style={styles.statContent}>
                <span style={styles.statLabel}>Under Maintenance</span>
                <strong style={styles.statValue}>{inMaintenance}</strong>
              </div>
            </div>

            <div className="glass-panel" style={{ ...styles.statCard, borderColor: totalIdleBurnSar > 0 ? 'rgba(239, 68, 68, 0.4)' : 'var(--border-light)' }}>
              <div style={styles.statIconContainer}>
                <Coins size={22} style={{ color: totalIdleBurnSar > 0 ? 'var(--accent-ruby)' : 'var(--text-muted)' }} />
              </div>
              <div style={styles.statContent}>
                <span style={styles.statLabel}>Idle Rented Burn Rate</span>
                <strong style={{ ...styles.statValue, color: totalIdleBurnSar > 0 ? 'var(--accent-ruby)' : 'var(--text-primary)' }}>
                  {formatRate(totalIdleBurnSar, 'day')}
                </strong>
              </div>
            </div>
          </div>

          {/* Filter Bar */}
          <div style={styles.actionFilterRow}>
            <div style={styles.searchBox}>
              <Search size={16} style={styles.searchIcon} />
              <input
                type="text"
                placeholder="Search by asset name, ID, plate, or site..."
                value={fleetSearch}
                onChange={(e) => setFleetSearch(e.target.value)}
                style={styles.searchInput}
              />
            </div>

            <div style={styles.filterBtns}>
              <select
                value={fleetCategoryFilter}
                onChange={(e) => setFleetCategoryFilter(e.target.value)}
                style={styles.selectFilter}
              >
                <option value="ALL">All Categories</option>
                {scopeTypes.map((t) => <option key={t} value={t}>{t}</option>)}
              </select>

              <select
                value={fleetOwnershipFilter}
                onChange={(e) => setFleetOwnershipFilter(e.target.value)}
                style={styles.selectFilter}
              >
                <option value="ALL">All Ownership</option>
                <option value="OWNED">OWNED</option>
                <option value="RENTED">RENTED</option>
                <option value="CO-OWNER">CO-OWNER</option>
                <option value="FOR-TRANSFER">FOR-TRANSFER</option>
                <option value="PERSONAL">PERSONAL</option>
              </select>

              <button onClick={handleExportFleet} style={styles.exportBtn}>
                <Download size={14} /> Export CSV
              </button>
            </div>
          </div>

          {/* Fleet Data Table */}
          <div className="glass-panel" style={styles.tableCard}>
            <table style={styles.table}>
              <thead>
                <tr>
                  <th style={styles.th}>ASSET IDENTIFICATION</th>
                  <th style={styles.th}>CATEGORY & OWNERSHIP</th>
                  <th style={styles.th}>CURRENT LOCATION</th>
                  <th style={styles.th}>RUNNING HOURS / KM</th>
                  <th style={styles.th}>STATUTORY COMPLIANCE</th>
                  <th style={styles.th}>STATUS</th>
                  <th style={{ ...styles.th, textAlign: 'right' }}>ACTIONS</th>
                </tr>
              </thead>
              <tbody>
                {filteredEquipment.map((eq) => {
                  const comp = eq.compSummary;
                  return (
                    <tr key={eq.id} style={styles.tr}>
                      <td style={styles.td}>
                        <div>
                          <div style={{ display: 'flex', alignItems: 'center', gap: '6px', flexWrap: 'wrap' }}>
                            <strong style={styles.itemName}>{eq.name}</strong>
                            {eq.plate_number && (
                              <span style={styles.plateBadge}>{eq.plate_number}</span>
                            )}
                            {eq.plate_number_ar && (
                              <span style={{ ...styles.plateBadge, direction: 'rtl', fontFamily: 'inherit', background: 'rgba(255, 255, 255, 0.05)' }}>
                                {eq.plate_number_ar}
                              </span>
                            )}
                            {eq.plate_lost && (
                              <span style={{ ...styles.badgeDanger, fontSize: '9px', padding: '1px 5px' }} title={eq.plate_lost_details || 'Lost Plate'}>
                                ⚠️ Lost Plate
                              </span>
                            )}
                          </div>
                          <div style={styles.itemMuted}>
                            ID: {eq.asset_id}
                            {eq.model_year && ` • ${eq.model_year}`}
                            {eq.sequence_number && ` • Seq: ${eq.sequence_number}`}
                          </div>
                          {eq.ownership === 'RENTED' && eq.status === 'IDLE' && (
                            <span style={styles.burnPill}>
                              🔥 Burning {formatRate(eq.dailyBurnSar, 'day')}
                            </span>
                          )}
                        </div>
                      </td>

                      <td style={styles.td}>
                        <div>
                          <span style={styles.itemText}>{eq.type}</span>
                          <div style={{ ...styles.itemMuted, display: 'flex', alignItems: 'center', gap: '4px' }}>
                            <span style={{
                              ...styles.statusBadge,
                              color: eq.ownership === 'RENTED'
                                ? '#38bdf8'
                                : (eq.ownership === 'CO-OWNER' || eq.ownership === 'CO-OWNED')
                                  ? '#c084fc'
                                  : eq.ownership === 'FOR-TRANSFER'
                                    ? '#f59e0b'
                                    : eq.ownership === 'PERSONAL'
                                      ? '#ec4899'
                                      : 'var(--accent-emerald, #059669)'
                            }}>
                              {eq.ownership}
                            </span>
                            {eq.ownership === 'RENTED' && eq.rental_rate > 0 && (
                              <span>• {formatRate(eq.rental_rate, eq.rental_period?.toLowerCase() || 'mo')}</span>
                            )}
                          </div>
                          {eq.legal_owner_name && (
                            <div style={{ fontSize: '10px', color: 'var(--text-muted)', marginTop: '2px' }}>
                              Title: {eq.legal_owner_name}
                            </div>
                          )}
                        </div>
                      </td>

                      <td style={styles.td}>
                        <span style={styles.locationContainer}>
                          <MapPin size={14} style={{ color: 'var(--accent-orange)', marginRight: '4px' }} />
                          {eq.location || 'Warehouse'}
                        </span>
                        {eq.assigned_to_user_email && (
                          <div style={{ ...styles.itemMuted, display: 'flex', alignItems: 'center', gap: '4px', marginTop: '3px' }}>
                            <User size={11} style={{ color: '#38bdf8' }} />
                            <span style={{ ...styles.statusBadge, ...styles.statusBlue }}>
                              {currentAssigneeFor(eq)?.name || 'Assigned'}
                            </span>
                          </div>
                        )}
                      </td>

                      <td style={styles.td}>
                        <div>
                          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '8px' }}>
                            <strong style={{ fontSize: '13px' }}>
                              {eq.currentH.toLocaleString()} {eq.tracking_type === 'KM' ? 'KM' : 'Hrs'}
                            </strong>
                            <button
                              onClick={() => handleOpenHourMeter(eq)}
                              style={styles.microBtn}
                              title="Update Meter"
                            >
                              +Log
                            </button>
                          </div>
                          <div style={styles.hourBarWrapper}>
                            <div
                              style={{
                                ...styles.hourBarFill,
                                width: `${Math.min(100, (eq.currentH / (eq.nextServH || 250)) * 100)}%`,
                                background: eq.isOverdueHours ? '#dc2626' : eq.isDueSoonHours ? '#f59e0b' : 'var(--accent-emerald, #059669)'
                              }}
                            />
                          </div>
                          <span style={{ fontSize: '10px', color: eq.isOverdueHours ? '#ef4444' : 'var(--text-muted)' }}>
                            {eq.isOverdueHours
                              ? '⚠️ Service Overdue'
                              : `${eq.hoursRemaining}h to next service`}
                          </span>
                          {(eq.isMaintenanceDue || eq.isMaintenanceDueSoon) && (
                            <div style={{ marginTop: '4px', display: 'flex', alignItems: 'center', gap: '6px' }}>
                              <span style={{
                                ...styles.statusBadge,
                                background: eq.maintDueStatus.bg,
                                color: eq.maintDueStatus.color,
                                border: `1px solid ${eq.maintDueStatus.border}`
                              }}>
                                {eq.isMaintenanceDue ? 'Maintenance Due' : 'Maintenance Due Soon'}
                              </span>
                              {canManageScope && !eq.hasOpenAutoMaintRequest && (
                                <button
                                  onClick={() => handleCreateWorkOrderFromDue(eq)}
                                  style={styles.microBtn}
                                  title="Schedule a maintenance work order for this trigger"
                                >
                                  Create Work Order
                                </button>
                              )}
                              {eq.hasOpenAutoMaintRequest && (
                                <span style={{ fontSize: '10px', color: 'var(--text-muted)' }}>Work order already open</span>
                              )}
                            </div>
                          )}
                        </div>
                      </td>

                      <td style={styles.td}>
                        <div>
                          <span
                            style={{
                              ...styles.statusBadge,
                              ...(comp.worstStatus === 'HEALTHY'
                                ? styles.statusGreen
                                : comp.worstStatus === 'UPCOMING'
                                  ? styles.statusBlue
                                  : comp.worstStatus === 'WARNING'
                                    ? styles.statusYellow
                                    : styles.statusRed)
                            }}
                          >
                            {comp.worstStatus === 'HEALTHY' ? 'All Valid' : comp.worstDoc?.eval?.label || comp.worstStatus}
                          </span>
                          <div style={{ fontSize: '10px', color: 'var(--text-muted)', marginTop: '3px' }}>
                            Istimara: {eq.istimara_expiry || '—'}
                          </div>
                        </div>
                      </td>

                      <td style={styles.td}>
                        <span
                          style={{
                            ...styles.statusBadge,
                            ...(eq.status === 'ACTIVE'
                              ? styles.statusGreen
                              : eq.status === 'MAINTENANCE'
                                ? styles.statusYellow
                                : styles.statusGrey)
                          }}
                        >
                          {eq.status}
                        </span>
                      </td>

                      <td style={{ ...styles.td, textAlign: 'right', position: 'relative' }}>
                        <div style={{ position: 'relative', display: 'inline-block' }}>
                          <button
                            onClick={(e) => {
                              e.stopPropagation();
                              setOpenKebabId(openKebabId === `fleet-${eq.id}` ? null : `fleet-${eq.id}`);
                            }}
                            style={styles.kebabBtn}
                            title="Actions Menu"
                          >
                            <MoreVertical size={16} color="var(--text-primary)" />
                          </button>

                          {openKebabId === `fleet-${eq.id}` && (
                            <div style={styles.kebabMenu} onClick={(e) => e.stopPropagation()}>
                              <button
                                onClick={() => {
                                  setOpenKebabId(null);
                                  setDetailAsset(eq);
                                  setDetailActiveTab('overview');
                                }}
                                style={styles.kebabItem}
                              >
                                <Eye size={14} color="var(--accent-cyan)" />
                                <span>View 360° Profile</span>
                              </button>

                              <button
                                onClick={() => {
                                  setOpenKebabId(null);
                                  handleOpenHourMeter(eq);
                                }}
                                style={styles.kebabItem}
                              >
                                <Gauge size={14} color="var(--accent-orange)" />
                                <span>Update Meter Log</span>
                              </button>

                              {canManageScope && (
                                <>
                                  <button
                                    onClick={() => {
                                      setOpenKebabId(null);
                                      handleOpenAssignPerson(eq);
                                    }}
                                    style={styles.kebabItem}
                                  >
                                    <User size={14} color="#38bdf8" />
                                    <span>{eq.assigned_to_user_email ? 'Reassign / Unassign' : 'Assign to Person'}</span>
                                  </button>

                                  <button
                                    onClick={() => {
                                      setOpenKebabId(null);
                                      handleOpenEditFleet(eq);
                                    }}
                                    style={styles.kebabItem}
                                  >
                                    <Edit size={14} color="var(--accent-amber)" />
                                    <span>Edit Asset Specs</span>
                                  </button>

                                  {scope === 'fleet' && (
                                    <>
                                      <button
                                        onClick={() => {
                                          setOpenKebabId(null);
                                          handleOpenCustody(eq);
                                        }}
                                        style={styles.kebabItem}
                                      >
                                        <FileText size={14} color="#10b981" />
                                        <span>Custody Handover</span>
                                      </button>

                                      <button
                                        onClick={() => {
                                          setOpenKebabId(null);
                                          handleOpenAddViolation(eq);
                                        }}
                                        style={styles.kebabItem}
                                      >
                                        <AlertTriangle size={14} color="#f43f5e" />
                                        <span>Log Violation</span>
                                      </button>
                                    </>
                                  )}

                                  <div style={styles.kebabDivider} />

                                  <button
                                    onClick={() => {
                                      setOpenKebabId(null);
                                      handleDeleteFleet(eq.id);
                                    }}
                                    style={styles.kebabItemDanger}
                                  >
                                    <Trash2 size={14} color="var(--accent-ruby)" />
                                    <span>Delete Asset</span>
                                  </button>
                                </>
                              )}
                            </div>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}

                {filteredEquipment.length === 0 && (
                  <tr>
                    <td colSpan={7} style={{ ...styles.td, textAlign: 'center', color: 'var(--text-secondary)', padding: '30px' }}>
                      No {scopeConfig.noun.toLowerCase()}s found matching criteria.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* ────────────────────────────────────────────────────────────────────────
          TAB: REGULARIZATION & RENEWALS (Fleet Scope Only)
      ──────────────────────────────────────────────────────────────────────── */}
      {activeTab === 'regularization' && scope === 'fleet' && (
        <div style={styles.panelContainer}>
          {/* Header */}
          <div style={styles.headerRow}>
            <div>
              <h2 style={styles.panelTitle}>Vehicle Fleet Regularization & Renewals</h2>
              <p style={styles.panelSubtitle}>
                Moroor & Tamm statutory action matrix: title transfers, MVPI pre-inspection repairs, lost plate replacement, and renewal budget allocation.
              </p>
            </div>
            <div style={{ display: 'flex', gap: '10px' }}>
              <button onClick={handleExportRegularization} style={styles.exportBtn}>
                <Download size={14} /> Export Matrix CSV
              </button>
              {canManageScope && (
                <button onClick={handleOpenAddFleet} className="glass-button">
                  <Plus size={16} /> Add Vehicle
                </button>
              )}
            </div>
          </div>

          {/* Top Metric Cards */}
          <div style={styles.statsRow}>
            <div className="glass-panel" style={styles.statCard}>
              <div style={styles.statIconContainer}>
                <Coins size={22} style={{ color: 'var(--accent-orange)' }} />
              </div>
              <div style={styles.statContent}>
                <span style={styles.statLabel}>Total Renewal Budget</span>
                <strong style={{ ...styles.statValue, color: 'var(--accent-orange)' }}>
                  {formatCurrency(regularizationKpis.totalBudget)}
                </strong>
                <span style={{ fontSize: '10px', color: 'var(--text-muted)' }}>Moroor fees + MVPI prep</span>
              </div>
            </div>

            <div className="glass-panel" style={styles.statCard}>
              <div style={styles.statIconContainer}>
                <ArrowRightLeft size={22} style={{ color: '#f59e0b' }} />
              </div>
              <div style={styles.statContent}>
                <span style={styles.statLabel}>Pending Title Transfers</span>
                <strong style={{ ...styles.statValue, color: '#f59e0b' }}>
                  {regularizationKpis.pendingTransfers}
                </strong>
                <span style={{ fontSize: '10px', color: 'var(--text-muted)' }}>Transfer to SSC Title</span>
              </div>
            </div>

            <div className="glass-panel" style={styles.statCard}>
              <div style={styles.statIconContainer}>
                <AlertTriangle size={22} style={{ color: '#ef4444' }} />
              </div>
              <div style={styles.statContent}>
                <span style={styles.statLabel}>Lost Plates (Moroor)</span>
                <strong style={{ ...styles.statValue, color: regularizationKpis.lostPlates > 0 ? '#ef4444' : 'var(--text-primary)' }}>
                  {regularizationKpis.lostPlates}
                </strong>
                <span style={{ fontSize: '10px', color: 'var(--text-muted)' }}>Police report & replacement</span>
              </div>
            </div>

            <div className="glass-panel" style={styles.statCard}>
              <div style={styles.statIconContainer}>
                <Wrench size={22} style={{ color: '#38bdf8' }} />
              </div>
              <div style={styles.statContent}>
                <span style={styles.statLabel}>MVPI / Fahas Due</span>
                <strong style={{ ...styles.statValue, color: '#38bdf8' }}>
                  {regularizationKpis.mvpiDue}
                </strong>
                <span style={{ fontSize: '10px', color: 'var(--text-muted)' }}>Garage pre-inspection required</span>
              </div>
            </div>

            <div className="glass-panel" style={styles.statCard}>
              <div style={styles.statIconContainer}>
                <ShieldAlert size={22} style={{ color: '#c084fc' }} />
              </div>
              <div style={styles.statContent}>
                <span style={styles.statLabel}>Insurance Due</span>
                <strong style={{ ...styles.statValue, color: '#c084fc' }}>
                  {regularizationKpis.insuranceDue}
                </strong>
                <span style={{ fontSize: '10px', color: 'var(--text-muted)' }}>Mandatory Tamm policy</span>
              </div>
            </div>
          </div>

          {/* Action Filter Bar */}
          <div style={styles.actionFilterRow}>
            <div style={styles.searchBox}>
              <Search size={16} style={styles.searchIcon} />
              <input
                type="text"
                placeholder="Search vehicle, plate, sequence no, owner, works..."
                value={regularizationSearch}
                onChange={(e) => setRegularizationSearch(e.target.value)}
                style={styles.searchInput}
              />
            </div>

            <div style={styles.filterBtns}>
              <select
                value={regularizationFilter}
                onChange={(e) => setRegularizationFilter(e.target.value)}
                style={styles.selectFilter}
              >
                <option value="ALL">All Vehicles ({visibleEquipment.length})</option>
                <option value="ACTION_REQUIRED">Action Required ({regularizationKpis.actionRequiredCount})</option>
                <option value="LOST_PLATE">Lost Plate ({regularizationKpis.lostPlates})</option>
                <option value="TRANSFER">Title Transfer ({regularizationKpis.pendingTransfers})</option>
                <option value="MVPI_DUE">MVPI Inspection Due ({regularizationKpis.mvpiDue})</option>
                <option value="INSURANCE_DUE">Insurance Due ({regularizationKpis.insuranceDue})</option>
                <option value="ISTIMARA_DUE">Istimara Renewal Due ({regularizationKpis.istimaraDue})</option>
              </select>
            </div>
          </div>

          {/* Regularization Action Matrix Table */}
          <div className="glass-panel" style={styles.tableCard}>
            <table style={styles.table}>
              <thead>
                <tr>
                  <th style={styles.th}>VEHICLE & DUAL PLATES</th>
                  <th style={styles.th}>TITLE & MOROOR IDENTITY</th>
                  <th style={styles.th}>STATUTORY ACTION MATRIX</th>
                  <th style={styles.th}>PRE-INSPECTION WORKS & SPECS</th>
                  <th style={styles.th}>RENEWAL BUDGET</th>
                  <th style={{ ...styles.th, textAlign: 'right' }}>ACTIONS</th>
                </tr>
              </thead>
              <tbody>
                {filteredRegularizationEquipment.map((eq) => {
                  const hasActions = eq.needs_transfer || eq.ownership === 'FOR-TRANSFER' || eq.plate_lost || eq.needs_mvpi || eq.needs_insurance || eq.needs_istimara_renewal;
                  return (
                    <tr key={eq.id} style={styles.tr}>
                      <td style={styles.td}>
                        <div>
                          <div style={{ display: 'flex', alignItems: 'center', gap: '6px', flexWrap: 'wrap' }}>
                            <strong style={styles.itemName}>{eq.name}</strong>
                            {eq.plate_number && (
                              <span style={styles.plateBadge}>{eq.plate_number}</span>
                            )}
                            {eq.plate_number_ar && (
                              <span style={{ ...styles.plateBadge, direction: 'rtl', fontFamily: 'inherit', background: 'rgba(255, 255, 255, 0.05)' }}>
                                {eq.plate_number_ar}
                              </span>
                            )}
                          </div>
                          <div style={styles.itemMuted}>
                            ID: {eq.asset_id}
                            {eq.model_year && ` • ${eq.model_year}`}
                            {eq.major_color && ` • ${eq.major_color}`}
                            {eq.plate_type && ` • ${eq.plate_type}`}
                          </div>
                        </div>
                      </td>

                      <td style={styles.td}>
                        <div>
                          <div style={{ display: 'flex', alignItems: 'center', gap: '4px' }}>
                            <span style={{
                              ...styles.statusBadge,
                              color: eq.ownership === 'RENTED'
                                ? '#38bdf8'
                                : (eq.ownership === 'CO-OWNER' || eq.ownership === 'CO-OWNED')
                                  ? '#c084fc'
                                  : eq.ownership === 'FOR-TRANSFER'
                                    ? '#f59e0b'
                                    : eq.ownership === 'PERSONAL'
                                      ? '#ec4899'
                                      : 'var(--accent-emerald, #059669)'
                            }}>
                              {eq.ownership}
                            </span>
                          </div>
                          <div style={{ fontSize: '11px', color: 'var(--text-primary)', marginTop: '3px' }}>
                            {eq.legal_owner_name || (eq.ownership === 'OWNED' ? 'SSC' : '—')}
                            {eq.legal_owner_id_700 && (
                              <span style={{ fontFamily: 'monospace', fontSize: '10px', color: 'var(--text-muted)' }}>
                                {' '}(ID: {eq.legal_owner_id_700})
                              </span>
                            )}
                          </div>
                          <div style={{ fontSize: '10px', fontFamily: 'monospace', color: 'var(--text-muted)', marginTop: '2px' }}>
                            {eq.sequence_number && `Seq: ${eq.sequence_number}`}
                            {eq.sequence_number && eq.chassis_number && ' • '}
                            {eq.chassis_number && `VIN: ${eq.chassis_number}`}
                          </div>
                        </div>
                      </td>

                      <td style={styles.td}>
                        <div style={{ display: 'flex', flexDirection: 'column', gap: '4px', alignItems: 'flex-start' }}>
                          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '4px' }}>
                            {eq.plate_lost && (
                              <span style={{ ...styles.statusBadge, background: 'rgba(239,68,68,0.15)', color: '#ef4444', border: '1px solid rgba(239,68,68,0.3)' }} title={eq.plate_lost_details || 'Lost Plate'}>
                                ⚠️ Plate Lost
                              </span>
                            )}
                            {(eq.needs_transfer || eq.ownership === 'FOR-TRANSFER') && (
                              <span style={{ ...styles.statusBadge, background: 'rgba(245,158,11,0.15)', color: '#f59e0b', border: '1px solid rgba(245,158,11,0.3)' }}>
                                🏷️ Transfer Required
                              </span>
                            )}
                            {eq.needs_mvpi && (
                              <span style={{ ...styles.statusBadge, background: 'rgba(56,189,248,0.15)', color: '#38bdf8', border: '1px solid rgba(56,189,248,0.3)' }}>
                                🛠️ MVPI Due
                              </span>
                            )}
                            {eq.needs_insurance && (
                              <span style={{ ...styles.statusBadge, background: 'rgba(168,85,247,0.15)', color: '#c084fc', border: '1px solid rgba(168,85,247,0.3)' }}>
                                🛡️ Insurance Due
                              </span>
                            )}
                            {eq.needs_istimara_renewal && (
                              <span style={{ ...styles.statusBadge, background: 'rgba(234,179,8,0.15)', color: '#eab308', border: '1px solid rgba(234,179,8,0.3)' }}>
                                📄 Istimara Renewal
                              </span>
                            )}
                            {!hasActions && (
                              <span style={{ ...styles.statusBadge, ...styles.statusGreen }}>
                                ✓ Compliant
                              </span>
                            )}
                          </div>
                        </div>
                      </td>

                      <td style={styles.td}>
                        <div>
                          {eq.plate_lost_details && (
                            <div style={{ color: '#ef4444', fontSize: '11px', fontWeight: '600', marginBottom: '2px' }}>
                              ⚠️ {eq.plate_lost_details}
                            </div>
                          )}
                          {eq.pre_inspection_works ? (
                            <div style={{ fontSize: '12px', color: 'var(--text-primary)' }}>
                              🔧 {eq.pre_inspection_works}
                            </div>
                          ) : (
                            !eq.plate_lost_details && <span style={{ fontSize: '11px', color: 'var(--text-muted)' }}>—</span>
                          )}
                          {eq.battery_spec && (
                            <div style={{ fontSize: '10px', color: 'var(--text-muted)', marginTop: '2px' }}>
                              🔋 Battery: {eq.battery_spec}
                            </div>
                          )}
                        </div>
                      </td>

                      <td style={styles.td}>
                        <div>
                          {parseFloat(eq.estimated_renewal_cost) > 0 ? (
                            <strong style={{ fontSize: '13px', color: 'var(--accent-orange)' }}>
                              {formatCurrency(eq.estimated_renewal_cost)}
                            </strong>
                          ) : (
                            <span style={{ color: 'var(--text-muted)', fontSize: '12px' }}>—</span>
                          )}
                        </div>
                      </td>

                      <td style={{ ...styles.td, textAlign: 'right', position: 'relative' }}>
                        <div style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', justifyContent: 'flex-end' }}>
                          <button
                            onClick={() => handleOpenServiceForRegularization(eq)}
                            className="glass-button"
                            style={{ fontSize: '11px', padding: '4px 8px', display: 'inline-flex', alignItems: 'center', gap: '4px' }}
                            title="Schedule Pre-Inspection Work Order"
                          >
                            <Wrench size={12} /> Work Order
                          </button>

                          <div style={{ position: 'relative', display: 'inline-block' }}>
                            <button
                              onClick={(e) => {
                                e.stopPropagation();
                                setOpenKebabId(openKebabId === `reg-${eq.id}` ? null : `reg-${eq.id}`);
                              }}
                              style={styles.kebabBtn}
                              title="More Actions"
                              aria-label="More Actions"
                            >
                              <MoreVertical size={16} color="var(--text-primary)" />
                            </button>

                            {openKebabId === `reg-${eq.id}` && (
                              <div style={styles.kebabMenu} onClick={(e) => e.stopPropagation()}>
                                {canManageScope && (
                                  <button
                                    onClick={() => {
                                      setOpenKebabId(null);
                                      handleOpenEditFleet(eq);
                                    }}
                                    style={styles.kebabItem}
                                  >
                                    <Edit size={14} color="var(--accent-amber)" />
                                    <span>Edit Vehicle Specs</span>
                                  </button>
                                )}

                                <button
                                  onClick={() => {
                                    setOpenKebabId(null);
                                    setDetailAsset(eq);
                                    setDetailActiveTab('overview');
                                  }}
                                  style={styles.kebabItem}
                                >
                                  <Eye size={14} color="var(--accent-cyan)" />
                                  <span>View 360° Profile</span>
                                </button>
                              </div>
                            )}
                          </div>
                        </div>
                      </td>
                    </tr>
                  );
                })}

                {filteredRegularizationEquipment.length === 0 && (
                  <tr>
                    <td colSpan={6} style={{ ...styles.td, textAlign: 'center', color: 'var(--text-secondary)', padding: '30px' }}>
                      No vehicles found matching criteria.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* ────────────────────────────────────────────────────────────────────────
          TAB: TRAFFIC VIOLATIONS & SAHER FINES
      ──────────────────────────────────────────────────────────────────────── */}
      {activeTab === 'violations' && scope === 'fleet' && (
        <div style={styles.panelContainer}>
          {/* Header */}
          <div style={styles.headerRow}>
            <div>
              <h2 style={styles.panelTitle} className="font-mono">Traffic Violations & Saher Management</h2>
              <p style={styles.panelSubtitle}>
                Track company fleet violations, Moroor ticket numbers, and driver attribution. Settle fines directly or deduct from monthly driver payroll.
              </p>
            </div>
            <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
              <button
                onClick={() => {
                  const headers = ['violation_number', 'violation_date', 'plate_number', 'equipment_name', 'violation_type', 'fine_amount', 'violator_name', 'violator_iqama', 'payment_status', 'payment_reference', 'payroll_deduction_month', 'location', 'notes'];
                  const csv = toCSV(filteredViolations, headers);
                  downloadCSV(csv, `ssc_traffic_violations_${new Date().toISOString().split('T')[0]}.csv`);
                }}
                className="glass-button"
                style={styles.addBtnOutline}
              >
                <Download size={14} /> Export CSV
              </button>
              {canManageScope && (
                <button onClick={() => handleOpenAddViolation()} className="glass-button" style={styles.addBtn}>
                  <Plus size={15} /> Log Traffic Violation
                </button>
              )}
            </div>
          </div>

          {/* KPI Metrics */}
          <div style={styles.statsRow}>
            <div className="glass-panel" style={styles.statCard}>
              <div style={styles.statIconContainer}>
                <AlertTriangle size={22} style={{ color: '#ef4444' }} />
              </div>
              <div style={styles.statContent}>
                <span style={styles.statLabel}>UNPAID MOROOR FINES</span>
                <strong style={{ ...styles.statValue, color: '#ef4444' }}>{formatCurrency(violationKpis.unpaidSum)}</strong>
                <span style={{ fontSize: '10px', color: 'var(--text-muted)' }}>Blocks Moroor Istimara renewal</span>
              </div>
            </div>

            <div className="glass-panel" style={styles.statCard}>
              <div style={styles.statIconContainer}>
                <Coins size={22} style={{ color: '#f59e0b' }} />
              </div>
              <div style={styles.statContent}>
                <span style={styles.statLabel}>ACTIVE UNPAID TICKETS</span>
                <strong style={{ ...styles.statValue, color: '#f59e0b' }}>{violationKpis.unpaidCount}</strong>
                <span style={{ fontSize: '10px', color: 'var(--text-muted)' }}>Pending driver or company payment</span>
              </div>
            </div>

            <div className="glass-panel" style={styles.statCard}>
              <div style={styles.statIconContainer}>
                <ArrowRightLeft size={22} style={{ color: '#a855f7' }} />
              </div>
              <div style={styles.statContent}>
                <span style={styles.statLabel}>DEDUCTED FROM PAYROLL</span>
                <strong style={{ ...styles.statValue, color: '#c084fc' }}>{formatCurrency(violationKpis.payrollSum)}</strong>
                <span style={{ fontSize: '10px', color: 'var(--text-muted)' }}>Recovered via monthly salary deduction</span>
              </div>
            </div>

            <div className="glass-panel" style={styles.statCard}>
              <div style={styles.statIconContainer}>
                <CheckCircle2 size={22} style={{ color: 'var(--accent-emerald, #059669)' }} />
              </div>
              <div style={styles.statContent}>
                <span style={styles.statLabel}>RESOLVED / PAID FINES</span>
                <strong style={{ ...styles.statValue, color: 'var(--accent-emerald, #059669)' }}>{formatCurrency(violationKpis.companyPaidSum)}</strong>
                <span style={{ fontSize: '10px', color: 'var(--text-muted)' }}>Cleared in SADAD / Moroor portal</span>
              </div>
            </div>
          </div>

          {/* Search and Filters */}
          <div style={styles.toolbarRow}>
            <div style={{ display: 'flex', gap: '10px', flex: 1, flexWrap: 'wrap' }}>
              <div style={{ position: 'relative', minWidth: '220px', flex: 1 }}>
                <Search size={14} style={styles.searchIcon} />
                <input
                  type="text"
                  placeholder="Search ticket #, plate, driver name or Iqama, location..."
                  value={violationSearch}
                  onChange={(e) => setViolationSearch(e.target.value)}
                  className="glass-input"
                  style={styles.searchInput}
                />
              </div>

              <select
                value={violationStatusFilter}
                onChange={(e) => setViolationStatusFilter(e.target.value)}
                className="glass-select"
                style={{ ...styles.filterSelect, minWidth: '150px' }}
              >
                <option value="ALL">All Payment Statuses</option>
                <option value="UNPAID">🔴 UNPAID (Action Required)</option>
                <option value="DEDUCTED_FROM_PAYROLL">🟣 DEDUCTED_FROM_PAYROLL</option>
                <option value="PAID_BY_COMPANY">🟢 PAID_BY_COMPANY</option>
                <option value="PAID_BY_DRIVER">🔵 PAID_BY_DRIVER</option>
              </select>

              <select
                value={violationVehicleFilter}
                onChange={(e) => setViolationVehicleFilter(e.target.value)}
                className="glass-select"
                style={{ ...styles.filterSelect, minWidth: '180px' }}
              >
                <option value="ALL">All Fleet Vehicles ({visibleEquipment.length})</option>
                {visibleEquipment.map(eq => (
                  <option key={eq.id} value={eq.id}>
                    {eq.asset_id} — {eq.name} ({eq.plate_number || 'No Plate'})
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Table */}
          <div className="glass-panel" style={styles.tableCard}>
            <table style={styles.table}>
              <thead>
                <tr>
                  <th style={styles.th}>TICKET # & DATE</th>
                  <th style={styles.th}>VEHICLE & PLATE</th>
                  <th style={styles.th}>VIOLATION TYPE</th>
                  <th style={styles.th}>ATTRIBUTED DRIVER</th>
                  <th style={styles.th}>LOCATION</th>
                  <th style={styles.th}>FINE AMOUNT</th>
                  <th style={styles.th}>PAYMENT STATUS</th>
                  <th style={{ ...styles.th, textAlign: 'right' }}>ACTIONS</th>
                </tr>
              </thead>
              <tbody>
                {filteredViolations.map((v) => {
                  const matchedEq = (visibleEquipment || []).find(e => e.id === v.equipment_id);
                  return (
                    <tr key={v.id} style={styles.tr}>
                      <td style={styles.td}>
                        <div>
                          <strong style={{ fontFamily: 'monospace', fontSize: '13px', color: 'var(--text-primary)' }}>
                            #{v.violation_number}
                          </strong>
                          <div style={{ fontSize: '11px', color: 'var(--text-muted)', marginTop: '2px' }}>
                            {v.violation_date ? v.violation_date.split('T')[0] : '—'}
                          </div>
                        </div>
                      </td>

                      <td style={styles.td}>
                        <div>
                          <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                            <span style={styles.plateBadge}>{v.plate_number || matchedEq?.plate_number || '—'}</span>
                            {matchedEq?.plate_number_ar && (
                              <span style={{ ...styles.plateBadge, direction: 'rtl', fontFamily: 'inherit', background: 'rgba(255, 255, 255, 0.05)' }}>
                                {matchedEq.plate_number_ar}
                              </span>
                            )}
                          </div>
                          <div style={{ fontSize: '12px', fontWeight: '600', color: 'var(--text-primary)', marginTop: '2px' }}>
                            {v.equipment_name || matchedEq?.name || '—'}
                          </div>
                          <div style={styles.itemMuted}>ID: {v.asset_id || matchedEq?.asset_id || '—'}</div>
                        </div>
                      </td>

                      <td style={styles.td}>
                        <span style={{
                          ...styles.statusBadge,
                          background: v.violation_type?.includes('Speeding')
                            ? 'rgba(239, 68, 68, 0.15)'
                            : v.violation_type?.includes('Red Light')
                              ? 'rgba(220, 38, 38, 0.2)'
                              : 'rgba(245, 158, 11, 0.15)',
                          color: v.violation_type?.includes('Speeding') || v.violation_type?.includes('Red Light')
                            ? '#ef4444'
                            : '#f59e0b',
                          border: '1px solid rgba(255, 255, 255, 0.1)'
                        }}>
                          {cleanViolationType(v.violation_type)}
                        </span>
                      </td>

                      <td style={styles.td}>
                        <div>
                          <strong style={{ fontSize: '12px', color: 'var(--text-primary)' }}>
                            {v.violator_name || 'Unattributed Driver'}
                          </strong>
                          {v.violator_iqama && (
                            <div style={{ fontFamily: 'monospace', fontSize: '11px', color: 'var(--text-muted)' }}>
                              Iqama: {v.violator_iqama}
                            </div>
                          )}
                        </div>
                      </td>

                      <td style={styles.td}>
                        <div style={{ fontSize: '12px', color: 'var(--text-secondary)' }}>
                          {v.location || '—'}
                        </div>
                      </td>

                      <td style={{ ...styles.td, whiteSpace: 'nowrap' }}>
                        <strong style={{ fontSize: '13px', color: v.payment_status === 'UNPAID' ? '#ef4444' : 'var(--text-primary)' }}>
                          {formatCurrency(Number(v.fine_amount) || 0)}
                        </strong>
                      </td>

                      <td style={styles.td}>
                        <div>
                          <span style={{
                            ...styles.statusBadge,
                            background: v.payment_status === 'UNPAID'
                              ? 'rgba(239, 68, 68, 0.15)'
                              : v.payment_status === 'DEDUCTED_FROM_PAYROLL'
                                ? 'rgba(168, 85, 247, 0.15)'
                                : 'rgba(16, 185, 129, 0.15)',
                            color: v.payment_status === 'UNPAID'
                              ? '#ef4444'
                              : v.payment_status === 'DEDUCTED_FROM_PAYROLL'
                                ? '#c084fc'
                                : 'var(--accent-emerald, #059669)',
                            border: `1px solid ${v.payment_status === 'UNPAID' ? 'rgba(239, 68, 68, 0.3)' : 'rgba(255, 255, 255, 0.1)'}`
                          }}>
                            {v.payment_status === 'UNPAID' ? '🔴 UNPAID' : v.payment_status}
                          </span>
                          {v.payroll_deduction_month && (
                            <div style={{ fontSize: '10px', color: '#c084fc', marginTop: '2px' }}>
                              Deduction: {v.payroll_deduction_month}
                            </div>
                          )}
                          {v.payment_reference && (
                            <div style={{ fontSize: '10px', color: 'var(--text-muted)', marginTop: '2px', fontFamily: 'monospace' }}>
                              Ref: {v.payment_reference}
                            </div>
                          )}
                        </div>
                      </td>

                      <td style={{ ...styles.td, textAlign: 'right', position: 'relative' }}>
                        <div style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', justifyContent: 'flex-end' }}>
                          {v.payment_status === 'UNPAID' && canManageScope && (
                            <button
                              onClick={() => handleOpenSettle(v)}
                              className="glass-button"
                              style={{ ...styles.miniBtn, background: 'var(--accent-orange)', color: '#fff', padding: '4px 8px' }}
                              title="Settle Violation or Deduct from Payroll"
                            >
                              Settle / Pay
                            </button>
                          )}

                          {canManageScope && (
                            <div style={{ position: 'relative', display: 'inline-block' }}>
                              <button
                                onClick={(e) => {
                                  e.stopPropagation();
                                  setOpenKebabId(openKebabId === `viol-${v.id}` ? null : `viol-${v.id}`);
                                }}
                                style={styles.kebabBtn}
                                title="More Actions"
                                aria-label="More Actions"
                              >
                                <MoreVertical size={16} color="var(--text-primary)" />
                              </button>

                              {openKebabId === `viol-${v.id}` && (
                                <div style={styles.kebabMenu} onClick={(e) => e.stopPropagation()}>
                                  <button
                                    onClick={() => {
                                      setOpenKebabId(null);
                                      handleOpenEditViolation(v);
                                    }}
                                    style={styles.kebabItem}
                                  >
                                    <Edit size={14} color="var(--accent-amber)" />
                                    <span>Edit Violation</span>
                                  </button>

                                  <div style={styles.kebabDivider} />

                                  <button
                                    onClick={() => {
                                      setOpenKebabId(null);
                                      handleDeleteViolation(v);
                                    }}
                                    style={styles.kebabItemDanger}
                                  >
                                    <Trash2 size={14} color="var(--accent-ruby)" />
                                    <span>Delete Violation</span>
                                  </button>
                                </div>
                              )}
                            </div>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}

                {filteredViolations.length === 0 && (
                  <tr>
                    <td colSpan={8} style={styles.emptyCell}>
                      No traffic violations found matching current filters.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* ────────────────────────────────────────────────────────────────────────
          TAB 2: STATUTORY COMPLIANCE & CERTIFICATIONS
      ──────────────────────────────────────────────────────────────────────── */}
      {activeTab === 'compliance' && (
        <div style={styles.panelContainer}>
          {/* Header */}
          <div style={styles.headerRow}>
            <div>
              <h2 style={styles.panelTitle}>Compliance & Maintenance Alerts</h2>
              <p style={styles.panelSubtitle}>
                Statutory documents (Istimara, MVPI/Fahas, insurance, 3rd-party load test, warranty) plus usage/date-triggered maintenance due — one combined feed instead of checking each separately.
              </p>
            </div>
          </div>

          {/* Maintenance-Due Alerts — folded in alongside document expiry so nothing needs a
              second tab to see everything currently needing attention on this register. */}
          {alertFeed.some(a => a.alertType === 'maintenance_due') && (
            <div className="glass-panel" style={{ padding: '12px 16px', marginBottom: '16px', border: '1px solid rgba(249, 115, 22, 0.25)' }}>
              <h3 style={{ fontSize: '13px', fontWeight: 700, margin: '0 0 8px' }}>Maintenance Due</h3>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
                {alertFeed.filter(a => a.alertType === 'maintenance_due').map((a, i) => (
                  <div key={`${a.equipmentId}-${i}`} style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '10px' }}>
                    <span style={{ fontSize: '12px' }}>
                      <strong>{a.equipmentName}</strong> {a.assetTag ? `(${a.assetTag})` : ''} — {a.label}
                    </span>
                    <span style={{
                      ...styles.statusBadge,
                      background: a.bg, color: a.color, border: `1px solid ${a.border}`
                    }}>
                      {a.status}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Metric Cards */}
          <div style={styles.metricsGrid}>
            <div className="glass-panel" style={styles.metricCard}>
              <div style={styles.metricIconWrap('#ef4444')}>
                <AlertTriangle size={20} color="#ef4444" />
              </div>
              <div>
                <p style={styles.metricLabel}>Expired Documents</p>
                <h3 style={{ ...styles.metricVal, color: '#ef4444' }}>{complianceMetrics.expiredCount}</h3>
                <p style={styles.metricSub}>Immediate Renewal Required</p>
              </div>
            </div>

            <div className="glass-panel" style={styles.metricCard}>
              <div style={styles.metricIconWrap('#f97316')}>
                <Clock size={20} color="#f97316" />
              </div>
              <div>
                <p style={styles.metricLabel}>30-Day Critical Expiries</p>
                <h3 style={{ ...styles.metricVal, color: '#f97316' }}>{complianceMetrics.criticalCount}</h3>
                <p style={styles.metricSub}>Absher / Tamm Action Due</p>
              </div>
            </div>

            <div className="glass-panel" style={styles.metricCard}>
              <div style={styles.metricIconWrap('#f59e0b')}>
                <AlertCircle size={20} color="#f59e0b" />
              </div>
              <div>
                <p style={styles.metricLabel}>60-Day Warnings</p>
                <h3 style={{ ...styles.metricVal, color: '#f59e0b' }}>{complianceMetrics.warningCount}</h3>
                <p style={styles.metricSub}>Prepare Inspection & Funds</p>
              </div>
            </div>

            <div className="glass-panel" style={styles.metricCard}>
              <div style={styles.metricIconWrap('var(--accent-emerald, #059669)')}>
                <ShieldCheck size={20} color="var(--accent-emerald, #059669)" />
              </div>
              <div>
                <p style={styles.metricLabel}>Fully Compliant</p>
                <h3 style={{ ...styles.metricVal, color: 'var(--accent-emerald, #059669)' }}>{complianceMetrics.healthyCount}</h3>
                <p style={styles.metricSub}>Valid Mobilization Clearance</p>
              </div>
            </div>
          </div>

          {/* Filter Bar */}
          <div style={styles.actionFilterRow}>
            <div style={styles.searchBox}>
              <Search size={16} style={styles.searchIcon} />
              <input
                type="text"
                placeholder="Search by equipment, plate, or chassis..."
                value={complianceSearch}
                onChange={(e) => setComplianceSearch(e.target.value)}
                style={styles.searchInput}
              />
            </div>

            <div style={styles.btnGroup}>
              <button
                onClick={() => setComplianceSeverityFilter('ALL')}
                style={complianceSeverityFilter === 'ALL' ? styles.filterBtnActive : styles.filterBtn}
              >
                All ({complianceMetrics.totalAssets})
              </button>
              <button
                onClick={() => setComplianceSeverityFilter('EXPIRED')}
                style={complianceSeverityFilter === 'EXPIRED' ? { ...styles.filterBtnActive, background: '#ef4444', borderColor: '#ef4444' } : styles.filterBtn}
              >
                Expired ({complianceMetrics.expiredCount})
              </button>
              <button
                onClick={() => setComplianceSeverityFilter('CRITICAL')}
                style={complianceSeverityFilter === 'CRITICAL' ? { ...styles.filterBtnActive, background: '#f97316', borderColor: '#f97316' } : styles.filterBtn}
              >
                Critical 30d ({complianceMetrics.criticalCount})
              </button>
              <button
                onClick={() => setComplianceSeverityFilter('WARNING')}
                style={complianceSeverityFilter === 'WARNING' ? { ...styles.filterBtnActive, background: '#f59e0b', borderColor: '#f59e0b' } : styles.filterBtn}
              >
                Warning 60d ({complianceMetrics.warningCount})
              </button>
            </div>
          </div>

          {/* Compliance Ledger Table */}
          <div className="glass-panel" style={styles.tableCard}>
            <table style={styles.table}>
              <thead>
                <tr>
                  <th style={styles.th}>ASSET & TAG</th>
                  <th style={styles.th}>ISTIMARA (REGISTRATION)</th>
                  <th style={styles.th}>MVPI (FAHAS)</th>
                  <th style={styles.th}>COMMERCIAL INSURANCE</th>
                  <th style={styles.th}>3RD-PARTY LOAD TEST (ARAMCO/TUV)</th>
                  <th style={{ ...styles.th, textAlign: 'right' }}>WORK ORDER</th>
                </tr>
              </thead>
              <tbody>
                {filteredComplianceEquipment.length === 0 && (
                  <EmptyTableRow colSpan={8} title="Nothing to show here" hint={`Registration, inspection, insurance and load-test dates of the ${scope === 'fleet' ? 'vehicles' : 'equipment'} in the register appear here, with what is due or expired.`} />
                )}
                {filteredComplianceEquipment.map((eq) => {
                  const summary = eq.compSummary;
                  const istimaraDoc = summary.docs.find(d => d.type === 'ISTIMARA');
                  const fahasDoc = summary.docs.find(d => d.type === 'FAHAS');
                  const insuranceDoc = summary.docs.find(d => d.type === 'INSURANCE');
                  const loadTestDoc = summary.docs.find(d => d.type === 'LOAD_TEST');

                  const renderDocCell = (doc) => {
                    if (!doc?.date) {
                      return <span style={{ fontSize: '11px', color: 'var(--text-muted)' }}>Not Set</span>;
                    }
                    const ev = doc.eval;
                    return (
                      <div>
                        <div style={{ fontSize: '12px', fontWeight: '600', color: 'var(--text-primary)' }}>{doc.date}</div>
                        <span style={{
                          fontSize: '10px',
                          fontWeight: '700',
                          color: ev.color,
                          display: 'inline-block',
                          marginTop: '2px'
                        }}>
                          {ev.label}
                        </span>
                      </div>
                    );
                  };

                  return (
                    <tr key={eq.id} style={styles.tr}>
                      <td style={styles.td}>
                        <div>
                          <strong style={styles.itemName}>{eq.name}</strong>
                          <div style={styles.itemMuted}>ID: {eq.asset_id} • {eq.plate_number || 'No Plate'}</div>
                        </div>
                      </td>

                      <td style={styles.td}>{renderDocCell(istimaraDoc)}</td>
                      <td style={styles.td}>{renderDocCell(fahasDoc)}</td>
                      <td style={styles.td}>{renderDocCell(insuranceDoc)}</td>
                      <td style={styles.td}>{renderDocCell(loadTestDoc)}</td>

                      <td style={{ ...styles.td, textAlign: 'right' }}>
                        <div style={{ display: 'flex', gap: '6px', justifyContent: 'flex-end' }}>
                          <button
                            onClick={() => {
                              setGroModalEq(eq);
                              setGroDocType(summary.worstDoc?.type || 'ISTIMARA');
                            }}
                            className="glass-button-cyan"
                            style={{ padding: '6px 10px', fontSize: '11px', display: 'inline-flex', alignItems: 'center', gap: '4px' }}
                            title="Generate Government Relations Work Order"
                          >
                            <Send size={12} /> GRO Ticket
                          </button>
                          <button
                            onClick={() => {
                              setDetailAsset(eq);
                              setDetailActiveTab('compliance');
                            }}
                            className="glass-button"
                            style={{ padding: '6px 10px', fontSize: '11px' }}
                            title="Open Asset Vault"
                          >
                            <FolderClosed size={12} /> Vault
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* ────────────────────────────────────────────────────────────────────────
          TAB 3: ALLOCATION HUB & MOVEMENTS
      ──────────────────────────────────────────────────────────────────────── */}
      {activeTab === 'allocation' && (
        <div style={styles.panelContainer}>
          <div style={styles.headerRow}>
            <div>
              <h2 style={styles.panelTitle}>Equipment Allocation & Logistics Hub</h2>
              <p style={styles.panelSubtitle}>
                Drag & drop assets between warehouse yards and active projects. Every transfer automatically generates security Gate Pass clearance records.
              </p>
            </div>
            <div style={{ display: 'flex', gap: '10px' }}>
              {selectedEqIds.length > 0 && canManageScope && (
                <button onClick={handleOpenDispatchModal} className="glass-button">
                  <Printer size={15} /> Dispatch Mobilization & Gate Pass ({selectedEqIds.length})
                </button>
              )}
            </div>
          </div>

          <div style={styles.splitGrid}>
            {/* Left Screen: Equipments */}
            <div
              className="glass-panel"
              style={{
                ...styles.splitColumn,
                ...(activeDropProjectId === 'left-eq-column' ? styles.dropZoneCardActive : {})
              }}
              onDragOver={(e) => handleDragOver(e, 'left-eq-column')}
              onDragLeave={handleDragLeave}
              onDrop={(e) => handleDrop(e, warehouses[0] || 'Riyadh Central Warehouse')}
            >
              <div style={styles.columnHeader}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                  <Truck size={18} style={{ color: 'var(--accent-orange)' }} />
                  <span style={styles.columnTitle}>Unallocated & Storage Assets ({filteredAllocEquipment.length})</span>
                </div>
                <div style={styles.columnActions}>
                  {selectedEqIds.length > 0 ? (
                    <button onClick={() => setSelectedEqIds([])} style={styles.miniBtn}>
                      Clear ({selectedEqIds.length})
                    </button>
                  ) : (
                    <button onClick={() => selectAllFilteredEq(filteredAllocEquipment)} style={styles.miniBtn}>
                      Select All
                    </button>
                  )}
                </div>
              </div>

              <div style={{ padding: '12px 16px', display: 'flex', gap: '8px' }}>
                <div style={{ ...styles.searchBox, flex: 1 }}>
                  <Search size={14} style={styles.searchIcon} />
                  <input
                    type="text"
                    placeholder="Search unallocated..."
                    value={allocEqSearch}
                    onChange={(e) => setAllocEqSearch(e.target.value)}
                    style={{ ...styles.searchInput, padding: '7px 10px 7px 32px' }}
                  />
                </div>
                <select
                  value={selectedWarehouseFilter}
                  onChange={(e) => setSelectedWarehouseFilter(e.target.value)}
                  style={{
                    background: 'var(--bg-surface)',
                    border: '1px solid var(--border-light)',
                    color: 'var(--text-primary)',
                    borderRadius: '6px',
                    padding: '0 8px',
                    fontSize: '11px',
                    fontWeight: '600',
                    cursor: 'pointer',
                    maxWidth: '150px'
                  }}
                >
                  <option value="All Warehouses" style={{ background: 'var(--bg-surface)', color: 'var(--text-primary)' }}>All Warehouses</option>
                  {warehouses.map(w => (
                    <option key={w} value={w} style={{ background: 'var(--bg-surface)', color: 'var(--text-primary)' }}>{w}</option>
                  ))}
                  <option value="__OTHER_LOCATIONS__" style={{ background: 'var(--bg-surface)', color: 'var(--text-primary)' }}>Other / Custom Locations</option>
                </select>
              </div>

              <div style={styles.draggableList}>
                {filteredAllocEquipment.map((eq) => {
                  const isSelected = selectedEqIds.includes(eq.id);
                  // Locked while under repair: the Service Log is the source of truth for when
                  // it's actually available again (see the handleSaveService resume-status
                  // sync), so it can't be reassigned to a project out from under the workshop.
                  const isLocked = eq.status === 'MAINTENANCE';
                  return (
                    <div
                      key={eq.id}
                      draggable={!isLocked}
                      onDragStart={(e) => !isLocked && handleDragStart(e, eq)}
                      title={isLocked ? 'Under maintenance — locked until the Service Log entry is marked Completed' : undefined}
                      style={{
                        ...styles.draggableItem,
                        ...(isSelected ? styles.draggableItemSelected : {}),
                        ...(isLocked ? { opacity: 0.55, cursor: 'not-allowed' } : {})
                      }}
                    >
                      <input
                        type="checkbox"
                        checked={isSelected}
                        disabled={isLocked}
                        onChange={() => !isLocked && toggleEqSelect(eq.id)}
                        style={styles.checkboxInput}
                        onClick={(e) => e.stopPropagation()}
                      />
                      <div style={styles.dragItemInfo} onClick={() => !isLocked && toggleEqSelect(eq.id)}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                          <strong style={styles.dragItemName}>{eq.name}</strong>
                          {eq.ownership === 'RENTED' && <span style={styles.badgeRented}>RENTED</span>}
                          {(eq.ownership === 'CO-OWNER' || eq.ownership === 'CO-OWNED') && (
                            <span style={styles.badgeCoOwner}>{eq.ownership}</span>
                          )}
                          {isLocked && <Wrench size={12} style={{ color: 'var(--accent-yellow, #eab308)' }} />}
                          {eq.assigned_to_user_email && (
                            <span title={`Assigned to ${currentAssigneeFor(eq)?.name || 'a person'}`} style={{ display: 'inline-flex' }}>
                              <User size={11} style={{ color: '#38bdf8' }} />
                            </span>
                          )}
                        </div>
                        <span style={styles.dragItemId}>
                          {eq.asset_id} • <span style={{ color: 'var(--accent-orange)' }}>{eq.location}</span> • {eq.currentH}h
                          {eq.assigned_to_user_email && <> • <span style={{ color: '#38bdf8' }}>{currentAssigneeFor(eq)?.name || 'Assigned'}</span></>}
                        </span>
                      </div>
                      <span
                        style={{
                          ...styles.statusBadge,
                          ...(eq.status === 'ACTIVE'
                            ? styles.statusGreen
                            : eq.status === 'MAINTENANCE'
                              ? styles.statusYellow
                              : styles.statusGrey)
                        }}
                      >
                        {eq.status}
                      </span>
                    </div>
                  );
                })}
                {filteredAllocEquipment.length === 0 && (
                  <div style={styles.emptyColText}>All machinery allocated, or no matching items.</div>
                )}
              </div>
            </div>

            {/* Right Screen: Projects & Warehouse Drop Zones */}
            <div className="glass-panel" style={styles.splitColumn}>
              <div style={styles.columnHeader}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                  <MapPin size={18} style={{ color: 'var(--accent-cyan)' }} />
                  <span style={styles.columnTitle}>Project Sites & Storage Targets</span>
                </div>
              </div>

              <div style={{ padding: '12px 16px' }}>
                <div style={styles.searchBox}>
                  <Search size={14} style={styles.searchIcon} />
                  <input
                    type="text"
                    placeholder="Search projects or storage yards..."
                    value={allocProjSearch}
                    onChange={(e) => setAllocProjSearch(e.target.value)}
                    style={{ ...styles.searchInput, padding: '7px 10px 7px 32px' }}
                  />
                </div>
              </div>

              <div style={styles.dropZoneList}>
                {/* Dynamically render all Warehouse drop targets */}
                {warehouses.map((whName) => {
                  if (allocProjSearch && !whName.toLowerCase().includes(allocProjSearch.toLowerCase())) {
                    return null;
                  }
                  const whEq = visibleEquipment.filter((e) => e.location === whName);
                  const isHovered = activeDropProjectId === whName;
                  const isSelected = selectedProjectId === whName;

                  return (
                    <div
                      key={whName}
                      onDragOver={(e) => handleDragOver(e, whName)}
                      onDragLeave={handleDragLeave}
                      onDrop={(e) => handleDrop(e, whName)}
                      onClick={() => setSelectedProjectId(isSelected ? null : whName)}
                      style={{
                        ...styles.dropZoneCard,
                        borderStyle: 'dashed',
                        borderColor: 'var(--text-muted)',
                        ...(isHovered ? styles.dropZoneCardActive : {}),
                        ...(isSelected ? { borderColor: 'var(--accent-orange)', boxShadow: 'var(--shadow-neon)' } : {}),
                        cursor: 'pointer'
                      }}
                    >
                      <div style={styles.dropCardHeader}>
                        <div style={styles.dropCardTitleRow}>
                          <Activity size={16} style={{ color: 'var(--text-secondary)' }} />
                          <span style={styles.dropCardTitle}>{whName}</span>
                        </div>
                        <span style={styles.dropCardBadge}>
                          {whEq.length} Asset{whEq.length === 1 ? '' : 's'}
                        </span>
                      </div>

                      <div style={styles.dropAllocatedPills}>
                        {whEq.map((eq) => {
                          const isLocked = eq.status === 'MAINTENANCE';
                          return (
                            <span
                              key={eq.id}
                              draggable={!isLocked}
                              onDragStart={(e) => !isLocked && handleDragStart(e, eq)}
                              style={{ ...styles.allocPill, cursor: isLocked ? 'not-allowed' : 'grab', ...(isLocked ? { opacity: 0.55 } : {}) }}
                              onClick={(e) => e.stopPropagation()}
                              title={isLocked ? 'Under maintenance — locked until the Service Log entry is marked Completed' : 'Drag to another project or column'}
                            >
                              {isLocked && <Wrench size={10} style={{ marginRight: '3px', verticalAlign: '-1px' }} />}
                              {eq.name} ({eq.asset_id})
                            </span>
                          );
                        })}
                      </div>
                    </div>
                  );
                })}

                {/* Unassigned / Other: assets whose location isn't a recognized warehouse or a
                    live project (stray text, typos, decommissioned sites). Not a drop target —
                    just a visible holding area so these assets can be dragged into a real
                    warehouse or project card instead of being invisible everywhere. */}
                {orphanedAllocEquipment.length > 0 && (
                  !allocProjSearch || 'unassigned other'.includes(allocProjSearch.toLowerCase())
                ) && (
                  <div
                    style={{
                      ...styles.dropZoneCard,
                      borderStyle: 'dashed',
                      borderColor: 'var(--accent-red, #e05252)'
                    }}
                  >
                    <div style={styles.dropCardHeader}>
                      <div style={styles.dropCardTitleRow}>
                        <AlertTriangle size={16} style={{ color: 'var(--accent-red, #e05252)' }} />
                        <span style={styles.dropCardTitle}>Unassigned / Other Locations</span>
                      </div>
                      <span style={styles.dropCardBadge}>
                        {orphanedAllocEquipment.length} Asset{orphanedAllocEquipment.length === 1 ? '' : 's'}
                      </span>
                    </div>
                    <div style={styles.dropCardSub}>
                      Location doesn't match a known warehouse or active project — drag to reassign.
                    </div>

                    <div style={styles.dropAllocatedPills}>
                      {orphanedAllocEquipment.map((eq) => {
                        const isLocked = eq.status === 'MAINTENANCE';
                        return (
                          <span
                            key={eq.id}
                            draggable={!isLocked}
                            onDragStart={(e) => !isLocked && handleDragStart(e, eq)}
                            style={{ ...styles.allocPill, borderColor: 'var(--accent-red, #e05252)', cursor: isLocked ? 'not-allowed' : 'grab', ...(isLocked ? { opacity: 0.55 } : {}) }}
                            onClick={(e) => e.stopPropagation()}
                            title={isLocked ? 'Under maintenance — locked until the Service Log entry is marked Completed' : `Currently: "${eq.location || 'blank'}" — drag to reassign`}
                          >
                            {isLocked && <Wrench size={10} style={{ marginRight: '3px', verticalAlign: '-1px' }} />}
                            {eq.name} ({eq.asset_id}) • {eq.location || 'blank'}
                          </span>
                        );
                      })}
                    </div>
                  </div>
                )}

                {/* Real Projects drop zones */}
                {filteredAllocProjects.map((project) => {
                  const projectEq = visibleEquipment.filter((e) => e.location === project.name);
                  const isHovered = activeDropProjectId === project.id;
                  const isSelected = selectedProjectId === project.id;
                  return (
                    <div
                      key={project.id}
                      onDragOver={(e) => handleDragOver(e, project.id)}
                      onDragLeave={handleDragLeave}
                      onDrop={(e) => handleDrop(e, project.name)}
                      onClick={() => setSelectedProjectId(isSelected ? null : project.id)}
                      style={{
                        ...styles.dropZoneCard,
                        ...(isHovered ? styles.dropZoneCardActive : {}),
                        ...(isSelected ? { borderColor: 'var(--accent-cyan)', boxShadow: 'var(--shadow-cyan)' } : {}),
                        cursor: 'pointer'
                      }}
                    >
                      <div style={styles.dropCardHeader}>
                        <div style={styles.dropCardTitleRow}>
                          <MapPin size={16} style={{ color: isHovered ? 'var(--accent-orange)' : 'var(--accent-cyan)' }} />
                          <span style={styles.dropCardTitle}>{project.name}</span>
                        </div>
                        <span style={styles.dropCardBadge}>
                          {projectEq.length} Asset{projectEq.length === 1 ? '' : 's'}
                        </span>
                      </div>
                      <div style={styles.dropCardSub}>
                        <span>Client: {project.client}</span> • <span>Location: {project.location}</span>
                      </div>

                      <div style={styles.dropAllocatedPills}>
                        {projectEq.map((eq) => {
                          const isLocked = eq.status === 'MAINTENANCE';
                          return (
                            <span
                              key={eq.id}
                              draggable={!isLocked}
                              onDragStart={(e) => !isLocked && handleDragStart(e, eq)}
                              style={{ ...styles.allocPill, borderColor: 'var(--accent-orange)', color: 'var(--text-primary)', cursor: isLocked ? 'not-allowed' : 'grab', ...(isLocked ? { opacity: 0.55 } : {}) }}
                              onClick={(e) => e.stopPropagation()}
                              title={isLocked ? 'Under maintenance — locked until the Service Log entry is marked Completed' : 'Drag to relocate'}
                            >
                              {isLocked && <Wrench size={10} style={{ marginRight: '3px', verticalAlign: '-1px' }} />}
                              {eq.name} ({eq.asset_id})
                            </span>
                          );
                        })}
                        {projectEq.length === 0 && (
                          <span style={{ fontSize: '11px', color: 'var(--text-muted)' }}>No machinery allocated</span>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>

          {/* Recent Movement Log & Gate Pass Feed */}
          <div className="glass-panel" style={{ ...styles.tableCard, marginTop: '20px' }}>
            <div style={{ padding: '16px 20px', borderBottom: '1px solid var(--border-light)', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                <ShieldCheck size={18} color="var(--accent-orange)" />
                <h3 style={{ margin: 0, fontSize: '15px', fontWeight: '700', color: 'var(--text-primary)' }}>
                  Chain-of-Custody Movement Audit Log & Security Gate Passes
                </h3>
              </div>
            </div>

            <table style={styles.table}>
              <thead>
                <tr>
                  <th style={styles.th}>GATE PASS REF</th>
                  <th style={styles.th}>EQUIPMENT ASSET</th>
                  <th style={styles.th}>FROM ORIGIN</th>
                  <th style={styles.th}>TO DESTINATION</th>
                  <th style={styles.th}>TRANSPORTER / DRIVER</th>
                  <th style={styles.th}>TIMESTAMP</th>
                  <th style={{ ...styles.th, textAlign: 'right' }}>PASS ACTION</th>
                </tr>
              </thead>
              <tbody>
                {scopedTransfers.slice(0, 8).map((t) => {
                  const targetEq = (visibleEquipment || []).find(e => e.id === t.equipment_id);
                  return (
                    <tr key={t.id} style={styles.tr}>
                      <td style={styles.td}>
                        <strong style={{ color: 'var(--accent-orange)', fontFamily: 'monospace' }}>
                          {t.gate_pass_ref || `GP-${t.id.slice(-6).toUpperCase()}`}
                        </strong>
                      </td>
                      <td style={styles.td}>
                        <strong>{t.equipment_name}</strong>
                        <div style={styles.itemMuted}>{t.asset_id}</div>
                      </td>
                      <td style={styles.td}>{t.from_location}</td>
                      <td style={styles.td}>
                        <span style={{ color: 'var(--accent-cyan)', fontWeight: '600' }}>{t.to_location}</span>
                      </td>
                      <td style={styles.td}>
                        <div>{t.driver_name || 'Lowbed Driver'}</div>
                        <div style={styles.itemMuted}>{t.transport_vehicle || 'Carrier'}</div>
                      </td>
                      <td style={styles.td}>{t.timestamp ? t.timestamp.split('T')[0] : 'Today'}</td>
                      <td style={{ ...styles.td, textAlign: 'right' }}>
                        <button
                          onClick={() => setActiveGatePassTransfer({ ...t, equipment: targetEq })}
                          className="glass-button"
                          style={{ padding: '5px 12px', fontSize: '11px', display: 'inline-flex', alignItems: 'center', gap: '5px' }}
                        >
                          <Printer size={13} /> View Gate Pass
                        </button>
                      </td>
                    </tr>
                  );
                })}

                {(equipmentTransfers || []).length === 0 && (
                  <tr>
                    <td colSpan={7} style={{ ...styles.td, textAlign: 'center', color: 'var(--text-secondary)', padding: '24px' }}>
                      No equipment transfer history registered yet. Drag & drop assets above to create transfer gate passes.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>

          {/* Vehicle Custody Handover & Return Protocol Section */}
          {scope === 'fleet' && (
            <div style={{ marginTop: '24px' }}>
              <div style={styles.headerRow}>
                <div>
                  <h3 style={{ ...styles.panelTitle, fontSize: '15px' }}>
                    Vehicle Custody & Handover Protocols
                  </h3>
                  <p style={styles.panelSubtitle}>
                    Official driver custody assignments, returns, Tamm safety checklists, and signed clearance receipts.
                  </p>
                </div>
                {canManageScope && (
                  <button onClick={() => handleOpenCustody()} className="glass-button" style={styles.addBtn}>
                    <Plus size={15} /> New Custody Protocol
                  </button>
                )}
              </div>

              <div className="glass-panel" style={{ ...styles.tableContainer, overflowX: 'auto', marginTop: '10px' }}>
                <table style={styles.table}>
                  <thead>
                    <tr>
                      <th style={styles.th}>Type & Ref</th>
                      <th style={styles.th}>Vehicle Asset</th>
                      <th style={styles.th}>Date</th>
                      <th style={styles.th}>Recipient / Driver</th>
                      <th style={styles.th}>Project / Site</th>
                      <th style={styles.th}>Odometer & Fuel</th>
                      <th style={styles.th}>Safety Checklist</th>
                      <th style={{ ...styles.th, textAlign: 'right' }}>Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {fleetCustodyRecords.map((c) => (
                      <tr key={c.id} style={styles.tr}>
                        <td style={styles.td}>
                          <span style={{
                            ...styles.statusBadge,
                            background: c.handover_type === 'HANDOVER' ? 'rgba(56, 189, 248, 0.15)' : 'rgba(249, 115, 22, 0.15)',
                            color: c.handover_type === 'HANDOVER' ? '#38bdf8' : 'var(--accent-orange)',
                            border: `1px solid ${c.handover_type === 'HANDOVER' ? 'rgba(56, 189, 248, 0.3)' : 'rgba(249, 115, 22, 0.3)'}`,
                            fontWeight: '700'
                          }}>
                            {c.handover_type === 'HANDOVER' ? '🟢 HANDOVER' : '🔄 RETURN'}
                          </span>
                          <div style={{ fontSize: '10px', color: 'var(--text-muted)', marginTop: '2px', fontFamily: 'monospace' }}>
                            {formatEquipmentLogRef('CUST', c.id)}
                          </div>
                        </td>

                        <td style={styles.td}>
                          <strong style={{ fontSize: '12px', color: 'var(--text-primary)' }}>{c.equipment_name}</strong>
                          <div style={{ fontSize: '11px', color: 'var(--text-muted)', fontFamily: 'monospace' }}>
                            {c.plate_number ? `Plate: ${c.plate_number}` : c.asset_id}
                          </div>
                        </td>

                        <td style={{ ...styles.td, whiteSpace: 'nowrap', fontSize: '12px' }}>
                          {c.handover_date ? c.handover_date.split('T')[0] : '—'}
                        </td>

                        <td style={styles.td}>
                          <div style={{ fontWeight: '700', fontSize: '12px', color: 'var(--text-primary)' }}>
                            {c.recipient_name}
                          </div>
                          <div style={{ fontSize: '11px', color: 'var(--text-muted)', fontFamily: 'monospace' }}>
                            Iqama: {c.recipient_iqama} ({c.recipient_role})
                          </div>
                        </td>

                        <td style={styles.td}>
                          <span style={{ fontSize: '12px', color: 'var(--accent-cyan)' }}>
                            {c.project_name || 'Central Fleet'}
                          </span>
                        </td>

                        <td style={styles.td}>
                          <div style={{ fontSize: '12px', fontWeight: '600' }}>
                            {Number(c.odometer_km || 0).toLocaleString()} KM
                          </div>
                          <div style={{ fontSize: '11px', color: 'var(--text-muted)' }}>
                            Fuel: <strong>{c.fuel_level || 'FULL'}</strong>
                          </div>
                        </td>

                        <td style={styles.td}>
                          <div style={{ display: 'flex', gap: '4px', fontSize: '11px' }}>
                            <span title={c.spare_tire ? 'Spare tire present' : 'Missing spare tire'} style={{ color: c.spare_tire ? '#10b981' : '#ef4444' }}>
                              {c.spare_tire ? '✓ Tire' : '✗ Tire'}
                            </span>
                            <span>•</span>
                            <span title={c.tools_and_jack ? 'Tools & jack present' : 'Missing tools'} style={{ color: c.tools_and_jack ? '#10b981' : '#ef4444' }}>
                              {c.tools_and_jack ? '✓ Jack' : '✗ Jack'}
                            </span>
                            <span>•</span>
                            <span title={c.fire_extinguisher ? 'Fire extinguisher valid' : 'Missing extinguisher'} style={{ color: c.fire_extinguisher ? '#10b981' : '#ef4444' }}>
                              {c.fire_extinguisher ? '✓ Ext' : '✗ Ext'}
                            </span>
                          </div>
                        </td>

                        <td style={{ ...styles.td, textAlign: 'right', whiteSpace: 'nowrap' }}>
                          <div style={{ display: 'flex', gap: '6px', justifyContent: 'flex-end' }}>
                            <button
                              onClick={() => {
                                setViewingCustodySlip(c);
                                setShowCustodySlipModal(true);
                              }}
                              className="glass-button"
                              style={{ padding: '5px 10px', fontSize: '11px', display: 'inline-flex', alignItems: 'center', gap: '4px' }}
                            >
                              <Printer size={13} /> View Slip
                            </button>
                            {canManageScope && (
                              <button
                                onClick={() => handleDeleteCustody(c)}
                                style={{ ...styles.microBtn, color: '#ef4444' }}
                                title="Delete Custody Record"
                              >
                                <Trash2 size={12} />
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    ))}

                    {fleetCustodyRecords.length === 0 && (
                      <tr>
                        <td colSpan={8} style={{ ...styles.td, textAlign: 'center', color: 'var(--text-secondary)', padding: '24px' }}>
                          No vehicle custody handover records logged yet. Click "+ New Custody Protocol" to record a driver vehicle assignment or return.
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      )}

      {/* ────────────────────────────────────────────────────────────────────────
          TAB 4: SERVICE LOGS & PREVENTIVE
      ──────────────────────────────────────────────────────────────────────── */}
      {activeTab === 'service' && (
        <div style={styles.panelContainer}>
          {/* Header */}
          <div style={styles.headerRow}>
            <div>
              <h2 style={styles.panelTitle} className="font-mono">Maintenance & Preventive Service Logs</h2>
              <p style={styles.panelSubtitle}>
                Track routine service intervals (250h, 500h, 1000h), emergency repairs, and major overhauls with executive sign-off.
              </p>
            </div>
            {canManageScope && (
              <button onClick={handleOpenAddService} className="glass-button">
                <Plus size={16} /> Log Maintenance Event
              </button>
            )}
          </div>

          {/* Stats Row */}
          <div style={styles.statsRow}>
            <div className="glass-panel" style={styles.statCard}>
              <div style={styles.statIconContainer}>
                <Calendar size={22} style={{ color: 'var(--accent-cyan)' }} />
              </div>
              <div style={styles.statContent}>
                <span style={styles.statLabel}>Upcoming Services</span>
                <strong style={styles.statValue}>{upcomingServices}</strong>
              </div>
            </div>
            <div className="glass-panel" style={styles.statCard}>
              <div style={styles.statIconContainer}>
                <Clock size={22} style={{ color: 'var(--accent-amber)' }} />
              </div>
              <div style={styles.statContent}>
                <span style={styles.statLabel}>Active Repairs</span>
                <strong style={styles.statValue}>{activeRepairs}</strong>
              </div>
            </div>
            <div className="glass-panel" style={styles.statCard}>
              <div style={styles.statIconContainer}>
                <TrendingUp size={22} style={{ color: 'var(--accent-emerald)' }} />
              </div>
              <div style={styles.statContent}>
                <span style={styles.statLabel}>Average Service Cost</span>
                <strong style={styles.statValue}>{avgCost}</strong>
              </div>
            </div>
          </div>

          {/* Search Box */}
          <div style={styles.actionFilterRow}>
            <div style={styles.searchBox}>
              <Search size={16} style={styles.searchIcon} />
              <input
                type="text"
                placeholder="Search by equipment, plate number, service type, parts, notes, technician, or status..."
                value={serviceSearch}
                onChange={(e) => setServiceSearch(e.target.value)}
                style={styles.searchInput}
              />
            </div>
          </div>

          {/* Service Log Table */}
          <div className="glass-panel" style={styles.tableCard}>
            <table style={styles.table}>
              <thead>
                <tr>
                  <th style={styles.th}>LOG ID</th>
                  <th style={styles.th}>EQUIPMENT ASSET</th>
                  <th style={styles.th}>SERVICE TYPE &amp; WORK LOGGED</th>
                  <th style={styles.th}>METER READING</th>
                  <th style={styles.th}>DATE</th>
                  <th style={styles.th}>STATUS</th>
                  <th style={styles.th}>GROSS TOTAL</th>
                  {canManageScope && <th style={{ ...styles.th, textAlign: 'right' }}>ACTIONS</th>}
                </tr>
              </thead>
              <tbody>
                {filteredMaintenance.length === 0 && (
                  <EmptyTableRow colSpan={8} title="No service records yet" hint="Logged maintenance and service events appear here." />
                )}
                {filteredMaintenance.map((m) => {
                  const isApproved = m.status === 'Approved' || m.status === 'Completed';
                  const isPending = m.status === 'Pending Approval' || m.status === 'Pending' || m.status === 'In Progress' || m.status === 'Scheduled';
                  const isRejected = m.status === 'Rejected';
                  const matchedMaintEq = (visibleEquipment || []).find(eq => eq.id === m.equipment_id);
                  const meterUnit = matchedMaintEq?.tracking_type === 'KM' ? 'KM' : 'Hrs';
                  const effectiveMeterReading = (m.meter_reading != null && Number(m.meter_reading) > 0)
                    ? m.meter_reading
                    : matchedMaintEq?.current_hours;
                  const serviceTitle = m.service_type || m.maintenance_type;
                  const serviceBadges = hydrateServiceItemsFromRecord(m).map(formatServiceItemBadge);
                  const showDescription = m.description && !m.description.startsWith(`${serviceTitle} for asset `);

                  return (
                    <tr key={m.id} style={styles.tr}>
                      <td style={styles.td}>
                        <span style={{ color: 'var(--accent-orange)', fontWeight: 'bold' }}>
                          {formatEquipmentLogRef('MAINT', m.id)}
                        </span>
                      </td>
                      <td style={styles.td}>
                        <div>
                          <div style={{ display: 'flex', alignItems: 'center', gap: '6px', flexWrap: 'wrap' }}>
                            <strong style={styles.itemName}>{m.equipment_name}</strong>
                            {matchedMaintEq?.plate_number && (
                              <span style={styles.plateBadge}>{matchedMaintEq.plate_number}</span>
                            )}
                            {matchedMaintEq?.plate_number_ar && (
                              <span style={{ ...styles.plateBadge, direction: 'rtl', fontFamily: 'inherit', background: 'rgba(255, 255, 255, 0.05)' }}>
                                {matchedMaintEq.plate_number_ar}
                              </span>
                            )}
                          </div>
                          {(() => {
                            const workshops = formatWorkshopsSummary(m);
                            const primary = workshops[0];
                            const secondary = workshops[1];
                            return (
                              <>
                                <div style={styles.itemMuted}>
                                  {matchedMaintEq?.asset_id ? `ID: ${matchedMaintEq.asset_id} • ` : ''}
                                  {m.entry_mode === MAINT_ENTRY_MODES.DEALER_BILL ? 'Workshop: ' : 'Tech: '}
                                  {primary?.name || m.dealer_name || m.tech_name || m.service_provider}
                                  {primary?.workDone ? ` (${primary.workDone})` : ''}
                                </div>
                                {secondary && (
                                  <div style={styles.itemMuted}>
                                    Workshop 2: {secondary.name}
                                    {secondary.workDone ? ` (${secondary.workDone})` : ''}
                                  </div>
                                )}
                              </>
                            );
                          })()}
                          {(m.invoice_no || m.entry_mode === MAINT_ENTRY_MODES.DEALER_BILL) && (
                            <div style={{ display: 'flex', alignItems: 'center', gap: '5px', flexWrap: 'wrap', marginTop: '4px' }}>
                              {m.invoice_no && (
                                <span style={{
                                  fontSize: '10px',
                                  fontWeight: '700',
                                  padding: '1px 6px',
                                  borderRadius: '4px',
                                  background: 'rgba(249, 115, 22, 0.12)',
                                  color: 'var(--accent-orange)',
                                  border: '1px solid rgba(249, 115, 22, 0.28)'
                                }}>
                                  INV #{m.invoice_no}
                                </span>
                              )}
                              {m.payment_type && (
                                <span style={{
                                  fontSize: '10px',
                                  fontWeight: '600',
                                  padding: '1px 6px',
                                  borderRadius: '4px',
                                  background: m.payment_type === 'CREDIT' ? 'rgba(245, 158, 11, 0.12)' : 'rgba(16, 185, 129, 0.12)',
                                  color: m.payment_type === 'CREDIT' ? '#f59e0b' : '#10b981',
                                  border: `1px solid ${m.payment_type === 'CREDIT' ? 'rgba(245, 158, 11, 0.28)' : 'rgba(16, 185, 129, 0.28)'}`
                                }}>
                                  {getPaymentTypeLabel(m.payment_type)}
                                </span>
                              )}
                            </div>
                          )}
                          {m.status === 'Pending Approval' && (
                            <div style={{ fontSize: '10px', color: '#f59e0b', marginTop: '2px', fontWeight: '600', display: 'flex', alignItems: 'center', gap: '3px' }}>
                              <span>⏳ Awaiting Executive Sign-Off</span>
                            </div>
                          )}
                          {isRejected && m.rejection_reason && (
                            <div style={{ fontSize: '11px', color: '#f43f5e', marginTop: '4px', background: 'rgba(244, 63, 94, 0.1)', padding: '3px 6px', borderRadius: '4px', borderLeft: '2px solid #f43f5e' }}>
                              <strong>Audit Note:</strong> {m.rejection_reason}
                            </div>
                          )}
                        </div>
                      </td>
                      <td style={styles.td}>
                        <div>{serviceTitle}</div>
                        {showDescription && (
                          <div style={{ fontSize: '11px', color: 'var(--text-secondary)', marginTop: '2px', maxWidth: '340px', whiteSpace: 'normal' }}>
                            {m.description}
                          </div>
                        )}
                        {serviceBadges.length > 0 && (
                          <div style={{ display: 'flex', gap: '4px', flexWrap: 'wrap', marginTop: '4px' }}>
                            {serviceBadges.map((b, idx) => (
                              <span
                                key={`${m.id}-svc-${idx}`}
                                style={{
                                  fontSize: '9.5px',
                                  padding: '1px 6px',
                                  borderRadius: '3px',
                                  background: b.tint.bg,
                                  color: b.tint.color,
                                  border: `1px solid ${b.tint.border}`,
                                  display: 'inline-flex',
                                  alignItems: 'center',
                                  gap: '4px'
                                }}
                              >
                                <span style={{ width: '5px', height: '5px', borderRadius: '50%', background: b.tint.color, flexShrink: 0 }} />
                                <span>{b.label}</span>
                              </span>
                            ))}
                          </div>
                        )}
                      </td>
                      <td style={styles.td}>
                        {effectiveMeterReading != null && Number(effectiveMeterReading) > 0
                          ? `${Number(effectiveMeterReading).toLocaleString()} ${meterUnit}`
                          : '—'}
                      </td>
                      <td style={styles.td}>{m.date || m.scheduled_date}</td>
                      <td style={styles.td}>
                        <span
                          style={{
                            ...styles.statusBadge,
                            ...(isApproved
                              ? styles.statusGreen
                              : isRejected
                                ? styles.statusRed
                                : isPending
                                  ? styles.statusYellow
                                  : styles.statusBlue)
                          }}
                        >
                          {m.status}
                        </span>
                      </td>
                      <td style={styles.td}>
                        <span style={{ fontWeight: '700' }}>
                          {formatCurrency((m.cost || 0))}
                        </span>
                      </td>
                      {canManageScope && (
                        <td style={{ ...styles.td, textAlign: 'right', position: 'relative' }}>
                          <div style={{ position: 'relative', display: 'inline-block' }}>
                            <button
                              onClick={(e) => {
                                e.stopPropagation();
                                setOpenKebabId(openKebabId === `service-${m.id}` ? null : `service-${m.id}`);
                              }}
                              style={styles.kebabBtn}
                              title="Actions Menu"
                            >
                              <MoreVertical size={16} color="var(--text-primary)" />
                            </button>

                            {openKebabId === `service-${m.id}` && (
                              <div style={styles.kebabMenu} onClick={(e) => e.stopPropagation()}>
                                {(m.entry_mode === MAINT_ENTRY_MODES.DEALER_BILL || m.invoice_no || (Array.isArray(m.bill_items) && m.bill_items.length > 0) || Number(m.cost) > 0) && (
                                  <>
                                    <button
                                      onClick={() => {
                                        setOpenKebabId(null);
                                        setViewingDealerBill(m);
                                      }}
                                      style={styles.kebabItem}
                                    >
                                      <Receipt size={14} color="var(--accent-orange)" />
                                      <span>View / Print Bill</span>
                                    </button>
                                    <div style={styles.kebabDivider} />
                                  </>
                                )}
                                <button
                                  onClick={() => {
                                    setOpenKebabId(null);
                                    handleOpenEditService(m);
                                  }}
                                  style={styles.kebabItem}
                                >
                                  <Edit size={14} color="var(--accent-amber)" />
                                  <span>Edit Service Log</span>
                                </button>

                                <div style={styles.kebabDivider} />

                                <button
                                  onClick={() => {
                                    setOpenKebabId(null);
                                    handleDeleteService(m.id);
                                  }}
                                  style={styles.kebabItemDanger}
                                >
                                  <Trash2 size={14} color="var(--accent-ruby)" />
                                  <span>Delete Service Log</span>
                                </button>
                              </div>
                            )}
                          </div>
                        </td>
                      )}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* ────────────────────────────────────────────────────────────────────────
          TAB 5: FUEL METRICS & TELEMETRY
      ──────────────────────────────────────────────────────────────────────── */}
      {activeTab === 'fuel' && (
        <div style={styles.panelContainer}>
          {/* Header */}
          <div style={styles.headerRow}>
            <div>
              <h2 style={styles.panelTitle} className="font-mono">Fuel Telemetry & Pump Dispensation</h2>
              <p style={styles.panelSubtitle}>Monitor fuel consumption, SAR/Liter efficiency, and operating hour readings across project sites.</p>
            </div>
            {canManageScope && (
              <button onClick={handleOpenAddFuel} className="glass-button">
                <Plus size={16} /> Log Fuel Usage
              </button>
            )}
          </div>

          {/* Top layout: Chart + Side Stats */}
          <div className="split-grid" style={styles.fuelTopGrid}>
            <div className="glass-panel" style={styles.fuelChartCard}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '16px' }}>
                <div>
                  <h4 style={{ fontSize: '15px', fontWeight: '700', color: 'var(--text-primary)', margin: 0 }}>Consumption Trend</h4>
                  <p style={{ fontSize: '11px', color: 'var(--text-muted)', marginTop: '4px' }}>Weekly Fuel Dispensation (Liters)</p>
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                  <span style={{ width: 10, height: 10, borderRadius: '50%', background: '#f97316', display: 'inline-block' }} />
                  <span style={{ fontSize: '11px', fontWeight: '600', color: 'var(--text-secondary)' }}>Liters</span>
                </div>
              </div>
              <div style={{ height: '240px' }}>
                <Line
                  data={{
                    labels: fuelWeeklyData.map(d => d.name),
                    datasets: [
                      {
                        label: 'Fuel Consumption',
                        data: fuelWeeklyData.map(d => d.val),
                        borderColor: '#f97316',
                        backgroundColor: 'rgba(249,115,22,0.15)',
                        borderWidth: 2.5,
                        pointRadius: 3,
                        fill: true,
                        tension: 0.4
                      }
                    ]
                  }}
                  options={{
                    responsive: true,
                    maintainAspectRatio: false,
                    scales: {
                      y: { beginAtZero: true, grid: { color: 'rgba(255,255,255,0.05)' } },
                      x: { grid: { display: false } }
                    }
                  }}
                />
              </div>
            </div>

            <div style={styles.fuelKpiCol}>
              <div className="glass-panel" style={styles.fuelKpiCard}>
                <div style={styles.fuelKpiHeader}>
                  <span style={styles.kpiLabel}>Daily Consumption</span>
                  <Droplet size={18} style={{ color: 'var(--accent-orange)' }} />
                </div>
                <strong style={styles.kpiValue}>
                  {avgDailyConsumption.toLocaleString('en-US', { maximumFractionDigits: 1 })} L
                </strong>
                <span style={styles.kpiSub}>Across all active sites</span>
              </div>

              <div className="glass-panel" style={styles.fuelKpiCard}>
                <div style={styles.fuelKpiHeader}>
                  <span style={styles.kpiLabel}>Total Fuel Cost</span>
                  <Gauge size={18} style={{ color: 'var(--accent-cyan)' }} />
                </div>
                <strong style={styles.kpiValue}>
                  {formatCurrency(totalFuelCost)}
                </strong>
                <span style={styles.kpiSub}>Avg: {formatRate(avgFuelPricePerLiter, 'L')}</span>
              </div>
            </div>
          </div>

          {/* Refueling Table */}
          <div className="glass-panel" style={styles.tableCard}>
            <table style={styles.table}>
              <thead>
                <tr>
                  <th style={styles.th}>ASSET</th>
                  <th style={styles.th}>VOLUME USED</th>
                  <th style={styles.th}>COST (SAR)</th>
                  <th style={styles.th}>METER AT PUMP</th>
                  <th style={styles.th}>LOCATION</th>
                  <th style={styles.th}>OPERATOR / DRIVER</th>
                  <th style={styles.th}>TIME</th>
                  {canManageScope && <th style={{ ...styles.th, textAlign: 'right' }}>ACTIONS</th>}
                </tr>
              </thead>
              <tbody>
                {filteredFuel.length === 0 && (
                  <EmptyTableRow colSpan={8} title="No fuel logged yet" hint="Refuelling and meter readings appear here once they are logged." />
                )}
                {filteredFuel.map((f) => {
                  const matchedFuelEq = (visibleEquipment || []).find(eq => eq.id === f.equipment_id);
                  const fuelMeterUnit = matchedFuelEq?.tracking_type === 'KM' ? 'KM' : 'Hrs';
                  return (
                  <tr key={f.id} style={styles.tr}>
                    <td style={styles.td}>
                      <strong style={styles.itemName}>{f.equipment_name}</strong>
                    </td>
                    <td style={styles.td}>{f.volume} L</td>
                    <td style={styles.td}>
                      <strong style={styles.costHighlight}>{formatCurrency(f.cost)}</strong>
                    </td>
                    <td style={styles.td}>{f.meter_reading ? `${f.meter_reading} ${fuelMeterUnit}` : '—'}</td>
                    <td style={styles.td}>
                      <span style={styles.locationContainer}>
                        <MapPin size={12} style={{ color: 'var(--text-muted)', marginRight: '4px' }} />
                        {f.location}
                      </span>
                    </td>
                    <td style={styles.td}>{f.operator}</td>
                    <td style={styles.td}>{f.time}</td>
                    {canManageScope && (
                      <td style={{ ...styles.td, textAlign: 'right', position: 'relative' }}>
                        <div style={{ position: 'relative', display: 'inline-block' }}>
                          <button
                            onClick={(e) => {
                              e.stopPropagation();
                              setOpenKebabId(openKebabId === `fuel-${f.id}` ? null : `fuel-${f.id}`);
                            }}
                            style={styles.kebabBtn}
                            title="Actions Menu"
                          >
                            <MoreVertical size={16} color="var(--text-primary)" />
                          </button>

                          {openKebabId === `fuel-${f.id}` && (
                            <div style={styles.kebabMenu} onClick={(e) => e.stopPropagation()}>
                              <button
                                onClick={() => {
                                  setOpenKebabId(null);
                                  handleOpenEditFuel(f);
                                }}
                                style={styles.kebabItem}
                              >
                                <Edit size={14} color="var(--accent-amber)" />
                                <span>Edit Fuel Log</span>
                              </button>

                              <div style={styles.kebabDivider} />

                              <button
                                onClick={() => {
                                  setOpenKebabId(null);
                                  handleDeleteFuel(f.id);
                                }}
                                style={styles.kebabItemDanger}
                              >
                                <Trash2 size={14} color="var(--accent-ruby)" />
                                <span>Delete Fuel Log</span>
                              </button>
                            </div>
                          )}
                        </div>
                      </td>
                    )}
                  </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* ────────────────────────────────────────────────────────────────────────
          TAB 6: TCO & UTILIZATION ANALYTICS
      ──────────────────────────────────────────────────────────────────────── */}
      {activeTab === 'tco' && (
        <div style={styles.panelContainer}>
          <div style={styles.headerRow}>
            <div>
              <h2 style={styles.panelTitle}>Total Cost of Ownership (TCO) & Efficiency</h2>
              <p style={styles.panelSubtitle}>
                Consolidated financial analysis per equipment asset: Total Operating Cost (Fuel + Maintenance + Rental) vs. Operating Hours (SAR/hour).
              </p>
            </div>
          </div>

          <div className="glass-panel" style={styles.tableCard}>
            <table style={styles.table}>
              <thead>
                <tr>
                  <th style={styles.th}>EQUIPMENT ASSET</th>
                  <th style={styles.th}>OWNERSHIP</th>
                  <th style={styles.th}>OPERATING HOURS</th>
                  <th style={styles.th}>MAINTENANCE SPEND</th>
                  <th style={styles.th}>FUEL SPEND</th>
                  <th style={styles.th}>TOTAL OPERATING COST</th>
                  <th style={styles.th}>COST / OPERATING HOUR</th>
                  <th style={{ ...styles.th, textAlign: 'right' }}>DETAILS</th>
                </tr>
              </thead>
              <tbody>
                {evaluatedEquipment.length === 0 && (
                  <EmptyTableRow colSpan={8} title="No cost data yet" hint="Operating hours, service and fuel spend per item appear here as they are recorded." />
                )}
                {evaluatedEquipment.map((eq) => (
                  <tr key={eq.id} style={styles.tr}>
                    <td style={styles.td}>
                      <strong style={styles.itemName}>{eq.name}</strong>
                      <div style={styles.itemMuted}>{eq.asset_id} • {eq.type}</div>
                    </td>
                    <td style={styles.td}>
                      <span style={{
                        ...styles.statusBadge,
                        color: eq.ownership === 'RENTED'
                          ? '#38bdf8'
                          : (eq.ownership === 'CO-OWNER' || eq.ownership === 'CO-OWNED')
                            ? '#c084fc'
                            : 'var(--accent-emerald, #059669)'
                      }}>
                        {eq.ownership}
                      </span>
                    </td>
                    <td style={styles.td}>
                      <strong>{eq.currentH.toLocaleString()} Hrs</strong>
                    </td>
                    <td style={{ ...styles.td, whiteSpace: 'nowrap' }}>{formatCurrency(eq.eqMaintTotal)}</td>
                    <td style={styles.td}>
                      {formatCurrency(eq.eqFuelTotal)} ({eq.eqFuelLiters.toLocaleString()} L)
                    </td>
                    <td style={styles.td}>
                      <strong style={{ color: 'var(--accent-orange)' }}>
                        {formatCurrency(eq.tcoTotal)}
                      </strong>
                    </td>
                    <td style={styles.td}>
                      <span style={{
                        fontWeight: '700',
                        padding: '3px 8px',
                        borderRadius: '4px',
                        background: 'rgba(56, 189, 248, 0.1)',
                        color: 'var(--accent-cyan)'
                      }}>
                        {formatRate(eq.costPerHour, 'h')}
                      </span>
                    </td>
                    <td style={{ ...styles.td, textAlign: 'right' }}>
                      <button
                        onClick={() => {
                          setDetailAsset(eq);
                          setDetailActiveTab('tco');
                        }}
                        className="glass-button"
                        style={{ padding: '5px 12px', fontSize: '11px' }}
                      >
                        <Coins size={12} /> Financial View
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* ═══ FIXED ASSET DEPRECIATION TAB ═══════════════════════════════════════ */}
      {activeTab === 'depreciation' && canRunDepreciation && (() => {
        const ownedAssets = (evaluatedEquipment || []).filter(eq => eq.ownership === 'OWNED' || eq.ownership === 'CO-OWNER' || eq.ownership === 'CO-OWNED');
        const depreciableAssets = ownedAssets.filter(eq => Number(eq.purchase_cost) > 0 && Number(eq.useful_life_years) > 0);
        const totalBookValue = depreciableAssets.reduce((s, eq) => {
          const cost = Number(eq.purchase_cost) || 0;
          const accum = Number(eq.accumulated_depreciation) || 0;
          return s + Math.max(0, cost - accum);
        }, 0);
        const totalAccumDep = depreciableAssets.reduce((s, eq) => s + (Number(eq.accumulated_depreciation) || 0), 0);
        const periodHistory = (depreciationEntries || [])
          .slice()
          .sort((a, b) => (b.posted_at || b.created_at || '').localeCompare(a.posted_at || a.created_at || ''));

        return (
          <div style={styles.panelContainer}>
            <div style={styles.headerRow}>
              <div>
                <h2 style={styles.panelTitle}>Fixed Asset Depreciation</h2>
                <p style={styles.panelSubtitle}>
                  Straight-line depreciation for OWNED / CO-OWNER {scopeConfig.noun.toLowerCase()}s with a Purchase Cost and Useful Life set on the {scopeConfig.registerTitle}. Rented {scopeConfig.noun.toLowerCase()}s are never depreciated.
                </p>
              </div>
              <div style={{ display: 'flex', gap: 10, alignItems: 'center' }}>
                <input
                  type="month"
                  value={deprPeriod}
                  onChange={(e) => setDeprPeriod(e.target.value)}
                  className="glass-input"
                  style={{ width: 160 }}
                />
                {isManagement && (
                  <button
                    onClick={handleRunDepreciation}
                    disabled={deprRunning}
                    className="glass-button"
                    style={styles.addBtn}
                  >
                    <TrendingDown size={15} /> {deprRunning ? 'Posting…' : `Run Depreciation for ${formatMonth(deprPeriod)}`}
                  </button>
                )}
              </div>
            </div>

            <div style={styles.statsRow}>
              <div className="glass-panel" style={styles.statCard}>
                <span style={styles.statLabel}>DEPRECIABLE ASSETS</span>
                <span style={{ ...styles.statVal, color: 'var(--accent-orange)' }}>{depreciableAssets.length}</span>
              </div>
              <div className="glass-panel" style={styles.statCard}>
                <span style={styles.statLabel}>ACCUMULATED DEPRECIATION</span>
                <span style={{ ...styles.statVal, color: '#f59e0b' }}>{formatCurrency(totalAccumDep)}</span>
              </div>
              <div className="glass-panel" style={styles.statCard}>
                <span style={styles.statLabel}>TOTAL NET BOOK VALUE</span>
                <span style={{ ...styles.statVal, color: 'var(--accent-emerald, #059669)' }}>{formatCurrency(totalBookValue)}</span>
              </div>
            </div>

            <div className="glass-panel" style={styles.tableCard}>
              <table style={styles.table}>
                <thead>
                  <tr>
                    <th style={styles.th}>ASSET</th>
                    <th style={styles.th}>PURCHASE COST</th>
                    <th style={styles.th}>USEFUL LIFE</th>
                    <th style={styles.th}>MONTHLY DEPR.</th>
                    <th style={styles.th}>ACCUMULATED DEPR.</th>
                    <th style={styles.th}>NET BOOK VALUE</th>
                    <th style={styles.th}>STATUS</th>
                    {isManagement && <th style={{ ...styles.th, textAlign: 'right' }}>ACTIONS</th>}
                  </tr>
                </thead>
                <tbody>
                  {ownedAssets.length === 0 ? (
                    <tr><td colSpan={isManagement ? 8 : 7} style={styles.emptyCell}>No OWNED or CO-OWNER {scopeConfig.noun.toLowerCase()}s in this register.</td></tr>
                  ) : (
                    ownedAssets.map(eq => {
                      const cost = Number(eq.purchase_cost) || 0;
                      const usefulLife = Number(eq.useful_life_years) || 0;
                      const salvage = Number(eq.salvage_value) || 0;
                      const accum = Number(eq.accumulated_depreciation) || 0;
                      const bookValue = Math.max(0, cost - accum);
                      const monthly = usefulLife > 0 ? roundHalalas((cost - salvage) / usefulLife / 12) : 0;
                      const isDepreciable = cost > 0 && usefulLife > 0;
                      return (
                        <tr key={eq.id} style={styles.tr}>
                          <td style={styles.td}>
                            <strong style={styles.itemName}>{eq.name}</strong>
                            <div style={styles.itemMuted}>{eq.asset_id} • {eq.type}</div>
                          </td>
                          <td style={{ ...styles.td, whiteSpace: 'nowrap' }}>{isDepreciable ? `${formatCurrency(cost)}` : <span style={{ color: 'var(--text-muted)', fontStyle: 'italic' }}>Not set</span>}</td>
                          <td style={styles.td}>{isDepreciable ? `${usefulLife} yrs` : '—'}</td>
                          <td style={{ ...styles.td, whiteSpace: 'nowrap' }}>{isDepreciable ? `${formatCurrency(monthly)}` : '—'}</td>
                          <td style={{ ...styles.td, whiteSpace: 'nowrap' }}>{formatCurrency(accum)}</td>
                          <td style={{ ...styles.td, whiteSpace: 'nowrap' }}><strong>{isDepreciable ? `${formatCurrency(bookValue)}` : '—'}</strong></td>
                          <td style={styles.td}>
                            <span style={{
                              ...styles.statusBadge,
                              color: eq.status === 'RETIRED' ? '#ef4444' : 'var(--accent-emerald, #059669)'
                            }}>
                              {eq.status === 'RETIRED' ? 'RETIRED' : 'IN SERVICE'}
                            </span>
                          </td>
                          {isManagement && (
                            <td style={{ ...styles.td, textAlign: 'right' }}>
                              {eq.status !== 'RETIRED' && (
                                <button
                                  onClick={() => openDisposeModal(eq)}
                                  className="glass-button"
                                  style={{ padding: '5px 12px', fontSize: '11px', color: '#ef4444' }}
                                >
                                  Dispose
                                </button>
                              )}
                            </td>
                          )}
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>

            <div className="glass-panel" style={{ ...styles.tableCard, marginTop: 20 }}>
              <div style={{ padding: '16px 16px 0' }}>
                <h3 style={{ fontSize: '15px', fontWeight: 700, margin: 0 }}>Depreciation Posting History</h3>
              </div>
              <table style={styles.table}>
                <thead>
                  <tr>
                    <th style={styles.th}>PERIOD</th>
                    <th style={styles.th}>ASSET</th>
                    <th style={styles.th}>AMOUNT</th>
                    <th style={styles.th}>ACCUM. AFTER</th>
                    <th style={styles.th}>BOOK VALUE AFTER</th>
                    <th style={styles.th}>JOURNAL REF</th>
                    <th style={styles.th}>POSTED BY</th>
                  </tr>
                </thead>
                <tbody>
                  {periodHistory.length === 0 ? (
                    <tr><td colSpan={7} style={styles.emptyCell}>No depreciation has been posted yet.</td></tr>
                  ) : (
                    periodHistory.map(entry => (
                      <tr key={entry.id} style={styles.tr}>
                        <td style={styles.td}>{entry.period}</td>
                        <td style={styles.td}>{entry.equipment_name}</td>
                        <td style={{ ...styles.td, whiteSpace: 'nowrap' }}>{formatCurrency(Number(entry.depreciation_amount))}</td>
                        <td style={{ ...styles.td, whiteSpace: 'nowrap' }}>{formatCurrency(Number(entry.accumulated_depreciation_after))}</td>
                        <td style={{ ...styles.td, whiteSpace: 'nowrap' }}>{formatCurrency(Number(entry.book_value_after))}</td>
                        <td style={styles.td}><code style={{ fontSize: 11 }}>{entry.journal_ref}</code></td>
                        <td style={styles.td}>{entry.posted_by_name}</td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        );
      })()}

      {/* ─── PANEL: EQUIPMENT COST-RECOVERY BILLING ─── */}
      {activeTab === 'depreciation' && canRunDepreciation && (() => {
        const crHistory = (equipmentCostRecoveryEntries || [])
          .slice()
          .sort((a, b) => (b.posted_at || b.created_at || '').localeCompare(a.posted_at || a.created_at || ''));
        const crTotal = crHistory.reduce((s, c) => s + (Number(c.amount) || 0), 0);
        const projectNameFor = (projectId) => (projects || []).find(p => p.id === projectId)?.name || projectId;

        return (
          <div style={{ ...styles.panelContainer, marginTop: 24 }}>
            <div style={styles.headerRow}>
              <div>
                <h2 style={styles.panelTitle}>Internal Equipment Cost-Recovery Billing</h2>
                <p style={styles.panelSubtitle}>
                  Charges each {scopeConfig.noun.toLowerCase()}'s usage back to the project(s) it served during the period — Internal Daily Rate for OWNED / CO-OWNER, Rental Rate for RENTED — proportionally by days on site. Job-costing only; does not post to the GL.
                </p>
              </div>
              <div style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}>
                <input
                  type="date"
                  value={crPeriodStart}
                  onChange={(e) => setCrPeriodStart(e.target.value)}
                  className="glass-input"
                  style={{ width: 150 }}
                />
                <span style={{ color: 'var(--text-muted)' }}>to</span>
                <input
                  type="date"
                  value={crPeriodEnd}
                  onChange={(e) => setCrPeriodEnd(e.target.value)}
                  className="glass-input"
                  style={{ width: 150 }}
                />
                <button
                  onClick={handleRunCostRecovery}
                  disabled={crRunning}
                  className="glass-button"
                  style={styles.addBtn}
                >
                  <Coins size={15} /> {crRunning ? 'Posting…' : 'Run Equipment Charges'}
                </button>
              </div>
            </div>

            <div style={styles.statsRow}>
              <div className="glass-panel" style={styles.statCard}>
                <span style={styles.statLabel}>CHARGES POSTED (ALL TIME)</span>
                <span style={{ ...styles.statVal, color: 'var(--accent-emerald, #059669)' }}>{formatCurrency(crTotal)}</span>
              </div>
            </div>

            <div className="glass-panel" style={styles.tableCard}>
              <div style={{ padding: '16px 16px 0' }}>
                <h3 style={{ fontSize: '15px', fontWeight: 700, margin: 0 }}>Cost-Recovery Posting History</h3>
              </div>
              <table style={styles.table}>
                <thead>
                  <tr>
                    <th style={styles.th}>PERIOD</th>
                    <th style={styles.th}>ASSET</th>
                    <th style={styles.th}>PROJECT</th>
                    <th style={styles.th}>DAYS ALLOCATED</th>
                    <th style={styles.th}>DAILY RATE</th>
                    <th style={styles.th}>AMOUNT</th>
                    <th style={styles.th}>POSTED BY</th>
                  </tr>
                </thead>
                <tbody>
                  {crHistory.length === 0 ? (
                    <tr><td colSpan={7} style={styles.emptyCell}>No equipment charges have been posted yet.</td></tr>
                  ) : (
                    crHistory.map(entry => (
                      <tr key={entry.id} style={styles.tr}>
                        <td style={styles.td}>{entry.period}</td>
                        <td style={styles.td}>{entry.equipment_name}</td>
                        <td style={styles.td}>{projectNameFor(entry.project_id)}</td>
                        <td style={styles.td}>{Number(entry.days_allocated).toLocaleString(undefined, { maximumFractionDigits: 2 })}</td>
                        <td style={{ ...styles.td, whiteSpace: 'nowrap' }}>{formatCurrency(Number(entry.daily_rate))}</td>
                        <td style={{ ...styles.td, whiteSpace: 'nowrap' }}>{formatCurrency(Number(entry.amount))}</td>
                        <td style={styles.td}>{entry.posted_by_name}</td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        );
      })()}

      {/* ─── MODAL: DISPOSE ASSET ─── */}
      {showDisposeModal && disposingEq && (
        <div style={styles.modalOverlay}>
          <div className="glass-panel" style={styles.modalCard} onClick={(e) => e.stopPropagation()}>
            <div style={styles.modalHeader}>
              <h3 style={styles.modalTitle}>Dispose Asset — {disposingEq.name}</h3>
              <button onClick={closeDisposeModal} style={styles.modalCloseBtn}><X size={18} /></button>
            </div>
            <form onSubmit={handleDisposeSubmit} style={styles.modalForm}>
              <p style={{ fontSize: 12, color: 'var(--text-muted)' }}>
                This retires the asset and posts a journal entry removing its cost and accumulated depreciation from the books, recognizing any gain or loss versus its net book value.
              </p>
              {disposeFormError && <p style={{ color: '#ef4444', fontSize: 12 }}>{disposeFormError}</p>}
              <div style={styles.formGroup}>
                <label style={styles.label}>Disposal Date</label>
                <input
                  type="date"
                  value={disposeDate}
                  onChange={(e) => setDisposeDate(e.target.value)}
                  className="glass-input"
                />
              </div>
              <div style={styles.formGroup}>
                <label style={styles.label}>Disposal Proceeds (SAR)</label>
                <input
                  type="number"
                  placeholder="0 if scrapped with no sale proceeds"
                  value={disposeProceeds}
                  onChange={(e) => setDisposeProceeds(e.target.value)}
                  className="glass-input"
                />
              </div>
              <div style={styles.modalActions}>
                <button type="button" onClick={closeDisposeModal} className="glass-button" style={styles.cancelBtn}>Cancel</button>
                <button type="submit" className="glass-button" style={{ ...styles.submitBtn, background: '#ef4444' }}>Confirm Disposal</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ─── MODAL: ADD/EDIT FLEET ASSET ─── */}
      {showFleetModal && (
        // No backdrop-click close: this form is long and easy to lose mid-edit, so it closes
        // only via the X / Cancel buttons.
        <div style={styles.modalOverlay}>
          <div className="glass-panel" style={styles.modalCard}>
            <div style={styles.modalHeader}>
              <h3 style={styles.modalTitle}>{editingEq ? `Edit ${scopeConfig.noun}` : `Add ${scopeConfig.noun}`}</h3>
              <button onClick={() => setShowFleetModal(false)} style={styles.modalCloseBtn}><X size={18} /></button>
            </div>

            <form
              onSubmit={handleSaveFleet}
              // Enter in a field (e.g. Purchase Cost) must not implicitly submit + close the modal;
              // only the explicit Save button saves.
              onKeyDown={(e) => { if (e.key === 'Enter' && e.target.tagName === 'INPUT') e.preventDefault(); }}
              style={styles.modalForm}
            >
              <div style={styles.formGroup}>
                <label style={styles.label}>{scopeConfig.noun} Name *</label>
                <input
                  type="text"
                  placeholder={scopeConfig.namePlaceholder}
                  value={eqName}
                  onChange={(e) => setEqName(e.target.value)}
                  className="glass-input"
                  required
                />
              </div>

              <div style={styles.formGrid}>
                <div style={styles.formGroup}>
                  <label style={styles.label}>{scopeConfig.noun} ID / Tag *</label>
                  <input
                    type="text"
                    value={eqAssetId}
                    onChange={(e) => { setEqAssetId(e.target.value); setEqAssetIdTouched(true); }}
                    className="glass-input"
                    required
                  />
                </div>

                <div style={styles.formGroup}>
                  <label style={styles.label}>Category</label>
                  <select
                    value={eqType}
                    onChange={(e) => {
                      const newCat = e.target.value;
                      setEqType(newCat);
                      if (!editingEq) {
                        setEqAssetId(generateEquipmentAssetId(newCat, equipment));
                        setEqAssetIdTouched(false);
                      }
                    }}
                    className="glass-select"
                  >
                    {/* Only this module's categories -- picking the other half's would move the
                        row into the sibling module the moment it saved. Legacy buckets are left
                        out so nothing NEW is filed under them, but a row that already carries one
                        keeps it listed: dropping it would leave the select with no matching option,
                        which silently rewrites the row's category on the next save. */}
                    {(editingEq && eqType && !assignableScopeTypes.includes(eqType)
                      ? [eqType, ...assignableScopeTypes]
                      : assignableScopeTypes
                    ).map((t) => <option key={t} value={t}>{t}</option>)}
                  </select>
                </div>
              </div>

              <div style={styles.formGrid}>
                <div style={styles.formGroup}>
                  <label style={styles.label}>Ownership</label>
                  <select
                    value={eqOwnership}
                    onChange={(e) => setEqOwnership(e.target.value)}
                    className="glass-select"
                  >
                    <option value="OWNED">OWNED</option>
                    <option value="RENTED">RENTED</option>
                    <option value="CO-OWNER">CO-OWNER</option>
                    {eqOwnership === 'CO-OWNED' && <option value="CO-OWNED">CO-OWNED</option>}
                    <option value="FOR-TRANSFER">FOR-TRANSFER (Pending Title Transfer)</option>
                    <option value="PERSONAL">PERSONAL (Staff / Authorized Use)</option>
                  </select>
                </div>

                <div style={styles.formGroup}>
                  <label style={styles.label}>Status</label>
                  <select
                    value={eqStatus}
                    onChange={(e) => setEqStatus(e.target.value)}
                    className="glass-select"
                  >
                    <option value="ACTIVE">ACTIVE</option>
                    <option value="MAINTENANCE">MAINTENANCE</option>
                    <option value="IDLE">IDLE</option>
                  </select>
                  <span style={{ fontSize: '10px', color: 'var(--text-muted)', marginTop: '4px', display: 'block' }}>
                    ACTIVE/IDLE is auto-set from Location on save (project = ACTIVE, otherwise IDLE). Only MAINTENANCE is a real manual override.
                  </span>
                </div>
              </div>

              {/* Owned / Co-Owner Asset — Fixed Asset / Depreciation Details */}
              {(eqOwnership === 'OWNED' || eqOwnership === 'CO-OWNER' || eqOwnership === 'CO-OWNED') && (
                <div style={{
                  background: eqOwnership === 'OWNED' ? 'rgba(16,185,129,0.05)' : 'rgba(168,85,247,0.05)',
                  padding: '12px',
                  borderRadius: '8px',
                  border: `1px solid ${eqOwnership === 'OWNED' ? 'rgba(16,185,129,0.2)' : 'rgba(168,85,247,0.2)'}`
                }}>
                  <span style={{
                    fontSize: '11px',
                    fontWeight: '800',
                    color: eqOwnership === 'OWNED' ? 'var(--accent-emerald, #059669)' : '#c084fc',
                    display: 'block',
                    marginBottom: '8px'
                  }}>
                    FIXED ASSET / DEPRECIATION DETAILS
                    <span style={{ marginLeft: 6, fontSize: 10, color: 'var(--text-muted)', textTransform: 'none', letterSpacing: 0, fontWeight: 400 }}>
                      — optional; enables straight-line depreciation in the Depreciation tab
                    </span>
                  </span>
                  <div style={styles.formGrid}>
                    <div style={styles.formGroup}>
                      <label style={styles.label}>Purchase Cost (SAR)</label>
                      <input
                        type="number"
                        placeholder="e.g. 250000"
                        value={eqPurchaseCost}
                        onChange={(e) => setEqPurchaseCost(e.target.value)}
                        className="glass-input"
                      />
                    </div>
                    <div style={styles.formGroup}>
                      <label style={styles.label}>Purchase Date</label>
                      <input
                        type="date"
                        value={eqPurchaseDate}
                        onChange={(e) => setEqPurchaseDate(e.target.value)}
                        className="glass-input"
                      />
                    </div>
                  </div>
                  <div style={styles.formGrid}>
                    <div style={styles.formGroup}>
                      <label style={styles.label}>Useful Life (Years)</label>
                      <input
                        type="number"
                        placeholder="e.g. 8"
                        value={eqUsefulLife}
                        onChange={(e) => setEqUsefulLife(e.target.value)}
                        className="glass-input"
                      />
                    </div>
                    <div style={styles.formGroup}>
                      <label style={styles.label}>Salvage Value (SAR)</label>
                      <input
                        type="number"
                        placeholder="e.g. 20000"
                        value={eqSalvageValue}
                        onChange={(e) => setEqSalvageValue(e.target.value)}
                        className="glass-input"
                      />
                    </div>
                  </div>
                </div>
              )}

              {/* Rented Details */}
              {eqOwnership === 'RENTED' && (
                <div style={{ background: 'rgba(56, 189, 248, 0.05)', padding: '12px', borderRadius: '8px', border: '1px solid rgba(56, 189, 248, 0.2)' }}>
                  <span style={{ fontSize: '11px', fontWeight: '800', color: 'var(--accent-cyan)', display: 'block', marginBottom: '8px' }}>
                    RENTAL LEASE AGREEMENT DETAILS
                  </span>
                  <div style={styles.formGrid}>
                    <div style={styles.formGroup}>
                      <label style={styles.label}>Rental Supplier / Vendor</label>
                      <input
                        type="text"
                        placeholder="e.g. Zahid Tractor Rentals"
                        value={eqRentalSupplier}
                        onChange={(e) => setEqRentalSupplier(e.target.value)}
                        className="glass-input"
                      />
                    </div>
                    <div style={styles.formGroup}>
                      <label style={styles.label}>Rate (SAR)</label>
                      <input
                        type="number"
                        placeholder="e.g. 18000"
                        value={eqRentalRate}
                        onChange={(e) => setEqRentalRate(e.target.value)}
                        className="glass-input"
                      />
                    </div>
                  </div>
                  <div style={styles.formGrid}>
                    <div style={styles.formGroup}>
                      <label style={styles.label}>Rental Period</label>
                      <select
                        value={eqRentalPeriod}
                        onChange={(e) => setEqRentalPeriod(e.target.value)}
                        className="glass-select"
                      >
                        <option value="MONTHLY">Monthly</option>
                        <option value="DAILY">Daily</option>
                        <option value="HOURLY">Hourly</option>
                      </select>
                    </div>
                    <div style={styles.formGroup}>
                      <label style={styles.label}>Off-Hire / Return Deadline</label>
                      <input
                        type="date"
                        value={eqRentalEndDate}
                        onChange={(e) => setEqRentalEndDate(e.target.value)}
                        className="glass-input"
                      />
                    </div>
                  </div>
                </div>
              )}

              {/* Internal Cost-Recovery Billing */}
              <div style={{ background: 'rgba(16, 185, 129, 0.05)', padding: '12px', borderRadius: '8px', border: '1px solid rgba(16, 185, 129, 0.2)' }}>
                <span style={{ fontSize: '11px', fontWeight: '800', color: 'var(--accent-emerald, #059669)', display: 'block', marginBottom: '8px' }}>
                  PROJECT ASSIGNMENT & COST-RECOVERY BILLING
                </span>
                <div style={styles.formGrid}>
                  <div style={styles.formGroup}>
                    <label style={styles.label}>Current Project</label>
                    <select
                      value={eqCurrentProjectId}
                      onChange={(e) => setEqCurrentProjectId(e.target.value)}
                      className="glass-select"
                    >
                      <option value="">— Not Assigned —</option>
                      {(projects || []).map(p => (
                        <option key={p.id} value={p.id}>{p.name}</option>
                      ))}
                    </select>
                  </div>
                  {(eqOwnership === 'OWNED' || eqOwnership === 'CO-OWNER' || eqOwnership === 'CO-OWNED') && (
                    <div style={styles.formGroup}>
                      <label style={styles.label}>Internal Daily Rate (SAR)</label>
                      <input
                        type="number"
                        placeholder="e.g. 450"
                        value={eqInternalDailyRate}
                        onChange={(e) => setEqInternalDailyRate(e.target.value)}
                        className="glass-input"
                      />
                    </div>
                  )}
                </div>
                {eqOwnership === 'RENTED' && (
                  <span style={{ fontSize: '10px', color: 'var(--text-muted)' }}>
                    Rented equipment charges to its project using the Rate above, not a separate internal rate.
                  </span>
                )}
              </div>

              {/* Running Hours & Interval */}
              <div style={styles.formGrid}>
                <div style={styles.formGroup}>
                  <label style={styles.label}>Current Running Hours / KM</label>
                  <input
                    type="number"
                    value={eqCurrentHours}
                    onChange={(e) => setEqCurrentHours(e.target.value)}
                    className="glass-input"
                  />
                </div>
                <div style={styles.formGroup}>
                  <label style={styles.label}>Service Interval (e.g. 250h)</label>
                  <input
                    type="number"
                    value={eqServiceInterval}
                    onChange={(e) => setEqServiceInterval(e.target.value)}
                    className="glass-input"
                  />
                </div>
              </div>

              {/* Saudi Statutory & Tamm Registration */}
              <div style={{ background: 'rgba(249, 115, 22, 0.05)', padding: '12px', borderRadius: '8px', border: '1px solid rgba(249, 115, 22, 0.2)' }}>
                <span style={{ fontSize: '11px', fontWeight: '800', color: 'var(--accent-orange)', display: 'block', marginBottom: '8px' }}>
                  SAUDI STATUTORY & TAMM REGISTRATION
                </span>
                <div style={styles.formGrid}>
                  <div style={styles.formGroup}>
                    <label style={styles.label}>Chassis Number / VIN</label>
                    <input
                      type="text"
                      placeholder="e.g. 1HGCR2F83HA001234"
                      value={eqChassisNo}
                      maxLength={17}
                      onChange={(e) => setEqChassisNo(e.target.value.toUpperCase())}
                      className="glass-input"
                    />
                  </div>
                  <div style={styles.formGroup}>
                    <label style={styles.label}>Moroor Sequence No</label>
                    <input
                      type="text"
                      placeholder="e.g. 77200800 (7-10 digits)"
                      value={eqSequenceNo}
                      maxLength={10}
                      onChange={(e) => setEqSequenceNo(e.target.value.replace(/\D/g, ''))}
                      className="glass-input"
                    />
                  </div>
                </div>
                <div style={styles.formGrid}>
                  <div style={styles.formGroup}>
                    <label style={styles.label}>Plate No (Latin)</label>
                    <input
                      type="text"
                      placeholder="e.g. 8492 BDA"
                      value={eqPlateNo}
                      onChange={(e) => setEqPlateNo(e.target.value.toUpperCase())}
                      className="glass-input"
                    />
                  </div>
                  <div style={styles.formGroup}>
                    <label style={styles.label}>Plate No (Arabic)</label>
                    <input
                      type="text"
                      placeholder="e.g. ا د ب ٨٤٩٢"
                      value={eqPlateNumberAr}
                      onChange={(e) => setEqPlateNumberAr(e.target.value)}
                      className="glass-input"
                      style={{ direction: 'rtl' }}
                    />
                  </div>
                </div>
                <div style={styles.formGrid}>
                  <div style={styles.formGroup}>
                    <label style={styles.label}>Plate Type</label>
                    <select
                      value={eqPlateType}
                      onChange={(e) => setEqPlateType(e.target.value)}
                      className="glass-select"
                    >
                      <option value="Private Transport">Private Transport</option>
                      <option value="Private Car">Private Car</option>
                    </select>
                  </div>
                  <div style={styles.formGroup}>
                    <label style={styles.label}>Major Color</label>
                    <input
                      type="text"
                      placeholder="e.g. White, Silver, Black"
                      value={eqMajorColor}
                      onChange={(e) => setEqMajorColor(e.target.value)}
                      className="glass-input"
                    />
                  </div>
                </div>
                <div style={styles.formGrid}>
                  <div style={styles.formGroup}>
                    <label style={styles.label}>Vehicle Model Year</label>
                    <input
                      type="number"
                      placeholder="e.g. 2024"
                      value={eqModelYear}
                      min="1980"
                      max="2100"
                      onChange={(e) => setEqModelYear(e.target.value)}
                      className="glass-input"
                    />
                  </div>
                  <div style={styles.formGroup}>
                    <label style={styles.label}>License Issued Date</label>
                    <input
                      type="date"
                      value={eqLicenseIssuedDate}
                      onChange={(e) => setEqLicenseIssuedDate(e.target.value)}
                      className="glass-input"
                    />
                  </div>
                </div>
                <div style={styles.formGrid}>
                  <div style={styles.formGroup}>
                    <label style={styles.label}>Legal Titleholder / Owner Name</label>
                    <input
                      type="text"
                      placeholder="e.g. Strategic Structures Co. / Al Rajhi Bank / Natural Person"
                      value={eqLegalOwnerName}
                      onChange={(e) => setEqLegalOwnerName(e.target.value)}
                      className="glass-input"
                    />
                  </div>
                  <div style={styles.formGroup}>
                    <label style={styles.label}>Legal Owner ID / 700 Number</label>
                    <input
                      type="text"
                      placeholder="e.g. 7001234567 or National ID (9-10 digits)"
                      value={eqLegalOwnerId700}
                      maxLength={10}
                      onChange={(e) => setEqLegalOwnerId700(e.target.value.replace(/\D/g, ''))}
                      className="glass-input"
                    />
                  </div>
                </div>
                <div style={styles.formGrid}>
                  <div style={styles.formGroup}>
                    <label style={styles.label}>Authorised Driver / Operator</label>
                    <input
                      type="text"
                      placeholder="e.g. Akshay Suresh / Duty Driver"
                      value={eqAuthorizedToName}
                      onChange={(e) => setEqAuthorizedToName(e.target.value)}
                      className="glass-input"
                    />
                  </div>
                  <div style={styles.formGroup}>
                    <label style={styles.label}>Authorised Driver ID / Iqama</label>
                    <input
                      type="text"
                      placeholder="e.g. 2576723312 (10 digits)"
                      value={eqAuthorizedToId}
                      maxLength={10}
                      onChange={(e) => setEqAuthorizedToId(e.target.value.replace(/\D/g, ''))}
                      className="glass-input"
                    />
                  </div>
                </div>
                <div style={styles.formGrid}>
                  <div style={styles.formGroup}>
                    <label style={styles.label}>Battery Specification</label>
                    <input
                      type="text"
                      placeholder="e.g. 12V 70Ah"
                      value={eqBatterySpec}
                      onChange={(e) => setEqBatterySpec(e.target.value)}
                      className="glass-input"
                    />
                  </div>
                </div>
              </div>

              {/* Moroor Regularization, Renewal Actions & Budget */}
              <div style={{ background: 'rgba(234, 179, 8, 0.05)', padding: '12px', borderRadius: '8px', border: '1px solid rgba(234, 179, 8, 0.25)' }}>
                <span style={{ fontSize: '11px', fontWeight: '800', color: 'var(--accent-amber)', display: 'block', marginBottom: '8px' }}>
                  MOROOR REGULARIZATION & RENEWAL ACTIONS
                </span>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: '8px', marginBottom: '12px' }}>
                  <label style={{ display: 'flex', alignItems: 'center', gap: '6px', fontSize: '12px', cursor: 'pointer' }}>
                    <input
                      type="checkbox"
                      checked={eqNeedsTransfer}
                      onChange={(e) => setEqNeedsTransfer(e.target.checked)}
                    />
                    <span>Needs Title Transfer</span>
                  </label>
                  <label style={{ display: 'flex', alignItems: 'center', gap: '6px', fontSize: '12px', cursor: 'pointer' }}>
                    <input
                      type="checkbox"
                      checked={eqPlateLost}
                      onChange={(e) => setEqPlateLost(e.target.checked)}
                    />
                    <span style={{ color: eqPlateLost ? '#ef4444' : 'inherit' }}>Lost Plate</span>
                  </label>
                  <label style={{ display: 'flex', alignItems: 'center', gap: '6px', fontSize: '12px', cursor: 'pointer' }}>
                    <input
                      type="checkbox"
                      checked={eqNeedsMvpi}
                      onChange={(e) => setEqNeedsMvpi(e.target.checked)}
                    />
                    <span>Needs MVPI Fahas</span>
                  </label>
                  <label style={{ display: 'flex', alignItems: 'center', gap: '6px', fontSize: '12px', cursor: 'pointer' }}>
                    <input
                      type="checkbox"
                      checked={eqNeedsInsurance}
                      onChange={(e) => setEqNeedsInsurance(e.target.checked)}
                    />
                    <span>Needs Insurance</span>
                  </label>
                  <label style={{ display: 'flex', alignItems: 'center', gap: '6px', fontSize: '12px', cursor: 'pointer' }}>
                    <input
                      type="checkbox"
                      checked={eqNeedsIstimaraRenewal}
                      onChange={(e) => setEqNeedsIstimaraRenewal(e.target.checked)}
                    />
                    <span>Needs Istimara Renewal</span>
                  </label>
                </div>

                {eqPlateLost && (
                  <div style={{ ...styles.formGroup, marginBottom: '10px' }}>
                    <label style={{ ...styles.label, color: '#ef4444' }}>Lost Plate Details</label>
                    <input
                      type="text"
                      placeholder="e.g. Back plate lost - requires Moroor police report & replacement"
                      value={eqPlateLostDetails}
                      onChange={(e) => setEqPlateLostDetails(e.target.value)}
                      className="glass-input"
                    />
                  </div>
                )}

                <div style={styles.formGrid}>
                  <div style={styles.formGroup}>
                    <label style={styles.label}>Estimated Renewal Budget / Cost (SAR)</label>
                    <input
                      type="number"
                      placeholder="e.g. 2000"
                      value={eqEstimatedRenewalCost}
                      onChange={(e) => setEqEstimatedRenewalCost(e.target.value)}
                      className="glass-input"
                    />
                  </div>
                  <div style={styles.formGroup}>
                    <label style={styles.label}>Pre-Inspection Maintenance Works</label>
                    <input
                      type="text"
                      placeholder="e.g. Ac gas need to charge, 1 battery 70ah need to replace"
                      value={eqPreInspectionWorks}
                      onChange={(e) => setEqPreInspectionWorks(e.target.value)}
                      className="glass-input"
                    />
                  </div>
                </div>
              </div>

              {/* Statutory Expiries & Location */}
              <div style={styles.formGrid}>
                <div style={styles.formGroup}>
                  <label style={styles.label}>Current Location *</label>
                  <select
                    value={isOtherLocation ? '__OTHER__' : eqLocation}
                    onChange={(e) => {
                      if (e.target.value === '__OTHER__') {
                        setIsOtherLocation(true);
                        setEqLocation(confirmedCustomLocation || '');
                      } else {
                        setIsOtherLocation(false);
                        setCustomLocationInput('');
                        setConfirmedCustomLocation('');
                        setEqLocation(e.target.value);
                      }
                    }}
                    className="glass-select"
                    required={!isOtherLocation}
                  >
                    <option value="">Select a warehouse or project...</option>
                    {assignableLocations.map(loc => (
                      <option key={loc} value={loc}>{loc}</option>
                    ))}
                    {/* Preserve a stray/legacy location (not a known warehouse or active project)
                        when editing, instead of silently discarding it on open. */}
                    {eqLocation && !assignableLocations.includes(eqLocation) && !isOtherLocation && (
                      <option value={eqLocation}>{eqLocation} (unrecognized — please reassign)</option>
                    )}
                    <option value="__OTHER__">📍 Other (Manual Entry: Office, Workshop, etc.)...</option>
                  </select>

                  {isOtherLocation && (
                    <div style={{ marginTop: '8px', padding: '10px 12px', background: 'rgba(255, 255, 255, 0.03)', borderRadius: '6px', border: '1px solid var(--border-light)' }}>
                      <div style={{ fontSize: '11px', color: 'var(--text-muted)', marginBottom: '6px' }}>
                        Manual Entry (e.g., Other → Office → Confirm):
                      </div>
                      <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
                        <input
                          type="text"
                          placeholder="e.g. Office, Workshop, External Yard"
                          value={customLocationInput}
                          onChange={(e) => setCustomLocationInput(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') {
                              e.preventDefault();
                              const val = customLocationInput.trim();
                              if (val) {
                                setConfirmedCustomLocation(val);
                                setEqLocation(val);
                              }
                            }
                          }}
                          className="glass-input"
                          style={{ flex: 1, padding: '6px 10px', fontSize: '12px' }}
                        />
                        <button
                          type="button"
                          onClick={() => {
                            const val = customLocationInput.trim();
                            if (val) {
                              setConfirmedCustomLocation(val);
                              setEqLocation(val);
                            }
                          }}
                          className="glass-button"
                          style={{
                            padding: '6px 14px',
                            fontSize: '12px',
                            fontWeight: '700',
                            background: confirmedCustomLocation && confirmedCustomLocation === customLocationInput.trim()
                              ? 'rgba(16, 185, 129, 0.2)'
                              : 'var(--accent-orange, #f97316)',
                            color: confirmedCustomLocation && confirmedCustomLocation === customLocationInput.trim() ? 'var(--accent-emerald)' : '#fff',
                            borderColor: confirmedCustomLocation && confirmedCustomLocation === customLocationInput.trim()
                              ? '#10b981'
                              : 'transparent'
                          }}
                        >
                          {confirmedCustomLocation && confirmedCustomLocation === customLocationInput.trim() ? '✓ Confirmed' : 'Confirm'}
                        </button>
                      </div>
                      {confirmedCustomLocation && (
                        <div style={{ marginTop: '6px', fontSize: '11px', color: '#10b981', display: 'flex', alignItems: 'center', gap: '4px' }}>
                          <span>✓ Confirmed location: <strong>{confirmedCustomLocation}</strong></span>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              </div>

              <div style={styles.formGrid}>
                <div style={styles.formGroup}>
                  <label style={styles.label}>Istimara Expiry Date</label>
                  <input
                    type="date"
                    value={eqIstimaraExpiry}
                    onChange={(e) => setEqIstimaraExpiry(e.target.value)}
                    className="glass-input"
                  />
                </div>
                <div style={styles.formGroup}>
                  <label style={styles.label}>MVPI Fahas Expiry Date</label>
                  <input
                    type="date"
                    value={eqFahasExpiry}
                    onChange={(e) => setEqFahasExpiry(e.target.value)}
                    className="glass-input"
                  />
                </div>
              </div>

              <div style={styles.formGrid}>
                <div style={styles.formGroup}>
                  <label style={styles.label}>Insurance Expiry Date</label>
                  <input
                    type="date"
                    value={eqInsuranceExpiry}
                    onChange={(e) => setEqInsuranceExpiry(e.target.value)}
                    className="glass-input"
                  />
                </div>
                <div style={styles.formGroup}>
                  <label style={styles.label}>3rd-Party Load Test / Aramco Expiry</label>
                  <input
                    type="date"
                    value={eqLoadTestExpiry}
                    onChange={(e) => setEqLoadTestExpiry(e.target.value)}
                    className="glass-input"
                  />
                </div>
              </div>

              <div style={styles.formGrid}>
                <div style={styles.formGroup}>
                  <label style={styles.label}>Warranty Expiry Date</label>
                  <input
                    type="date"
                    value={eqWarrantyExpiry}
                    onChange={(e) => setEqWarrantyExpiry(e.target.value)}
                    className="glass-input"
                  />
                </div>
                <div style={styles.formGroup}>
                  <label style={styles.label}>Warranty Provider</label>
                  <input
                    type="text"
                    placeholder="e.g. Caterpillar Saudi Arabia"
                    value={eqWarrantyProvider}
                    onChange={(e) => setEqWarrantyProvider(e.target.value)}
                    className="glass-input"
                  />
                </div>
              </div>

              {eqFormError && <div style={styles.errorBanner}>{eqFormError}</div>}

              <div style={styles.modalActions}>
                <button type="button" onClick={() => setShowFleetModal(false)} style={styles.cancelBtn}>
                  Cancel
                </button>
                <button type="submit" className="glass-button">
                  Save Equipment
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ─── MODAL: 360° ASSET DETAILS & DIGITAL VAULT ─── */}
      {detailAsset && (
        <div style={styles.modalOverlay}>
          <div className="glass-panel" style={{ ...styles.modalCard, maxWidth: '850px' }} onClick={(e) => e.stopPropagation()}>
            <div style={styles.modalHeader}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                <Truck size={22} color="var(--accent-orange)" />
                <div>
                  <h3 style={{ margin: 0, fontSize: '17px', fontWeight: '800', color: 'var(--text-primary)' }}>
                    {detailAsset.name} ({detailAsset.asset_id})
                  </h3>
                  <p style={{ margin: '2px 0 0 0', fontSize: '11px', color: 'var(--text-secondary)' }}>
                    {detailAsset.type} • {detailAsset.location} • {detailAsset.ownership}
                  </p>
                </div>
              </div>
              <button onClick={() => setDetailAsset(null)} style={styles.closeBtn}><X size={18} /></button>
            </div>

            {/* Drawer Tabs */}
            <div style={styles.folderTabs}>
              {(scope === 'fleet'
                ? ['overview', 'compliance', 'violations', 'custody', 'maintenance', 'fuel', 'transfers', 'tco']
                : ['overview', 'compliance', 'maintenance', 'fuel', 'transfers', 'tco']
              ).map((t) => (
                <button
                  key={t}
                  onClick={() => setDetailActiveTab(t)}
                  style={detailActiveTab === t ? styles.folderTabActive : styles.folderTab}
                >
                  {t.toUpperCase()}
                </button>
              ))}
            </div>

            {/* Tab: Overview */}
            {detailActiveTab === 'overview' && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '14px', marginTop: '12px' }}>
                <div style={styles.formGrid}>
                  <div style={styles.metricCardMini}>
                    <span>Current Meter</span>
                    <strong>{detailAsset.currentH || 0} {detailAsset.tracking_type === 'KM' ? 'KM' : 'Hours'}</strong>
                  </div>
                  <div style={styles.metricCardMini}>
                    <span>Next Service In</span>
                    <strong>{detailAsset.hoursRemaining ?? 250} {detailAsset.tracking_type === 'KM' ? 'KM' : 'Hours'}</strong>
                  </div>
                </div>

                <table style={styles.infoTable}>
                  <tbody>
                    <tr>
                      <td style={styles.infoKey}>Asset Tag</td>
                      <td style={styles.infoVal}>{detailAsset.asset_id}</td>
                      <td style={styles.infoKey}>Category</td>
                      <td style={styles.infoVal}>{detailAsset.type}</td>
                    </tr>
                    <tr>
                      <td style={styles.infoKey}>Plate Number</td>
                      <td style={styles.infoVal}>
                        <strong>{detailAsset.plate_number || 'N/A'}</strong>
                        {detailAsset.plate_number_ar && (
                          <span style={{ marginLeft: '6px', direction: 'rtl', display: 'inline-block' }}>
                            ({detailAsset.plate_number_ar})
                          </span>
                        )}
                        {detailAsset.plate_type && ` • ${detailAsset.plate_type}`}
                      </td>
                      <td style={styles.infoKey}>Location</td>
                      <td style={styles.infoVal}>{detailAsset.location}</td>
                    </tr>
                    <tr>
                      <td style={styles.infoKey}>Chassis / VIN</td>
                      <td style={{ ...styles.infoVal, fontFamily: 'monospace' }}>{detailAsset.chassis_number || 'N/A'}</td>
                      <td style={styles.infoKey}>Sequence No (Moroor)</td>
                      <td style={{ ...styles.infoVal, fontFamily: 'monospace' }}>{detailAsset.sequence_number || 'N/A'}</td>
                    </tr>
                    <tr>
                      <td style={styles.infoKey}>Model Year / Color</td>
                      <td style={styles.infoVal}>
                        {detailAsset.model_year || 'N/A'}
                        {detailAsset.major_color && ` • ${detailAsset.major_color}`}
                        {detailAsset.battery_spec && ` • Bat: ${detailAsset.battery_spec}`}
                      </td>
                      <td style={styles.infoKey}>License Issued Date</td>
                      <td style={styles.infoVal}>{detailAsset.license_issued_date || 'N/A'}</td>
                    </tr>
                    <tr>
                      <td style={styles.infoKey}>Ownership</td>
                      <td style={styles.infoVal}>{detailAsset.ownership}</td>
                      <td style={styles.infoKey}>Legal Titleholder</td>
                      <td style={styles.infoVal}>
                        {detailAsset.legal_owner_name
                          ? `${detailAsset.legal_owner_name} ${detailAsset.legal_owner_id_700 ? `(ID: ${detailAsset.legal_owner_id_700})` : ''}`
                          : (detailAsset.ownership === 'OWNED' ? 'SSC' : 'N/A')}
                      </td>
                    </tr>
                    {(detailAsset.pre_inspection_works || detailAsset.plate_lost || parseFloat(detailAsset.estimated_renewal_cost) > 0) && (
                      <tr>
                        <td style={styles.infoKey}>Moroor Regularization</td>
                        <td style={styles.infoVal} colSpan={3}>
                          {detailAsset.plate_lost && (
                            <span style={{ color: '#ef4444', fontWeight: '700', marginRight: '8px' }}>
                              ⚠️ Lost Plate ({detailAsset.plate_lost_details || 'Pending Police Report'}) •
                            </span>
                          )}
                          {detailAsset.pre_inspection_works && (
                            <span>🔧 Works: {detailAsset.pre_inspection_works} • </span>
                          )}
                          {parseFloat(detailAsset.estimated_renewal_cost) > 0 && (
                            <strong style={{ color: 'var(--accent-orange)' }}>
                              Renewal Budget: {formatCurrency(detailAsset.estimated_renewal_cost)}
                            </strong>
                          )}
                        </td>
                      </tr>
                    )}
                    <tr>
                      <td style={styles.infoKey}>Rental Rate</td>
                      <td style={styles.infoVal}>{detailAsset.rental_rate ? formatCurrency(detailAsset.rental_rate) : 'N/A'}</td>
                      <td style={styles.infoKey}>Authorised Driver</td>
                      <td style={styles.infoVal}>
                        {(() => {
                          const active = (equipmentPersonAssignments || []).find(a => a.equipment_id === detailAsset.id && !a.unassigned_at);
                          const name = active?.user_name || currentAssigneeFor(detailAsset)?.name;
                          const iqama = active?.driver_iqama_national_id;
                          if (!name && !iqama) return 'Unassigned';
                          return `${name || 'Driver'} ${iqama ? `(Iqama: ${iqama})` : ''}`;
                        })()}
                        {canManageScope && (
                          <button
                            onClick={() => handleOpenAssignPerson(detailAsset)}
                            className="glass-button"
                            style={{ fontSize: '11px', padding: '3px 9px', marginLeft: '10px' }}
                          >
                            {(detailAsset.assigned_to_user_email || (equipmentPersonAssignments || []).some(a => a.equipment_id === detailAsset.id && !a.unassigned_at)) ? 'Reassign' : 'Assign'}
                          </button>
                        )}
                      </td>
                    </tr>
                  </tbody>
                </table>
              </div>
            )}

            {/* Tab: Compliance & Vault */}
            {detailActiveTab === 'compliance' && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '14px', marginTop: '12px' }}>
                <div style={styles.folderTabs}>
                  {['ISTIMARA', 'FAHAS', 'INSURANCE', 'LOAD_TEST'].map((folder) => {
                    const count = ((detailAsset.doc_vault || {})[folder] || []).length;
                    return (
                      <button
                        key={folder}
                        onClick={() => setVaultFolder(folder)}
                        style={vaultFolder === folder ? styles.folderTabActive : styles.folderTab}
                      >
                        {folder} ({count})
                      </button>
                    );
                  })}
                </div>

                {/* Upload to Vault */}
                <form onSubmit={handleAddVaultDoc} style={{ background: 'rgba(255,255,255,0.02)', padding: '12px', borderRadius: '8px', border: '1px solid var(--border-light)' }}>
                  <span style={{ fontSize: '11px', fontWeight: '700', color: 'var(--text-primary)', display: 'block', marginBottom: '8px' }}>
                    Upload Certificate to {vaultFolder}
                  </span>
                  <input
                    type="file"
                    ref={fileInputRef}
                    onChange={(e) => processVaultFile(e.target.files?.[0])}
                    style={{ display: 'none' }}
                  />
                  <div style={{ display: 'flex', gap: '10px', alignItems: 'center' }}>
                    <button
                      type="button"
                      onClick={() => fileInputRef.current?.click()}
                      className="glass-button"
                      style={{ fontSize: '12px' }}
                    >
                      📁 {selectedVaultFile ? selectedVaultFile.name : 'Select File (PDF / Image)'}
                    </button>
                    <input
                      type="text"
                      placeholder="Document label..."
                      value={newVaultDocName}
                      onChange={(e) => setNewVaultDocName(e.target.value)}
                      className="glass-input"
                      style={{ flex: 1 }}
                    />
                    <button type="submit" className="glass-button-cyan" style={{ fontSize: '12px' }}>
                      Upload
                    </button>
                  </div>
                </form>

                {/* List Stored Files */}
                <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', maxHeight: '200px', overflowY: 'auto' }}>
                  {((detailAsset.doc_vault || {})[vaultFolder] || []).map((f) => (
                    <div key={f.id} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '8px 12px', background: 'rgba(255,255,255,0.02)', borderRadius: '6px', border: '1px solid var(--border-light)' }}>
                      <span style={{ fontSize: '12px', color: 'var(--text-primary)', fontWeight: '600' }}>{f.name}</span>
                      <div style={{ display: 'flex', gap: '8px' }}>
                        {f.url && (
                          <a href={f.url} target="_blank" rel="noreferrer" className="glass-button-cyan" style={{ padding: '4px 8px', fontSize: '11px', textDecoration: 'none' }}>
                            View
                          </a>
                        )}
                        <button onClick={() => handleDeleteVaultDoc(f.id)} style={{ background: 'none', border: 'none', color: '#ef4444', cursor: 'pointer' }}>
                          <Trash2 size={13} />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Tab: Transfers */}
            {detailActiveTab === 'transfers' && (
              <div style={{ marginTop: '12px' }}>
                <table style={styles.table}>
                  <thead>
                    <tr>
                      <th style={styles.th}>GATE PASS</th>
                      <th style={styles.th}>FROM</th>
                      <th style={styles.th}>TO</th>
                      <th style={styles.th}>DRIVER</th>
                      <th style={styles.th}>DATE</th>
                    </tr>
                  </thead>
                  <tbody>
                    {(equipmentTransfers || [])
                      .filter(t => t.equipment_id === detailAsset.id)
                      .map((t) => (
                        <tr key={t.id} style={styles.tr}>
                          <td style={styles.td}><strong>{t.gate_pass_ref}</strong></td>
                          <td style={styles.td}>{t.from_location}</td>
                          <td style={styles.td}>{t.to_location}</td>
                          <td style={styles.td}>{t.driver_name}</td>
                          <td style={styles.td}>{t.timestamp?.split('T')[0]}</td>
                        </tr>
                      ))}
                  </tbody>
                </table>

                <h4 style={{ fontSize: '12px', color: 'var(--text-secondary)', margin: '18px 0 8px', textTransform: 'uppercase', letterSpacing: '0.05em' }}>
                  Person Assignment History & Tamm Driver Authorization
                </h4>
                <table style={styles.table}>
                  <thead>
                    <tr>
                      <th style={styles.th}>ASSIGNED TO</th>
                      <th style={styles.th}>DRIVER IQAMA / ID</th>
                      <th style={styles.th}>TAMM AUTH & EXPIRY</th>
                      <th style={styles.th}>FROM</th>
                      <th style={styles.th}>TO</th>
                      <th style={styles.th}>NOTES</th>
                    </tr>
                  </thead>
                  <tbody>
                    {(equipmentPersonAssignments || [])
                      .filter(a => a.equipment_id === detailAsset.id)
                      .map((a) => (
                        <tr key={a.id} style={styles.tr}>
                          <td style={styles.td}><strong>{a.user_name}</strong></td>
                          <td style={{ ...styles.td, fontFamily: 'monospace' }}>{a.driver_iqama_national_id || '—'}</td>
                          <td style={styles.td}>
                            {a.tamm_authorization_ref ? (
                              <span>
                                {a.tamm_authorization_ref}
                                {a.tamm_authorization_expiry && (
                                  <span style={{ fontSize: '11px', color: 'var(--text-secondary)', display: 'block' }}>
                                    Exp: {a.tamm_authorization_expiry}
                                  </span>
                                )}
                              </span>
                            ) : '—'}
                          </td>
                          <td style={styles.td}>{a.assigned_at?.split('T')[0]}</td>
                          <td style={styles.td}>{a.unassigned_at ? a.unassigned_at.split('T')[0] : 'Active'}</td>
                          <td style={styles.td}>{a.notes || '—'}</td>
                        </tr>
                      ))}
                    {(equipmentPersonAssignments || []).filter(a => a.equipment_id === detailAsset.id).length === 0 && (
                      <tr>
                        <td colSpan={6} style={{ ...styles.td, textAlign: 'center', color: 'var(--text-secondary)' }}>
                          No person assignment history for this asset.
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            )}

            {/* Tab: TCO */}
            {detailActiveTab === 'tco' && (
              <div style={{ marginTop: '12px', display: 'flex', flexDirection: 'column', gap: '12px' }}>
                <div style={styles.formGrid}>
                  <div style={styles.metricCardMini}>
                    <span>Total Operating Cost</span>
                    <strong style={{ color: 'var(--accent-orange)' }}>{formatCurrency(detailAsset.tcoTotal)}</strong>
                  </div>
                  <div style={styles.metricCardMini}>
                    <span>Cost per Operating Hour</span>
                    <strong style={{ color: 'var(--accent-cyan)' }}>{formatRate(detailAsset.costPerHour, 'hr')}</strong>
                  </div>
                </div>
              </div>
            )}

            {/* Tab: Violations */}
            {detailActiveTab === 'violations' && (
              <div style={{ marginTop: '12px', display: 'flex', flexDirection: 'column', gap: '12px' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <h4 style={{ fontSize: '13px', fontWeight: '700', color: 'var(--text-primary)', margin: 0 }}>
                    Traffic & Saher Violations History ({((equipmentTrafficViolations || []).filter(v => v.equipment_id === detailAsset.id)).length})
                  </h4>
                  {canManageScope && (
                    <button
                      onClick={() => handleOpenAddViolation(detailAsset)}
                      className="glass-button"
                      style={{ padding: '4px 10px', fontSize: '11px', display: 'inline-flex', alignItems: 'center', gap: '4px' }}
                    >
                      <Plus size={13} /> Log Violation
                    </button>
                  )}
                </div>

                <table style={styles.table}>
                  <thead>
                    <tr>
                      <th style={styles.th}>Ticket #</th>
                      <th style={styles.th}>Date</th>
                      <th style={styles.th}>Type</th>
                      <th style={styles.th}>Driver</th>
                      <th style={styles.th}>Fine Amount</th>
                      <th style={styles.th}>Status</th>
                      <th style={{ ...styles.th, textAlign: 'right' }}>Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {(equipmentTrafficViolations || [])
                      .filter(v => v.equipment_id === detailAsset.id)
                      .map((v) => (
                        <tr key={v.id} style={styles.tr}>
                          <td style={{ ...styles.td, fontFamily: 'monospace', fontWeight: '700' }}>
                            {v.violation_number}
                          </td>
                          <td style={styles.td}>{v.violation_date ? v.violation_date.split('T')[0] : '—'}</td>
                          <td style={styles.td}>{cleanViolationType(v.violation_type)}</td>
                          <td style={styles.td}>
                            <div>{v.violator_name || 'Unassigned'}</div>
                            {v.violator_iqama && <div style={{ fontSize: '10px', color: 'var(--text-muted)' }}>{v.violator_iqama}</div>}
                          </td>
                          <td style={{ ...styles.td, fontWeight: '700', color: v.payment_status === 'UNPAID' ? '#ef4444' : 'inherit' }}>
                            {formatCurrency(Number(v.fine_amount) || 0)}
                          </td>
                          <td style={styles.td}>
                            <span style={{
                              ...styles.statusBadge,
                              background: v.payment_status === 'UNPAID' ? 'rgba(239, 68, 68, 0.15)' : 'rgba(16, 185, 129, 0.15)',
                              color: v.payment_status === 'UNPAID' ? '#ef4444' : '#10b981'
                            }}>
                              {v.payment_status}
                            </span>
                          </td>
                          <td style={{ ...styles.td, textAlign: 'right' }}>
                            {v.payment_status === 'UNPAID' && canManageScope && (
                              <button
                                onClick={() => handleOpenSettle(v)}
                                className="glass-button"
                                style={{ padding: '3px 8px', fontSize: '11px', background: 'var(--accent-orange)' }}
                              >
                                Settle
                              </button>
                            )}
                          </td>
                        </tr>
                      ))}
                    {(equipmentTrafficViolations || []).filter(v => v.equipment_id === detailAsset.id).length === 0 && (
                      <tr>
                        <td colSpan={7} style={{ ...styles.td, textAlign: 'center', color: 'var(--text-secondary)', padding: '20px' }}>
                          No traffic violations recorded for this vehicle.
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            )}

            {/* Tab: Custody */}
            {detailActiveTab === 'custody' && (
              <div style={{ marginTop: '12px', display: 'flex', flexDirection: 'column', gap: '12px' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <h4 style={{ fontSize: '13px', fontWeight: '700', color: 'var(--text-primary)', margin: 0 }}>
                    Custody & Handover Protocols ({((equipmentCustodyHandovers || []).filter(c => c.equipment_id === detailAsset.id)).length})
                  </h4>
                  {canManageScope && (
                    <button
                      onClick={() => handleOpenCustody(detailAsset)}
                      className="glass-button"
                      style={{ padding: '4px 10px', fontSize: '11px', display: 'inline-flex', alignItems: 'center', gap: '4px' }}
                    >
                      <Plus size={13} /> New Custody Protocol
                    </button>
                  )}
                </div>

                <table style={styles.table}>
                  <thead>
                    <tr>
                      <th style={styles.th}>Type</th>
                      <th style={styles.th}>Date</th>
                      <th style={styles.th}>Recipient / Driver</th>
                      <th style={styles.th}>Odometer</th>
                      <th style={styles.th}>Fuel</th>
                      <th style={styles.th}>Checklist</th>
                      <th style={{ ...styles.th, textAlign: 'right' }}>Slip</th>
                    </tr>
                  </thead>
                  <tbody>
                    {(equipmentCustodyHandovers || [])
                      .filter(c => c.equipment_id === detailAsset.id)
                      .map((c) => (
                        <tr key={c.id} style={styles.tr}>
                          <td style={styles.td}>
                            <span style={{
                              ...styles.statusBadge,
                              background: c.handover_type === 'HANDOVER' ? 'rgba(56, 189, 248, 0.15)' : 'rgba(249, 115, 22, 0.15)',
                              color: c.handover_type === 'HANDOVER' ? '#38bdf8' : 'var(--accent-orange)'
                            }}>
                              {c.handover_type}
                            </span>
                          </td>
                          <td style={styles.td}>{c.handover_date ? c.handover_date.split('T')[0] : '—'}</td>
                          <td style={styles.td}>
                            <strong>{c.recipient_name}</strong>
                            <div style={{ fontSize: '10px', color: 'var(--text-muted)' }}>{c.recipient_iqama}</div>
                          </td>
                          <td style={styles.td}>{Number(c.odometer_km || 0).toLocaleString()} KM</td>
                          <td style={styles.td}>{c.fuel_level || 'FULL'}</td>
                          <td style={styles.td}>
                            <span style={{ fontSize: '10px' }}>
                              Tire: {c.spare_tire ? '✓' : '✗'} | Jack: {c.tools_and_jack ? '✓' : '✗'} | Ext: {c.fire_extinguisher ? '✓' : '✗'}
                            </span>
                          </td>
                          <td style={{ ...styles.td, textAlign: 'right' }}>
                            <button
                              onClick={() => {
                                setViewingCustodySlip(c);
                                setShowCustodySlipModal(true);
                              }}
                              className="glass-button"
                              style={{ padding: '3px 8px', fontSize: '11px', display: 'inline-flex', alignItems: 'center', gap: '3px' }}
                            >
                              <Printer size={12} /> Slip
                            </button>
                          </td>
                        </tr>
                      ))}
                    {(equipmentCustodyHandovers || []).filter(c => c.equipment_id === detailAsset.id).length === 0 && (
                      <tr>
                        <td colSpan={7} style={{ ...styles.td, textAlign: 'center', color: 'var(--text-secondary)', padding: '20px' }}>
                          No custody handover history for this vehicle.
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            )}

            {/* Tab: Maintenance */}
            {detailActiveTab === 'maintenance' && (
              <div style={{ marginTop: '12px' }}>
                <table style={styles.table}>
                  <thead>
                    <tr>
                      <th style={styles.th}>LOG ID</th>
                      <th style={styles.th}>SERVICE TYPE</th>
                      <th style={styles.th}>DATE</th>
                      <th style={styles.th}>STATUS</th>
                      <th style={{ ...styles.th, textAlign: 'right' }}>COST</th>
                    </tr>
                  </thead>
                  <tbody>
                    {(equipmentMaintenance || [])
                      .filter(m => m.equipment_id === detailAsset.id)
                      .map((m) => (
                        <tr key={m.id} style={styles.tr}>
                          <td style={styles.td}>
                            <span style={{ color: 'var(--accent-orange)', fontWeight: '700', fontFamily: 'monospace' }}>
                              {formatEquipmentLogRef('MAINT', m.id)}
                            </span>
                          </td>
                          <td style={styles.td}>
                            <strong>{m.service_type || m.maintenance_type || 'Maintenance'}</strong>
                            {(m.tech_name || m.service_provider) && (
                              <div style={styles.itemMuted}>{m.tech_name || m.service_provider}</div>
                            )}
                          </td>
                          <td style={styles.td}>{m.date || m.scheduled_date || '—'}</td>
                          <td style={styles.td}>{m.status || '—'}</td>
                          <td style={{ ...styles.td, textAlign: 'right', fontWeight: '600' }}>
                            {formatCurrency(m.gross_total ?? m.cost ?? 0)}
                          </td>
                        </tr>
                      ))}
                    {(equipmentMaintenance || []).filter(m => m.equipment_id === detailAsset.id).length === 0 && (
                      <tr>
                        <td colSpan={5} style={{ ...styles.td, textAlign: 'center', color: 'var(--text-secondary)', padding: '20px' }}>
                          No maintenance history logged for this asset.
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            )}

            {/* Tab: Fuel */}
            {detailActiveTab === 'fuel' && (
              <div style={{ marginTop: '12px' }}>
                <table style={styles.table}>
                  <thead>
                    <tr>
                      <th style={styles.th}>DATE / TIME</th>
                      <th style={styles.th}>VOLUME</th>
                      <th style={styles.th}>METER</th>
                      <th style={styles.th}>OPERATOR</th>
                      <th style={{ ...styles.th, textAlign: 'right' }}>COST</th>
                    </tr>
                  </thead>
                  <tbody>
                    {(equipmentFuel || [])
                      .filter(f => f.equipment_id === detailAsset.id)
                      .map((f) => (
                        <tr key={f.id} style={styles.tr}>
                          <td style={styles.td}>{f.time || '—'}</td>
                          <td style={styles.td}>{f.volume ?? 0} L</td>
                          <td style={styles.td}>
                            {f.meter_reading ? `${f.meter_reading} ${detailAsset.tracking_type === 'KM' ? 'KM' : 'Hrs'}` : '—'}
                          </td>
                          <td style={styles.td}>{f.operator || '—'}</td>
                          <td style={{ ...styles.td, textAlign: 'right', fontWeight: '600' }}>
                            {formatCurrency(f.cost || 0)}
                          </td>
                        </tr>
                      ))}
                    {(equipmentFuel || []).filter(f => f.equipment_id === detailAsset.id).length === 0 && (
                      <tr>
                        <td colSpan={5} style={{ ...styles.td, textAlign: 'center', color: 'var(--text-secondary)', padding: '20px' }}>
                          No fuel logs recorded for this asset.
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {/* ─── MODAL: LOG HOUR METER ─── */}
      {showHourModal && meterTargetEq && (
        <div style={styles.modalOverlay}>
          <div className="glass-panel" style={{ ...styles.modalCard, maxWidth: '420px' }} onClick={(e) => e.stopPropagation()}>
            <div style={styles.modalHeader}>
              <h3 style={styles.modalTitle}>Log Running Meter</h3>
              <button onClick={() => setShowHourModal(false)} style={styles.closeBtn}><X size={18} /></button>
            </div>
            <form onSubmit={handleSaveHourMeter} style={styles.modalForm}>
              <p style={{ fontSize: '12px', color: 'var(--text-secondary)', margin: 0 }}>
                Update {meterTargetEq.tracking_type === 'KM' ? 'odometer' : 'hour-meter'} for <strong>{meterTargetEq.name}</strong> ({meterTargetEq.asset_id}).
              </p>
              <div style={styles.formGroup}>
                <label style={styles.label}>New Meter Reading ({meterTargetEq.tracking_type === 'KM' ? 'KM' : 'Hours'})</label>
                <input
                  type="number"
                  step="0.1"
                  value={newMeterReading}
                  onChange={(e) => setNewMeterReading(e.target.value)}
                  className="glass-input"
                  required
                />
              </div>
              <div style={styles.modalActions}>
                <button type="button" onClick={() => setShowHourModal(false)} style={styles.cancelBtn}>Cancel</button>
                <button type="submit" className="glass-button">Update Meter</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ─── MODAL: ASSIGN ASSET TO PERSON ─── */}
      {showAssignPersonModal && assignPersonTargetEq && (
        <div style={styles.modalOverlay}>
          <div className="glass-panel" style={{ ...styles.modalCard, maxWidth: '460px' }} onClick={(e) => e.stopPropagation()}>
            <div style={styles.modalHeader}>
              <h3 style={styles.modalTitle}>Assign to Person</h3>
              <button onClick={() => setShowAssignPersonModal(false)} style={styles.closeBtn}><X size={18} /></button>
            </div>
            <form onSubmit={handleAssignPerson} style={styles.modalForm}>
              <p style={{ fontSize: '12px', color: 'var(--text-secondary)', margin: 0 }}>
                {assignPersonTargetEq.name} ({assignPersonTargetEq.asset_id})
              </p>

              {currentAssigneeFor(assignPersonTargetEq) && (
                <div style={{ ...styles.errorBanner, background: 'rgba(56, 189, 248, 0.08)', color: '#38bdf8', display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '10px' }}>
                  <span>Currently assigned to <strong>{currentAssigneeFor(assignPersonTargetEq).name}</strong></span>
                  <button
                    type="button"
                    onClick={() => handleUnassignPerson(assignPersonTargetEq)}
                    className="glass-button"
                    style={{ fontSize: '11px', padding: '4px 10px', whiteSpace: 'nowrap' }}
                  >
                    Unassign
                  </button>
                </div>
              )}

              {assignPersonFormError && <div style={styles.errorBanner}>{assignPersonFormError}</div>}

              <div style={styles.formGroup}>
                <label style={styles.label}>{currentAssigneeFor(assignPersonTargetEq) ? 'Reassign To *' : 'Assign To *'}</label>
                <select
                  value={assignPersonUserEmail}
                  onChange={(e) => setAssignPersonUserEmail(e.target.value)}
                  className="glass-select"
                  required
                >
                  <option value="">Select a person…</option>
                  {(allUsers || [])
                    .filter(u => u.status !== 'DELETED' && u.status !== 'PURGED' && u.status !== 'INACTIVE')
                    .map(u => (
                      <option key={u.email} value={u.email}>{u.name} — {u.designation || u.role}</option>
                    ))}
                </select>
              </div>

              <div style={{ padding: '10px 12px', background: 'rgba(56, 189, 248, 0.05)', border: '1px dashed rgba(56, 189, 248, 0.25)', borderRadius: '8px', display: 'flex', flexDirection: 'column', gap: '10px' }}>
                <div style={{ fontSize: '11px', fontWeight: '700', color: '#38bdf8', letterSpacing: '0.05em', textTransform: 'uppercase' }}>
                  Saudi Moroor / Tamm Statutory Driver Link
                </div>
                <div style={styles.formGroup}>
                  <label style={styles.label}>Driver Iqama / National ID (10 Digits)</label>
                  <input
                    type="text"
                    maxLength={10}
                    placeholder="e.g. 2481920391 (Starts with 1 or 2)"
                    value={assignPersonDriverId}
                    onChange={(e) => setAssignPersonDriverId(e.target.value.replace(/\D/g, ''))}
                    className="glass-input"
                  />
                </div>
                <div style={styles.formGrid}>
                  <div style={styles.formGroup}>
                    <label style={styles.label}>Tamm Authorization Ref</label>
                    <input
                      type="text"
                      placeholder="e.g. TAMM-AUTH-90214"
                      value={assignPersonTammRef}
                      onChange={(e) => setAssignPersonTammRef(e.target.value)}
                      className="glass-input"
                    />
                  </div>
                  <div style={styles.formGroup}>
                    <label style={styles.label}>Tamm Expiry Date</label>
                    <input
                      type="date"
                      value={assignPersonTammExpiry}
                      onChange={(e) => setAssignPersonTammExpiry(e.target.value)}
                      className="glass-input"
                    />
                  </div>
                </div>
              </div>

              <div style={styles.formGroup}>
                <label style={styles.label}>Notes</label>
                <input
                  type="text"
                  placeholder="Optional — e.g. site duty, custody reason"
                  value={assignPersonNotes}
                  onChange={(e) => setAssignPersonNotes(e.target.value)}
                  className="glass-input"
                />
              </div>

              <div style={styles.modalActions}>
                <button type="button" onClick={() => setShowAssignPersonModal(false)} style={styles.cancelBtn}>Cancel</button>
                <button type="submit" className="glass-button" disabled={assignPersonSubmitting}>
                  {assignPersonSubmitting ? 'Assigning…' : 'Assign'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ─── MODAL: DISPATCH MOBILIZATION & GATE PASS ─── */}
      {showDispatchModal && (
        <div style={styles.modalOverlay}>
          <div className="glass-panel" style={{ ...styles.modalCard, maxWidth: '520px' }} onClick={(e) => e.stopPropagation()}>
            <div style={styles.modalHeader}>
              <h3 style={styles.modalTitle}>Dispatch Site Mobilization & Gate Pass</h3>
              <button onClick={() => setShowDispatchModal(false)} style={styles.closeBtn}><X size={18} /></button>
            </div>
            <form onSubmit={handleConfirmDispatch} style={styles.modalForm}>
              <p style={{ fontSize: '12px', color: 'var(--text-secondary)', margin: 0 }}>
                Dispatching <strong>{selectedEqIds.length} asset(s)</strong> with official Security Gate Pass clearance.
              </p>

              <div style={styles.formGrid}>
                <div style={styles.formGroup}>
                  <label style={styles.label}>Origin Site</label>
                  <input
                    type="text"
                    value={dispatchFrom}
                    onChange={(e) => setDispatchFrom(e.target.value)}
                    className="glass-input"
                  />
                </div>
                <div style={styles.formGroup}>
                  <label style={styles.label}>Destination Site *</label>
                  <select
                    value={dispatchTo}
                    onChange={(e) => setDispatchTo(e.target.value)}
                    className="glass-select"
                    required
                  >
                    {(projects || []).map(p => (
                      <option key={p.id} value={p.name}>{p.name}</option>
                    ))}
                    {warehouses.map(w => (
                      <option key={w} value={w}>{w}</option>
                    ))}
                  </select>
                </div>
              </div>

              <div style={styles.formGrid}>
                <div style={styles.formGroup}>
                  <label style={styles.label}>Driver Name *</label>
                  <input
                    type="text"
                    placeholder="e.g. Tariq Al-Otaibi"
                    value={dispatchDriverName}
                    onChange={(e) => setDispatchDriverName(e.target.value)}
                    className="glass-input"
                    required
                  />
                </div>
                <div style={styles.formGroup}>
                  <label style={styles.label}>Driver Iqama / ID</label>
                  <input
                    type="text"
                    placeholder="e.g. 2390192841"
                    value={dispatchDriverId}
                    onChange={(e) => setDispatchDriverId(e.target.value)}
                    className="glass-input"
                  />
                </div>
              </div>

              <div style={styles.formGroup}>
                <label style={styles.label}>Transport Lowbed Trailer Plate</label>
                <input
                  type="text"
                  placeholder="e.g. Trailer Plate 4819 KSA"
                  value={dispatchVehicle}
                  onChange={(e) => setDispatchVehicle(e.target.value)}
                  className="glass-input"
                />
              </div>

              <div style={styles.modalActions}>
                <button type="button" onClick={() => setShowDispatchModal(false)} style={styles.cancelBtn}>Cancel</button>
                <button type="submit" className="glass-button">Generate Gate Pass & Dispatch</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ─── MODAL: GRO DISPATCH RENEWAL TICKET ─── */}
      {groModalEq && (
        <div style={styles.modalOverlay}>
          <div className="glass-panel" style={{ ...styles.modalCard, maxWidth: '650px' }} onClick={(e) => e.stopPropagation()}>
            <div style={styles.modalHeader}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                <Send size={18} color="var(--accent-orange)" />
                <h3 style={{ margin: 0, fontSize: '15px', fontWeight: '700', color: 'var(--text-primary)' }}>
                  GRO Statutory Compliance Dispatch Ticket
                </h3>
              </div>
              <button onClick={() => setGroModalEq(null)} style={styles.closeBtn}><X size={18} /></button>
            </div>
            <pre style={styles.ticketPre}>
              {generateEquipmentGroTicket(groModalEq, groDocType)}
            </pre>
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '10px' }}>
              <button
                onClick={() => {
                  navigator.clipboard.writeText(generateEquipmentGroTicket(groModalEq, groDocType));
                  showAlert('GRO renewal work order ticket copied to clipboard!', 'Ticket Copied');
                }}
                className="glass-button-cyan"
                style={{ display: 'flex', alignItems: 'center', gap: '5px', fontSize: '12px' }}
              >
                <Copy size={13} /> Copy Ticket Text
              </button>
              <button onClick={() => setGroModalEq(null)} style={styles.cancelBtn}>Done</button>
            </div>
          </div>
        </div>
      )}

      {/* ─── MODAL: PRINTABLE GATE PASS MODAL ─── */}
      {activeGatePassTransfer && (
        <EquipmentGatePassModal
          transfer={activeGatePassTransfer}
          equipment={activeGatePassTransfer.equipment}
          companyProfile={companyProfile}
          onClose={() => setActiveGatePassTransfer(null)}
        />
      )}

      {/* ─── MODAL: DEALER MAINTENANCE BILL PREVIEW / PRINT ─── */}
      {viewingDealerBill && (
        <DealerMaintenanceBillModal
          maintenance={viewingDealerBill}
          equipment={(equipment || []).find((eq) => eq.id === viewingDealerBill.equipment_id) || null}
          linkedInvoice={findLinkedMaintenanceInvoice(viewingDealerBill, invoices)}
          companyProfile={companyProfile}
          onClose={() => setViewingDealerBill(null)}
        />
      )}

      {/* ─── MODAL: SERVICE LOG ADD/EDIT (UNIFIED SERVICE & DEALER TAX INVOICE) ─── */}
      {showServiceModal && (() => {
        const hasBillItems = billTotals.items.length > 0;
        const lumpTaxRate = Number(maintTaxRate) === 0 ? 0 : 15;
        const lumpGross = roundHalalas(parseFloat(maintCost) || 0);
        const lumpNet = roundHalalas(lumpGross / (1 + lumpTaxRate / 100));
        const lumpVat = roundHalalas(lumpGross - lumpNet);
        const previewCost = hasBillItems ? billTotals.gross_total : lumpGross;
        const lockStyle = editingMaintFinancialLocked ? { opacity: 0.72, cursor: 'not-allowed' } : undefined;
        const customerName = companyProfile?.company_name || companyProfile?.companyName || 'STRATEGIC STRUCTURES COMPANY';
        const customerVat = companyProfile?.vatNumber || companyProfile?.vat_number || '—';

        return (
          <div style={styles.modalOverlay}>
            <div
              className="glass-panel"
              style={{ ...styles.modalCard, maxWidth: '900px' }}
              onClick={(e) => e.stopPropagation()}
            >
              <div style={styles.modalHeader}>
                <h3 style={styles.modalTitle}>{editingMaint ? 'Edit Maintenance & Bill Log' : 'Log Maintenance Event'}</h3>
                <button onClick={() => setShowServiceModal(false)} style={styles.closeBtn}><X size={18} /></button>
              </div>
              <form onSubmit={handleSaveService} style={styles.modalForm}>
                {editingMaintFinancialLocked && (
                  <div style={{
                    display: 'flex',
                    alignItems: 'flex-start',
                    gap: '10px',
                    padding: '10px 12px',
                    borderRadius: '8px',
                    background: 'rgba(59, 130, 246, 0.1)',
                    border: '1px solid rgba(59, 130, 246, 0.3)',
                    fontSize: '12px',
                    color: 'var(--text-primary)'
                  }}>
                    <Lock size={15} style={{ color: '#60a5fa', flexShrink: 0, marginTop: '2px' }} />
                    <div>
                      <strong>Financial fields locked:</strong> Linked Finance invoice{' '}
                      <span style={{ fontFamily: 'monospace', fontWeight: 700 }}>{editingMaintLinkedInvoice?.ref}</span> is{' '}
                      <strong>{editingMaintLinkedInvoice?.status}</strong>. Line items, invoice #, discount, VAT, and totals are immutable; operational notes and service items remain editable. To adjust amounts, issue a Credit/Debit Note in Finance.
                    </div>
                  </div>
                )}

                {/* ─── 1. ASSET & SERVICE CATEGORY ─── */}
                <div style={styles.formGrid}>
                  <div style={styles.formGroup}>
                    <label style={styles.label}>{scopeConfig.noun} Asset *</label>
                    <select
                      value={maintEqId}
                      onChange={(e) => setMaintEqId(e.target.value)}
                      className="glass-select"
                    >
                      {(visibleEquipment || []).map((eq) => (
                        <option key={eq.id} value={eq.id}>
                          {eq.name} ({eq.asset_id}){eq.plate_number ? ` — ${eq.plate_number}` : ''}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div style={styles.formGroup}>
                    <label style={styles.label}>Service Category / Type *</label>
                    <select
                      value={maintType}
                      onChange={(e) => setMaintType(e.target.value)}
                      className="glass-select"
                    >
                      <option value={CUSTOM_SERVICE_TYPE_VALUE}>Other (Specify Custom Service)...</option>
                      {SERVICE_TYPE_PRESETS.map((preset) => (
                        <option key={preset.value} value={preset.value}>{preset.label}</option>
                      ))}
                    </select>
                    {maintType === CUSTOM_SERVICE_TYPE_VALUE && (
                      <input
                        type="text"
                        placeholder="e.g. AC Compressor Replacement, Windshield Repair, Alignment..."
                        value={maintCustomType}
                        onChange={(e) => setMaintCustomType(e.target.value)}
                        className="glass-input"
                        style={{ marginTop: '6px' }}
                        required
                      />
                    )}
                  </div>
                </div>

                {/* ─── 2. WORKSHOP / DEALER, INVOICE HEADER, METER & STATUS ─── */}
                <div style={{
                  padding: '12px',
                  borderRadius: '10px',
                  border: '1px solid var(--border-light)',
                  background: 'rgba(148, 163, 184, 0.04)',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '10px'
                }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '8px' }}>
                    <span style={{ fontSize: '11.5px', fontWeight: 700, color: 'var(--accent-orange)', textTransform: 'uppercase', letterSpacing: '0.05em' }}>
                      Workshop / Dealer &amp; Service Header
                    </span>
                    <span style={{ fontSize: '11px', color: 'var(--text-muted)' }}>
                      Customer: <strong>{customerName}</strong> • VAT: <span style={{ fontFamily: 'monospace' }}>{customerVat}</span>
                    </span>
                  </div>

                  <datalist id="saved-maintenance-workshops">
                    {savedWorkshops.map((w, idx) => (
                      <option key={`${w.dealer_name}-${idx}`} value={w.dealer_name}>
                        {w.dealer_vat ? `VAT: ${w.dealer_vat}` : ''}
                      </option>
                    ))}
                  </datalist>
                  <datalist id="workshop-work-done-options">
                    {WORKSHOP_WORK_DONE_OPTIONS.map((opt) => (
                      <option key={opt} value={opt} />
                    ))}
                  </datalist>

                  {/* Workshop 1 */}
                  <div style={{ display: 'grid', gridTemplateColumns: '1.4fr 1fr', gap: '10px' }}>
                    <div style={styles.formGroup}>
                      <label style={styles.label}>Workshop / Dealer / Technician *</label>
                      <input
                        type="text"
                        list="saved-maintenance-workshops"
                        placeholder="e.g. Center Seddik Al-haqiqi or Ahmed Khan"
                        value={maintDealerName}
                        onChange={(e) => handleSelectSavedWorkshop(e.target.value)}
                        className="glass-input"
                        required
                      />
                    </div>
                    <div style={styles.formGroup}>
                      <label style={styles.label}>What Workshop Did</label>
                      <input
                        type="text"
                        list="workshop-work-done-options"
                        placeholder="e.g. Parts & Service, Parts Only"
                        value={maintWorkshopWorkDone}
                        onChange={(e) => setMaintWorkshopWorkDone(e.target.value)}
                        className="glass-input"
                      />
                    </div>
                  </div>

                  {/* Optional Workshop 2 */}
                  {!showSecondWorkshop ? (
                    <div>
                      <button
                        type="button"
                        onClick={() => {
                          setShowSecondWorkshop(true);
                          if (!maintWorkshopWorkDone.trim()) {
                            setMaintWorkshopWorkDone('Parts Only');
                          }
                          if (!maintSecondWorkshopWorkDone.trim()) {
                            setMaintSecondWorkshopWorkDone('Service / Labor Only');
                          }
                        }}
                        style={{
                          background: 'transparent',
                          border: '1px dashed var(--border-subtle)',
                          borderRadius: '7px',
                          padding: '5px 10px',
                          color: 'var(--accent-orange)',
                          fontSize: '11.5px',
                          fontWeight: 600,
                          cursor: 'pointer',
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: '5px'
                        }}
                      >
                        <Plus size={13} />
                        <span>Add 2nd Workshop (e.g. separate Parts &amp; Service)</span>
                      </button>
                    </div>
                  ) : (
                    <div style={{ display: 'grid', gridTemplateColumns: '1.4fr 1fr auto', gap: '10px', alignItems: 'end' }}>
                      <div style={styles.formGroup}>
                        <label style={styles.label}>2nd Workshop / Vendor</label>
                        <input
                          type="text"
                          list="saved-maintenance-workshops"
                          placeholder="e.g. Workshop / Parts Supplier"
                          value={maintSecondDealerName}
                          onChange={(e) => setMaintSecondDealerName(e.target.value)}
                          className="glass-input"
                        />
                      </div>
                      <div style={styles.formGroup}>
                        <label style={styles.label}>What 2nd Workshop Did</label>
                        <input
                          type="text"
                          list="workshop-work-done-options"
                          placeholder="e.g. Service / Labor Only"
                          value={maintSecondWorkshopWorkDone}
                          onChange={(e) => setMaintSecondWorkshopWorkDone(e.target.value)}
                          className="glass-input"
                        />
                      </div>
                      <button
                        type="button"
                        title="Remove 2nd workshop"
                        aria-label="Remove 2nd workshop"
                        onClick={() => {
                          setMaintSecondDealerName('');
                          setMaintSecondWorkshopWorkDone('');
                          setShowSecondWorkshop(false);
                        }}
                        style={{
                          height: '38px',
                          width: '38px',
                          borderRadius: '8px',
                          border: '1px solid var(--border-subtle)',
                          background: 'transparent',
                          color: 'var(--text-muted)',
                          cursor: 'pointer',
                          display: 'inline-flex',
                          alignItems: 'center',
                          justifyContent: 'center'
                        }}
                      >
                        <X size={15} />
                      </button>
                    </div>
                  )}

                  {/* Invoice / Date / Status */}
                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: '10px' }}>
                    <div style={styles.formGroup}>
                      <label style={styles.label}>Dealer Invoice No.</label>
                      <input
                        type="text"
                        placeholder="Optional (e.g. 1900)"
                        value={maintInvoiceNo}
                        disabled={editingMaintFinancialLocked}
                        onChange={(e) => setMaintInvoiceNo(e.target.value)}
                        className="glass-input"
                        style={lockStyle}
                      />
                    </div>
                    <div style={styles.formGroup}>
                      <label style={styles.label}>Service / Invoice Date *</label>
                      <input
                        type="date"
                        value={maintDate}
                        disabled={editingMaintFinancialLocked}
                        onChange={(e) => setMaintDate(e.target.value)}
                        className="glass-input"
                        style={lockStyle}
                        required
                      />
                    </div>
                    <div style={styles.formGroup}>
                      <label style={styles.label}>Status</label>
                      <select
                        value={maintStatus}
                        onChange={(e) => setMaintStatus(e.target.value)}
                        className="glass-select"
                      >
                        <option value="Completed">Completed</option>
                        <option value="Approved">Approved</option>
                        <option value="In Progress">In Progress</option>
                        <option value="Scheduled">Scheduled</option>
                      </select>
                    </div>
                  </div>

                  {/* Collapsible Dealer Tax Details & ZATCA QR */}
                  <div>
                    <button
                      type="button"
                      onClick={() => setShowDealerTaxDetails((prev) => !prev)}
                      style={{
                        background: 'transparent',
                        border: 'none',
                        padding: '2px 0',
                        color: 'var(--accent-orange)',
                        fontSize: '11.5px',
                        fontWeight: 600,
                        cursor: 'pointer',
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: '6px'
                      }}
                    >
                      <ChevronDown
                        size={14}
                        style={{
                          transform: showDealerTaxDetails ? 'rotate(180deg)' : 'rotate(0deg)',
                          transition: 'transform 0.15s ease'
                        }}
                      />
                      <span>
                        {showDealerTaxDetails
                          ? 'Hide Dealer Tax Details & ZATCA QR'
                          : 'Add Dealer Tax Details & ZATCA QR (VAT Reg, CR, Phone, Address)'}
                      </span>
                    </button>

                    {showDealerTaxDetails && (
                      <div style={{ marginTop: '10px', paddingTop: '10px', borderTop: '1px solid var(--border-light)', display: 'flex', flexDirection: 'column', gap: '8px' }}>
                        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: '10px' }}>
                          <div style={styles.formGroup}>
                            <label style={styles.label}>Dealer VAT Reg No.</label>
                            <input
                              type="text"
                              placeholder="e.g. 300922585400003"
                              value={maintDealerVat}
                              disabled={editingMaintFinancialLocked}
                              onChange={(e) => setMaintDealerVat(e.target.value)}
                              className="glass-input"
                              style={lockStyle}
                            />
                          </div>
                          <div style={styles.formGroup}>
                            <label style={styles.label}>CR Number</label>
                            <input
                              type="text"
                              placeholder="e.g. 1010981581"
                              value={maintDealerCr}
                              onChange={(e) => setMaintDealerCr(e.target.value)}
                              className="glass-input"
                            />
                          </div>
                          <div style={styles.formGroup}>
                            <label style={styles.label}>Mobile / Phone</label>
                            <input
                              type="text"
                              placeholder="e.g. 055 159 5910"
                              value={maintDealerPhone}
                              onChange={(e) => setMaintDealerPhone(e.target.value)}
                              className="glass-input"
                            />
                          </div>
                        </div>
                        <div style={styles.formGroup}>
                          <label style={styles.label}>Workshop Address</label>
                          <input
                            type="text"
                            placeholder="e.g. Building No.4244 - Ibn Awn Street - Al Sanaiyah - Riyadh"
                            value={maintDealerAddress}
                            onChange={(e) => setMaintDealerAddress(e.target.value)}
                            className="glass-input"
                          />
                        </div>
                        <div style={{ display: 'flex', gap: '8px', alignItems: 'center', flexWrap: 'wrap' }}>
                          <QrCode size={14} style={{ color: 'var(--text-muted)', flexShrink: 0 }} />
                          <input
                            type="text"
                            placeholder="Optional: Paste ZATCA Base64 QR payload from bill to auto-fill dealer & VAT..."
                            value={maintZatcaQr}
                            onChange={(e) => setMaintZatcaQr(e.target.value)}
                            className="glass-input"
                            style={{ flex: 1, minWidth: '220px', height: '32px', fontSize: '11.5px' }}
                          />
                          <button
                            type="button"
                            onClick={handleApplyZatcaQr}
                            style={{
                              height: '32px',
                              padding: '0 10px',
                              borderRadius: '7px',
                              border: '1px solid var(--border-subtle)',
                              background: 'var(--bg-surface)',
                              color: 'var(--text-primary)',
                              fontSize: '11.5px',
                              fontWeight: 600,
                              cursor: 'pointer'
                            }}
                          >
                            Decode QR
                          </button>
                        </div>
                        {maintQrNotice && (
                          <div style={{ fontSize: '11px', color: 'var(--accent-orange)' }}>{maintQrNotice}</div>
                        )}
                      </div>
                    )}
                  </div>
                </div>

                {/* ─── 3. UNIFIED BILL LINE ITEMS & COST SUMMARY ─── */}
                <div style={{
                  padding: '12px',
                  borderRadius: '10px',
                  border: '1px solid var(--border-light)',
                  background: 'rgba(148, 163, 184, 0.04)'
                }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '10px', flexWrap: 'wrap', gap: '8px' }}>
                    <div>
                      <div style={{ fontSize: '11.5px', fontWeight: 700, color: 'var(--accent-orange)', textTransform: 'uppercase', letterSpacing: '0.05em', display: 'flex', alignItems: 'center', gap: '6px' }}>
                        <Receipt size={13} />
                        <span>Invoice Line Items &amp; Cost Breakdown</span>
                      </div>
                      <div style={{ fontSize: '11px', color: 'var(--text-muted)', marginTop: '2px' }}>
                        Enter itemized dealer bill lines (VAT-excl. U/Price), or leave blank and enter a lump-sum Gross Cost below.
                      </div>
                    </div>
                    {!editingMaintFinancialLocked && (
                      <button
                        type="button"
                        onClick={handleAddBillLine}
                        style={{
                          height: '30px',
                          padding: '0 10px',
                          borderRadius: '7px',
                          border: '1px solid var(--border-subtle)',
                          background: 'var(--bg-surface)',
                          color: 'var(--text-primary)',
                          fontSize: '11.5px',
                          fontWeight: 600,
                          cursor: 'pointer',
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: '5px'
                        }}
                      >
                        <Plus size={13} style={{ color: 'var(--accent-orange)' }} /> Add Line Item
                      </button>
                    )}
                  </div>

                  <div style={{ overflowX: 'auto' }}>
                    <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '12px' }}>
                      <thead>
                        <tr style={{ borderBottom: '1px solid var(--border-light)', color: 'var(--text-secondary)', textAlign: 'left' }}>
                          <th style={{ padding: '6px 6px', width: '42px' }}>Sl.</th>
                          <th style={{ padding: '6px 6px', width: '110px' }}>Item Code</th>
                          <th style={{ padding: '6px 6px' }}>Description</th>
                          <th style={{ padding: '6px 6px', width: '80px', textAlign: 'right' }}>Qty</th>
                          <th style={{ padding: '6px 6px', width: '105px', textAlign: 'right' }}>U/Price</th>
                          <th style={{ padding: '6px 6px', width: '78px', textAlign: 'right' }}>Tax %</th>
                          <th style={{ padding: '6px 6px', width: '105px', textAlign: 'right' }}>Amount</th>
                          {!editingMaintFinancialLocked && <th style={{ padding: '6px 4px', width: '34px' }} />}
                        </tr>
                      </thead>
                      <tbody>
                        {maintBillItems.map((line, idx) => {
                          const lineNet = roundHalalas((Number(line.qty) || 0) * (Number(line.unit_price) || 0));
                          const parsedLineTax = (line.tax_rate === '' || line.tax_rate === null || line.tax_rate === undefined)
                            ? (Number(maintTaxRate) || 0)
                            : Number(line.tax_rate);
                          const safeLineTax = Number.isFinite(parsedLineTax) && parsedLineTax >= 0 ? parsedLineTax : 0;
                          const lineTaxAmount = roundHalalas((lineNet * safeLineTax) / 100);
                          const lineAmount = roundHalalas(lineNet + lineTaxAmount);
                          const cellInput = { height: '32px', fontSize: '12px', padding: '0 8px', ...(lockStyle || {}) };
                          return (
                            <tr key={line.id || idx} style={{ borderBottom: '1px solid var(--border-light)' }}>
                              <td style={{ padding: '6px 6px', color: 'var(--text-muted)', fontWeight: 600 }}>{idx + 1}</td>
                              <td style={{ padding: '6px 4px' }}>
                                <input
                                  type="text"
                                  placeholder="1268"
                                  value={line.item_code || ''}
                                  disabled={editingMaintFinancialLocked}
                                  onChange={(e) => handleUpdateBillLine(line.id, 'item_code', e.target.value)}
                                  className="glass-input"
                                  style={cellInput}
                                />
                              </td>
                              <td style={{ padding: '6px 4px' }}>
                                <input
                                  type="text"
                                  placeholder="e.g. ENGINE OIL 15W40"
                                  value={line.description || ''}
                                  disabled={editingMaintFinancialLocked}
                                  onChange={(e) => handleUpdateBillLine(line.id, 'description', e.target.value)}
                                  className="glass-input"
                                  style={cellInput}
                                />
                              </td>
                              <td style={{ padding: '6px 4px' }}>
                                <input
                                  type="number"
                                  step="any"
                                  min="0"
                                  value={line.qty}
                                  disabled={editingMaintFinancialLocked}
                                  onChange={(e) => handleUpdateBillLine(line.id, 'qty', e.target.value)}
                                  className="glass-input"
                                  style={{ ...cellInput, textAlign: 'right' }}
                                />
                              </td>
                              <td style={{ padding: '6px 4px' }}>
                                <input
                                  type="number"
                                  step="any"
                                  min="0"
                                  placeholder="0.00"
                                  value={line.unit_price}
                                  disabled={editingMaintFinancialLocked}
                                  onChange={(e) => handleUpdateBillLine(line.id, 'unit_price', e.target.value)}
                                  className="glass-input"
                                  style={{ ...cellInput, textAlign: 'right' }}
                                />
                              </td>
                              <td style={{ padding: '6px 4px' }}>
                                <input
                                  type="number"
                                  step="any"
                                  min="0"
                                  max="100"
                                  placeholder="15"
                                  value={line.tax_rate ?? maintTaxRate}
                                  disabled={editingMaintFinancialLocked}
                                  onChange={(e) => handleUpdateBillLine(line.id, 'tax_rate', e.target.value)}
                                  className="glass-input"
                                  style={{ ...cellInput, textAlign: 'right' }}
                                />
                              </td>
                              <td style={{ padding: '6px 6px', textAlign: 'right', fontWeight: 700, fontVariantNumeric: 'tabular-nums' }}>
                                {fmtMoney(lineAmount)}
                              </td>
                              {!editingMaintFinancialLocked && (
                                <td style={{ padding: '6px 4px', textAlign: 'center' }}>
                                  <button
                                    type="button"
                                    onClick={() => handleRemoveBillLine(line.id)}
                                    title="Remove line"
                                    style={{ background: 'transparent', border: 'none', color: 'var(--text-secondary)', cursor: 'pointer', padding: '4px' }}
                                  >
                                    <X size={14} />
                                  </button>
                                </td>
                              )}
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>

                  {/* Summary Totals */}
                  <div style={{
                    display: 'grid',
                    gridTemplateColumns: '1.2fr 1fr',
                    gap: '14px',
                    marginTop: '12px',
                    paddingTop: '12px',
                    borderTop: '1px solid var(--border-light)',
                    alignItems: 'start'
                  }}>
                    <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                      <div>
                        <div style={{ fontSize: '10.5px', fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase' }}>
                          Amount in Words
                        </div>
                        <div style={{ fontSize: '11.5px', color: 'var(--text-primary)', fontWeight: 600, marginTop: '3px' }}>
                          {amountInWordsSar(previewCost)}
                        </div>
                      </div>
                    </div>

                    {hasBillItems ? (
                      <div style={{ display: 'flex', flexDirection: 'column', gap: '6px', fontSize: '12px' }}>
                        <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                          <span style={{ color: 'var(--text-secondary)' }}>Total Amount (Excl. VAT)</span>
                          <strong>SAR {fmtMoney(billTotals.subtotal_amount)}</strong>
                        </div>
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px' }}>
                          <span style={{ color: 'var(--text-secondary)' }}>Discount (SAR)</span>
                          <input
                            type="number"
                            step="any"
                            min="0"
                            value={maintDiscount}
                            disabled={editingMaintFinancialLocked}
                            onChange={(e) => setMaintDiscount(e.target.value)}
                            className="glass-input"
                            style={{ width: '105px', height: '30px', fontSize: '12px', textAlign: 'right', padding: '0 8px', ...(lockStyle || {}) }}
                          />
                        </div>
                        <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                          <span style={{ color: 'var(--text-secondary)' }}>Total After Discount</span>
                          <strong>SAR {fmtMoney(billTotals.net_after_discount)}</strong>
                        </div>
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px' }}>
                          <span style={{ color: 'var(--text-secondary)' }}>Total Tax</span>
                          <strong>SAR {fmtMoney(billTotals.vat_amount)}</strong>
                        </div>
                        <div style={{
                          display: 'flex',
                          justifyContent: 'space-between',
                          paddingTop: '6px',
                          borderTop: '1px solid var(--border-light)',
                          fontSize: '13.5px',
                          fontWeight: 800,
                          color: 'var(--accent-orange)'
                        }}>
                          <span>Net Amount (Incl. VAT)</span>
                          <span>SAR {fmtMoney(billTotals.gross_total)}</span>
                        </div>
                      </div>
                    ) : (
                      <div style={{ display: 'flex', flexDirection: 'column', gap: '6px', fontSize: '12px' }}>
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px' }}>
                          <span style={{ color: 'var(--text-secondary)', fontWeight: 600 }}>Gross Cost (SAR, Incl. VAT)</span>
                          <input
                            type="number"
                            step="any"
                            min="0"
                            placeholder="0.00"
                            value={maintCost}
                            disabled={editingMaintFinancialLocked}
                            onChange={(e) => setMaintCost(e.target.value)}
                            className="glass-input"
                            style={{ width: '130px', height: '32px', fontSize: '12.5px', textAlign: 'right', padding: '0 8px', fontWeight: 700, ...(lockStyle || {}) }}
                          />
                        </div>
                        <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                          <span style={{ color: 'var(--text-secondary)' }}>Net Excl. VAT</span>
                          <strong>SAR {fmtMoney(lumpNet)}</strong>
                        </div>
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px' }}>
                          <span style={{ color: 'var(--text-secondary)', display: 'inline-flex', alignItems: 'center', gap: '6px' }}>
                            <span>VAT</span>
                            <select
                              value={maintTaxRate}
                              disabled={editingMaintFinancialLocked}
                              onChange={(e) => setMaintTaxRate(e.target.value)}
                              className="glass-select"
                              style={{ height: '26px', fontSize: '11px', padding: '0 24px 0 8px', width: '78px', ...(lockStyle || {}) }}
                            >
                              <option value="15">15%</option>
                              <option value="0">0%</option>
                            </select>
                          </span>
                          <strong>SAR {fmtMoney(lumpVat)}</strong>
                        </div>
                        <div style={{
                          display: 'flex',
                          justifyContent: 'space-between',
                          paddingTop: '6px',
                          borderTop: '1px solid var(--border-light)',
                          fontSize: '13px',
                          fontWeight: 800,
                          color: 'var(--accent-orange)'
                        }}>
                          <span>Total Payable</span>
                          <span>SAR {fmtMoney(lumpGross)}</span>
                        </div>
                      </div>
                    )}
                  </div>
                </div>

                <div style={styles.formGroup}>
                  <label style={styles.label}>Scope of Work / Service Notes</label>
                  <textarea
                    rows={2}
                    placeholder="Describe any work performed, parts replaced, diagnostics, or workshop job-card notes..."
                    value={maintDescription}
                    onChange={(e) => setMaintDescription(e.target.value)}
                    className="glass-input"
                    style={{ resize: 'vertical', minHeight: '52px', fontFamily: 'inherit' }}
                  />
                </div>

                {/* ─── FLEXIBLE SERVICED COMPONENTS & WORK ITEMS ─── */}
                <div style={{
                  background: 'rgba(148, 163, 184, 0.04)',
                  border: '1px solid var(--border-light)',
                  borderRadius: '10px',
                  padding: '14px'
                }}>
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '12px', flexWrap: 'wrap', gap: '10px' }}>
                    <div>
                      <div style={{ fontSize: '11.5px', fontWeight: '700', color: 'var(--accent-orange)', textTransform: 'uppercase', letterSpacing: '0.05em', display: 'flex', alignItems: 'center', gap: '6px' }}>
                        <Sliders size={13} />
                        <span>Serviced Components &amp; Work Items</span>
                        {maintServiceItems.length > 0 && (
                          <span style={{
                            fontSize: '10px',
                            fontWeight: '700',
                            padding: '1px 7px',
                            borderRadius: '999px',
                            background: 'rgba(249, 115, 22, 0.14)',
                            color: 'var(--accent-orange)',
                            border: '1px solid rgba(249, 115, 22, 0.3)'
                          }}>
                            {maintServiceItems.length}
                          </span>
                        )}
                      </div>
                      <div style={{ fontSize: '11px', color: 'var(--text-muted)', marginTop: '2px' }}>
                        Attach individual parts, systems repaired, or inspections performed
                      </div>
                    </div>
                    <div ref={addItemMenuRef} style={{ position: 'relative' }}>
                      <button
                        type="button"
                        aria-haspopup="listbox"
                        aria-expanded={showAddItemMenu}
                        aria-label="Add serviced component or system"
                        onClick={() => setShowAddItemMenu((prev) => !prev)}
                        style={{
                          height: '34px',
                          padding: '0 12px',
                          borderRadius: '8px',
                          border: `1px solid ${showAddItemMenu ? 'var(--accent-orange)' : 'var(--border-subtle)'}`,
                          background: 'var(--bg-surface)',
                          color: 'var(--text-primary)',
                          fontSize: '12px',
                          fontWeight: '600',
                          cursor: 'pointer',
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: '8px',
                          boxShadow: showAddItemMenu ? '0 0 0 3px rgba(249, 115, 22, 0.12)' : '0 1px 2px rgba(15, 23, 42, 0.04)',
                          transition: 'all 0.15s ease'
                        }}
                      >
                        <Plus size={14} style={{ color: 'var(--accent-orange)' }} />
                        <span>Add Service Item</span>
                        <ChevronDown
                          size={14}
                          style={{
                            color: 'var(--text-muted)',
                            transform: showAddItemMenu ? 'rotate(180deg)' : 'rotate(0deg)',
                            transition: 'transform 0.15s ease'
                          }}
                        />
                      </button>

                      {showAddItemMenu && (
                        <div
                          role="listbox"
                          aria-label="Service item categories"
                          style={{
                            position: 'absolute',
                            right: 0,
                            top: 'calc(100% + 6px)',
                            width: '250px',
                            maxHeight: '280px',
                            overflowY: 'auto',
                            background: 'var(--bg-surface)',
                            border: '1px solid var(--border-subtle)',
                            borderRadius: '10px',
                            padding: '6px',
                            boxShadow: '0 14px 30px -6px rgba(15, 23, 42, 0.2), 0 4px 10px -2px rgba(15, 23, 42, 0.08)',
                            zIndex: 60
                          }}
                        >
                          <button
                            type="button"
                            role="option"
                            aria-selected="false"
                            onClick={() => {
                              handleAddServiceItem('custom');
                              setShowAddItemMenu(false);
                            }}
                            className="service-item-menu-option"
                            style={{
                              width: '100%',
                              textAlign: 'left',
                              padding: '8px 10px',
                              borderRadius: '6px',
                              border: 'none',
                              background: 'transparent',
                              color: 'var(--text-primary)',
                              fontSize: '12px',
                              fontWeight: '600',
                              cursor: 'pointer',
                              display: 'flex',
                              alignItems: 'center',
                              justifyContent: 'space-between',
                              gap: '8px'
                            }}
                          >
                            <span style={{ display: 'inline-flex', alignItems: 'center', gap: '8px' }}>
                              <span style={{ width: '7px', height: '7px', borderRadius: '50%', background: 'var(--accent-orange)', flexShrink: 0 }} />
                              <span>Other (Custom Service / Part)</span>
                            </span>
                            <span style={{ fontSize: '10px', color: 'var(--accent-orange)', fontWeight: '700', textTransform: 'uppercase' }}>Custom</span>
                          </button>

                          <div style={{ height: '1px', background: 'var(--border-light)', margin: '4px 6px' }} />

                          {SERVICE_COMPONENT_CATEGORIES.filter((cat) => cat.key !== 'custom').map((cat) => (
                            <button
                              key={cat.key}
                              type="button"
                              role="option"
                              aria-selected="false"
                              onClick={() => {
                                handleAddServiceItem(cat.key);
                                setShowAddItemMenu(false);
                              }}
                              className="service-item-menu-option"
                              style={{
                                width: '100%',
                                textAlign: 'left',
                                padding: '7px 10px',
                                borderRadius: '6px',
                                border: 'none',
                                background: 'transparent',
                                color: 'var(--text-primary)',
                                fontSize: '12px',
                                fontWeight: '500',
                                cursor: 'pointer',
                                display: 'flex',
                                alignItems: 'center',
                                gap: '8px'
                              }}
                            >
                              <span style={{ width: '7px', height: '7px', borderRadius: '50%', background: cat.tint.color, flexShrink: 0 }} />
                              <span>{cat.label}</span>
                            </button>
                          ))}
                        </div>
                      )}
                    </div>
                  </div>

                  {maintServiceItems.length === 0 ? (
                    <div style={{
                      fontSize: '11.5px',
                      color: 'var(--text-muted)',
                      padding: '10px 12px',
                      border: '1px dashed var(--border-light)',
                      borderRadius: '8px',
                      textAlign: 'center'
                    }}>
                      No component items attached yet — select <strong>Other</strong> or any vehicle system from the dropdown to log specific parts, readings, or warranties.
                    </div>
                  ) : (
                    <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
                      {maintServiceItems.map((item, idx) => {
                        const cat = CATEGORY_MAP[item.category] || CATEGORY_MAP.custom;
                        const fieldLabelStyle = { fontSize: '10.5px', fontWeight: '600', color: 'var(--text-secondary)', display: 'block', marginBottom: '4px' };
                        const compactInputStyle = { height: '34px', fontSize: '12px', padding: '0 10px' };
                        const compactSelectStyle = { height: '34px', fontSize: '12px', padding: '0 32px 0 10px' };

                        return (
                          <div
                            key={item.id || idx}
                            style={{
                              padding: '12px',
                              borderRadius: '8px',
                              border: '1px solid var(--border-light)',
                              borderLeft: `3px solid ${cat.tint.color}`,
                              background: 'rgba(148, 163, 184, 0.03)'
                            }}
                          >
                            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '10px', paddingBottom: '8px', borderBottom: '1px solid var(--border-light)' }}>
                              <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                                <span style={{
                                  fontSize: '11px',
                                  fontWeight: '700',
                                  padding: '2px 8px',
                                  borderRadius: '5px',
                                  background: cat.tint.bg,
                                  color: 'var(--text-primary)',
                                  border: `1px solid ${cat.tint.border}`,
                                  display: 'inline-flex',
                                  alignItems: 'center',
                                  gap: '6px'
                                }}>
                                  <span style={{ width: '6px', height: '6px', borderRadius: '50%', background: cat.tint.color, flexShrink: 0 }} />
                                  <span>{cat.label}</span>
                                </span>
                                <span style={{ fontSize: '11px', color: 'var(--text-muted)', fontWeight: '600' }}>
                                  Item #{idx + 1}
                                </span>
                              </div>
                              <button
                                type="button"
                                onClick={() => handleRemoveServiceItem(item.id)}
                                title="Remove item"
                                style={{
                                  background: 'transparent',
                                  border: '1px solid var(--border-light)',
                                  borderRadius: '5px',
                                  color: 'var(--text-secondary)',
                                  cursor: 'pointer',
                                  display: 'inline-flex',
                                  alignItems: 'center',
                                  gap: '4px',
                                  fontSize: '11px',
                                  fontWeight: '600',
                                  padding: '3px 8px'
                                }}
                              >
                                <X size={12} /> Remove
                              </button>
                            </div>

                            {item.category === 'battery' ? (
                              <div style={{ display: 'grid', gridTemplateColumns: '1.15fr 1fr', gap: '10px' }}>
                                <div style={{ minWidth: 0 }}>
                                  <label style={fieldLabelStyle}>Action / Status</label>
                                  <select
                                    value={item.action}
                                    onChange={(e) => handleUpdateServiceItem(item.id, 'action', e.target.value)}
                                    className="glass-select"
                                    style={compactSelectStyle}
                                  >
                                    {BATTERY_ACTIONS.map((a) => (
                                      <option key={a.value} value={a.value}>{a.label}</option>
                                    ))}
                                  </select>
                                </div>
                                <div style={{ minWidth: 0 }}>
                                  <label style={fieldLabelStyle}>Voltage / Health</label>
                                  <input
                                    type="text"
                                    placeholder="e.g. 12.6V (100%)"
                                    value={item.voltage || ''}
                                    onChange={(e) => handleUpdateServiceItem(item.id, 'voltage', e.target.value)}
                                    className="glass-input"
                                    style={compactInputStyle}
                                  />
                                </div>
                                <div style={{ minWidth: 0 }}>
                                  <label style={fieldLabelStyle}>Brand / Spec</label>
                                  <input
                                    type="text"
                                    placeholder="e.g. Hankook 12V 70Ah"
                                    value={item.brand || ''}
                                    onChange={(e) => handleUpdateServiceItem(item.id, 'brand', e.target.value)}
                                    className="glass-input"
                                    style={compactInputStyle}
                                  />
                                </div>
                                <div style={{ minWidth: 0 }}>
                                  <label style={fieldLabelStyle}>Warranty / Expiry</label>
                                  <input
                                    type="date"
                                    value={item.expiry || ''}
                                    onChange={(e) => handleUpdateServiceItem(item.id, 'expiry', e.target.value)}
                                    className="glass-input"
                                    style={compactInputStyle}
                                  />
                                </div>
                              </div>
                            ) : item.category === 'brakes' ? (
                              <div style={{ display: 'grid', gridTemplateColumns: '1.15fr 1fr', gap: '10px' }}>
                                <div style={{ minWidth: 0 }}>
                                  <label style={fieldLabelStyle}>Action / Status</label>
                                  <select
                                    value={item.action}
                                    onChange={(e) => handleUpdateServiceItem(item.id, 'action', e.target.value)}
                                    className="glass-select"
                                    style={compactSelectStyle}
                                  >
                                    {BRAKE_ACTIONS.map((a) => (
                                      <option key={a.value} value={a.value}>{a.label}</option>
                                    ))}
                                  </select>
                                </div>
                                <div style={{ minWidth: 0 }}>
                                  <label style={fieldLabelStyle}>Axle Position</label>
                                  <select
                                    value={item.axle || 'FRONT_REAR'}
                                    onChange={(e) => handleUpdateServiceItem(item.id, 'axle', e.target.value)}
                                    className="glass-select"
                                    style={compactSelectStyle}
                                  >
                                    <option value="FRONT_REAR">Both Front &amp; Rear</option>
                                    <option value="FRONT">Front Axle Only</option>
                                    <option value="REAR">Rear Axle Only</option>
                                  </select>
                                </div>
                                <div style={{ minWidth: 0 }}>
                                  <label style={fieldLabelStyle}>Pad Thickness / Wear</label>
                                  <input
                                    type="text"
                                    placeholder="e.g. 8 mm / 80%"
                                    value={item.thickness || ''}
                                    onChange={(e) => handleUpdateServiceItem(item.id, 'thickness', e.target.value)}
                                    className="glass-input"
                                    style={compactInputStyle}
                                  />
                                </div>
                                <div style={{ minWidth: 0 }}>
                                  <label style={fieldLabelStyle}>Notes / Rotor Spec</label>
                                  <input
                                    type="text"
                                    placeholder="e.g. Resurfaced rotors, no squeal"
                                    value={item.notes || ''}
                                    onChange={(e) => handleUpdateServiceItem(item.id, 'notes', e.target.value)}
                                    className="glass-input"
                                    style={compactInputStyle}
                                  />
                                </div>
                              </div>
                            ) : item.category === 'oil' ? (
                              <div style={{ display: 'grid', gridTemplateColumns: '1.15fr 1fr', gap: '10px', alignItems: 'end' }}>
                                <div style={{ minWidth: 0 }}>
                                  <label style={fieldLabelStyle}>Action / Status</label>
                                  <select
                                    value={item.action}
                                    onChange={(e) => handleUpdateServiceItem(item.id, 'action', e.target.value)}
                                    className="glass-select"
                                    style={compactSelectStyle}
                                  >
                                    {OIL_ACTIONS.map((a) => (
                                      <option key={a.value} value={a.value}>{a.label}</option>
                                    ))}
                                  </select>
                                </div>
                                <div style={{ minWidth: 0 }}>
                                  <label style={fieldLabelStyle}>Oil Grade / Viscosity</label>
                                  <input
                                    type="text"
                                    placeholder="e.g. 5W-30 / 15W-40"
                                    value={item.grade || ''}
                                    onChange={(e) => handleUpdateServiceItem(item.id, 'grade', e.target.value)}
                                    className="glass-input"
                                    style={compactInputStyle}
                                  />
                                </div>
                                <div style={{ minWidth: 0 }}>
                                  <label style={fieldLabelStyle}>Next Service Due (Delta / Reading)</label>
                                  <input
                                    type="text"
                                    placeholder="e.g. +10,000 km or 250h"
                                    value={item.next_due || ''}
                                    onChange={(e) => handleUpdateServiceItem(item.id, 'next_due', e.target.value)}
                                    className="glass-input"
                                    style={compactInputStyle}
                                  />
                                </div>
                                <div style={{ minWidth: 0 }}>
                                  <label style={fieldLabelStyle}>Oil Filter</label>
                                  <label style={{
                                    height: '34px',
                                    padding: '0 10px',
                                    borderRadius: '8px',
                                    border: '1px solid var(--border-light)',
                                    fontSize: '12px',
                                    color: 'var(--text-primary)',
                                    display: 'flex',
                                    alignItems: 'center',
                                    gap: '8px',
                                    cursor: 'pointer'
                                  }}>
                                    <input
                                      type="checkbox"
                                      checked={item.filter_replaced !== false}
                                      onChange={(e) => handleUpdateServiceItem(item.id, 'filter_replaced', e.target.checked)}
                                      style={{ accentColor: 'var(--accent-orange)' }}
                                    />
                                    <span>Filter Replaced</span>
                                  </label>
                                </div>
                              </div>
                            ) : (
                              <div style={{ display: 'grid', gridTemplateColumns: '1.15fr 1fr', gap: '10px' }}>
                                <div style={{ minWidth: 0 }}>
                                  <label style={fieldLabelStyle}>Component / Work Name</label>
                                  <input
                                    type="text"
                                    placeholder="e.g. AC Compressor, Tire Set, Windshield..."
                                    value={item.name || ''}
                                    onChange={(e) => handleUpdateServiceItem(item.id, 'name', e.target.value)}
                                    className="glass-input"
                                    style={compactInputStyle}
                                  />
                                </div>
                                <div style={{ minWidth: 0 }}>
                                  <label style={fieldLabelStyle}>Action / Status</label>
                                  <select
                                    value={item.action}
                                    onChange={(e) => handleUpdateServiceItem(item.id, 'action', e.target.value)}
                                    className="glass-select"
                                    style={compactSelectStyle}
                                  >
                                    {GENERIC_SERVICE_ACTIONS.map((a) => (
                                      <option key={a.value} value={a.value}>{a.label}</option>
                                    ))}
                                  </select>
                                </div>
                                <div style={{ minWidth: 0 }}>
                                  <label style={fieldLabelStyle}>Part / Spec / Detail</label>
                                  <input
                                    type="text"
                                    placeholder="e.g. Denso #AC-442, 4x Michelin 245/70R16"
                                    value={item.spec || ''}
                                    onChange={(e) => handleUpdateServiceItem(item.id, 'spec', e.target.value)}
                                    className="glass-input"
                                    style={compactInputStyle}
                                  />
                                </div>
                                <div style={{ minWidth: 0 }}>
                                  <label style={fieldLabelStyle}>Next Due / Warranty</label>
                                  <input
                                    type="text"
                                    placeholder="e.g. 6 mo warranty or +40,000 km"
                                    value={item.next_due || ''}
                                    onChange={(e) => handleUpdateServiceItem(item.id, 'next_due', e.target.value)}
                                    className="glass-input"
                                    style={compactInputStyle}
                                  />
                                </div>
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>

                {previewCost >= (governanceSettings?.finance_payment_threshold ?? 20000) && (
                  <div style={{ background: 'rgba(245, 158, 11, 0.1)', border: '1px solid rgba(245, 158, 11, 0.3)', borderRadius: '6px', padding: '8px 12px', fontSize: '12px', color: '#f59e0b' }}>
                    ⚠️ <strong>Major Overhaul Policy:</strong> Meets or exceeds {formatCurrency((governanceSettings?.finance_payment_threshold ?? 20000))} threshold. Dispatches approval request to executive sign-off.
                  </div>
                )}

                {maintFormError && <div style={styles.errorBanner}>{maintFormError}</div>}

                <div style={styles.modalActions}>
                  <button type="button" onClick={() => setShowServiceModal(false)} style={styles.cancelBtn}>Cancel</button>
                  <button type="submit" className="glass-button">Save Service Log</button>
                </div>
              </form>
            </div>
          </div>
        );
      })()}

      {/* ─── MODAL: FUEL LOG ADD/EDIT ─── */}
      {showFuelModal && (
        <div style={styles.modalOverlay}>
          <div className="glass-panel" style={styles.modalCard} onClick={(e) => e.stopPropagation()}>
            <div style={styles.modalHeader}>
              <h3 style={styles.modalTitle}>{editingFuel ? 'Edit Fuel Log' : 'Log Refueling & Meter'}</h3>
              <button onClick={() => setShowFuelModal(false)} style={styles.closeBtn}><X size={18} /></button>
            </div>
            <form onSubmit={handleSaveFuel} style={styles.modalForm}>
              <div style={styles.formGroup}>
                <label style={styles.label}>Equipment Asset *</label>
                <select
                  value={fuelEqId}
                  onChange={(e) => setFuelEqId(e.target.value)}
                  className="glass-select"
                >
                  {(visibleEquipment || []).map((eq) => (
                    <option key={eq.id} value={eq.id}>
                      {eq.name} ({eq.asset_id})
                    </option>
                  ))}
                </select>
              </div>

              <div style={styles.formGrid}>
                <div style={styles.formGroup}>
                  <label style={styles.label}>Volume Used (Liters) *</label>
                  <input
                    type="number"
                    step="0.1"
                    placeholder="e.g. 150"
                    value={fuelVolume}
                    onChange={(e) => setFuelVolume(e.target.value)}
                    className="glass-input"
                    required
                  />
                </div>
                <div style={styles.formGroup}>
                  <label style={styles.label}>Total Cost (SAR) *</label>
                  <input
                    type="number"
                    placeholder="e.g. 345"
                    value={fuelCost}
                    onChange={(e) => setFuelCost(e.target.value)}
                    className="glass-input"
                    required
                  />
                </div>
              </div>

              <div style={styles.formGrid}>
                <div style={styles.formGroup}>
                  <label style={styles.label}>Operating Meter at Pump (Hours/KM)</label>
                  <input
                    type="number"
                    placeholder="e.g. 2350"
                    value={fuelMeterReading}
                    onChange={(e) => setFuelMeterReading(e.target.value)}
                    className="glass-input"
                  />
                </div>
                <div style={styles.formGroup}>
                  <label style={styles.label}>Site Location *</label>
                  <input
                    type="text"
                    placeholder="e.g. Riyadh Metro Red Line"
                    value={fuelLocation}
                    onChange={(e) => setFuelLocation(e.target.value)}
                    className="glass-input"
                    required
                  />
                </div>
              </div>

              <div style={styles.formGrid}>
                <div style={styles.formGroup}>
                  <label style={styles.label}>Operator / Driver *</label>
                  <select
                    value={fuelOperator}
                    onChange={(e) => setFuelOperator(e.target.value)}
                    className="glass-select"
                    required
                  >
                    <option value="">Select Operator...</option>
                    {(allUsers || []).map((u) => (
                      <option key={u.email} value={u.name}>
                        {u.name} ({u.designation || u.role})
                      </option>
                    ))}
                  </select>
                </div>
                <div style={styles.formGroup}>
                  <label style={styles.label}>Date / Time *</label>
                  <input
                    type="datetime-local"
                    value={fuelTime}
                    onChange={(e) => setFuelTime(e.target.value)}
                    className="glass-input"
                    required
                  />
                </div>
              </div>

              {fuelFormError && <div style={styles.errorBanner}>{fuelFormError}</div>}

              <div style={styles.modalActions}>
                <button type="button" onClick={() => setShowFuelModal(false)} style={styles.cancelBtn}>Cancel</button>
                <button type="submit" className="glass-button">Save Fuel Log</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ─── MODAL: LOG / EDIT TRAFFIC VIOLATION ─── */}
      {showViolationModal && (
        <div style={styles.modalOverlay}>
          <div className="glass-panel" style={{ ...styles.modalCard, maxWidth: '620px' }} onClick={(e) => e.stopPropagation()}>
            <div style={styles.modalHeader}>
              <div>
                <h3 style={styles.modalTitle}>
                  {editingViolation ? 'Edit Traffic Violation Ticket' : 'Log Moroor & Saher Violation'}
                </h3>
                <div style={{ fontSize: '11px', color: 'var(--text-muted)', marginTop: '2px' }}>
                  Record traffic and photo-radar violations with driver attribution and payroll settlement tracking.
                </div>
              </div>
              <button onClick={() => setShowViolationModal(false)} style={styles.closeBtn}><X size={18} /></button>
            </div>

            <form onSubmit={handleSaveViolation} style={styles.modalForm}>
              <div style={styles.formGroup}>
                <label style={styles.label}>Fleet Vehicle *</label>
                <select
                  value={violEqId}
                  onChange={(e) => {
                    const chosenId = e.target.value;
                    setViolEqId(chosenId);
                    const selectedV = (visibleEquipment || []).find(x => x.id === chosenId);
                    if (selectedV) {
                      const activeAssign = (equipmentPersonAssignments || []).find(a => a.equipment_id === selectedV.id && !a.unassigned_at);
                      if (activeAssign) {
                        setViolDriverName(activeAssign.user_name || '');
                        setViolDriverIqama(activeAssign.driver_iqama_national_id || '');
                      } else if (selectedV.authorized_to_name) {
                        setViolDriverName(selectedV.authorized_to_name);
                        setViolDriverIqama(selectedV.authorized_to_id || '');
                      }
                    }
                  }}
                  className="glass-select"
                  required
                >
                  <option value="">Select fleet vehicle...</option>
                  {(visibleEquipment || []).map((eq) => (
                    <option key={eq.id} value={eq.id}>
                      {eq.name} ({eq.asset_id}) {eq.plate_number ? `— Plate: ${eq.plate_number}` : ''}
                    </option>
                  ))}
                </select>
              </div>

              <div style={styles.formGrid}>
                <div style={styles.formGroup}>
                  <label style={styles.label}>Violation / Ticket # *</label>
                  <input
                    type="text"
                    placeholder="e.g. 1029481920 or SAH-8401"
                    value={violNumber}
                    onChange={(e) => setViolNumber(e.target.value)}
                    className="glass-input"
                    required
                  />
                </div>
                <div style={styles.formGroup}>
                  <label style={styles.label}>Violation Date *</label>
                  <input
                    type="date"
                    value={violDate}
                    onChange={(e) => setViolDate(e.target.value)}
                    className="glass-input"
                    required
                  />
                </div>
              </div>

              <div style={styles.formGrid}>
                <div style={styles.formGroup}>
                  <label style={styles.label}>Violation Type *</label>
                  <select
                    value={violType}
                    onChange={(e) => setViolType(e.target.value)}
                    className="glass-select"
                  >
                    <option value="Speeding">Speeding</option>
                    <option value="Red Light Signal">Red Light Signal</option>
                    <option value="Mobile Phone Usage">Mobile Phone Usage</option>
                    <option value="Seatbelt Violation">Seatbelt Violation</option>
                    <option value="Wrong Lane / Overtaking">Wrong Lane / Overtaking</option>
                    <option value="Overweight / Overloading">Overweight / Overloading</option>
                    <option value="Missing / Obscured Plate">Missing / Obscured Plate</option>
                    <option value="Illegal Parking">Illegal Parking</option>
                    <option value="Expired Istimara / MVPI">Expired Istimara / MVPI</option>
                    <option value="Other Moroor Violation">Other Moroor Violation</option>
                  </select>
                </div>
                <div style={styles.formGroup}>
                  <label style={styles.label}>Fine Amount (SAR) *</label>
                  <input
                    type="number"
                    step="1"
                    placeholder="e.g. 300"
                    value={violFine}
                    onChange={(e) => setViolFine(e.target.value)}
                    className="glass-input"
                    required
                  />
                </div>
              </div>

              <div style={styles.formGroup}>
                <label style={styles.label}>Location / Road</label>
                <input
                  type="text"
                  placeholder="e.g. Riyadh - King Fahd Rd, Dammam Highway KM 45"
                  value={violLocation}
                  onChange={(e) => setViolLocation(e.target.value)}
                  className="glass-input"
                />
              </div>

              <div style={styles.formGrid}>
                <div style={styles.formGroup}>
                  <label style={styles.label}>Violator / Driver Name</label>
                  <input
                    type="text"
                    placeholder="e.g. Tariq Mansour"
                    value={violDriverName}
                    onChange={(e) => setViolDriverName(e.target.value)}
                    className="glass-input"
                  />
                </div>
                <div style={styles.formGroup}>
                  <label style={styles.label}>Driver 10-Digit Iqama / National ID</label>
                  <input
                    type="text"
                    maxLength={10}
                    placeholder="e.g. 2481928374"
                    value={violDriverIqama}
                    onChange={(e) => setViolDriverIqama(e.target.value.replace(/[^0-9]/g, ''))}
                    className="glass-input"
                  />
                </div>
              </div>

              <div style={styles.formGrid}>
                <div style={styles.formGroup}>
                  <label style={styles.label}>Payment & Settlement Status</label>
                  <select
                    value={violPaymentStatus}
                    onChange={(e) => setViolPaymentStatus(e.target.value)}
                    className="glass-select"
                  >
                    <option value="UNPAID">🔴 UNPAID</option>
                    <option value="DEDUCTED_FROM_PAYROLL">🟣 Deduct from Driver Payroll</option>
                    <option value="PAID_BY_COMPANY">🟢 Paid by Company via SADAD</option>
                    <option value="PAID_BY_DRIVER">🟢 Directly Paid by Driver</option>
                  </select>
                </div>
                {violPaymentStatus === 'DEDUCTED_FROM_PAYROLL' ? (
                  <div style={styles.formGroup}>
                    <label style={styles.label}>Payroll Month *</label>
                    <input
                      type="month"
                      value={violDeductionMonth}
                      onChange={(e) => setViolDeductionMonth(e.target.value)}
                      className="glass-input"
                      required
                    />
                  </div>
                ) : (
                  <div style={styles.formGroup}>
                    <label style={styles.label}>Payment / SADAD Ref</label>
                    <input
                      type="text"
                      placeholder="e.g. SADAD-948123 or Absher-Ref"
                      value={violPaymentRef}
                      onChange={(e) => setViolPaymentRef(e.target.value)}
                      className="glass-input"
                    />
                  </div>
                )}
              </div>

              <div style={styles.formGroup}>
                <label style={styles.label}>Notes & Investigation</label>
                <textarea
                  rows={2}
                  placeholder="Additional context or appeal details..."
                  value={violNotes}
                  onChange={(e) => setViolNotes(e.target.value)}
                  className="glass-textarea"
                />
              </div>

              {violFormError && <div style={styles.errorBanner}>{violFormError}</div>}

              <div style={styles.modalActions}>
                <button type="button" onClick={() => setShowViolationModal(false)} style={styles.cancelBtn}>Cancel</button>
                <button type="submit" className="glass-button">
                  {editingViolation ? 'Update Violation' : 'Save Violation Ticket'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ─── MODAL: QUICK SETTLE TRAFFIC VIOLATION ─── */}
      {showSettleModal && settlingViolation && (
        <div style={styles.modalOverlay}>
          <div className="glass-panel" style={{ ...styles.modalCard, maxWidth: '500px' }} onClick={(e) => e.stopPropagation()}>
            <div style={styles.modalHeader}>
              <div>
                <h3 style={styles.modalTitle}>Settle Traffic Ticket #{settlingViolation.violation_number}</h3>
                <div style={{ fontSize: '11px', color: 'var(--text-muted)', marginTop: '2px' }}>
                  {settlingViolation.equipment_name} {settlingViolation.plate_number ? `(${settlingViolation.plate_number})` : ''}
                </div>
              </div>
              <button onClick={() => setShowSettleModal(false)} style={styles.closeBtn}><X size={18} /></button>
            </div>

            <div style={{
              background: 'rgba(239, 68, 68, 0.08)',
              border: '1px solid rgba(239, 68, 68, 0.25)',
              borderRadius: '8px',
              padding: '12px',
              margin: '14px 0 6px 0',
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center'
            }}>
              <div>
                <div style={{ fontSize: '11px', color: 'var(--text-muted)' }}>Fine Amount:</div>
                <div style={{ fontSize: '18px', fontWeight: '800', color: '#ef4444' }}>
                  {formatCurrency(Number(settlingViolation.fine_amount) || 0)}
                </div>
                <div style={{ fontSize: '11px', color: 'var(--text-secondary)', marginTop: '2px' }}>
                  Driver: <strong>{settlingViolation.violator_name || 'Unattributed'}</strong>
                  {settlingViolation.violator_iqama ? ` (${settlingViolation.violator_iqama})` : ''}
                </div>
              </div>
              <span style={{
                background: 'rgba(239, 68, 68, 0.2)',
                color: '#ef4444',
                padding: '4px 8px',
                borderRadius: '6px',
                fontSize: '11px',
                fontWeight: '700'
              }}>
                PENDING SETTLEMENT
              </span>
            </div>

            <form onSubmit={handleSaveSettle} style={styles.modalForm}>
              <div style={styles.formGroup}>
                <label style={styles.label}>Settlement Method *</label>
                <select
                  value={settleMethod}
                  onChange={(e) => setSettleMethod(e.target.value)}
                  className="glass-select"
                >
                  <option value="DEDUCTED_FROM_PAYROLL">🟣 Deduct from Driver Payroll</option>
                  <option value="PAID_BY_COMPANY">🟢 Paid by Company via SADAD</option>
                  <option value="PAID_BY_DRIVER">🟢 Directly Paid by Driver via Absher</option>
                </select>
              </div>

              {settleMethod === 'DEDUCTED_FROM_PAYROLL' && (
                <div style={styles.formGroup}>
                  <label style={styles.label}>Payroll Month for Deduction *</label>
                  <input
                    type="month"
                    value={settleMonth}
                    onChange={(e) => setSettleMonth(e.target.value)}
                    className="glass-input"
                    required
                  />
                  <span style={{ fontSize: '10px', color: 'var(--text-muted)', marginTop: '2px' }}>
                    Fine will be deducted from the driver's payroll run for this month.
                  </span>
                </div>
              )}

              {settleMethod !== 'DEDUCTED_FROM_PAYROLL' && (
                <div style={styles.formGroup}>
                  <label style={styles.label}>SADAD / Bank Receipt Reference *</label>
                  <input
                    type="text"
                    placeholder="e.g. SADAD-10928374 or Bank Confirmation Ref"
                    value={settleRef}
                    onChange={(e) => setSettleRef(e.target.value)}
                    className="glass-input"
                    required
                  />
                </div>
              )}

              <div style={styles.modalActions}>
                <button type="button" onClick={() => setShowSettleModal(false)} style={styles.cancelBtn}>Cancel</button>
                <button type="submit" className="glass-button" style={{ background: 'var(--accent-orange)' }}>
                  Confirm Settlement
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ─── MODAL: VEHICLE CUSTODY HANDOVER & RETURN ─── */}
      {showCustodyModal && (
        <div style={styles.modalOverlay}>
          <div className="glass-panel" style={{ ...styles.modalCard, maxWidth: '680px' }} onClick={(e) => e.stopPropagation()}>
            <div style={styles.modalHeader}>
              <div>
                <h3 style={styles.modalTitle}>
                  Vehicle Custody Protocol
                </h3>
                <div style={{ fontSize: '11px', color: 'var(--text-muted)', marginTop: '2px' }}>
                  Official Saudi Tamm-aligned handover inspection and digital legal acknowledgment.
                </div>
              </div>
              <button onClick={() => setShowCustodyModal(false)} style={styles.closeBtn}><X size={18} /></button>
            </div>

            <form onSubmit={handleSaveCustody} style={styles.modalForm}>
              {/* Protocol Type Selector */}
              <div style={{ display: 'flex', gap: '10px', marginBottom: '4px' }}>
                <button
                  type="button"
                  onClick={() => setCustType('HANDOVER')}
                  style={{
                    flex: 1,
                    padding: '10px',
                    borderRadius: '8px',
                    border: `2px solid ${custType === 'HANDOVER' ? 'var(--accent-cyan)' : 'var(--border-light)'}`,
                    background: custType === 'HANDOVER' ? 'rgba(56, 189, 248, 0.15)' : 'rgba(255, 255, 255, 0.02)',
                    color: custType === 'HANDOVER' ? '#38bdf8' : 'var(--text-secondary)',
                    fontWeight: '700',
                    fontSize: '12px',
                    cursor: 'pointer'
                  }}
                >
                  🟢 HANDOVER TO DRIVER
                </button>
                <button
                  type="button"
                  onClick={() => setCustType('RETURN')}
                  style={{
                    flex: 1,
                    padding: '10px',
                    borderRadius: '8px',
                    border: `2px solid ${custType === 'RETURN' ? 'var(--accent-orange)' : 'var(--border-light)'}`,
                    background: custType === 'RETURN' ? 'rgba(249, 115, 22, 0.15)' : 'rgba(255, 255, 255, 0.02)',
                    color: custType === 'RETURN' ? 'var(--accent-orange)' : 'var(--text-secondary)',
                    fontWeight: '700',
                    fontSize: '12px',
                    cursor: 'pointer'
                  }}
                >
                  🔄 RETURN & CLEARANCE
                </button>
              </div>

              <div style={styles.formGroup}>
                <label style={styles.label}>Fleet Vehicle *</label>
                <select
                  value={custEqId}
                  onChange={(e) => {
                    const chosenId = e.target.value;
                    setCustEqId(chosenId);
                    const selectedV = (visibleEquipment || []).find(x => x.id === chosenId);
                    if (selectedV) {
                      setCustOdometer(selectedV.current_hours != null ? String(selectedV.current_hours) : '');
                      const activeAssign = (equipmentPersonAssignments || []).find(a => a.equipment_id === selectedV.id && !a.unassigned_at);
                      if (activeAssign) {
                        setCustRecipientName(activeAssign.user_name || '');
                        setCustRecipientIqama(activeAssign.driver_iqama_national_id || '');
                      } else if (selectedV.authorized_to_name) {
                        setCustRecipientName(selectedV.authorized_to_name);
                        setCustRecipientIqama(selectedV.authorized_to_id || '');
                      }
                      setCustProjectName(selectedV.location || '');
                    }
                  }}
                  className="glass-select"
                  required
                >
                  <option value="">Select vehicle...</option>
                  {(visibleEquipment || []).map((eq) => (
                    <option key={eq.id} value={eq.id}>
                      {eq.name} ({eq.asset_id}) {eq.plate_number ? `— Plate: ${eq.plate_number}` : ''}
                    </option>
                  ))}
                </select>
              </div>

              <div style={styles.formGrid}>
                <div style={styles.formGroup}>
                  <label style={styles.label}>Handover / Return Date *</label>
                  <input
                    type="date"
                    value={custDate}
                    onChange={(e) => setCustDate(e.target.value)}
                    className="glass-input"
                    required
                  />
                </div>
                <div style={styles.formGroup}>
                  <label style={styles.label}>Project / Work Site Destination</label>
                  <input
                    type="text"
                    placeholder="e.g. Riyadh Metro, NEOM Spine"
                    value={custProjectName}
                    onChange={(e) => setCustProjectName(e.target.value)}
                    className="glass-input"
                  />
                </div>
              </div>

              <div style={styles.formGrid}>
                <div style={styles.formGroup}>
                  <label style={styles.label}>Dispatcher / Inspector Name</label>
                  <input
                    type="text"
                    value={custDispatcherName}
                    onChange={(e) => setCustDispatcherName(e.target.value)}
                    className="glass-input"
                    required
                  />
                </div>
                <div style={styles.formGroup}>
                  <label style={styles.label}>Recipient / Driver Role</label>
                  <select
                    value={custRecipientRole}
                    onChange={(e) => setCustRecipientRole(e.target.value)}
                    className="glass-select"
                  >
                    <option value="Duty Driver">Duty Driver</option>
                    <option value="Heavy Equipment Operator">Heavy Equipment Operator</option>
                    <option value="Project Engineer">Project Engineer</option>
                    <option value="Project Manager">Project Manager</option>
                    <option value="Site Foreman">Site Foreman</option>
                    <option value="Subcontractor Rep">Subcontractor Rep</option>
                  </select>
                </div>
              </div>

              <div style={styles.formGrid}>
                <div style={styles.formGroup}>
                  <label style={styles.label}>Recipient Full Name *</label>
                  <input
                    type="text"
                    placeholder="Driver or receiver name"
                    value={custRecipientName}
                    onChange={(e) => setCustRecipientName(e.target.value)}
                    className="glass-input"
                    required
                  />
                </div>
                <div style={styles.formGroup}>
                  <label style={styles.label}>Recipient 10-Digit Iqama / ID *</label>
                  <input
                    type="text"
                    maxLength={10}
                    placeholder="e.g. 2481928374"
                    value={custRecipientIqama}
                    onChange={(e) => setCustRecipientIqama(e.target.value.replace(/[^0-9]/g, ''))}
                    className="glass-input"
                    required
                  />
                </div>
              </div>

              <div style={styles.formGrid}>
                <div style={styles.formGroup}>
                  <label style={styles.label}>Odometer Reading (KM) *</label>
                  <input
                    type="number"
                    placeholder="e.g. 142500"
                    value={custOdometer}
                    onChange={(e) => setCustOdometer(e.target.value)}
                    className="glass-input"
                    required
                  />
                </div>
                <div style={styles.formGroup}>
                  <label style={styles.label}>Fuel Level *</label>
                  <select
                    value={custFuelLevel}
                    onChange={(e) => setCustFuelLevel(e.target.value)}
                    className="glass-select"
                  >
                    <option value="FULL">⛽ FULL</option>
                    <option value="3/4">⛽ 3/4</option>
                    <option value="1/2">⛽ 1/2</option>
                    <option value="1/4">⛽ 1/4</option>
                    <option value="EMPTY">⛽ EMPTY / Reserve</option>
                  </select>
                </div>
              </div>

              {/* Safety & Equipment Checklist */}
              <div style={{
                background: 'rgba(255, 255, 255, 0.02)',
                border: '1px solid var(--border-light)',
                borderRadius: '8px',
                padding: '12px',
                marginTop: '4px'
              }}>
                <div style={{ fontSize: '11px', fontWeight: '700', color: 'var(--accent-orange)', textTransform: 'uppercase', marginBottom: '8px' }}>
                  Safety & Vehicle Accessories Checklist
                </div>
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '8px' }}>
                  <label style={{ display: 'flex', alignItems: 'center', gap: '6px', fontSize: '12px', cursor: 'pointer' }}>
                    <input
                      type="checkbox"
                      checked={custSpareTire}
                      onChange={(e) => setCustSpareTire(e.target.checked)}
                    />
                    <span>Spare Tire & Rim</span>
                  </label>
                  <label style={{ display: 'flex', alignItems: 'center', gap: '6px', fontSize: '12px', cursor: 'pointer' }}>
                    <input
                      type="checkbox"
                      checked={custToolsJack}
                      onChange={(e) => setCustToolsJack(e.target.checked)}
                    />
                    <span>Jack & Tool Kit</span>
                  </label>
                  <label style={{ display: 'flex', alignItems: 'center', gap: '6px', fontSize: '12px', cursor: 'pointer' }}>
                    <input
                      type="checkbox"
                      checked={custFireExtinguisher}
                      onChange={(e) => setCustFireExtinguisher(e.target.checked)}
                    />
                    <span>Valid Fire Extinguisher</span>
                  </label>
                  <label style={{ display: 'flex', alignItems: 'center', gap: '6px', fontSize: '12px', cursor: 'pointer' }}>
                    <input
                      type="checkbox"
                      checked={custFirstAid}
                      onChange={(e) => setCustFirstAid(e.target.checked)}
                    />
                    <span>First Aid Kit</span>
                  </label>
                </div>

                <div style={{ marginTop: '10px', display: 'flex', alignItems: 'center', gap: '10px' }}>
                  <span style={{ fontSize: '11px', color: 'var(--text-secondary)' }}>Cleanliness Status:</span>
                  <select
                    value={custCleanliness}
                    onChange={(e) => setCustCleanliness(e.target.value)}
                    className="glass-select"
                    style={{ padding: '4px 8px', fontSize: '11px', width: 'auto' }}
                  >
                    <option value="Clean">Clean</option>
                    <option value="Normal">Normal</option>
                    <option value="Requires Wash">Requires Wash</option>
                  </select>
                </div>
              </div>

              <div style={styles.formGroup}>
                <label style={styles.label}>Body Condition & Scratch Notes</label>
                <textarea
                  rows={2}
                  placeholder="Note any visible scratches, dents, glass cracks or pre-existing damage..."
                  value={custBodyNotes}
                  onChange={(e) => setCustBodyNotes(e.target.value)}
                  className="glass-textarea"
                />
              </div>

              {/* Legal Acknowledgment */}
              <div style={{
                background: 'rgba(56, 189, 248, 0.08)',
                border: '1px solid rgba(56, 189, 248, 0.25)',
                borderRadius: '8px',
                padding: '10px',
                display: 'flex',
                gap: '8px',
                alignItems: 'flex-start'
              }}>
                <input
                  type="checkbox"
                  id="custAckCheck"
                  checked={custAck}
                  onChange={(e) => setCustAck(e.target.checked)}
                  style={{ marginTop: '3px' }}
                />
                <label htmlFor="custAckCheck" style={{ fontSize: '11px', color: 'var(--text-primary)', lineHeight: '1.4', cursor: 'pointer' }}>
                  <strong>Digital Acknowledgment:</strong> I, the recipient named above, acknowledge that I have received and inspected the vehicle and equipment, verified their condition, and bear full statutory and financial responsibility for operation and maintenance in accordance with traffic regulations and company policies.
                </label>
              </div>

              {custFormError && <div style={styles.errorBanner}>{custFormError}</div>}

              <div style={styles.modalActions}>
                <button type="button" onClick={() => setShowCustodyModal(false)} style={styles.cancelBtn}>Cancel</button>
                <button type="submit" className="glass-button">
                  Save & Generate Official Slip
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ─── MODAL: OFFICIAL PRINTABLE CUSTODY CLEARANCE SLIP ─── */}
      {showCustodySlipModal && viewingCustodySlip && (
        <div style={styles.modalOverlay}>
          <div
            className="glass-panel"
            style={{
              ...styles.modalCard,
              maxWidth: '750px',
              background: 'var(--bg-surface)',
              border: '1px solid rgba(249, 115, 22, 0.35)',
              color: 'var(--text-primary)'
            }}
            onClick={(e) => e.stopPropagation()}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', borderBottom: '1px solid var(--border-light)', paddingBottom: '10px' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                <Printer size={18} style={{ color: 'var(--accent-orange)' }} />
                <span style={{ fontSize: '14px', fontWeight: '800', letterSpacing: '0.04em' }}>
                  OFFICIAL VEHICLE CUSTODY SLIP
                </span>
              </div>
              <button onClick={() => setShowCustodySlipModal(false)} style={styles.closeBtn}><X size={18} /></button>
            </div>

            {/* Printable Document Box */}
            <div id="printable-custody-slip" style={{
              background: '#ffffff',
              color: '#0f172a',
              borderRadius: '8px',
              padding: '24px',
              marginTop: '14px',
              fontFamily: 'system-ui, -apple-system, sans-serif'
            }}>
              {/* Slip Header */}
              <div style={{ display: 'flex', justifyContent: 'space-between', borderBottom: '2px solid #0f172a', paddingBottom: '12px', marginBottom: '14px' }}>
                <div>
                  <div style={{ fontSize: '14px', fontWeight: '800', color: '#0f172a' }}>
                    SAUDI SPECIALIZED CONSTRUCTION CO.
                  </div>
                  <div style={{ fontSize: '10px', color: '#64748b', marginTop: '2px' }}>
                    FLEET LOGISTICS & TAMM TRANSPORT PROTOCOL
                  </div>
                </div>
                <div style={{ textAlign: 'right' }}>
                  <div style={{
                    display: 'inline-block',
                    background: viewingCustodySlip.handover_type === 'HANDOVER' ? '#0284c7' : '#ea580c',
                    color: '#ffffff',
                    fontWeight: '800',
                    fontSize: '11px',
                    padding: '4px 10px',
                    borderRadius: '4px'
                  }}>
                    {viewingCustodySlip.handover_type === 'HANDOVER' ? 'CUSTODY DISPATCH' : 'CUSTODY RETURN'}
                  </div>
                  <div style={{ fontSize: '11px', fontWeight: '700', color: '#0f172a', marginTop: '6px' }}>
                    Ref: {formatEquipmentLogRef('CUST', viewingCustodySlip.id)}
                  </div>
                  <div style={{ fontSize: '10px', color: '#64748b' }}>
                    Date: {viewingCustodySlip.handover_date ? viewingCustodySlip.handover_date.split('T')[0] : new Date().toISOString().split('T')[0]}
                  </div>
                </div>
              </div>

              {/* Vehicle Particulars Table */}
              <div style={{ marginBottom: '12px' }}>
                <div style={{ fontSize: '11px', fontWeight: '800', color: '#0f172a', textTransform: 'uppercase', marginBottom: '4px', borderBottom: '1px solid #cbd5e1', paddingBottom: '2px' }}>
                  1. Vehicle Information
                </div>
                <table style={{ width: '100%', fontSize: '11px', borderCollapse: 'collapse' }}>
                  <tbody>
                    <tr>
                      <td style={{ padding: '4px 8px', color: '#64748b', width: '25%' }}>Asset Code / Name:</td>
                      <td style={{ padding: '4px 8px', fontWeight: '700', width: '25%' }}>{viewingCustodySlip.asset_id || '—'} / {viewingCustodySlip.equipment_name}</td>
                      <td style={{ padding: '4px 8px', color: '#64748b', width: '25%' }}>Saudi Plate Number:</td>
                      <td style={{ padding: '4px 8px', fontWeight: '800', color: '#0284c7', width: '25%' }}>{viewingCustodySlip.plate_number || 'N/A'}</td>
                    </tr>
                    <tr>
                      <td style={{ padding: '4px 8px', color: '#64748b' }}>Odometer Reading:</td>
                      <td style={{ padding: '4px 8px', fontWeight: '700' }}>{Number(viewingCustodySlip.odometer_km || 0).toLocaleString()} KM</td>
                      <td style={{ padding: '4px 8px', color: '#64748b' }}>Fuel Gauge Level:</td>
                      <td style={{ padding: '4px 8px', fontWeight: '700' }}>{viewingCustodySlip.fuel_level || 'FULL'}</td>
                    </tr>
                    <tr>
                      <td style={{ padding: '4px 8px', color: '#64748b' }}>Cleanliness:</td>
                      <td style={{ padding: '4px 8px', fontWeight: '700' }}>{viewingCustodySlip.cleanliness_status || 'Clean'}</td>
                      <td style={{ padding: '4px 8px', color: '#64748b' }}>Operating Location:</td>
                      <td style={{ padding: '4px 8px', fontWeight: '700' }}>{viewingCustodySlip.project_name || 'Central Fleet'}</td>
                    </tr>
                  </tbody>
                </table>
              </div>

              {/* Parties Table */}
              <div style={{ marginBottom: '12px' }}>
                <div style={{ fontSize: '11px', fontWeight: '800', color: '#0f172a', textTransform: 'uppercase', marginBottom: '4px', borderBottom: '1px solid #cbd5e1', paddingBottom: '2px' }}>
                  2. Dispatch & Recipient Details
                </div>
                <table style={{ width: '100%', fontSize: '11px', borderCollapse: 'collapse' }}>
                  <tbody>
                    <tr>
                      <td style={{ padding: '4px 8px', color: '#64748b', width: '25%' }}>Dispatcher / Officer:</td>
                      <td style={{ padding: '4px 8px', fontWeight: '700', width: '25%' }}>{viewingCustodySlip.dispatcher_name || 'Fleet Supervisor'}</td>
                      <td style={{ padding: '4px 8px', color: '#64748b', width: '25%' }}>Recipient / Driver:</td>
                      <td style={{ padding: '4px 8px', fontWeight: '700', width: '25%' }}>{viewingCustodySlip.recipient_name}</td>
                    </tr>
                    <tr>
                      <td style={{ padding: '4px 8px', color: '#64748b' }}>Designation / Role:</td>
                      <td style={{ padding: '4px 8px', fontWeight: '700' }}>Fleet Operations</td>
                      <td style={{ padding: '4px 8px', color: '#64748b' }}>National ID / Iqama:</td>
                      <td style={{ padding: '4px 8px', fontWeight: '800', fontFamily: 'monospace' }}>{viewingCustodySlip.recipient_iqama}</td>
                    </tr>
                  </tbody>
                </table>
              </div>

              {/* Safety Checklist */}
              <div style={{ marginBottom: '12px' }}>
                <div style={{ fontSize: '11px', fontWeight: '800', color: '#0f172a', textTransform: 'uppercase', marginBottom: '4px', borderBottom: '1px solid #cbd5e1', paddingBottom: '2px' }}>
                  3. Safety & Emergency Equipment
                </div>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: '6px', fontSize: '10px', background: '#f8fafc', padding: '8px', borderRadius: '4px' }}>
                  <div style={{ color: viewingCustodySlip.spare_tire ? '#059669' : '#dc2626', fontWeight: '700' }}>
                    {viewingCustodySlip.spare_tire ? '✓ Spare Tire' : '✗ No Spare Tire'}
                  </div>
                  <div style={{ color: viewingCustodySlip.tools_and_jack ? '#059669' : '#dc2626', fontWeight: '700' }}>
                    {viewingCustodySlip.tools_and_jack ? '✓ Jack & Tools' : '✗ No Jack'}
                  </div>
                  <div style={{ color: viewingCustodySlip.fire_extinguisher ? '#059669' : '#dc2626', fontWeight: '700' }}>
                    {viewingCustodySlip.fire_extinguisher ? '✓ Fire Extinguisher' : '✗ Extinguisher Expired'}
                  </div>
                  <div style={{ color: viewingCustodySlip.first_aid_kit ? '#059669' : '#dc2626', fontWeight: '700' }}>
                    {viewingCustodySlip.first_aid_kit ? '✓ First Aid Kit' : '✗ No First Aid'}
                  </div>
                </div>
              </div>

              {/* Body Condition Notes */}
              <div style={{ marginBottom: '14px' }}>
                <div style={{ fontSize: '11px', fontWeight: '800', color: '#0f172a', textTransform: 'uppercase', marginBottom: '2px' }}>
                  4. Body Condition & Existing Remarks
                </div>
                <div style={{ fontSize: '10px', background: '#f8fafc', padding: '6px 8px', borderRadius: '4px', color: '#334155', minHeight: '32px' }}>
                  {viewingCustodySlip.body_condition_notes || 'Vehicle body inspected in sound working condition with no notable body damage.'}
                </div>
              </div>

              {/* Declaration & Signatures */}
              <div style={{ borderTop: '1px solid #cbd5e1', paddingTop: '10px' }}>
                <div style={{ fontSize: '9px', color: '#64748b', textAlign: 'center', marginBottom: '12px' }}>
                  I, the recipient named above, acknowledge receipt of the vehicle with all accessories and agree to maintain it and bear full responsibility for traffic violations under applicable laws.
                </div>
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '20px' }}>
                  <div style={{ border: '1px dashed #94a3b8', borderRadius: '6px', padding: '10px', textAlign: 'center' }}>
                    <div style={{ fontSize: '10px', fontWeight: '700', color: '#475569' }}>
                      DISPATCHED BY (Fleet Supervisor)
                    </div>
                    <div style={{ marginTop: '24px', fontSize: '10px', color: '#0f172a', fontWeight: '700' }}>
                      {viewingCustodySlip.dispatcher_name || 'Fleet Supervisor'}
                    </div>
                    <div style={{ fontSize: '9px', color: '#94a3b8' }}>Signature & Stamp</div>
                  </div>
                  <div style={{ border: '1px dashed #94a3b8', borderRadius: '6px', padding: '10px', textAlign: 'center' }}>
                    <div style={{ fontSize: '10px', fontWeight: '700', color: '#475569' }}>
                      RECEIVED BY (Authorized Driver)
                    </div>
                    <div style={{ marginTop: '24px', fontSize: '10px', color: '#0f172a', fontWeight: '700' }}>
                      {viewingCustodySlip.recipient_name} ({viewingCustodySlip.recipient_iqama})
                    </div>
                    <div style={{ fontSize: '9px', color: '#94a3b8' }}>Acknowledgment Signature</div>
                  </div>
                </div>
              </div>
            </div>

            <div style={styles.modalActions}>
              <button
                type="button"
                onClick={() => {
                  window.print();
                }}
                className="glass-button"
                style={{ background: 'var(--accent-orange)' }}
              >
                <Printer size={15} /> Print Official Slip
              </button>
              <button type="button" onClick={() => setShowCustodySlipModal(false)} style={styles.cancelBtn}>
                Close
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

// ─── STYLES ──────────────────────────────────────────────────────────────────
const styles = {
  container: {
    padding: '16px 0',
    display: 'flex',
    flexDirection: 'column',
    gap: '20px',
    minWidth: 0,
    width: '100%'
  },
  tabNav: {
    display: 'flex',
    gap: 0,
    borderBottom: '1px solid var(--border-light)',
    marginBottom: 4,
    overflowX: 'auto',
    overflowY: 'hidden',
    flexWrap: 'nowrap',
    WebkitOverflowScrolling: 'touch',
    maxWidth: '100%'
  },
  tabBtn: {
    display: 'flex',
    alignItems: 'center',
    background: 'none',
    border: 'none',
    cursor: 'pointer',
    padding: '10px 20px',
    fontSize: 13,
    letterSpacing: '0.04em',
    transition: 'color 0.2s',
    flexShrink: 0,
    whiteSpace: 'nowrap'
  },
  badgeDanger: {
    background: '#ef4444',
    color: '#fff',
    fontSize: '9px',
    fontWeight: '800',
    padding: '2px 6px',
    borderRadius: '10px',
    marginLeft: '6px'
  },
  badgeRented: {
    background: 'rgba(56, 189, 248, 0.15)',
    color: '#38bdf8',
    fontSize: '9px',
    fontWeight: '800',
    padding: '1px 5px',
    borderRadius: '4px'
  },
  badgeCoOwner: {
    background: 'rgba(168, 85, 247, 0.15)',
    color: '#c084fc',
    fontSize: '9px',
    fontWeight: '800',
    padding: '1px 5px',
    borderRadius: '4px'
  },
  badgeForTransfer: {
    background: 'rgba(245, 158, 11, 0.15)',
    color: '#f59e0b',
    fontSize: '9px',
    fontWeight: '800',
    padding: '1px 5px',
    borderRadius: '4px'
  },
  badgePersonal: {
    background: 'rgba(236, 72, 153, 0.15)',
    color: '#ec4899',
    fontSize: '9px',
    fontWeight: '800',
    padding: '1px 5px',
    borderRadius: '4px'
  },
  plateBadge: {
    background: 'var(--bg-card-hover)',
    color: 'var(--text-primary)',
    fontSize: '10px',
    fontWeight: '700',
    padding: '1px 6px',
    borderRadius: '4px',
    fontFamily: 'monospace'
  },
  burnPill: {
    display: 'inline-block',
    marginTop: '3px',
    fontSize: '10px',
    color: '#f43f5e',
    fontWeight: '700',
    background: 'rgba(244, 63, 94, 0.1)',
    padding: '1px 6px',
    borderRadius: '4px'
  },
  panelContainer: {
    display: 'flex',
    flexDirection: 'column',
    gap: '20px'
  },
  headerRow: {
    display: 'flex',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: '16px'
  },
  panelTitle: {
    fontSize: '20px',
    fontWeight: '700',
    color: 'var(--text-primary)',
    margin: 0
  },
  panelSubtitle: {
    fontSize: '13px',
    color: 'var(--text-secondary)',
    margin: '4px 0 0 0'
  },
  statsRow: {
    display: 'grid',
    gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))',
    gap: '16px'
  },
  statCard: {
    padding: '18px',
    display: 'flex',
    alignItems: 'center',
    gap: '14px',
    borderRadius: '12px',
    background: 'var(--bg-card)',
    border: '1px solid var(--border-light)'
  },
  statIconContainer: {
    width: '44px',
    height: '44px',
    borderRadius: '10px',
    background: 'rgba(255, 255, 255, 0.03)',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    border: '1px solid var(--border-light)'
  },
  statContent: {
    display: 'flex',
    flexDirection: 'column'
  },
  statLabel: {
    fontSize: '10px',
    color: 'var(--text-secondary)',
    textTransform: 'uppercase',
    letterSpacing: '0.05em'
  },
  statValue: {
    fontSize: '22px',
    fontWeight: '800',
    color: 'var(--text-primary)',
    marginTop: '2px'
  },
  metricsGrid: {
    display: 'grid',
    gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))',
    gap: '16px'
  },
  metricCard: {
    padding: '16px',
    borderRadius: '10px',
    background: 'var(--bg-card)',
    border: '1px solid var(--border-light)',
    display: 'flex',
    alignItems: 'center',
    gap: '12px'
  },
  metricCardMini: {
    padding: '12px',
    borderRadius: '8px',
    background: 'rgba(255, 255, 255, 0.02)',
    border: '1px solid var(--border-light)',
    display: 'flex',
    flexDirection: 'column',
    gap: '4px'
  },
  metricIconWrap: (color) => ({
    width: '40px',
    height: '40px',
    borderRadius: '8px',
    background: `${color}15`,
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center'
  }),
  metricLabel: {
    fontSize: '10px',
    color: 'var(--text-secondary)',
    textTransform: 'uppercase',
    margin: 0,
    letterSpacing: '0.04em'
  },
  metricVal: {
    fontSize: '20px',
    fontWeight: '800',
    margin: '2px 0 0 0'
  },
  metricSub: {
    fontSize: '10px',
    color: 'var(--text-muted)',
    margin: '2px 0 0 0'
  },
  actionFilterRow: {
    display: 'flex',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: '14px',
    flexWrap: 'wrap'
  },
  searchBox: {
    position: 'relative',
    maxWidth: '360px',
    width: '100%'
  },
  searchIcon: {
    position: 'absolute',
    left: '12px',
    top: '50%',
    transform: 'translateY(-50%)',
    color: 'var(--text-muted)'
  },
  searchInput: {
    background: 'var(--bg-surface)',
    border: '1px solid var(--border-light)',
    borderRadius: '6px',
    padding: '9px 12px 9px 36px',
    color: 'var(--text-primary)',
    fontSize: '13px',
    outline: 'none',
    width: '100%'
  },
  filterBtns: {
    display: 'flex',
    gap: '8px',
    alignItems: 'center'
  },
  selectFilter: {
    background: 'var(--bg-surface)',
    border: '1px solid var(--border-light)',
    color: 'var(--text-primary)',
    borderRadius: '6px',
    padding: '8px 12px',
    fontSize: '12px',
    fontWeight: '600',
    cursor: 'pointer'
  },
  btnGroup: {
    display: 'flex',
    gap: '6px',
    flexWrap: 'wrap'
  },
  filterBtn: {
    background: 'var(--bg-surface)',
    border: '1px solid var(--border-light)',
    color: 'var(--text-secondary)',
    borderRadius: '6px',
    padding: '7px 12px',
    fontSize: '11px',
    fontWeight: '600',
    cursor: 'pointer'
  },
  filterBtnActive: {
    background: 'var(--accent-orange)',
    border: '1px solid var(--accent-orange)',
    color: '#ffffff',
    borderRadius: '6px',
    padding: '7px 12px',
    fontSize: '11px',
    fontWeight: '700',
    cursor: 'pointer'
  },
  exportBtn: {
    background: 'var(--bg-surface)',
    border: '1px solid var(--border-light)',
    color: 'var(--text-secondary)',
    borderRadius: '6px',
    padding: '8px 14px',
    fontSize: '12px',
    fontWeight: '600',
    cursor: 'pointer',
    display: 'inline-flex',
    alignItems: 'center',
    gap: '6px'
  },
  tableCard: {
    overflowX: 'auto',
    borderRadius: '12px',
    border: '1px solid var(--border-light)',
    minHeight: '260px'
  },
  table: {
    width: '100%',
    borderCollapse: 'collapse',
    textAlign: 'left'
  },
  th: {
    fontSize: '11px',
    fontWeight: '700',
    color: 'var(--text-secondary)',
    padding: '14px 18px',
    borderBottom: '1px solid var(--border-light)',
    letterSpacing: '0.04em'
  },
  tr: {
    borderBottom: '1px solid var(--border-light)'
  },
  td: {
    padding: '14px 18px',
    fontSize: '13px',
    color: 'var(--text-primary)',
    verticalAlign: 'middle'
  },
  itemName: {
    color: 'var(--text-primary)',
    fontWeight: '600'
  },
  itemMuted: {
    fontSize: '11px',
    color: 'var(--text-muted)',
    marginTop: '2px'
  },
  itemText: {
    color: 'var(--text-primary)'
  },
  locationContainer: {
    display: 'inline-flex',
    alignItems: 'center',
    color: 'var(--text-secondary)',
    fontSize: '12px'
  },
  hourBarWrapper: {
    width: '100px',
    height: '4px',
    background: 'var(--bg-card-hover)',
    borderRadius: '2px',
    overflow: 'hidden',
    marginTop: '4px'
  },
  hourBarFill: {
    height: '100%',
    borderRadius: '2px'
  },
  microBtn: {
    background: 'rgba(255, 255, 255, 0.05)',
    border: '1px solid var(--border-light)',
    color: 'var(--text-secondary)',
    borderRadius: '4px',
    padding: '1px 5px',
    fontSize: '9px',
    fontWeight: '700',
    cursor: 'pointer'
  },
  statusBadge: {
    fontSize: '10px',
    fontWeight: '700',
    letterSpacing: '0.05em',
    textTransform: 'uppercase',
    display: 'inline-block'
  },
  statusGreen: {
    color: 'var(--accent-emerald, #059669)'
  },
  statusYellow: {
    color: '#f59e0b'
  },
  statusBlue: {
    color: '#38bdf8'
  },
  statusRed: {
    color: '#dc2626'
  },
  statusGrey: {
    color: 'var(--text-secondary, #94a3b8)'
  },
  actionContainer: {
    display: 'flex',
    gap: '6px',
    justifyContent: 'flex-end'
  },
  iconBtn: {
    background: 'none',
    border: 'none',
    color: 'var(--text-secondary)',
    cursor: 'pointer',
    padding: '4px',
    borderRadius: '4px',
    display: 'inline-flex',
    alignItems: 'center'
  },
  kebabBtn: {
    background: 'var(--bg-surface)',
    border: '1px solid var(--border-light)',
    padding: '6px 8px',
    borderRadius: '8px',
    cursor: 'pointer',
    display: 'inline-flex',
    alignItems: 'center',
    justifyContent: 'center',
    transition: 'all 0.2s ease',
    outline: 'none',
    color: 'var(--text-primary)'
  },
  kebabMenu: {
    position: 'absolute',
    right: 0,
    top: 'calc(100% + 4px)',
    background: 'var(--bg-surface, #181c24)',
    border: '1px solid var(--border-light)',
    borderRadius: '10px',
    padding: '6px',
    boxShadow: '0 10px 25px rgba(0, 0, 0, 0.4)',
    zIndex: 99,
    minWidth: '185px',
    display: 'flex',
    flexDirection: 'column',
    gap: '2px',
    textAlign: 'left'
  },
  kebabItem: {
    display: 'flex',
    alignItems: 'center',
    gap: '10px',
    width: '100%',
    padding: '8px 12px',
    background: 'transparent',
    border: 'none',
    borderRadius: '6px',
    fontSize: '13px',
    color: 'var(--text-primary)',
    cursor: 'pointer',
    textAlign: 'left',
    transition: 'background 0.15s ease',
    whiteSpace: 'nowrap'
  },
  kebabItemDanger: {
    display: 'flex',
    alignItems: 'center',
    gap: '10px',
    width: '100%',
    padding: '8px 12px',
    background: 'transparent',
    border: 'none',
    borderRadius: '6px',
    fontSize: '13px',
    color: 'var(--accent-ruby, #dc2626)',
    cursor: 'pointer',
    textAlign: 'left',
    transition: 'background 0.15s ease',
    whiteSpace: 'nowrap'
  },
  kebabDivider: {
    height: '1px',
    background: 'var(--border-light)',
    margin: '4px 0'
  },
  costHighlight: {
    color: 'var(--text-primary)',
    fontWeight: '700'
  },
  fuelTopGrid: {
    display: 'grid',
    gridTemplateColumns: '3fr 1fr',
    gap: '20px'
  },
  fuelChartCard: {
    padding: '20px',
    background: 'var(--bg-card)',
    borderRadius: '12px',
    border: '1px solid var(--border-light)'
  },
  fuelKpiCol: {
    display: 'flex',
    flexDirection: 'column',
    gap: '16px'
  },
  fuelKpiCard: {
    padding: '16px',
    background: 'var(--bg-card)',
    borderRadius: '12px',
    border: '1px solid var(--border-light)',
    display: 'flex',
    flexDirection: 'column',
    justifyContent: 'center',
    height: '100%'
  },
  fuelKpiHeader: {
    display: 'flex',
    justifyContent: 'space-between',
    alignItems: 'center'
  },
  kpiLabel: {
    fontSize: '10px',
    color: 'var(--text-secondary)',
    textTransform: 'uppercase'
  },
  kpiValue: {
    fontSize: '20px',
    fontWeight: '800',
    color: 'var(--text-primary)',
    marginTop: '4px'
  },
  kpiSub: {
    fontSize: '10px',
    color: 'var(--text-muted)',
    marginTop: '4px'
  },
  splitGrid: {
    display: 'grid',
    gridTemplateColumns: '1fr 1.2fr',
    gap: '20px',
    minHeight: '560px'
  },
  splitColumn: {
    display: 'flex',
    flexDirection: 'column',
    background: 'var(--bg-card)',
    borderRadius: '12px',
    border: '1px solid var(--border-light)',
    overflow: 'hidden'
  },
  columnHeader: {
    display: 'flex',
    justifyContent: 'space-between',
    alignItems: 'center',
    padding: '14px 18px',
    borderBottom: '1px solid var(--border-light)',
    background: 'rgba(255, 255, 255, 0.01)'
  },
  columnTitle: {
    fontSize: '13px',
    fontWeight: '700',
    color: 'var(--text-primary)'
  },
  columnActions: {
    display: 'flex',
    gap: '6px'
  },
  miniBtn: {
    background: 'rgba(255, 255, 255, 0.03)',
    border: '1px solid var(--border-light)',
    color: 'var(--text-secondary)',
    borderRadius: '4px',
    padding: '4px 8px',
    fontSize: '10px',
    fontWeight: '600',
    cursor: 'pointer'
  },
  draggableList: {
    padding: '0 16px 16px 16px',
    overflowY: 'auto',
    flex: 1,
    display: 'flex',
    flexDirection: 'column',
    gap: '8px',
    maxHeight: '480px'
  },
  draggableItem: {
    display: 'flex',
    alignItems: 'center',
    gap: '10px',
    padding: '10px 12px',
    background: 'rgba(255, 255, 255, 0.01)',
    border: '1px solid var(--border-light)',
    borderRadius: '8px',
    cursor: 'grab',
    transition: 'all 0.2s ease',
    userSelect: 'none'
  },
  draggableItemSelected: {
    borderColor: 'var(--accent-orange)',
    background: 'rgba(249, 115, 22, 0.05)'
  },
  checkboxInput: {
    width: '14px',
    height: '14px',
    cursor: 'pointer',
    accentColor: 'var(--accent-orange)'
  },
  dragItemInfo: {
    flex: 1,
    display: 'flex',
    flexDirection: 'column',
    gap: '2px',
    cursor: 'pointer'
  },
  dragItemName: {
    fontSize: '12px',
    fontWeight: '600',
    color: 'var(--text-primary)'
  },
  dragItemId: {
    fontSize: '10px',
    color: 'var(--text-muted)'
  },
  emptyColText: {
    padding: '30px 16px',
    textAlign: 'center',
    color: 'var(--text-secondary)',
    fontSize: '12px'
  },
  dropZoneList: {
    padding: '0 16px 16px 16px',
    overflowY: 'auto',
    flex: 1,
    display: 'flex',
    flexDirection: 'column',
    gap: '12px',
    maxHeight: '480px'
  },
  dropZoneCard: {
    padding: '14px',
    background: 'rgba(255, 255, 255, 0.01)',
    border: '1px solid var(--border-light)',
    borderRadius: '8px',
    display: 'flex',
    flexDirection: 'column',
    transition: 'all 0.2s ease'
  },
  dropZoneCardActive: {
    borderColor: 'var(--accent-orange)',
    background: 'rgba(249, 115, 22, 0.05)'
  },
  dropCardHeader: {
    display: 'flex',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: '8px',
    marginBottom: '4px'
  },
  dropCardTitleRow: {
    display: 'flex',
    alignItems: 'center',
    gap: '6px'
  },
  dropCardTitle: {
    fontWeight: '700',
    fontSize: '13px',
    color: 'var(--text-primary)'
  },
  dropCardBadge: {
    background: 'rgba(255, 255, 255, 0.03)',
    border: '1px solid var(--border-light)',
    color: 'var(--text-secondary)',
    fontSize: '10px',
    fontWeight: '700',
    padding: '2px 6px',
    borderRadius: '10px'
  },
  dropCardSub: {
    fontSize: '10px',
    color: 'var(--text-muted)',
    marginBottom: '8px'
  },
  dropAllocatedPills: {
    display: 'flex',
    flexWrap: 'wrap',
    gap: '6px'
  },
  allocPill: {
    fontSize: '10px',
    padding: '2px 6px',
    borderRadius: '4px',
    border: '1px solid var(--border-light)',
    background: 'rgba(255,255,255,0.02)',
    color: 'var(--text-secondary)',
    fontWeight: '600'
  },
  folderTabs: {
    display: 'flex',
    gap: '6px',
    borderBottom: '1px solid var(--border-light)',
    paddingBottom: '10px',
    flexWrap: 'wrap'
  },
  folderTab: {
    background: 'rgba(255, 255, 255, 0.02)',
    border: '1px solid var(--border-light)',
    color: 'var(--text-secondary)',
    padding: '6px 12px',
    borderRadius: '6px',
    fontSize: '11px',
    fontWeight: '700',
    cursor: 'pointer'
  },
  folderTabActive: {
    background: 'var(--accent-orange)',
    border: '1px solid var(--accent-orange)',
    color: '#ffffff',
    padding: '6px 12px',
    borderRadius: '6px',
    fontSize: '11px',
    fontWeight: '700',
    cursor: 'pointer'
  },
  infoTable: {
    width: '100%',
    borderCollapse: 'collapse',
    fontSize: '12px'
  },
  infoKey: {
    padding: '6px 10px',
    background: 'rgba(255,255,255,0.02)',
    color: 'var(--text-secondary)',
    fontWeight: '600',
    width: '25%',
    border: '1px solid var(--border-light)'
  },
  infoVal: {
    padding: '6px 10px',
    color: 'var(--text-primary)',
    border: '1px solid var(--border-light)'
  },
  ticketPre: {
    background: 'var(--bg-deep)',
    color: 'var(--accent-cyan)',
    padding: '16px',
    borderRadius: '8px',
    fontSize: '11px',
    fontFamily: 'monospace',
    overflowX: 'auto',
    whiteSpace: 'pre-wrap',
    lineHeight: '1.5',
    border: '1px solid rgba(56, 189, 248, 0.2)'
  },
  modalOverlay: {
    position: 'fixed',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    background: 'rgba(9, 12, 21, 0.85)',
    backdropFilter: 'blur(8px)',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 99999,
    padding: '16px'
  },
  modalCard: {
    maxWidth: '600px',
    width: '100%',
    maxHeight: '90vh',
    overflowY: 'auto',
    borderRadius: '16px',
    padding: '24px',
    background: 'var(--bg-surface)',
    border: '1px solid rgba(249, 115, 22, 0.25)'
  },
  modalHeader: {
    display: 'flex',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingBottom: '14px',
    borderBottom: '1px solid var(--border-light)'
  },
  modalTitle: {
    fontSize: '16px',
    fontWeight: '800',
    color: 'var(--text-primary)',
    margin: 0
  },
  modalCloseBtn: {
    background: 'none',
    border: 'none',
    color: 'var(--text-secondary)',
    cursor: 'pointer',
    padding: '4px'
  },
  closeBtn: {
    background: 'none',
    border: 'none',
    color: 'var(--text-secondary)',
    cursor: 'pointer',
    padding: '4px',
    display: 'inline-flex',
    alignItems: 'center'
  },
  modalForm: {
    display: 'flex',
    flexDirection: 'column',
    gap: '14px',
    marginTop: '14px'
  },
  formGroup: {
    display: 'flex',
    flexDirection: 'column',
    gap: '4px'
  },
  formGrid: {
    display: 'grid',
    gridTemplateColumns: '1fr 1fr',
    gap: '12px'
  },
  label: {
    fontSize: '10px',
    fontWeight: '700',
    color: 'var(--text-secondary)',
    textTransform: 'uppercase',
    letterSpacing: '0.04em'
  },
  errorBanner: {
    background: 'rgba(239, 68, 68, 0.1)',
    border: '1px solid var(--accent-ruby)',
    color: '#ef4444',
    padding: '8px',
    borderRadius: '6px',
    fontSize: '11px',
    textAlign: 'center'
  },
  modalActions: {
    display: 'flex',
    justifyContent: 'flex-end',
    gap: '10px',
    marginTop: '10px',
    borderTop: '1px solid var(--border-light)',
    paddingTop: '14px'
  },
  cancelBtn: {
    background: 'rgba(255, 255, 255, 0.02)',
    border: '1px solid var(--border-light)',
    color: 'var(--text-secondary)',
    padding: '9px 16px',
    borderRadius: '6px',
    fontSize: '12px',
    fontWeight: '600',
    cursor: 'pointer'
  }
};
