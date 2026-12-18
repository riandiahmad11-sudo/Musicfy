import { useCallback, useEffect, useRef, useState } from 'react';
import { registerSW } from 'virtual:pwa-register';
import { isNativeAndroidApk } from '../utils/mediaCloak';

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>;
}

export interface RemoteVersionInfo {
  version: string;
  buildId: string;
  releasedAt?: string;
  notes?: string;
  downloadUrl?: string;
  isApkUpdate?: boolean;
}

export interface PendingAppUpdate {
  currentVersion: string;
  nextVersion: string;
  currentBuildId: string;
  nextBuildId: string;
  notes: string;
  releasedAt?: string;
  viaServiceWorker: boolean;
  downloadUrl?: string;
  isApkUpdate?: boolean;
}

function normalizeSemver(raw: string): number[] {
  return raw
    .replace(/^v/i, '')
    .split('+')[0]
    .split('-')[0]
    .split('.')
    .map((part) => {
      const n = Number(part.replace(/[^\d]/g, ''));
      return Number.isFinite(n) ? n : 0;
    });
}

export function compareSemver(a: string, b: string): number {
  const pa = normalizeSemver(a);
  const pb = normalizeSemver(b);
  const len = Math.max(pa.length, pb.length, 3);
  for (let i = 0; i < len; i++) {
    const va = pa[i] ?? 0;
    const vb = pb[i] ?? 0;
    if (va > vb) return 1;
    if (va < vb) return -1;
  }
  return 0;
}

function getRemotePublicWebBase(): string {
  const raw = (
    ((import.meta as unknown as { env?: Record<string, string | undefined> }).env?.VITE_PUBLIC_WEB_URL || '')
      .trim() || 'https://riandiahmad11-sudo.github.io/Musicfy/'
  );
  return raw.endsWith('/') ? raw : `${raw}/`;
}

function getInstalledNativeVersion(): string | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.MusicfyNativeBg?.getAppVersionName?.();
    const cleaned = typeof raw === 'string' ? raw.trim().replace(/^v/i, '') : '';
    return cleaned || null;
  } catch {
    return null;
  }
}

function getInstalledNativeBuildCode(): number | null {
  if (typeof window === 'undefined') return null;
  try {
    const code = window.MusicfyNativeBg?.getAppVersionCode?.();
    return typeof code === 'number' && Number.isFinite(code) && code > 0 ? code : null;
  } catch {
    return null;
  }
}

const BUNDLED_APP_VERSION =
  (typeof __APP_VERSION__ !== 'undefined' ? __APP_VERSION__ : '1.3.0').replace(/^v/i, '');

function resolveEffectiveVersion(): string {
  const nativeVer = getInstalledNativeVersion();
  if (nativeVer && compareSemver(nativeVer, BUNDLED_APP_VERSION) >= 0) {
    return nativeVer;
  }
  return BUNDLED_APP_VERSION;
}

export const CURRENT_APP_VERSION = resolveEffectiveVersion();
export const CURRENT_APP_BUILD_ID = (() => {
  const baseBuild = typeof __APP_BUILD_ID__ !== 'undefined' ? __APP_BUILD_ID__ : CURRENT_APP_VERSION;
  const nativeCode = getInstalledNativeBuildCode();
  return nativeCode && isNativeAndroidApk() ? `${baseBuild} · #${nativeCode}` : baseBuild;
})();
export const CURRENT_APP_RELEASE_NOTES =
  typeof __APP_RELEASE_NOTES__ !== 'undefined'
    ? __APP_RELEASE_NOTES__
    : 'Pembaruan aplikasi Musicfy.';

const LAST_SEEN_VERSION_KEY = 'musicfy_last_seen_app_version';
const LAST_SEEN_BUILD_KEY = 'musicfy_last_seen_app_build';
const UPDATE_DISMISS_UNTIL_KEY = 'musicfy_update_dismiss_until';
const APPLIED_UPDATE_BUILD_KEY = 'musicfy_applied_update_build';
const PENDING_JUST_UPDATED_KEY = 'musicfy_pending_just_updated';

async function fetchWithTimeout(url: string, init?: RequestInit, timeoutMs = 4500): Promise<Response> {
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...init, signal: controller.signal });
  } finally {
    window.clearTimeout(timer);
  }
}

