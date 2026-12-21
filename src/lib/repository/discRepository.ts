import {
  CURATED_DISCS,
  DEFAULT_MY_USERNAME,
  getCuratedDiscByUsername,
} from "../../constants/catalogDiscs.ts";
import {
  generatePrefixedId,
  isValidHandle,
  isValidLocalDiscId,
} from "../handle.ts";
import { isValidEncodedPayloadSyntax } from "../portableDisc.ts";
import { MAX_DISC_JSON_LENGTH, validateDiscObject } from "../schema.ts";
import { pickRandomAvatarPreset, sanitizeAvatarUrl } from "../urlSafety.ts";
import type {
  CatalogDiscEntry,
  LacquerDisc,
  StoredCreatedDisc,
  StoredSavedDisc,
  UserProfile,
} from "../../types/lacquer";

export const MAX_CREATED_DISCS = 24;
export const MAX_SAVED_DISCS = 60;
export const DEFAULT_STARTER_SAVED_COUNT = 5;
const MAX_COLLECTION_JSON_LENGTH = 2_000_000;

export function createDefaultStarterSavedDiscs(): StoredSavedDisc[] {
  return CURATED_DISCS.slice(0, DEFAULT_STARTER_SAVED_COUNT).map((disc) => ({
    id: `sample_${disc.username}`,
    savedAt: disc.updatedAt,
    sampleUsername: disc.username,
    disc,
  }));
}

const PROFILE_STORAGE_KEY = "lacquer:profile:v1";
export const CREATED_DISCS_STORAGE_KEY = "lacquer:created-discs:v1";
export const SAVED_DISCS_STORAGE_KEY = "lacquer:saved-discs:v1";
const LEGACY_V1_STORAGE_KEY = "lacquer:my-disc:v1";
const LEGACY_V2_STORAGE_KEY = "lacquer:mvp:disc:v2";
const MY_DISC_UPDATED_EVENT = "lacquer:my-disc-updated";

export interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem?(key: string): void;
}

export function subscribeToMyDiscStorage(onStoreChange: () => void): () => void {
  if (typeof window === "undefined") return () => {};
  window.addEventListener("storage", onStoreChange);
  window.addEventListener(MY_DISC_UPDATED_EVENT, onStoreChange);
  return () => {
    window.removeEventListener("storage", onStoreChange);
    window.removeEventListener(MY_DISC_UPDATED_EVENT, onStoreChange);
  };
}

export function getMyDiscStorageSnapshot(): string {
  if (typeof window === "undefined") return "";
  try {
    return [
      window.localStorage.getItem(PROFILE_STORAGE_KEY) ?? "",
      window.localStorage.getItem(CREATED_DISCS_STORAGE_KEY) ?? "",
      window.localStorage.getItem(SAVED_DISCS_STORAGE_KEY) ?? "",
      window.localStorage.getItem(LEGACY_V1_STORAGE_KEY) ?? "",
      window.localStorage.getItem(LEGACY_V2_STORAGE_KEY) ?? "",
    ].join("\u0000");
  } catch {
    return "";
  }
}

function isDefaultLegacySample(rawParsed: unknown): boolean {
  if (!rawParsed || typeof rawParsed !== "object") return false;
  const obj = rawParsed as {
    username?: unknown;
    nodes?: Array<{ id?: unknown }>;
    edges?: Array<{ id?: unknown }>;
  };
  if (obj.username !== "master_cut") return false;
  if (!Array.isArray(obj.nodes) || obj.nodes.length !== 10) return false;
  if (!Array.isArray(obj.edges) || obj.edges.length !== 12) return false;
  return (
    obj.nodes.every((n, i) => n?.id === `n${i + 1}`) &&
    obj.edges.every((e, i) => e?.id === `e${i + 1}`)
  );
}

