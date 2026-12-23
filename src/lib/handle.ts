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

export function normalizeUsernameHandle(raw: string): string {
  return raw
    .trim()
    .replace(/^@+/, "")
    .replace(/\s+/g, "_")
    .replace(/[^A-Za-z0-9_-]/g, "")
    .slice(0, 32);
}

export function isValidHandle(value: string): boolean {
  return (
    HANDLE_REGEX.test(value) &&
    !RESERVED_HANDLES.has(value.toLowerCase())
  );
}

export function isValidShortId(value: string): boolean {
  return SHORT_ID_REGEX.test(value);
}

export function formatProfilePath(username: string): string {
  return `/disc?u=${encodeURIComponent(username)}`;
}

export function formatProfileModalPath(username: string): string {
  return `/disc?u=${encodeURIComponent(username)}&profile=1`;
}

export function formatProfileQrPath(username: string): string {
  return `/qr?u=${encodeURIComponent(username)}`;
}

export function formatSharedDiscPath(
  encodedPayload: string,
  options?: { autosave?: boolean }
): string {
  return options?.autosave
    ? `/disc?autosave=1#${encodedPayload}`
    : `/disc#${encodedPayload}`;
}

export function formatSharedDiscProfilePath(encodedPayload: string): string {
  return `/disc?profile=1#${encodedPayload}`;
}

export function formatSharedQrPath(encodedPayload: string): string {
  return `/qr#${encodedPayload}`;
}

export function isValidLocalDiscId(value: string): boolean {
  return LOCAL_DISC_ID_REGEX.test(value);
}

export function generatePrefixedId(prefix: string): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return `${prefix}_${crypto.randomUUID().slice(0, 8)}`;
  }
  return `${prefix}_${Math.random().toString(36).slice(2, 10)}`;
}

export function formatNewDiscPath(): string {
  return "/disc?new=1";
}

export function formatCreatedDiscPath(id: string): string {
  return `/disc?id=${encodeURIComponent(id)}`;
}

function formatCreatedDiscProfilePath(id: string): string {
  return `/disc?id=${encodeURIComponent(id)}&profile=1`;
}

function formatCreatedQrPath(id: string): string {
  return `/qr?id=${encodeURIComponent(id)}`;
}

export function formatSavedDiscPath(id: string): string {
  return `/disc?s=${encodeURIComponent(id)}`;
}

function formatSavedDiscProfilePath(id: string): string {
  return `/disc?s=${encodeURIComponent(id)}&profile=1`;
}

export function formatSavedQrPath(id: string): string {
  return `/qr?s=${encodeURIComponent(id)}`;
}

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

export function formatShortSharePath(shortId: string): string {
  return `/s/${shortId}`;
}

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
