import { Album, Track } from '../types';
import {
  cloakArtworkUrl,
  cloakAudioUrl,
  decodeMediaRef,
  encodeMediaRef,
  encodeOpaqueToken,
  hasBackendApiProxy,
  hashShortId,
  isValidMediaId,
} from './mediaCloak';

export interface ResolvedMediaCandidate {
  ref: string;
  durationSec?: number;
}

export interface ResolveFullTrackResponse {
  mediaRef: string | null;
  durationSec: number | null;
  candidates: ResolvedMediaCandidate[];
}

export interface ClientMatchedArtist {
  artistRef?: string;
  artistName: string;
  genre?: string;
  artworkUrl?: string;
}

const fullResolveCache = new Map<string, ResolveFullTrackResponse>();
const pendingNativeResolves = new Map<
  string,
  (items: Array<{ videoId: string; durationSec?: number; title?: string; author?: string }>) => void
>();

let nativeResolveListenerAttached = false;

function ensureNativeResolveListener(): void {
  if (nativeResolveListenerAttached || typeof window === 'undefined') return;
  nativeResolveListenerAttached = true;
  window.addEventListener('musicfy-native-resolve-result', (event: Event) => {
    const detail = (
      event as CustomEvent<{
        requestId?: string;
        items?: Array<{ videoId: string; durationSec?: number; title?: string; author?: string }>;
      }>
    ).detail;
    if (!detail?.requestId) return;
    const resolver = pendingNativeResolves.get(detail.requestId);
    if (resolver) {
      pendingNativeResolves.delete(detail.requestId);
      resolver(Array.isArray(detail.items) ? detail.items : []);
    }
  });
}

function getApiBase(): string {
  return (
    ((import.meta as unknown as { env?: Record<string, string | undefined> }).env?.VITE_API_BASE_URL || '')
      .trim()
      .replace(/\/+$/, '')
  );
}

export function getApiEndpointUrl(pathWithQuery: string): string {
  const base = getApiBase();
  return base ? `${base}${pathWithQuery}` : pathWithQuery;
}

