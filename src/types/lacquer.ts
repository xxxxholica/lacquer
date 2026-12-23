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
  /** YouTube 曲に正方形ジャケットを当てるための iTunes トラック ID */
  artworkSourceId?: string;
  previewUrl?: string;
  youtubeUrl?: string;
  externalUrl?: string;
  /** 0 始まりの DISC 番号（省略時は 0 扱い） */
  discIndex?: DiscPlateIndex;
  isRoot: boolean;
  /** 3x3 ライナーノーツの行順は [出会い, シーン, 聴きどころ] */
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
  /** 代表曲のノード ID（省略時は先頭曲扱い） */
  featuredNodeId?: string;
  /** 代表曲ラベルのプリセット（省略時は "favorite" 扱い） */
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
