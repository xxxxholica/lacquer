import type { LacquerDisc, TrackPhraseRows } from "../types/lacquer";
import {
  DEFAULT_CASE_COLOR,
  DEFAULT_COVER_STYLE,
  isCaseColorId,
  isCoverStyleId,
  type CaseColorId,
  type CoverStyleId,
} from "./discTheme.ts";
import {
  DEFAULT_EDGE_ICON,
  LEGACY_SERENDIPITY_ICON,
  isEdgeIconId,
  resolveEdgeIcon,
  type EdgeIconId,
} from "./edgeIcon.ts";
import {
  DEFAULT_FEATURED_LABEL,
  isFeaturedLabelId,
  type FeaturedLabelId,
} from "./featuredTrack.ts";
import { isValidHandle } from "./handle.ts";
import {
  isValidRawTrackPhrase,
  MAX_PHRASE_SLOT_LENGTH,
  normalizeTrackPhrase,
} from "./trackPhrase.ts";
import { AVATAR_PRESET_IDS, isValidItunesTrackId, type AvatarPresetId } from "./urlSafety.ts";
import { YOUTUBE_ID_REGEX } from "./youtube.ts";

export const PORTABLE_DISC_VERSION = 1 as const;
export const PORTABLE_HASH_PREFIX = "v1.";
export const MAX_PORTABLE_TRACKS_PER_DISC = 12;
export const MAX_PORTABLE_DISCS = 3;
export const MAX_PORTABLE_TRACKS = MAX_PORTABLE_TRACKS_PER_DISC * MAX_PORTABLE_DISCS;
export const MAX_PORTABLE_ROOTS = 3;
export const MAX_PORTABLE_EDGES = 96;
export const MAX_PORTABLE_BIO_LENGTH = 160;
export const MAX_PORTABLE_NOTE_LENGTH = 360;
export const MAX_PORTABLE_PHRASE_SLOT_LENGTH = MAX_PHRASE_SLOT_LENGTH;
export const MAX_PORTABLE_EDGE_NOTE_LENGTH = 60;
export const MAX_PORTABLE_JSON_BYTES = 32_768;
export const MAX_PORTABLE_HASH_LENGTH = 32_768;

export interface PortableTrackNode {
  s: "i" | "y";
  id: string;
  r?: 1;
  m?: string;
  /** Optional 3x3 structured fill-in liner-notes matrix (`[encounter, scene, highlight]`) */
  p?: TrackPhraseRows;
  /** Optional iTunes track ID providing official square artwork for a YouTube track (`s === "y"`) */
  a?: string;
  /** Optional 0-based disc plate index (`1` = DISC 2, `2` = DISC 3; omitted for DISC 1) */
  d?: 1 | 2;
}

export interface PortableEdge {
  f: number;
  t: number;
  c: "s" | "d";
  ic?: EdgeIconId;
  m?: string;
}

export interface PortableDiscV1 {
  v: 1;
  u: string;
  b?: string;
  a?: AvatarPresetId;
  cc?: CaseColorId;
  cv?: CoverStyleId;
  /** Optional 0-based index of the favorite / lead track in `n` (omitted when 0) */
  ft?: number;
  /** Optional editorial caption preset for the featured track (omitted when default) */
  fl?: FeaturedLabelId;
  n: PortableTrackNode[];
  e: PortableEdge[];
}

export type PortableValidationResult =
  | { success: true; data: PortableDiscV1 }
  | { success: false; error: string };

const AVATAR_PRESET_SET = new Set<string>(AVATAR_PRESET_IDS);
const ALLOWED_DISC_KEYS = new Set(["v", "u", "b", "a", "cc", "cv", "ft", "fl", "n", "e"]);
const ALLOWED_TRACK_KEYS = new Set(["s", "id", "r", "m", "p", "a", "d"]);
const ALLOWED_EDGE_KEYS = new Set(["f", "t", "c", "ic", "m"]);
const HASH_PAYLOAD_REGEX = /^v1\.([A-Za-z0-9_-]{1,32764})$/;

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return (
    typeof value === "object" &&
    value !== null &&
    !Array.isArray(value) &&
    Object.getPrototypeOf(value) === Object.prototype
  );
}

