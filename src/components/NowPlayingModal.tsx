import React from 'react';
import {
  X,
  Play,
  Pause,
  SkipBack,
  SkipForward,
  Shuffle,
  Repeat,
  Repeat1,
  FileText,
  Mic2,
  MicOff,
  HardDriveDownload,
  CheckCircle2,
  Plus,
  Disc3,
  User,
  Volume2,
  VolumeX,
  Sparkles,
  Heart,
  Film,
  ListMusic,
} from 'lucide-react';
import { AudioQuality, PlaybackDeliveryMode, RepeatMode, Track } from '../types';
import { formatTimeSec } from '../utils/offlineStorage';
import { COVER_VIRAL } from '../data/catalog';
import { AudioSpectrumVisualizer } from './AudioSpectrumVisualizer';

interface NowPlayingModalProps {
  open: boolean;
  track: Track | null;
  isPlaying: boolean;
  isLoading?: boolean;
  currentTime: number;
  duration: number;
  volume: number;
  muted: boolean;
  shuffle: boolean;
  repeatMode: RepeatMode;
  quality: AudioQuality;
  deliveryMode: PlaybackDeliveryMode;
  isSavedOffline: boolean;
  savingOffline: boolean;
  lyricsOpen: boolean;
  karaokeMode: boolean;
  karaokeLoading?: boolean;
  activeEngine?: 'stream' | 'audio';
  onClose: () => void;
  onTogglePlay: () => void;
  onPrev: () => void;
  onNext: () => void;
  onSeek: (timeSec: number) => void;
  onVolumeChange: (val: number) => void;
  onToggleMute: () => void;
  onToggleShuffle: () => void;
  onCycleRepeat: () => void;
  onQualityChange: (q: AudioQuality) => void;
  onToggleOfflineSave: (track: Track) => void;
  onOpenLyrics: () => void;
  onToggleKaraoke: () => void;
  onAddToPlaylist: (track: Track) => void;
  onViewArtist: (artistName: string) => void;
  isLiked?: boolean;
  onToggleLike?: (track: Track) => void;
  onOpenVideoClip?: (track: Track) => void;
  contextListMode?: 'album' | 'behavior';
  contextListTitle?: string;
  contextListSubtitle?: string;
  contextTracks?: Track[];
  onSelectContextTrack?: (track: Track, list: Track[]) => void;
}

