// Shared URL & reference cloaking helpers (isomorphic: Node & Browser)

const CLK_KEY = [0x4d, 0x66, 0x79, 0x32, 0x36, 0x5f, 0x73, 0x74, 0x72, 0x6d, 0x4b, 0x79];
const MEDIA_ID_RE = /^[a-zA-Z0-9_-]{6,20}$/;

const B64_ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';

function bytesToBase64Url(bytes: Uint8Array): string {
  let out = '';
  for (let i = 0; i < bytes.length; i += 3) {
    const b0 = bytes[i];
    const hasB1 = i + 1 < bytes.length;
    const hasB2 = i + 2 < bytes.length;
    const b1 = hasB1 ? bytes[i + 1] : 0;
    const b2 = hasB2 ? bytes[i + 2] : 0;
    const triplet = (b0 << 16) | (b1 << 8) | b2;
    out += B64_ALPHABET[(triplet >> 18) & 63];
    out += B64_ALPHABET[(triplet >> 12) & 63];
    if (hasB1) out += B64_ALPHABET[(triplet >> 6) & 63];
    if (hasB2) out += B64_ALPHABET[triplet & 63];
  }
  return out;
}

function base64UrlToBytes(input: string): Uint8Array | null {
  const clean = input.replace(/=+$/, '');
  if (!clean || !/^[A-Za-z0-9_-]+$/.test(clean) || clean.length % 4 === 1) {
    return null;
  }
  const vals = new Int16Array(clean.length);
  for (let i = 0; i < clean.length; i++) {
    const idx = B64_ALPHABET.indexOf(clean[i]);
    if (idx < 0) return null;
    vals[i] = idx;
  }
  const outLen = Math.floor((clean.length * 3) / 4);
  const bytes = new Uint8Array(outLen);
  let p = 0;
  for (let i = 0; i < clean.length; i += 4) {
    const c0 = vals[i];
    const c1 = vals[i + 1] ?? 0;
    const c2 = vals[i + 2] ?? 0;
    const c3 = vals[i + 3] ?? 0;
    const triplet = (c0 << 18) | (c1 << 12) | (c2 << 6) | c3;
    if (p < outLen) bytes[p++] = (triplet >> 16) & 0xff;
    if (i + 2 < clean.length && p < outLen) bytes[p++] = (triplet >> 8) & 0xff;
    if (i + 3 < clean.length && p < outLen) bytes[p++] = triplet & 0xff;
  }
  return bytes;
}

function xorTransform(bytes: Uint8Array, seed = 0x5a): Uint8Array {
  const out = new Uint8Array(bytes.length);
  for (let i = 0; i < bytes.length; i++) {
    out[i] = bytes[i] ^ CLK_KEY[i % CLK_KEY.length] ^ ((seed + i * 7) & 0xff);
  }
  return out;
}

export function isValidMediaId(id: unknown): id is string {
  return typeof id === 'string' && MEDIA_ID_RE.test(id);
}

export function encodeMediaRef(rawId: string): string {
  if (!isValidMediaId(rawId)) return '';
  if (rawId.startsWith('mfr_')) return rawId;
  const rawBytes = new TextEncoder().encode(rawId);
  return `mfr_${bytesToBase64Url(xorTransform(rawBytes, 0x39))}`;
}

export function decodeMediaRef(tokenOrId: unknown): string | null {
  if (typeof tokenOrId !== 'string') return null;
  const trimmed = tokenOrId.trim();
  if (!trimmed) return null;
  if (trimmed.startsWith('mfr_')) {
    const raw = base64UrlToBytes(trimmed.slice(4));
    if (!raw || raw.length > 64) return null;
    try {
      const decoded = new TextDecoder('utf-8', { fatal: true }).decode(xorTransform(raw, 0x39));
      return isValidMediaId(decoded) ? decoded : null;
    } catch {
      return null;
    }
  }
  return isValidMediaId(trimmed) ? trimmed : null;
}

export function encodeOpaqueToken(rawText: string, seed = 0x6b): string {
  if (!rawText) return '';
  const rawBytes = new TextEncoder().encode(rawText);
  return bytesToBase64Url(xorTransform(rawBytes, seed));
}

export function decodeOpaqueToken(token: unknown, seed = 0x6b, maxLen = 700): string | null {
  if (typeof token !== 'string') return null;
  const trimmed = token.trim();
  if (!trimmed || trimmed.length > 3200) return null;
  const raw = base64UrlToBytes(trimmed);
  if (!raw || raw.length === 0 || raw.length > maxLen) return null;
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(xorTransform(raw, seed));
  } catch {
    return null;
  }
}

export function hashShortId(raw: string): string {
  let h1 = 0x811c9dc5;
  let h2 = 0x9e3779b9;
  for (let i = 0; i < raw.length; i++) {
    const ch = raw.charCodeAt(i);
    h1 ^= ch;
    h1 = Math.imul(h1, 0x01000193) >>> 0;
    h2 ^= ch + i;
    h2 = Math.imul(h2, 0x85ebca6b) >>> 0;
  }
  return `${h1.toString(36)}${h2.toString(36)}`.slice(0, 10);
}