/**
 * Menghitung timestamp jam 06:00 lokal berikutnya.
 * Jika pengguna menutup/menunda sebelum jam 06:00 hari ini, reset pada 06:00 hari ini;
 * jika sudah melewati atau tepat jam 06:00 hari ini, reset pada 06:00 besok.
 */
export function getNextDailySixAMMs(fromMs: number = Date.now()): number {
  const now = new Date(fromMs);
  const sixToday = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 6, 0, 0, 0);
  if (fromMs < sixToday.getTime()) {
    return sixToday.getTime();
  }
  const sixTomorrow = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1, 6, 0, 0, 0);
  return sixTomorrow.getTime();
}

function readDismissUntilMs(): number | null {
  try {
    const raw = localStorage.getItem(UPDATE_DISMISS_UNTIL_KEY);
    if (!raw) return null;
    const parsed = Number(raw);
    if (!Number.isFinite(parsed) || parsed <= Date.now()) {
      localStorage.removeItem(UPDATE_DISMISS_UNTIL_KEY);
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

function readAppliedBuildId(): string | null {
  try {
    const raw = localStorage.getItem(APPLIED_UPDATE_BUILD_KEY);
    if (!raw) return null;
    if (raw.startsWith('{')) {
      const parsed = JSON.parse(raw) as { id?: string; at?: number };
      if (!parsed.id) return null;
      // Expire suppression after 10 minutes in case reload served a cached SW bundle
      if (parsed.at && Date.now() - parsed.at > 10 * 60 * 1000) {
        localStorage.removeItem(APPLIED_UPDATE_BUILD_KEY);
        return null;
      }
      return parsed.id;
    }
    return raw;
  } catch {
    return null;
  }
}

export function usePWAInstall() {
  const [deferredPrompt, setDeferredPrompt] = useState<BeforeInstallPromptEvent | null>(null);
  const [isInstalled, setIsInstalled] = useState(false);
  const [isIOS, setIsIOS] = useState(false);
  const [isAndroid, setIsAndroid] = useState(false);

  useEffect(() => {
    const checkStandalone = () => {
      const standaloneMatch = window.matchMedia?.('(display-mode: standalone)')?.matches;
      const iosStandalone = (window.navigator as unknown as { standalone?: boolean }).standalone === true;
      const isNativeApk =
        Boolean(window.MusicfyNativeBg) ||
        window.location.protocol === 'capacitor:' ||
        (window.location.hostname === 'localhost' && window.location.port === '');
      setIsInstalled(Boolean(standaloneMatch || iosStandalone || isNativeApk));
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
  const [dismissUntilMs, setDismissUntilMs] = useState<number | null>(() =>
    typeof window !== 'undefined' ? readDismissUntilMs() : null
  );
  const [applyingUpdate, setApplyingUpdate] = useState(false);
  const [checkingUpdate, setCheckingUpdate] = useState(false);
  const [justUpdatedInfo, setJustUpdatedInfo] = useState<{
    version: string;
    notes: string;
  } | null>(null);

  const updateSwFnRef = useRef<((reloadPage?: boolean) => Promise<void>) | null>(null);
  const swRegRef = useRef<ServiceWorkerRegistration | null>(null);
  const lastCheckAtRef = useRef<number>(0);

  // Detect if the app just reloaded after an update
  useEffect(() => {
    try {
      const pendingMarkerRaw = localStorage.getItem(PENDING_JUST_UPDATED_KEY);
      if (pendingMarkerRaw) {
        localStorage.removeItem(PENDING_JUST_UPDATED_KEY);
        const parsed = JSON.parse(pendingMarkerRaw) as { version?: string; notes?: string };
        setJustUpdatedInfo({
          version: parsed.version || CURRENT_APP_VERSION,
          notes: parsed.notes || CURRENT_APP_RELEASE_NOTES,
        });
      } else {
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
      }
      localStorage.setItem(LAST_SEEN_VERSION_KEY, CURRENT_APP_VERSION);
      localStorage.setItem(LAST_SEEN_BUILD_KEY, CURRENT_APP_BUILD_ID);
    } catch {
      // ignore storage errors
    }
  }, []);

  // Auto-hide the post-update toast after 7 seconds
  useEffect(() => {
    if (!justUpdatedInfo) return;
    const timer = window.setTimeout(() => {
      setJustUpdatedInfo(null);
    }, 7000);
    return () => window.clearTimeout(timer);
  }, [justUpdatedInfo]);

  const fetchRemoteVersion = useCallback(async (): Promise<RemoteVersionInfo | null> => {
    const nativeApk = isNativeAndroidApk();

    if (nativeApk) {
      const results = await Promise.all([
        fetchWithTimeout(`${getRemotePublicWebBase()}version.json?t=${Date.now()}`, {
          cache: 'no-store',
        })
          .then(async (res): Promise<RemoteVersionInfo | null> => {
            if (!res.ok) return null;
            const data = (await res.json()) as Partial<RemoteVersionInfo>;
            if (data && typeof data.version === 'string' && data.version.trim()) {
              return {
                version: data.version.trim().replace(/^v/i, ''),
                buildId:
                  typeof data.buildId === 'string' && data.buildId.trim()
                    ? data.buildId.trim()
                    : data.version.trim().replace(/^v/i, ''),
                releasedAt: typeof data.releasedAt === 'string' ? data.releasedAt : undefined,
                notes: typeof data.notes === 'string' && data.notes.trim() ? data.notes.trim() : undefined,
                downloadUrl: 'https://github.com/riandiahmad11-sudo/Musicfy/releases/latest',
                isApkUpdate: true,
              };
            }
            return null;
          })
          .catch((): RemoteVersionInfo | null => null),
        fetchWithTimeout('https://api.github.com/repos/riandiahmad11-sudo/Musicfy/releases/latest', {
          headers: { Accept: 'application/vnd.github+json' },
          cache: 'no-store',
        })
          .then(async (res): Promise<RemoteVersionInfo | null> => {
            if (!res.ok) return null;
            const rel = (await res.json()) as {
              tag_name?: string;
              body?: string;
              published_at?: string;
              html_url?: string;
              assets?: Array<{ name?: string; browser_download_url?: string }>;
            };
            const tag = (rel.tag_name || '').trim().replace(/^v/i, '');
            if (!tag) return null;
            const apkAsset = rel.assets?.find((a) => (a.name || '').toLowerCase().endsWith('.apk'));
            return {
              version: tag,
              buildId: tag,
              releasedAt: rel.published_at,
              notes:
                (rel.body || '').trim().slice(0, 220) ||
                `Rilis APK terbaru v${tag} tersedia untuk diunduh.`,
              downloadUrl: apkAsset?.browser_download_url || rel.html_url || 'https://github.com/riandiahmad11-sudo/Musicfy/releases/latest',
              isApkUpdate: true,
            };
          })
          .catch((): RemoteVersionInfo | null => null),
        // Rate-limit-free GitHub Releases Atom feed fallback
        fetchWithTimeout(`https://github.com/riandiahmad11-sudo/Musicfy/releases.atom?t=${Date.now()}`, {
          cache: 'no-store',
        })
          .then(async (res): Promise<RemoteVersionInfo | null> => {
            if (!res.ok) return null;
            const xml = await res.text();
            const entryMatch = xml.match(/<entry>([\s\S]*?)<\/entry>/i);
            if (!entryMatch) return null;
            const entryXml = entryMatch[1];
            const tagMatch =
              entryXml.match(/\/releases\/tag\/([^"<\s]+)/i) ||
              entryXml.match(/<title>\s*([^<\n]+)\s*<\/title>/i);
            const updatedMatch = entryXml.match(/<updated>([^<]+)<\/updated>/i);
            const rawTag = (tagMatch?.[1] || '').trim().replace(/^v/i, '');
            if (!rawTag || !/\d/.test(rawTag)) return null;
            return {
              version: rawTag,
              buildId: rawTag,
              releasedAt: updatedMatch?.[1]?.trim(),
              notes: `Rilis APK terbaru v${rawTag} tersedia untuk diunduh.`,
              downloadUrl: 'https://github.com/riandiahmad11-sudo/Musicfy/releases/latest',
              isApkUpdate: true,
            };
          })
          .catch((): RemoteVersionInfo | null => null),
      ]);

      const candidates = results.filter((item): item is RemoteVersionInfo => item !== null);
      if (candidates.length === 0) return null;
      candidates.sort((a, b) => compareSemver(b.version, a.version));
      return candidates[0];
    }

    try {
      const versionUrl = `${import.meta.env.BASE_URL}version.json?t=${Date.now()}`;
      const res = await fetchWithTimeout(versionUrl, {
        cache: 'no-store',
        headers: { 'Cache-Control': 'no-cache' },
      });
      if (!res.ok) return null;
      const data = (await res.json()) as Partial<RemoteVersionInfo>;
      if (!data || typeof data.version !== 'string') return null;
      return {
        version: data.version.trim().replace(/^v/i, ''),
        buildId:
          typeof data.buildId === 'string' && data.buildId.trim()
            ? data.buildId.trim()
            : data.version.trim().replace(/^v/i, ''),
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
      if (manual) {
        setCheckingUpdate(true);
      }

      try {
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

        const isDev = import.meta.env.DEV;
        const nativeApk = isNativeAndroidApk();
        const hasVersionBump = nativeApk
          ? compareSemver(remote.version, CURRENT_APP_VERSION) > 0
          : remote.version !== CURRENT_APP_VERSION;
        const hasBuildChange = !nativeApk && !isDev && remote.buildId !== CURRENT_APP_BUILD_ID;
        const hasNewVersion = hasVersionBump || hasBuildChange;

        if (hasNewVersion) {
          const alreadyAppliedBuild = readAppliedBuildId();
          if (!manual && alreadyAppliedBuild === remote.buildId) {
            return 'up_to_date';
          }

          if (manual) {
            try {
              localStorage.removeItem(UPDATE_DISMISS_UNTIL_KEY);
              localStorage.removeItem(APPLIED_UPDATE_BUILD_KEY);
            } catch {
              // ignore
            }
            setDismissUntilMs(null);
          }

          setPendingUpdate((prev) => ({
            currentVersion: CURRENT_APP_VERSION,
            nextVersion: remote.version,
            currentBuildId: CURRENT_APP_BUILD_ID,
            nextBuildId: remote.buildId,
            notes: remote.notes || 'Pembaruan fitur dan perbaikan terbaru tersedia.',
            releasedAt: remote.releasedAt,
            viaServiceWorker: prev?.viaServiceWorker ?? false,
            downloadUrl: remote.downloadUrl,
            isApkUpdate: remote.isApkUpdate,
          }));
          return 'update_available';
        }

        try {
          localStorage.removeItem(APPLIED_UPDATE_BUILD_KEY);
        } catch {
          // ignore
        }
        setPendingUpdate(null);
        return 'up_to_date';
      } finally {
        if (manual) setCheckingUpdate(false);
      }
    },
    [fetchRemoteVersion, pendingUpdate]
  );

  // Re-enable prompt automatically at the next 06:00 boundary if app stays open overnight
  useEffect(() => {
    if (dismissUntilMs === null) return;
    const remainingMs = dismissUntilMs - Date.now();
    if (remainingMs <= 0) {
      try {
        localStorage.removeItem(UPDATE_DISMISS_UNTIL_KEY);
      } catch {
        // ignore
      }
      setDismissUntilMs(null);
      void checkForUpdates(false);
      return;
    }

    const timer = window.setTimeout(() => {
      try {
        localStorage.removeItem(UPDATE_DISMISS_UNTIL_KEY);
      } catch {
        // ignore
      }
      setDismissUntilMs(null);
      void checkForUpdates(false);
    }, remainingMs + 500);

    return () => window.clearTimeout(timer);
  }, [dismissUntilMs, checkForUpdates]);

  // Register VitePWA Service Worker (for web/PWA)
  useEffect(() => {
    if (typeof window === 'undefined' || !('serviceWorker' in navigator) || isNativeAndroidApk()) {
      return;
    }

    const updateSW = registerSW({
      immediate: true,
      onNeedRefresh() {
        void (async () => {
          const remote = await fetchRemoteVersion();
          const isDev = import.meta.env.DEV;
          const nextVersion = remote?.version || CURRENT_APP_VERSION;
          const nextBuildId = remote?.buildId || CURRENT_APP_BUILD_ID;

          // Ignore spurious dev SW refreshes when app version hasn't changed
          if (isDev && nextVersion === CURRENT_APP_VERSION) {
            return;
          }

          const alreadyApplied = readAppliedBuildId();
          if (alreadyApplied && alreadyApplied === nextBuildId) {
            return;
          }

          setPendingUpdate({
            currentVersion: CURRENT_APP_VERSION,
            nextVersion,
            currentBuildId: CURRENT_APP_BUILD_ID,
            nextBuildId,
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
  }, [fetchRemoteVersion]);

  // Run startup, periodic, and foreground remote update checks across both Web and Android APK
  useEffect(() => {
    if (typeof window === 'undefined') return;

    const startupTimer = window.setTimeout(() => {
      void checkForUpdates(false);
    }, 2500);

    const pollInterval = window.setInterval(() => {
      void checkForUpdates(false);
    }, 120_000);

    const handleVisibilityOrFocus = () => {
      if (document.visibilityState === 'visible') {
        const activeDismissUntil = readDismissUntilMs();
        if (activeDismissUntil === null && dismissUntilMs !== null) {
          setDismissUntilMs(null);
        }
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
  }, [checkForUpdates, dismissUntilMs]);

  const applyUpdate = useCallback(async () => {
    if (applyingUpdate) return;
    const targetUpdate = pendingUpdate;

    if (targetUpdate?.isApkUpdate && targetUpdate.downloadUrl && isNativeAndroidApk()) {
      if (window.MusicfyNativeBg?.openExternalUrl) {
        window.MusicfyNativeBg.openExternalUrl(targetUpdate.downloadUrl);
      } else {
        window.location.href = targetUpdate.downloadUrl;
      }
      const nextSixAm = getNextDailySixAMMs(Date.now());
      try {
        localStorage.setItem(UPDATE_DISMISS_UNTIL_KEY, String(nextSixAm));
      } catch {
        // ignore
      }
      setDismissUntilMs(nextSixAm);
      return;
    }

    setApplyingUpdate(true);

    try {
      if (targetUpdate) {
        try {
          localStorage.setItem(
            APPLIED_UPDATE_BUILD_KEY,
            JSON.stringify({ id: targetUpdate.nextBuildId, at: Date.now() })
          );
          localStorage.setItem(
            PENDING_JUST_UPDATED_KEY,
            JSON.stringify({
              version: targetUpdate.nextVersion,
              notes: targetUpdate.notes,
              at: Date.now(),
            })
          );
          localStorage.removeItem(UPDATE_DISMISS_UNTIL_KEY);
        } catch {
          // ignore storage error
        }
      }

      // 1. Clear stale browser caches so fresh assets are fetched
      if ('caches' in window) {
        try {
          const keys = await caches.keys();
          await Promise.all(keys.map((k) => caches.delete(k)));
        } catch {
          // ignore cache cleanup error
        }
      }

      // 2. Activate any waiting Service Worker without hanging forever
      if ('serviceWorker' in navigator) {
        try {
          const waitForControllerChange = new Promise<void>((resolve) => {
            const onChange = () => {
              navigator.serviceWorker.removeEventListener('controllerchange', onChange);
              resolve();
            };
            navigator.serviceWorker.addEventListener('controllerchange', onChange);
            window.setTimeout(() => {
              navigator.serviceWorker.removeEventListener('controllerchange', onChange);
              resolve();
            }, 1200);
          });

          if (swRegRef.current) {
            await swRegRef.current.update().catch(() => undefined);
            if (swRegRef.current.waiting) {
              swRegRef.current.waiting.postMessage({ type: 'SKIP_WAITING' });
            }
          }

          if (updateSwFnRef.current && targetUpdate?.viaServiceWorker) {
            await Promise.race([
              updateSwFnRef.current(false).catch(() => undefined),
              new Promise<void>((resolve) => window.setTimeout(resolve, 1000)),
            ]);
          }

          if (swRegRef.current?.waiting) {
            await waitForControllerChange;
          }
        } catch {
          // ignore SW activation error
        }
      }

      // 3. Prime latest version metadata with cache bypass
      await fetchRemoteVersion();
    } finally {
      // 4. Close the notification popup cleanly and refresh to load the updated bundle
      setDismissUntilMs(null);
      setPendingUpdate(null);
      setApplyingUpdate(false);

      window.setTimeout(() => {
        window.location.reload();
      }, 150);
    }
  }, [applyingUpdate, fetchRemoteVersion, pendingUpdate]);

  const dismissUpdatePrompt = useCallback(() => {
    if (applyingUpdate) return;
    const nextSixAm = getNextDailySixAMMs(Date.now());
    try {
      localStorage.setItem(UPDATE_DISMISS_UNTIL_KEY, String(nextSixAm));
    } catch {
      // ignore storage errors
    }
    setDismissUntilMs(nextSixAm);
  }, [applyingUpdate]);

  const isSuppressedUntilSixAM = dismissUntilMs !== null && Date.now() < dismissUntilMs;
  const visibleUpdate = pendingUpdate && !isSuppressedUntilSixAM ? pendingUpdate : null;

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
