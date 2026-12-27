import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  Bell,
  Check,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Disc3,
  FileText,
  Film,
  HardDriveDownload,
  Heart,
  History,
  Home,
  LogIn,
  LogOut,
  Menu,
  Mic,
  Mic2,
  Moon,
  Music,
  Pause,
  Play,
  Plus,
  Radio,
  RefreshCw,
  Search,
  Settings,
  ShieldCheck,
  SkipBack,
  SkipForward,
  Sparkles,
  Sun,
  TrendingUp,
  UploadCloud,
  User as UserIcon,
  UserCheck,
  UserPlus,
  Users,
  Wand2,
  WifiOff,
  X,
} from 'lucide-react';
import { onAuthStateChanged, User } from 'firebase/auth';
import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  increment,
  limit,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import { auth, db, handleFirestoreError, OperationType, signInWithGoogle, signOutUser } from './firebase';
import {
  ALBUMS,
  ARTISTS,
  ARTIST_RELEASES,
  COVER_AKUSTIK,
  COVER_CITY_RNB,
  COVER_HERO,
  COVER_INDO_INDIE,
  COVER_INDO_POP,
  COVER_VIRAL,
  OTT_STATIONS,
  TRACKS,
} from './data/catalog';
import {
  AiComposedTrack,
  Album,
  AudioQuality,
  CollaborativePlaylist,
  LyricLine,
  MusicSource,
  MusicianTrack,
  PlaybackDeliveryMode,
  PlaylistMember,
  PlaylistTrackItem,
  PodcastShow,
  RepeatMode,
  Track,
  UserHistoryItem,
  UserLikedTrack,
} from './types';
import { createSilentKeepAliveWavBlob, renderTrackWavBlob } from './utils/audioSynth';
import {
  fetchAudioBlobChunked,
  formatTimeSec,
  getAllOfflineTracks,
  getOfflineTrack,
  OfflineTrackRecord,
  removeTrackOffline,
  saveTrackOffline,
} from './utils/offlineStorage';
import { SyncedLyricsPanel } from './components/SyncedLyricsPanel';
import { AiSearchView } from './components/AiSearchView';
import { AiComposerView, aiComposedToPlayableTrack } from './components/AiComposerView';
import { CollabPlaylistView } from './components/CollabPlaylistView';
import { OfflineLibraryView } from './components/OfflineLibraryView';
import { PlayerBar } from './components/PlayerBar';
import { NowPlayingModal } from './components/NowPlayingModal';
import { AccountProfileModal } from './components/AccountProfileModal';
import { VideoClipCandidate, VideoClipModal } from './components/VideoClipModal';
import { ScheduledRecommendation, SettingDashboardView } from './components/SettingDashboardView';
import { MusicianUploadView, MusicianUploadSubmitPayload, musicianTrackToPlayableTrack } from './components/MusicianUploadView';
import { PodcastView } from './components/PodcastView';
import { loadYouTubeIframeApi, YTPlayerInstance } from './utils/youtubePlayer';
import { useAppVersionUpdater } from './hooks/useAppPWA';
import {
  AppUpdatePrompt,
  JustUpdatedNotice,
  OfflineIndicator,
  PWAInstallButton,
} from './components/PWAInstallAndUpdate';
import { cloakArtworkUrl, cloakAudioUrl, decodeMediaRef, encodeMediaRef, hasBackendApiProxy, isNativeAndroidApk } from './utils/mediaCloak';
import {
  fetchArtistDiscographyClient,
  fetchDailyViralChartClient,
  fetchFeaturedPodcastsClient,
  resolveDirectAudioStreamClient,
  resolveFullTrackCandidates,
  resolveKaraokeTrackRef,
  resolveVideoClipClient,
  searchMusicCatalogClient,
  suggestMusicClient,
} from './utils/mediaResolverClient';
import { fetchLyricsWithFallback } from './utils/lyricsClient';
import { audioVocalRemover } from './utils/vocalRemover';

const FALLBACK_ART_DATA_URI =
  "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 120 120'%3E%3Cdefs%3E%3ClinearGradient id='g' x1='0' y1='0' x2='1' y2='1'%3E%3Cstop offset='0%25' stop-color='%23FF5A00'/%3E%3Cstop offset='100%25' stop-color='%23181A22'/%3E%3C/linearGradient%3E%3C/defs%3E%3Crect width='120' height='120' rx='16' fill='url(%23g)'/%3E%3Ccircle cx='60' cy='60' r='24' fill='none' stroke='%23ffffff' stroke-opacity='0.75' stroke-width='5'/%3E%3Ccircle cx='60' cy='60' r='7' fill='%23ffffff'/%3E%3C/svg%3E";

const handleTrackImgError = (e: React.SyntheticEvent<HTMLImageElement>) => {
  const img = e.currentTarget;
  if (img.dataset.fallbackApplied === '2') return;
  if (img.dataset.fallbackApplied === '1' || img.getAttribute('src') === COVER_VIRAL) {
    img.dataset.fallbackApplied = '2';
    img.src = FALLBACK_ART_DATA_URI;
    return;
  }
  img.dataset.fallbackApplied = '1';
  img.src = COVER_VIRAL;
};

type NavTab = 'home' | 'podcast' | 'ai_search' | 'collab' | 'ai_studio' | 'musician_upload' | 'offline' | 'setting';

interface SearchSuggestion {
  id: string;
  type: 'artist' | 'song' | 'query';
  label: string;
  subtitle?: string;
  query: string;
  artistRef?: string;
  artistName?: string;
  genre?: string;
  artworkUrl?: string;
  durationSec?: number;
}

interface MatchedArtist {
  artistRef?: string;
  artistName: string;
  genre: string;
  artworkUrl?: string;
  totalTracks?: number;
}

const QUICK_ARTIST_PRESETS: Array<{ category: string; artists: string[] }> = [
  {
    category: 'Hits Populer',
    artists: ['Bernadya', 'Tulus', 'Dewa 19', 'Mahalini', 'Sheila On 7', 'Nadin Amizah'],
  },
  {
    category: 'Indie & Senja',
    artists: ['Hindia', 'Sal Priadi', 'Juicy Luicy', 'Feby Putri', 'Fourtwnty', 'Pamungkas'],
  },
  {
    category: 'Klasik & Legenda',
    artists: ['NOAH', 'Peterpan', 'Padi', 'Ungu', 'Glenn Fredly', 'Chrisye'],
  },
  {
    category: 'Trending Terkini',
    artists: ['Tiara Andini', 'Raim Laode', 'Anggi Marito', 'Ziva Magnolya', 'Fabio Asher', 'Ghea Indrawari'],
  },
  {
    category: 'Akustik & Folk',
    artists: ['Fiersa Besari', 'Iwan Fals', 'Danilla', 'Payung Teduh', 'Soegi Bornean', 'Dere'],
  },
  {
    category: 'R&B & City Pop',
    artists: ['Yura Yunita', 'Kunto Aji', 'Afgan', 'Rizky Febian', 'Isyana Sarasvati', 'Adrian Khalif'],
  },
  {
    category: 'Band Terfavorit',
    artists: ["Maliq & D'Essentials", 'Kahitna', 'The Changcuters', 'Slank', "D'Masiv", 'Kotak'],
  },
  {
    category: 'Hits Global',
    artists: ['Bruno Mars', 'Lady Gaga', 'Coldplay', 'Taylor Swift', 'Ed Sheeran', 'Billie Eilish'],
  },
];

export default function App() {
  // Navigation & UI state
  const [activeTab, setActiveTab] = useState<NavTab>('home');
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [darkMode, setDarkMode] = useState<boolean>(() => {
    const saved = localStorage.getItem('musicfy_theme');
    return saved === 'dark';
  });
  const [selectedAlbumId, setSelectedAlbumId] = useState<string>('alb_lagu_viral_id');
  const [notifDrawerOpen, setNotifDrawerOpen] = useState(false);
  const [lyricsExpanded, setLyricsExpanded] = useState(false);
  const [lyricsDockOpen, setLyricsDockOpen] = useState(false);
  const lyricsDockOpenRef = useRef(false);
  const [playlistModalTrack, setPlaylistModalTrack] = useState<Track | null>(null);
  const [nowPlayingModalOpen, setNowPlayingModalOpen] = useState(false);
  const nowPlayingModalOpenRef = useRef(false);
  const [videoClipOpen, setVideoClipOpen] = useState(false);
  const [videoClipTrack, setVideoClipTrack] = useState<Track | null>(null);
  const [videoClipStartSec, setVideoClipStartSec] = useState(0);
  const [videoClipCandidates, setVideoClipCandidates] = useState<VideoClipCandidate[]>([]);
  const [videoClipCandidateIdx, setVideoClipCandidateIdx] = useState(0);
  const [videoClipLoading, setVideoClipLoading] = useState(false);
  const [videoClipError, setVideoClipError] = useState<string | null>(null);
  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const {
    currentVersion: appVersion,
    currentBuildId: appBuildId,
    pendingUpdate: pendingAppUpdate,
    visibleUpdate: visibleAppUpdate,
    applyingUpdate: applyingAppUpdate,
    checkingUpdate: checkingAppUpdate,
    justUpdatedInfo,
    dismissJustUpdated,
    dismissUpdatePrompt,
    applyUpdate,
    checkForUpdates,
  } = useAppVersionUpdater();

  // Auth & Firestore User State (strictly isolated per Google Account UID)
  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [isLoggingIn, setIsLoggingIn] = useState(false);
  const activeUserUidRef = useRef<string>('guest');
  const [accountModalOpen, setAccountModalOpen] = useState(false);
  const [savingAccountPrefs, setSavingAccountPrefs] = useState(false);
  const [preferredMood, setPreferredMood] = useState<string>('Santai & Akustik');
  const [preferredVibeSource, setPreferredVibeSource] = useState<string>('Semua Kurasi');
  const [onboardingCompleted, setOnboardingCompleted] = useState<boolean>(false);
  const [likedTracks, setLikedTracks] = useState<UserLikedTrack[]>([]);
  const [listeningHistory, setListeningHistory] = useState<UserHistoryItem[]>([]);
  const [personalizedFeedTracks, setPersonalizedFeedTracks] = useState<Track[]>([]);
  const [personalizedLoading, setPersonalizedLoading] = useState(false);
  const [personalRefreshedFirst, setPersonalRefreshedFirst] = useState(false);
  const [personalHomeTab, setPersonalHomeTab] = useState<'for_you' | 'liked' | 'history'>('for_you');
  const [favoriteGenres, setFavoriteGenres] = useState<string[]>(() => {
    try {
      const saved = localStorage.getItem('musicfy_genres_guest');
      return saved ? JSON.parse(saved) : ['Pop Indonesia', 'Indie Nusantara'];
    } catch {
      return ['Pop Indonesia', 'Indie Nusantara'];
    }
  });
  const [followedArtistIds, setFollowedArtistIds] = useState<string[]>(() => {
    try {
      const saved = localStorage.getItem('musicfy_followed_artists_guest');
      return saved ? JSON.parse(saved) : ['artist_tulus', 'artist_bernadya'];
    } catch {
      return ['artist_tulus', 'artist_bernadya'];
    }
  });
  const [readReleaseIds, setReadReleaseIds] = useState<string[]>(() => {
    try {
      const saved = localStorage.getItem('musicfy_read_releases_guest');
      return saved ? JSON.parse(saved) : [];
    } catch {
      return [];
    }
  });

  // Podcast Discovery, Global Follower Leaderboard & Per-Account Followed Podcasts State
  const [featuredPodcasts, setFeaturedPodcasts] = useState<PodcastShow[]>([]);
  const [loadingFeaturedPodcasts, setLoadingFeaturedPodcasts] = useState<boolean>(false);
  const [selectedPodcastShow, setSelectedPodcastShow] = useState<PodcastShow | null>(null);
  const [podcastFollowStats, setPodcastFollowStats] = useState<Record<string, PodcastShow & { followerCount: number }>>({});
  const [followedPodcasts, setFollowedPodcasts] = useState<PodcastShow[]>(() => {
    try {
      const saved = localStorage.getItem('musicfy_followed_podcasts_guest');
      return saved ? JSON.parse(saved) : [];
    } catch {
      return [];
    }
  });

  useEffect(() => {
    if (user) return;
    try {
      const saved = localStorage.getItem('musicfy_followed_podcasts_guest');
      setFollowedPodcasts(saved ? JSON.parse(saved) : []);
    } catch {
      setFollowedPodcasts([]);
    }
  }, [user]);

  // Real-time Global Trending Podcast Leaderboard (ordered by most followers)
  useEffect(() => {
    const statsPath = 'podcastFollowStats';
    const statsQ = query(
      collection(db, statsPath),
      where('followerCount', '>', 0),
      orderBy('followerCount', 'desc'),
      limit(24)
    );
    const unsub = onSnapshot(
      statsQ,
      (snapshot) => {
        const nextMap: Record<string, PodcastShow & { followerCount: number }> = {};
        snapshot.docs.forEach((d) => {
          const data = d.data() as {
            podcastId?: string;
            podcastRef?: string;
            title?: string;
            publisher?: string;
            genre?: string;
            coverUrl?: string;
            episodeCount?: number;
            country?: string;
            followerCount?: number;
          };
          const pid = (data.podcastId || d.id).trim();
          nextMap[pid] = {
            id: pid,
            podcastRef: data.podcastRef || pid,
            title: data.title || 'Podcast',
            publisher: data.publisher || 'Kreator Podcast',
            genre: data.genre || 'Podcast',
            coverUrl: cloakArtworkUrl(data.coverUrl) || COVER_VIRAL,
            episodeCount: typeof data.episodeCount === 'number' ? data.episodeCount : undefined,
            country: data.country || 'ID',
            followerCount: Math.max(0, Number(data.followerCount) || 0),
          };
        });
        setPodcastFollowStats(nextMap);
      },
      (error) => {
        handleFirestoreError(error, OperationType.LIST, statsPath);
      }
    );
    return () => unsub();
  }, []);

  const loadFeaturedPodcasts = useCallback(async (category?: string) => {
    setLoadingFeaturedPodcasts(true);
    try {
      const podcasts = await fetchFeaturedPodcastsClient(
        category && category !== 'Semua' ? category : undefined
      );
      setFeaturedPodcasts(
        podcasts.map((p) => ({
          ...p,
          coverUrl: cloakArtworkUrl(p.coverUrl) || p.coverUrl,
        }))
      );
    } catch {
      // ignore transient network errors
    } finally {
      setLoadingFeaturedPodcasts(false);
    }
  }, []);

  useEffect(() => {
    void loadFeaturedPodcasts();
  }, [loadFeaturedPodcasts]);

  // Collaborative & Private Playlists & AI Tracks State
  const [playlists, setPlaylists] = useState<CollaborativePlaylist[]>([]);
  const [activePlaylistId, setActivePlaylistId] = useState<string | null>(null);
  const [activeMembers, setActiveMembers] = useState<PlaylistMember[]>([]);
  const [activePlaylistTracks, setActivePlaylistTracks] = useState<PlaylistTrackItem[]>([]);
  const [savedAiTracks, setSavedAiTracks] = useState<AiComposedTrack[]>([]);
  const [publishedMusicianTracks, setPublishedMusicianTracks] = useState<MusicianTrack[]>([]);
  const [myMusicianTracks, setMyMusicianTracks] = useState<MusicianTrack[]>([]);

  // Offline Storage State
  const [offlineTracks, setOfflineTracks] = useState<OfflineTrackRecord[]>([]);
  const [offlineMode, setOfflineMode] = useState(false);
  const [savingOfflineId, setSavingOfflineId] = useState<string | null>(null);

  // Hybrid Audio + Full-Song Stream Engine State
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const ytContainerRef = useRef<HTMLDivElement | null>(null);
  const ytPlayerRef = useRef<YTPlayerInstance | null>(null);
  const ytReadyRef = useRef<boolean>(false);
  const isAppMountedRef = useRef<boolean>(true);
  const ytInitPromiseRef = useRef<Promise<boolean> | null>(null);
  const streamStartWatchdogRef = useRef<number | null>(null);
  const cuedRetryCountRef = useRef<number>(0);
  const pendingYtRef = useRef<{ ref: string; autoPlay: boolean; reqId: number; startAtSec?: number } | null>(null);
  const playRequestIdRef = useRef<number>(0);
  const currentYtVideoIdRef = useRef<string | null>(null);
  const failedYtIdsRef = useRef<Record<string, Set<string>>>({});
  const failedDirectStreamIdsRef = useRef<Set<string>>(new Set());
  const ytCandidatesCacheRef = useRef<Record<string, Array<{ ref: string; durationSec?: number }>>>({});
  const activeEngineRef = useRef<'stream' | 'audio'>('stream');
  const [activeEngine, setActiveEngine] = useState<'stream' | 'audio'>('stream');
  const lastSeekAtMsRef = useRef<number>(0);
  const streamLoadAtMsRef = useRef<number>(0);
  const streamConfirmedPlayingRef = useRef<boolean>(false);
  const streamEarlyEndRetryRef = useRef<number>(0);
  const streamMidErrorRetryRef = useRef<Record<string, number>>({});
  const directAudioStallRef = useRef<{ lastTime: number; lastAdvanceMs: number }>({
    lastTime: 0,
    lastAdvanceMs: 0,
  });
  const directStreamFallbackRef = useRef<{
    reqId: number;
    trackId: string;
    fallbackToIframe: (resumeAtSec?: number) => void;
  } | null>(null);
  const activeBlobUrlRef = useRef<string | null>(null);
  const resolvedStreamCacheRef = useRef<Record<string, string>>({});
  const resolvedYtCacheRef = useRef<Record<string, { ref: string; durationSec?: number }>>({});
  const resolvedKaraokeCacheRef = useRef<Record<string, { ref: string | null; durationSec?: number }>>({});
  const resolvedLyricsCacheRef = useRef<Record<string, LyricLine[]>>({});
  const resolvedVideoClipCacheRef = useRef<Record<string, VideoClipCandidate[]>>({});
  const failedVideoClipIdsRef = useRef<Record<string, Set<string>>>({});
  const videoClipReqIdRef = useRef(0);
  const pendingResumeSeekRef = useRef<{ trackId: string; sec: number } | null>(null);
  const videoClipWasPlayingAudioRef = useRef(false);
  const playbackAnchorRef = useRef<{ engineTime: number; perfMs: number }>({ engineTime: 0, perfMs: 0 });
  const lyricOffsetsMapRef = useRef<Record<string, number>>((() => {
    try {
      const raw = window.localStorage.getItem('musicfy_lyric_offsets_v1');
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && typeof parsed === 'object') return parsed as Record<string, number>;
      }
    } catch {
      // ignore storage errors
    }
    return {};
  })());
  const [lyricOffsetSec, setLyricOffsetSec] = useState(() => lyricOffsetsMapRef.current[TRACKS[0].id] ?? 0);
  const [karaokeMode, setKaraokeMode] = useState(false);
  const [karaokeLoading, setKaraokeLoading] = useState(false);
  const karaokeModeRef = useRef(false);
  const [queue, setQueue] = useState<Track[]>(TRACKS);
  const [currentTrack, setCurrentTrack] = useState<Track | null>(TRACKS[0]);
  const activeTrackRef = useRef<Track | null>(TRACKS[0]);
  const [isPlaying, setIsPlaying] = useState(false);
  const isPlayingRef = useRef(false);
  const [trackLoading, setTrackLoading] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const currentTimeRef = useRef(0);
  const lastUiTimeCommitRef = useRef(0);
  const personalizedFeedAbortRef = useRef<AbortController | null>(null);
  const [duration, setDuration] = useState(TRACKS[0].durationSec);
  const durationRef = useRef(TRACKS[0].durationSec);
  const [volume, setVolume] = useState(0.85);
  const [muted, setMuted] = useState(false);
  const volumeRef = useRef(0.85);
  const mutedRef = useRef(false);
  const fadeInRafRef = useRef<number | null>(null);
  const fadeInTimerRef = useRef<number | null>(null);
  const needsAudioFadeInRef = useRef(false);
  const bgKeepAliveRef = useRef<HTMLAudioElement | null>(null);
  const bgKeepAliveBlobUrlRef = useRef<string | null>(null);
  const bgRetryTimerRef = useRef<number | null>(null);
  const podcastStallTimerRef = useRef<number | null>(null);
  const podcastFallbackAbortRef = useRef<AbortController | null>(null);
  const videoClipOpenRef = useRef(false);
  const userPausedRef = useRef(false);
  const lastHiddenAtRef = useRef(0);
  const pausedByBackgroundRef = useRef(false);
  const bgResumeAttemptsRef = useRef(0);
  const isIosBrowser = useMemo(() => {
    if (typeof navigator === 'undefined') return false;
    return (
      /iPad|iPhone|iPod/.test(navigator.userAgent) ||
      (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)
    );
  }, []);
  const [shuffle, setShuffle] = useState(false);
  const [shuffledQueue, setShuffledQueue] = useState<Track[]>([]);
  const [repeatMode, setRepeatMode] = useState<RepeatMode>('playlist');
  const repeatModeRef = useRef<RepeatMode>('playlist');
  const queueRef = useRef<Track[]>(TRACKS);
  const handleNextRef = useRef<() => void>(() => {});
  const [quality, setQuality] = useState<AudioQuality>('lossless');
  const [deliveryMode, setDeliveryMode] = useState<PlaybackDeliveryMode>('on_demand');
  const [activeOttStationId, setActiveOttStationId] = useState<string | null>(null);
  const [trackListScope, setTrackListScope] = useState<'album' | 'all'>('album');
  const [selectedGenreFilter, setSelectedGenreFilter] = useState<string>('Semua');

  // Live On-Demand Search & Catalog Refresh State
  const [catalogTracks, setCatalogTracks] = useState<Track[]>(TRACKS);
  const [catalogAlbums, setCatalogAlbums] = useState<Album[]>(ALBUMS);
  const [dailyViralDateKey, setDailyViralDateKey] = useState<string>(() =>
    new Intl.DateTimeFormat('en-CA', {
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(new Date())
  );
  const [dailyViralLoading, setDailyViralLoading] = useState(false);
  const [dailyManualUpdated, setDailyManualUpdated] = useState(false);
  const [dailyViralUpdatedTime, setDailyViralUpdatedTime] = useState<string | null>(null);
  const viralTracklistSectionRef = useRef<HTMLElement | null>(null);
  const [refreshPage, setRefreshPage] = useState(0);
  const [refreshingCategory, setRefreshingCategory] = useState<'viral' | 'indonesian' | 'all' | null>(null);
  const [dspQuery, setDspQuery] = useState('');
  const [dspResults, setDspResults] = useState<Track[]>([]);
  const [matchedArtists, setMatchedArtists] = useState<MatchedArtist[]>([]);
  const [dspLoading, setDspLoading] = useState(false);
  const [dspError, setDspError] = useState<string | null>(null);
  const [dspSuggestOpen, setDspSuggestOpen] = useState(false);
  const [dspSuggestLoading, setDspSuggestLoading] = useState(false);
  const [dspRemoteSuggestions, setDspRemoteSuggestions] = useState<SearchSuggestion[]>([]);
  const [activeSuggestIdx, setActiveSuggestIdx] = useState(-1);
  const searchContainerRef = useRef<HTMLDivElement | null>(null);
  const [selectedArtistView, setSelectedArtistView] = useState<MatchedArtist | null>(null);
  const [artistTracks, setArtistTracks] = useState<Track[]>([]);
  const [artistLoading, setArtistLoading] = useState(false);
  const [artistTrackFilter, setArtistTrackFilter] = useState('');
  const [quickArtistGroupIdx, setQuickArtistGroupIdx] = useState(0);
  const [isRotatingArtists, setIsRotatingArtists] = useState(false);
  const [heroFeatureIdx, setHeroFeatureIdx] = useState(0);
  const [heroFeaturePaused, setHeroFeaturePaused] = useState(false);
  const [customFeatureSlides, setCustomFeatureSlides] = useState<Array<{
    id: string;
    badge: string;
    title: string;
    desc: string;
    primaryLabel: string;
    secondaryLabel: string;
  }>>(() => {
    try {
      const local = localStorage.getItem('musicfy_custom_feature_slides');
      if (local) {
        const parsed = JSON.parse(local);
        if (Array.isArray(parsed) && parsed.length > 0) return parsed;
      }
    } catch {}
    return [
      {
        id: 'lossless',
        badge: 'Streaming Musik On-Demand · Audio Lossless 24-bit',
        title: 'Putar Lagu Full Original Secara Instan.',
        desc: 'Klik lagu atau album mana saja untuk memutar versi lengkap dengan transisi crossfade halus dan audio sejernih studio.',
        primaryLabel: 'Putar Lagu Viral',
        secondaryLabel: 'Radio OTT',
      },
      {
        id: 'lyrics_karaoke',
        badge: 'Lirik Sinkron Real-Time · Penghapus Vokal Karaoke',
        title: 'Nyanyi Bareng Lirik Sinkron & Mode Karaoke.',
        desc: 'Teks lirik otomatis mengikuti ketukan lagu secara presisi, lengkap dengan mode karaoke dan pengaturan tempo sinkronisasi.',
        primaryLabel: 'Buka Lirik',
        secondaryLabel: 'Mode Karaoke',
      },
      {
        id: 'daily_viral',
        badge: 'Kurasi Otomatis · Update Chart Setiap Hari',
        title: 'Daftar Lagu Viral Top 50+ Selalu Segar Harian.',
        desc: 'Tangga lagu Indonesia & Global diperbarui otomatis setiap berganti tanggal agar playlist utama Anda tidak pernah membosankan.',
        primaryLabel: 'Putar Chart Hari Ini',
        secondaryLabel: 'Update Harian',
      },
      {
        id: 'ai_studio',
        badge: 'Pencarian Cerdas · Komposer Studio AI',
        title: 'Temukan Lagu & Ciptakan Musik Orisinal AI.',
        desc: 'Cari katalog lagu lintas genre secara instan atau racik komposisi musik Anda sendiri langsung di browser lewat Studio AI.',
        primaryLabel: 'Pencarian AI',
        secondaryLabel: 'Buka Studio AI',
      },
      {
        id: 'collab_offline',
        badge: 'Playlist Kolaboratif · Penyimpanan Mode Offline',
        title: 'Dengarkan Bareng Teman & Putar Tanpa Internet.',
        desc: 'Susun daftar putar kolaboratif secara real-time atau simpan lagu favorit langsung ke perangkat untuk diputar kapan saja.',
        primaryLabel: 'Kolaborasi',
        secondaryLabel: 'Mode Offline',
      },
    ];
  });

  useEffect(() => {
    const handleBannerStorage = () => {
      try {
        const local = localStorage.getItem('musicfy_custom_feature_slides');
        if (local) {
          const parsed = JSON.parse(local);
          if (Array.isArray(parsed) && parsed.length > 0) setCustomFeatureSlides(parsed);
        }
      } catch {}
    };
    window.addEventListener('storage', handleBannerStorage);

    const bannerPath = 'settings/home_banner';
    const unsubBanner = onSnapshot(
      doc(db, 'settings', 'home_banner'),
      (snap) => {
        if (snap.exists() && Array.isArray(snap.data().slides) && snap.data().slides.length > 0) {
          const cloudSlides = snap.data().slides;
          setCustomFeatureSlides(cloudSlides);
          try {
            localStorage.setItem('musicfy_custom_feature_slides', JSON.stringify(cloudSlides));
          } catch {}
        }
      },
      (error) => {
        handleFirestoreError(error, OperationType.GET, bannerPath);
      }
    );

    return () => {
      window.removeEventListener('storage', handleBannerStorage);
      unsubBanner();
    };
  }, []);

  const [scheduledRecs, setScheduledRecs] = useState<ScheduledRecommendation[]>(() => {
    try {
      const local = localStorage.getItem('musicfy_custom_scheduled_recs');
      if (local) {
        const parsed = JSON.parse(local);
        if (Array.isArray(parsed)) return parsed;
      }
    } catch {}
    return [];
  });

  useEffect(() => {
    const handleRecsStorage = () => {
      try {
        const local = localStorage.getItem('musicfy_custom_scheduled_recs');
        if (local) {
          const parsed = JSON.parse(local);
          if (Array.isArray(parsed)) setScheduledRecs(parsed);
        }
      } catch {}
    };
    window.addEventListener('storage', handleRecsStorage);

    const recsPath = 'settings/scheduled_recommendations';
    const unsubRecs = onSnapshot(
      doc(db, 'settings', 'scheduled_recommendations'),
      (snap) => {
        if (snap.exists() && Array.isArray(snap.data().recs)) {
          const cloudRecs = snap.data().recs as ScheduledRecommendation[];
          setScheduledRecs(cloudRecs);
          try {
            localStorage.setItem('musicfy_custom_scheduled_recs', JSON.stringify(cloudRecs));
          } catch {}
        }
      },
      (error) => {
        handleFirestoreError(error, OperationType.GET, recsPath);
      }
    );

    return () => {
      window.removeEventListener('storage', handleRecsStorage);
      unsubRecs();
    };
  }, []);

  const todayDayName = useMemo(() => {
    const daysInIndonesian = ['Minggu', 'Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu'];
    return daysInIndonesian[new Date().getDay()];
  }, []);

  const todayScheduledTracks = useMemo<Track[]>(() => {
    return scheduledRecs
      .filter((r) => r.days.includes('Setiap Hari') || r.days.includes(todayDayName))
      .map((r) => ({
        id: r.trackId || r.id,
        title: r.title,
        artist: r.artist,
        artistId: 'artist_custom_admin',
        album: r.album || 'Kurasi Admin Harian',
        albumId: 'alb_custom_admin',
        genre: r.genre || 'Pilihan Admin',
        mood: `Jadwal ${todayDayName}`,
        source: 'musicfy_catalog' as const,
        sourceUrl: '#musicfy',
        coverUrl: cloakArtworkUrl(r.coverUrl) || COVER_VIRAL,
        streamUrl: cloakAudioUrl(r.streamUrl),
        mediaRef: r.mediaRef,
        durationSec: r.durationSec || 215,
        bpm: 100,
        musicalKey: 'C Major',
        chords: ['Cmaj7', 'Am7', 'Fmaj7', 'G6'],
        isViral: true,
        releaseYear: r.releaseYear || 2026,
        lyrics: [],
      }));
  }, [scheduledRecs, todayDayName]);

  const handleRotateQuickArtists = useCallback(() => {
    setIsRotatingArtists(true);
    setQuickArtistGroupIdx((prev) => (prev + 1) % QUICK_ARTIST_PRESETS.length);
    setTimeout(() => setIsRotatingArtists(false), 350);
  }, []);

  // Auto-cycle hero feature highlights carousel on home tab
  useEffect(() => {
    if (activeTab !== 'home' || heroFeaturePaused) return;
    const timer = window.setInterval(() => {
      setHeroFeatureIdx((prev) => (prev + 1) % 5);
    }, 6000);
    return () => window.clearInterval(timer);
  }, [activeTab, heroFeaturePaused]);

  // Auto-cycle recommendation presets periodically when idle on search tab
  useEffect(() => {
    if (activeTab !== 'ai_search' || dspQuery.trim().length > 0) return;
    const timer = setInterval(() => {
      setQuickArtistGroupIdx((prev) => (prev + 1) % QUICK_ARTIST_PRESETS.length);
    }, 15000);
    return () => clearInterval(timer);
  }, [activeTab, dspQuery]);

  const showToast = useCallback((msg: string) => {
    setToastMessage(msg);
    setTimeout(() => {
      setToastMessage((prev) => (prev === msg ? null : prev));
    }, 3200);
  }, []);

  const handleToggleFollowPodcast = useCallback(
    async (show: PodcastShow) => {
      const safeId = (show.id || `pod_${Date.now()}`).replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 128) || `pod_${Date.now()}`;
      if (!user) {
        setFollowedPodcasts((prev) => {
          const exists = prev.some((p) => p.id === show.id || p.id === safeId);
          const next = exists
            ? prev.filter((p) => p.id !== show.id && p.id !== safeId)
            : [show, ...prev];
          try {
            localStorage.setItem('musicfy_followed_podcasts_guest', JSON.stringify(next));
          } catch {}
          showToast(
            exists
              ? `Berhenti mengikuti ${show.title}`
              : `Mengikuti podcast ${show.title} (masuk Google agar ikut terhitung di peringkat global)`
          );
          return next;
        });
        return;
      }

      const userFollowRef = doc(db, 'users', user.uid, 'followedPodcasts', safeId);
      const statsRef = doc(db, 'podcastFollowStats', safeId);

      try {
        const [userFollowSnap, statsSnap] = await Promise.all([
          getDoc(userFollowRef),
          getDoc(statsRef),
        ]);
        const batch = writeBatch(db);

        if (userFollowSnap.exists()) {
          batch.delete(userFollowRef);
          if (statsSnap.exists() && Number(statsSnap.data()?.followerCount ?? 0) >= 1) {
            batch.update(statsRef, {
              followerCount: increment(-1),
              updatedAt: serverTimestamp(),
            });
          }
          await batch.commit();
          showToast(`Berhenti mengikuti ${show.title}`);
        } else {
          const sanitizedMeta: Record<string, unknown> = {
            podcastId: safeId,
            podcastRef: (show.podcastRef || safeId).slice(0, 200),
            title: (show.title || 'Podcast').slice(0, 140),
            publisher: (show.publisher || 'Kreator Podcast').slice(0, 120),
            genre: (show.genre || 'Podcast').slice(0, 60),
          };
          const cleanCover = (cloakArtworkUrl(show.coverUrl) || show.coverUrl || '').slice(0, 500);
          if (cleanCover) sanitizedMeta.coverUrl = cleanCover;
          if (typeof show.episodeCount === 'number' && Number.isFinite(show.episodeCount) && show.episodeCount >= 0) {
            sanitizedMeta.episodeCount = Math.min(50000, Math.round(show.episodeCount));
          }
          if (show.country) {
            sanitizedMeta.country = String(show.country).slice(0, 12);
          }

          batch.set(userFollowRef, {
            ...sanitizedMeta,
            followedAt: serverTimestamp(),
          });

          if (statsSnap.exists()) {
            batch.update(statsRef, {
              ...sanitizedMeta,
              followerCount: increment(1),
              updatedAt: serverTimestamp(),
            });
          } else {
            batch.set(statsRef, {
              ...sanitizedMeta,
              followerCount: 1,
              updatedAt: serverTimestamp(),
            });
          }

          await batch.commit();
          showToast(`Mengikuti podcast ${show.title}`);
        }
      } catch (err) {
        handleFirestoreError(err, OperationType.WRITE, `users/${user.uid}/followedPodcasts/${safeId}`);
      }
    },
    [showToast, user]
  );

  const applyDailyViralTracks = useCallback((dateKey: string, items: Array<{
    id: string;
    title: string;
    artist: string;
    album: string;
    genre: string;
    durationSec: number;
    releaseYear: number;
    coverUrl?: string;
  }>) => {
    if (!Array.isArray(items) || items.length === 0) return;
    const coverPool = [COVER_VIRAL, COVER_INDO_POP, COVER_INDO_INDIE, COVER_AKUSTIK, COVER_CITY_RNB];
    const mappedDaily: Track[] = items.map((item, idx) => ({
      id: item.id,
      title: item.title,
      artist: item.artist,
      artistId: 'artist_musicfy',
      album: item.album || 'Lagu Viral Top 50+',
      albumId: 'alb_lagu_viral_id',
      genre: item.genre || 'Viral Hits',
      mood: 'Trending Harian',
      source: 'musicfy_catalog',
      sourceUrl: '#musicfy',
      coverUrl: cloakArtworkUrl(item.coverUrl) || coverPool[idx % coverPool.length],
      durationSec: item.durationSec || 215,
      bpm: 96,
      musicalKey: 'C Major',
      chords: ['Cmaj7', 'Am7', 'Fmaj7', 'G6'],
      isViral: true,
      releaseYear: item.releaseYear || 2025,
      lyrics: [],
    }));

    setCatalogTracks((prev) => {
      // Remove stale daily viral entries so updated daily chart replaces old daily picks cleanly
      const kept = prev.filter((t) => !t.id.startsWith('dv_') && !t.id.startsWith('daily_'));
      const map = new Map(kept.map((t) => [t.id, t]));
      for (const trk of mappedDaily) {
        map.set(trk.id, trk);
      }
      return Array.from(map.values());
    });

    setCatalogAlbums((prev) =>
      prev.map((alb) => {
        if (alb.id !== 'alb_lagu_viral_id') return alb;
        return {
          ...alb,
          trackIds: mappedDaily.map((t) => t.id),
        };
      })
    );
    setDailyViralDateKey(dateKey);
  }, []);

  const loadDailyViralChart = useCallback(
    async (force = false) => {
      const todayKey = new Intl.DateTimeFormat('en-CA', {
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
      }).format(new Date());

      if (!force) {
        try {
          const cachedRaw = localStorage.getItem('musicfy_daily_viral_v2');
          if (cachedRaw) {
            const cached = JSON.parse(cachedRaw) as {
              dateKey?: string;
              tracks?: Array<{
                id: string;
                title: string;
                artist: string;
                album: string;
                genre: string;
                durationSec: number;
                releaseYear: number;
                coverUrl?: string;
              }>;
            };
            if (cached.dateKey === todayKey && Array.isArray(cached.tracks) && cached.tracks.length > 0) {
              applyDailyViralTracks(todayKey, cached.tracks);
              return;
            }
          }
        } catch {
          // ignore localStorage parse error
        }
      }

      setDailyViralLoading(true);
      try {
        const data = await fetchDailyViralChartClient(todayKey, force);
        if (!data) {
          if (force) {
            showToast('Gagal memperbarui Update Harian. Silakan coba lagi.');
          }
          return;
        }
        const resolvedDateKey = data.dateKey || todayKey;
        if (Array.isArray(data.tracks) && data.tracks.length > 0) {
          applyDailyViralTracks(resolvedDateKey, data.tracks);
          try {
            localStorage.removeItem('musicfy_daily_viral_v1');
            localStorage.setItem(
              'musicfy_daily_viral_v2',
              JSON.stringify({ dateKey: resolvedDateKey, tracks: data.tracks })
            );
          } catch {
            // ignore quota errors
          }
          if (force) {
            setDailyManualUpdated(true);
            setDailyViralUpdatedTime(
              new Intl.DateTimeFormat('id-ID', {
                hour: '2-digit',
                minute: '2-digit',
              }).format(new Date())
            );
            showToast(`Update Harian selesai: ${data.tracks.length} lagu viral terbaru siap diputar.`);
          }
        } else if (force) {
          showToast('Belum ada pembaruan lagu baru saat ini. Coba beberapa saat lagi.');
        }
      } catch {
        if (force) {
          showToast('Tidak dapat memperbarui Update Harian. Periksa koneksi internet Anda.');
        }
      } finally {
        setDailyViralLoading(false);
      }
    },
    [applyDailyViralTracks, showToast]
  );

  // Automatically fetch today's viral list on launch and detect midnight date rollover
  useEffect(() => {
    void loadDailyViralChart(false);
    const interval = window.setInterval(() => {
      const currentKey = new Intl.DateTimeFormat('en-CA', {
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
      }).format(new Date());
      if (currentKey !== dailyViralDateKey) {
        void loadDailyViralChart(false);
      }
    }, 5 * 60 * 1000);
    return () => window.clearInterval(interval);
  }, [loadDailyViralChart, dailyViralDateKey]);

  // Sync Dark Mode on <html>
  useEffect(() => {
    const root = document.documentElement;
    if (darkMode) {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
    localStorage.setItem('musicfy_theme', darkMode ? 'dark' : 'light');
  }, [darkMode]);

  // Load IndexedDB Offline Tracks scoped strictly to active account UID
  const refreshOfflineTracks = useCallback(async (uidOverride?: string) => {
    try {
      const targetUid = uidOverride ?? activeUserUidRef.current ?? 'guest';
      const records = await getAllOfflineTracks(targetUid);
      setOfflineTracks(records);
    } catch (err) {
      console.error('Failed to read offline cache:', err);
    }
  }, []);

  const deduplicateTracks = useCallback((tracks: Track[]): Track[] => {
    const seenIds = new Set<string>();
    const seenSignatures = new Set<string>();
    const unique: Track[] = [];
    for (const t of tracks) {
      if (!t || !t.id) continue;
      const cleanId = t.id.trim();
      const cleanSig = `${(t.title || '').trim().toLowerCase()}::${(t.artist || '').trim().toLowerCase()}`;
      if (seenIds.has(cleanId) || seenSignatures.has(cleanSig)) continue;
      seenIds.add(cleanId);
      seenSignatures.add(cleanSig);
      unique.push(t);
    }
    return unique;
  }, []);

  useEffect(() => {
    void refreshOfflineTracks(activeUserUidRef.current);
  }, [refreshOfflineTracks]);

  const trackMap = useMemo(() => new Map(catalogTracks.map((t) => [t.id, t])), [catalogTracks]);

  // Merge catalog tracks + saved AI tracks + published musician tracks + personalized tracks for lookup
  const combinedCatalog = useMemo(() => {
    const aiConverted = savedAiTracks.map(aiComposedToPlayableTrack);
    const musicianConverted = publishedMusicianTracks.map(musicianTrackToPlayableTrack);
    const map = new Map<string, Track>();
    for (const t of todayScheduledTracks) map.set(t.id, t);
    for (const t of catalogTracks) map.set(t.id, t);
    for (const t of musicianConverted) if (!map.has(t.id)) map.set(t.id, t);
    for (const t of personalizedFeedTracks) if (!map.has(t.id)) map.set(t.id, t);
    for (const t of aiConverted) map.set(t.id, t);
    return Array.from(map.values());
  }, [catalogTracks, personalizedFeedTracks, publishedMusicianTracks, savedAiTracks, todayScheduledTracks]);

  const offlineIdSet = useMemo(() => new Set(offlineTracks.map((r) => r.track.id)), [offlineTracks]);

  const likedTrackIdSet = useMemo(
    () => new Set(likedTracks.map((item) => item.trackId)),
    [likedTracks]
  );

  // Auth listener & strict Per-Account Firestore Profile initialization/isolation
  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (firebaseUser) => {
      if (!firebaseUser) {
        activeUserUidRef.current = 'guest';
        setUser(null);
        setAuthReady(true);
        setLikedTracks([]);
        setListeningHistory([]);
        setPersonalizedFeedTracks([]);
        setPlaylists([]);
        setActivePlaylistId(null);
        setSavedAiTracks([]);
        setPreferredMood('Santai & Akustik');
        setPreferredVibeSource('Semua Kurasi');
        setOnboardingCompleted(false);
        try {
          const gGenres = localStorage.getItem('musicfy_genres_guest');
          setFavoriteGenres(gGenres ? JSON.parse(gGenres) : ['Pop Indonesia', 'Indie Nusantara']);
          const gArtists = localStorage.getItem('musicfy_followed_artists_guest');
          setFollowedArtistIds(gArtists ? JSON.parse(gArtists) : ['artist_tulus', 'artist_bernadya']);
          const gRead = localStorage.getItem('musicfy_read_releases_guest');
          setReadReleaseIds(gRead ? JSON.parse(gRead) : []);
        } catch {
          setFavoriteGenres(['Pop Indonesia', 'Indie Nusantara']);
          setFollowedArtistIds(['artist_tulus', 'artist_bernadya']);
          setReadReleaseIds([]);
        }
        await refreshOfflineTracks('guest');
        return;
      }

      const uid = firebaseUser.uid;
      activeUserUidRef.current = uid;
      const userRef = doc(db, 'users', uid);

      try {
        const snap = await getDoc(userRef);
        if (!snap.exists()) {
          const defaultGenres = ['Pop Indonesia', 'Indie Nusantara'];
          const defaultArtists: string[] = [];
          const defaultRead: string[] = [];
          await setDoc(userRef, {
            uid,
            displayName: (firebaseUser.displayName || 'Pengguna Musicfy').slice(0, 100),
            email: (firebaseUser.email || '').slice(0, 200),
            photoURL: (firebaseUser.photoURL || '').slice(0, 500),
            favoriteGenres: defaultGenres,
            followedArtistIds: defaultArtists,
            readReleaseIds: defaultRead,
            preferredQuality: 'lossless',
            theme: darkMode ? 'dark' : 'light',
            preferredMood: 'Santai & Akustik',
            preferredVibeSource: 'Semua Kurasi',
            onboardingCompleted: false,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
          setFavoriteGenres(defaultGenres);
          setFollowedArtistIds(defaultArtists);
          setReadReleaseIds(defaultRead);
          setQuality('lossless');
          setPreferredMood('Santai & Akustik');
          setPreferredVibeSource('Semua Kurasi');
          setOnboardingCompleted(false);
        } else {
          const data = snap.data();
          setFavoriteGenres(Array.isArray(data.favoriteGenres) ? data.favoriteGenres : ['Pop Indonesia']);
          setFollowedArtistIds(Array.isArray(data.followedArtistIds) ? data.followedArtistIds : []);
          setReadReleaseIds(Array.isArray(data.readReleaseIds) ? data.readReleaseIds : []);
          if (data.preferredQuality) setQuality(data.preferredQuality as AudioQuality);
          if (data.theme === 'dark' || data.theme === 'light') {
            setDarkMode(data.theme === 'dark');
          }
          setPreferredMood(typeof data.preferredMood === 'string' && data.preferredMood ? data.preferredMood : 'Santai & Akustik');
          setPreferredVibeSource(
            typeof data.preferredVibeSource === 'string' && data.preferredVibeSource
              ? data.preferredVibeSource
              : 'Semua Kurasi'
          );
          setOnboardingCompleted(Boolean(data.onboardingCompleted));
        }
      } catch (err) {
        console.warn('Inisialisasi profil pengguna Firestore:', err);
      }

      setUser(firebaseUser);
      setAuthReady(true);
      await refreshOfflineTracks(uid);
    });
    return () => unsub();
  }, [refreshOfflineTracks]);

  // Helper to persist user preference updates when signed in
  const syncUserPrefs = useCallback(
    async (patch: Partial<{
      favoriteGenres: string[];
      followedArtistIds: string[];
      readReleaseIds: string[];
      preferredQuality: AudioQuality;
      theme: 'light' | 'dark';
      preferredMood: string;
      preferredVibeSource: string;
      onboardingCompleted: boolean;
    }>) => {
      if (!user) return;
      const userRef = doc(db, 'users', user.uid);
      try {
        await updateDoc(userRef, {
          ...patch,
          updatedAt: serverTimestamp(),
        });
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, `users/${user.uid}`);
      }
    },
    [user]
  );

  // Subscribe to Per-Account Liked Tracks (users/{uid}/likedTracks)
  useEffect(() => {
    if (!authReady || !user) {
      setLikedTracks([]);
      return;
    }

    const path = `users/${user.uid}/likedTracks`;
    const q = query(collection(db, path), orderBy('likedAt', 'desc'), limit(60));
    const unsub = onSnapshot(
      q,
      (snapshot) => {
        const list: UserLikedTrack[] = snapshot.docs.map((d) => {
          const raw = d.data() as Omit<UserLikedTrack, 'id'>;
          return {
            id: d.id,
            ...raw,
            source: raw.source === 'musicfy_ai' ? 'musicfy_ai' : 'musicfy_catalog',
            coverUrl: cloakArtworkUrl(raw.coverUrl) || raw.coverUrl,
          };
        });
        setLikedTracks(list);
      },
      (error) => {
        handleFirestoreError(error, OperationType.LIST, path);
      }
    );
    return () => unsub();
  }, [authReady, user]);

  // Subscribe to Per-Account Listening History (users/{uid}/history)
  useEffect(() => {
    if (!authReady || !user) {
      setListeningHistory([]);
      return;
    }

    const path = `users/${user.uid}/history`;
    const q = query(collection(db, path), orderBy('lastPlayedAt', 'desc'), limit(30));
    const unsub = onSnapshot(
      q,
      (snapshot) => {
        const list: UserHistoryItem[] = snapshot.docs.map((d) => {
          const raw = d.data() as Omit<UserHistoryItem, 'id'>;
          return {
            id: d.id,
            ...raw,
            coverUrl: cloakArtworkUrl(raw.coverUrl) || raw.coverUrl,
          };
        });
        setListeningHistory(list);
      },
      (error) => {
        handleFirestoreError(error, OperationType.LIST, path);
      }
    );
    return () => unsub();
  }, [authReady, user]);

  // Subscribe to Per-Account Followed Podcasts (users/{uid}/followedPodcasts)
  useEffect(() => {
    if (!authReady || !user) {
      return;
    }

    const path = `users/${user.uid}/followedPodcasts`;
    const q = query(collection(db, path), orderBy('followedAt', 'desc'), limit(100));
    const unsub = onSnapshot(
      q,
      (snapshot) => {
        const list: PodcastShow[] = snapshot.docs.map((d) => {
          const data = d.data() as {
            podcastId?: string;
            podcastRef?: string;
            title?: string;
            publisher?: string;
            genre?: string;
            coverUrl?: string;
            episodeCount?: number;
            country?: string;
          };
          return {
            id: data.podcastId || d.id,
            podcastRef: data.podcastRef || d.id,
            title: data.title || 'Podcast',
            publisher: data.publisher || 'Kreator Podcast',
            genre: data.genre || 'Podcast',
            coverUrl: cloakArtworkUrl(data.coverUrl) || COVER_VIRAL,
            episodeCount: typeof data.episodeCount === 'number' ? data.episodeCount : undefined,
            country: data.country || 'ID',
          };
        });
        setFollowedPodcasts(list);
        try {
          localStorage.setItem(`musicfy_followed_podcasts_${user.uid}`, JSON.stringify(list));
        } catch {}
      },
      (error) => {
        handleFirestoreError(error, OperationType.LIST, path);
      }
    );
    return () => unsub();
  }, [authReady, user]);

  // Subscribe to User's Private Playlists + Collaborative Playlists when authenticated
  useEffect(() => {
    if (!authReady || !user) {
      setPlaylists([]);
      return;
    }

    let ownedList: CollaborativePlaylist[] = [];
    let collabList: CollaborativePlaylist[] = [];

    const mergeAndPublish = () => {
      const mergedMap = new Map<string, CollaborativePlaylist>();
      for (const p of ownedList) mergedMap.set(p.id, p);
      for (const p of collabList) {
        if (!mergedMap.has(p.id)) mergedMap.set(p.id, p);
      }
      const combined = Array.from(mergedMap.values());
      setPlaylists(combined);
      setActivePlaylistId((prev) => {
        if (prev && mergedMap.has(prev)) return prev;
        return combined.length > 0 ? combined[0].id : null;
      });
    };

    const qOwned = query(collection(db, 'playlists'), where('ownerId', '==', user.uid));
    const qCollab = query(collection(db, 'playlists'), where('isCollaborative', '==', true));

    const unsubOwned = onSnapshot(
      qOwned,
      (snapshot) => {
        ownedList = snapshot.docs.map((d) => ({
          id: d.id,
          ...(d.data() as Omit<CollaborativePlaylist, 'id'>),
        }));
        mergeAndPublish();
      },
      (error) => {
        handleFirestoreError(error, OperationType.LIST, 'playlists');
      }
    );

    const unsubCollab = onSnapshot(
      qCollab,
      (snapshot) => {
        collabList = snapshot.docs.map((d) => ({
          id: d.id,
          ...(d.data() as Omit<CollaborativePlaylist, 'id'>),
        }));
        mergeAndPublish();
      },
      (error) => {
        handleFirestoreError(error, OperationType.LIST, 'playlists');
      }
    );

    return () => {
      unsubOwned();
      unsubCollab();
    };
  }, [authReady, user]);

  // Subscribe to user's saved AI tracks
  useEffect(() => {
    if (!authReady || !user) {
      setSavedAiTracks([]);
      return;
    }

    const q = query(collection(db, 'aiTracks'), where('ownerId', '==', user.uid));
    const unsub = onSnapshot(
      q,
      (snapshot) => {
        const list: AiComposedTrack[] = snapshot.docs.map((d) => ({
          id: d.id,
          ...(d.data() as Omit<AiComposedTrack, 'id'>),
        }));
        setSavedAiTracks(list);
      },
      (error) => {
        handleFirestoreError(error, OperationType.LIST, 'aiTracks');
      }
    );
    return () => unsub();
  }, [authReady, user]);

  // Subscribe to published musician uploads (public catalog)
  useEffect(() => {
    const q = query(collection(db, 'musicianTracks'), where('isPublished', '==', true), limit(50));
    const unsub = onSnapshot(
      q,
      (snapshot) => {
        const list: MusicianTrack[] = snapshot.docs.map((d) => ({
          id: d.id,
          ...(d.data() as Omit<MusicianTrack, 'id'>),
        }));
        list.sort((a, b) => {
          const tA = (a.createdAt as { seconds?: number } | undefined)?.seconds ?? 0;
          const tB = (b.createdAt as { seconds?: number } | undefined)?.seconds ?? 0;
          return tB - tA;
        });
        setPublishedMusicianTracks(list);
      },
      (error) => {
        handleFirestoreError(error, OperationType.LIST, 'musicianTracks');
      }
    );
    return () => unsub();
  }, []);

  // Subscribe to signed-in musician's own uploads (including drafts)
  useEffect(() => {
    if (!authReady || !user) {
      setMyMusicianTracks([]);
      return;
    }

    const q = query(collection(db, 'musicianTracks'), where('ownerId', '==', user.uid), limit(50));
    const unsub = onSnapshot(
      q,
      (snapshot) => {
        const list: MusicianTrack[] = snapshot.docs.map((d) => ({
          id: d.id,
          ...(d.data() as Omit<MusicianTrack, 'id'>),
        }));
        list.sort((a, b) => {
          const tA = (a.createdAt as { seconds?: number } | undefined)?.seconds ?? 0;
          const tB = (b.createdAt as { seconds?: number } | undefined)?.seconds ?? 0;
          return tB - tA;
        });
        setMyMusicianTracks(list);
      },
      (error) => {
        handleFirestoreError(error, OperationType.LIST, 'musicianTracks');
      }
    );
    return () => unsub();
  }, [authReady, user]);

  // Subscribe to active playlist members & tracks in real time
  const activePlaylistRecord = useMemo(
    () => playlists.find((p) => p.id === activePlaylistId) ?? null,
    [playlists, activePlaylistId]
  );

  useEffect(() => {
    if (!authReady || !user || !activePlaylistId || !activePlaylistRecord) {
      setActiveMembers([]);
      setActivePlaylistTracks([]);
      return;
    }

    const isOwner = activePlaylistRecord.ownerId === user.uid;
    const handleSubcollectionError = (error: unknown, path: string) => {
      const code = (error as { code?: string } | null)?.code;
      if (code === 'permission-denied' && !isOwner) {
        setActiveMembers([]);
        setActivePlaylistTracks([]);
        return;
      }
      handleFirestoreError(error, OperationType.LIST, path);
    };

    const membersPath = `playlists/${activePlaylistId}/members`;
    const unsubMembers = onSnapshot(
      collection(db, membersPath),
      (snap) => {
        const members = snap.docs.map((d) => d.data() as PlaylistMember);
        setActiveMembers(members);
      },
      (error) => handleSubcollectionError(error, membersPath)
    );

    const tracksPath = `playlists/${activePlaylistId}/tracks`;
    const unsubTracks = onSnapshot(
      collection(db, tracksPath),
      (snap) => {
        const items = snap.docs.map((d) => {
          const raw = d.data() as Omit<PlaylistTrackItem, 'id'>;
          return {
            id: d.id,
            ...raw,
            source: (raw.source === 'musicfy_ai' ? 'musicfy_ai' : 'musicfy_catalog') as MusicSource,
            coverUrl: cloakArtworkUrl(raw.coverUrl) || raw.coverUrl,
          };
        });
        setActivePlaylistTracks(items);
      },
      (error) => handleSubcollectionError(error, tracksPath)
    );

    return () => {
      unsubMembers();
      unsubTracks();
    };
  }, [authReady, user, activePlaylistId, activePlaylistRecord]);

  // Handle ?playlist=<id> shared URL auto-join
  const joinPlaylistByCodeOrId = useCallback(
    async (codeOrId: string) => {
      if (!user) return;
      const clean = codeOrId.trim();
      let targetPlaylistId: string | null = null;

      // Try direct ID lookup first
      try {
        const directSnap = await getDoc(doc(db, 'playlists', clean));
        if (directSnap.exists()) {
          const data = directSnap.data() as { isCollaborative?: boolean; ownerId?: string };
          if (!data.isCollaborative && data.ownerId !== user.uid) {
            throw new Error('Daftar putar ini bersifat pribadi dan tidak dapat diakses akun lain.');
          }
          targetPlaylistId = directSnap.id;
        }
      } catch (err) {
        if (err instanceof Error && err.message.includes('pribadi')) {
          throw err;
        }
        // fallback to shareCode query
      }

      if (!targetPlaylistId) {
        const q = query(
          collection(db, 'playlists'),
          where('isCollaborative', '==', true),
          where('shareCode', '==', clean.toUpperCase())
        );
        const snap = await getDocs(q);
        if (!snap.empty) {
          targetPlaylistId = snap.docs[0].id;
        }
      }

      if (!targetPlaylistId) {
        throw new Error('Daftar putar kolaboratif tidak ditemukan atau sedang diatur Pribadi.');
      }

      // Join member subcollection if not already joined
      const memberRef = doc(db, 'playlists', targetPlaylistId, 'members', user.uid);
      const memberSnap = await getDoc(memberRef);
      if (!memberSnap.exists()) {
        await setDoc(memberRef, {
          uid: user.uid,
          displayName: (user.displayName || 'Teman Musicfy').slice(0, 100),
          photoURL: (user.photoURL || '').slice(0, 500),
          role: 'editor',
          joinedAt: serverTimestamp(),
        });
      }

      setActivePlaylistId(targetPlaylistId);
      setActiveTab('collab');
    },
    [user]
  );

  useEffect(() => {
    if (!authReady || !user) return;
    const params = new URLSearchParams(window.location.search);
    const sharedId = params.get('playlist');
    if (sharedId) {
      joinPlaylistByCodeOrId(sharedId)
        .then(() => {
          showToast('Berhasil bergabung ke daftar putar kolaboratif!');
          window.history.replaceState({}, '', window.location.pathname);
        })
        .catch(() => {
          // ignore invalid link
        });
    }
  }, [authReady, user, joinPlaylistByCodeOrId, showToast]);

  // Keep refs synchronized for async YouTube player event callbacks
  useEffect(() => {
    activeTrackRef.current = currentTrack;
  }, [currentTrack]);

  useEffect(() => {
    repeatModeRef.current = repeatMode;
  }, [repeatMode]);

  useEffect(() => {
    queueRef.current = queue;
  }, [queue]);

  useEffect(() => {
    karaokeModeRef.current = karaokeMode;
    audioVocalRemover.setEnabled(karaokeMode);
  }, [karaokeMode]);

  const applyExactOutputVolume = useCallback((engine?: 'stream' | 'audio') => {
    const targetVol = mutedRef.current ? 0 : volumeRef.current;
    if (!engine || engine === 'audio') {
      if (audioRef.current) {
        audioRef.current.volume = Math.max(0, Math.min(1, targetVol));
      }
    }
    if (!engine || engine === 'stream') {
      if (ytReadyRef.current && ytPlayerRef.current) {
        try {
          if (mutedRef.current) {
            ytPlayerRef.current.mute();
          } else {
            ytPlayerRef.current.unMute();
          }
          const targetPct = Math.round(Math.max(0, Math.min(1, targetVol)) * 100);
          ytPlayerRef.current.setVolume(targetPct);
        } catch {
          // ignore
        }
      }
    }
  }, []);

  const clearBgRetryTimer = useCallback(() => {
    if (bgRetryTimerRef.current !== null) {
      window.clearTimeout(bgRetryTimerRef.current);
      bgRetryTimerRef.current = null;
    }
  }, []);

  const cancelAudioFadeIn = useCallback(() => {
    if (fadeInRafRef.current !== null) {
      cancelAnimationFrame(fadeInRafRef.current);
      fadeInRafRef.current = null;
    }
    if (fadeInTimerRef.current !== null) {
      window.clearInterval(fadeInTimerRef.current);
      fadeInTimerRef.current = null;
    }
  }, []);

  const triggerAudioFadeIn = useCallback(
    (engine: 'stream' | 'audio') => {
      cancelAudioFadeIn();
      const targetVol = mutedRef.current ? 0 : volumeRef.current;
      if (targetVol <= 0.02 || document.visibilityState === 'hidden') {
        applyExactOutputVolume(engine);
        return;
      }

      const startTime = performance.now();
      const durationMs = 220;
      const startRatio = 0.7;

      const applyLevel = (v: number) => {
        if (engine === 'audio' && audioRef.current) {
          audioRef.current.volume = Math.max(0, Math.min(1, v));
        } else if (engine === 'stream' && ytReadyRef.current && ytPlayerRef.current) {
          try {
            ytPlayerRef.current.unMute();
            ytPlayerRef.current.setVolume(Math.round(Math.max(0, Math.min(1, v)) * 100));
          } catch {
            // ignore
          }
        }
      };

      applyLevel(targetVol * startRatio);

      fadeInTimerRef.current = window.setInterval(() => {
        if (activeEngineRef.current !== engine) {
          cancelAudioFadeIn();
          return;
        }
        if (document.visibilityState === 'hidden' || mutedRef.current) {
          cancelAudioFadeIn();
          applyExactOutputVolume(engine);
          return;
        }
        const progress = Math.min(1, (performance.now() - startTime) / durationMs);
        const eased = 1 - Math.pow(1 - progress, 2);
        const currentTarget = mutedRef.current ? 0 : volumeRef.current;
        const level = currentTarget * (startRatio + (1 - startRatio) * eased);
        applyLevel(level);
        if (progress >= 1) {
          cancelAudioFadeIn();
          applyExactOutputVolume(engine);
        }
      }, 24);
    },
    [cancelAudioFadeIn, applyExactOutputVolume]
  );

  // Silent bridge used ONLY during async track switching in background so the OS does not drop the audio session.
  // Always stopped once the primary audio/stream player starts so two streams never duck each other's volume.
  const startBgKeepAlive = useCallback(() => {
    if (isIosBrowser) return;
    const keepAudio = bgKeepAliveRef.current;
    if (!keepAudio) return;
    if (!bgKeepAliveBlobUrlRef.current) {
      bgKeepAliveBlobUrlRef.current = URL.createObjectURL(createSilentKeepAliveWavBlob());
    }
    if (keepAudio.src !== bgKeepAliveBlobUrlRef.current) {
      keepAudio.src = bgKeepAliveBlobUrlRef.current;
    }
    keepAudio.loop = true;
    keepAudio.volume = isNativeAndroidApk() ? 0.02 : 1.0;
    if (keepAudio.paused) {
      void keepAudio.play().catch(() => {});
    }
  }, [isIosBrowser]);

  const stopBgKeepAlive = useCallback(() => {
    const keepAudio = bgKeepAliveRef.current;
    if (keepAudio && !keepAudio.paused) {
      keepAudio.pause();
    }
  }, []);

  const clearPodcastFallbackWatchdog = useCallback(() => {
    if (podcastStallTimerRef.current !== null) {
      window.clearTimeout(podcastStallTimerRef.current);
      podcastStallTimerRef.current = null;
    }
    if (podcastFallbackAbortRef.current) {
      podcastFallbackAbortRef.current.abort();
      podcastFallbackAbortRef.current = null;
    }
  }, []);

  const clearStreamStartWatchdog = useCallback(() => {
    if (streamStartWatchdogRef.current !== null) {
      window.clearTimeout(streamStartWatchdogRef.current);
      streamStartWatchdogRef.current = null;
    }
  }, []);

  const unlockAudioGesture = useCallback(() => {
    const audio = audioRef.current;
    if (!audio) return;
    if (!audio.src || audio.paused) {
      try {
        if (!bgKeepAliveBlobUrlRef.current) {
          bgKeepAliveBlobUrlRef.current = URL.createObjectURL(createSilentKeepAliveWavBlob());
        }
        if (!audio.src) {
          audio.src = bgKeepAliveBlobUrlRef.current;
          audio.volume = 0;
          void audio.play().then(() => {
            if (audio.src === bgKeepAliveBlobUrlRef.current) {
              audio.pause();
            }
          }).catch(() => {});
        }
      } catch {
        // ignore unlock errors
      }
    }
  }, []);

  // --- Hybrid Audio + Full-Song YouTube Engine & Background Playback ---
  const playHtmlAudioFallback = useCallback(
    async (
      track: Track,
      autoPlay: boolean,
      streamOverride?: string | null,
      seekToSec = 0,
      reqIdOverride?: number
    ) => {
      const audio = audioRef.current;
      if (!audio) return;
      const reqId = reqIdOverride ?? playRequestIdRef.current;

      clearPodcastFallbackWatchdog();
      clearStreamStartWatchdog();
      activeEngineRef.current = 'audio';
      setActiveEngine('audio');
      stopBgKeepAlive();
      try {
        ytPlayerRef.current?.pauseVideo();
      } catch {
        // ignore if YT player is still booting
      }

      const isPodcastTrack = Boolean(
        track.streamUrl?.startsWith('/api/podcast/stream?') || track.sourceUrl === '#podcast'
      );
      const isMusicianTrack = Boolean(
        track.streamUrl?.startsWith('/api/musician/stream/') || track.sourceUrl === '#musician-upload'
      );

      // Attach Web Audio Vocal Remover ONLY when Karaoke Mode is enabled and NOT a podcast stream
      if (karaokeModeRef.current && !isPodcastTrack) {
        audioVocalRemover.attach(audio);
        audioVocalRemover.setEnabled(true);
      } else {
        audioVocalRemover.setEnabled(false);
        audioVocalRemover.resumeIfNeeded();
      }

      if (activeBlobUrlRef.current) {
        URL.revokeObjectURL(activeBlobUrlRef.current);
        activeBlobUrlRef.current = null;
      }

      let blob: Blob | null = null;
      const shouldCheckSavedOffline =
        offlineMode || (typeof navigator !== 'undefined' && !navigator.onLine && offlineIdSet.has(track.id));
      if (shouldCheckSavedOffline || isPodcastTrack || isMusicianTrack || track.source === 'musicfy_ai') {
        if (shouldCheckSavedOffline || offlineIdSet.has(track.id)) {
          const offlineRec = await getOfflineTrack(track.id, activeUserUidRef.current);
          if (offlineRec) {
            const rawType = (offlineRec.audioBlob.type || '').toLowerCase();
            const isLegacyPoisonedSynth =
              track.source !== 'musicfy_ai' &&
              !isPodcastTrack &&
              !isMusicianTrack &&
              !offlineRec.track.streamUrl &&
              rawType === 'audio/wav';
            const isLegacyPreviewBlob =
              track.source !== 'musicfy_ai' &&
              !isPodcastTrack &&
              !isMusicianTrack &&
              (rawType.includes('m4p') ||
                ((track.durationSec || 0) >= 90 && offlineRec.audioBlob.size < 1_300_000));
            if (!isLegacyPoisonedSynth && !isLegacyPreviewBlob) {
              blob = offlineRec.audioBlob;
            }
          }
        }
      }

      if (playRequestIdRef.current !== reqId) return;

      // Never use 30-second iTunes previewUrl for catalog playback (online OR offline without blob);
      // allow direct HTML streams only for Podcasts, Musician uploads, Studio AI, or full-length resolved direct audio URLs.
      const allowHtmlStream =
        isPodcastTrack ||
        isMusicianTrack ||
        track.source === 'musicfy_ai' ||
        Boolean(streamOverride);
      const streamUrl = allowHtmlStream
        ? cloakAudioUrl(streamOverride ?? track.streamUrl ?? null)
        : null;

      audio.pause();
      if (blob) {
        const url = URL.createObjectURL(blob);
        activeBlobUrlRef.current = url;
        audio.crossOrigin = 'anonymous';
        audio.src = url;
        audio.load();
      } else if (streamUrl) {
        if (!karaokeModeRef.current || isPodcastTrack) {
          audio.removeAttribute('crossorigin');
        } else {
          audio.crossOrigin = 'anonymous';
        }
        audio.src = streamUrl;
        audio.load();
      } else if (track.source === 'musicfy_ai') {
        const synthBlob = renderTrackWavBlob(track, quality);
        const url = URL.createObjectURL(synthBlob);
        activeBlobUrlRef.current = url;
        audio.crossOrigin = 'anonymous';
        audio.src = url;
        audio.load();
      } else {
        setTrackLoading(false);
        setIsPlaying(false);
        showToast(
          offlineMode
            ? `Lagu "${track.title}" belum tersimpan penuh untuk Mode Offline. Nonaktifkan Mode Offline untuk memutar versi penuh.`
            : `Audio penuh "${track.title}" belum tersedia. Coba putar ulang.`
        );
        return;
      }

      audio.volume = mutedRef.current ? 0 : volumeRef.current;
      if (seekToSec > 0) {
        const applySeek = () => {
          if (audio.duration && Number.isFinite(audio.duration)) {
            audio.currentTime = Math.min(seekToSec, Math.max(0, audio.duration - 1));
          }
        };
        if (audio.readyState >= 1) applySeek();
        else audio.addEventListener('loadedmetadata', applySeek, { once: true });
      }
      setTrackLoading(Boolean(autoPlay && streamUrl && !blob));

      // If a podcast <audio src> stream stalls at 0:00 (common when Android system MediaPlayer
      // bypasses preview/proxy cookies or pauses range reads), transparently recover via
      // same-origin chunked fetch() -> local Blob playback.
      if (autoPlay && streamUrl && !blob && isPodcastTrack) {
        podcastStallTimerRef.current = window.setTimeout(() => {
          podcastStallTimerRef.current = null;
          const el = audioRef.current;
          if (
            !el ||
            playRequestIdRef.current !== reqId ||
            activeEngineRef.current !== 'audio' ||
            userPausedRef.current
          ) {
            return;
          }
          if (el.currentTime >= 0.15 && el.readyState >= 2) {
            return;
          }

          const abortCtrl = new AbortController();
          podcastFallbackAbortRef.current = abortCtrl;
          setTrackLoading(true);
          void fetchAudioBlobChunked(streamUrl, {
            maxTotalBytes: 42 * 1024 * 1024,
            signal: abortCtrl.signal,
          })
            .then(async (fetchedBlob) => {
              if (
                abortCtrl.signal.aborted ||
                playRequestIdRef.current !== reqId ||
                activeEngineRef.current !== 'audio' ||
                userPausedRef.current ||
                !audioRef.current
              ) {
                return;
              }
              if (audioRef.current.currentTime >= 0.25 && !audioRef.current.paused) {
                setTrackLoading(false);
                return;
              }
              if (!fetchedBlob) {
                setTrackLoading(false);
                setIsPlaying(false);
                showToast(`Episode "${track.title}" belum dapat diputar dari penyedia audio.`);
                return;
              }
              if (activeBlobUrlRef.current) {
                URL.revokeObjectURL(activeBlobUrlRef.current);
              }
              const blobUrl = URL.createObjectURL(fetchedBlob);
              activeBlobUrlRef.current = blobUrl;
              const targetEl = audioRef.current;
              targetEl.pause();
              targetEl.crossOrigin = 'anonymous';
              targetEl.src = blobUrl;
              targetEl.load();
              targetEl.volume = mutedRef.current ? 0 : volumeRef.current;
              try {
                await targetEl.play();
                setTrackLoading(false);
                setIsPlaying(true);
                applyExactOutputVolume('audio');
              } catch {
                setTrackLoading(false);
                setIsPlaying(false);
              }
            })
            .catch(() => {
              if (!abortCtrl.signal.aborted && playRequestIdRef.current === reqId) {
                setTrackLoading(false);
              }
            });
        }, 4500);
      }

      if (autoPlay) {
        userPausedRef.current = false;
        pausedByBackgroundRef.current = false;
        try {
          await audio.play();
          if (playRequestIdRef.current !== reqId) return;
          setIsPlaying(true);
          if (audio.readyState >= 2 || blob || !streamUrl) {
            setTrackLoading(false);
          }
          if (needsAudioFadeInRef.current && document.visibilityState === 'visible') {
            needsAudioFadeInRef.current = false;
            triggerAudioFadeIn('audio');
          } else {
            needsAudioFadeInRef.current = false;
            applyExactOutputVolume('audio');
          }
        } catch {
          if (playRequestIdRef.current === reqId) {
            const fb = directStreamFallbackRef.current;
            if (fb && fb.reqId === reqId && fb.trackId === track.id) {
              directStreamFallbackRef.current = null;
              fb.fallbackToIframe(seekToSec);
              return;
            }
            setTrackLoading(false);
            setIsPlaying(false);
          }
        }
      } else {
        setTrackLoading(false);
      }
    },
    [
      offlineMode,
      offlineIdSet,
      quality,
      triggerAudioFadeIn,
      stopBgKeepAlive,
      applyExactOutputVolume,
      clearPodcastFallbackWatchdog,
      clearStreamStartWatchdog,
      showToast,
    ]
  );

  const armStreamStartWatchdog = useCallback(
    (reqId: number) => {
      clearStreamStartWatchdog();
      streamStartWatchdogRef.current = window.setTimeout(() => {
        streamStartWatchdogRef.current = null;
        if (
          playRequestIdRef.current !== reqId ||
          activeEngineRef.current !== 'stream' ||
          userPausedRef.current ||
          videoClipOpenRef.current ||
          !ytReadyRef.current ||
          !ytPlayerRef.current
        ) {
          return;
        }
        let st = -1;
        let tNow = 0;
        try {
          st = ytPlayerRef.current.getPlayerState?.() ?? -1;
          tNow = ytPlayerRef.current.getCurrentTime?.() ?? 0;
        } catch {
          return;
        }
        if (st === 1 || st === 3 || (Number.isFinite(tNow) && tNow >= 0.35)) {
          return;
        }
        if (st === 5 || st === -1) {
          try {
            applyExactOutputVolume('stream');
            ytPlayerRef.current.playVideo?.();
          } catch {
            // ignore
          }
          streamStartWatchdogRef.current = window.setTimeout(() => {
            streamStartWatchdogRef.current = null;
            if (
              playRequestIdRef.current !== reqId ||
              activeEngineRef.current !== 'stream' ||
              userPausedRef.current ||
              videoClipOpenRef.current ||
              !ytReadyRef.current ||
              !ytPlayerRef.current
            ) {
              return;
            }
            try {
              const st2 = ytPlayerRef.current.getPlayerState?.() ?? -1;
              const t2 = ytPlayerRef.current.getCurrentTime?.() ?? 0;
              if (st2 !== 1 && st2 !== 3 && (!Number.isFinite(t2) || t2 < 0.35)) {
                setTrackLoading(false);
                setIsPlaying(false);
                showToast('Ketuk tombol Putar (▶) untuk memulai pemutaran lagu penuh.');
              }
            } catch {
              // ignore
            }
          }, 3500);
        }
      }, 6000);
    },
    [clearStreamStartWatchdog, applyExactOutputVolume, showToast]
  );

  const ensureStreamPlayerReady = useCallback((): Promise<boolean> => {
    if (ytReadyRef.current && ytPlayerRef.current) {
      return Promise.resolve(true);
    }
    if (ytInitPromiseRef.current) {
      return ytInitPromiseRef.current;
    }

    const initPromise = (async () => {
      try {
        const YT = await loadYouTubeIframeApi();
        if (!isAppMountedRef.current || !ytContainerRef.current) {
          return false;
        }
        if (ytReadyRef.current && ytPlayerRef.current) {
          return true;
        }

        if (ytPlayerRef.current) {
          try {
            ytPlayerRef.current.destroy?.();
          } catch {
            // ignore
          }
          ytPlayerRef.current = null;
          ytReadyRef.current = false;
        }

        ytContainerRef.current.innerHTML = '';
        const mountNode = document.createElement('div');
        mountNode.className = 'w-full h-full';
        ytContainerRef.current.appendChild(mountNode);

        const initialStreamId = decodeMediaRef(TRACKS[0].mediaRef) || '';
        let createdPlayer: YTPlayerInstance | null = null;

        const readyResult = await new Promise<boolean>((resolveReady) => {
          let settled = false;
          const finishReady = (ok: boolean) => {
            if (settled) return;
            settled = true;
            window.clearTimeout(readyGuardTimer);
            resolveReady(ok);
          };

          const readyGuardTimer = window.setTimeout(() => {
            if (!ytReadyRef.current) {
              finishReady(false);
            }
          }, 15000);

          const isLocalAppHost =
            window.location.protocol === 'capacitor:' ||
            window.location.hostname === 'localhost' ||
            window.location.hostname === '127.0.0.1';
          const player = new YT.Player(mountNode, {
            width: 240,
            height: 135,
            videoId: initialStreamId,
            playerVars: {
              autoplay: 0,
              controls: 0,
              disablekb: 1,
              fs: 0,
              modestbranding: 1,
              playsinline: 1,
              rel: 0,
              ...(isLocalAppHost
                ? { widget_referrer: 'https://riandiahmad11-sudo.github.io/Musicfy/' }
                : { origin: window.location.origin }),
            },
            events: {
              onReady: (ev) => {
                if (!isAppMountedRef.current) {
                  try {
                    ev.target?.destroy?.();
                  } catch {
                    // ignore
                  }
                  finishReady(false);
                  return;
                }
                ytReadyRef.current = true;
                try {
                  const iframe = ev.target.getIframe?.();
                  if (iframe) {
                    iframe.setAttribute('allow', 'autoplay; encrypted-media; picture-in-picture; fullscreen');
                    iframe.setAttribute('playsinline', '1');
                    iframe.setAttribute('referrerpolicy', 'strict-origin-when-cross-origin');
                  }
                } catch {
                  // ignore
                }
                applyExactOutputVolume('stream');

                const pending = pendingYtRef.current;
                if (pending && pending.reqId === playRequestIdRef.current) {
                  pendingYtRef.current = null;
                  const decodedPendingId = decodeMediaRef(pending.ref);
                  const startPos = Math.max(0, pending.startAtSec ?? 0);
                  if (decodedPendingId) {
                    currentYtVideoIdRef.current = pending.ref;
                    try {
                      if (pending.autoPlay) {
                        ev.target.loadVideoById?.(decodedPendingId, startPos);
                        armStreamStartWatchdog(pending.reqId);
                      } else {
                        ev.target.cueVideoById?.(decodedPendingId, startPos);
                      }
                    } catch {
                      // ignore
                    }
                  }
                }
                finishReady(true);
              },
              onStateChange: (ev) => {
                if (!isAppMountedRef.current) return;
                if (activeEngineRef.current !== 'stream') return;
                if (!currentYtVideoIdRef.current) return;
                const state = ev.data;
                if (state === 1) {
                  // Ignore stale PLAYING event from a previous video while switching tracks
                  const expectedVid = decodeMediaRef(currentYtVideoIdRef.current);
                  let activeVid = '';
                  try {
                    const vd = (ev.target as unknown as { getVideoData?: () => { video_id?: string } }).getVideoData?.();
                    if (vd && typeof vd.video_id === 'string') activeVid = vd.video_id;
                  } catch {
                    // ignore
                  }
                  if (expectedVid && activeVid && activeVid !== expectedVid) {
                    return;
                  }
                  clearStreamStartWatchdog();
                  cuedRetryCountRef.current = 0;
                  streamConfirmedPlayingRef.current = true;
                  streamEarlyEndRetryRef.current = 0;
                  stopBgKeepAlive();
                  clearBgRetryTimer();
                  pausedByBackgroundRef.current = false;
                  bgResumeAttemptsRef.current = 0;
                  setIsPlaying(true);
                  setTrackLoading(false);
                  if (needsAudioFadeInRef.current && document.visibilityState === 'visible') {
                    needsAudioFadeInRef.current = false;
                    triggerAudioFadeIn('stream');
                  } else {
                    needsAudioFadeInRef.current = false;
                    applyExactOutputVolume('stream');
                  }
                  if (
                    pendingResumeSeekRef.current &&
                    activeTrackRef.current?.id === pendingResumeSeekRef.current.trackId
                  ) {
                    const resumeTarget = pendingResumeSeekRef.current.sec;
                    pendingResumeSeekRef.current = null;
                    if (resumeTarget > 1) {
                      try {
                        ev.target.seekTo?.(resumeTarget, true);
                      } catch {
                        // ignore
                      }
                      setCurrentTime(resumeTarget);
                      currentTimeRef.current = resumeTarget;
                      playbackAnchorRef.current = {
                        engineTime: resumeTarget,
                        perfMs: performance.now(),
                      };
                    }
                  }
                  try {
                    const tNow = ev.target.getCurrentTime?.() ?? 0;
                    playbackAnchorRef.current = {
                      engineTime: Number.isFinite(tNow) ? tNow : 0,
                      perfMs: performance.now(),
                    };
                    const realDur = ev.target.getDuration?.() ?? 0;
                    if (Number.isFinite(realDur) && realDur > 15) {
                      setDuration(Math.round(realDur));
                    }
                  } catch {
                    // ignore
                  }
                } else if (state === 2) {
                  clearStreamStartWatchdog();
                  const sinceLoadMs = performance.now() - streamLoadAtMsRef.current;
                  // Ignore brief involuntary start-bounce pauses while loading a new track
                  if (
                    !userPausedRef.current &&
                    !videoClipOpenRef.current &&
                    document.visibilityState === 'visible' &&
                    sinceLoadMs < 2500 &&
                    cuedRetryCountRef.current < 2
                  ) {
                    cuedRetryCountRef.current += 1;
                    window.setTimeout(() => {
                      if (
                        activeEngineRef.current === 'stream' &&
                        !userPausedRef.current &&
                        !videoClipOpenRef.current &&
                        ytReadyRef.current &&
                        ytPlayerRef.current
                      ) {
                        try {
                          applyExactOutputVolume('stream');
                          ytPlayerRef.current.playVideo?.();
                        } catch {
                          // ignore
                        }
                      }
                    }, 180);
                    return;
                  }
                  const maxAttempts = isNativeAndroidApk() ? 60 : 5;
                  if (document.visibilityState === 'hidden' && !userPausedRef.current && !videoClipOpenRef.current) {
                    pausedByBackgroundRef.current = true;
                    if (bgResumeAttemptsRef.current < maxAttempts) {
                      const attempt = bgResumeAttemptsRef.current;
                      bgResumeAttemptsRef.current += 1;
                      const delays = [120, 350, 750, 1400, 2200];
                      clearBgRetryTimer();
                      bgRetryTimerRef.current = window.setTimeout(() => {
                        bgRetryTimerRef.current = null;
                        if (
                          activeEngineRef.current === 'stream' &&
                          !userPausedRef.current &&
                          !videoClipOpenRef.current &&
                          ytReadyRef.current &&
                          ytPlayerRef.current
                        ) {
                          try {
                            applyExactOutputVolume('stream');
                            ytPlayerRef.current.playVideo?.();
                          } catch {
                            // ignore
                          }
                        }
                      }, delays[attempt] ?? 2000);
                      return;
                    }
                  }
                  setIsPlaying(false);
                  setTrackLoading(false);
                  stopBgKeepAlive();
                } else if (state === 3) {
                  setTrackLoading(true);
                } else if (state === 5) {
                  if (
                    !userPausedRef.current &&
                    isPlayingRef.current &&
                    !videoClipOpenRef.current &&
                    cuedRetryCountRef.current < 3
                  ) {
                    cuedRetryCountRef.current += 1;
                    window.setTimeout(() => {
                      if (
                        activeEngineRef.current === 'stream' &&
                        !userPausedRef.current &&
                        isPlayingRef.current &&
                        !videoClipOpenRef.current &&
                        ytReadyRef.current &&
                        ytPlayerRef.current
                      ) {
                        try {
                          applyExactOutputVolume('stream');
                          ytPlayerRef.current.playVideo?.();
                        } catch {
                          // ignore
                        }
                      }
                    }, 180);
                  }
                } else if (state === 0) {
                  clearStreamStartWatchdog();
                  const nowMs = performance.now();
                  // Ignore stale ENDED event from the previous track immediately after track switch
                  if (!streamConfirmedPlayingRef.current || nowMs - streamLoadAtMsRef.current < 2800) {
                    return;
                  }
                  const expectedVid = decodeMediaRef(currentYtVideoIdRef.current);
                  let activeVid = '';
                  let realDur = 0;
                  let curPos = 0;
                  try {
                    const vd = (ev.target as unknown as { getVideoData?: () => { video_id?: string } }).getVideoData?.();
                    if (vd && typeof vd.video_id === 'string') activeVid = vd.video_id;
                    realDur = ev.target.getDuration?.() ?? 0;
                    curPos = ev.target.getCurrentTime?.() ?? 0;
                  } catch {
                    return;
                  }
                  if (expectedVid && activeVid && activeVid !== expectedVid) {
                    return;
                  }
                  if (!Number.isFinite(realDur) || realDur <= 10 || curPos < 2) {
                    return;
                  }
                  // If the stream stopped abnormally early before finishing, retry/resume at curPos once instead of skipping
                  const endThreshold = Math.max(realDur - 8, realDur * 0.92);
                  if (curPos < endThreshold) {
                    if (streamEarlyEndRetryRef.current < 1 && !userPausedRef.current) {
                      streamEarlyEndRetryRef.current += 1;
                      try {
                        ev.target.seekTo?.(curPos, true);
                        applyExactOutputVolume('stream');
                        ev.target.playVideo?.();
                      } catch {
                        // ignore
                      }
                    }
                    return;
                  }
                  setTrackLoading(false);
                  const rMode = repeatModeRef.current;
                  if (rMode === 'one') {
                    lastSeekAtMsRef.current = nowMs;
                    try {
                      ev.target.seekTo?.(0, true);
                      ev.target.playVideo?.();
                    } catch {
                      // ignore
                    }
                  } else if (rMode === 'playlist') {
                    handleNextRef.current();
                  } else {
                    const q = queueRef.current;
                    const idx = q.findIndex((t) => t.id === activeTrackRef.current?.id);
                    if (idx >= 0 && idx + 1 < q.length) {
                      handleNextRef.current();
                    } else {
                      setIsPlaying(false);
                    }
                  }
                }
              },
              onError: async (ev) => {
                if (!isAppMountedRef.current) return;
                if (activeEngineRef.current !== 'stream') return;
                clearStreamStartWatchdog();
                const trk = activeTrackRef.current;
                const reqId = playRequestIdRef.current;
                if (!trk) {
                  setTrackLoading(false);
                  setIsPlaying(false);
                  return;
                }

                const errCode = Number(ev?.data ?? 0);
                const resumeAt = Math.max(0, Math.floor(currentTimeRef.current || 0));
                const failedRef =
                  currentYtVideoIdRef.current ||
                  resolvedYtCacheRef.current[trk.id]?.ref ||
                  trk.mediaRef;

                // Retry the SAME video from resumeAt once on transient mid-song HTML5 playback errors (code 5)
                if (errCode === 5 && resumeAt > 3 && failedRef) {
                  const retryKey = `${trk.id}::${failedRef}`;
                  const used = streamMidErrorRetryRef.current[retryKey] ?? 0;
                  const decodedSame = decodeMediaRef(failedRef);
                  if (used < 1 && decodedSame && ytPlayerRef.current) {
                    streamMidErrorRetryRef.current[retryKey] = used + 1;
                    pendingResumeSeekRef.current = { trackId: trk.id, sec: resumeAt };
                    streamConfirmedPlayingRef.current = false;
                    streamLoadAtMsRef.current = performance.now();
                    try {
                      ytPlayerRef.current.loadVideoById?.(decodedSame, resumeAt);
                      armStreamStartWatchdog(reqId);
                      return;
                    } catch {
                      // fall through to alternate candidate
                    }
                  }
                }

                if (!failedYtIdsRef.current[trk.id]) {
                  failedYtIdsRef.current[trk.id] = new Set<string>();
                }
                if (failedRef) {
                  failedYtIdsRef.current[trk.id].add(failedRef);
                }
                const failedSet = failedYtIdsRef.current[trk.id];
                const safeStartSec = resumeAt > 3 ? resumeAt : 0;

                // 1. Try next pre-resolved candidate instantaneously without losing playback position
                const cachedCands = ytCandidatesCacheRef.current[trk.id] ?? [];
                const nextCached = cachedCands.find((c) => !failedSet.has(c.ref));
                const nextCachedId = nextCached ? decodeMediaRef(nextCached.ref) : null;
                if (nextCached && nextCachedId) {
                  resolvedYtCacheRef.current[trk.id] = {
                    ref: nextCached.ref,
                    durationSec: nextCached.durationSec,
                  };
                  if (nextCached.durationSec) setDuration(nextCached.durationSec);
                  currentYtVideoIdRef.current = nextCached.ref;
                  cuedRetryCountRef.current = 0;
                  streamConfirmedPlayingRef.current = false;
                  streamEarlyEndRetryRef.current = 0;
                  streamLoadAtMsRef.current = performance.now();
                  if (safeStartSec > 0) {
                    pendingResumeSeekRef.current = { trackId: trk.id, sec: safeStartSec };
                  }
                  try {
                    ytPlayerRef.current?.loadVideoById?.(nextCachedId, safeStartSec);
                    armStreamStartWatchdog(reqId);
                  } catch {
                    // ignore
                  }
                  return;
                }

                // 2. Otherwise resolve embed-friendly lyric/audio alternatives
                if (failedSet.size < 8) {
                  setTrackLoading(true);
                  try {
                    const data = await resolveFullTrackCandidates(`${trk.title} ${trk.artist}`, {
                      durationSec: trk.durationSec,
                      skipRefs: failedSet,
                      preferAlt: true,
                    });
                    if (playRequestIdRef.current !== reqId || activeTrackRef.current?.id !== trk.id) {
                      return;
                    }
                    const freshCands = (data.candidates ?? []).filter((c) => !failedSet.has(c.ref));
                    if (freshCands.length > 0) {
                      ytCandidatesCacheRef.current[trk.id] = freshCands;
                    }
                    const nextRef =
                      freshCands[0]?.ref ||
                      (data.mediaRef && !failedSet.has(data.mediaRef) ? data.mediaRef : null);
                    const nextDur = freshCands[0]?.durationSec ?? data.durationSec ?? undefined;
                    const decodedNext = decodeMediaRef(nextRef);

                    if (nextRef && decodedNext) {
                      resolvedYtCacheRef.current[trk.id] = {
                        ref: nextRef,
                        durationSec: nextDur,
                      };
                      if (nextDur) setDuration(nextDur);
                      currentYtVideoIdRef.current = nextRef;
                      cuedRetryCountRef.current = 0;
                      streamConfirmedPlayingRef.current = false;
                      streamEarlyEndRetryRef.current = 0;
                      streamLoadAtMsRef.current = performance.now();
                      if (safeStartSec > 0) {
                        pendingResumeSeekRef.current = { trackId: trk.id, sec: safeStartSec };
                      }
                      try {
                        ytPlayerRef.current?.loadVideoById?.(decodedNext, safeStartSec);
                        armStreamStartWatchdog(reqId);
                      } catch {
                        // ignore
                      }
                      return;
                    }
                  } catch {
                    // ignore network error
                  }
                }

                // 3. Never silently fall back to 30s preview or weird synth tones on online catalog tracks
                setTrackLoading(false);
                setIsPlaying(false);
                showToast(`Audio penuh "${trk.title}" sedang dibatasi penyedia. Coba putar lagu lain.`);
              },
            },
          });
          createdPlayer = player;
          ytPlayerRef.current = player;
        });

        if (!readyResult) {
          ytReadyRef.current = false;
          const playerToDestroy = (createdPlayer ?? ytPlayerRef.current) as YTPlayerInstance | null;
          if (playerToDestroy) {
            try {
              playerToDestroy.destroy?.();
            } catch {
              // ignore
            }
          }
          ytPlayerRef.current = null;
        }
        return readyResult;
      } catch {
        ytReadyRef.current = false;
        return false;
      } finally {
        ytInitPromiseRef.current = null;
      }
    })();

    ytInitPromiseRef.current = initPromise;
    return initPromise;
  }, [
    applyExactOutputVolume,
    armStreamStartWatchdog,
    clearBgRetryTimer,
    clearStreamStartWatchdog,
    showToast,
    startBgKeepAlive,
    stopBgKeepAlive,
    triggerAudioFadeIn,
  ]);

  // Initialize primary stream player on mount for web/desktop; on Android APK boot lazily when needed
  useEffect(() => {
    isAppMountedRef.current = true;
    if (!isNativeAndroidApk()) {
      void ensureStreamPlayerReady();
    }

    return () => {
      isAppMountedRef.current = false;
      clearStreamStartWatchdog();
      try {
        ytPlayerRef.current?.destroy?.();
      } catch {
        // ignore
      }
      if (ytContainerRef.current) {
        try {
          ytContainerRef.current.innerHTML = '';
        } catch {
          // ignore
        }
      }
      ytPlayerRef.current = null;
      ytReadyRef.current = false;
      ytInitPromiseRef.current = null;
    };
  }, [ensureStreamPlayerReady, clearStreamStartWatchdog]);

  const fetchSyncedLyricsForTrack = useCallback(async (track: Track) => {
    if (!track || track.source === 'musicfy_ai') return;

    const cached = resolvedLyricsCacheRef.current[track.id];
    if (cached && cached.length > 0) {
      if (activeTrackRef.current?.id === track.id) {
        activeTrackRef.current = { ...activeTrackRef.current, lyrics: cached };
        setCurrentTrack((prev) => (prev && prev.id === track.id ? { ...prev, lyrics: cached } : prev));
      }
      return;
    }

    try {
      const data = await fetchLyricsWithFallback(track.title, track.artist, track.durationSec);
      if (data && Array.isArray(data.lines) && data.lines.length > 0) {
        resolvedLyricsCacheRef.current[track.id] = data.lines;
        if (activeTrackRef.current?.id === track.id) {
          activeTrackRef.current = { ...activeTrackRef.current, lyrics: data.lines };
          setCurrentTrack((prev) => (prev && prev.id === track.id ? { ...prev, lyrics: data.lines } : prev));
        }
      }
    } catch {
      // Keep built-in fallback lyrics if network request fails
    }
  }, []);

  useEffect(() => {
    void fetchSyncedLyricsForTrack(TRACKS[0]);
  }, [fetchSyncedLyricsForTrack]);

  const resolveKaraokeVideoId = useCallback(async (track: Track): Promise<string | null> => {
    const cached = resolvedKaraokeCacheRef.current[track.id];
    if (cached !== undefined) {
      return cached.ref;
    }
    try {
      const data = await resolveKaraokeTrackRef(`${track.title} ${track.artist}`, track.durationSec);
      const ref = data.mediaRef ?? null;
      resolvedKaraokeCacheRef.current[track.id] = {
        ref,
        durationSec: data.durationSec ?? undefined,
      };
      return ref;
    } catch {
      return null;
    }
  }, []);

  const loadAndPlayTrack = useCallback(
    async (track: Track, autoPlay = true) => {
      const reqId = ++playRequestIdRef.current;
      cancelAudioFadeIn();
      clearBgRetryTimer();
      clearStreamStartWatchdog();
      cuedRetryCountRef.current = 0;
      streamConfirmedPlayingRef.current = false;
      streamEarlyEndRetryRef.current = 0;
      streamLoadAtMsRef.current = performance.now();
      needsAudioFadeInRef.current = autoPlay && document.visibilityState === 'visible';
      userPausedRef.current = !autoPlay;
      pausedByBackgroundRef.current = false;
      bgResumeAttemptsRef.current = 0;
      const cachedLyrics = resolvedLyricsCacheRef.current[track.id];
      const nextTrack = cachedLyrics && cachedLyrics.length > 0 ? { ...track, lyrics: cachedLyrics } : track;

      directStreamFallbackRef.current = null;
      if (autoPlay && document.visibilityState === 'hidden') {
        startBgKeepAlive();
      }

      currentYtVideoIdRef.current = null;
      pendingYtRef.current = null;
      if (audioRef.current) {
        audioRef.current.pause();
        audioRef.current.currentTime = 0;
        audioRef.current.src = '';
      }
      // Keep YouTube iframe mounted and warm without calling stopVideo() so Chrome preserves autoplay user activation across track switches.

      setCurrentTrack(nextTrack);
      activeTrackRef.current = nextTrack;
      setLyricOffsetSec(lyricOffsetsMapRef.current[track.id] ?? 0);
      currentTimeRef.current = 0;
      lastSeekAtMsRef.current = performance.now();
      setCurrentTime(0);
      playbackAnchorRef.current = { engineTime: 0, perfMs: performance.now() };
      const isPodcastStream = Boolean(
        nextTrack.streamUrl?.startsWith('/api/podcast/stream?') || nextTrack.sourceUrl === '#podcast'
      );
      const isMusicianUploadTrack = Boolean(
        nextTrack.streamUrl?.startsWith('/api/musician/stream/') || nextTrack.sourceUrl === '#musician-upload'
      );
      setDuration(nextTrack.durationSec);
      if (!isPodcastStream && !isMusicianUploadTrack) {
        void fetchSyncedLyricsForTrack(nextTrack);
      }

      clearPodcastFallbackWatchdog();

      if (isPodcastStream && !nextTrack.streamUrl && !offlineIdSet.has(track.id)) {
        setTrackLoading(false);
        setIsPlaying(false);
        showToast(`Audio episode "${nextTrack.title}" belum tersedia dari penerbit. Coba pilih episode lain.`);
        return;
      }

      // Route to HTML5 audio immediately for Studio AI, Offline Mode (or device offline with saved file), Podcasts, or Musician Uploads.
      const useOfflineSavedAudio =
        offlineMode || (typeof navigator !== 'undefined' && !navigator.onLine && offlineIdSet.has(track.id));
      if (
        track.source === 'musicfy_ai' ||
        useOfflineSavedAudio ||
        isPodcastStream ||
        isMusicianUploadTrack
      ) {
        await playHtmlAudioFallback(nextTrack, autoPlay, null, 0, reqId);
        return;
      }

      const startStreamPlayback = async (mediaRefToken: string, startAtSec = 0) => {
        const decodedId = decodeMediaRef(mediaRefToken);
        if (!decodedId) return;
        activeEngineRef.current = 'stream';
        setActiveEngine('stream');
        audioRef.current?.pause();
        currentYtVideoIdRef.current = mediaRefToken;
        streamConfirmedPlayingRef.current = false;
        streamEarlyEndRetryRef.current = 0;
        streamLoadAtMsRef.current = performance.now();
        if (startAtSec > 1) {
          pendingResumeSeekRef.current = { trackId: nextTrack.id, sec: startAtSec };
        }
        if (!autoPlay) {
          stopBgKeepAlive();
        }
        applyExactOutputVolume('stream');

        // Fast synchronous path when player is already ready (preserves Android Chrome user gesture!)
        if (ytReadyRef.current && ytPlayerRef.current) {
          try {
            if (autoPlay) {
              ytPlayerRef.current.loadVideoById?.(decodedId, Math.max(0, startAtSec));
              setIsPlaying(true);
              armStreamStartWatchdog(reqId);
            } else {
              ytPlayerRef.current.cueVideoById?.(decodedId, Math.max(0, startAtSec));
              setIsPlaying(false);
            }
            setTrackLoading(false);
            return;
          } catch {
            // fall through to player re-init
          }
        }

        pendingYtRef.current = { ref: mediaRefToken, autoPlay, reqId, startAtSec: Math.max(0, startAtSec) };
        setTrackLoading(autoPlay);
        setIsPlaying(autoPlay);

        const ready = await ensureStreamPlayerReady();
        if (playRequestIdRef.current !== reqId) return;

        if (!ready || !ytReadyRef.current || !ytPlayerRef.current) {
          pendingYtRef.current = null;
          setTrackLoading(false);
          setIsPlaying(false);
          showToast(
            `Pemutar lagu penuh belum dapat terhubung untuk "${nextTrack.title}". Periksa koneksi atau coba putar ulang.`
          );
          return;
        }

        // If onReady didn't already consume pendingYtRef, trigger it now
        if (pendingYtRef.current && pendingYtRef.current.reqId === reqId) {
          pendingYtRef.current = null;
          currentYtVideoIdRef.current = mediaRefToken;
          try {
            if (autoPlay) {
              ytPlayerRef.current.loadVideoById?.(decodedId, Math.max(0, startAtSec));
              setIsPlaying(true);
              armStreamStartWatchdog(reqId);
            } else {
              ytPlayerRef.current.cueVideoById?.(decodedId, Math.max(0, startAtSec));
              setIsPlaying(false);
            }
          } catch {
            setIsPlaying(false);
          }
        }
        setTrackLoading(false);
      };

      const playBestOnlineMedia = async (mediaRefToken: string) => {
        if (
          isNativeAndroidApk() &&
          !karaokeModeRef.current &&
          !failedDirectStreamIdsRef.current.has(mediaRefToken)
        ) {
          setTrackLoading(autoPlay);
          const direct = await resolveDirectAudioStreamClient(mediaRefToken);
          if (playRequestIdRef.current !== reqId) return;
          if (direct?.url) {
            currentYtVideoIdRef.current = mediaRefToken;
            directAudioStallRef.current = { lastTime: 0, lastAdvanceMs: performance.now() };
            if (direct.durationSec && direct.durationSec > 10) {
              setDuration(direct.durationSec);
            }
            directStreamFallbackRef.current = {
              reqId,
              trackId: nextTrack.id,
              fallbackToIframe: (resumeAtSec = 0) => {
                failedDirectStreamIdsRef.current.add(mediaRefToken);
                void startStreamPlayback(mediaRefToken, resumeAtSec);
              },
            };
            await playHtmlAudioFallback(nextTrack, autoPlay, direct.url, 0, reqId);
            return;
          }
        }
        await startStreamPlayback(mediaRefToken);
      };

      if (karaokeModeRef.current) {
        setTrackLoading(true);
        const [karaokeRef] = await Promise.all([
          resolveKaraokeVideoId(nextTrack),
          ensureStreamPlayerReady(),
        ]);
        if (playRequestIdRef.current !== reqId) return;
        setTrackLoading(false);
        if (karaokeRef && decodeMediaRef(karaokeRef)) {
          await startStreamPlayback(karaokeRef);
          return;
        }
      }

      const failedSet = failedYtIdsRef.current[nextTrack.id];
      const rawKnownRef = resolvedYtCacheRef.current[nextTrack.id]?.ref || nextTrack.mediaRef;
      const knownRef = rawKnownRef && !(failedSet && failedSet.has(rawKnownRef)) ? rawKnownRef : undefined;

      if (knownRef && decodeMediaRef(knownRef)) {
        setTrackLoading(autoPlay);
        await playBestOnlineMedia(knownRef);
        return;
      }

      setTrackLoading(true);
      try {
        const shouldPrewarmYt = !isNativeAndroidApk() || karaokeModeRef.current;
        const [data] = await Promise.all([
          resolveFullTrackCandidates(`${nextTrack.title} ${nextTrack.artist}`, {
            durationSec: nextTrack.durationSec,
            skipRefs: failedSet,
          }),
          shouldPrewarmYt ? ensureStreamPlayerReady() : Promise.resolve(true),
        ]);
        if (playRequestIdRef.current !== reqId) return;

        const validCands = (data.candidates ?? []).filter((c) => !failedSet?.has(c.ref));
        if (validCands.length > 0) {
          ytCandidatesCacheRef.current[nextTrack.id] = validCands;
        }
        const resolvedRef =
          validCands[0]?.ref ||
          (data.mediaRef && !failedSet?.has(data.mediaRef) ? data.mediaRef : null);
        const resolvedDur = validCands[0]?.durationSec ?? data.durationSec ?? undefined;

        if (resolvedRef && decodeMediaRef(resolvedRef)) {
          resolvedYtCacheRef.current[nextTrack.id] = {
            ref: resolvedRef,
            durationSec: resolvedDur,
          };
          if (resolvedDur) {
            setDuration(resolvedDur);
          }
          await playBestOnlineMedia(resolvedRef);
          return;
        }
      } catch {
        // handled below
      }

      if (playRequestIdRef.current !== reqId) return;
      if (nextTrack.streamUrl) {
        await playHtmlAudioFallback(nextTrack, autoPlay, null, 0, reqId);
        return;
      }
      setTrackLoading(false);
      setIsPlaying(false);
      showToast(`Lagu "${nextTrack.title}" belum dapat dimuat saat ini. Periksa koneksi internet lalu coba putar ulang.`);
    },
    [
      offlineMode,
      offlineIdSet,
      playHtmlAudioFallback,
      fetchSyncedLyricsForTrack,
      resolveKaraokeVideoId,
      showToast,
      cancelAudioFadeIn,
      clearBgRetryTimer,
      clearPodcastFallbackWatchdog,
      clearStreamStartWatchdog,
      armStreamStartWatchdog,
      ensureStreamPlayerReady,
      startBgKeepAlive,
      stopBgKeepAlive,
      applyExactOutputVolume,
    ]
  );

  // Pre-resolve the next 2 catalog tracks in the queue so track transitions stay instant & gesture-safe
  useEffect(() => {
    if (offlineMode || !currentTrack || queue.length === 0) return;
    const idx = queue.findIndex((t) => t.id === currentTrack.id);
    if (idx < 0) return;
    const upcoming = [queue[(idx + 1) % queue.length], queue[(idx + 2) % queue.length]].filter(Boolean);
    let cancelled = false;

    const timer = window.setTimeout(() => {
      for (const trk of upcoming) {
        if (cancelled) break;
        if (
          !trk ||
          trk.id === currentTrack.id ||
          trk.source === 'musicfy_ai' ||
          trk.streamUrl?.startsWith('/api/podcast/stream?') ||
          trk.streamUrl?.startsWith('/api/musician/stream/') ||
          trk.mediaRef ||
          resolvedYtCacheRef.current[trk.id]
        ) {
          continue;
        }
        void resolveFullTrackCandidates(`${trk.title} ${trk.artist}`, {
          durationSec: trk.durationSec,
        })
          .then((data) => {
            if (cancelled || !data) return;
            if (Array.isArray(data.candidates) && data.candidates.length > 0) {
              ytCandidatesCacheRef.current[trk.id] = data.candidates;
            }
            const ref = data.candidates?.[0]?.ref || data.mediaRef;
            if (ref && decodeMediaRef(ref)) {
              resolvedYtCacheRef.current[trk.id] = {
                ref,
                durationSec: data.candidates?.[0]?.durationSec ?? data.durationSec ?? undefined,
              };
            }
          })
          .catch(() => {});
      }
    }, 600);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [currentTrack, queue, offlineMode]);

  // Pre-resolve top visible personalized/chart tracks silently so tapping them starts synchronously inside Chrome's tap gesture
  useEffect(() => {
    if (offlineMode) return;
    const pool = [...personalizedFeedTracks.slice(0, 6), ...catalogTracks.slice(0, 6)];
    const toResolve = pool.filter(
      (trk) =>
        trk &&
        trk.source !== 'musicfy_ai' &&
        !trk.mediaRef &&
        !resolvedYtCacheRef.current[trk.id] &&
        !trk.streamUrl?.startsWith('/api/podcast/stream?') &&
        !trk.streamUrl?.startsWith('/api/musician/stream/')
    );
    if (toResolve.length === 0) return;

    let cancelled = false;
    const timer = window.setTimeout(() => {
      for (const trk of toResolve.slice(0, 6)) {
        if (cancelled) break;
        void resolveFullTrackCandidates(`${trk.title} ${trk.artist}`, {
          durationSec: trk.durationSec,
        })
          .then((data) => {
            if (cancelled || !data) return;
            if (Array.isArray(data.candidates) && data.candidates.length > 0) {
              ytCandidatesCacheRef.current[trk.id] = data.candidates;
            }
            const ref = data.candidates?.[0]?.ref || data.mediaRef;
            if (ref && decodeMediaRef(ref)) {
              resolvedYtCacheRef.current[trk.id] = {
                ref,
                durationSec: data.candidates?.[0]?.durationSec ?? data.durationSec ?? undefined,
              };
            }
          })
          .catch(() => {});
      }
    }, 350);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [personalizedFeedTracks, catalogTracks, offlineMode]);



  const handleAdjustLyricOffset = useCallback(
    (deltaSec: number) => {
      setLyricOffsetSec((prev) => {
        const next = Math.max(-6, Math.min(6, Number((prev + deltaSec).toFixed(1))));
        if (activeTrackRef.current) {
          if (next === 0) {
            delete lyricOffsetsMapRef.current[activeTrackRef.current.id];
          } else {
            lyricOffsetsMapRef.current[activeTrackRef.current.id] = next;
          }
          try {
            window.localStorage.setItem('musicfy_lyric_offsets_v1', JSON.stringify(lyricOffsetsMapRef.current));
          } catch {
            // ignore storage quota errors
          }
        }
        return next;
      });
    },
    []
  );

  const handleResetLyricOffset = useCallback(() => {
    setLyricOffsetSec(0);
    if (activeTrackRef.current) {
      delete lyricOffsetsMapRef.current[activeTrackRef.current.id];
      try {
        window.localStorage.setItem('musicfy_lyric_offsets_v1', JSON.stringify(lyricOffsetsMapRef.current));
      } catch {
        // ignore storage quota errors
      }
    }
  }, []);

  const getPlaybackTimeSec = useCallback(() => {
    if (activeEngineRef.current === 'audio' && audioRef.current) {
      const t = audioRef.current.currentTime;
      return Number.isFinite(t) ? t : currentTimeRef.current;
    }
    if (!isPlayingRef.current) {
      return currentTimeRef.current;
    }
    const anchor = playbackAnchorRef.current;
    const elapsed = Math.max(0, (performance.now() - anchor.perfMs) / 1000);
    return anchor.engineTime + Math.min(0.30, elapsed);
  }, []);

  const handleToggleKaraoke = useCallback(async () => {
    const nextKaraoke = !karaokeModeRef.current;
    karaokeModeRef.current = nextKaraoke;
    setKaraokeMode(nextKaraoke);

    const trk = activeTrackRef.current;
    if (!trk) {
      audioVocalRemover.setEnabled(nextKaraoke);
      showToast(nextKaraoke ? 'Mode Karaoke aktif: vokal otomatis dihilangkan.' : 'Mode Karaoke dimatikan.');
      return;
    }

    // If playing local HTML5 audio (AI Studio, Offline Mode, or proxied stream), toggle Web Audio vocal remover live
    if (activeEngineRef.current === 'audio' && trk.source === 'musicfy_ai') {
      if (nextKaraoke && audioRef.current) {
        audioVocalRemover.attach(audioRef.current);
      }
      audioVocalRemover.setEnabled(nextKaraoke);
      showToast(
        nextKaraoke
          ? 'Mode Karaoke aktif: vokal melodi dihilangkan secara real-time.'
          : 'Mode Karaoke dimatikan: suara penuh dipulihkan.'
      );
      return;
    }

    if (offlineMode) {
      if (nextKaraoke && audioRef.current) {
        audioVocalRemover.attach(audioRef.current);
      }
      audioVocalRemover.setEnabled(nextKaraoke);
      showToast(
        nextKaraoke
          ? 'Mode Karaoke aktif: vokal dikurangi dengan DSP audio.'
          : 'Mode Karaoke dimatikan: suara asli dipulihkan.'
      );
      return;
    }

    // Capture exact playback position so toggling Karaoke never resets progress
    let resumeAt = currentTime;
    if (activeEngineRef.current === 'stream' && ytReadyRef.current && ytPlayerRef.current) {
      try {
        const ytNow = ytPlayerRef.current.getCurrentTime?.() ?? 0;
        if (Number.isFinite(ytNow) && ytNow >= 0) resumeAt = ytNow;
      } catch {
        // ignore
      }
    } else if (audioRef.current) {
      resumeAt = audioRef.current.currentTime;
    }
    playbackAnchorRef.current = { engineTime: resumeAt, perfMs: performance.now() };

    if (nextKaraoke) {
      setKaraokeLoading(true);
      const [karaokeRef, streamReady] = await Promise.all([
        resolveKaraokeVideoId(trk),
        ensureStreamPlayerReady(),
      ]);
      setKaraokeLoading(false);

      if (!karaokeModeRef.current || activeTrackRef.current?.id !== trk.id) return;

      const decodedKaraoke = decodeMediaRef(karaokeRef);
      if (karaokeRef && decodedKaraoke && streamReady && ytReadyRef.current && ytPlayerRef.current) {
        activeEngineRef.current = 'stream';
        setActiveEngine('stream');
        audioRef.current?.pause();
        currentYtVideoIdRef.current = karaokeRef;
        try {
          if (isPlaying) {
            ytPlayerRef.current.loadVideoById?.(decodedKaraoke, resumeAt);
          } else {
            ytPlayerRef.current.cueVideoById?.(decodedKaraoke, resumeAt);
          }
        } catch {
          // ignore
        }
        showToast('Mode Karaoke aktif: vokal otomatis dihilangkan.');
      } else {
        karaokeModeRef.current = false;
        setKaraokeMode(false);
        showToast('Versi karaoke khusus untuk lagu ini belum tersedia; tetap memutar lagu penuh.');
      }
      return;
    }

    audioVocalRemover.setEnabled(false);
    const originalRef = resolvedYtCacheRef.current[trk.id]?.ref || trk.mediaRef || null;
    const decodedOriginal = decodeMediaRef(originalRef);
    if (originalRef && decodedOriginal && ytReadyRef.current && ytPlayerRef.current) {
      activeEngineRef.current = 'stream';
      setActiveEngine('stream');
      audioRef.current?.pause();
      currentYtVideoIdRef.current = originalRef;
      try {
        if (isPlaying) {
          ytPlayerRef.current.loadVideoById?.(decodedOriginal, resumeAt);
        } else {
          ytPlayerRef.current.cueVideoById?.(decodedOriginal, resumeAt);
        }
      } catch {
        // ignore
      }
      showToast('Mode Karaoke dimatikan: vokal asli dipulihkan.');
    } else {
      await loadAndPlayTrack(trk, isPlaying);
    }
  }, [currentTime, isPlaying, offlineMode, resolveKaraokeVideoId, ensureStreamPlayerReady, loadAndPlayTrack, showToast]);

  // Re-render audio smoothly when quality changes
  const handleQualityChange = useCallback(
    async (newQuality: AudioQuality) => {
      setQuality(newQuality);
      syncUserPrefs({ preferredQuality: newQuality });
      if (
        activeEngineRef.current === 'audio' &&
        currentTrack &&
        currentTrack.source === 'musicfy_ai' &&
        audioRef.current &&
        !audioRef.current.src.startsWith('http')
      ) {
        const wasPlaying = !audioRef.current.paused;
        const resumeAt = audioRef.current.currentTime;
        const blob = renderTrackWavBlob(currentTrack, newQuality);
        if (activeBlobUrlRef.current) URL.revokeObjectURL(activeBlobUrlRef.current);
        const url = URL.createObjectURL(blob);
        activeBlobUrlRef.current = url;
        audioRef.current.src = url;
        audioRef.current.currentTime = resumeAt;
        if (wasPlaying) {
          await audioRef.current.play().catch(() => {});
        }
      }
      showToast(
        newQuality === 'lossless'
          ? 'Kualitas audio ditingkatkan ke Lossless 24-bit Master'
          : newQuality === 'high'
          ? 'Kualitas audio diatur ke 320 kbps Studio'
          : 'Kualitas audio diatur ke Hemat Data 128 kbps'
      );
    },
    [currentTrack, syncUserPrefs, showToast]
  );

  const loadPersonalizedFeed = useCallback(
    async (withSalt = false) => {
      if (!user) {
        personalizedFeedAbortRef.current?.abort();
        setPersonalizedFeedTracks([]);
        return;
      }
      if (withSalt) {
        setPersonalHomeTab('for_you');
      }
      personalizedFeedAbortRef.current?.abort();
      const controller = new AbortController();
      personalizedFeedAbortRef.current = controller;
      setPersonalizedLoading(true);
      try {
        const followedNames = ARTISTS.filter((a) => followedArtistIds.includes(a.id)).map((a) => a.name);
        const likedArtists = Array.from(new Set(likedTracks.map((t) => t.artist))).slice(0, 4);
        const historyArtists = Array.from(new Set(listeningHistory.map((h) => h.artist))).slice(0, 3);
        const seedArtists = Array.from(new Set([...followedNames, ...likedArtists, ...historyArtists])).slice(0, 6);

        const params = new URLSearchParams({
          uid: user.uid,
          genres: favoriteGenres.join(','),
          artists: seedArtists.join(','),
          mood: preferredMood,
          vibe: preferredVibeSource,
          salt: withSalt ? `${Date.now()}_${Math.random().toString(36).slice(2, 7)}` : '',
        });
        const res = await fetch(`/api/recommendations/personalized?${params.toString()}`, {
          signal: controller.signal,
          cache: withSalt ? 'no-store' : 'default',
        });
        if (!res.ok) {
          if (withSalt) {
            showToast('Gagal menyegarkan daftar lagu. Silakan coba lagi.');
          }
          return;
        }
        const data = (await res.json()) as {
          tracks?: Array<{
            id: string;
            title: string;
            artist: string;
            album: string;
            genre: string;
            durationSec: number;
            releaseYear: number;
            coverUrl?: string;
          }>;
        };
        if (controller.signal.aborted) return;
        const coverPool = [COVER_VIRAL, COVER_INDO_POP, COVER_INDO_INDIE, COVER_AKUSTIK, COVER_CITY_RNB];
        const mapped: Track[] = (data.tracks ?? []).map((item, idx) => ({
          id: item.id,
          title: item.title,
          artist: item.artist,
          artistId: 'artist_personal',
          album: item.album || 'Racikan Personal',
          albumId: 'alb_personalized',
          genre: item.genre || favoriteGenres[0] || 'Pop Indonesia',
          mood: preferredMood || 'Personal',
          source: 'musicfy_catalog',
          sourceUrl: '#musicfy-personal',
          coverUrl: cloakArtworkUrl(item.coverUrl) || coverPool[idx % coverPool.length],
          durationSec: item.durationSec || 210,
          bpm: 96,
          musicalKey: 'C Major',
          chords: ['Cmaj7', 'Am7', 'Fmaj7', 'G6'],
          releaseYear: item.releaseYear || 2024,
          lyrics: [],
        }));
        const deduped = deduplicateTracks(mapped);
        setPersonalizedFeedTracks(deduped);
        if (withSalt) {
          setPersonalRefreshedFirst(true);
          if (deduped.length > 0) {
            showToast(`Refresh Lagu selesai: ${deduped.length} lagu baru disiapkan.`);
          } else {
            showToast('Belum ada lagu tambahan yang ditemukan. Coba ubah preferensi genre.');
          }
        }
      } catch (err) {
        if ((err as { name?: string })?.name === 'AbortError') return;
        if (withSalt) {
          showToast('Tidak dapat menyegarkan lagu. Periksa koneksi internet Anda.');
        }
      } finally {
        if (personalizedFeedAbortRef.current === controller) {
          setPersonalizedLoading(false);
        }
      }
    },
    [user, favoriteGenres, followedArtistIds, likedTracks, listeningHistory, preferredMood, preferredVibeSource, deduplicateTracks, showToast]
  );

  // Automatically refresh this Google account's personal feed when account or taste preferences change
  useEffect(() => {
    if (!authReady || !user) return;
    void loadPersonalizedFeed(false);
  }, [authReady, user?.uid, favoriteGenres, preferredMood, preferredVibeSource]);

  const recordTrackPlayHistory = useCallback(
    async (track: Track) => {
      if (!user) return;
      const safeId = (track.id || `trk_${Date.now()}`).replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 128) || `trk_${Date.now()}`;
      const histRef = doc(db, 'users', user.uid, 'history', safeId);
      const safeDur = Math.max(1, Math.min(1800, Math.round(Number(track.durationSec) || 210)));
      try {
        const snap = await getDoc(histRef);
        if (!snap.exists()) {
          await setDoc(histRef, {
            trackId: safeId,
            title: (track.title || 'Lagu').slice(0, 120),
            artist: (track.artist || 'Artis').slice(0, 120),
            album: (track.album || 'Single').slice(0, 120),
            genre: (track.genre || 'Pop').slice(0, 50),
            coverUrl: (cloakArtworkUrl(track.coverUrl) || track.coverUrl || COVER_VIRAL).slice(0, 500),
            durationSec: safeDur,
            playCount: 1,
            lastPlayedAt: serverTimestamp(),
          });
        } else {
          const prevCount = Number(snap.data()?.playCount || 0);
          await updateDoc(histRef, {
            title: (track.title || 'Lagu').slice(0, 120),
            artist: (track.artist || 'Artis').slice(0, 120),
            album: (track.album || 'Single').slice(0, 120),
            genre: (track.genre || 'Pop').slice(0, 50),
            coverUrl: (cloakArtworkUrl(track.coverUrl) || track.coverUrl || COVER_VIRAL).slice(0, 500),
            durationSec: safeDur,
            playCount: prevCount + 1,
            lastPlayedAt: serverTimestamp(),
          });
        }
      } catch {
        // Non-blocking telemetry-free history update
      }
    },
    [user]
  );

  const handleToggleShuffle = useCallback(() => {
    const nextShuffle = !shuffle;
    setShuffle(nextShuffle);
    if (nextShuffle) {
      const q = [...queue];
      if (currentTrack) {
        const idx = q.findIndex((t) => t.id === currentTrack.id);
        if (idx >= 0) {
          q.splice(idx, 1);
        }
      }
      for (let i = q.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [q[i], q[j]] = [q[j], q[i]];
      }
      if (currentTrack) {
        q.unshift(currentTrack);
      }
      setShuffledQueue(q);
      showToast('Mode Acak Diaktifkan (Antrean Diacak)');
    } else {
      showToast('Mode Acak Dinonaktifkan');
    }
  }, [shuffle, queue, currentTrack, showToast]);

  const handlePlayTrack = useCallback(
    (track: Track, customQueue?: Track[], mode: PlaybackDeliveryMode = 'on_demand') => {
      setDeliveryMode(mode);
      if (mode === 'on_demand') {
        setActiveOttStationId(null);
      }
      const targetQueue = customQueue && customQueue.length > 0 ? customQueue : queue;
      if (customQueue && customQueue.length > 0) {
        setQueue(customQueue);
      }
      if (shuffle) {
        const q = [...targetQueue];
        const idx = q.findIndex((t) => t.id === track.id);
        if (idx >= 0) {
          q.splice(idx, 1);
        }
        for (let i = q.length - 1; i > 0; i--) {
          const j = Math.floor(Math.random() * (i + 1));
          [q[i], q[j]] = [q[j], q[i]];
        }
        q.unshift(track);
        setShuffledQueue(q);
      }
      void recordTrackPlayHistory(track);
      loadAndPlayTrack(track, true);
    },
    [loadAndPlayTrack, recordTrackPlayHistory, queue, shuffle]
  );

  const mapServerTrackToTrack = useCallback(
    (item: {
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
      source?: MusicSource;
      sourceUrl?: string;
    }): Track => {
      const dur = item.durationSec || 210;
      return {
        id: item.id,
        title: item.title,
        artist: item.artist,
        artistId: 'artist_dsp',
        album: item.album || 'Lagu Full Original',
        albumId: 'alb_dsp_search',
        genre: item.genre || 'Pop',
        mood: 'Full Original Track',
        source: item.source === 'musicfy_ai' ? 'musicfy_ai' : 'musicfy_catalog',
        sourceUrl: item.sourceUrl || '',
        mediaRef: item.mediaRef,
        streamUrl: cloakAudioUrl(item.streamUrl),
        coverUrl: cloakArtworkUrl(item.coverUrl) || COVER_VIRAL,
        durationSec: dur,
        bpm: 96,
        musicalKey: 'C Major',
        chords: ['Cmaj7', 'Am7', 'Fmaj7', 'G6'],
        lyrics: [],
        releaseYear: item.releaseYear || 2025,
      };
    },
    []
  );

  // Instant zero-latency local catalog suggestions merged with debounced remote typeahead
  const localSuggestions = useMemo<SearchSuggestion[]>(() => {
    const q = dspQuery.trim().toLowerCase();
    if (!q) return [];
    const results: SearchSuggestion[] = [];
    const seenArtists = new Set<string>();
    const seenSongs = new Set<string>();

    for (const a of ARTISTS) {
      if (a.name.toLowerCase().includes(q)) {
        seenArtists.add(a.name.toLowerCase());
        results.push({
          id: `sg_a_${a.id}`,
          type: 'artist',
          label: a.name,
          subtitle: `Artis / Band · ${a.genre}`,
          query: a.name,
          artistName: a.name,
          genre: a.genre,
          artworkUrl: a.avatarUrl,
        });
      }
      if (results.length >= 3) break;
    }

    for (const t of catalogTracks) {
      const artistLower = t.artist.toLowerCase();
      if (artistLower.includes(q) && !seenArtists.has(artistLower) && results.filter((r) => r.type === 'artist').length < 4) {
        seenArtists.add(artistLower);
        results.push({
          id: `sg_at_${t.artist}`,
          type: 'artist',
          label: t.artist,
          subtitle: `Artis / Band · ${t.genre}`,
          query: t.artist,
          artistName: t.artist,
          genre: t.genre,
          artworkUrl: t.coverUrl,
        });
      }
      if (t.title.toLowerCase().includes(q) || artistLower.includes(q)) {
        const key = `${t.title.toLowerCase()}::${artistLower}`;
        if (!seenSongs.has(key)) {
          seenSongs.add(key);
          results.push({
            id: `sg_t_${t.id}`,
            type: 'song',
            label: t.title,
            subtitle: `${t.artist} · ${t.album}`,
            query: `${t.title} ${t.artist}`,
            artistName: t.artist,
            genre: t.genre,
            artworkUrl: t.coverUrl,
            durationSec: t.durationSec,
          });
        }
      }
      if (results.length >= 8) break;
    }
    return results;
  }, [dspQuery, catalogTracks]);

  const mergedSuggestions = useMemo<SearchSuggestion[]>(() => {
    const merged: SearchSuggestion[] = [];
    const seen = new Set<string>();
    const addItem = (item: SearchSuggestion) => {
      const key = `${item.type}:${item.label.toLowerCase()}:${(item.artistName || '').toLowerCase()}`;
      if (seen.has(key)) return;
      seen.add(key);
      merged.push(item);
    };

    // Prioritize Artists/Bands first, then Songs, then Query completions
    const all = [...localSuggestions, ...dspRemoteSuggestions];
    for (const item of all) if (item.type === 'artist') addItem(item);
    for (const item of all) if (item.type === 'song') addItem(item);
    for (const item of all) if (item.type === 'query') addItem(item);
    return merged.slice(0, 14);
  }, [localSuggestions, dspRemoteSuggestions]);

  useEffect(() => {
    const clean = dspQuery.trim();
    if (clean.length < 2) {
      setDspRemoteSuggestions([]);
      setDspSuggestLoading(false);
      return;
    }
    const controller = new AbortController();
    setDspSuggestLoading(true);
    const timer = window.setTimeout(async () => {
      try {
        const suggestions = await suggestMusicClient(clean, controller.signal);
        if (!controller.signal.aborted) {
          setDspRemoteSuggestions(suggestions);
        }
      } catch {
        // ignore abort or transient failures
      } finally {
        if (!controller.signal.aborted) {
          setDspSuggestLoading(false);
        }
      }
    }, 220);

    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [dspQuery]);

  // Close search recommendation dropdown when clicking outside
  useEffect(() => {
    const handleOutsideClick = (ev: MouseEvent) => {
      if (searchContainerRef.current && !searchContainerRef.current.contains(ev.target as Node)) {
        setDspSuggestOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutsideClick);
    return () => document.removeEventListener('mousedown', handleOutsideClick);
  }, []);

  const handleOpenArtistDiscography = useCallback(
    async (artist: MatchedArtist) => {
      setDspSuggestOpen(false);
      setDspError(null);
      setArtistTrackFilter('');
      setSelectedArtistView({ ...artist, totalTracks: artist.totalTracks ?? 0 });
      setArtistLoading(true);
      try {
        const data = await fetchArtistDiscographyClient({
          artistRef: artist.artistRef,
          artistName: artist.artistName,
          genre: artist.genre,
        });
        const mapped: Track[] = (data.tracks ?? []).map(mapServerTrackToTrack);
        const uniqueArtistTracks = deduplicateTracks(mapped);
        setArtistTracks(uniqueArtistTracks);
        setSelectedArtistView({
          artistRef: artist.artistRef,
          artistName: data.artist?.artistName || artist.artistName,
          genre: data.artist?.genre || artist.genre,
          artworkUrl: cloakArtworkUrl(data.artist?.artworkUrl) || artist.artworkUrl,
          totalTracks: uniqueArtistTracks.length,
        });
      } catch (err) {
        setDspError(err instanceof Error ? err.message : 'Gagal memuat semua lagu artis/band.');
      } finally {
        setArtistLoading(false);
      }
    },
    [mapServerTrackToTrack, deduplicateTracks]
  );

  const handleDspOnDemandSearch = useCallback(
    async (searchText: string) => {
      const clean = searchText.trim();
      if (!clean) return;
      setDspSuggestOpen(false);
      setSelectedArtistView(null);
      setDspLoading(true);
      setDspError(null);
      try {
        const data = await searchMusicCatalogClient(clean, 'ID');
        const mapped: Track[] = (data.tracks ?? []).map(mapServerTrackToTrack);
        setDspResults(deduplicateTracks(mapped));
        setMatchedArtists(
          (Array.isArray(data.matchedArtists) ? data.matchedArtists : []).map((a) => ({
            ...a,
            genre: a.genre || 'Pop Indonesia',
          }))
        );
      } catch (err) {
        setDspError(err instanceof Error ? err.message : 'Gagal mencari lagu.');
      } finally {
        setDspLoading(false);
      }
    },
    [mapServerTrackToTrack, deduplicateTracks]
  );

  const handleSelectSuggestion = useCallback(
    (item: SearchSuggestion) => {
      setDspSuggestOpen(false);
      setActiveSuggestIdx(-1);
      if (item.type === 'artist') {
        const artistName = item.artistName || item.label;
        setDspQuery(artistName);
        void handleOpenArtistDiscography({
          artistRef: item.artistRef,
          artistName,
          genre: item.genre || 'Musik',
          artworkUrl: item.artworkUrl,
        });
      } else {
        setDspQuery(item.query);
        void handleDspOnDemandSearch(item.query);
      }
    },
    [handleOpenArtistDiscography, handleDspOnDemandSearch]
  );

  const filteredArtistTracks = useMemo(() => {
    const q = artistTrackFilter.trim().toLowerCase();
    if (!q) return artistTracks;
    return artistTracks.filter(
      (t) => t.title.toLowerCase().includes(q) || t.album.toLowerCase().includes(q)
    );
  }, [artistTracks, artistTrackFilter]);

  const handlePlaySuggestedQuery = useCallback(
    async (queryText: string) => {
      const clean = queryText.trim();
      if (!clean) return;
      try {
        const data = await searchMusicCatalogClient(clean, 'ID');
        if (!Array.isArray(data.tracks) || data.tracks.length === 0) {
          showToast('Lagu belum ditemukan. Coba ketik judul di pencarian utama.');
          return;
        }
        const mapped: Track[] = data.tracks.map(mapServerTrackToTrack);
        handlePlayTrack(mapped[0], mapped, 'on_demand');
      } catch {
        showToast('Gagal memuat lagu. Silakan coba lagi.');
      }
    },
    [handlePlayTrack, mapServerTrackToTrack, showToast]
  );

  const handleTogglePlay = useCallback(async () => {
    if (!currentTrack) return;
    if (activeEngineRef.current === 'stream') {
      if (!ytReadyRef.current || !ytPlayerRef.current) {
        await loadAndPlayTrack(currentTrack, true);
        return;
      }
      cuedRetryCountRef.current = 0;
      let state = -1;
      try {
        state = ytPlayerRef.current.getPlayerState?.() ?? -1;
      } catch {
        state = -1;
      }
      if (state === 1 || (state === 3 && isPlaying)) {
        userPausedRef.current = true;
        pausedByBackgroundRef.current = false;
        clearBgRetryTimer();
        try {
          ytPlayerRef.current.pauseVideo?.();
        } catch {
          // ignore
        }
        stopBgKeepAlive();
        setIsPlaying(false);
      } else if (state === 2 || state === 5 || (state === -1 && currentYtVideoIdRef.current)) {
        userPausedRef.current = false;
        pausedByBackgroundRef.current = false;
        bgResumeAttemptsRef.current = 0;
        clearBgRetryTimer();
        applyExactOutputVolume('stream');
        if (!currentYtVideoIdRef.current && currentTrack.mediaRef) {
          currentYtVideoIdRef.current = currentTrack.mediaRef;
        }
        try {
          ytPlayerRef.current.playVideo?.();
        } catch {
          // ignore
        }
        setIsPlaying(true);
        armStreamStartWatchdog(playRequestIdRef.current);
      } else {
        const directRef = resolvedYtCacheRef.current[currentTrack.id]?.ref || currentTrack.mediaRef;
        const decodedDirect = decodeMediaRef(directRef);
        if (decodedDirect && !isNativeAndroidApk()) {
          userPausedRef.current = false;
          pausedByBackgroundRef.current = false;
          bgResumeAttemptsRef.current = 0;
          currentYtVideoIdRef.current = directRef || null;
          streamConfirmedPlayingRef.current = false;
          streamEarlyEndRetryRef.current = 0;
          streamLoadAtMsRef.current = performance.now();
          applyExactOutputVolume('stream');
          try {
            ytPlayerRef.current.loadVideoById?.(decodedDirect, currentTimeRef.current || 0);
            setIsPlaying(true);
            setTrackLoading(false);
            armStreamStartWatchdog(playRequestIdRef.current);
            return;
          } catch {
            // fall through to full loader
          }
        }
        await loadAndPlayTrack(currentTrack, true);
      }
      return;
    }

    const audio = audioRef.current;
    if (!audio) return;
    if (!audio.src || audio.error) {
      await loadAndPlayTrack(currentTrack, true);
      return;
    }
    if (audio.paused) {
      userPausedRef.current = false;
      pausedByBackgroundRef.current = false;
      applyExactOutputVolume('audio');
      audioVocalRemover.resumeIfNeeded();
      try {
        await audio.play();
        setIsPlaying(true);
      } catch {
        await loadAndPlayTrack(currentTrack, true);
      }
    } else {
      userPausedRef.current = true;
      pausedByBackgroundRef.current = false;
      clearPodcastFallbackWatchdog();
      audio.pause();
      setTrackLoading(false);
      setIsPlaying(false);
    }
  }, [
    currentTrack,
    isPlaying,
    loadAndPlayTrack,
    stopBgKeepAlive,
    clearBgRetryTimer,
    applyExactOutputVolume,
    armStreamStartWatchdog,
    clearPodcastFallbackWatchdog,
  ]);

  const handleNext = useCallback(() => {
    if (!currentTrack || queue.length === 0) return;
    const activeQueue = shuffle && shuffledQueue.length === queue.length ? shuffledQueue : queue;
    const idx = activeQueue.findIndex((t) => t.id === currentTrack.id);
    const nextIdx = idx >= 0 ? (idx + 1) % activeQueue.length : 0;

    if (shuffle && nextIdx === 0 && activeQueue.length > 1) {
      const q = [...queue];
      for (let i = q.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [q[i], q[j]] = [q[j], q[i]];
      }
      setShuffledQueue(q);
      loadAndPlayTrack(q[0], true);
      return;
    }

    loadAndPlayTrack(activeQueue[nextIdx], true);
  }, [currentTrack, queue, shuffle, shuffledQueue, loadAndPlayTrack]);

  useEffect(() => {
    handleNextRef.current = handleNext;
  }, [handleNext]);

  const handlePrev = useCallback(() => {
    if (!currentTrack || queue.length === 0) return;
    if (currentTime > 3) {
      if (activeEngineRef.current === 'stream' && ytReadyRef.current && ytPlayerRef.current) {
        try {
          ytPlayerRef.current.seekTo?.(0, true);
        } catch {
          // ignore
        }
      } else if (audioRef.current) {
        audioRef.current.currentTime = 0;
      }
      const nowMs = performance.now();
      currentTimeRef.current = 0;
      lastSeekAtMsRef.current = nowMs;
      playbackAnchorRef.current = { engineTime: 0, perfMs: nowMs };
      setCurrentTime(0);
      return;
    }
    const activeQueue = shuffle && shuffledQueue.length === queue.length ? shuffledQueue : queue;
    const idx = activeQueue.findIndex((t) => t.id === currentTrack.id);
    const prevIdx = idx > 0 ? idx - 1 : activeQueue.length - 1;
    loadAndPlayTrack(activeQueue[prevIdx], true);
  }, [currentTrack, currentTime, queue, shuffle, shuffledQueue, loadAndPlayTrack]);

  const handleSeek = useCallback(
    (timeSec: number) => {
      const nowMs = performance.now();
      currentTimeRef.current = timeSec;
      lastSeekAtMsRef.current = nowMs;
      lastUiTimeCommitRef.current = nowMs;
      setCurrentTime(timeSec);
      playbackAnchorRef.current = { engineTime: timeSec, perfMs: nowMs };
      if (activeEngineRef.current === 'stream') {
        if (ytReadyRef.current && ytPlayerRef.current) {
          try {
            ytPlayerRef.current.seekTo?.(timeSec, true);
          } catch {
            // ignore
          }
        }
        return;
      }
      const audio = audioRef.current;
      if (!audio) return;
      if (!audio.src && currentTrack) {
        loadAndPlayTrack(currentTrack, true).then(() => {
          if (audioRef.current) audioRef.current.currentTime = timeSec;
        });
        return;
      }
      audio.currentTime = timeSec;
    },
    [currentTrack, loadAndPlayTrack]
  );

  // --- Video Clip Resolution & Theater Playback Sync (1 Authentic Original MV Only) ---
  const loadVideoClipForTrack = useCallback(
    async (track: Track, resumeAtSec = 0) => {
      const reqId = ++videoClipReqIdRef.current;
      setVideoClipTrack(track);
      setVideoClipStartSec(resumeAtSec);
      setVideoClipOpen(true);
      setVideoClipError(null);

      if (track.source === 'musicfy_ai') {
        setVideoClipCandidates([]);
        setVideoClipCandidateIdx(0);
        setVideoClipLoading(false);
        setVideoClipError(`Video clip asli tidak tersedia untuk lagu komposisi Studio AI "${track.title}".`);
        return;
      }

      const failedSet = failedVideoClipIdsRef.current[track.id] ?? new Set<string>();
      const cachedList = resolvedVideoClipCacheRef.current[track.id];
      if (cachedList !== undefined) {
        const validList = cachedList.filter((c) => c?.ref && !failedSet.has(c.ref));
        if (validList.length > 0) {
          setVideoClipCandidates(validList);
          setVideoClipCandidateIdx(0);
          setVideoClipLoading(false);
          setVideoClipError(null);
        } else {
          setVideoClipCandidates([]);
          setVideoClipCandidateIdx(0);
          setVideoClipLoading(false);
          setVideoClipError(`Video clip asli untuk "${track.title}" tidak tersedia.`);
        }
        return;
      }

      setVideoClipLoading(true);
      setVideoClipCandidates([]);
      setVideoClipCandidateIdx(0);

      try {
        const candidates = await resolveVideoClipClient({
          title: track.title,
          artist: track.artist,
          durationSec: track.durationSec,
          skipRefs: failedSet,
        });
        if (reqId !== videoClipReqIdRef.current) return;

        const validList = candidates.filter((c) => c?.ref && !failedSet.has(c.ref));
        resolvedVideoClipCacheRef.current[track.id] = validList;

        if (validList.length > 0) {
          setVideoClipCandidates(validList);
          setVideoClipCandidateIdx(0);
          setVideoClipError(null);
        } else {
          setVideoClipCandidates([]);
          setVideoClipError(`Video clip asli untuk "${track.title}" tidak tersedia.`);
        }
      } catch {
        if (reqId !== videoClipReqIdRef.current) return;
        setVideoClipCandidates([]);
        setVideoClipError('Gagal memeriksa video clip asli. Periksa koneksi internet Anda.');
      } finally {
        if (reqId === videoClipReqIdRef.current) {
          setVideoClipLoading(false);
        }
      }
    },
    []
  );

  const handleOpenVideoClip = useCallback(
    (track: Track, customQueue?: Track[]) => {
      if (!track) return;
      setNowPlayingModalOpen(false);

      const isSameCurrent = activeTrackRef.current?.id === track.id;
      let resumeAtSec = 0;
      if (isSameCurrent) {
        if (activeEngineRef.current === 'stream' && ytReadyRef.current && ytPlayerRef.current) {
          try {
            const ytNow = ytPlayerRef.current.getCurrentTime();
            if (Number.isFinite(ytNow) && ytNow > 0) resumeAtSec = ytNow;
          } catch {
            // ignore
          }
        } else if (audioRef.current && Number.isFinite(audioRef.current.currentTime)) {
          resumeAtSec = audioRef.current.currentTime;
        }
        if (resumeAtSec <= 0 && currentTimeRef.current > 0) {
          resumeAtSec = currentTimeRef.current;
        }
      }

      // Remember whether audio was playing, then pause background audio to avoid double sound
      videoClipWasPlayingAudioRef.current = isPlayingRef.current || !isSameCurrent;
      userPausedRef.current = true;
      pausedByBackgroundRef.current = false;
      stopBgKeepAlive();
      try {
        ytPlayerRef.current?.pauseVideo();
      } catch {
        // ignore
      }
      try {
        audioRef.current?.pause();
      } catch {
        // ignore
      }
      setIsPlaying(false);

      if (customQueue && customQueue.length > 0) {
        setQueue(customQueue);
      }

      if (!isSameCurrent) {
        activeTrackRef.current = track;
        setCurrentTrack(track);
        const dur = track.durationSec || 210;
        setDuration(dur);
        durationRef.current = dur;
        setCurrentTime(0);
        currentTimeRef.current = 0;
        playbackAnchorRef.current = { engineTime: 0, perfMs: performance.now() };
        void recordTrackPlayHistory(track);
        void fetchSyncedLyricsForTrack(track);
      }

      void loadVideoClipForTrack(track, resumeAtSec);
    },
    [stopBgKeepAlive, recordTrackPlayHistory, fetchSyncedLyricsForTrack, loadVideoClipForTrack]
  );

  const handleVideoClipCandidateError = useCallback(
    (failedVideoId: string) => {
      const trk = videoClipTrack;
      if (!trk) return;
      if (!failedVideoClipIdsRef.current[trk.id]) {
        failedVideoClipIdsRef.current[trk.id] = new Set();
      }
      const failedSet = failedVideoClipIdsRef.current[trk.id];
      failedSet.add(failedVideoId);

      const remaining = videoClipCandidates.filter((c) => c?.ref && !failedSet.has(c.ref));
      if (remaining.length > 0) {
        resolvedVideoClipCacheRef.current[trk.id] = remaining;
        setVideoClipCandidates(remaining);
        setVideoClipCandidateIdx(0);
        setVideoClipError(null);
        return;
      }

      resolvedVideoClipCacheRef.current[trk.id] = [];
      setVideoClipCandidates([]);
      setVideoClipCandidateIdx(0);
      setVideoClipError(`Video clip asli untuk "${trk.title}" tidak tersedia untuk diputar.`);
    },
    [videoClipTrack, videoClipCandidates]
  );

  const handleCloseVideoClip = useCallback(
    async (resumeAtSec: number) => {
      const closingTrack = videoClipTrack || activeTrackRef.current;
      const shouldResumeAudio = videoClipWasPlayingAudioRef.current || resumeAtSec > 1.5;
      setVideoClipOpen(false);
      videoClipReqIdRef.current += 1;

      if (!closingTrack || !shouldResumeAudio) return;

      const safeResume = Math.max(0, Math.floor(resumeAtSec || 0));
      const sameLoadedYt =
        activeEngineRef.current === 'stream' &&
        ytReadyRef.current &&
        ytPlayerRef.current &&
        Boolean(currentYtVideoIdRef.current) &&
        activeTrackRef.current?.id === closingTrack.id &&
        closingTrack.source !== 'musicfy_ai';

      if (sameLoadedYt && ytPlayerRef.current) {
        userPausedRef.current = false;
        pausedByBackgroundRef.current = false;
        if (safeResume > 0) {
          try {
            ytPlayerRef.current.seekTo(safeResume, true);
          } catch {
            // ignore
          }
          setCurrentTime(safeResume);
          currentTimeRef.current = safeResume;
          playbackAnchorRef.current = { engineTime: safeResume, perfMs: performance.now() };
        }
        try {
          applyExactOutputVolume('stream');
          ytPlayerRef.current.playVideo();
          setIsPlaying(true);
        } catch {
          // ignore
        }
        return;
      }

      const isPodcastOrMusician = Boolean(
        closingTrack.streamUrl?.startsWith('/api/podcast/stream?') ||
          closingTrack.sourceUrl === '#podcast' ||
          closingTrack.streamUrl?.startsWith('/api/musician/stream/') ||
          closingTrack.sourceUrl === '#musician-upload'
      );
      if (closingTrack.source === 'musicfy_ai' || offlineMode || isPodcastOrMusician) {
        await playHtmlAudioFallback(closingTrack, true, null, safeResume);
        return;
      }

      if (safeResume > 1) {
        pendingResumeSeekRef.current = { trackId: closingTrack.id, sec: safeResume };
      }
      await loadAndPlayTrack(closingTrack, true);
    },
    [videoClipTrack, offlineMode, playHtmlAudioFallback, loadAndPlayTrack, applyExactOutputVolume]
  );

  const handleVideoClipPrev = useCallback(() => {
    const active = videoClipTrack || currentTrack;
    if (!active || queue.length === 0) return;
    const idx = queue.findIndex((t) => t.id === active.id);
    const prevIdx = idx > 0 ? idx - 1 : queue.length - 1;
    const prevTrack = queue[prevIdx];
    if (prevTrack) {
      handleOpenVideoClip(prevTrack, queue);
    }
  }, [videoClipTrack, currentTrack, queue, handleOpenVideoClip]);

  const handleVideoClipNext = useCallback(() => {
    const active = videoClipTrack || currentTrack;
    if (!active || queue.length === 0) return;
    const idx = queue.findIndex((t) => t.id === active.id);
    const nextIdx = idx >= 0 ? (idx + 1) % queue.length : 0;
    const nextTrack = queue[nextIdx];
    if (nextTrack) {
      handleOpenVideoClip(nextTrack, queue);
    }
  }, [videoClipTrack, currentTrack, queue, handleOpenVideoClip]);

  // Adaptive tempo-accurate lyric & progress sync loop anchored to playback clock (throttled to avoid 60fps root re-renders)
  useEffect(() => {
    if (!isPlaying) return;
    let rafId = 0;
    lastUiTimeCommitRef.current = 0;

    if (activeEngineRef.current === 'stream' && ytReadyRef.current && ytPlayerRef.current) {
      try {
        const t0 = ytPlayerRef.current.getCurrentTime?.() ?? 0;
        playbackAnchorRef.current = {
          engineTime: Number.isFinite(t0) ? t0 : 0,
          perfMs: performance.now(),
        };
      } catch {
        // ignore
      }
    } else if (activeEngineRef.current === 'audio' && audioRef.current) {
      const t0 = audioRef.current.currentTime;
      playbackAnchorRef.current = {
        engineTime: Number.isFinite(t0) ? t0 : 0,
        perfMs: performance.now(),
      };
    }

    const commitThrottledTime = (nextTimeSec: number, nowMs: number) => {
      currentTimeRef.current = nextTimeSec;
      const needsFineSync = lyricsDockOpenRef.current || nowPlayingModalOpenRef.current;
      const minIntervalMs = needsFineSync ? 110 : 480;
      if (nowMs - lastUiTimeCommitRef.current >= minIntervalMs) {
        lastUiTimeCommitRef.current = nowMs;
        setCurrentTime(nextTimeSec);
      }
    };

    const tick = (now: number) => {
      if (activeEngineRef.current === 'stream') {
        if (ytReadyRef.current && ytPlayerRef.current) {
          try {
            const ytTime = ytPlayerRef.current.getCurrentTime?.();
            if (typeof ytTime === 'number' && Number.isFinite(ytTime) && ytTime >= 0) {
              const anchor = playbackAnchorRef.current;
              const elapsedSinceAnchor = Math.max(0, (now - anchor.perfMs) / 1000);
              const isRecentSeekOrLoad = now - lastSeekAtMsRef.current < 900;

              if (Math.abs(ytTime - anchor.engineTime) > 0.025) {
                // YouTube's getCurrentTime() ticked forward (or user seeked).
                // Suppress tiny <0.35s backward decoder jitter unless a seek/reset just happened.
                if (
                  ytTime >= currentTimeRef.current - 0.06 ||
                  Math.abs(ytTime - currentTimeRef.current) > 0.45 ||
                  isRecentSeekOrLoad
                ) {
                  playbackAnchorRef.current = { engineTime: ytTime, perfMs: now };
                  commitThrottledTime(ytTime, now);
                }
              } else {
                // Smoothly bridge the ~220ms IFrame API quantization step without snapping backwards on >250ms ticks
                const extrapolated = anchor.engineTime + Math.min(0.30, elapsedSinceAnchor);
                const safeTime = isRecentSeekOrLoad ? extrapolated : Math.max(currentTimeRef.current, extrapolated);
                commitThrottledTime(safeTime, now);
              }
            }
          } catch {
            // ignore unready/detached stream frame read
          }
        }
      } else if (audioRef.current && !audioRef.current.paused) {
        const audioTime = audioRef.current.currentTime;
        playbackAnchorRef.current = { engineTime: audioTime, perfMs: now };
        commitThrottledTime(audioTime, now);
      }
      rafId = window.requestAnimationFrame(tick);
    };

    rafId = window.requestAnimationFrame(tick);
    return () => window.cancelAnimationFrame(rafId);
  }, [isPlaying]);

  // Keep playback & modal refs synchronized without triggering extra re-renders
  useEffect(() => {
    isPlayingRef.current = isPlaying;
  }, [isPlaying]);

  useEffect(() => {
    videoClipOpenRef.current = videoClipOpen;
  }, [videoClipOpen]);

  useEffect(() => {
    lyricsDockOpenRef.current = lyricsDockOpen;
  }, [lyricsDockOpen]);

  useEffect(() => {
    nowPlayingModalOpenRef.current = nowPlayingModalOpen;
  }, [nowPlayingModalOpen]);

  useEffect(() => {
    currentTimeRef.current = currentTime;
  }, [currentTime]);

  useEffect(() => {
    durationRef.current = duration;
  }, [duration]);

  // Background-safe 1s watchdog for MediaSession position, volume parity & uninterrupted background playback
  useEffect(() => {
    if (!isPlaying) return;

    const syncTick = () => {
      let pos = currentTimeRef.current;
      let dur = durationRef.current;

      // Enforce exact volume parity (no lowered background volume when no visible fade-in is active)
      if (fadeInTimerRef.current === null) {
        applyExactOutputVolume(activeEngineRef.current);
      }

      if (activeEngineRef.current === 'stream' && ytReadyRef.current && ytPlayerRef.current) {
        try {
          const ytState = ytPlayerRef.current.getPlayerState();
          const ytTime = ytPlayerRef.current.getCurrentTime();
          const ytDur = ytPlayerRef.current.getDuration();
          const nowMs = performance.now();
          const expectedVid = decodeMediaRef(currentYtVideoIdRef.current);
          let activeVid = '';
          try {
            const vd = (ytPlayerRef.current as unknown as { getVideoData?: () => { video_id?: string } }).getVideoData?.();
            if (vd && typeof vd.video_id === 'string') activeVid = vd.video_id;
          } catch {
            // ignore
          }
          const isMatchingVideo = !expectedVid || !activeVid || activeVid === expectedVid;
          const pastLoadGrace = nowMs - streamLoadAtMsRef.current > 2800;

          if (isMatchingVideo && streamConfirmedPlayingRef.current && Number.isFinite(ytDur) && ytDur > 15) {
            dur = ytDur;
            if (Math.abs(ytDur - durationRef.current) > 1.5) {
              setDuration(Math.round(ytDur));
            }
          }

          if (isMatchingVideo && (streamConfirmedPlayingRef.current || pastLoadGrace) && Number.isFinite(ytTime) && ytTime >= 0) {
            pos = ytTime;
            // Update React time from background watchdog only when rAF is paused or clock drifted > 1s
            if (document.visibilityState === 'hidden' || Math.abs(ytTime - currentTimeRef.current) > 1.0) {
              currentTimeRef.current = ytTime;
              playbackAnchorRef.current = { engineTime: ytTime, perfMs: nowMs };
              setCurrentTime(ytTime);
            }
          }

          const hasRealDur = isMatchingVideo && Number.isFinite(ytDur) && ytDur > 15;
          const reachedRealEnd =
            hasRealDur &&
            streamConfirmedPlayingRef.current &&
            pastLoadGrace &&
            nowMs - lastSeekAtMsRef.current > 2500 &&
            ((ytState === 0 && pos >= Math.max(ytDur - 8, ytDur * 0.92)) ||
              (ytState !== 3 && ytState !== 5 && ytState !== -1 && pos >= ytDur - 0.45));

          if (reachedRealEnd) {
            const rMode = repeatModeRef.current;
            if (rMode === 'one') {
              lastSeekAtMsRef.current = nowMs;
              currentTimeRef.current = 0;
              playbackAnchorRef.current = { engineTime: 0, perfMs: nowMs };
              ytPlayerRef.current.seekTo(0, true);
              applyExactOutputVolume('stream');
              ytPlayerRef.current.playVideo();
            } else if (rMode === 'playlist') {
              handleNextRef.current();
            } else {
              const q = queueRef.current;
              const idx = q.findIndex((t) => t.id === activeTrackRef.current?.id);
              if (idx >= 0 && idx + 1 < q.length) {
                handleNextRef.current();
              } else {
                setIsPlaying(false);
              }
            }
            return;
          }
          if (
            document.visibilityState === 'hidden' &&
            !userPausedRef.current &&
            !videoClipOpenRef.current &&
            (ytState === 2 || ytState === 5) &&
            bgResumeAttemptsRef.current < (isNativeAndroidApk() ? 120 : 5)
          ) {
            bgResumeAttemptsRef.current += 1;
            applyExactOutputVolume('stream');
            ytPlayerRef.current.playVideo();
          }
        } catch {
          // ignore
        }
      } else if (audioRef.current) {
        const audio = audioRef.current;
        const nowMs = performance.now();
        pos = audio.currentTime;
        if (Number.isFinite(audio.duration) && audio.duration > 15) {
          dur = audio.duration;
        }
        if (document.visibilityState === 'hidden' || Math.abs(pos - currentTimeRef.current) > 1.0) {
          currentTimeRef.current = pos;
          playbackAnchorRef.current = { engineTime: pos, perfMs: nowMs };
          setCurrentTime(pos);
        }
        // Track direct-stream progress and seamlessly fall back to IFrame if HTTP stream stalls mid-song
        const fb = directStreamFallbackRef.current;
        if (fb && fb.reqId === playRequestIdRef.current && fb.trackId === activeTrackRef.current?.id) {
          if (pos > directAudioStallRef.current.lastTime + 0.25) {
            directAudioStallRef.current = { lastTime: pos, lastAdvanceMs: nowMs };
          } else if (
            !audio.paused &&
            !audio.ended &&
            !userPausedRef.current &&
            nowMs - directAudioStallRef.current.lastAdvanceMs > 10000
          ) {
            directStreamFallbackRef.current = null;
            fb.fallbackToIframe(pos);
            return;
          }
        }
        if (audio.ended) {
          const expectedDur = activeTrackRef.current?.durationSec || 0;
          if (
            fb &&
            fb.reqId === playRequestIdRef.current &&
            fb.trackId === activeTrackRef.current?.id &&
            expectedDur > 30 &&
            pos < expectedDur - 15
          ) {
            directStreamFallbackRef.current = null;
            fb.fallbackToIframe(pos);
            return;
          }
          const rMode = repeatModeRef.current;
          if (rMode === 'one') {
            lastSeekAtMsRef.current = nowMs;
            currentTimeRef.current = 0;
            playbackAnchorRef.current = { engineTime: 0, perfMs: nowMs };
            audio.currentTime = 0;
            applyExactOutputVolume('audio');
            void audio.play().catch(() => {});
          } else if (rMode === 'playlist') {
            handleNextRef.current();
          } else {
            const q = queueRef.current;
            const idx = q.findIndex((t) => t.id === activeTrackRef.current?.id);
            if (idx >= 0 && idx + 1 < q.length) {
              handleNextRef.current();
            } else {
              setIsPlaying(false);
            }
          }
          return;
        }
        if (
          document.visibilityState === 'hidden' &&
          audio.paused &&
          !userPausedRef.current &&
          !videoClipOpenRef.current
        ) {
          applyExactOutputVolume('audio');
          void audio.play().catch(() => {});
        }
      }

      if ('mediaSession' in navigator && typeof navigator.mediaSession.setPositionState === 'function') {
        if (Number.isFinite(dur) && dur > 0) {
          try {
            navigator.mediaSession.setPositionState({
              duration: dur,
              playbackRate: 1,
              position: Math.max(0, Math.min(pos, dur)),
            });
          } catch {
            // ignore browsers rejecting out-of-range position state
          }
        }
      }
    };

    syncTick();
    const timer = window.setInterval(syncTick, 1000);
    return () => window.clearInterval(timer);
  }, [isPlaying, applyExactOutputVolume]);

  // Stop silent keep-alive bridge whenever playback pauses or stops (avoid audio focus conflict during playback)
  useEffect(() => {
    if (!isPlaying) {
      stopBgKeepAlive();
    }
  }, [isPlaying, stopBgKeepAlive]);

  // Sync MediaSession Metadata & PlaybackState across all devices (Android, iOS, macOS, Windows)
  useEffect(() => {
    if (!('mediaSession' in navigator)) {
      if (!currentTrack) {
        window.MusicfyNativeBg?.stopPlayback?.();
      } else {
        window.MusicfyNativeBg?.syncState?.(
          isPlaying,
          currentTrack.title,
          currentTrack.artist,
          currentTrack.album || 'Musicfy'
        );
      }
      return;
    }
    if (!currentTrack) {
      navigator.mediaSession.playbackState = 'none';
      window.MusicfyNativeBg?.stopPlayback?.();
      return;
    }

    const rawCover = currentTrack.coverUrl || COVER_VIRAL;
    let absCover = rawCover;
    try {
      absCover = new URL(rawCover, window.location.origin).href;
    } catch {
      absCover = rawCover;
    }

    navigator.mediaSession.metadata = new MediaMetadata({
      title: currentTrack.title,
      artist: currentTrack.artist,
      album: currentTrack.album || 'Musicfy',
      artwork: [
        { src: absCover, sizes: '96x96' },
        { src: absCover, sizes: '192x192' },
        { src: absCover, sizes: '512x512' },
      ],
    });
    navigator.mediaSession.playbackState = isPlaying ? 'playing' : 'paused';

    window.MusicfyNativeBg?.syncState?.(
      isPlaying,
      currentTrack.title,
      currentTrack.artist,
      currentTrack.album || 'Musicfy'
    );

    if (typeof navigator.mediaSession.setPositionState === 'function') {
      const dur = durationRef.current || currentTrack.durationSec || 0;
      if (Number.isFinite(dur) && dur > 0) {
        try {
          navigator.mediaSession.setPositionState({
            duration: dur,
            playbackRate: isPlaying ? 1 : 0,
            position: Math.max(0, Math.min(currentTimeRef.current, dur)),
          });
        } catch {
          // ignore
        }
      }
    }
  }, [currentTrack, isPlaying]);

  // Media Session Action Handlers for Background / Lock-screen / Headset Playback
  useEffect(() => {
    if (!('mediaSession' in navigator)) return;
    const safeHandle = (action: MediaSessionAction, handler: MediaSessionActionHandler | null) => {
      try {
        navigator.mediaSession.setActionHandler(action, handler);
      } catch {
        // some browsers don't support all optional actions like stop/seekbackward
      }
    };

    safeHandle('play', () => {
      userPausedRef.current = false;
      pausedByBackgroundRef.current = false;
      if (!isPlayingRef.current) {
        void handleTogglePlay();
      }
    });
    safeHandle('pause', () => {
      userPausedRef.current = true;
      pausedByBackgroundRef.current = false;
      if (isPlayingRef.current) {
        void handleTogglePlay();
      }
    });
    safeHandle('stop', () => {
      userPausedRef.current = true;
      pausedByBackgroundRef.current = false;
      stopBgKeepAlive();
      if (activeEngineRef.current === 'stream' && ytReadyRef.current && ytPlayerRef.current) {
        try {
          ytPlayerRef.current.pauseVideo?.();
        } catch {
          // ignore
        }
      } else if (audioRef.current) {
        audioRef.current.pause();
      }
      setIsPlaying(false);
    });
    safeHandle('previoustrack', () => handlePrev());
    safeHandle('nexttrack', () => handleNext());
    safeHandle('seekto', (details) => {
      if (typeof details.seekTime === 'number') handleSeek(details.seekTime);
    });
    safeHandle('seekbackward', (details) => {
      const offset = details.seekOffset || 10;
      handleSeek(Math.max(0, currentTimeRef.current - offset));
    });
    safeHandle('seekforward', (details) => {
      const offset = details.seekOffset || 10;
      handleSeek(Math.min(durationRef.current || currentTimeRef.current + offset, currentTimeRef.current + offset));
    });

    const handleNativeMediaAction = (event: Event) => {
      const action = (event as CustomEvent<string>).detail;
      if (action === 'toggle') {
        if (isPlayingRef.current) {
          userPausedRef.current = true;
          pausedByBackgroundRef.current = false;
        } else {
          userPausedRef.current = false;
          pausedByBackgroundRef.current = false;
        }
        void handleTogglePlay();
      } else if (action === 'play') {
        userPausedRef.current = false;
        pausedByBackgroundRef.current = false;
        if (!isPlayingRef.current) void handleTogglePlay();
      } else if (action === 'pause') {
        userPausedRef.current = true;
        pausedByBackgroundRef.current = false;
        if (isPlayingRef.current) void handleTogglePlay();
      } else if (action === 'prev') {
        handlePrev();
      } else if (action === 'next') {
        handleNext();
      } else if (action === 'stop') {
        userPausedRef.current = true;
        pausedByBackgroundRef.current = false;
        stopBgKeepAlive();
        if (activeEngineRef.current === 'stream' && ytReadyRef.current && ytPlayerRef.current) {
          try {
            ytPlayerRef.current.pauseVideo?.();
          } catch {
            // ignore
          }
        } else if (audioRef.current) {
          audioRef.current.pause();
        }
        setIsPlaying(false);
      }
    };

    window.addEventListener('musicfy-native-media-action', handleNativeMediaAction);
    return () => {
      window.removeEventListener('musicfy-native-media-action', handleNativeMediaAction);
    };
  }, [handleTogglePlay, handlePrev, handleNext, handleSeek, stopBgKeepAlive]);

  // Screen Wake Lock & Cross-Device Background Audio Continuity
  useEffect(() => {
    let wakeLock: any = null;
    const requestWakeLock = async () => {
      if ('wakeLock' in navigator && isPlayingRef.current && document.visibilityState === 'visible') {
        try {
          wakeLock = await (navigator as any).wakeLock.request('screen');
        } catch {
          // ignore if denied or not allowed
        }
      }
    };

    if (isPlaying) {
      void requestWakeLock();
    } else if (wakeLock) {
      wakeLock.release().catch(() => {});
      wakeLock = null;
    }

    const handleVisibilityOrFocus = async () => {
      if (document.visibilityState === 'hidden') {
        lastHiddenAtRef.current = performance.now();
        bgResumeAttemptsRef.current = 0;
        cancelAudioFadeIn();
        applyExactOutputVolume(activeEngineRef.current);

        if (!isPlayingRef.current || userPausedRef.current || videoClipOpenRef.current) return;

        if (activeEngineRef.current === 'audio') {
          if (audioRef.current && audioRef.current.paused) {
            await audioRef.current.play().catch(() => {});
          }
          window.setTimeout(() => {
            if (
              document.visibilityState === 'hidden' &&
              activeEngineRef.current === 'audio' &&
              !userPausedRef.current &&
              !videoClipOpenRef.current &&
              audioRef.current &&
              audioRef.current.paused &&
              !audioRef.current.ended
            ) {
              void audioRef.current.play().catch(() => {});
            }
          }, 220);
        } else if (activeEngineRef.current === 'stream') {
          window.setTimeout(() => {
            if (
              document.visibilityState === 'hidden' &&
              activeEngineRef.current === 'stream' &&
              !userPausedRef.current &&
              !videoClipOpenRef.current &&
              ytReadyRef.current &&
              ytPlayerRef.current
            ) {
              try {
                const st = ytPlayerRef.current.getPlayerState();
                applyExactOutputVolume('stream');
                if (st === 2 || st === 5) {
                  ytPlayerRef.current.playVideo();
                }
              } catch {
                // ignore
              }
            }
          }, 180);
        }
        return;
      }

      // Returning to foreground (visible / focus / pageshow)
      void requestWakeLock();
      applyExactOutputVolume(activeEngineRef.current);
      if (!userPausedRef.current && !videoClipOpenRef.current && (pausedByBackgroundRef.current || isPlayingRef.current)) {
        bgResumeAttemptsRef.current = 0;
        if (activeEngineRef.current === 'stream' && ytReadyRef.current && ytPlayerRef.current) {
          try {
            const st = ytPlayerRef.current.getPlayerState();
            if (st === 2 || st === 5) {
              pausedByBackgroundRef.current = false;
              ytPlayerRef.current.playVideo();
              setIsPlaying(true);
            }
          } catch {
            // ignore
          }
        } else if (activeEngineRef.current === 'audio' && audioRef.current && audioRef.current.paused) {
          pausedByBackgroundRef.current = false;
          await audioRef.current.play().catch(() => {});
        }
      }
    };

    document.addEventListener('visibilitychange', handleVisibilityOrFocus);
    window.addEventListener('focus', handleVisibilityOrFocus);
    window.addEventListener('pageshow', handleVisibilityOrFocus);
    return () => {
      document.removeEventListener('visibilitychange', handleVisibilityOrFocus);
      window.removeEventListener('focus', handleVisibilityOrFocus);
      window.removeEventListener('pageshow', handleVisibilityOrFocus);
      if (wakeLock) {
        wakeLock.release().catch(() => {});
      }
    };
  }, [isPlaying, cancelAudioFadeIn, applyExactOutputVolume]);

  // Volume sync across both engines
  useEffect(() => {
    volumeRef.current = volume;
    mutedRef.current = muted;
    cancelAudioFadeIn();
    applyExactOutputVolume();
  }, [volume, muted, cancelAudioFadeIn, applyExactOutputVolume]);

  // Cleanup active blob URL & animations on unmount
  useEffect(() => {
    return () => {
      cancelAudioFadeIn();
      clearBgRetryTimer();
      clearPodcastFallbackWatchdog();
      clearStreamStartWatchdog();
      if (activeBlobUrlRef.current) URL.revokeObjectURL(activeBlobUrlRef.current);
      if (bgKeepAliveBlobUrlRef.current) URL.revokeObjectURL(bgKeepAliveBlobUrlRef.current);
    };
  }, [cancelAudioFadeIn, clearBgRetryTimer, clearPodcastFallbackWatchdog, clearStreamStartWatchdog]);

  // --- Handlers: Offline, Likes, Genres, Follow Artists, Notifications, Playlists, AI Tracks ---
  const handleToggleOfflineSave = async (track: Track) => {
    if (savingOfflineId === track.id) return;
    const ownerUid = activeUserUidRef.current || 'guest';
    if (offlineIdSet.has(track.id)) {
      await removeTrackOffline(track.id, ownerUid);
      await refreshOfflineTracks(ownerUid);
      showToast(`"${track.title}" dihapus dari penyimpanan offline.`);
      return;
    }
    setSavingOfflineId(track.id);
    try {
      await saveTrackOffline(track, quality, ownerUid);
      await refreshOfflineTracks(ownerUid);
      showToast(`"${track.title}" tersimpan offline dalam kualitas ${quality === 'lossless' ? 'Lossless' : quality}.`);
    } catch (err) {
      showToast(
        err instanceof Error
          ? err.message
          : `Lagu "${track.title}" hanya mendukung pemutaran penuh secara online.`
      );
    } finally {
      setSavingOfflineId(null);
    }
  };

  const handleToggleLikeTrack = async (track: Track) => {
    if (!user) {
      showToast('Masuk dengan Google terlebih dahulu untuk menyimpan lagu ke daftar favorit akun Anda.');
      void handleGoogleSignIn();
      return;
    }
    const safeId = (track.id || `trk_${Date.now()}`).replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 128) || `trk_${Date.now()}`;
    const likeRef = doc(db, 'users', user.uid, 'likedTracks', safeId);
    const alreadyLiked = likedTrackIdSet.has(safeId) || likedTrackIdSet.has(track.id);
    const normalizedSource = track.source === 'musicfy_ai' ? 'musicfy_ai' : 'musicfy_catalog';
    const safeDur = Math.max(1, Math.min(1800, Math.round(Number(track.durationSec) || 210)));

    try {
      if (alreadyLiked) {
        await deleteDoc(likeRef);
        showToast(`"${track.title}" dihapus dari Lagu Disukai.`);
      } else {
        await setDoc(likeRef, {
          trackId: safeId,
          title: (track.title || 'Lagu').slice(0, 120),
          artist: (track.artist || 'Artis').slice(0, 120),
          album: (track.album || 'Single').slice(0, 120),
          genre: (track.genre || 'Pop').slice(0, 50),
          coverUrl: (cloakArtworkUrl(track.coverUrl) || track.coverUrl || COVER_VIRAL).slice(0, 500),
          durationSec: safeDur,
          source: normalizedSource,
          likedAt: serverTimestamp(),
        });
        showToast(`"${track.title}" disimpan ke Lagu Disukai akun Anda.`);
      }
    } catch (err) {
      handleFirestoreError(err, alreadyLiked ? OperationType.DELETE : OperationType.CREATE, `users/${user.uid}/likedTracks/${safeId}`);
    }
  };

  const handleSaveAccountPersonalization = async (payload: {
    favoriteGenres: string[];
    preferredMood: string;
    preferredVibeSource: string;
    preferredQuality: AudioQuality;
  }) => {
    if (!user) return;
    setSavingAccountPrefs(true);
    try {
      setFavoriteGenres(payload.favoriteGenres);
      setPreferredMood(payload.preferredMood);
      setPreferredVibeSource(payload.preferredVibeSource);
      setQuality(payload.preferredQuality);
      setOnboardingCompleted(true);
      await syncUserPrefs({
        favoriteGenres: payload.favoriteGenres,
        preferredMood: payload.preferredMood,
        preferredVibeSource: payload.preferredVibeSource,
        preferredQuality: payload.preferredQuality,
        onboardingCompleted: true,
      });
      setAccountModalOpen(false);
      showToast('Personalisasi akun disimpan! Memperbarui daftar lagu khusus Anda...');
      void loadPersonalizedFeed(true);
    } finally {
      setSavingAccountPrefs(false);
    }
  };

  const handleToggleGenre = (genre: string) => {
    const next = favoriteGenres.includes(genre)
      ? favoriteGenres.filter((g) => g !== genre)
      : [...favoriteGenres, genre].slice(0, 10);
    setFavoriteGenres(next);
    if (!user) {
      localStorage.setItem('musicfy_genres_guest', JSON.stringify(next));
    }
    void syncUserPrefs({ favoriteGenres: next });
  };

  const handleToggleFollowArtist = (artistId: string, artistName: string) => {
    const exists = followedArtistIds.includes(artistId);
    const next = exists
      ? followedArtistIds.filter((id) => id !== artistId)
      : [...followedArtistIds, artistId].slice(0, 50);
    setFollowedArtistIds(next);
    if (!user) {
      localStorage.setItem('musicfy_followed_artists_guest', JSON.stringify(next));
    }
    void syncUserPrefs({ followedArtistIds: next });
    showToast(
      exists
        ? `Berhenti mengikuti ${artistName}.`
        : `Mengikuti ${artistName}. Notifikasi rilis terbaru aktif.`
    );
  };

  const followedReleases = useMemo(
    () => ARTIST_RELEASES.filter((r) => followedArtistIds.includes(r.artistId)),
    [followedArtistIds]
  );

  const unreadNotificationsCount = useMemo(
    () => followedReleases.filter((r) => !readReleaseIds.includes(r.id)).length,
    [followedReleases, readReleaseIds]
  );

  const markAllReleasesRead = () => {
    const allIds = Array.from(new Set([...readReleaseIds, ...followedReleases.map((r) => r.id)])).slice(0, 100);
    setReadReleaseIds(allIds);
    if (!user) {
      localStorage.setItem('musicfy_read_releases_guest', JSON.stringify(allIds));
    }
    void syncUserPrefs({ readReleaseIds: allIds });
  };

  const handleCreatePlaylist = async (title: string, description: string, isCollaborative = false) => {
    if (!user) return;
    const shareCode = `MFY-${Math.random().toString(36).substring(2, 6).toUpperCase()}`;
    try {
      const docRef = await addDoc(collection(db, 'playlists'), {
        title: title.slice(0, 80),
        description: description.slice(0, 300),
        ownerId: user.uid,
        ownerName: (user.displayName || 'Pengguna Musicfy').slice(0, 100),
        shareCode,
        isCollaborative,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      // Create owner member doc (Master Gate)
      await setDoc(doc(db, 'playlists', docRef.id, 'members', user.uid), {
        uid: user.uid,
        displayName: (user.displayName || 'Pengguna Musicfy').slice(0, 100),
        photoURL: (user.photoURL || '').slice(0, 500),
        role: 'owner',
        joinedAt: serverTimestamp(),
      });
      setActivePlaylistId(docRef.id);
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, 'playlists');
    }
  };

  const handleTogglePlaylistCollaborative = async (playlistId: string, isCollaborative: boolean) => {
    if (!user) {
      handleGoogleSignIn();
      return;
    }
    const targetPl = playlists.find((p) => p.id === playlistId);
    if (!targetPl || targetPl.ownerId !== user.uid) {
      showToast('Hanya pemilik daftar putar yang dapat mengubah pengaturan kolaborasi.');
      return;
    }
    const path = `playlists/${playlistId}`;
    try {
      await updateDoc(doc(db, 'playlists', playlistId), {
        isCollaborative,
        updatedAt: serverTimestamp(),
      });
      showToast(
        isCollaborative
          ? `"${targetPl.title}" sekarang terbuka untuk Kolaborasi.`
          : `"${targetPl.title}" kini bersifat Pribadi dan tidak dapat dilihat akun lain.`
      );
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, path);
    }
  };

  const handleAddTrackToPlaylist = async (playlistId: string, track: Track) => {
    if (!user) {
      handleGoogleSignIn();
      return;
    }
    const targetPl = playlists.find((p) => p.id === playlistId);
    if (targetPl && !targetPl.isCollaborative && targetPl.ownerId !== user.uid) {
      showToast('Daftar putar ini bersifat pribadi.');
      return;
    }

    if (!targetPl || targetPl.ownerId !== user.uid) {
      try {
        const memberRef = doc(db, 'playlists', playlistId, 'members', user.uid);
        const memberSnap = await getDoc(memberRef);
        if (!memberSnap.exists()) {
          await setDoc(memberRef, {
            uid: user.uid,
            displayName: (user.displayName || 'Teman Musicfy').slice(0, 100),
            photoURL: (user.photoURL || '').slice(0, 500),
            role: 'editor',
            joinedAt: serverTimestamp(),
          });
        }
      } catch (err) {
        console.warn('Membership check/join warning:', err);
      }
    }

    const safeTrackId = (track.id ? track.id.replace(/[^a-zA-Z0-9_-]/g, '_') : `trk_${Date.now()}`).slice(0, 128) || `trk_${Date.now()}`;
    const normalizedSource = track.source === 'musicfy_ai' ? 'musicfy_ai' : 'musicfy_catalog';

    const safeTitle = (track.title || 'Lagu Tanpa Judul').slice(0, 120);
    const safeArtist = (track.artist || 'Artis').slice(0, 120);
    const safeAlbum = (track.album || 'Single').slice(0, 120);
    const safeCover = (cloakArtworkUrl(track.coverUrl) || track.coverUrl || COVER_VIRAL).slice(0, 500);
    const safeDuration = Math.max(1, Math.min(1800, Math.round(Number(track.durationSec) || 210)));
    const safeBpm = Math.max(40, Math.min(240, Math.round(Number(track.bpm) || 96)));
    const safeKey = (track.musicalKey || 'C Major').slice(0, 24);
    let safeStreamUrl: string | undefined;
    if (track.streamUrl && typeof track.streamUrl === 'string') {
      const trimmedStream = track.streamUrl.trim();
      if (trimmedStream.startsWith('/api/podcast/stream?')) {
        if (trimmedStream.length <= 500) {
          safeStreamUrl = trimmedStream;
        } else {
          try {
            const parsed = new URL(trimmedStream, 'http://localhost');
            const compact = new URLSearchParams();
            const ep = parsed.searchParams.get('ep');
            const p = parsed.searchParams.get('p');
            if (ep) compact.set('ep', ep);
            if (p) compact.set('p', p);
            const compactStr = `/api/podcast/stream?${compact.toString()}`;
            if (ep && compactStr.length <= 500) {
              safeStreamUrl = compactStr;
            }
          } catch {
            // ignore malformed streamUrl
          }
        }
      } else if (trimmedStream.startsWith('/api/musician/stream/') && trimmedStream.length <= 500) {
        safeStreamUrl = trimmedStream;
      }
    }

    const tracksPath = `playlists/${playlistId}/tracks`;
    try {
      const existingSnap = await getDocs(collection(db, tracksPath));
      const isDuplicate = existingSnap.docs.some((docSnap) => {
        const data = docSnap.data();
        const existingId = data.trackId || '';
        const existingSig = `${(data.title || '').trim().toLowerCase()}::${(data.artist || '').trim().toLowerCase()}`;
        const newSig = `${safeTitle.trim().toLowerCase()}::${safeArtist.trim().toLowerCase()}`;
        return existingId === safeTrackId || existingSig === newSig;
      });

      if (isDuplicate) {
        showToast(`"${safeTitle}" sudah ada di dalam daftar putar ini.`);
        return;
      }

      const trackPayload: Record<string, unknown> = {
        trackId: safeTrackId,
        title: safeTitle,
        artist: safeArtist,
        album: safeAlbum,
        source: normalizedSource,
        coverUrl: safeCover,
        durationSec: safeDuration,
        bpm: safeBpm,
        musicalKey: safeKey,
        addedByUid: user.uid,
        addedByName: (user.displayName || 'Pengguna Musicfy').slice(0, 100),
        addedAt: serverTimestamp(),
      };
      if (safeStreamUrl) {
        trackPayload.streamUrl = safeStreamUrl;
      }

      await addDoc(collection(db, tracksPath), trackPayload);
      showToast(
        targetPl && !targetPl.isCollaborative
          ? `"${safeTitle}" ditambahkan ke daftar putar pribadi!`
          : `"${safeTitle}" ditambahkan ke daftar putar kolaboratif!`
      );
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, tracksPath);
    }
  };

  const handleRemoveTrackFromPlaylist = async (playlistId: string, itemId: string) => {
    const path = `playlists/${playlistId}/tracks/${itemId}`;
    try {
      await deleteDoc(doc(db, 'playlists', playlistId, 'tracks', itemId));
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, path);
    }
  };

  const handleDeletePlaylist = async (playlistId: string) => {
    const path = `playlists/${playlistId}`;
    try {
      await deleteDoc(doc(db, 'playlists', playlistId));
      if (activePlaylistId === playlistId) {
        setActivePlaylistId(null);
      }
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, path);
    }
  };

  const mapPlaylistItemToTrack = (item: PlaylistTrackItem): Track => {
    const found = combinedCatalog.find(
      (c) => c.id === item.trackId || c.id.replace(/[^a-zA-Z0-9_-]/g, '_') === item.trackId
    );
    if (found) return found;
    const isPodcastItem = Boolean(item.streamUrl?.startsWith('/api/podcast/stream?'));
    const isMusicianItem = Boolean(item.streamUrl?.startsWith('/api/musician/stream/'));
    return {
      id: item.trackId,
      title: item.title,
      artist: item.artist,
      artistId: isPodcastItem ? 'artist_podcast' : 'artist_collab',
      album: item.album || (isPodcastItem ? 'Podcast' : 'Daftar Putar Kolaboratif'),
      albumId: isPodcastItem ? 'alb_podcast' : 'alb_collab',
      genre: isPodcastItem ? 'Podcast' : 'Pop Indonesia',
      mood: isPodcastItem ? 'Podcast Audio' : 'Kolaborasi',
      source: item.source,
      sourceUrl: isPodcastItem ? '#podcast' : isMusicianItem ? '#musician-upload' : '#collab',
      streamUrl: item.streamUrl,
      coverUrl: item.coverUrl || COVER_HERO,
      durationSec: item.durationSec,
      bpm: item.bpm || 96,
      musicalKey: item.musicalKey || (isPodcastItem ? 'Podcast' : 'C Major'),
      chords: ['Cmaj7', 'Am7', 'Fmaj7', 'G6'],
      lyrics: [],
      releaseYear: 2025,
    };
  };

  const handlePlayPlaylistTracks = (items: PlaylistTrackItem[], startIndex = 0) => {
    if (items.length === 0) return;
    const mapped = items.map(mapPlaylistItemToTrack);
    handlePlayTrack(mapped[startIndex] || mapped[0], mapped);
  };

  const handleOpenPlaylistVideoClip = (items: PlaylistTrackItem[], startIndex = 0) => {
    if (items.length === 0) return;
    const mapped = items.map(mapPlaylistItemToTrack);
    handleOpenVideoClip(mapped[startIndex] || mapped[0], mapped);
  };

  const handleSaveAiTrack = async (trackData: Omit<AiComposedTrack, 'id' | 'createdAt'>) => {
    if (!user) return;
    try {
      await addDoc(collection(db, 'aiTracks'), {
        ...trackData,
        createdAt: serverTimestamp(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, 'aiTracks');
    }
  };

  const handleDeleteAiTrack = async (trackId: string) => {
    try {
      await deleteDoc(doc(db, 'aiTracks', trackId));
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `aiTracks/${trackId}`);
    }
  };

  const handleCreateMusicianTrack = async (payload: MusicianUploadSubmitPayload) => {
    if (!user) return;
    try {
      await addDoc(collection(db, 'musicianTracks'), {
        ownerId: user.uid,
        title: payload.title,
        artistName: payload.artistName,
        album: payload.album,
        genre: payload.genre,
        mood: payload.mood,
        ...(payload.description ? { description: payload.description } : {}),
        releaseYear: payload.releaseYear,
        durationSec: payload.durationSec,
        bpm: payload.bpm,
        musicalKey: payload.musicalKey,
        lyricsLrc: payload.lyricsLrc,
        streamUrl: payload.streamUrl,
        ...(payload.coverUrl ? { coverUrl: payload.coverUrl } : {}),
        isPublished: payload.isPublished,
        playCount: 0,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, 'musicianTracks');
    }
  };

  const handleUpdateMusicianTrack = async (trackId: string, patch: Partial<MusicianUploadSubmitPayload>) => {
    if (!user) return;
    try {
      await updateDoc(doc(db, 'musicianTracks', trackId), {
        ...patch,
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `musicianTracks/${trackId}`);
    }
  };

  const handleDeleteMusicianTrack = async (trackId: string) => {
    try {
      await deleteDoc(doc(db, 'musicianTracks', trackId));
      showToast('Rilisan lagu musisi berhasil dihapus.');
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `musicianTracks/${trackId}`);
    }
  };

  const handleGoogleSignIn = async () => {
    if (isLoggingIn) return;
    setIsLoggingIn(true);
    try {
      const res = await signInWithGoogle();
      if (res) {
        showToast('Berhasil masuk dengan akun Google!');
      } else if (isNativeAndroidApk()) {
        showToast('Login Google dibatalkan atau belum diselesaikan di browser.');
      }
    } catch (err) {
      console.error('Sign-in error:', err);
      showToast(
        isNativeAndroidApk()
          ? 'Gagal menyelesaikan login Google. Pastikan koneksi stabil dan domain aktif di Firebase.'
          : 'Login Google dibatalkan atau popup diblokir browser.'
      );
    } finally {
      setIsLoggingIn(false);
    }
  };

  // Refresh Recommendations Handler (fetches fresh viral & Indonesian hits from backend)
  const handleRefreshRecommendations = useCallback(
    async (category: 'viral' | 'indonesian' | 'all') => {
      const nextPage = refreshPage + 1;
      setRefreshPage(nextPage);
      setRefreshingCategory(category);
      try {
        const res = await fetch(`/api/recommendations/refresh?category=${category}&page=${nextPage}`);
        const data = await res.json();
        if (!res.ok) {
          throw new Error(data.error || 'Gagal memperbarui rekomendasi.');
        }

        const coverPool = [COVER_VIRAL, COVER_INDO_POP, COVER_INDO_INDIE, COVER_AKUSTIK, COVER_CITY_RNB];
        const fetchedTracks: Track[] = (data.tracks ?? []).map(
          (
            item: {
              id: string;
              title: string;
              artist: string;
              album: string;
              genre: string;
              durationSec: number;
              releaseYear: number;
              streamUrl?: string;
              category: 'viral' | 'indonesian_famous';
            },
            idx: number
          ) => ({
            id: item.id,
            title: item.title,
            artist: item.artist,
            artistId: 'artist_musicfy',
            album: item.album,
            albumId: `dyn_${item.category}`,
            genre: item.genre,
            mood: item.category === 'viral' ? 'Trending Terbaru' : 'Populer Nusantara',
            source: 'musicfy_catalog',
            sourceUrl: '#musicfy',
            streamUrl: cloakAudioUrl(item.streamUrl),
            coverUrl: coverPool[(nextPage + idx) % coverPool.length],
            durationSec: item.durationSec || 210,
            bpm: 94,
            musicalKey: 'C Major',
            chords: ['Cmaj7', 'Am7', 'Fmaj7', 'G6'],
            isViral: item.category === 'viral',
            isIndonesianClassic: item.category === 'indonesian_famous',
            releaseYear: item.releaseYear || 2025,
            lyrics: [],
          })
        );

        const fetchedAlbums: Album[] = (data.albums ?? []).map(
          (
            alb: {
              id: string;
              title: string;
              artist: string;
              category: 'viral' | 'indonesian_famous';
              description: string;
              genre: string;
              releaseYear: number;
              trackIds: string[];
            },
            idx: number
          ) => ({
            id: alb.id,
            title: alb.title,
            artist: alb.artist,
            artistId: 'artist_musicfy',
            category: alb.category,
            description: alb.description,
            coverUrl: coverPool[(nextPage + idx) % coverPool.length],
            releaseYear: alb.releaseYear || 2025,
            source: 'musicfy_catalog',
            genre: alb.genre,
            trackIds: alb.trackIds,
          })
        );

        setCatalogTracks((prev) => {
          const map = new Map(prev.map((t) => [t.id, t]));
          for (const trk of fetchedTracks) {
            map.set(trk.id, trk);
          }
          return Array.from(map.values());
        });

        setCatalogAlbums((prev) => {
          const rotateIds = (ids: string[]) => {
            if (ids.length <= 4) return ids;
            const shift = (nextPage * 7) % ids.length;
            return [...ids.slice(shift), ...ids.slice(0, shift)];
          };

          const baseAlbums = prev
            .filter((a) => !a.id.startsWith('dyn_') || (category !== 'all' && ((category === 'viral' && a.category !== 'viral') || (category === 'indonesian' && a.category !== 'indonesian_famous'))))
            .map((a) => {
              const shouldRotate =
                category === 'all' ||
                (category === 'viral' && a.category === 'viral') ||
                (category === 'indonesian' && a.category === 'indonesian_famous');
              return shouldRotate ? { ...a, trackIds: rotateIds(a.trackIds) } : a;
            });

          // Also enrich Lagu Viral Top 50+ with newly fetched viral tracks at the front
          const freshViralIds = fetchedTracks.filter((t) => t.isViral).map((t) => t.id);
          const updatedBase = baseAlbums.map((a) => {
            if (a.id === 'alb_lagu_viral_id' && freshViralIds.length > 0) {
              const merged = Array.from(new Set([...freshViralIds, ...a.trackIds]));
              return { ...a, trackIds: merged };
            }
            return a;
          });

          return [...fetchedAlbums, ...updatedBase];
        });

        if (category === 'viral') {
          const firstViralDyn = fetchedAlbums.find((a) => a.category === 'viral');
          if (firstViralDyn && firstViralDyn.trackIds.length > 0) {
            setSelectedAlbumId(firstViralDyn.id);
            setTrackListScope('album');
          }
        } else if (category === 'indonesian') {
          const firstIndoDyn = fetchedAlbums.find((a) => a.category === 'indonesian_famous');
          if (firstIndoDyn && firstIndoDyn.trackIds.length > 0) {
            setSelectedAlbumId(firstIndoDyn.id);
            setTrackListScope('album');
          }
        }

        showToast(`Rekomendasi terbaru dimuat (${fetchedTracks.length} lagu baru ditambahkan).`);
      } catch (err) {
        showToast(err instanceof Error ? err.message : 'Gagal memperbarui rekomendasi.');
      } finally {
        setRefreshingCategory(null);
      }
    },
    [refreshPage, showToast]
  );

  // Albums & Tracks for Home
  const viralAlbums = useMemo(
    () => catalogAlbums.filter((a) => a.category === 'viral'),
    [catalogAlbums]
  );

  const indonesianAlbums = useMemo(
    () => catalogAlbums.filter((a) => a.category === 'indonesian_famous'),
    [catalogAlbums]
  );

  const totalViralTrackCount = useMemo(
    () => catalogTracks.filter((t) => t.isViral).length,
    [catalogTracks]
  );

  const totalIndoTrackCount = useMemo(
    () => catalogTracks.filter((t) => t.isIndonesianClassic).length,
    [catalogTracks]
  );

  const selectedAlbum = useMemo(
    () => catalogAlbums.find((a) => a.id === selectedAlbumId) ?? catalogAlbums[0],
    [catalogAlbums, selectedAlbumId]
  );

  const selectedAlbumTracks = useMemo(() => {
    const base = selectedAlbum.trackIds
      .map((id) => trackMap.get(id))
      .filter((t): t is Track => Boolean(t));

    if (selectedAlbum.id !== 'alb_lagu_viral_id' || todayScheduledTracks.length === 0) {
      return base;
    }

    const seenIds = new Set<string>();
    const seenSigs = new Set<string>();
    const merged: Track[] = [];
    const orderedSources = dailyManualUpdated
      ? [...base, ...todayScheduledTracks]
      : [...todayScheduledTracks, ...base];
    for (const trk of orderedSources) {
      const sig = `${trk.title.trim().toLowerCase()}::${trk.artist.trim().toLowerCase()}`;
      if (seenIds.has(trk.id) || seenSigs.has(sig)) continue;
      seenIds.add(trk.id);
      seenSigs.add(sig);
      merged.push(trk);
    }
    return merged;
  }, [selectedAlbum, trackMap, todayScheduledTracks, dailyManualUpdated]);

  const availableGenres = useMemo(() => {
    const counts = new Map<string, number>();
    for (const trk of catalogTracks) {
      const g = (trk.genre || 'Pop').trim();
      counts.set(g, (counts.get(g) ?? 0) + 1);
    }
    const favSet = new Set(favoriteGenres);
    return Array.from(counts.entries())
      .map(([name, count]) => ({ name, count, isFavorite: favSet.has(name) }))
      .sort((a, b) => {
        if (a.isFavorite !== b.isFavorite) return a.isFavorite ? -1 : 1;
        return b.count - a.count || a.name.localeCompare(b.name);
      });
  }, [catalogTracks, favoriteGenres]);

  const filteredAllTracks = useMemo(() => {
    const baseTracks =
      selectedGenreFilter === 'Semua'
        ? catalogTracks
        : catalogTracks.filter(
            (t) => (t.genre || 'Pop').trim().toLowerCase() === selectedGenreFilter.toLowerCase()
          );

    const matchingScheduled =
      selectedGenreFilter === 'Semua'
        ? todayScheduledTracks
        : todayScheduledTracks.filter(
            (t) => (t.genre || 'Pop').trim().toLowerCase() === selectedGenreFilter.toLowerCase()
          );

    if (matchingScheduled.length === 0) return baseTracks;

    const seenIds = new Set<string>();
    const seenSigs = new Set<string>();
    const merged: Track[] = [];
    for (const trk of [...matchingScheduled, ...baseTracks]) {
      const sig = `${trk.title.trim().toLowerCase()}::${trk.artist.trim().toLowerCase()}`;
      if (seenIds.has(trk.id) || seenSigs.has(sig)) continue;
      seenIds.add(trk.id);
      seenSigs.add(sig);
      merged.push(trk);
    }
    return merged;
  }, [catalogTracks, selectedGenreFilter, todayScheduledTracks]);

  const displayedMainTracks = useMemo(
    () => (trackListScope === 'all' ? filteredAllTracks : selectedAlbumTracks),
    [trackListScope, filteredAllTracks, selectedAlbumTracks]
  );

  const nowPlayingContextList = useMemo<{
    mode: 'album' | 'behavior';
    title: string;
    subtitle: string;
    tracks: Track[];
  }>(() => {
    if (!currentTrack) {
      return {
        mode: 'behavior',
        title: 'Rekomendasi Behavior Akun',
        subtitle: '',
        tracks: [],
      };
    }

    const nonGroupAlbumIds = new Set([
      'alb_dsp_search',
      'alb_personalized',
      'alb_liked',
      'alb_history',
      'alb_collab',
    ]);

    const isFromNonGroup =
      currentTrack.source === 'musicfy_ai' || nonGroupAlbumIds.has(currentTrack.albumId);

    const matchedAlbum = !isFromNonGroup
      ? catalogAlbums.find(
          (alb) =>
            alb.id === currentTrack.albumId ||
            (currentTrack.albumId.startsWith('dyn_') && alb.trackIds.includes(currentTrack.id))
        ) ?? null
      : null;

    if (matchedAlbum) {
      const albumTracks = matchedAlbum.trackIds
        .map((id) => trackMap.get(id))
        .filter((t): t is Track => Boolean(t));

      if (albumTracks.length > 0) {
        return {
          mode: 'album',
          title: `Daftar Lagu Album · ${matchedAlbum.title}`,
          subtitle: `${albumTracks.length} lagu dari asal album (${matchedAlbum.artist})`,
          tracks: albumTracks,
        };
      }
    }

    // Account Behavior Recommendations (when track is NOT from an album group)
    const historyArtistPlays = new Map<string, number>();
    const historyGenrePlays = new Map<string, number>();
    for (const h of listeningHistory) {
      const aKey = (h.artist || '').trim().toLowerCase();
      const gKey = (h.genre || '').trim().toLowerCase();
      if (aKey) historyArtistPlays.set(aKey, (historyArtistPlays.get(aKey) ?? 0) + (h.playCount || 1));
      if (gKey) historyGenrePlays.set(gKey, (historyGenrePlays.get(gKey) ?? 0) + (h.playCount || 1));
    }

    const likedArtistSet = new Set(
      likedTracks.map((l) => (l.artist || '').trim().toLowerCase()).filter(Boolean)
    );
    const likedGenreSet = new Set(
      likedTracks.map((l) => (l.genre || '').trim().toLowerCase()).filter(Boolean)
    );
    const followedArtistNameSet = new Set(
      ARTISTS.filter((a) => followedArtistIds.includes(a.id)).map((a) => a.name.trim().toLowerCase())
    );
    const favGenreSet = new Set(favoriteGenres.map((g) => g.trim().toLowerCase()).filter(Boolean));
    const personalizedIdSet = new Set(personalizedFeedTracks.map((t) => t.id));

    const currentTitleArtist = `${currentTrack.title.trim().toLowerCase()}::${currentTrack.artist
      .trim()
      .toLowerCase()}`;
    const currentGenre = (currentTrack.genre || '').trim().toLowerCase();
    const currentArtist = (currentTrack.artist || '').trim().toLowerCase();
    const prefMoodLower = (preferredMood || '').trim().toLowerCase();

    const seenKeys = new Set<string>([currentTitleArtist]);
    const scoredCandidates: Array<{ track: Track; score: number }> = [];

    for (const cand of [...personalizedFeedTracks, ...combinedCatalog]) {
      if (cand.id === currentTrack.id) continue;
      const key = `${cand.title.trim().toLowerCase()}::${cand.artist.trim().toLowerCase()}`;
      if (seenKeys.has(key)) continue;
      seenKeys.add(key);

      const candArtist = (cand.artist || '').trim().toLowerCase();
      const candGenre = (cand.genre || '').trim().toLowerCase();
      const candMood = (cand.mood || '').trim().toLowerCase();

      let score = 0;
      if (personalizedIdSet.has(cand.id)) score += 35;
      const histArtistCount = historyArtistPlays.get(candArtist) ?? 0;
      if (histArtistCount > 0) score += Math.min(45, histArtistCount * 12);
      if (likedArtistSet.has(candArtist)) score += 35;
      if (followedArtistNameSet.has(candArtist)) score += 30;
      if (favGenreSet.has(candGenre)) score += 28;
      const histGenreCount = historyGenrePlays.get(candGenre) ?? 0;
      if (histGenreCount > 0) score += Math.min(25, histGenreCount * 8);
      if (likedGenreSet.has(candGenre)) score += 22;
      if (prefMoodLower && candMood.includes(prefMoodLower)) score += 16;
      if (currentGenre && candGenre === currentGenre) score += 18;
      if (currentArtist && candArtist === currentArtist) score += 12;

      scoredCandidates.push({ track: cand, score });
    }

    scoredCandidates.sort((a, b) => b.score - a.score);
    const recommendedTracks = [
      ...todayScheduledTracks,
      ...scoredCandidates.map((item) => item.track),
    ].slice(0, 20);

    const hasAccountSignals =
      listeningHistory.length > 0 || likedTracks.length > 0 || personalizedFeedTracks.length > 0;

    return {
      mode: 'behavior',
      title: 'Rekomendasi Berdasarkan Behavior Akun',
      subtitle: hasAccountSignals
        ? 'Disusun dari riwayat putar, lagu disukai, artis diikuti, & selera genre akun Anda'
        : 'Disusun dari preferensi genre pilihan & karakter lagu yang sedang diputar',
      tracks: recommendedTracks,
    };
  }, [
    currentTrack,
    catalogAlbums,
    trackMap,
    personalizedFeedTracks,
    combinedCatalog,
    listeningHistory,
    likedTracks,
    followedArtistIds,
    favoriteGenres,
    preferredMood,
    todayScheduledTracks,
  ]);

  const navItems = useMemo(() => {
    const list: { id: NavTab; label: string; icon: React.ReactNode }[] = [
      { id: 'home', label: 'Beranda', icon: <Home className="w-4 h-4" /> },
      { id: 'podcast', label: 'Podcast', icon: <Mic className="w-4 h-4" /> },
      { id: 'ai_search', label: 'Pencarian AI', icon: <Search className="w-4 h-4" /> },
      { id: 'collab', label: 'Kolaborasi', icon: <Users className="w-4 h-4" /> },
      { id: 'ai_studio', label: 'Studio AI', icon: <Wand2 className="w-4 h-4" /> },
      { id: 'musician_upload', label: 'Upload Musisi', icon: <UploadCloud className="w-4 h-4" /> },
      { id: 'offline', label: 'Mode Offline', icon: <HardDriveDownload className="w-4 h-4" /> },
    ];
    const email = (user?.email || '').toLowerCase().trim();
    const adminEmails = ['riandiahmad11@gmail.com', 'achmadriandi.eigerindo@gmail.com'];
    const isAllowed = email && adminEmails.some((e) => email === e || email.includes(e) || e.includes(email));
    if (isAllowed) {
      list.push({ id: 'setting', label: 'Setting', icon: <Settings className="w-4 h-4" /> });
    }
    return list;
  }, [user?.email]);

  useEffect(() => {
    if (activeTab === 'setting') {
      const email = (user?.email || '').toLowerCase().trim();
      const adminEmails = ['riandiahmad11@gmail.com', 'achmadriandi.eigerindo@gmail.com'];
      const isAllowed = email && adminEmails.some((e) => email === e || email.includes(e) || e.includes(email));
      if (!isAllowed) {
        setActiveTab('home');
      }
    }
  }, [user?.email, activeTab]);

  return (
    <div className="min-h-screen bg-white dark:bg-[#0D0E12] text-neutral-900 dark:text-neutral-100 transition-colors">
      {/* Hidden Primary Stream Engine */}
      <div
        aria-hidden="true"
        className="fixed bottom-0 right-0 w-[200px] h-[120px] opacity-[0.02] pointer-events-none select-none z-0 overflow-hidden"
      >
        <div ref={ytContainerRef} />
      </div>

      {/* Silent Bridge Audio Anchor (used only during async track switches in background; paused during playback to prevent ducking) */}
      <audio
        ref={bgKeepAliveRef}
        loop
        playsInline
        preload="auto"
        aria-hidden="true"
        className="fixed bottom-0 left-0 w-px h-px opacity-0 pointer-events-none"
      />

      {/* Hidden HTML Audio Engine for Offline Mode, AI Studio & Fallback Playback */}
      <audio
        ref={audioRef}
        playsInline
        preload="auto"
        onEnded={() => {
          if (activeEngineRef.current !== 'audio') return;
          const el = audioRef.current;
          const fb = directStreamFallbackRef.current;
          const expectedDur = activeTrackRef.current?.durationSec || 0;
          if (
            el &&
            fb &&
            fb.reqId === playRequestIdRef.current &&
            fb.trackId === activeTrackRef.current?.id &&
            expectedDur > 30 &&
            el.currentTime < expectedDur - 15
          ) {
            // Direct online audio stream truncated early: seamlessly continue via IFrame from the same position
            directStreamFallbackRef.current = null;
            fb.fallbackToIframe(el.currentTime);
            return;
          }
          if (repeatModeRef.current === 'one' && el) {
            const nowMs = performance.now();
            lastSeekAtMsRef.current = nowMs;
            currentTimeRef.current = 0;
            playbackAnchorRef.current = { engineTime: 0, perfMs: nowMs };
            setCurrentTime(0);
            el.currentTime = 0;
            applyExactOutputVolume('audio');
            el.play().catch(() => {});
          } else if (repeatModeRef.current === 'playlist') {
            handleNextRef.current();
          } else {
            const q = queueRef.current;
            const idx = q.findIndex((t) => t.id === activeTrackRef.current?.id);
            if (idx >= 0 && idx + 1 < q.length) {
              handleNextRef.current();
            } else {
              setIsPlaying(false);
            }
          }
        }}
        onLoadedMetadata={() => {
          const el = audioRef.current;
          if (!el || activeEngineRef.current !== 'audio' || !isFinite(el.duration)) return;
          const trk = activeTrackRef.current;
          const isSpecialFullAudio = Boolean(
            !trk ||
              trk.source === 'musicfy_ai' ||
              trk.streamUrl?.startsWith('/api/podcast/stream?') ||
              trk.sourceUrl === '#podcast' ||
              trk.streamUrl?.startsWith('/api/musician/stream/') ||
              trk.sourceUrl === '#musician-upload'
          );
          if (
            !isSpecialFullAudio &&
            el.src.startsWith('blob:') &&
            trk &&
            trk.durationSec >= 90 &&
            el.duration < Math.min(55, trk.durationSec * 0.55)
          ) {
            el.pause();
            setTrackLoading(false);
            setIsPlaying(false);
            showToast(
              `Berkas offline "${trk.title}" hanya berisi pratinjau pendek (${Math.round(el.duration)} detik). Hapus lalu unduh ulang saat online.`
            );
            return;
          }
          if (el.duration > 15) {
            setDuration(el.duration);
          }
        }}
        onCanPlay={() => {
          if (activeEngineRef.current === 'audio') {
            setTrackLoading(false);
          }
        }}
        onWaiting={() => {
          if (activeEngineRef.current === 'audio' && !userPausedRef.current) {
            setTrackLoading(true);
          }
        }}
        onPlaying={() => {
          if (activeEngineRef.current === 'audio') {
            clearPodcastFallbackWatchdog();
            stopBgKeepAlive();
            setTrackLoading(false);
            setIsPlaying(true);
            if (fadeInTimerRef.current === null) {
              applyExactOutputVolume('audio');
            }
          }
        }}
        onSeeked={() => {
          if (activeEngineRef.current === 'audio' && audioRef.current) {
            const nowMs = performance.now();
            const t = audioRef.current.currentTime;
            lastSeekAtMsRef.current = nowMs;
            currentTimeRef.current = t;
            playbackAnchorRef.current = { engineTime: t, perfMs: nowMs };
            lastUiTimeCommitRef.current = nowMs;
            setCurrentTime(t);
          }
        }}
        onTimeUpdate={() => {
          if (activeEngineRef.current === 'audio' && audioRef.current) {
            const t = audioRef.current.currentTime;
            const nowMs = performance.now();
            currentTimeRef.current = t;
            playbackAnchorRef.current = { engineTime: t, perfMs: nowMs };
            const needsFineSync = lyricsDockOpenRef.current || nowPlayingModalOpenRef.current;
            if (nowMs - lastUiTimeCommitRef.current >= (needsFineSync ? 110 : 480)) {
              lastUiTimeCommitRef.current = nowMs;
              setCurrentTime(t);
            }
            if (t >= 0.15) {
              clearPodcastFallbackWatchdog();
              setTrackLoading(false);
            }
          }
        }}
        onPlay={() => {
          if (activeEngineRef.current === 'audio') {
            stopBgKeepAlive();
            userPausedRef.current = false;
            pausedByBackgroundRef.current = false;
            if (document.visibilityState === 'hidden' || fadeInTimerRef.current === null) {
              applyExactOutputVolume('audio');
            }
            if (audioRef.current && audioRef.current.readyState >= 3) {
              setTrackLoading(false);
            }
            setIsPlaying(true);
          }
        }}
        onPause={() => {
          if (activeEngineRef.current === 'audio') {
            const el = audioRef.current;
            if (
              document.visibilityState === 'hidden' &&
              !userPausedRef.current &&
              !videoClipOpenRef.current &&
              el &&
              !el.ended
            ) {
              pausedByBackgroundRef.current = true;
              window.setTimeout(() => {
                if (
                  activeEngineRef.current === 'audio' &&
                  !userPausedRef.current &&
                  !videoClipOpenRef.current &&
                  audioRef.current &&
                  audioRef.current.paused &&
                  !audioRef.current.ended
                ) {
                  applyExactOutputVolume('audio');
                  void audioRef.current.play().catch(() => {});
                }
              }, 180);
              return;
            }
            setTrackLoading(false);
            setIsPlaying(false);
          }
        }}
        onError={() => {
          const el = audioRef.current;
          if (activeEngineRef.current !== 'audio' || !el) return;
          if (el.hasAttribute('crossorigin') && !karaokeModeRef.current && el.src && !el.src.startsWith('blob:')) {
            const src = el.src;
            el.removeAttribute('crossorigin');
            el.src = src;
            el.load();
            if (!userPausedRef.current) {
              void el.play().catch(() => {
                setIsPlaying(false);
                setTrackLoading(false);
              });
            }
            return;
          }
          const fb = directStreamFallbackRef.current;
          if (fb && fb.reqId === playRequestIdRef.current && fb.trackId === activeTrackRef.current?.id) {
            const resumeAt = el.currentTime > 1 ? el.currentTime : 0;
            directStreamFallbackRef.current = null;
            fb.fallbackToIframe(resumeAt);
            return;
          }
          clearPodcastFallbackWatchdog();
          setTrackLoading(false);
          setIsPlaying(false);
          if (el.src && !el.src.startsWith('blob:')) {
            showToast('Stream audio tidak tersedia dari penyedia. Coba putar episode atau lagu lain.');
          }
        }}
      />

      {/* Top Navigation Bar (Clean 3-Zone Contract) */}
      <header className="sticky top-0 z-30 pt-[env(safe-area-inset-top,0px)]">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 bg-white/95 dark:bg-[#0D0E12]/95 backdrop-blur-md border-b border-neutral-200 dark:border-neutral-800 -z-10"
        />
        <div className="max-w-[1600px] mx-auto px-3 sm:px-6 min-h-14 sm:min-h-16 flex items-center justify-between gap-2 sm:gap-6">
          {/* Zone 1: Brand Wordmark */}
          <div className="flex items-center gap-2 sm:gap-3 shrink-0">
            <button
              type="button"
              onClick={() => setMobileNavOpen(!mobileNavOpen)}
              aria-label="Menu navigasi"
              className="lg:hidden p-2 rounded-lg text-neutral-700 dark:text-neutral-200 hover:bg-neutral-100 dark:hover:bg-neutral-800 cursor-pointer"
            >
              {mobileNavOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('home')}
              className="flex items-center gap-2 font-display text-lg sm:text-xl font-extrabold tracking-tight text-neutral-900 dark:text-white whitespace-nowrap shrink-0 cursor-pointer"
            >
              <span className="w-7 h-7 rounded-lg bg-[#FF5A00] text-white flex items-center justify-center">
                <Disc3 className="w-4 h-4" />
              </span>
              <span>Musicfy</span>
            </button>
          </div>

          {/* Zone 2: Concise Single-Line Navigation Links */}
          <nav className="hidden lg:flex items-center gap-4 xl:gap-6 text-sm font-medium">
            {navItems.map((item) => {
              const active = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setActiveTab(item.id)}
                  className={`py-1 transition-colors whitespace-nowrap shrink-0 border-b-2 cursor-pointer ${
                    active
                      ? 'border-[#FF5A00] text-neutral-900 dark:text-white font-semibold'
                      : 'border-transparent text-neutral-600 dark:text-neutral-400 hover:text-neutral-900 dark:hover:text-white'
                  }`}
                >
                  {item.label}
                </button>
              );
            })}
          </nav>

          {/* Zone 3: Notifications, Theme Toggle & Google Account Action */}
          <div className="flex items-center gap-1.5 sm:gap-2.5 shrink-0">
            <div className="relative">
              <button
                type="button"
                onClick={() => setNotifDrawerOpen(!notifDrawerOpen)}
                aria-label="Notifikasi rilis artis"
                className="relative p-2 rounded-lg border border-neutral-200 dark:border-neutral-800 text-neutral-700 dark:text-neutral-200 hover:border-[#FF5A00] transition-colors cursor-pointer"
              >
                <Bell className="w-4 h-4" />
                {unreadNotificationsCount > 0 && (
                  <span className="absolute -top-1 -right-1 min-w-[18px] h-[18px] px-1 rounded-full bg-[#FF5A00] text-white font-mono-tabular text-[10px] font-bold flex items-center justify-center">
                    {unreadNotificationsCount}
                  </span>
                )}
              </button>

              {notifDrawerOpen && (
                <>
                  <div
                    className="fixed inset-0 z-40 bg-black/25 sm:bg-transparent"
                    onClick={() => setNotifDrawerOpen(false)}
                    aria-hidden="true"
                  />
                  <div className="fixed left-3 right-3 top-[calc(3.75rem+env(safe-area-inset-top,0px))] max-w-md mx-auto sm:mx-0 sm:max-w-none sm:left-auto sm:right-0 sm:top-auto sm:absolute sm:mt-2 sm:w-96 rounded-2xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-[#15171E] shadow-xl p-4 z-50">
                    <div className="flex items-center justify-between gap-2 pb-3 border-b border-neutral-200 dark:border-neutral-800">
                      <h3 className="font-display text-sm font-bold text-neutral-900 dark:text-white truncate">
                        Rilis Terbaru Artis Diikuti
                      </h3>
                      <div className="flex items-center gap-2 shrink-0">
                        {unreadNotificationsCount > 0 && (
                          <button
                            type="button"
                            onClick={markAllReleasesRead}
                            className="text-xs font-semibold text-[#FF5A00] hover:underline cursor-pointer whitespace-nowrap"
                          >
                            Tandai terbaca
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => setNotifDrawerOpen(false)}
                          aria-label="Tutup notifikasi"
                          className="p-1 rounded-lg text-neutral-400 hover:text-neutral-700 dark:hover:text-white cursor-pointer"
                        >
                          <X className="w-4 h-4" />
                        </button>
                      </div>
                    </div>
                    <div className="max-h-[60vh] sm:max-h-80 overflow-y-auto divide-y divide-neutral-200 dark:divide-neutral-800">
                      {followedReleases.length === 0 ? (
                        <p className="py-6 text-center text-xs text-neutral-500 dark:text-neutral-400">
                          Belum ada artis yang diikuti. Klik &quot;Ikuti&quot; pada artis Indonesia di Beranda untuk menerima notifikasi rilis baru.
                        </p>
                      ) : (
                        followedReleases.map((rel) => {
                          const isUnread = !readReleaseIds.includes(rel.id);
                          return (
                            <div key={rel.id} className="py-3 flex items-start justify-between gap-3">
                              <div className="flex items-start gap-2.5 min-w-0">
                                <img
                                  src={cloakArtworkUrl(rel.coverUrl) || COVER_VIRAL}
                                  alt={rel.releaseTitle}
                                  loading="lazy"
                                  decoding="async"
                                  referrerPolicy="no-referrer"
                                  onError={handleTrackImgError}
                                  className="w-10 h-10 rounded-lg object-cover shrink-0"
                                />
                                <div className="min-w-0">
                                  <p className="text-xs font-bold text-neutral-900 dark:text-white truncate">
                                    {rel.artistName} {isUnread ? '· Baru' : ''}
                                  </p>
                                  <p className="text-xs text-neutral-700 dark:text-neutral-300 truncate">
                                    {rel.releaseTitle}
                                  </p>
                                  <p className="text-[11px] text-neutral-500 dark:text-neutral-400 mt-0.5">
                                    {rel.releaseType} · {rel.releasedAtLabel}
                                  </p>
                                </div>
                              </div>
                              <button
                                type="button"
                                onClick={() => {
                                  const trk = TRACKS.find((t) => t.id === rel.trackId);
                                  if (trk) handlePlayTrack(trk);
                                  setNotifDrawerOpen(false);
                                }}
                                className="px-2.5 py-1.5 rounded-lg bg-[#FF5A00] hover:bg-[#E04F00] text-white text-[11px] font-semibold shrink-0 cursor-pointer"
                              >
                                Putar
                              </button>
                            </div>
                          );
                        })
                      )}
                    </div>
                  </div>
                </>
              )}
            </div>

            <PWAInstallButton variant="header" />

            <button
              type="button"
              onClick={() => {
                const next = !darkMode;
                setDarkMode(next);
                syncUserPrefs({ theme: next ? 'dark' : 'light' });
              }}
              aria-label={darkMode ? 'Aktifkan mode terang' : 'Aktifkan mode gelap'}
              title={darkMode ? 'Mode Terang' : 'Mode Gelap'}
              className="p-2 rounded-lg border border-neutral-200 dark:border-neutral-800 text-neutral-700 dark:text-neutral-200 hover:border-[#FF5A00] transition-colors cursor-pointer"
            >
              {darkMode ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
            </button>

            {user ? (
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setAccountModalOpen(true)}
                  title="Profil Akun Google & Personalisasi Sumber Musik"
                  className="relative flex items-center gap-2 px-2.5 py-1.5 rounded-xl border border-neutral-200 dark:border-neutral-800 hover:border-[#FF5A00] bg-neutral-50/70 dark:bg-[#15171E] transition-colors cursor-pointer"
                >
                  {user.photoURL ? (
                    <img
                      src={user.photoURL}
                      alt={user.displayName || 'Profil'}
                      referrerPolicy="no-referrer"
                      className="w-7 h-7 rounded-full border border-neutral-200 dark:border-neutral-700 object-cover"
                    />
                  ) : (
                    <span className="w-7 h-7 rounded-full bg-[#FF5A00] text-white text-xs font-bold flex items-center justify-center">
                      {(user.displayName || user.email || 'M').charAt(0).toUpperCase()}
                    </span>
                  )}
                  <span className="hidden sm:inline text-xs font-semibold text-neutral-900 dark:text-white max-w-[140px] truncate">
                    {user.displayName || 'Akun Google'}
                  </span>
                  {pendingAppUpdate && (
                    <span
                      title={`Update tersedia v${pendingAppUpdate.nextVersion}`}
                      className="absolute -top-1 -right-1 w-2.5 h-2.5 rounded-full bg-[#FF5A00] ring-2 ring-white dark:ring-[#0D0E12]"
                    />
                  )}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    void signOutUser();
                    showToast('Anda telah keluar. Masuk dengan akun Google lain kapan saja.');
                  }}
                  title="Keluar"
                  aria-label="Keluar dari akun"
                  className="p-2 rounded-lg border border-neutral-200 dark:border-neutral-800 text-neutral-600 dark:text-neutral-300 hover:border-red-500 hover:text-red-500 transition-colors cursor-pointer"
                >
                  <LogOut className="w-4 h-4" />
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={handleGoogleSignIn}
                disabled={isLoggingIn}
                className="px-3 sm:px-4 py-2 rounded-lg bg-[#FF5A00] hover:bg-[#E04F00] disabled:opacity-50 text-white text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                {isLoggingIn ? 'Menghubungkan...' : 'Masuk Google'}
              </button>
            )}
          </div>
        </div>

        {/* Mobile Drawer */}
        {mobileNavOpen && (
          <div className="lg:hidden border-t border-neutral-200 dark:border-neutral-800 px-4 py-3 space-y-1 bg-white dark:bg-[#0D0E12]">
            {navItems.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  setActiveTab(item.id);
                  setMobileNavOpen(false);
                }}
                className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium transition-colors cursor-pointer ${
                  activeTab === item.id
                    ? 'bg-[#FF5A00] text-white'
                    : 'text-neutral-700 dark:text-neutral-300 hover:bg-neutral-100 dark:hover:bg-neutral-800'
                }`}
              >
                {item.icon}
                <span>{item.label}</span>
              </button>
            ))}
            <div className="pt-2 border-t border-neutral-200 dark:border-neutral-800 space-y-2">
              <PWAInstallButton variant="drawer" onAfterClick={() => setMobileNavOpen(false)} />
              <div className="space-y-2 px-3 py-1.5 text-xs text-neutral-500 dark:text-neutral-400">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono-tabular">Versi v{appVersion}</span>
                  <button
                    type="button"
                    disabled={checkingAppUpdate}
                    onClick={() => {
                      void checkForUpdates(true).then((status) => {
                        if (status === 'up_to_date') {
                          showToast(`Aplikasi sudah versi terbaru (v${appVersion}).`);
                        } else if (status === 'error') {
                          showToast('Gagal memeriksa pembaruan. Coba lagi.');
                        }
                      });
                    }}
                    className="inline-flex items-center gap-1 font-semibold text-[#FF5A00] hover:underline disabled:opacity-50 cursor-pointer"
                  >
                    <RefreshCw className={`w-3 h-3 ${checkingAppUpdate ? 'animate-spin' : ''}`} />
                    <span>{checkingAppUpdate ? 'Memeriksa...' : 'Cek Pembaruan'}</span>
                  </button>
                </div>
                {pendingAppUpdate && (
                  <div className="flex items-center justify-between gap-2 rounded-xl border border-[#FF5A00]/40 bg-[#FF5A00]/8 px-3 py-2">
                    <span className="font-semibold text-[#FF5A00]">
                      Update Tersedia · v{pendingAppUpdate.nextVersion}
                    </span>
                    <button
                      type="button"
                      disabled={applyingAppUpdate}
                      onClick={() => {
                        setMobileNavOpen(false);
                        void applyUpdate();
                      }}
                      className="px-2.5 py-1 rounded-lg bg-[#FF5A00] hover:bg-[#E04F00] text-white text-[11px] font-semibold cursor-pointer"
                    >
                      {applyingAppUpdate ? 'Memproses...' : 'Perbarui'}
                    </button>
                  </div>
                )}
              </div>
            </div>
          </div>
        )}
      </header>

      {/* Main Content Container */}
      <main className="max-w-[1600px] mx-auto px-4 sm:px-6 pt-6 pb-40 md:pb-28">
        {/* Offline Mode Active Banner */}
        {offlineMode && (
          <div className="mb-6 flex flex-wrap items-center justify-between gap-3 px-4 py-3 rounded-xl border border-[#FF5A00]/40 bg-[#FF5A00]/8 text-xs font-medium text-neutral-900 dark:text-neutral-100">
            <div className="flex items-center gap-2">
              <WifiOff className="w-4 h-4 text-[#FF5A00] shrink-0" />
              <span>Mode Offline Aktif — Hanya memutar {offlineTracks.length} lagu yang sudah disimpan secara lokal.</span>
            </div>
            <button
              type="button"
              onClick={() => setOfflineMode(false)}
              className="text-xs font-bold text-[#FF5A00] hover:underline cursor-pointer"
            >
              Kembali Online
            </button>
          </div>
        )}

        <div className={`grid grid-cols-1 gap-8 ${lyricsDockOpen ? 'xl:grid-cols-12' : ''}`}>
          {/* Primary Viewport */}
          <div className={lyricsDockOpen ? 'xl:col-span-8 space-y-10' : 'space-y-10'}>
            {activeTab === 'home' && (
              <>
                {/* 1. Quick Instant Search & Play Bar with Live Typeahead & Artist Discography */}
                <section className="space-y-3">
                  <div ref={searchContainerRef} className="relative">
                    <form
                      onSubmit={(e) => {
                        e.preventDefault();
                        if (dspSuggestOpen && activeSuggestIdx >= 0 && mergedSuggestions[activeSuggestIdx]) {
                          handleSelectSuggestion(mergedSuggestions[activeSuggestIdx]);
                        } else {
                          handleDspOnDemandSearch(dspQuery);
                        }
                      }}
                      className="flex flex-col sm:flex-row gap-2.5"
                    >
                      <div className="relative flex-1">
                        <Search className="w-4 h-4 text-neutral-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                        <input
                          type="text"
                          value={dspQuery}
                          onFocus={() => {
                            if (dspQuery.trim().length >= 1) setDspSuggestOpen(true);
                          }}
                          onChange={(e) => {
                            const val = e.target.value;
                            setDspQuery(val);
                            setActiveSuggestIdx(-1);
                            setDspSuggestOpen(val.trim().length >= 1);
                          }}
                          onKeyDown={(e) => {
                            if (!dspSuggestOpen || mergedSuggestions.length === 0) return;
                            if (e.key === 'ArrowDown') {
                              e.preventDefault();
                              setActiveSuggestIdx((prev) => (prev + 1) % mergedSuggestions.length);
                            } else if (e.key === 'ArrowUp') {
                              e.preventDefault();
                              setActiveSuggestIdx((prev) => (prev <= 0 ? mergedSuggestions.length - 1 : prev - 1));
                            } else if (e.key === 'Escape') {
                              setDspSuggestOpen(false);
                              setActiveSuggestIdx(-1);
                            }
                          }}
                          placeholder="Ketik nama penyanyi, band, atau judul lagu untuk melihat rekomendasi..."
                          aria-label="Cari lagu, penyanyi, atau band"
                          aria-expanded={dspSuggestOpen}
                          autoComplete="off"
                          className="w-full pl-10 pr-9 py-3 rounded-xl border border-neutral-200 dark:border-neutral-700 bg-neutral-50/70 dark:bg-[#15171E] text-sm text-neutral-900 dark:text-white placeholder:text-neutral-400 focus:outline-none focus:border-[#FF5A00]"
                        />
                        {dspQuery && (
                          <button
                            type="button"
                            onClick={() => {
                              setDspQuery('');
                              setDspRemoteSuggestions([]);
                              setDspSuggestOpen(false);
                              setActiveSuggestIdx(-1);
                            }}
                            aria-label="Hapus teks pencarian"
                            className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 rounded-md text-neutral-400 hover:text-neutral-700 dark:hover:text-white cursor-pointer"
                          >
                            <X className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                      <button
                        type="submit"
                        disabled={dspLoading || !dspQuery.trim()}
                        className="inline-flex items-center justify-center gap-2 px-5 py-3 rounded-xl bg-[#FF5A00] hover:bg-[#E04F00] disabled:opacity-50 text-white text-sm font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                      >
                        <Search className="w-4 h-4" />
                        <span>{dspLoading ? 'Mencari...' : 'Cari & Putar'}</span>
                      </button>
                    </form>

                    {/* Live Autocomplete Dropdown before Enter / Click */}
                    {dspSuggestOpen && dspQuery.trim().length >= 1 && (mergedSuggestions.length > 0 || dspSuggestLoading) && (
                      <div className="absolute left-0 right-0 sm:right-36 top-full mt-1.5 z-40 rounded-2xl border border-neutral-200 dark:border-neutral-700 bg-white dark:bg-[#15171E] shadow-xl overflow-hidden">
                        <div className="flex items-center justify-between px-3.5 py-2 border-b border-neutral-100 dark:border-neutral-800 text-[11px] text-neutral-500 dark:text-neutral-400">
                          <span>Rekomendasi langsung untuk &ldquo;{dspQuery.trim()}&rdquo;</span>
                          {dspSuggestLoading && <span>Memuat saran...</span>}
                        </div>
                        <div className="max-h-80 overflow-y-auto divide-y divide-neutral-100 dark:divide-neutral-800/80">
                          {mergedSuggestions.map((item, idx) => {
                            const isHighlighted = idx === activeSuggestIdx;
                            return (
                              <button
                                key={item.id}
                                type="button"
                                onMouseDown={(e) => {
                                  e.preventDefault();
                                  handleSelectSuggestion(item);
                                }}
                                className={`w-full px-3.5 py-2.5 flex items-center justify-between gap-3 text-left transition-colors cursor-pointer ${
                                  isHighlighted
                                    ? 'bg-[#FF5A00]/10'
                                    : 'hover:bg-neutral-50 dark:hover:bg-neutral-800/60'
                                }`}
                              >
                                <div className="flex items-center gap-2.5 min-w-0">
                                  {item.artworkUrl ? (
                                    <img
                                      src={item.artworkUrl}
                                      alt={item.label}
                                      loading="lazy"
                                      decoding="async"
                                      referrerPolicy="no-referrer"
                                      className={`w-8 h-8 object-cover shrink-0 border border-neutral-200 dark:border-neutral-700 ${
                                        item.type === 'artist' ? 'rounded-full' : 'rounded-lg'
                                      }`}
                                    />
                                  ) : (
                                    <span
                                      className={`w-8 h-8 flex items-center justify-center shrink-0 ${
                                        item.type === 'artist'
                                          ? 'rounded-full bg-[#FF5A00]/12 text-[#FF5A00]'
                                          : item.type === 'song'
                                          ? 'rounded-lg bg-neutral-100 dark:bg-neutral-800 text-[#FF5A00]'
                                          : 'rounded-lg bg-neutral-100 dark:bg-neutral-800 text-neutral-500'
                                      }`}
                                    >
                                      {item.type === 'artist' ? (
                                        <UserIcon className="w-4 h-4" />
                                      ) : item.type === 'song' ? (
                                        <Music className="w-4 h-4" />
                                      ) : (
                                        <Search className="w-3.5 h-3.5" />
                                      )}
                                    </span>
                                  )}
                                  <div className="min-w-0">
                                    <p className="text-xs font-bold text-neutral-900 dark:text-white truncate">
                                      {item.label}
                                    </p>
                                    {item.subtitle && (
                                      <p className="text-[11px] text-neutral-500 dark:text-neutral-400 truncate">
                                        {item.subtitle}
                                      </p>
                                    )}
                                  </div>
                                </div>
                                <span
                                  className={`text-[10px] font-semibold px-2 py-0.5 rounded-md shrink-0 ${
                                    item.type === 'artist'
                                      ? 'bg-[#FF5A00]/12 text-[#FF5A00]'
                                      : 'bg-neutral-100 dark:bg-neutral-800 text-neutral-500 dark:text-neutral-400'
                                  }`}
                                >
                                  {item.type === 'artist'
                                    ? 'Lihat Semua Lagu'
                                    : item.type === 'song'
                                    ? item.durationSec
                                      ? formatTimeSec(item.durationSec)
                                      : 'Lagu'
                                    : 'Cari'}
                                </span>
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <div className="flex items-center gap-1.5 mr-1 text-xs text-neutral-500 dark:text-neutral-400">
                      <span className="font-semibold text-neutral-700 dark:text-neutral-300">Cepat:</span>
                      <span className="text-[11px] px-1.5 py-0.5 rounded-md bg-neutral-100 dark:bg-neutral-800 text-neutral-600 dark:text-neutral-300 font-medium border border-neutral-200 dark:border-neutral-700">
                        {QUICK_ARTIST_PRESETS[quickArtistGroupIdx].category}
                      </span>
                    </div>
                    {QUICK_ARTIST_PRESETS[quickArtistGroupIdx].artists.map((artistChip) => (
                      <button
                        key={artistChip}
                        type="button"
                        onClick={() => {
                          setDspQuery(artistChip);
                          handleDspOnDemandSearch(artistChip);
                        }}
                        className="px-3 py-1 rounded-lg border border-neutral-200 dark:border-neutral-700 bg-white dark:bg-[#15171E] hover:border-[#FF5A00] hover:text-[#FF5A00] text-xs font-medium text-neutral-700 dark:text-neutral-300 transition-all cursor-pointer shadow-2xs hover:shadow-xs active:scale-95"
                      >
                        {artistChip}
                      </button>
                    ))}
                    <button
                      type="button"
                      onClick={handleRotateQuickArtists}
                      title="Ganti rekomendasi artis & band lainnya"
                      className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border border-dashed border-[#FF5A00]/40 hover:border-[#FF5A00] bg-[#FF5A00]/5 hover:bg-[#FF5A00]/12 text-xs font-semibold text-[#FF5A00] transition-colors cursor-pointer ml-1 shadow-2xs active:scale-95"
                    >
                      <RefreshCw className={`w-3 h-3 ${isRotatingArtists ? 'animate-spin' : ''}`} />
                      <span>Ganti Rekomendasi</span>
                    </button>
                  </div>

                  {dspError && (
                    <p className="text-xs text-red-600 dark:text-red-400">{dspError}</p>
                  )}

                  {/* Full Artist / Band Discography View ("Lihat Semua Lagu") */}
                  {selectedArtistView && (
                    <div className="rounded-2xl border border-[#FF5A00]/40 bg-neutral-50/70 dark:bg-[#15171E] p-4 space-y-4">
                      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                        <div className="flex items-center gap-3 min-w-0">
                          {selectedArtistView.artworkUrl ? (
                            <img
                              src={selectedArtistView.artworkUrl}
                              alt={selectedArtistView.artistName}
                              referrerPolicy="no-referrer"
                              className="w-12 h-12 rounded-full object-cover border border-neutral-200 dark:border-neutral-700 shrink-0"
                            />
                          ) : (
                            <div className="w-12 h-12 rounded-full bg-[#FF5A00]/12 text-[#FF5A00] flex items-center justify-center shrink-0">
                              <UserIcon className="w-5 h-5" />
                            </div>
                          )}
                          <div className="min-w-0">
                            <p className="text-[11px] font-semibold text-[#FF5A00]">
                              Semua Lagu Artis / Band · {selectedArtistView.genre}
                            </p>
                            <h3 className="font-display text-base font-extrabold text-neutral-900 dark:text-white truncate">
                              {selectedArtistView.artistName}
                            </h3>
                            <p className="text-xs text-neutral-500 dark:text-neutral-400">
                              {artistLoading ? 'Memuat seluruh daftar lagu...' : `${artistTracks.length} lagu tersedia untuk diputar`}
                            </p>
                          </div>
                        </div>

                        <div className="flex items-center gap-2 shrink-0">
                          {dspResults.length > 0 && (
                            <button
                              type="button"
                              onClick={() => setSelectedArtistView(null)}
                              className="inline-flex items-center gap-1 px-3 py-2 rounded-lg border border-neutral-200 dark:border-neutral-700 bg-white dark:bg-[#0D0E12] text-xs font-semibold text-neutral-700 dark:text-neutral-200 hover:border-[#FF5A00] cursor-pointer"
                            >
                              <ArrowLeft className="w-3.5 h-3.5" />
                              <span>Kembali</span>
                            </button>
                          )}
                          {artistTracks.length > 0 && (
                            <button
                              type="button"
                              onClick={() => handlePlayTrack(artistTracks[0], artistTracks, 'on_demand')}
                              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#FF5A00] hover:bg-[#E04F00] text-white text-xs font-semibold cursor-pointer"
                            >
                              <Play className="w-3.5 h-3.5 fill-current" />
                              <span>Putar Semua</span>
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => {
                              setSelectedArtistView(null);
                              setArtistTracks([]);
                            }}
                            className="p-2 rounded-lg text-neutral-400 hover:text-neutral-700 dark:hover:text-white cursor-pointer"
                            aria-label="Tutup daftar lagu artis"
                          >
                            <X className="w-4 h-4" />
                          </button>
                        </div>
                      </div>

                      {!artistLoading && artistTracks.length > 8 && (
                        <div className="relative">
                          <Search className="w-3.5 h-3.5 text-neutral-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                          <input
                            type="text"
                            value={artistTrackFilter}
                            onChange={(e) => setArtistTrackFilter(e.target.value)}
                            placeholder={`Saring judul atau album di lagu ${selectedArtistView.artistName}...`}
                            className="w-full pl-8 pr-3 py-2 rounded-lg border border-neutral-200 dark:border-neutral-700 bg-white dark:bg-[#0D0E12] text-xs text-neutral-900 dark:text-white placeholder:text-neutral-400 focus:outline-none focus:border-[#FF5A00]"
                          />
                        </div>
                      )}

                      {artistLoading ? (
                        <div className="py-8 text-center text-xs text-neutral-500 dark:text-neutral-400">
                          Mengumpulkan semua lagu dari {selectedArtistView.artistName}...
                        </div>
                      ) : filteredArtistTracks.length === 0 ? (
                        <div className="py-6 text-center text-xs text-neutral-500 dark:text-neutral-400">
                          Tidak ada lagu yang cocok dengan filter tersebut.
                        </div>
                      ) : (
                        <div className="grid grid-cols-1 md:grid-cols-2 gap-2 max-h-[420px] overflow-y-auto pr-1">
                          {filteredArtistTracks.map((trk, idx) => {
                            const isCurrent = currentTrack?.id === trk.id;
                            return (
                              <div
                                key={trk.id}
                                onClick={() =>
                                  isCurrent ? handleTogglePlay() : handlePlayTrack(trk, filteredArtistTracks, 'on_demand')
                                }
                                className={`flex items-center justify-between gap-2.5 p-2.5 rounded-xl border bg-white dark:bg-[#0D0E12] cursor-pointer transition-colors ${
                                  isCurrent ? 'border-[#FF5A00]' : 'border-neutral-200 dark:border-neutral-800 hover:border-[#FF5A00]/60'
                                }`}
                              >
                                <div className="flex items-center gap-2.5 min-w-0">
                                  <span className="w-5 text-center text-[11px] font-mono-tabular text-neutral-400 shrink-0">
                                    {idx + 1}
                                  </span>
                                  <img
                                    src={cloakArtworkUrl(trk.coverUrl) || COVER_VIRAL}
                                    alt={trk.title}
                                    loading="lazy"
                                    decoding="async"
                                    referrerPolicy="no-referrer"
                                    onError={handleTrackImgError}
                                    className="w-8 h-8 rounded-lg object-cover border border-neutral-200 dark:border-neutral-700 shrink-0"
                                  />
                                  <div className="min-w-0">
                                    <p className={`text-xs font-bold truncate ${isCurrent ? 'text-[#FF5A00]' : 'text-neutral-900 dark:text-white'}`}>
                                      {trk.title}
                                    </p>
                                    <p className="text-[11px] text-neutral-500 dark:text-neutral-400 truncate">
                                      {trk.album} · {trk.releaseYear} · {formatTimeSec(trk.durationSec)}
                                    </p>
                                  </div>
                                </div>
                                <div className="flex items-center gap-1 shrink-0" onClick={(e) => e.stopPropagation()}>
                                  <button
                                    type="button"
                                    onClick={() =>
                                      isCurrent ? handleTogglePlay() : handlePlayTrack(trk, filteredArtistTracks, 'on_demand')
                                    }
                                    title={isCurrent && isPlaying ? 'Jeda' : 'Putar'}
                                    className="p-1.5 rounded-lg text-[#FF5A00] hover:bg-[#FF5A00]/10 cursor-pointer"
                                  >
                                    {isCurrent && isPlaying ? (
                                      <Pause className="w-3.5 h-3.5 fill-current" />
                                    ) : (
                                      <Play className="w-3.5 h-3.5 fill-current" />
                                    )}
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => handleOpenVideoClip(trk, filteredArtistTracks)}
                                    title="Tampilkan Video Clip"
                                    aria-label={`Tampilkan video clip ${trk.title}`}
                                    className="p-1.5 rounded-lg text-neutral-500 hover:text-[#FF5A00] hover:bg-[#FF5A00]/10 cursor-pointer"
                                  >
                                    <Film className="w-3.5 h-3.5" />
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => handleToggleOfflineSave(trk)}
                                    title="Simpan Offline"
                                    className="p-1.5 rounded-lg text-neutral-500 hover:text-[#FF5A00] cursor-pointer"
                                  >
                                    <HardDriveDownload className="w-3.5 h-3.5" />
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => setPlaylistModalTrack(trk)}
                                    title="Tambah ke Playlist"
                                    className="p-1.5 rounded-lg text-neutral-500 hover:text-[#FF5A00] cursor-pointer"
                                  >
                                    <Plus className="w-3.5 h-3.5" />
                                  </button>
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  )}

                  {/* Expanded Search Results + Matched Artists/Bands */}
                  {!selectedArtistView && dspResults.length > 0 && (
                    <div className="rounded-2xl border border-neutral-200 dark:border-neutral-800 bg-neutral-50/60 dark:bg-[#15171E] p-4 space-y-4">
                      {matchedArtists.length > 0 && (
                        <div className="space-y-2">
                          <div className="flex items-center justify-between">
                            <p className="text-xs font-bold text-neutral-900 dark:text-white">
                              Artis &amp; Band Terkait — Klik untuk Lihat Semua Lagunya
                            </p>
                            <button
                              type="button"
                              onClick={() => {
                                setDspResults([]);
                                setMatchedArtists([]);
                              }}
                              className="text-xs text-neutral-400 hover:text-neutral-700 dark:hover:text-white cursor-pointer"
                            >
                              Tutup
                            </button>
                          </div>
                          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
                            {matchedArtists.map((artist) => (
                              <button
                                key={`${artist.artistRef ?? artist.artistName}`}
                                type="button"
                                onClick={() => handleOpenArtistDiscography(artist)}
                                className="flex items-center justify-between gap-2.5 p-2.5 rounded-xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-[#0D0E12] hover:border-[#FF5A00] text-left transition-colors cursor-pointer"
                              >
                                <div className="flex items-center gap-2.5 min-w-0">
                                  {artist.artworkUrl ? (
                                    <img
                                      src={cloakArtworkUrl(artist.artworkUrl) || COVER_VIRAL}
                                      alt={artist.artistName}
                                      loading="lazy"
                                      decoding="async"
                                      referrerPolicy="no-referrer"
                                      onError={handleTrackImgError}
                                      className="w-9 h-9 rounded-full object-cover border border-neutral-200 dark:border-neutral-700 shrink-0"
                                    />
                                  ) : (
                                    <span className="w-9 h-9 rounded-full bg-[#FF5A00]/12 text-[#FF5A00] flex items-center justify-center shrink-0">
                                      <UserIcon className="w-4 h-4" />
                                    </span>
                                  )}
                                  <div className="min-w-0">
                                    <p className="text-xs font-bold text-neutral-900 dark:text-white truncate">
                                      {artist.artistName}
                                    </p>
                                    <p className="text-[11px] text-neutral-500 dark:text-neutral-400 truncate">
                                      {artist.genre}
                                    </p>
                                  </div>
                                </div>
                                <span className="px-2.5 py-1 rounded-lg bg-[#FF5A00] text-white text-[11px] font-semibold shrink-0">
                                  Semua Lagu
                                </span>
                              </button>
                            ))}
                          </div>
                        </div>
                      )}

                      <div className="space-y-2.5">
                        <div className="flex items-center justify-between">
                          <p className="text-xs font-bold text-neutral-900 dark:text-white">
                            Hasil Pencarian ({dspResults.length} lagu full original — klik lagu untuk memutar)
                          </p>
                          {matchedArtists.length === 0 && (
                            <button
                              type="button"
                              onClick={() => {
                                setDspResults([]);
                                setMatchedArtists([]);
                              }}
                              className="text-xs text-neutral-400 hover:text-neutral-700 dark:hover:text-white cursor-pointer"
                            >
                              Tutup
                            </button>
                          )}
                        </div>
                        <div className="grid grid-cols-1 md:grid-cols-2 gap-2 max-h-[420px] overflow-y-auto pr-1">
                          {dspResults.map((trk) => {
                            const isCurrent = currentTrack?.id === trk.id;
                            return (
                              <div
                                key={trk.id}
                                onClick={() =>
                                  isCurrent ? handleTogglePlay() : handlePlayTrack(trk, dspResults, 'on_demand')
                                }
                                className={`flex items-center justify-between gap-2.5 p-2.5 rounded-xl border bg-white dark:bg-[#0D0E12] cursor-pointer transition-colors ${
                                  isCurrent ? 'border-[#FF5A00]' : 'border-neutral-200 dark:border-neutral-800 hover:border-[#FF5A00]/60'
                                }`}
                              >
                                <div className="flex items-center gap-2.5 min-w-0">
                                  <img
                                    src={cloakArtworkUrl(trk.coverUrl) || COVER_VIRAL}
                                    alt={trk.title}
                                    loading="lazy"
                                    decoding="async"
                                    referrerPolicy="no-referrer"
                                    onError={handleTrackImgError}
                                    className="w-8 h-8 rounded-lg object-cover border border-neutral-200 dark:border-neutral-700 shrink-0"
                                  />
                                  <div className="min-w-0">
                                    <p className={`text-xs font-bold truncate ${isCurrent ? 'text-[#FF5A00]' : 'text-neutral-900 dark:text-white'}`}>
                                      {trk.title}
                                    </p>
                                    <p className="text-[11px] text-neutral-500 dark:text-neutral-400 truncate">
                                      {trk.artist} · {formatTimeSec(trk.durationSec)}
                                    </p>
                                  </div>
                                </div>
                                <div className="flex items-center gap-1 shrink-0" onClick={(e) => e.stopPropagation()}>
                                  <button
                                    type="button"
                                    onClick={() =>
                                      isCurrent ? handleTogglePlay() : handlePlayTrack(trk, dspResults, 'on_demand')
                                    }
                                    title={isCurrent && isPlaying ? 'Jeda' : 'Putar'}
                                    className="p-1.5 rounded-lg text-[#FF5A00] hover:bg-[#FF5A00]/10 cursor-pointer"
                                  >
                                    {isCurrent && isPlaying ? (
                                      <Pause className="w-3.5 h-3.5 fill-current" />
                                    ) : (
                                      <Play className="w-3.5 h-3.5 fill-current" />
                                    )}
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => handleOpenVideoClip(trk, dspResults)}
                                    title="Tampilkan Video Clip"
                                    aria-label={`Tampilkan video clip ${trk.title}`}
                                    className="p-1.5 rounded-lg text-neutral-500 hover:text-[#FF5A00] hover:bg-[#FF5A00]/10 cursor-pointer"
                                  >
                                    <Film className="w-3.5 h-3.5" />
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => handleToggleOfflineSave(trk)}
                                    title="Simpan Offline"
                                    className="p-1.5 rounded-lg text-neutral-500 hover:text-[#FF5A00] cursor-pointer"
                                  >
                                    <HardDriveDownload className="w-3.5 h-3.5" />
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => setPlaylistModalTrack(trk)}
                                    title="Tambah ke Playlist"
                                    className="p-1.5 rounded-lg text-neutral-500 hover:text-[#FF5A00] cursor-pointer"
                                  >
                                    <Plus className="w-3.5 h-3.5" />
                                  </button>
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    </div>
                  )}
                </section>

                {/* 2. Compact Hero Feature Highlights Carousel + Artist Cover Carousel */}
                <section className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch border border-neutral-200 dark:border-neutral-800 rounded-2xl overflow-hidden bg-neutral-50/70 dark:bg-[#15171E]">
                  {(() => {
                    const playViralList = () => {
                      const viralAlbum = catalogAlbums.find((a) => a.id === 'alb_lagu_viral_id');
                      const viralAlbumTracks = viralAlbum
                        ? viralAlbum.trackIds
                            .map((id) => trackMap.get(id))
                            .filter((t): t is Track => Boolean(t))
                        : [];
                      const viralTracks =
                        viralAlbumTracks.length > 0
                          ? viralAlbumTracks
                          : catalogTracks.filter((t) => t.isViral);
                      if (viralTracks.length > 0) handlePlayTrack(viralTracks[0], viralTracks, 'on_demand');
                    };

                    const playOttRadio = () => {
                      const st = OTT_STATIONS[0];
                      const stTracks = st.trackIds
                        .map((id) => trackMap.get(id))
                        .filter((t): t is Track => Boolean(t));
                      if (stTracks.length > 0) {
                        setActiveOttStationId(st.id);
                        handlePlayTrack(stTracks[0], stTracks, 'ott_radio');
                        showToast(`Memutar ${st.name}`);
                      }
                    };

                    const featureSlides = customFeatureSlides.map((slide, idx) => {
                      const secLabelLower = (slide.secondaryLabel || '').toLowerCase();
                      if (slide.id === 'lossless' || (idx === 0 && !secLabelLower.includes('update harian'))) {
                        return {
                          ...slide,
                          primaryIcon: <Play className="w-4 h-4 fill-current" />,
                          onPrimary: playViralList,
                          secondaryIcon: <Radio className="w-4 h-4 text-[#FF5A00]" />,
                          onSecondary: playOttRadio,
                          secondaryDisabled: false,
                        };
                      }
                      if (slide.id === 'lyrics_karaoke' || (idx === 1 && !secLabelLower.includes('update harian'))) {
                        return {
                          ...slide,
                          primaryIcon: <FileText className="w-4 h-4" />,
                          onPrimary: () => {
                            if (!currentTrack) playViralList();
                            setLyricsDockOpen((prev) => !prev);
                          },
                          secondaryIcon: <Mic2 className="w-4 h-4 text-[#FF5A00]" />,
                          onSecondary: () => void handleToggleKaraoke(),
                          secondaryDisabled: false,
                        };
                      }
                      if (slide.id === 'daily_viral' || secLabelLower.includes('update harian') || idx === 2) {
                        return {
                          ...slide,
                          primaryIcon: <Play className="w-4 h-4 fill-current" />,
                          onPrimary: () => {
                            setSelectedAlbumId('alb_lagu_viral_id');
                            setTrackListScope('album');
                            setSelectedGenreFilter('Semua');
                            playViralList();
                          },
                          secondaryIcon: <RefreshCw className={`w-4 h-4 text-[#FF5A00] ${dailyViralLoading ? 'animate-spin' : ''}`} />,
                          onSecondary: () => {
                            setSelectedAlbumId('alb_lagu_viral_id');
                            setTrackListScope('album');
                            setSelectedGenreFilter('Semua');
                            void loadDailyViralChart(true);
                            viralTracklistSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
                          },
                          secondaryDisabled: dailyViralLoading,
                        };
                      }
                      if (slide.id === 'ai_studio' || idx === 3) {
                        return {
                          ...slide,
                          primaryIcon: <Search className="w-4 h-4" />,
                          onPrimary: () => setActiveTab('ai_search'),
                          secondaryIcon: <Wand2 className="w-4 h-4 text-[#FF5A00]" />,
                          onSecondary: () => setActiveTab('ai_studio'),
                          secondaryDisabled: false,
                        };
                      }
                      return {
                        ...slide,
                        primaryIcon: <Users className="w-4 h-4" />,
                        onPrimary: () => setActiveTab('collab'),
                        secondaryIcon: <HardDriveDownload className="w-4 h-4 text-[#FF5A00]" />,
                        onSecondary: () => setActiveTab('offline'),
                        secondaryDisabled: false,
                      };
                    });

                    const slide = featureSlides[heroFeatureIdx % featureSlides.length];

                    return (
                      <div
                        className={`lg:col-span-7 flex flex-col justify-between min-h-[210px] ${
                          authReady && !user ? 'p-5 sm:px-6 sm:py-4 gap-3' : 'p-6 gap-4'
                        }`}
                        onMouseEnter={() => setHeroFeaturePaused(true)}
                        onMouseLeave={() => setHeroFeaturePaused(false)}
                      >
                        <div key={slide.id} className="animate-hero-feature-enter space-y-2">
                          <div className="flex items-center justify-between gap-2">
                            <p className="text-xs font-semibold text-[#FF5A00]">
                              {slide.badge}
                            </p>
                            <span className="text-[11px] font-mono-tabular font-semibold text-neutral-400 dark:text-neutral-500 shrink-0">
                              {heroFeatureIdx + 1} / {featureSlides.length}
                            </span>
                          </div>
                          <h1 className="font-display text-2xl sm:text-3xl font-extrabold text-neutral-900 dark:text-white tracking-tight text-balance">
                            {slide.title}
                          </h1>
                          <p className="text-sm text-neutral-600 dark:text-neutral-400 leading-relaxed max-w-xl">
                            {slide.desc}
                          </p>
                        </div>

                        <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                          <div className="flex flex-wrap items-center gap-2.5">
                            <button
                              type="button"
                              onClick={slide.onPrimary}
                              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-[#FF5A00] hover:bg-[#E04F00] text-white text-sm font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                            >
                              {slide.primaryIcon}
                              <span>{slide.primaryLabel}</span>
                            </button>
                            <button
                              type="button"
                              onClick={slide.onSecondary}
                              disabled={slide.secondaryDisabled}
                              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl border border-neutral-200 dark:border-neutral-700 bg-white dark:bg-[#0D0E12] hover:border-[#FF5A00] disabled:opacity-50 text-neutral-800 dark:text-neutral-200 text-sm font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                            >
                              {slide.secondaryIcon}
                              <span>{slide.secondaryLabel}</span>
                            </button>
                          </div>

                          {/* Carousel Controls: Dots + Prev/Next */}
                          <div className="flex items-center gap-2.5">
                            <div className="flex items-center gap-1.5" role="tablist" aria-label="Pilih sorotan fitur">
                              {featureSlides.map((item, idx) => (
                                <button
                                  key={item.id}
                                  type="button"
                                  role="tab"
                                  aria-selected={idx === heroFeatureIdx}
                                  aria-label={`Fitur ${idx + 1}: ${item.title}`}
                                  onClick={() => setHeroFeatureIdx(idx)}
                                  className={`h-1.5 rounded-full transition-all duration-300 cursor-pointer ${
                                    idx === heroFeatureIdx
                                      ? 'w-6 bg-[#FF5A00]'
                                      : 'w-1.5 bg-neutral-300 dark:bg-neutral-700 hover:bg-neutral-400 dark:hover:bg-neutral-500'
                                  }`}
                                />
                              ))}
                            </div>
                            <div className="flex items-center gap-1">
                              <button
                                type="button"
                                onClick={() =>
                                  setHeroFeatureIdx((prev) => (prev - 1 + featureSlides.length) % featureSlides.length)
                                }
                                aria-label="Fitur sebelumnya"
                                className="w-7 h-7 rounded-lg border border-neutral-200 dark:border-neutral-700 bg-white dark:bg-[#0D0E12] text-neutral-600 dark:text-neutral-300 hover:border-[#FF5A00] hover:text-[#FF5A00] flex items-center justify-center transition-colors cursor-pointer"
                              >
                                <ChevronLeft className="w-4 h-4" />
                              </button>
                              <button
                                type="button"
                                onClick={() => setHeroFeatureIdx((prev) => (prev + 1) % featureSlides.length)}
                                aria-label="Fitur berikutnya"
                                className="w-7 h-7 rounded-lg border border-neutral-200 dark:border-neutral-700 bg-white dark:bg-[#0D0E12] text-neutral-600 dark:text-neutral-300 hover:border-[#FF5A00] hover:text-[#FF5A00] flex items-center justify-center transition-colors cursor-pointer"
                              >
                                <ChevronRight className="w-4 h-4" />
                              </button>
                            </div>
                          </div>
                        </div>

                        {authReady && !user && (
                          <div className="pt-2.5 border-t border-neutral-200/80 dark:border-neutral-800 flex flex-wrap items-center justify-between gap-2">
                            <div className="flex items-center gap-2 min-w-0">
                              <LogIn className="w-3.5 h-3.5 text-[#FF5A00] shrink-0" />
                              <p className="text-xs text-neutral-700 dark:text-neutral-300 leading-snug">
                                Belum login akun?{' '}
                                <span className="font-semibold text-neutral-900 dark:text-white">
                                  Login terlebih dahulu agar dapat menyimpan lagu melalui playlist.
                                </span>
                              </p>
                            </div>
                            <button
                              type="button"
                              onClick={handleGoogleSignIn}
                              disabled={isLoggingIn}
                              className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-[#FF5A00]/12 hover:bg-[#FF5A00] text-[#FF5A00] hover:text-white disabled:opacity-50 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                            >
                              <LogIn className="w-3.5 h-3.5" />
                              <span>{isLoggingIn ? 'Menghubungkan...' : 'Login Akun'}</span>
                            </button>
                          </div>
                        )}
                      </div>
                    );
                  })()}

                  <div className="lg:col-span-5 relative h-44 sm:h-52 lg:h-auto lg:min-h-[210px] overflow-hidden bg-neutral-900 group">
                    {/* Carousel slides representing artists/bands from QUICK_ARTIST_PRESETS */}
                    {QUICK_ARTIST_PRESETS[quickArtistGroupIdx].artists.map((artistName, cIdx) => {
                      const carouselCovers = [COVER_VIRAL, COVER_INDO_POP, COVER_INDO_INDIE, COVER_AKUSTIK, COVER_CITY_RNB, COVER_HERO];
                      const cover = carouselCovers[cIdx % carouselCovers.length];
                      const activeSlide = (Math.floor(Date.now() / 5000) + cIdx) % QUICK_ARTIST_PRESETS[quickArtistGroupIdx].artists.length;
                      // Simulating active slide state with a React state or index cycle
                      return null;
                    })}
                    {(() => {
                      const activeArtistIdx = Math.floor(Date.now() / 4500) % QUICK_ARTIST_PRESETS[quickArtistGroupIdx].artists.length;
                      const artistName = QUICK_ARTIST_PRESETS[quickArtistGroupIdx].artists[activeArtistIdx];
                      const carouselCovers = [COVER_VIRAL, COVER_INDO_POP, COVER_INDO_INDIE, COVER_AKUSTIK, COVER_CITY_RNB, COVER_HERO];
                      const cover = carouselCovers[activeArtistIdx % carouselCovers.length];
                      const categoryLabel = QUICK_ARTIST_PRESETS[quickArtistGroupIdx].category;

                      return (
                        <div className="relative w-full h-full lg:absolute lg:inset-0">
                          <img
                            src={cover}
                            alt={artistName}
                            referrerPolicy="no-referrer"
                            className="w-full h-full object-cover transition-transform duration-700 hover:scale-105"
                          />
                          <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/20 to-transparent flex flex-col justify-end p-4">
                            <span className="text-[10px] font-semibold text-[#FF5A00] tracking-wider uppercase">
                              {categoryLabel}
                            </span>
                            <div className="flex items-center justify-between gap-2 mt-0.5">
                              <h3 className="font-display text-sm sm:text-base font-bold text-white drop-shadow-md">
                                {artistName}
                              </h3>
                              <button
                                type="button"
                                onClick={() => {
                                  setDspQuery(artistName);
                                  handleDspOnDemandSearch(artistName);
                                }}
                                className="px-3 py-1 rounded-lg bg-[#FF5A00] hover:bg-[#E04F00] text-white text-xs font-semibold shadow-md transition-all cursor-pointer shrink-0 active:scale-95"
                              >
                                Putar
                              </button>
                            </div>
                            {/* Carousel dot indicators */}
                            <div className="flex items-center gap-1.5 mt-2.5">
                              {QUICK_ARTIST_PRESETS[quickArtistGroupIdx].artists.map((_, dIdx) => (
                                <span
                                  key={dIdx}
                                  className={`h-1 rounded-full transition-all duration-300 ${
                                    dIdx === activeArtistIdx ? 'w-5 bg-[#FF5A00]' : 'w-1.5 bg-white/40'
                                  }`}
                                />
                              ))}
                            </div>
                          </div>
                        </div>
                      );
                    })()}
                  </div>
                </section>

                {/* 2B. Per-Account Personalized Source & Library Section */}
                {user ? (
                  <section className="border border-neutral-200 dark:border-neutral-800 rounded-2xl p-5 bg-white dark:bg-[#15171E] space-y-4">
                    {!onboardingCompleted && (
                      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-3.5 rounded-xl border border-[#FF5A00]/35 bg-[#FF5A00]/8">
                        <div className="flex items-start sm:items-center gap-2.5">
                          <Sparkles className="w-4 h-4 text-[#FF5A00] shrink-0 mt-0.5 sm:mt-0" />
                          <p className="text-xs text-neutral-800 dark:text-neutral-200">
                            <span className="font-bold">Akun baru siap dipersonalisasi!</span> Pilih mood &amp; genre favorit agar sumber lagu khusus untuk{' '}
                            <span className="font-semibold text-[#FF5A00]">{user.displayName || 'Anda'}</span> langsung aktif.
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() => setAccountModalOpen(true)}
                          className="px-3.5 py-1.5 rounded-lg bg-[#FF5A00] hover:bg-[#E04F00] text-white text-xs font-semibold shrink-0 cursor-pointer"
                        >
                          Atur Sekarang
                        </button>
                      </div>
                    )}

                    <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 pb-3 border-b border-neutral-200 dark:border-neutral-800">
                      <div>
                        <div className="flex items-center gap-2 text-xs font-semibold text-[#FF5A00]">
                          <ShieldCheck className="w-3.5 h-3.5" />
                          <span>Sumber Musik Personal · {user.displayName || user.email}</span>
                        </div>
                        <h2 className="font-display text-lg font-bold text-neutral-900 dark:text-white mt-0.5">
                          Racikan Khusus Akun Anda ({preferredVibeSource === 'Semua Kurasi' ? preferredMood : `${preferredMood} · ${preferredVibeSource}`})
                        </h2>
                      </div>

                      <div className="flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          onClick={() => setAccountModalOpen(true)}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-neutral-200 dark:border-neutral-700 text-xs font-semibold text-neutral-700 dark:text-neutral-200 hover:border-[#FF5A00] hover:text-[#FF5A00] transition-colors cursor-pointer"
                        >
                          <UserIcon className="w-3.5 h-3.5" />
                          <span>Atur Preferensi</span>
                        </button>
                        <button
                          type="button"
                          disabled={personalizedLoading}
                          onClick={() => void loadPersonalizedFeed(true)}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-neutral-200 dark:border-neutral-700 text-xs font-semibold text-neutral-700 dark:text-neutral-200 hover:border-[#FF5A00] hover:text-[#FF5A00] disabled:opacity-50 transition-colors cursor-pointer"
                        >
                          <RefreshCw className={`w-3.5 h-3.5 ${personalizedLoading ? 'animate-spin' : ''}`} />
                          <span>{personalizedLoading ? 'Menyegarkan...' : 'Refresh Lagu'}</span>
                        </button>
                      </div>
                    </div>

                    {/* Tabs: Untuk Kamu | Lagu Disukai | Baru Diputar */}
                    <div className="flex flex-wrap items-center gap-2">
                      {(
                        [
                          { id: 'for_you', label: `Untuk Kamu (${personalizedFeedTracks.length + todayScheduledTracks.length})`, icon: <Sparkles className="w-3.5 h-3.5" /> },
                          { id: 'liked', label: `Lagu Disukai (${likedTracks.length})`, icon: <Heart className="w-3.5 h-3.5" /> },
                          { id: 'history', label: `Baru Diputar (${listeningHistory.length})`, icon: <History className="w-3.5 h-3.5" /> },
                        ] as const
                      ).map((tab) => (
                        <button
                          key={tab.id}
                          type="button"
                          onClick={() => setPersonalHomeTab(tab.id)}
                          className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                            personalHomeTab === tab.id
                              ? 'bg-[#FF5A00] text-white'
                              : 'border border-neutral-200 dark:border-neutral-700 bg-neutral-50 dark:bg-[#0D0E12] text-neutral-700 dark:text-neutral-300 hover:border-[#FF5A00]'
                          }`}
                        >
                          {tab.icon}
                          <span>{tab.label}</span>
                        </button>
                      ))}
                    </div>

                    {(() => {
                      const forYouMerged: Track[] = (() => {
                        if (todayScheduledTracks.length === 0) return personalizedFeedTracks;
                        const seenIds = new Set<string>();
                        const seenSigs = new Set<string>();
                        const merged: Track[] = [];
                        const orderedForYou = personalRefreshedFirst
                          ? [...personalizedFeedTracks, ...todayScheduledTracks]
                          : [...todayScheduledTracks, ...personalizedFeedTracks];
                        for (const trk of orderedForYou) {
                          const sig = `${trk.title.trim().toLowerCase()}::${trk.artist.trim().toLowerCase()}`;
                          if (seenIds.has(trk.id) || seenSigs.has(sig)) continue;
                          seenIds.add(trk.id);
                          seenSigs.add(sig);
                          merged.push(trk);
                        }
                        return merged;
                      })();

                      const activePersonalList: Track[] =
                        personalHomeTab === 'for_you'
                          ? forYouMerged
                          : personalHomeTab === 'liked'
                          ? likedTracks.map((l) => ({
                              id: l.trackId,
                              title: l.title,
                              artist: l.artist,
                              artistId: 'artist_liked',
                              album: l.album || 'Lagu Disukai',
                              albumId: 'alb_liked',
                              genre: l.genre || 'Pop',
                              mood: 'Favorit Akun',
                              source: l.source || 'musicfy_catalog',
                              sourceUrl: '#liked',
                              coverUrl: cloakArtworkUrl(l.coverUrl) || COVER_VIRAL,
                              durationSec: l.durationSec || 210,
                              bpm: 96,
                              musicalKey: 'C Major',
                              chords: ['Cmaj7', 'Am7', 'Fmaj7', 'G6'],
                              releaseYear: 2024,
                              lyrics: [],
                            }))
                          : listeningHistory.map((h) => ({
                              id: h.trackId,
                              title: h.title,
                              artist: h.artist,
                              artistId: 'artist_history',
                              album: h.album || 'Baru Diputar',
                              albumId: 'alb_history',
                              genre: h.genre || 'Pop',
                              mood: `Diputar ${h.playCount}x`,
                              source: 'musicfy_catalog',
                              sourceUrl: '#history',
                              coverUrl: cloakArtworkUrl(h.coverUrl) || COVER_VIRAL,
                              durationSec: h.durationSec || 210,
                              bpm: 96,
                              musicalKey: 'C Major',
                              chords: ['Cmaj7', 'Am7', 'Fmaj7', 'G6'],
                              releaseYear: 2024,
                              lyrics: [],
                            }));

                      if (personalizedLoading && personalHomeTab === 'for_you' && activePersonalList.length === 0) {
                        return (
                          <div className="py-6 text-center text-xs text-neutral-500 dark:text-neutral-400">
                            Menyiapkan sumber musik personal sesuai selera akun Google Anda...
                          </div>
                        );
                      }

                      if (activePersonalList.length === 0) {
                        return (
                          <div className="py-6 text-center text-xs text-neutral-500 dark:text-neutral-400">
                            {personalHomeTab === 'liked'
                              ? 'Belum ada lagu disukai di akun ini. Ketuk ikon hati pada lagu mana saja untuk menyimpannya.'
                              : personalHomeTab === 'history'
                              ? 'Belum ada riwayat pemutaran di akun ini. Putar lagu pertama Anda sekarang.'
                              : 'Klik "Refresh Lagu" atau atur preferensi untuk mengisi sumber musik akun Anda.'}
                          </div>
                        );
                      }

                      return (
                        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5 max-h-[260px] overflow-y-auto pr-1">
                          {activePersonalList.slice(0, 30).map((trk) => {
                            const isCurrent = currentTrack?.id === trk.id;
                            const safeId = (trk.id || '').replace(/[^a-zA-Z0-9_-]/g, '_');
                            const isLiked = likedTrackIdSet.has(safeId) || likedTrackIdSet.has(trk.id);
                            return (
                              <div
                                key={`${personalHomeTab}-${trk.id}`}
                                onClick={() =>
                                  isCurrent ? handleTogglePlay() : handlePlayTrack(trk, activePersonalList, 'on_demand')
                                }
                                className={`p-2.5 rounded-xl border flex items-center justify-between gap-2.5 transition-colors cursor-pointer ${
                                  isCurrent
                                    ? 'border-[#FF5A00] bg-[#FF5A00]/8'
                                    : 'border-neutral-200 dark:border-neutral-800 bg-neutral-50/60 dark:bg-[#0D0E12] hover:border-[#FF5A00]/60'
                                }`}
                              >
                                <div className="flex items-center gap-2.5 min-w-0">
                                  <img
                                    src={cloakArtworkUrl(trk.coverUrl) || COVER_VIRAL}
                                    alt={trk.title}
                                    loading="lazy"
                                    decoding="async"
                                    referrerPolicy="no-referrer"
                                    onError={handleTrackImgError}
                                    className="w-10 h-10 rounded-lg object-cover shrink-0"
                                  />
                                  <div className="min-w-0">
                                    <p className="text-xs font-bold text-neutral-900 dark:text-white truncate">
                                      {trk.title}
                                    </p>
                                    <p className="text-[11px] text-neutral-500 dark:text-neutral-400 truncate">
                                      {trk.artist} · {trk.genre}
                                    </p>
                                  </div>
                                </div>
                                <div className="flex items-center gap-0.5 shrink-0" onClick={(e) => e.stopPropagation()}>
                                  <button
                                    type="button"
                                    onClick={() => handleOpenVideoClip(trk, activePersonalList)}
                                    title="Tampilkan Video Clip"
                                    aria-label={`Tampilkan video clip ${trk.title}`}
                                    className="p-1.5 rounded-lg text-neutral-400 hover:text-[#FF5A00] hover:bg-[#FF5A00]/10 cursor-pointer"
                                  >
                                    <Film className="w-3.5 h-3.5" />
                                  </button>
                                  <button
                                    type="button"
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      void handleToggleLikeTrack(trk);
                                    }}
                                    aria-label={isLiked ? 'Hapus dari disukai' : 'Sukai lagu'}
                                    className={`p-1.5 rounded-lg shrink-0 cursor-pointer ${
                                      isLiked ? 'text-[#FF5A00]' : 'text-neutral-400 hover:text-[#FF5A00]'
                                    }`}
                                  >
                                    <Heart className={`w-3.5 h-3.5 ${isLiked ? 'fill-current' : ''}`} />
                                  </button>
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      );
                    })()}
                  </section>
                ) : (
                  <section className="border border-neutral-200 dark:border-neutral-800 rounded-2xl p-4 sm:p-5 bg-neutral-50/70 dark:bg-[#15171E] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div className="space-y-1">
                      <p className="text-xs font-semibold text-[#FF5A00]">
                        Platform Multi-Akun Google · Personalisasi Terpisah
                      </p>
                      <p className="text-sm font-bold text-neutral-900 dark:text-white">
                        Masuk dengan akun Google Anda untuk sumber musik, lagu disukai, riwayat putar, dan playlist pribadi sendiri.
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={handleGoogleSignIn}
                      disabled={isLoggingIn}
                      className="px-4 py-2.5 rounded-xl bg-[#FF5A00] hover:bg-[#E04F00] disabled:opacity-50 text-white text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      {isLoggingIn ? 'Menghubungkan...' : 'Masuk dengan Google'}
                    </button>
                  </section>
                )}

                {/* 3. Simple 1-Click Tracklist (Album Terpilih / Semua Lagu + Filter Genre) */}
                <section
                  ref={viralTracklistSectionRef}
                  className="border border-neutral-200 dark:border-neutral-800 rounded-2xl p-5 bg-white dark:bg-[#15171E] space-y-4"
                >
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-neutral-200 dark:border-neutral-800">
                    <div>
                      <p className="text-xs font-semibold text-[#FF5A00]">
                        {displayedMainTracks.length} lagu tersedia
                        {trackListScope === 'all' && selectedGenreFilter !== 'Semua'
                          ? ` · Genre ${selectedGenreFilter}`
                          : selectedAlbum.id === 'alb_lagu_viral_id'
                          ? ` · Update Harian (${new Intl.DateTimeFormat('id-ID', {
                              day: 'numeric',
                              month: 'short',
                              year: 'numeric',
                            }).format(new Date(`${dailyViralDateKey}T00:00:00`))}${dailyViralUpdatedTime ? ` · ${dailyViralUpdatedTime}` : ''})`
                          : ''}
                        {' '}— klik untuk langsung memutar
                      </p>
                      <h2 className="font-display text-lg font-bold text-neutral-900 dark:text-white">
                        {trackListScope === 'all'
                          ? selectedGenreFilter === 'Semua'
                            ? 'Semua Lagu Pilihan'
                            : `Semua Lagu · ${selectedGenreFilter}`
                          : `${selectedAlbum.title} — ${selectedAlbum.artist}`}
                      </h2>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      {trackListScope === 'album' && selectedAlbum.id === 'alb_lagu_viral_id' && (
                        <button
                          type="button"
                          onClick={() => void loadDailyViralChart(true)}
                          disabled={dailyViralLoading}
                          title="Segarkan daftar lagu viral hari ini"
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-neutral-200 dark:border-neutral-700 text-xs font-semibold text-neutral-700 dark:text-neutral-200 hover:border-[#FF5A00] hover:text-[#FF5A00] disabled:opacity-50 transition-colors cursor-pointer"
                        >
                          <RefreshCw className={`w-3.5 h-3.5 ${dailyViralLoading ? 'animate-spin' : ''}`} />
                          <span>{dailyViralLoading ? 'Memperbarui...' : 'Update Harian'}</span>
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => {
                          if (trackListScope === 'album') {
                            setTrackListScope('all');
                          } else {
                            setTrackListScope('album');
                          }
                        }}
                        className="px-3 py-1.5 rounded-lg border border-neutral-200 dark:border-neutral-700 text-xs font-semibold text-neutral-700 dark:text-neutral-200 hover:border-[#FF5A00] cursor-pointer"
                      >
                        {trackListScope === 'album' ? `Semua Lagu (${catalogTracks.length})` : 'Fokus Album Ini'}
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          if (displayedMainTracks.length > 0) {
                            handlePlayTrack(displayedMainTracks[0], displayedMainTracks, 'on_demand');
                          }
                        }}
                        disabled={displayedMainTracks.length === 0}
                        className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-lg bg-[#FF5A00] hover:bg-[#E04F00] disabled:opacity-50 text-white text-xs font-semibold transition-colors cursor-pointer"
                      >
                        <Play className="w-3.5 h-3.5 fill-current" />
                        <span>Putar Semua</span>
                      </button>
                    </div>
                  </div>

                  {/* Genre Filter Bar for 'Semua Lagu' */}
                  <div className="space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[11px] font-semibold text-neutral-500 dark:text-neutral-400">
                        Filter Genre Lagu
                      </span>
                      {trackListScope === 'all' && selectedGenreFilter !== 'Semua' && (
                        <button
                          type="button"
                          onClick={() => setSelectedGenreFilter('Semua')}
                          className="text-[11px] font-semibold text-[#FF5A00] hover:underline cursor-pointer"
                        >
                          Reset Filter
                        </button>
                      )}
                    </div>
                    <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
                      <button
                        type="button"
                        onClick={() => {
                          setTrackListScope('all');
                          setSelectedGenreFilter('Semua');
                        }}
                        className={`px-3 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap transition-colors cursor-pointer shrink-0 ${
                          trackListScope === 'all' && selectedGenreFilter === 'Semua'
                            ? 'bg-[#FF5A00] text-white'
                            : 'border border-neutral-200 dark:border-neutral-700 bg-neutral-50 dark:bg-[#0D0E12] text-neutral-700 dark:text-neutral-300 hover:border-[#FF5A00] hover:text-[#FF5A00]'
                        }`}
                      >
                        Semua ({catalogTracks.length})
                      </button>
                      {availableGenres.map((g) => {
                        const isActive =
                          trackListScope === 'all' &&
                          selectedGenreFilter.toLowerCase() === g.name.toLowerCase();
                        return (
                          <button
                            key={g.name}
                            type="button"
                            onClick={() => {
                              setTrackListScope('all');
                              setSelectedGenreFilter(g.name);
                            }}
                            className={`px-3 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap transition-colors cursor-pointer shrink-0 ${
                              isActive
                                ? 'bg-[#FF5A00] text-white'
                                : 'border border-neutral-200 dark:border-neutral-700 bg-neutral-50 dark:bg-[#0D0E12] text-neutral-700 dark:text-neutral-300 hover:border-[#FF5A00] hover:text-[#FF5A00]'
                            }`}
                          >
                            {g.name} ({g.count})
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  <div className="max-h-[420px] overflow-y-auto pr-1 divide-y divide-neutral-200 dark:divide-neutral-800">
                    {displayedMainTracks.length === 0 ? (
                      <div className="py-10 text-center space-y-2">
                        <p className="text-xs text-neutral-500 dark:text-neutral-400">
                          Belum ada lagu untuk genre &ldquo;{selectedGenreFilter}&rdquo;.
                        </p>
                        <button
                          type="button"
                          onClick={() => setSelectedGenreFilter('Semua')}
                          className="px-3 py-1.5 rounded-lg bg-[#FF5A00] text-white text-xs font-semibold cursor-pointer"
                        >
                          Tampilkan Semua Lagu
                        </button>
                      </div>
                    ) : (
                      displayedMainTracks.map((trk, idx, list) => {
                      const isCurrent = currentTrack?.id === trk.id;
                      const isSaved = offlineIdSet.has(trk.id);
                      const isSaving = savingOfflineId === trk.id;
                      return (
                        <div
                          key={trk.id}
                          onClick={() => (isCurrent ? handleTogglePlay() : handlePlayTrack(trk, list, 'on_demand'))}
                          className={`min-h-[58px] py-2.5 flex items-center justify-between gap-2.5 sm:gap-3 rounded-xl px-2 sm:px-2.5 transition-colors cursor-pointer ${
                            isCurrent ? 'bg-[#FF5A00]/8' : 'hover:bg-neutral-50 dark:hover:bg-neutral-800/40'
                          }`}
                        >
                          <div className="flex items-center gap-2.5 min-w-0 flex-1">
                            <span
                              className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 ${
                                isCurrent && isPlaying
                                  ? 'bg-[#FF5A00] text-white'
                                  : isCurrent
                                  ? 'bg-[#FF5A00]/15 text-[#FF5A00]'
                                  : 'bg-neutral-100 dark:bg-neutral-800 text-neutral-600 dark:text-neutral-300'
                              }`}
                            >
                              {isCurrent && isPlaying ? (
                                <Pause className="w-3.5 h-3.5 fill-current" />
                              ) : (
                                <Play className="w-3.5 h-3.5 fill-current ml-0.5" />
                              )}
                            </span>
                            <img
                              src={cloakArtworkUrl(trk.coverUrl) || COVER_VIRAL}
                              alt={trk.title}
                              loading="lazy"
                              decoding="async"
                              referrerPolicy="no-referrer"
                              onError={handleTrackImgError}
                              className="w-10 h-10 rounded-lg object-cover shrink-0 border border-neutral-200/70 dark:border-neutral-800"
                            />
                            <div className="min-w-0 flex-1">
                              <p
                                className={`text-sm font-semibold truncate ${
                                  isCurrent ? 'text-[#FF5A00]' : 'text-neutral-900 dark:text-white'
                                }`}
                              >
                                {idx + 1}. {trk.title}
                              </p>
                              <p className="text-xs text-neutral-500 dark:text-neutral-400 truncate mt-0.5">
                                {trk.artist} · {formatTimeSec(trk.durationSec)}
                              </p>
                            </div>
                          </div>

                          <div className="flex items-center gap-0.5 sm:gap-1.5 shrink-0" onClick={(e) => e.stopPropagation()}>
                            <span className="hidden sm:inline font-mono-tabular text-xs text-neutral-500 dark:text-neutral-400 mr-1">
                              {formatTimeSec(trk.durationSec)}
                            </span>
                            <button
                              type="button"
                              onClick={() => handleOpenVideoClip(trk, list)}
                              title="Tampilkan Video Clip"
                              aria-label={`Tampilkan video clip ${trk.title}`}
                              className="hidden sm:inline-flex p-2 rounded-lg text-neutral-500 dark:text-neutral-400 hover:text-[#FF5A00] hover:bg-[#FF5A00]/10 transition-colors cursor-pointer"
                            >
                              <Film className="w-4 h-4" />
                            </button>
                            {(() => {
                              const safeId = (trk.id || '').replace(/[^a-zA-Z0-9_-]/g, '_');
                              const isLiked = likedTrackIdSet.has(safeId) || likedTrackIdSet.has(trk.id);
                              return (
                                <button
                                  type="button"
                                  onClick={() => void handleToggleLikeTrack(trk)}
                                  title={isLiked ? 'Hapus dari Lagu Disukai' : 'Sukai Lagu'}
                                  aria-label={isLiked ? 'Hapus dari lagu disukai' : 'Sukai lagu'}
                                  className={`w-9 h-9 rounded-lg flex items-center justify-center transition-colors cursor-pointer ${
                                    isLiked
                                      ? 'text-[#FF5A00] bg-[#FF5A00]/10'
                                      : 'text-neutral-500 dark:text-neutral-400 hover:text-[#FF5A00]'
                                  }`}
                                >
                                  <Heart className={`w-4 h-4 ${isLiked ? 'fill-current' : ''}`} />
                                </button>
                              );
                            })()}
                            <button
                              type="button"
                              onClick={() => handleToggleOfflineSave(trk)}
                              disabled={isSaving}
                              title={isSaved ? 'Tersimpan Offline' : 'Simpan Offline'}
                              aria-label="Simpan lagu offline"
                              className={`hidden sm:inline-flex p-2 rounded-lg transition-colors cursor-pointer ${
                                isSaved
                                  ? 'text-[#FF5A00] bg-[#FF5A00]/10'
                                  : 'text-neutral-500 dark:text-neutral-400 hover:text-[#FF5A00]'
                              }`}
                            >
                              {isSaved ? <CheckCircle2 className="w-4 h-4" /> : <HardDriveDownload className="w-4 h-4" />}
                            </button>
                            <button
                              type="button"
                              onClick={() => setPlaylistModalTrack(trk)}
                              title="Tambah ke Daftar Putar"
                              aria-label="Tambah ke daftar putar"
                              className="w-9 h-9 rounded-lg flex items-center justify-center text-neutral-500 dark:text-neutral-400 hover:text-[#FF5A00] transition-colors cursor-pointer"
                            >
                              <Plus className="w-4 h-4" />
                            </button>
                          </div>
                        </div>
                      );
                      })
                    )}
                  </div>
                </section>

                {/* 4. Pengaturan Kualitas Audio & Refresh Semua Rekomendasi */}
                <section className="flex flex-wrap items-center justify-between gap-3 border-b border-neutral-200 dark:border-neutral-800 pb-4">
                  <p className="text-xs font-medium text-neutral-600 dark:text-neutral-400">
                    Total {catalogTracks.length} lagu terkurasi ({totalViralTrackCount} lagu viral · {totalIndoTrackCount} album musisi Indonesia)
                  </p>

                  <div className="flex items-center gap-3">
                    <button
                      type="button"
                      disabled={refreshingCategory !== null}
                      onClick={() => handleRefreshRecommendations('all')}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-neutral-200 dark:border-neutral-700 hover:border-[#FF5A00] text-xs font-semibold text-neutral-700 dark:text-neutral-200 disabled:opacity-60 transition-colors cursor-pointer"
                    >
                      <RefreshCw className={`w-3.5 h-3.5 text-[#FF5A00] ${refreshingCategory === 'all' ? 'animate-spin' : ''}`} />
                      <span>{refreshingCategory === 'all' ? 'Memperbarui...' : 'Refresh Rekomendasi'}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => handleQualityChange(quality === 'lossless' ? 'high' : 'lossless')}
                      className="font-mono-tabular text-xs font-semibold text-[#FF5A00] hover:underline cursor-pointer"
                    >
                      Audio: {quality === 'lossless' ? 'Lossless 24-bit' : quality === 'high' ? '320 kbps' : '128 kbps'}
                    </button>
                  </div>
                </section>

                {/* 5. Album Rekomendasi "Lagu Viral" */}
                <section id="lagu-viral" className="space-y-4">
                  <div className="flex items-center justify-between gap-3">
                    <div>
                      <h2 className="font-display text-xl font-bold text-neutral-900 dark:text-white tracking-tight">
                        Rekomendasi Lagu Viral
                      </h2>
                      <p className="text-xs text-neutral-500 dark:text-neutral-400">
                        {totalViralTrackCount} lagu viral siap putar
                      </p>
                    </div>
                    <button
                      type="button"
                      disabled={refreshingCategory !== null}
                      onClick={() => handleRefreshRecommendations('viral')}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#FF5A00] hover:bg-[#E04F00] disabled:opacity-60 text-white text-xs font-semibold transition-colors shrink-0 cursor-pointer"
                    >
                      <RefreshCw className={`w-3.5 h-3.5 ${refreshingCategory === 'viral' ? 'animate-spin' : ''}`} />
                      <span>{refreshingCategory === 'viral' ? 'Memuat...' : 'Refresh'}</span>
                    </button>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                    {viralAlbums.map((album) => {
                      const albumTracks = album.trackIds
                        .map((id) => trackMap.get(id))
                        .filter((t): t is Track => Boolean(t));
                      const isSelected = selectedAlbumId === album.id;
                      return (
                        <div
                          key={album.id}
                          onClick={() => {
                            setSelectedAlbumId(album.id);
                            setTrackListScope('album');
                            if (albumTracks.length > 0) handlePlayTrack(albumTracks[0], albumTracks, 'on_demand');
                          }}
                          className={`group rounded-xl border p-3.5 transition-colors cursor-pointer bg-white dark:bg-[#15171E] flex items-center justify-between gap-3 ${
                            isSelected
                              ? 'border-[#FF5A00]'
                              : 'border-neutral-200 dark:border-neutral-800 hover:border-[#FF5A00]/60'
                          }`}
                        >
                          <div className="flex items-center gap-3 min-w-0">
                            <img
                              src={cloakArtworkUrl(album.coverUrl) || COVER_VIRAL}
                              alt={album.title}
                              loading="lazy"
                              decoding="async"
                              referrerPolicy="no-referrer"
                              onError={handleTrackImgError}
                              className="w-12 h-12 rounded-lg object-cover shrink-0 border border-neutral-200 dark:border-neutral-700"
                            />
                            <div className="min-w-0">
                              <p className="text-[11px] text-neutral-500 dark:text-neutral-400 truncate">
                                {album.genre} · {albumTracks.length} lagu
                              </p>
                              <h3 className="font-display text-sm font-bold text-neutral-900 dark:text-white truncate">
                                {album.title}
                              </h3>
                              <p className="text-xs text-neutral-500 dark:text-neutral-400 truncate">
                                {album.description}
                              </p>
                            </div>
                          </div>
                          <span className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-[#FF5A00] text-white text-xs font-semibold shrink-0">
                            <Play className="w-3 h-3 fill-current" />
                            <span>Putar</span>
                          </span>
                        </div>
                      );
                    })}
                  </div>
                </section>

                {/* 6. Album Terkenal Musisi Indonesia */}
                <section id="musisi-indonesia" className="space-y-4">
                  <div className="flex items-center justify-between gap-3">
                    <div>
                      <h2 className="font-display text-xl font-bold text-neutral-900 dark:text-white tracking-tight">
                        Album Terkenal Musisi Indonesia
                      </h2>
                      <p className="text-xs text-neutral-500 dark:text-neutral-400">
                        {totalIndoTrackCount} lagu dari {indonesianAlbums.length} album pilihan
                      </p>
                    </div>
                    <button
                      type="button"
                      disabled={refreshingCategory !== null}
                      onClick={() => handleRefreshRecommendations('indonesian')}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#FF5A00] hover:bg-[#E04F00] disabled:opacity-60 text-white text-xs font-semibold transition-colors shrink-0 cursor-pointer"
                    >
                      <RefreshCw className={`w-3.5 h-3.5 ${refreshingCategory === 'indonesian' ? 'animate-spin' : ''}`} />
                      <span>{refreshingCategory === 'indonesian' ? 'Memuat...' : 'Refresh'}</span>
                    </button>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-2 xl:grid-cols-3 gap-3">
                    {indonesianAlbums.map((album) => {
                      const albumTracks = album.trackIds
                        .map((id) => trackMap.get(id))
                        .filter((t): t is Track => Boolean(t));
                      const isSelected = selectedAlbumId === album.id;
                      return (
                        <div
                          key={album.id}
                          onClick={() => {
                            setSelectedAlbumId(album.id);
                            setTrackListScope('album');
                            if (albumTracks.length > 0) handlePlayTrack(albumTracks[0], albumTracks, 'on_demand');
                          }}
                          className={`rounded-xl border p-3 transition-colors cursor-pointer bg-white dark:bg-[#15171E] flex items-center justify-between gap-3 ${
                            isSelected
                              ? 'border-[#FF5A00]'
                              : 'border-neutral-200 dark:border-neutral-800 hover:border-[#FF5A00]/60'
                          }`}
                        >
                          <div className="flex items-center gap-3 min-w-0">
                            <img
                              src={cloakArtworkUrl(album.coverUrl) || COVER_VIRAL}
                              alt={album.title}
                              loading="lazy"
                              decoding="async"
                              referrerPolicy="no-referrer"
                              onError={handleTrackImgError}
                              className="w-12 h-12 rounded-lg object-cover shrink-0 border border-neutral-200 dark:border-neutral-700"
                            />
                            <div className="min-w-0">
                              <h3 className="font-display text-sm font-bold text-neutral-900 dark:text-white truncate">
                                {album.title}
                              </h3>
                              <p className="text-xs text-neutral-500 dark:text-neutral-400 truncate">
                                {album.artist}
                              </p>
                              <p className="text-[11px] text-neutral-400 truncate">
                                {album.genre} · {albumTracks.length} lagu
                              </p>
                            </div>
                          </div>

                          <span className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[#FF5A00] text-white text-xs font-semibold shrink-0">
                            <Play className="w-3 h-3 fill-current" />
                            <span>Putar</span>
                          </span>
                        </div>
                      );
                    })}
                  </div>
                </section>

                {/* 7. Stasiun Radio OTT Audio Langsung */}
                <section className="space-y-4">
                  <h2 className="font-display text-xl font-bold text-neutral-900 dark:text-white tracking-tight">
                    Stasiun Radio OTT
                  </h2>

                  <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                    {OTT_STATIONS.map((station) => {
                      const isActiveStation = activeOttStationId === station.id && deliveryMode === 'ott_radio';
                      const stTracks = station.trackIds
                        .map((id) => trackMap.get(id))
                        .filter((t): t is Track => Boolean(t));
                      return (
                        <div
                          key={station.id}
                          onClick={() => {
                            if (stTracks.length > 0) {
                              setActiveOttStationId(station.id);
                              const shuffledStart = stTracks[Math.floor(Math.random() * stTracks.length)];
                              handlePlayTrack(shuffledStart, stTracks, 'ott_radio');
                              showToast(`Menyetel ${station.name}`);
                            }
                          }}
                          className={`rounded-2xl border p-4 bg-white dark:bg-[#15171E] flex flex-col justify-between gap-3 cursor-pointer transition-colors ${
                            isActiveStation
                              ? 'border-[#FF5A00]'
                              : 'border-neutral-200 dark:border-neutral-800 hover:border-[#FF5A00]/60'
                          }`}
                        >
                          <div className="flex items-center gap-3">
                            <img
                              src={cloakArtworkUrl(station.coverUrl) || COVER_VIRAL}
                              alt={station.name}
                              loading="lazy"
                              decoding="async"
                              referrerPolicy="no-referrer"
                              onError={handleTrackImgError}
                              className="w-10 h-10 rounded-lg object-cover shrink-0 border border-neutral-200 dark:border-neutral-700"
                            />
                            <div className="min-w-0">
                              <p className="text-[11px] font-semibold text-[#FF5A00]">{station.genre}</p>
                              <h3 className="font-display text-sm font-bold text-neutral-900 dark:text-white truncate">
                                {station.name}
                              </h3>
                            </div>
                          </div>
                          <div
                            className={`w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg text-xs font-semibold ${
                              isActiveStation
                                ? 'border border-[#FF5A00] text-[#FF5A00] bg-[#FF5A00]/8'
                                : 'bg-[#FF5A00] text-white'
                            }`}
                          >
                            <Radio className="w-3.5 h-3.5" />
                            <span>{isActiveStation ? 'Sedang Mengudara' : 'Putar Siaran OTT'}</span>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </section>

                {/* 8. Podcast Sedang Tren (Berdasarkan Jumlah Pengikut Terbanyak) & Eksplorasi Podcast */}
                <section className="space-y-6">
                  <div className="space-y-4">
                    <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-2">
                      <div>
                        <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#FF5A00]">
                          <TrendingUp className="w-3.5 h-3.5" />
                          <span>Peringkat Pendengar Real-Time</span>
                        </div>
                        <h2 className="font-display text-xl font-bold text-neutral-900 dark:text-white tracking-tight mt-0.5">
                          Podcast Sedang Tren
                        </h2>
                        <p className="text-xs text-neutral-500 dark:text-neutral-400 mt-0.5">
                          Daftar acara podcast terpopuler diurutkan berdasarkan jumlah pengikut terbanyak.
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          setSelectedPodcastShow(null);
                          setActiveTab('podcast');
                        }}
                        className="text-xs font-semibold text-[#FF5A00] hover:underline whitespace-nowrap shrink-0 cursor-pointer self-start sm:self-auto"
                      >
                        Lihat Semua Podcast →
                      </button>
                    </div>

                    {(() => {
                      const followedIdSet = new Set(
                        followedPodcasts.map((p) => p.id.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 128))
                      );
                      const mergedMap = new Map<string, PodcastShow & { followerCount: number; orderIdx: number }>();
                      let idxCounter = 0;

                      for (const stat of Object.values(podcastFollowStats)) {
                        const safeKey = stat.id.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 128);
                        mergedMap.set(safeKey, {
                          ...stat,
                          followerCount: stat.followerCount || 0,
                          orderIdx: idxCounter++,
                        });
                      }

                      if (!user) {
                        for (const fPod of followedPodcasts) {
                          const safeKey = fPod.id.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 128);
                          const existingItem = mergedMap.get(safeKey);
                          if (existingItem) {
                            mergedMap.set(safeKey, {
                              ...existingItem,
                              followerCount: Math.max(existingItem.followerCount, 1),
                            });
                          } else {
                            mergedMap.set(safeKey, {
                              ...fPod,
                              coverUrl: cloakArtworkUrl(fPod.coverUrl) || COVER_VIRAL,
                              followerCount: 1,
                              orderIdx: idxCounter++,
                            });
                          }
                        }
                      }

                      for (const feat of featuredPodcasts) {
                        const safeKey = feat.id.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 128);
                        if (!mergedMap.has(safeKey)) {
                          mergedMap.set(safeKey, {
                            ...feat,
                            coverUrl: cloakArtworkUrl(feat.coverUrl) || COVER_VIRAL,
                            followerCount: 0,
                            orderIdx: idxCounter++,
                          });
                        }
                      }

                      const trendingList = Array.from(mergedMap.values())
                        .sort((a, b) => {
                          if (b.followerCount !== a.followerCount) {
                            return b.followerCount - a.followerCount;
                          }
                          return a.orderIdx - b.orderIdx;
                        })
                        .slice(0, 8);

                      if (trendingList.length === 0) {
                        return (
                          <div className="border border-neutral-200 dark:border-neutral-800 rounded-2xl p-6 text-center text-xs text-neutral-500 dark:text-neutral-400 bg-white dark:bg-[#15171E]">
                            Memuat daftar Podcast Sedang Tren...
                          </div>
                        );
                      }

                      return (
                        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-3.5">
                          {trendingList.map((pod, rankIdx) => {
                            const safeKey = pod.id.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 128);
                            const isFollowed = followedIdSet.has(safeKey) || followedPodcasts.some((p) => p.id === pod.id);
                            return (
                              <div
                                key={pod.id}
                                onClick={() => {
                                  setSelectedPodcastShow(pod);
                                  setActiveTab('podcast');
                                }}
                                role="button"
                                tabIndex={0}
                                onKeyDown={(e) => {
                                  if (e.key === 'Enter' || e.key === ' ') {
                                    e.preventDefault();
                                    setSelectedPodcastShow(pod);
                                    setActiveTab('podcast');
                                  }
                                }}
                                className="group border border-neutral-200 dark:border-neutral-800 rounded-2xl p-3.5 bg-white dark:bg-[#15171E] hover:border-[#FF5A00]/60 transition-colors cursor-pointer flex items-center gap-3"
                              >
                                <span
                                  className={`font-mono-tabular text-sm font-extrabold w-6 text-center shrink-0 ${
                                    rankIdx < 3
                                      ? 'text-[#FF5A00]'
                                      : 'text-neutral-400 dark:text-neutral-500'
                                  }`}
                                >
                                  #{rankIdx + 1}
                                </span>

                                <img
                                  src={cloakArtworkUrl(pod.coverUrl) || COVER_VIRAL}
                                  alt={pod.title}
                                  loading="lazy"
                                  decoding="async"
                                  referrerPolicy="no-referrer"
                                  onError={handleTrackImgError}
                                  className="w-14 h-14 rounded-xl object-cover shrink-0 bg-neutral-200 dark:bg-neutral-800"
                                />

                                <div className="min-w-0 flex-1 space-y-0.5">
                                  <h3 className="text-sm font-bold text-neutral-900 dark:text-white truncate group-hover:text-[#FF5A00] transition-colors">
                                    {pod.title}
                                  </h3>
                                  <p className="text-xs text-neutral-500 dark:text-neutral-400 truncate">
                                    {pod.publisher} · {pod.genre}
                                  </p>
                                  <p className="font-mono-tabular text-xs font-semibold text-neutral-700 dark:text-neutral-200 pt-0.5">
                                    {pod.followerCount.toLocaleString('id-ID')} pengikut
                                  </p>
                                </div>

                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    void handleToggleFollowPodcast(pod);
                                  }}
                                  aria-label={isFollowed ? `Berhenti mengikuti ${pod.title}` : `Ikuti ${pod.title}`}
                                  className={`px-3 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                                    isFollowed
                                      ? 'border border-[#FF5A00] text-[#FF5A00] bg-[#FF5A00]/10'
                                      : 'bg-neutral-900 dark:bg-white text-white dark:text-neutral-900 hover:bg-[#FF5A00] hover:text-white dark:hover:bg-[#FF5A00] dark:hover:text-white'
                                  }`}
                                >
                                  {isFollowed ? 'Diikuti' : 'Ikuti'}
                                </button>
                              </div>
                            );
                          })}
                        </div>
                      );
                    })()}
                  </div>

                  <div className="rounded-2xl border border-neutral-800 bg-[#121214] text-white p-5 sm:p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                    <div className="space-y-1.5">
                      <h2 className="font-display text-lg sm:text-xl font-extrabold text-white">
                        {followedPodcasts.length === 0
                          ? 'Temukan podcast untuk diikuti'
                          : `Kamu mengikuti ${followedPodcasts.length} acara podcast`}
                      </h2>
                      <p className="text-xs sm:text-sm text-neutral-300">
                        {followedPodcasts.length === 0
                          ? 'Kami akan memberi tahu saat ada episode baru. Cari dan putar dari semua podcast yang ada.'
                          : 'Jelajahi episode terbaru atau cari acara podcast lainnya dari seluruh dunia.'}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedPodcastShow(null);
                        setActiveTab('podcast');
                      }}
                      className="px-5 py-2.5 rounded-full bg-white text-neutral-900 hover:bg-neutral-200 text-xs sm:text-sm font-bold whitespace-nowrap shrink-0 transition-colors cursor-pointer"
                    >
                      Jelajahi Podcast
                    </button>
                  </div>
                </section>

                {/* 8.5 Karya Terbaru Musisi Independen */}
                {publishedMusicianTracks.length > 0 && (
                  <section className="space-y-4">
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <div>
                        <h2 className="font-display text-xl font-bold text-neutral-900 dark:text-white tracking-tight">
                          Rilisan Terbaru Musisi
                        </h2>
                        <p className="text-xs text-neutral-500 dark:text-neutral-400 mt-0.5">
                          Lagu orisinal yang baru diunggah langsung oleh musisi di Musicfy.
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => setActiveTab('musician_upload')}
                        className="text-xs font-semibold text-[#FF5A00] hover:underline whitespace-nowrap shrink-0 cursor-pointer"
                      >
                        Unggah Lagu Anda →
                      </button>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
                      {publishedMusicianTracks.slice(0, 8).map((item) => {
                        const playable = musicianTrackToPlayableTrack(item);
                        const isActive = currentTrack?.id === playable.id;
                        const queue = publishedMusicianTracks.map(musicianTrackToPlayableTrack);
                        return (
                          <div
                            key={item.id}
                            className={`border rounded-2xl p-3.5 transition-colors flex flex-col justify-between gap-3 ${
                              isActive
                                ? 'border-[#FF5A00] bg-[#FF5A00]/5'
                                : 'border-neutral-200 dark:border-neutral-800 bg-white dark:bg-[#15171E]'
                            }`}
                          >
                            <div className="flex items-center gap-3 min-w-0">
                              <img
                                src={cloakArtworkUrl(playable.coverUrl) || COVER_VIRAL}
                                alt={item.title}
                                loading="lazy"
                                decoding="async"
                                referrerPolicy="no-referrer"
                                onError={handleTrackImgError}
                                className="w-12 h-12 rounded-lg object-cover shrink-0"
                              />
                              <div className="min-w-0">
                                <h3 className="font-display text-sm font-bold text-neutral-900 dark:text-white truncate">
                                  {item.title}
                                </h3>
                                <p className="text-xs text-neutral-600 dark:text-neutral-300 truncate">
                                  {item.artistName}
                                </p>
                                <p className="text-[11px] text-neutral-500 dark:text-neutral-400 truncate">
                                  {item.genre} · <span className="font-mono-tabular">{formatTimeSec(item.durationSec)}</span>
                                </p>
                              </div>
                            </div>
                            <div className="flex items-center justify-between gap-2">
                              <button
                                type="button"
                                onClick={() => handlePlayTrack(playable, queue, 'on_demand')}
                                className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#FF5A00] hover:bg-[#E04F00] text-white text-xs font-semibold cursor-pointer"
                              >
                                <Play className="w-3.5 h-3.5 fill-current" />
                                <span>Putar</span>
                              </button>
                              <button
                                type="button"
                                onClick={() => setPlaylistModalTrack(playable)}
                                aria-label={`Tambah ${item.title} ke playlist`}
                                className="p-1.5 rounded-lg border border-neutral-200 dark:border-neutral-700 text-neutral-600 dark:text-neutral-300 hover:border-[#FF5A00] hover:text-[#FF5A00] cursor-pointer"
                              >
                                <Plus className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </section>
                )}

                {/* 9. Ikuti Artis Indonesia (Notifikasi Rilis Terbaru) */}
                <section className="space-y-4">
                  <div>
                    <h2 className="font-display text-xl font-bold text-neutral-900 dark:text-white tracking-tight">
                      Ikuti Musisi Indonesia
                    </h2>
                    <p className="text-xs text-neutral-500 dark:text-neutral-400 mt-0.5">
                      Dapatkan notifikasi setiap kali artis yang kamu ikuti merilis lagu baru.
                    </p>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                    {ARTISTS.map((artist) => {
                      const followed = followedArtistIds.includes(artist.id);
                      return (
                        <div
                          key={artist.id}
                          className="border border-neutral-200 dark:border-neutral-800 rounded-2xl p-4 bg-white dark:bg-[#15171E] flex flex-col justify-between gap-3"
                        >
                          <div className="flex items-center gap-3">
                            <img
                              src={artist.avatarUrl}
                              alt={artist.name}
                              loading="lazy"
                              decoding="async"
                              referrerPolicy="no-referrer"
                              className="w-11 h-11 rounded-full object-cover border border-neutral-200 dark:border-neutral-700 shrink-0"
                            />
                            <div className="min-w-0">
                              <h3 className="font-display text-sm font-bold text-neutral-900 dark:text-white truncate">
                                {artist.name}
                              </h3>
                              <p className="text-xs text-neutral-500 dark:text-neutral-400 truncate">
                                {artist.genre}
                              </p>
                            </div>
                          </div>
                          <button
                            type="button"
                            onClick={() => handleToggleFollowArtist(artist.id, artist.name)}
                            className={`w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                              followed
                                ? 'border border-[#FF5A00] text-[#FF5A00] bg-[#FF5A00]/8'
                                : 'bg-[#FF5A00] hover:bg-[#E04F00] text-white'
                            }`}
                          >
                            {followed ? <UserCheck className="w-3.5 h-3.5" /> : <UserPlus className="w-3.5 h-3.5" />}
                            <span>{followed ? 'Mengikuti' : 'Ikuti Artis'}</span>
                          </button>
                        </div>
                      );
                    })}
                  </div>
                </section>
              </>
            )}

            {activeTab === 'podcast' && (
              <PodcastView
                featuredPodcasts={featuredPodcasts}
                loadingFeatured={loadingFeaturedPodcasts}
                followedPodcasts={followedPodcasts}
                selectedShow={selectedPodcastShow}
                onSelectShow={setSelectedPodcastShow}
                onToggleFollowPodcast={(show) => void handleToggleFollowPodcast(show)}
                onPlayEpisode={(trk, list) => handlePlayTrack(trk, list, 'on_demand')}
                onUnlockAudio={unlockAudioGesture}
                currentTrack={currentTrack}
                isPlaying={isPlaying}
                onTogglePlay={handleTogglePlay}
                onRefreshFeatured={(cat) => void loadFeaturedPodcasts(cat)}
                onAddToPlaylist={(trk) => setPlaylistModalTrack(trk)}
                followerCounts={Object.fromEntries(
                  Object.entries(podcastFollowStats).map(([k, v]) => [k, v.followerCount])
                )}
              />
            )}

            {activeTab === 'ai_search' && (
              <AiSearchView
                catalog={combinedCatalog}
                favoriteGenres={favoriteGenres}
                onToggleGenre={handleToggleGenre}
                currentTrackId={currentTrack?.id ?? null}
                onPlayTrack={handlePlayTrack}
                onPlaySuggestedQuery={handlePlaySuggestedQuery}
                onAddToPlaylistClick={(t) => setPlaylistModalTrack(t)}
                onOpenVideoClip={handleOpenVideoClip}
              />
            )}

            {activeTab === 'collab' && (
              <CollabPlaylistView
                userId={user?.uid ?? null}
                playlists={playlists}
                activePlaylistId={activePlaylistId}
                activeMembers={activeMembers}
                activeTracks={activePlaylistTracks}
                catalog={combinedCatalog}
                currentTrackId={currentTrack?.id ?? null}
                isPlaying={isPlaying}
                onSelectPlaylist={setActivePlaylistId}
                onCreatePlaylist={handleCreatePlaylist}
                onTogglePlaylistCollaborative={handleTogglePlaylistCollaborative}
                onJoinByCode={joinPlaylistByCodeOrId}
                onAddTrackToPlaylist={handleAddTrackToPlaylist}
                onRemoveTrackFromPlaylist={handleRemoveTrackFromPlaylist}
                onDeletePlaylist={handleDeletePlaylist}
                onPlayPlaylistTracks={handlePlayPlaylistTracks}
                onTogglePlay={handleTogglePlay}
                onOpenVideoClip={handleOpenPlaylistVideoClip}
                onRequireSignIn={handleGoogleSignIn}
              />
            )}

            {activeTab === 'ai_studio' && (
              <AiComposerView
                userId={user?.uid ?? null}
                userName={user?.displayName ?? null}
                savedAiTracks={savedAiTracks}
                onSaveAiTrack={handleSaveAiTrack}
                onDeleteAiTrack={handleDeleteAiTrack}
                onPlayTrack={(t) => handlePlayTrack(t, [t, ...TRACKS])}
                onAddToPlaylistClick={(t) => setPlaylistModalTrack(t)}
                onOpenVideoClip={(t) => handleOpenVideoClip(t, [t, ...TRACKS])}
                onRequireSignIn={handleGoogleSignIn}
              />
            )}

            {activeTab === 'musician_upload' && (
              <MusicianUploadView
                userId={user?.uid ?? null}
                userName={user?.displayName ?? null}
                myMusicianTracks={myMusicianTracks}
                publishedMusicianTracks={publishedMusicianTracks}
                currentTrackId={currentTrack?.id ?? null}
                onCreateMusicianTrack={handleCreateMusicianTrack}
                onUpdateMusicianTrack={handleUpdateMusicianTrack}
                onDeleteMusicianTrack={handleDeleteMusicianTrack}
                onPlayTrack={(trk, queue) => handlePlayTrack(trk, queue, 'on_demand')}
                onAddToPlaylistClick={(t) => setPlaylistModalTrack(t)}
                onOpenVideoClip={(trk, queue) => handleOpenVideoClip(trk, queue)}
                onRequireSignIn={handleGoogleSignIn}
              />
            )}

            {activeTab === 'offline' && (
              <OfflineLibraryView
                ownerUid={user?.uid || 'guest'}
                offlineTracks={offlineTracks}
                offlineMode={offlineMode}
                catalogTracks={combinedCatalog}
                savingOfflineId={savingOfflineId}
                onToggleOfflineMode={() => setOfflineMode(!offlineMode)}
                onPlayTrack={handlePlayTrack}
                onOpenVideoClip={handleOpenVideoClip}
                onEnsureTrackOffline={async (trk) => {
                  const uid = activeUserUidRef.current || 'guest';
                  if (offlineIdSet.has(trk.id)) return true;
                  setSavingOfflineId(trk.id);
                  try {
                    await saveTrackOffline(trk, quality, uid);
                    await refreshOfflineTracks(uid);
                    return true;
                  } catch (err) {
                    showToast(
                      err instanceof Error
                        ? err.message
                        : `Lagu "${trk.title}" hanya mendukung pemutaran penuh secara online.`
                    );
                    return false;
                  } finally {
                    setSavingOfflineId(null);
                  }
                }}
                onNotify={showToast}
                onRemoveOffline={async (id) => {
                  await removeTrackOffline(id, activeUserUidRef.current);
                  await refreshOfflineTracks(activeUserUidRef.current);
                  showToast('Lagu dihapus dari mode offline.');
                }}
              />
            )}

            {activeTab === 'setting' && (
              <SettingDashboardView
                userEmail={user?.email}
                catalogTracks={catalogTracks}
                onPlayPreview={(trk, list) => handlePlayTrack(trk, list, 'on_demand')}
                onScheduledRecsChange={setScheduledRecs}
              />
            )}
          </div>

          {/* Right Docked Synced Lyrics Column (Instant Mobile Drawer Sheet + Desktop Side Dock) */}
          {lyricsDockOpen && (
            <aside className="fixed inset-0 z-50 bg-white dark:bg-[#0D0E12] p-3.5 sm:p-5 flex flex-col gap-3 overflow-hidden xl:static xl:inset-auto xl:z-auto xl:bg-transparent xl:p-0 xl:block xl:col-span-4 xl:overflow-visible">
              <div className="flex-1 min-h-0 flex flex-col xl:sticky xl:top-24 space-y-4">
                <SyncedLyricsPanel
                  track={currentTrack}
                  currentTime={currentTime}
                  isPlaying={isPlaying}
                  activeEngine={activeEngine}
                  getPlaybackTimeSec={getPlaybackTimeSec}
                  expanded={lyricsExpanded}
                  karaokeMode={karaokeMode}
                  karaokeLoading={karaokeLoading}
                  lyricOffsetSec={lyricOffsetSec}
                  onToggleExpand={() => setLyricsExpanded(!lyricsExpanded)}
                  onHideLyrics={() => {
                    setLyricsExpanded(false);
                    setLyricsDockOpen(false);
                  }}
                  onToggleKaraoke={handleToggleKaraoke}
                  onAdjustLyricOffset={handleAdjustLyricOffset}
                  onResetLyricOffset={handleResetLyricOffset}
                  onSeek={handleSeek}
                />

                {/* Compact Mobile Transport Bar inside Lyrics Sheet (< xl) */}
                {currentTrack && !lyricsExpanded && (
                  <div className="xl:hidden rounded-2xl border border-neutral-200 dark:border-neutral-800 bg-neutral-50/90 dark:bg-[#15171E] p-3 space-y-2 shrink-0">
                    <div className="flex items-center gap-2">
                      <span className="text-[11px] font-mono-tabular text-neutral-500 w-9 text-right shrink-0">
                        {formatTimeSec(currentTime)}
                      </span>
                      <input
                        type="range"
                        min={0}
                        max={Math.max(1, duration || currentTrack.durationSec || 180)}
                        step={0.1}
                        value={Math.min(currentTime, Math.max(1, duration || currentTrack.durationSec || 180))}
                        onChange={(e) => handleSeek(Number(e.target.value))}
                        aria-label="Geser posisi lagu"
                        className="player-range w-full h-1.5 cursor-pointer bg-neutral-200 dark:bg-neutral-800"
                      />
                      <span className="text-[11px] font-mono-tabular text-neutral-500 w-9 shrink-0">
                        {formatTimeSec(Math.max(1, duration || currentTrack.durationSec || 180))}
                      </span>
                    </div>
                    <div className="flex items-center justify-center gap-4">
                      <button
                        type="button"
                        onClick={handlePrev}
                        aria-label="Lagu sebelumnya"
                        className="w-10 h-10 rounded-xl flex items-center justify-center text-neutral-700 dark:text-neutral-200 hover:text-[#FF5A00] cursor-pointer"
                      >
                        <SkipBack className="w-5 h-5 fill-current" />
                      </button>
                      <button
                        type="button"
                        onClick={handleTogglePlay}
                        aria-label={isPlaying ? 'Jeda' : 'Putar'}
                        className="w-11 h-11 rounded-full bg-[#FF5A00] text-white flex items-center justify-center shadow-md shadow-[#FF5A00]/25 cursor-pointer"
                      >
                        {isPlaying ? <Pause className="w-5 h-5 fill-current" /> : <Play className="w-5 h-5 fill-current ml-0.5" />}
                      </button>
                      <button
                        type="button"
                        onClick={handleNext}
                        aria-label="Lagu berikutnya"
                        className="w-10 h-10 rounded-xl flex items-center justify-center text-neutral-700 dark:text-neutral-200 hover:text-[#FF5A00] cursor-pointer"
                      >
                        <SkipForward className="w-5 h-5 fill-current" />
                      </button>
                    </div>
                  </div>
                )}

                {/* Quick All-Tracks Queue Preview (Desktop) */}
                <div className="hidden xl:block border border-neutral-200 dark:border-neutral-800 rounded-2xl p-4 bg-white dark:bg-[#15171E] space-y-3">
                  <div className="flex items-center justify-between">
                    <h3 className="font-display text-xs font-bold text-neutral-900 dark:text-white">
                      Antrean Pemutar ({queue.length} lagu)
                    </h3>
                    <button
                      type="button"
                      onClick={() => setActiveTab('ai_search')}
                      className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#FF5A00] hover:underline cursor-pointer"
                    >
                      <Sparkles className="w-3 h-3" />
                      <span>Cari AI</span>
                    </button>
                  </div>
                  <div className="max-h-52 overflow-y-auto divide-y divide-neutral-100 dark:divide-neutral-800">
                    {queue.map((qTrk) => {
                      const active = qTrk.id === currentTrack?.id;
                      return (
                        <button
                          key={qTrk.id}
                          type="button"
                          onClick={() => handlePlayTrack(qTrk, queue)}
                          className={`w-full py-2 px-2 rounded-lg flex items-center justify-between gap-2 text-left transition-colors cursor-pointer ${
                            active ? 'bg-[#FF5A00]/8' : 'hover:bg-neutral-50 dark:hover:bg-neutral-800/50'
                          }`}
                        >
                          <div className="min-w-0">
                            <p className={`text-xs font-semibold truncate ${active ? 'text-[#FF5A00]' : 'text-neutral-800 dark:text-neutral-200'}`}>
                              {qTrk.title}
                            </p>
                            <p className="text-[11px] text-neutral-500 dark:text-neutral-400 truncate">
                              {qTrk.artist}
                            </p>
                          </div>
                          <span className="font-mono-tabular text-[11px] text-neutral-400 shrink-0">
                            {formatTimeSec(qTrk.durationSec)}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>
            </aside>
          )}
        </div>
      </main>

      {/* Add to Collaborative Playlist Modal */}
      {playlistModalTrack && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="max-w-md w-full rounded-2xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-[#15171E] p-6 space-y-4">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h3 className="font-display text-base font-bold text-neutral-900 dark:text-white">
                  Tambahkan ke Daftar Putar
                </h3>
                <p className="text-xs text-neutral-500 dark:text-neutral-400 mt-0.5">
                  {playlistModalTrack.title} — {playlistModalTrack.artist}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setPlaylistModalTrack(null)}
                aria-label="Tutup modal"
                className="p-1.5 rounded-lg text-neutral-400 hover:text-neutral-700 dark:hover:text-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {!user ? (
              <div className="text-center py-4 space-y-3">
                <Music className="w-7 h-7 mx-auto text-[#FF5A00]" />
                <p className="text-xs text-neutral-600 dark:text-neutral-300">
                  Masuk dengan Google terlebih dahulu untuk menambahkan lagu ke daftar putar Anda.
                </p>
                <button
                  type="button"
                  disabled={isLoggingIn}
                  onClick={() => {
                    setPlaylistModalTrack(null);
                    handleGoogleSignIn();
                  }}
                  className="px-4 py-2 rounded-lg bg-[#FF5A00] hover:bg-[#E04F00] disabled:opacity-50 text-white text-xs font-semibold cursor-pointer"
                >
                  {isLoggingIn ? 'Menghubungkan...' : 'Masuk dengan Google'}
                </button>
              </div>
            ) : playlists.length === 0 ? (
              <div className="text-center py-4 space-y-3">
                <p className="text-xs text-neutral-500 dark:text-neutral-400">
                  Anda belum memiliki daftar putar.
                </p>
                <button
                  type="button"
                  onClick={() => {
                    setPlaylistModalTrack(null);
                    setActiveTab('collab');
                  }}
                  className="px-4 py-2 rounded-lg bg-[#FF5A00] hover:bg-[#E04F00] text-white text-xs font-semibold cursor-pointer"
                >
                  Buat Daftar Putar Baru
                </button>
              </div>
            ) : (
              <div className="space-y-2 max-h-60 overflow-y-auto">
                {playlists.map((pl) => (
                  <button
                    key={pl.id}
                    type="button"
                    onClick={async () => {
                      await handleAddTrackToPlaylist(pl.id, playlistModalTrack);
                      setPlaylistModalTrack(null);
                    }}
                    className="w-full flex items-center justify-between gap-2 p-3 rounded-xl border border-neutral-200 dark:border-neutral-800 hover:border-[#FF5A00] text-left transition-colors cursor-pointer"
                  >
                    <div>
                      <p className="text-sm font-semibold text-neutral-900 dark:text-white">{pl.title}</p>
                      <p className="text-xs text-neutral-500 dark:text-neutral-400">
                        {pl.isCollaborative
                          ? `Kolaborasi · Kode: ${pl.shareCode} · Pemilik: ${pl.ownerName}`
                          : 'Pribadi · Hanya untuk akun Anda'}
                      </p>
                    </div>
                    <Plus className="w-4 h-4 text-[#FF5A00] shrink-0" />
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Subtle Feedback Toast */}
      {toastMessage && (
        <div className="fixed bottom-36 md:bottom-24 left-3 right-3 sm:left-auto sm:right-6 z-50 sm:max-w-sm rounded-xl border border-neutral-200 dark:border-neutral-700 bg-white dark:bg-[#15171E] shadow-lg px-4 py-3 flex items-center gap-2.5 text-xs font-medium text-neutral-900 dark:text-white">
          <Check className="w-4 h-4 text-[#FF5A00] shrink-0" />
          <span>{toastMessage}</span>
        </div>
      )}

      {/* PWA App Update Version Prompt, Post-Update Notice & Offline Indicator */}
      <OfflineIndicator />
      <JustUpdatedNotice info={justUpdatedInfo} onDismiss={dismissJustUpdated} />
      <AppUpdatePrompt
        update={visibleAppUpdate}
        applying={applyingAppUpdate}
        onApply={() => void applyUpdate()}
        onDismiss={dismissUpdatePrompt}
      />

      {/* Persistent Bottom Player Bar */}
      <PlayerBar
        track={currentTrack}
        isPlaying={isPlaying}
        isLoading={trackLoading}
        currentTime={currentTime}
        duration={duration}
        volume={volume}
        muted={muted}
        shuffle={shuffle}
        repeatMode={repeatMode}
        quality={quality}
        deliveryMode={deliveryMode}
        isSavedOffline={currentTrack ? offlineIdSet.has(currentTrack.id) : false}
        savingOffline={savingOfflineId === currentTrack?.id}
        lyricsOpen={lyricsDockOpen}
        videoClipOpen={videoClipOpen}
        karaokeMode={karaokeMode}
        karaokeLoading={karaokeLoading}
        onTogglePlay={handleTogglePlay}
        onPrev={handlePrev}
        onNext={handleNext}
        onSeek={handleSeek}
        onVolumeChange={(v) => {
          setVolume(v);
          if (muted && v > 0) setMuted(false);
        }}
        onToggleMute={() => setMuted(!muted)}
        onToggleShuffle={handleToggleShuffle}
        onCycleRepeat={() =>
          setRepeatMode((prev) => (prev === 'off' ? 'playlist' : prev === 'playlist' ? 'one' : 'off'))
        }
        onQualityChange={handleQualityChange}
        onToggleOfflineSave={handleToggleOfflineSave}
        onToggleLyrics={() => {
          if (lyricsDockOpen) {
            setLyricsExpanded(false);
            setLyricsDockOpen(false);
          } else {
            setLyricsDockOpen(true);
          }
        }}
        onToggleKaraoke={handleToggleKaraoke}
        onAddToPlaylist={(trk) => setPlaylistModalTrack(trk)}
        onOpenTrackProfile={() => setNowPlayingModalOpen(true)}
        onOpenVideoClip={() => {
          if (currentTrack) {
            handleOpenVideoClip(currentTrack, queue);
          }
        }}
        isLiked={
          currentTrack
            ? likedTrackIdSet.has((currentTrack.id || '').replace(/[^a-zA-Z0-9_-]/g, '_')) ||
              likedTrackIdSet.has(currentTrack.id)
            : false
        }
        onToggleLike={(trk) => void handleToggleLikeTrack(trk)}
      />

      {/* Now Playing Track Profile Popup */}
      <NowPlayingModal
        open={nowPlayingModalOpen}
        track={currentTrack}
        isPlaying={isPlaying}
        isLoading={trackLoading}
        currentTime={nowPlayingModalOpen ? currentTime : 0}
        duration={duration}
        volume={volume}
        muted={muted}
        shuffle={shuffle}
        repeatMode={repeatMode}
        quality={quality}
        deliveryMode={deliveryMode}
        isSavedOffline={currentTrack ? offlineIdSet.has(currentTrack.id) : false}
        savingOffline={savingOfflineId === currentTrack?.id}
        lyricsOpen={lyricsDockOpen}
        karaokeMode={karaokeMode}
        karaokeLoading={karaokeLoading}
        activeEngine={activeEngine}
        onClose={() => setNowPlayingModalOpen(false)}
        onTogglePlay={handleTogglePlay}
        onPrev={handlePrev}
        onNext={handleNext}
        onSeek={handleSeek}
        onVolumeChange={(v) => {
          setVolume(v);
          if (muted && v > 0) setMuted(false);
        }}
        onToggleMute={() => setMuted(!muted)}
        onToggleShuffle={handleToggleShuffle}
        onCycleRepeat={() =>
          setRepeatMode((prev) => (prev === 'off' ? 'playlist' : prev === 'playlist' ? 'one' : 'off'))
        }
        onQualityChange={handleQualityChange}
        onToggleOfflineSave={handleToggleOfflineSave}
        onOpenLyrics={() => {
          setNowPlayingModalOpen(false);
          setLyricsDockOpen(true);
          setLyricsExpanded(true);
        }}
        onOpenVideoClip={() => {
          if (currentTrack) {
            handleOpenVideoClip(currentTrack, queue);
          }
        }}
        onToggleKaraoke={handleToggleKaraoke}
        onAddToPlaylist={(trk) => setPlaylistModalTrack(trk)}
        onViewArtist={(artistName) => {
          setActiveTab('home');
          handleOpenArtistDiscography({
            artistName,
            genre: currentTrack?.genre || 'Musik',
            artworkUrl: currentTrack?.coverUrl,
          });
        }}
        isLiked={
          currentTrack
            ? likedTrackIdSet.has((currentTrack.id || '').replace(/[^a-zA-Z0-9_-]/g, '_')) ||
              likedTrackIdSet.has(currentTrack.id)
            : false
        }
        onToggleLike={(trk) => void handleToggleLikeTrack(trk)}
        contextListMode={nowPlayingContextList.mode}
        contextListTitle={nowPlayingContextList.title}
        contextListSubtitle={nowPlayingContextList.subtitle}
        contextTracks={nowPlayingContextList.tracks}
        onSelectContextTrack={(trk, list) => handlePlayTrack(trk, list, 'on_demand')}
      />

      {/* Video Clip Theater Modal */}
      <VideoClipModal
        open={videoClipOpen}
        track={
          videoClipTrack && currentTrack && currentTrack.id === videoClipTrack.id
            ? currentTrack
            : videoClipTrack
        }
        initialStartSec={videoClipStartSec}
        candidates={videoClipCandidates}
        activeCandidateIndex={videoClipCandidateIdx}
        loading={videoClipLoading}
        error={videoClipError}
        isLiked={
          videoClipTrack
            ? likedTrackIdSet.has((videoClipTrack.id || '').replace(/[^a-zA-Z0-9_-]/g, '_')) ||
              likedTrackIdSet.has(videoClipTrack.id)
            : false
        }
        onClose={(resumeSec) => void handleCloseVideoClip(resumeSec)}
        onSelectCandidate={(idx) => setVideoClipCandidateIdx(idx)}
        onCandidateError={(failedId) => void handleVideoClipCandidateError(failedId)}
        onRetry={() => {
          if (videoClipTrack) {
            delete resolvedVideoClipCacheRef.current[videoClipTrack.id];
            void loadVideoClipForTrack(videoClipTrack, videoClipStartSec);
          }
        }}
        onPrevTrack={handleVideoClipPrev}
        onNextTrack={handleVideoClipNext}
        onToggleLike={(trk) => void handleToggleLikeTrack(trk)}
        onOpenLyrics={() => {
          setLyricsDockOpen(true);
          setLyricsExpanded(true);
        }}
      />

      {/* Per-Account Profile & Personalization Modal */}
      <AccountProfileModal
        open={accountModalOpen}
        user={user}
        favoriteGenres={favoriteGenres}
        preferredMood={preferredMood}
        preferredVibeSource={preferredVibeSource}
        preferredQuality={quality}
        likedCount={likedTracks.length}
        historyCount={listeningHistory.length}
        ownedPlaylistsCount={playlists.filter((p) => p.ownerId === user?.uid).length}
        aiTracksCount={savedAiTracks.length}
        offlineCount={offlineTracks.length}
        saving={savingAccountPrefs}
        appVersion={appVersion}
        appBuildId={appBuildId}
        checkingUpdate={checkingAppUpdate}
        pendingUpdate={pendingAppUpdate}
        applyingUpdate={applyingAppUpdate}
        onApplyUpdate={() => void applyUpdate()}
        onCheckForUpdates={() => {
          void checkForUpdates(true).then((status) => {
            if (status === 'up_to_date') {
              showToast(`Aplikasi sudah versi terbaru (v${appVersion}).`);
            } else if (status === 'error') {
              showToast('Gagal memeriksa pembaruan. Coba lagi.');
            }
          });
        }}
        onClose={() => setAccountModalOpen(false)}
        onSavePersonalization={handleSaveAccountPersonalization}
        onSwitchAccount={() => {
          setAccountModalOpen(false);
          void handleGoogleSignIn();
        }}
        onSignOut={() => {
          setAccountModalOpen(false);
          void signOutUser();
          showToast('Anda telah keluar dari akun Google.');
        }}
      />

    </div>
  );
}
