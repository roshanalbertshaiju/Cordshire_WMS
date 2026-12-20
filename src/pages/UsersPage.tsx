import React, { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Search,
  SlidersHorizontal,
  Plus,
  User as UserIcon,
  Phone,
  Lock,
  Unlock,
  CheckCircle2,
  ShieldCheck,
  LogIn,
  RotateCcw,
  Trash2,
  UserCheck,
  Ban,
  ChevronDown,
  ChevronUp,
  X,
  Eye,
  PencilLine,
} from 'lucide-react';
import {
  useAuth,
  DemoUser,
  ROLE_LABELS,
  ROLE_ALLOWED_MODULES,
  getUserAllowedModules,
  UserRole,
} from '../context/AuthContext';
import { useAssetHub } from '../store/assetHubStore';
import { useLanguage } from '../context/LanguageContext';
import { useToast } from '../context/ToastContext';
import { APP_MODULES } from '../config/modules';
import { ConfirmDialog } from '../components/common/ConfirmDialog';

const ROLE_ORDER: { role: UserRole; label: string }[] = [
  { role: 'executive_director', label: 'Exec. Director' },
  { role: 'admin', label: 'Admin' },
  { role: 'warehouse_manager', label: 'Warehouse Mgr' },
  { role: 'storekeeper', label: 'Storekeeper' },
  { role: 'maintenance_tech', label: 'Maint. Tech' },
  { role: 'viewer', label: 'Viewer' },
];

