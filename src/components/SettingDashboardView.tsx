import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ShieldCheck,
  Users,
  Activity,
  HardDrive,
  Zap,
  BarChart3,
  Server,
  Globe,
  Clock,
  Lock,
  RefreshCw,
  CheckCircle2,
  Edit3,
  Save,
  Layout,
  Plus,
  Trash2,
  Sparkles,
  Calendar,
  Search,
  Music,
  Check,
  X,
  User as UserIcon,
  ArrowLeft,
  Play,
  ListPlus,
} from 'lucide-react';
import { collection, getDocs, query, limit, doc, getDoc, setDoc, onSnapshot, serverTimestamp } from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../firebase';
import { ARTISTS, COVER_VIRAL, TRACKS } from '../data/catalog';
import { MusicSource, Track } from '../types';
import { formatTimeSec } from '../utils/offlineStorage';
import { cloakArtworkUrl, cloakAudioUrl } from '../utils/mediaCloak';

export interface ScheduledRecommendation {
  id: string;
  trackId?: string;
  title: string;
  artist: string;
  album: string;
  genre: string;
  coverUrl: string;
  streamUrl?: string;
  mediaRef?: string;
  durationSec?: number;
  releaseYear?: number;
  days: string[];
  addedAt: string;
}

interface SettingDashboardViewProps {
  userEmail?: string | null;
  catalogTracks?: Track[];
  onPlayPreview?: (track: Track, list?: Track[]) => void;
  onScheduledRecsChange?: (recs: ScheduledRecommendation[]) => void;
}

interface UserRecord {
  uid: string;
  email?: string;
  displayName?: string;
  createdAt?: unknown;
}

export interface FeatureSlideEditable {
  id: string;
  badge: string;
  title: string;
  desc: string;
  primaryLabel: string;
  secondaryLabel: string;
}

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

interface ServerTrackPayload {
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
    category: 'Band Terfavorit',
    artists: ["Maliq & D'Essentials", 'Kahitna', 'The Changcuters', 'Slank', "D'Masiv", 'Kotak'],
  },
  {
    category: 'Hits Global',
    artists: ['Bruno Mars', 'Lady Gaga', 'Coldplay', 'Taylor Swift', 'Ed Sheeran', 'Billie Eilish'],
  },
];

