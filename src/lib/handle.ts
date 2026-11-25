const HANDLE_REGEX = /^[A-Za-z0-9_-]{1,32}$/;

const RESERVED_HANDLES = new Set([
  "api",
  "u",
  "studio",
  "_next",
  "favicon.ico",
  "robots.txt",
  "sitemap.xml",
]);

/**
 * Normalize raw user input into a URL-safe handle candidate.
 */
export function normalizeUsernameHandle(raw: string): string {
  return raw
    .trim()
    .replace(/^@+/, "")
    .replace(/\s+/g, "_")
    .replace(/[^A-Za-z0-9_-]/g, "")
    .slice(0, 32);
}

/**
 * Validate that a handle matches character rules and is not a reserved route segment.
 */
export function isValidHandle(value: string): boolean {
  return (
    HANDLE_REGEX.test(value) &&
    !RESERVED_HANDLES.has(value.toLowerCase())
  );
}

/**
 * Build the public `/@username` profile path.
 */
export function formatProfilePath(username: string): string {
  return `/@${encodeURIComponent(username)}`;
}

/**
 * Build the public `/@username/qr` 3D CD share path.
 */
export function formatProfileQrPath(username: string): string {
  return `/@${encodeURIComponent(username)}/qr`;
}
