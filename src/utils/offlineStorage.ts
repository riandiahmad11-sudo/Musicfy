import { AudioQuality, Track } from '../types';
import { renderTrackWavBlob } from './audioSynth';
import { cloakAudioUrl } from './mediaCloak';
import { downloadFullTrackOfflineBlob } from './mediaResolverClient';

const DB_NAME = 'musicfy_offline_db';
const DB_VERSION = 2;
const STORE_NAME = 'offline_tracks';
const GROUP_STORE_NAME = 'offline_groups';

export interface OfflineTrackRecord {
  id: string;
  trackId?: string;
  ownerUid?: string;
  track: Track;
  quality: AudioQuality;
  sizeBytes: number;
  savedAt: number;
  audioBlob: Blob;
}

export interface OfflinePlaylistGroup {
  id: string;
  ownerUid: string;
  name: string;
  description?: string;
  trackIds: string[];
  createdAt: number;
  updatedAt: number;
}

function makeOfflineKey(trackId: string, ownerUid = 'guest'): string {
  return `${ownerUid || 'guest'}::${trackId}`;
}

function openOfflineDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME, { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains(GROUP_STORE_NAME)) {
        db.createObjectStore(GROUP_STORE_NAME, { keyPath: 'id' });
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

export async function fetchAudioBlobChunked(
  url: string,
  options?: { maxTotalBytes?: number; chunkBytes?: number; signal?: AbortSignal }
): Promise<Blob | null> {
  const maxTotalBytes = options?.maxTotalBytes ?? 64 * 1024 * 1024;
  const chunkBytes = options?.chunkBytes ?? 2 * 1024 * 1024;
  const parts: BlobPart[] = [];
  let offset = 0;
  let totalKnown = Infinity;
  let contentType = 'audio/mpeg';

  while (offset < totalKnown && offset < maxTotalBytes) {
    const end = Math.min(offset + chunkBytes - 1, maxTotalBytes - 1);
    const res = await fetch(url, {
      credentials: 'same-origin',
      headers: { Range: `bytes=${offset}-${end}` },
      signal: options?.signal,
    });
    if (!res.ok && res.status !== 206) {
      return null;
    }
    const ct = res.headers.get('content-type');
    if (ct && !ct.includes('octet-stream')) {
      contentType = ct.split(';')[0].trim();
    }
    const buf = await res.arrayBuffer();
    if (buf.byteLength === 0) break;
    parts.push(buf);

    if (res.status === 200) {
      break;
    }

    const cr = res.headers.get('content-range') || '';
    const match = cr.match(/bytes\s+(\d+)-(\d+)\/(\d+|\*)/i);
    if (match) {
      const rangeEnd = Number(match[2]);
      const total = match[3] === '*' ? Infinity : Number(match[3]);
      totalKnown = Number.isFinite(total) ? total : Infinity;
      offset = rangeEnd + 1;
      if (offset >= totalKnown) break;
    } else {
      offset += buf.byteLength;
      if (buf.byteLength < chunkBytes) break;
    }
  }

  if (parts.length === 0) return null;
  return new Blob(parts, { type: contentType });
}

export async function saveTrackOffline(
  track: Track,
  quality: AudioQuality = 'lossless',
  ownerUid = 'guest'
): Promise<OfflineTrackRecord> {
  let audioBlob: Blob | null = null;
  const cloakedStream = cloakAudioUrl(track.streamUrl);
  if (
    cloakedStream &&
    (cloakedStream.startsWith('/api/media/stream?') ||
      cloakedStream.startsWith('/api/dsp/proxy?') ||
      cloakedStream.startsWith('/api/podcast/stream?') ||
      cloakedStream.startsWith('/api/musician/stream/'))
  ) {
    try {
      if (cloakedStream.startsWith('/api/podcast/stream?')) {
        audioBlob = await fetchAudioBlobChunked(cloakedStream, { maxTotalBytes: 64 * 1024 * 1024 });
      } else {
        const res = await fetch(cloakedStream, { credentials: 'same-origin' });
        if (res.ok) {
          audioBlob = await res.blob();
        }
      }
    } catch {
      audioBlob = null;
    }
  }
  if (!audioBlob) {
    if (track.source === 'musicfy_ai') {
      audioBlob = renderTrackWavBlob(track, quality);
    } else {
      audioBlob = await downloadFullTrackOfflineBlob(track, quality);
      if (!audioBlob) {
        throw new Error(
          `Gagal mengunduh "${track.title}" untuk mode offline. Pastikan koneksi internet aktif lalu coba lagi.`
        );
      }
    }
  }
  const uid = ownerUid || 'guest';
  const record: OfflineTrackRecord = {
    id: makeOfflineKey(track.id, uid),
    trackId: track.id,
    ownerUid: uid,
    track,
    quality,
    sizeBytes: audioBlob.size,
    savedAt: Date.now(),
    audioBlob,
  };
  const db = await openOfflineDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    tx.objectStore(STORE_NAME).put(record);
    tx.oncomplete = () => resolve(record);
    tx.onerror = () => reject(tx.error);
  });
}

