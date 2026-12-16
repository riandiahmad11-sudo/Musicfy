import { decodeOpaqueToken } from './mediaCloak';

export interface YTPlayerInstance {
  loadVideoById: (videoId: string, startSeconds?: number) => void;
  cueVideoById: (videoId: string, startSeconds?: number) => void;
  playVideo: () => void;
  pauseVideo: () => void;
  stopVideo: () => void;
  seekTo: (seconds: number, allowSeekAhead: boolean) => void;
  setVolume: (volume: number) => void;
  mute: () => void;
  unMute: () => void;
  getCurrentTime: () => number;
  getDuration: () => number;
  getPlayerState: () => number;
  getIframe?: () => HTMLIFrameElement;
  destroy: () => void;
}

export interface YTNamespace {
  Player: new (
    element: HTMLElement | string,
    options: {
      width?: string | number;
      height?: string | number;
      videoId?: string;
      playerVars?: Record<string, string | number>;
      events?: {
        onReady?: (event: { target: YTPlayerInstance }) => void;
        onStateChange?: (event: { data: number; target: YTPlayerInstance }) => void;
        onError?: (event: { data: number; target: YTPlayerInstance }) => void;
      };
    }
  ) => YTPlayerInstance;
  PlayerState: {
    UNSTARTED: number;
    ENDED: number;
    PLAYING: number;
    PAUSED: number;
    BUFFERING: number;
    CUED: number;
  };
}

declare global {
  interface Window {
    YT?: YTNamespace;
    onYouTubeIframeAPIReady?: () => void;
  }
}

let apiPromise: Promise<YTNamespace> | null = null;

export function loadYouTubeIframeApi(): Promise<YTNamespace> {
  if (typeof window === 'undefined') {
    return Promise.reject(new Error('Window not available'));
  }
  if (window.YT?.Player) {
    return Promise.resolve(window.YT);
  }
  if (apiPromise) {
    return apiPromise;
  }

  apiPromise = new Promise<YTNamespace>((resolve, reject) => {
    let settled = false;
    let pollTimer: number | null = null;
    let timeoutTimer: number | null = null;

    const cleanup = () => {
      if (pollTimer !== null) {
        window.clearInterval(pollTimer);
        pollTimer = null;
      }
      if (timeoutTimer !== null) {
        window.clearTimeout(timeoutTimer);
        timeoutTimer = null;
      }
    };

    const succeed = (yt: YTNamespace) => {
      if (settled) return;
      settled = true;
      cleanup();
      resolve(yt);
    };

    const fail = (err: Error) => {
      if (settled) return;
      settled = true;
      cleanup();
      apiPromise = null;
      const staleTag = document.querySelector('script[data-mfy-stream="1"]');
      if (staleTag && !window.YT?.Player) {
        staleTag.remove();
      }
      reject(err);
    };

    const previousReady = window.onYouTubeIframeAPIReady;
    window.onYouTubeIframeAPIReady = () => {
      if (previousReady) {
        try {
          previousReady();
        } catch {
          // ignore previous ready callback failure
        }
      }
      if (window.YT?.Player) {
        succeed(window.YT);
      } else {
        fail(new Error('Stream player initialization failed'));
      }
    };

    let existingScript = document.querySelector('script[data-mfy-stream="1"]') as HTMLScriptElement | null;
    if (existingScript && !window.YT?.Player) {
      // Remove potentially failed/stalled script tag before retrying cleanly
      existingScript.remove();
      existingScript = null;
    }

    if (!existingScript) {
      const moduleSrc = decodeOpaqueToken('CCY2AAw1CwVgdk8ttYGD0N6ZveiowuGY8dzouarC0xMPEA', 0x2d);
      if (!moduleSrc) {
        fail(new Error('Failed to load stream module'));
        return;
      }
      const tag = document.createElement('script');
      tag.src = moduleSrc;
      tag.async = true;
      tag.setAttribute('data-mfy-stream', '1');
      tag.onerror = () => fail(new Error('Failed to load stream module'));
      document.head.appendChild(tag);
    }

    // Fallback poll in case ready callback already fired or script finished loading
    pollTimer = window.setInterval(() => {
      if (window.YT?.Player) {
        succeed(window.YT);
      }
    }, 120);

    timeoutTimer = window.setTimeout(() => {
      if (window.YT?.Player) {
        succeed(window.YT);
      } else {
        fail(new Error('Timed out waiting for stream module'));
      }
    }, 20000);
  });

  return apiPromise;
}
