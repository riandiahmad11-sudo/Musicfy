import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  BookmarkCheck,
  BookmarkPlus,
  Calendar,
  Check,
  Clock,
  Headphones,
  Loader2,
  Mic,
  Pause,
  Play,
  Plus,
  Radio,
  RefreshCw,
  Search,
  SlidersHorizontal,
  Sparkles,
  X,
} from 'lucide-react';
import { PodcastEpisode, PodcastShow, Track } from '../types';
import { formatTimeSec } from '../utils/offlineStorage';
import { cloakArtworkUrl, cloakAudioUrl, hasBackendApiProxy } from '../utils/mediaCloak';
import { fetchPodcastEpisodesClient, searchPodcastsClient } from '../utils/mediaResolverClient';
import { COVER_VIRAL } from '../data/catalog';

interface PodcastSuggestion {
  id: string;
  type: 'podcast' | 'query';
  label: string;
  subtitle: string;
  query: string;
  podcastRef?: string;
  feedRef?: string;
  artworkUrl?: string;
  publisher?: string;
  genre?: string;
}

interface PodcastViewProps {
  featuredPodcasts: PodcastShow[];
  loadingFeatured: boolean;
  followedPodcasts: PodcastShow[];
  selectedShow: PodcastShow | null;
  onSelectShow: (show: PodcastShow | null) => void;
  onToggleFollowPodcast: (show: PodcastShow) => void;
  onPlayEpisode: (track: Track, queueTracks?: Track[]) => void;
  onUnlockAudio?: () => void;
  currentTrack: Track | null;
  isPlaying: boolean;
  onTogglePlay: () => void;
  onRefreshFeatured: (category?: string) => void;
  onAddToPlaylist?: (track: Track) => void;
  followerCounts?: Record<string, number>;
}

const PODCAST_CATEGORIES = [
  'Semua',
  'Komedi',
  'Sejarah & Edukasi',
  'Horor & Misteri',
  'Bisnis & Teknologi',
  'Musik & Budaya',
  'Pengembangan Diri',
  'Olahraga & Hobi',
];

const GENRE_TRANSLATIONS: Record<string, string> = {
  comedy: 'Komedi',
  'comedy interviews': 'Wawancara Komedi',
  standup: 'Stand-up Komedi',
  history: 'Sejarah',
  education: 'Edukasi',
  'how to': 'Edukasi Praktis',
  'language learning': 'Bahasa & Edukasi',
  'self-improvement': 'Pengembangan Diri',
  'health & fitness': 'Kesehatan & Kebugaran',
  'mental health': 'Kesehatan Mental',
  business: 'Bisnis',
  entrepreneurship: 'Kewirausahaan',
  investing: 'Investasi & Finansial',
  management: 'Manajemen & Karier',
  careers: 'Karier & Bisnis',
  marketing: 'Pemasaran',
  technology: 'Teknologi',
  science: 'Sains',
  'society & culture': 'Masyarakat & Budaya',
  'personal journals': 'Cerita & Opini',
  relationships: 'Hubungan & Gaya Hidup',
  philosophy: 'Filsafat',
  arts: 'Seni & Sastra',
  books: 'Buku & Literasi',
  music: 'Musik',
  'music commentary': 'Ulasan Musik',
  'music history': 'Sejarah Musik',
  'music interviews': 'Wawancara Musisi',
  'tv & film': 'Film & Hiburan',
  leisure: 'Hobi & Hiburan',
  gaming: 'Gaming & Hobi',
  'true crime': 'Misteri & Kriminal',
  fiction: 'Fiksi & Cerita',
  'science fiction': 'Fiksi Ilmiah',
  news: 'Berita & Terkini',
  'daily news': 'Berita Harian',
  sports: 'Olahraga',
  soccer: 'Sepak Bola',
  'kids & family': 'Keluarga',
  'religion & spirituality': 'Religi & Spiritualitas',
  podcast: 'Umum',
};

function localizePodcastGenre(rawGenre?: string): string {
  const clean = (rawGenre || '').trim();
  if (!clean) return 'Umum';
  const mapped = GENRE_TRANSLATIONS[clean.toLowerCase()];
  return mapped || clean;
}

const QUICK_PODCAST_QUERIES = [
  'Podcast Bahlul',
  'Podkesmas',
  'Lentera Malam',
  'Makna Talks',
  'Agak Laen',
  'Fakta Sejarah',
  'The Joe Rogan Experience',
  'Huberman Lab',
];

export function podcastEpisodeToTrack(ep: PodcastEpisode): Track {
  return {
    id: ep.id,
    title: ep.title,
    artist: `${ep.podcastTitle}${ep.publisher ? ` · ${ep.publisher}` : ''}`,
    artistId: ep.podcastId || 'artist_podcast',
    album: ep.podcastTitle || 'Podcast',
    albumId: ep.podcastId || 'alb_podcast',
    genre: ep.genre || 'Podcast',
    mood: 'Podcast Audio',
    source: 'musicfy_catalog',
    sourceUrl: '#podcast',
    streamUrl: cloakAudioUrl(ep.streamUrl),
    mediaRef: ep.mediaRef,
    coverUrl: cloakArtworkUrl(ep.coverUrl) || COVER_VIRAL,
    durationSec: ep.durationSec || 1800,
    bpm: 90,
    musicalKey: 'Podcast',
    chords: ['C', 'G'],
    lyrics: [],
    releaseYear: ep.releaseDate ? Number(ep.releaseDate.slice(0, 4)) || 2026 : 2026,
  };
}

