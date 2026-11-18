import { SAMPLE_DISC } from "@/constants/sampleDisc";
import { validateDiscObject } from "@/lib/schema";
import type { LacquerDisc } from "@/types/lacquer";

const STORAGE_KEY = "lacquer:mvp:disc:v2";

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

export interface DiscRepository {
  load(): LacquerDisc | null;
  save(disc: LacquerDisc): void;
}

class LocalStorageDiscRepository implements DiscRepository {
  load(): LacquerDisc | null {
    if (typeof window === "undefined") return null;
    try {
      const rawV2 = window.localStorage.getItem(STORAGE_KEY);
      if (!rawV2) return null;

      const parsed = JSON.parse(rawV2) as unknown;
      if (
        isDefaultLegacySample(parsed) &&
        typeof (parsed as { updatedAt?: unknown }).updatedAt === "string" &&
        (parsed as { updatedAt: string }).updatedAt < SAMPLE_DISC.updatedAt
      ) {
        window.localStorage.removeItem(STORAGE_KEY);
        return null;
      }

      const validated = validateDiscObject(parsed);
      return validated.success ? validated.data : null;
    } catch {
      return null;
    }
  }

  save(disc: LacquerDisc): void {
    if (typeof window === "undefined") return;
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(disc));
    } catch {
      // Ignore quota / private mode storage errors in prototype
    }
  }
}

export const localStorageDiscRepository: DiscRepository =
  new LocalStorageDiscRepository();
