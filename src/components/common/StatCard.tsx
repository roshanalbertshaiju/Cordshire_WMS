import React from 'react';
import type { LucideIcon } from 'lucide-react';

type Accent = 'sky' | 'emerald' | 'blue' | 'orange' | 'amber' | 'rose';

const ACCENTS: Record<
  Accent,
  { hex: string; bg: string; hoverBorder: string; dangerBorder?: string }
> = {
  sky: { hex: '#0284c7', bg: 'rgba(2, 132, 199, 0.1)', hoverBorder: 'hover:border-sky-500/40' },
  emerald: { hex: '#059669', bg: 'rgba(5, 150, 105, 0.1)', hoverBorder: 'hover:border-emerald-500/40' },
  blue: { hex: '#2563eb', bg: 'rgba(37, 99, 235, 0.1)', hoverBorder: 'hover:border-blue-500/40' },
  orange: { hex: '#f97316', bg: 'rgba(249, 115, 22, 0.1)', hoverBorder: 'hover:border-orange-500/40' },
  amber: { hex: '#f59e0b', bg: 'rgba(245, 158, 11, 0.1)', hoverBorder: 'hover:border-amber-500/40' },
  rose: {
    hex: '#ef4444',
    bg: 'rgba(239, 68, 68, 0.1)',
    hoverBorder: 'hover:border-rose-500/40',
    dangerBorder: 'border-rose-500/35',
  },
};

interface StatCardProps {
  label: string;
  value: React.ReactNode;
  unit?: string;
  sub?: React.ReactNode;
  icon: LucideIcon;
  accent: Accent;
  badge?: React.ReactNode;
  onClick?: () => void;
  active?: boolean;
}

export const StatCard: React.FC<StatCardProps> = ({
  label,
  value,
  unit,
  sub,
  icon: Icon,
  accent,
  badge,
  onClick,
  active,
}) => {
  const a = ACCENTS[accent];
  return (
    <div
      onClick={onClick}
      aria-pressed={onClick && active !== undefined ? active : undefined}
      className={`glass-panel rounded-[12px] p-4 sm:p-5 flex items-center gap-3.5 sm:gap-4 min-w-0 transition-all ${
        a.dangerBorder || ''
      } ${onClick ? `cursor-pointer ${a.hoverBorder}` : ''} ${
        active ? 'ring-2 ring-orange-500/60 border-[var(--accent-orange)]' : ''
      }`}
    >
      <div
        className="w-11 h-11 rounded-[10px] shrink-0 flex items-center justify-center"
        style={{ background: a.bg }}
      >
        <Icon size={20} color={a.hex} />
      </div>
      <div className="flex flex-col min-w-0 flex-1">
        <div className="flex items-center justify-between gap-2">
          <span className="text-[11px] font-semibold uppercase tracking-[0.04em] text-[var(--text-muted)] leading-snug">
            {label}
          </span>
          {badge && (
            <span className="text-[9.5px] font-bold px-1.5 py-0.5 rounded-[4px] border border-emerald-500/25 bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 shrink-0">
              {badge}
            </span>
          )}
        </div>
        <div className="mt-0.5 flex items-baseline gap-1.5">
          <strong
            className="text-[21px] sm:text-[24px] font-extrabold font-display leading-tight"
            style={{ color: a.hex }}
          >
            {value}
          </strong>
          {unit && <span className="text-[11px] font-semibold text-[var(--text-secondary)]">{unit}</span>}
        </div>
        {sub && (
          <p className="text-[11px] text-[var(--text-muted)] mt-0.5 m-0 leading-snug">
            {sub}
          </p>
        )}
      </div>
    </div>
  );
};

export default StatCard;
