import { useCallback, useEffect, useRef, useState } from 'react';
import { registerSW } from 'virtual:pwa-register';

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>;
}

export interface RemoteVersionInfo {
  version: string;
  buildId: string;
  releasedAt?: string;
  notes?: string;
}

export interface PendingAppUpdate {
  currentVersion: string;
  nextVersion: string;
  currentBuildId: string;
  nextBuildId: string;
  notes: string;
  releasedAt?: string;
  viaServiceWorker: boolean;
}

export const CURRENT_APP_VERSION =
  typeof __APP_VERSION__ !== 'undefined' ? __APP_VERSION__ : '1.2.0';
export const CURRENT_APP_BUILD_ID =
  typeof __APP_BUILD_ID__ !== 'undefined' ? __APP_BUILD_ID__ : CURRENT_APP_VERSION;
export const CURRENT_APP_RELEASE_NOTES =
  typeof __APP_RELEASE_NOTES__ !== 'undefined'
    ? __APP_RELEASE_NOTES__
    : 'Pembaruan aplikasi Musicfy.';

const LAST_SEEN_VERSION_KEY = 'musicfy_last_seen_app_version';
const LAST_SEEN_BUILD_KEY = 'musicfy_last_seen_app_build';

export function usePWAInstall() {
  const [deferredPrompt, setDeferredPrompt] = useState<BeforeInstallPromptEvent | null>(null);
  const [isInstalled, setIsInstalled] = useState(false);
  const [isIOS, setIsIOS] = useState(false);
  const [isAndroid, setIsAndroid] = useState(false);

  useEffect(() => {
    const checkStandalone = () => {
      const standaloneMatch = window.matchMedia?.('(display-mode: standalone)')?.matches;
      const iosStandalone = (window.navigator as unknown as { standalone?: boolean }).standalone === true;
      setIsInstalled(Boolean(standaloneMatch || iosStandalone));
    };

    checkStandalone();

    const ua = window.navigator.userAgent.toLowerCase();
    const isTouchMac = /macintosh/.test(ua) && (navigator.maxTouchPoints ?? 0) > 1;
    setIsIOS(/iphone|ipad|ipod/.test(ua) || isTouchMac);
    setIsAndroid(/android/.test(ua));

    const handleBeforeInstallPrompt = (e: Event) => {
      e.preventDefault();
      setDeferredPrompt(e as BeforeInstallPromptEvent);
    };

    const handleAppInstalled = () => {
      setIsInstalled(true);
      setDeferredPrompt(null);
    };

    const mql = window.matchMedia?.('(display-mode: standalone)');
    const handleDisplayModeChange = () => checkStandalone();

    window.addEventListener('beforeinstallprompt', handleBeforeInstallPrompt);
    window.addEventListener('appinstalled', handleAppInstalled);
    mql?.addEventListener?.('change', handleDisplayModeChange);

    return () => {
      window.removeEventListener('beforeinstallprompt', handleBeforeInstallPrompt);
      window.removeEventListener('appinstalled', handleAppInstalled);
      mql?.removeEventListener?.('change', handleDisplayModeChange);
    };
  }, []);

  const install = useCallback(async () => {
    if (!deferredPrompt) return false;
    try {
      await deferredPrompt.prompt();
      const { outcome } = await deferredPrompt.userChoice;
      if (outcome === 'accepted') {
        setIsInstalled(true);
        setDeferredPrompt(null);
        return true;
      }
      return false;
    } catch {
      return false;
    }
  }, [deferredPrompt]);

  return {
    isInstallable: Boolean(deferredPrompt),
    isInstalled,
    isIOS,
    isAndroid,
    install,
  };
}

export function useOnlineStatus() {
  const [isOnline, setIsOnline] = useState(
    typeof navigator !== 'undefined' ? navigator.onLine : true
  );

  useEffect(() => {
    const handleOnline = () => setIsOnline(true);
    const handleOffline = () => setIsOnline(false);

    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);

    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, []);

  return isOnline;
}