const ARTWORK_ROOT_HASH = '29fmlr1792';
const ARTWORK_HOST_HASHES = new Set(['1yfh23lxov', '1wbhfn65q3']);
const AUDIO_HOST_HASH = '1obphej1m6';

function isCloakableArtworkHost(hostname: string): boolean {
  const lower = hostname.toLowerCase();
  if (ARTWORK_HOST_HASHES.has(hashShortId(lower))) return true;
  const parts = lower.split('.');
  if (parts.length >= 3 && /^[a-z0-9-]+$/.test(parts[0])) {
    return hashShortId(parts.slice(-2).join('.')) === ARTWORK_ROOT_HASH;
  }
  return false;
}

function isCloakableAudioHost(hostname: string): boolean {
  return hashShortId(hostname.toLowerCase()) === AUDIO_HOST_HASH;
}

export function hasBackendApiProxy(): boolean {
  if (typeof window === 'undefined') return true;
  const apiBase = ((import.meta as unknown as { env?: Record<string, string | undefined> }).env?.VITE_API_BASE_URL || '').trim();
  if (apiBase) return true;
  if (window.MusicfyNativeBg) return false;
  const proto = window.location.protocol;
  if (proto === 'capacitor:' || proto === 'ionic:' || proto === 'file:') return false;
  const host = window.location.hostname;
  if (host.endsWith('.github.io')) return false;
  if (host === 'localhost' && window.location.port === '') return false;
  return true;
}

export function isNativeAndroidApk(): boolean {
  if (typeof window === 'undefined') return false;
  if (window.MusicfyNativeBg) return true;
  const proto = window.location.protocol;
  if (proto === 'capacitor:' || proto === 'ionic:') return true;
  return window.location.hostname === 'localhost' && window.location.port === '';
}

function getConfiguredApiBase(): string {
  return (
    ((import.meta as unknown as { env?: Record<string, string | undefined> }).env?.VITE_API_BASE_URL || '')
      .trim()
      .replace(/\/+$/, '')
  );
}

export function cloakArtworkUrl(rawUrl?: string | null): string | undefined {
  if (!rawUrl || typeof rawUrl !== 'string') return undefined;
  const trimmed = rawUrl.trim();
  if (!trimmed) return undefined;

  const directMode = isNativeAndroidApk() || !hasBackendApiProxy();
  const apiBase = getConfiguredApiBase();

  if (trimmed.startsWith('/api/media/art?')) {
    if (directMode) {
      const qs = trimmed.split('?')[1] || '';
      const tok = new URLSearchParams(qs).get('t');
      const decoded = tok ? decodeOpaqueToken(tok, 0x41, 700) : null;
      return decoded || undefined;
    }
    return apiBase ? `${apiBase}${trimmed}` : trimmed;
  }

  if (trimmed.startsWith('/src/assets/') || trimmed.startsWith('/assets/')) {
    return trimmed;
  }

  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'https:' && isCloakableArtworkHost(parsed.hostname)) {
      if (directMode) {
        return parsed.toString();
      }
      const cloaked = `/api/media/art?t=${encodeOpaqueToken(parsed.toString(), 0x41)}`;
      return apiBase ? `${apiBase}${cloaked}` : cloaked;
    }
  } catch {
    // ignore non-URL values
  }
  return trimmed;
}

export function cloakAudioUrl(rawUrl?: string | null): string | undefined {
  if (!rawUrl || typeof rawUrl !== 'string') return undefined;
  const trimmed = rawUrl.trim();
  if (!trimmed) return undefined;

  const directMode = isNativeAndroidApk() || !hasBackendApiProxy();
  const apiBase = getConfiguredApiBase();

  if (trimmed.startsWith('/api/media/stream?') || trimmed.startsWith('/api/dsp/proxy?')) {
    if (directMode) {
      const qs = trimmed.split('?')[1] || '';
      const tok = new URLSearchParams(qs).get('t');
      const decoded = tok ? decodeOpaqueToken(tok, 0x53, 700) : null;
      return decoded || trimmed;
    }
    return apiBase ? `${apiBase}${trimmed}` : trimmed;
  }

  if (trimmed.startsWith('/api/podcast/stream?')) {
    return apiBase ? `${apiBase}${trimmed}` : trimmed;
  }

  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'https:' && isCloakableAudioHost(parsed.hostname)) {
      if (directMode) {
        return parsed.toString();
      }
      const cloaked = `/api/media/stream?t=${encodeOpaqueToken(parsed.toString(), 0x53)}`;
      return apiBase ? `${apiBase}${cloaked}` : cloaked;
    }
  } catch {
    // ignore non-URL values
  }
  return trimmed;
}
