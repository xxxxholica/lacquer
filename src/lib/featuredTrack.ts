import type { LacquerDisc, TrackNode } from "../types/lacquer";

export const FEATURED_LABEL_IDS = [
  "favorite",
  "moved",
  "origin",
  "anthem",
  "night",
  "recommend",
] as const;

export type FeaturedLabelId = (typeof FEATURED_LABEL_IDS)[number];

export const DEFAULT_FEATURED_LABEL: FeaturedLabelId = "favorite";

export const FEATURED_LABEL_TEXT: Record<FeaturedLabelId, string> = {
  favorite: "お気に入りの1曲",
  moved: "私を動かした1曲",
  origin: "原点の1曲",
  anthem: "人生の1曲",
  night: "夜に聴きたい1曲",
  recommend: "聴いてほしい1曲",
};

const FEATURED_LABEL_SET = new Set<string>(FEATURED_LABEL_IDS);

export function isFeaturedLabelId(value: unknown): value is FeaturedLabelId {
  return typeof value === "string" && FEATURED_LABEL_SET.has(value);
}

export function resolveFeaturedLabel(
  value: unknown
): FeaturedLabelId {
  return isFeaturedLabelId(value) ? value : DEFAULT_FEATURED_LABEL;
}

export function getFeaturedLabelText(
  disc: Pick<LacquerDisc, "featuredLabel">
): string {
  return FEATURED_LABEL_TEXT[resolveFeaturedLabel(disc.featuredLabel)];
}

/**
 * Resolve the featured (favorite) track for a disc.
 * Falls back to the first track (`nodes[0]`) when no explicit track is starred
 * or if the starred track was deleted.
 */
export function getFeaturedTrack(
  disc: Pick<LacquerDisc, "nodes" | "featuredNodeId">
): TrackNode | null {
  if (disc.nodes.length === 0) return null;
  if (disc.featuredNodeId) {
    const matched = disc.nodes.find((node) => node.id === disc.featuredNodeId);
    if (matched) return matched;
  }
  return disc.nodes[0] ?? null;
}

/**
 * Check whether a given node ID is currently the disc's featured track.
 */
export function isFeaturedTrack(
  disc: Pick<LacquerDisc, "nodes" | "featuredNodeId">,
  nodeId: string
): boolean {
  const featured = getFeaturedTrack(disc);
  return featured !== null && featured.id === nodeId;
}

/**
 * Format the featured track as a single compact display line ("Title — Artist").
 */
export function formatFeaturedTrackLine(
  disc: Pick<LacquerDisc, "nodes" | "featuredNodeId">
): string {
  const featured = getFeaturedTrack(disc);
  if (!featured) return "";
  const title = featured.title.trim();
  const artist = featured.artist.trim();
  if (title && artist) return `${title} — ${artist}`;
  return title || artist;
}
