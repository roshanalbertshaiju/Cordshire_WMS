import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Link } from 'react-router-dom';
import { MoreVertical, type LucideIcon } from 'lucide-react';

export interface RowActionItem {
  key: string;
  label: string;
  icon?: LucideIcon;
  onClick?: () => void;
  to?: string;
  disabled?: boolean;
  tone?: 'default' | 'primary' | 'success' | 'danger';
  hidden?: boolean;
}

interface RowActionMenuProps {
  items: RowActionItem[];
  ariaLabel?: string;
}

const TONE_CLASSES: Record<NonNullable<RowActionItem['tone']>, string> = {
  default: 'text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-white/10',
  primary: 'text-orange-600 dark:text-orange-400 hover:bg-orange-500/10',
  success: 'text-emerald-600 dark:text-emerald-400 hover:bg-emerald-500/10',
  danger: 'text-rose-600 dark:text-rose-400 hover:bg-rose-500/10',
};

export const RowActionMenu: React.FC<RowActionMenuProps> = ({ items, ariaLabel = 'Row actions' }) => {
  const visibleItems = items.filter((item) => !item.hidden);
  const [open, setOpen] = useState(false);
  const [coords, setCoords] = useState<{ top: number; left: number; openUp: boolean }>({
    top: 0,
    left: 0,
    openUp: false,
  });

  const triggerRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);

  const updatePosition = () => {
    const el = triggerRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const menuWidth = 192;
    const estimatedHeight = visibleItems.length * 36 + 12;
    const openUp = rect.bottom + estimatedHeight > window.innerHeight - 12 && rect.top > estimatedHeight;
    const left = Math.max(8, Math.min(rect.right - menuWidth, window.innerWidth - menuWidth - 8));
    const top = openUp ? rect.top - 6 : rect.bottom + 6;
    setCoords({ top, left, openUp });
  };

  useEffect(() => {
    if (!open) return;
    updatePosition();

    const handleMouseDown = (e: MouseEvent) => {
      const target = e.target as Node;
      if (triggerRef.current?.contains(target) || menuRef.current?.contains(target)) return;
      setOpen(false);
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    const handleViewportChange = () => setOpen(false);

    document.addEventListener('mousedown', handleMouseDown);
    document.addEventListener('keydown', handleKeyDown);
    window.addEventListener('scroll', handleViewportChange, true);
    window.addEventListener('resize', handleViewportChange);

    return () => {
      document.removeEventListener('mousedown', handleMouseDown);
      document.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('scroll', handleViewportChange, true);
      window.removeEventListener('resize', handleViewportChange);
    };
  }, [open, visibleItems.length]);

  if (visibleItems.length === 0) return null;

  return (
    <div className="inline-flex justify-end" onClick={(e) => e.stopPropagation()}>
      <button
        ref={triggerRef}
        type="button"
        aria-label={ariaLabel}
        aria-expanded={open}
        aria-haspopup="menu"
        onClick={(e) => {
          e.stopPropagation();
          setOpen((prev) => !prev);
        }}
        className={`min-w-[38px] min-h-[38px] sm:min-w-0 sm:min-h-0 flex items-center justify-center p-2 sm:p-1.5 rounded-lg border transition-colors ${
          open
            ? 'border-orange-500/60 bg-orange-500/10 text-orange-500'
            : 'border-wms-border-subtle text-slate-500 hover:text-orange-500 hover:border-orange-500/40'
        }`}
      >
        <MoreVertical size={14} />
      </button>

      {open &&
        createPortal(
          <div
            ref={menuRef}
            role="menu"
            style={{
              position: 'fixed',
              top: coords.top,
              left: coords.left,
              transform: coords.openUp ? 'translateY(-100%)' : undefined,
              width: 192,
              zIndex: 9999,
            }}
            className="rounded-xl border border-wms-border-subtle bg-white dark:bg-slate-900 shadow-xl py-1.5 text-xs"
            onClick={(e) => e.stopPropagation()}
          >
            {visibleItems.map((item) => {
              const Icon = item.icon;
              const toneClass = TONE_CLASSES[item.tone || 'default'];
              const baseClass = `w-full px-3 py-2 flex items-center gap-2 text-left font-medium transition-colors ${toneClass} ${
                item.disabled ? 'opacity-40 pointer-events-none' : ''
              }`;

              if (item.to && !item.disabled) {
                return (
                  <Link
                    key={item.key}
                    to={item.to}
                    role="menuitem"
                    onClick={() => setOpen(false)}
                    className={baseClass}
                  >
                    {Icon && <Icon size={13} className="shrink-0" />}
                    <span className="truncate">{item.label}</span>
                  </Link>
                );
              }

              return (
                <button
                  key={item.key}
                  type="button"
                  role="menuitem"
                  disabled={item.disabled}
                  onClick={() => {
                    setOpen(false);
                    item.onClick?.();
                  }}
                  className={baseClass}
                >
                  {Icon && <Icon size={13} className="shrink-0" />}
                  <span className="truncate">{item.label}</span>
                </button>
              );
            })}
          </div>,
          document.body
        )}
    </div>
  );
};

export default RowActionMenu;
