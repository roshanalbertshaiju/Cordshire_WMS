import React from 'react';
import { X } from 'lucide-react';

interface ModalProps {
  open: boolean;
  onClose: () => void;
  title: React.ReactNode;
  subtitle?: React.ReactNode;
  maxWidthClass?: string;
  children: React.ReactNode;
}

export const Modal: React.FC<ModalProps> = ({
  open,
  onClose,
  title,
  subtitle,
  maxWidthClass = 'max-w-2xl',
  children,
}) => {
  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-2 sm:p-4 bg-[#090c15]/85 backdrop-blur-md modal-print-overlay">
      <div
        className={`w-full ${maxWidthClass} bg-[var(--bg-surface)] border border-[rgba(249,115,22,0.25)] rounded-[14px] sm:rounded-[16px] shadow-2xl max-h-[94dvh] sm:max-h-[90vh] flex flex-col overflow-hidden modal-print-dialog`}
      >
        <div className="flex items-center justify-between gap-2 px-4 sm:px-6 py-3 sm:py-4 border-b border-[var(--border-light)] no-print">
          <div className="min-w-0">
            <h3 className="text-[15px] sm:text-[16px] font-extrabold font-display text-[var(--text-primary)] truncate m-0">{title}</h3>
            {subtitle && <p className="text-xs text-[var(--text-secondary)] truncate mt-0.5 mb-0">{subtitle}</p>}
          </div>
          <button
            type="button"
            onClick={onClose}
            className="shrink-0 p-2 rounded-lg text-[var(--text-secondary)] hover:text-[var(--accent-orange)] hover:bg-slate-100 dark:hover:bg-white/5 transition-colors"
          >
            <X size={18} />
          </button>
        </div>
        <div className="p-4 sm:p-6 overflow-y-auto flex-1 modal-print-body">{children}</div>
      </div>
    </div>
  );
};

export default Modal;
