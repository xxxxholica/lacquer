const HANDLE_REGEX = /^[A-Za-z0-9_-]{1,32}$/;
export const SHORT_ID_REGEX = /^[A-Za-z0-9]{8}$/;

const RESERVED_HANDLES = new Set([
  "api",
  "u",
  "s",
  "disc",
  "qr",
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
 * Validate an 8-character Base62 short URL identifier.
 */
export function isValidShortId(value: string): boolean {
  return SHORT_ID_REGEX.test(value);
}

/**
 * Build the static `/disc?u=<username>` profile path.
 */
export function formatProfilePath(username: string): string {
  return `/disc?u=${encodeURIComponent(username)}`;
}

/**
 * Build the static `/disc?u=<username>&profile=1` path that opens the profile modal.
 */
export function formatProfileModalPath(username: string): string {
  return `/disc?u=${encodeURIComponent(username)}&profile=1`;
}

/**
 * Build the static `/qr?u=<username>` 3D CD share path.
 */
export function formatProfileQrPath(username: string): string {
  return `/qr?u=${encodeURIComponent(username)}`;
}

/**
 * Build the static `/disc#<payload>` shared disc path.
 */
export function formatSharedDiscPath(encodedPayload: string): string {
  return `/disc#${encodedPayload}`;
}

/**
 * Build the static `/disc?profile=1#<payload>` path for a shared disc.
 */
export function formatSharedDiscProfilePath(encodedPayload: string): string {
  return `/disc?profile=1#${encodedPayload}`;
}

/**
 * Build the static `/qr#<payload>` shared 3D CD path.
 */
export function formatSharedQrPath(encodedPayload: string): string {
  return `/qr#${encodedPayload}`;
}

/**
 * Build the same-origin short URL path `/s/<id>`.
 */
export function formatShortSharePath(shortId: string): string {
  return `/s/${shortId}`;
}
