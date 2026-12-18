import React from 'react';
import {
  LayoutDashboard,
  ClipboardList,
  Boxes,
  Truck,
  Warehouse,
  BarChart3,
  ShieldCheck,
  History,
  Sliders,
  FileSignature,
  ArrowLeftRight,
  Wrench,
  QrCode,
  TrendingDown,
  AlertTriangle,
  ShieldAlert,
  Droplet,
  Coins,
  PackageCheck,
  FileDown,
  FileUp,
  ClipboardCheck,
  Building2,
  Users,
} from 'lucide-react';
import { TranslationKey } from '../i18n/translations';
import { AssetHubSeedData, isFleetAsset } from '../types/assetHub';
import { getComplianceDelta } from '../lib/depreciation';

export type BadgeTone = 'orange' | 'rose' | 'neutral';

export type BadgeKey =
  | 'pendingApprovals'
  | 'nonFleetCount'
  | 'pendingTransfers'
  | 'assetCompliance'
  | 'fleetTotal'
  | 'fleetRegister'
  | 'fleetRenewals'
  | 'fleetViolations'
  | 'fleetCompliance'
  | 'lowStock'
  | 'pendingStockTransfers';

export interface SubmoduleDef {
  id: string;
  labelKey: TranslationKey;
  path: string;
  icon?: React.ElementType;
  badgeKey?: BadgeKey;
  badgeTone?: BadgeTone;
}

export interface ModuleDef {
  id: string;
  labelKey: TranslationKey;
  basePath: string;
  defaultPath: string;
  icon: React.ElementType;
  badgeKey?: BadgeKey;
  badgeTone?: BadgeTone;
  submodules: SubmoduleDef[];
}

