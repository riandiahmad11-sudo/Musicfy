import { LyricLine } from '../types';
import { hasBackendApiProxy } from './mediaCloak';

interface LrcLibItem {
  id?: number;
  trackName?: string;
  artistName?: string;
  duration?: number;
  syncedLyrics?: string;
  plainLyrics?: string;
}

function parseLrcPayload(
  chosen: LrcLibItem,
  cleanArtist: string,
  targetDuration: number
): { lines: LyricLine[]; synced: boolean } {
  if (chosen.syncedLyrics) {
    const rawEntries: Array<{ timeSec: number; text: string }> = [];
    const metadataLinePattern =
      /^(composer|lyricist|lyrics\s*by|produced\s*by|written\s*by|arranger|music\s*by|title|artist|album)\s*[:：]/i;
    const timestampRegex = /\[(\d+):(\d+(?:\.\d+)?)\]/g;
    for (const raw of chosen.syncedLyrics.split('\n')) {
      const matches = Array.from(raw.matchAll(timestampRegex));
      if (matches.length === 0) continue;
      const cleanText = raw.replace(timestampRegex, '').trim();
      for (const m of matches) {
        const timeSec = Number((Number(m[1]) * 60 + Number(m[2])).toFixed(2));
        if (
          timeSec <= 3.0 &&
          (metadataLinePattern.test(cleanText) ||
            (cleanText.includes(' - ') && cleanText.toLowerCase().includes(cleanArtist.toLowerCase())))
        ) {
          continue;
        }
        rawEntries.push({ timeSec, text: cleanText });
      }
    }

    rawEntries.sort((a, b) => a.timeSec - b.timeSec);

    const lines: LyricLine[] = [];
    for (let i = 0; i < rawEntries.length; i++) {
      const entry = rawEntries[i];
      if (!entry.text) continue;
      const nextEntry = rawEntries[i + 1];
      const endTimeSec = nextEntry
        ? nextEntry.timeSec
        : chosen.duration || targetDuration || entry.timeSec + 6;
      lines.push({
        timeSec: entry.timeSec,
        endTimeSec: Math.max(entry.timeSec + 0.5, Number(endTimeSec.toFixed(2))),
        text: entry.text,
      });
    }
    if (lines.length > 0) {
      return { lines, synced: true };
    }
  }

  const plainLines = (chosen.plainLyrics || '')
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean);
  if (plainLines.length > 0) {
    const totalDur = targetDuration > 0 ? targetDuration : chosen.duration || 210;
    const step = totalDur / Math.max(1, plainLines.length + 1);
    const lines: LyricLine[] = plainLines.map((text, idx) => ({
      timeSec: Number(((idx + 1) * step).toFixed(2)),
      endTimeSec: Number(((idx + 2) * step).toFixed(2)),
      text,
    }));
    return { lines, synced: false };
  }

  return { lines: [], synced: false };
}

async function fetchDirectLrcLib(
  title: string,
  artist: string,
  targetDuration: number
): Promise<{ lines: LyricLine[]; synced: boolean } | null> {
  const cleanTitle =
    title.replace(/\s*[([].*?[\])]\s*/g, ' ').replace(/\.\.\.$/, '').trim() || title;
  const cleanArtist = artist.split(/[,&]/)[0].trim() || artist;

  const queryUrl = async (url: string): Promise<LrcLibItem[]> => {
    const controller = new AbortController();
    const timer = window.setTimeout(() => controller.abort(), 3500);
    try {
      const res = await fetch(url, { signal: controller.signal });
      if (!res.ok) return [];
      const json = (await res.json()) as unknown;
      return Array.isArray(json) ? (json as LrcLibItem[]) : [];
    } catch {
      return [];
    } finally {
      window.clearTimeout(timer);
    }
  };

  const [exactCandidates, queryCandidates] = await Promise.all([
    queryUrl(
      `https://lrclib.net/api/search?artist_name=${encodeURIComponent(cleanArtist)}&track_name=${encodeURIComponent(cleanTitle)}`
    ),
    queryUrl(
      `https://lrclib.net/api/search?q=${encodeURIComponent(`${cleanTitle} ${cleanArtist}`)}`
    ),
  ]);
  const exactIdSet = new Set(exactCandidates.map((c) => c.id));
  const mergedMap = new Map<string, LrcLibItem>();
  for (const item of [...exactCandidates, ...queryCandidates]) {
    const key = item.id ? String(item.id) : `${item.trackName || ''}-${item.artistName || ''}-${item.duration || 0}`;
    if (!mergedMap.has(key)) mergedMap.set(key, item);
  }
  const candidates = Array.from(mergedMap.values());
  if (candidates.length === 0) return null;

  const syncedCandidates = candidates.filter((c) => Boolean(c.syncedLyrics));
  let chosen: LrcLibItem | undefined;
  if (syncedCandidates.length > 0) {
    const scoreLrcCandidate = (item: LrcLibItem) => {
      const lrc = item.syncedLyrics || '';
      const linesCount = lrc.split('\n').filter((l) => /^\[\d+:\d+/.test(l)).length;
      const hasCentiseconds = /\[\d+:\d+\.\d{2}\]/.test(lrc) ? 12 : 0;
      const exactBoost = item.id && exactIdSet.has(item.id) ? 8 : 0;
      let durationScore = 0;
      if (targetDuration > 0) {
        if (typeof item.duration === 'number' && item.duration > 0) {
          const diff = Math.abs(item.duration - targetDuration);
          durationScore = diff <= 3 ? 25 - diff * 2 : -(diff * 4.5);
        } else {
          durationScore = -15;
        }
      }
      return Math.min(40, linesCount) + hasCentiseconds + exactBoost + durationScore;
    };
    chosen = [...syncedCandidates].sort((a, b) => scoreLrcCandidate(b) - scoreLrcCandidate(a))[0];
  } else {
    chosen = candidates.find((c) => Boolean(c.plainLyrics));
  }

  if (!chosen) return null;
  const parsed = parseLrcPayload(chosen, cleanArtist, targetDuration);
  return parsed.lines.length > 0 ? parsed : null;
}

export async function fetchLyricsWithFallback(
  title: string,
  artist: string,
  durationSec?: number
): Promise<{ lines: LyricLine[]; synced: boolean } | null> {
  const targetDuration = Math.round(durationSec || 0);

  if (hasBackendApiProxy()) {
    const params = new URLSearchParams({
      title,
      artist,
      duration: String(targetDuration),
    });
    const controller = new AbortController();
    const timer = window.setTimeout(() => controller.abort(), 3500);
    try {
      const res = await fetch(`/api/lyrics?${params.toString()}`, { signal: controller.signal });
      const cType = (res.headers.get('content-type') || '').toLowerCase();
      if (res.ok && cType.includes('application/json')) {
        const data = (await res.json()) as { lines?: LyricLine[]; synced?: boolean };
        if (Array.isArray(data.lines) && data.lines.length > 0) {
          return { lines: data.lines, synced: Boolean(data.synced) };
        }
      }
    } catch {
      // fall through to direct lrclib client query
    } finally {
      window.clearTimeout(timer);
    }
  }

  return fetchDirectLrcLib(title, artist, targetDuration);
}
