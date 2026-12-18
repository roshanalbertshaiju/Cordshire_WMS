import React from 'react';
import { useLanguage } from '../../context/LanguageContext';

interface StatusBadgeProps {
  value: string;
  className?: string;
}

const STYLE_MAP: Record<string, { label: string; labelAr: string; style: string; dot: string }> = {
  WORKING: {
    label: 'Working',
    labelAr: 'يعمل',
    style: 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border-emerald-500/25',
    dot: 'bg-emerald-500',
  },
  GOOD_CONDITION: {
    label: 'Good Condition',
    labelAr: 'حالة جيدة',
    style: 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border-emerald-500/25',
    dot: 'bg-emerald-500',
  },
  UNDER_MAINTENANCE: {
    label: 'Under Maintenance',
    labelAr: 'تحت الصيانة',
    style: 'bg-amber-500/10 text-amber-600 dark:text-amber-400 border-amber-500/25',
    dot: 'bg-amber-500',
  },
  IN_TRANSIT: {
    label: 'In Transit',
    labelAr: 'قيد النقل',
    style: 'bg-sky-500/10 text-sky-600 dark:text-sky-400 border-sky-500/25',
    dot: 'bg-sky-500',
  },
  BAD_CONDITION: {
    label: 'Bad Condition',
    labelAr: 'حالة سيئة',
    style: 'bg-orange-500/10 text-orange-600 dark:text-orange-400 border-orange-500/25',
    dot: 'bg-orange-500',
  },
  DAMAGED: {
    label: 'Damaged',
    labelAr: 'تالف',
    style: 'bg-rose-500/10 text-rose-600 dark:text-rose-400 border-rose-500/25',
    dot: 'bg-rose-500',
  },
  DISPOSED: {
    label: 'Disposed',
    labelAr: 'مستبعد',
    style: 'bg-slate-500/10 text-slate-500 border-slate-500/25',
    dot: 'bg-slate-400',
  },
  requested: {
    label: 'Requested',
    labelAr: 'مطلوب',
    style: 'bg-amber-500/10 text-amber-600 dark:text-amber-400 border-amber-500/25',
    dot: 'bg-amber-500',
  },
  in_transit: {
    label: 'In Transit',
    labelAr: 'قيد النقل',
    style: 'bg-sky-500/10 text-sky-600 dark:text-sky-400 border-sky-500/25',
    dot: 'bg-sky-500',
  },
  received: {
    label: 'Received',
    labelAr: 'تم الاستلام',
    style: 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border-emerald-500/25',
    dot: 'bg-emerald-500',
  },
  cancelled: {
    label: 'Cancelled',
    labelAr: 'ملغى',
    style: 'bg-slate-500/10 text-slate-500 border-slate-500/25',
    dot: 'bg-slate-400',
  },
  open: {
    label: 'Open',
    labelAr: 'مفتوح',
    style: 'bg-rose-500/10 text-rose-600 dark:text-rose-400 border-rose-500/25',
    dot: 'bg-rose-500',
  },
  in_progress: {
    label: 'In Progress',
    labelAr: 'قيد التنفيذ',
    style: 'bg-amber-500/10 text-amber-600 dark:text-amber-400 border-amber-500/25',
    dot: 'bg-amber-500',
  },
  completed: {
    label: 'Completed',
    labelAr: 'مكتمل',
    style: 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border-emerald-500/25',
    dot: 'bg-emerald-500',
  },
  draft: {
    label: 'Draft',
    labelAr: 'مسودة',
    style: 'bg-slate-500/10 text-slate-500 border-slate-500/25',
    dot: 'bg-slate-400',
  },
  posted: {
    label: 'Posted',
    labelAr: 'مرحّل',
    style: 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border-emerald-500/25',
    dot: 'bg-emerald-500',
  },
  approved: {
    label: 'Approved',
    labelAr: 'معتمد',
    style: 'bg-sky-500/10 text-sky-600 dark:text-sky-400 border-sky-500/25',
    dot: 'bg-sky-500',
  },
  issued: {
    label: 'Issued',
    labelAr: 'تم الصرف',
    style: 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border-emerald-500/25',
    dot: 'bg-emerald-500',
  },
  rejected: {
    label: 'Rejected',
    labelAr: 'مرفوض',
    style: 'bg-rose-500/10 text-rose-600 dark:text-rose-400 border-rose-500/25',
    dot: 'bg-rose-500',
  },
  reversed: {
    label: 'Reversed',
    labelAr: 'ملغى / معكوس',
    style: 'bg-rose-500/10 text-rose-600 dark:text-rose-400 border-rose-500/25',
    dot: 'bg-rose-500',
  },
  returned: {
    label: 'Returned',
    labelAr: 'مرتجع',
    style: 'bg-amber-500/10 text-amber-600 dark:text-amber-400 border-amber-500/25',
    dot: 'bg-amber-500',
  },
  overage: {
    label: 'Overage',
    labelAr: 'فائض',
    style: 'bg-sky-500/10 text-sky-600 dark:text-sky-400 border-sky-500/25',
    dot: 'bg-sky-500',
  },
  expired: {
    label: 'Expired',
    labelAr: 'منتهي',
    style: 'bg-rose-500/10 text-rose-600 dark:text-rose-400 border-rose-500/25',
    dot: 'bg-rose-500',
  },
  expiring_soon: {
    label: 'Expiring <30d',
    labelAr: 'ينتهي قريباً',
    style: 'bg-amber-500/10 text-amber-600 dark:text-amber-400 border-amber-500/25',
    dot: 'bg-amber-500',
  },
  valid: {
    label: 'Valid',
    labelAr: 'ساري',
    style: 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border-emerald-500/25',
    dot: 'bg-emerald-500',
  },
};

export const StatusBadge: React.FC<StatusBadgeProps> = ({ value, className = '' }) => {
  const { lang } = useLanguage();
  const cfg = STYLE_MAP[value] || {
    label: value.replace(/_/g, ' '),
    labelAr: value.replace(/_/g, ' '),
    style: 'bg-slate-500/10 text-slate-600 dark:text-slate-300 border-slate-500/20',
    dot: 'bg-slate-400',
  };

  return (
    <span
      className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-[4px] text-[10px] font-bold tracking-[0.05em] border uppercase font-display whitespace-nowrap ${cfg.style} ${className}`}
    >
      {lang === 'ar' ? cfg.labelAr : cfg.label}
    </span>
  );
};

export default StatusBadge;