export const APP_MODULES: ModuleDef[] = [
  {
    id: 'dashboard',
    labelKey: 'modDashboard',
    basePath: '/dashboard',
    defaultPath: '/dashboard',
    icon: LayoutDashboard,
    submodules: [],
  },
  {
    id: 'requests',
    labelKey: 'modRequests',
    basePath: '/requests',
    defaultPath: '/requests/queue',
    icon: ClipboardList,
    badgeKey: 'pendingApprovals',
    badgeTone: 'orange',
    submodules: [
      {
        id: 'queue',
        labelKey: 'subReqQueue',
        path: '/requests/queue',
        icon: ClipboardList,
        badgeKey: 'pendingApprovals',
        badgeTone: 'orange',
      },
      { id: 'history', labelKey: 'subReqHistory', path: '/requests/history', icon: History },
      { id: 'governance', labelKey: 'subReqGovernance', path: '/requests/governance', icon: Sliders },
    ],
  },
  {
    id: 'assets',
    labelKey: 'modAssets',
    basePath: '/assets',
    defaultPath: '/assets/register',
    icon: Boxes,
    badgeKey: 'pendingTransfers',
    badgeTone: 'orange',
    submodules: [
      {
        id: 'register',
        labelKey: 'subAssetsRegister',
        path: '/assets/register',
        icon: Boxes,
        badgeKey: 'nonFleetCount',
        badgeTone: 'neutral',
      },
      { id: 'handovers', labelKey: 'subAssetsHandovers', path: '/assets/handovers', icon: FileSignature },
      {
        id: 'movements',
        labelKey: 'subAssetsMovements',
        path: '/assets/movements',
        icon: ArrowLeftRight,
        badgeKey: 'pendingTransfers',
        badgeTone: 'orange',
      },
      { id: 'maintenance', labelKey: 'subAssetsMaintenance', path: '/assets/maintenance', icon: Wrench },
      {
        id: 'compliance',
        labelKey: 'subAssetsCompliance',
        path: '/assets/compliance',
        icon: ShieldCheck,
        badgeKey: 'assetCompliance',
        badgeTone: 'rose',
      },
      { id: 'scanner', labelKey: 'subAssetsScanner', path: '/assets/scanner', icon: QrCode },
      { id: 'depreciation', labelKey: 'subAssetsDepreciation', path: '/assets/depreciation', icon: TrendingDown },
    ],
  },
  {
    id: 'fleet',
    labelKey: 'modFleet',
    basePath: '/fleet',
    defaultPath: '/fleet/register',
    icon: Truck,
    badgeKey: 'fleetTotal',
    badgeTone: 'rose',
    submodules: [
      {
        id: 'register',
        labelKey: 'subFleetRegister',
        path: '/fleet/register',
        icon: Truck,
        badgeKey: 'fleetRegister',
        badgeTone: 'neutral',
      },
      {
        id: 'renewals',
        labelKey: 'subFleetRenewals',
        path: '/fleet/renewals',
        icon: ShieldCheck,
        badgeKey: 'fleetRenewals',
        badgeTone: 'orange',
      },
      {
        id: 'violations',
        labelKey: 'subFleetViolations',
        path: '/fleet/violations',
        icon: AlertTriangle,
        badgeKey: 'fleetViolations',
        badgeTone: 'rose',
      },
      {
        id: 'compliance',
        labelKey: 'subFleetCompliance',
        path: '/fleet/compliance',
        icon: ShieldAlert,
        badgeKey: 'fleetCompliance',
        badgeTone: 'rose',
      },
      { id: 'movements', labelKey: 'subFleetMovements', path: '/fleet/movements', icon: ArrowLeftRight },
      { id: 'service', labelKey: 'subFleetService', path: '/fleet/service', icon: Wrench },
      { id: 'fuel', labelKey: 'subFleetFuel', path: '/fleet/fuel', icon: Droplet },
      { id: 'cost-use', labelKey: 'subFleetCostUse', path: '/fleet/cost-use', icon: Coins },
      { id: 'depreciation', labelKey: 'subFleetDepreciation', path: '/fleet/depreciation', icon: TrendingDown },
    ],
  },
  {
    id: 'stores',
    labelKey: 'modStores',
    basePath: '/stores',
    defaultPath: '/stores/overview',
    icon: Warehouse,
    badgeKey: 'lowStock',
    badgeTone: 'rose',
    submodules: [
      { id: 'overview', labelKey: 'subStoresOverview', path: '/stores/overview', icon: LayoutDashboard },
      { id: 'warehouses', labelKey: 'subStoresWarehouses', path: '/stores/warehouses', icon: Warehouse },
      {
        id: 'stock',
        labelKey: 'subStoresStock',
        path: '/stores/stock',
        icon: PackageCheck,
        badgeKey: 'lowStock',
        badgeTone: 'rose',
      },
      {
        id: 'movements',
        labelKey: 'subStoresMovements',
        path: '/stores/movements',
        icon: ArrowLeftRight,
        badgeKey: 'pendingStockTransfers',
        badgeTone: 'orange',
      },
      { id: 'audits', labelKey: 'subStoresAudits', path: '/stores/audits', icon: ClipboardCheck },
      { id: 'suppliers', labelKey: 'subStoresSuppliers', path: '/stores/suppliers', icon: Building2 },
    ],
  },
  {
    id: 'reports',
    labelKey: 'modReports',
    basePath: '/reports',
    defaultPath: '/reports/depreciation',
    icon: BarChart3,
    submodules: [
      { id: 'depreciation', labelKey: 'subRepDepreciation', path: '/reports/depreciation', icon: TrendingDown },
      { id: 'register', labelKey: 'subRepRegister', path: '/reports/register', icon: Boxes },
      { id: 'site-valuation', labelKey: 'subRepSiteVal', path: '/reports/site-valuation', icon: Warehouse },
      { id: 'transfers', labelKey: 'subRepTransfers', path: '/reports/transfers', icon: ArrowLeftRight },
      { id: 'handovers', labelKey: 'subRepHandovers', path: '/reports/handovers', icon: FileSignature },
      { id: 'maintenance', labelKey: 'subRepMaintenance', path: '/reports/maintenance', icon: Wrench },
      { id: 'consumables', labelKey: 'subRepConsumables', path: '/reports/consumables', icon: PackageCheck },
    ],
  },
  {
    id: 'users',
    labelKey: 'modUsers',
    basePath: '/users',
    defaultPath: '/users/roles',
    icon: ShieldCheck,
    submodules: [
      { id: 'roles', labelKey: 'subUsersRoles', path: '/users/roles', icon: ShieldCheck },
      { id: 'custodians', labelKey: 'subUsersCustodians', path: '/users/custodians', icon: Users },
    ],
  },
];

