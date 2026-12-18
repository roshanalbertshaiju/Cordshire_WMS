import React, { Component, ErrorInfo, ReactNode } from 'react';
import { AlertTriangle, RefreshCw, RotateCcw } from 'lucide-react';

interface Props {
  children: ReactNode;
}

interface State {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends Component<Props, State> {
  state: State = { hasError: false, message: '' };

  static getDerivedStateFromError(error: Error): State {
    return { hasError: true, message: error.message || 'Unexpected rendering error' };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('RUWA Asset Hub ErrorBoundary:', error, info);
  }

  render() {
    if (!this.state.hasError) return this.props.children;
    return (
      <div className="min-h-screen flex items-center justify-center p-6 bg-slate-50 dark:bg-[#090c15] text-slate-900 dark:text-white">
        <div className="max-w-md w-full glass-panel p-6 text-center space-y-4">
          <div className="w-12 h-12 rounded-xl bg-rose-500/15 text-rose-500 flex items-center justify-center mx-auto">
            <AlertTriangle size={24} />
          </div>
          <h2 className="text-lg font-bold">RUWA Asset Hub — Recovery Mode</h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 font-mono">{this.state.message}</p>
          <div className="flex items-center justify-center gap-2 pt-2">
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="px-4 py-2 rounded-lg bg-orange-500 hover:bg-orange-600 text-white text-xs font-semibold flex items-center gap-1.5"
            >
              <RefreshCw size={13} /> Reload App
            </button>
            <button
              type="button"
              onClick={() => {
                localStorage.removeItem('ruwa_asset_hub_state_v1');
                window.location.reload();
              }}
              className="px-4 py-2 rounded-lg border border-wms-border-subtle text-xs font-semibold flex items-center gap-1.5"
            >
              <RotateCcw size={13} /> Reset Local Cache
            </button>
          </div>
        </div>
      </div>
    );
  }
}

export default ErrorBoundary;
