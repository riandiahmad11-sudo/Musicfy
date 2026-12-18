import React, { useEffect, useState } from 'react';
import { User } from 'firebase/auth';
import {
  Check,
  Disc3,
  HardDriveDownload,
  Heart,
  History,
  LogOut,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  Users,
  X,
} from 'lucide-react';
import { AudioQuality } from '../types';
import { PendingAppUpdate } from '../hooks/useAppPWA';

export const ACCOUNT_MOOD_OPTIONS = [
  'Santai & Akustik',
  'Enerjik & Hits',
  'Galau & Balada',
  'Fokus & Instrumental',
  'Nostalgia 2000-an',
] as const;

export const ACCOUNT_VIBE_SOURCE_OPTIONS = [
  'Semua Kurasi',
  'Indie & Nusantara',
  'Pop Viral Terkini',
  'Nostalgia 2000-an',
  'Global & R&B',
] as const;

const GENRE_CHOICES = [
  'Pop Indonesia',
  'Indie Nusantara',
  'Pop Rock Klasik',
  'Akustik & Folk',
  'R&B & City Pop',
  'Balada Emosional',
  'Viral Global',
  'Pop Soul Global',
] as const;

interface AccountProfileModalProps {
  open: boolean;
  user: User | null;
  favoriteGenres: string[];
  preferredMood: string;
  preferredVibeSource: string;
  preferredQuality: AudioQuality;
  likedCount: number;
  historyCount: number;
  ownedPlaylistsCount: number;
  aiTracksCount: number;
  offlineCount: number;
  saving?: boolean;
  appVersion?: string;
  appBuildId?: string;
  checkingUpdate?: boolean;
  pendingUpdate?: PendingAppUpdate | null;
  applyingUpdate?: boolean;
  onApplyUpdate?: () => void;
  onCheckForUpdates?: () => void;
  onClose: () => void;
  onSavePersonalization: (payload: {
    favoriteGenres: string[];
    preferredMood: string;
    preferredVibeSource: string;
    preferredQuality: AudioQuality;
  }) => Promise<void>;
  onSwitchAccount: () => void;
  onSignOut: () => void;
}

