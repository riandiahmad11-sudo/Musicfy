import React, { useState } from 'react';
import {
  CheckCircle2,
  Download,
  MoreVertical,
  PlusSquare,
  RefreshCw,
  Share,
  Smartphone,
  Sparkles,
  WifiOff,
  X,
} from 'lucide-react';
import { PendingAppUpdate, useOnlineStatus, usePWAInstall } from '../hooks/useAppPWA';

interface PWAInstallButtonProps {
  variant?: 'header' | 'drawer';
  onAfterClick?: () => void;
}

export const PWAInstallButton: React.FC<PWAInstallButtonProps> = ({
  variant = 'header',
  onAfterClick,
}) => {
  const { isInstallable, isInstalled, isIOS, isAndroid, install } = usePWAInstall();
  const [guideOpen, setGuideOpen] = useState(false);

  if (isInstalled) {
    return null;
  }

  const handleClick = async () => {
    if (isInstallable) {
      await install();
      onAfterClick?.();
      return;
    }
    setGuideOpen(true);
  };

  return (
    <>
      {variant === 'drawer' ? (
        <button
          type="button"
          onClick={() => void handleClick()}
          className="w-full min-h-[44px] flex items-center justify-between gap-3 px-3 py-2.5 rounded-lg border border-[#FF5A00]/40 bg-[#FF5A00]/8 text-sm font-semibold text-[#FF5A00] hover:bg-[#FF5A00]/12 transition-colors cursor-pointer"
        >
          <span className="flex items-center gap-2.5 whitespace-nowrap shrink-0">
            <Smartphone className="w-4 h-4 shrink-0" />
            <span>{isIOS ? 'Pasang di iPhone / iPad' : 'Pasang Aplikasi (Android / iOS)'}</span>
          </span>
          <Download className="w-4 h-4 shrink-0" />
        </button>
      ) : (
        <button
          type="button"
          onClick={() => void handleClick()}
          title={
            isInstallable
              ? 'Pasang Musicfy sebagai aplikasi di perangkat Anda'
              : isIOS
              ? 'Cara pasang Musicfy di iPhone / iPad'
              : 'Pasang aplikasi Musicfy'
          }
          className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-[#15171E] hover:border-[#FF5A00] hover:text-[#FF5A00] text-neutral-800 dark:text-neutral-200 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          <Download className="w-3.5 h-3.5 text-[#FF5A00] shrink-0" />
          <span className="hidden sm:inline">{isIOS ? 'Pasang iOS' : 'Pasang App'}</span>
        </button>
      )}

      {guideOpen && (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4 bg-black/55 backdrop-blur-xs"
          onClick={() => setGuideOpen(false)}
        >
          <div
            className="w-full sm:max-w-md rounded-t-3xl sm:rounded-2xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-[#15171E] p-6 shadow-2xl space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="w-10 h-1 rounded-full bg-neutral-300 dark:bg-neutral-700 mx-auto sm:hidden" />

            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-3">
                <img
                  src={`${import.meta.env.BASE_URL}pwa-192x192.png`}
                  alt="Ikon Aplikasi Musicfy"
                  className="w-12 h-12 rounded-xl shrink-0"
                />
                <div>
                  <h3 className="font-display text-base font-bold text-neutral-900 dark:text-white">
                    {isIOS ? 'Pasang Musicfy di iPhone / iPad' : 'Pasang Aplikasi Musicfy'}
                  </h3>
                  <p className="text-xs text-neutral-500 dark:text-neutral-400">
                    Buka langsung dari layar utama seperti aplikasi native
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setGuideOpen(false)}
                aria-label="Tutup panduan pasang aplikasi"
                className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-lg text-neutral-500 hover:bg-neutral-100 dark:hover:bg-neutral-800 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {isIOS ? (
              <ol className="space-y-3 text-sm text-neutral-700 dark:text-neutral-200">
                <li className="flex items-start gap-3">
                  <span className="w-6 h-6 rounded-lg bg-[#FF5A00]/12 text-[#FF5A00] text-xs font-bold flex items-center justify-center shrink-0 mt-0.5">
                    1
                  </span>
                  <span>
                    Buka Musicfy di browser <strong>Safari</strong>, lalu ketuk ikon{' '}
                    <strong className="inline-flex items-center gap-1 text-neutral-900 dark:text-white">
                      <Share className="w-3.5 h-3.5 text-[#FF5A00]" /> Bagikan (Share)
                    </strong>{' '}
                    di bilah bawah atau atas.
                  </span>
                </li>
                <li className="flex items-start gap-3">
                  <span className="w-6 h-6 rounded-lg bg-[#FF5A00]/12 text-[#FF5A00] text-xs font-bold flex items-center justify-center shrink-0 mt-0.5">
                    2
                  </span>
                  <span>
                    Gulir ke bawah dan pilih{' '}
                    <strong className="inline-flex items-center gap-1 text-neutral-900 dark:text-white">
                      <PlusSquare className="w-3.5 h-3.5 text-[#FF5A00]" /> Tambahkan ke Layar Utama
                    </strong>{' '}
                    (Add to Home Screen).
                  </span>
                </li>
                <li className="flex items-start gap-3">
                  <span className="w-6 h-6 rounded-lg bg-[#FF5A00]/12 text-[#FF5A00] text-xs font-bold flex items-center justify-center shrink-0 mt-0.5">
                    3
                  </span>
                  <span>
                    Ketuk <strong>Tambah</strong> di pojok kanan atas untuk menyimpan ikon Musicfy di layar iPhone/iPad.
                  </span>
                </li>
              </ol>
            ) : (
              <ol className="space-y-3 text-sm text-neutral-700 dark:text-neutral-200">
                <li className="flex items-start gap-3">
                  <span className="w-6 h-6 rounded-lg bg-[#FF5A00]/12 text-[#FF5A00] text-xs font-bold flex items-center justify-center shrink-0 mt-0.5">
                    1
                  </span>
                  <span>
                    {isAndroid ? (
                      <>
                        Ketuk ikon menu{' '}
                        <strong className="inline-flex items-center gap-0.5 text-neutral-900 dark:text-white">
                          <MoreVertical className="w-3.5 h-3.5 text-[#FF5A00]" /> Titik Tiga
                        </strong>{' '}
                        di pojok kanan atas Chrome / Edge.
                      </>
                    ) : (
                      <>
                        Klik ikon <strong>Instal / Pasang</strong> di sisi kanan bilah alamat browser Chrome atau Edge Anda.
                      </>
                    )}
                  </span>
                </li>
                <li className="flex items-start gap-3">
                  <span className="w-6 h-6 rounded-lg bg-[#FF5A00]/12 text-[#FF5A00] text-xs font-bold flex items-center justify-center shrink-0 mt-0.5">
                    2
                  </span>
                  <span>
                    Pilih <strong>Instal aplikasi</strong> atau <strong>Tambahkan ke layar utama</strong> untuk memasang Musicfy.
                  </span>
                </li>
              </ol>
            )}

            <button
              type="button"
              onClick={() => {
                setGuideOpen(false);
                onAfterClick?.();
              }}
              className="w-full min-h-[44px] rounded-xl bg-[#FF5A00] hover:bg-[#E04F00] text-white text-sm font-semibold transition-colors cursor-pointer"
            >
              Mengerti
            </button>
          </div>
        </div>
      )}
    </>
  );
};

