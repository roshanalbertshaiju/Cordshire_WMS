import React, { Suspense, useEffect, useMemo, useRef, useState } from 'react';
import { Outlet, NavLink, Navigate, useLocation, useNavigate } from 'react-router-dom';
import {
  Sun,
  Moon,
  Languages,
  Menu,
  X,
  Search,
  Bell,
  LogOut,
  AlertTriangle,
  ClipboardList,
  PackageCheck,
  Lock,
  ChevronDown,
  CheckCircle2,
  ShieldAlert,
} from 'lucide-react';
import { useTheme } from '../context/ThemeContext';
import { useLanguage } from '../context/LanguageContext';
import { useAuth, ROLE_LABELS, ROLE_ALLOWED_MODULES, getUserAllowedModules, UserRole } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { useAssetHub } from '../store/assetHubStore';
import { WarehouseSelector } from '../components/common/WarehouseSelector';
import { PageFallback } from '../components/common/PageFallback';
import { CommandPalette } from '../components/common/CommandPalette';
import { APP_MODULES, computeModuleBadges } from '../config/modules';

export const AppLayout: React.FC = () => {
  const location = useLocation();
  const navigate = useNavigate();
  const { theme, toggleTheme } = useTheme();
  const { lang, toggleLang, t } = useLanguage();
  const { users, currentUser, isAuthenticated, signOut, switchRole, canAccessModule } = useAuth();
  const { showToast } = useToast();
  const { data } = useAssetHub();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const [roleMenuOpen, setRoleMenuOpen] = useState(false);
  const notifRef = useRef<HTMLDivElement>(null);
  const roleMenuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setPaletteOpen((o) => !o);
      } else if (e.key === 'Escape') {
        setNotifOpen(false);
        setRoleMenuOpen(false);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  useEffect(() => {
    const handleOutside = (e: MouseEvent) => {
      if (notifRef.current && !notifRef.current.contains(e.target as Node)) {
        setNotifOpen(false);
      }
      if (roleMenuRef.current && !roleMenuRef.current.contains(e.target as Node)) {
        setRoleMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, []);

  const badges = useMemo(() => computeModuleBadges(data), [data]);

  const alertItems = useMemo(() => {
    const items: { id: string; type: string; text: string; to: string; icon: React.ElementType }[] = [];
    if (badges.pendingApprovals > 0) {
      items.push({
        id: 'al-req',
        type: 'Approvals',
        text: `${badges.pendingApprovals} pending request(s) awaiting approval`,
        to: '/requests/queue',
        icon: ClipboardList,
      });
    }
    if (badges.fleetCompliance > 0 || badges.fleetViolations > 0) {
      items.push({
        id: 'al-flt',
        type: 'Fleet',
        text: `${badges.fleetCompliance} compliance alert(s), ${badges.fleetViolations} unpaid violation(s)`,
        to: badges.fleetViolations > 0 ? '/fleet/violations' : '/fleet/compliance',
        icon: AlertTriangle,
      });
    }
    if (badges.lowStock > 0) {
      items.push({
        id: 'al-stk',
        type: 'Stores',
        text: `${badges.lowStock} consumable SKU(s) at or below reorder level`,
        to: '/stores/stock',
        icon: PackageCheck,
      });
    }
    return items;
  }, [badges]);

  const totalNotifCount =
    badges.pendingApprovals + badges.fleetCompliance + badges.fleetViolations + badges.lowStock;

  const getGregorianDate = () => {
    const d = new Date();
    return `${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')}/${d.getFullYear()}`;
  };

  const getHijriDate = () => {
    try {
      return new Date().toLocaleDateString('ar-SA-u-ca-islamic-umalqura', {
        day: 'numeric',
        month: 'long',
        year: 'numeric',
      });
    } catch {
      return new Date().toLocaleDateString('ar-SA', { day: 'numeric', month: 'long', year: 'numeric' });
    }
  };

  const activeModule =
    APP_MODULES.find((m) => location.pathname === m.basePath || location.pathname.startsWith(`${m.basePath}/`)) ||
    APP_MODULES[0];
  const isExecutiveHub = activeModule.id === 'dashboard';
  const isActiveModuleLocked = !canAccessModule(activeModule.id);
  const rolesWithModuleAccess = (Object.keys(ROLE_ALLOWED_MODULES) as UserRole[]).filter((roleKey) =>
    ROLE_ALLOWED_MODULES[roleKey].includes(activeModule.id)
  );

  const handleQuickRoleSwitch = (userId: string) => {
    const target = users.find((u) => u.id === userId);
    if (!target) return;
    switchRole(userId);
    setRoleMenuOpen(false);
    showToast({
      type: 'success',
      title: `Switched to ${ROLE_LABELS[target.role][lang]}`,
      message: `${lang === 'ar' ? target.fullNameAr : target.fullName} — ${getUserAllowedModules(target).length} of ${APP_MODULES.length} modules unlocked`,
    });
  };

  const displayName = lang === 'ar' ? currentUser.fullNameAr : currentUser.fullName;
  const roleLabel = ROLE_LABELS[currentUser.role][lang];

  if (!isAuthenticated) {
    return <Navigate to="/login" replace />;
  }

  const handleSignOut = () => {
    signOut();
    navigate('/login', { replace: true });
  };

  return (
    <div
      className="flex h-[100dvh] w-full max-w-[100vw] overflow-hidden font-sans transition-colors duration-200"
      style={{ background: 'var(--bg-deep)', color: 'var(--text-primary)' }}
    >
      {/* Desktop Sidebar — Fixed 250px SSC ERP Layout */}
      <aside className="hidden md:flex ssc-sidebar shrink-0 z-20 no-print">
        <div className="ssc-nav-logo">
          <div className="w-9 h-9 rounded-lg bg-gradient-to-br from-orange-500 to-orange-600 flex items-center justify-center text-white font-display font-extrabold text-base shadow-md shrink-0">
            R
          </div>
          <div className="leading-tight min-w-0">
            <div className="text-[15px] font-extrabold tracking-wider uppercase font-display truncate bg-gradient-to-r from-orange-500 to-amber-500 bg-clip-text text-transparent">
              {t('brandName')}
            </div>
            <div className="text-[10px] font-semibold text-slate-500 dark:text-slate-400 truncate">
              {t('brandSub')}
            </div>
          </div>
        </div>

        <nav className="flex-1 overflow-y-auto min-h-0 space-y-1">
          <div className="px-3.5 pb-1.5 text-[10px] font-bold uppercase tracking-[0.1em] text-slate-400 font-display">
            {t('mainModulesHeader')}
          </div>
          {APP_MODULES.map((mod) => {
            const Icon = mod.icon;
            const badgeCount = mod.badgeKey ? badges[mod.badgeKey] : undefined;
            const isModuleActive =
              location.pathname === mod.basePath || location.pathname.startsWith(`${mod.basePath}/`);
            const isLocked = !canAccessModule(mod.id);
            return (
              <NavLink
                key={mod.id}
                to={mod.defaultPath}
                title={isLocked ? `Locked for ${roleLabel}` : t(mod.labelKey)}
                className={() =>
                  `ssc-nav-item ${isModuleActive ? 'active' : ''} ${
                    isLocked ? 'opacity-50 hover:opacity-80' : ''
                  }`
                }
              >
                <Icon size={18} className="nav-icon" />
                <span className="nav-label flex-1 truncate text-start">{t(mod.labelKey)}</span>
                {isLocked ? (
                  <Lock size={13} className="text-slate-400 shrink-0" />
                ) : (
                  badgeCount !== undefined && badgeCount > 0 && (
                    <span
                      className={`px-[7px] py-[2px] rounded-[10px] text-[10px] font-extrabold leading-none text-white shrink-0 ${
                        mod.badgeTone === 'rose' ? 'bg-rose-500' : 'bg-[#f97316]'
                      }`}
                    >
                      {badgeCount}
                    </span>
                  )
                )}
              </NavLink>
            );
          })}
        </nav>

        {/* SSC ERP Sidebar Footer */}
        <div className="pt-3 mt-2 border-t border-wms-border-subtle space-y-2">
          <div className="relative" ref={roleMenuRef}>
            <button
              type="button"
              onClick={() => setRoleMenuOpen((o) => !o)}
              className="ssc-user-badge w-full text-start"
              title="Quick Switch Demo Role (RBAC)"
            >
              <div className="w-8 h-8 rounded-full bg-orange-500/15 text-orange-500 flex items-center justify-center text-xs font-bold shrink-0">
                {displayName.slice(0, 2).toUpperCase()}
              </div>
              <div className="min-w-0 flex-1 leading-tight">
                <div className="text-xs font-bold text-slate-900 dark:text-white truncate">{displayName}</div>
                <div className="flex items-center gap-1 text-[10.5px] text-slate-500 truncate">
                  <span className="truncate">{roleLabel}</span>
                  {currentUser.role === 'viewer' && (
                    <span className="px-1 py-0.5 rounded bg-amber-500/15 text-amber-500 text-[8.5px] font-bold uppercase shrink-0">
                      RO
                    </span>
                  )}
                  {currentUser.authorizedWarehouseIds !== 'ALL' && (
                    <span className="px-1 py-0.5 rounded bg-sky-500/15 text-sky-500 text-[8.5px] font-bold uppercase shrink-0">
                      {currentUser.authorizedWarehouseIds.length}S
                    </span>
                  )}
                </div>
              </div>
              <ChevronDown
                size={14}
                className={`text-slate-400 shrink-0 transition-transform ${roleMenuOpen ? 'rotate-180' : ''}`}
              />
            </button>

            {roleMenuOpen && (
              <div className="absolute bottom-full start-0 mb-2 w-60 rounded-xl border border-wms-border-subtle bg-white dark:bg-[#0e1220] shadow-2xl p-2 z-50 space-y-1 text-xs">
                <div className="px-2 py-1 text-[10px] font-bold uppercase tracking-wider text-slate-400">
                  Switch Demo Role (RBAC)
                </div>
                {users.map((u) => {
                  const active = u.id === currentUser.id;
                  const unlockedCount = getUserAllowedModules(u).length;
                  return (
                    <button
                      key={u.id}
                      type="button"
                      onClick={() => handleQuickRoleSwitch(u.id)}
                      className={`w-full flex items-center justify-between gap-2 px-2.5 py-2 rounded-lg text-start transition-colors ${
                        active
                          ? 'bg-orange-500/10 text-orange-500'
                          : 'hover:bg-slate-100 dark:hover:bg-white/5 text-slate-700 dark:text-slate-200'
                      }`}
                    >
                      <div className="min-w-0 leading-tight">
                        <div className="font-bold truncate">{ROLE_LABELS[u.role][lang]}</div>
                        <div className="text-[10px] text-slate-500 truncate">
                          {lang === 'ar' ? u.fullNameAr : u.fullName} • {unlockedCount}/{APP_MODULES.length} modules
                        </div>
                      </div>
                      {active && <CheckCircle2 size={14} className="text-orange-500 shrink-0" />}
                    </button>
                  );
                })}
                {canAccessModule('users') && (
                  <NavLink
                    to="/users/roles"
                    onClick={() => setRoleMenuOpen(false)}
                    className="block mt-1 pt-1.5 border-t border-wms-border-subtle px-2.5 py-1.5 text-[11px] font-semibold text-orange-500 hover:underline"
                  >
                    Open Full RBAC Matrix →
                  </NavLink>
                )}
              </div>
            )}
          </div>

          <button
            type="button"
            onClick={handleSignOut}
            className="ssc-logout-btn"
          >
            <LogOut size={15} />
            <span>Sign Out</span>
          </button>
        </div>
      </aside>

      {/* Mobile Drawer */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 md:hidden flex no-print">
          <div className="fixed inset-0 bg-black/60" onClick={() => setMobileMenuOpen(false)} />
          <div
            className="relative w-64 max-w-[80vw] h-full flex flex-col border-e z-10 p-3 space-y-3 overflow-y-auto"
            style={{ background: theme === 'dark' ? '#090c14' : '#ffffff', borderColor: 'var(--border-light)' }}
          >
            <div className="flex items-center justify-between pb-2 border-b border-wms-border-subtle">
              <span className="font-display font-extrabold text-sm text-orange-500">{t('brandName')}</span>
              <button
                type="button"
                onClick={() => setMobileMenuOpen(false)}
                aria-label="Close navigation menu"
                className="w-10 h-10 -me-1 flex items-center justify-center rounded-lg text-slate-400 hover:text-orange-500 hover:bg-slate-100 dark:hover:bg-white/5 transition-colors"
              >
                <X size={20} />
              </button>
            </div>
            <div className="px-2 text-[10px] font-bold uppercase text-slate-400">{t('mainModulesHeader')}</div>
            <div className="space-y-1 flex-1">
              {APP_MODULES.map((mod) => {
                const Icon = mod.icon;
                const badgeCount = mod.badgeKey ? badges[mod.badgeKey] : undefined;
                const isModuleActive =
                  location.pathname === mod.basePath || location.pathname.startsWith(`${mod.basePath}/`);
                const isLocked = !canAccessModule(mod.id);
                return (
                  <NavLink
                    key={mod.id}
                    to={mod.defaultPath}
                    onClick={() => setMobileMenuOpen(false)}
                    className={() =>
                      `ssc-nav-item ${isModuleActive ? 'active' : ''} ${isLocked ? 'opacity-50' : ''}`
                    }
                  >
                    <Icon size={17} className="nav-icon" />
                    <span className="nav-label flex-1">{t(mod.labelKey)}</span>
                    {isLocked ? (
                      <Lock size={13} className="text-slate-400 shrink-0" />
                    ) : (
                      badgeCount !== undefined && badgeCount > 0 && (
                        <span className="px-1.5 py-0.5 rounded-full text-[10px] font-bold bg-orange-500 text-white">
                          {badgeCount}
                        </span>
                      )
                    )}
                  </NavLink>
                );
              })}
            </div>
            <div className="pt-2 border-t border-wms-border-subtle space-y-2">
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={toggleLang}
                  className="flex items-center justify-center gap-1.5 h-10 px-2 rounded-lg border border-[var(--border-light)] bg-[var(--bg-surface)] text-xs font-semibold text-[var(--text-primary)]"
                >
                  <Languages size={15} className="text-[var(--accent-orange)]" />
                  <span>{t('switchLang')}</span>
                </button>
                <button
                  type="button"
                  onClick={toggleTheme}
                  className="flex items-center justify-center gap-1.5 h-10 px-2 rounded-lg border border-[var(--border-light)] bg-[var(--bg-surface)] text-xs font-semibold text-[var(--text-primary)]"
                >
                  {theme === 'dark' ? (
                    <>
                      <Sun size={15} className="text-[#f59e0b]" />
                      <span>Light</span>
                    </>
                  ) : (
                    <>
                      <Moon size={15} className="text-[#0284c7]" />
                      <span>Dark</span>
                    </>
                  )}
                </button>
              </div>
              <NavLink
                to="/users/roles"
                onClick={() => setMobileMenuOpen(false)}
                className="ssc-user-badge"
              >
                <div className="w-8 h-8 rounded-full bg-orange-500/15 text-orange-500 flex items-center justify-center text-xs font-bold shrink-0">
                  {displayName.slice(0, 2).toUpperCase()}
                </div>
                <div className="min-w-0 leading-tight">
                  <div className="text-xs font-bold text-slate-900 dark:text-white truncate">{displayName}</div>
                  <div className="text-[10.5px] text-slate-500 truncate">{roleLabel}</div>
                </div>
              </NavLink>
              <button
                type="button"
                onClick={() => {
                  setMobileMenuOpen(false);
                  handleSignOut();
                }}
                className="ssc-logout-btn"
              >
                <LogOut size={15} />
                <span>Sign Out</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Main Content Shell */}
      <div className="flex-1 flex flex-col min-w-0 overflow-hidden">
        {/* Top Bar — responsive SSC ERP Navbar */}
        <header className="ssc-navbar flex items-center justify-between gap-2 px-3 sm:px-8 shrink-0 z-10 no-print">
          <div className="flex items-center gap-2 sm:gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              className="md:hidden w-10 h-10 shrink-0 flex items-center justify-center rounded-lg border border-wms-border-subtle text-slate-500"
              aria-label="Toggle navigation menu"
            >
              <Menu size={19} />
            </button>

            {isExecutiveHub ? (
              <div className="flex items-center gap-3 sm:gap-5 min-w-0">
                <div className="flex flex-col gap-0.5 min-w-0">
                  <span className="text-[8px] sm:text-[9px] font-bold tracking-[0.05em] text-slate-400 uppercase">
                    GREGORIAN
                  </span>
                  <span className="text-[11px] sm:text-xs font-bold font-mono text-slate-900 dark:text-white whitespace-nowrap">
                    {getGregorianDate()}
                  </span>
                </div>
                <div className="hidden sm:flex flex-col gap-0.5 shrink-0">
                  <span className="text-[9px] font-bold tracking-[0.05em] text-[#eab308] uppercase">HIJRI</span>
                  <span className="text-xs font-bold font-arabic text-[#eab308] whitespace-nowrap">{getHijriDate()}</span>
                </div>
              </div>
            ) : (
              <h2 className="text-sm sm:text-[20px] font-bold tracking-[0.03em] sm:tracking-[0.05em] uppercase text-slate-900 dark:text-white truncate font-display m-0">
                {t(activeModule.labelKey)}
              </h2>
            )}
          </div>

          <div className="flex items-center gap-1.5 sm:gap-3 shrink-0">
            <button
              type="button"
              onClick={() => setPaletteOpen(true)}
              className="flex lg:hidden items-center justify-center w-10 h-10 rounded-[8px] border border-[var(--border-light)] bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:border-[var(--accent-orange)] hover:text-[var(--accent-orange)] transition-colors shrink-0"
              title="Search (Ctrl+K)"
              aria-label="Search"
            >
              <Search size={16} />
            </button>
            <button
              type="button"
              onClick={() => setPaletteOpen(true)}
              className="hidden lg:flex items-center gap-2 px-3 h-10 rounded-[8px] border border-[var(--border-light)] bg-[var(--bg-surface)] text-xs text-[var(--text-secondary)] hover:border-[var(--accent-orange)] hover:text-[var(--accent-orange)] transition-colors shrink-0"
              title="Command Palette (Ctrl+K)"
            >
              <Search size={14} />
              <span>Search...</span>
              <kbd className="px-1.5 py-0.5 rounded bg-slate-100 dark:bg-white/10 text-[10px] font-mono">
                Ctrl+K
              </kbd>
            </button>

            <WarehouseSelector />

            <button
              type="button"
              onClick={toggleLang}
              className="hidden sm:flex items-center justify-center gap-1.5 px-2.5 h-10 rounded-[8px] border border-[var(--border-light)] bg-[var(--bg-surface)] text-xs font-semibold text-[var(--text-primary)] hover:border-[var(--accent-orange)] transition-colors shrink-0"
              title="Switch Language / تغيير اللغة"
              aria-label="Switch Language"
            >
              <Languages size={15} className="text-[var(--accent-orange)]" />
              <span>{t('switchLang')}</span>
            </button>

            {/* SSC 40x40 Theme Toggle */}
            <button
              type="button"
              onClick={toggleTheme}
              className="hidden sm:flex w-10 h-10 rounded-[8px] border border-[var(--border-light)] bg-[var(--bg-surface)] items-center justify-center transition-colors hover:border-[var(--accent-orange)] shrink-0"
              title={theme === 'dark' ? t('lightMode') : t('darkMode')}
              aria-label={theme === 'dark' ? t('lightMode') : t('darkMode')}
            >
              {theme === 'dark' ? (
                <Sun size={18} className="text-[#f59e0b]" />
              ) : (
                <Moon size={18} className="text-[#0284c7]" />
              )}
            </button>

            {/* SSC 40x40 Notification Bell */}
            <div className="relative shrink-0" ref={notifRef}>
              <button
                type="button"
                onClick={() => setNotifOpen((o) => !o)}
                className="w-10 h-10 rounded-[8px] border border-[var(--border-light)] bg-[var(--bg-surface)] flex items-center justify-center relative transition-colors hover:border-[var(--accent-orange)]"
                title="System Alerts"
                aria-label="System Alerts"
              >
                <Bell size={17} className={totalNotifCount > 0 ? 'text-orange-500' : 'text-slate-400'} />
                {totalNotifCount > 0 && (
                  <span className="absolute -top-1 -end-1 w-4 h-4 rounded-full bg-rose-500 text-white text-[9px] font-bold flex items-center justify-center shadow-sm">
                    {totalNotifCount > 99 ? '99+' : totalNotifCount}
                  </span>
                )}
              </button>

              {notifOpen && (
                <div className="fixed sm:absolute end-3 sm:end-0 top-[64px] sm:top-auto sm:mt-2 w-[calc(100vw-24px)] max-w-80 rounded-xl border border-wms-border-subtle bg-white dark:bg-[#0e1220] shadow-2xl p-3 z-50 space-y-2 text-xs">
                  <div className="flex items-center justify-between pb-2 border-b border-wms-border-subtle">
                    <span className="font-bold text-slate-900 dark:text-white">System Alerts</span>
                    <span className="text-[10.5px] font-mono text-orange-500">{totalNotifCount} active</span>
                  </div>
                  {alertItems.length === 0 ? (
                    <div className="py-4 text-center text-slate-400">All clear — no pending alerts.</div>
                  ) : (
                    alertItems.map((al) => {
                      const AlIcon = al.icon;
                      return (
                        <button
                          key={al.id}
                          type="button"
                          onClick={() => {
                            setNotifOpen(false);
                            navigate(al.to);
                          }}
                          className="w-full text-start p-2.5 rounded-lg border border-wms-border-subtle hover:border-orange-500/40 hover:bg-orange-500/5 flex items-start gap-2.5"
                        >
                          <AlIcon size={15} className="text-orange-500 shrink-0 mt-0.5" />
                          <div>
                            <div className="font-bold text-slate-800 dark:text-slate-200">{al.type}</div>
                            <div className="text-[11px] text-slate-500">{al.text}</div>
                          </div>
                        </button>
                      );
                    })
                  )}
                </div>
              )}
            </div>

            {/* SSC Profile Chip */}
            <NavLink
              to="/users/roles"
              className="hidden xl:flex items-center gap-2.5 ps-2 pe-3 py-1.5 rounded-lg border border-wms-border-subtle hover:border-orange-500/50 transition-colors"
            >
              <div className="w-8 h-8 rounded-full bg-orange-500/15 text-orange-500 flex items-center justify-center text-xs font-bold shrink-0">
                {displayName.slice(0, 2).toUpperCase()}
              </div>
              <div className="leading-tight text-start">
                <div className="text-xs font-bold text-slate-900 dark:text-white">{displayName}</div>
                <div className="flex items-center gap-1 text-[10px] text-slate-500">
                  <span>{roleLabel}</span>
                  {currentUser.role === 'viewer' && (
                    <span className="px-1 py-0.2 rounded bg-amber-500/15 text-amber-500 text-[8.5px] font-bold uppercase">
                      Read-Only
                    </span>
                  )}
                  {currentUser.authorizedWarehouseIds !== 'ALL' && (
                    <span className="px-1 py-0.2 rounded bg-sky-500/15 text-sky-500 text-[8.5px] font-bold uppercase">
                      {currentUser.authorizedWarehouseIds.length} Sites
                    </span>
                  )}
                </div>
              </div>
            </NavLink>
          </div>
        </header>

        {/* Main Scrollable Viewport — responsive padding */}
        <main className="flex-1 overflow-y-auto overflow-x-hidden p-3 sm:p-7 pb-6 sm:pb-7 min-w-0">
          {isActiveModuleLocked ? (
            <div className="max-w-lg mx-auto my-12 glass-panel rounded-2xl border border-amber-500/30 p-7 text-center space-y-4">
              <div className="w-14 h-14 mx-auto rounded-2xl bg-amber-500/10 border border-amber-500/25 flex items-center justify-center">
                <ShieldAlert size={28} className="text-amber-500" />
              </div>
              <div className="space-y-1">
                <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-amber-500/15 text-amber-500 text-[10.5px] font-bold uppercase tracking-wider">
                  <Lock size={11} /> Module Locked by RBAC
                </span>
                <h1 className="text-lg font-extrabold text-slate-900 dark:text-white font-display pt-1">
                  {t(activeModule.labelKey)} is restricted
                </h1>
                <p className="text-xs text-slate-500 leading-relaxed">
                  Your current role (<strong className="text-slate-800 dark:text-slate-200">{roleLabel}</strong>) does
                  not have access to the <strong>{t(activeModule.labelKey)}</strong> module.
                </p>
              </div>

              <div className="text-[11px] text-slate-500 bg-slate-100/70 dark:bg-white/5 rounded-xl p-3 border border-wms-border-subtle">
                <div className="font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  Roles with access to {t(activeModule.labelKey)}:
                </div>
                <div className="flex flex-wrap justify-center gap-1.5">
                  {rolesWithModuleAccess.map((rk) => (
                    <span
                      key={rk}
                      className="px-2 py-0.5 rounded-md bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/20 font-semibold text-[10.5px]"
                    >
                      {ROLE_LABELS[rk][lang]}
                    </span>
                  ))}
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => navigate('/dashboard')}
                  className="glass-button-secondary"
                >
                  Back to Dashboard
                </button>
                <button
                  type="button"
                  onClick={() => handleQuickRoleSwitch('usr-ed')}
                  className="glass-button"
                >
                  Switch to Executive Director
                </button>
              </div>
            </div>
          ) : (
            <Suspense fallback={<PageFallback />}>
              <Outlet />
            </Suspense>
          )}
        </main>
      </div>
      <CommandPalette open={paletteOpen} onClose={() => setPaletteOpen(false)} />
    </div>
  );
};

export default AppLayout;