function extractVideoIdFromUrlOrId(raw?: string): string | null {
  if (!raw || typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (isValidMediaId(trimmed)) return trimmed;
  try {
    const u = new URL(trimmed, 'https://youtube.com');
    const v = u.searchParams.get('v');
    if (v && isValidMediaId(v)) return v;
    const parts = u.pathname.split('/').filter(Boolean);
    const last = parts[parts.length - 1];
    if (last && isValidMediaId(last)) return last;
  } catch {
    // ignore
  }
  return null;
}

function scoreMediaCandidate(
  title: string,
  author: string,
  durationSec: number,
  targetDurationSec?: number,
  preferAlt = false
): number {
  const lowerTitle = (title || '').toLowerCase();
  const lowerAuthor = (author || '').toLowerCase();
  let score = 0;

  if (preferAlt) {
    if (/\blyric\b|\blyrics\b|\blirik\b/.test(lowerTitle)) score += 32;
    if (/\bofficial\s*audio\b|\baudio\b/.test(lowerTitle)) score += 16;
    if (lowerAuthor.endsWith('- topic')) score += 5;
  } else {
    if (lowerAuthor.endsWith('- topic')) score += 45;
    if (/\bofficial\s*audio\b|\baudio\b/.test(lowerTitle)) score += 25;
    if (/\blyric\b|\blyrics\b|\blirik\b/.test(lowerTitle)) score += 12;
  }

  if (
    /\b(official\s*(music\s*)?video|mv|live|concert|karaoke|instrumental|cover|remix|slowed|reverb|sped\s*up|8d)\b/.test(
      lowerTitle
    )
  ) {
    score -= 35;
  }

  if (targetDurationSec && targetDurationSec > 0 && durationSec > 0) {
    const diff = Math.abs(durationSec - targetDurationSec);
    score -= diff * 1.1;
    if (diff <= 4) score += 25;
  }

  return score;
}

async function resolveViaNativeAndroidBridge(
  query: string,
  skipRawIds: string[],
  targetDurationSec?: number,
  preferAlt = false
): Promise<Array<{ videoId: string; durationSec?: number }>> {
  const bridge = typeof window !== 'undefined' ? window.MusicfyNativeBg : undefined;
  if (!bridge?.resolveMediaAsync) return [];

  ensureNativeResolveListener();
  const requestId = `res_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;

  return new Promise((resolve) => {
    const timer = window.setTimeout(() => {
      pendingNativeResolves.delete(requestId);
      resolve([]);
    }, 9000);

    pendingNativeResolves.set(requestId, (items) => {
      window.clearTimeout(timer);
      resolve(items.filter((i) => isValidMediaId(i.videoId)));
    });

    try {
      bridge.resolveMediaAsync!(
        requestId,
        query,
        skipRawIds.join(','),
        Math.round(targetDurationSec || 0),
        preferAlt
      );
    } catch {
      window.clearTimeout(timer);
      pendingNativeResolves.delete(requestId);
      resolve([]);
    }
  });
}

async function resolveViaPublicCorsEndpoints(
  query: string,
  skipSet: Set<string>,
  targetDurationSec?: number,
  preferAlt = false
): Promise<Array<{ videoId: string; durationSec?: number }>> {
  const searchQuery = preferAlt ? `${query} lyric` : `${query} official audio`;
  const endpoints = [
    {
      url: `https://pipedapi.kavin.rocks/search?q=${encodeURIComponent(searchQuery)}&filter=videos`,
      kind: 'piped' as const,
    },
    {
      url: `https://api.piped.yt/search?q=${encodeURIComponent(searchQuery)}&filter=videos`,
      kind: 'piped' as const,
    },
    {
      url: `https://inv.nadeko.net/api/v1/search?q=${encodeURIComponent(searchQuery)}&type=video`,
      kind: 'invidious' as const,
    },
  ];

  for (const ep of endpoints) {
    try {
      const controller = new AbortController();
      const timer = window.setTimeout(() => controller.abort(), 3800);
      const res = await fetch(ep.url, { signal: controller.signal });
      window.clearTimeout(timer);
      if (!res.ok) continue;
      const json = await res.json();

      const rawList: Array<{ videoId: string; title: string; author: string; durationSec: number }> = [];
      if (ep.kind === 'piped' && Array.isArray((json as { items?: unknown[] })?.items)) {
        for (const item of (json as { items: Array<Record<string, unknown>> }).items) {
          const vid = extractVideoIdFromUrlOrId(String(item.url || ''));
          const dur = Number(item.duration || 0);
          if (!vid || skipSet.has(vid) || dur < 75 || dur > 660) continue;
          rawList.push({
            videoId: vid,
            title: String(item.title || ''),
            author: String(item.uploaderName || 'Musisi'),
            durationSec: dur,
          });
        }
      } else if (ep.kind === 'invidious' && Array.isArray(json)) {
        for (const item of json as Array<Record<string, unknown>>) {
          const vid = extractVideoIdFromUrlOrId(String(item.videoId || ''));
          const dur = Number(item.lengthSeconds || 0);
          if (!vid || skipSet.has(vid) || dur < 75 || dur > 660) continue;
          rawList.push({
            videoId: vid,
            title: String(item.title || ''),
            author: String(item.author || 'Musisi'),
            durationSec: dur,
          });
        }
      }

      if (rawList.length > 0) {
        return rawList
          .map((c) => ({
            ...c,
            score: scoreMediaCandidate(c.title, c.author, c.durationSec, targetDurationSec, preferAlt),
          }))
          .sort((a, b) => b.score - a.score)
          .slice(0, 8)
          .map((c) => ({ videoId: c.videoId, durationSec: c.durationSec }));
      }
    } catch {
      // try next public mirror
    }
  }

  return [];
}