function hasOnlyAllowedKeys(
  obj: Record<string, unknown>,
  allowed: ReadonlySet<string>
): boolean {
  for (const key of Object.keys(obj)) {
    if (!allowed.has(key)) return false;
  }
  return true;
}

function hasPortableCycle(nodeCount: number, edges: readonly PortableEdge[]): boolean {
  const inDegree = new Int32Array(nodeCount);
  const adjacency: number[][] = Array.from({ length: nodeCount }, () => []);

  for (const edge of edges) {
    if (edge.f === edge.t) return true;
    adjacency[edge.f].push(edge.t);
    inDegree[edge.t] += 1;
  }

  const queue: number[] = [];
  for (let i = 0; i < nodeCount; i += 1) {
    if (inDegree[i] === 0) queue.push(i);
  }

  let visited = 0;
  for (let head = 0; head < queue.length; head += 1) {
    const current = queue[head];
    visited += 1;
    for (const next of adjacency[current]) {
      inDegree[next] -= 1;
      if (inDegree[next] === 0) queue.push(next);
    }
  }

  return visited !== nodeCount;
}

/**
 * Strictly validate and canonicalize a PortableDiscV1 object.
 * Rejects unknown keys, invalid source IDs, non-preset avatars, cycles, and size violations.
 */
export function validatePortableDisc(input: unknown): PortableValidationResult {
  if (!isPlainObject(input)) {
    return { success: false, error: "ディスク形式はJSONオブジェクトである必要があります" };
  }
  if (!hasOnlyAllowedKeys(input, ALLOWED_DISC_KEYS)) {
    return { success: false, error: "ディスク形式に許可されていないフィールドが含まれています" };
  }
  if (input.v !== PORTABLE_DISC_VERSION) {
    return { success: false, error: "未対応のディスク形式バージョンです" };
  }
  if (typeof input.u !== "string") {
    return { success: false, error: "ユーザー名が不正です" };
  }
  const username = input.u.trim();
  if (!isValidHandle(username)) {
    return { success: false, error: "ユーザー名の形式が不正です" };
  }

  let bio: string | undefined;
  if (input.b !== undefined) {
    if (typeof input.b !== "string" || input.b.length > MAX_PORTABLE_BIO_LENGTH) {
      return { success: false, error: "自己紹介が不正または文字数上限を超えています" };
    }
    const trimmedBio = input.b.trim();
    if (trimmedBio) {
      bio = trimmedBio.slice(0, MAX_PORTABLE_BIO_LENGTH);
    }
  }

  let avatar: AvatarPresetId | undefined;
  if (input.a !== undefined) {
    if (typeof input.a !== "string" || !AVATAR_PRESET_SET.has(input.a)) {
      return { success: false, error: "アバター指定は内蔵プリセットのみ対応しています" };
    }
    avatar = input.a as AvatarPresetId;
  }

  let caseColor: CaseColorId | undefined;
  if (input.cc !== undefined) {
    if (!isCaseColorId(input.cc)) {
      return { success: false, error: "ケースカラーの指定が不正です" };
    }
    if (input.cc !== DEFAULT_CASE_COLOR) {
      caseColor = input.cc;
    }
  }

  let coverStyle: CoverStyleId | undefined;
  if (input.cv !== undefined) {
    if (!isCoverStyleId(input.cv)) {
      return { success: false, error: "カバーデザインの指定が不正です" };
    }
    if (input.cv !== DEFAULT_COVER_STYLE) {
      coverStyle = input.cv;
    }
  }

  if (!Array.isArray(input.n) || input.n.length > MAX_PORTABLE_TRACKS) {
    return { success: false, error: `曲リストは最大${MAX_PORTABLE_TRACKS}曲までです` };
  }

  let featuredTrackIndex: number | undefined;
  if (input.ft !== undefined) {
    if (
      typeof input.ft !== "number" ||
      !Number.isInteger(input.ft) ||
      input.ft < 0 ||
      input.ft >= input.n.length
    ) {
      return { success: false, error: "お気に入り曲の指定が不正です" };
    }
    if (input.ft > 0) {
      featuredTrackIndex = input.ft;
    }
  }

  let featuredLabel: FeaturedLabelId | undefined;
  if (input.fl !== undefined) {
    if (!isFeaturedLabelId(input.fl)) {
      return { success: false, error: "お気に入り曲のラベル指定が不正です" };
    }
    if (input.fl !== DEFAULT_FEATURED_LABEL) {
      featuredLabel = input.fl;
    }
  }

  const rawTracks: PortableTrackNode[] = [];
  for (let i = 0; i < input.n.length; i += 1) {
    const item = input.n[i];
    if (!isPlainObject(item) || !hasOnlyAllowedKeys(item, ALLOWED_TRACK_KEYS)) {
      return { success: false, error: `n[${i}]: 曲データの形式が不正です` };
    }
    if (item.s !== "i" && item.s !== "y") {
      return { success: false, error: `n[${i}]: サービス種別が不正です` };
    }
    if (typeof item.id !== "string") {
      return { success: false, error: `n[${i}]: 曲IDが不正です` };
    }
    const sourceId = item.id.trim();
    if (item.s === "i" && !isValidItunesTrackId(sourceId)) {
      return { success: false, error: `n[${i}]: iTunesトラックIDが不正です` };
    }
    if (item.s === "y" && !YOUTUBE_ID_REGEX.test(sourceId)) {
      return { success: false, error: `n[${i}]: YouTube動画IDが不正です` };
    }
    if (item.r !== undefined && item.r !== 1) {
      return { success: false, error: `n[${i}]: 原点フラグが不正です` };
    }

    let note: string | undefined;
    if (item.m !== undefined) {
      if (typeof item.m !== "string" || item.m.length > MAX_PORTABLE_NOTE_LENGTH) {
        return { success: false, error: `n[${i}]: 曲メモが長すぎます` };
      }
      const trimmedNote = item.m.trim();
      if (trimmedNote) {
        note = trimmedNote.slice(0, MAX_PORTABLE_NOTE_LENGTH);
      }
    }

    let phrase: TrackPhraseRows | undefined;
    if (item.p !== undefined) {
      if (!isValidRawTrackPhrase(item.p)) {
        return { success: false, error: `n[${i}]: フレーズ指定の形式が不正です` };
      }
      phrase = normalizeTrackPhrase(item.p);
    }

    let artworkSourceId: string | undefined;
    if (item.a !== undefined) {
      if (item.s !== "y") {
        return {
          success: false,
          error: `n[${i}]: ジャケット用iTunes IDはYouTube曲のみ指定できます`,
        };
      }
      if (typeof item.a !== "string" || !isValidItunesTrackId(item.a.trim())) {
        return {
          success: false,
          error: `n[${i}]: ジャケット用iTunesトラックIDが不正です`,
        };
      }
      artworkSourceId = item.a.trim();
    }

    let discPlate: 1 | 2 | undefined;
    if (item.d !== undefined) {
      if (item.d !== 0 && item.d !== 1 && item.d !== 2) {
        return {
          success: false,
          error: `n[${i}]: DISC番号の指定が不正です`,
        };
      }
      if (item.d === 1 || item.d === 2) {
        discPlate = item.d;
      }
    }

    const track: PortableTrackNode = {
      s: item.s,
      id: sourceId,
    };
    if (item.r === 1) track.r = 1;
    if (note) track.m = note;
    if (phrase) track.p = phrase;
    if (artworkSourceId) track.a = artworkSourceId;
    if (discPlate) track.d = discPlate;
    rawTracks.push(track);
  }

  const tracksPerPlate = [0, 0, 0];
  for (const track of rawTracks) {
    const p = track.d ?? 0;
    tracksPerPlate[p] += 1;
    if (tracksPerPlate[p] > MAX_PORTABLE_TRACKS_PER_DISC) {
      return {
        success: false,
        error: `DISC ${p + 1} の曲数は最大${MAX_PORTABLE_TRACKS_PER_DISC}曲までです`,
      };
    }
  }

  if (!Array.isArray(input.e) || input.e.length > MAX_PORTABLE_EDGES) {
    return { success: false, error: "接続数が上限を超えています" };
  }

  const normalizedEdges: PortableEdge[] = [];
  const edgePairs = new Set<string>();
  const incomingCounts = new Int32Array(rawTracks.length);

  for (let i = 0; i < input.e.length; i += 1) {
    const item = input.e[i];
    if (!isPlainObject(item) || !hasOnlyAllowedKeys(item, ALLOWED_EDGE_KEYS)) {
      return { success: false, error: `e[${i}]: 接続データの形式が不正です` };
    }
    if (
      typeof item.f !== "number" ||
      typeof item.t !== "number" ||
      !Number.isInteger(item.f) ||
      !Number.isInteger(item.t) ||
      item.f < 0 ||
      item.t < 0 ||
      item.f >= rawTracks.length ||
      item.t >= rawTracks.length
    ) {
      return { success: false, error: `e[${i}]: 接続先の曲インデックスが範囲外です` };
    }
    if (item.f === item.t) {
      return { success: false, error: `e[${i}]: 同一曲への自己ループは禁止されています` };
    }
    if ((rawTracks[item.f].d ?? 0) !== (rawTracks[item.t].d ?? 0)) {
      return { success: false, error: `e[${i}]: 異なるDISC間の接続はできません` };
    }
    if (item.c !== "s" && item.c !== "d") {
      return { success: false, error: `e[${i}]: 接続カテゴリが不正です` };
    }
    const pairKey = `${item.f}->${item.t}`;
    if (edgePairs.has(pairKey)) {
      return { success: false, error: `e[${i}]: 重複した接続が含まれています` };
    }
    edgePairs.add(pairKey);
    incomingCounts[item.t] += 1;

    const defaultIconForCategory =
      item.c === "d" ? LEGACY_SERENDIPITY_ICON : DEFAULT_EDGE_ICON;
    let icon: EdgeIconId | undefined;
    if (item.ic !== undefined) {
      if (!isEdgeIconId(item.ic)) {
        return { success: false, error: `e[${i}]: 接続アイコンの指定が不正です` };
      }
      if (item.ic !== defaultIconForCategory) {
        icon = item.ic;
      }
    }

    let note: string | undefined;
    if (item.m !== undefined) {
      if (typeof item.m !== "string" || item.m.length > MAX_PORTABLE_EDGE_NOTE_LENGTH) {
        return { success: false, error: `e[${i}]: 接続メモが長すぎます` };
      }
      const trimmedNote = item.m.trim();
      if (trimmedNote) {
        note = trimmedNote.slice(0, MAX_PORTABLE_EDGE_NOTE_LENGTH);
      }
    }

    const edge: PortableEdge = {
      f: item.f,
      t: item.t,
      c: item.c,
    };
    if (icon) edge.ic = icon;
    if (note) edge.m = note;
    normalizedEdges.push(edge);
  }

  if (hasPortableCycle(rawTracks.length, normalizedEdges)) {
    return { success: false, error: "系譜グラフに循環参照が含まれています" };
  }

  // Normalize roots per disc plate: nodes with no incoming edges are roots; nodes with incoming edges are derived.
  const rootsPerPlate = [0, 0, 0];
  const normalizedTracks: PortableTrackNode[] = rawTracks.map((track, idx) => {
    const isRoot = incomingCounts[idx] === 0;
    const plate = track.d ?? 0;
    if (isRoot) rootsPerPlate[plate] += 1;
    const next: PortableTrackNode = {
      s: track.s,
      id: track.id,
    };
    if (isRoot) next.r = 1;
    if (track.m) next.m = track.m;
    if (track.p) next.p = track.p;
    if (track.a) next.a = track.a;
    if (track.d) next.d = track.d;
    return next;
  });

  for (let p = 0; p < MAX_PORTABLE_DISCS; p += 1) {
    if (rootsPerPlate[p] > MAX_PORTABLE_ROOTS) {
      return {
        success: false,
        error: `DISC ${p + 1} の原点は最大${MAX_PORTABLE_ROOTS}曲までです`,
      };
    }
  }

  const canonical: PortableDiscV1 = {
    v: PORTABLE_DISC_VERSION,
    u: username,
    ...(bio ? { b: bio } : {}),
    ...(avatar ? { a: avatar } : {}),
    ...(caseColor ? { cc: caseColor } : {}),
    ...(coverStyle ? { cv: coverStyle } : {}),
    ...(featuredTrackIndex !== undefined ? { ft: featuredTrackIndex } : {}),
    ...(featuredLabel ? { fl: featuredLabel } : {}),
    n: normalizedTracks,
    e: normalizedEdges,
  };

  const jsonBytes = new TextEncoder().encode(JSON.stringify(canonical)).byteLength;
  if (jsonBytes > MAX_PORTABLE_JSON_BYTES) {
    return { success: false, error: "ディスクデータのサイズ上限を超えています" };
  }

  return { success: true, data: canonical };
}

