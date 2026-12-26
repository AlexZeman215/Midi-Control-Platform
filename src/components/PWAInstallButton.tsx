import React, { useState } from 'react';
import { Check, Copy, Download, ExternalLink, Monitor, RefreshCw, X } from 'lucide-react';
import { useOnlineStatus, usePWAInstall } from '../hooks/usePWAInstall';

const PUBLISHED_STANDALONE_URL =
  'https://ais-pre-av4n2ltz7ox2wlr56wrl4h-669159600013.us-west2.run.app';

export const PWAInstallButton: React.FC = () => {
  const { isInstallable, isInstalled, isIOS, isInIframe, install } = usePWAInstall();
  const [showGuide, setShowGuide] = useState(false);
  const [copiedUrl, setCopiedUrl] = useState(false);
  const [updateStatus, setUpdateStatus] = useState<string | null>(null);

  const isDevHost =
    typeof window !== 'undefined' && window.location.hostname.startsWith('ais-dev-');
  const standaloneUrl =
    isInIframe || isDevHost
      ? PUBLISHED_STANDALONE_URL
      : typeof window !== 'undefined'
        ? window.location.origin
        : PUBLISHED_STANDALONE_URL;

  const handleClick = async () => {
    if (isInstallable && !isInIframe && !isDevHost) {
      await install();
      return;
    }
    setUpdateStatus(null);
    setShowGuide(true);
  };

  const handleCopyUrl = async () => {
    try {
      await navigator.clipboard.writeText(standaloneUrl);
      setCopiedUrl(true);
      window.setTimeout(() => setCopiedUrl(false), 1800);
    } catch {
      // Clipboard unavailable in restricted contexts
    }
  };

  const handleCheckUpdates = async () => {
    if (!('serviceWorker' in navigator)) {
      setUpdateStatus('Auto-updates require opening the published HTTPS URL.');
      return;
    }
    try {
      const reg = await navigator.serviceWorker.getRegistration();
      if (!reg) {
        setUpdateStatus('Service worker is initializing — try again after opening the standalone URL.');
        return;
      }
      await reg.update();
      setUpdateStatus(
        reg.waiting
          ? 'New update downloaded — reload to apply.'
          : 'You are on the latest version. Auto-updates run in the background.'
      );
    } catch {
      setUpdateStatus('Could not reach update server right now.');
    }
  };

  const handleRepairCache = async () => {
    try {
      if ('caches' in window) {
        const keys = await caches.keys();
        await Promise.all(keys.map((k) => caches.delete(k)));
      }
      if ('serviceWorker' in navigator) {
        const regs = await navigator.serviceWorker.getRegistrations();
        await Promise.all(regs.map((r) => r.unregister()));
      }
      setUpdateStatus('Desktop cache cleared — reloading fresh copy…');
      window.setTimeout(() => window.location.reload(), 450);
    } catch {
      window.location.reload();
    }
  };

  return (
    <>
      <button
        type="button"
        onClick={handleClick}
        title={
          isInstalled
            ? 'SignalHub desktop app status & auto-update check'
            : 'Install SignalHub as a standalone desktop app'
        }
        className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-[#E8ECF2] bg-[#1B1F29] hover:bg-[#232836] border border-[#2F3646] rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer"
      >
        {isInstalled ? (
          <Check className="w-3.5 h-3.5 text-[#22C55E]" />
        ) : (
          <Download className="w-3.5 h-3.5 text-[#F59E0B]" />
        )}
        <span className="hidden sm:inline">{isInstalled ? 'App Installed' : 'Download App'}</span>
        <span className="sm:hidden">{isInstalled ? 'App' : 'Install'}</span>
      </button>

      {showGuide && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="install-guide-title"
          onClick={() => setShowGuide(false)}
        >
          <div
            className="w-full max-w-md rounded-lg bg-[#151820] border border-[#2F3646] p-6 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-4">
              <div className="flex items-center gap-2.5">
                <div className="w-8 h-8 rounded-md bg-[#1B1F29] border border-[#272C38] flex items-center justify-center text-[#F59E0B]">
                  <Monitor className="w-4 h-4" />
                </div>
                <div>
                  <h2 id="install-guide-title" className="text-sm font-semibold text-[#E8ECF2]">
                    {isInstalled ? 'SignalHub Desktop App' : 'Install SignalHub Desktop App'}
                  </h2>
                  <p className="text-xs text-[#8C96A8]">
                    Runs standalone outside AI Studio and updates automatically.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowGuide(false)}
                className="p-1 text-[#8C96A8] hover:text-[#E8ECF2] rounded transition-colors cursor-pointer"
                aria-label="Close install instructions"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {isInstalled ? (
              <div className="mt-4 space-y-3 text-xs text-[#CBD5E1]">
                <p className="rounded-md bg-[#1B1F29] border border-[#22C55E]/40 p-3 text-[#86EFAC]">
                  SignalHub is running as an installed standalone desktop app with background auto-updates enabled.
                </p>
              </div>
            ) : isIOS ? (
              <ol className="mt-4 space-y-2.5 text-xs text-[#CBD5E1] list-decimal list-inside">
                <li>Open the standalone published link below in Safari.</li>
                <li>Tap the <strong>Share</strong> button in the browser toolbar.</li>
                <li>Scroll down and tap <strong>Add to Home Screen</strong>.</li>
              </ol>
            ) : (
              <div className="mt-4 space-y-3 text-xs text-[#CBD5E1]">
                {(isInIframe || isDevHost) && (
                  <div className="rounded-md bg-[#1B1F29] border border-[#F59E0B]/50 p-3 space-y-2">
                    <p className="text-[#FCD34D] leading-relaxed">
                      <strong>Important:</strong> Don&apos;t install from inside AI Studio — that creates a wrapper that goes blank when AI Studio is closed. Open the standalone URL below first, then install from Chrome/Edge.
                    </p>
                    <a
                      href={standaloneUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-[#0F1115] bg-[#F59E0B] hover:bg-[#FBBF24] rounded transition-colors"
                    >
                      <ExternalLink className="w-3.5 h-3.5" />
                      Open Standalone App
                    </a>
                  </div>
                )}
                <div className="space-y-2">
                  <p className="font-medium text-[#E8ECF2]">Chrome / Edge / Brave (Desktop)</p>
                  <ol className="space-y-1.5 text-[#9AA5B8] list-decimal list-inside">
                    <li>Open the standalone published URL in its own browser tab.</li>
                    <li>If you previously installed the AI Studio wrapper, uninstall that shortcut first.</li>
                    <li>Click the <strong className="text-[#E8ECF2]">Download App</strong> button or the install icon in the address bar (<em>Save and Share → Install page as app</em>).</li>
                  </ol>
                </div>
                <div className="space-y-1.5 pt-2 border-t border-[#272C38]">
                  <p className="font-medium text-[#E8ECF2]">Safari (macOS)</p>
                  <p className="text-[#9AA5B8]">
                    Open the standalone URL and choose <em>File → Add to Dock…</em> to launch SignalHub independently.
                  </p>
                </div>
              </div>
            )}

            {updateStatus && (
              <p className="mt-3 text-[11px] text-[#9AA5B8] bg-[#0F1115] border border-[#272C38] rounded px-3 py-2">
                {updateStatus}
              </p>
            )}

            <div className="mt-5 flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-[#272C38]">
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={handleCopyUrl}
                  className="inline-flex items-center gap-1.5 px-2.5 py-2 text-xs font-medium text-[#E8ECF2] bg-[#1B1F29] hover:bg-[#252B39] border border-[#2F3646] rounded-md transition-colors cursor-pointer"
                >
                  {copiedUrl ? <Check className="w-3.5 h-3.5 text-[#22C55E]" /> : <Copy className="w-3.5 h-3.5 text-[#8C96A8]" />}
                  {copiedUrl ? 'Copied' : 'Copy URL'}
                </button>
                <button
                  type="button"
                  onClick={handleCheckUpdates}
                  className="px-2.5 py-2 text-xs font-medium text-[#E8ECF2] bg-[#1B1F29] hover:bg-[#252B39] border border-[#2F3646] rounded-md transition-colors cursor-pointer"
                >
                  Check Updates
                </button>
                <button
                  type="button"
                  onClick={handleRepairCache}
                  title="Clear cached desktop files and reload a fresh copy"
                  className="inline-flex items-center gap-1 px-2.5 py-2 text-xs font-medium text-[#9AA5B8] hover:text-[#E8ECF2] bg-[#1B1F29] hover:bg-[#252B39] border border-[#2F3646] rounded-md transition-colors cursor-pointer"
                >
                  <RefreshCw className="w-3 h-3" />
                  Repair Cache
                </button>
              </div>
              <button
                type="button"
                onClick={() => setShowGuide(false)}
                className="px-4 py-2 text-xs font-semibold text-[#0F1115] bg-[#F59E0B] hover:bg-[#FBBF24] rounded-md transition-colors cursor-pointer"
              >
                Done
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
};

export const OfflineIndicator: React.FC = () => {
  const isOnline = useOnlineStatus();
  if (isOnline) return null;

  return (
    <div
      role="status"
      className="fixed bottom-4 left-4 z-50 flex items-center gap-2 rounded-md bg-[#1B1F29] border border-[#F59E0B]/60 px-3 py-2 text-xs font-medium text-[#FCD34D] shadow-lg"
    >
      <span className="h-2 w-2 rounded-full bg-[#F59E0B]" />
      Offline mode — running from cached desktop files
    </div>
  );
};