export async function resolveFullTrackCandidates(
  query: string,
  opts?: {
    durationSec?: number;
    skipRefs?: Iterable<string>;
    preferAlt?: boolean;
  }
): Promise<ResolveFullTrackResponse> {
  const clean = query.trim();
  if (!clean) {
    return { mediaRef: null, durationSec: null, candidates: [] };
  }

  const targetDuration = Math.round(opts?.durationSec || 0) || undefined;
  const preferAlt = Boolean(opts?.preferAlt);
  const skipTokens = Array.from(opts?.skipRefs ?? []).filter(Boolean);
  const skipParam = skipTokens.length > 0 ? `&skip=${encodeURIComponent(skipTokens.join(','))}` : '';
  const cacheKey = `${clean.toLowerCase()}::${targetDuration || 0}::${preferAlt ? 'alt' : 'std'}`;

  if (skipTokens.length === 0) {
    const cached = fullResolveCache.get(cacheKey);
    if (cached && cached.mediaRef) {
      return cached;
    }
  }

  // 1. Server backend proxy when running in AI Studio / Express full-stack mode
  if (hasBackendApiProxy()) {
    try {
      const url = getApiEndpointUrl(
        `/api/dsp/resolve?q=${encodeURIComponent(clean)}&duration=${targetDuration || 0}${preferAlt ? '&alt=1' : ''}${skipParam}`
      );
      const res = await fetch(url);
      if (res.ok && (res.headers.get('content-type') || '').includes('application/json')) {
        const data = (await res.json()) as Partial<ResolveFullTrackResponse>;
        const candidates = Array.isArray(data.candidates) ? data.candidates.filter((c) => c?.ref && decodeMediaRef(c.ref)) : [];
        const mediaRef = (data.mediaRef && decodeMediaRef(data.mediaRef) ? data.mediaRef : null) ?? candidates[0]?.ref ?? null;
        const payload: ResolveFullTrackResponse = {
          mediaRef,
          durationSec: candidates[0]?.durationSec ?? data.durationSec ?? null,
          candidates,
        };
        if (skipTokens.length === 0 && payload.mediaRef) {
          fullResolveCache.set(cacheKey, payload);
        }
        return payload;
      }
    } catch {
      // fall through to client-side resolution
    }
  }

  // 2. Native Android APK direct Java resolver + CORS public mirrors fallback
  const skipRawIds = skipTokens
    .map((tok) => decodeMediaRef(tok) || tok)
    .filter((id): id is string => Boolean(id));
  const skipRawSet = new Set(skipRawIds);

  let rawMatches = await resolveViaNativeAndroidBridge(clean, skipRawIds, targetDuration, preferAlt);
  if (rawMatches.length === 0) {
    rawMatches = await resolveViaPublicCorsEndpoints(clean, skipRawSet, targetDuration, preferAlt);
  }

  const candidates: ResolvedMediaCandidate[] = rawMatches
    .filter((m) => !skipRawSet.has(m.videoId))
    .map((m) => ({
      ref: encodeMediaRef(m.videoId),
      durationSec: m.durationSec,
    }))
    .filter((c) => Boolean(c.ref));

  const payload: ResolveFullTrackResponse = {
    mediaRef: candidates[0]?.ref ?? null,
    durationSec: candidates[0]?.durationSec ?? null,
    candidates,
  };

  if (skipTokens.length === 0 && payload.mediaRef) {
    fullResolveCache.set(cacheKey, payload);
  }
  return payload;
}

export async function resolveKaraokeTrackRef(
  query: string,
  durationSec?: number
): Promise<{ mediaRef: string | null; durationSec: number | null }> {
  const clean = query.trim();
  if (!clean) return { mediaRef: null, durationSec: null };

  if (hasBackendApiProxy()) {
    try {
      const params = new URLSearchParams({
        q: clean,
        duration: String(Math.round(durationSec || 0)),
      });
      const res = await fetch(getApiEndpointUrl(`/api/dsp/karaoke?${params.toString()}`));
      if (res.ok) {
        const data = (await res.json()) as { mediaRef?: string | null; durationSec?: number | null };
        return { mediaRef: data.mediaRef ?? null, durationSec: data.durationSec ?? null };
      }
    } catch {
      // fallback below
    }
  }

  const resolved = await resolveFullTrackCandidates(`${clean} karaoke instrumental no vocal`, {
    durationSec,
    preferAlt: true,
  });
  return {
    mediaRef: resolved.mediaRef,
    durationSec: resolved.durationSec,
  };
}

interface ItunesSongRow {
  trackId?: number;
  artistId?: number;
  artistName?: string;
  trackName?: string;
  collectionName?: string;
  primaryGenreName?: string;
  artworkUrl100?: string;
  previewUrl?: string;
  releaseDate?: string;
  trackTimeMillis?: number;
}

