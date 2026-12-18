import React, { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Search,
  Boxes,
  ArrowLeftRight,
  FileSignature,
  Wrench,
  PackageCheck,
  Warehouse,
  X,
  CornerDownLeft,
} from 'lucide-react';
import { useAssetHub } from '../../store/assetHubStore';
import { useLanguage } from '../../context/LanguageContext';
import { APP_MODULES } from '../../config/modules';

interface CommandPaletteProps {
  open: boolean;
  onClose: () => void;
}

export const CommandPalette: React.FC<CommandPaletteProps> = ({ open, onClose }) => {
  const { data } = useAssetHub();
  const { toggleLang, lang, t } = useLanguage();
  const navigate = useNavigate();
  const [query, setQuery] = useState('');

  useEffect(() => {
    if (open) setQuery('');
  }, [open]);

  const whMap = useMemo(() => new Map(data.warehouses.map((w) => [w.id, w.code])), [data.warehouses]);

  const moduleEntries = useMemo(
    () =>
      APP_MODULES.flatMap((m) =>
        m.submodules.length === 0
          ? [{ id: `mod-${m.id}`, label: t(m.labelKey), moduleLabel: t('mainModulesHeader'), path: m.defaultPath, icon: m.icon }]
          : m.submodules.map((s) => ({
              id: `sub-${m.id}-${s.id}`,
              label: `${t(m.labelKey)} › ${t(s.labelKey)}`,
              moduleLabel: t(m.labelKey),
              path: s.path,
              icon: m.icon,
            }))
      ),
    [t]
  );

  const quickActions = useMemo(
    () => [
      { id: 'qa-trf', label: 'New Inter-Site Transfer', sub: 'Move serialized asset or bulk scaffolding', icon: ArrowLeftRight, to: '/assets/movements?new=1' },
      { id: 'qa-ho', label: 'Record Handover / Takeover', sub: 'Digital sign-off & A4 custody receipt', icon: FileSignature, to: '/assets/handovers?new=1' },
      { id: 'qa-wo', label: 'Open Maintenance Work Order', sub: 'CMMS repair, PM, or inspection', icon: Wrench, to: '/assets/maintenance?new=1' },
      { id: 'qa-fuel', label: 'Log Fleet Fuel Refill', sub: 'Record vehicle diesel/petrol & odometer', icon: ArrowLeftRight, to: '/fleet/fuel?new=1' },
      { id: 'qa-grn', label: 'Post Goods Receipt Note (GRN)', sub: 'Receive consumables into site stock', icon: PackageCheck, to: '/stores/grn?newGrn=1' },
      { id: 'qa-mir', label: 'New Material Issue Request (MIR)', sub: 'Issue site consumables to team', icon: PackageCheck, to: '/stores/mir?newMir=1' },
    ],
    []
  );

  const results = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return { assets: [], sites: [], modules: [], actions: quickActions };

    const assets = data.assets
      .filter(
        (a) =>
          a.asset_code.toLowerCase().includes(q) ||
          (a.old_code && a.old_code.toLowerCase().includes(q)) ||
          (a.serial_no && a.serial_no.toLowerCase().includes(q)) ||
          (a.plate_no && a.plate_no.toLowerCase().includes(q)) ||
          a.description.toLowerCase().includes(q) ||
          (a.custodian_name && a.custodian_name.toLowerCase().includes(q))
      )
      .slice(0, 8);

    const sites = data.warehouses
      .filter((w) => w.code.toLowerCase().includes(q) || w.name.toLowerCase().includes(q) || w.name_ar.includes(q))
      .slice(0, 4);

    const modules = moduleEntries
      .filter((m) => m.label.toLowerCase().includes(q) || m.moduleLabel.toLowerCase().includes(q))
      .slice(0, 6);

    const actions = quickActions.filter((qa) => qa.label.toLowerCase().includes(q) || qa.sub.toLowerCase().includes(q));

    return { assets, sites, modules, actions };
  }, [query, data.assets, data.warehouses, moduleEntries, quickActions]);

  if (!open) return null;

  const go = (path: string) => {
    navigate(path);
    onClose();
  };

  return (
    <div className="fixed inset-0 z-[80] flex items-start justify-center pt-6 sm:pt-[12vh] p-3 sm:p-4 bg-black/60 backdrop-blur-xs no-print">
      <div className="w-full max-w-xl rounded-2xl border border-wms-border-subtle bg-white dark:bg-[#0e1220] shadow-2xl overflow-hidden">
        <div className="flex items-center gap-2.5 px-4 py-3 border-b border-wms-border-subtle">
          <Search size={16} className="text-orange-500 shrink-0" />
          <input
            autoFocus
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Escape') onClose();
              if (e.key === 'Enter' && results.assets[0]) {
                go(`/assets/register?inspect=${results.assets[0].id}`);
              }
            }}
            placeholder="Search 1,689+ assets, sites, custodians, or type a command..."
            className="flex-1 bg-transparent text-sm text-slate-900 dark:text-white outline-none"
          />
          <button type="button" onClick={onClose} className="p-1 text-slate-400 hover:text-orange-500">
            <X size={16} />
          </button>
        </div>

        <div className="max-h-[75vh] sm:max-h-[60vh] overflow-y-auto p-2 space-y-3 text-xs">
          {results.assets.length > 0 && (
            <div>
              <div className="px-2.5 py-1 text-[10px] font-bold uppercase tracking-wider text-slate-400">
                Assets ({results.assets.length})
              </div>
              {results.assets.map((a) => (
                <button
                  key={a.id}
                  type="button"
                  onClick={() => go(`/assets/register?inspect=${a.id}`)}
                  className="w-full flex items-center justify-between gap-2 px-3 py-2 rounded-lg hover:bg-orange-500/10 text-start"
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <Boxes size={14} className="text-orange-500 shrink-0" />
                    <span className="font-mono font-bold text-orange-500 shrink-0">{a.asset_code}</span>
                    <span className="truncate text-slate-800 dark:text-slate-200">{a.description}</span>
                  </div>
                  <span className="font-mono text-[10.5px] text-slate-400 shrink-0 flex items-center gap-1">
                    {whMap.get(a.warehouse_id)} <CornerDownLeft size={11} />
                  </span>
                </button>
              ))}
            </div>
          )}

          {results.sites.length > 0 && (
            <div>
              <div className="px-2.5 py-1 text-[10px] font-bold uppercase tracking-wider text-slate-400">Sites</div>
              {results.sites.map((w) => (
                <button
                  key={w.id}
                  type="button"
                  onClick={() => go('/stores/warehouses')}
                  className="w-full flex items-center justify-between px-3 py-2 rounded-lg hover:bg-orange-500/10 text-start"
                >
                  <span className="flex items-center gap-2">
                    <Warehouse size={14} className="text-sky-500" />
                    <strong className="font-mono">{w.code}</strong> — {lang === 'ar' ? w.name_ar : w.name}
                  </span>
                  <span className="text-[10.5px] text-slate-400">{w.city}</span>
                </button>
              ))}
            </div>
          )}

          {results.modules.length > 0 && (
            <div>
              <div className="px-2.5 py-1 text-[10px] font-bold uppercase tracking-wider text-slate-400">
                Modules & Submodules
              </div>
              {results.modules.map((m) => {
                const Icon = m.icon;
                return (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => go(m.path)}
                    className="w-full flex items-center justify-between px-3 py-2 rounded-lg hover:bg-orange-500/10 text-start"
                  >
                    <span className="flex items-center gap-2.5">
                      <Icon size={14} className="text-orange-500" />
                      <span className="font-semibold text-slate-900 dark:text-white">{m.label}</span>
                    </span>
                    <CornerDownLeft size={11} className="text-slate-400" />
                  </button>
                );
              })}
            </div>
          )}

          {results.actions.length > 0 && (
            <div>
              <div className="px-2.5 py-1 text-[10px] font-bold uppercase tracking-wider text-slate-400">
                Quick Workflows
              </div>
              {results.actions.map((qa) => {
                const Icon = qa.icon;
                return (
                  <button
                    key={qa.id}
                    type="button"
                    onClick={() => go(qa.to)}
                    className="w-full flex items-center justify-between px-3 py-2 rounded-lg hover:bg-orange-500/10 text-start"
                  >
                    <div className="flex items-center gap-2.5">
                      <Icon size={14} className="text-orange-500" />
                      <div>
                        <div className="font-semibold text-slate-900 dark:text-white">{qa.label}</div>
                        <div className="text-[10.5px] text-slate-500">{qa.sub}</div>
                      </div>
                    </div>
                  </button>
                );
              })}
              <button
                type="button"
                onClick={() => {
                  toggleLang();
                  onClose();
                }}
                className="w-full flex items-center gap-2.5 px-3 py-2 rounded-lg hover:bg-orange-500/10 text-start font-semibold text-slate-700 dark:text-slate-200"
              >
                Switch Language ({lang === 'en' ? 'العربية RTL' : 'English LTR'})
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

export default CommandPalette;
