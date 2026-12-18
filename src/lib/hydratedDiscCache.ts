import type { LacquerDisc } from "@/types/lacquer";

const MAX_CACHE_ENTRIES = 24;
const hydratedDiscCache = new Map<string, LacquerDisc>();

export function getCachedHydratedDisc(payload: string): LacquerDisc | null {
  return hydratedDiscCache.get(payload) ?? null;
}

export function setCachedHydratedDisc(payload: string, disc: LacquerDisc): void {
  if (!payload) return;
  if (hydratedDiscCache.has(payload)) {
    hydratedDiscCache.delete(payload);
  }
  hydratedDiscCache.set(payload, disc);
  while (hydratedDiscCache.size > MAX_CACHE_ENTRIES) {
    const oldestKey = hydratedDiscCache.keys().next().value;
    if (!oldestKey) break;
    hydratedDiscCache.delete(oldestKey);
  }
}