export function useAppVersionUpdater() {
  const [pendingUpdate, setPendingUpdate] = useState<PendingAppUpdate | null>(null);
  const [dismissedBuildKey, setDismissedBuildKey] = useState<string | null>(null);
  const [applyingUpdate, setApplyingUpdate] = useState(false);
  const [checkingUpdate, setCheckingUpdate] = useState(false);
  const [justUpdatedInfo, setJustUpdatedInfo] = useState<{
    version: string;
    notes: string;
  } | null>(null);

  const updateSwFnRef = useRef<((reloadPage?: boolean) => Promise<void>) | null>(null);
  const swRegRef = useRef<ServiceWorkerRegistration | null>(null);
  const lastCheckAtRef = useRef<number>(0);

  // Detect if the app just reloaded into a newer version after an update
  useEffect(() => {
    try {
      const prevVersion = localStorage.getItem(LAST_SEEN_VERSION_KEY);
      const prevBuild = localStorage.getItem(LAST_SEEN_BUILD_KEY);
      if (
        prevVersion &&
        prevBuild &&
        (prevVersion !== CURRENT_APP_VERSION || prevBuild !== CURRENT_APP_BUILD_ID)
      ) {
        setJustUpdatedInfo({
          version: CURRENT_APP_VERSION,
          notes: CURRENT_APP_RELEASE_NOTES,
        });
      }
      localStorage.setItem(LAST_SEEN_VERSION_KEY, CURRENT_APP_VERSION);
      localStorage.setItem(LAST_SEEN_BUILD_KEY, CURRENT_APP_BUILD_ID);
    } catch {
      // ignore storage errors
    }
  }, []);

  const fetchRemoteVersion = useCallback(async (): Promise<RemoteVersionInfo | null> => {
    try {
      const res = await fetch(`/version.json?t=${Date.now()}`, {
        cache: 'no-store',
        headers: { 'Cache-Control': 'no-cache' },
      });
      if (!res.ok) return null;
      const data = (await res.json()) as Partial<RemoteVersionInfo>;
      if (!data || typeof data.version !== 'string') return null;
      return {
        version: data.version.trim(),
        buildId: typeof data.buildId === 'string' && data.buildId.trim() ? data.buildId.trim() : data.version.trim(),
        releasedAt: typeof data.releasedAt === 'string' ? data.releasedAt : undefined,
        notes: typeof data.notes === 'string' && data.notes.trim() ? data.notes.trim() : undefined,
      };
    } catch {
      return null;
    }
  }, []);

  const checkForUpdates = useCallback(
    async (manual = false): Promise<'update_available' | 'up_to_date' | 'error'> => {
      const now = Date.now();
      if (!manual && now - lastCheckAtRef.current < 25_000) {
        return pendingUpdate ? 'update_available' : 'up_to_date';
      }
      lastCheckAtRef.current = now;
      if (manual) setCheckingUpdate(true);

      try {
        // Ask Service Worker to check for byte-level script changes too
        if (swRegRef.current) {
          try {
            await swRegRef.current.update();
          } catch {
            // ignore SW update check error in restricted frames
          }
        }

        const remote = await fetchRemoteVersion();
        if (!remote) {
          return pendingUpdate ? 'update_available' : 'error';
        }

        const hasNewVersion =
          remote.version !== CURRENT_APP_VERSION || remote.buildId !== CURRENT_APP_BUILD_ID;

        if (hasNewVersion) {
          if (manual) {
            setDismissedBuildKey(null);
          }
          setPendingUpdate((prev) => ({
            currentVersion: CURRENT_APP_VERSION,
            nextVersion: remote.version,
            currentBuildId: CURRENT_APP_BUILD_ID,
            nextBuildId: remote.buildId,
            notes: remote.notes || 'Pembaruan fitur dan perbaikan terbaru tersedia.',
            releasedAt: remote.releasedAt,
            viaServiceWorker: prev?.viaServiceWorker ?? false,
          }));
          return 'update_available';
        }

        return pendingUpdate ? 'update_available' : 'up_to_date';
      } finally {
        if (manual) setCheckingUpdate(false);
      }
    },
    [fetchRemoteVersion, pendingUpdate]
  );

  // Register VitePWA Service Worker with prompt-based update notification
  useEffect(() => {
    if (typeof window === 'undefined' || !('serviceWorker' in navigator)) {
      return;
    }

    const updateSW = registerSW({
      immediate: true,
      onNeedRefresh() {
        void (async () => {
          const remote = await fetchRemoteVersion();
          setDismissedBuildKey(null);
          setPendingUpdate({
            currentVersion: CURRENT_APP_VERSION,
            nextVersion: remote?.version || CURRENT_APP_VERSION,
            currentBuildId: CURRENT_APP_BUILD_ID,
            nextBuildId: remote?.buildId || `${CURRENT_APP_VERSION}-new`,
            notes: remote?.notes || 'Versi baru aplikasi siap dipasang.',
            releasedAt: remote?.releasedAt,
            viaServiceWorker: true,
          });
        })();
      },
      onRegisteredSW(_swUrl, registration) {
        if (registration) {
          swRegRef.current = registration;
        }
      },
    });

    updateSwFnRef.current = updateSW;

    // Initial check shortly after mount
    const startupTimer = window.setTimeout(() => {
      void checkForUpdates(false);
    }, 2500);

    // Periodic check every 2 minutes while app is open
    const pollInterval = window.setInterval(() => {
      void checkForUpdates(false);
    }, 120_000);

    const handleVisibilityOrFocus = () => {
      if (document.visibilityState === 'visible') {
        void checkForUpdates(false);
      }
    };

    window.addEventListener('focus', handleVisibilityOrFocus);
    document.addEventListener('visibilitychange', handleVisibilityOrFocus);

    return () => {
      window.clearTimeout(startupTimer);
      window.clearInterval(pollInterval);
      window.removeEventListener('focus', handleVisibilityOrFocus);
      document.removeEventListener('visibilitychange', handleVisibilityOrFocus);
    };
  }, [checkForUpdates, fetchRemoteVersion]);

  const applyUpdate = useCallback(async () => {
    setApplyingUpdate(true);
    try {
      if (updateSwFnRef.current && pendingUpdate?.viaServiceWorker) {
        await updateSwFnRef.current(true);
        // Fallback reload if controllerchange doesn't fire within 1.5s
        window.setTimeout(() => {
          window.location.reload();
        }, 1500);
        return;
      }

      if ('caches' in window) {
        try {
          const keys = await caches.keys();
          await Promise.all(keys.map((k) => caches.delete(k)));
        } catch {
          // ignore cache cleanup error
        }
      }

      if (swRegRef.current) {
        try {
          await swRegRef.current.update();
          if (swRegRef.current.waiting) {
            swRegRef.current.waiting.postMessage({ type: 'SKIP_WAITING' });
          }
        } catch {
          // ignore
        }
      }

      window.location.reload();
    } catch {
      window.location.reload();
    }
  }, [pendingUpdate]);

  const dismissUpdatePrompt = useCallback(() => {
    if (pendingUpdate) {
      setDismissedBuildKey(pendingUpdate.nextBuildId);
    }
  }, [pendingUpdate]);

  const visibleUpdate =
    pendingUpdate && dismissedBuildKey !== pendingUpdate.nextBuildId ? pendingUpdate : null;

  return {
    currentVersion: CURRENT_APP_VERSION,
    currentBuildId: CURRENT_APP_BUILD_ID,
    pendingUpdate,
    visibleUpdate,
    applyingUpdate,
    checkingUpdate,
    justUpdatedInfo,
    dismissJustUpdated: () => setJustUpdatedInfo(null),
    dismissUpdatePrompt,
    applyUpdate,
    checkForUpdates,
  };
}