export const PodcastView: React.FC<PodcastViewProps> = ({
  featuredPodcasts,
  loadingFeatured,
  followedPodcasts,
  selectedShow,
  onSelectShow,
  onToggleFollowPodcast,
  onPlayEpisode,
  onUnlockAudio,
  currentTrack,
  isPlaying,
  onTogglePlay,
  onRefreshFeatured,
  onAddToPlaylist,
  followerCounts = {},
}) => {
  const [activeCategory, setActiveCategory] = useState<string>('Semua');
  const [activeGenreFilter, setActiveGenreFilter] = useState<string>('Semua Genre');
  const [sortMode, setSortMode] = useState<'default' | 'followers' | 'episodes'>('default');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [suggestOpen, setSuggestOpen] = useState<boolean>(false);
  const [suggestLoading, setSuggestLoading] = useState<boolean>(false);
  const [suggestions, setSuggestions] = useState<PodcastSuggestion[]>([]);
  const [activeSuggestIdx, setActiveSuggestIdx] = useState<number>(-1);

  const [searching, setSearching] = useState<boolean>(false);
  const [searchError, setSearchError] = useState<string | null>(null);
  const [hasSearched, setHasSearched] = useState<boolean>(false);
  const [searchPodcasts, setSearchPodcasts] = useState<PodcastShow[]>([]);
  const [searchEpisodes, setSearchEpisodes] = useState<PodcastEpisode[]>([]);

  const [showDetailMeta, setShowDetailMeta] = useState<PodcastShow | null>(null);
  const [showEpisodes, setShowEpisodes] = useState<PodcastEpisode[]>([]);
  const [loadingEpisodes, setLoadingEpisodes] = useState<boolean>(false);
  const [episodesError, setEpisodesError] = useState<string | null>(null);
  const [episodeFilter, setEpisodeFilter] = useState<string>('');
  const [quickPlayingShowId, setQuickPlayingShowId] = useState<string | null>(null);

  const searchInputRef = useRef<HTMLInputElement | null>(null);
  const searchBoxRef = useRef<HTMLDivElement | null>(null);
  const catalogSectionRef = useRef<HTMLDivElement | null>(null);

  const followedIdSet = useMemo(() => new Set(followedPodcasts.map((p) => p.id)), [followedPodcasts]);

  // Close suggestion dropdown when clicking outside
  useEffect(() => {
    const handleOutside = (ev: MouseEvent) => {
      if (searchBoxRef.current && !searchBoxRef.current.contains(ev.target as Node)) {
        setSuggestOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, []);

  // Instant typeahead across all podcasts worldwide & Indonesia
  useEffect(() => {
    const clean = searchQuery.trim();
    if (clean.length < 2) {
      setSuggestions([]);
      setSuggestLoading(false);
      return;
    }

    const controller = new AbortController();
    setSuggestLoading(true);
    const timer = window.setTimeout(async () => {
      try {
        if (hasBackendApiProxy()) {
          const res = await fetch(
            `/api/podcast/suggest?q=${encodeURIComponent(clean)}&country=ID`,
            { signal: controller.signal }
          );
          if (!res.ok) return;
          const data = (await res.json()) as { suggestions?: PodcastSuggestion[] };
          if (Array.isArray(data.suggestions)) {
            setSuggestions(data.suggestions);
          }
        } else {
          const res = await fetch(
            `https://itunes.apple.com/search?term=${encodeURIComponent(clean)}&country=ID&entity=podcast&limit=6`,
            { signal: controller.signal }
          );
          if (!res.ok) return;
          const json = (await res.json()) as {
            results?: Array<{
              collectionId?: number;
              collectionName?: string;
              artistName?: string;
              primaryGenreName?: string;
              artworkUrl100?: string;
            }>;
          };
          const mapped: PodcastSuggestion[] = (json.results ?? [])
            .filter((r) => Boolean(r.collectionName))
            .map((r, i) => ({
              id: `psg_${r.collectionId || i}`,
              type: 'query' as const,
              label: r.collectionName || '',
              subtitle: r.artistName || 'Podcast',
              query: r.collectionName || clean,
              artworkUrl: cloakArtworkUrl(r.artworkUrl100),
              publisher: r.artistName,
              genre: r.primaryGenreName,
            }));
          setSuggestions(mapped);
        }
      } catch {
        // ignore abort
      } finally {
        if (!controller.signal.aborted) {
          setSuggestLoading(false);
        }
      }
    }, 220);

    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [searchQuery]);

  // Load episodes whenever a podcast show is selected
  useEffect(() => {
    if (!selectedShow) {
      setShowDetailMeta(null);
      setShowEpisodes([]);
      setEpisodesError(null);
      setEpisodeFilter('');
      return;
    }

    let cancelled = false;
    setLoadingEpisodes(true);
    setEpisodesError(null);
    setShowDetailMeta(selectedShow);

    fetchPodcastEpisodesClient(selectedShow)
      .then((data) => {
        if (cancelled) return;
        if (data.show) {
          setShowDetailMeta((prev) => ({
            ...(prev || selectedShow),
            ...data.show,
            coverUrl: cloakArtworkUrl(data.show?.coverUrl) || selectedShow.coverUrl,
          }));
        }
        setShowEpisodes(Array.isArray(data.episodes) ? data.episodes : []);
      })
      .catch((err) => {
        if (cancelled) return;
        setEpisodesError(err instanceof Error ? err.message : 'Gagal memuat episode.');
      })
      .finally(() => {
        if (!cancelled) setLoadingEpisodes(false);
      });

    return () => {
      cancelled = true;
    };
  }, [selectedShow]);

  const handleSearchPodcasts = useCallback(
    async (customQuery?: string) => {
      const q = (customQuery ?? searchQuery).trim();
      if (!q) {
        setHasSearched(false);
        setSearchPodcasts([]);
        setSearchEpisodes([]);
        setSearchError(null);
        return;
      }

      onSelectShow(null);
      setSuggestOpen(false);
      setActiveSuggestIdx(-1);
      setActiveGenreFilter('Semua Genre');
      setSearching(true);
      setSearchError(null);
      setHasSearched(true);

      try {
        const data = await searchPodcastsClient(q);
        setSearchPodcasts(Array.isArray(data.podcasts) ? data.podcasts : []);
        setSearchEpisodes(Array.isArray(data.episodes) ? data.episodes : []);
      } catch (err) {
        setSearchError(err instanceof Error ? err.message : 'Terjadi kesalahan saat mencari podcast.');
      } finally {
        setSearching(false);
      }
    },
    [onSelectShow, searchQuery]
  );

  const handleSelectSuggestion = useCallback(
    (item: PodcastSuggestion) => {
      setSuggestOpen(false);
      setActiveSuggestIdx(-1);
      if (item.type === 'podcast' && item.podcastRef) {
        setSearchQuery(item.label);
        onSelectShow({
          id: item.id.replace(/^psg_/, ''),
          podcastRef: item.podcastRef,
          feedRef: item.feedRef,
          title: item.label,
          publisher: item.publisher || 'Kreator Podcast',
          genre: item.genre || 'Podcast',
          coverUrl: cloakArtworkUrl(item.artworkUrl) || COVER_VIRAL,
        });
      } else {
        setSearchQuery(item.query);
        void handleSearchPodcasts(item.query);
      }
    },
    [handleSearchPodcasts, onSelectShow]
  );

  const handleSelectCategory = (cat: string) => {
    setActiveCategory(cat);
    setActiveGenreFilter('Semua Genre');
    setHasSearched(false);
    setSearchQuery('');
    onSelectShow(null);
    onRefreshFeatured(cat);
  };

  const filteredShowEpisodes = useMemo(() => {
    const q = episodeFilter.trim().toLowerCase();
    if (!q) return showEpisodes;
    return showEpisodes.filter(
      (ep) =>
        ep.title.toLowerCase().includes(q) ||
        (ep.description || '').toLowerCase().includes(q)
    );
  }, [showEpisodes, episodeFilter]);

  const showEpisodeTracks = useMemo(
    () => filteredShowEpisodes.map(podcastEpisodeToTrack),
    [filteredShowEpisodes]
  );

  const playableShowEpisodeTracks = useMemo(
    () => showEpisodeTracks.filter((trk) => Boolean(trk.streamUrl)),
    [showEpisodeTracks]
  );

  const isPlayingCurrentShow = useMemo(
    () => Boolean(currentTrack && showEpisodeTracks.some((trk) => trk.id === currentTrack.id)),
    [currentTrack, showEpisodeTracks]
  );

  const handleQuickPlayShow = useCallback(
    async (pod: PodcastShow) => {
      if (quickPlayingShowId === pod.id) return;
      onUnlockAudio?.();
      setQuickPlayingShowId(pod.id);
      try {
        const data = await fetchPodcastEpisodesClient(pod);
        const eps = Array.isArray(data.episodes) ? data.episodes : [];
        const tracks = eps.map(podcastEpisodeToTrack);
        const playable = tracks.filter((t) => Boolean(t.streamUrl));
        if (playable.length > 0) {
          onPlayEpisode(playable[0], playable);
        } else if (tracks.length > 0) {
          onPlayEpisode(tracks[0], tracks);
        } else {
          onSelectShow(pod);
        }
      } catch {
        onSelectShow(pod);
      } finally {
        setQuickPlayingShowId((prev) => (prev === pod.id ? null : prev));
      }
    },
    [onPlayEpisode, onSelectShow, onUnlockAudio, quickPlayingShowId]
  );

  const baseGridPodcasts = hasSearched ? searchPodcasts : featuredPodcasts;

  const availableGenres = useMemo(() => {
    const counts = new Map<string, number>();
    for (const pod of baseGridPodcasts) {
      const label = localizePodcastGenre(pod.genre);
      counts.set(label, (counts.get(label) || 0) + 1);
    }
    return Array.from(counts.entries())
      .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], 'id'))
      .map(([genre, count]) => ({ genre, count }));
  }, [baseGridPodcasts]);

  useEffect(() => {
    if (
      activeGenreFilter !== 'Semua Genre' &&
      !availableGenres.some((item) => item.genre === activeGenreFilter)
    ) {
      setActiveGenreFilter('Semua Genre');
    }
  }, [activeGenreFilter, availableGenres]);

  const displayedGridPodcasts = useMemo(() => {
    const filtered =
      activeGenreFilter === 'Semua Genre'
        ? baseGridPodcasts
        : baseGridPodcasts.filter(
            (pod) => localizePodcastGenre(pod.genre) === activeGenreFilter
          );

    if (sortMode === 'followers') {
      return [...filtered].sort((a, b) => {
        const countB = followerCounts[b.id] ?? b.followerCount ?? 0;
        const countA = followerCounts[a.id] ?? a.followerCount ?? 0;
        return countB - countA;
      });
    }
    if (sortMode === 'episodes') {
      return [...filtered].sort((a, b) => (b.episodeCount ?? 0) - (a.episodeCount ?? 0));
    }
    return filtered;
  }, [activeGenreFilter, baseGridPodcasts, followerCounts, sortMode]);

  const filteredSearchEpisodes = useMemo(() => {
    if (activeGenreFilter === 'Semua Genre') return searchEpisodes;
    return searchEpisodes.filter(
      (ep) => localizePodcastGenre(ep.genre) === activeGenreFilter
    );
  }, [activeGenreFilter, searchEpisodes]);

  const searchEpisodeTracks = useMemo(
    () => filteredSearchEpisodes.map(podcastEpisodeToTrack),
    [filteredSearchEpisodes]
  );

  const playableSearchEpisodeTracks = useMemo(
    () => searchEpisodeTracks.filter((trk) => Boolean(trk.streamUrl)),
    [searchEpisodeTracks]
  );

  return (
    <div className="space-y-6 animate-fadeIn">
      {/* Top Hero / Follow Discovery Card (Matches User Screenshot 1) */}
      <section className="rounded-2xl border border-neutral-800 bg-[#121214] text-white p-6 sm:p-7 shadow-sm">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-6">
          <div className="space-y-3 max-w-xl">
            <div className="inline-flex items-center gap-2 text-xs font-semibold text-[#FF5A00]">
              <Mic className="w-3.5 h-3.5" />
              <span>Musicfy Podcast Hub · Katalog Global &amp; Indonesia</span>
            </div>
            <h1 className="font-display text-2xl sm:text-3xl font-extrabold tracking-tight text-white leading-tight">
              Temukan podcast untuk diikuti
            </h1>
            <p className="text-sm text-neutral-300 leading-relaxed">
              Kami akan memberi tahu saat ada episode baru. Cari dan dengarkan episode lengkap dari ribuan acara podcast populer Indonesia hingga mancanegara.
            </p>
            <div className="pt-1 flex flex-wrap items-center gap-3">
              <button
                type="button"
                onClick={() => {
                  onSelectShow(null);
                  searchInputRef.current?.focus();
                  catalogSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
                }}
                className="px-5 py-2.5 rounded-full bg-white text-neutral-900 hover:bg-neutral-200 text-sm font-bold transition-colors cursor-pointer shadow-sm"
              >
                Jelajahi Podcast
              </button>
              {followedPodcasts.length > 0 && (
                <span className="text-xs font-medium text-neutral-400">
                  {followedPodcasts.length} podcast diikuti
                </span>
              )}
            </div>
          </div>

          {/* Followed Podcasts Quick Strip when user follows at least 1 podcast */}
          {followedPodcasts.length > 0 && (
            <div className="lg:max-w-md w-full rounded-xl bg-white/5 border border-white/10 p-3.5 space-y-2.5">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-neutral-200 flex items-center gap-1.5">
                  <BookmarkCheck className="w-3.5 h-3.5 text-[#FF5A00]" />
                  Podcast yang Kamu Ikuti ({followedPodcasts.length})
                </span>
              </div>
              <div className="flex items-center gap-2.5 overflow-x-auto pb-1">
                {followedPodcasts.map((pod) => (
                  <button
                    key={pod.id}
                    type="button"
                    onClick={() => onSelectShow(pod)}
                    className="group shrink-0 w-20 text-left space-y-1 cursor-pointer"
                  >
                    <div className="relative w-20 h-20 rounded-lg overflow-hidden bg-neutral-800 border border-white/10 group-hover:border-[#FF5A00] transition-colors">
                      <img
                        src={cloakArtworkUrl(pod.coverUrl) || COVER_VIRAL}
                        alt={pod.title}
                        referrerPolicy="no-referrer"
                        className="w-full h-full object-cover"
                      />
                    </div>
                    <p className="text-[11px] font-semibold text-white truncate group-hover:text-[#FF5A00]">
                      {pod.title}
                    </p>
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
      </section>

      {/* Global Search Bar across ALL Podcasts */}
      <section className="rounded-2xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-[#15171E] p-4 sm:p-5 space-y-3.5">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void handleSearchPodcasts();
          }}
          className="flex flex-col sm:flex-row gap-2.5"
        >
          <div ref={searchBoxRef} className="relative flex-1">
            <Search className="w-4 h-4 text-neutral-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              ref={searchInputRef}
              type="text"
              value={searchQuery}
              onFocus={() => {
                if (searchQuery.trim().length >= 2) setSuggestOpen(true);
              }}
              onChange={(e) => {
                const val = e.target.value;
                setSearchQuery(val);
                setActiveSuggestIdx(-1);
                setSuggestOpen(val.trim().length >= 2);
                if (!val.trim() && hasSearched) {
                  setHasSearched(false);
                  setSearchPodcasts([]);
                  setSearchEpisodes([]);
                }
              }}
              onKeyDown={(e) => {
                if (!suggestOpen || suggestions.length === 0) return;
                if (e.key === 'ArrowDown') {
                  e.preventDefault();
                  setActiveSuggestIdx((prev) => (prev + 1) % suggestions.length);
                } else if (e.key === 'ArrowUp') {
                  e.preventDefault();
                  setActiveSuggestIdx((prev) => (prev <= 0 ? suggestions.length - 1 : prev - 1));
                } else if (e.key === 'Enter' && activeSuggestIdx >= 0) {
                  e.preventDefault();
                  handleSelectSuggestion(suggestions[activeSuggestIdx]);
                } else if (e.key === 'Escape') {
                  setSuggestOpen(false);
                }
              }}
              placeholder="Cari dari semua podcast yang ada (judul acara, kreator, topik, atau nama tamu)..."
              className="w-full pl-10 pr-9 py-2.5 rounded-xl border border-neutral-200 dark:border-neutral-700 bg-neutral-50 dark:bg-[#0D0E12] text-sm text-neutral-900 dark:text-white placeholder:text-neutral-400 focus:outline-none focus:ring-2 focus:ring-[#FF5A00]"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => {
                  setSearchQuery('');
                  setSuggestions([]);
                  setSuggestOpen(false);
                  setHasSearched(false);
                  setSearchPodcasts([]);
                  setSearchEpisodes([]);
                }}
                aria-label="Hapus pencarian podcast"
                className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 rounded-md text-neutral-400 hover:text-neutral-700 dark:hover:text-neutral-200 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            )}

            {/* Instant Smart Suggestions Dropdown */}
            {suggestOpen && searchQuery.trim().length >= 2 && (
              <div className="absolute left-0 right-0 top-full mt-1.5 z-40 rounded-2xl border border-neutral-200 dark:border-neutral-700 bg-white dark:bg-[#15171E] shadow-2xl overflow-hidden max-h-80 overflow-y-auto">
                <div className="px-3.5 py-2 border-b border-neutral-100 dark:border-neutral-800 flex items-center justify-between text-[11px] font-semibold text-neutral-500 dark:text-neutral-400">
                  <span>Saran Podcast Global &amp; Indonesia</span>
                  {suggestLoading && <Loader2 className="w-3.5 h-3.5 animate-spin text-[#FF5A00]" />}
                </div>
                {suggestions.length === 0 ? (
                  <div className="px-4 py-3 text-xs text-neutral-500 dark:text-neutral-400">
                    {suggestLoading
                      ? 'Mencari podcast...'
                      : `Tekan Enter untuk mencari semua podcast "${searchQuery.trim()}"`}
                  </div>
                ) : (
                  suggestions.map((item, idx) => (
                    <button
                      key={item.id}
                      type="button"
                      onMouseDown={(ev) => {
                        ev.preventDefault();
                        handleSelectSuggestion(item);
                      }}
                      className={`w-full px-3.5 py-2.5 flex items-center justify-between gap-3 text-left transition-colors cursor-pointer ${
                        idx === activeSuggestIdx
                          ? 'bg-[#FF5A00]/12'
                          : 'hover:bg-neutral-50 dark:hover:bg-neutral-800/60'
                      }`}
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        {item.artworkUrl ? (
                          <img
                            src={cloakArtworkUrl(item.artworkUrl) || COVER_VIRAL}
                            alt={item.label}
                            referrerPolicy="no-referrer"
                            className="w-9 h-9 rounded-lg object-cover shrink-0 border border-neutral-200 dark:border-neutral-700"
                          />
                        ) : (
                          <span className="w-9 h-9 rounded-lg bg-[#FF5A00]/10 text-[#FF5A00] flex items-center justify-center shrink-0">
                            {item.type === 'podcast' ? <Mic className="w-4 h-4" /> : <Search className="w-4 h-4" />}
                          </span>
                        )}
                        <div className="min-w-0">
                          <p className="text-sm font-semibold text-neutral-900 dark:text-white truncate">
                            {item.label}
                          </p>
                          <p className="text-xs text-neutral-500 dark:text-neutral-400 truncate">
                            {item.subtitle}
                          </p>
                        </div>
                      </div>
                      <span className="text-[11px] font-semibold text-[#FF5A00] shrink-0">
                        {item.type === 'podcast' ? 'Buka Acara' : 'Cari'}
                      </span>
                    </button>
                  ))
                )}
              </div>
            )}
          </div>

          <button
            type="submit"
            disabled={searching}
            className="px-5 py-2.5 rounded-xl bg-[#FF5A00] hover:bg-[#E04F00] disabled:opacity-50 text-white text-sm font-semibold flex items-center justify-center gap-2 transition-colors cursor-pointer shrink-0"
          >
            {searching ? <Loader2 className="w-4 h-4 animate-spin" /> : <Search className="w-4 h-4" />}
            <span>Cari Podcast</span>
          </button>
        </form>

        {/* Quick Search Chips & Categories */}
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="text-[11px] font-semibold text-neutral-500 dark:text-neutral-400 mr-1">
            Kategori Minat:
          </span>
          {PODCAST_CATEGORIES.map((cat) => (
            <button
              key={cat}
              type="button"
              onClick={() => handleSelectCategory(cat)}
              className={`px-3 py-1 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                activeCategory === cat && !hasSearched
                  ? 'bg-[#FF5A00] text-white'
                  : 'border border-neutral-200 dark:border-neutral-700 bg-neutral-50 dark:bg-[#0D0E12] text-neutral-700 dark:text-neutral-300 hover:border-[#FF5A00] hover:text-[#FF5A00]'
              }`}
            >
              {cat}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
          <span className="text-[11px] font-semibold text-neutral-500 dark:text-neutral-400 mr-1">
            Populer dicari:
          </span>
          {QUICK_PODCAST_QUERIES.map((term) => (
            <button
              key={term}
              type="button"
              onClick={() => {
                setSearchQuery(term);
                void handleSearchPodcasts(term);
              }}
              className="px-2.5 py-1 rounded-md text-[11px] font-medium bg-neutral-100 dark:bg-neutral-800/80 text-neutral-700 dark:text-neutral-300 hover:bg-[#FF5A00]/15 hover:text-[#FF5A00] transition-colors cursor-pointer"
            >
              {term}
            </button>
          ))}
        </div>
      </section>

      {/* Show Detail & Episode Player View OR Catalog / Search Results */}
      {selectedShow ? (
        <section className="rounded-2xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-[#15171E] p-5 sm:p-6 space-y-5">
          <div className="flex items-center justify-between gap-3">
            <button
              type="button"
              onClick={() => onSelectShow(null)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-neutral-200 dark:border-neutral-700 text-xs font-semibold text-neutral-700 dark:text-neutral-200 hover:border-[#FF5A00] hover:text-[#FF5A00] cursor-pointer"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>Kembali ke Daftar Podcast</span>
            </button>

            <button
              type="button"
              onClick={() => onToggleFollowPodcast(showDetailMeta || selectedShow)}
              className={`inline-flex items-center gap-1.5 px-4 py-2 rounded-full text-xs font-bold transition-colors cursor-pointer ${
                followedIdSet.has(selectedShow.id)
                  ? 'bg-[#FF5A00]/15 text-[#FF5A00] border border-[#FF5A00]'
                  : 'bg-neutral-900 dark:bg-white text-white dark:text-neutral-900 hover:opacity-90'
              }`}
            >
              {followedIdSet.has(selectedShow.id) ? (
                <>
                  <Check className="w-3.5 h-3.5" />
                  <span>Mengikuti</span>
                </>
              ) : (
                <>
                  <BookmarkPlus className="w-3.5 h-3.5" />
                  <span>Ikuti Podcast</span>
                </>
              )}
            </button>
          </div>

          <div className="flex flex-col sm:flex-row gap-5 items-start">
            <img
              src={cloakArtworkUrl((showDetailMeta || selectedShow).coverUrl) || COVER_VIRAL}
              alt={(showDetailMeta || selectedShow).title}
              referrerPolicy="no-referrer"
              className="w-36 h-36 sm:w-44 sm:h-44 rounded-2xl object-cover shadow-md border border-neutral-200 dark:border-neutral-800 shrink-0"
            />
            <div className="space-y-2.5 flex-1 min-w-0">
              <div className="flex flex-wrap items-center gap-2 text-xs">
                <span className="px-2.5 py-0.5 rounded-full bg-[#FF5A00]/15 text-[#FF5A00] font-semibold">
                  {(showDetailMeta || selectedShow).genre}
                </span>
                {(showDetailMeta || selectedShow).episodeCount && (
                  <span className="text-neutral-500 dark:text-neutral-400 font-medium">
                    {(showDetailMeta || selectedShow).episodeCount} episode tersedia
                  </span>
                )}
                {(followerCounts[selectedShow.id] ?? selectedShow.followerCount ?? 0) > 0 && (
                  <span className="font-mono-tabular text-neutral-600 dark:text-neutral-300 font-semibold">
                    · {(followerCounts[selectedShow.id] ?? selectedShow.followerCount ?? 0).toLocaleString('id-ID')} pengikut
                  </span>
                )}
              </div>
              <h2 className="font-display text-2xl sm:text-3xl font-extrabold text-neutral-900 dark:text-white leading-tight">
                {(showDetailMeta || selectedShow).title}
              </h2>
              <p className="text-sm font-semibold text-neutral-600 dark:text-neutral-300">
                {(showDetailMeta || selectedShow).publisher}
              </p>
              {showDetailMeta?.description && (
                <p className="text-xs sm:text-sm text-neutral-500 dark:text-neutral-400 leading-relaxed line-clamp-3">
                  {showDetailMeta.description}
                </p>
              )}
              {showEpisodeTracks.length > 0 && (
                <div className="pt-1 flex flex-wrap items-center gap-2.5">
                  <button
                    type="button"
                    onClick={() => {
                      if (isPlayingCurrentShow) {
                        onTogglePlay();
                        return;
                      }
                      const target = playableShowEpisodeTracks[0] ?? showEpisodeTracks[0];
                      const queue =
                        playableShowEpisodeTracks.length > 0 ? playableShowEpisodeTracks : showEpisodeTracks;
                      onPlayEpisode(target, queue);
                    }}
                    className="inline-flex items-center gap-2 px-5 py-2.5 rounded-full bg-[#FF5A00] hover:bg-[#E04F00] text-white text-xs sm:text-sm font-bold cursor-pointer transition-colors"
                  >
                    {isPlayingCurrentShow && isPlaying ? (
                      <>
                        <Pause className="w-4 h-4 fill-current" />
                        <span>Jeda Episode</span>
                      </>
                    ) : (
                      <>
                        <Play className="w-4 h-4 fill-current" />
                        <span>Putar Episode Terbaru</span>
                      </>
                    )}
                  </button>
                  {playableShowEpisodeTracks.length === 0 && (
                    <span className="text-xs text-amber-600 dark:text-amber-400 font-medium">
                      Sumber audio episode belum tersedia dari penerbit.
                    </span>
                  )}
                </div>
              )}
            </div>
          </div>

          {/* Episode List Header + Filter */}
          <div className="pt-2 border-t border-neutral-200 dark:border-neutral-800 space-y-3">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
              <h3 className="font-display text-base font-bold text-neutral-900 dark:text-white flex items-center gap-2">
                <Headphones className="w-4 h-4 text-[#FF5A00]" />
                <span>Daftar Episode ({filteredShowEpisodes.length})</span>
              </h3>
              {showEpisodes.length > 4 && (
                <input
                  type="text"
                  value={episodeFilter}
                  onChange={(e) => setEpisodeFilter(e.target.value)}
                  placeholder="Filter episode di acara ini..."
                  className="px-3 py-1.5 rounded-lg border border-neutral-200 dark:border-neutral-700 bg-neutral-50 dark:bg-[#0D0E12] text-xs text-neutral-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-[#FF5A00]"
                />
              )}
            </div>

            {loadingEpisodes ? (
              <div className="py-12 flex flex-col items-center justify-center gap-2 text-xs text-neutral-500 dark:text-neutral-400">
                <Loader2 className="w-6 h-6 animate-spin text-[#FF5A00]" />
                <span>Memuat daftar episode podcast...</span>
              </div>
            ) : episodesError ? (
              <div className="py-8 text-center text-xs text-red-500">{episodesError}</div>
            ) : filteredShowEpisodes.length === 0 ? (
              <div className="py-8 text-center text-xs text-neutral-500 dark:text-neutral-400">
                Belum ada episode yang dapat dimuat untuk podcast ini.
              </div>
            ) : (
              <div className="divide-y divide-neutral-200 dark:divide-neutral-800">
                {filteredShowEpisodes.map((ep, idx) => {
                  const trackObj = showEpisodeTracks[idx];
                  const isCurrent = currentTrack?.id === trackObj.id;
                  const queueForEpisode =
                    playableShowEpisodeTracks.length > 0 && trackObj.streamUrl
                      ? playableShowEpisodeTracks
                      : showEpisodeTracks;
                  return (
                    <div
                      key={ep.id}
                      onClick={() =>
                        isCurrent ? onTogglePlay() : onPlayEpisode(trackObj, queueForEpisode)
                      }
                      className={`py-3.5 px-2.5 rounded-xl flex items-start gap-3.5 transition-colors cursor-pointer ${
                        isCurrent
                          ? 'bg-[#FF5A00]/8'
                          : 'hover:bg-neutral-50 dark:hover:bg-neutral-800/40'
                      }`}
                    >
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          if (isCurrent) onTogglePlay();
                          else onPlayEpisode(trackObj, queueForEpisode);
                        }}
                        aria-label={isCurrent && isPlaying ? 'Jeda episode' : 'Putar episode'}
                        className={`w-10 h-10 rounded-full flex items-center justify-center shrink-0 mt-0.5 transition-colors cursor-pointer ${
                          isCurrent
                            ? 'bg-[#FF5A00] text-white'
                            : trackObj.streamUrl
                            ? 'bg-neutral-100 dark:bg-neutral-800 text-neutral-700 dark:text-neutral-200 hover:bg-[#FF5A00] hover:text-white'
                            : 'bg-neutral-100 dark:bg-neutral-800 text-neutral-400 opacity-60'
                        }`}
                      >
                        {isCurrent && isPlaying ? (
                          <Pause className="w-4 h-4 fill-current" />
                        ) : (
                          <Play className="w-4 h-4 fill-current ml-0.5" />
                        )}
                      </button>

                      <div className="flex-1 min-w-0 space-y-1">
                        <p
                          className={`text-sm font-bold leading-snug ${
                            isCurrent ? 'text-[#FF5A00]' : 'text-neutral-900 dark:text-white'
                          }`}
                        >
                          {ep.title}
                        </p>
                        {ep.description && (
                          <p className="text-xs text-neutral-500 dark:text-neutral-400 line-clamp-2">
                            {ep.description}
                          </p>
                        )}
                        <div className="flex flex-wrap items-center gap-3 text-[11px] text-neutral-500 dark:text-neutral-400 pt-0.5">
                          {ep.releaseDate && (
                            <span className="inline-flex items-center gap-1">
                              <Calendar className="w-3 h-3" />
                              {ep.releaseDate}
                            </span>
                          )}
                          <span className="inline-flex items-center gap-1 font-mono-tabular">
                            <Clock className="w-3 h-3" />
                            {formatTimeSec(ep.durationSec)}
                          </span>
                          {ep.streamUrl ? (
                            <span className="inline-flex items-center gap-1 text-emerald-600 dark:text-emerald-400 font-semibold">
                              <Radio className="w-3 h-3" />
                              Audio Original
                            </span>
                          ) : (
                            <span className="text-amber-600 dark:text-amber-400 font-medium">
                              Audio tidak tersedia
                            </span>
                          )}
                        </div>
                      </div>

                      {onAddToPlaylist && trackObj.streamUrl && (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            onAddToPlaylist(trackObj);
                          }}
                          title="Tambahkan episode ke Daftar Putar"
                          aria-label={`Tambahkan ${ep.title} ke Daftar Putar`}
                          className="w-8 h-8 rounded-lg border border-neutral-200 dark:border-neutral-700 text-neutral-500 dark:text-neutral-400 hover:border-[#FF5A00] hover:text-[#FF5A00] flex items-center justify-center shrink-0 mt-0.5 transition-colors cursor-pointer"
                        >
                          <Plus className="w-4 h-4" />
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </section>
      ) : (
        <div ref={catalogSectionRef} className="space-y-6">
          {/* Podcast Grid Shelf (Matches User Screenshot 2) */}
          <section className="rounded-2xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-[#15171E] p-5 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <p className="text-xs font-semibold text-[#FF5A00] flex items-center gap-1.5">
                  <Sparkles className="w-3.5 h-3.5" />
                  <span>
                    {hasSearched
                      ? `Hasil pencarian untuk "${searchQuery.trim()}"`
                      : activeCategory === 'Semua'
                      ? 'Podcast Pilihan & Populer'
                      : `Podcast Kategori ${activeCategory}`}
                  </span>
                </p>
                <h2 className="font-display text-lg sm:text-xl font-bold text-neutral-900 dark:text-white">
                  {hasSearched
                    ? `Acara Podcast Ditemukan (${displayedGridPodcasts.length})`
                    : `Jelajahi Podcast Terbaru (${displayedGridPodcasts.length})`}
                </h2>
              </div>

              <div className="flex items-center gap-2 shrink-0">
                <label className="sr-only" htmlFor="podcast-sort-select">
                  Urutkan podcast
                </label>
                <select
                  id="podcast-sort-select"
                  value={sortMode}
                  onChange={(e) => setSortMode(e.target.value as 'default' | 'followers' | 'episodes')}
                  className="px-3 py-1.5 rounded-lg border border-neutral-200 dark:border-neutral-700 bg-neutral-50 dark:bg-[#0D0E12] text-xs font-semibold text-neutral-700 dark:text-neutral-200 focus:outline-none focus:border-[#FF5A00] cursor-pointer"
                >
                  <option value="default">Urutan: Relevansi</option>
                  <option value="followers">Pengikut Terbanyak</option>
                  <option value="episodes">Episode Terbanyak</option>
                </select>

                {!hasSearched && (
                  <button
                    type="button"
                    onClick={() => onRefreshFeatured(activeCategory)}
                    disabled={loadingFeatured}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-neutral-200 dark:border-neutral-700 text-xs font-semibold text-neutral-700 dark:text-neutral-200 hover:border-[#FF5A00] hover:text-[#FF5A00] disabled:opacity-50 cursor-pointer whitespace-nowrap"
                  >
                    <RefreshCw className={`w-3.5 h-3.5 ${loadingFeatured ? 'animate-spin' : ''}`} />
                    <span>Segarkan</span>
                  </button>
                )}
              </div>
            </div>

            {/* UI Filter Genre Bar */}
            {baseGridPodcasts.length > 0 && (
              <div className="pt-1 pb-2 border-b border-neutral-100 dark:border-neutral-800/80 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-neutral-600 dark:text-neutral-300">
                    <SlidersHorizontal className="w-3.5 h-3.5 text-[#FF5A00]" />
                    <span>Filter Genre Acara</span>
                  </span>
                  {activeGenreFilter !== 'Semua Genre' && (
                    <button
                      type="button"
                      onClick={() => setActiveGenreFilter('Semua Genre')}
                      className="text-xs font-semibold text-[#FF5A00] hover:underline whitespace-nowrap cursor-pointer"
                    >
                      Reset Filter
                    </button>
                  )}
                </div>

                <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
                  <button
                    type="button"
                    onClick={() => setActiveGenreFilter('Semua Genre')}
                    className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                      activeGenreFilter === 'Semua Genre'
                        ? 'bg-[#FF5A00] text-white'
                        : 'border border-neutral-200 dark:border-neutral-700 bg-neutral-50 dark:bg-[#0D0E12] text-neutral-700 dark:text-neutral-300 hover:border-[#FF5A00] hover:text-[#FF5A00]'
                    }`}
                  >
                    Semua Genre <span className="font-mono-tabular opacity-80">({baseGridPodcasts.length})</span>
                  </button>

                  {availableGenres.map(({ genre, count }) => {
                    const isSelected = activeGenreFilter === genre;
                    return (
                      <button
                        key={genre}
                        type="button"
                        onClick={() => setActiveGenreFilter(genre)}
                        className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                          isSelected
                            ? 'bg-[#FF5A00] text-white'
                            : 'border border-neutral-200 dark:border-neutral-700 bg-neutral-50 dark:bg-[#0D0E12] text-neutral-700 dark:text-neutral-300 hover:border-[#FF5A00] hover:text-[#FF5A00]'
                        }`}
                      >
                        {genre} <span className="font-mono-tabular opacity-80">({count})</span>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {searchError && (
              <div className="p-3 rounded-xl bg-red-500/10 border border-red-500/30 text-xs text-red-500">
                {searchError}
              </div>
            )}

            {(searching || (loadingFeatured && baseGridPodcasts.length === 0)) ? (
              <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 xl:grid-cols-7 gap-4">
                {Array.from({ length: 7 }).map((_, i) => (
                  <div key={i} className="space-y-2 animate-pulse">
                    <div className="aspect-square rounded-xl bg-neutral-200 dark:bg-neutral-800" />
                    <div className="h-3.5 w-4/5 rounded bg-neutral-200 dark:bg-neutral-800" />
                    <div className="h-3 w-3/5 rounded bg-neutral-200 dark:bg-neutral-800" />
                  </div>
                ))}
              </div>
            ) : displayedGridPodcasts.length === 0 ? (
              <div className="py-12 text-center space-y-2.5">
                <Mic className="w-8 h-8 mx-auto text-neutral-400" />
                <p className="text-sm font-semibold text-neutral-700 dark:text-neutral-200">
                  {activeGenreFilter !== 'Semua Genre'
                    ? `Belum ada acara pada genre "${activeGenreFilter}".`
                    : 'Tidak ada acara podcast yang cocok.'}
                </p>
                <p className="text-xs text-neutral-500 dark:text-neutral-400">
                  {activeGenreFilter !== 'Semua Genre'
                    ? 'Pilih genre lain atau tampilkan semua genre yang tersedia.'
                    : 'Coba kata kunci lain seperti nama host, topik, atau kategori podcast.'}
                </p>
                {activeGenreFilter !== 'Semua Genre' && (
                  <button
                    type="button"
                    onClick={() => setActiveGenreFilter('Semua Genre')}
                    className="inline-flex items-center px-4 py-2 rounded-lg bg-[#FF5A00] hover:bg-[#E04F00] text-white text-xs font-semibold cursor-pointer"
                  >
                    Tampilkan Semua Genre
                  </button>
                )}
              </div>
            ) : (
              <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 xl:grid-cols-7 gap-4">
                {displayedGridPodcasts.map((pod) => {
                  const isFollowed = followedIdSet.has(pod.id);
                  const followCount = followerCounts[pod.id] ?? pod.followerCount ?? 0;
                  return (
                    <div
                      key={pod.id}
                      onClick={() => onSelectShow(pod)}
                      className="group cursor-pointer space-y-2 rounded-xl p-1.5 -m-1.5 hover:bg-neutral-100/70 dark:hover:bg-white/5 transition-colors"
                    >
                      <div className="relative aspect-square rounded-xl overflow-hidden bg-neutral-200 dark:bg-neutral-800 shadow-sm">
                        <img
                          src={cloakArtworkUrl(pod.coverUrl) || COVER_VIRAL}
                          alt={pod.title}
                          loading="lazy"
                          decoding="async"
                          referrerPolicy="no-referrer"
                          className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                        />
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            onToggleFollowPodcast(pod);
                          }}
                          title={isFollowed ? 'Batal Ikuti Podcast' : 'Ikuti Podcast'}
                          aria-label={isFollowed ? 'Batal ikuti podcast' : 'Ikuti podcast'}
                          className={`absolute top-2 right-2 w-7 h-7 rounded-full flex items-center justify-center backdrop-blur-md transition-all cursor-pointer ${
                            isFollowed
                              ? 'bg-[#FF5A00] text-white opacity-100 shadow-md'
                              : 'bg-black/60 text-white opacity-0 group-hover:opacity-100 hover:bg-[#FF5A00]'
                          }`}
                        >
                          {isFollowed ? <Check className="w-3.5 h-3.5" /> : <BookmarkPlus className="w-3.5 h-3.5" />}
                        </button>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            void handleQuickPlayShow(pod);
                          }}
                          title={`Putar playlist episode ${pod.title}`}
                          aria-label={`Putar episode terbaru ${pod.title}`}
                          className="absolute bottom-2 right-2 w-9 h-9 rounded-full bg-[#FF5A00] hover:bg-[#E04F00] text-white shadow-lg flex items-center justify-center opacity-95 sm:opacity-0 sm:group-hover:opacity-100 transition-all active:scale-95 cursor-pointer"
                        >
                          {quickPlayingShowId === pod.id ? (
                            <Loader2 className="w-4 h-4 animate-spin" />
                          ) : (
                            <Play className="w-4 h-4 fill-current ml-0.5" />
                          )}
                        </button>
                      </div>
                      <div className="space-y-0.5 px-0.5">
                        <p className="text-xs sm:text-sm font-bold text-neutral-900 dark:text-white line-clamp-2 leading-snug group-hover:text-[#FF5A00] transition-colors">
                          {pod.title}
                        </p>
                        <p className="text-xs text-neutral-500 dark:text-neutral-400 truncate">
                          {pod.publisher} · {localizePodcastGenre(pod.genre)}
                        </p>
                        {followCount > 0 && (
                          <p className="font-mono-tabular text-[11px] font-semibold text-[#FF5A00]">
                            {followCount.toLocaleString('id-ID')} pengikut
                          </p>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </section>

          {/* Matching Episodes Section when searching globally */}
          {hasSearched && filteredSearchEpisodes.length > 0 && (
            <section className="rounded-2xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-[#15171E] p-5 space-y-3">
              <h3 className="font-display text-base font-bold text-neutral-900 dark:text-white flex items-center gap-2">
                <Headphones className="w-4 h-4 text-[#FF5A00]" />
                <span>Episode Podcast Ditemukan ({filteredSearchEpisodes.length})</span>
              </h3>
              <div className="divide-y divide-neutral-200 dark:divide-neutral-800">
                {filteredSearchEpisodes.map((ep, idx) => {
                  const trackObj = searchEpisodeTracks[idx];
                  const isCurrent = currentTrack?.id === trackObj.id;
                  const queueForSearchEp =
                    playableSearchEpisodeTracks.length > 0 && trackObj.streamUrl
                      ? playableSearchEpisodeTracks
                      : searchEpisodeTracks;
                  return (
                    <div
                      key={ep.id}
                      onClick={() =>
                        isCurrent ? onTogglePlay() : onPlayEpisode(trackObj, queueForSearchEp)
                      }
                      className={`py-3 px-2 rounded-xl flex items-center justify-between gap-3 cursor-pointer transition-colors ${
                        isCurrent
                          ? 'bg-[#FF5A00]/8'
                          : 'hover:bg-neutral-50 dark:hover:bg-neutral-800/40'
                      }`}
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <img
                          src={cloakArtworkUrl(ep.coverUrl) || COVER_VIRAL}
                          alt={ep.title}
                          referrerPolicy="no-referrer"
                          className="w-11 h-11 rounded-lg object-cover shrink-0"
                        />
                        <div className="min-w-0">
                          <p
                            className={`text-sm font-bold truncate ${
                              isCurrent ? 'text-[#FF5A00]' : 'text-neutral-900 dark:text-white'
                            }`}
                          >
                            {ep.title}
                          </p>
                          <p className="text-xs text-neutral-500 dark:text-neutral-400 truncate">
                            {ep.podcastTitle} · {ep.publisher}
                            {ep.releaseDate ? ` · ${ep.releaseDate}` : ''}
                          </p>
                        </div>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        <span className="font-mono-tabular text-xs text-neutral-500 dark:text-neutral-400">
                          {formatTimeSec(ep.durationSec)}
                        </span>
                        {onAddToPlaylist && trackObj.streamUrl && (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              onAddToPlaylist(trackObj);
                            }}
                            title="Tambahkan episode ke Daftar Putar"
                            aria-label={`Tambahkan ${ep.title} ke Daftar Putar`}
                            className="w-8 h-8 rounded-full border border-neutral-200 dark:border-neutral-700 text-neutral-500 dark:text-neutral-400 hover:border-[#FF5A00] hover:text-[#FF5A00] flex items-center justify-center transition-colors cursor-pointer"
                          >
                            <Plus className="w-3.5 h-3.5" />
                          </button>
                        )}
                        <span
                          className={`w-8 h-8 rounded-full flex items-center justify-center ${
                            isCurrent
                              ? 'bg-[#FF5A00] text-white'
                              : 'bg-neutral-100 dark:bg-neutral-800 text-neutral-700 dark:text-neutral-200'
                          }`}
                        >
                          {isCurrent && isPlaying ? (
                            <Pause className="w-3.5 h-3.5 fill-current" />
                          ) : (
                            <Play className="w-3.5 h-3.5 fill-current ml-0.5" />
                          )}
                        </span>
                      </div>
                    </div>
                  );
                })}
              </div>
            </section>
          )}
        </div>
      )}
    </div>
  );
};