function hasSubstantiveDisc(disc: LacquerDisc | null): boolean {
  if (!disc) return false;
  return (
    disc.nodes.length > 0 ||
    Boolean(disc.bio?.trim()) ||
    Boolean(disc.avatarUrl) ||
    disc.username.toLowerCase() !== DEFAULT_MY_USERNAME
  );
}

function parseProfileObject(raw: unknown): UserProfile | null {
  if (!raw || typeof raw !== "object") return null;
  const obj = raw as { username?: unknown; avatarUrl?: unknown };
  if (typeof obj.username !== "string" || !isValidHandle(obj.username.trim())) {
    return null;
  }
  const avatarUrl =
    typeof obj.avatarUrl === "string"
      ? sanitizeAvatarUrl(obj.avatarUrl)
      : undefined;
  return {
    username: obj.username.trim(),
    ...(avatarUrl ? { avatarUrl } : {}),
  };
}

function parseCreatedDiscList(raw: unknown): StoredCreatedDisc[] {
  if (!Array.isArray(raw)) return [];
  const seenIds = new Set<string>();
  const out: StoredCreatedDisc[] = [];

  for (const item of raw) {
    if (out.length >= MAX_CREATED_DISCS) break;
    if (!item || typeof item !== "object") continue;
    const rec = item as { id?: unknown; disc?: unknown };
    if (
      typeof rec.id !== "string" ||
      !isValidLocalDiscId(rec.id) ||
      seenIds.has(rec.id)
    ) {
      continue;
    }
    const validated = validateDiscObject(rec.disc);
    if (!validated.success) continue;
    seenIds.add(rec.id);
    out.push({ id: rec.id, disc: validated.data });
  }
  return out;
}

function parseSavedDiscList(raw: unknown): StoredSavedDisc[] {
  if (!Array.isArray(raw)) return [];
  const seenIds = new Set<string>();
  const seenPayloads = new Set<string>();
  const seenSamples = new Set<string>();
  const out: StoredSavedDisc[] = [];

  for (const item of raw) {
    if (out.length >= MAX_SAVED_DISCS) break;
    if (!item || typeof item !== "object") continue;
    const rec = item as {
      id?: unknown;
      savedAt?: unknown;
      encodedPayload?: unknown;
      sampleUsername?: unknown;
      disc?: unknown;
    };
    if (
      typeof rec.id !== "string" ||
      !isValidLocalDiscId(rec.id) ||
      seenIds.has(rec.id)
    ) {
      continue;
    }

    const hasPayload = rec.encodedPayload !== undefined;
    const hasSample = rec.sampleUsername !== undefined;
    if (!hasPayload && !hasSample) continue;

    let encodedPayload: string | undefined;
    if (hasPayload) {
      if (
        typeof rec.encodedPayload !== "string" ||
        !isValidEncodedPayloadSyntax(rec.encodedPayload) ||
        seenPayloads.has(rec.encodedPayload)
      ) {
        continue;
      }
      encodedPayload = rec.encodedPayload;
    }

    let sampleUsername: string | undefined;
    if (hasSample) {
      if (
        typeof rec.sampleUsername !== "string" ||
        !isValidHandle(rec.sampleUsername.trim()) ||
        seenSamples.has(rec.sampleUsername.trim().toLowerCase())
      ) {
        continue;
      }
      sampleUsername = rec.sampleUsername.trim();
    }

    const validated = validateDiscObject(rec.disc);
    if (!validated.success) continue;

    // Keep read-only starter samples synced with current curated master definitions
    let normalizedDisc = validated.data;
    if (sampleUsername && !encodedPayload) {
      const sampleMaster = getCuratedDiscByUsername(sampleUsername);
      if (sampleMaster) {
        normalizedDisc = sampleMaster;
      }
    }

    const savedAt =
      typeof rec.savedAt === "string" && rec.savedAt.trim()
        ? rec.savedAt.trim().slice(0, 64)
        : normalizedDisc.updatedAt;

    seenIds.add(rec.id);
    if (encodedPayload) seenPayloads.add(encodedPayload);
    if (sampleUsername) seenSamples.add(sampleUsername.toLowerCase());
    out.push({
      id: rec.id,
      savedAt,
      ...(encodedPayload ? { encodedPayload } : {}),
      ...(sampleUsername ? { sampleUsername } : {}),
      disc: normalizedDisc,
    });
  }
  return out;
}

