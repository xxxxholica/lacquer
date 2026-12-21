// Zero-dependency canonical validator for PortableDiscV1 (shared by the shortener server).

export const PORTABLE_DISC_VERSION = 1;
export const PORTABLE_HASH_PREFIX = "v1.";
export const MAX_PORTABLE_TRACKS_PER_DISC = 12;
export const MAX_PORTABLE_DISCS = 3;
export const MAX_PORTABLE_TRACKS = MAX_PORTABLE_TRACKS_PER_DISC * MAX_PORTABLE_DISCS;
export const MAX_PORTABLE_ROOTS = 3;
export const MAX_PORTABLE_EDGES = 96;
export const MAX_PORTABLE_BIO_LENGTH = 160;
export const MAX_PORTABLE_NOTE_LENGTH = 360;
export const MAX_PORTABLE_PHRASE_SLOT_LENGTH = 16;
export const MAX_PORTABLE_EDGE_NOTE_LENGTH = 60;
export const MAX_PORTABLE_JSON_BYTES = 32_768;
export const MAX_PORTABLE_HASH_LENGTH = 32_768;

const HANDLE_REGEX = /^[A-Za-z0-9_-]{1,32}$/;
const ITUNES_TRACK_ID_REGEX = /^\d{1,20}$/;
const YOUTUBE_ID_REGEX = /^[A-Za-z0-9_-]{11}$/;
const UNSAFE_PHRASE_CHARS_REGEX =
  /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F-\u009F\u200E\u200F\u202A-\u202E\u2066-\u2069]/g;

const RESERVED_HANDLES = new Set([
  "api",
  "u",
  "s",
  "disc",
  "qr",
  "studio",
  "_next",
  "favicon.ico",
  "robots.txt",
  "sitemap.xml",
]);

const AVATAR_PRESET_SET = new Set([
  "vinyl",
  "wave",
  "grid",
  "prism",
  "needle",
  "ring",
]);

const CASE_COLOR_SET = new Set([
  "clear",
  "smoke",
  "ivory",
  "vermilion",
  "indigo",
  "moss",
  "amber",
]);

const COVER_STYLE_SET = new Set([
  "collage",
  "single",
  "jp-obi",
  "framed-print",
  "cd-disc",
]);

const FEATURED_LABEL_SET = new Set([
  "favorite",
  "moved",
  "origin",
  "anthem",
  "night",
  "recommend",
]);

const EDGE_ICON_SET = new Set([
  "roots",
  "sound",
  "voice",
  "mood",
  "night",
  "rain",
  "impact",
  "heat",
  "heart",
  "chance",
  "memory",
  "dig",
]);

const ALLOWED_DISC_KEYS = new Set(["v", "u", "b", "a", "cc", "cv", "ft", "fl", "n", "e"]);
const ALLOWED_TRACK_KEYS = new Set(["s", "id", "r", "m", "p", "a", "d"]);
const ALLOWED_EDGE_KEYS = new Set(["f", "t", "c", "ic", "m"]);

function isPlainObject(value) {
  return (
    typeof value === "object" &&
    value !== null &&
    !Array.isArray(value) &&
    Object.getPrototypeOf(value) === Object.prototype
  );
}

function hasOnlyAllowedKeys(obj, allowed) {
  for (const key of Object.keys(obj)) {
    if (!allowed.has(key)) return false;
  }
  return true;
}

function isValidHandle(value) {
  return (
    HANDLE_REGEX.test(value) &&
    !RESERVED_HANDLES.has(value.toLowerCase())
  );
}

