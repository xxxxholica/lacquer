import { MAX_TOTAL_GROOVES } from "../constants/presets.ts";
import type { CatalogCandidate, LacquerDisc, LacquerEdge, TrackNode } from "../types/lacquer";
import type { PortableDiscV1 } from "./portableDisc.ts";
import { isValidItunesTrackId, sanitizeHttpsUrl } from "./urlSafety.ts";
import { extractYouTubeVideoId, YOUTUBE_ID_REGEX } from "./youtube.ts";

interface ITunesLookupItem {
  trackId?: number;
  trackName?: string;
  artistName?: string;
  releaseDate?: string;
  artworkUrl100?: string;
  previewUrl?: string;
  trackViewUrl?: string;
}

interface ITunesLookupResponse {
  resultCount?: number;
  results?: ITunesLookupItem[];
}

interface YouTubeOEmbedResponse {
  title?: string;
  author_name?: string;
  thumbnail_url?: string;
}

const REQUEST_TIMEOUT_MS = 8000;

// Session-only metadata caches (never persisted to localStorage)
const itunesTrackCache = new Map<string, CatalogCandidate>();
const youtubeTrackCache = new Map<string, CatalogCandidate>();

function createTimeoutSignal(
  externalSignal?: AbortSignal
): { signal: AbortSignal; cleanup: () => void } {
  const controller = new AbortController();
  const timer = setTimeout(() => {
    controller.abort();
  }, REQUEST_TIMEOUT_MS);

  const onExternalAbort = () => controller.abort();
  if (externalSignal) {
    if (externalSignal.aborted) {
      controller.abort();
    } else {
      externalSignal.addEventListener("abort", onExternalAbort, { once: true });
    }
  }

  return {
    signal: controller.signal,
    cleanup: () => {
      clearTimeout(timer);
      externalSignal?.removeEventListener("abort", onExternalAbort);
    },
  };
}

function mapITunesItem(item: ITunesLookupItem): CatalogCandidate | null {
  if (
    typeof item.trackId !== "number" ||
    !Number.isFinite(item.trackId) ||
    item.trackId <= 0 ||
    !item.trackName?.trim() ||
    !item.artistName?.trim()
  ) {
    return null;
  }

  const rawYear = item.releaseDate
    ? String(item.releaseDate).trim().slice(0, 4)
    : "";

  return {
    sourceType: "itunes",
    sourceId: String(item.trackId),
    title: item.trackName.trim().slice(0, 200),
    artist: item.artistName.trim().slice(0, 200),
    year: /^\d{4}$/.test(rawYear) ? rawYear : "----",
    artworkUrl:
      sanitizeHttpsUrl(
        item.artworkUrl100?.replace("100x100bb", "600x600bb")
      ) ?? "",
    previewUrl: sanitizeHttpsUrl(item.previewUrl),
    externalUrl: sanitizeHttpsUrl(item.trackViewUrl),
  };
}

/**
 * Search songs directly via the CORS-enabled iTunes Search API.
 */
export async function searchItunesTracks(
  rawTerm: string,
  externalSignal?: AbortSignal
): Promise<CatalogCandidate[]> {
  const term = rawTerm.trim();
  if (!term) {
    throw new Error("検索キーワードを入力してください。");
  }
  if (term.length > 120) {
    throw new Error("検索キーワードが長すぎます。");
  }

  const endpoint = `https://itunes.apple.com/search?term=${encodeURIComponent(
    term
  )}&entity=song&country=jp&limit=10`;

  const { signal, cleanup } = createTimeoutSignal(externalSignal);
  try {
    const res = await fetch(endpoint, {
      headers: { Accept: "application/json" },
      signal,
    });
    if (!res.ok) {
      throw new Error(`iTunes Search API エラー (${res.status})`);
    }
    const json = (await res.json()) as ITunesLookupResponse;
    const results = (json.results ?? [])
      .map(mapITunesItem)
      .filter((item): item is CatalogCandidate => item !== null);
    for (const item of results) {
      itunesTrackCache.set(item.sourceId, item);
    }
    return results;
  } catch (err) {
    if (err instanceof DOMException && err.name === "AbortError") {
      throw err;
    }
    if (err instanceof Error && err.message.includes("iTunes")) {
      throw err;
    }
    throw new Error(
      "iTunes APIへの接続に失敗しました。時間をおいて再度お試しください。"
    );
  } finally {
    cleanup();
  }
}

/**
 * Batch-resolve iTunes track IDs (tracks + YouTube artwork overlays) in a single Lookup API request.
 * Returns metadata even when a track has no 30-second preview URL.
 */
