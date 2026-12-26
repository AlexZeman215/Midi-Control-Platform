import { createRoot } from 'react-dom/client';
import { registerSW } from 'virtual:pwa-register';
import App from './App.tsx';
import { AppErrorBoundary } from './components/AppErrorBoundary.tsx';
import './index.css';

// Recover automatically once if a newly published desktop build replaces cached chunks
// (only when online so offline standalone desktop launches never wipe their own cache)
window.addEventListener('vite:preloadError', (event) => {
  event.preventDefault();
  if (typeof navigator !== 'undefined' && !navigator.onLine) return;
  try {
    const guardKey = 'signalhub.chunkReloaded';
    if (!sessionStorage.getItem(guardKey)) {
      sessionStorage.setItem(guardKey, '1');
      void (async () => {
        try {
          if ('caches' in window) {
            const keys = await caches.keys();
            await Promise.all(keys.map((k) => caches.delete(k)));
          }
        } catch {
          // Ignore cleanup errors
        }
        window.location.reload();
      })();
    }
  } catch {
    // Ignore restricted storage contexts
  }
});

// Clear the one-shot reload guard after a clean boot
window.setTimeout(() => {
  try {
    sessionStorage.removeItem('signalhub.chunkReloaded');
  } catch {
    // Ignore storage errors
  }
}, 4000);

// Register auto-updating service worker for standalone desktop PWA installs.
// On temporary ais-dev-* preview hosts, remove any leftover dev SW so a closed
// editor session cannot trap the browser on an incomplete dev cache shell.
const isDevPreviewHost =
  typeof window !== 'undefined' && window.location.hostname.startsWith('ais-dev-');

try {
  if (isDevPreviewHost) {
    if ('serviceWorker' in navigator) {
      void navigator.serviceWorker
        .getRegistrations()
        .then((regs) => Promise.all(regs.map((r) => r.unregister().catch(() => false))))
        .catch(() => undefined);
    }
  } else {
    const updateSW = registerSW({
      immediate: true,
      onNeedRefresh() {
        window.dispatchEvent(
          new CustomEvent('signalhub:sw-update', {
            detail: { applyUpdate: () => updateSW(true) },
          })
        );
      },
      onRegisteredSW(_swUrl, registration) {
        if (!registration) return;
        // Check for newly published builds immediately when returning to the desktop app
        const checkUpdate = () => {
          if (typeof navigator !== 'undefined' && !navigator.onLine) return;
          void registration.update().catch(() => undefined);
        };
        window.setInterval(checkUpdate, 15 * 60 * 1000);
        document.addEventListener('visibilitychange', () => {
          if (document.visibilityState === 'visible') {
            checkUpdate();
          }
        });
      },
      onRegisterError() {
        // Never break app startup in restricted browser contexts
      },
    });
  }
} catch {
  // Never break app startup if service workers are unavailable
}

createRoot(document.getElementById('root')!).render(
  <AppErrorBoundary>
    <App />
  </AppErrorBoundary>
);
