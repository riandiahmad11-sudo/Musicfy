import React, { useEffect, useRef, useState } from 'react';
import { EyeOff, Maximize2, Mic2, Minimize2 } from 'lucide-react';
import { Track } from '../types';

interface SyncedLyricsPanelProps {
  track: Track | null;
  currentTime: number;
  isPlaying?: boolean;
  activeEngine?: 'stream' | 'audio';
  getPlaybackTimeSec?: () => number;
  expanded: boolean;
  karaokeMode: boolean;
  karaokeLoading?: boolean;
  lyricOffsetSec: number;
  onToggleExpand: () => void;
  onHideLyrics: () => void;
  onToggleKaraoke: () => void;
  onAdjustLyricOffset: (deltaSec: number) => void;
  onResetLyricOffset?: () => void;
  onSeek: (timeSec: number) => void;
}

export const SyncedLyricsPanel: React.FC<SyncedLyricsPanelProps> = React.memo(({
  track,
  currentTime,
  isPlaying = false,
  activeEngine = 'stream',
  getPlaybackTimeSec,
  expanded,
  karaokeMode,
  karaokeLoading = false,
  lyricOffsetSec,
  onToggleExpand,
  onHideLyrics,
  onToggleKaraoke,
  onAdjustLyricOffset,
  onResetLyricOffset,
  onSeek,
}) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const activeLineRef = useRef<HTMLButtonElement>(null);
  const getPlaybackTimeRef = useRef(getPlaybackTimeSec);
  getPlaybackTimeRef.current = getPlaybackTimeSec;

  // High-precision local time (~30fps rAF) anchored to hardware playback clock without re-rendering App
  const [liveTimeSec, setLiveTimeSec] = useState(currentTime);
  const lastLiveCommitMsRef = useRef(0);
  const prevTrackIdRef = useRef<string | undefined>(track?.id);

  useEffect(() => {
    if (prevTrackIdRef.current !== track?.id) {
      prevTrackIdRef.current = track?.id;
      setLiveTimeSec(currentTime);
      return;
    }
    setLiveTimeSec((prev) => {
      // Snap immediately when paused, or on real seeks/jumps (> 0.35s difference)
      if (!isPlaying || Math.abs(currentTime - prev) > 0.35) {
        return currentTime;
      }
      return Math.max(prev, currentTime);
    });
  }, [currentTime, isPlaying, track?.id]);

  useEffect(() => {
    if (!isPlaying || !track) return;
    let rafId = 0;
    const step = (now: number) => {
      if (now - lastLiveCommitMsRef.current >= 32) {
        lastLiveCommitMsRef.current = now;
        const clockTime = getPlaybackTimeRef.current?.();
        if (typeof clockTime === 'number' && Number.isFinite(clockTime) && clockTime >= 0) {
          setLiveTimeSec((prev) => {
            // Protect against micro-jitter backward glitches during continuous play, allow true seeks
            if (Math.abs(clockTime - prev) > 0.4) return clockTime;
            return clockTime >= prev ? clockTime : prev;
          });
        }
      }
      rafId = window.requestAnimationFrame(step);
    };
    rafId = window.requestAnimationFrame(step);
    return () => window.cancelAnimationFrame(rafId);
  }, [isPlaying, track]);

  const lyrics = track?.lyrics ?? [];

  // Engine-accurate latency compensation:
  // HTML5 <audio> clock is sample-accurate (~0.04s tiny eye-lead); IFrame stream API updates with ~0.14s decoder delay.
  const engineCompensation = activeEngine === 'audio' ? 0.04 : 0.14;
  const effectiveTime =
    Math.abs(currentTime - liveTimeSec) > 0.35 ? currentTime : Math.max(currentTime, liveTimeSec);
  const syncTime = Math.max(0, effectiveTime + engineCompensation + lyricOffsetSec);

  let activeIndex = -1;
  for (let i = 0; i < lyrics.length; i++) {
    if (syncTime >= lyrics[i].timeSec) {
      activeIndex = i;
    } else {
      break;
    }
  }

  // Respect both explicit endTimeSec (including LRC blank end markers) and next line start
  const currentLine = activeIndex >= 0 ? lyrics[activeIndex] : null;
  const nextLine = activeIndex >= 0 && activeIndex + 1 < lyrics.length ? lyrics[activeIndex + 1] : null;
  const explicitEnd =
    currentLine?.endTimeSec && currentLine.endTimeSec > currentLine.timeSec
      ? currentLine.endTimeSec
      : undefined;
  const nextStart = nextLine ? nextLine.timeSec : undefined;
  const lineEndSec =
    explicitEnd !== undefined && nextStart !== undefined
      ? Math.min(explicitEnd, nextStart)
      : explicitEnd ?? nextStart ?? (currentLine ? currentLine.timeSec + 5.5 : 5.5);

  const vocalDuration = currentLine ? Math.max(0.45, lineEndSec - currentLine.timeSec) : 5.5;
  const fullInterLineGap =
    currentLine && nextLine ? Math.max(0.45, nextLine.timeSec - currentLine.timeSec) : vocalDuration;
  const hasExplicitSilenceMarker = Boolean(
    explicitEnd !== undefined && nextStart !== undefined && explicitEnd < nextStart - 0.2
  );

  // Detect true instrumental interludes (>9s between verses or past explicit vocal end)
  const inInstrumentalGap = Boolean(
    currentLine &&
      fullInterLineGap > 9.0 &&
      syncTime > Math.min(currentLine.timeSec + 6.5, hasExplicitSilenceMarker ? lineEndSec + 0.8 : currentLine.timeSec + 6.5)
  );

  // Track user manual scrolling interaction so auto-scroll doesn't fight the user
  const userInteractedRef = useRef(false);
  const scrollTimeoutRef = useRef<number | null>(null);

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const handleScroll = () => {
      userInteractedRef.current = true;
      if (scrollTimeoutRef.current) clearTimeout(scrollTimeoutRef.current);
      scrollTimeoutRef.current = window.setTimeout(() => {
        userInteractedRef.current = false;
      }, 4000);
    };
    el.addEventListener('scroll', handleScroll, { passive: true });
    return () => {
      el.removeEventListener('scroll', handleScroll);
      if (scrollTimeoutRef.current) clearTimeout(scrollTimeoutRef.current);
    };
  }, []);

  useEffect(() => {
    if (activeLineRef.current && containerRef.current && !inInstrumentalGap && !userInteractedRef.current) {
      activeLineRef.current.scrollIntoView({
        behavior: 'smooth',
        block: 'center',
      });
    }
  }, [activeIndex, track?.id, inInstrumentalGap]);

  if (!track) {
    return (
      <div className="border border-neutral-200 dark:border-neutral-800 rounded-2xl p-6 bg-neutral-50/50 dark:bg-[#15171E] text-center space-y-3">
        <div className="flex items-center justify-end">
          <button
            type="button"
            onClick={onHideLyrics}
            aria-label="Sembunyikan lirik lagu"
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-neutral-200 dark:border-neutral-700 text-[11px] font-semibold text-neutral-600 dark:text-neutral-300 hover:border-[#FF5A00] hover:text-[#FF5A00] transition-colors cursor-pointer"
          >
            <EyeOff className="w-3.5 h-3.5" />
            <span>Sembunyikan</span>
          </button>
        </div>
        <div>
          <p className="font-display text-sm font-semibold text-neutral-700 dark:text-neutral-200">
            Lirik Lagu
          </p>
          <p className="text-xs text-neutral-500 dark:text-neutral-400 mt-1">
            Putar lagu untuk menampilkan lirik.
          </p>
        </div>
      </div>
    );
  }

  // Phrase delivery timing aligned with vocal phrasing & explicit LRC end timestamps
  const lineStart = currentLine ? currentLine.timeSec : 0;
  const wordsCount = currentLine ? Math.max(1, currentLine.text.split(/\s+/).filter(Boolean).length) : 4;
  const sungDuration = hasExplicitSilenceMarker
    ? Math.max(0.55, vocalDuration * 0.94)
    : Math.max(0.55, Math.min(vocalDuration * 0.88, Math.max(2.6, wordsCount * 0.55 + 1.4)));
  const lineProgress =
    currentLine && !inInstrumentalGap
      ? Math.min(1, Math.max(0, (syncTime - lineStart) / sungDuration))
      : 0;

  return (
    <div
      className={
        expanded
          ? 'fixed inset-0 w-screen h-screen z-[100] bg-white dark:bg-[#0D0E12] flex flex-col overflow-hidden px-4 py-5 sm:px-6 md:px-12 md:py-10 pb-safe'
          : 'border border-neutral-200 dark:border-neutral-800 rounded-2xl bg-neutral-50/60 dark:bg-[#15171E] flex flex-col overflow-hidden flex-1 min-h-0'
      }
    >
      {/* Minimal Header: Title, Karaoke Toggle, Fine Sync Nudge & Expand */}
      <div className="flex items-center justify-between gap-2 px-4 sm:px-5 py-3 border-b border-neutral-200/80 dark:border-neutral-800">
        <div className="min-w-0">
          <p className="font-display text-sm font-bold text-neutral-900 dark:text-white truncate">
            {track.title}
          </p>
          <p className="text-xs text-neutral-500 dark:text-neutral-400 truncate">
            {track.artist}
          </p>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          {/* Fine sync calibration (-0.2s / +0.2s + tap to reset) */}
          <div className="inline-flex items-center rounded-lg border border-neutral-200 dark:border-neutral-700 bg-white dark:bg-[#0D0E12] text-[10px] font-mono-tabular">
            <button
              type="button"
              onClick={() => onAdjustLyricOffset(-0.2)}
              title="Mundurkan sorotan lirik 0.2 detik"
              aria-label="Mundurkan sorotan lirik 0.2 detik"
              className="px-1.5 py-1 text-neutral-500 hover:text-[#FF5A00] transition-colors cursor-pointer"
            >
              -0.2s
            </button>
            {lyricOffsetSec !== 0 && (
              <button
                type="button"
                onClick={onResetLyricOffset}
                title="Ketuk untuk atur ulang offset ke 0s"
                className="px-1 text-[#FF5A00] font-semibold hover:underline cursor-pointer"
              >
                {lyricOffsetSec > 0 ? `+${lyricOffsetSec.toFixed(1)}` : lyricOffsetSec.toFixed(1)}s
              </button>
            )}
            <button
              type="button"
              onClick={() => onAdjustLyricOffset(0.2)}
              title="Majukan sorotan lirik 0.2 detik"
              aria-label="Majukan sorotan lirik 0.2 detik"
              className="px-1.5 py-1 text-neutral-500 hover:text-[#FF5A00] transition-colors cursor-pointer"
            >
              +0.2s
            </button>
          </div>

          <button
            type="button"
            onClick={onToggleKaraoke}
            disabled={karaokeLoading}
            title={karaokeMode ? 'Matikan Mode Karaoke (kembalikan vokal asli)' : 'Aktifkan Mode Karaoke (hilangkan vokal)'}
            aria-label="Mode Karaoke"
            className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
              karaokeMode
                ? 'bg-[#FF5A00] text-white'
                : 'border border-neutral-200 dark:border-neutral-700 text-neutral-700 dark:text-neutral-200 hover:border-[#FF5A00] hover:text-[#FF5A00]'
            }`}
          >
            {karaokeLoading ? (
              <span className="w-3.5 h-3.5 border-2 border-current/30 border-t-current rounded-full animate-spin" />
            ) : (
              <Mic2 className="w-3.5 h-3.5" />
            )}
            <span className="hidden sm:inline">{karaokeMode ? 'Vokal Dihapus' : 'Karaoke'}</span>
          </button>

          <button
            type="button"
            onClick={onToggleExpand}
            title={expanded ? 'Perkecil tampilan lirik' : 'Perbesar tampilan lirik'}
            aria-label={expanded ? 'Perkecil tampilan lirik' : 'Perbesar tampilan lirik'}
            className="hidden xl:inline-flex p-2 rounded-lg text-neutral-500 dark:text-neutral-400 hover:text-[#FF5A00] hover:bg-neutral-100 dark:hover:bg-neutral-800 transition-colors cursor-pointer shrink-0"
          >
            {expanded ? <Minimize2 className="w-4 h-4" /> : <Maximize2 className="w-4 h-4" />}
          </button>

          <button
            type="button"
            onClick={onHideLyrics}
            title="Sembunyikan lirik lagu"
            aria-label="Sembunyikan lirik lagu"
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-neutral-200 dark:border-neutral-700 text-xs font-semibold text-neutral-600 dark:text-neutral-300 hover:border-[#FF5A00] hover:text-[#FF5A00] transition-colors cursor-pointer shrink-0"
          >
            <EyeOff className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Sembunyikan</span>
          </button>
        </div>
      </div>

      {/* Pure Lyrics Text Viewport */}
      <div
        ref={containerRef}
        className={`flex-1 overflow-y-auto px-5 py-6 ${
          expanded ? 'max-w-3xl mx-auto w-full py-10 space-y-5' : 'max-h-[65vh] xl:max-h-[420px] space-y-3'
        }`}
      >
        {lyrics.length === 0 ? (
          <p className="py-12 text-center text-sm text-neutral-500 dark:text-neutral-400">
            Lirik belum tersedia untuk lagu ini.
          </p>
        ) : (
          lyrics.map((line, index) => {
            const isActive = index === activeIndex && !inInstrumentalGap;
            const isPast = index < activeIndex || (index === activeIndex && inInstrumentalGap);

            if (!isActive) {
              return (
                <button
                  key={`${track.id}-${line.timeSec}-${index}`}
                  type="button"
                  onClick={() => onSeek(line.timeSec)}
                  className={`block w-full text-left font-display leading-snug transition-colors duration-200 cursor-pointer ${
                    expanded ? 'text-2xl md:text-3xl font-bold' : 'text-[15px] md:text-base font-semibold'
                  } ${
                    isPast
                      ? 'text-neutral-300 dark:text-neutral-600 hover:text-neutral-500 dark:hover:text-neutral-400'
                      : 'text-neutral-400 dark:text-neutral-500 hover:text-neutral-700 dark:hover:text-neutral-300'
                  }`}
                >
                  {line.text}
                </button>
              );
            }

            // Syllable/character-weighted word highlight on the active line
            const words = line.text.split(/\s+/).filter(Boolean);
            const wordWeights = words.map((w) => Math.max(2, w.replace(/[^a-zA-Z0-9]/g, '').length) + 1.0);
            const totalWeight = wordWeights.reduce((acc, w) => acc + w, 0) || 1;
            let runningWeight = 0;

            return (
              <button
                key={`${track.id}-${line.timeSec}-${index}`}
                ref={activeLineRef}
                type="button"
                onClick={() => onSeek(line.timeSec)}
                className={`block w-full text-left font-display leading-snug cursor-pointer ${
                  expanded ? 'text-2xl md:text-4xl font-extrabold' : 'text-base md:text-lg font-bold'
                }`}
              >
                {words.map((word, wIdx) => {
                  const startFrac = runningWeight / totalWeight;
                  runningWeight += wordWeights[wIdx];
                  const endFrac = runningWeight / totalWeight;
                  const triggerFrac = startFrac + (endFrac - startFrac) * 0.12;
                  const lit = lineProgress >= triggerFrac;
                  return (
                    <React.Fragment key={`${wIdx}-${word}`}>
                      <span
                        className={`transition-colors duration-75 ${
                          lit
                            ? 'text-[#FF5A00]'
                            : 'text-neutral-900/35 dark:text-white/35'
                        }`}
                      >
                        {word}
                      </span>
                      {wIdx < words.length - 1 ? ' ' : ''}
                    </React.Fragment>
                  );
                })}
              </button>
            );
          })
        )}
      </div>
    </div>
  );
});
