export const YOUTUBE_ID_REGEX = /^[A-Za-z0-9_-]{11}$/;

const YOUTUBE_THUMB_HOSTS = new Set([
  "i.ytimg.com",
  "img.youtube.com",
  "i1.ytimg.com",
  "i2.ytimg.com",
  "i3.ytimg.com",
  "i4.ytimg.com",
  "i9.ytimg.com",
]);

const YOUTUBE_LETTERBOXED_THUMB_PATH_REGEX =
  /^\/vi(?:_webp)?\/[A-Za-z0-9_-]{11}\/(?:hqdefault|sddefault|default|0)\.(?:jpg|webp)$/i;

/**
 * Detect 4:3 YouTube thumbnails (such as hqdefault.jpg returned by oEmbed)
 * that bake top/bottom black letterbox bars around 16:9 video frames.
 */
export function isYoutubeLetterboxedThumbnail(
  url: string | undefined
): boolean {
  if (!url) return false;
  try {
    const parsed = new URL(url);
    if (parsed.protocol !== "https:") return false;
    if (!YOUTUBE_THUMB_HOSTS.has(parsed.hostname.toLowerCase())) return false;
    return YOUTUBE_LETTERBOXED_THUMB_PATH_REGEX.test(parsed.pathname);
  } catch {
    return false;
  }
}

/**
 * Extra CSS scale utility to crop baked-in 4:3 YouTube letterbox bars
 * into a clean 1:1 full-bleed square frame (use inside an overflow-hidden box).
 */
export function getYoutubeSquareCropClass(url: string | undefined): string {
  return isYoutubeLetterboxedThumbnail(url) ? "scale-[1.35]" : "";
}

const YOUTUBE_URL_HOSTS = new Set([
  "youtu.be",
  "youtube.com",
  "m.youtube.com",
  "music.youtube.com",
  "youtube-nocookie.com",
]);

function parseYouTubeUrl(input: string): URL | null {
  const trimmed = input.trim();
  if (!trimmed || /\s/.test(trimmed)) return null;

  let parsed: URL;
  try {
    parsed = new URL(
      trimmed.startsWith("http://") || trimmed.startsWith("https://")
        ? trimmed
        : `https://${trimmed}`
    );
  } catch {
    return null;
  }

  if (parsed.protocol !== "https:" && parsed.protocol !== "http:") {
    return null;
  }

  const host = parsed.hostname.replace(/^www\./, "").toLowerCase();
  return YOUTUBE_URL_HOSTS.has(host) ? parsed : null;
}

/**
 * Detect whether an input string is a YouTube URL (without matching plain
 * search keywords like "youtube" or 11-character song titles).
 */
export function isYouTubeUrlInput(input: string): boolean {
  return parseYouTubeUrl(input) !== null;
}

/**
 * Extract an 11-character YouTube video ID strictly from a YouTube URL.
 */
export function extractYouTubeUrlVideoId(input: string): string | null {
  const parsed = parseYouTubeUrl(input);
  if (!parsed) return null;

  const host = parsed.hostname.replace(/^www\./, "").toLowerCase();

  if (host === "youtu.be") {
    const id = parsed.pathname.split("/").filter(Boolean)[0] ?? "";
    return YOUTUBE_ID_REGEX.test(id) ? id : null;
  }

  const vParam = parsed.searchParams.get("v");
  if (vParam && YOUTUBE_ID_REGEX.test(vParam)) {
    return vParam;
  }

  const segments = parsed.pathname.split("/").filter(Boolean);
  if (
    segments.length >= 2 &&
    (segments[0] === "shorts" ||
      segments[0] === "embed" ||
      segments[0] === "live" ||
      segments[0] === "v")
  ) {
    const candidate = segments[1];
    return YOUTUBE_ID_REGEX.test(candidate) ? candidate : null;
  }

  return null;
}

/**
 * Extract an 11-character YouTube video ID from standard watch, short, shorts,
 * embed, or YouTube Music URLs (or a raw 11-char video ID).
 */
export function extractYouTubeVideoId(input: string): string | null {
  const trimmed = input.trim();
  if (!trimmed) return null;

  if (YOUTUBE_ID_REGEX.test(trimmed)) {
    return trimmed;
  }

  return extractYouTubeUrlVideoId(trimmed);
}

export interface YTPlayerInstance {
  loadVideoById: (videoId: string) => void;
  cueVideoById: (videoId: string) => void;
  playVideo: () => void;
  pauseVideo: () => void;
  seekTo: (seconds: number, allowSeekAhead: boolean) => void;
  getCurrentTime: () => number;
  getDuration: () => number;
  getPlayerState: () => number;
  destroy: () => void;
}

interface YTNamespace {
  Player: new (
    element: HTMLElement | string,
    options: {
      videoId?: string;
      width?: string | number;
      height?: string | number;
      playerVars?: Record<string, string | number>;
      events?: {
        onReady?: (event: { target: YTPlayerInstance }) => void;
        onStateChange?: (event: {
          target: YTPlayerInstance;
          data: number;
        }) => void;
        onError?: (event: { data: number }) => void;
      };
    }
  ) => YTPlayerInstance;
  PlayerState: {
    UNSTARTED: -1;
    ENDED: 0;
    PLAYING: 1;
    PAUSED: 2;
    BUFFERING: 3;
    CUED: 5;
  };
}

declare global {
  interface Window {
    YT?: YTNamespace;
    onYouTubeIframeAPIReady?: () => void;
  }
}

let ytApiPromise: Promise<YTNamespace> | null = null;

/**
 * Idempotently load the official YouTube IFrame Player API script on the client.
 */
export function loadYouTubeIframeApi(): Promise<YTNamespace> {
  if (typeof window === "undefined") {
    return Promise.reject(
      new Error("YouTube IFrame API can only load in the browser")
    );
  }

  if (window.YT && typeof window.YT.Player === "function") {
    return Promise.resolve(window.YT);
  }

  if (ytApiPromise) {
    return ytApiPromise;
  }

  ytApiPromise = new Promise<YTNamespace>((resolve, reject) => {
    const previousCallback = window.onYouTubeIframeAPIReady;
    window.onYouTubeIframeAPIReady = () => {
      if (previousCallback) previousCallback();
      if (window.YT && typeof window.YT.Player === "function") {
        resolve(window.YT);
      } else {
        reject(new Error("YouTube IFrame API failed to initialize"));
      }
    };

    const existingScript = document.querySelector<HTMLScriptElement>(
      'script[src="https://www.youtube.com/iframe_api"]'
    );
    if (!existingScript) {
      const script = document.createElement("script");
      script.src = "https://www.youtube.com/iframe_api";
      script.async = true;
      script.onerror = () => {
        ytApiPromise = null;
        reject(new Error("YouTube IFrame API script failed to load"));
      };
      document.head.appendChild(script);
    }
  });

  return ytApiPromise;
}
