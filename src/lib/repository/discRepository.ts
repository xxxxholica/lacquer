import {
  CURATED_DISCS,
  DEFAULT_MY_USERNAME,
  getCuratedDiscByUsername,
} from "@/constants/catalogDiscs";
import { MAX_DISC_JSON_LENGTH, validateDiscObject } from "@/lib/schema";
import type { CatalogDiscEntry, LacquerDisc } from "@/types/lacquer";

const MY_DISC_STORAGE_KEY = "lacquer:my-disc:v1";
const LEGACY_STORAGE_KEY = "lacquer:mvp:disc:v2";
const MY_DISC_UPDATED_EVENT = "lacquer:my-disc-updated";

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
    return (
      window.localStorage.getItem(MY_DISC_STORAGE_KEY) ??
      window.localStorage.getItem(LEGACY_STORAGE_KEY) ??
      ""
    );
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

function createStarterMyDisc(): LacquerDisc {
  return {
    username: DEFAULT_MY_USERNAME,
    bio: "",
    avatarUrl: undefined,
    nodes: [],
    edges: [],
    updatedAt: new Date().toISOString(),
  };
}

export function hasSubstantiveDisc(disc: LacquerDisc | null): boolean {
  if (!disc) return false;
  return (
    disc.nodes.length > 0 ||
    Boolean(disc.bio?.trim()) ||
    Boolean(disc.avatarUrl) ||
    disc.username.toLowerCase() !== DEFAULT_MY_USERNAME
  );
}

interface DiscRepository {
  loadMyDisc(): LacquerDisc | null;
  saveMyDisc(disc: LacquerDisc): void;
  listCatalogEntries(): CatalogDiscEntry[];
  findDiscByUsername(
    username: string
  ): { disc: LacquerDisc; isOwner: boolean } | null;
}

class LocalStorageDiscRepository implements DiscRepository {
  loadMyDisc(): LacquerDisc | null {
    if (typeof window === "undefined") return null;
    try {
      const rawV1 = window.localStorage.getItem(MY_DISC_STORAGE_KEY);
      if (rawV1 && rawV1.length <= MAX_DISC_JSON_LENGTH) {
        const parsed = JSON.parse(rawV1) as unknown;
        const validated = validateDiscObject(parsed);
        if (validated.success) return validated.data;
      }

      const rawLegacy = window.localStorage.getItem(LEGACY_STORAGE_KEY);
      if (!rawLegacy || rawLegacy.length > MAX_DISC_JSON_LENGTH) return null;

      const parsedLegacy = JSON.parse(rawLegacy) as unknown;
      if (isDefaultLegacySample(parsedLegacy)) {
        return null;
      }

      const validatedLegacy = validateDiscObject(parsedLegacy);
      if (!validatedLegacy.success) return null;

      // Migrate customized legacy disc so user retains their edits under the new multi-disc model.
      const migrated: LacquerDisc =
        validatedLegacy.data.username.toLowerCase() === "master_cut"
          ? { ...validatedLegacy.data, username: DEFAULT_MY_USERNAME }
          : validatedLegacy.data;
      this.saveMyDisc(migrated);
      return migrated;
    } catch {
      return null;
    }
  }

  saveMyDisc(disc: LacquerDisc): void {
    if (typeof window !== "undefined") {
      try {
        window.localStorage.setItem(MY_DISC_STORAGE_KEY, JSON.stringify(disc));
        window.dispatchEvent(new Event(MY_DISC_UPDATED_EVENT));
      } catch {
        // Ignore quota / private mode storage errors in prototype
      }
    }
  }

  listCatalogEntries(): CatalogDiscEntry[] {
    const savedMine = this.loadMyDisc();
    const hasOwn = hasSubstantiveDisc(savedMine);
    const myLower = hasOwn && savedMine ? savedMine.username.toLowerCase() : null;
    const curatedEntries: CatalogDiscEntry[] = CURATED_DISCS.filter(
      (d) => d.username.toLowerCase() !== myLower
    ).map((disc) => ({
      disc,
      isOwner: false,
      isCurated: true,
    }));

    if (!hasOwn || !savedMine) {
      return curatedEntries;
    }

    return [
      {
        disc: savedMine,
        isOwner: true,
        isCurated: false,
      },
      ...curatedEntries,
    ];
  }

  findDiscByUsername(
    username: string
  ): { disc: LacquerDisc; isOwner: boolean } | null {
    const target = username.trim().toLowerCase();
    if (!target) return null;

    const savedMine = this.loadMyDisc();
    if (savedMine && savedMine.username.toLowerCase() === target) {
      return { disc: savedMine, isOwner: true };
    }

    const curated = getCuratedDiscByUsername(target);
    if (curated) {
      return { disc: curated, isOwner: false };
    }

    if (!savedMine && target === DEFAULT_MY_USERNAME) {
      return { disc: createStarterMyDisc(), isOwner: true };
    }

    return null;
  }
}

export const localStorageDiscRepository: DiscRepository =
  new LocalStorageDiscRepository();