interface ItunesArtistRow {
  artistId?: number;
  artistName?: string;
  primaryGenreName?: string;
}

function mapItunesRowToTrack(row: ItunesSongRow): Track | null {
  if (!row.trackName || !row.artistName) return null;
  const rawCover = row.artworkUrl100 ? row.artworkUrl100.replace('100x100', '300x300') : undefined;
  const durSec = row.trackTimeMillis ? Math.max(90, Math.round(row.trackTimeMillis / 1000)) : 215;
  const titleNorm = row.trackName.toLowerCase().trim();
  const id = `trk_${hashShortId(`${row.trackId ?? ''}:${titleNorm}:${row.artistName.toLowerCase()}`)}`;
  return {
    id,
    title: row.trackName,
    artist: row.artistName,
    artistId: 'artist_musicfy',
    album: row.collectionName || 'Katalog Musicfy',
    albumId: 'alb_search_results',
    genre: row.primaryGenreName || 'Pop Indonesia',
    mood: 'Populer',
    source: 'musicfy_catalog',
    sourceUrl: '#musicfy',
    streamUrl: cloakAudioUrl(row.previewUrl),
    coverUrl: cloakArtworkUrl(rawCover) || '/assets/aistudio/cover_viral.png',
    durationSec: durSec,
    bpm: 92,
    musicalKey: 'C Major',
    chords: ['Cmaj7', 'Am7', 'Fmaj7', 'G6'],
    releaseYear: row.releaseDate ? Number(row.releaseDate.slice(0, 4)) || 2024 : 2024,
    lyrics: [],
  };
}

export async function searchMusicCatalogClient(
  query: string,
  country = 'ID'
): Promise<{ tracks: Track[]; matchedArtists: ClientMatchedArtist[]; albumResults: Album[] }> {
  const clean = query.trim();
  if (!clean) return { tracks: [], matchedArtists: [], albumResults: [] };

  if (hasBackendApiProxy()) {
    const res = await fetch(getApiEndpointUrl(`/api/dsp/search?q=${encodeURIComponent(clean)}&country=${country}`));
    const data = await res.json();
    if (!res.ok) {
      throw new Error(data?.error || 'Gagal mencari lagu.');
    }
    return {
      tracks: Array.isArray(data.tracks) ? data.tracks : [],
      matchedArtists: Array.isArray(data.matchedArtists) ? data.matchedArtists : [],
      albumResults: Array.isArray(data.albumResults) ? data.albumResults : [],
    };
  }

  // Client-direct iTunes Search API (supports HTTPS CORS natively on Web & Capacitor Android APK)
  const [songRes, artistRes] = await Promise.all([
    fetch(`https://itunes.apple.com/search?term=${encodeURIComponent(clean)}&country=${country}&entity=song&limit=28`),
    fetch(
      `https://itunes.apple.com/search?term=${encodeURIComponent(clean)}&country=${country}&entity=musicArtist&limit=6`
    ).catch(() => null),
  ]);

  if (!songRes.ok) {
    throw new Error('Gagal terhubung ke katalog pencarian musik.');
  }

  const songData = (await songRes.json()) as { results?: ItunesSongRow[] };
  const tracks = (songData.results ?? [])
    .map(mapItunesRowToTrack)
    .filter((t): t is Track => Boolean(t));

  const matchedArtists: ClientMatchedArtist[] = [];
  const seenArtists = new Set<string>();
  if (artistRes?.ok) {
    const artistData = (await artistRes.json()) as { results?: ItunesArtistRow[] };
    for (const a of artistData.results ?? []) {
      const name = (a.artistName || '').trim();
      if (!name || seenArtists.has(name.toLowerCase())) continue;
      seenArtists.add(name.toLowerCase());
      const sampleCover = tracks.find((t) => t.artist.toLowerCase().includes(name.toLowerCase()))?.coverUrl;
      matchedArtists.push({
        artistRef: a.artistId ? encodeOpaqueToken(String(a.artistId), 0x73) : undefined,
        artistName: name,
        genre: a.primaryGenreName || 'Musik',
        artworkUrl: sampleCover,
      });
    }
  }

  return { tracks, matchedArtists, albumResults: [] };
}