/**
 * Convert an in-memory LacquerDisc into the minimal portable JSON format.
 * Strips titles, artists, years, artwork/preview URLs, and uploaded base64 avatars.
 */
export function toPortableDisc(disc: LacquerDisc): PortableDiscV1 {
  const indexById = new Map<string, number>();
  const tracks: PortableTrackNode[] = [];

  for (const node of disc.nodes.slice(0, MAX_PORTABLE_TRACKS)) {
    const sourceType = node.sourceType === "youtube" ? "y" : "i";
    const sourceId = node.sourceId.trim();
    if (sourceType === "i" && !isValidItunesTrackId(sourceId)) continue;
    if (sourceType === "y" && !YOUTUBE_ID_REGEX.test(sourceId)) continue;

    const idx = tracks.length;
    indexById.set(node.id, idx);

    const trimmedNote = node.note.trim().slice(0, MAX_PORTABLE_NOTE_LENGTH);
    const normalizedPhrase = normalizeTrackPhrase(node.phrase);
    const trimmedArtworkSourceId =
      sourceType === "y" && node.artworkSourceId
        ? node.artworkSourceId.trim()
        : "";
    const discPlate =
      node.discIndex === 1 || node.discIndex === 2 ? node.discIndex : undefined;
    const track: PortableTrackNode = {
      s: sourceType,
      id: sourceId,
    };
    if (node.isRoot) track.r = 1;
    if (trimmedNote) track.m = trimmedNote;
    if (normalizedPhrase) track.p = normalizedPhrase;
    if (trimmedArtworkSourceId && isValidItunesTrackId(trimmedArtworkSourceId)) {
      track.a = trimmedArtworkSourceId;
    }
    if (discPlate) track.d = discPlate;
    tracks.push(track);
  }

  const edges: PortableEdge[] = [];
  const seenPairs = new Set<string>();
  for (const edge of disc.edges) {
    const f = indexById.get(edge.fromNodeId);
    const t = indexById.get(edge.toNodeId);
    if (f === undefined || t === undefined || f === t) continue;
    if ((tracks[f]?.d ?? 0) !== (tracks[t]?.d ?? 0)) continue;
    const pairKey = `${f}->${t}`;
    if (seenPairs.has(pairKey)) continue;
    seenPairs.add(pairKey);

    const trimmedNote = edge.note.trim().slice(0, MAX_PORTABLE_EDGE_NOTE_LENGTH);
    const categoryCode: "s" | "d" = edge.category === "serendipity" ? "d" : "s";
    const defaultIcon =
      categoryCode === "d" ? LEGACY_SERENDIPITY_ICON : DEFAULT_EDGE_ICON;
    const resolvedIcon = resolveEdgeIcon(edge);
    const portableEdge: PortableEdge = {
      f,
      t,
      c: categoryCode,
    };
    if (resolvedIcon !== defaultIcon) portableEdge.ic = resolvedIcon;
    if (trimmedNote) portableEdge.m = trimmedNote;
    edges.push(portableEdge);
    if (edges.length >= MAX_PORTABLE_EDGES) break;
  }

  let avatarPreset: AvatarPresetId | undefined;
  if (disc.avatarUrl && disc.avatarUrl.startsWith("preset:")) {
    const candidate = disc.avatarUrl.slice(7);
    if (AVATAR_PRESET_SET.has(candidate)) {
      avatarPreset = candidate as AvatarPresetId;
    }
  }

  const caseColor =
    isCaseColorId(disc.caseColor) && disc.caseColor !== DEFAULT_CASE_COLOR
      ? disc.caseColor
      : undefined;
  const coverStyle =
    isCoverStyleId(disc.coverStyle) && disc.coverStyle !== DEFAULT_COVER_STYLE
      ? disc.coverStyle
      : undefined;

  const featuredIndex =
    disc.featuredNodeId !== undefined
      ? indexById.get(disc.featuredNodeId)
      : undefined;
  const canonicalFeaturedIndex =
    featuredIndex !== undefined && featuredIndex > 0
      ? featuredIndex
      : undefined;
  const featuredLabel =
    isFeaturedLabelId(disc.featuredLabel) &&
    disc.featuredLabel !== DEFAULT_FEATURED_LABEL
      ? disc.featuredLabel
      : undefined;

  const bio = disc.bio?.trim().slice(0, MAX_PORTABLE_BIO_LENGTH);
  const candidate: PortableDiscV1 = {
    v: PORTABLE_DISC_VERSION,
    u: isValidHandle(disc.username.trim()) ? disc.username.trim() : "my_disc",
    ...(bio ? { b: bio } : {}),
    ...(avatarPreset ? { a: avatarPreset } : {}),
    ...(caseColor ? { cc: caseColor } : {}),
    ...(coverStyle ? { cv: coverStyle } : {}),
    ...(canonicalFeaturedIndex !== undefined
      ? { ft: canonicalFeaturedIndex }
      : {}),
    ...(featuredLabel ? { fl: featuredLabel } : {}),
    n: tracks,
    e: edges,
  };

  const validated = validatePortableDisc(candidate);
  if (validated.success) {
    return validated.data;
  }

  // Fallback for edge cases (e.g. legacy corrupted state): return valid trackless/edge-stripped shell
  return {
    v: PORTABLE_DISC_VERSION,
    u: candidate.u,
    ...(bio ? { b: bio } : {}),
    ...(avatarPreset ? { a: avatarPreset } : {}),
    ...(caseColor ? { cc: caseColor } : {}),
    ...(coverStyle ? { cv: coverStyle } : {}),
    n: tracks.slice(0, MAX_PORTABLE_ROOTS).map((t) => ({ ...t, r: 1 })),
    e: [],
  };
}