export const UsersPage: React.FC = () => {
  const {
    users,
    currentUser,
    switchRole,
    addUser,
    updateUser,
    removeUser,
    resetUsers,
  } = useAuth();
  const { data, resetDemoData } = useAssetHub();
  const { lang, t } = useLanguage();
  const { showToast } = useToast();
  const navigate = useNavigate();

  const [search, setSearch] = useState('');
  const [showFilters, setShowFilters] = useState(false);
  const [roleFilter, setRoleFilter] = useState<'all' | UserRole>('all');
  const [statusFilter, setStatusFilter] = useState<'all' | 'active' | 'inactive'>('all');
  const [showMatrices, setShowMatrices] = useState(false);
  const [confirmReset, setConfirmReset] = useState(false);

  // Side Drawer state (matches SSC ERP Employee slide-over drawer)
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [drawerTab, setDrawerTab] = useState<'overview' | 'edit'>('overview');
  const [editingUser, setEditingUser] = useState<DemoUser | null>(null);
  const [fName, setFName] = useState('');
  const [fEmail, setFEmail] = useState('');
  const [fPhone, setFPhone] = useState('');
  const [fDept, setFDept] = useState('');
  const [fRole, setFRole] = useState<UserRole>('storekeeper');
  const [fAllSites, setFAllSites] = useState(false);
  const [fSiteIds, setFSiteIds] = useState<string[]>(['wh-tph', 'wh-glf']);
  const [fModules, setFModules] = useState<string[]>(ROLE_ALLOWED_MODULES.storekeeper);

  const hydrateFormFromUser = (u: DemoUser) => {
    setFName(u.fullName);
    setFEmail(u.email);
    setFPhone(u.phone || '');
    setFDept(u.department || '');
    setFRole(u.role);
    const isAll = u.authorizedWarehouseIds === 'ALL';
    setFAllSites(isAll);
    setFSiteIds(isAll ? [] : [...u.authorizedWarehouseIds]);
    setFModules([...getUserAllowedModules(u)]);
  };

  const openAddDrawer = () => {
    setEditingUser(null);
    setFName('');
    setFEmail('');
    setFPhone('+966 50 ');
    setFDept('Site Operations');
    setFRole('storekeeper');
    setFAllSites(false);
    setFSiteIds(['wh-tph']);
    setFModules([...ROLE_ALLOWED_MODULES.storekeeper]);
    setDrawerTab('edit');
    setDrawerOpen(true);
  };

  const openUserDrawer = (u: DemoUser, tab: 'overview' | 'edit' = 'overview') => {
    setEditingUser(u);
    hydrateFormFromUser(u);
    setDrawerTab(tab);
    setDrawerOpen(true);
  };

  const handleRoleSelectInModal = (nextRole: UserRole) => {
    setFRole(nextRole);
    setFModules([...ROLE_ALLOWED_MODULES[nextRole]]);
    if (nextRole === 'executive_director' || nextRole === 'admin' || nextRole === 'viewer') {
      setFAllSites(true);
    }
  };

  const toggleModuleInModal = (modId: string) => {
    setFModules((prev) =>
      prev.includes(modId) ? prev.filter((id) => id !== modId) : [...prev, modId]
    );
  };

  const toggleSiteInModal = (whId: string) => {
    setFSiteIds((prev) =>
      prev.includes(whId) ? prev.filter((id) => id !== whId) : [...prev, whId]
    );
  };

  const handleSaveUser = (e: React.FormEvent) => {
    e.preventDefault();
    if (!fName.trim() || !fEmail.trim()) return;

    const authorizedWarehouseIds: string[] | 'ALL' =
      fAllSites || fSiteIds.length === 0 ? 'ALL' : fSiteIds;
    const siteScope =
      authorizedWarehouseIds === 'ALL'
        ? fRole === 'viewer'
          ? 'Read-Only'
          : 'All Sites'
        : authorizedWarehouseIds
            .map((id) => data.warehouses.find((w) => w.id === id)?.code || id)
            .join(', ');

    if (editingUser) {
      updateUser(editingUser.id, {
        fullName: fName.trim(),
        email: fEmail.trim(),
        phone: fPhone.trim() || undefined,
        department: fDept.trim() || undefined,
        role: fRole,
        siteScope,
        authorizedWarehouseIds,
        allowedModules: fModules,
      });
      setEditingUser((prev) =>
        prev
          ? {
              ...prev,
              fullName: fName.trim(),
              email: fEmail.trim(),
              phone: fPhone.trim() || undefined,
              department: fDept.trim() || undefined,
              role: fRole,
              siteScope,
              authorizedWarehouseIds,
              allowedModules: fModules,
            }
          : prev
      );
      showToast({
        type: 'success',
        title: `Updated ${fName.trim()}`,
        message: `${fModules.length}/${APP_MODULES.length} modules unlocked`,
      });
      setDrawerTab('overview');
    } else {
      addUser({
        fullName: fName.trim(),
        fullNameAr: fName.trim(),
        email: fEmail.trim(),
        phone: fPhone.trim() || undefined,
        department: fDept.trim() || undefined,
        role: fRole,
        siteScope,
        authorizedWarehouseIds,
        allowedModules: fModules,
        status: 'active',
      });
      showToast({
        type: 'success',
        title: `Added ${fName.trim()}`,
        message: `Assigned ${ROLE_LABELS[fRole][lang]} (${fModules.length}/${APP_MODULES.length} modules)`,
      });
      setDrawerOpen(false);
    }
  };

  const handleSwitch = (u: DemoUser) => {
    switchRole(u.id);
    const modCount = getUserAllowedModules(u).length;
    showToast({
      type: 'success',
      title: `Switched to ${ROLE_LABELS[u.role][lang]}`,
      message: `${lang === 'ar' ? u.fullNameAr : u.fullName} — ${modCount}/${APP_MODULES.length} modules unlocked`,
    });
  };

  const activeUserCount = useMemo(
    () => users.filter((u) => u.status !== 'inactive').length,
    [users]
  );

  const filteredUsers = useMemo(() => {
    const q = search.trim().toLowerCase();
    return users.filter((u) => {
      if (roleFilter !== 'all' && u.role !== roleFilter) return false;
      const st = u.status || 'active';
      if (statusFilter !== 'all' && st !== statusFilter) return false;
      if (!q) return true;
      return (
        u.fullName.toLowerCase().includes(q) ||
        u.fullNameAr.toLowerCase().includes(q) ||
        u.email.toLowerCase().includes(q) ||
        (u.employeeNo || '').toLowerCase().includes(q) ||
        (u.department || '').toLowerCase().includes(q) ||
        ROLE_LABELS[u.role].en.toLowerCase().includes(q) ||
        u.siteScope.toLowerCase().includes(q)
      );
    });
  }, [users, search, roleFilter, statusFilter]);

  const permissions = [
    {
      feature: 'View Dashboard, Register & Reports',
      values: { executive_director: true, admin: true, warehouse_manager: true, storekeeper: true, maintenance_tech: true, viewer: true },
    },
    {
      feature: 'Add / Edit Fixed Assets, Warehouses & Excel Import',
      values: { executive_director: true, admin: true, warehouse_manager: true, storekeeper: false, maintenance_tech: false, viewer: false },
    },
    {
      feature: 'Dispatch & Receive Site Transfers & Site Audits',
      note: 'Storekeeper restricted to assigned sites only',
      values: { executive_director: true, admin: true, warehouse_manager: true, storekeeper: 'Scoped', maintenance_tech: false, viewer: false },
    },
    {
      feature: 'Record Handover, Digital Sign-Off & Clearance',
      values: { executive_director: true, admin: true, warehouse_manager: true, storekeeper: true, maintenance_tech: false, viewer: false },
    },
    {
      feature: 'Manage CMMS Work Orders, Fleet Logs & Compliance',
      values: { executive_director: true, admin: true, warehouse_manager: true, storekeeper: false, maintenance_tech: true, viewer: false },
    },
    {
      feature: 'Post GRN, Issue MIR, Stock Counts & Suppliers',
      note: 'Storekeeper restricted to assigned sites only',
      values: { executive_director: true, admin: true, warehouse_manager: true, storekeeper: 'Scoped', maintenance_tech: false, viewer: false },
    },
    {
      feature: 'Approve / Reject Requests, Reverse GRN & Return MIR',
      note: 'Maker-Checker enforced for Warehouse Manager',
      values: { executive_director: true, admin: true, warehouse_manager: true, storekeeper: false, maintenance_tech: false, viewer: false },
    },
    {
      feature: 'Run Fleet Depreciation & Disposal (Finance Tier)',
      values: { executive_director: true, admin: true, warehouse_manager: false, storekeeper: false, maintenance_tech: false, viewer: false },
    },
    {
      feature: 'Manage Governance & Approval Thresholds',
      values: { executive_director: true, admin: true, warehouse_manager: false, storekeeper: false, maintenance_tech: false, viewer: false },
    },
  ];

  return (
    <div className="flex flex-col gap-6 sm:gap-7">
      {/* SSC Page Header */}
      <div>
        <h2
          className="font-display font-bold tracking-[-0.01em] text-[var(--text-primary)] m-0"
          style={{ fontSize: 22 }}
        >
          Users
        </h2>
        <p className="text-[13px] text-[var(--text-secondary)] mt-1 m-0">
          {activeUserCount} active users.
        </p>
      </div>

      {/* SSC Directory Container Card */}
      <div className="glass-panel rounded-[12px]" style={{ padding: 24 }}>
        {/* Toolbar */}
        <div
          className="flex items-center justify-between gap-3 flex-wrap"
          style={{ marginBottom: 20 }}
        >
          <div className="flex items-center gap-2 flex-1 min-w-[240px] max-w-[480px]">
            <div className="relative flex-1">
              <Search
                size={15}
                strokeWidth={2}
                className="absolute start-3 top-1/2 -translate-y-1/2 text-[var(--text-muted)] pointer-events-none"
              />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search users by name, email, department, site..."
                className="glass-input w-full text-[13px]"
                style={{ paddingLeft: 36, paddingRight: 12, height: 38, borderRadius: 8 }}
              />
            </div>
            <button
              type="button"
              onClick={() => setShowFilters((v) => !v)}
              title="Filter & Sort Users"
              aria-label="Filter and sort users"
              className={`shrink-0 inline-flex items-center justify-center rounded-[8px] border transition-colors ${
                showFilters || roleFilter !== 'all' || statusFilter !== 'all'
                  ? 'border-[var(--accent-orange)] bg-orange-500/10 text-[var(--accent-orange)]'
                  : 'border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:border-[var(--accent-orange)] hover:text-[var(--accent-orange)]'
              }`}
              style={{ width: 38, height: 38 }}
            >
              <SlidersHorizontal size={16} strokeWidth={2} />
            </button>
          </div>

          <div className="flex items-center gap-2.5 ms-auto flex-wrap">
            <button
              type="button"
              onClick={openAddDrawer}
              className="glass-button font-display font-semibold text-[13px]"
              style={{ height: 36, padding: '0 20px', borderRadius: 8 }}
            >
              <Plus size={14} strokeWidth={2.5} />
              <span>Add User</span>
            </button>
          </div>
        </div>

        {/* Collapsible Filter Strip */}
        {showFilters && (
          <div className="mb-4 p-3 rounded-[8px] border border-[var(--border-light)] bg-[var(--bg-deep)] flex flex-wrap items-center gap-3 text-xs">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-[10.5px] font-bold uppercase tracking-wider text-[var(--text-muted)] me-1">
                Role:
              </span>
              <button
                type="button"
                onClick={() => setRoleFilter('all')}
                className={`fleet-filter-btn ${roleFilter === 'all' ? 'active' : ''}`}
              >
                All ({users.length})
              </button>
              {ROLE_ORDER.map(({ role, label }) => (
                <button
                  key={role}
                  type="button"
                  onClick={() => setRoleFilter(role)}
                  className={`fleet-filter-btn ${roleFilter === role ? 'active' : ''}`}
                >
                  {label}
                </button>
              ))}
            </div>
            <div className="flex items-center gap-1.5 ms-auto">
              <span className="text-[10.5px] font-bold uppercase tracking-wider text-[var(--text-muted)] me-1">
                Status:
              </span>
              {(['all', 'active', 'inactive'] as const).map((st) => (
                <button
                  key={st}
                  type="button"
                  onClick={() => setStatusFilter(st)}
                  className={`fleet-filter-btn capitalize ${statusFilter === st ? 'active' : ''}`}
                >
                  {st}
                </button>
              ))}
            </div>
          </div>
        )}

        {/* Directory Table (matches SSC Employee Directory measurements) */}
        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-start">
            <thead>
              <tr className="border-b border-[var(--border-light)] bg-[#f8fafc] dark:bg-white/[0.02]">
                <th className="py-3 px-4 text-start text-[11px] font-semibold uppercase tracking-[0.05em] text-[#475569] dark:text-slate-400">
                  User
                </th>
                <th className="py-3 px-4 text-start text-[11px] font-semibold uppercase tracking-[0.05em] text-[#475569] dark:text-slate-400">
                  Scope
                </th>
                <th className="py-3 px-4 text-start text-[11px] font-semibold uppercase tracking-[0.05em] text-[#475569] dark:text-slate-400">
                  Designation
                </th>
                <th className="py-3 px-4 text-start text-[11px] font-semibold uppercase tracking-[0.05em] text-[#475569] dark:text-slate-400">
                  Contact
                </th>
                <th className="py-3 px-4 text-start text-[11px] font-semibold uppercase tracking-[0.05em] text-[#475569] dark:text-slate-400">
                  Assigned Sites
                </th>
                <th className="py-3 px-4 text-start text-[11px] font-semibold uppercase tracking-[0.05em] text-[#475569] dark:text-slate-400">
                  Modules
                </th>
                <th className="py-3 px-4 text-start text-[11px] font-semibold uppercase tracking-[0.05em] text-[#475569] dark:text-slate-400">
                  Access
                </th>
              </tr>
            </thead>
            <tbody>
              {filteredUsers.map((u) => {
                const isCurrent = u.id === currentUser.id;
                const isSuspended = u.status === 'inactive';
                const allowedMods = getUserAllowedModules(u);
                const allowedWarehouseIds =
                  u.authorizedWarehouseIds === 'ALL' ? null : u.authorizedWarehouseIds;
                const isAllSites = allowedWarehouseIds === null;
                const siteCodes = isAllSites
                  ? `${data.warehouses.length} Sites`
                  : allowedWarehouseIds
                      .map((id) => data.warehouses.find((w) => w.id === id)?.code || id)
                      .join(', ');

                // SSC micro-badge styling (matches EXPIRED / WARNING / VALID pills)
                const modBadge = isSuspended
                  ? {
                      text: 'SUSPENDED',
                      style: {
                        background: 'rgba(239, 68, 68, 0.1)',
                        color: 'rgb(239, 68, 68)',
                        border: '1px solid rgba(239, 68, 68, 0.3)',
                      },
                    }
                  : allowedMods.length === APP_MODULES.length
                  ? {
                      text: 'FULL ACCESS',
                      style: {
                        background: 'rgba(16, 185, 129, 0.1)',
                        color: 'rgb(16, 185, 129)',
                        border: '1px solid rgba(16, 185, 129, 0.3)',
                      },
                    }
                  : allowedMods.length >= 4
                  ? {
                      text: 'PARTIAL',
                      style: {
                        background: 'rgba(59, 130, 246, 0.1)',
                        color: 'rgb(59, 130, 246)',
                        border: '1px solid rgba(59, 130, 246, 0.3)',
                      },
                    }
                  : allowedMods.length > 0
                  ? {
                      text: 'SCOPED',
                      style: {
                        background: 'rgba(245, 158, 11, 0.1)',
                        color: 'rgb(245, 158, 11)',
                        border: '1px solid rgba(245, 158, 11, 0.3)',
                      },
                    }
                  : {
                      text: 'LOCKED',
                      style: {
                        background: 'rgba(239, 68, 68, 0.1)',
                        color: 'rgb(239, 68, 68)',
                        border: '1px solid rgba(239, 68, 68, 0.3)',
                      },
                    };

                const accessSummary = isSuspended
                  ? '—'
                  : u.role === 'executive_director' || u.role === 'admin'
                  ? 'Full'
                  : u.role === 'viewer'
                  ? 'Read-Only'
                  : isAllSites
                  ? 'Write'
                  : `${allowedWarehouseIds.length} Sites`;

                return (
                  <tr
                    key={u.id}
                    onClick={() => openUserDrawer(u, 'overview')}
                    className={`cursor-pointer border-b border-[#f1f5f9] dark:border-white/[0.05] transition-colors duration-200 hover:bg-[#f8fafc] dark:hover:bg-white/[0.03] ${
                      isCurrent ? 'bg-orange-500/[0.04]' : ''
                    }`}
                  >
                    {/* USER (32×32 circular avatar + Name + #EMP badge + ROLE + email) */}
                    <td className="p-4 text-[13px] align-middle">
                      <div className="flex items-center gap-3 min-w-[240px]">
                        <div
                          className={`w-8 h-8 rounded-full flex items-center justify-center shrink-0 ${
                            isCurrent
                              ? 'bg-[#f97316] text-white'
                              : 'bg-[#1f2937] text-[#94a3b8]'
                          }`}
                        >
                          <UserIcon size={16} />
                        </div>
                        <div className="min-w-0">
                          <div className="flex items-center gap-2 flex-wrap leading-snug">
                            <span className="font-semibold text-[13px] text-[var(--text-primary)]">
                              {lang === 'ar' ? u.fullNameAr : u.fullName}
                            </span>
                            {u.employeeNo && (
                              <span
                                className="font-mono font-bold text-[10px] tracking-[0.04em] rounded-[4px]"
                                style={{
                                  padding: '1px 6px',
                                  background: 'rgba(6, 182, 212, 0.06)',
                                  color: 'var(--accent-cyan)',
                                  border: '1px solid rgba(6, 182, 212, 0.25)',
                                }}
                              >
                                #{u.employeeNo}
                              </span>
                            )}
                            <span className="text-[10px] font-semibold uppercase tracking-[0.03em] text-[var(--text-secondary)]">
                              {ROLE_LABELS[u.role][lang]}
                            </span>
                            {isCurrent && (
                              <span className="inline-flex items-center gap-0.5 text-[9px] font-bold uppercase text-emerald-500">
                                <CheckCircle2 size={10} /> Active
                              </span>
                            )}
                          </div>
                          <p className="text-[11px] text-[var(--text-muted)] m-0 truncate">
                            {u.email}
                          </p>
                        </div>
                      </div>
                    </td>

                    {/* SCOPE (plain uppercase bold like EXPAT/SAUDI) */}
                    <td className="p-4 align-middle whitespace-nowrap">
                      <span className="text-[11px] font-bold uppercase text-[var(--text-secondary)]">
                        {isAllSites ? 'ALL SITES' : 'SCOPED'}
                      </span>
                    </td>

                    {/* DESIGNATION / DEPT (2-line stack) */}
                    <td className="p-4 align-middle whitespace-nowrap">
                      <p className="text-[13px] font-medium text-[var(--text-primary)] m-0">
                        {ROLE_LABELS[u.role][lang]}
                      </p>
                      <p className="text-[11px] text-[var(--text-muted)] m-0">
                        {u.department || u.siteScope}
                      </p>
                    </td>

                    {/* CONTACT (name/label + cyan mono phone link) */}
                    <td className="p-4 align-middle whitespace-nowrap">
                      {u.phone ? (
                        <div>
                          <p className="text-[13px] font-semibold text-[var(--text-primary)] m-0">
                            {isCurrent ? 'Current' : 'Direct'}
                          </p>
                          <a
                            href={`tel:${u.phone.replace(/\s+/g, '')}`}
                            className="inline-flex items-center gap-1 text-[11px] font-mono no-underline mt-0.5"
                            style={{ color: 'var(--accent-cyan)' }}
                          >
                            <Phone size={11} strokeWidth={2} />
                            <span>{u.phone}</span>
                          </a>
                        </div>
                      ) : (
                        <span className="text-[12px] text-[var(--text-muted)]">Not Set</span>
                      )}
                    </td>

                    {/* ASSIGNED SITES (mono like Iqama/National ID) */}
                    <td className="p-4 align-middle whitespace-nowrap font-mono text-[13px] text-[var(--text-secondary)]">
                      {siteCodes}
                    </td>

                    {/* MODULES (date-style count + micro-badge like VALID/WARNING/EXPIRED) */}
                    <td className="p-4 align-middle whitespace-nowrap">
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          openUserDrawer(u, 'edit');
                        }}
                        className="text-start group cursor-pointer bg-transparent border-0 p-0"
                        title="Click to lock / unlock modules"
                      >
                        <p className="text-[12px] font-mono text-[var(--text-primary)] group-hover:text-[var(--accent-orange)] m-0 transition-colors">
                          {allowedMods.length}/{APP_MODULES.length} Modules
                        </p>
                        <span
                          className="inline-block text-[9px] font-bold uppercase rounded-[3px] mt-0.5"
                          style={{ padding: '1px 5px', ...modBadge.style }}
                        >
                          {modBadge.text}
                        </span>
                      </button>
                    </td>

                    {/* ACCESS (bold 13px like Salary column) */}
                    <td className="p-4 align-middle whitespace-nowrap text-[13px] font-bold text-[var(--text-primary)]">
                      {accessSummary}
                    </td>
                  </tr>
                );
              })}

              {filteredUsers.length === 0 && (
                <tr>
                  <td colSpan={7} className="py-10 text-center text-[var(--text-muted)] text-[13px]">
                    No users match your search or filter.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Subtle Demo Utility Strip (outside main table card, matching SSC clean table) */}
      <div className="flex flex-wrap items-center justify-between gap-2 px-1 text-[11px] text-[var(--text-muted)]">
        <span>
          Active session: <strong className="text-[var(--text-primary)]">{currentUser.fullName}</strong> (
          {ROLE_LABELS[currentUser.role][lang]})
        </span>
        <div className="flex flex-wrap items-center gap-4">
          <button
            type="button"
            onClick={() => setShowMatrices((v) => !v)}
            className="inline-flex items-center gap-1 font-semibold text-[var(--accent-orange)] hover:underline"
          >
            <ShieldCheck size={13} />
            <span>{showMatrices ? 'Hide RBAC Matrix' : 'View RBAC Matrix'}</span>
            {showMatrices ? <ChevronUp size={13} /> : <ChevronDown size={13} />}
          </button>
          <button
            type="button"
            onClick={() => navigate('/login')}
            className="inline-flex items-center gap-1 font-semibold hover:text-[var(--accent-orange)]"
          >
            <LogIn size={12} /> Preview Login
          </button>
          <button
            type="button"
            onClick={() => setConfirmReset(true)}
            className="inline-flex items-center gap-1 font-semibold text-rose-500 hover:underline"
          >
            <RotateCcw size={12} /> Reset Demo Data
          </button>
        </div>
      </div>

      {/* Expandable RBAC Matrices (Module Locks + Capabilities) */}
      {showMatrices && (
        <div className="space-y-4">
          <div className="glass-panel rounded-[12px] p-5 overflow-x-auto">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-1 mb-3">
              <h3 className="text-sm font-bold m-0">Default Module Access by Role (Lock / Unlock)</h3>
              <span className="text-[11px] text-[var(--text-muted)]">
                Per-user overrides can be edited from the directory above
              </span>
            </div>
            <table className="w-full text-xs text-start border-collapse">
              <thead>
                <tr className="border-b border-[var(--border-light)] text-[10.5px] uppercase text-[var(--text-muted)]">
                  <th className="py-2.5 pe-3 text-start">Module</th>
                  {ROLE_ORDER.map(({ role, label }) => {
                    const isActive = currentUser.role === role;
                    return (
                      <th
                        key={role}
                        className={`py-2.5 px-2 text-center rounded-t-lg ${
                          isActive ? 'bg-orange-500/10 text-[var(--accent-orange)] font-extrabold' : ''
                        }`}
                      >
                        {label}
                      </th>
                    );
                  })}
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border-light)]">
                {APP_MODULES.map((mod) => (
                  <tr key={mod.id}>
                    <td className="py-2.5 pe-3 font-semibold text-[var(--text-primary)]">
                      {t(mod.labelKey)}
                    </td>
                    {ROLE_ORDER.map(({ role }) => {
                      const unlocked = ROLE_ALLOWED_MODULES[role].includes(mod.id);
                      const isActive = currentUser.role === role;
                      return (
                        <td
                          key={role}
                          className={`py-2.5 px-2 text-center font-mono ${isActive ? 'bg-orange-500/5' : ''}`}
                        >
                          {unlocked ? (
                            <span className="inline-block px-1.5 py-0.5 rounded bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 text-[10px] font-semibold">
                              Unlocked
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-slate-200/70 dark:bg-white/5 text-slate-500 text-[10px] font-semibold">
                              <Lock size={9} /> Locked
                            </span>
                          )}
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="glass-panel rounded-[12px] p-5 overflow-x-auto">
            <h3 className="text-sm font-bold mb-3 mt-0">Action Capabilities Matrix</h3>
            <table className="w-full text-xs text-start border-collapse">
              <thead>
                <tr className="border-b border-[var(--border-light)] text-[10.5px] uppercase text-[var(--text-muted)]">
                  <th className="py-2.5 pe-3 text-start">Capability</th>
                  {ROLE_ORDER.map(({ role, label }) => {
                    const isActive = currentUser.role === role;
                    return (
                      <th
                        key={role}
                        className={`py-2.5 px-2 text-center rounded-t-lg ${
                          isActive ? 'bg-orange-500/10 text-[var(--accent-orange)] font-extrabold' : ''
                        }`}
                      >
                        {label}
                      </th>
                    );
                  })}
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border-light)]">
                {permissions.map((p) => (
                  <tr key={p.feature}>
                    <td className="py-2.5 pe-3">
                      <div className="font-semibold text-[var(--text-primary)]">{p.feature}</div>
                      {p.note && <div className="text-[10px] text-[var(--text-muted)] mt-0.5">{p.note}</div>}
                    </td>
                    {ROLE_ORDER.map(({ role }) => {
                      const val = p.values[role];
                      const isActive = currentUser.role === role;
                      return (
                        <td
                          key={role}
                          className={`py-2.5 px-2 text-center font-mono ${isActive ? 'bg-orange-500/5' : ''}`}
                        >
                          {typeof val === 'string' ? (
                            <span className="inline-block px-1.5 py-0.5 rounded bg-sky-500/15 text-sky-600 dark:text-sky-400 text-[10px] font-semibold">
                              {val}
                            </span>
                          ) : val ? (
                            <span className="text-emerald-500 font-bold">✓</span>
                          ) : (
                            <span className="text-slate-400">—</span>
                          )}
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Slide-Over Side Drawer (matches SSC ERP Employee Drawer) */}
      {drawerOpen && (
        <div className="fixed inset-0 z-50 flex justify-end">
          {/* Backdrop */}
          <div
            className="fixed inset-0 bg-black/40 backdrop-blur-[2px]"
            onClick={() => setDrawerOpen(false)}
          />

          {/* Drawer Panel */}
          <aside className="relative z-10 w-full max-w-[560px] h-full bg-[var(--bg-surface)] border-s border-[var(--border-light)] shadow-2xl flex flex-col">
            {/* Drawer Header */}
            <div className="flex items-start justify-between gap-3 px-6 pt-5 pb-4 shrink-0">
              <div className="flex items-center gap-3.5 min-w-0">
                <div className="relative w-12 h-12 rounded-xl bg-[#1f2937] text-[#94a3b8] flex items-center justify-center shrink-0">
                  <UserIcon size={24} />
                  {editingUser && (
                    <span
                      className={`absolute -bottom-1 -end-1 w-4 h-4 rounded-full border-2 border-[var(--bg-surface)] ${
                        editingUser.status === 'inactive' ? 'bg-rose-500' : 'bg-[#f97316]'
                      }`}
                    />
                  )}
                </div>
                <div className="min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <h3 className="text-[17px] font-bold text-[var(--text-primary)] m-0 truncate font-display">
                      {editingUser ? editingUser.fullName : 'Add New User'}
                    </h3>
                    {editingUser && (
                      <span className="px-2 py-0.5 rounded bg-slate-100 dark:bg-white/10 border border-[var(--border-light)] text-[9.5px] font-bold uppercase tracking-[0.04em] text-[var(--text-secondary)]">
                        {editingUser.authorizedWarehouseIds === 'ALL' ? 'ALL SITES' : 'SCOPED'}
                      </span>
                    )}
                  </div>
                  <p className="text-[12px] text-[var(--text-muted)] m-0 mt-0.5 truncate">
                    {editingUser
                      ? editingUser.email
                      : 'Assign an RBAC role, unlocked modules, and site scope.'}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setDrawerOpen(false)}
                aria-label="Close drawer"
                className="w-8 h-8 rounded-lg flex items-center justify-center text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-slate-100 dark:hover:bg-white/10 shrink-0 transition-colors"
              >
                <X size={18} />
              </button>
            </div>

            {/* Sub-Tabs Row (Overview / Edit Access) */}
            {editingUser && (
              <div className="flex items-center gap-2 px-6 border-b border-[var(--border-light)] shrink-0">
                <button
                  type="button"
                  onClick={() => setDrawerTab('overview')}
                  className={`inline-flex items-center gap-1.5 px-3 py-2.5 text-[12.5px] font-semibold border-b-2 -mb-px transition-colors ${
                    drawerTab === 'overview'
                      ? 'border-[var(--accent-orange)] text-[var(--text-primary)]'
                      : 'border-transparent text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  <Eye size={14} />
                  <span>Overview</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    hydrateFormFromUser(editingUser);
                    setDrawerTab('edit');
                  }}
                  className={`inline-flex items-center gap-1.5 px-3 py-2.5 text-[12.5px] font-semibold border-b-2 -mb-px transition-colors ${
                    drawerTab === 'edit'
                      ? 'border-[var(--accent-orange)] text-[var(--text-primary)]'
                      : 'border-transparent text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  <PencilLine size={14} />
                  <span>Edit Profile &amp; RBAC</span>
                </button>
              </div>
            )}

            {/* Scrollable Body */}
            <div className="flex-1 overflow-y-auto px-6 py-5 space-y-5">
              {editingUser && drawerTab === 'overview' ? (
                <>
                  {/* Section 1: Basic Information */}
                  <div className="space-y-3">
                    <div className="text-[11px] font-bold uppercase tracking-[0.05em] text-[var(--text-primary)]">
                      1. Basic Information &amp; Role Alignment
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div className="rounded-[10px] border border-[var(--border-light)] bg-[var(--bg-deep)]/50 px-3.5 py-2.5">
                        <div className="text-[9.5px] font-bold uppercase tracking-[0.05em] text-[var(--text-muted)]">
                          Full Name
                        </div>
                        <div className="text-[13px] font-semibold text-[var(--text-primary)] mt-1">
                          {editingUser.fullName}
                        </div>
                      </div>
                      <div className="rounded-[10px] border border-[var(--border-light)] bg-[var(--bg-deep)]/50 px-3.5 py-2.5">
                        <div className="text-[9.5px] font-bold uppercase tracking-[0.05em] text-[var(--text-muted)]">
                          Employee ID
                        </div>
                        <div
                          className="text-[13px] font-semibold font-mono mt-1"
                          style={{ color: editingUser.employeeNo ? 'var(--accent-cyan)' : 'var(--text-muted)' }}
                        >
                          {editingUser.employeeNo ? `#${editingUser.employeeNo}` : 'Not Set'}
                        </div>
                      </div>
                      <div className="rounded-[10px] border border-[var(--border-light)] bg-[var(--bg-deep)]/50 px-3.5 py-2.5">
                        <div className="text-[9.5px] font-bold uppercase tracking-[0.05em] text-[var(--text-muted)]">
                          System Role
                        </div>
                        <div
                          className="text-[13px] font-semibold mt-1"
                          style={{ color: 'var(--accent-orange)' }}
                        >
                          {ROLE_LABELS[editingUser.role].en}
                        </div>
                      </div>
                      <div className="rounded-[10px] border border-[var(--border-light)] bg-[var(--bg-deep)]/50 px-3.5 py-2.5">
                        <div className="text-[9.5px] font-bold uppercase tracking-[0.05em] text-[var(--text-muted)]">
                          Department
                        </div>
                        <div className="text-[13px] font-semibold text-[var(--text-primary)] mt-1">
                          {editingUser.department || 'Not Set'}
                        </div>
                      </div>
                      <div className="rounded-[10px] border border-[var(--border-light)] bg-[var(--bg-deep)]/50 px-3.5 py-2.5">
                        <div className="text-[9.5px] font-bold uppercase tracking-[0.05em] text-[var(--text-muted)]">
                          Contact Phone
                        </div>
                        <div className="text-[13px] font-semibold font-mono text-[var(--text-primary)] mt-1">
                          {editingUser.phone || 'N/A'}
                        </div>
                      </div>
                      <div className="rounded-[10px] border border-[var(--border-light)] bg-[var(--bg-deep)]/50 px-3.5 py-2.5">
                        <div className="text-[9.5px] font-bold uppercase tracking-[0.05em] text-[var(--text-muted)]">
                          Work Site Location
                        </div>
                        <div className="text-[13px] font-semibold text-[var(--text-primary)] mt-1">
                          {editingUser.authorizedWarehouseIds === 'ALL'
                            ? `All ${data.warehouses.length} Sites`
                            : editingUser.authorizedWarehouseIds
                                .map((id) => data.warehouses.find((w) => w.id === id)?.code || id)
                                .join(', ')}
                        </div>
                      </div>
                      <div className="rounded-[10px] border border-[var(--border-light)] bg-[var(--bg-deep)]/50 px-3.5 py-2.5">
                        <div className="text-[9.5px] font-bold uppercase tracking-[0.05em] text-[var(--text-muted)]">
                          Access Status
                        </div>
                        <div
                          className={`text-[13px] font-semibold mt-1 ${
                            editingUser.status === 'inactive'
                              ? 'text-rose-500'
                              : editingUser.role === 'viewer'
                              ? 'text-amber-500'
                              : 'text-emerald-600 dark:text-emerald-400'
                          }`}
                        >
                          {editingUser.status === 'inactive'
                            ? 'Suspended'
                            : editingUser.role === 'viewer'
                            ? 'Read-Only Auditor'
                            : 'Active & Authorized'}
                        </div>
                      </div>
                      <div className="rounded-[10px] border border-[var(--border-light)] bg-[var(--bg-deep)]/50 px-3.5 py-2.5">
                        <div className="text-[9.5px] font-bold uppercase tracking-[0.05em] text-[var(--text-muted)]">
                          Unlocked Modules
                        </div>
                        <div className="text-[13px] font-semibold font-mono text-[var(--text-primary)] mt-1">
                          {getUserAllowedModules(editingUser).length} / {APP_MODULES.length} Modules
                        </div>
                      </div>
                    </div>
                  </div>

                  {/* Section 2: Module Access Snapshot */}
                  <div className="space-y-3">
                    <div className="text-[11px] font-bold uppercase tracking-[0.05em] text-[var(--text-primary)]">
                      2. Module Access (RBAC Lock Status)
                    </div>
                    <div className="grid grid-cols-2 gap-2.5">
                      {APP_MODULES.map((mod) => {
                        const unlocked = getUserAllowedModules(editingUser).includes(mod.id);
                        return (
                          <div
                            key={mod.id}
                            className={`flex items-center justify-between gap-2 px-3 py-2.5 rounded-[10px] border text-xs ${
                              unlocked
                                ? 'border-emerald-500/30 bg-emerald-500/8 text-emerald-700 dark:text-emerald-300'
                                : 'border-[var(--border-light)] bg-[var(--bg-deep)]/50 text-[var(--text-muted)]'
                            }`}
                          >
                            <span className="font-semibold truncate">{t(mod.labelKey)}</span>
                            {unlocked ? (
                              <span className="inline-flex items-center gap-1 text-[10px] font-bold uppercase shrink-0">
                                <Unlock size={12} /> Open
                              </span>
                            ) : (
                              <span className="inline-flex items-center gap-1 text-[10px] font-bold uppercase shrink-0">
                                <Lock size={12} /> Locked
                              </span>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  </div>

                  {/* Section 3: Quick Account Actions */}
                  <div className="space-y-2.5 pt-4 border-t border-[var(--border-light)]">
                    <div className="text-[11px] font-bold uppercase tracking-[0.05em] text-[var(--text-primary)]">
                      3. Account Actions
                    </div>
                    <div className="flex flex-wrap gap-2">
                      {editingUser.id !== currentUser.id && editingUser.status !== 'inactive' && (
                        <button
                          type="button"
                          onClick={() => handleSwitch(editingUser)}
                          className="inline-flex items-center gap-1.5 px-3 py-2 rounded-[8px] border border-emerald-500/35 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 text-xs font-semibold hover:bg-emerald-500/15 transition-colors"
                        >
                          <UserCheck size={13} />
                          <span>Switch to User</span>
                        </button>
                      )}
                      {editingUser.id !== currentUser.id && (
                        <button
                          type="button"
                          onClick={() => {
                            const nextStatus = editingUser.status === 'inactive' ? 'active' : 'inactive';
                            updateUser(editingUser.id, { status: nextStatus });
                            setEditingUser({ ...editingUser, status: nextStatus });
                            showToast({
                              type: 'info',
                              title:
                                nextStatus === 'active'
                                  ? `Reactivated ${editingUser.fullName}`
                                  : `Suspended ${editingUser.fullName}`,
                            });
                          }}
                          className="inline-flex items-center gap-1.5 px-3 py-2 rounded-[8px] border border-amber-500/35 bg-amber-500/10 text-amber-700 dark:text-amber-300 text-xs font-semibold hover:bg-amber-500/15 transition-colors"
                        >
                          <Ban size={13} />
                          <span>
                            {editingUser.status === 'inactive' ? 'Reactivate User' : 'Suspend User'}
                          </span>
                        </button>
                      )}
                      {!editingUser.isSystem && (
                        <button
                          type="button"
                          onClick={() => {
                            removeUser(editingUser.id);
                            setDrawerOpen(false);
                            showToast({ type: 'info', title: `Removed ${editingUser.fullName}` });
                          }}
                          className="inline-flex items-center gap-1.5 px-3 py-2 rounded-[8px] border border-rose-500/35 bg-rose-500/10 text-rose-600 dark:text-rose-400 text-xs font-semibold hover:bg-rose-500/15 transition-colors"
                        >
                          <Trash2 size={13} />
                          <span>Delete User</span>
                        </button>
                      )}
                      {editingUser.id === currentUser.id && (
                        <span className="inline-flex items-center gap-1.5 px-3 py-2 rounded-[8px] bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 text-xs font-semibold">
                          <CheckCircle2 size={13} /> Currently Active Session
                        </span>
                      )}
                    </div>
                  </div>
                </>
              ) : (
                <form id="user-drawer-form" onSubmit={handleSaveUser} className="space-y-5 text-xs">
                  {/* Section 1: Editable Fields (No Arabic Name) */}
                  <div className="space-y-3">
                    <div className="text-[11px] font-bold uppercase tracking-[0.05em] text-[var(--text-primary)]">
                      1. Basic Information
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div className="sm:col-span-2">
                        <label className="fleet-form-label">Full Name *</label>
                        <input
                          type="text"
                          required
                          value={fName}
                          onChange={(e) => setFName(e.target.value)}
                          placeholder="e.g. Tariq Al-Mansoor"
                          className="glass-input w-full"
                        />
                      </div>
                      <div>
                        <label className="fleet-form-label">Work Email *</label>
                        <input
                          type="email"
                          required
                          value={fEmail}
                          onChange={(e) => setFEmail(e.target.value)}
                          placeholder="user@ruwa.sa"
                          className="glass-input w-full"
                        />
                      </div>
                      <div>
                        <label className="fleet-form-label">Phone</label>
                        <input
                          type="text"
                          value={fPhone}
                          onChange={(e) => setFPhone(e.target.value)}
                          placeholder="+966 50 000 0000"
                          className="glass-input w-full font-mono"
                        />
                      </div>
                      <div>
                        <label className="fleet-form-label">Department</label>
                        <input
                          type="text"
                          value={fDept}
                          onChange={(e) => setFDept(e.target.value)}
                          placeholder="Operations, Fleet, Executive..."
                          className="glass-input w-full"
                        />
                      </div>
                      <div>
                        <label className="fleet-form-label">RBAC Role *</label>
                        <select
                          value={fRole}
                          onChange={(e) => handleRoleSelectInModal(e.target.value as UserRole)}
                          className="glass-input w-full"
                        >
                          {ROLE_ORDER.map(({ role }) => (
                            <option key={role} value={role} className="dark:bg-[#0e1220]">
                              {ROLE_LABELS[role].en}
                            </option>
                          ))}
                        </select>
                      </div>
                    </div>
                  </div>

                  {/* Section 2: Live Module Lock / Unlock */}
                  <div className="space-y-3 pt-4 border-t border-[var(--border-light)]">
                    <div className="flex items-center justify-between">
                      <span className="text-[11px] font-bold uppercase tracking-[0.05em] text-[var(--text-primary)]">
                        2. Module Access ({fModules.length}/{APP_MODULES.length} Unlocked)
                      </span>
                      <button
                        type="button"
                        onClick={() => setFModules([...ROLE_ALLOWED_MODULES[fRole]])}
                        className="text-[11px] font-semibold text-[var(--accent-orange)] hover:underline"
                      >
                        Reset defaults
                      </button>
                    </div>
                    <div className="grid grid-cols-2 gap-2">
                      {APP_MODULES.map((mod) => {
                        const checked = fModules.includes(mod.id);
                        return (
                          <button
                            key={mod.id}
                            type="button"
                            onClick={() => toggleModuleInModal(mod.id)}
                            className={`flex items-center justify-between gap-2 px-3 py-2.5 rounded-[10px] border text-start transition-colors ${
                              checked
                                ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
                                : 'border-[var(--border-light)] bg-[var(--bg-deep)]/50 text-[var(--text-muted)]'
                            }`}
                          >
                            <span className="font-semibold truncate">{t(mod.labelKey)}</span>
                            {checked ? (
                              <Unlock size={13} className="text-emerald-500 shrink-0" />
                            ) : (
                              <Lock size={13} className="text-slate-400 shrink-0" />
                            )}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* Section 3: Site / Warehouse Scope */}
                  <div className="space-y-3 pt-4 border-t border-[var(--border-light)]">
                    <div className="flex items-center justify-between">
                      <span className="text-[11px] font-bold uppercase tracking-[0.05em] text-[var(--text-primary)]">
                        3. Site / Warehouse Scope
                      </span>
                      <label className="inline-flex items-center gap-1.5 text-[11px] font-semibold cursor-pointer">
                        <input
                          type="checkbox"
                          checked={fAllSites}
                          onChange={(e) => setFAllSites(e.target.checked)}
                          className="accent-orange-500"
                        />
                        <span>All {data.warehouses.length} Sites</span>
                      </label>
                    </div>
                    {!fAllSites && (
                      <div className="grid grid-cols-3 gap-1.5 max-h-40 overflow-y-auto p-0.5">
                        {data.warehouses.map((w) => {
                          const selected = fSiteIds.includes(w.id);
                          return (
                            <button
                              key={w.id}
                              type="button"
                              onClick={() => toggleSiteInModal(w.id)}
                              className={`px-2.5 py-1.5 rounded-md border text-[11px] font-mono text-start truncate transition-colors ${
                                selected
                                  ? 'border-sky-500/50 bg-sky-500/10 text-sky-600 dark:text-sky-400 font-bold'
                                  : 'border-[var(--border-light)] text-[var(--text-muted)] hover:border-sky-500/30'
                              }`}
                            >
                              {selected ? '✓ ' : ''}
                              {w.code}
                            </button>
                          );
                        })}
                      </div>
                    )}
                  </div>
                </form>
              )}
            </div>

            {/* Sticky Bottom Footer (mirrors Edit Profile / Close Profile) */}
            <div className="px-6 py-4 border-t border-[var(--border-light)] bg-[var(--bg-surface)] flex items-center gap-3 shrink-0">
              {editingUser && drawerTab === 'overview' ? (
                <>
                  <button
                    type="button"
                    onClick={() => {
                      hydrateFormFromUser(editingUser);
                      setDrawerTab('edit');
                    }}
                    className="glass-button flex-1 h-10 text-[13px] font-semibold"
                  >
                    <PencilLine size={14} />
                    <span>Edit Profile</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setDrawerOpen(false)}
                    className="glass-button-secondary flex-1 h-10 text-[13px] font-semibold"
                  >
                    Close Profile
                  </button>
                </>
              ) : (
                <>
                  <button
                    type="submit"
                    form="user-drawer-form"
                    className="glass-button flex-1 h-10 text-[13px] font-semibold"
                  >
                    {editingUser ? 'Save Access Changes' : 'Create User'}
                  </button>
                  <button
                    type="button"
                    onClick={() => (editingUser ? setDrawerTab('overview') : setDrawerOpen(false))}
                    className="glass-button-secondary flex-1 h-10 text-[13px] font-semibold"
                  >
                    {editingUser ? 'Cancel' : 'Close'}
                  </button>
                </>
              )}
            </div>
          </aside>
        </div>
      )}

      <ConfirmDialog
        open={confirmReset}
        onClose={() => setConfirmReset(false)}
        onConfirm={() => {
          resetUsers();
          resetDemoData();
        }}
        title="Reset Demo Data & Users?"
        message="This will clear custom users, module overrides, and local edits, restoring the default RUWA seed."
        confirmLabel="Reset All"
        danger
      />
    </div>
  );
};

export default UsersPage;