export interface DiscRepository {
  loadProfile(): UserProfile;
  saveProfile(profile: UserProfile): UserProfile;
  listCreatedDiscs(): StoredCreatedDisc[];
  findCreatedDiscById(id: string): StoredCreatedDisc | null;
  saveCreatedDisc(id: string, disc: LacquerDisc): StoredCreatedDisc;
  deleteCreatedDisc(id: string): boolean;
  restoreCreatedDisc(entry: StoredCreatedDisc, insertIndex?: number): boolean;
  createDraftDisc(id?: string): StoredCreatedDisc;
  listSavedDiscs(): StoredSavedDisc[];
  findSavedDiscById(id: string): StoredSavedDisc | null;
  findSavedDiscByPayload(encodedPayload: string): StoredSavedDisc | null;
  findSavedDiscBySampleUsername(username: string): StoredSavedDisc | null;
  saveExternalDisc(input: {
    disc: LacquerDisc;
    encodedPayload: string;
  }): StoredSavedDisc;
  saveSampleDisc(disc: LacquerDisc): StoredSavedDisc;
  removeSavedDisc(id: string): boolean;
  restoreSavedDisc(entry: StoredSavedDisc, insertIndex?: number): boolean;
  removeSavedDiscByPayload(encodedPayload: string): boolean;
  listCatalogEntries(): CatalogDiscEntry[];
  loadMyDisc(): LacquerDisc | null;
  saveMyDisc(disc: LacquerDisc): void;
  findDiscByUsername(
    username: string
  ): { id?: string; disc: LacquerDisc; isOwner: boolean } | null;
}

export class LocalStorageDiscRepository implements DiscRepository {
  private readonly getStorage: () => StorageLike | null;
  private readonly notify: () => void;

  constructor(options?: {
    storage?: StorageLike | null;
    onUpdate?: () => void;
  }) {
    this.getStorage =
      options && "storage" in options
        ? () => options.storage ?? null
        : () => (typeof window !== "undefined" ? window.localStorage : null);
    this.notify =
      options?.onUpdate ??
      (() => {
        if (typeof window !== "undefined") {
          window.dispatchEvent(new Event(MY_DISC_UPDATED_EVENT));
        }
      });
  }

  private readLegacyMyDisc(storage: StorageLike): LacquerDisc | null {
    try {
      const rawV1 = storage.getItem(LEGACY_V1_STORAGE_KEY);
      if (rawV1 && rawV1.length <= MAX_DISC_JSON_LENGTH) {
        const parsed = JSON.parse(rawV1) as unknown;
        const validated = validateDiscObject(parsed);
        if (validated.success) return validated.data;
      }

      const rawLegacy = storage.getItem(LEGACY_V2_STORAGE_KEY);
      if (!rawLegacy || rawLegacy.length > MAX_DISC_JSON_LENGTH) return null;
      const parsedLegacy = JSON.parse(rawLegacy) as unknown;
      if (isDefaultLegacySample(parsedLegacy)) {
        return null;
      }
      const validatedLegacy = validateDiscObject(parsedLegacy);
      if (!validatedLegacy.success) return null;

      return validatedLegacy.data.username.toLowerCase() === "master_cut"
        ? { ...validatedLegacy.data, username: DEFAULT_MY_USERNAME }
        : validatedLegacy.data;
    } catch {
      return null;
    }
  }

