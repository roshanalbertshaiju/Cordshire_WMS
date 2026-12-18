import React, { createContext, useCallback, useContext, useState, ReactNode } from 'react';
import { CheckCircle2, AlertTriangle, XCircle, Info, X } from 'lucide-react';

export type ToastType = 'success' | 'warning' | 'error' | 'info';

export interface ToastInput {
  type: ToastType;
  title: string;
  message?: string;
  actionLabel?: string;
  onAction?: () => void;
}

interface ToastItem extends ToastInput {
  id: string;
}

interface ToastContextType {
  showToast: (toast: ToastInput) => void;
}

const ToastContext = createContext<ToastContextType | undefined>(undefined);

const ICONS: Record<ToastType, React.ElementType> = {
  success: CheckCircle2,
  warning: AlertTriangle,
  error: XCircle,
  info: Info,
};

const STYLES: Record<ToastType, string> = {
  success: 'border-emerald-500/40 bg-emerald-50 dark:bg-[#0e1b18] text-emerald-900 dark:text-emerald-100',
  warning: 'border-amber-500/40 bg-amber-50 dark:bg-[#1c160d] text-amber-900 dark:text-amber-100',
  error: 'border-rose-500/40 bg-rose-50 dark:bg-[#1e0f14] text-rose-900 dark:text-rose-100',
  info: 'border-sky-500/40 bg-sky-50 dark:bg-[#0f1722] text-sky-900 dark:text-sky-100',
};

const ICON_COLORS: Record<ToastType, string> = {
  success: 'text-emerald-600 dark:text-emerald-400',
  warning: 'text-amber-600 dark:text-amber-400',
  error: 'text-rose-600 dark:text-rose-400',
  info: 'text-sky-600 dark:text-sky-400',
};

export const ToastProvider: React.FC<{ children: ReactNode }> = ({ children }) => {
  const [toasts, setToasts] = useState<ToastItem[]>([]);

  const dismiss = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const showToast = useCallback(
    (input: ToastInput) => {
      const id = `tst-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
      setToasts((prev) => [...prev.slice(-3), { ...input, id }]);
      setTimeout(() => {
        dismiss(id);
      }, 4800);
    },
    [dismiss]
  );

  return (
    <ToastContext.Provider value={{ showToast }}>
      {children}
      <div className="fixed bottom-4 end-4 z-[70] flex flex-col gap-2 w-80 max-w-[92vw] no-print pointer-events-none">
        {toasts.map((toast) => {
          const Icon = ICONS[toast.type];
          return (
            <div
              key={toast.id}
              className={`pointer-events-auto flex items-start gap-2.5 p-3.5 rounded-xl border shadow-xl backdrop-blur-md transition-all ${STYLES[toast.type]}`}
            >
              <Icon size={17} className={`shrink-0 mt-0.5 ${ICON_COLORS[toast.type]}`} />
              <div className="flex-1 min-w-0 text-xs">
                <div className="font-bold">{toast.title}</div>
                {toast.message && <div className="opacity-85 mt-0.5">{toast.message}</div>}
                {toast.actionLabel && toast.onAction && (
                  <button
                    type="button"
                    onClick={() => {
                      toast.onAction?.();
                      dismiss(toast.id);
                    }}
                    className="mt-2 px-2.5 py-1 rounded-md bg-orange-500 hover:bg-orange-600 text-white font-semibold text-[11px]"
                  >
                    {toast.actionLabel}
                  </button>
                )}
              </div>
              <button
                type="button"
                onClick={() => dismiss(toast.id)}
                className="p-0.5 opacity-60 hover:opacity-100 shrink-0"
              >
                <X size={14} />
              </button>
            </div>
          );
        })}
      </div>
    </ToastContext.Provider>
  );
};

export const useToast = (): ToastContextType => {
  const ctx = useContext(ToastContext);
  if (!ctx) throw new Error('useToast must be used within ToastProvider');
  return ctx;
};
