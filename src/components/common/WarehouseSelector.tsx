import React from 'react';
import { MapPin } from 'lucide-react';
import { useWarehouseScope } from '../../context/WarehouseContext';
import { useAssetHub } from '../../store/assetHubStore';
import { useLanguage } from '../../context/LanguageContext';

export const WarehouseSelector: React.FC = () => {
  const { selectedWarehouseId, setSelectedWarehouseId } = useWarehouseScope();
  const { data } = useAssetHub();
  const { lang } = useLanguage();

  return (
    <div className="flex items-center gap-1 sm:gap-1.5 px-2 sm:px-3 h-9 sm:h-10 rounded-[8px] border border-[var(--border-light)] bg-[var(--bg-surface)] max-w-[120px] sm:max-w-none shrink">
      <MapPin size={14} className="text-[var(--accent-orange)] shrink-0" />
      <select
        aria-label="Site Filter"
        value={selectedWarehouseId}
        onChange={(e) => setSelectedWarehouseId(e.target.value)}
        className="bg-transparent text-[11px] sm:text-xs font-semibold text-[var(--text-primary)] outline-none cursor-pointer w-full min-w-0 sm:max-w-[190px] truncate"
      >
        <option value="ALL" className="dark:bg-[#0e1220]">
          {lang === 'ar'
            ? `جميع المواقع (${data.warehouses.length})`
            : `All ${data.warehouses.length} Sites (HQ + Projects)`}
        </option>
        {data.warehouses.map((w) => (
          <option key={w.id} value={w.id} className="dark:bg-[#0e1220]">
            {w.code} — {lang === 'ar' ? w.name_ar : w.name}
          </option>
        ))}
      </select>
    </div>
  );
};

export default WarehouseSelector;
