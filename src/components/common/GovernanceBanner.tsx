import React from 'react';
import { ShieldCheck } from 'lucide-react';

interface GovernanceBannerProps {
  title: string;
  description: string;
}

export const GovernanceBanner: React.FC<GovernanceBannerProps> = ({ title, description }) => (
  <div className="flex items-start gap-3 px-4 py-3 rounded-[12px] border border-[rgba(249,115,22,0.28)] bg-[rgba(249,115,22,0.06)] text-xs no-print">
    <div className="w-7 h-7 rounded-[8px] bg-orange-500/15 text-[var(--accent-orange)] flex items-center justify-center shrink-0 mt-0.5">
      <ShieldCheck size={15} />
    </div>
    <div className="min-w-0">
      <div className="font-bold font-display text-[var(--accent-orange)]">{title}</div>
      <div className="text-[var(--text-secondary)] mt-0.5">{description}</div>
    </div>
  </div>
);

export default GovernanceBanner;
