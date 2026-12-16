import React, { useMemo, useState } from 'react';
import { Search, Sparkles, Play, Check, Plus, Film } from 'lucide-react';
import { Track } from '../types';
import { AVAILABLE_GENRES, COVER_VIRAL } from '../data/catalog';
import { formatTimeSec } from '../utils/offlineStorage';
import { cloakArtworkUrl, cloakAudioUrl } from '../utils/mediaCloak';

interface ExternalSuggestion {
  title: string;
  artist: string;
  genre: string;
  source?: string;
  reason: string;
}

interface DiscoveredServerTrack {
  id: string;
  title: string;
  artist: string;
  album?: string;
  genre?: string;
  releaseYear?: number;
  durationSec?: number;
  mediaRef?: string;
  streamUrl?: string;
  coverUrl?: string;
  source?: string;
  sourceUrl?: string;
}

interface AiSearchResult {
  explanation: string;
  matchedTrackIds: string[];
  externalSuggestions: ExternalSuggestion[];
  discoveredTracks?: DiscoveredServerTrack[];
}

interface AiSearchViewProps {
  catalog: Track[];
  favoriteGenres: string[];
  onToggleGenre: (genre: string) => void;
  currentTrackId: string | null;
  onPlayTrack: (track: Track, queue?: Track[]) => void;
  onPlaySuggestedQuery: (queryText: string) => Promise<void>;
  onAddToPlaylistClick: (track: Track) => void;
  onOpenVideoClip?: (track: Track, queue?: Track[]) => void;
}

const PRESET_PROMPTS = [
  'Lagu galau akustik Indonesia untuk hujan sore hari',
  'Musik city pop & R&B santai untuk kerja malam',
  'Lagu viral paling banyak didengar minggu ini',
  'Lagu indie penuh semangat untuk evaluasi diri',
];

function mapDiscoveredToTrack(item: DiscoveredServerTrack): Track {
  return {
    id: item.id,
    title: item.title,
    artist: item.artist,
    artistId: 'artist_dsp',
    album: item.album || 'Lagu Full Original',
    albumId: 'alb_ai_discovery',
    genre: item.genre || 'Pop',
    mood: 'Kurasi AI Musicfy',
    source: 'musicfy_catalog',
    sourceUrl: item.sourceUrl || '#musicfy',
    mediaRef: item.mediaRef,
    streamUrl: cloakAudioUrl(item.streamUrl),
    coverUrl: cloakArtworkUrl(item.coverUrl) || COVER_VIRAL,
    durationSec: item.durationSec || 210,
    bpm: 96,
    musicalKey: 'C Major',
    chords: ['Cmaj7', 'Am7', 'Fmaj7', 'G6'],
    lyrics: [],
    releaseYear: item.releaseYear || 2025,
  };
}

