import React, { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Warehouse as WarehouseIcon,
  MapPin,
  Boxes,
  ArrowLeftRight,
  PackageOpen,
  LayoutGrid,
  List,
  Plus,
  Edit3,
  Power,
  Building2,
  HardHat,
  ArrowRight,
  Calendar,
  Briefcase,
  Users,
  AlertTriangle,
  CheckCircle2,
  ExternalLink,
  Sliders,
  LayoutDashboard,
} from 'lucide-react';
import { useAssetHub } from '../store/assetHubStore';
import { useLanguage } from '../context/LanguageContext';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { PageHeader } from '../components/common/PageHeader';
import { Modal } from '../components/common/Modal';
import { DataTable, Column } from '../components/common/DataTable';
import { formatSar } from '../lib/depreciation';
import { LocationType, Warehouse } from '../types/assetHub';

const LOCATION_TYPES: { value: LocationType; label: string }[] = [
  { value: 'warehouse', label: 'Warehouse' },
  { value: 'head_office', label: 'Head Office' },
  { value: 'project_site', label: 'Project Site' },
  { value: 'accommodation', label: 'Accommodation' },
];

type RoleFilter = 'all' | 'my_sites' | 'warehouse' | 'project_site' | 'facilities';

interface SiteStatRow {
  wh: Warehouse;
  skuCount: number;
  totalUnits: number;
  stockValuation: number;
  lowStock: number;
  activeStockTransfers: number;
  assetCount: number;
  assetValuation: number;
}

function getRoleLabel(type: LocationType): string {
  switch (type) {
    case 'warehouse':
      return 'Central Hub';
    case 'project_site':
      return 'Project Site';
    case 'head_office':
      return 'Head Office';
    case 'accommodation':
      return 'Accommodation';
  }
}

