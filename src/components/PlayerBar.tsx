import React, { useLayoutEffect, useRef, useState } from 'react';
import {
  Play,
  Pause,
  SkipBack,
  SkipForward,
  Repeat,
  Repeat1,
  Shuffle,
  Volume2,
  VolumeX,
  HardDriveDownload,
  CheckCircle2,
  Mic2,
  MicOff,
  Plus,
  FileText,
  Film,
  Heart,
} from 'lucide-react';
import { AudioQuality, PlaybackDeliveryMode, RepeatMode, Track } from '../types';
import { formatTimeSec } from '../utils/offlineStorage';
import { COVER_VIRAL } from '../data/catalog';
import { AudioSpectrumVisualizer } from './AudioSpectrumVisualizer';

const FALLBACK_COVER_DATA_URI =
  "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 120 120'%3E%3Cdefs%3E%3ClinearGradient id='g' x1='0' y1='0' x2='1' y2='1'%3E%3Cstop offset='0%25' stop-color='%23FF5A00'/%3E%3Cstop offset='100%25' stop-color='%23181A22'/%3E%3C/linearGradient%3E%3C/defs%3E%3Crect width='120' height='120' rx='16' fill='url(%23g)'/%3E%3Ccircle cx='60' cy='60' r='24' fill='none' stroke='%23ffffff' stroke-opacity='0.75' stroke-width='5'/%3E%3Ccircle cx='60' cy='60' r='7' fill='%23ffffff'/%3E%3C/svg%3E";

const handleCoverImgError = (e: React.SyntheticEvent<HTMLImageElement>) => {
  const img = e.currentTarget;
  if (img.dataset.fallbackApplied === '2') return;
  if (img.dataset.fallbackApplied === '1' || img.getAttribute('src') === COVER_VIRAL) {
    img.dataset.fallbackApplied = '2';
    img.src = FALLBACK_COVER_DATA_URI;
    return;
  }
  img.dataset.fallbackApplied = '1';
  img.src = COVER_VIRAL;
};

interface PlayerBarProps {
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
  onToggleLyrics: () => void;
  onToggleKaraoke: () => void;
  onAddToPlaylist: (track: Track) => void;
  onOpenTrackProfile?: () => void;
  isLiked?: boolean;
  onToggleLike?: (track: Track) => void;
  videoClipOpen?: boolean;
  onOpenVideoClip?: (track: Track) => void;
}