export const AiSearchView: React.FC<AiSearchViewProps> = React.memo(({
  catalog,
  favoriteGenres,
  onToggleGenre,
  currentTrackId,
  onPlayTrack,
  onPlaySuggestedQuery,
  onAddToPlaylistClick,
  onOpenVideoClip,
}) => {
  const [query, setQuery] = useState('');
  const [loading, setLoading] = useState(false);
  const [playingSuggestionKey, setPlayingSuggestionKey] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<AiSearchResult | null>(null);

  async function runAiSearch(searchQuery: string) {
    const trimmed = searchQuery.trim();
    if (!trimmed) return;
    setLoading(true);
    setError(null);
    try {
      const res = await fetch('/api/ai/search', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          query: trimmed,
          favoriteGenres,
          catalogTracks: catalog.slice(0, 120).map((t) => ({
            id: t.id,
            title: t.title,
            artist: t.artist,
            genre: t.genre,
            mood: t.mood,
          })),
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Gagal mencari rekomendasi AI.');
      }
      setResult(data as AiSearchResult);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Terjadi kesalahan saat menghubungi server AI.');
    } finally {
      setLoading(false);
    }
  }

  const playableTracks = useMemo(() => {
    if (!result) return [];
    const matched = (result.matchedTrackIds ?? [])
      .map((id) => catalog.find((t) => t.id === id))
      .filter((t): t is Track => Boolean(t));
    const discovered = (result.discoveredTracks ?? []).map(mapDiscoveredToTrack);

    const combined: Track[] = [];
    const seenIds = new Set<string>();
    const seenKeys = new Set<string>();

    for (const track of [...matched, ...discovered]) {
      const key = `${track.title.trim().toLowerCase()}::${track.artist.trim().toLowerCase()}`;
      if (seenIds.has(track.id) || seenKeys.has(key)) continue;
      seenIds.add(track.id);
      seenKeys.add(key);
      combined.push(track);
    }
    return combined;
  }, [result, catalog]);

  return (
    <div className="space-y-8">
      {/* Header */}
      <div className="max-w-3xl">
        <h1 className="font-display text-2xl md:text-3xl font-bold text-neutral-900 dark:text-white tracking-tight">
          Pencarian & Kurasi Musik AI
        </h1>
        <p className="mt-2 text-sm md:text-base text-neutral-600 dark:text-neutral-400">
          Pilih genre favoritmu, lalu ceritakan suasana hati atau aktivitasmu. Mesin AI Musicfy akan mempersonalisasi rekomendasi lagu yang paling sesuai untukmu.
        </p>
      </div>

      {/* Favorite Genre Personalization Controls */}
      <div className="border border-neutral-200 dark:border-neutral-800 rounded-2xl p-5 bg-neutral-50/70 dark:bg-[#15171E]">
        <div className="flex items-center justify-between gap-4 mb-3">
          <h2 className="font-display text-sm font-semibold text-neutral-900 dark:text-neutral-100">
            Genre Favorit Anda ({favoriteGenres.length} dipilih)
          </h2>
          <span className="text-xs text-neutral-500 dark:text-neutral-400">
            Digunakan untuk personalisasi AI
          </span>
        </div>
        <div className="flex flex-wrap gap-2">
          {AVAILABLE_GENRES.map((genre) => {
            const active = favoriteGenres.includes(genre);
            return (
              <button
                key={genre}
                type="button"
                onClick={() => onToggleGenre(genre)}
                className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  active
                    ? 'bg-[#FF5A00] text-white'
                    : 'bg-white dark:bg-[#1D2029] text-neutral-700 dark:text-neutral-300 border border-neutral-200 dark:border-neutral-700 hover:border-[#FF5A00]'
                }`}
              >
                {active && <Check className="w-3.5 h-3.5" />}
                <span>{genre}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Search Form */}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          runAiSearch(query);
        }}
        className="space-y-3"
      >
        <div className="flex flex-col sm:flex-row gap-3">
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-neutral-400 absolute left-4 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Contoh: lagu akustik Indonesia yang menenangkan sebelum tidur..."
              className="w-full pl-11 pr-4 py-3 rounded-xl border border-neutral-200 dark:border-neutral-700 bg-white dark:bg-[#15171E] text-sm text-neutral-900 dark:text-white placeholder:text-neutral-400 focus:outline-none focus:border-[#FF5A00]"
            />
          </div>
          <button
            type="submit"
            disabled={loading || !query.trim()}
            className="inline-flex items-center justify-center gap-2 px-6 py-3 rounded-xl bg-[#FF5A00] hover:bg-[#E04F00] disabled:opacity-50 text-white text-sm font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Sparkles className="w-4 h-4" />
            <span>{loading ? 'Menganalisis...' : 'Cari dengan AI'}</span>
          </button>
        </div>

        <div className="flex flex-wrap gap-2">
          {PRESET_PROMPTS.map((preset) => (
            <button
              key={preset}
              type="button"
              onClick={() => {
                setQuery(preset);
                runAiSearch(preset);
              }}
              className="px-3 py-1.5 rounded-lg border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-[#15171E] hover:border-[#FF5A00] text-xs text-neutral-600 dark:text-neutral-300 transition-colors cursor-pointer"
            >
              {preset}
            </button>
          ))}
        </div>
      </form>

      {/* Error State */}
      {error && (
        <div className="p-4 rounded-xl border border-red-200 dark:border-red-900/60 bg-red-50 dark:bg-red-950/30 text-sm text-red-700 dark:text-red-300">
          {error}
        </div>
      )}

      {/* Loading Skeleton */}
      {loading && (
        <div className="space-y-4">
          <div className="h-20 rounded-2xl bg-neutral-100 dark:bg-neutral-800 animate-pulse" />
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {Array.from({ length: 6 }).map((_, idx) => (
              <div key={idx} className="h-20 rounded-xl bg-neutral-100 dark:bg-neutral-800 animate-pulse" />
            ))}
          </div>
        </div>
      )}

      {/* Results */}
      {result && !loading && (
        <div className="space-y-6">
          <div className="border border-neutral-200 dark:border-neutral-800 rounded-2xl p-5 bg-neutral-50/70 dark:bg-[#15171E]">
            <p className="text-xs font-semibold text-[#FF5A00] mb-1">Analisis Kurator AI Musicfy</p>
            <p className="text-sm md:text-base text-neutral-800 dark:text-neutral-200 leading-relaxed">
              {result.explanation}
            </p>
          </div>

          {playableTracks.length > 0 && (
            <div className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h3 className="font-display text-base font-bold text-neutral-900 dark:text-white">
                    Siap Diputar Sekarang (Audio Lossless)
                  </h3>
                  <p className="text-xs text-neutral-500 dark:text-neutral-400">
                    {playableTracks.length} lagu ditemukan & siap diputar penuh
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => onPlayTrack(playableTracks[0], playableTracks)}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#FF5A00] hover:bg-[#E04F00] text-white text-xs font-semibold transition-colors cursor-pointer"
                >
                  <Play className="w-3.5 h-3.5 fill-current" />
                  <span>Putar Semua ({playableTracks.length})</span>
                </button>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {playableTracks.map((track) => {
                  const isActive = currentTrackId === track.id;
                  return (
                    <div
                      key={track.id}
                      className={`flex items-center justify-between gap-3 p-3 rounded-xl border transition-colors ${
                        isActive
                          ? 'border-[#FF5A00] bg-[#FF5A00]/5'
                          : 'border-neutral-200 dark:border-neutral-800 bg-white dark:bg-[#15171E]'
                      }`}
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <img
                          src={track.coverUrl}
                          alt={track.title}
                          loading="lazy"
                          decoding="async"
                          referrerPolicy="no-referrer"
                          className="w-12 h-12 rounded-lg object-cover shrink-0"
                        />
                        <div className="min-w-0">
                          <p className="text-sm font-semibold text-neutral-900 dark:text-white truncate">
                            {track.title}
                          </p>
                          <div className="flex items-center gap-1.5 text-xs text-neutral-500 dark:text-neutral-400 truncate">
                            <span className="truncate">{track.artist}</span>
                            <span aria-hidden="true">·</span>
                            <span className="shrink-0">{track.genre}</span>
                            <span aria-hidden="true">·</span>
                            <span className="font-mono-tabular shrink-0">{formatTimeSec(track.durationSec)}</span>
                          </div>
                        </div>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        {onOpenVideoClip && (
                          <button
                            type="button"
                            onClick={() => onOpenVideoClip(track, playableTracks)}
                            title="Tampilkan Video Clip"
                            aria-label="Tampilkan Video Clip"
                            className="p-2 rounded-lg border border-neutral-200 dark:border-neutral-700 text-neutral-600 dark:text-neutral-300 hover:border-[#FF5A00] hover:text-[#FF5A00] transition-colors cursor-pointer"
                          >
                            <Film className="w-4 h-4" />
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => onAddToPlaylistClick(track)}
                          aria-label="Tambah ke daftar putar"
                          className="p-2 rounded-lg border border-neutral-200 dark:border-neutral-700 text-neutral-600 dark:text-neutral-300 hover:border-[#FF5A00] hover:text-[#FF5A00] transition-colors cursor-pointer"
                        >
                          <Plus className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => onPlayTrack(track, playableTracks)}
                          className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-[#FF5A00] hover:bg-[#E04F00] text-white text-xs font-semibold transition-colors cursor-pointer"
                        >
                          <Play className="w-3.5 h-3.5 fill-current" />
                          <span>Putar</span>
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {result.externalSuggestions?.length > 0 && (
            <div className="space-y-3">
              <div className="flex items-center justify-between gap-2">
                <h3 className="font-display text-base font-bold text-neutral-900 dark:text-white">
                  Rekomendasi Lagu Tambahan ({result.externalSuggestions.length} lagu)
                </h3>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
                {result.externalSuggestions.map((item, idx) => {
                  const sKey = `${item.title}-${idx}`;
                  const isSearchingThis = playingSuggestionKey === sKey;
                  return (
                    <div
                      key={sKey}
                      className="border border-neutral-200 dark:border-neutral-800 rounded-xl p-4 bg-white dark:bg-[#15171E] flex flex-col justify-between gap-3"
                    >
                      <div>
                        <p className="text-xs text-[#FF5A00] font-medium">
                          {item.genre}
                        </p>
                        <h4 className="font-display text-sm font-bold text-neutral-900 dark:text-white mt-1 line-clamp-1">
                          {item.title}
                        </h4>
                        <p className="text-xs font-medium text-neutral-600 dark:text-neutral-300 truncate">
                          {item.artist}
                        </p>
                        <p className="text-xs text-neutral-500 dark:text-neutral-400 mt-2 leading-relaxed line-clamp-2">
                          {item.reason}
                        </p>
                      </div>
                      <button
                        type="button"
                        disabled={isSearchingThis}
                        onClick={async () => {
                          setPlayingSuggestionKey(sKey);
                          try {
                            await onPlaySuggestedQuery(`${item.title} ${item.artist}`);
                          } finally {
                            setPlayingSuggestionKey(null);
                          }
                        }}
                        className="inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg bg-[#FF5A00] hover:bg-[#E04F00] disabled:opacity-60 text-xs font-semibold text-white transition-colors cursor-pointer"
                      >
                        <Play className="w-3.5 h-3.5 fill-current" />
                        <span>{isSearchingThis ? 'Memuat...' : 'Putar Lagu'}</span>
                      </button>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
});
