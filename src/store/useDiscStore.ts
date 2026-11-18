import { create } from "zustand";
import {
  MAX_DISC_GROOVES,
  MAX_EDGE_NOTE_LENGTH,
  MAX_NOTE_LENGTH,
  MAX_ROOT_GROOVES,
} from "@/constants/presets";
import { SAMPLE_DISC } from "@/constants/sampleDisc";
import { normalizeOrphanRoots, wouldCreateCycle } from "@/lib/dag";
import { localStorageDiscRepository } from "@/lib/repository/discRepository";
import { sanitizeHttpsUrl } from "@/lib/urlSafety";
import type {
  CatalogCandidate,
  LacquerDisc,
  LacquerEdge,
  ParentConnectionDraft,
  RouteCategory,
  TrackNode,
} from "@/types/lacquer";

function generateId(prefix: string): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return `${prefix}_${crypto.randomUUID().slice(0, 8)}`;
  }
  return `${prefix}_${Math.random().toString(36).slice(2, 10)}`;
}

export interface CutTrackPayload {
  candidate: CatalogCandidate;
  note: string;
}

export interface NodeEditPatch {
  title: string;
  artist: string;
  year: string;
  note: string;
}

interface ActionResult {
  ok: boolean;
  error?: string;
  nodeId?: string;
}

interface DiscStoreState {
  disc: LacquerDisc;
  selectedNodeId: string | null;

  hydrate: () => void;
  selectNode: (nodeId: string | null) => void;
  updateDiscMeta: (patch: {
    username: string;
    bio?: string;
  }) => void;
  addRootNode: (payload: CutTrackPayload) => ActionResult;
  addDerivedNode: (
    payload: CutTrackPayload,
    connection: ParentConnectionDraft
  ) => ActionResult;
  updateNodeMeta: (nodeId: string, patch: NodeEditPatch) => ActionResult;
  addEdge: (
    fromNodeId: string,
    toNodeId: string,
    category: RouteCategory,
    note: string
  ) => ActionResult;
  updateEdge: (
    edgeId: string,
    patch: { category: RouteCategory; note: string }
  ) => ActionResult;
  deleteEdge: (edgeId: string) => ActionResult;
  deleteNode: (nodeId: string) => void;
  replaceDisc: (nextDisc: LacquerDisc) => void;
  resetToSample: () => void;
  resetToBlank: () => void;
}

function persistDisc(disc: LacquerDisc): LacquerDisc {
  const updated: LacquerDisc = {
    ...disc,
    updatedAt: new Date().toISOString(),
  };
  localStorageDiscRepository.save(updated);
  return updated;
}

