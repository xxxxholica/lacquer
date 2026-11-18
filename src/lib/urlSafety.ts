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