/**
 * Parse and validate a JSON string into a canonical PortableDiscV1 object.
 */
export function parsePortableDiscJson(jsonText: string): PortableValidationResult {
  const byteLength = new TextEncoder().encode(jsonText).byteLength;
  if (byteLength === 0 || byteLength > MAX_PORTABLE_JSON_BYTES) {
    return { success: false, error: "ディスクJSONのサイズが許容範囲外です" };
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(jsonText);
  } catch {
    return { success: false, error: "ディスクJSONの構文が不正です" };
  }
  return validatePortableDisc(parsed);
}

/**
 * Serialize a validated PortableDiscV1 into canonical JSON text.
 */
export function serializePortableDisc(portable: PortableDiscV1): string {
  const validated = validatePortableDisc(portable);
  if (!validated.success) {
    throw new Error(validated.error);
  }
  return JSON.stringify(validated.data);
}

function bytesToBase64Url(bytes: Uint8Array): string {
  let binary = "";
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const slice = bytes.subarray(i, i + chunkSize);
    binary += String.fromCharCode(...slice);
  }
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function base64UrlToBytes(input: string): Uint8Array | null {
  if (!/^[A-Za-z0-9_-]+$/.test(input)) return null;
  const padded = input.replace(/-/g, "+").replace(/_/g, "/");
  const mod = padded.length % 4;
  if (mod === 1) return null;
  const withPadding = mod === 0 ? padded : padded + "=".repeat(4 - mod);
  try {
    const binary = atob(withPadding);
    const out = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i += 1) {
      out[i] = binary.charCodeAt(i);
    }
    return out;
  } catch {
    return null;
  }
}

