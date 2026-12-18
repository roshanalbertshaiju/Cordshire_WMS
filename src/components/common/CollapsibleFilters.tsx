import React, { useState } from 'react';
import { SlidersHorizontal, ChevronDown, ChevronUp, RotateCcw } from 'lucide-react';

interface CollapsibleFiltersProps {
  /** Number of currently active filters (excluding search), shown as a badge on the toggle button. */
  activeCount: number;
  /** Callback to clear all active filters. Shown inside the expanded mobile panel when activeCount > 0. */
  onReset?: () => void;
  /** Search bar node rendered always-visible on both mobile and desktop. */
  searchSlot: React.ReactNode;
  /** Filter chips / dropdowns rendered inline on desktop (`sm:`) and inside a collapsible panel on mobile. */
  children: React.ReactNode;
  /** Optional quick-filter chips row rendered above the toolbar on desktop, and inside the panel on mobile. */
  chipsSlot?: React.ReactNode;
}

export const CollapsibleFilters: React.FC<CollapsibleFiltersProps> = ({
  activeCount,
  onReset,
  searchSlot,
  chipsSlot,
  children,
}) => {
  const [open, setOpen] = useState(false);

  return (
    <div className="space-y-2.5 sm:space-y-3">
      {/* Desktop chips row (always visible on sm+) */}
      {chipsSlot && <div className="hidden sm:flex flex-wrap items-center gap-1.5">{chipsSlot}</div>}

      {/* Always-visible search row + mobile Filters toggle */}
      <div className="flex flex-wrap items-center justify-between gap-2 sm:gap-3.5">
        <div className="flex items-center gap-2 w-full sm:flex-1 sm:min-w-[240px] sm:max-w-[380px]">
          <div className="flex-1 min-w-0">{searchSlot}</div>
          <button
            type="button"
            onClick={() => setOpen((v) => !v)}
            aria-expanded={open}
            className={`sm:hidden shrink-0 h-10 px-3 rounded-[8px] border text-xs font-semibold inline-flex items-center gap-1.5 transition-colors ${
              open || activeCount > 0
                ? 'border-[var(--accent-orange)] bg-orange-500/10 text-[var(--accent-orange)]'
                : 'border-[var(--border-light)] bg-[var(--bg-surface)] text-[var(--text-primary)]'
            }`}
          >
            <SlidersHorizontal size={14} />
            <span>Filters</span>
            {activeCount > 0 && (
              <span className="min-w-[18px] h-[18px] px-1 rounded-full bg-[var(--accent-orange)] text-white text-[10px] font-bold flex items-center justify-center leading-none">
                {activeCount}
              </span>
            )}
            {open ? <ChevronUp size={13} /> : <ChevronDown size={13} />}
          </button>
        </div>

        {/* Desktop inline filters (always visible on sm+) */}
        <div className="hidden sm:flex flex-wrap items-center gap-2">{children}</div>
      </div>

      {/* Mobile collapsible panel */}
      {open && (
        <div className="sm:hidden glass-panel p-3.5 space-y-3 rounded-[12px]">
          {chipsSlot && (
            <div className="space-y-1.5">
              <div className="text-[10px] font-bold uppercase tracking-[0.06em] text-[var(--text-muted)]">
                Quick Filters
              </div>
              <div className="flex flex-wrap items-center gap-1.5">{chipsSlot}</div>
            </div>
          )}

          <div className="space-y-2">
            <div className="text-[10px] font-bold uppercase tracking-[0.06em] text-[var(--text-muted)]">
              Filter Criteria
            </div>
            <div className="grid grid-cols-1 gap-2 [&>select]:w-full [&>select]:h-10">
              {children}
            </div>
          </div>

          <div className="flex items-center justify-between gap-2 pt-2 border-t border-[var(--border-light)]">
            {activeCount > 0 && onReset ? (
              <button
                type="button"
                onClick={onReset}
                className="h-9 px-3 rounded-[8px] border border-[var(--border-light)] text-xs font-semibold text-rose-500 inline-flex items-center gap-1.5"
              >
                <RotateCcw size={13} />
                Clear ({activeCount})
              </button>
            ) : (
              <span className="text-[11px] text-[var(--text-muted)]">No active filters</span>
            )}
            <button
              type="button"
              onClick={() => setOpen(false)}
              className="glass-button-sm h-9 px-4"
            >
              Done
            </button>
          </div>
        </div>
      )}
    </div>
  );
};

export default CollapsibleFilters;
