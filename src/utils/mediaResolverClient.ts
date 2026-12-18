import { Album, AudioQuality, PodcastEpisode, PodcastShow, Track } from '../types';
import {
  cloakArtworkUrl,
  cloakAudioUrl,
  decodeMediaRef,
  encodeMediaRef,
  encodeOpaqueToken,
  decodeOpaqueToken,
  hasBackendApiProxy,
  hashShortId,
  isNativeAndroidApk,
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

export interface DirectAudioStreamResult {
  url: string;
  mimeType?: string;
  durationSec?: number;
}

export interface VideoClipResolvedCandidate {
  ref: string;
  title: string;
  author: string;
  durationSec: number;
}

export interface ClientMatchedArtist {
  artistRef?: string;
  artistName: string;
  genre?: string;
  artworkUrl?: string;
}

export interface ClientSearchSuggestion {
  id: string;
  type: 'artist' | 'song';
  label: string;
  subtitle: string;
  query: string;
  artistName: string;
  artistRef?: string;
  genre?: string;
  artworkUrl?: string;
  durationSec?: number;
}

const fullResolveCache = new Map<string, ResolveFullTrackResponse>();
const directAudioStreamCache = new Map<string, { data: DirectAudioStreamResult; expiresAt: number }>();
const videoClipClientCache = new Map<string, VideoClipResolvedCandidate[]>();

const pendingNativeResolves = new Map<
  string,
  (items: Array<{ videoId: string; durationSec?: number; title?: string; author?: string }>) => void
>();
const pendingNativeAudioStreams = new Map<
  string,
  (res: DirectAudioStreamResult | null) => void
>();
const pendingNativeDownloads = new Map<
  string,
  {
    chunks: Uint8Array[];
    resolve: (blob: Blob | null) => void;
    timer: number;
  }
>();

let nativeResolveListenerAttached = false;
let nativeAudioStreamListenerAttached = false;
let nativeDownloadListenerAttached = false;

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

function ensureNativeAudioStreamListener(): void {
  if (nativeAudioStreamListenerAttached || typeof window === 'undefined') return;
  nativeAudioStreamListenerAttached = true;
  window.addEventListener('musicfy-native-audio-stream', (event: Event) => {
    const detail = (
      event as CustomEvent<{
        requestId?: string;
        url?: string;
        mimeType?: string;
        durationSec?: number;
      }>
    ).detail;
    if (!detail?.requestId) return;
    const resolver = pendingNativeAudioStreams.get(detail.requestId);
    if (resolver) {
      pendingNativeAudioStreams.delete(detail.requestId);
      if (detail.url && detail.url.startsWith('http')) {
        resolver({
          url: detail.url,
          mimeType: detail.mimeType || undefined,
          durationSec: detail.durationSec && detail.durationSec > 0 ? detail.durationSec : undefined,
        });
      } else {
        resolver(null);
      }
    }
  });
}

function decodeBase64Slice(b64: string): Uint8Array {
  const bin = window.atob(b64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) {
    bytes[i] = bin.charCodeAt(i);
  }
  return bytes;
}

function ensureNativeDownloadListener(): void {
  if (nativeDownloadListenerAttached || typeof window === 'undefined') return;
  nativeDownloadListenerAttached = true;

  window.addEventListener('musicfy-native-audio-download-chunk', (event: Event) => {
    const detail = (event as CustomEvent<{ requestId?: string; chunk?: string }>).detail;
    if (!detail?.requestId || !detail.chunk) return;
    const entry = pendingNativeDownloads.get(detail.requestId);
    if (!entry) return;
    try {
      entry.chunks.push(decodeBase64Slice(detail.chunk));
    } catch {
      window.clearTimeout(entry.timer);
      pendingNativeDownloads.delete(detail.requestId);
      entry.resolve(null);
    }
  });

  window.addEventListener('musicfy-native-audio-download-done', (event: Event) => {
    const detail = (
      event as CustomEvent<{ requestId?: string; ok?: boolean; mimeType?: string }>
    ).detail;
    if (!detail?.requestId) return;
    const entry = pendingNativeDownloads.get(detail.requestId);
    if (!entry) return;
    window.clearTimeout(entry.timer);
    pendingNativeDownloads.delete(detail.requestId);
    if (detail.ok && entry.chunks.length > 0) {
      const mime = detail.mimeType || 'audio/mp4';
      const parts: BlobPart[] = entry.chunks.map((c) => new Uint8Array(c));
      entry.resolve(new Blob(parts, { type: mime }));
    } else {
      entry.resolve(null);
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
  preferAlt = false,
  rawQuery = false
): Promise<Array<{ videoId: string; durationSec?: number; title?: string; author?: string }>> {
  const bridge = typeof window !== 'undefined' ? window.MusicfyNativeBg : undefined;
  if (!bridge?.resolveMediaAsync && !bridge?.resolveMediaAsyncEx) return [];

  ensureNativeResolveListener();
  const requestId = `res_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;

  return new Promise((resolve) => {
    const timer = window.setTimeout(() => {
      pendingNativeResolves.delete(requestId);
      resolve([]);
    }, 6500);

    pendingNativeResolves.set(requestId, (items) => {
      window.clearTimeout(timer);
      resolve(items.filter((i) => isValidMediaId(i.videoId)));
    });

    try {
      if (bridge.resolveMediaAsyncEx) {
        bridge.resolveMediaAsyncEx(
          requestId,
          query,
          skipRawIds.join(','),
          Math.round(targetDurationSec || 0),
          preferAlt,
          rawQuery
        );
      } else {
        bridge.resolveMediaAsync!(
          requestId,
          query,
          skipRawIds.join(','),
          Math.round(targetDurationSec || 0),
          preferAlt
        );
      }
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
  preferAlt = false,
  rawQuery = false
): Promise<Array<{ videoId: string; durationSec?: number; title?: string; author?: string }>> {
  const searchQuery = rawQuery ? query : preferAlt ? `${query} lyric` : `${query} official audio`;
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
    {
      url: `https://invidious.nerdvpn.de/api/v1/search?q=${encodeURIComponent(searchQuery)}&type=video`,
      kind: 'invidious' as const,
    },
  ];

  const minDur = rawQuery ? 45 : 75;
  const maxDur = rawQuery ? 900 : 660;

  try {
    const firstValid = await Promise.any(
      endpoints.map(async (ep) => {
        const controller = new AbortController();
        const timer = window.setTimeout(() => controller.abort(), 3200);
        try {
          const res = await fetch(ep.url, { signal: controller.signal });
          if (!res.ok) throw new Error('HTTP error');
          const json = await res.json();

          const rawList: Array<{ videoId: string; title: string; author: string; durationSec: number }> = [];
          if (ep.kind === 'piped' && Array.isArray((json as { items?: unknown[] })?.items)) {
            for (const item of (json as { items: Array<Record<string, unknown>> }).items) {
              const vid = extractVideoIdFromUrlOrId(String(item.url || ''));
              const dur = Number(item.duration || 0);
              if (!vid || skipSet.has(vid) || dur < minDur || dur > maxDur) continue;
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
              if (!vid || skipSet.has(vid) || dur < minDur || dur > maxDur) continue;
              rawList.push({
                videoId: vid,
                title: String(item.title || ''),
                author: String(item.author || 'Musisi'),
                durationSec: dur,
              });
            }
          }

          if (rawList.length === 0) throw new Error('No candidates');
          return rawList;
        } finally {
          window.clearTimeout(timer);
        }
      })
    );

    return firstValid
      .map((c) => ({
        ...c,
        score: scoreMediaCandidate(c.title, c.author, c.durationSec, targetDurationSec, preferAlt),
      }))
      .sort((a, b) => b.score - a.score)
      .slice(0, 10)
      .map((c) => ({ videoId: c.videoId, durationSec: c.durationSec, title: c.title, author: c.author }));
  } catch {
    return [];
  }
}

export async function resolveDirectAudioStreamClient(videoIdOrRef: string): Promise<DirectAudioStreamResult | null> {
  const videoId = decodeMediaRef(videoIdOrRef) || (isValidMediaId(videoIdOrRef) ? videoIdOrRef : null);
  if (!videoId) return null;

  const cached = directAudioStreamCache.get(videoId);
  if (cached && cached.expiresAt > Date.now()) {
    return cached.data;
  }

  const bridge = typeof window !== 'undefined' ? window.MusicfyNativeBg : undefined;
  if (bridge?.resolveAudioStreamAsync) {
    ensureNativeAudioStreamListener();
    const requestId = `aud_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
    const nativeRes = await new Promise<DirectAudioStreamResult | null>((resolve) => {
      const timer = window.setTimeout(() => {
        pendingNativeAudioStreams.delete(requestId);
        resolve(null);
      }, 4800);

      pendingNativeAudioStreams.set(requestId, (result) => {
        window.clearTimeout(timer);
        resolve(result);
      });

      try {
        bridge.resolveAudioStreamAsync!(requestId, videoId);
      } catch {
        window.clearTimeout(timer);
        pendingNativeAudioStreams.delete(requestId);
        resolve(null);
      }
    });

    if (nativeRes?.url) {
      directAudioStreamCache.set(videoId, {
        data: nativeRes,
        expiresAt: Date.now() + 90 * 60 * 1000,
      });
      return nativeRes;
    }
  }

  // Fallback to public Piped streams API (for client environments without backend proxy)
  const pipedHosts = ['https://pipedapi.kavin.rocks', 'https://api.piped.yt'];
  try {
    const res = await Promise.any(
      pipedHosts.map(async (host) => {
        const controller = new AbortController();
        const timer = window.setTimeout(() => controller.abort(), 3200);
        try {
          const r = await fetch(`${host}/streams/${encodeURIComponent(videoId)}`, {
            signal: controller.signal,
          });
          if (!r.ok) throw new Error('HTTP error');
          const data = (await r.json()) as {
            duration?: number;
            audioStreams?: Array<{ url?: string; mimeType?: string; bitrate?: number }>;
          };
          const streams = Array.isArray(data.audioStreams) ? data.audioStreams : [];
          const best = [...streams]
            .filter((s) => s.url && s.url.startsWith('http'))
            .sort((a, b) => {
              const aMp4 = (a.mimeType || '').includes('mp4') ? 1 : 0;
              const bMp4 = (b.mimeType || '').includes('mp4') ? 1 : 0;
              if (aMp4 !== bMp4) return bMp4 - aMp4;
              return (b.bitrate || 0) - (a.bitrate || 0);
            })[0];
          if (!best?.url) throw new Error('No audio stream');
          return {
            url: best.url,
            mimeType: best.mimeType,
            durationSec: data.duration && data.duration > 0 ? Math.round(data.duration) : undefined,
          };
        } finally {
          window.clearTimeout(timer);
        }
      })
    );
    if (res?.url) {
      directAudioStreamCache.set(videoId, {
        data: res,
        expiresAt: Date.now() + 60 * 60 * 1000,
      });
      return res;
    }
  } catch {
    // ignore
  }

  return null;
}

async function downloadViaNativeAndroidBridge(
  videoId: string,
  quality: AudioQuality
): Promise<Blob | null> {
  const bridge = typeof window !== 'undefined' ? window.MusicfyNativeBg : undefined;
  if (!bridge?.downloadAudioOfflineAsync || !isValidMediaId(videoId)) return null;

  ensureNativeDownloadListener();
  const requestId = `dl_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;

  return new Promise((resolve) => {
    const timer = window.setTimeout(() => {
      pendingNativeDownloads.delete(requestId);
      resolve(null);
    }, 35000);

    pendingNativeDownloads.set(requestId, {
      chunks: [],
      resolve,
      timer,
    });

    try {
      bridge.downloadAudioOfflineAsync!(requestId, videoId, quality);
    } catch {
      window.clearTimeout(timer);
      pendingNativeDownloads.delete(requestId);
      resolve(null);
    }
  });
}

export async function downloadFullTrackOfflineBlob(
  track: Track,
  quality: AudioQuality = 'lossless'
): Promise<Blob | null> {
  const candidateRefs: string[] = [];
  if (track.mediaRef && decodeMediaRef(track.mediaRef)) {
    candidateRefs.push(track.mediaRef);
  }

  if (candidateRefs.length === 0) {
    const resolved = await resolveFullTrackCandidates(`${track.title} ${track.artist}`, {
      durationSec: track.durationSec,
    }).catch(() => null);
    if (resolved) {
      for (const c of resolved.candidates ?? []) {
        if (c?.ref && !candidateRefs.includes(c.ref)) {
          candidateRefs.push(c.ref);
        }
      }
      if (resolved.mediaRef && !candidateRefs.includes(resolved.mediaRef)) {
        candidateRefs.unshift(resolved.mediaRef);
      }
    }
  }

  const candidateVideoIds = candidateRefs
    .map((ref) => decodeMediaRef(ref))
    .filter((id): id is string => Boolean(id));

  // 1. Native Android APK direct Java InnerTube downloader (CORS-free, full audio)
  if (isNativeAndroidApk() && window.MusicfyNativeBg?.downloadAudioOfflineAsync) {
    for (const vid of candidateVideoIds.slice(0, 2)) {
      const nativeBlob = await downloadViaNativeAndroidBridge(vid, quality);
      if (nativeBlob && nativeBlob.size > 16384) {
        return nativeBlob;
      }
    }
  }

  // 2. Express Full-Stack backend proxy endpoint (when running on Node/AI Studio server)
  if (hasBackendApiProxy()) {
    try {
      const qs = new URLSearchParams({
        q: `${track.title} ${track.artist}`,
        duration: String(Math.round(track.durationSec || 0)),
        quality,
      });
      if (candidateRefs[0]) {
        qs.set('ref', candidateRefs[0]);
      }
      const controller = new AbortController();
      const timer = window.setTimeout(() => controller.abort(), 40000);
      try {
        const res = await fetch(getApiEndpointUrl(`/api/dsp/offline-download?${qs.toString()}`), {
          credentials: 'same-origin',
          signal: controller.signal,
        });
        if (res.ok) {
          const ct = (res.headers.get('content-type') || '').toLowerCase();
          if (!ct.includes('text/html') && !ct.includes('application/json')) {
            const blob = await res.blob();
            if (blob.size > 16384) {
              return blob;
            }
          }
        }
      } finally {
        window.clearTimeout(timer);
      }
    } catch {
      // fall through to direct CORS mirror attempt
    }
  }

  // 3. Direct CORS stream fallback (works with CORS-enabled Piped hosts on Web/PWA)
  for (const vid of candidateVideoIds.slice(0, 2)) {
    const direct = await resolveDirectAudioStreamClient(vid).catch(() => null);
    if (!direct?.url) continue;
    try {
      const controller = new AbortController();
      const timer = window.setTimeout(() => controller.abort(), 25000);
      try {
        const res = await fetch(direct.url, { signal: controller.signal });
        if (res.ok) {
          const blob = await res.blob();
          if (blob.size > 16384) {
            return blob;
          }
        }
      } finally {
        window.clearTimeout(timer);
      }
    } catch {
      // try next candidate
    }
  }

  return null;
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
      const controller = new AbortController();
      const timer = window.setTimeout(() => controller.abort(), 7500);
      const url = getApiEndpointUrl(
        `/api/dsp/resolve?q=${encodeURIComponent(clean)}&duration=${targetDuration || 0}${preferAlt ? '&alt=1' : ''}${skipParam}`
      );
      const res = await fetch(url, { signal: controller.signal });
      window.clearTimeout(timer);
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

  // 2. Native Android APK direct Java InnerTube resolver + parallel CORS public mirrors fallback
  const skipRawIds = skipTokens
    .map((tok) => decodeMediaRef(tok) || tok)
    .filter((id): id is string => Boolean(id));
  const skipRawSet = new Set(skipRawIds);

  let rawMatches = await resolveViaNativeAndroidBridge(clean, skipRawIds, targetDuration, preferAlt, false);
  if (rawMatches.length === 0) {
    rawMatches = await resolveViaPublicCorsEndpoints(clean, skipRawSet, targetDuration, preferAlt, false);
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

export async function resolveVideoClipClient(params: {
  title: string;
  artist: string;
  durationSec?: number;
  skipRefs?: Iterable<string>;
}): Promise<VideoClipResolvedCandidate[]> {
  const title = params.title.trim();
  const artist = params.artist.trim();
  const targetDuration = Math.round(params.durationSec || 0);
  const skipTokens = Array.from(params.skipRefs ?? []).filter(Boolean);
  const skipRawSet = new Set(
    skipTokens.map((tok) => decodeMediaRef(tok) || tok).filter((id): id is string => Boolean(id))
  );

  const cacheKey = `${artist.toLowerCase()}::${title.toLowerCase()}::${targetDuration}`;
  if (skipTokens.length === 0) {
    const cached = videoClipClientCache.get(cacheKey);
    if (cached && cached.length > 0) {
      return cached;
    }
  }

  // 1. Express backend proxy if available
  if (hasBackendApiProxy()) {
    try {
      const qs = new URLSearchParams({
        q: `${artist} ${title}`,
        title,
        artist,
        duration: String(targetDuration),
      });
      if (skipTokens.length > 0) qs.set('skip', skipTokens.join(','));
      const controller = new AbortController();
      const timer = window.setTimeout(() => controller.abort(), 7500);
      const res = await fetch(getApiEndpointUrl(`/api/dsp/video-clip?${qs.toString()}`), {
        signal: controller.signal,
      });
      window.clearTimeout(timer);
      if (res.ok && (res.headers.get('content-type') || '').includes('application/json')) {
        const data = (await res.json()) as {
          mediaRef?: string | null;
          title?: string | null;
          author?: string | null;
          durationSec?: number | null;
          candidates?: VideoClipResolvedCandidate[];
        };
        const list: VideoClipResolvedCandidate[] = [];
        if (Array.isArray(data.candidates)) {
          for (const c of data.candidates) {
            if (c?.ref && !skipTokens.includes(c.ref)) list.push(c);
          }
        }
        if (list.length === 0 && data.mediaRef && !skipTokens.includes(data.mediaRef)) {
          list.push({
            ref: data.mediaRef,
            title: data.title || title,
            author: data.author || artist,
            durationSec: data.durationSec || targetDuration || 210,
          });
        }
        if (list.length > 0) {
          if (skipTokens.length === 0) videoClipClientCache.set(cacheKey, list);
          return list;
        }
      }
    } catch {
      // fall through to native / CORS resolution
    }
  }

  // 2. Native Android Java InnerTube OR Parallel CORS Search
  const cleanTitle = title.replace(/\s*[([].*?[\])]\s*/g, ' ').replace(/\s+/g, ' ').trim();
  const baseQuery = `${artist} ${cleanTitle}`.trim();
  const skipCsvList = Array.from(skipRawSet);

  let rawMatches = await resolveViaNativeAndroidBridge(
    `${baseQuery} official music video`,
    skipCsvList,
    targetDuration,
    false,
    true
  );
  if (rawMatches.length === 0) {
    rawMatches = await resolveViaNativeAndroidBridge(
      `${baseQuery} official video`,
      skipCsvList,
      targetDuration,
      false,
      true
    );
  }
  if (rawMatches.length === 0) {
    rawMatches = await resolveViaPublicCorsEndpoints(
      `${baseQuery} official music video`,
      skipRawSet,
      targetDuration,
      false,
      true
    );
  }

  const cleanTitleLower = cleanTitle.toLowerCase();
  const titleWords = cleanTitleLower.split(/[^a-z0-9]+/).filter((w) => w.length >= 2);

  const scored = rawMatches
    .filter((m) => !skipRawSet.has(m.videoId))
    .map((m) => {
      const mTitle = (m.title || title).trim();
      const mAuthor = (m.author || artist).trim();
      const lower = mTitle.toLowerCase();
      const authorLower = mAuthor.toLowerCase();
      let score = 0;

      if (authorLower.endsWith('- topic')) score -= 90;
      if (/\b(official\s*music\s*video|official\s*mv|official\s*video\s*clip)\b/.test(lower)) score += 70;
      else if (/\bofficial\s*video\b|\bmusic\s*video\b|\bmv\b/.test(lower)) score += 45;
      else if (/\bofficial\b/.test(lower)) score += 20;

      if (/\b(karaoke|instrumental|minus one|cover|lyric|lirik|reaction|tutorial|8d|slowed|reverb|sped up)\b/.test(lower)) {
        if (!/\b(karaoke|instrumental|cover|remix)\b/.test(cleanTitleLower)) {
          score -= 55;
        }
      }

      if (/\bvevo\b|\bofficial\b/i.test(authorLower)) score += 20;

      for (const w of titleWords) {
        if (lower.includes(w)) score += 12;
      }

      if (targetDuration > 0 && m.durationSec && m.durationSec > 0) {
        const diff = Math.abs(m.durationSec - targetDuration);
        if (diff > 180) score -= 30;
        else score -= diff * 0.4;
      }

      return {
        ref: encodeMediaRef(m.videoId),
        title: mTitle,
        author: mAuthor,
        durationSec: m.durationSec || targetDuration || 210,
        _score: score,
      };
    })
    .filter((c) => Boolean(c.ref) && c._score > -20)
    .sort((a, b) => b._score - a._score)
    .slice(0, 6)
    .map(({ _score: _s, ...rest }) => rest);

  if (skipTokens.length === 0 && scored.length > 0) {
    videoClipClientCache.set(cacheKey, scored);
  }
  return scored;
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

export async function suggestMusicClient(
  query: string,
  signal?: AbortSignal
): Promise<ClientSearchSuggestion[]> {
  const clean = query.trim();
  if (clean.length < 2) return [];

  if (hasBackendApiProxy()) {
    try {
      const res = await fetch(getApiEndpointUrl(`/api/dsp/suggest?q=${encodeURIComponent(clean)}&country=ID`), {
        signal,
      });
      if (res.ok && (res.headers.get('content-type') || '').includes('application/json')) {
        const data = (await res.json()) as { suggestions?: ClientSearchSuggestion[] };
        if (Array.isArray(data.suggestions)) return data.suggestions;
      }
    } catch {
      if (signal?.aborted) return [];
    }
  }

  try {
    const res = await fetch(
      `https://itunes.apple.com/search?term=${encodeURIComponent(clean)}&country=ID&entity=song&limit=10`,
      { signal }
    );
    if (!res.ok) return [];
    const data = (await res.json()) as { results?: ItunesSongRow[] };
    const out: ClientSearchSuggestion[] = [];
    const seenArtists = new Set<string>();
    const seenSongs = new Set<string>();

    for (const row of data.results ?? []) {
      if (!row.trackName || !row.artistName) continue;
      const artUrl = cloakArtworkUrl(row.artworkUrl100?.replace('100x100', '300x300'));
      const aKey = row.artistName.toLowerCase();
      if (!seenArtists.has(aKey) && out.filter((s) => s.type === 'artist').length < 3) {
        seenArtists.add(aKey);
        out.push({
          id: `sg_art_${row.artistId || aKey}`,
          type: 'artist',
          label: row.artistName,
          subtitle: `Artis · ${row.primaryGenreName || 'Musik'}`,
          query: row.artistName,
          artistName: row.artistName,
          artistRef: row.artistId ? encodeOpaqueToken(String(row.artistId), 0x73) : undefined,
          genre: row.primaryGenreName,
          artworkUrl: artUrl,
        });
      }
      const sKey = `${row.trackName.toLowerCase()}::${aKey}`;
      if (!seenSongs.has(sKey) && out.length < 8) {
        seenSongs.add(sKey);
        out.push({
          id: `sg_trk_${row.trackId || out.length}`,
          type: 'song',
          label: row.trackName,
          subtitle: `${row.artistName} · ${row.collectionName || 'Single'}`,
          query: `${row.trackName} ${row.artistName}`,
          artistName: row.artistName,
          genre: row.primaryGenreName,
          artworkUrl: artUrl,
          durationSec: row.trackTimeMillis ? Math.round(row.trackTimeMillis / 1000) : undefined,
        });
      }
    }
    return out;
  } catch {
    return [];
  }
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

interface ItunesPodcastRow {
  collectionId?: number;
  collectionName?: string;
  artistName?: string;
  primaryGenreName?: string;
  artworkUrl600?: string;
  artworkUrl100?: string;
  feedUrl?: string;
  trackCount?: number;
}

interface ItunesPodcastEpRow {
  trackId?: number;
  collectionId?: number;
  trackName?: string;
  collectionName?: string;
  artistName?: string;
  primaryGenreName?: string;
  description?: string;
  shortDescription?: string;
  episodeUrl?: string;
  releaseDate?: string;
  trackTimeMillis?: number;
  artworkUrl600?: string;
  artworkUrl160?: string;
}

function mapItunesPodcastShow(row: ItunesPodcastRow): PodcastShow | null {
  if (!row.collectionId || !row.collectionName) return null;
  const rawArt = row.artworkUrl600 || row.artworkUrl100?.replace('100x100', '600x600');
  return {
    id: `pod_${row.collectionId}`,
    podcastRef: encodeOpaqueToken(String(row.collectionId), 0x73),
    feedRef: row.feedUrl ? encodeOpaqueToken(row.feedUrl, 0x55) : undefined,
    title: row.collectionName,
    publisher: row.artistName || 'Kreator Podcast',
    genre: row.primaryGenreName || 'Podcast',
    coverUrl: cloakArtworkUrl(rawArt) || '/assets/aistudio/cover_viral.png',
    episodeCount: row.trackCount,
  };
}

export async function fetchFeaturedPodcastsClient(category?: string): Promise<PodcastShow[]> {
  if (hasBackendApiProxy()) {
    const catParam = category ? `&category=${encodeURIComponent(category)}` : '';
    const res = await fetch(getApiEndpointUrl(`/api/podcast/featured?country=ID${catParam}`));
    if (!res.ok) return [];
    const data = (await res.json()) as { podcasts?: PodcastShow[] };
    return Array.isArray(data.podcasts) ? data.podcasts : [];
  }

  const q = category && category !== 'Semua' ? `podcast indonesia ${category}` : 'podcast indonesia';
  try {
    const res = await fetch(
      `https://itunes.apple.com/search?term=${encodeURIComponent(q)}&country=ID&entity=podcast&limit=20`
    );
    if (!res.ok) return [];
    const data = (await res.json()) as { results?: ItunesPodcastRow[] };
    return (data.results ?? []).map(mapItunesPodcastShow).filter((p): p is PodcastShow => Boolean(p));
  } catch {
    return [];
  }
}

export async function searchPodcastsClient(query: string): Promise<{
  podcasts: PodcastShow[];
  episodes: PodcastEpisode[];
}> {
  const clean = query.trim();
  if (!clean) return { podcasts: [], episodes: [] };

  if (hasBackendApiProxy()) {
    const res = await fetch(getApiEndpointUrl(`/api/podcast/search?q=${encodeURIComponent(clean)}&country=ID`));
    if (!res.ok) throw new Error('Gagal mencari podcast.');
    const data = (await res.json()) as { podcasts?: PodcastShow[]; episodes?: PodcastEpisode[] };
    return {
      podcasts: Array.isArray(data.podcasts) ? data.podcasts : [],
      episodes: Array.isArray(data.episodes) ? data.episodes : [],
    };
  }

  const [showRes, epRes] = await Promise.all([
    fetch(`https://itunes.apple.com/search?term=${encodeURIComponent(clean)}&country=ID&entity=podcast&limit=18`),
    fetch(`https://itunes.apple.com/search?term=${encodeURIComponent(clean)}&country=ID&entity=podcastEpisode&limit=18`).catch(() => null),
  ]);
  if (!showRes.ok) throw new Error('Gagal mencari podcast.');
  const showJson = (await showRes.json()) as { results?: ItunesPodcastRow[] };
  const podcasts = (showJson.results ?? [])
    .map(mapItunesPodcastShow)
    .filter((p): p is PodcastShow => Boolean(p));

  const episodes: PodcastEpisode[] = [];
  if (epRes?.ok) {
    const epJson = (await epRes.json()) as { results?: ItunesPodcastEpRow[] };
    for (const row of epJson.results ?? []) {
      if (!row.trackName || !row.episodeUrl) continue;
      episodes.push({
        id: `ep_${row.trackId ?? episodes.length}`,
        podcastId: `pod_${row.collectionId ?? row.trackId ?? episodes.length}`,
        title: row.trackName,
        podcastTitle: row.collectionName || 'Podcast',
        publisher: row.artistName || 'Kreator Podcast',
        genre: row.primaryGenreName || 'Podcast',
        description: row.shortDescription || row.description || '',
        durationSec: row.trackTimeMillis ? Math.max(60, Math.round(row.trackTimeMillis / 1000)) : 1200,
        releaseDate: row.releaseDate ? row.releaseDate.slice(0, 10) : '',
        streamUrl: cloakAudioUrl(row.episodeUrl) || row.episodeUrl,
        coverUrl: cloakArtworkUrl(row.artworkUrl600 || row.artworkUrl160) || '/assets/aistudio/cover_viral.png',
      });
    }
  }
  return { podcasts, episodes };
}

export async function fetchPodcastEpisodesClient(show: PodcastShow): Promise<{
  show?: PodcastShow;
  episodes: PodcastEpisode[];
}> {
  if (hasBackendApiProxy()) {
    const params = new URLSearchParams({
      podcastRef: show.podcastRef,
      title: show.title,
      publisher: show.publisher,
    });
    if (show.feedRef) params.set('feedRef', show.feedRef);
    const res = await fetch(getApiEndpointUrl(`/api/podcast/episodes?${params.toString()}`));
    if (!res.ok) throw new Error('Gagal memuat daftar episode podcast.');
    const data = (await res.json()) as { show?: PodcastShow; episodes?: PodcastEpisode[] };
    return {
      show: data.show,
      episodes: Array.isArray(data.episodes) ? data.episodes : [],
    };
  }

  const collectionId = decodeOpaqueToken(show.podcastRef, 0x73, 120) || show.id.replace(/^pod_/, '');
  const res = await fetch(
    `https://itunes.apple.com/lookup?id=${encodeURIComponent(collectionId)}&entity=podcastEpisode&limit=30`
  );
  if (!res.ok) throw new Error('Gagal memuat daftar episode podcast.');
  const json = (await res.json()) as { results?: Array<ItunesPodcastRow & ItunesPodcastEpRow & { wrapperType?: string }> };
  const rows = json.results ?? [];
  const episodes: PodcastEpisode[] = [];
  for (const row of rows) {
    if (row.wrapperType === 'collection') continue;
    if (!row.trackName || !row.episodeUrl) continue;
    episodes.push({
      id: `ep_${row.trackId ?? episodes.length}`,
      podcastId: show.id,
      title: row.trackName,
      podcastTitle: row.collectionName || show.title,
      publisher: row.artistName || show.publisher,
      genre: show.genre || 'Podcast',
      description: row.shortDescription || row.description || '',
      durationSec: row.trackTimeMillis ? Math.max(60, Math.round(row.trackTimeMillis / 1000)) : 1200,
      releaseDate: row.releaseDate ? row.releaseDate.slice(0, 10) : '',
      streamUrl: cloakAudioUrl(row.episodeUrl) || row.episodeUrl,
      coverUrl: cloakArtworkUrl(row.artworkUrl600 || row.artworkUrl160) || show.coverUrl,
    });
  }
  return { show, episodes };
}
