import React, { useMemo, useState, useRef, useEffect } from 'react';
import { Search, ChevronDown, Check } from 'lucide-react';
import { useAssetHub } from '../../store/assetHubStore';
import { StatusBadge } from './StatusBadge';

interface AssetComboboxProps {
  value: string;
  onChange: (assetId: string) => void;
  placeholder?: string;
  excludeStatuses?: string[];
}

export const AssetCombobox: React.FC<AssetComboboxProps> = ({
  value,
  onChange,
  placeholder = 'Search any of 1,689+ assets by code, serial, plate, or description...',
  excludeStatuses = ['DISPOSED'],
}) => {
  const { data } = useAssetHub();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const wrapperRef = useRef<HTMLDivElement>(null);

  const whMap = useMemo(() => new Map(data.warehouses.map((w) => [w.id, w.code])), [data.warehouses]);
  const selected = useMemo(() => data.assets.find((a) => a.id === value) || null, [data.assets, value]);

  useEffect(() => {
    const handler = (e: MouseEvent) => {
      if (wrapperRef.current && !wrapperRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', handler);
    return () => document.removeEventListener('mousedown', handler);
  }, []);

  const matches = useMemo(() => {
    const q = query.trim().toLowerCase();
    return data.assets
      .filter((a) => !excludeStatuses.includes(a.status))
      .filter((a) => {
        if (!q) return true;
        return (
          a.asset_code.toLowerCase().includes(q) ||
          (a.old_code && a.old_code.toLowerCase().includes(q)) ||
          (a.serial_no && a.serial_no.toLowerCase().includes(q)) ||
          (a.plate_no && a.plate_no.toLowerCase().includes(q)) ||
          a.description.toLowerCase().includes(q)
        );
      })
      .slice(0, 40);
  }, [data.assets, query, excludeStatuses]);

  return (
    <div ref={wrapperRef} className="relative">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        className="glass-input w-full flex items-center justify-between gap-2 text-start"
      >
        <span className="truncate">
          {selected ? (
            <>
              <strong className="font-mono text-orange-500 me-1.5">{selected.asset_code}</strong>
              <span>{selected.description}</span>
              <span className="text-slate-400 ms-1.5 font-mono text-[10.5px]">
                ({whMap.get(selected.warehouse_id) || 'HQ'})
              </span>
            </>
          ) : (
            <span className="text-slate-400">{placeholder}</span>
          )}
        </span>
        <ChevronDown size={14} className="text-slate-400 shrink-0" />
      </button>

      {open && (
        <div className="absolute z-40 mt-1 w-full rounded-xl border border-wms-border-subtle bg-white dark:bg-[#0e1220] shadow-2xl overflow-hidden">
          <div className="p-2 border-b border-wms-border-subtle relative">
            <Search size={13} className="absolute start-4 top-1/2 -translate-y-1/2 text-slate-400" />
            <input
              autoFocus
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={placeholder}
              className="glass-input w-full ps-8 text-xs"
            />
          </div>
          <div className="max-h-56 overflow-y-auto divide-y divide-wms-border-subtle">
            {matches.length === 0 ? (
              <div className="p-4 text-center text-xs text-slate-500">No assets matched "{query}"</div>
            ) : (
              matches.map((a) => (
                <button
                  key={a.id}
                  type="button"
                  onClick={() => {
                    onChange(a.id);
                    setOpen(false);
                  }}
                  className={`w-full px-3 py-2 text-start flex items-center justify-between gap-2 hover:bg-orange-500/10 text-xs ${
                    a.id === value ? 'bg-orange-500/10' : ''
                  }`}
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5">
                      <span className="font-mono font-bold text-orange-500">{a.asset_code}</span>
                      <span className="text-[10px] font-mono text-slate-400">
                        {whMap.get(a.warehouse_id)}
                      </span>
                      {a.id === value && <Check size={12} className="text-orange-500" />}
                    </div>
                    <div className="truncate text-slate-700 dark:text-slate-200">{a.description}</div>
                  </div>
                  <StatusBadge value={a.status} className="shrink-0" />
                </button>
              ))
            )}
          </div>
        </div>
      )}
    </div>
  );
};

export default AssetCombobox;
