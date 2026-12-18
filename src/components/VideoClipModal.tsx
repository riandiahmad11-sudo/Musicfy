import React, { useEffect, useRef, useState } from 'react';
import {
  X,
  Film,
  Heart,
  SkipBack,
  SkipForward,
  FileText,
  Sparkles,
  Headphones,
  Maximize2,
  Minimize2,
} from 'lucide-react';
import { Track } from '../types';
import { decodeMediaRef, isNativeAndroidApk } from '../utils/mediaCloak';
import { loadYouTubeIframeApi, YTPlayerInstance } from '../utils/youtubePlayer';
import { formatTimeSec } from '../utils/offlineStorage';

export interface VideoClipCandidate {
  ref: string;
  title: string;
  author: string;
  durationSec: number;
}

interface VideoClipModalProps {
  open: boolean;
  track: Track | null;
  initialStartSec: number;
  candidates: VideoClipCandidate[];
  activeCandidateIndex: number;
  loading: boolean;
  error: string | null;
  isLiked: boolean;
  onClose: (resumeAtSec: number) => void;
  onSelectCandidate: (index: number) => void;
  onCandidateError: (failedRef: string) => void;
  onRetry?: () => void;
  onPrevTrack: () => void;
  onNextTrack: () => void;
  onToggleLike: (track: Track) => void;
  onOpenLyrics: () => void;
}

