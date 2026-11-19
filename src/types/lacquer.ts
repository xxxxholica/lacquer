export type SourceType = "itunes" | "youtube";

export type RouteCategory = "structural" | "serendipity";

export interface TrackNode {
  id: string;
  sourceType: SourceType;
  sourceId: string;
  title: string;
  artist: string;
  year: string;
  artworkUrl: string;
  previewUrl?: string;
  youtubeUrl?: string;
  externalUrl?: string;
  isRoot: boolean;
  note: string;
  createdAt: string;
}

export interface LacquerEdge {
  id: string;
  fromNodeId: string;
  toNodeId: string;
  category: RouteCategory;
  note: string;
}

export interface LacquerDisc {
  username: string;
  bio?: string;
  avatarUrl?: string;
  nodes: TrackNode[];
  edges: LacquerEdge[];
  updatedAt: string;
}

export interface CatalogDiscEntry {
  disc: LacquerDisc;
  isOwner: boolean;
  isCurated: boolean;
}

export interface CatalogCandidate {
  sourceType: SourceType;
  sourceId: string;
  title: string;
  artist: string;
  year: string;
  artworkUrl: string;
  previewUrl?: string;
  youtubeUrl?: string;
  externalUrl?: string;
}

export interface ParentConnectionDraft {
  fromNodeId: string;
  category: RouteCategory;
  note: string;
}
