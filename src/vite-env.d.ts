/// <reference types="vite/client" />
/// <reference types="vite-plugin-pwa/client" />

declare const __APP_VERSION__: string;
declare const __APP_BUILD_ID__: string;
declare const __APP_RELEASED_AT__: string;
declare const __APP_RELEASE_NOTES__: string;

interface MusicfyNativeBgBridge {
  syncState?: (playing: boolean, title: string, artist: string, album: string) => void;
  stopPlayback?: () => void;
}

interface Window {
  MusicfyNativeBg?: MusicfyNativeBgBridge;
}
