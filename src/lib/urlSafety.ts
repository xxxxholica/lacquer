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

const SAFE_AVATAR_DATA_URL_REGEX =
  /^data:image\/(?:png|jpeg|webp);base64,[A-Za-z0-9+/]+={0,2}$/;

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

export function sanitizeHttpsUrl(
  value: string | undefined | null
): string | undefined {
  if (!value) return undefined;
  const trimmed = value.trim();
  return isSafeHttpsUrl(trimmed) ? trimmed : undefined;
}

const ITUNES_TRACK_ID_REGEX = /^\d{1,20}$/;

export function isValidItunesTrackId(value: string): boolean {
  return ITUNES_TRACK_ID_REGEX.test(value);
}

export function isAvatarPresetValue(value: string): boolean {
  if (!value.startsWith("preset:")) return false;
  const id = value.slice(7);
  return (AVATAR_PRESET_IDS as readonly string[]).includes(id);
}

// リロール時に必ず見た目が変わるよう、現在のプリセットは抽選対象から除外する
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

// SVG 経由のスクリプト実行を防ぐため PNG/JPEG/WebP の Base64 データ URL のみ許可する
export function isSafeAvatarDataUrl(value: string): boolean {
  if (!value || value.length > MAX_AVATAR_DATA_URL_LENGTH) return false;
  return SAFE_AVATAR_DATA_URL_REGEX.test(value);
}

export function isSafeAvatarUrl(value: string): boolean {
  return (
    isAvatarPresetValue(value) ||
    isSafeAvatarDataUrl(value) ||
    isSafeHttpsUrl(value)
  );
}

export function sanitizeAvatarUrl(
  value: string | undefined | null
): string | undefined {
  if (!value) return undefined;
  const trimmed = value.trim();
  return isSafeAvatarUrl(trimmed) ? trimmed : undefined;
}