export async function lookupItunesTracks(
  trackIds: readonly string[],
  options?: { force?: boolean; signal?: AbortSignal }
): Promise<Map<string, CatalogCandidate>> {
  const uniqueIds: string[] = [];
  const seen = new Set<string>();
  const maxBatchIds = MAX_TOTAL_GROOVES * 2;
  for (const raw of trackIds) {
    const id = raw.trim();
    if (!isValidItunesTrackId(id) || seen.has(id)) continue;
    seen.add(id);
    uniqueIds.push(id);
    if (uniqueIds.length >= maxBatchIds) break;
  }

  const resolved = new Map<string, CatalogCandidate>();
  const missing: string[] = [];

  for (const id of uniqueIds) {
    const cached = options?.force ? undefined : itunesTrackCache.get(id);
    if (cached) {
      resolved.set(id, cached);
    } else {
      missing.push(id);
    }
  }

  if (missing.length === 0) {
    return resolved;
  }

  const endpoint = `https://itunes.apple.com/lookup?id=${encodeURIComponent(
    missing.join(",")
  )}&entity=song&country=jp`;

  const { signal, cleanup } = createTimeoutSignal(options?.signal);
  try {
    const res = await fetch(endpoint, {
      headers: { Accept: "application/json" },
      signal,
    });
    if (!res.ok) {
      throw new Error(`iTunes Lookup API エラー (${res.status})`);
    }
    const json = (await res.json()) as ITunesLookupResponse;
    for (const item of json.results ?? []) {
      const mapped = mapITunesItem(item);
      if (mapped) {
        itunesTrackCache.set(mapped.sourceId, mapped);
        if (seen.has(mapped.sourceId)) {
          resolved.set(mapped.sourceId, mapped);
        }
      }
    }
    return resolved;
  } finally {
    cleanup();
  }
}

/**
 * Look up a fresh 30-second preview URL for a single iTunes track ID.
 */
export async function lookupItunesPreviewUrl(
  trackId: string,
  options?: { force?: boolean; signal?: AbortSignal }
): Promise<string | null> {
  if (!isValidItunesTrackId(trackId)) return null;
  const map = await lookupItunesTracks([trackId], options);
  const track = map.get(trackId);
  return sanitizeHttpsUrl(track?.previewUrl) ?? null;
}

/**
 * Resolve a YouTube URL or 11-char video ID directly via YouTube's CORS-enabled oEmbed API.
 */
export async function fetchYoutubeTrack(
  rawUrlOrId: string,
  options?: { force?: boolean; signal?: AbortSignal }
): Promise<CatalogCandidate> {
  const input = rawUrlOrId.trim();
  if (!input) {
    throw new Error("YouTube URLを入力してください。");
  }
  if (input.length > 512) {
    throw new Error("URLが長すぎます。");
  }

  const videoId = extractYouTubeVideoId(input);
  if (!videoId || !YOUTUBE_ID_REGEX.test(videoId)) {
    throw new Error(
      "有効なYouTube URL（watch?v= / youtu.be/ / shorts/）を入力してください。"
    );
  }

  if (!options?.force) {
    const cached = youtubeTrackCache.get(videoId);
    if (cached) return cached;
  }

  const canonicalUrl = `https://www.youtube.com/watch?v=${videoId}`;
  const endpoint = `https://www.youtube.com/oembed?url=${encodeURIComponent(
    canonicalUrl
  )}&format=json`;

  const { signal, cleanup } = createTimeoutSignal(options?.signal);
  try {
    const res = await fetch(endpoint, {
      headers: { Accept: "application/json" },
      signal,
    });
    if (!res.ok) {
      throw new Error(
        res.status === 404 || res.status === 401 || res.status === 403
          ? "指定されたYouTube動画は非公開または埋め込み無効のため取得できませんでした。"
          : `YouTube oEmbed エラー (${res.status})`
      );
    }

    const data = (await res.json()) as YouTubeOEmbedResponse;
    const candidate: CatalogCandidate = {
      sourceType: "youtube",
      sourceId: videoId,
      title: (data.title?.trim() || `YouTube Video (${videoId})`).slice(0, 200),
      artist: (data.author_name?.trim() || "YouTube").slice(0, 200),
      year: "----",
      artworkUrl:
        sanitizeHttpsUrl(data.thumbnail_url) ??
        `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`,
      youtubeUrl: canonicalUrl,
      externalUrl: canonicalUrl,
    };

    youtubeTrackCache.set(videoId, candidate);
    return candidate;
  } catch (err) {
    if (err instanceof DOMException && err.name === "AbortError") {
      throw err;
    }
    if (err instanceof Error && err.message.includes("YouTube")) {
      throw err;
    }
    throw new Error(
      "YouTube情報の取得に失敗しました。時間をおいて再度お試しください。"
    );
  } finally {
    cleanup();
  }
}