export async function fetchArtistDiscographyClient(params: {
  artistRef?: string;
  artistName: string;
  genre?: string;
}): Promise<{
  artist: { artistName: string; genre: string; artworkUrl?: string; totalTracks?: number };
  tracks: Track[];
}> {
  if (hasBackendApiProxy()) {
    const qs = new URLSearchParams();
    if (params.artistRef) qs.set('artistRef', params.artistRef);
    qs.set('name', params.artistName);
    if (params.genre) qs.set('genre', params.genre);
    const res = await fetch(getApiEndpointUrl(`/api/dsp/artist?${qs.toString()}`));
    const data = await res.json();
    if (!res.ok) {
      throw new Error(data?.error || 'Gagal memuat semua lagu artis/band.');
    }
    return data;
  }

  const res = await fetch(
    `https://itunes.apple.com/search?term=${encodeURIComponent(params.artistName)}&country=ID&entity=song&limit=40`
  );
  if (!res.ok) {
    throw new Error('Gagal memuat daftar lagu artis.');
  }
  const json = (await res.json()) as { results?: ItunesSongRow[] };
  const lowerTarget = params.artistName.toLowerCase().trim();
  const rows = (json.results ?? []).filter((r) =>
    (r.artistName || '').toLowerCase().includes(lowerTarget)
  );
  const tracks = (rows.length > 0 ? rows : json.results ?? [])
    .map(mapItunesRowToTrack)
    .filter((t): t is Track => Boolean(t));

  return {
    artist: {
      artistName: params.artistName,
      genre: params.genre || tracks[0]?.genre || 'Musik',
      artworkUrl: tracks[0]?.coverUrl,
      totalTracks: tracks.length,
    },
    tracks,
  };
}

export async function fetchDailyViralChartClient(
  dateKey: string,
  force = false
): Promise<{
  dateKey?: string;
  tracks: Array<{
    id: string;
    title: string;
    artist: string;
    album: string;
    genre: string;
    durationSec: number;
    releaseYear: number;
    coverUrl?: string;
  }>;
} | null> {
  if (hasBackendApiProxy()) {
    const url = getApiEndpointUrl(
      `/api/charts/daily-viral?date=${encodeURIComponent(dateKey)}${force ? `&force=1&t=${Date.now()}` : ''}`
    );
    const res = await fetch(url, force ? { cache: 'no-store' } : undefined);
    if (!res.ok) return null;
    const data = await res.json();
    return {
      dateKey: data.dateKey || dateKey,
      tracks: Array.isArray(data.tracks) ? data.tracks : [],
    };
  }

  try {
    const res = await fetch(`https://itunes.apple.com/id/rss/topsongs/limit=50/json`);
    if (!res.ok) return null;
    const json = (await res.json()) as {
      feed?: {
        entry?: Array<{
          id?: { attributes?: { 'im:id'?: string } };
          'im:name'?: { label?: string };
          'im:artist'?: { label?: string };
          'im:collection'?: { 'im:name'?: { label?: string } };
          'im:image'?: Array<{ label?: string }>;
          category?: { attributes?: { label?: string } };
          'im:releaseDate'?: { label?: string };
        }>;
      };
    };
    const entries = json.feed?.entry ?? [];
    const tracks = entries
      .map((entry, idx) => {
        const title = entry['im:name']?.label?.trim();
        const artist = entry['im:artist']?.label?.trim();
        if (!title || !artist) return null;
        const images = entry['im:image'] ?? [];
        const rawCover = images[images.length - 1]?.label?.replace(/\/\d+x\d+bb\./, '/300x300bb.');
        const releaseYear = entry['im:releaseDate']?.label
          ? Number(entry['im:releaseDate'].label.slice(0, 4)) || 2025
          : 2025;
        return {
          id: `dv_${hashShortId(`${entry.id?.attributes?.['im:id'] || idx}:${title}:${artist}`)}`,
          title,
          artist,
          album: entry['im:collection']?.['im:name']?.label?.trim() || 'Viral Top 50',
          genre: entry.category?.attributes?.label || 'Pop Indonesia',
          durationSec: 215,
          releaseYear,
          coverUrl: cloakArtworkUrl(rawCover),
        };
      })
      .filter((t): t is NonNullable<typeof t> => Boolean(t));
    return { dateKey, tracks };
  } catch {
    return null;
  }
}
