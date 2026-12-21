import { MAX_DISC_GROOVES, MAX_NOTE_LENGTH } from "../constants/presets.ts";
import { DISC_PLATE_INDICES } from "./discPlates.ts";
import { isValidLocalDiscId } from "./handle.ts";
import { normalizeTrackPhrase } from "./trackPhrase.ts";
import { PLACEHOLDER_YEAR } from "./trackYear.ts";
import { isValidItunesTrackId, sanitizeHttpsUrl } from "./urlSafety.ts";
import { YOUTUBE_ID_REGEX } from "./youtube.ts";
import type {
  CatalogCandidate,
  DiscPlateIndex,
  TrackNode,
  TrackPhraseRows,
} from "../types/lacquer.ts";

export interface StagedTrackItem {
  key: string;
  candidate: CatalogCandidate;
  phrase?: TrackPhraseRows;
  note: string;
}

export type StagedByPlate = Record<DiscPlateIndex, StagedTrackItem[]>;

const STORAGE_PREFIX = "lacquer:staged-tray:v1:";
const MAX_STAGED_JSON_LENGTH = 200_000;

export function createEmptyStagedByPlate(): StagedByPlate {
  return { 0: [], 1: [], 2: [] };
}

export function makeStagedTrackKey(
  sourceType: CatalogCandidate["sourceType"],
  sourceId: string
): string {
  return `${sourceType}:${sourceId}`;
}

export function candidateToStagedItem(
  candidate: CatalogCandidate,
  note = ""
): StagedTrackItem {
  return {
    key: makeStagedTrackKey(candidate.sourceType, candidate.sourceId),
    candidate,
    note: note.slice(0, MAX_NOTE_LENGTH),
  };
}

export function trackNodeToStagedItem(node: TrackNode): StagedTrackItem {
  const artworkSourceId =
    node.sourceType === "youtube" &&
    node.artworkSourceId &&
    isValidItunesTrackId(node.artworkSourceId.trim())
      ? node.artworkSourceId.trim()
      : undefined;

  const normalizedPhrase = normalizeTrackPhrase(node.phrase);
  return {
    key: makeStagedTrackKey(node.sourceType, node.sourceId),
    candidate: {
      sourceType: node.sourceType,
      sourceId: node.sourceId,
      title: node.title,
      artist: node.artist,
      year: node.year,
      artworkUrl: sanitizeHttpsUrl(node.artworkUrl) ?? "",
      ...(artworkSourceId ? { artworkSourceId } : {}),
      previewUrl: sanitizeHttpsUrl(node.previewUrl),
      youtubeUrl: sanitizeHttpsUrl(node.youtubeUrl),
      externalUrl: sanitizeHttpsUrl(node.externalUrl),
    },
    ...(normalizedPhrase ? { phrase: normalizedPhrase } : {}),
    note: node.note.slice(0, MAX_NOTE_LENGTH),
  };
}

function sanitizeStagedItem(raw: unknown): StagedTrackItem | null {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const obj = raw as Record<string, unknown>;
  const cand = obj.candidate as Record<string, unknown> | undefined;
  if (!cand || typeof cand !== "object" || Array.isArray(cand)) return null;

  const sourceType = cand.sourceType;
  if (sourceType !== "itunes" && sourceType !== "youtube") return null;

  const sourceId = typeof cand.sourceId === "string" ? cand.sourceId.trim() : "";
  const title = typeof cand.title === "string" ? cand.title.trim() : "";
  const artist = typeof cand.artist === "string" ? cand.artist.trim() : "";
  if (!sourceId || !title || !artist) return null;
  if (sourceType === "itunes" && !isValidItunesTrackId(sourceId)) return null;
  if (sourceType === "youtube" && !YOUTUBE_ID_REGEX.test(sourceId)) return null;

  const year =
    typeof cand.year === "string" && cand.year.trim()
      ? cand.year.trim().slice(0, 12)
      : PLACEHOLDER_YEAR;
  const artworkUrl =
    typeof cand.artworkUrl === "string"
      ? (sanitizeHttpsUrl(cand.artworkUrl) ?? "")
      : "";
  const artworkSourceId =
    sourceType === "youtube" &&
    typeof cand.artworkSourceId === "string" &&
    isValidItunesTrackId(cand.artworkSourceId.trim())
      ? cand.artworkSourceId.trim()
      : undefined;
  const previewUrl =
    typeof cand.previewUrl === "string"
      ? sanitizeHttpsUrl(cand.previewUrl)
      : undefined;
  const youtubeUrl =
    typeof cand.youtubeUrl === "string"
      ? sanitizeHttpsUrl(cand.youtubeUrl)
      : undefined;
  const externalUrl =
    typeof cand.externalUrl === "string"
      ? sanitizeHttpsUrl(cand.externalUrl)
      : undefined;
  const note =
    typeof obj.note === "string" ? obj.note.slice(0, MAX_NOTE_LENGTH) : "";
  const phrase = normalizeTrackPhrase(obj.phrase);

  return {
    key: makeStagedTrackKey(sourceType, sourceId),
    candidate: {
      sourceType,
      sourceId,
      title: title.slice(0, 200),
      artist: artist.slice(0, 200),
      year,
      artworkUrl,
      ...(artworkSourceId ? { artworkSourceId } : {}),
      ...(previewUrl ? { previewUrl } : {}),
      ...(youtubeUrl ? { youtubeUrl } : {}),
      ...(externalUrl ? { externalUrl } : {}),
    },
    ...(phrase ? { phrase } : {}),
    note,
  };
}

export function loadStagedByPlate(scopeId: string | null): StagedByPlate {
  if (
    !scopeId ||
    !isValidLocalDiscId(scopeId) ||
    typeof window === "undefined"
  ) {
    return createEmptyStagedByPlate();
  }
  try {
    const raw = window.localStorage.getItem(`${STORAGE_PREFIX}${scopeId}`);
    if (!raw || raw.length > MAX_STAGED_JSON_LENGTH) {
      return createEmptyStagedByPlate();
    }
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      return createEmptyStagedByPlate();
    }

    const result = createEmptyStagedByPlate();
    for (const plateIndex of DISC_PLATE_INDICES) {
      const list = parsed[String(plateIndex)];
      if (!Array.isArray(list)) continue;
      const seen = new Set<string>();
      const cleaned: StagedTrackItem[] = [];
      for (const entry of list) {
        if (cleaned.length >= MAX_DISC_GROOVES) break;
        const item = sanitizeStagedItem(entry);
        if (!item || seen.has(item.key)) continue;
        seen.add(item.key);
        cleaned.push(item);
      }
      result[plateIndex] = cleaned;
    }
    return result;
  } catch {
    return createEmptyStagedByPlate();
  }
}

export function saveStagedByPlate(
  scopeId: string | null,
  staged: StagedByPlate
): void {
  if (
    !scopeId ||
    !isValidLocalDiscId(scopeId) ||
    typeof window === "undefined"
  ) {
    return;
  }
  try {
    const hasAny = DISC_PLATE_INDICES.some((idx) => staged[idx].length > 0);
    const key = `${STORAGE_PREFIX}${scopeId}`;
    if (!hasAny) {
      window.localStorage.removeItem(key);
      return;
    }
    window.localStorage.setItem(key, JSON.stringify(staged));
  } catch {
    // Ignore storage quota errors
  }
}
