import type { CaseColorId, CoverStyleId } from "../lib/discTheme";
import type { EdgeIconId } from "../lib/edgeIcon";
import type { FeaturedLabelId } from "../lib/featuredTrack";

type SourceType = "itunes" | "youtube";

export type RouteCategory = "structural" | "serendipity";
export type DiscPlateIndex = 0 | 1 | 2;
export type TrackPhraseRow = [string, string, string];
export type TrackPhraseRows = [TrackPhraseRow, TrackPhraseRow, TrackPhraseRow];

export interface TrackNode {
  id: string;
  sourceType: SourceType;
  sourceId: string;
  title: string;
  artist: string;
  year: string;
  artworkUrl: string;
  /** Optional iTunes track ID providing official square artwork for a YouTube track */
  artworkSourceId?: string;
  previewUrl?: string;
  youtubeUrl?: string;
  externalUrl?: string;
  /** Optional 0-based disc plate index (0 = DISC 1, 1 = DISC 2, 2 = DISC 3; omitted means 0) */
  discIndex?: DiscPlateIndex;
  isRoot: boolean;
  /** Optional 3x3 structured liner-notes phrases (`[encounter, scene, highlight]`) */
  phrase?: TrackPhraseRows;
  note: string;
  createdAt: string;
}

export interface LacquerEdge {
  id: string;
  fromNodeId: string;
  toNodeId: string;
  category: RouteCategory;
  icon?: EdgeIconId;
  note: string;
}

export interface LacquerDisc {
  username: string;
  bio?: string;
  avatarUrl?: string;
  caseColor?: CaseColorId;
  coverStyle?: CoverStyleId;
  /** Optional ID of the user's favorite / lead track on this disc (defaults to nodes[0]) */
  featuredNodeId?: string;
  /** Optional editorial caption preset for the featured track (defaults to "favorite") */
  featuredLabel?: FeaturedLabelId;
  nodes: TrackNode[];
  edges: LacquerEdge[];
  updatedAt: string;
}

type DiscShelfKind = "created" | "saved" | "sample";

export interface UserProfile {
  username: string;
  avatarUrl?: string;
}

export interface StoredCreatedDisc {
  id: string;
  disc: LacquerDisc;
}

export interface StoredSavedDisc {
  id: string;
  savedAt: string;
  encodedPayload?: string;
  sampleUsername?: string;
  disc: LacquerDisc;
}

export interface CatalogDiscEntry {
  id: string;
  kind: DiscShelfKind;
  disc: LacquerDisc;
  isOwner: boolean;
  isCurated: boolean;
  encodedPayload?: string;
  sampleUsername?: string;
  savedAt?: string;
}

export interface CatalogCandidate {
  sourceType: SourceType;
  sourceId: string;
  title: string;
  artist: string;
  year: string;
  artworkUrl: string;
  artworkSourceId?: string;
  previewUrl?: string;
  youtubeUrl?: string;
  externalUrl?: string;
}

export interface ParentConnectionDraft {
  fromNodeId: string;
  category?: RouteCategory;
  icon?: EdgeIconId;
  note: string;
}
