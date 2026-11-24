import {
  isSafeAvatarDataUrl,
  MAX_AVATAR_STOCK,
  normalizeAvatarStock,
} from "@/lib/urlSafety";

export { MAX_AVATAR_STOCK };
const MAX_AVATAR_STOCK_JSON_LENGTH = 520_000;
const AVATAR_STOCK_STORAGE_KEY = "lacquer:avatar-stock:v1";

function loadAvatarStock(): string[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(AVATAR_STOCK_STORAGE_KEY);
    if (!raw || raw.length > MAX_AVATAR_STOCK_JSON_LENGTH) return [];
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    return normalizeAvatarStock(parsed);
  } catch {
    return [];
  }
}

function saveAvatarStock(stock: readonly string[]): string[] {
  const normalized = normalizeAvatarStock(stock);
  if (typeof window !== "undefined") {
    try {
      window.localStorage.setItem(
        AVATAR_STOCK_STORAGE_KEY,
        JSON.stringify(normalized)
      );
    } catch {
      // Ignore quota / private mode storage errors
    }
  }
  return normalized;
}

/**
 * Load stored avatar stock and prepend the current raster avatar if not yet tracked.
 */
export function loadSyncedAvatarStock(currentAvatarUrl?: string): string[] {
  const stored = loadAvatarStock();
  if (
    currentAvatarUrl &&
    isSafeAvatarDataUrl(currentAvatarUrl) &&
    !stored.includes(currentAvatarUrl)
  ) {
    return addAvatarToStock(currentAvatarUrl, stored);
  }
  return stored;
}

export function addAvatarToStock(
  dataUrl: string,
  currentStock?: readonly string[]
): string[] {
  const base = normalizeAvatarStock(currentStock ?? loadAvatarStock());
  if (!isSafeAvatarDataUrl(dataUrl)) {
    return base;
  }
  return saveAvatarStock([dataUrl, ...base]);
}

export function removeAvatarFromStock(
  dataUrl: string,
  currentStock?: readonly string[]
): string[] {
  const base = normalizeAvatarStock(currentStock ?? loadAvatarStock());
  return saveAvatarStock(base.filter((item) => item !== dataUrl));
}