export async function removeTrackOffline(trackId: string, ownerUid = 'guest'): Promise<void> {
  const db = await openOfflineDb();
  const uid = ownerUid || 'guest';
  const scopedKey = makeOfflineKey(trackId, uid);
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    const store = tx.objectStore(STORE_NAME);
    store.delete(scopedKey);
    if (uid === 'guest') {
      store.delete(trackId);
    }
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

export async function getOfflineTrack(trackId: string, ownerUid = 'guest'): Promise<OfflineTrackRecord | null> {
  const db = await openOfflineDb();
  const uid = ownerUid || 'guest';
  const scopedKey = makeOfflineKey(trackId, uid);
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readonly');
    const store = tx.objectStore(STORE_NAME);
    const req = store.get(scopedKey);
    req.onsuccess = () => {
      const found = req.result as OfflineTrackRecord | undefined;
      if (found) {
        resolve(found);
        return;
      }
      if (uid === 'guest') {
        const legacyReq = store.get(trackId);
        legacyReq.onsuccess = () => resolve((legacyReq.result as OfflineTrackRecord | undefined) ?? null);
        legacyReq.onerror = () => reject(legacyReq.error);
      } else {
        resolve(null);
      }
    };
    req.onerror = () => reject(req.error);
  });
}

export async function getAllOfflineTracks(ownerUid = 'guest'): Promise<OfflineTrackRecord[]> {
  const db = await openOfflineDb();
  const uid = ownerUid || 'guest';
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readonly');
    const req = tx.objectStore(STORE_NAME).getAll();
    req.onsuccess = () => {
      const all = (req.result as OfflineTrackRecord[]) ?? [];
      const filtered = all.filter((rec) => {
        if (rec.ownerUid) return rec.ownerUid === uid;
        return uid === 'guest';
      });
      resolve(filtered);
    };
    req.onerror = () => reject(req.error);
  });
}

export async function getAllOfflineGroups(ownerUid = 'guest'): Promise<OfflinePlaylistGroup[]> {
  const db = await openOfflineDb();
  const uid = ownerUid || 'guest';
  return new Promise((resolve, reject) => {
    const tx = db.transaction(GROUP_STORE_NAME, 'readonly');
    const req = tx.objectStore(GROUP_STORE_NAME).getAll();
    req.onsuccess = () => {
      const all = (req.result as OfflinePlaylistGroup[]) ?? [];
      const filtered = all
        .filter((g) => (g.ownerUid || 'guest') === uid)
        .sort((a, b) => b.updatedAt - a.updatedAt);
      resolve(filtered);
    };
    req.onerror = () => reject(req.error);
  });
}

export async function saveOfflineGroup(group: OfflinePlaylistGroup): Promise<OfflinePlaylistGroup> {
  const db = await openOfflineDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(GROUP_STORE_NAME, 'readwrite');
    tx.objectStore(GROUP_STORE_NAME).put(group);
    tx.oncomplete = () => resolve(group);
    tx.onerror = () => reject(tx.error);
  });
}

export async function deleteOfflineGroup(groupId: string): Promise<void> {
  const db = await openOfflineDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(GROUP_STORE_NAME, 'readwrite');
    tx.objectStore(GROUP_STORE_NAME).delete(groupId);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  const kb = bytes / 1024;
  if (kb < 1024) return `${kb.toFixed(1)} KB`;
  return `${(kb / 1024).toFixed(1)} MB`;
}

export function formatTimeSec(seconds: number): string {
  const safe = Math.max(0, Math.floor(seconds));
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${mins}:${secs.toString().padStart(2, '0')}`;
}