function hasPortableCycle(nodeCount, edges) {
  const inDegree = new Int32Array(nodeCount);
  const adjacency = Array.from({ length: nodeCount }, () => []);

  for (const edge of edges) {
    if (edge.f === edge.t) return true;
    adjacency[edge.f].push(edge.t);
    inDegree[edge.t] += 1;
  }

  const queue = [];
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
 * Strictly validate and canonicalize a PortableDiscV1 object on the server.
 * Rejects arbitrary URLs, extra keys, cycles, non-preset avatars, and oversized payloads.
 * @param {unknown} input
 * @returns {{ success: true, data: object, canonicalJson: string } | { success: false, error: string }}
 */
export function validatePortableDisc(input) {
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

  let bio;
  if (input.b !== undefined) {
    if (typeof input.b !== "string" || input.b.length > MAX_PORTABLE_BIO_LENGTH) {
      return { success: false, error: "自己紹介が不正または文字数上限を超えています" };
    }
    const trimmedBio = input.b.trim();
    if (trimmedBio) {
      bio = trimmedBio.slice(0, MAX_PORTABLE_BIO_LENGTH);
    }
  }

  let avatar;
  if (input.a !== undefined) {
    if (typeof input.a !== "string" || !AVATAR_PRESET_SET.has(input.a)) {
      return { success: false, error: "アバター指定は内蔵プリセットのみ対応しています" };
    }
    avatar = input.a;
  }

  let caseColor;
  if (input.cc !== undefined) {
    if (typeof input.cc !== "string" || !CASE_COLOR_SET.has(input.cc)) {
      return { success: false, error: "ケースカラーの指定が不正です" };
    }
    if (input.cc !== "clear") {
      caseColor = input.cc;
    }
  }

  let coverStyle;
  if (input.cv !== undefined) {
    if (typeof input.cv !== "string" || !COVER_STYLE_SET.has(input.cv)) {
      return { success: false, error: "カバーデザインの指定が不正です" };
    }
    if (input.cv !== "collage") {
      coverStyle = input.cv;
    }
  }

  if (!Array.isArray(input.n) || input.n.length > MAX_PORTABLE_TRACKS) {
    return { success: false, error: `曲リストは最大${MAX_PORTABLE_TRACKS}曲までです` };
  }

  let featuredTrackIndex;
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

  let featuredLabel;
  if (input.fl !== undefined) {
    if (typeof input.fl !== "string" || !FEATURED_LABEL_SET.has(input.fl)) {
      return { success: false, error: "お気に入り曲のラベル指定が不正です" };
    }
    if (input.fl !== "favorite") {
      featuredLabel = input.fl;
    }
  }

  const rawTracks = [];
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
    if (item.s === "i" && !ITUNES_TRACK_ID_REGEX.test(sourceId)) {
      return { success: false, error: `n[${i}]: iTunesトラックIDが不正です` };
    }
    if (item.s === "y" && !YOUTUBE_ID_REGEX.test(sourceId)) {
      return { success: false, error: `n[${i}]: YouTube動画IDが不正です` };
    }
    if (item.r !== undefined && item.r !== 1) {
      return { success: false, error: `n[${i}]: 原点フラグが不正です` };
    }

    let note;
    if (item.m !== undefined) {
      if (typeof item.m !== "string" || item.m.length > MAX_PORTABLE_NOTE_LENGTH) {
        return { success: false, error: `n[${i}]: 曲メモが長すぎます` };
      }
      const trimmedNote = item.m.trim();
      if (trimmedNote) {
        note = trimmedNote.slice(0, MAX_PORTABLE_NOTE_LENGTH);
      }
    }

    let phrase;
    if (item.p !== undefined) {
      if (!Array.isArray(item.p) || item.p.length !== 3) {
        return { success: false, error: `n[${i}]: フレーズ指定の形式が不正です` };
      }
      const cleaned = [];
      let hasAnySlot = false;
      for (let r = 0; r < 3; r += 1) {
        if (!Object.prototype.hasOwnProperty.call(item.p, r)) {
          return { success: false, error: `n[${i}]: フレーズ指定の形式が不正です` };
        }
        const row = item.p[r];
        if (!Array.isArray(row) || row.length !== 3) {
          return { success: false, error: `n[${i}]: フレーズ指定の形式が不正です` };
        }
        const cleanedRow = [];
        for (let c = 0; c < 3; c += 1) {
          if (!Object.prototype.hasOwnProperty.call(row, c)) {
            return { success: false, error: `n[${i}]: フレーズ指定の形式が不正です` };
          }
          const slot = row[c];
          if (
            typeof slot !== "string" ||
            slot.length > MAX_PORTABLE_PHRASE_SLOT_LENGTH
          ) {
            return { success: false, error: `n[${i}]: フレーズ指定の形式が不正です` };
          }
          const normalizedSlot = slot
            .replace(/[\r\n]+/g, " ")
            .replace(UNSAFE_PHRASE_CHARS_REGEX, "")
            .trim()
            .slice(0, MAX_PORTABLE_PHRASE_SLOT_LENGTH);
          if (normalizedSlot.length > 0) hasAnySlot = true;
          cleanedRow.push(normalizedSlot);
        }
        cleaned.push(cleanedRow);
      }
      if (hasAnySlot) {
        phrase = cleaned;
      }
    }

    let artworkSourceId;
    if (item.a !== undefined) {
      if (item.s !== "y") {
        return {
          success: false,
          error: `n[${i}]: ジャケット用iTunes IDはYouTube曲のみ指定できます`,
        };
      }
      if (typeof item.a !== "string" || !ITUNES_TRACK_ID_REGEX.test(item.a.trim())) {
        return {
          success: false,
          error: `n[${i}]: ジャケット用iTunesトラックIDが不正です`,
        };
      }
      artworkSourceId = item.a.trim();
    }

    let discPlate;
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

    const track = { s: item.s, id: sourceId };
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

  const normalizedEdges = [];
  const edgePairs = new Set();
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

    const defaultIconForCategory = item.c === "d" ? "chance" : "roots";
    let icon;
    if (item.ic !== undefined) {
      if (typeof item.ic !== "string" || !EDGE_ICON_SET.has(item.ic)) {
        return { success: false, error: `e[${i}]: 接続アイコンの指定が不正です` };
      }
      if (item.ic !== defaultIconForCategory) {
        icon = item.ic;
      }
    }

    let note;
    if (item.m !== undefined) {
      if (typeof item.m !== "string" || item.m.length > MAX_PORTABLE_EDGE_NOTE_LENGTH) {
        return { success: false, error: `e[${i}]: 接続メモが長すぎます` };
      }
      const trimmedNote = item.m.trim();
      if (trimmedNote) {
        note = trimmedNote.slice(0, MAX_PORTABLE_EDGE_NOTE_LENGTH);
      }
    }

    const edge = { f: item.f, t: item.t, c: item.c };
    if (icon) edge.ic = icon;
    if (note) edge.m = note;
    normalizedEdges.push(edge);
  }

  if (hasPortableCycle(rawTracks.length, normalizedEdges)) {
    return { success: false, error: "系譜グラフに循環参照が含まれています" };
  }

  const rootsPerPlate = [0, 0, 0];
  const normalizedTracks = rawTracks.map((track, idx) => {
    const isRoot = incomingCounts[idx] === 0;
    const plate = track.d ?? 0;
    if (isRoot) rootsPerPlate[plate] += 1;
    const next = { s: track.s, id: track.id };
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
        error: `DISC ${p + 1} の原点（ROOT）は最大${MAX_PORTABLE_ROOTS}曲までです`,
      };
    }
  }

  const canonical = {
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

  const canonicalJson = JSON.stringify(canonical);
  if (Buffer.byteLength(canonicalJson, "utf-8") > MAX_PORTABLE_JSON_BYTES) {
    return { success: false, error: "ディスクデータのサイズ上限を超えています" };
  }

  return { success: true, data: canonical, canonicalJson };
}
