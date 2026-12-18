export const AVATAR_PRESET_IDS = [
  "vinyl",
  "wave",
  "grid",
  "prism",
  "needle",
  "ring",
] as const;

export type AvatarPresetId = (typeof AVATAR_PRESET_IDS)[number];

export const MAX_AVATAR_DATA_URL_LENGTH = 120_000;
export const MAX_AVATAR_STOCK = 4;

const ALLOWED_AVATAR_MIME_TYPES = new Set([
  "image/png",
  "image/jpeg",
  "image/webp",
  "image/gif",
]);

export function isAllowedAvatarMimeType(mimeType: string): boolean {
  return ALLOWED_AVATAR_MIME_TYPES.has(mimeType.trim().toLowerCase());
}

const SAFE_AVATAR_DATA_URL_REGEX =
  /^data:image\/(?:png|jpeg|webp);base64,[A-Za-z0-9+/]+={0,2}$/;

/**
 * Validate that a URL string uses an explicit https: origin with no embedded credentials.
 */
export function isSafeHttpsUrl(value: string): boolean {
  if (!value || value.length > 2048) return false;
  try {
    const parsed = new URL(value);
    return (
      parsed.protocol === "https:" &&
      parsed.username === "" &&
      parsed.password === ""
    );
  } catch {
    return false;
  }
}

/**
 * Trim a URL string and return it only if it is a safe https: URL.
 */
export function sanitizeHttpsUrl(
  value: string | undefined | null
): string | undefined {
  if (!value) return undefined;
  const trimmed = value.trim();
  return isSafeHttpsUrl(trimmed) ? trimmed : undefined;
}

const ITUNES_TRACK_ID_REGEX = /^\d{1,20}$/;

/**
 * Validate a numeric iTunes trackId (1–20 ASCII digits).
 */
export function isValidItunesTrackId(value: string): boolean {
  return ITUNES_TRACK_ID_REGEX.test(value);
}

/**
 * Check whether a string identifies one of the built-in monochrome avatar presets.
 */
export function isAvatarPresetValue(value: string): boolean {
  if (!value.startsWith("preset:")) return false;
  const id = value.slice(7);
  return (AVATAR_PRESET_IDS as readonly string[]).includes(id);
}

/**
 * Pick a random built-in avatar preset value (`preset:<id>`), avoiding the current
 * preset when provided so manual re-rolls always change visibly.
 */
export function pickRandomAvatarPreset(currentAvatarUrl?: string): string {
  const currentId =
    currentAvatarUrl && isAvatarPresetValue(currentAvatarUrl)
      ? currentAvatarUrl.slice(7)
      : null;
  const pool = currentId
    ? AVATAR_PRESET_IDS.filter((id) => id !== currentId)
    : AVATAR_PRESET_IDS;
  const chosen = pool[Math.floor(Math.random() * pool.length)] ?? AVATAR_PRESET_IDS[0];
  return `preset:${chosen}`;
}

/**
 * Validate a base64 raster image data URL for avatars (never allowing SVG).
 */
export function isSafeAvatarDataUrl(value: string): boolean {
  if (!value || value.length > MAX_AVATAR_DATA_URL_LENGTH) return false;
  return SAFE_AVATAR_DATA_URL_REGEX.test(value);
}

/**
 * Validate any accepted avatar value (built-in preset, safe raster data URL, or https URL).
 */
export function isSafeAvatarUrl(value: string): boolean {
  return (
    isAvatarPresetValue(value) ||
    isSafeAvatarDataUrl(value) ||
    isSafeHttpsUrl(value)
  );
}

/**
 * Trim and validate an avatar URL/preset string, returning undefined if unsafe or empty.
 */
export function sanitizeAvatarUrl(
  value: string | undefined | null
): string | undefined {
  if (!value) return undefined;
  const trimmed = value.trim();
  return isSafeAvatarUrl(trimmed) ? trimmed : undefined;
}

/**
 * Filter and deduplicate avatar stock items to safe bounded raster data URLs.
 */
export function normalizeAvatarStock(items: readonly unknown[]): string[] {
  const result: string[] = [];
  for (const item of items) {
    if (typeof item !== "string") continue;
    const trimmed = item.trim();
    if (!isSafeAvatarDataUrl(trimmed)) continue;
    if (result.includes(trimmed)) continue;
    result.push(trimmed);
    if (result.length >= MAX_AVATAR_STOCK) break;
  }
  return result;
}
