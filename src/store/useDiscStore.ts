import { create } from "zustand";
import {
  CURATED_USERNAMES,
  DEFAULT_MY_USERNAME,
} from "@/constants/catalogDiscs";
import {
  MAX_DISC_GROOVES,
  MAX_EDGE_NOTE_LENGTH,
  MAX_NOTE_LENGTH,
  MAX_ROOT_GROOVES,
} from "@/constants/presets";
import { SAMPLE_DISC } from "@/constants/sampleDisc";
import { normalizeOrphanRoots, wouldCreateCycle } from "@/lib/dag";
import { isCaseColorId, isCoverStyleId, type CaseColorId, type CoverStyleId } from "@/lib/discTheme";
import { isValidHandle, normalizeUsernameHandle } from "@/lib/handle";
import { localStorageDiscRepository } from "@/lib/repository/discRepository";
import { sanitizeAvatarUrl, sanitizeHttpsUrl } from "@/lib/urlSafety";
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

interface CutTrackPayload {
  candidate: CatalogCandidate;
  note: string;
}

interface NodeEditPatch {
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

interface UpdateDiscMetaResult {
  ok: boolean;
  error?: string;
  username?: string;
}

interface DiscStoreState {
  disc: LacquerDisc;
  activeDiscId: string | null;
  isDraftUnsaved: boolean;
  selectedNodeId: string | null;
  isReadOnly: boolean;

