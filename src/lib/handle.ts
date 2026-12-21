const HANDLE_REGEX = /^[A-Za-z0-9_-]{1,32}$/;
const SHORT_ID_REGEX = /^[A-Za-z0-9]{8}$/;
const LOCAL_DISC_ID_REGEX = /^[A-Za-z0-9_-]{1,64}$/;

export type DiscRouteRef =
  | { kind: "created"; id: string }
  | { kind: "new" }
  | { kind: "saved"; id: string }
  | { kind: "shared"; payload: string }
  | { kind: "sample"; username: string };

const RESERVED_HANDLES = new Set([
  "api",
  "u",
  "s",
  "shelf",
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
export function formatSharedDiscPath(
  encodedPayload: string,
  options?: { autosave?: boolean }
): string {
  return options?.autosave
    ? `/disc?autosave=1#${encodedPayload}`
    : `/disc#${encodedPayload}`;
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
 * Validate a local disc identifier used in `/disc?id=<id>` and `/disc?s=<id>`.
 */
export function isValidLocalDiscId(value: string): boolean {
  return LOCAL_DISC_ID_REGEX.test(value);
}

/**
 * Generate a short random identifier with the given prefix (e.g. `disc_a1b2c3d4`).
 */
export function generatePrefixedId(prefix: string): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return `${prefix}_${crypto.randomUUID().slice(0, 8)}`;
  }
  return `${prefix}_${Math.random().toString(36).slice(2, 10)}`;
}

/**
 * Build the static `/disc?new=1` path for a fresh unsaved draft disc.
 */
export function formatNewDiscPath(): string {
  return "/disc?new=1";
}

/**
 * Build the static `/disc?id=<id>` path for a locally created disc.
 */
export function formatCreatedDiscPath(id: string): string {
  return `/disc?id=${encodeURIComponent(id)}`;
}

/**
 * Build the static `/disc?id=<id>&profile=1` path for a locally created disc.
 */
function formatCreatedDiscProfilePath(id: string): string {
  return `/disc?id=${encodeURIComponent(id)}&profile=1`;
}

/**
 * Build the static `/qr?id=<id>` 3D CD share path for a locally created disc.
 */
function formatCreatedQrPath(id: string): string {
  return `/qr?id=${encodeURIComponent(id)}`;
}

/**
 * Build the static `/disc?s=<id>` path for a saved external disc.
 */
export function formatSavedDiscPath(id: string): string {
  return `/disc?s=${encodeURIComponent(id)}`;
}

/**
 * Build the static `/disc?s=<id>&profile=1` path for a saved external disc.
 */
function formatSavedDiscProfilePath(id: string): string {
  return `/disc?s=${encodeURIComponent(id)}&profile=1`;
}

/**
 * Build the static `/qr?s=<id>` 3D CD share path for a saved external disc.
 */
export function formatSavedQrPath(id: string): string {
  return `/qr?s=${encodeURIComponent(id)}`;
}

/**
 * Build the CD view href for any disc route reference.
 */
export function formatDiscHref(ref: DiscRouteRef): string {
  switch (ref.kind) {
    case "created":
      return formatCreatedDiscPath(ref.id);
    case "new":
      return formatNewDiscPath();
    case "saved":
      return formatSavedDiscPath(ref.id);
    case "shared":
      return formatSharedDiscPath(ref.payload);
    case "sample":
      return formatProfilePath(ref.username);
  }
}

/**
 * Build the CD view href with `?profile=1` for any disc route reference.
 */
export function formatDiscProfileHref(ref: DiscRouteRef): string {
  switch (ref.kind) {
    case "created":
      return formatCreatedDiscProfilePath(ref.id);
    case "new":
      return "/disc?new=1&profile=1";
    case "saved":
      return formatSavedDiscProfilePath(ref.id);
    case "shared":
      return formatSharedDiscProfilePath(ref.payload);
    case "sample":
      return formatProfileModalPath(ref.username);
  }
}

/**
 * Build the 3D CD / QR view href for any disc route reference.
 */
export function formatQrHref(ref: DiscRouteRef): string {
  switch (ref.kind) {
    case "created":
      return formatCreatedQrPath(ref.id);
    case "new":
      return "/qr?new=1";
    case "saved":
      return formatSavedQrPath(ref.id);
    case "shared":
      return formatSharedQrPath(ref.payload);
    case "sample":
      return formatProfileQrPath(ref.username);
  }
}

/**
 * Build the same-origin short URL path `/s/<id>`.
 */
export function formatShortSharePath(shortId: string): string {
  return `/s/${shortId}`;
}

/**
 * Match a top-gallery disc entry against user search input.
 * Accepts `@handle`, full-width `＠handle`, bare `handle`, bio, track title, or artist.
 */
export function matchesDiscSearchQuery(
  disc: {
    username: string;
    bio?: string;
    nodes: ReadonlyArray<{ title: string; artist: string }>;
  },
  rawQuery: string
): boolean {
  const normalized = rawQuery.trim().replace(/^[@＠]+/, "@").toLowerCase();
  if (!normalized) return true;
  const handleWithAt = `@${disc.username.toLowerCase()}`;
  if (handleWithAt.includes(normalized)) return true;
  const withoutAt = normalized.startsWith("@")
    ? normalized.slice(1)
    : normalized;
  if (!withoutAt) return true;
  if (disc.bio?.toLowerCase().includes(withoutAt)) return true;
  return disc.nodes.some(
    (node) =>
      node.title.toLowerCase().includes(withoutAt) ||
      node.artist.toLowerCase().includes(withoutAt)
  );
}
