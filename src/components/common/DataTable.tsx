import React, { useState, useMemo } from 'react';
import { ChevronLeft, ChevronRight, Inbox, ArrowUpDown, ArrowUp, ArrowDown } from 'lucide-react';

export interface Column<T> {
  key: string;
  header: React.ReactNode;
  render: (row: T) => React.ReactNode;
  sortValue?: (row: T) => string | number;
  className?: string;
}

interface DataTableProps<T> {
  data: T[];
  columns: Column<T>[];
  keyExtractor: (row: T) => string;
  onRowClick?: (row: T) => void;
  pageSize?: number;
  emptyMessage?: string;
  emptyAction?: React.ReactNode;
  selectable?: boolean;
  selectedIds?: Set<string>;
  onToggleSelect?: (id: string) => void;
  onToggleSelectAll?: (ids: string[], checked: boolean) => void;
}

export function DataTable<T>({
  data,
  columns,
  keyExtractor,
  onRowClick,
  pageSize = 25,
  emptyMessage = 'No records found',
  emptyAction,
  selectable = false,
  selectedIds,
  onToggleSelect,
  onToggleSelectAll,
}: DataTableProps<T>) {
  const [page, setPage] = useState(1);
  const [sortKey, setSortKey] = useState<string | null>(null);
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('asc');

  const sortedData = useMemo(() => {
    if (!sortKey) return data;
    const col = columns.find((c) => c.key === sortKey);
    if (!col?.sortValue) return data;
    const fn = col.sortValue;
    return [...data].sort((a, b) => {
      const va = fn(a);
      const vb = fn(b);
      if (typeof va === 'number' && typeof vb === 'number') {
        return sortDir === 'asc' ? va - vb : vb - va;
      }
      return sortDir === 'asc'
        ? String(va).localeCompare(String(vb))
        : String(vb).localeCompare(String(va));
    });
  }, [data, columns, sortKey, sortDir]);

  const totalPages = Math.max(1, Math.ceil(sortedData.length / pageSize));
  const safePage = Math.min(page, totalPages);

  const pagedData = useMemo(() => {
    const start = (safePage - 1) * pageSize;
    return sortedData.slice(start, start + pageSize);
  }, [sortedData, safePage, pageSize]);

  const toggleSort = (col: Column<T>) => {
    if (!col.sortValue) return;
    if (sortKey === col.key) {
      setSortDir((d) => (d === 'asc' ? 'desc' : 'asc'));
    } else {
      setSortKey(col.key);
      setSortDir('asc');
    }
    setPage(1);
  };

  if (data.length === 0) {
    return (
      <div className="glass-panel rounded-[12px] min-h-[200px] sm:min-h-[220px] p-6 sm:p-10 flex flex-col items-center justify-center text-center gap-2.5">
        <Inbox size={30} className="text-[var(--text-muted)] opacity-80" />
        <p className="text-[13px] font-semibold text-[var(--text-primary)]">{emptyMessage}</p>
        {emptyAction}
      </div>
    );
  }

  const pageIds = pagedData.map(keyExtractor);
  const allPageSelected = selectable && pageIds.length > 0 && pageIds.every((id) => selectedIds?.has(id));

  return (
    <div className="glass-panel rounded-[12px] overflow-hidden max-w-full">
      <div className="overflow-x-auto max-w-full" style={{ WebkitOverflowScrolling: 'touch' }}>
        <table className="w-full text-start border-collapse">
          <thead>
            <tr className="border-b border-[var(--border-light)]">
              {selectable && (
                <th className="w-10 px-3 py-3.5 text-center">
                  <input
                    type="checkbox"
                    checked={allPageSelected}
                    onChange={(e) => onToggleSelectAll?.(pageIds, e.target.checked)}
                    className="accent-orange-500 cursor-pointer w-4 h-4 sm:w-3.5 sm:h-3.5"
                  />
                </th>
              )}
              {columns.map((col) => {
                const isSortable = Boolean(col.sortValue);
                const isSorted = sortKey === col.key;
                return (
                  <th
                    key={col.key}
                    onClick={isSortable ? () => toggleSort(col) : undefined}
                    className={`px-2.5 sm:px-3.5 py-2.5 sm:py-3 text-start text-[10.5px] sm:text-[11px] font-bold uppercase tracking-[0.04em] text-[var(--text-secondary)] font-display whitespace-nowrap ${
                      isSortable ? 'cursor-pointer hover:text-[var(--accent-orange)] select-none' : ''
                    } ${col.className || ''}`}
                  >
                    <span className="inline-flex items-center gap-1">
                      {col.header}
                      {isSortable &&
                        (isSorted ? (
                          sortDir === 'asc' ? (
                            <ArrowUp size={11} className="text-[var(--accent-orange)]" />
                          ) : (
                            <ArrowDown size={11} className="text-[var(--accent-orange)]" />
                          )
                        ) : (
                          <ArrowUpDown size={11} className="opacity-35" />
                        ))}
                    </span>
                  </th>
                );
              })}
            </tr>
          </thead>
          <tbody className="divide-y divide-[var(--border-light)] text-[12px] sm:text-[13px]">
            {pagedData.map((row) => {
              const id = keyExtractor(row);
              const checked = selectedIds?.has(id) || false;
              return (
                <tr
                  key={id}
                  onClick={onRowClick ? () => onRowClick(row) : undefined}
                  className={`transition-colors ${checked ? 'bg-orange-500/8' : ''} ${
                    onRowClick
                      ? 'cursor-pointer hover:bg-orange-500/5 dark:hover:bg-orange-500/10'
                      : 'hover:bg-slate-50/60 dark:hover:bg-white/[0.02]'
                  }`}
                >
                  {selectable && (
                    <td className="px-3 py-3.5 text-center" onClick={(e) => e.stopPropagation()}>
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => onToggleSelect?.(id)}
                        className="accent-orange-500 cursor-pointer w-4 h-4 sm:w-3.5 sm:h-3.5"
                      />
                    </td>
                  )}
                  {columns.map((col) => (
                    <td key={col.key} className={`px-2.5 sm:px-3.5 py-2.5 sm:py-3 text-[var(--text-primary)] align-middle ${col.className || ''}`}>
                      {col.render(row)}
                    </td>
                  ))}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {sortedData.length > pageSize && (
        <div className="flex flex-wrap items-center justify-between gap-2 px-3 sm:px-[18px] py-2.5 sm:py-3 border-t border-[var(--border-light)] text-xs text-[var(--text-secondary)]">
          <span>
            Showing {(safePage - 1) * pageSize + 1}–{Math.min(safePage * pageSize, sortedData.length)} of{' '}
            {sortedData.length.toLocaleString()}
          </span>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              disabled={safePage <= 1}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              className="min-w-[40px] min-h-[40px] sm:min-w-0 sm:min-h-0 flex items-center justify-center p-2 sm:p-1.5 rounded-[6px] bg-[var(--bg-surface)] border border-[var(--border-light)] disabled:opacity-40 hover:border-[var(--accent-orange)] transition-colors"
              aria-label="Previous page"
            >
              <ChevronLeft size={16} className="sm:w-3.5 sm:h-3.5" />
            </button>
            <span className="px-2 font-mono font-semibold text-[var(--text-primary)]">
              {safePage} / {totalPages}
            </span>
            <button
              type="button"
              disabled={safePage >= totalPages}
              onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
              className="min-w-[40px] min-h-[40px] sm:min-w-0 sm:min-h-0 flex items-center justify-center p-2 sm:p-1.5 rounded-[6px] bg-[var(--bg-surface)] border border-[var(--border-light)] disabled:opacity-40 hover:border-[var(--accent-orange)] transition-colors"
              aria-label="Next page"
            >
              <ChevronRight size={16} className="sm:w-3.5 sm:h-3.5" />
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

export default DataTable;