interface AppUpdatePromptProps {
  update: PendingAppUpdate | null;
  applying: boolean;
  onApply: () => void;
  onDismiss: () => void;
}

export const AppUpdatePrompt: React.FC<AppUpdatePromptProps> = ({
  update,
  applying,
  onApply,
  onDismiss,
}) => {
  if (!update) return null;

  const isSameSemverDifferentBuild =
    update.nextVersion === update.currentVersion && update.nextBuildId !== update.currentBuildId;

  const versionTitle = isSameSemverDifferentBuild
    ? `v${update.nextVersion} (Build Baru)`
    : `v${update.nextVersion}`;

  return (
    <div
      role="status"
      aria-live="polite"
      className="fixed bottom-36 md:bottom-24 left-4 right-4 sm:left-auto sm:right-6 z-50 sm:w-[390px] rounded-2xl border border-[#FF5A00]/40 bg-white dark:bg-[#15171E] shadow-2xl p-4 space-y-3"
    >
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-start gap-3 min-w-0">
          <div className="w-10 h-10 rounded-xl bg-[#FF5A00]/12 text-[#FF5A00] flex items-center justify-center shrink-0">
            <Sparkles className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <p className="text-xs font-semibold text-[#FF5A00] font-mono-tabular">
              Pembaruan Aplikasi · {versionTitle}
            </p>
            <h3 className="font-display text-sm font-bold text-neutral-900 dark:text-white mt-0.5">
              {isSameSemverDifferentBuild
                ? `Pembaruan terbaru v${update.nextVersion} siap dipasang`
                : `Versi terbaru ${versionTitle} siap digunakan`}
            </h3>
            <p className="text-xs text-neutral-600 dark:text-neutral-400 mt-1 line-clamp-2">
              {update.notes}
            </p>
            <p className="text-[11px] text-neutral-500 dark:text-neutral-500 font-mono-tabular mt-1">
              {update.currentVersion === update.nextVersion
                ? `Build baru tersedia untuk v${update.nextVersion}`
                : `Terpasang: v${update.currentVersion} → Terbaru: v${update.nextVersion}`}
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={onDismiss}
          disabled={applying}
          aria-label="Tutup pemberitahuan pembaruan"
          className="p-1.5 rounded-lg text-neutral-400 hover:text-neutral-700 dark:hover:text-neutral-200 disabled:opacity-40 cursor-pointer shrink-0"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      <div className="flex items-center justify-end gap-2">
        <button
          type="button"
          onClick={onDismiss}
          disabled={applying}
          className="px-3.5 py-2 rounded-xl border border-neutral-200 dark:border-neutral-700 text-xs font-semibold text-neutral-700 dark:text-neutral-300 hover:border-neutral-400 disabled:opacity-40 whitespace-nowrap shrink-0 cursor-pointer"
        >
          Nanti
        </button>
        <button
          type="button"
          onClick={onApply}
          disabled={applying}
          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#FF5A00] hover:bg-[#E04F00] disabled:opacity-60 text-white text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${applying ? 'animate-spin' : ''}`} />
          <span>
            {applying
              ? 'Memperbarui...'
              : update.isApkUpdate
              ? `Unduh Update v${update.nextVersion}`
              : update.currentVersion === update.nextVersion
              ? 'Perbarui Sekarang'
              : `Perbarui ke v${update.nextVersion}`}
          </span>
        </button>
      </div>
    </div>
  );
};