export const WarehousesPage: React.FC = () => {
  const { data, addWarehouse, updateWarehouse, toggleWarehouseActive } = useAssetHub();
  const { lang, t } = useLanguage();
  const { currentUser, canWriteAssets, canAccessWarehouse } = useAuth();
  const { showToast } = useToast();
  const navigate = useNavigate();

  const [viewMode, setViewMode] = useState<'grid' | 'table'>('grid');
  const [roleFilter, setRoleFilter] = useState<RoleFilter>('all');

  const [whFormOpen, setWhFormOpen] = useState(false);
  const [modalTab, setModalTab] = useState<'overview' | 'edit'>('overview');
  const [editingWhId, setEditingWhId] = useState<string | null>(null);
  const [wCode, setWCode] = useState('');
  const [wName, setWName] = useState('');
  const [wNameAr, setWNameAr] = useState('');
  const [wBranch, setWBranch] = useState('');
  const [wType, setWType] = useState<LocationType>('warehouse');
  const [wCity, setWCity] = useState('Riyadh');
  const [wManager, setWManager] = useState('');
  const [wClient, setWClient] = useState('');
  const [wProjectRef, setWProjectRef] = useState('');
  const [wStartDate, setWStartDate] = useState('');
  const [wEndDate, setWEndDate] = useState('');
  const [wNotes, setWNotes] = useState('');

  const editingWh = useMemo(
    () => (editingWhId ? data.warehouses.find((w) => w.id === editingWhId) || null : null),
    [editingWhId, data.warehouses]
  );

  const openAddWh = () => {
    setEditingWhId(null);
    setModalTab('edit');
    setWCode(`WH-${String(data.warehouses.length + 1).padStart(2, '0')}`);
    setWName('');
    setWNameAr('');
    setWBranch('');
    setWType('project_site');
    setWCity('Riyadh');
    setWManager('');
    setWClient('');
    setWProjectRef('');
    setWStartDate('');
    setWEndDate('');
    setWNotes('');
    setWhFormOpen(true);
  };

  const openEditWh = (wh: Warehouse) => {
    setEditingWhId(wh.id);
    setModalTab('overview');
    setWCode(wh.code);
    setWName(wh.name);
    setWNameAr(wh.name_ar);
    setWBranch(wh.branch);
    setWType(wh.location_type);
    setWCity(wh.city);
    setWManager(wh.manager_name);
    setWClient(wh.client_name || '');
    setWProjectRef(wh.project_ref || '');
    setWStartDate(wh.start_date || '');
    setWEndDate(wh.end_date || '');
    setWNotes(wh.notes || '');
    setWhFormOpen(true);
  };

  const handleSaveWh = (e: React.FormEvent) => {
    e.preventDefault();
    const code = wCode.trim().toUpperCase();
    if (!code || !wName.trim()) return;
    const dup = data.warehouses.find((w) => w.code.toUpperCase() === code && w.id !== editingWh?.id);
    if (dup) {
      showToast({ type: 'error', title: 'Duplicate Code', message: `Warehouse code ${code} already exists.` });
      return;
    }
    const payload = {
      code,
      name: wName.trim(),
      name_ar: wNameAr.trim() || wName.trim(),
      branch: wBranch.trim() || code,
      location_type: wType,
      city: wCity.trim() || 'Riyadh',
      manager_name: wManager.trim() || 'Unassigned',
      is_active: editingWh ? editingWh.is_active : true,
      client_name: wClient.trim() || null,
      project_ref: wProjectRef.trim() || null,
      start_date: wStartDate || null,
      end_date: wEndDate || null,
      notes: wNotes.trim() || null,
    };
    if (editingWh) {
      updateWarehouse(editingWh.id, payload, currentUser.fullName);
      showToast({ type: 'success', title: 'Location Updated', message: `${code} updated.` });
      setModalTab('overview');
    } else {
      addWarehouse(payload, currentUser.fullName);
      showToast({ type: 'success', title: 'Location Added', message: `${code} added to sites.` });
      setWhFormOpen(false);
    }
  };

  const handleToggleActive = (wh: Warehouse) => {
    const res = toggleWarehouseActive(wh.id, currentUser.fullName);
    if (!res.ok) {
      showToast({ type: 'error', title: 'Cannot Deactivate', message: res.error || 'Warehouse is in use.' });
      return;
    }
    showToast({
      type: 'info',
      title: wh.is_active ? 'Warehouse Deactivated' : 'Warehouse Activated',
      message: `${wh.code} is now ${wh.is_active ? 'inactive' : 'active'}.`,
    });
  };

  const itemMap = useMemo(
    () => new Map(data.consumableItems.map((i) => [i.id, i])),
    [data.consumableItems]
  );

  const siteStats: SiteStatRow[] = useMemo(() => {
    const stockTransfers = data.stockTransfers || [];
    return data.warehouses.map((wh) => {
      const whStock = data.consumableStock.filter((stk) => stk.warehouse_id === wh.id);
      const skuCount = whStock.length;
      const totalUnits = whStock.reduce((s, stk) => s + stk.qty_on_hand, 0);
      const stockValuation = whStock.reduce((s, stk) => {
        const item = itemMap.get(stk.item_id);
        return s + stk.qty_on_hand * (item?.unit_cost || 0);
      }, 0);
      const lowStock = whStock.filter((stk) => {
        const item = itemMap.get(stk.item_id);
        return item ? stk.qty_on_hand <= item.reorder_level : false;
      }).length;
      const activeStockTransfers = stockTransfers.filter(
        (tr) =>
          (tr.status === 'requested' || tr.status === 'in_transit') &&
          (tr.from_warehouse_id === wh.id || tr.to_warehouse_id === wh.id)
      ).length;

      const siteAssets = data.assets.filter((a) => a.warehouse_id === wh.id && a.status !== 'DISPOSED');
      const assetValuation = siteAssets.reduce((s, a) => s + Number(a.cost || 0), 0);

      return {
        wh,
        skuCount,
        totalUnits,
        stockValuation,
        lowStock,
        activeStockTransfers,
        assetCount: siteAssets.length,
        assetValuation,
      };
    });
  }, [data, itemMap]);

  const isScopedUser = currentUser.authorizedWarehouseIds !== 'ALL';

  const roleCounts = useMemo(() => {
    const my_sites = siteStats.filter((r) => canAccessWarehouse(r.wh.id)).length;
    const warehouse = siteStats.filter((r) => r.wh.location_type === 'warehouse').length;
    const project_site = siteStats.filter((r) => r.wh.location_type === 'project_site').length;
    const facilities = siteStats.filter(
      (r) => r.wh.location_type === 'head_office' || r.wh.location_type === 'accommodation'
    ).length;
    return { all: siteStats.length, my_sites, warehouse, project_site, facilities };
  }, [siteStats, canAccessWarehouse]);

  const filteredStats = useMemo(() => {
    if (roleFilter === 'all') return siteStats;
    if (roleFilter === 'my_sites') return siteStats.filter((r) => canAccessWarehouse(r.wh.id));
    if (roleFilter === 'facilities') {
      return siteStats.filter(
        (r) => r.wh.location_type === 'head_office' || r.wh.location_type === 'accommodation'
      );
    }
    return siteStats.filter((r) => r.wh.location_type === roleFilter);
  }, [siteStats, roleFilter, canAccessWarehouse]);

  const groupedSections = useMemo(() => {
    if (roleFilter !== 'all') return null;
    return [
      {
        key: 'hubs',
        title: 'Central Warehouses (Hubs)',
        subtitle: 'Primary receiving, bulk storage, and inter-site dispatch',
        icon: WarehouseIcon,
        rows: filteredStats.filter((r) => r.wh.location_type === 'warehouse'),
      },
      {
        key: 'sites',
        title: 'Project Sites (Site Stores)',
        subtitle: 'Active construction & project stores receiving transfers and issuing MIRs',
        icon: HardHat,
        rows: filteredStats.filter((r) => r.wh.location_type === 'project_site'),
      },
      {
        key: 'facilities',
        title: 'Head Office & Facilities',
        subtitle: 'Corporate HQ and accommodation locations',
        icon: Building2,
        rows: filteredStats.filter(
          (r) => r.wh.location_type === 'head_office' || r.wh.location_type === 'accommodation'
        ),
      },
    ].filter((sec) => sec.rows.length > 0);
  }, [filteredStats, roleFilter]);

  const tableColumns: Column<SiteStatRow>[] = [
    {
      key: 'code',
      header: 'Code',
      sortValue: (r) => r.wh.code,
      render: (r) => <span className="font-mono font-bold text-orange-500">{r.wh.code}</span>,
    },
    {
      key: 'name',
      header: 'Location Name',
      sortValue: (r) => r.wh.name,
      render: (r) => <span className="font-semibold">{lang === 'ar' ? r.wh.name_ar : r.wh.name}</span>,
    },
    {
      key: 'type',
      header: 'Role',
      render: (r) => (
        <span
          className={`uppercase text-[10px] font-bold px-2 py-0.5 rounded ${
            r.wh.location_type === 'warehouse'
              ? 'bg-orange-500/15 text-orange-500 border border-orange-500/30'
              : 'bg-slate-100 dark:bg-white/5 text-slate-500'
          }`}
        >
          {getRoleLabel(r.wh.location_type)}
        </span>
      ),
    },
    { key: 'mgr', header: 'Storekeeper / Mgr', render: (r) => r.wh.manager_name },
    {
      key: 'skus',
      header: 'SKUs',
      sortValue: (r) => r.skuCount,
      render: (r) => <span className="font-mono font-bold">{r.skuCount}</span>,
    },
    {
      key: 'trf',
      header: 'Active Transfers',
      sortValue: (r) => r.activeStockTransfers,
      render: (r) => <span className="font-mono text-sky-500 font-bold">{r.activeStockTransfers}</span>,
    },
    {
      key: 'al',
      header: 'Low Stock',
      sortValue: (r) => r.lowStock,
      render: (r) => (
        <span className={`font-mono font-bold ${r.lowStock > 0 ? 'text-rose-500' : 'text-emerald-500'}`}>
          {r.lowStock}
        </span>
      ),
    },
    {
      key: 'val',
      header: 'Stock Value (SAR)',
      sortValue: (r) => r.stockValuation,
      render: (r) =>
        r.stockValuation > 0 ? (
          <span className="font-mono font-bold text-emerald-500">{formatSar(r.stockValuation)}</span>
        ) : (
          <span className="text-xs text-slate-400">No stock</span>
        ),
    },
    {
      key: 'assets',
      header: 'Assets',
      sortValue: (r) => r.assetCount,
      render: (r) => <span className="font-mono text-slate-500">{r.assetCount}</span>,
    },
    ...(canWriteAssets
      ? [
          {
            key: 'act',
            header: t('actions'),
            render: (r: SiteStatRow) => (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  openEditWh(r.wh);
                }}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-slate-100 dark:bg-white/5 hover:bg-orange-500/15 hover:text-orange-500 text-slate-600 dark:text-slate-300 text-[11px] font-semibold transition-colors"
                title="Project Overview & Edit"
              >
                <Edit3 size={12} /> Manage
              </button>
            ),
          },
        ]
      : []),
  ];

  const renderCard = ({
    wh,
    skuCount,
    stockValuation,
    lowStock,
    activeStockTransfers,
    assetCount,
  }: SiteStatRow) => {
    const isHub = wh.location_type === 'warehouse';
    return (
      <div
        key={wh.id}
        onClick={() => navigate(`/stores/warehouses/${wh.id}`)}
        className={`glass-panel p-4 cursor-pointer hover:border-orange-500/50 transition-all flex flex-col justify-between gap-3 group ${
          isHub ? 'border-orange-500/30 bg-orange-500/[0.02]' : ''
        } ${!wh.is_active ? 'opacity-60' : ''}`}
      >
        <div>
          <div className="flex items-center justify-between gap-2 mb-2">
            <div className="flex items-center gap-1.5">
              <span className="px-2 py-0.5 rounded font-mono text-xs font-bold bg-orange-500/15 text-orange-500 border border-orange-500/30">
                {wh.code}
              </span>
              {isScopedUser && (
                <span
                  className={`px-1.5 py-0.5 rounded text-[9px] font-bold uppercase ${
                    canAccessWarehouse(wh.id)
                      ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 border border-emerald-500/25'
                      : 'bg-slate-500/10 text-slate-400 border border-slate-500/20'
                  }`}
                >
                  {canAccessWarehouse(wh.id) ? 'Assigned' : 'View Only'}
                </span>
              )}
              {!wh.is_active && (
                <span className="px-1.5 py-0.5 rounded text-[9px] font-bold uppercase bg-slate-500/15 text-slate-500">
                  Inactive
                </span>
              )}
            </div>
            <div className="flex items-center gap-1">
              <span
                className={`text-[10px] uppercase font-bold tracking-wider px-2 py-0.5 rounded ${
                  isHub
                    ? 'bg-orange-500/15 text-orange-600 dark:text-orange-400 border border-orange-500/25'
                    : 'bg-slate-100 dark:bg-white/5 text-slate-500'
                }`}
              >
                {getRoleLabel(wh.location_type)}
              </span>
              {canWriteAssets && (
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    openEditWh(wh);
                  }}
                  className="p-1.5 rounded-md text-slate-400 hover:text-orange-500 hover:bg-orange-500/10 transition-colors"
                  title="Project Overview & Edit"
                  aria-label={`Overview and edit ${wh.code}`}
                >
                  <Edit3 size={13} />
                </button>
              )}
            </div>
          </div>

          <div className="flex items-start justify-between gap-2">
            <div>
              <h3 className="text-sm font-bold text-slate-900 dark:text-white group-hover:text-orange-500 transition-colors">
                {lang === 'ar' ? wh.name_ar : wh.name}
              </h3>
              <p className="text-[11px] text-slate-500 flex items-center gap-1 mt-0.5">
                <MapPin size={11} />
                <span>
                  {wh.city} • {wh.manager_name}
                </span>
              </p>
            </div>
            <ArrowRight
              size={14}
              className="text-slate-300 dark:text-slate-600 group-hover:text-orange-500 group-hover:translate-x-0.5 transition-all shrink-0 mt-1"
            />
          </div>
        </div>

        <div className="pt-3 border-t border-wms-border-subtle grid grid-cols-3 gap-2 text-center">
          <div>
            <div className="text-[10px] text-slate-500 flex items-center justify-center gap-1">
              <Boxes size={11} /> SKUs
            </div>
            <div className="text-sm font-extrabold font-display text-slate-900 dark:text-white">{skuCount}</div>
          </div>
          <div>
            <div className="text-[10px] text-slate-500 flex items-center justify-center gap-1">
              <ArrowLeftRight size={11} /> Transfers
            </div>
            <div className="text-sm font-extrabold font-display text-sky-500">{activeStockTransfers}</div>
          </div>
          <div>
            <div className="text-[10px] text-slate-500 flex items-center justify-center gap-1">
              <PackageOpen size={11} /> Low Stock
            </div>
            <div
              className={`text-sm font-extrabold font-display ${lowStock > 0 ? 'text-rose-500' : 'text-emerald-500'}`}
            >
              {lowStock}
            </div>
          </div>
        </div>

        <div className="flex items-center justify-between gap-2 pt-1">
          <span className="text-[10.5px] font-medium px-2 py-0.5 rounded bg-slate-100 dark:bg-white/5 text-slate-500">
            Assets: <strong className="font-mono text-slate-700 dark:text-slate-300">{assetCount}</strong>
          </span>
          {stockValuation > 0 ? (
            <span className="text-xs font-mono font-bold text-emerald-600 dark:text-emerald-400">
              {formatSar(stockValuation)}
            </span>
          ) : (
            <span className="text-[11px] font-medium text-slate-400">No stock</span>
          )}
        </div>
      </div>
    );
  };

  const editingSiteOverview = useMemo(() => {
    if (!editingWh) return null;
    const id = editingWh.id;
    const statRow = siteStats.find((s) => s.wh.id === id);
    const activeAssets = data.assets.filter((a) => a.warehouse_id === id && a.status !== 'DISPOSED').length;
    const openAssetTransfers = data.transfers.filter(
      (tr) =>
        (tr.status === 'requested' || tr.status === 'in_transit') &&
        (tr.from_warehouse_id === id || tr.to_warehouse_id === id)
    ).length;
    const openStockTransfers = (data.stockTransfers || []).filter(
      (tr) =>
        (tr.status === 'requested' || tr.status === 'in_transit') &&
        (tr.from_warehouse_id === id || tr.to_warehouse_id === id)
    ).length;
    const activeStockSkus = data.consumableStock.filter((s) => s.warehouse_id === id && s.qty_on_hand > 0).length;
    const openWos = data.maintenanceOrders.filter(
      (w) => w.warehouse_id === id && (w.status === 'open' || w.status === 'in_progress')
    ).length;
    const openMirs = data.mirs.filter(
      (m) => m.warehouse_id === id && (m.status === 'requested' || m.status === 'approved')
    ).length;
    const openAudits = (data.siteAudits || []).filter(
      (aud) => aud.warehouse_id === id && aud.status === 'in_progress'
    ).length;
    const custodians = new Set(
      data.assets
        .filter((a) => a.warehouse_id === id && a.status !== 'DISPOSED' && a.custodian_name)
        .map((a) => a.custodian_name as string)
    ).size;

    const blockers: string[] = [];
    if (activeAssets > 0) blockers.push(`${activeAssets} active asset(s)`);
    if (openAssetTransfers > 0) blockers.push(`${openAssetTransfers} open asset transfer(s)`);
    if (activeStockSkus > 0) blockers.push(`${activeStockSkus} stocked SKU(s)`);
    if (openWos > 0) blockers.push(`${openWos} open work order(s)`);
    if (openMirs > 0) blockers.push(`${openMirs} pending MIR(s)`);
    if (openAudits > 0) blockers.push(`${openAudits} in-progress audit(s)`);

    return {
      statRow,
      activeAssets,
      openAssetTransfers,
      openStockTransfers,
      openMirs,
      openWos,
      custodians,
      blockers,
      canDeactivate: blockers.length === 0,
    };
  }, [
    editingWh,
    siteStats,
    data.assets,
    data.transfers,
    data.stockTransfers,
    data.consumableStock,
    data.maintenanceOrders,
    data.mirs,
    data.siteAudits,
  ]);

  return (
    <div className="space-y-5">
      <PageHeader
        icon={WarehouseIcon}
        title={t('warehousesTitle')}
        subtitle={t('warehousesSubtitle')}
        badge={`${data.warehouses.filter((w) => w.is_active).length} ACTIVE LOCATIONS`}
        actions={
          <div className="flex items-center gap-2.5">
            {canWriteAssets && (
              <button type="button" onClick={openAddWh} className="glass-button">
                <Plus size={15} /> Add Location
              </button>
            )}
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => setViewMode('grid')}
                className={`fleet-filter-btn ${viewMode === 'grid' ? 'active' : ''}`}
              >
                <LayoutGrid size={13} /> Cards
              </button>
              <button
                type="button"
                onClick={() => setViewMode('table')}
                className={`fleet-filter-btn ${viewMode === 'table' ? 'active' : ''}`}
              >
                <List size={13} /> Table
              </button>
            </div>
          </div>
        }
      />

      {/* Location Role Filter Pills */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          {(
            [
              ...(isScopedUser ? [{ key: 'my_sites' as RoleFilter, label: `My Sites (${roleCounts.my_sites})` }] : []),
              { key: 'all', label: `All (${roleCounts.all})` },
              { key: 'warehouse', label: `Central Warehouses (${roleCounts.warehouse})` },
              { key: 'project_site', label: `Project Sites (${roleCounts.project_site})` },
              { key: 'facilities', label: `HQ & Facilities (${roleCounts.facilities})` },
            ] as { key: RoleFilter; label: string }[]
          ).map((pill) => (
            <button
              key={pill.key}
              type="button"
              onClick={() => setRoleFilter(pill.key)}
              className={`fleet-filter-btn ${roleFilter === pill.key ? 'active' : ''}`}
            >
              {pill.label}
            </button>
          ))}
        </div>
      </div>

      {viewMode === 'grid' ? (
        groupedSections ? (
          <div className="space-y-6">
            {groupedSections.map((sec) => {
              const SecIcon = sec.icon;
              return (
                <section key={sec.key} className="space-y-3">
                  <div className="flex items-center justify-between border-b border-wms-border-subtle pb-2">
                    <div className="flex items-center gap-2">
                      <SecIcon size={15} className="text-orange-500" />
                      <h2 className="text-xs font-extrabold uppercase tracking-wider text-slate-800 dark:text-slate-200">
                        {sec.title}
                      </h2>
                      <span className="text-[11px] text-slate-500 hidden sm:inline">• {sec.subtitle}</span>
                    </div>
                    <span className="text-[11px] font-mono font-bold text-slate-400">{sec.rows.length}</span>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
                    {sec.rows.map(renderCard)}
                  </div>
                </section>
              );
            })}
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
            {filteredStats.map(renderCard)}
          </div>
        )
      ) : (
        <DataTable
          data={filteredStats}
          columns={tableColumns}
          keyExtractor={(r) => r.wh.id}
          onRowClick={(r) => navigate(`/stores/warehouses/${r.wh.id}`)}
          pageSize={20}
        />
      )}

      <Modal
        open={whFormOpen}
        onClose={() => setWhFormOpen(false)}
        title={
          editingWh
            ? `${editingWh.code} — ${lang === 'ar' ? editingWh.name_ar : editingWh.name}`
            : 'Add Warehouse / Project Site'
        }
        maxWidthClass="max-w-2xl"
      >
        <div className="space-y-4 text-xs">
          {/* 2-Tab Bar when managing an existing site */}
          {editingWh && (
            <div className="flex items-center justify-between gap-2 border-b border-[var(--border-light)] pb-2.5">
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setModalTab('overview')}
                  className={`fleet-filter-btn ${modalTab === 'overview' ? 'active' : ''}`}
                >
                  <LayoutDashboard size={13} /> Overview
                </button>
                <button
                  type="button"
                  onClick={() => setModalTab('edit')}
                  className={`fleet-filter-btn ${modalTab === 'edit' ? 'active' : ''}`}
                >
                  <Sliders size={13} /> Edit & Status
                </button>
              </div>
              <div className="flex items-center gap-2">
                <span
                  className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold uppercase ${
                    editingWh.is_active
                      ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 border border-emerald-500/30'
                      : 'bg-slate-500/15 text-slate-500 border border-slate-500/25'
                  }`}
                >
                  {editingWh.is_active ? 'Active' : 'Inactive'}
                </span>
                <button
                  type="button"
                  onClick={() => {
                    setWhFormOpen(false);
                    navigate(`/stores/warehouses/${editingWh.id}`);
                  }}
                  className="inline-flex items-center gap-1 text-[11px] font-semibold text-orange-500 hover:underline"
                >
                  Open Full Site <ExternalLink size={12} />
                </button>
              </div>
            </div>
          )}

          {/* TAB 1: PROJECT / SITE OVERVIEW */}
          {editingWh && modalTab === 'overview' && editingSiteOverview && (
            <div className="space-y-4">
              {/* 4 Live KPI Tiles */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                <div className="p-3 rounded-xl border border-wms-border-subtle bg-slate-50/70 dark:bg-white/[0.03]">
                  <div className="text-[10px] uppercase font-bold text-slate-500">Fixed Assets</div>
                  <div className="text-lg font-extrabold font-display text-slate-900 dark:text-white mt-0.5">
                    {editingSiteOverview.activeAssets}
                  </div>
                  <div className="text-[10.5px] font-mono text-slate-500">
                    {formatSar(editingSiteOverview.statRow?.assetValuation || 0, true)}
                  </div>
                </div>
                <div className="p-3 rounded-xl border border-wms-border-subtle bg-slate-50/70 dark:bg-white/[0.03]">
                  <div className="text-[10px] uppercase font-bold text-slate-500">Consumables</div>
                  <div className="text-lg font-extrabold font-display text-emerald-600 dark:text-emerald-400 mt-0.5">
                    {editingSiteOverview.statRow?.skuCount || 0} <span className="text-[11px] font-normal text-slate-500">SKUs</span>
                  </div>
                  <div className="text-[10.5px] font-mono text-slate-500">
                    {formatSar(editingSiteOverview.statRow?.stockValuation || 0)}
                  </div>
                </div>
                <div className="p-3 rounded-xl border border-wms-border-subtle bg-slate-50/70 dark:bg-white/[0.03]">
                  <div className="text-[10px] uppercase font-bold text-slate-500">In-Flight Ops</div>
                  <div className="text-lg font-extrabold font-display text-sky-500 mt-0.5">
                    {editingSiteOverview.openAssetTransfers + editingSiteOverview.openStockTransfers}
                  </div>
                  <div className="text-[10.5px] text-slate-500">
                    Transfers • {editingSiteOverview.openMirs} MIR(s)
                  </div>
                </div>
                <div className="p-3 rounded-xl border border-wms-border-subtle bg-slate-50/70 dark:bg-white/[0.03]">
                  <div className="text-[10px] uppercase font-bold text-slate-500">Site Alerts</div>
                  <div
                    className={`text-lg font-extrabold font-display mt-0.5 ${
                      (editingSiteOverview.statRow?.lowStock || 0) + editingSiteOverview.openWos > 0
                        ? 'text-rose-500'
                        : 'text-emerald-500'
                    }`}
                  >
                    {(editingSiteOverview.statRow?.lowStock || 0) + editingSiteOverview.openWos}
                  </div>
                  <div className="text-[10.5px] text-slate-500">
                    {editingSiteOverview.statRow?.lowStock || 0} Low Stock • {editingSiteOverview.openWos} WO(s)
                  </div>
                </div>
              </div>

              {/* Project & Site Profile */}
              <div className="p-3.5 rounded-xl border border-wms-border-subtle bg-white dark:bg-white/[0.02] space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-extrabold uppercase tracking-wider text-slate-500">
                    Project & Site Profile
                  </span>
                  <span className="px-2 py-0.5 rounded text-[10px] font-bold uppercase bg-orange-500/15 text-orange-500">
                    {getRoleLabel(editingWh.location_type)}
                  </span>
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                  <div>
                    <div className="text-[10px] text-slate-500 uppercase font-semibold">Site Manager</div>
                    <div className="font-semibold text-slate-900 dark:text-white mt-0.5">{editingWh.manager_name}</div>
                  </div>
                  <div>
                    <div className="text-[10px] text-slate-500 uppercase font-semibold">City / Branch</div>
                    <div className="font-semibold text-slate-900 dark:text-white mt-0.5">
                      {editingWh.city}
                      {editingWh.branch && editingWh.branch.toLowerCase() !== editingWh.city.toLowerCase()
                        ? ` (${editingWh.branch})`
                        : ''}
                    </div>
                  </div>
                  <div>
                    <div className="text-[10px] text-slate-500 uppercase font-semibold flex items-center gap-1">
                      <Users size={11} /> Active Custodians
                    </div>
                    <div className="font-mono font-bold text-slate-900 dark:text-white mt-0.5">
                      {editingSiteOverview.custodians}
                    </div>
                  </div>
                  <div>
                    <div className="text-[10px] text-slate-500 uppercase font-semibold flex items-center gap-1">
                      <Briefcase size={11} /> Client
                    </div>
                    <div className="font-semibold text-slate-900 dark:text-white mt-0.5">
                      {editingWh.client_name || <span className="text-slate-400 font-normal">Not set</span>}
                    </div>
                  </div>
                  <div>
                    <div className="text-[10px] text-slate-500 uppercase font-semibold">Project Ref</div>
                    <div className="font-mono font-semibold text-slate-900 dark:text-white mt-0.5">
                      {editingWh.project_ref || <span className="text-slate-400 font-sans font-normal">Not set</span>}
                    </div>
                  </div>
                  <div>
                    <div className="text-[10px] text-slate-500 uppercase font-semibold flex items-center gap-1">
                      <Calendar size={11} /> Schedule
                    </div>
                    <div className="font-mono text-[11px] text-slate-900 dark:text-white mt-0.5">
                      {editingWh.start_date || editingWh.end_date ? (
                        `${editingWh.start_date || '—'} → ${editingWh.end_date || '—'}`
                      ) : (
                        <span className="text-slate-400 font-sans">Not scheduled</span>
                      )}
                    </div>
                  </div>
                </div>
                {editingWh.notes && (
                  <div className="pt-2 border-t border-wms-border-subtle">
                    <div className="text-[10px] text-slate-500 uppercase font-semibold mb-0.5">Site Notes</div>
                    <p className="text-slate-700 dark:text-slate-300 leading-relaxed">{editingWh.notes}</p>
                  </div>
                )}
              </div>

              <div className="flex items-center justify-between pt-2 border-t border-[var(--border-light)]">
                <button
                  type="button"
                  onClick={() => setWhFormOpen(false)}
                  className="glass-button-secondary"
                >
                  Close
                </button>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setModalTab('edit')}
                    className="glass-button"
                  >
                    <Edit3 size={14} /> Edit Details & Status
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* TAB 2: EDIT FORM & LIFECYCLE STATUS (or Add New Site) */}
          {(!editingWh || modalTab === 'edit') && (
            <form onSubmit={handleSaveWh} className="space-y-3.5">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="fleet-form-label">Code *</label>
                  <input
                    required
                    value={wCode}
                    onChange={(e) => setWCode(e.target.value)}
                    placeholder="e.g. WH-01"
                    className="glass-input w-full"
                  />
                </div>
                <div>
                  <label className="fleet-form-label">Location Type</label>
                  <select
                    value={wType}
                    onChange={(e) => setWType(e.target.value as LocationType)}
                    className="glass-select"
                  >
                    {LOCATION_TYPES.map((lt) => (
                      <option key={lt.value} value={lt.value}>
                        {lt.label}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="fleet-form-label">Name (English) *</label>
                  <input
                    required
                    value={wName}
                    onChange={(e) => setWName(e.target.value)}
                    className="glass-input w-full"
                  />
                </div>
                <div>
                  <label className="fleet-form-label">Name (Arabic)</label>
                  <input
                    value={wNameAr}
                    onChange={(e) => setWNameAr(e.target.value)}
                    className="glass-input w-full"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="fleet-form-label">Branch</label>
                  <input
                    value={wBranch}
                    onChange={(e) => setWBranch(e.target.value)}
                    placeholder="e.g. Riyadh"
                    className="glass-input w-full"
                  />
                </div>
                <div>
                  <label className="fleet-form-label">City</label>
                  <input
                    value={wCity}
                    onChange={(e) => setWCity(e.target.value)}
                    className="glass-input w-full"
                  />
                </div>
                <div>
                  <label className="fleet-form-label">Site Manager</label>
                  <input
                    value={wManager}
                    onChange={(e) => setWManager(e.target.value)}
                    className="glass-input w-full"
                  />
                </div>
              </div>

              {/* Project Metadata Fields */}
              <div className="pt-2 border-t border-wms-border-subtle space-y-3">
                <div className="text-[10.5px] font-bold uppercase tracking-wider text-slate-500">
                  Project Details (Optional)
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="fleet-form-label">Client Name</label>
                    <input
                      value={wClient}
                      onChange={(e) => setWClient(e.target.value)}
                      placeholder="e.g. Royal Commission / Diriyah"
                      className="glass-input w-full"
                    />
                  </div>
                  <div>
                    <label className="fleet-form-label">Project Ref / Contract #</label>
                    <input
                      value={wProjectRef}
                      onChange={(e) => setWProjectRef(e.target.value)}
                      placeholder="e.g. PRJ-2026-014"
                      className="glass-input w-full font-mono"
                    />
                  </div>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="fleet-form-label">Start Date</label>
                    <input
                      type="date"
                      value={wStartDate}
                      onChange={(e) => setWStartDate(e.target.value)}
                      className="glass-input w-full"
                    />
                  </div>
                  <div>
                    <label className="fleet-form-label">Target End Date</label>
                    <input
                      type="date"
                      value={wEndDate}
                      onChange={(e) => setWEndDate(e.target.value)}
                      className="glass-input w-full"
                    />
                  </div>
                </div>
                <div>
                  <label className="fleet-form-label">Site Notes</label>
                  <textarea
                    rows={2}
                    value={wNotes}
                    onChange={(e) => setWNotes(e.target.value)}
                    placeholder="Gate instructions, mobilizations, or key remarks..."
                    className="glass-input w-full resize-none"
                  />
                </div>
              </div>

              {/* Site Lifecycle / Status Control (Replaces old Power button) */}
              {editingWh && editingSiteOverview && (
                <div className="p-3.5 rounded-xl border border-wms-border-subtle bg-slate-50/70 dark:bg-white/[0.02] space-y-2">
                  <div className="flex items-center justify-between gap-3">
                    <div>
                      <div className="font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
                        <Power size={13} className={editingWh.is_active ? 'text-emerald-500' : 'text-slate-400'} />
                        Site Operational Status
                      </div>
                      <p className="text-[11px] text-slate-500 mt-0.5">
                        {editingWh.is_active
                          ? 'Active sites can receive stock, assets, and transfers.'
                          : 'This site is currently inactive and excluded from new operations.'}
                      </p>
                    </div>
                    <button
                      type="button"
                      disabled={editingWh.is_active && !editingSiteOverview.canDeactivate}
                      onClick={() => handleToggleActive(editingWh)}
                      className={`px-3 py-1.5 rounded-lg text-[11px] font-bold transition-colors shrink-0 disabled:opacity-40 disabled:cursor-not-allowed ${
                        editingWh.is_active
                          ? 'bg-rose-500/15 text-rose-600 dark:text-rose-400 hover:bg-rose-500/25 border border-rose-500/30'
                          : 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 hover:bg-emerald-500/25 border border-emerald-500/30'
                      }`}
                    >
                      {editingWh.is_active ? 'Deactivate Site' : 'Reactivate Site'}
                    </button>
                  </div>

                  {editingWh.is_active && !editingSiteOverview.canDeactivate && (
                    <div className="flex items-start gap-2 p-2.5 rounded-lg bg-amber-500/10 border border-amber-500/25 text-[11px] text-amber-700 dark:text-amber-300">
                      <AlertTriangle size={14} className="shrink-0 mt-0.5" />
                      <span>
                        <strong>Deactivation blocked:</strong> Clear or transfer{' '}
                        {editingSiteOverview.blockers.join(', ')} first.
                      </span>
                    </div>
                  )}

                  {editingWh.is_active && editingSiteOverview.canDeactivate && (
                    <div className="flex items-center gap-1.5 text-[11px] text-emerald-600 dark:text-emerald-400">
                      <CheckCircle2 size={13} />
                      <span>Site has no open obligations and can be safely deactivated.</span>
                    </div>
                  )}
                </div>
              )}

              <div className="flex justify-end gap-2.5 pt-3 border-t border-[var(--border-light)]">
                <button
                  type="button"
                  onClick={() => (editingWh ? setModalTab('overview') : setWhFormOpen(false))}
                  className="glass-button-secondary"
                >
                  {editingWh ? 'Back to Overview' : t('cancel')}
                </button>
                <button type="submit" className="glass-button">
                  {t('save')}
                </button>
              </div>
            </form>
          )}
        </div>
      </Modal>
    </div>
  );
};

export default WarehousesPage;
