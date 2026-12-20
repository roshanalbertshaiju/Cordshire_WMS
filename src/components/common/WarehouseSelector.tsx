import React from 'react';
import { MapPin, Lock } from 'lucide-react';
import { useWarehouseScope } from '../../context/WarehouseContext';
import { useAssetHub } from '../../store/assetHubStore';
import { useLanguage } from '../../context/LanguageContext';
import { useAuth } from '../../context/AuthContext';

export const WarehouseSelector: React.FC = () => {
  const { selectedWarehouseId, setSelectedWarehouseId } = useWarehouseScope();
  const { data } = useAssetHub();
  const { lang } = useLanguage();
  const { currentUser, canAccessWarehouse } = useAuth();

  const isScopedUser = currentUser.authorizedWarehouseIds !== 'ALL';
  const assignedCount = isScopedUser
    ? data.warehouses.filter((w) => canAccessWarehouse(w.id)).length
    : data.warehouses.length;
  const isViewingReadOnlySite =
    isScopedUser && selectedWarehouseId !== 'ALL' && !canAccessWarehouse(selectedWarehouseId);

  return (
    <div
      className={`flex items-center gap-1 sm:gap-1.5 px-2 sm:px-3 h-9 sm:h-10 rounded-[8px] border bg-[var(--bg-surface)] max-w-[140px] sm:max-w-none shrink ${
        isViewingReadOnlySite
          ? 'border-amber-500/50 bg-amber-500/5'
          : 'border-[var(--border-light)]'
      }`}
      title={
        isViewingReadOnlySite
          ? 'View-only site: outside your assigned warehouse scope'
          : isScopedUser
          ? `Scoped role: assigned to ${assignedCount} of ${data.warehouses.length} sites`
          : 'Full access to all sites'
      }
    >
      {isViewingReadOnlySite ? (
        <Lock size={13} className="text-amber-500 shrink-0" />
      ) : (
        <MapPin size={14} className="text-[var(--accent-orange)] shrink-0" />
      )}
      <select
        aria-label="Site Filter"
        value={selectedWarehouseId}
        onChange={(e) => setSelectedWarehouseId(e.target.value)}
        className="bg-transparent text-[11px] sm:text-xs font-semibold text-[var(--text-primary)] outline-none cursor-pointer w-full min-w-0 sm:max-w-[220px] truncate"
      >
        <option value="ALL" className="dark:bg-[#0e1220]">
          {lang === 'ar'
            ? isScopedUser
              ? `جميع المواقع (${assignedCount} مخصص)`
              : `جميع المواقع (${data.warehouses.length})`
            : isScopedUser
            ? `All Sites (${assignedCount} Assigned)`
            : `All ${data.warehouses.length} Sites (HQ + Projects)`}
        </option>
        {data.warehouses.map((w) => {
          const allowed = canAccessWarehouse(w.id);
          const scopeTag = isScopedUser ? (allowed ? ' ✓' : ' (View Only)') : '';
          return (
            <option key={w.id} value={w.id} className="dark:bg-[#0e1220]">
              {w.code} — {lang === 'ar' ? w.name_ar : w.name}
              {scopeTag}
            </option>
          );
        })}
      </select>
    </div>
  );
};

export default WarehouseSelector;
