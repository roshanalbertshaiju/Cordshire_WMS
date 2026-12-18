import React from 'react';
import { Modal } from './Modal';

interface ConfirmDialogProps {
  open: boolean;
  onClose: () => void;
  onConfirm: () => void;
  title: string;
  message: string;
  confirmLabel?: string;
  danger?: boolean;
}

export const ConfirmDialog: React.FC<ConfirmDialogProps> = ({
  open,
  onClose,
  onConfirm,
  title,
  message,
  confirmLabel = 'Confirm',
  danger = false,
}) => (
  <Modal open={open} onClose={onClose} title={title} maxWidthClass="max-w-md">
    <p className="text-sm text-[var(--text-secondary)] mb-5">{message}</p>
    <div className="flex flex-wrap items-center justify-end gap-2 sm:gap-2.5 pt-3.5 border-t border-[var(--border-light)]">
      <button
        type="button"
        onClick={onClose}
        className="glass-button-secondary"
      >
        Cancel
      </button>
      <button
        type="button"
        onClick={() => {
          onConfirm();
          onClose();
        }}
        className={
          danger
            ? 'px-5 py-2.5 rounded-[8px] text-[13px] font-display font-semibold text-white bg-rose-600 hover:bg-rose-700 transition-colors'
            : 'glass-button'
        }
      >
        {confirmLabel}
      </button>
    </div>
  </Modal>
);

export default ConfirmDialog;
