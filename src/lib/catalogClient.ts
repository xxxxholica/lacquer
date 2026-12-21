import { MAX_TOTAL_GROOVES } from "../constants/presets.ts";
import type { CatalogCandidate, LacquerDisc, LacquerEdge, TrackNode } from "../types/lacquer";
import { createTimeoutSignal } from "./abortTimeout.ts";
import type { PortableDiscV1 } from "./portableDisc.ts";
import { formatDisplayYear, PLACEHOLDER_YEAR } from "./trackYear.ts";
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
const MAX_ITUNES_RESPONSE_CHARS = 512_000;
const SEARCH_CACHE_MAX_ENTRIES = 60;
const SEARCH_CACHE_TTL_MS = 10 * 60 * 1000;
const ITUNES_RATE_LIMIT_MESSAGE =
  "iTunes APIのアクセス制限に達しました。1分ほどおいて再度お試しください。";

// Session-only metadata caches (never persisted to localStorage)
const itunesTrackCache = new Map<string, CatalogCandidate>();
const itunesSearchCache = new Map<
  string,
  { results: CatalogCandidate[]; cachedAt: number }
>();
const youtubeTrackCache = new Map<string, CatalogCandidate>();

function normalizeSearchCacheKey(term: string): string {
  return term.trim().toLowerCase().replace(/\s+/g, " ");
}

function getCachedSearchResults(key: string): CatalogCandidate[] | null {
  const entry = itunesSearchCache.get(key);
  if (!entry) return null;
  if (Date.now() - entry.cachedAt > SEARCH_CACHE_TTL_MS) {
    itunesSearchCache.delete(key);
    return null;
  }
  // Refresh LRU order
  itunesSearchCache.delete(key);
  itunesSearchCache.set(key, entry);
  return entry.results;
}

function setCachedSearchResults(key: string, results: CatalogCandidate[]): void {
  itunesSearchCache.delete(key);
  itunesSearchCache.set(key, { results, cachedAt: Date.now() });
  while (itunesSearchCache.size > SEARCH_CACHE_MAX_ENTRIES) {
    const oldestKey = itunesSearchCache.keys().next().value;
    if (oldestKey === undefined) break;
    itunesSearchCache.delete(oldestKey);
  }
}

async function parseItunesJsonResponse(
  res: Response,
  apiLabel: "Search" | "Lookup"
): Promise<ITunesLookupResponse> {
  if (res.status === 403 || res.status === 429) {
    throw new Error(ITUNES_RATE_LIMIT_MESSAGE);
  }
  if (!res.ok) {
    throw new Error(`iTunes ${apiLabel} API エラー (${res.status})`);
  }
  const rawText = await res.text();
  if (rawText.length > MAX_ITUNES_RESPONSE_CHARS) {
    throw new Error(`iTunes ${apiLabel} API 応答サイズが上限を超えました。`);
  }
  if (/rate\s*limit/i.test(rawText)) {
    throw new Error(ITUNES_RATE_LIMIT_MESSAGE);
  }
  try {
    const parsed = JSON.parse(rawText) as unknown;
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      throw new Error("Invalid JSON shape");
    }
    return parsed as ITunesLookupResponse;
  } catch {
    throw new Error(
      "iTunes APIの応答を解析できませんでした。時間をおいて再度お試しください。"
    );
  }
}

/** Clear in-memory catalog caches (primarily for unit tests). */
export function clearCatalogCaches(): void {
  itunesTrackCache.clear();
  itunesSearchCache.clear();
  youtubeTrackCache.clear();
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
    year: /^\d{4}$/.test(rawYear) ? rawYear : PLACEHOLDER_YEAR,
    artworkUrl:
      sanitizeHttpsUrl(
        item.artworkUrl100?.replace("100x100bb", "600x600bb")
      ) ?? "",
    previewUrl: sanitizeHttpsUrl(item.previewUrl),
    externalUrl: sanitizeHttpsUrl(item.trackViewUrl),
  };
}

/**
 * Search songs directly via the CORS-enabled iTunes Search API with session
 * LRU caching and explicit rate-limit handling.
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

  const cacheKey = normalizeSearchCacheKey(term);
  const cachedResults = getCachedSearchResults(cacheKey);
  if (cachedResults) {
    return cachedResults;
  }

  const endpoint = `https://itunes.apple.com/search?term=${encodeURIComponent(
    term
  )}&entity=song&country=jp&limit=10`;

  const { signal, cleanup } = createTimeoutSignal(
    REQUEST_TIMEOUT_MS,
    externalSignal
  );
  try {
    const res = await fetch(endpoint, {
      headers: { Accept: "application/json" },
      signal,
    });
    const json = await parseItunesJsonResponse(res, "Search");
    const results = (json.results ?? [])
      .map(mapITunesItem)
      .filter((item): item is CatalogCandidate => item !== null);
    for (const item of results) {
      itunesTrackCache.set(item.sourceId, item);
    }
    setCachedSearchResults(cacheKey, results);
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

  const { signal, cleanup } = createTimeoutSignal(
    REQUEST_TIMEOUT_MS,
    options?.signal
  );
  try {
    const res = await fetch(endpoint, {
      headers: { Accept: "application/json" },
      signal,
    });
    const json = await parseItunesJsonResponse(res, "Lookup");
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
    throw new Error("有効なYouTubeの動画URLを入力してください。");
  }

  if (!options?.force) {
    const cached = youtubeTrackCache.get(videoId);
    if (cached) return cached;
  }

  const canonicalUrl = `https://www.youtube.com/watch?v=${videoId}`;
  const endpoint = `https://www.youtube.com/oembed?url=${encodeURIComponent(
    canonicalUrl
  )}&format=json`;

  const { signal, cleanup } = createTimeoutSignal(
    REQUEST_TIMEOUT_MS,
    options?.signal
  );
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
      year: PLACEHOLDER_YEAR,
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
        year: meta?.year ?? PLACEHOLDER_YEAR,
        artworkUrl: meta?.artworkUrl ?? "",
        previewUrl: meta?.previewUrl,
        externalUrl: meta?.externalUrl,
        ...(item.d ? { discIndex: item.d } : {}),
        isRoot,
        ...(item.p ? { phrase: item.p } : {}),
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
      year:
        formatDisplayYear(artworkMeta?.year) ||
        formatDisplayYear(meta?.year) ||
        PLACEHOLDER_YEAR,
      artworkUrl:
        artworkMeta?.artworkUrl ||
        meta?.artworkUrl ||
        `https://i.ytimg.com/vi/${item.id}/hqdefault.jpg`,
      ...(item.a ? { artworkSourceId: item.a } : {}),
      youtubeUrl: canonicalUrl,
      externalUrl: canonicalUrl,
      ...(item.d ? { discIndex: item.d } : {}),
      isRoot,
      ...(item.p ? { phrase: item.p } : {}),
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