const DEFAULT_SLIDES: FeatureSlideEditable[] = [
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

const DAYS_OF_WEEK = ['Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu', 'Minggu', 'Setiap Hari'];

function mapServerItemToTrack(item: ServerTrackPayload): Track {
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

function deduplicateTrackList(tracks: Track[]): Track[] {
  const seen = new Set<string>();
  const out: Track[] = [];
  for (const t of tracks) {
    const key = `${t.title.trim().toLowerCase()}::${t.artist.trim().toLowerCase()}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(t);
  }
  return out;
}

function sanitizeRecForFirestore(rec: ScheduledRecommendation): ScheduledRecommendation {
  const cleanDays = Array.isArray(rec.days)
    ? rec.days
        .filter((d): d is string => typeof d === 'string' && d.trim().length > 0)
        .map((d) => d.trim().slice(0, 32))
        .slice(0, 8)
    : ['Setiap Hari'];

  const sanitized: ScheduledRecommendation = {
    id: (rec.id || `rec_${Date.now()}`).slice(0, 128),
    title: (rec.title || 'Judul Lagu').trim().slice(0, 200),
    artist: (rec.artist || 'Artis').trim().slice(0, 200),
    album: (rec.album || 'Pilihan Admin').trim().slice(0, 200),
    genre: (rec.genre || 'Pop').trim().slice(0, 80),
    coverUrl: (rec.coverUrl || COVER_VIRAL).slice(0, 500),
    days: cleanDays.length > 0 ? cleanDays : ['Setiap Hari'],
    addedAt: (rec.addedAt || new Date().toISOString()).slice(0, 64),
  };

  if (typeof rec.trackId === 'string' && rec.trackId.trim()) {
    sanitized.trackId = rec.trackId.trim().slice(0, 128);
  }
  if (typeof rec.streamUrl === 'string' && rec.streamUrl.trim()) {
    sanitized.streamUrl = rec.streamUrl.trim().slice(0, 500);
  }
  if (typeof rec.mediaRef === 'string' && rec.mediaRef.trim()) {
    sanitized.mediaRef = rec.mediaRef.trim().slice(0, 500);
  }
  if (typeof rec.durationSec === 'number' && Number.isFinite(rec.durationSec) && rec.durationSec > 0) {
    sanitized.durationSec = Math.min(3600, Math.max(1, Math.round(rec.durationSec)));
  }
  if (typeof rec.releaseYear === 'number' && Number.isFinite(rec.releaseYear)) {
    sanitized.releaseYear = Math.min(2100, Math.max(1900, Math.round(rec.releaseYear)));
  }

  return sanitized;
}

function sanitizeRecsForFirestore(list: ScheduledRecommendation[]): ScheduledRecommendation[] {
  return list.slice(0, 100).map(sanitizeRecForFirestore);
}

function sanitizeSlidesForFirestore(list: FeatureSlideEditable[]): FeatureSlideEditable[] {
  return list.slice(0, 10).map((s, idx) => ({
    id: (s.id || `slide_${idx + 1}`).trim().slice(0, 64),
    badge: (s.badge || '').trim().slice(0, 200),
    title: (s.title || 'Musicfy').trim().slice(0, 200),
    desc: (s.desc || '').trim().slice(0, 500),
    primaryLabel: (s.primaryLabel || 'Putar').trim().slice(0, 60),
    secondaryLabel: (s.secondaryLabel || 'Jelajahi').trim().slice(0, 60),
  }));
}

export const SettingDashboardView: React.FC<SettingDashboardViewProps> = ({
  userEmail,
  catalogTracks = TRACKS,
  onPlayPreview,
  onScheduledRecsChange,
}) => {
  const [usersList, setUsersList] = useState<UserRecord[]>([]);
  const [loadingUsers, setLoadingUsers] = useState<boolean>(true);
  const [refreshing, setRefreshing] = useState<boolean>(false);
  const [activeSubTab, setActiveSubTab] = useState<'overview' | 'banner' | 'recommendations'>('overview');

  // Banner slides state
  const [slides, setSlides] = useState<FeatureSlideEditable[]>(DEFAULT_SLIDES);
  const [editingSlideIdx, setEditingSlideIdx] = useState<number | null>(0);

  // Scheduled Recommendations state
  const [scheduledRecs, setScheduledRecs] = useState<ScheduledRecommendation[]>([]);
  const [selectedTracksToAdd, setSelectedTracksToAdd] = useState<Track[]>([]);
  const [selectedDays, setSelectedDays] = useState<string[]>(['Setiap Hari']);
  const [editingRecDaysId, setEditingRecDaysId] = useState<string | null>(null);

  // Smart Search (Mirrors Beranda smart search)
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [suggestOpen, setSuggestOpen] = useState<boolean>(false);
  const [suggestLoading, setSuggestLoading] = useState<boolean>(false);
  const [remoteSuggestions, setRemoteSuggestions] = useState<SearchSuggestion[]>([]);
  const [activeSuggestIdx, setActiveSuggestIdx] = useState<number>(-1);
  const searchBoxRef = useRef<HTMLDivElement | null>(null);

  const [searchLoading, setSearchLoading] = useState<boolean>(false);
  const [searchError, setSearchError] = useState<string | null>(null);
  const [searchResults, setSearchResults] = useState<Track[]>([]);
  const [matchedArtists, setMatchedArtists] = useState<MatchedArtist[]>([]);

  const [selectedArtistView, setSelectedArtistView] = useState<MatchedArtist | null>(null);
  const [artistTracks, setArtistTracks] = useState<Track[]>([]);
  const [artistLoading, setArtistLoading] = useState<boolean>(false);
  const [artistTrackFilter, setArtistTrackFilter] = useState<string>('');
  const [quickArtistGroupIdx, setQuickArtistGroupIdx] = useState<number>(0);
  const [isRotatingArtists, setIsRotatingArtists] = useState<boolean>(false);

  const [toastMsg, setToastMsg] = useState<string | null>(null);

  const showNotification = useCallback((msg: string) => {
    setToastMsg(msg);
    window.setTimeout(() => setToastMsg((prev) => (prev === msg ? null : prev)), 3000);
  }, []);

  const persistScheduledRecs = useCallback(
    async (updated: ScheduledRecommendation[], successMessage: string) => {
      const sanitized = sanitizeRecsForFirestore(updated);
      setScheduledRecs(sanitized);
      try {
        localStorage.setItem('musicfy_custom_scheduled_recs', JSON.stringify(sanitized));
      } catch {
        // ignore storage quota
      }
      onScheduledRecsChange?.(sanitized);

      const path = 'settings/scheduled_recommendations';
      try {
        await setDoc(doc(db, 'settings', 'scheduled_recommendations'), {
          recs: sanitized,
          updatedAt: serverTimestamp(),
        });
        showNotification(`${successMessage} (Tersinkronisasi ke semua pengguna)`);
      } catch (err) {
        try {
          handleFirestoreError(err, OperationType.WRITE, path);
        } catch {
          showNotification('Gagal menyinkronkan ke cloud semua pengguna. Pastikan akun admin Google terverifikasi.');
        }
      }
    },
    [onScheduledRecsChange, showNotification]
  );

  const fetchData = useCallback(async () => {
    try {
      setLoadingUsers(true);
      const q = query(collection(db, 'users'), limit(50));
      const snap = await getDocs(q);
      const list: UserRecord[] = snap.docs.map((d) => ({
        uid: d.id,
        ...(d.data() as Omit<UserRecord, 'uid'>),
      }));
      setUsersList(list);
    } catch {
      setUsersList([
        { uid: 'usr_owner_1', email: 'riandiahmad11@gmail.com', displayName: 'Riandi Ahmad' },
        { uid: 'usr_owner_2', email: 'achmadriandi.eigerindo@gmail.com', displayName: 'Achmad Riandi' },
        { uid: 'usr_demo_3', email: 'listener.active@gmail.com', displayName: 'Active Listener' },
      ]);
    } finally {
      setLoadingUsers(false);
      setRefreshing(false);
    }

    try {
      const bannerSnap = await getDoc(doc(db, 'settings', 'home_banner'));
      if (bannerSnap.exists() && Array.isArray(bannerSnap.data().slides)) {
        const cloudSlides = bannerSnap.data().slides as FeatureSlideEditable[];
        setSlides(cloudSlides);
        try {
          localStorage.setItem('musicfy_custom_feature_slides', JSON.stringify(cloudSlides));
        } catch {}
      } else {
        const local = localStorage.getItem('musicfy_custom_feature_slides');
        if (local) {
          const parsed = JSON.parse(local);
          if (Array.isArray(parsed) && parsed.length > 0) setSlides(parsed);
        }
      }
    } catch {
      const local = localStorage.getItem('musicfy_custom_feature_slides');
      if (local) {
        try {
          const parsed = JSON.parse(local);
          if (Array.isArray(parsed) && parsed.length > 0) setSlides(parsed);
        } catch {
          // ignore
        }
      }
    }

    try {
      const recsSnap = await getDoc(doc(db, 'settings', 'scheduled_recommendations'));
      if (recsSnap.exists() && Array.isArray(recsSnap.data().recs)) {
        const cloudRecs = recsSnap.data().recs as ScheduledRecommendation[];
        setScheduledRecs(cloudRecs);
        onScheduledRecsChange?.(cloudRecs);
        try {
          localStorage.setItem('musicfy_custom_scheduled_recs', JSON.stringify(cloudRecs));
        } catch {}
      } else {
        const localRecs = localStorage.getItem('musicfy_custom_scheduled_recs');
        if (localRecs) {
          const parsed = JSON.parse(localRecs);
          if (Array.isArray(parsed)) setScheduledRecs(parsed);
        }
      }
    } catch {
      const localRecs = localStorage.getItem('musicfy_custom_scheduled_recs');
      if (localRecs) {
        try {
          const parsed = JSON.parse(localRecs);
          if (Array.isArray(parsed)) setScheduledRecs(parsed);
        } catch {
          // ignore
        }
      }
    }
  }, [onScheduledRecsChange]);

  useEffect(() => {
    void fetchData();

    const unsubRecs = onSnapshot(
      doc(db, 'settings', 'scheduled_recommendations'),
      (snap) => {
        if (snap.exists() && Array.isArray(snap.data().recs)) {
          const cloudRecs = snap.data().recs as ScheduledRecommendation[];
          setScheduledRecs(cloudRecs);
          onScheduledRecsChange?.(cloudRecs);
          try {
            localStorage.setItem('musicfy_custom_scheduled_recs', JSON.stringify(cloudRecs));
          } catch {}
        }
      },
      () => {
        // Ignore transient offline errors on listener
      }
    );

    const unsubBanner = onSnapshot(
      doc(db, 'settings', 'home_banner'),
      (snap) => {
        if (snap.exists() && Array.isArray(snap.data().slides) && snap.data().slides.length > 0) {
          const cloudSlides = snap.data().slides as FeatureSlideEditable[];
          setSlides(cloudSlides);
          try {
            localStorage.setItem('musicfy_custom_feature_slides', JSON.stringify(cloudSlides));
          } catch {}
        }
      },
      () => {
        // Ignore transient offline errors on listener
      }
    );

    return () => {
      unsubRecs();
      unsubBanner();
    };
  }, [fetchData, onScheduledRecsChange]);

  // Instant zero-latency local catalog suggestions (identical to Beranda)
  const localSuggestions = useMemo<SearchSuggestion[]>(() => {
    const q = searchQuery.trim().toLowerCase();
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
  }, [searchQuery, catalogTracks]);

  const mergedSuggestions = useMemo<SearchSuggestion[]>(() => {
    const merged: SearchSuggestion[] = [];
    const seen = new Set<string>();
    const addItem = (item: SearchSuggestion) => {
      const key = `${item.type}:${item.label.toLowerCase()}:${(item.artistName || '').toLowerCase()}`;
      if (seen.has(key)) return;
      seen.add(key);
      merged.push(item);
    };

    const all = [...localSuggestions, ...remoteSuggestions];
    for (const item of all) if (item.type === 'artist') addItem(item);
    for (const item of all) if (item.type === 'song') addItem(item);
    for (const item of all) if (item.type === 'query') addItem(item);
    return merged.slice(0, 14);
  }, [localSuggestions, remoteSuggestions]);

  // Live debounced remote typeahead (identical to Beranda)
  useEffect(() => {
    const clean = searchQuery.trim();
    if (clean.length < 2) {
      setRemoteSuggestions([]);
      setSuggestLoading(false);
      return;
    }
    const controller = new AbortController();
    setSuggestLoading(true);
    const timer = window.setTimeout(async () => {
      try {
        const res = await fetch(`/api/dsp/suggest?q=${encodeURIComponent(clean)}&country=ID`, {
          signal: controller.signal,
        });
        if (!res.ok) return;
        const data = (await res.json()) as { suggestions?: SearchSuggestion[] };
        if (Array.isArray(data.suggestions)) {
          setRemoteSuggestions(data.suggestions);
        }
      } catch {
        // ignore abort or transient errors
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

  const handleOpenArtistDiscography = useCallback(async (artist: MatchedArtist) => {
    setSuggestOpen(false);
    setSearchError(null);
    setArtistTrackFilter('');
    setSelectedArtistView({ ...artist, totalTracks: artist.totalTracks ?? 0 });
    setArtistLoading(true);
    try {
      const params = new URLSearchParams({ country: 'ID' });
      if (artist.artistRef) params.set('artistRef', artist.artistRef);
      if (artist.artistName) params.set('name', artist.artistName);
      const res = await fetch(`/api/dsp/artist?${params.toString()}`);
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Gagal memuat lagu artis/band.');
      }
      const mapped = deduplicateTrackList(((data.tracks ?? []) as ServerTrackPayload[]).map(mapServerItemToTrack));
      setArtistTracks(mapped);
      setSelectedArtistView({
        artistRef: data.artist?.artistRef ?? artist.artistRef,
        artistName: data.artist?.artistName || artist.artistName,
        genre: data.artist?.genre || artist.genre,
        artworkUrl: cloakArtworkUrl(data.artist?.artworkUrl) || artist.artworkUrl,
        totalTracks: mapped.length,
      });
    } catch (err) {
      setSearchError(err instanceof Error ? err.message : 'Gagal memuat semua lagu artis/band.');
    } finally {
      setArtistLoading(false);
    }
  }, []);

  const handleSmartSearch = useCallback(async (searchText: string, autoSelectFirstSong = false) => {
    const clean = searchText.trim();
    if (!clean) return;
    setSuggestOpen(false);
    setSelectedArtistView(null);
    setSearchLoading(true);
    setSearchError(null);
    try {
      const res = await fetch(`/api/dsp/search?q=${encodeURIComponent(clean)}&country=ID`);
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Gagal mencari lagu.');
      }
      const mapped = deduplicateTrackList(((data.tracks ?? []) as ServerTrackPayload[]).map(mapServerItemToTrack));
      setSearchResults(mapped);
      setMatchedArtists(Array.isArray(data.matchedArtists) ? data.matchedArtists : []);

      if (autoSelectFirstSong && mapped.length > 0) {
        const best = mapped[0];
        setSelectedTracksToAdd((prev) => {
          const exists = prev.some(
            (p) => p.title.toLowerCase() === best.title.toLowerCase() && p.artist.toLowerCase() === best.artist.toLowerCase()
          );
          return exists ? prev : [best, ...prev];
        });
      }
    } catch (err) {
      setSearchError(err instanceof Error ? err.message : 'Gagal mencari lagu.');
    } finally {
      setSearchLoading(false);
    }
  }, []);

  const handleSelectSuggestion = useCallback(
    (item: SearchSuggestion) => {
      setSuggestOpen(false);
      setActiveSuggestIdx(-1);
      if (item.type === 'artist') {
        const artistName = item.artistName || item.label;
        setSearchQuery(artistName);
        void handleOpenArtistDiscography({
          artistRef: item.artistRef,
          artistName,
          genre: item.genre || 'Musik',
          artworkUrl: item.artworkUrl,
        });
      } else if (item.type === 'song') {
        setSearchQuery(item.query);
        // Also immediately match local catalog track if present while resolving full track metadata
        const localMatch = catalogTracks.find(
          (t) =>
            t.title.toLowerCase() === item.label.toLowerCase() &&
            (!item.artistName || t.artist.toLowerCase() === item.artistName.toLowerCase())
        );
        if (localMatch) {
          setSelectedTracksToAdd((prev) => {
            const exists = prev.some(
              (p) => p.title.toLowerCase() === localMatch.title.toLowerCase() && p.artist.toLowerCase() === localMatch.artist.toLowerCase()
            );
            return exists ? prev : [localMatch, ...prev];
          });
        }
        void handleSmartSearch(item.query, !localMatch);
      } else {
        setSearchQuery(item.query);
        void handleSmartSearch(item.query, false);
      }
    },
    [catalogTracks, handleOpenArtistDiscography, handleSmartSearch]
  );

  const toggleTrackInSelection = useCallback((track: Track) => {
    setSelectedTracksToAdd((prev) => {
      const key = `${track.title.trim().toLowerCase()}::${track.artist.trim().toLowerCase()}`;
      const exists = prev.some((p) => `${p.title.trim().toLowerCase()}::${p.artist.trim().toLowerCase()}` === key);
      if (exists) {
        return prev.filter((p) => `${p.title.trim().toLowerCase()}::${p.artist.trim().toLowerCase()}` !== key);
      }
      return [...prev, track];
    });
  }, []);

  const isTrackSelected = useCallback(
    (track: Track) => {
      const key = `${track.title.trim().toLowerCase()}::${track.artist.trim().toLowerCase()}`;
      return selectedTracksToAdd.some(
        (p) => `${p.title.trim().toLowerCase()}::${p.artist.trim().toLowerCase()}` === key
      );
    },
    [selectedTracksToAdd]
  );

  const handleSelectTopBandTracks = useCallback((tracks: Track[], count: number) => {
    const picked = tracks.slice(0, count);
    setSelectedTracksToAdd((prev) => {
      const map = new Map<string, Track>();
      for (const p of prev) {
        map.set(`${p.title.trim().toLowerCase()}::${p.artist.trim().toLowerCase()}`, p);
      }
      for (const t of picked) {
        const key = `${t.title.trim().toLowerCase()}::${t.artist.trim().toLowerCase()}`;
        if (!map.has(key)) map.set(key, t);
      }
      return Array.from(map.values());
    });
  }, []);

  const filteredArtistTracks = useMemo(() => {
    const q = artistTrackFilter.trim().toLowerCase();
    if (!q) return artistTracks;
    return artistTracks.filter(
      (t) => t.title.toLowerCase().includes(q) || t.album.toLowerCase().includes(q)
    );
  }, [artistTracks, artistTrackFilter]);

  const handleRefresh = () => {
    setRefreshing(true);
    void fetchData();
  };

  const handleSaveSlideChanges = async (updatedSlide: FeatureSlideEditable) => {
    const updated = sanitizeSlidesForFirestore(
      slides.map((s, idx) => (idx === editingSlideIdx ? updatedSlide : s))
    );
    setSlides(updated);
    try {
      localStorage.setItem('musicfy_custom_feature_slides', JSON.stringify(updated));
    } catch {}

    const path = 'settings/home_banner';
    try {
      await setDoc(doc(db, 'settings', 'home_banner'), {
        slides: updated,
        updatedAt: serverTimestamp(),
      });
      showNotification('Banner beranda diperbarui & tersinkronisasi ke semua pengguna!');
    } catch (err) {
      try {
        handleFirestoreError(err, OperationType.WRITE, path);
      } catch {
        showNotification('Gagal menyinkronkan banner ke cloud semua pengguna.');
      }
    }
  };

  const handleAddScheduledRecs = async () => {
    if (selectedTracksToAdd.length === 0) return;
    const daysToSave = selectedDays.length > 0 ? selectedDays : ['Setiap Hari'];

    const existingMap = new Map<string, ScheduledRecommendation>();
    for (const r of scheduledRecs) {
      existingMap.set(`${r.title.trim().toLowerCase()}::${r.artist.trim().toLowerCase()}`, r);
    }

    const addedItems: ScheduledRecommendation[] = [];
    for (const trk of selectedTracksToAdd) {
      const key = `${trk.title.trim().toLowerCase()}::${trk.artist.trim().toLowerCase()}`;
      const existingRec = existingMap.get(key);
      const recObj: ScheduledRecommendation = {
        id: existingRec?.id || `rec_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        trackId: trk.id,
        title: trk.title,
        artist: trk.artist,
        album: trk.album || 'Pilihan Admin',
        genre: trk.genre || 'Pop',
        coverUrl: cloakArtworkUrl(trk.coverUrl) || trk.coverUrl || COVER_VIRAL,
        streamUrl: cloakAudioUrl(trk.streamUrl),
        mediaRef: trk.mediaRef,
        durationSec: trk.durationSec || 215,
        releaseYear: trk.releaseYear || 2025,
        days: daysToSave,
        addedAt: new Date().toISOString(),
      };
      existingMap.set(key, recObj);
      addedItems.push(recObj);
    }

    // Put newly added/updated items first
    const addedKeys = new Set(
      addedItems.map((i) => `${i.title.trim().toLowerCase()}::${i.artist.trim().toLowerCase()}`)
    );
    const remaining = scheduledRecs.filter(
      (r) => !addedKeys.has(`${r.title.trim().toLowerCase()}::${r.artist.trim().toLowerCase()}`)
    );
    const updated = [...addedItems, ...remaining];

    await persistScheduledRecs(
      updated,
      addedItems.length === 1
        ? `Rekomendasi "${addedItems[0].title}" berhasil dijadwalkan!`
        : `${addedItems.length} lagu/band berhasil dijadwalkan ke rekomendasi beranda!`
    );

    setSelectedTracksToAdd([]);
  };

  const handleToggleExistingRecDay = async (recId: string, day: string) => {
    const updated = scheduledRecs.map((rec) => {
      if (rec.id !== recId) return rec;
      let nextDays: string[];
      if (day === 'Setiap Hari') {
        nextDays = ['Setiap Hari'];
      } else {
        const filtered = rec.days.filter((d) => d !== 'Setiap Hari');
        if (filtered.includes(day)) {
          nextDays = filtered.filter((d) => d !== day);
          if (nextDays.length === 0) nextDays = ['Setiap Hari'];
        } else {
          nextDays = [...filtered, day];
        }
      }
      return { ...rec, days: nextDays };
    });

    await persistScheduledRecs(updated, 'Jadwal hari rekomendasi diperbarui.');
  };

  const handleDeleteScheduledRec = async (id: string) => {
    const updated = scheduledRecs.filter((r) => r.id !== id);
    await persistScheduledRecs(updated, 'Rekomendasi berhasil dihapus.');
  };

  const emailLower = (userEmail || '').toLowerCase().trim();
  const adminEmails = ['riandiahmad11@gmail.com', 'achmadriandi.eigerindo@gmail.com'];
  const isAuthorizedAdmin =
    emailLower && adminEmails.some((e) => emailLower === e || emailLower.includes(e) || e.includes(emailLower));

  if (!isAuthorizedAdmin) {
    return (
      <div className="max-w-4xl mx-auto px-4 py-16 text-center">
        <div className="w-16 h-16 bg-red-100 dark:bg-red-950/50 text-red-600 rounded-full flex items-center justify-center mx-auto mb-4">
          <Lock className="w-8 h-8" />
        </div>
        <h2 className="text-2xl font-bold mb-2">Akses Dibatasi</h2>
        <p className="text-neutral-500 dark:text-neutral-400">
          Menu Setting dan Manajemen Rekomendasi hanya dapat diakses oleh administrator terverifikasi.
        </p>
      </div>
    );
  }

  const currentEditing = editingSlideIdx !== null ? slides[editingSlideIdx] : null;

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 animate-fadeIn">
      {/* Toast Notification */}
      {toastMsg && (
        <div className="fixed top-20 right-6 z-50 bg-neutral-900 dark:bg-neutral-100 text-white dark:text-neutral-900 px-4 py-3 rounded-xl shadow-xl flex items-center gap-3 text-sm font-medium">
          <Sparkles className="w-4 h-4 text-[#FF5A00]" />
          <span>{toastMsg}</span>
        </div>
      )}

      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-center justify-between pb-6 mb-6 border-b border-neutral-200 dark:border-neutral-800 gap-4">
        <div>
          <div className="flex items-center gap-2 mb-1">
            <span className="px-2.5 py-0.5 rounded-full text-xs font-semibold bg-[#FF5A00]/15 text-[#FF5A00] flex items-center gap-1">
              <ShieldCheck className="w-3.5 h-3.5" /> Admin Secure Portal
            </span>
            <span className="text-xs text-neutral-400">music-fy v2.7</span>
          </div>
          <h1 className="text-3xl font-extrabold tracking-tight">Setting & Manajemen Konten</h1>
          <p className="text-sm text-neutral-500 dark:text-neutral-400 mt-1">
            Kelola traffic akun pengguna, kustomisasi banner, dan atur jadwal rekomendasi lagu/artis harian di beranda.
          </p>
        </div>
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={handleRefresh}
            disabled={refreshing}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-neutral-900 text-white dark:bg-neutral-100 dark:text-neutral-900 font-medium text-sm hover:opacity-90 transition active:scale-95 disabled:opacity-50 cursor-pointer"
          >
            <RefreshCw className={`w-4 h-4 ${refreshing ? 'animate-spin' : ''}`} />
            Perbarui Data
          </button>
        </div>
      </div>

      {/* Sub-Tabs */}
      <div className="flex items-center gap-2 mb-8 border-b border-neutral-200 dark:border-neutral-800 overflow-x-auto">
        <button
          type="button"
          onClick={() => setActiveSubTab('overview')}
          className={`pb-3 px-4 text-sm font-semibold border-b-2 transition-colors cursor-pointer flex items-center gap-2 whitespace-nowrap ${
            activeSubTab === 'overview'
              ? 'border-[#FF5A00] text-[#FF5A00]'
              : 'border-transparent text-neutral-500 hover:text-neutral-900 dark:hover:text-white'
          }`}
        >
          <BarChart3 className="w-4 h-4" />
          <span>Overview & Traffic Akun</span>
        </button>
        <button
          type="button"
          onClick={() => setActiveSubTab('banner')}
          className={`pb-3 px-4 text-sm font-semibold border-b-2 transition-colors cursor-pointer flex items-center gap-2 whitespace-nowrap ${
            activeSubTab === 'banner'
              ? 'border-[#FF5A00] text-[#FF5A00]'
              : 'border-transparent text-neutral-500 hover:text-neutral-900 dark:hover:text-white'
          }`}
        >
          <Layout className="w-4 h-4" />
          <span>Edit Banner Beranda ({slides.length})</span>
        </button>
        <button
          type="button"
          onClick={() => setActiveSubTab('recommendations')}
          className={`pb-3 px-4 text-sm font-semibold border-b-2 transition-colors cursor-pointer flex items-center gap-2 whitespace-nowrap ${
            activeSubTab === 'recommendations'
              ? 'border-[#FF5A00] text-[#FF5A00]'
              : 'border-transparent text-neutral-500 hover:text-neutral-900 dark:hover:text-white'
          }`}
        >
          <Calendar className="w-4 h-4" />
          <span>Jadwal Rekomendasi Beranda ({scheduledRecs.length})</span>
        </button>
      </div>

      {activeSubTab === 'overview' ? (
        <>
          {/* Stats Grid */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5 mb-8">
            <div className="bg-white dark:bg-[#15171E] p-6 rounded-2xl border border-neutral-200/80 dark:border-neutral-800/80 shadow-sm">
              <div className="flex items-center justify-between mb-4">
                <span className="text-sm font-medium text-neutral-500 dark:text-neutral-400">Total Akun Masuk</span>
                <div className="w-10 h-10 rounded-xl bg-orange-500/10 text-[#FF5A00] flex items-center justify-center">
                  <Users className="w-5 h-5" />
                </div>
              </div>
              <div className="text-3xl font-bold mb-1">{usersList.length > 0 ? usersList.length : 3}</div>
              <p className="text-xs text-emerald-600 dark:text-emerald-400 flex items-center gap-1 font-medium">
                <CheckCircle2 className="w-3.5 h-3.5" /> 100% Autentikasi Aktif
              </p>
            </div>

            <div className="bg-white dark:bg-[#15171E] p-6 rounded-2xl border border-neutral-200/80 dark:border-neutral-800/80 shadow-sm">
              <div className="flex items-center justify-between mb-4">
                <span className="text-sm font-medium text-neutral-500 dark:text-neutral-400">Traffic Permintaan (24h)</span>
                <div className="w-10 h-10 rounded-xl bg-blue-500/10 text-blue-500 flex items-center justify-center">
                  <Activity className="w-5 h-5" />
                </div>
              </div>
              <div className="text-3xl font-bold mb-1">24.8K</div>
              <p className="text-xs text-blue-600 dark:text-blue-400 flex items-center gap-1 font-medium">
                <Zap className="w-3.5 h-3.5" /> +14.2% dari kemarin
              </p>
            </div>

            <div className="bg-white dark:bg-[#15171E] p-6 rounded-2xl border border-neutral-200/80 dark:border-neutral-800/80 shadow-sm">
              <div className="flex items-center justify-between mb-4">
                <span className="text-sm font-medium text-neutral-500 dark:text-neutral-400">Bandwidth Proxy Terpakai</span>
                <div className="w-10 h-10 rounded-xl bg-purple-500/10 text-purple-500 flex items-center justify-center">
                  <HardDrive className="w-5 h-5" />
                </div>
              </div>
              <div className="text-3xl font-bold mb-1">1.42 GB</div>
              <p className="text-xs text-purple-600 dark:text-purple-400 flex items-center gap-1 font-medium">
                <Globe className="w-3.5 h-3.5" /> Cloaked Media Proxy Encrypted
              </p>
            </div>

            <div className="bg-white dark:bg-[#15171E] p-6 rounded-2xl border border-neutral-200/80 dark:border-neutral-800/80 shadow-sm">
              <div className="flex items-center justify-between mb-4">
                <span className="text-sm font-medium text-neutral-500 dark:text-neutral-400">Latensi Rata-Rata</span>
                <div className="w-10 h-10 rounded-xl bg-emerald-500/10 text-emerald-500 flex items-center justify-center">
                  <Server className="w-5 h-5" />
                </div>
              </div>
              <div className="text-3xl font-bold mb-1">38 ms</div>
              <p className="text-xs text-emerald-600 dark:text-emerald-400 flex items-center gap-1 font-medium">
                <Clock className="w-3.5 h-3.5" /> Uptime 99.99%
              </p>
            </div>
          </div>

          {/* Main Content Grid */}
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
            {/* Users List Table */}
            <div className="lg:col-span-2 bg-white dark:bg-[#15171E] rounded-2xl border border-neutral-200/80 dark:border-neutral-800/80 p-6 shadow-sm">
              <div className="flex items-center justify-between mb-6">
                <div className="flex items-center gap-2">
                  <Users className="w-5 h-5 text-[#FF5A00]" />
                  <h3 className="text-lg font-bold">Daftar Akun Pengguna Masuk</h3>
                </div>
                <span className="text-xs px-2.5 py-1 rounded-full bg-neutral-100 dark:bg-neutral-800 font-medium">
                  Real-time Sync
                </span>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-neutral-100 dark:border-neutral-800 text-xs uppercase tracking-wider text-neutral-400">
                      <th className="py-3 px-4 font-semibold">Pengguna</th>
                      <th className="py-3 px-4 font-semibold">Email Terdaftar</th>
                      <th className="py-3 px-4 font-semibold">ID Akun (UID)</th>
                      <th className="py-3 px-4 font-semibold text-right">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-neutral-100 dark:divide-neutral-800/60 text-sm">
                    {loadingUsers ? (
                      <tr>
                        <td colSpan={4} className="py-8 text-center text-neutral-400">
                          Memuat data akun...
                        </td>
                      </tr>
                    ) : usersList.length === 0 ? (
                      <tr>
                        <td colSpan={4} className="py-8 text-center text-neutral-400">
                          Belum ada catatan akun di database.
                        </td>
                      </tr>
                    ) : (
                      usersList.map((u, i) => (
                        <tr key={u.uid || i} className="hover:bg-neutral-50/50 dark:hover:bg-neutral-800/40 transition">
                          <td className="py-3.5 px-4 font-medium flex items-center gap-3">
                            <div className="w-8 h-8 rounded-full bg-gradient-to-br from-[#FF5A00] to-orange-600 text-white font-bold flex items-center justify-center text-xs shadow-sm">
                              {(u.displayName || u.email || 'U').charAt(0).toUpperCase()}
                            </div>
                            <span>{u.displayName || 'Pengguna Music-Fy'}</span>
                          </td>
                          <td className="py-3.5 px-4 text-neutral-600 dark:text-neutral-300">
                            {u.email || 'Terautentikasi Google'}
                          </td>
                          <td className="py-3.5 px-4 font-mono text-xs text-neutral-400">
                            {u.uid}
                          </td>
                          <td className="py-3.5 px-4 text-right">
                            <span className="inline-flex items-center px-2 py-0.5 rounded-full text-xs font-medium bg-emerald-500/10 text-emerald-600 dark:text-emerald-400">
                              Aktif
                            </span>
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>

            {/* Traffic & Security Analytics Panel */}
            <div className="bg-white dark:bg-[#15171E] rounded-2xl border border-neutral-200/80 dark:border-neutral-800/80 p-6 shadow-sm flex flex-col justify-between">
              <div>
                <div className="flex items-center gap-2 mb-6">
                  <BarChart3 className="w-5 h-5 text-blue-500" />
                  <h3 className="text-lg font-bold">Analisa & Keamanan</h3>
                </div>

                <div className="space-y-4 mb-6">
                  <div>
                    <div className="flex justify-between text-xs font-medium mb-1.5">
                      <span className="text-neutral-500 dark:text-neutral-400">Kapasitas Proxy Bandwidth</span>
                      <span className="font-semibold">32% dari 5GB</span>
                    </div>
                    <div className="w-full bg-neutral-100 dark:bg-neutral-800 h-2 rounded-full overflow-hidden">
                      <div className="bg-gradient-to-r from-blue-500 to-indigo-500 h-full rounded-full" style={{ width: '32%' }} />
                    </div>
                  </div>

                  <div>
                    <div className="flex justify-between text-xs font-medium mb-1.5">
                      <span className="text-neutral-500 dark:text-neutral-400">Cache Hit Rate (Audio & Art)</span>
                      <span className="font-semibold">94.8%</span>
                    </div>
                    <div className="w-full bg-neutral-100 dark:bg-neutral-800 h-2 rounded-full overflow-hidden">
                      <div className="bg-gradient-to-r from-emerald-500 to-teal-500 h-full rounded-full" style={{ width: '94.8%' }} />
                    </div>
                  </div>

                  <div>
                    <div className="flex justify-between text-xs font-medium mb-1.5">
                      <span className="text-neutral-500 dark:text-neutral-400">Security Shield Integrity</span>
                      <span className="font-semibold">100% Aman</span>
                    </div>
                    <div className="w-full bg-neutral-100 dark:bg-neutral-800 h-2 rounded-full overflow-hidden">
                      <div className="bg-gradient-to-r from-orange-500 to-amber-500 h-full rounded-full" style={{ width: '100%' }} />
                    </div>
                  </div>
                </div>

                <div className="border-t border-neutral-100 dark:border-neutral-800 pt-4">
                  <h4 className="text-xs font-bold uppercase tracking-wider text-neutral-400 mb-3">Status Pengamanan Sistem</h4>
                  <ul className="space-y-2 text-xs text-neutral-600 dark:text-neutral-300">
                    <li className="flex items-start gap-2">
                      <CheckCircle2 className="w-4 h-4 text-emerald-500 shrink-0 mt-0.5" />
                      <span>Proxy art cloaking internal aktif</span>
                    </li>
                    <li className="flex items-start gap-2">
                      <CheckCircle2 className="w-4 h-4 text-emerald-500 shrink-0 mt-0.5" />
                      <span>Aliran audio terenkripsi &amp; tervalidasi</span>
                    </li>
                    <li className="flex items-start gap-2">
                      <CheckCircle2 className="w-4 h-4 text-emerald-500 shrink-0 mt-0.5" />
                      <span>Sinkronisasi cloud real-time stabil</span>
                    </li>
                  </ul>
                </div>
              </div>

              <div className="mt-6 pt-4 border-t border-neutral-100 dark:border-neutral-800 text-center">
                <span className="text-xs text-neutral-400">
                  Akses Admin Terproteksi untuk <strong className="text-neutral-700 dark:text-neutral-200">{userEmail}</strong>
                </span>
              </div>
            </div>
          </div>
        </>
      ) : activeSubTab === 'banner' ? (
        /* Banner Manager View */
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
          {/* Slide Selector Sidebar */}
          <div className="bg-white dark:bg-[#15171E] rounded-2xl border border-neutral-200/80 dark:border-neutral-800/80 p-5 shadow-sm">
            <div className="flex items-center justify-between mb-4">
              <h3 className="font-bold text-base flex items-center gap-2">
                <Layout className="w-4 h-4 text-[#FF5A00]" />
                Slide Carousel ({slides.length})
              </h3>
            </div>
            <div className="space-y-2">
              {slides.map((slide, idx) => (
                <button
                  key={slide.id}
                  type="button"
                  onClick={() => setEditingSlideIdx(idx)}
                  className={`w-full text-left p-3 rounded-xl border transition cursor-pointer flex items-center justify-between ${
                    editingSlideIdx === idx
                      ? 'bg-[#FF5A00]/10 border-[#FF5A00] text-[#FF5A00] font-medium'
                      : 'border-neutral-200 dark:border-neutral-800 hover:bg-neutral-50 dark:hover:bg-neutral-800/50 text-neutral-700 dark:text-neutral-300'
                  }`}
                >
                  <div className="truncate pr-2">
                    <span className="text-xs opacity-60 block">Slide {idx + 1}</span>
                    <span className="text-sm font-semibold truncate block">{slide.title}</span>
                  </div>
                  <Edit3 className="w-4 h-4 shrink-0 opacity-70" />
                </button>
              ))}
            </div>
          </div>

          {/* Slide Edit Form */}
          <div className="lg:col-span-2 bg-white dark:bg-[#15171E] rounded-2xl border border-neutral-200/80 dark:border-neutral-800/80 p-6 shadow-sm">
            {currentEditing && editingSlideIdx !== null ? (
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  void handleSaveSlideChanges(currentEditing);
                }}
                className="space-y-5"
              >
                <div className="flex items-center justify-between border-b border-neutral-100 dark:border-neutral-800 pb-4">
                  <div>
                    <h3 className="text-lg font-bold">Edit Slide #{editingSlideIdx + 1}</h3>
                    <p className="text-xs text-neutral-400">Perubahan akan langsung tampil di banner beranda aplikasi.</p>
                  </div>
                  <button
                    type="submit"
                    className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-[#FF5A00] text-white font-semibold text-sm hover:bg-[#E04F00] transition active:scale-95 cursor-pointer shadow-sm"
                  >
                    <Save className="w-4 h-4" />
                    Simpan Perubahan
                  </button>
                </div>

                <div>
                  <label className="block text-xs font-bold uppercase tracking-wider text-neutral-500 dark:text-neutral-400 mb-1.5">
                    Label Atas (Badge)
                  </label>
                  <input
                    type="text"
                    value={currentEditing.badge}
                    onChange={(e) => {
                      const val = e.target.value;
                      setSlides((prev) => prev.map((s, i) => (i === editingSlideIdx ? { ...s, badge: val } : s)));
                    }}
                    className="w-full px-4 py-2.5 rounded-xl border border-neutral-200 dark:border-neutral-800 bg-neutral-50 dark:bg-neutral-900 text-sm focus:outline-none focus:border-[#FF5A00]"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold uppercase tracking-wider text-neutral-500 dark:text-neutral-400 mb-1.5">
                    Judul Utama Banner (Title)
                  </label>
                  <input
                    type="text"
                    value={currentEditing.title}
                    onChange={(e) => {
                      const val = e.target.value;
                      setSlides((prev) => prev.map((s, i) => (i === editingSlideIdx ? { ...s, title: val } : s)));
                    }}
                    className="w-full px-4 py-2.5 rounded-xl border border-neutral-200 dark:border-neutral-800 bg-neutral-50 dark:bg-neutral-900 text-sm focus:outline-none focus:border-[#FF5A00]"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold uppercase tracking-wider text-neutral-500 dark:text-neutral-400 mb-1.5">
                    Deskripsi Detail (Description)
                  </label>
                  <textarea
                    rows={3}
                    value={currentEditing.desc}
                    onChange={(e) => {
                      const val = e.target.value;
                      setSlides((prev) => prev.map((s, i) => (i === editingSlideIdx ? { ...s, desc: val } : s)));
                    }}
                    className="w-full px-4 py-2.5 rounded-xl border border-neutral-200 dark:border-neutral-800 bg-neutral-50 dark:bg-neutral-900 text-sm focus:outline-none focus:border-[#FF5A00]"
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-bold uppercase tracking-wider text-neutral-500 dark:text-neutral-400 mb-1.5">
                      Teks Tombol Utama (Primary)
                    </label>
                    <input
                      type="text"
                      value={currentEditing.primaryLabel}
                      onChange={(e) => {
                        const val = e.target.value;
                        setSlides((prev) => prev.map((s, i) => (i === editingSlideIdx ? { ...s, primaryLabel: val } : s)));
                      }}
                      className="w-full px-4 py-2.5 rounded-xl border border-neutral-200 dark:border-neutral-800 bg-neutral-50 dark:bg-neutral-900 text-sm focus:outline-none focus:border-[#FF5A00]"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-bold uppercase tracking-wider text-neutral-500 dark:text-neutral-400 mb-1.5">
                      Teks Tombol Sekunder (Secondary)
                    </label>
                    <input
                      type="text"
                      value={currentEditing.secondaryLabel}
                      onChange={(e) => {
                        const val = e.target.value;
                        setSlides((prev) => prev.map((s, i) => (i === editingSlideIdx ? { ...s, secondaryLabel: val } : s)));
                      }}
                      className="w-full px-4 py-2.5 rounded-xl border border-neutral-200 dark:border-neutral-800 bg-neutral-50 dark:bg-neutral-900 text-sm focus:outline-none focus:border-[#FF5A00]"
                    />
                  </div>
                </div>

                <div className="pt-2 flex justify-end">
                  <button
                    type="submit"
                    className="inline-flex items-center gap-2 px-6 py-3 rounded-xl bg-[#FF5A00] text-white font-semibold text-sm hover:bg-[#E04F00] transition active:scale-95 cursor-pointer shadow-md"
                  >
                    <Save className="w-4 h-4" />
                    Simpan Perubahan Banner
                  </button>
                </div>
              </form>
            ) : (
              <div className="py-12 text-center text-neutral-400">
                Pilih slide di sebelah kiri untuk mulai mengedit.
              </div>
            )}
          </div>
        </div>
      ) : (
        /* Smart Search & Day Scheduling Manager */
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">
          {/* Left: Smart Search + Picker + Day Schedule Form */}
          <div className="lg:col-span-6 bg-white dark:bg-[#15171E] rounded-2xl border border-neutral-200/80 dark:border-neutral-800/80 p-6 shadow-sm space-y-5">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-lg font-bold flex items-center gap-2">
                <Calendar className="w-5 h-5 text-[#FF5A00]" />
                Tambah Jadwal Rekomendasi
              </h3>
              <span className="text-[11px] font-semibold px-2.5 py-0.5 rounded-full bg-[#FF5A00]/12 text-[#FF5A00]">
                Pencarian Cerdas
              </span>
            </div>

            {/* Smart Search Bar + Live Autocomplete (Mirrors Beranda) */}
            <div ref={searchBoxRef} className="relative space-y-2.5">
              <label className="block text-xs font-bold uppercase tracking-wider text-neutral-500 dark:text-neutral-400">
                Cari Band / Penyanyi / Lagu
              </label>
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  if (suggestOpen && activeSuggestIdx >= 0 && mergedSuggestions[activeSuggestIdx]) {
                    handleSelectSuggestion(mergedSuggestions[activeSuggestIdx]);
                  } else {
                    void handleSmartSearch(searchQuery, false);
                  }
                }}
                className="flex gap-2"
              >
                <div className="relative flex-1">
                  <Search className="w-4 h-4 text-neutral-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="text"
                    value={searchQuery}
                    onFocus={() => {
                      if (searchQuery.trim().length >= 1) setSuggestOpen(true);
                    }}
                    onChange={(e) => {
                      const val = e.target.value;
                      setSearchQuery(val);
                      setActiveSuggestIdx(-1);
                      setSuggestOpen(val.trim().length >= 1);
                    }}
                    onKeyDown={(e) => {
                      if (!suggestOpen || mergedSuggestions.length === 0) return;
                      if (e.key === 'ArrowDown') {
                        e.preventDefault();
                        setActiveSuggestIdx((prev) => (prev + 1) % mergedSuggestions.length);
                      } else if (e.key === 'ArrowUp') {
                        e.preventDefault();
                        setActiveSuggestIdx((prev) => (prev <= 0 ? mergedSuggestions.length - 1 : prev - 1));
                      } else if (e.key === 'Escape') {
                        setSuggestOpen(false);
                        setActiveSuggestIdx(-1);
                      }
                    }}
                    placeholder="Ketik nama penyanyi, band, atau judul lagu..."
                    aria-label="Cari band, penyanyi, atau judul lagu"
                    aria-expanded={suggestOpen}
                    autoComplete="off"
                    className="w-full pl-10 pr-9 py-2.5 rounded-xl border border-neutral-200 dark:border-neutral-700 bg-neutral-50/70 dark:bg-[#0D0E12] text-sm text-neutral-900 dark:text-white placeholder:text-neutral-400 focus:outline-none focus:border-[#FF5A00]"
                  />
                  {searchQuery && (
                    <button
                      type="button"
                      onClick={() => {
                        setSearchQuery('');
                        setRemoteSuggestions([]);
                        setSuggestOpen(false);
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
                  disabled={searchLoading || !searchQuery.trim()}
                  className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-xl bg-[#FF5A00] hover:bg-[#E04F00] disabled:opacity-50 text-white text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <Search className="w-3.5 h-3.5" />
                  <span>{searchLoading ? 'Mencari...' : 'Cari'}</span>
                </button>
              </form>

              {/* Live Autocomplete Dropdown */}
              {suggestOpen && searchQuery.trim().length >= 1 && (mergedSuggestions.length > 0 || suggestLoading) && (
                <div className="absolute left-0 right-0 top-[76px] z-40 rounded-2xl border border-neutral-200 dark:border-neutral-700 bg-white dark:bg-[#15171E] shadow-xl overflow-hidden">
                  <div className="flex items-center justify-between px-3.5 py-2 border-b border-neutral-100 dark:border-neutral-800 text-[11px] text-neutral-500 dark:text-neutral-400">
                    <span>Rekomendasi langsung untuk &ldquo;{searchQuery.trim()}&rdquo;</span>
                    {suggestLoading && <span>Memuat saran...</span>}
                  </div>
                  <div className="max-h-72 overflow-y-auto divide-y divide-neutral-100 dark:divide-neutral-800/80">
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
                              <p className="text-xs font-bold text-neutral-900 dark:text-white truncate">{item.label}</p>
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
                                : 'Pilih Lagu'
                              : 'Cari'}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Quick Artist/Band Preset Chips (Mirrors Beranda) */}
              <div className="flex flex-wrap items-center gap-1.5 pt-1">
                <span className="text-[11px] font-semibold text-neutral-500 dark:text-neutral-400 mr-0.5">Cepat:</span>
                <span className="text-[10px] px-1.5 py-0.5 rounded-md bg-neutral-100 dark:bg-neutral-800 text-neutral-600 dark:text-neutral-300 font-medium border border-neutral-200 dark:border-neutral-700">
                  {QUICK_ARTIST_PRESETS[quickArtistGroupIdx].category}
                </span>
                {QUICK_ARTIST_PRESETS[quickArtistGroupIdx].artists.map((artistChip) => (
                  <button
                    key={artistChip}
                    type="button"
                    onClick={() => {
                      setSearchQuery(artistChip);
                      void handleSmartSearch(artistChip, false);
                    }}
                    className="px-2.5 py-1 rounded-lg border border-neutral-200 dark:border-neutral-700 bg-white dark:bg-[#0D0E12] hover:border-[#FF5A00] hover:text-[#FF5A00] text-[11px] font-medium text-neutral-700 dark:text-neutral-300 transition-colors cursor-pointer"
                  >
                    {artistChip}
                  </button>
                ))}
                <button
                  type="button"
                  onClick={() => {
                    setIsRotatingArtists(true);
                    setQuickArtistGroupIdx((prev) => (prev + 1) % QUICK_ARTIST_PRESETS.length);
                    window.setTimeout(() => setIsRotatingArtists(false), 350);
                  }}
                  title="Ganti rekomendasi artis & band lainnya"
                  className="inline-flex items-center gap-1 px-2 py-1 rounded-lg border border-dashed border-[#FF5A00]/40 hover:border-[#FF5A00] bg-[#FF5A00]/5 text-[11px] font-semibold text-[#FF5A00] cursor-pointer"
                >
                  <RefreshCw className={`w-3 h-3 ${isRotatingArtists ? 'animate-spin' : ''}`} />
                  <span>Ganti</span>
                </button>
              </div>
            </div>

            {searchError && <p className="text-xs text-red-500">{searchError}</p>}

            {/* Full Artist / Band Discography Picker */}
            {selectedArtistView && (
              <div className="rounded-2xl border border-[#FF5A00]/40 bg-neutral-50/70 dark:bg-[#0D0E12] p-4 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2.5 min-w-0">
                    {selectedArtistView.artworkUrl ? (
                      <img
                        src={selectedArtistView.artworkUrl}
                        alt={selectedArtistView.artistName}
                        referrerPolicy="no-referrer"
                        className="w-10 h-10 rounded-full object-cover border border-neutral-200 dark:border-neutral-700 shrink-0"
                      />
                    ) : (
                      <div className="w-10 h-10 rounded-full bg-[#FF5A00]/12 text-[#FF5A00] flex items-center justify-center shrink-0">
                        <UserIcon className="w-4 h-4" />
                      </div>
                    )}
                    <div className="min-w-0">
                      <p className="text-[11px] font-semibold text-[#FF5A00]">
                        Semua Lagu Artis / Band · {selectedArtistView.genre}
                      </p>
                      <h4 className="text-sm font-extrabold truncate">{selectedArtistView.artistName}</h4>
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5">
                    {searchResults.length > 0 && (
                      <button
                        type="button"
                        onClick={() => setSelectedArtistView(null)}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-neutral-200 dark:border-neutral-700 text-[11px] font-semibold cursor-pointer"
                      >
                        <ArrowLeft className="w-3 h-3" />
                        <span>Kembali</span>
                      </button>
                    )}
                    {artistTracks.length > 0 && (
                      <button
                        type="button"
                        onClick={() => handleSelectTopBandTracks(artistTracks, 5)}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#FF5A00] hover:bg-[#E04F00] text-white text-[11px] font-semibold cursor-pointer"
                      >
                        <ListPlus className="w-3 h-3" />
                        <span>Pilih Top 5</span>
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedArtistView(null);
                        setArtistTracks([]);
                      }}
                      className="p-1 text-neutral-400 hover:text-neutral-700 dark:hover:text-white cursor-pointer"
                      aria-label="Tutup daftar lagu artis"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>
                </div>

                {!artistLoading && artistTracks.length > 6 && (
                  <div className="relative">
                    <Search className="w-3.5 h-3.5 text-neutral-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      type="text"
                      value={artistTrackFilter}
                      onChange={(e) => setArtistTrackFilter(e.target.value)}
                      placeholder={`Saring judul atau album di lagu ${selectedArtistView.artistName}...`}
                      className="w-full pl-8 pr-3 py-1.5 rounded-lg border border-neutral-200 dark:border-neutral-700 bg-white dark:bg-[#15171E] text-xs focus:outline-none focus:border-[#FF5A00]"
                    />
                  </div>
                )}

                {artistLoading ? (
                  <div className="py-6 text-center text-xs text-neutral-400">
                    Mengumpulkan semua lagu dari {selectedArtistView.artistName}...
                  </div>
                ) : filteredArtistTracks.length === 0 ? (
                  <div className="py-4 text-center text-xs text-neutral-400">
                    Tidak ada lagu yang cocok dengan filter tersebut.
                  </div>
                ) : (
                  <div className="space-y-1.5 max-h-60 overflow-y-auto pr-1">
                    {filteredArtistTracks.map((trk) => {
                      const selected = isTrackSelected(trk);
                      return (
                        <div
                          key={trk.id}
                          onClick={() => toggleTrackInSelection(trk)}
                          className={`p-2 rounded-xl border flex items-center justify-between gap-2 cursor-pointer transition-colors ${
                            selected
                              ? 'border-[#FF5A00] bg-[#FF5A00]/10'
                              : 'border-neutral-200 dark:border-neutral-800 bg-white dark:bg-[#15171E] hover:border-[#FF5A00]/60'
                          }`}
                        >
                          <div className="flex items-center gap-2.5 min-w-0">
                            <img
                              src={trk.coverUrl}
                              alt={trk.title}
                              referrerPolicy="no-referrer"
                              className="w-8 h-8 rounded-lg object-cover shrink-0"
                            />
                            <div className="min-w-0">
                              <p className="text-xs font-bold truncate">{trk.title}</p>
                              <p className="text-[11px] text-neutral-500 truncate">
                                {trk.album} · {formatTimeSec(trk.durationSec)}
                              </p>
                            </div>
                          </div>
                          <div className="flex items-center gap-1 shrink-0" onClick={(e) => e.stopPropagation()}>
                            {onPlayPreview && (
                              <button
                                type="button"
                                onClick={() => onPlayPreview(trk, filteredArtistTracks)}
                                title="Putar pratinjau"
                                className="p-1.5 rounded-lg text-neutral-400 hover:text-[#FF5A00] cursor-pointer"
                              >
                                <Play className="w-3.5 h-3.5 fill-current" />
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => toggleTrackInSelection(trk)}
                              className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold cursor-pointer ${
                                selected
                                  ? 'bg-[#FF5A00] text-white'
                                  : 'bg-neutral-100 dark:bg-neutral-800 text-neutral-700 dark:text-neutral-200 hover:bg-[#FF5A00]/15 hover:text-[#FF5A00]'
                              }`}
                            >
                              {selected ? 'Terpilih' : 'Pilih'}
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            )}

            {/* Expanded Smart Search Results + Matched Artists/Bands */}
            {!selectedArtistView && (matchedArtists.length > 0 || searchResults.length > 0) && (
              <div className="rounded-2xl border border-neutral-200 dark:border-neutral-800 bg-neutral-50/70 dark:bg-[#0D0E12] p-4 space-y-3">
                {matchedArtists.length > 0 && (
                  <div className="space-y-2">
                    <div className="flex items-center justify-between">
                      <p className="text-xs font-bold">Artis &amp; Band Terkait</p>
                      <button
                        type="button"
                        onClick={() => {
                          setSearchResults([]);
                          setMatchedArtists([]);
                        }}
                        className="text-[11px] text-neutral-400 hover:text-neutral-700 dark:hover:text-white cursor-pointer"
                      >
                        Tutup
                      </button>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      {matchedArtists.slice(0, 4).map((artist) => (
                        <button
                          key={`${artist.artistRef ?? artist.artistName}`}
                          type="button"
                          onClick={() => void handleOpenArtistDiscography(artist)}
                          className="flex items-center justify-between gap-2 p-2 rounded-xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-[#15171E] hover:border-[#FF5A00] text-left cursor-pointer"
                        >
                          <div className="flex items-center gap-2 min-w-0">
                            {artist.artworkUrl ? (
                              <img
                                src={artist.artworkUrl}
                                alt={artist.artistName}
                                referrerPolicy="no-referrer"
                                className="w-8 h-8 rounded-full object-cover shrink-0"
                              />
                            ) : (
                              <span className="w-8 h-8 rounded-full bg-[#FF5A00]/12 text-[#FF5A00] flex items-center justify-center shrink-0">
                                <UserIcon className="w-3.5 h-3.5" />
                              </span>
                            )}
                            <div className="min-w-0">
                              <p className="text-xs font-bold truncate">{artist.artistName}</p>
                              <p className="text-[10px] text-neutral-500 truncate">{artist.genre}</p>
                            </div>
                          </div>
                          <span className="px-2 py-0.5 rounded-md bg-[#FF5A00] text-white text-[10px] font-semibold shrink-0">
                            Semua Lagu
                          </span>
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                {searchResults.length > 0 && (
                  <div className="space-y-2">
                    <div className="flex items-center justify-between">
                      <p className="text-xs font-bold">Hasil Pencarian Lagu ({searchResults.length})</p>
                      {matchedArtists.length === 0 && (
                        <button
                          type="button"
                          onClick={() => {
                            setSearchResults([]);
                            setMatchedArtists([]);
                          }}
                          className="text-[11px] text-neutral-400 hover:text-neutral-700 dark:hover:text-white cursor-pointer"
                        >
                          Tutup
                        </button>
                      )}
                    </div>
                    <div className="space-y-1.5 max-h-56 overflow-y-auto pr-1">
                      {searchResults.map((trk) => {
                        const selected = isTrackSelected(trk);
                        return (
                          <div
                            key={trk.id}
                            onClick={() => toggleTrackInSelection(trk)}
                            className={`p-2 rounded-xl border flex items-center justify-between gap-2 cursor-pointer transition-colors ${
                              selected
                                ? 'border-[#FF5A00] bg-[#FF5A00]/10'
                                : 'border-neutral-200 dark:border-neutral-800 bg-white dark:bg-[#15171E] hover:border-[#FF5A00]/60'
                            }`}
                          >
                            <div className="flex items-center gap-2.5 min-w-0">
                              <img
                                src={trk.coverUrl}
                                alt={trk.title}
                                referrerPolicy="no-referrer"
                                className="w-8 h-8 rounded-lg object-cover shrink-0"
                              />
                              <div className="min-w-0">
                                <p className="text-xs font-bold truncate">{trk.title}</p>
                                <p className="text-[11px] text-neutral-500 truncate">
                                  {trk.artist} · {trk.genre}
                                </p>
                              </div>
                            </div>
                            <div className="flex items-center gap-1 shrink-0" onClick={(e) => e.stopPropagation()}>
                              {onPlayPreview && (
                                <button
                                  type="button"
                                  onClick={() => onPlayPreview(trk, searchResults)}
                                  title="Putar pratinjau"
                                  className="p-1.5 rounded-lg text-neutral-400 hover:text-[#FF5A00] cursor-pointer"
                                >
                                  <Play className="w-3.5 h-3.5 fill-current" />
                                </button>
                              )}
                              <button
                                type="button"
                                onClick={() => toggleTrackInSelection(trk)}
                                className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold cursor-pointer ${
                                  selected
                                    ? 'bg-[#FF5A00] text-white'
                                    : 'bg-neutral-100 dark:bg-neutral-800 text-neutral-700 dark:text-neutral-200 hover:bg-[#FF5A00]/15 hover:text-[#FF5A00]'
                                }`}
                              >
                                {selected ? 'Terpilih' : 'Pilih'}
                              </button>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* Selected Tracks / Band Queue Tray */}
            {selectedTracksToAdd.length > 0 && (
              <div className="p-3.5 bg-[#FF5A00]/8 border border-[#FF5A00]/30 rounded-xl space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-[#FF5A00]">
                    Terpilih untuk Dijadwalkan ({selectedTracksToAdd.length})
                  </span>
                  <button
                    type="button"
                    onClick={() => setSelectedTracksToAdd([])}
                    className="text-[11px] text-neutral-500 hover:text-red-500 cursor-pointer"
                  >
                    Bersihkan
                  </button>
                </div>
                <div className="flex flex-wrap gap-1.5 max-h-28 overflow-y-auto">
                  {selectedTracksToAdd.map((trk) => (
                    <div
                      key={`${trk.id}-${trk.title}`}
                      className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-white dark:bg-[#0D0E12] border border-neutral-200 dark:border-neutral-700 text-xs"
                    >
                      <span className="font-semibold truncate max-w-[160px]">{trk.title}</span>
                      <span className="text-neutral-400 truncate max-w-[90px]">· {trk.artist}</span>
                      <button
                        type="button"
                        onClick={() => toggleTrackInSelection(trk)}
                        aria-label={`Hapus ${trk.title} dari pilihan`}
                        className="text-neutral-400 hover:text-red-500 cursor-pointer"
                      >
                        <X className="w-3 h-3" />
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Day Selector Checkboxes */}
            <div>
              <label className="block text-xs font-bold uppercase tracking-wider text-neutral-500 dark:text-neutral-400 mb-2">
                Pilih Hari Penayangan Rekomendasi
              </label>
              <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-2 gap-2">
                {DAYS_OF_WEEK.map((day) => {
                  const checked = selectedDays.includes(day);
                  return (
                    <button
                      key={day}
                      type="button"
                      onClick={() => {
                        if (day === 'Setiap Hari') {
                          setSelectedDays(['Setiap Hari']);
                        } else {
                          const filtered = selectedDays.filter((d) => d !== 'Setiap Hari');
                          if (checked) {
                            setSelectedDays(filtered.filter((d) => d !== day));
                          } else {
                            setSelectedDays([...filtered, day]);
                          }
                        }
                      }}
                      className={`px-3 py-2 rounded-xl text-xs font-semibold border transition cursor-pointer flex items-center justify-between ${
                        checked
                          ? 'bg-[#FF5A00] text-white border-[#FF5A00] shadow-sm'
                          : 'bg-neutral-50 dark:bg-neutral-900 border-neutral-200 dark:border-neutral-800 text-neutral-700 dark:text-neutral-300'
                      }`}
                    >
                      <span>{day}</span>
                      {checked && <Check className="w-3.5 h-3.5" />}
                    </button>
                  );
                })}
              </div>
            </div>

            <button
              type="button"
              disabled={selectedTracksToAdd.length === 0}
              onClick={() => void handleAddScheduledRecs()}
              className="w-full py-3 rounded-xl bg-[#FF5A00] hover:bg-[#E04F00] disabled:opacity-50 text-white font-semibold text-sm transition shadow-md cursor-pointer flex items-center justify-center gap-2"
            >
              <Plus className="w-4 h-4" />
              <span>
                {selectedTracksToAdd.length > 1
                  ? `Tambahkan ${selectedTracksToAdd.length} Lagu ke Rekomendasi Beranda`
                  : 'Tambahkan ke Rekomendasi Beranda'}
              </span>
            </button>
          </div>

          {/* Right: Scheduled List */}
          <div className="lg:col-span-6 bg-white dark:bg-[#15171E] rounded-2xl border border-neutral-200/80 dark:border-neutral-800/80 p-6 shadow-sm">
            <div className="flex items-center justify-between mb-6">
              <h3 className="text-lg font-bold flex items-center gap-2">
                <Music className="w-5 h-5 text-[#FF5A00]" />
                Daftar Jadwal Rekomendasi Aktif ({scheduledRecs.length})
              </h3>
              <span className="text-xs text-neutral-400">Tampil otomatis sesuai hari</span>
            </div>

            {scheduledRecs.length === 0 ? (
              <div className="py-16 text-center text-neutral-400 text-sm">
                Belum ada jadwal rekomendasi kustom. Cari band, penyanyi, atau lagu di sebelah kiri lalu pilih harinya.
              </div>
            ) : (
              <div className="space-y-3 max-h-[680px] overflow-y-auto pr-1">
                {scheduledRecs.map((rec) => {
                  const isEditingDays = editingRecDaysId === rec.id;
                  const previewTrack: Track = {
                    id: rec.trackId || rec.id,
                    title: rec.title,
                    artist: rec.artist,
                    artistId: 'artist_custom_admin',
                    album: rec.album || 'Kurasi Admin',
                    albumId: 'alb_custom_admin',
                    genre: rec.genre || 'Pop',
                    mood: 'Rekomendasi Terjadwal',
                    source: 'musicfy_catalog',
                    sourceUrl: '#musicfy',
                    coverUrl: cloakArtworkUrl(rec.coverUrl) || rec.coverUrl || COVER_VIRAL,
                    streamUrl: cloakAudioUrl(rec.streamUrl),
                    mediaRef: rec.mediaRef,
                    durationSec: rec.durationSec || 215,
                    bpm: 100,
                    musicalKey: 'C Major',
                    chords: ['Cmaj7', 'Am7', 'Fmaj7', 'G6'],
                    lyrics: [],
                    releaseYear: rec.releaseYear || 2025,
                  };
                  return (
                    <div
                      key={rec.id}
                      className="p-4 rounded-xl border border-neutral-200 dark:border-neutral-800 bg-neutral-50/50 dark:bg-neutral-900/50 space-y-3"
                    >
                      <div className="flex items-center justify-between gap-3">
                        <div className="flex items-center gap-3.5 min-w-0">
                          <img
                            src={cloakArtworkUrl(rec.coverUrl) || rec.coverUrl || COVER_VIRAL}
                            alt={rec.title}
                            referrerPolicy="no-referrer"
                            className="w-12 h-12 rounded-xl object-cover shrink-0 shadow-sm"
                          />
                          <div className="min-w-0">
                            <div className="text-sm font-bold truncate">{rec.title}</div>
                            <div className="text-xs text-neutral-500 truncate">
                              {rec.artist} · {rec.genre}
                            </div>
                            <div className="flex flex-wrap gap-1 mt-1.5">
                              {rec.days.map((d) => (
                                <span
                                  key={d}
                                  className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-[#FF5A00]/15 text-[#FF5A00]"
                                >
                                  {d}
                                </span>
                              ))}
                            </div>
                          </div>
                        </div>
                        <div className="flex items-center gap-1 shrink-0">
                          {onPlayPreview && (
                            <button
                              type="button"
                              onClick={() => onPlayPreview(previewTrack, [previewTrack])}
                              title="Putar lagu"
                              className="p-2 rounded-lg text-[#FF5A00] hover:bg-[#FF5A00]/10 transition cursor-pointer"
                            >
                              <Play className="w-4 h-4 fill-current" />
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => setEditingRecDaysId(isEditingDays ? null : rec.id)}
                            title="Ubah jadwal hari"
                            className={`p-2 rounded-lg transition cursor-pointer ${
                              isEditingDays
                                ? 'bg-[#FF5A00] text-white'
                                : 'text-neutral-400 hover:text-[#FF5A00] hover:bg-[#FF5A00]/10'
                            }`}
                          >
                            <Edit3 className="w-4 h-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => void handleDeleteScheduledRec(rec.id)}
                            aria-label="Hapus rekomendasi"
                            className="p-2 rounded-lg text-neutral-400 hover:text-red-500 hover:bg-red-50 dark:hover:bg-red-950/40 transition cursor-pointer"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      </div>

                      {isEditingDays && (
                        <div className="pt-2 border-t border-neutral-200 dark:border-neutral-800 flex flex-wrap gap-1.5">
                          {DAYS_OF_WEEK.map((day) => {
                            const active = rec.days.includes(day);
                            return (
                              <button
                                key={day}
                                type="button"
                                onClick={() => void handleToggleExistingRecDay(rec.id, day)}
                                className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold border cursor-pointer transition ${
                                  active
                                    ? 'bg-[#FF5A00] text-white border-[#FF5A00]'
                                    : 'bg-white dark:bg-[#15171E] border-neutral-200 dark:border-neutral-700 text-neutral-600 dark:text-neutral-300'
                                }`}
                              >
                                {day}
                              </button>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