export const useDiscStore = create<DiscStoreState>((set, get) => ({
  disc: SAMPLE_DISC,
  selectedNodeId: SAMPLE_DISC.nodes[0]?.id ?? null,

  hydrate: () => {
    const stored = localStorageDiscRepository.load();
    if (stored) {
      set({
        disc: stored,
        selectedNodeId: stored.nodes[0]?.id ?? null,
      });
      return;
    }
    localStorageDiscRepository.save(SAMPLE_DISC);
    set({
      disc: SAMPLE_DISC,
      selectedNodeId: SAMPLE_DISC.nodes[0]?.id ?? null,
    });
  },

  selectNode: (nodeId) => set({ selectedNodeId: nodeId }),

  updateDiscMeta: (patch) => {
    const { disc } = get();
    const next = persistDisc({
      ...disc,
      username:
        patch.username
          .trim()
          .replace(/^@+/, "")
          .replace(/\s+/g, "_")
          .slice(0, 32) || disc.username,
      bio: patch.bio?.trim().slice(0, 160) ?? "",
    });
    set({ disc: next });
  },

  addRootNode: ({ candidate, note }) => {
    const { disc } = get();
    if (disc.nodes.length >= MAX_DISC_GROOVES) {
      return {
        ok: false,
        error: `原盤の上限（${MAX_DISC_GROOVES}曲）に達しています。`,
      };
    }
    const rootCount = disc.nodes.filter((n) => n.isRoot).length;
    if (rootCount >= MAX_ROOT_GROOVES) {
      return {
        ok: false,
        error: `起点（ROOT）は最大${MAX_ROOT_GROOVES}曲までです。既存の曲から派生させてください。`,
      };
    }

    const newNode: TrackNode = {
      id: generateId("node"),
      sourceType: candidate.sourceType,
      sourceId: candidate.sourceId,
      title: candidate.title.trim(),
      artist: candidate.artist.trim(),
      year: candidate.year.trim() || "----",
      artworkUrl: sanitizeHttpsUrl(candidate.artworkUrl) ?? "",
      previewUrl: sanitizeHttpsUrl(candidate.previewUrl),
      youtubeUrl: sanitizeHttpsUrl(candidate.youtubeUrl),
      externalUrl: sanitizeHttpsUrl(candidate.externalUrl),
      isRoot: true,
      note: note.trim().slice(0, MAX_NOTE_LENGTH),
      createdAt: new Date().toISOString(),
    };

    const next = persistDisc({
      ...disc,
      nodes: [...disc.nodes, newNode],
    });
    set({ disc: next, selectedNodeId: newNode.id });
    return { ok: true, nodeId: newNode.id };
  },

  addDerivedNode: ({ candidate, note }, connection) => {
    const { disc } = get();
    if (disc.nodes.length >= MAX_DISC_GROOVES) {
      return {
        ok: false,
        error: `原盤の上限（${MAX_DISC_GROOVES}曲）に達しています。`,
      };
    }
    if (!disc.nodes.some((n) => n.id === connection.fromNodeId)) {
      return {
        ok: false,
        error: "有効な親ノードを選択してください。",
      };
    }

    const nodeId = generateId("node");
    const newEdge: LacquerEdge = {
      id: generateId("edge"),
      fromNodeId: connection.fromNodeId,
      toNodeId: nodeId,
      category: connection.category,
      note: connection.note.trim().slice(0, MAX_EDGE_NOTE_LENGTH),
    };

    const newNode: TrackNode = {
      id: nodeId,
      sourceType: candidate.sourceType,
      sourceId: candidate.sourceId,
      title: candidate.title.trim(),
      artist: candidate.artist.trim(),
      year: candidate.year.trim() || "----",
      artworkUrl: sanitizeHttpsUrl(candidate.artworkUrl) ?? "",
      previewUrl: sanitizeHttpsUrl(candidate.previewUrl),
      youtubeUrl: sanitizeHttpsUrl(candidate.youtubeUrl),
      externalUrl: sanitizeHttpsUrl(candidate.externalUrl),
      isRoot: false,
      note: note.trim().slice(0, MAX_NOTE_LENGTH),
      createdAt: new Date().toISOString(),
    };

    const next = persistDisc({
      ...disc,
      nodes: [...disc.nodes, newNode],
      edges: [...disc.edges, newEdge],
    });
    set({ disc: next, selectedNodeId: newNode.id });
    return { ok: true, nodeId: newNode.id };
  },

  updateNodeMeta: (nodeId, patch) => {
    const { disc } = get();
    const existing = disc.nodes.find((n) => n.id === nodeId);
    if (!existing) {
      return { ok: false, error: "対象の曲が見つかりません。" };
    }

    const nextNodes = disc.nodes.map((n) =>
      n.id === nodeId
        ? {
            ...n,
            title: patch.title.trim() || n.title,
            artist: patch.artist.trim() || n.artist,
            year: patch.year.trim() || n.year,
            note: patch.note.trim().slice(0, MAX_NOTE_LENGTH),
          }
        : n
    );

    const next = persistDisc({
      ...disc,
      nodes: nextNodes,
    });
    set({ disc: next });
    return { ok: true, nodeId };
  },

  addEdge: (fromNodeId, toNodeId, category, note) => {
    const { disc } = get();
    const fromExists = disc.nodes.some((n) => n.id === fromNodeId);
    const toNode = disc.nodes.find((n) => n.id === toNodeId);
    if (!fromExists || !toNode) {
      return { ok: false, error: "対象の曲が見つかりません。" };
    }
    if (fromNodeId === toNodeId) {
      return { ok: false, error: "同じ曲同士は接続できません。" };
    }
    const alreadyExists = disc.edges.some(
      (e) => e.fromNodeId === fromNodeId && e.toNodeId === toNodeId
    );
    if (alreadyExists) {
      return { ok: false, error: "すでに接続されています。" };
    }
    if (wouldCreateCycle(disc.edges, fromNodeId, toNodeId)) {
      return {
        ok: false,
        error: "循環参照（サイクル）が発生するため接続できません。",
      };
    }

    const newEdge: LacquerEdge = {
      id: generateId("edge"),
      fromNodeId,
      toNodeId,
      category,
      note: note.trim().slice(0, MAX_EDGE_NOTE_LENGTH),
    };

    const nextNodes = toNode.isRoot
      ? disc.nodes.map((n) => (n.id === toNodeId ? { ...n, isRoot: false } : n))
      : disc.nodes;

    const next = persistDisc({
      ...disc,
      nodes: nextNodes,
      edges: [...disc.edges, newEdge],
    });
    set({ disc: next });
    return { ok: true, nodeId: toNodeId };
  },

  updateEdge: (edgeId, patch) => {
    const { disc } = get();
    const existing = disc.edges.find((e) => e.id === edgeId);
    if (!existing) {
      return { ok: false, error: "対象の繋がりが見つかりません。" };
    }

    const nextEdges = disc.edges.map((e) =>
      e.id === edgeId
        ? {
            ...e,
            category: patch.category,
            note: patch.note.trim().slice(0, MAX_EDGE_NOTE_LENGTH),
          }
        : e
    );

    const next = persistDisc({
      ...disc,
      edges: nextEdges,
    });
    set({ disc: next });
    return { ok: true };
  },

  deleteEdge: (edgeId) => {
    const { disc } = get();
    const existing = disc.edges.find((e) => e.id === edgeId);
    if (!existing) {
      return { ok: false, error: "対象の繋がりが見つかりません。" };
    }

    const remainingEdges = disc.edges.filter((e) => e.id !== edgeId);
    const normalizedNodes = normalizeOrphanRoots(disc.nodes, remainingEdges);
    const rootCount = normalizedNodes.filter((n) => n.isRoot).length;
    if (rootCount > MAX_ROOT_GROOVES) {
      return {
        ok: false,
        error: `原点の上限（${MAX_ROOT_GROOVES}曲）を超えるため、この繋がりは削除できません。`,
      };
    }

    const next = persistDisc({
      ...disc,
      nodes: normalizedNodes,
      edges: remainingEdges,
    });
    set({ disc: next });
    return { ok: true };
  },

  deleteNode: (nodeId) => {
    const { disc, selectedNodeId } = get();
    const remainingNodes = disc.nodes.filter((n) => n.id !== nodeId);
    const remainingEdges = disc.edges.filter(
      (e) => e.fromNodeId !== nodeId && e.toNodeId !== nodeId
    );
    const normalizedNodes = normalizeOrphanRoots(remainingNodes, remainingEdges);

    const nextSelected =
      selectedNodeId === nodeId
        ? (normalizedNodes[0]?.id ?? null)
        : selectedNodeId;

    const next = persistDisc({
      ...disc,
      nodes: normalizedNodes,
      edges: remainingEdges,
    });
    set({ disc: next, selectedNodeId: nextSelected });
  },

  replaceDisc: (nextDisc) => {
    const saved = persistDisc(nextDisc);
    set({
      disc: saved,
      selectedNodeId: saved.nodes[0]?.id ?? null,
    });
  },

  resetToSample: () => {
    const saved = persistDisc(SAMPLE_DISC);
    set({
      disc: saved,
      selectedNodeId: saved.nodes[0]?.id ?? null,
    });
  },

  resetToBlank: () => {
    const { disc } = get();
    const blank: LacquerDisc = {
      username: disc.username || "master_cut",
      bio: "",
      nodes: [],
      edges: [],
      updatedAt: new Date().toISOString(),
    };
    const saved = persistDisc(blank);
    set({
      disc: saved,
      selectedNodeId: null,
    });
  },
}));