async function readStreamWithLimit(
  stream: ReadableStream<Uint8Array>,
  maxBytes: number
): Promise<Uint8Array> {
  const reader = stream.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;

  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (!value) continue;
      total += value.byteLength;
      if (total > maxBytes) {
        await reader.cancel();
        throw new Error("ペイロードのサイズ上限を超えています");
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }

  const merged = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    merged.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return merged;
}

async function deflateRawBytes(input: Uint8Array): Promise<Uint8Array> {
  const cs = new CompressionStream("deflate-raw");
  const writer = cs.writable.getWriter();
  const writePromise = writer
    .write(new Uint8Array(input))
    .then(() => writer.close());
  const readPromise = readStreamWithLimit(cs.readable, MAX_PORTABLE_JSON_BYTES);
  const [, output] = await Promise.all([writePromise, readPromise]);
  return output;
}

async function inflateRawBytes(
  input: Uint8Array,
  maxBytes: number
): Promise<Uint8Array> {
  const ds = new DecompressionStream("deflate-raw");
  const writer = ds.writable.getWriter();
  const writePromise = writer
    .write(new Uint8Array(input))
    .then(() => writer.close())
    .catch(() => {
      // Stream errors are surfaced through the readable side
    });
  const readPromise = readStreamWithLimit(ds.readable, maxBytes);
  const [, output] = await Promise.all([writePromise, readPromise]);
  return output;
}

