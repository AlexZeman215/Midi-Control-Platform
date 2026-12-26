import React from 'react';
import { RefreshCw, RotateCcw, AlertTriangle } from 'lucide-react';

interface State {
  hasError: boolean;
  errorMessage: string;
}

export class AppErrorBoundary extends React.Component<
  { children: React.ReactNode },
  State
> {
  public state: State = {
    hasError: false,
    errorMessage: '',
  };

  public static getDerivedStateFromError(error: Error): State {
    return {
      hasError: true,
      errorMessage: error?.message || 'Unexpected startup error.',
    };
  }

  public componentDidCatch(error: Error) {
    // Keep minimal diagnostic visibility in browser devtools without crashing
    console.error('[SignalHub] Startup boundary caught error:', error);
  }

  private handleReloadWithFreshCache = async () => {
    try {
      if ('caches' in window) {
        const keys = await caches.keys();
        await Promise.all(keys.map((k) => caches.delete(k)));
      }
      if ('serviceWorker' in navigator) {
        const regs = await navigator.serviceWorker.getRegistrations();
        await Promise.all(regs.map((r) => r.update().catch(() => undefined)));
      }
    } catch {
      // Ignore cleanup errors and reload anyway
    }
    window.location.reload();
  };

  private handleResetAndReload = async () => {
    try {
      localStorage.removeItem('signalhub.presets.v1');
      localStorage.removeItem('signalhub.activePresetId.v1');
      localStorage.removeItem('signalhub.virtualDevices.v1');
      localStorage.removeItem('signalhub.virtualUsb.v1');
      if ('caches' in window) {
        const keys = await caches.keys();
        await Promise.all(keys.map((k) => caches.delete(k)));
      }
      if ('serviceWorker' in navigator) {
        const regs = await navigator.serviceWorker.getRegistrations();
        await Promise.all(regs.map((r) => r.unregister().catch(() => false)));
      }
    } catch {
      // Ignore cleanup errors and reload anyway
    }
    window.location.reload();
  };

  public render() {
    if (!this.state.hasError) {
      return this.props.children;
    }

    return (
      <div className="min-h-screen bg-[#0F1115] text-[#E8ECF2] flex items-center justify-center p-6">
        <div className="w-full max-w-md rounded-lg bg-[#151820] border border-[#2F3646] p-6 shadow-2xl space-y-4">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-md bg-[#F59E0B]/15 border border-[#F59E0B]/40 flex items-center justify-center text-[#F59E0B] shrink-0">
              <AlertTriangle className="w-4 h-4" />
            </div>
            <div>
              <h1 className="text-sm font-semibold text-[#E8ECF2]">
                SignalHub needs to reload
              </h1>
              <p className="text-xs text-[#8C96A8]">
                A cached desktop file or saved setting caused a startup error.
              </p>
            </div>
          </div>

          {this.state.errorMessage && (
            <div className="rounded bg-[#0F1115] border border-[#272C38] px-3 py-2 text-[11px] font-mono text-[#FCA5A5] break-words">
              {this.state.errorMessage}
            </div>
          )}

          <div className="flex flex-wrap items-center gap-2 pt-2">
            <button
              type="button"
              onClick={this.handleReloadWithFreshCache}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-[#0F1115] bg-[#F59E0B] hover:bg-[#FBBF24] rounded-md cursor-pointer"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              Refresh Desktop Cache
            </button>
            <button
              type="button"
              onClick={this.handleResetAndReload}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-[#E8ECF2] bg-[#1B1F29] hover:bg-[#252B39] border border-[#2F3646] rounded-md cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              Reset Saved Layout
            </button>
            {typeof window !== 'undefined' &&
              window.location.hostname.startsWith('ais-dev-') && (
                <a
                  href="https://ais-pre-av4n2ltz7ox2wlr56wrl4h-669159600013.us-west2.run.app"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-[#0F1115] bg-[#38BDF8] hover:bg-[#7DD3FC] rounded-md"
                >
                  Open Standalone App
                </a>
              )}
          </div>
        </div>
      </div>
    );
  }
}