export function computeModuleBadges(data: AssetHubSeedData): Record<BadgeKey, number> {
  const fleetAssets = data.assets.filter(isFleetAsset);
  const nonFleetAssets = data.assets.filter((a) => !isFleetAsset(a));

  const hasUrgentCompliance = (dt: string | null) => {
    const d = getComplianceDelta(dt);
    return d.status === 'expired' || d.status === 'expiring_soon';
  };

  const fleetCompliance = fleetAssets.filter((a) =>
    [a.istimara_expiry, a.fahas_expiry, a.insurance_expiry, a.third_party_cert_expiry].some(hasUrgentCompliance)
  ).length;

  const latestCertByAssetType = new Map<string, string>();
  for (const rec of data.complianceRecords || []) {
    const key = `${rec.asset_id}::${rec.cert_type}`;
    if (!latestCertByAssetType.has(key)) {
      latestCertByAssetType.set(key, rec.expiry_date);
    }
  }
  const urgentComplianceAssetIds = new Set<string>();
  for (const a of nonFleetAssets) {
    if (a.status === 'DISPOSED') continue;
    const legacyUrgent = [a.istimara_expiry, a.fahas_expiry, a.insurance_expiry, a.third_party_cert_expiry].some(
      hasUrgentCompliance
    );
    if (legacyUrgent) urgentComplianceAssetIds.add(a.id);
  }
  for (const [key, exp] of latestCertByAssetType.entries()) {
    const assetId = key.split('::')[0];
    if (nonFleetAssets.some((a) => a.id === assetId && a.status !== 'DISPOSED') && hasUrgentCompliance(exp)) {
      urgentComplianceAssetIds.add(assetId);
    }
  }
  const assetCompliance = urgentComplianceAssetIds.size;

  const fleetRenewals = (data.fleetRenewalTickets || []).filter((t) => t.status !== 'completed').length;
  const fleetViolations = (data.fleetViolations || []).filter((v) => v.status === 'unpaid').length;

  const pendingTransfers = data.transfers.filter(
    (tr) => tr.status === 'requested' || tr.status === 'in_transit'
  ).length;

  const lowStock = data.consumableStock.filter((stk) => {
    const item = data.consumableItems.find((i) => i.id === stk.item_id);
    return item ? stk.qty_on_hand <= item.reorder_level : false;
  }).length;

  const pendingRequestsTransfers = data.transfers.filter((tr) => tr.status === 'requested').length;
  const pendingRequestedSto = (data.stockTransfers || []).filter((tr) => tr.status === 'requested').length;
  const pendingMirs = data.mirs.filter((m) => m.status === 'requested').length;
  const pendingAdjustments = (data.stockAdjustments || []).filter((a) => a.status === 'pending_approval').length;
  const pendingRenewals = (data.fleetRenewalTickets || []).filter((t) => t.status === 'pending').length;
  const flaggedFuel = (data.fleetFuelLogs || []).filter((f) => f.flagged_anomaly).length;
  const pendingApprovals = pendingRequestsTransfers + pendingRequestedSto + pendingMirs + pendingAdjustments + pendingRenewals + flaggedFuel;

  const pendingStockTransfers = (data.stockTransfers || []).filter(
    (tr) => tr.status === 'requested' || tr.status === 'in_transit'
  ).length;

  return {
    pendingApprovals,
    nonFleetCount: nonFleetAssets.length,
    pendingTransfers,
    assetCompliance,
    fleetTotal: fleetRenewals + fleetViolations + fleetCompliance,
    fleetRegister: fleetAssets.length,
    fleetRenewals,
    fleetViolations,
    fleetCompliance,
    lowStock,
    pendingStockTransfers,
  };
}