  private ensureMigrated(storage: StorageLike): StoredCreatedDisc[] {
    try {
      const rawCreated = storage.getItem(CREATED_DISCS_STORAGE_KEY);
      if (rawCreated !== null) {
        if (rawCreated.length > MAX_COLLECTION_JSON_LENGTH) return [];
        const parsed = JSON.parse(rawCreated) as unknown;
        return parseCreatedDiscList(parsed);
      }
    } catch {
      return [];
    }

    const legacy = this.readLegacyMyDisc(storage);
    if (!legacy || !hasSubstantiveDisc(legacy)) {
      return [];
    }

    const migrated: StoredCreatedDisc[] = [{ id: "disc_primary", disc: legacy }];
    try {
      storage.setItem(CREATED_DISCS_STORAGE_KEY, JSON.stringify(migrated));
      if (storage.getItem(PROFILE_STORAGE_KEY) === null) {
        const profile: UserProfile = {
          username: legacy.username,
          ...(legacy.avatarUrl ? { avatarUrl: legacy.avatarUrl } : {}),
        };
        storage.setItem(PROFILE_STORAGE_KEY, JSON.stringify(profile));
      }
    } catch {
      // Ignore quota / private mode storage errors
    }
    return migrated;
  }

  loadProfile(): UserProfile {
    const storage = this.getStorage();
    if (!storage) {
      return { username: DEFAULT_MY_USERNAME };
    }

    try {
      const raw = storage.getItem(PROFILE_STORAGE_KEY);
      if (raw && raw.length <= MAX_DISC_JSON_LENGTH) {
        const parsed = parseProfileObject(JSON.parse(raw) as unknown);
        if (parsed) return parsed;
      }
    } catch {
      // Fall through to created discs / legacy
    }

    const created = this.ensureMigrated(storage);
    const first = created[0]?.disc;
    if (first) {
      return {
        username: first.username,
        ...(first.avatarUrl ? { avatarUrl: first.avatarUrl } : {}),
      };
    }

    return { username: DEFAULT_MY_USERNAME };
  }

  saveProfile(profile: UserProfile): UserProfile {
    const normalized: UserProfile = {
      username: isValidHandle(profile.username.trim())
        ? profile.username.trim()
        : DEFAULT_MY_USERNAME,
      ...(sanitizeAvatarUrl(profile.avatarUrl)
        ? { avatarUrl: sanitizeAvatarUrl(profile.avatarUrl) }
        : {}),
    };

    const storage = this.getStorage();
    if (!storage) return normalized;

    try {
      storage.setItem(PROFILE_STORAGE_KEY, JSON.stringify(normalized));
      const existing = this.ensureMigrated(storage);
      if (existing.length > 0) {
        const synced = existing.map((entry) => ({
          ...entry,
          disc: {
            ...entry.disc,
            username: normalized.username,
            avatarUrl: normalized.avatarUrl,
          },
        }));
        storage.setItem(CREATED_DISCS_STORAGE_KEY, JSON.stringify(synced));
      }
      this.notify();
    } catch {
      // Ignore quota / private mode storage errors
    }
    return normalized;
  }

  listCreatedDiscs(): StoredCreatedDisc[] {
    const storage = this.getStorage();
    if (!storage) return [];
    return this.ensureMigrated(storage);
  }

  findCreatedDiscById(id: string): StoredCreatedDisc | null {
    const target = id.trim();
    if (!target || !isValidLocalDiscId(target)) return null;
    return this.listCreatedDiscs().find((entry) => entry.id === target) ?? null;
  }

