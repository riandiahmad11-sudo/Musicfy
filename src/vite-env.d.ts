/// <reference types="vite/client" />
/// <reference types="vite-plugin-pwa/client" />

declare const __APP_VERSION__: string;
declare const __APP_BUILD_ID__: string;
declare const __APP_RELEASED_AT__: string;
declare const __APP_RELEASE_NOTES__: string;

interface MusicfyNativeBgBridge {
  getAppVersionName?: () => string;
  getAppVersionCode?: () => number;
  syncState?: (playing: boolean, title: string, artist: string, album: string) => void;
  stopPlayback?: () => void;
  openExternalUrl?: (url: string) => void;
  consumePendingAuthToken?: () => string;
  consumePendingAuthError?: () => string;
  resolveMediaAsync?: (
    requestId: string,
    query: string,
    skipCsv: string,
    targetDurationSec: number,
    preferAlt: boolean
  ) => void;
  resolveMediaAsyncEx?: (
    requestId: string,
    query: string,
    skipCsv: string,
    targetDurationSec: number,
    preferAlt: boolean,
    rawQuery: boolean
  ) => void;
  resolveAudioStreamAsync?: (requestId: string, videoId: string) => void;
  downloadAudioOfflineAsync?: (requestId: string, videoId: string, quality: string) => void;
}

interface Window {
  MusicfyNativeBg?: MusicfyNativeBgBridge;
}