  loadDiscForView: (
    disc: LacquerDisc,
    options: { readOnly: boolean; discId?: string | null; isDraft?: boolean }
  ) => void;
  forkDiscAsMine: (sourceDisc: LacquerDisc) => { id: string; disc: LacquerDisc };
  selectNode: (nodeId: string | null) => void;
  updateDiscMeta: (patch: {
    username: string;
    bio?: string;
    avatarUrl?: string;
    caseColor?: CaseColorId;
    coverStyle?: CoverStyleId;
  }) => UpdateDiscMetaResult;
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
  deleteCurrentDisc: () => boolean;
  resetToSample: () => void;
  resetToBlank: () => void;
}

function persistDisc(
  activeDiscId: string | null,
  disc: LacquerDisc
): { id: string; disc: LacquerDisc } {
  const updated: LacquerDisc = {
    ...disc,
    updatedAt: new Date().toISOString(),
  };
  const targetId = activeDiscId || generateId("disc");
  return localStorageDiscRepository.saveCreatedDisc(targetId, updated);
}

const READ_ONLY_ERROR = "閲覧専用ページでは編集できません。";

const EMPTY_DISC: LacquerDisc = {
  username: "",
  bio: "",
  nodes: [],
  edges: [],
  updatedAt: "",
};

function createTrackNode(
  id: string,
  candidate: CatalogCandidate,
  note: string,
  isRoot: boolean
): TrackNode {
  return {
    id,
    sourceType: candidate.sourceType,
    sourceId: candidate.sourceId,
    title: candidate.title.trim().slice(0, 200),
    artist: candidate.artist.trim().slice(0, 200),
    year: (candidate.year.trim() || "----").slice(0, 12),
    artworkUrl: sanitizeHttpsUrl(candidate.artworkUrl) ?? "",
    previewUrl: sanitizeHttpsUrl(candidate.previewUrl),
    youtubeUrl: sanitizeHttpsUrl(candidate.youtubeUrl),
    externalUrl: sanitizeHttpsUrl(candidate.externalUrl),
    isRoot,
    note: note.trim().slice(0, MAX_NOTE_LENGTH),
    createdAt: new Date().toISOString(),
  };
}

export const useDiscStore = create<DiscStoreState>((set, get) => ({
  disc: EMPTY_DISC,
  activeDiscId: null,
  isDraftUnsaved: false,
  selectedNodeId: null,
  isReadOnly: false,

  loadDiscForView: (disc, { readOnly, discId = null, isDraft = false }) => {
    set({
      disc,
      activeDiscId: readOnly ? null : discId,
      isDraftUnsaved: Boolean(!readOnly && isDraft),
      selectedNodeId: disc.nodes[0]?.id ?? null,
      isReadOnly: readOnly,
    });
  },

  forkDiscAsMine: (sourceDisc) => {
    const profile = localStorageDiscRepository.loadProfile();
    const newId = generateId("disc");
    // Fork the grooves & case styling; keep my shared profile identity
    const forked: LacquerDisc = {
      username: profile.username || DEFAULT_MY_USERNAME,
      bio: "",
      avatarUrl: sanitizeAvatarUrl(profile.avatarUrl),
      ...(sourceDisc.caseColor ? { caseColor: sourceDisc.caseColor } : {}),
      ...(sourceDisc.coverStyle ? { coverStyle: sourceDisc.coverStyle } : {}),
      nodes: sourceDisc.nodes.map((node) => ({ ...node })),
      edges: sourceDisc.edges.map((edge) => ({ ...edge })),
      updatedAt: new Date().toISOString(),
    };
    const saved = persistDisc(newId, forked);
    set({
      disc: saved.disc,
      activeDiscId: saved.id,
      isDraftUnsaved: false,
      selectedNodeId: saved.disc.nodes[0]?.id ?? null,
      isReadOnly: false,
    });
    return saved;
  },

  selectNode: (nodeId) => set({ selectedNodeId: nodeId }),

  updateDiscMeta: (patch) => {
    const { disc, activeDiscId, isReadOnly } = get();
    if (isReadOnly) {
      return { ok: false, error: READ_ONLY_ERROR };
    }

    const normalized = normalizeUsernameHandle(patch.username);
    if (!isValidHandle(normalized)) {
      return {
        ok: false,
        error:
          "ユーザー名は半角英数字・アンダースコア(_)・ハイフン(-)のみ（1〜32文字・予約語不可）で指定してください。",
      };
    }

    if (
      CURATED_USERNAMES.has(normalized.toLowerCase()) &&
      disc.username.toLowerCase() !== normalized.toLowerCase()
    ) {
      return {
        ok: false,
        error: `@${normalized} は既に使われているため別のユーザー名を指定してください。`,
      };
    }

    const nextAvatar =
      patch.avatarUrl !== undefined
        ? sanitizeAvatarUrl(patch.avatarUrl)
        : disc.avatarUrl;
    const nextCaseColor =
      patch.caseColor !== undefined
        ? isCaseColorId(patch.caseColor)
          ? patch.caseColor
          : undefined
        : disc.caseColor;
    const nextCoverStyle =
      patch.coverStyle !== undefined
        ? isCoverStyleId(patch.coverStyle)
          ? patch.coverStyle
          : undefined
        : disc.coverStyle;

    const saved = persistDisc(activeDiscId, {
      ...disc,
      username: normalized,
      bio: patch.bio?.trim().slice(0, 160) ?? "",
      avatarUrl: nextAvatar,
      caseColor: nextCaseColor,
      coverStyle: nextCoverStyle,
    });
    set({
      disc: saved.disc,
      activeDiscId: saved.id,
      isDraftUnsaved: false,
    });
    return { ok: true, username: saved.disc.username };
  },

  addRootNode: ({ candidate, note }) => {
    const { disc, activeDiscId, isReadOnly } = get();
    if (isReadOnly) return { ok: false, error: READ_ONLY_ERROR };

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

    const newNode = createTrackNode(generateId("node"), candidate, note, true);

    const saved = persistDisc(activeDiscId, {
      ...disc,
      nodes: [...disc.nodes, newNode],
    });
    set({
      disc: saved.disc,
      activeDiscId: saved.id,
      isDraftUnsaved: false,
      selectedNodeId: newNode.id,
    });
    return { ok: true, nodeId: newNode.id };
  },

  addDerivedNode: ({ candidate, note }, connection) => {
    const { disc, activeDiscId, isReadOnly } = get();
    if (isReadOnly) return { ok: false, error: READ_ONLY_ERROR };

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

    const newNode = createTrackNode(nodeId, candidate, note, false);

    const saved = persistDisc(activeDiscId, {
      ...disc,
      nodes: [...disc.nodes, newNode],
      edges: [...disc.edges, newEdge],
    });
    set({
      disc: saved.disc,
      activeDiscId: saved.id,
      isDraftUnsaved: false,
      selectedNodeId: newNode.id,
    });
    return { ok: true, nodeId: newNode.id };
  },

  updateNodeMeta: (nodeId, patch) => {
    const { disc, activeDiscId, isReadOnly } = get();
    if (isReadOnly) return { ok: false, error: READ_ONLY_ERROR };

    const existing = disc.nodes.find((n) => n.id === nodeId);
    if (!existing) {
      return { ok: false, error: "対象の曲が見つかりません。" };
    }

    const nextNodes = disc.nodes.map((n) =>
      n.id === nodeId
        ? {
            ...n,
            title: (patch.title.trim() || n.title).slice(0, 200),
            artist: (patch.artist.trim() || n.artist).slice(0, 200),
            year: (patch.year.trim() || n.year).slice(0, 12),
            note: patch.note.trim().slice(0, MAX_NOTE_LENGTH),
          }
        : n
    );

    const saved = persistDisc(activeDiscId, {
      ...disc,
      nodes: nextNodes,
    });
    set({
      disc: saved.disc,
      activeDiscId: saved.id,
      isDraftUnsaved: false,
    });
    return { ok: true, nodeId };
  },

  addEdge: (fromNodeId, toNodeId, category, note) => {
    const { disc, activeDiscId, isReadOnly } = get();
    if (isReadOnly) return { ok: false, error: READ_ONLY_ERROR };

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

    const saved = persistDisc(activeDiscId, {
      ...disc,
      nodes: nextNodes,
      edges: [...disc.edges, newEdge],
    });
    set({
      disc: saved.disc,
      activeDiscId: saved.id,
      isDraftUnsaved: false,
    });
    return { ok: true, nodeId: toNodeId };
  },

  updateEdge: (edgeId, patch) => {
    const { disc, activeDiscId, isReadOnly } = get();
    if (isReadOnly) return { ok: false, error: READ_ONLY_ERROR };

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

    const saved = persistDisc(activeDiscId, {
      ...disc,
      edges: nextEdges,
    });
    set({
      disc: saved.disc,
      activeDiscId: saved.id,
      isDraftUnsaved: false,
    });
    return { ok: true };
  },

  deleteEdge: (edgeId) => {
    const { disc, activeDiscId, isReadOnly } = get();
    if (isReadOnly) return { ok: false, error: READ_ONLY_ERROR };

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

    const saved = persistDisc(activeDiscId, {
      ...disc,
      nodes: normalizedNodes,
      edges: remainingEdges,
    });
    set({
      disc: saved.disc,
      activeDiscId: saved.id,
      isDraftUnsaved: false,
    });
    return { ok: true };
  },

  deleteNode: (nodeId) => {
    const { disc, activeDiscId, selectedNodeId, isReadOnly } = get();
    if (isReadOnly) return;

    const remainingNodes = disc.nodes.filter((n) => n.id !== nodeId);
    const remainingEdges = disc.edges.filter(
      (e) => e.fromNodeId !== nodeId && e.toNodeId !== nodeId
    );
    const normalizedNodes = normalizeOrphanRoots(remainingNodes, remainingEdges);

    const nextSelected =
      selectedNodeId === nodeId
        ? (normalizedNodes[0]?.id ?? null)
        : selectedNodeId;

    const saved = persistDisc(activeDiscId, {
      ...disc,
      nodes: normalizedNodes,
      edges: remainingEdges,
    });
    set({
      disc: saved.disc,
      activeDiscId: saved.id,
      isDraftUnsaved: false,
      selectedNodeId: nextSelected,
    });
  },

  deleteCurrentDisc: () => {
    const { activeDiscId, isDraftUnsaved, isReadOnly } = get();
    if (isReadOnly) return false;
    if (activeDiscId && !isDraftUnsaved) {
      localStorageDiscRepository.deleteCreatedDisc(activeDiscId);
    }
    set({
      disc: EMPTY_DISC,
      activeDiscId: null,
      isDraftUnsaved: false,
      selectedNodeId: null,
    });
    return true;
  },

  resetToSample: () => {
    const { disc, activeDiscId, isReadOnly } = get();
    if (isReadOnly) return;

    const saved = persistDisc(activeDiscId, {
      ...SAMPLE_DISC,
      username: disc.username || DEFAULT_MY_USERNAME,
      avatarUrl: disc.avatarUrl ?? SAMPLE_DISC.avatarUrl,
      nodes: SAMPLE_DISC.nodes.map((n) => ({ ...n })),
      edges: SAMPLE_DISC.edges.map((e) => ({ ...e })),
    });
    set({
      disc: saved.disc,
      activeDiscId: saved.id,
      isDraftUnsaved: false,
      selectedNodeId: saved.disc.nodes[0]?.id ?? null,
    });
  },

  resetToBlank: () => {
    const { disc, activeDiscId, isReadOnly } = get();
    if (isReadOnly) return;

    const blank: LacquerDisc = {
      username: disc.username || DEFAULT_MY_USERNAME,
      bio: "",
      avatarUrl: disc.avatarUrl,
      ...(disc.caseColor ? { caseColor: disc.caseColor } : {}),
      ...(disc.coverStyle ? { coverStyle: disc.coverStyle } : {}),
      nodes: [],
      edges: [],
      updatedAt: new Date().toISOString(),
    };
    const saved = persistDisc(activeDiscId, blank);
    set({
      disc: saved.disc,
      activeDiscId: saved.id,
      isDraftUnsaved: false,
      selectedNodeId: null,
    });
  },
}));