  saveCreatedDisc(id: string, disc: LacquerDisc): StoredCreatedDisc {
    const safeId = isValidLocalDiscId(id.trim())
      ? id.trim()
      : generatePrefixedId("disc");
    const nextAvatar = sanitizeAvatarUrl(disc.avatarUrl);
    const normalizedDisc: LacquerDisc = {
      ...disc,
      avatarUrl: nextAvatar,
    };
    const nextEntry: StoredCreatedDisc = { id: safeId, disc: normalizedDisc };

    const storage = this.getStorage();
    if (!storage) return nextEntry;

    try {
      const existing = this.ensureMigrated(storage);
      // Remember the most recent handle as a convenient default for the next new disc
      const profile: UserProfile = {
        username: normalizedDisc.username,
        ...(nextAvatar ? { avatarUrl: nextAvatar } : {}),
      };
      storage.setItem(PROFILE_STORAGE_KEY, JSON.stringify(profile));

      // Each created disc keeps its own independent handle, icon, bio, and case styling
      const idx = existing.findIndex((entry) => entry.id === safeId);
      const updated: StoredCreatedDisc[] =
        idx >= 0
          ? existing.map((entry, i) => (i === idx ? nextEntry : entry))
          : [nextEntry, ...existing].slice(0, MAX_CREATED_DISCS);

      storage.setItem(CREATED_DISCS_STORAGE_KEY, JSON.stringify(updated));
      this.notify();
    } catch {
      // Ignore quota / private mode storage errors
    }

    return nextEntry;
  }

  deleteCreatedDisc(id: string): boolean {
    const target = id.trim();
    if (!target) return false;
    const storage = this.getStorage();
    if (!storage) return false;

    const existing = this.ensureMigrated(storage);
    const next = existing.filter((entry) => entry.id !== target);
    if (next.length === existing.length) return false;

    try {
      storage.setItem(CREATED_DISCS_STORAGE_KEY, JSON.stringify(next));
      this.notify();
    } catch {
      return false;
    }
    return true;
  }

  restoreCreatedDisc(entry: StoredCreatedDisc, insertIndex = 0): boolean {
    if (!isValidLocalDiscId(entry.id.trim())) return false;
    const validated = validateDiscObject(entry.disc);
    if (!validated.success) return false;
    const storage = this.getStorage();
    if (!storage) return false;

    const existing = this.ensureMigrated(storage).filter(
      (item) => item.id !== entry.id
    );
    const clampedIndex = Math.max(0, Math.min(insertIndex, existing.length));
    const restored: StoredCreatedDisc = {
      id: entry.id.trim(),
      disc: {
        ...validated.data,
        avatarUrl: sanitizeAvatarUrl(validated.data.avatarUrl),
      },
    };
    const next = [...existing];
    next.splice(clampedIndex, 0, restored);

    try {
      storage.setItem(
        CREATED_DISCS_STORAGE_KEY,
        JSON.stringify(next.slice(0, MAX_CREATED_DISCS))
      );
      this.notify();
    } catch {
      return false;
    }
    return true;
  }

  createDraftDisc(id?: string): StoredCreatedDisc {
    const profile = this.loadProfile();
    const draftId =
      id && isValidLocalDiscId(id.trim())
        ? id.trim()
        : generatePrefixedId("disc");
    // Give each new disc a fresh random geometric icon
    const avatarUrl = pickRandomAvatarPreset();
    return {
      id: draftId,
      disc: {
        username: profile.username,
        bio: "",
        avatarUrl,
        nodes: [],
        edges: [],
        updatedAt: new Date().toISOString(),
      },
    };
  }

  listSavedDiscs(): StoredSavedDisc[] {
    const storage = this.getStorage();
    if (!storage) return createDefaultStarterSavedDiscs();
    try {
      const raw = storage.getItem(SAVED_DISCS_STORAGE_KEY);
      if (raw === null) {
        return createDefaultStarterSavedDiscs();
      }
      if (!raw || raw.length > MAX_COLLECTION_JSON_LENGTH) return [];
      const parsed = JSON.parse(raw) as unknown;
      return parseSavedDiscList(parsed);
    } catch {
      return [];
    }
  }

  findSavedDiscById(id: string): StoredSavedDisc | null {
    const target = id.trim();
    if (!target || !isValidLocalDiscId(target)) return null;
    return this.listSavedDiscs().find((entry) => entry.id === target) ?? null;
  }

