import React from 'react';
import type { LucideIcon } from 'lucide-react';

type Accent = 'sky' | 'emerald' | 'blue' | 'orange' | 'amber' | 'rose';

const ACCENTS: Record<Accent, { iconColor: string; valueColor?: string; dangerBorder?: string }> = {
  sky: { iconColor: 'text-[var(--accent-cyan)]' },
  emerald: { iconColor: 'text-[var(--accent-emerald)]' },
  blue: { iconColor: 'text-sky-400' },
  orange: { iconColor: 'text-[var(--accent-orange)]' },
  amber: { iconColor: 'text-[var(--accent-amber)]' },
  rose: { iconColor: 'text-[var(--accent-ruby)]', dangerBorder: 'border-rose-500/40' },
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
      className={`glass-panel rounded-[12px] p-3.5 sm:p-[18px] flex items-center gap-3 sm:gap-3.5 min-w-0 transition-all ${
        a.dangerBorder || ''
      } ${onClick ? 'cursor-pointer' : ''} ${active ? 'ring-2 ring-orange-500/60 border-[var(--accent-orange)]' : ''}`}
    >
      <div className="w-11 h-11 rounded-[10px] shrink-0 flex items-center justify-center border border-[var(--border-light)] bg-slate-50 dark:bg-white/[0.03]">
        <Icon size={22} className={a.iconColor} />
      </div>
      <div className="flex flex-col min-w-0 flex-1">
        <div className="flex items-center justify-between gap-2">
          <span className="text-[10px] font-semibold uppercase tracking-[0.05em] text-[var(--text-secondary)] truncate">
            {label}
          </span>
          {badge && (
            <span className="text-[9.5px] font-bold px-1.5 py-0.5 rounded-[4px] border border-emerald-500/25 bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 shrink-0">
              {badge}
            </span>
          )}
        </div>
        <div className="mt-0.5 flex items-baseline gap-1.5">
          <strong className="text-[19px] sm:text-[22px] font-extrabold text-[var(--text-primary)] font-display leading-tight">
            {value}
          </strong>
          {unit && <span className="text-[11px] font-semibold text-[var(--text-secondary)]">{unit}</span>}
        </div>
        {sub && (
          <p className="text-[10px] text-[var(--text-muted)] mt-1 truncate m-0">
            {sub}
          </p>
        )}
      </div>
    </div>
  );
};

export default StatCard;