export const PlayerBar: React.FC<PlayerBarProps> = React.memo(({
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
  onToggleLyrics,
  onToggleKaraoke,
  onAddToPlaylist,
  onOpenTrackProfile,
  isLiked = false,
  onToggleLike,
  videoClipOpen = false,
  onOpenVideoClip,
}) => {
  const safeDuration = Math.max(1, duration || track?.durationSec || 180);
  const progressPct = Math.min(100, Math.max(0, (currentTime / safeDuration) * 100));

  const [displayedTrack, setDisplayedTrack] = useState<Track | null>(track);
  const [outgoingTrack, setOutgoingTrack] = useState<Track | null>(null);
  const [isCrossfading, setIsCrossfading] = useState(false);
  const [transitionSeq, setTransitionSeq] = useState(0);
  const crossfadeTimerRef = useRef<number | null>(null);
  const prevTrackRef = useRef<Track | null>(track);

  useLayoutEffect(() => {
    const prev = prevTrackRef.current;
    if (!track) {
      prevTrackRef.current = null;
      setDisplayedTrack(null);
      setOutgoingTrack(null);
      setIsCrossfading(false);
      if (crossfadeTimerRef.current !== null) {
        window.clearTimeout(crossfadeTimerRef.current);
        crossfadeTimerRef.current = null;
      }
      return;
    }

    if (prev && prev.id === track.id) {
      prevTrackRef.current = track;
      setDisplayedTrack(track);
      return;
    }

    if (crossfadeTimerRef.current !== null) {
      window.clearTimeout(crossfadeTimerRef.current);
    }

    setOutgoingTrack(prev);
    setDisplayedTrack(track);
    prevTrackRef.current = track;
    setIsCrossfading(true);
    setTransitionSeq((seq) => seq + 1);

    crossfadeTimerRef.current = window.setTimeout(() => {
      setOutgoingTrack(null);
      setIsCrossfading(false);
      crossfadeTimerRef.current = null;
    }, 480);
  }, [track]);

  useLayoutEffect(() => {
    return () => {
      if (crossfadeTimerRef.current !== null) {
        window.clearTimeout(crossfadeTimerRef.current);
      }
    };
  }, []);

  return (
    <footer className="fixed bottom-0 inset-x-0 z-40 bg-white dark:bg-[#0D0E12] border-t border-neutral-200/80 dark:border-neutral-800 shadow-[0_-4px_24px_rgba(0,0,0,0.08)] dark:shadow-[0_-4px_24px_rgba(0,0,0,0.45)]">
      {/* Subtle warm ambient sweep during track crossfade */}
      {isCrossfading && (
        <div
          key={`sweep-${transitionSeq}`}
          aria-hidden="true"
          className="pointer-events-none absolute top-0 inset-x-0 h-[2px] overflow-hidden z-20"
        >
          <div className="w-1/2 h-full bg-gradient-to-r from-transparent via-[#FF5A00] to-transparent animate-player-crossfade-sweep" />
        </div>
      )}

      {/* Sleek top edge progress line for mobile */}
      <div className="w-full md:hidden h-0.5 bg-neutral-200/70 dark:bg-neutral-800">
        <div
          className="h-full bg-[#FF5A00] transition-all duration-150"
          style={{ width: `${progressPct}%` }}
        />
      </div>

      {/* MOBILE LAYOUT (< md): Clean 3-row spacious layout with full-width scrubber */}
      <div className="md:hidden px-3.5 pt-2 pb-[max(0.625rem,env(safe-area-inset-bottom))] space-y-1.5">
        {/* Row 1: Track Info + Like + Primary Transport Controls */}
        <div className="flex items-center justify-between gap-2">
          <div className="relative flex-1 min-w-0 overflow-hidden rounded-xl">
            {outgoingTrack && (
              <div
                key={`m-out-${outgoingTrack.id}-${transitionSeq}`}
                aria-hidden="true"
                className="pointer-events-none select-none absolute inset-0 p-1 flex items-center gap-2.5 z-0"
              >
                <img
                  src={outgoingTrack.coverUrl || COVER_VIRAL}
                  alt=""
                  decoding="async"
                  referrerPolicy="no-referrer"
                  onError={handleCoverImgError}
                  className="w-10 h-10 rounded-xl object-cover border border-neutral-200/80 dark:border-neutral-700/80 shadow-2xs shrink-0 animate-player-cover-out"
                />
                <div className="min-w-0 flex-1 animate-player-crossfade-out">
                  <p className="font-display text-sm font-bold text-neutral-900 dark:text-white truncate">
                    {outgoingTrack.title}
                  </p>
                  <p className="text-[11px] text-neutral-500 dark:text-neutral-400 truncate mt-0.5">
                    <span>{outgoingTrack.artist}</span>
                    {outgoingTrack.genre && (
                      <>
                        <span className="mx-1 text-neutral-400">·</span>
                        <span>{outgoingTrack.genre}</span>
                      </>
                    )}
                  </p>
                </div>
              </div>
            )}

            {displayedTrack ? (
              <button
                type="button"
                onClick={onOpenTrackProfile}
                aria-label={`Lihat profil musik ${displayedTrack.title}`}
                className="relative z-10 w-full flex items-center gap-2.5 min-w-0 text-left rounded-xl p-1 hover:bg-neutral-100/80 dark:hover:bg-neutral-800/60 active:scale-[0.99] transition-all cursor-pointer group"
              >
                <div
                  className={`relative w-10 h-10 rounded-xl overflow-hidden border shrink-0 transition-shadow duration-500 ${
                    isCrossfading
                      ? 'border-[#FF5A00]/60 ring-2 ring-[#FF5A00]/25 shadow-md shadow-[#FF5A00]/20'
                      : 'border-neutral-200/80 dark:border-neutral-700/80 shadow-2xs'
                  }`}
                >
                  <img
                    key={`m-cov-${displayedTrack.id}-${transitionSeq}`}
                    src={displayedTrack.coverUrl || COVER_VIRAL}
                    alt={displayedTrack.title}
                    decoding="async"
                    referrerPolicy="no-referrer"
                    onError={handleCoverImgError}
                    className={`w-full h-full object-cover ${
                      isCrossfading ? 'animate-player-cover-in' : ''
                    }`}
                  />
                </div>
                <div
                  key={`m-txt-${displayedTrack.id}-${transitionSeq}`}
                  className={`min-w-0 flex-1 ${isCrossfading ? 'animate-player-crossfade-in' : ''}`}
                >
                  <p
                    className="font-display text-sm font-bold text-neutral-900 dark:text-white group-hover:text-[#FF5A00] transition-colors truncate"
                    title={displayedTrack.title}
                  >
                    {displayedTrack.title}
                  </p>
                  <p className="text-[11px] text-neutral-500 dark:text-neutral-400 truncate mt-0.5">
                    <span>{displayedTrack.artist}</span>
                    {displayedTrack.genre && (
                      <>
                        <span className="mx-1 text-neutral-400">·</span>
                        <span>{displayedTrack.genre}</span>
                      </>
                    )}
                    {deliveryMode === 'ott_radio' && (
                      <>
                        <span className="mx-1 text-neutral-400">·</span>
                        <span className="text-[#FF5A00] font-medium">Radio OTT</span>
                      </>
                    )}
                  </p>
                </div>
              </button>
            ) : (
              <div className="text-xs text-neutral-500 dark:text-neutral-400 truncate px-1">
                Pilih lagu untuk memutar versi lengkap
              </div>
            )}
          </div>

          <div className="flex items-center gap-0.5 shrink-0">
            {displayedTrack && onToggleLike && (
              <button
                type="button"
                onClick={() => onToggleLike(displayedTrack)}
                aria-label={isLiked ? 'Hapus dari lagu disukai' : 'Sukai lagu'}
                className={`w-9 h-9 rounded-xl flex items-center justify-center transition-colors cursor-pointer ${
                  isLiked ? 'text-[#FF5A00]' : 'text-neutral-500 dark:text-neutral-400 hover:text-[#FF5A00]'
                }`}
              >
                <Heart className={`w-4 h-4 ${isLiked ? 'fill-current' : ''}`} />
              </button>
            )}

            <button
              type="button"
              onClick={onPrev}
              disabled={!track}
              aria-label="Lagu sebelumnya"
              className="w-9 h-9 rounded-xl flex items-center justify-center text-neutral-700 dark:text-neutral-200 hover:text-[#FF5A00] disabled:opacity-40 transition-colors cursor-pointer"
            >
              <SkipBack className="w-4 h-4 fill-current" />
            </button>

            <button
              type="button"
              onClick={onTogglePlay}
              disabled={!track}
              aria-label={isPlaying ? 'Jeda' : 'Putar'}
              className="w-10 h-10 rounded-full bg-[#FF5A00] hover:bg-[#E04F00] disabled:opacity-40 text-white flex items-center justify-center shadow-md shadow-[#FF5A00]/25 transition-all active:scale-95 cursor-pointer"
            >
              {isLoading ? (
                <span className="w-4 h-4 border-2 border-white/40 border-t-white rounded-full animate-spin" />
              ) : isPlaying ? (
                <Pause className="w-4 h-4 fill-current" />
              ) : (
                <Play className="w-4 h-4 fill-current ml-0.5" />
              )}
            </button>

            <button
              type="button"
              onClick={onNext}
              disabled={!track}
              aria-label="Lagu berikutnya"
              className="w-9 h-9 rounded-xl flex items-center justify-center text-neutral-700 dark:text-neutral-200 hover:text-[#FF5A00] disabled:opacity-40 transition-colors cursor-pointer"
            >
              <SkipForward className="w-4 h-4 fill-current" />
            </button>
          </div>
        </div>

        {/* Row 2: Full-width Interactive Timeline Scrubber */}
        <div className="flex items-center gap-2 px-1">
          <span className="text-[10px] font-mono-tabular text-neutral-500 dark:text-neutral-400 w-9 text-right shrink-0 select-none">
            {formatTimeSec(currentTime)}
          </span>
          <input
            type="range"
            min={0}
            max={safeDuration}
            step={0.1}
            value={Math.min(currentTime, safeDuration)}
            onChange={(e) => onSeek(Number(e.target.value))}
            disabled={!track}
            aria-label="Posisi pemutaran lagu"
            className="player-range w-full h-1.5 cursor-pointer bg-neutral-200 dark:bg-neutral-800"
            style={{
              background: `linear-gradient(to right, #FF5A00 ${progressPct}%, rgba(163,163,163,0.24) ${progressPct}%)`,
            }}
          />
          <span className="text-[10px] font-mono-tabular text-neutral-500 dark:text-neutral-400 w-9 text-left shrink-0 select-none">
            {formatTimeSec(safeDuration)}
          </span>
        </div>

        {/* Row 3: Tidy Evenly-Spaced Quick Tools */}
        <div className="flex items-center justify-between gap-1 pt-0.5 border-t border-neutral-100 dark:border-neutral-800/80">
          <button
            type="button"
            onClick={onToggleShuffle}
            aria-label="Acak antrean"
            className={`h-8 px-2.5 rounded-lg inline-flex items-center justify-center transition-colors cursor-pointer ${
              shuffle
                ? 'text-[#FF5A00] bg-[#FF5A00]/10'
                : 'text-neutral-500 dark:text-neutral-400 hover:text-neutral-900 dark:hover:text-white'
            }`}
          >
            <Shuffle className="w-3.5 h-3.5" />
          </button>

          <button
            type="button"
            onClick={onCycleRepeat}
            aria-label="Mode ulangi"
            className={`h-8 px-2.5 rounded-lg inline-flex items-center justify-center transition-colors cursor-pointer ${
              repeatMode !== 'off'
                ? 'text-[#FF5A00] bg-[#FF5A00]/10'
                : 'text-neutral-500 dark:text-neutral-400 hover:text-neutral-900 dark:hover:text-white'
            }`}
          >
            {repeatMode === 'one' ? <Repeat1 className="w-3.5 h-3.5" /> : <Repeat className="w-3.5 h-3.5" />}
          </button>

          {track && (
            <>
              <button
                type="button"
                onClick={onToggleKaraoke}
                disabled={karaokeLoading}
                aria-label="Mode Karaoke"
                className={`h-8 px-2.5 rounded-lg inline-flex items-center justify-center gap-1.5 text-[11px] font-semibold transition-all cursor-pointer ${
                  karaokeMode
                    ? 'bg-[#FF5A00] text-white'
                    : 'text-neutral-600 dark:text-neutral-300 hover:bg-neutral-100 dark:hover:bg-neutral-800'
                }`}
              >
                {karaokeLoading ? (
                  <span className="w-3.5 h-3.5 border-2 border-current/30 border-t-current rounded-full animate-spin" />
                ) : karaokeMode ? (
                  <MicOff className="w-3.5 h-3.5" />
                ) : (
                  <Mic2 className="w-3.5 h-3.5" />
                )}
                <span className="hidden sm:inline">Karaoke</span>
              </button>

              {onOpenVideoClip && (
                <button
                  type="button"
                  onClick={() => onOpenVideoClip(track)}
                  aria-label="Tampilkan Video Clip"
                  className={`h-8 px-2.5 rounded-lg inline-flex items-center justify-center gap-1.5 text-[11px] font-semibold transition-all cursor-pointer ${
                    videoClipOpen
                      ? 'bg-[#FF5A00] text-white'
                      : 'text-neutral-600 dark:text-neutral-300 hover:bg-neutral-100 dark:hover:bg-neutral-800'
                  }`}
                >
                  <Film className="w-3.5 h-3.5" />
                  <span className="hidden sm:inline">Klip</span>
                </button>
              )}
            </>
          )}

          <button
            type="button"
            onClick={onToggleLyrics}
            aria-label={lyricsOpen ? 'Tutup lirik' : 'Buka lirik lagu'}
            className={`h-8 px-2.5 rounded-lg inline-flex items-center justify-center gap-1.5 text-[11px] font-semibold transition-all cursor-pointer ${
              lyricsOpen
                ? 'bg-[#FF5A00] text-white'
                : 'text-neutral-600 dark:text-neutral-300 hover:bg-neutral-100 dark:hover:bg-neutral-800'
            }`}
          >
            <FileText className="w-3.5 h-3.5" />
            <span>Lirik</span>
          </button>

          {track && (
            <>
              <button
                type="button"
                onClick={() => onToggleOfflineSave(track)}
                disabled={savingOffline}
                aria-label="Simpan lagu offline"
                className={`h-8 px-2.5 rounded-lg inline-flex items-center justify-center transition-colors cursor-pointer ${
                  isSavedOffline
                    ? 'text-[#FF5A00] bg-[#FF5A00]/10'
                    : 'text-neutral-500 dark:text-neutral-400 hover:text-[#FF5A00]'
                }`}
              >
                {isSavedOffline ? <CheckCircle2 className="w-3.5 h-3.5" /> : <HardDriveDownload className="w-3.5 h-3.5" />}
              </button>

              <button
                type="button"
                onClick={() => onAddToPlaylist(track)}
                aria-label="Tambah ke daftar putar"
                className="h-8 px-2.5 rounded-lg inline-flex items-center justify-center text-neutral-500 dark:text-neutral-400 hover:text-[#FF5A00] cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
              </button>
            </>
          )}
        </div>
      </div>

      {/* DESKTOP / TABLET LAYOUT (md+): Collision-Free Balanced 3-Zone Bar */}
      <div className="hidden md:flex max-w-[1600px] mx-auto px-4 lg:px-6 py-2.5 items-center justify-between gap-4 lg:gap-6">
        {/* Zone 1: Track Info & Quick Save/Playlist */}
        <div className="flex-1 min-w-[190px] max-w-[300px] xl:max-w-[340px] flex items-center gap-1.5">
          {displayedTrack ? (
            <>
              <div className="relative flex-1 min-w-0 overflow-hidden rounded-xl">
                {outgoingTrack && (
                  <div
                    key={`d-out-${outgoingTrack.id}-${transitionSeq}`}
                    aria-hidden="true"
                    className="pointer-events-none select-none absolute inset-0 p-1 flex items-center gap-3 z-0"
                  >
                    <img
                      src={outgoingTrack.coverUrl || COVER_VIRAL}
                      alt=""
                      decoding="async"
                      referrerPolicy="no-referrer"
                      onError={handleCoverImgError}
                      className="w-12 h-12 rounded-xl object-cover border border-neutral-200/80 dark:border-neutral-700/80 shadow-2xs shrink-0 animate-player-cover-out"
                    />
                    <div className="min-w-0 flex-1 animate-player-crossfade-out">
                      <p className="font-display text-sm font-bold text-neutral-900 dark:text-white truncate">
                        {outgoingTrack.title}
                      </p>
                      <p className="text-xs text-neutral-500 dark:text-neutral-400 truncate mt-0.5">
                        <span>{outgoingTrack.artist}</span>
                        {outgoingTrack.genre && (
                          <>
                            <span className="mx-1 text-neutral-400">·</span>
                            <span>{outgoingTrack.genre}</span>
                          </>
                        )}
                      </p>
                    </div>
                  </div>
                )}

                <button
                  type="button"
                  onClick={onOpenTrackProfile}
                  aria-label={`Lihat profil musik ${displayedTrack.title}`}
                  className="relative z-10 w-full flex items-center gap-3 min-w-0 text-left rounded-xl p-1 hover:bg-neutral-100/80 dark:hover:bg-neutral-800/60 transition-colors cursor-pointer group"
                >
                  <div
                    className={`relative w-12 h-12 rounded-xl overflow-hidden border shrink-0 transition-shadow duration-500 ${
                      isCrossfading
                        ? 'border-[#FF5A00]/60 ring-2 ring-[#FF5A00]/25 shadow-md shadow-[#FF5A00]/20'
                        : 'border-neutral-200/80 dark:border-neutral-700/80 shadow-2xs'
                    }`}
                  >
                    <img
                      key={`d-cov-${displayedTrack.id}-${transitionSeq}`}
                      src={displayedTrack.coverUrl || COVER_VIRAL}
                      alt={displayedTrack.title}
                      decoding="async"
                      referrerPolicy="no-referrer"
                      onError={handleCoverImgError}
                      className={`w-full h-full object-cover ${
                        isCrossfading ? 'animate-player-cover-in' : ''
                      }`}
                    />
                  </div>
                  <div
                    key={`d-txt-${displayedTrack.id}-${transitionSeq}`}
                    className={`min-w-0 flex-1 ${isCrossfading ? 'animate-player-crossfade-in' : ''}`}
                  >
                    <p
                      className="font-display text-sm font-bold text-neutral-900 dark:text-white group-hover:text-[#FF5A00] transition-colors truncate"
                      title={displayedTrack.title}
                    >
                      {displayedTrack.title}
                    </p>
                    <p
                      className="text-xs text-neutral-500 dark:text-neutral-400 truncate mt-0.5"
                      title={`${displayedTrack.artist}${displayedTrack.genre ? ` · ${displayedTrack.genre}` : ''}`}
                    >
                      <span>{displayedTrack.artist}</span>
                      {displayedTrack.genre && (
                        <>
                          <span className="mx-1 text-neutral-400">·</span>
                          <span>{displayedTrack.genre}</span>
                        </>
                      )}
                      {deliveryMode === 'ott_radio' && (
                        <>
                          <span className="mx-1 text-neutral-400">·</span>
                          <span className="text-[#FF5A00] font-medium">Radio OTT</span>
                        </>
                      )}
                    </p>
                  </div>
                </button>
              </div>
              {onToggleLike && (
                <button
                  type="button"
                  onClick={() => onToggleLike(displayedTrack)}
                  title={isLiked ? 'Hapus dari Lagu Disukai' : 'Simpan ke Lagu Disukai'}
                  aria-label={isLiked ? 'Hapus dari lagu disukai' : 'Sukai lagu'}
                  className={`w-8 h-8 rounded-xl flex items-center justify-center transition-colors shrink-0 cursor-pointer ${
                    isLiked
                      ? 'text-[#FF5A00] bg-[#FF5A00]/10'
                      : 'text-neutral-400 dark:text-neutral-500 hover:text-[#FF5A00] hover:bg-neutral-100 dark:hover:bg-neutral-800'
                  }`}
                >
                  <Heart className={`w-4 h-4 ${isLiked ? 'fill-current' : ''}`} />
                </button>
              )}
              <button
                type="button"
                onClick={() => onAddToPlaylist(displayedTrack)}
                title="Tambahkan ke Daftar Putar"
                aria-label="Tambah ke daftar putar"
                className="w-8 h-8 rounded-xl flex items-center justify-center text-neutral-400 dark:text-neutral-500 hover:text-[#FF5A00] hover:bg-neutral-100 dark:hover:bg-neutral-800 transition-colors shrink-0 cursor-pointer"
              >
                <Plus className="w-4 h-4" />
              </button>
            </>
          ) : (
            <div className="text-xs text-neutral-500 dark:text-neutral-400 truncate">
              Pilih lagu untuk memutar versi lengkap
            </div>
          )}
        </div>

        {/* Zone 2: Centered Playback Controls & Smooth Timeline Scrubber */}
        <div className="flex-[1.35] min-w-[260px] max-w-[500px] flex flex-col items-center justify-center gap-1.5">
          {/* Row 1: Transport Controls */}
          <div className="flex items-center justify-center gap-2 lg:gap-3">
            <button
              type="button"
              onClick={onToggleShuffle}
              aria-label="Acak antrean"
              title="Acak antrean"
              className={`w-8 h-8 rounded-xl flex items-center justify-center transition-colors cursor-pointer ${
                shuffle
                  ? 'text-[#FF5A00] bg-[#FF5A00]/10'
                  : 'text-neutral-500 dark:text-neutral-400 hover:text-neutral-900 dark:hover:text-white hover:bg-neutral-100 dark:hover:bg-neutral-800/70'
              }`}
            >
              <Shuffle className="w-4 h-4" />
            </button>

            <button
              type="button"
              onClick={onPrev}
              disabled={!track}
              aria-label="Lagu sebelumnya"
              title="Lagu sebelumnya"
              className="w-8 h-8 rounded-xl flex items-center justify-center text-neutral-700 dark:text-neutral-200 hover:text-[#FF5A00] hover:bg-neutral-100 dark:hover:bg-neutral-800/70 disabled:opacity-40 transition-colors cursor-pointer"
            >
              <SkipBack className="w-4 h-4 fill-current" />
            </button>

            <button
              type="button"
              onClick={onTogglePlay}
              disabled={!track}
              aria-label={isPlaying ? 'Jeda' : 'Putar'}
              className="w-10 h-10 rounded-full bg-[#FF5A00] hover:bg-[#E04F00] disabled:opacity-40 text-white flex items-center justify-center shadow-md shadow-[#FF5A00]/25 transition-all active:scale-95 cursor-pointer mx-0.5"
            >
              {isLoading ? (
                <span className="w-4 h-4 border-2 border-white/40 border-t-white rounded-full animate-spin" />
              ) : isPlaying ? (
                <Pause className="w-4 h-4 fill-current" />
              ) : (
                <Play className="w-4 h-4 fill-current ml-0.5" />
              )}
            </button>

            <button
              type="button"
              onClick={onNext}
              disabled={!track}
              aria-label="Lagu berikutnya"
              title="Lagu berikutnya"
              className="w-8 h-8 rounded-xl flex items-center justify-center text-neutral-700 dark:text-neutral-200 hover:text-[#FF5A00] hover:bg-neutral-100 dark:hover:bg-neutral-800/70 disabled:opacity-40 transition-colors cursor-pointer"
            >
              <SkipForward className="w-4 h-4 fill-current" />
            </button>

            <button
              type="button"
              onClick={onCycleRepeat}
              aria-label={
                repeatMode === 'one'
                  ? 'Ulangi satu lagu aktif'
                  : repeatMode === 'playlist'
                  ? 'Ulangi daftar putar aktif'
                  : 'Aktifkan pengulangan'
              }
              title={
                repeatMode === 'one'
                  ? 'Ulangi Lagu Ini'
                  : repeatMode === 'playlist'
                  ? 'Ulangi Daftar Putar'
                  : 'Mode Ulangi Mati'
              }
              className={`w-8 h-8 rounded-xl flex items-center justify-center transition-colors cursor-pointer ${
                repeatMode !== 'off'
                  ? 'text-[#FF5A00] bg-[#FF5A00]/10'
                  : 'text-neutral-500 dark:text-neutral-400 hover:text-neutral-900 dark:hover:text-white hover:bg-neutral-100 dark:hover:bg-neutral-800/70'
              }`}
            >
              {repeatMode === 'one' ? <Repeat1 className="w-4 h-4" /> : <Repeat className="w-4 h-4" />}
            </button>
          </div>

          {/* Row 2: Timeline Seekbar with crisp tabular timestamps */}
          <div className="flex items-center gap-2.5 w-full">
            <span className="text-[11px] font-mono-tabular font-medium text-neutral-500 dark:text-neutral-400 w-10 text-right select-none shrink-0">
              {formatTimeSec(currentTime)}
            </span>

            <div className="relative flex-1 flex items-center">
              <input
                type="range"
                min={0}
                max={safeDuration}
                step={0.1}
                value={Math.min(currentTime, safeDuration)}
                onChange={(e) => onSeek(Number(e.target.value))}
                disabled={!track}
                aria-label="Posisi pemutaran lagu"
                className="player-range w-full h-1.5 cursor-pointer bg-neutral-200 dark:bg-neutral-800"
                style={{
                  background: `linear-gradient(to right, #FF5A00 ${progressPct}%, rgba(163,163,163,0.22) ${progressPct}%)`,
                }}
              />
            </div>

            <span className="text-[11px] font-mono-tabular font-medium text-neutral-500 dark:text-neutral-400 w-10 text-left select-none shrink-0">
              {formatTimeSec(safeDuration)}
            </span>
          </div>
        </div>

        {/* Zone 3: Unified Tool Icons, Audio Quality & Volume (min-w-fit prevents overflow/collision) */}
        <div className="flex-1 min-w-fit flex items-center justify-end gap-1 lg:gap-1.5">
          {track && (
            <>
              <button
                type="button"
                onClick={onToggleKaraoke}
                disabled={karaokeLoading}
                title={karaokeMode ? 'Mode Karaoke Aktif (Vokal Dihapus)' : 'Aktifkan Mode Karaoke (Hapus Vokal)'}
                aria-label="Mode Karaoke"
                className={`w-9 h-9 rounded-xl inline-flex items-center justify-center transition-all cursor-pointer ${
                  karaokeMode
                    ? 'bg-[#FF5A00] text-white shadow-xs'
                    : 'text-neutral-600 dark:text-neutral-300 hover:text-[#FF5A00] hover:bg-neutral-100 dark:hover:bg-neutral-800/80'
                }`}
              >
                {karaokeLoading ? (
                  <span className="w-4 h-4 border-2 border-current/30 border-t-current rounded-full animate-spin" />
                ) : karaokeMode ? (
                  <MicOff className="w-4 h-4" />
                ) : (
                  <Mic2 className="w-4 h-4" />
                )}
              </button>

              {onOpenVideoClip && (
                <button
                  type="button"
                  onClick={() => onOpenVideoClip(track)}
                  title="Tampilkan Video Clip Lagu"
                  aria-label="Tampilkan Video Clip"
                  className={`w-9 h-9 rounded-xl inline-flex items-center justify-center transition-all cursor-pointer ${
                    videoClipOpen
                      ? 'bg-[#FF5A00] text-white shadow-xs'
                      : 'text-neutral-600 dark:text-neutral-300 hover:text-[#FF5A00] hover:bg-neutral-100 dark:hover:bg-neutral-800/80'
                  }`}
                >
                  <Film className="w-4 h-4" />
                </button>
              )}
            </>
          )}

          <button
            type="button"
            onClick={onToggleLyrics}
            title={lyricsOpen ? 'Tutup Panel Lirik' : 'Buka Lirik Lagu Sinkron'}
            aria-label={lyricsOpen ? 'Tutup lirik' : 'Buka lirik lagu'}
            className={`h-9 px-2.5 rounded-xl inline-flex items-center justify-center gap-1.5 text-xs font-semibold whitespace-nowrap transition-all cursor-pointer ${
              lyricsOpen
                ? 'bg-[#FF5A00] text-white shadow-xs'
                : 'text-neutral-600 dark:text-neutral-300 hover:text-[#FF5A00] hover:bg-neutral-100 dark:hover:bg-neutral-800/80'
            }`}
          >
            <FileText className="w-4 h-4" />
            <span className="hidden lg:inline">Lirik</span>
          </button>

          {track && (
            <button
              type="button"
              onClick={() => onToggleOfflineSave(track)}
              disabled={savingOffline}
              title={isSavedOffline ? 'Tersimpan Offline' : 'Simpan untuk Mode Offline'}
              aria-label="Simpan lagu offline"
              className={`w-9 h-9 rounded-xl inline-flex items-center justify-center transition-colors cursor-pointer ${
                isSavedOffline
                  ? 'text-[#FF5A00] bg-[#FF5A00]/10'
                  : 'text-neutral-600 dark:text-neutral-300 hover:text-[#FF5A00] hover:bg-neutral-100 dark:hover:bg-neutral-800/80'
              }`}
            >
              {isSavedOffline ? <CheckCircle2 className="w-4 h-4" /> : <HardDriveDownload className="w-4 h-4" />}
            </button>
          )}

          <span
            aria-hidden="true"
            className="hidden lg:block w-px h-5 bg-neutral-200 dark:bg-neutral-800 mx-1 shrink-0"
          />

          {/* Compact Quality Selector */}
          <select
            value={quality}
            onChange={(e) => onQualityChange(e.target.value as AudioQuality)}
            aria-label="Kualitas streaming audio"
            className="hidden lg:block h-9 px-2.5 rounded-xl border border-neutral-200/80 dark:border-neutral-700/80 bg-neutral-50/90 dark:bg-[#15171E] text-xs font-mono-tabular font-semibold text-neutral-700 dark:text-neutral-200 hover:border-[#FF5A00] focus:outline-none focus:border-[#FF5A00] cursor-pointer"
          >
            <option value="lossless">Lossless</option>
            <option value="high">320 kbps</option>
            <option value="standard">128 kbps</option>
          </select>

          {/* Volume Control */}
          <div className="hidden xl:flex items-center gap-1.5 pl-1">
            <button
              type="button"
              onClick={onToggleMute}
              title={muted ? 'Aktifkan suara' : 'Bisukan suara'}
              aria-label={muted ? 'Aktifkan suara' : 'Bisukan suara'}
              className="w-8 h-8 rounded-xl flex items-center justify-center text-neutral-600 dark:text-neutral-300 hover:text-[#FF5A00] hover:bg-neutral-100 dark:hover:bg-neutral-800/80 transition-colors cursor-pointer"
            >
              {muted || volume === 0 ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
            </button>
            <input
              type="range"
              min={0}
              max={1}
              step={0.02}
              value={muted ? 0 : volume}
              onChange={(e) => onVolumeChange(Number(e.target.value))}
              aria-label="Volume"
              className="player-range w-20 h-1.5 cursor-pointer bg-neutral-200 dark:bg-neutral-800"
              style={{
                background: `linear-gradient(to right, #FF5A00 ${muted ? 0 : volume * 100}%, rgba(163,163,163,0.22) ${muted ? 0 : volume * 100}%)`,
              }}
            />
          </div>

          <AudioSpectrumVisualizer
            isPlaying={isPlaying}
            barCount={6}
            height={18}
            className="hidden lg:flex pl-1.5 shrink-0"
          />
        </div>
      </div>
    </footer>
  );
});