  findSavedDiscByPayload(encodedPayload: string): StoredSavedDisc | null {
    const target = encodedPayload.trim();
    if (!target) return null;
    return (
      this.listSavedDiscs().find((entry) => entry.encodedPayload === target) ??
      null
    );
  }

  findSavedDiscBySampleUsername(username: string): StoredSavedDisc | null {
    const target = username.trim().toLowerCase();
    if (!target) return null;
    return (
      this.listSavedDiscs().find(
        (entry) => entry.sampleUsername?.toLowerCase() === target
      ) ?? null
    );
  }

  saveExternalDisc(input: {
    disc: LacquerDisc;
    encodedPayload: string;
  }): StoredSavedDisc {
    const now = new Date().toISOString();
    const storage = this.getStorage();
    const existing = this.listSavedDiscs();
    const match = existing.find(
      (entry) => entry.encodedPayload === input.encodedPayload
    );

    const record: StoredSavedDisc = {
      id: match?.id ?? generatePrefixedId("saved"),
      savedAt: now,
      encodedPayload: input.encodedPayload,
      disc: {
        ...input.disc,
        avatarUrl: sanitizeAvatarUrl(input.disc.avatarUrl),
      },
    };

    if (!storage) return record;

    const rest = existing.filter(
      (entry) => entry.encodedPayload !== input.encodedPayload
    );
    const next = [record, ...rest].slice(0, MAX_SAVED_DISCS);
    try {
      storage.setItem(SAVED_DISCS_STORAGE_KEY, JSON.stringify(next));
      this.notify();
    } catch {
      // Ignore quota / private mode storage errors
    }

    return record;
  }

  saveSampleDisc(disc: LacquerDisc): StoredSavedDisc {
    const now = new Date().toISOString();
    const storage = this.getStorage();
    const existing = this.listSavedDiscs();
    const targetLower = disc.username.toLowerCase();
    const match = existing.find(
      (entry) => entry.sampleUsername?.toLowerCase() === targetLower
    );

    const record: StoredSavedDisc = {
      id: match?.id ?? `sample_${disc.username}`,
      savedAt: now,
      sampleUsername: disc.username,
      disc: {
        ...disc,
        avatarUrl: sanitizeAvatarUrl(disc.avatarUrl),
      },
    };

    if (!storage) return record;

    const rest = existing.filter(
      (entry) => entry.sampleUsername?.toLowerCase() !== targetLower
    );
    const next = [record, ...rest].slice(0, MAX_SAVED_DISCS);
    try {
      storage.setItem(SAVED_DISCS_STORAGE_KEY, JSON.stringify(next));
      this.notify();
    } catch {
      // Ignore quota / private mode storage errors
    }

    return record;
  }

  removeSavedDisc(id: string): boolean {
    const target = id.trim();
    if (!target) return false;
    const storage = this.getStorage();
    if (!storage) return false;

    const existing = this.listSavedDiscs();
    const next = existing.filter((entry) => entry.id !== target);
    if (next.length === existing.length) return false;

    try {
      storage.setItem(SAVED_DISCS_STORAGE_KEY, JSON.stringify(next));
      this.notify();
    } catch {
      return false;
    }
    return true;
  }

