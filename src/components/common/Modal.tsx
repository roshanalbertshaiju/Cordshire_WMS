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
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#090c15]/85 backdrop-blur-md no-print">
      <div
        className={`w-full ${maxWidthClass} bg-[var(--bg-surface)] border border-[rgba(249,115,22,0.25)] rounded-[16px] shadow-2xl max-h-[90vh] flex flex-col overflow-hidden`}
      >
        <div className="flex items-center justify-between px-6 py-4 border-b border-[var(--border-light)]">
          <div className="min-w-0">
            <h3 className="text-[16px] font-extrabold font-display text-[var(--text-primary)] truncate m-0">{title}</h3>
            {subtitle && <p className="text-xs text-[var(--text-secondary)] truncate mt-0.5 mb-0">{subtitle}</p>}
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-[var(--text-secondary)] hover:text-[var(--accent-orange)] hover:bg-slate-100 dark:hover:bg-white/5 transition-colors"
          >
            <X size={18} />
          </button>
        </div>
        <div className="p-6 overflow-y-auto flex-1">{children}</div>
      </div>
    </div>
  );
};

export default Modal;