export const NowPlayingModal: React.FC<NowPlayingModalProps> = React.memo(({
  open,
  track,
  isPlaying,
  isLoading = false,
  currentTime,
  duration,
  volume,
  muted,
  shuffle,
  repeatMode,
  quality,
  deliveryMode,
  isSavedOffline,
  savingOffline,
  lyricsOpen,
  karaokeMode,
  karaokeLoading = false,
  activeEngine = 'stream',
  onClose,
  onTogglePlay,
  onPrev,
  onNext,
  onSeek,
  onVolumeChange,
  onToggleMute,
  onToggleShuffle,
  onCycleRepeat,
  onQualityChange,
  onToggleOfflineSave,
  onOpenLyrics,
  onToggleKaraoke,
  onAddToPlaylist,
  onViewArtist,
  isLiked = false,
  onToggleLike,
  onOpenVideoClip,
  contextListMode = 'behavior',
  contextListTitle,
  contextListSubtitle,
  contextTracks = [],
  onSelectContextTrack,
}) => {
  if (!open || !track) return null;

  const safeDuration = Math.max(1, duration || track.durationSec || 180);
  const progressPct = Math.min(100, Math.max(0, (currentTime / safeDuration) * 100));

  // Find current active lyric line for subtle live preview
  const lyrics = track.lyrics ?? [];
  let currentLyricText: string | null = null;
  if (lyrics.length > 0) {
    const syncTime = currentTime + (activeEngine === 'audio' ? 0.04 : 0.14);
    for (let i = 0; i < lyrics.length; i++) {
      if (syncTime >= lyrics[i].timeSec) {
        currentLyricText = lyrics[i].text;
      } else {
        break;
      }
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 bg-black/65 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-6"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label={`Profil musik ${track.title}`}
    >
      <div
        className="w-full sm:max-w-3xl lg:max-w-4xl max-h-[94vh] overflow-y-auto rounded-t-3xl sm:rounded-3xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-[#12141B] shadow-2xl p-6 sm:p-8 lg:p-10 space-y-7"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Top Modal Header */}
        <div className="flex items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <span className="w-9 h-9 rounded-xl bg-[#FF5A00]/12 text-[#FF5A00] flex items-center justify-center shrink-0">
              <Disc3 className={`w-5 h-5 ${isPlaying ? 'animate-spin' : ''}`} style={{ animationDuration: '4s' }} />
            </span>
            <div>
              <p className="text-xs font-bold tracking-wide text-[#FF5A00]">
                Profil Musik Sedang Diputar
              </p>
              <p className="text-xs text-neutral-500 dark:text-neutral-400">
                {deliveryMode === 'ott_radio' ? 'Radio OTT Otomatis' : 'Pemutaran On-Demand'}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2.5">
            {onToggleLike && (
              <button
                type="button"
                onClick={() => onToggleLike(track)}
                aria-label={isLiked ? 'Hapus dari lagu disukai' : 'Sukai lagu'}
                className={`inline-flex items-center gap-2 px-4 py-2.5 rounded-xl border text-xs sm:text-sm font-semibold transition-colors cursor-pointer ${
                  isLiked
                    ? 'border-[#FF5A00] bg-[#FF5A00]/10 text-[#FF5A00]'
                    : 'border-neutral-200 dark:border-neutral-800 text-neutral-600 dark:text-neutral-300 hover:border-[#FF5A00] hover:text-[#FF5A00]'
                }`}
              >
                <Heart className={`w-4 h-4 ${isLiked ? 'fill-current' : ''}`} />
                <span>{isLiked ? 'Disukai' : 'Sukai'}</span>
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              aria-label="Tutup profil musik"
              className="p-2.5 rounded-xl border border-neutral-200 dark:border-neutral-800 text-neutral-500 hover:text-neutral-900 dark:hover:text-white hover:border-neutral-300 dark:hover:border-neutral-700 transition-colors cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Cover Art + Core Music Profile Info */}
        <div className="flex flex-col sm:flex-row items-center sm:items-center gap-6 sm:gap-8 text-center sm:text-left">
          <img
            src={track.coverUrl || COVER_VIRAL}
            alt={track.title}
            referrerPolicy="no-referrer"
            onError={(e) => {
              const img = e.currentTarget;
              if (img.dataset.fallbackApplied === '2') return;
              if (img.dataset.fallbackApplied === '1' || img.getAttribute('src') === COVER_VIRAL) {
                img.dataset.fallbackApplied = '2';
                img.src =
                  "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 120 120'%3E%3Cdefs%3E%3ClinearGradient id='g' x1='0' y1='0' x2='1' y2='1'%3E%3Cstop offset='0%25' stop-color='%23FF5A00'/%3E%3Cstop offset='100%25' stop-color='%23181A22'/%3E%3C/linearGradient%3E%3C/defs%3E%3Crect width='120' height='120' rx='16' fill='url(%23g)'/%3E%3Ccircle cx='60' cy='60' r='24' fill='none' stroke='%23ffffff' stroke-opacity='0.75' stroke-width='5'/%3E%3Ccircle cx='60' cy='60' r='7' fill='%23ffffff'/%3E%3C/svg%3E";
                return;
              }
              img.dataset.fallbackApplied = '1';
              img.src = COVER_VIRAL;
            }}
            className="w-44 h-44 sm:w-52 sm:h-52 lg:w-60 lg:h-60 rounded-2xl sm:rounded-3xl object-cover border border-neutral-200 dark:border-neutral-800 shadow-xl shrink-0"
          />

          <div className="flex-1 min-w-0 space-y-3">
            <div>
              <h2 className="font-display text-2xl sm:text-3xl lg:text-4xl font-extrabold text-neutral-900 dark:text-white leading-tight">
                {track.title}
              </h2>
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onViewArtist(track.artist);
                }}
                className="inline-flex items-center gap-1.5 mt-2 text-base sm:text-lg font-semibold text-[#FF5A00] hover:underline cursor-pointer"
              >
                <User className="w-4 h-4" />
                <span>{track.artist}</span>
              </button>
            </div>

            <p className="text-sm text-neutral-600 dark:text-neutral-300">
              {track.album ? `Album: ${track.album}` : 'Single Original'}
              {track.releaseYear ? ` · ${track.releaseYear}` : ''}
            </p>

            <div className="pt-1 flex items-center justify-center sm:justify-start">
              <div className="inline-flex items-center gap-3 px-3.5 py-1.5 rounded-xl bg-neutral-100 dark:bg-neutral-800/80 border border-neutral-200 dark:border-neutral-700">
                <span className="text-xs font-bold text-[#FF5A00] tracking-wide uppercase">Audio Spectrum</span>
                <AudioSpectrumVisualizer isPlaying={isPlaying} barCount={8} height={22} />
              </div>
            </div>

            {/* Clean Typographic Metadata */}
            <div className="flex flex-wrap items-center justify-center sm:justify-start gap-x-2.5 gap-y-1 text-xs sm:text-sm text-neutral-500 dark:text-neutral-400 pt-1">
              {track.genre && (
                <span className="font-medium text-neutral-700 dark:text-neutral-200">{track.genre}</span>
              )}
              {track.mood && (
                <>
                  <span aria-hidden="true">·</span>
                  <span>{track.mood}</span>
                </>
              )}
              {track.musicalKey && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="font-mono-tabular font-semibold text-[#FF5A00]">{track.musicalKey}</span>
                </>
              )}
              {track.bpm && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="font-mono-tabular">{track.bpm} BPM</span>
                </>
              )}
            </div>

            {track.chords && track.chords.length > 0 && (
              <div className="pt-1 text-xs text-neutral-500 dark:text-neutral-400">
                <span className="font-medium">Progresi Akor: </span>
                <span className="font-mono-tabular text-neutral-700 dark:text-neutral-200">
                  {track.chords.slice(0, 6).join('  →  ')}
                </span>
              </div>
            )}
          </div>
        </div>

        {/* Live Active Lyric Line Preview */}
        {currentLyricText && (
          <button
            type="button"
            onClick={onOpenLyrics}
            className="w-full text-left px-5 py-3.5 rounded-2xl bg-neutral-50 dark:bg-[#191C26] border border-neutral-200/80 dark:border-neutral-800 hover:border-[#FF5A00] transition-colors cursor-pointer"
          >
            <div className="flex items-center justify-between gap-2 text-[11px] font-semibold text-[#FF5A00] tracking-wide mb-1">
              <span className="inline-flex items-center gap-1.5">
                <Sparkles className="w-3.5 h-3.5" />
                Lirik Berjalan
              </span>
              <span>Ketuk untuk layar penuh →</span>
            </div>
            <p className="text-sm sm:text-base font-medium text-neutral-800 dark:text-neutral-100 truncate">
              “{currentLyricText}”
            </p>
          </button>
        )}

        {/* Interactive Scrubber & Playback Controls */}
        <div className="space-y-4 pt-1">
          <div className="space-y-2">
            <input
              type="range"
              min={0}
              max={safeDuration}
              step={0.1}
              value={Math.min(currentTime, safeDuration)}
              onChange={(e) => onSeek(Number(e.target.value))}
              aria-label="Posisi pemutaran lagu"
              className="w-full h-2 rounded-full cursor-pointer appearance-none bg-neutral-200 dark:bg-neutral-800 accent-[#FF5A00]"
              style={{
                background: `linear-gradient(to right, #FF5A00 ${progressPct}%, rgba(163,163,163,0.25) ${progressPct}%)`,
              }}
            />
            <div className="flex items-center justify-between text-xs sm:text-sm font-mono-tabular text-neutral-500 dark:text-neutral-400">
              <span>{formatTimeSec(currentTime)}</span>
              <span>{formatTimeSec(safeDuration)}</span>
            </div>
          </div>

          <div className="flex items-center justify-center gap-5 sm:gap-7">
            <button
              type="button"
              onClick={onToggleShuffle}
              aria-label="Acak antrean"
              className={`p-3 rounded-xl transition-colors cursor-pointer ${
                shuffle
                  ? 'text-[#FF5A00] bg-[#FF5A00]/12'
                  : 'text-neutral-500 dark:text-neutral-400 hover:text-neutral-900 dark:hover:text-white'
              }`}
            >
              <Shuffle className="w-5 h-5" />
            </button>

            <button
              type="button"
              onClick={onPrev}
              aria-label="Lagu sebelumnya"
              className="p-3 rounded-xl text-neutral-700 dark:text-neutral-200 hover:text-[#FF5A00] transition-colors cursor-pointer"
            >
              <SkipBack className="w-6 h-6 fill-current" />
            </button>

            <button
              type="button"
              onClick={onTogglePlay}
              aria-label={isPlaying ? 'Jeda' : 'Putar'}
              className="w-16 h-16 rounded-full bg-[#FF5A00] hover:bg-[#E04F00] text-white flex items-center justify-center shadow-lg shadow-[#FF5A00]/30 transition-all active:scale-95 cursor-pointer"
            >
              {isLoading ? (
                <span className="w-6 h-6 border-2 border-white/40 border-t-white rounded-full animate-spin" />
              ) : isPlaying ? (
                <Pause className="w-7 h-7 fill-current" />
              ) : (
                <Play className="w-7 h-7 fill-current ml-0.5" />
              )}
            </button>

            <button
              type="button"
              onClick={onNext}
              aria-label="Lagu berikutnya"
              className="p-3 rounded-xl text-neutral-700 dark:text-neutral-200 hover:text-[#FF5A00] transition-colors cursor-pointer"
            >
              <SkipForward className="w-6 h-6 fill-current" />
            </button>

            <button
              type="button"
              onClick={onCycleRepeat}
              aria-label="Mode ulangi"
              className={`p-3 rounded-xl transition-colors cursor-pointer ${
                repeatMode !== 'off'
                  ? 'text-[#FF5A00] bg-[#FF5A00]/12'
                  : 'text-neutral-500 dark:text-neutral-400 hover:text-neutral-900 dark:hover:text-white'
              }`}
            >
              {repeatMode === 'one' ? <Repeat1 className="w-5 h-5" /> : <Repeat className="w-5 h-5" />}
            </button>
          </div>
        </div>

        {/* Quick Feature Action Grid */}
        <div className={`grid grid-cols-2 ${onOpenVideoClip ? 'sm:grid-cols-5' : 'sm:grid-cols-4'} gap-3 pt-4 border-t border-neutral-200/80 dark:border-neutral-800`}>
          {onOpenVideoClip && (
            <button
              type="button"
              onClick={() => {
                onClose();
                onOpenVideoClip(track);
              }}
              className="flex flex-col items-center justify-center gap-2 p-4 rounded-2xl border border-neutral-200 dark:border-neutral-800 bg-neutral-50/70 dark:bg-[#171A23] text-neutral-700 dark:text-neutral-200 hover:border-[#FF5A00] hover:text-[#FF5A00] text-xs sm:text-sm font-semibold transition-all cursor-pointer"
            >
              <Film className="w-5 h-5" />
              <span>Video Clip</span>
            </button>
          )}
          <button
            type="button"
            onClick={onOpenLyrics}
            className={`flex flex-col items-center justify-center gap-2 p-4 rounded-2xl border text-xs sm:text-sm font-semibold transition-all cursor-pointer ${
              lyricsOpen
                ? 'border-[#FF5A00] bg-[#FF5A00]/10 text-[#FF5A00]'
                : 'border-neutral-200 dark:border-neutral-800 bg-neutral-50/70 dark:bg-[#171A23] text-neutral-700 dark:text-neutral-200 hover:border-[#FF5A00] hover:text-[#FF5A00]'
            }`}
          >
            <FileText className="w-5 h-5" />
            <span>Lirik Lagu</span>
          </button>

          <button
            type="button"
            onClick={onToggleKaraoke}
            disabled={karaokeLoading}
            className={`flex flex-col items-center justify-center gap-2 p-4 rounded-2xl border text-xs sm:text-sm font-semibold transition-all cursor-pointer ${
              karaokeMode
                ? 'border-[#FF5A00] bg-[#FF5A00] text-white'
                : 'border-neutral-200 dark:border-neutral-800 bg-neutral-50/70 dark:bg-[#171A23] text-neutral-700 dark:text-neutral-200 hover:border-[#FF5A00] hover:text-[#FF5A00]'
            }`}
          >
            {karaokeLoading ? (
              <span className="w-5 h-5 border-2 border-current/30 border-t-current rounded-full animate-spin" />
            ) : karaokeMode ? (
              <MicOff className="w-5 h-5" />
            ) : (
              <Mic2 className="w-5 h-5" />
            )}
            <span>{karaokeMode ? 'Karaoke Aktif' : 'Karaoke'}</span>
          </button>

          <button
            type="button"
            onClick={() => onToggleOfflineSave(track)}
            disabled={savingOffline}
            className={`flex flex-col items-center justify-center gap-2 p-4 rounded-2xl border text-xs sm:text-sm font-semibold transition-all cursor-pointer ${
              isSavedOffline
                ? 'border-[#FF5A00] bg-[#FF5A00]/10 text-[#FF5A00]'
                : 'border-neutral-200 dark:border-neutral-800 bg-neutral-50/70 dark:bg-[#171A23] text-neutral-700 dark:text-neutral-200 hover:border-[#FF5A00] hover:text-[#FF5A00]'
            }`}
          >
            {isSavedOffline ? <CheckCircle2 className="w-5 h-5" /> : <HardDriveDownload className="w-5 h-5" />}
            <span>{savingOffline ? 'Menyimpan...' : isSavedOffline ? 'Tersimpan' : 'Simpan Offline'}</span>
          </button>

          <button
            type="button"
            onClick={() => {
              onClose();
              onAddToPlaylist(track);
            }}
            className="flex flex-col items-center justify-center gap-2 p-4 rounded-2xl border border-neutral-200 dark:border-neutral-800 bg-neutral-50/70 dark:bg-[#171A23] text-neutral-700 dark:text-neutral-200 hover:border-[#FF5A00] hover:text-[#FF5A00] text-xs sm:text-sm font-semibold transition-all cursor-pointer"
          >
            <Plus className="w-5 h-5" />
            <span>Ke Playlist</span>
          </button>
        </div>

        {/* Audio Quality & Volume Controls */}
        <div className="flex flex-wrap items-center justify-between gap-4 pt-3 border-t border-neutral-200/80 dark:border-neutral-800">
          <div className="flex items-center gap-2.5">
            <span className="text-xs sm:text-sm font-medium text-neutral-500 dark:text-neutral-400">
              Kualitas:
            </span>
            <select
              value={quality}
              onChange={(e) => onQualityChange(e.target.value as AudioQuality)}
              aria-label="Kualitas audio"
              className="px-3 py-2 rounded-xl border border-neutral-200 dark:border-neutral-700 bg-neutral-50 dark:bg-[#171A23] text-xs sm:text-sm font-mono-tabular font-semibold text-neutral-800 dark:text-neutral-200 focus:outline-none focus:border-[#FF5A00] cursor-pointer"
            >
              <option value="lossless">Lossless 24-bit</option>
              <option value="high">Tinggi 320 kbps</option>
              <option value="standard">Hemat 128 kbps</option>
            </select>
          </div>

          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={onToggleMute}
              aria-label={muted ? 'Aktifkan suara' : 'Bisukan suara'}
              className="p-2 rounded-xl text-neutral-600 dark:text-neutral-300 hover:text-[#FF5A00] cursor-pointer"
            >
              {muted || volume === 0 ? <VolumeX className="w-5 h-5" /> : <Volume2 className="w-5 h-5" />}
            </button>
            <input
              type="range"
              min={0}
              max={1}
              step={0.02}
              value={muted ? 0 : volume}
              onChange={(e) => onVolumeChange(Number(e.target.value))}
              aria-label="Volume"
              className="w-28 sm:w-40 h-2 accent-[#FF5A00] cursor-pointer"
            />
          </div>
        </div>

        {/* Contextual Song List: Album Tracks OR Account Behavior Recommendations */}
        {contextTracks.length > 0 && onSelectContextTrack && (
          <div className="pt-5 border-t border-neutral-200/80 dark:border-neutral-800 space-y-3">
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <div className="flex items-center gap-2 text-xs sm:text-sm font-bold text-neutral-900 dark:text-white">
                  {contextListMode === 'album' ? (
                    <ListMusic className="w-4 h-4 text-[#FF5A00] shrink-0" />
                  ) : (
                    <Sparkles className="w-4 h-4 text-[#FF5A00] shrink-0" />
                  )}
                  <span className="truncate">
                    {contextListTitle ||
                      (contextListMode === 'album'
                        ? `Daftar Lagu Album · ${track.album}`
                        : 'Rekomendasi Behavior Akun')}
                  </span>
                </div>
                {contextListSubtitle && (
                  <p className="text-xs text-neutral-500 dark:text-neutral-400 mt-0.5">
                    {contextListSubtitle}
                  </p>
                )}
              </div>

              <button
                type="button"
                onClick={() => onSelectContextTrack(contextTracks[0], contextTracks)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#FF5A00]/10 hover:bg-[#FF5A00] text-[#FF5A00] hover:text-white text-xs font-semibold transition-colors shrink-0 cursor-pointer"
              >
                <Play className="w-3.5 h-3.5 fill-current" />
                <span>Putar Daftar</span>
              </button>
            </div>

            <div className="max-h-[260px] overflow-y-auto pr-1 space-y-1">
              {contextTracks.map((item, idx) => {
                const isCurrentItem = item.id === track.id;
                const itemPlaying = isCurrentItem && isPlaying;

                const handleItemClick = () => {
                  if (isCurrentItem) {
                    onTogglePlay();
                  } else {
                    onSelectContextTrack(item, contextTracks);
                  }
                };

                return (
                  <div
                    key={item.id}
                    onClick={handleItemClick}
                    role="button"
                    tabIndex={0}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        handleItemClick();
                      }
                    }}
                    aria-label={`${itemPlaying ? 'Jeda' : 'Putar'} ${item.title}`}
                    className={`p-2 sm:px-3 rounded-xl border flex items-center justify-between gap-3 transition-all cursor-pointer group ${
                      isCurrentItem
                        ? 'border-[#FF5A00]/35 bg-[#FF5A00]/8 dark:bg-[#FF5A00]/12'
                        : 'border-transparent hover:border-neutral-200 dark:hover:border-neutral-800 hover:bg-neutral-50 dark:hover:bg-[#191C26]'
                    }`}
                  >
                    <div className="flex items-center gap-2.5 sm:gap-3 min-w-0">
                      <span
                        className={`font-mono-tabular text-xs w-5 text-right shrink-0 ${
                          isCurrentItem ? 'text-[#FF5A00] font-bold' : 'text-neutral-400'
                        }`}
                      >
                        {idx + 1}
                      </span>

                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          handleItemClick();
                        }}
                        aria-label={`${itemPlaying ? 'Jeda' : 'Putar'} ${item.title}`}
                        className={`w-8 h-8 rounded-full flex items-center justify-center shrink-0 transition-all cursor-pointer ${
                          isCurrentItem
                            ? 'bg-[#FF5A00] text-white shadow-xs'
                            : 'bg-[#FF5A00]/12 text-[#FF5A00] group-hover:bg-[#FF5A00] group-hover:text-white'
                        }`}
                      >
                        {itemPlaying ? (
                          <Pause className="w-3.5 h-3.5 fill-current" />
                        ) : (
                          <Play className="w-3.5 h-3.5 fill-current ml-0.5" />
                        )}
                      </button>

                      <img
                        src={item.coverUrl}
                        alt={item.title}
                        loading="lazy"
                        decoding="async"
                        referrerPolicy="no-referrer"
                        className="w-10 h-10 rounded-lg object-cover border border-neutral-200/80 dark:border-neutral-700/80 shrink-0"
                      />

                      <div className="min-w-0">
                        <p
                          className={`text-xs sm:text-sm font-semibold truncate transition-colors ${
                            isCurrentItem
                              ? 'text-[#FF5A00]'
                              : 'text-neutral-900 dark:text-white group-hover:text-[#FF5A00]'
                          }`}
                        >
                          {item.title}
                        </p>
                        <p className="text-[11px] sm:text-xs text-neutral-500 dark:text-neutral-400 truncate">
                          {item.artist}
                          {item.genre ? ` · ${item.genre}` : ''}
                        </p>
                      </div>
                    </div>

                    <span className="font-mono-tabular text-xs text-neutral-400 shrink-0">
                      {formatTimeSec(item.durationSec)}
                    </span>
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </div>
    </div>
  );
});