/**
 * Compress and Base64URL-encode a PortableDiscV1 into a URL-safe hash payload (`v1.<b64url>`).
 */
export async function encodePortableDiscPayload(
  portable: PortableDiscV1
): Promise<string> {
  const json = serializePortableDisc(portable);
  const rawBytes = new TextEncoder().encode(json);
  const compressed = await deflateRawBytes(rawBytes);
  const encoded = `${PORTABLE_HASH_PREFIX}${bytesToBase64Url(compressed)}`;
  if (encoded.length > MAX_PORTABLE_HASH_LENGTH) {
    throw new Error("共有パラメータのサイズ上限を超えています");
  }
  return encoded;
}

/**
 * Check whether a string looks syntactically like a versioned Lacquer hash payload.
 */
export function isValidEncodedPayloadSyntax(value: string): boolean {
  const cleaned = value.trim().replace(/^#/, "");
  return (
    cleaned.length <= MAX_PORTABLE_HASH_LENGTH &&
    HASH_PAYLOAD_REGEX.test(cleaned)
  );
}

/**
 * Decode, inflate (with decompression-bomb protection), and strictly validate a hash payload.
 */
export async function decodePortableDiscPayload(
  rawPayload: string
): Promise<PortableValidationResult> {
  const cleaned = rawPayload.trim().replace(/^#/, "");
  if (cleaned.length > MAX_PORTABLE_HASH_LENGTH) {
    return { success: false, error: "共有パラメータが長すぎます" };
  }

  const match = cleaned.match(HASH_PAYLOAD_REGEX);
  if (!match) {
    return { success: false, error: "共有パラメータの形式が不正です" };
  }

  const compressed = base64UrlToBytes(match[1]);
  if (!compressed || compressed.byteLength === 0) {
    return { success: false, error: "共有パラメータのデコードに失敗しました" };
  }

  try {
    const inflated = await inflateRawBytes(compressed, MAX_PORTABLE_JSON_BYTES);
    const jsonText = new TextDecoder("utf-8", { fatal: true }).decode(inflated);
    return parsePortableDiscJson(jsonText);
  } catch {
    return { success: false, error: "共有パラメータを展開できませんでした" };
  }
}
