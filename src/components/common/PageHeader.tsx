import React from 'react';

interface PageHeaderProps {
  title: React.ReactNode;
  subtitle?: React.ReactNode;
  icon?: React.ElementType;
  badge?: React.ReactNode;
  actions?: React.ReactNode;
}

export const PageHeader: React.FC<PageHeaderProps> = ({ title, subtitle, badge, actions }) => (
  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 sm:gap-4 min-w-0">
    <div className="min-w-0">
      <h1 className="text-[19px] sm:text-[22px] font-bold tracking-[-0.01em] text-[var(--text-primary)] flex items-center flex-wrap gap-2.5 font-display m-0">
        <span className="truncate">{title}</span>
        {badge && (
          <span className="px-2 py-0.5 rounded-[4px] border border-[var(--border-light)] bg-[var(--bg-deep)] text-[10px] font-bold uppercase tracking-[0.05em] text-[var(--text-secondary)] shrink-0">
            {badge}
          </span>
        )}
      </h1>
      {subtitle && (
        <p className="text-[12.5px] sm:text-[13px] text-[var(--text-secondary)] mt-1 mb-0">
          {subtitle}
        </p>
      )}
    </div>
    {actions && <div className="flex items-center gap-2 sm:gap-2.5 flex-wrap w-full sm:w-auto shrink-0">{actions}</div>}
  </div>
);

export default PageHeader;
