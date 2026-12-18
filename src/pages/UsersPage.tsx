import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ShieldCheck, RotateCcw, Database, CheckCircle2, LogIn } from 'lucide-react';
import { useAuth, DEMO_USERS, ROLE_LABELS } from '../context/AuthContext';
import { useAssetHub } from '../store/assetHubStore';
import { useLanguage } from '../context/LanguageContext';
import { isSupabaseConfigured } from '../lib/supabase';
import { PageHeader } from '../components/common/PageHeader';
import { ConfirmDialog } from '../components/common/ConfirmDialog';

export const UsersPage: React.FC = () => {
  const { currentUser, switchRole } = useAuth();
  const { data, resetDemoData } = useAssetHub();
  const { lang, t } = useLanguage();
  const navigate = useNavigate();
  const [confirmReset, setConfirmReset] = useState(false);

  const permissions = [
    { feature: 'View Dashboard & Reports', admin: true, warehouse_manager: true, storekeeper: true, maintenance_tech: true, viewer: true },
    { feature: 'Add / Edit Fixed Assets & Excel Import', admin: true, warehouse_manager: true, storekeeper: false, maintenance_tech: false, viewer: false },
    { feature: 'Dispatch & Receive Site Transfers', admin: true, warehouse_manager: true, storekeeper: true, maintenance_tech: false, viewer: false },
    { feature: 'Record Handover & Digital Sign-Off', admin: true, warehouse_manager: true, storekeeper: true, maintenance_tech: false, viewer: false },
    { feature: 'Manage CMMS Work Orders & Compliance', admin: true, warehouse_manager: true, storekeeper: false, maintenance_tech: true, viewer: false },
    { feature: 'Post GRN & Issue MIR (Consumables)', admin: true, warehouse_manager: true, storekeeper: true, maintenance_tech: false, viewer: false },
  ];

  return (
    <div className="space-y-5">
      <PageHeader
        icon={ShieldCheck}
        title={t('usersTitle')}
        subtitle={t('usersSubtitle')}
        actions={
          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={() => navigate('/login')}
              className="glass-button-secondary"
            >
              <LogIn size={14} /> Preview Login Screen
            </button>
            <button
              type="button"
              onClick={() => setConfirmReset(true)}
              className="px-4 py-2.5 rounded-[8px] border border-rose-500/40 text-rose-500 hover:bg-rose-500/10 text-[13px] font-display font-semibold flex items-center gap-1.5 transition-colors"
            >
              <RotateCcw size={14} /> {t('resetDemo')}
            </button>
          </div>
        }
      />

      {/* Backend Mode Banner */}
      <div className="glass-panel p-4 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <Database size={20} className={isSupabaseConfigured ? 'text-emerald-500' : 'text-orange-500'} />
          <div>
            <div className="text-sm font-bold">
              Backend Mode: Local Demo Mode (localStorage{isSupabaseConfigured ? ' — Supabase env detected, store not wired' : ''})
            </div>
            <div className="text-xs text-slate-500">
              {data.migrationSummary.totalAssetsImported} assets across {data.warehouses.length} sites •{' '}
              {data.suppliers.length} suppliers • {data.consumableItems.length} consumable SKUs
            </div>
          </div>
        </div>
        <span className="px-2.5 py-1 rounded-full text-[11px] font-mono font-bold bg-emerald-500/10 text-emerald-500 border border-emerald-500/25">
          {isSupabaseConfigured ? 'CONNECTED' : 'LOCALSTORAGE PERSISTENT'}
        </span>
      </div>

      {/* Role Switcher */}
      <div className="glass-panel p-5 space-y-3">
        <h2 className="text-sm font-bold">Quick Demo Role Switcher (Test RBAC)</h2>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
          {DEMO_USERS.map((u) => {
            const active = u.id === currentUser.id;
            return (
              <button
                key={u.id}
                type="button"
                onClick={() => switchRole(u.id)}
                className={`p-3.5 rounded-xl border text-start transition-all ${
                  active
                    ? 'border-orange-500 bg-orange-500/10 ring-1 ring-orange-500/40'
                    : 'border-wms-border-subtle hover:border-orange-500/40'
                }`}
              >
                <div className="flex items-center justify-between mb-1">
                  <span className="text-[10px] font-bold uppercase text-orange-500">
                    {ROLE_LABELS[u.role][lang]}
                  </span>
                  {active && <CheckCircle2 size={14} className="text-orange-500" />}
                </div>
                <div className="text-xs font-bold text-slate-900 dark:text-white">
                  {lang === 'ar' ? u.fullNameAr : u.fullName}
                </div>
                <div className="text-[10.5px] text-slate-500 mt-0.5">{u.siteScope}</div>
              </button>
            );
          })}
        </div>
      </div>

      {/* RBAC Matrix */}
      <div className="glass-panel p-5 overflow-x-auto">
        <h2 className="text-sm font-bold mb-3">RBAC Permissions Matrix</h2>
        <table className="w-full text-xs text-start">
          <thead>
            <tr className="border-b border-wms-border-subtle text-[10.5px] uppercase text-slate-500">
              <th className="py-2 text-start">Capability</th>
              <th className="py-2 text-center">Admin</th>
              <th className="py-2 text-center">Warehouse Mgr</th>
              <th className="py-2 text-center">Storekeeper</th>
              <th className="py-2 text-center">Maint. Tech</th>
              <th className="py-2 text-center">Viewer</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-wms-border-subtle">
            {permissions.map((p) => (
              <tr key={p.feature}>
                <td className="py-2.5 font-semibold">{p.feature}</td>
                {(['admin', 'warehouse_manager', 'storekeeper', 'maintenance_tech', 'viewer'] as const).map((r) => (
                  <td key={r} className="py-2.5 text-center font-mono">
                    {p[r] ? <span className="text-emerald-500 font-bold">✓</span> : <span className="text-slate-400">—</span>}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <ConfirmDialog
        open={confirmReset}
        onClose={() => setConfirmReset(false)}
        onConfirm={resetDemoData}
        title="Reset Demo Data?"
        message="This will clear local edits and restore the original cleaned 12-sheet RUWA workbook seed."
        confirmLabel="Reset Data"
        danger
      />
    </div>
  );
};

export default UsersPage;