  restoreSavedDisc(entry: StoredSavedDisc, insertIndex = 0): boolean {
    const safeId = entry.id.trim();
    if (!isValidLocalDiscId(safeId)) return false;

    const safePayload =
      typeof entry.encodedPayload === "string" &&
      isValidEncodedPayloadSyntax(entry.encodedPayload)
        ? entry.encodedPayload
        : undefined;
    const safeSample =
      typeof entry.sampleUsername === "string" &&
      isValidHandle(entry.sampleUsername.trim())
        ? entry.sampleUsername.trim()
        : undefined;
    if (!safePayload && !safeSample) return false;

    const validated = validateDiscObject(entry.disc);
    if (!validated.success) return false;
    const storage = this.getStorage();
    if (!storage) return false;

    const existing = this.listSavedDiscs().filter(
      (item) =>
        item.id !== safeId &&
        (!safePayload || item.encodedPayload !== safePayload) &&
        (!safeSample ||
          item.sampleUsername?.toLowerCase() !== safeSample.toLowerCase())
    );
    const clampedIndex = Math.max(0, Math.min(insertIndex, existing.length));
    const safeSavedAt =
      typeof entry.savedAt === "string" && entry.savedAt.trim()
        ? entry.savedAt.trim().slice(0, 64)
        : validated.data.updatedAt;
    const restored: StoredSavedDisc = {
      id: safeId,
      savedAt: safeSavedAt,
      ...(safePayload ? { encodedPayload: safePayload } : {}),
      ...(safeSample ? { sampleUsername: safeSample } : {}),
      disc: {
        ...validated.data,
        avatarUrl: sanitizeAvatarUrl(validated.data.avatarUrl),
      },
    };
    const next = [...existing];
    next.splice(clampedIndex, 0, restored);

    try {
      storage.setItem(
        SAVED_DISCS_STORAGE_KEY,
        JSON.stringify(next.slice(0, MAX_SAVED_DISCS))
      );
      this.notify();
    } catch {
      return false;
    }
    return true;
  }

  removeSavedDiscByPayload(encodedPayload: string): boolean {
    const target = encodedPayload.trim();
    if (!target) return false;
    const storage = this.getStorage();
    if (!storage) return false;

    const existing = this.listSavedDiscs();
    const next = existing.filter((entry) => entry.encodedPayload !== target);
    if (next.length === existing.length) return false;

    try {
      storage.setItem(SAVED_DISCS_STORAGE_KEY, JSON.stringify(next));
      this.notify();
    } catch {
      return false;
    }
    return true;
  }

  listCatalogEntries(): CatalogDiscEntry[] {
    const createdEntries: CatalogDiscEntry[] = this.listCreatedDiscs().map(
      ({ id, disc }) => ({
        id,
        kind: "created",
        disc,
        isOwner: true,
        isCurated: false,
      })
    );

    const savedEntries: CatalogDiscEntry[] = this.listSavedDiscs().map(
      ({ id, disc, encodedPayload, sampleUsername, savedAt }) => ({
        id,
        kind: "saved",
        disc,
        isOwner: false,
        isCurated: Boolean(sampleUsername),
        encodedPayload,
        sampleUsername,
        savedAt,
      })
    );

    return [...createdEntries, ...savedEntries];
  }

  loadMyDisc(): LacquerDisc | null {
    return this.listCreatedDiscs()[0]?.disc ?? null;
  }

  saveMyDisc(disc: LacquerDisc): void {
    const primaryId = this.listCreatedDiscs()[0]?.id ?? "disc_primary";
    this.saveCreatedDisc(primaryId, disc);
  }

  findDiscByUsername(
    username: string
  ): { id?: string; disc: LacquerDisc; isOwner: boolean } | null {
    const target = username.trim().toLowerCase();
    if (!target) return null;

    const curated = getCuratedDiscByUsername(target);
    if (curated) {
      return { id: curated.username, disc: curated, isOwner: false };
    }

    const created = this.listCreatedDiscs();
    const matchedCreated = created.find(
      (entry) => entry.disc.username.toLowerCase() === target
    );
    if (matchedCreated) {
      return {
        id: matchedCreated.id,
        disc: matchedCreated.disc,
        isOwner: true,
      };
    }

    if (target === DEFAULT_MY_USERNAME) {
      if (created.length > 0) {
        return { id: created[0].id, disc: created[0].disc, isOwner: true };
      }
      const draft = this.createDraftDisc();
      return { id: draft.id, disc: draft.disc, isOwner: true };
    }

    return null;
  }
}

export const localStorageDiscRepository: DiscRepository =
  new LocalStorageDiscRepository();