export const AccountProfileModal: React.FC<AccountProfileModalProps> = React.memo(({
  open,
  user,
  favoriteGenres,
  preferredMood,
  preferredVibeSource,
  preferredQuality,
  likedCount,
  historyCount,
  ownedPlaylistsCount,
  aiTracksCount,
  offlineCount,
  saving = false,
  appVersion,
  appBuildId,
  checkingUpdate = false,
  pendingUpdate = null,
  applyingUpdate = false,
  onApplyUpdate,
  onCheckForUpdates,
  onClose,
  onSavePersonalization,
  onSwitchAccount,
  onSignOut,
}) => {
  const [draftGenres, setDraftGenres] = useState<string[]>(favoriteGenres);
  const [draftMood, setDraftMood] = useState<string>(preferredMood || ACCOUNT_MOOD_OPTIONS[0]);
  const [draftVibe, setDraftVibe] = useState<string>(
    preferredVibeSource || ACCOUNT_VIBE_SOURCE_OPTIONS[0]
  );
  const [draftQuality, setDraftQuality] = useState<AudioQuality>(preferredQuality);

  useEffect(() => {
    if (!open) return;
    setDraftGenres(favoriteGenres);
    setDraftMood(preferredMood || ACCOUNT_MOOD_OPTIONS[0]);
    setDraftVibe(preferredVibeSource || ACCOUNT_VIBE_SOURCE_OPTIONS[0]);
    setDraftQuality(preferredQuality);
  }, [open, favoriteGenres, preferredMood, preferredVibeSource, preferredQuality]);

  if (!open || !user) return null;

  const toggleGenre = (genre: string) => {
    setDraftGenres((prev) =>
      prev.includes(genre) ? prev.filter((g) => g !== genre) : [...prev, genre].slice(0, 10)
    );
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/55 backdrop-blur-xs"
      onClick={onClose}
    >
      <div
        className="w-full max-w-xl max-h-[90vh] overflow-y-auto rounded-2xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-[#15171E] shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="p-5 sm:p-6 border-b border-neutral-200 dark:border-neutral-800 flex items-start justify-between gap-4">
          <div className="flex items-center gap-3.5 min-w-0">
            {user.photoURL ? (
              <img
                src={user.photoURL}
                alt={user.displayName || 'Profil Google'}
                referrerPolicy="no-referrer"
                className="w-14 h-14 rounded-2xl object-cover border border-neutral-200 dark:border-neutral-700 shrink-0"
              />
            ) : (
              <div className="w-14 h-14 rounded-2xl bg-[#FF5A00] text-white flex items-center justify-center font-display text-xl font-bold shrink-0">
                {(user.displayName || user.email || 'M').charAt(0).toUpperCase()}
              </div>
            )}
            <div className="min-w-0">
              <div className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-[#FF5A00]">
                <ShieldCheck className="w-3.5 h-3.5" />
                <span>Akun Google · Sumber Data Personal Terisolasi</span>
              </div>
              <h2 className="font-display text-lg font-bold text-neutral-900 dark:text-white truncate mt-0.5">
                {user.displayName || 'Pengguna Musicfy'}
              </h2>
              {user.email && (
                <p className="text-xs text-neutral-500 dark:text-neutral-400 truncate">
                  {user.email}
                </p>
              )}
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup profil akun"
            className="p-2 rounded-lg text-neutral-500 hover:text-neutral-900 dark:hover:text-white hover:bg-neutral-100 dark:hover:bg-neutral-800 transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Account Library Summary */}
        <div className="p-5 sm:p-6 space-y-6">
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
            <div className="p-3 rounded-xl border border-neutral-200 dark:border-neutral-800 bg-neutral-50/70 dark:bg-[#0D0E12]">
              <div className="flex items-center gap-1.5 text-[11px] text-neutral-500 dark:text-neutral-400">
                <Heart className="w-3.5 h-3.5 text-[#FF5A00]" />
                <span>Disukai</span>
              </div>
              <p className="font-mono-tabular text-lg font-bold text-neutral-900 dark:text-white mt-1">
                {likedCount}
              </p>
            </div>
            <div className="p-3 rounded-xl border border-neutral-200 dark:border-neutral-800 bg-neutral-50/70 dark:bg-[#0D0E12]">
              <div className="flex items-center gap-1.5 text-[11px] text-neutral-500 dark:text-neutral-400">
                <History className="w-3.5 h-3.5 text-[#FF5A00]" />
                <span>Riwayat Putar</span>
              </div>
              <p className="font-mono-tabular text-lg font-bold text-neutral-900 dark:text-white mt-1">
                {historyCount}
              </p>
            </div>
            <div className="p-3 rounded-xl border border-neutral-200 dark:border-neutral-800 bg-neutral-50/70 dark:bg-[#0D0E12]">
              <div className="flex items-center gap-1.5 text-[11px] text-neutral-500 dark:text-neutral-400">
                <Users className="w-3.5 h-3.5 text-[#FF5A00]" />
                <span>Playlist</span>
              </div>
              <p className="font-mono-tabular text-lg font-bold text-neutral-900 dark:text-white mt-1">
                {ownedPlaylistsCount}
              </p>
            </div>
            <div className="p-3 rounded-xl border border-neutral-200 dark:border-neutral-800 bg-neutral-50/70 dark:bg-[#0D0E12]">
              <div className="flex items-center gap-1.5 text-[11px] text-neutral-500 dark:text-neutral-400">
                <HardDriveDownload className="w-3.5 h-3.5 text-[#FF5A00]" />
                <span>Offline · AI</span>
              </div>
              <p className="font-mono-tabular text-lg font-bold text-neutral-900 dark:text-white mt-1">
                {offlineCount} · {aiTracksCount}
              </p>
            </div>
          </div>

          {/* Personalization Controls */}
          <div className="space-y-4">
            <div className="flex items-center gap-2">
              <Sparkles className="w-4 h-4 text-[#FF5A00]" />
              <h3 className="font-display text-sm font-bold text-neutral-900 dark:text-white">
                Personalisasi Sumber Musik Akun Ini
              </h3>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-neutral-600 dark:text-neutral-300 mb-1.5">
                  Suasana Utama (Mood)
                </label>
                <select
                  value={draftMood}
                  onChange={(e) => setDraftMood(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-neutral-200 dark:border-neutral-700 bg-neutral-50 dark:bg-[#0D0E12] text-xs font-medium text-neutral-900 dark:text-white focus:outline-none focus:border-[#FF5A00]"
                >
                  {ACCOUNT_MOOD_OPTIONS.map((m) => (
                    <option key={m} value={m}>
                      {m}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-neutral-600 dark:text-neutral-300 mb-1.5">
                  Sumber Kurasi Utama
                </label>
                <select
                  value={draftVibe}
                  onChange={(e) => setDraftVibe(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-neutral-200 dark:border-neutral-700 bg-neutral-50 dark:bg-[#0D0E12] text-xs font-medium text-neutral-900 dark:text-white focus:outline-none focus:border-[#FF5A00]"
                >
                  {ACCOUNT_VIBE_SOURCE_OPTIONS.map((v) => (
                    <option key={v} value={v}>
                      {v}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-neutral-600 dark:text-neutral-300 mb-2">
                Genre Favorit Akun ({draftGenres.length}/10)
              </label>
              <div className="flex flex-wrap gap-1.5">
                {GENRE_CHOICES.map((g) => {
                  const selected = draftGenres.includes(g);
                  return (
                    <button
                      key={g}
                      type="button"
                      onClick={() => toggleGenre(g)}
                      className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                        selected
                          ? 'bg-[#FF5A00] text-white'
                          : 'border border-neutral-200 dark:border-neutral-700 bg-neutral-50 dark:bg-[#0D0E12] text-neutral-700 dark:text-neutral-300 hover:border-[#FF5A00]'
                      }`}
                    >
                      {selected && <Check className="w-3 h-3" />}
                      <span>{g}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-neutral-600 dark:text-neutral-300 mb-1.5">
                Kualitas Audio Bawaan Akun
              </label>
              <div className="grid grid-cols-3 gap-2">
                {(
                  [
                    { id: 'lossless', label: 'Lossless 24-bit' },
                    { id: 'high', label: 'Tinggi 320k' },
                    { id: 'standard', label: 'Hemat 128k' },
                  ] as const
                ).map((q) => (
                  <button
                    key={q.id}
                    type="button"
                    onClick={() => setDraftQuality(q.id)}
                    className={`px-3 py-2 rounded-xl border text-xs font-semibold transition-colors cursor-pointer flex items-center justify-center gap-1.5 ${
                      draftQuality === q.id
                        ? 'border-[#FF5A00] bg-[#FF5A00]/10 text-[#FF5A00]'
                        : 'border-neutral-200 dark:border-neutral-700 text-neutral-700 dark:text-neutral-300 hover:border-neutral-300 dark:hover:border-neutral-600'
                    }`}
                  >
                    <Disc3 className="w-3.5 h-3.5" />
                    <span>{q.label}</span>
                  </button>
                ))}
              </div>
            </div>

            {appVersion && (
              <div className="pt-3 border-t border-neutral-200 dark:border-neutral-800 space-y-2.5">
                {pendingUpdate ? (
                  <div className="rounded-xl border border-[#FF5A00]/45 bg-[#FF5A00]/8 p-3.5 space-y-2.5">
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="text-xs font-bold text-[#FF5A00] flex items-center gap-1.5">
                          <Sparkles className="w-3.5 h-3.5 shrink-0" />
                          <span>Update Tersedia · v{pendingUpdate.nextVersion}</span>
                        </p>
                        <p className="text-[11px] text-neutral-600 dark:text-neutral-300 mt-1">
                          {pendingUpdate.notes}
                        </p>
                        <p className="text-[11px] text-neutral-500 dark:text-neutral-400 font-mono-tabular mt-1">
                          Terpasang: v{pendingUpdate.currentVersion} → Terbaru: v{pendingUpdate.nextVersion}
                        </p>
                      </div>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      {onApplyUpdate && (
                        <button
                          type="button"
                          disabled={applyingUpdate}
                          onClick={onApplyUpdate}
                          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#FF5A00] hover:bg-[#E04F00] disabled:opacity-60 text-white text-xs font-semibold transition-colors cursor-pointer"
                        >
                          <RefreshCw className={`w-3.5 h-3.5 ${applyingUpdate ? 'animate-spin' : ''}`} />
                          <span>
                            {applyingUpdate
                              ? 'Memperbarui...'
                              : pendingUpdate.isApkUpdate
                              ? `Unduh & Perbarui ke v${pendingUpdate.nextVersion}`
                              : pendingUpdate.currentVersion === pendingUpdate.nextVersion
                              ? 'Perbarui Sekarang'
                              : `Perbarui ke v${pendingUpdate.nextVersion}`}
                          </span>
                        </button>
                      )}
                      {onCheckForUpdates && (
                        <button
                          type="button"
                          disabled={checkingUpdate}
                          onClick={onCheckForUpdates}
                          className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-neutral-200 dark:border-neutral-700 text-xs font-semibold text-neutral-700 dark:text-neutral-200 hover:border-[#FF5A00] hover:text-[#FF5A00] disabled:opacity-50 transition-colors cursor-pointer"
                        >
                          <RefreshCw className={`w-3.5 h-3.5 ${checkingUpdate ? 'animate-spin' : ''}`} />
                          <span>{checkingUpdate ? 'Memeriksa...' : 'Cek Ulang'}</span>
                        </button>
                      )}
                    </div>
                  </div>
                ) : (
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <span className="text-xs text-neutral-500 dark:text-neutral-400 font-mono-tabular">
                        Versi Aplikasi: v{appVersion}
                        {appBuildId && appBuildId !== appVersion ? ` (${appBuildId})` : ''}
                      </span>
                      <p className="text-[11px] text-neutral-400 dark:text-neutral-500 mt-0.5">
                        Sudah versi terbaru
                      </p>
                    </div>
                    {onCheckForUpdates && (
                      <button
                        type="button"
                        disabled={checkingUpdate}
                        onClick={onCheckForUpdates}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-neutral-200 dark:border-neutral-700 text-xs font-semibold text-neutral-700 dark:text-neutral-200 hover:border-[#FF5A00] hover:text-[#FF5A00] disabled:opacity-50 transition-colors cursor-pointer"
                      >
                        <RefreshCw className={`w-3.5 h-3.5 ${checkingUpdate ? 'animate-spin' : ''}`} />
                        <span>{checkingUpdate ? 'Memeriksa...' : 'Cek Pembaruan'}</span>
                      </button>
                    )}
                  </div>
                )}
              </div>
            )}
          </div>
        </div>

        {/* Footer Actions */}
        <div className="p-5 sm:p-6 border-t border-neutral-200 dark:border-neutral-800 flex flex-wrap items-center justify-between gap-3 bg-neutral-50/70 dark:bg-[#0D0E12]/60">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onSwitchAccount}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-neutral-200 dark:border-neutral-700 bg-white dark:bg-[#15171E] text-xs font-semibold text-neutral-700 dark:text-neutral-200 hover:border-[#FF5A00] hover:text-[#FF5A00] transition-colors cursor-pointer"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              <span>Ganti Akun Google</span>
            </button>
            <button
              type="button"
              onClick={onSignOut}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-neutral-200 dark:border-neutral-700 bg-white dark:bg-[#15171E] text-xs font-semibold text-red-600 dark:text-red-400 hover:border-red-500 transition-colors cursor-pointer"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span>Keluar</span>
            </button>
          </div>

          <button
            type="button"
            disabled={saving}
            onClick={() =>
              void onSavePersonalization({
                favoriteGenres: draftGenres,
                preferredMood: draftMood,
                preferredVibeSource: draftVibe,
                preferredQuality: draftQuality,
              })
            }
            className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-[#FF5A00] hover:bg-[#E04F00] disabled:opacity-50 text-white text-xs font-semibold transition-colors cursor-pointer"
          >
            <Check className="w-4 h-4" />
            <span>{saving ? 'Menyimpan...' : 'Simpan & Refresh Lagu'}</span>
          </button>
        </div>
      </div>
    </div>
  );
});