export const VideoClipModal: React.FC<VideoClipModalProps> = React.memo(({
  open,
  track,
  initialStartSec,
  candidates,
  activeCandidateIndex,
  loading,
  error,
  isLiked,
  onClose,
  onSelectCandidate,
  onCandidateError,
  onRetry,
  onPrevTrack,
  onNextTrack,
  onToggleLike,
  onOpenLyrics,
}) => {
  const playerContainerRef = useRef<HTMLDivElement | null>(null);
  const playerInstanceRef = useRef<YTPlayerInstance | null>(null);
  const currentTimeRef = useRef(0);
  const activeCandidate = candidates[activeCandidateIndex] ?? null;
  const activeClipRef = activeCandidate?.ref ?? null;
  const activeVideoId = decodeMediaRef(activeClipRef);

  const [videoTimeSec, setVideoTimeSec] = useState(initialStartSec);
  const [expanded, setExpanded] = useState(false);

  const onCandidateErrorRef = useRef(onCandidateError);
  onCandidateErrorRef.current = onCandidateError;
  const initialStartSecRef = useRef(initialStartSec);
  initialStartSecRef.current = initialStartSec;
  const trackId = track?.id ?? null;

  useEffect(() => {
    setVideoTimeSec(initialStartSec);
    currentTimeRef.current = initialStartSec;
  }, [initialStartSec, trackId]);

  // Mount & sync visible stream player when modal is open and activeVideoId is resolved
  useEffect(() => {
    if (!open || !trackId || !activeVideoId) {
      return;
    }

    let mounted = true;
    let pollTimer = 0;

    loadYouTubeIframeApi()
      .then((YT) => {
        if (!mounted || !playerContainerRef.current) return;

        // Destroy any previous player instance cleanly before mounting new clip
        if (playerInstanceRef.current) {
          try {
            playerInstanceRef.current.destroy?.();
          } catch {
            // ignore
          }
          playerInstanceRef.current = null;
        }

        // Reset inner container so player creates a clean iframe inside
        playerContainerRef.current.innerHTML = '';
        const mountNode = document.createElement('div');
        mountNode.className = 'w-full h-full';
        playerContainerRef.current.appendChild(mountNode);

        const startAt = Math.max(0, Math.floor(initialStartSecRef.current || 0));

        const nativeApk = isNativeAndroidApk();
        const safeOrigin =
          typeof window !== 'undefined' &&
          (window.location.protocol === 'https:' || window.location.protocol === 'http:') &&
          window.location.hostname !== 'localhost'
            ? window.location.origin
            : undefined;

        const playerVars: Record<string, string | number> = {
          autoplay: 1,
          controls: 1,
          fs: 1,
          modestbranding: 1,
          playsinline: 1,
          rel: 0,
          start: startAt,
        };
        if (safeOrigin) {
          playerVars.origin = safeOrigin;
        } else if (nativeApk) {
          playerVars.widget_referrer = 'https://riandiahmad11-sudo.github.io/Musicfy/';
        }

        const player = new YT.Player(mountNode, {
          width: '100%',
          height: '100%',
          videoId: activeVideoId,
          playerVars,
          events: {
            onReady: (ev) => {
              if (!mounted) {
                try {
                  ev.target?.destroy?.();
                } catch {
                  // ignore
                }
                return;
              }
              try {
                const iframe = ev.target.getIframe?.();
                if (iframe) {
                  iframe.style.width = '100%';
                  iframe.style.height = '100%';
                  iframe.setAttribute('allow', 'autoplay; encrypted-media; picture-in-picture; fullscreen');
                  iframe.setAttribute('allowfullscreen', 'true');
                  iframe.setAttribute('referrerpolicy', 'strict-origin-when-cross-origin');
                }
                if (startAt > 0 && typeof ev.target.seekTo === 'function') {
                  ev.target.seekTo(startAt, true);
                }
                if (typeof ev.target.playVideo === 'function') {
                  ev.target.playVideo();
                }
              } catch {
                // ignore
              }
            },
            onError: () => {
              if (!mounted) return;
              onCandidateErrorRef.current(activeClipRef || activeVideoId);
            },
          },
        });

        playerInstanceRef.current = player;

        pollTimer = window.setInterval(() => {
          if (!mounted || !playerInstanceRef.current) return;
          try {
            if (typeof playerInstanceRef.current.getCurrentTime !== 'function') return;
            const t = playerInstanceRef.current.getCurrentTime();
            if (Number.isFinite(t) && t >= 0) {
              currentTimeRef.current = t;
              setVideoTimeSec(t);
            }
          } catch {
            // ignore
          }
        }, 400);
      })
      .catch(() => {
        // ignore if YT API fails
      });

    return () => {
      mounted = false;
      if (pollTimer) window.clearInterval(pollTimer);
      if (playerInstanceRef.current) {
        try {
          playerInstanceRef.current.destroy?.();
        } catch {
          // ignore
        }
        playerInstanceRef.current = null;
      }
      if (playerContainerRef.current) {
        try {
          playerContainerRef.current.innerHTML = '';
        } catch {
          // ignore
        }
      }
    };
  }, [open, trackId, activeVideoId]);

  if (!open || !track) return null;

  // Live synced lyric line matching video clip time
  const lyrics = track.lyrics ?? [];
  let activeLyric: string | null = null;
  if (lyrics.length > 0) {
    const syncTime = videoTimeSec + 0.5;
    for (let i = 0; i < lyrics.length; i++) {
      if (syncTime >= lyrics[i].timeSec) {
        activeLyric = lyrics[i].text;
      } else {
        break;
      }
    }
  }

  const handleCloseModal = () => {
    let resumeSec = currentTimeRef.current;
    if (playerInstanceRef.current) {
      try {
        const t = playerInstanceRef.current.getCurrentTime();
        if (Number.isFinite(t) && t > 0) {
          resumeSec = t;
        }
      } catch {
        // ignore
      }
    }
    onClose(resumeSec);
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-2 sm:p-4"
      onClick={handleCloseModal}
      role="dialog"
      aria-modal="true"
      aria-label={`Video Clip ${track.title}`}
    >
      <div
        className={`w-full ${
          expanded ? 'max-w-5xl' : 'max-w-3xl'
        } max-h-[94vh] overflow-y-auto rounded-2xl sm:rounded-3xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-[#12141B] shadow-2xl p-4 sm:p-6 space-y-4 transition-all`}
        onClick={(e) => e.stopPropagation()}
      >
        {/* Top Modal Header */}
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <img
              src={track.coverUrl}
              alt={track.title}
              referrerPolicy="no-referrer"
              className="w-11 h-11 rounded-xl object-cover border border-neutral-200 dark:border-neutral-800 shrink-0"
            />
            <div className="min-w-0">
              <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-[#FF5A00]">
                <Film className="w-3.5 h-3.5" />
                <span>Video Clip Lagu</span>
              </div>
              <h2 className="font-display text-base sm:text-lg font-extrabold text-neutral-900 dark:text-white truncate">
                {track.title}
              </h2>
              <p className="text-xs text-neutral-500 dark:text-neutral-400 truncate">
                {track.artist}
                {activeCandidate?.author ? ` · Channel: ${activeCandidate.author}` : ''}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => onToggleLike(track)}
              aria-label={isLiked ? 'Hapus dari lagu disukai' : 'Sukai lagu'}
              className={`p-2 rounded-xl border transition-colors cursor-pointer ${
                isLiked
                  ? 'border-[#FF5A00] bg-[#FF5A00]/10 text-[#FF5A00]'
                  : 'border-neutral-200 dark:border-neutral-800 text-neutral-500 hover:border-[#FF5A00] hover:text-[#FF5A00]'
              }`}
            >
              <Heart className={`w-4 h-4 ${isLiked ? 'fill-current' : ''}`} />
            </button>
            <button
              type="button"
              onClick={() => setExpanded(!expanded)}
              aria-label={expanded ? 'Perkecil tampilan video' : 'Perluas tampilan theater'}
              title={expanded ? 'Ukuran Normal' : 'Mode Theater'}
              className="hidden sm:inline-flex p-2 rounded-xl border border-neutral-200 dark:border-neutral-800 text-neutral-500 hover:text-neutral-900 dark:hover:text-white hover:border-[#FF5A00] transition-colors cursor-pointer"
            >
              {expanded ? <Minimize2 className="w-4 h-4" /> : <Maximize2 className="w-4 h-4" />}
            </button>
            <button
              type="button"
              onClick={handleCloseModal}
              aria-label="Tutup video clip"
              className="p-2 rounded-xl border border-neutral-200 dark:border-neutral-800 text-neutral-500 hover:text-neutral-900 dark:hover:text-white hover:border-neutral-300 dark:hover:border-neutral-700 transition-colors cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* 16:9 Theater Video Stage (Only 1 authentic Official Video Clip, or Unavailable notice) */}
        <div className="relative w-full aspect-video rounded-2xl overflow-hidden bg-neutral-950 border border-neutral-800 shadow-inner">
          {loading ? (
            <div className="w-full h-full flex flex-col items-center justify-center gap-3 text-neutral-300">
              <span className="w-8 h-8 border-2 border-[#FF5A00]/30 border-t-[#FF5A00] rounded-full animate-spin" />
              <p className="text-xs font-medium">Memeriksa Video Clip asli untuk “{track.title}”...</p>
            </div>
          ) : error || !activeVideoId ? (
            <div className="w-full h-full flex flex-col items-center justify-center gap-3 p-6 text-center">
              <Film className="w-10 h-10 text-neutral-600" />
              <p className="text-sm font-semibold text-white">
                {error || `Video clip asli untuk "${track.title}" tidak tersedia.`}
              </p>
              <p className="text-xs text-neutral-400 max-w-md">
                Tidak ada video pengganti yang ditampilkan agar tetap menjaga keaslian lagu. Anda tetap dapat mendengarkan audio original atau membuka lirik sinkron.
              </p>
              <div className="flex flex-wrap items-center justify-center gap-2">
                {onRetry && (
                  <button
                    type="button"
                    onClick={onRetry}
                    className="px-4 py-2 rounded-lg border border-neutral-700 hover:border-[#FF5A00] text-neutral-200 text-xs font-semibold cursor-pointer"
                  >
                    Coba Muat Ulang
                  </button>
                )}
                <button
                  type="button"
                  onClick={handleCloseModal}
                  className="px-4 py-2 rounded-lg bg-[#FF5A00] hover:bg-[#E04F00] text-white text-xs font-semibold cursor-pointer"
                >
                  Kembali ke Pemutar Audio
                </button>
              </div>
            </div>
          ) : (
            <div ref={playerContainerRef} className="w-full h-full" />
          )}
        </div>

        {/* Live Synced Lyric Line */}
        {activeLyric && (
          <div className="px-3.5 py-2.5 rounded-xl bg-neutral-50 dark:bg-[#191C26] border border-neutral-200/80 dark:border-neutral-800 flex items-center justify-between gap-3">
            <div className="min-w-0">
              <p className="text-[10px] font-semibold uppercase tracking-wider text-[#FF5A00] flex items-center gap-1">
                <Sparkles className="w-3 h-3" />
                <span>Lirik Sinkron · {formatTimeSec(videoTimeSec)}</span>
              </p>
              <p className="text-xs sm:text-sm font-medium text-neutral-800 dark:text-neutral-100 truncate mt-0.5">
                “{activeLyric}”
              </p>
            </div>
            <button
              type="button"
              onClick={() => {
                handleCloseModal();
                onOpenLyrics();
              }}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-neutral-200 dark:border-neutral-700 text-[11px] font-semibold text-neutral-700 dark:text-neutral-200 hover:border-[#FF5A00] hover:text-[#FF5A00] shrink-0 cursor-pointer"
            >
              <FileText className="w-3.5 h-3.5" />
              <span>Lirik Penuh</span>
            </button>
          </div>
        )}

        {/* Footer Actions */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-1 border-t border-neutral-200/80 dark:border-neutral-800">
          <div className="text-[11px] text-neutral-500 dark:text-neutral-400">
            {activeCandidate?.title ? (
              <span className="truncate block max-w-sm" title={activeCandidate.title}>
                {activeCandidate.title}
              </span>
            ) : (
              <span>Hanya menampilkan video clip resmi asli lagu</span>
            )}
          </div>

          <div className="flex items-center justify-end gap-2 shrink-0">
            <button
              type="button"
              onClick={onPrevTrack}
              className="inline-flex items-center gap-1 px-3 py-2 rounded-xl border border-neutral-200 dark:border-neutral-700 text-xs font-semibold text-neutral-700 dark:text-neutral-200 hover:border-[#FF5A00] hover:text-[#FF5A00] transition-colors cursor-pointer"
            >
              <SkipBack className="w-3.5 h-3.5 fill-current" />
              <span>Sebelumnya</span>
            </button>
            <button
              type="button"
              onClick={onNextTrack}
              className="inline-flex items-center gap-1 px-3 py-2 rounded-xl border border-neutral-200 dark:border-neutral-700 text-xs font-semibold text-neutral-700 dark:text-neutral-200 hover:border-[#FF5A00] hover:text-[#FF5A00] transition-colors cursor-pointer"
            >
              <span>Berikutnya</span>
              <SkipForward className="w-3.5 h-3.5 fill-current" />
            </button>
            <button
              type="button"
              onClick={handleCloseModal}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#FF5A00] hover:bg-[#E04F00] text-white text-xs font-semibold transition-colors cursor-pointer"
            >
              <Headphones className="w-3.5 h-3.5" />
              <span>Lanjut Audio</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
});