interface JustUpdatedNoticeProps {
  info: { version: string; notes: string } | null;
  onDismiss: () => void;
}

export const JustUpdatedNotice: React.FC<JustUpdatedNoticeProps> = ({ info, onDismiss }) => {
  if (!info) return null;

  return (
    <div
      role="status"
      aria-live="polite"
      className="fixed top-20 right-4 left-4 sm:left-auto sm:right-6 z-40 sm:w-[360px] rounded-xl border border-emerald-500/35 bg-white dark:bg-[#15171E] shadow-xl px-4 py-3 flex items-start justify-between gap-3"
    >
      <div className="flex items-start gap-2.5 min-w-0">
        <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
        <div className="min-w-0">
          <p className="text-xs font-bold text-neutral-900 dark:text-white font-mono-tabular">
            Musicfy diperbarui ke v{info.version}
          </p>
          <p className="text-[11px] text-neutral-600 dark:text-neutral-400 mt-0.5 line-clamp-2">
            {info.notes}
          </p>
        </div>
      </div>
      <button
        type="button"
        onClick={onDismiss}
        aria-label="Tutup informasi versi baru"
        className="p-1 rounded-md text-neutral-400 hover:text-neutral-700 dark:hover:text-neutral-200 cursor-pointer shrink-0"
      >
        <X className="w-3.5 h-3.5" />
      </button>
    </div>
  );
};

export const OfflineIndicator: React.FC = () => {
  const isOnline = useOnlineStatus();

  if (isOnline) return null;

  return (
    <div
      role="status"
      aria-live="polite"
      className="fixed top-20 left-4 z-40 inline-flex items-center gap-2 rounded-xl border border-amber-500/40 bg-amber-500 text-white px-3 py-1.5 text-xs font-semibold shadow-lg"
    >
      <WifiOff className="w-3.5 h-3.5 shrink-0" />
      <span>Jaringan Terputus — Data offline lokal tetap dapat diputar</span>
    </div>
  );
};