/**
 * Hydrate a minimal PortableDiscV1 into a display-ready LacquerDisc by fetching
 * iTunes metadata in a single batch and YouTube oEmbed metadata in parallel.
 * Missing or unavailable external tracks degrade cleanly into placeholder cards.
 */
export async function hydratePortableDisc(
  portable: PortableDiscV1,
  signal?: AbortSignal
): Promise<LacquerDisc> {
  const itunesIds = Array.from(
    new Set([
      ...portable.n.filter((t) => t.s === "i").map((t) => t.id),
      ...portable.n
        .filter((t) => t.s === "y" && Boolean(t.a))
        .map((t) => t.a!),
    ])
  );
  const youtubeIds = Array.from(
    new Set(portable.n.filter((t) => t.s === "y").map((t) => t.id))
  );

  const itunesPromise =
    itunesIds.length > 0
      ? lookupItunesTracks(itunesIds, { signal }).catch(
          () => new Map<string, CatalogCandidate>()
        )
      : Promise.resolve(new Map<string, CatalogCandidate>());

  const youtubePromise = Promise.all(
    youtubeIds.map(async (videoId) => {
      try {
        const candidate = await fetchYoutubeTrack(videoId, { signal });
        return [videoId, candidate] as const;
      } catch {
        return [videoId, null] as const;
      }
    })
  );

  const [itunesMap, youtubeEntries] = await Promise.all([
    itunesPromise,
    youtubePromise,
  ]);
  const youtubeMap = new Map<string, CatalogCandidate>();
  for (const [id, candidate] of youtubeEntries) {
    if (candidate) youtubeMap.set(id, candidate);
  }

  const nowIso = new Date().toISOString();
  const nodes: TrackNode[] = portable.n.map((item, idx) => {
    const nodeId = `n${idx + 1}`;
    const isRoot = item.r === 1;
    const note = item.m ?? "";

    if (item.s === "i") {
      const meta = itunesMap.get(item.id);
      return {
        id: nodeId,
        sourceType: "itunes",
        sourceId: item.id,
        title: meta?.title ?? `Track #${item.id}`,
        artist: meta?.artist ?? "iTunes (情報取得不可)",
        year: meta?.year ?? "----",
        artworkUrl: meta?.artworkUrl ?? "",
        previewUrl: meta?.previewUrl,
        externalUrl: meta?.externalUrl,
        ...(item.d ? { discIndex: item.d } : {}),
        isRoot,
        note,
        createdAt: nowIso,
      };
    }

    const meta = youtubeMap.get(item.id);
    const artworkMeta = item.a ? itunesMap.get(item.a) : undefined;
    const canonicalUrl = `https://www.youtube.com/watch?v=${item.id}`;
    return {
      id: nodeId,
      sourceType: "youtube",
      sourceId: item.id,
      title: meta?.title ?? `YouTube (${item.id})`,
      artist: meta?.artist ?? "YouTube (非公開または取得不可)",
      year: artworkMeta?.year && artworkMeta.year !== "----" ? artworkMeta.year : (meta?.year ?? "----"),
      artworkUrl:
        artworkMeta?.artworkUrl ||
        meta?.artworkUrl ||
        `https://i.ytimg.com/vi/${item.id}/hqdefault.jpg`,
      ...(item.a ? { artworkSourceId: item.a } : {}),
      youtubeUrl: canonicalUrl,
      externalUrl: canonicalUrl,
      ...(item.d ? { discIndex: item.d } : {}),
      isRoot,
      note,
      createdAt: nowIso,
    };
  });

  const edges: LacquerEdge[] = portable.e.map((edge, idx) => ({
    id: `e${idx + 1}`,
    fromNodeId: `n${edge.f + 1}`,
    toNodeId: `n${edge.t + 1}`,
    category: edge.c === "d" ? "serendipity" : "structural",
    ...(edge.ic ? { icon: edge.ic } : {}),
    note: edge.m ?? "",
  }));

  const featuredNodeId =
    portable.ft !== undefined && nodes[portable.ft]
      ? nodes[portable.ft].id
      : undefined;

  return {
    username: portable.u,
    bio: portable.b ?? "",
    avatarUrl: portable.a ? `preset:${portable.a}` : undefined,
    ...(portable.cc ? { caseColor: portable.cc } : {}),
    ...(portable.cv ? { coverStyle: portable.cv } : {}),
    ...(featuredNodeId ? { featuredNodeId } : {}),
    ...(portable.fl ? { featuredLabel: portable.fl } : {}),
    nodes,
    edges,
    updatedAt: nowIso,
  };
}
