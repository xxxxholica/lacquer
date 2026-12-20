import { create } from "zustand";
import { DEFAULT_MY_USERNAME } from "@/constants/catalogDiscs";
import {
  MAX_DISC_EDGES,
  MAX_DISC_GROOVES,
  MAX_EDGE_NOTE_LENGTH,
  MAX_NOTE_LENGTH,
  MAX_ROOT_GROOVES,
} from "@/constants/presets";
import { SAMPLE_DISC } from "@/constants/sampleDisc";
import { normalizeOrphanRoots, wouldCreateCycle } from "@/lib/dag";
import {
  getNodesForPlate,
  resolveNodeDiscIndex,
} from "@/lib/discPlates";
import { isCaseColorId, isCoverStyleId, type CaseColorId, type CoverStyleId } from "@/lib/discTheme";
import {
  getDefaultIconForCategory,
  isEdgeIconId,
  type EdgeIconId,
} from "@/lib/edgeIcon";
import { isFeaturedLabelId, type FeaturedLabelId } from "@/lib/featuredTrack";
import { isValidHandle, normalizeUsernameHandle } from "@/lib/handle";
import { localStorageDiscRepository } from "@/lib/repository/discRepository";
import {
  isValidItunesTrackId,
  pickRandomAvatarPreset,
  sanitizeAvatarUrl,
  sanitizeHttpsUrl,
} from "@/lib/urlSafety";
import type {
  CatalogCandidate,
  DiscPlateIndex,
  LacquerDisc,
  LacquerEdge,
  ParentConnectionDraft,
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
  artworkUrl?: string;
  /** Set a valid iTunes track ID to attach official artwork on a YouTube node, or null to clear */
  artworkSourceId?: string | null;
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
  activePlateIndex: DiscPlateIndex;
  selectedNodeId: string | null;
  isReadOnly: boolean;

  loadDiscForView: (
    disc: LacquerDisc,
    options: { readOnly: boolean; discId?: string | null; isDraft?: boolean }
  ) => void;
  forkDiscAsMine: (sourceDisc: LacquerDisc) => { id: string; disc: LacquerDisc };
  setActivePlate: (plateIndex: DiscPlateIndex) => void;
  selectNode: (nodeId: string | null) => void;
  updateDiscMeta: (patch: {
    username: string;
    bio?: string;
    avatarUrl?: string;
    caseColor?: CaseColorId;
    coverStyle?: CoverStyleId;
  }) => UpdateDiscMetaResult;
  setFeaturedTrack: (nodeId: string) => void;
  setFeaturedLabel: (label: FeaturedLabelId) => void;
  addRootNode: (
    payload: CutTrackPayload,
    plateIndex?: DiscPlateIndex
  ) => ActionResult;
  addDerivedNode: (
    payload: CutTrackPayload,
    connection: ParentConnectionDraft
  ) => ActionResult;
  updateNodeMeta: (nodeId: string, patch: NodeEditPatch) => ActionResult;
  addEdge: (
    fromNodeId: string,
    toNodeId: string,
    icon: EdgeIconId,
    note: string
  ) => ActionResult;
  updateEdge: (
    edgeId: string,
    patch: { icon: EdgeIconId; note: string }
  ) => ActionResult;
  deleteEdge: (edgeId: string) => ActionResult;
  deleteNode: (nodeId: string) => void;
  resetToSample: () => void;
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
  isRoot: boolean,
  plateIndex: DiscPlateIndex
): TrackNode {
  const artworkSourceId =
    candidate.sourceType === "youtube" &&
    candidate.artworkSourceId &&
    isValidItunesTrackId(candidate.artworkSourceId.trim())
      ? candidate.artworkSourceId.trim()
      : undefined;

  return {
    id,
    sourceType: candidate.sourceType,
    sourceId: candidate.sourceId,
    title: candidate.title.trim().slice(0, 200),
    artist: candidate.artist.trim().slice(0, 200),
    year: (candidate.year.trim() || "----").slice(0, 12),
    artworkUrl: sanitizeHttpsUrl(candidate.artworkUrl) ?? "",
    ...(artworkSourceId ? { artworkSourceId } : {}),
    previewUrl: sanitizeHttpsUrl(candidate.previewUrl),
    youtubeUrl: sanitizeHttpsUrl(candidate.youtubeUrl),
    externalUrl: sanitizeHttpsUrl(candidate.externalUrl),
    ...(plateIndex > 0 ? { discIndex: plateIndex } : {}),
    isRoot,
    note: note.trim().slice(0, MAX_NOTE_LENGTH),
    createdAt: new Date().toISOString(),
  };
}

export const useDiscStore = create<DiscStoreState>((set, get) => ({
  disc: EMPTY_DISC,
  activeDiscId: null,
  isDraftUnsaved: false,
  activePlateIndex: 0,
  selectedNodeId: null,
  isReadOnly: false,

  loadDiscForView: (disc, { readOnly, discId = null, isDraft = false }) => {
    const firstNode =
      getNodesForPlate(disc.nodes, 0)[0] ?? disc.nodes[0] ?? null;
    const initialPlate = firstNode ? resolveNodeDiscIndex(firstNode) : 0;
    set({
      disc,
      activeDiscId: readOnly ? null : discId,
      isDraftUnsaved: Boolean(!readOnly && isDraft),
      activePlateIndex: initialPlate,
      selectedNodeId: firstNode?.id ?? null,
      isReadOnly: readOnly,
    });
  },

  forkDiscAsMine: (sourceDisc) => {
    const profile = localStorageDiscRepository.loadProfile();
    const newId = generateId("disc");
    // Fork the grooves & case styling into a fresh independent disc with a random icon
    const forked: LacquerDisc = {
      username: profile.username || DEFAULT_MY_USERNAME,
      bio: "",
      avatarUrl: pickRandomAvatarPreset(),
      ...(sourceDisc.caseColor ? { caseColor: sourceDisc.caseColor } : {}),
      ...(sourceDisc.coverStyle ? { coverStyle: sourceDisc.coverStyle } : {}),
      ...(sourceDisc.featuredNodeId
        ? { featuredNodeId: sourceDisc.featuredNodeId }
        : {}),
      ...(sourceDisc.featuredLabel
        ? { featuredLabel: sourceDisc.featuredLabel }
        : {}),
      nodes: sourceDisc.nodes.map((node) => ({ ...node })),
      edges: sourceDisc.edges.map((edge) => ({ ...edge })),
      updatedAt: new Date().toISOString(),
    };
    const saved = persistDisc(newId, forked);
    const firstNode =
      getNodesForPlate(saved.disc.nodes, 0)[0] ?? saved.disc.nodes[0] ?? null;
    set({
      disc: saved.disc,
      activeDiscId: saved.id,
      isDraftUnsaved: false,
      activePlateIndex: firstNode ? resolveNodeDiscIndex(firstNode) : 0,
      selectedNodeId: firstNode?.id ?? null,
      isReadOnly: false,
    });
    return saved;
  },

  setActivePlate: (plateIndex) => {
    const { disc, selectedNodeId } = get();
    const plateNodes = getNodesForPlate(disc.nodes, plateIndex);
    const keepSelected = plateNodes.some((n) => n.id === selectedNodeId);
    set({
      activePlateIndex: plateIndex,
      selectedNodeId: keepSelected
        ? selectedNodeId
        : (plateNodes[0]?.id ?? null),
    });
  },

  selectNode: (nodeId) => {
    if (!nodeId) {
      set({ selectedNodeId: null });
      return;
    }
    const target = get().disc.nodes.find((n) => n.id === nodeId);
    if (!target) {
      set({ selectedNodeId: nodeId });
      return;
    }
    set({
      selectedNodeId: nodeId,
      activePlateIndex: resolveNodeDiscIndex(target),
    });
  },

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
      bio:
        patch.bio !== undefined
          ? patch.bio.trim().slice(0, 160)
          : (disc.bio ?? ""),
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

  setFeaturedTrack: (nodeId) => {
    const { disc, activeDiscId, isReadOnly } = get();
    if (isReadOnly) return;
    if (!disc.nodes.some((n) => n.id === nodeId)) return;

    const saved = persistDisc(activeDiscId, {
      ...disc,
      featuredNodeId: nodeId,
    });
    set({
      disc: saved.disc,
      activeDiscId: saved.id,
      isDraftUnsaved: false,
    });
  },

  setFeaturedLabel: (label) => {
    const { disc, activeDiscId, isReadOnly } = get();
    if (isReadOnly) return;
    if (!isFeaturedLabelId(label)) return;

    const saved = persistDisc(activeDiscId, {
      ...disc,
      featuredLabel: label,
    });
    set({
      disc: saved.disc,
      activeDiscId: saved.id,
      isDraftUnsaved: false,
    });
  },

  addRootNode: ({ candidate, note }, explicitPlateIndex) => {
    const { disc, activeDiscId, activePlateIndex, isReadOnly } = get();
    if (isReadOnly) return { ok: false, error: READ_ONLY_ERROR };

    const targetPlate = explicitPlateIndex ?? activePlateIndex;
    const plateNodes = getNodesForPlate(disc.nodes, targetPlate);

    if (plateNodes.length >= MAX_DISC_GROOVES) {
      return {
        ok: false,
        error: `DISC ${targetPlate + 1} の上限（${MAX_DISC_GROOVES}曲）に達しています。`,
      };
    }
    const rootCount = plateNodes.filter((n) => n.isRoot).length;
    if (rootCount >= MAX_ROOT_GROOVES) {
      return {
        ok: false,
        error: `DISC ${targetPlate + 1} の起点（ROOT）は最大${MAX_ROOT_GROOVES}曲までです。既存の曲から派生させてください。`,
      };
    }

    const newNode = createTrackNode(
      generateId("node"),
      candidate,
      note,
      true,
      targetPlate
    );

    const saved = persistDisc(activeDiscId, {
      ...disc,
      nodes: [...disc.nodes, newNode],
    });
    set({
      disc: saved.disc,
      activeDiscId: saved.id,
      isDraftUnsaved: false,
      activePlateIndex: targetPlate,
      selectedNodeId: newNode.id,
    });
    return { ok: true, nodeId: newNode.id };
  },

  addDerivedNode: ({ candidate, note }, connection) => {
    const { disc, activeDiscId, isReadOnly } = get();
    if (isReadOnly) return { ok: false, error: READ_ONLY_ERROR };

    const parentNode = disc.nodes.find((n) => n.id === connection.fromNodeId);
    if (!parentNode) {
      return {
        ok: false,
        error: "有効な親ノードを選択してください。",
      };
    }

    const targetPlate = resolveNodeDiscIndex(parentNode);
    const plateNodes = getNodesForPlate(disc.nodes, targetPlate);
    if (plateNodes.length >= MAX_DISC_GROOVES) {
      return {
        ok: false,
        error: `DISC ${targetPlate + 1} の上限（${MAX_DISC_GROOVES}曲）に達しています。`,
      };
    }
    if (disc.edges.length >= MAX_DISC_EDGES) {
      return {
        ok: false,
        error: `接続数の上限（${MAX_DISC_EDGES}本）に達しています。`,
      };
    }

    const resolvedIcon =
      connection.icon !== undefined
        ? isEdgeIconId(connection.icon)
          ? connection.icon
          : null
        : getDefaultIconForCategory(connection.category);
    if (!resolvedIcon) {
      return {
        ok: false,
        error: "繋がりのアイコン指定が不正です。",
      };
    }

    const nodeId = generateId("node");
    const newEdge: LacquerEdge = {
      id: generateId("edge"),
      fromNodeId: connection.fromNodeId,
      toNodeId: nodeId,
      category: connection.category ?? "structural",
      icon: resolvedIcon,
      note: connection.note.trim().slice(0, MAX_EDGE_NOTE_LENGTH),
    };

    const newNode = createTrackNode(
      nodeId,
      candidate,
      note,
      false,
      targetPlate
    );

    const saved = persistDisc(activeDiscId, {
      ...disc,
      nodes: [...disc.nodes, newNode],
      edges: [...disc.edges, newEdge],
    });
    set({
      disc: saved.disc,
      activeDiscId: saved.id,
      isDraftUnsaved: false,
      activePlateIndex: targetPlate,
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

    const nextNodes = disc.nodes.map((n) => {
      if (n.id !== nodeId) return n;

      let nextArtworkUrl = n.artworkUrl;
      let nextArtworkSourceId = n.artworkSourceId;

      if (n.sourceType === "youtube" && patch.artworkSourceId !== undefined) {
        if (patch.artworkSourceId === null) {
          nextArtworkSourceId = undefined;
          nextArtworkUrl =
            sanitizeHttpsUrl(patch.artworkUrl) ??
            `https://i.ytimg.com/vi/${n.sourceId}/hqdefault.jpg`;
        } else if (isValidItunesTrackId(patch.artworkSourceId.trim())) {
          nextArtworkSourceId = patch.artworkSourceId.trim();
          const safeArt = sanitizeHttpsUrl(patch.artworkUrl);
          if (safeArt) nextArtworkUrl = safeArt;
        }
      }

      return {
        ...n,
        title: (patch.title.trim() || n.title).slice(0, 200),
        artist: (patch.artist.trim() || n.artist).slice(0, 200),
        year: (patch.year.trim() || n.year).slice(0, 12),
        artworkUrl: nextArtworkUrl,
        artworkSourceId: nextArtworkSourceId,
        note: patch.note.trim().slice(0, MAX_NOTE_LENGTH),
      };
    });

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

  addEdge: (fromNodeId, toNodeId, icon, note) => {
    const { disc, activeDiscId, isReadOnly } = get();
    if (isReadOnly) return { ok: false, error: READ_ONLY_ERROR };

    const fromNode = disc.nodes.find((n) => n.id === fromNodeId);
    const toNode = disc.nodes.find((n) => n.id === toNodeId);
    if (!fromNode || !toNode) {
      return { ok: false, error: "対象の曲が見つかりません。" };
    }
    if (fromNodeId === toNodeId) {
      return { ok: false, error: "同じ曲同士は接続できません。" };
    }
    if (resolveNodeDiscIndex(fromNode) !== resolveNodeDiscIndex(toNode)) {
      return { ok: false, error: "異なるDISCの曲同士は接続できません。" };
    }
    const alreadyExists = disc.edges.some(
      (e) => e.fromNodeId === fromNodeId && e.toNodeId === toNodeId
    );
    if (alreadyExists) {
      return { ok: false, error: "すでに接続されています。" };
    }
    if (disc.edges.length >= MAX_DISC_EDGES) {
      return {
        ok: false,
        error: `接続数の上限（${MAX_DISC_EDGES}本）に達しています。`,
      };
    }
    if (wouldCreateCycle(disc.edges, fromNodeId, toNodeId)) {
      return {
        ok: false,
        error: "循環参照（サイクル）が発生するため接続できません。",
      };
    }

    if (!isEdgeIconId(icon)) {
      return {
        ok: false,
        error: "繋がりのアイコン指定が不正です。",
      };
    }

    const newEdge: LacquerEdge = {
      id: generateId("edge"),
      fromNodeId,
      toNodeId,
      category: "structural",
      icon,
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

    if (!isEdgeIconId(patch.icon)) {
      return {
        ok: false,
        error: "繋がりのアイコン指定が不正です。",
      };
    }

    const nextEdges = disc.edges.map((e) =>
      e.id === edgeId
        ? {
            ...e,
            icon: patch.icon,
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
    const targetNode = normalizedNodes.find((n) => n.id === existing.toNodeId);
    const targetPlate = targetNode ? resolveNodeDiscIndex(targetNode) : 0;
    const plateRootCount = getNodesForPlate(normalizedNodes, targetPlate).filter(
      (n) => n.isRoot
    ).length;
    if (plateRootCount > MAX_ROOT_GROOVES) {
      return {
        ok: false,
        error: `DISC ${targetPlate + 1} の原点上限（${MAX_ROOT_GROOVES}曲）を超えるため、この繋がりは削除できません。`,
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
    const { disc, activeDiscId, activePlateIndex, selectedNodeId, isReadOnly } =
      get();
    if (isReadOnly) return;

    const remainingNodes = disc.nodes.filter((n) => n.id !== nodeId);
    const remainingEdges = disc.edges.filter(
      (e) => e.fromNodeId !== nodeId && e.toNodeId !== nodeId
    );
    const normalizedNodes = normalizeOrphanRoots(remainingNodes, remainingEdges);

    const samePlateNodes = getNodesForPlate(normalizedNodes, activePlateIndex);
    const nextSelected =
      selectedNodeId === nodeId
        ? (samePlateNodes[0]?.id ?? null)
        : selectedNodeId;

    const nextFeatured =
      disc.featuredNodeId === nodeId ? undefined : disc.featuredNodeId;

    const saved = persistDisc(activeDiscId, {
      ...disc,
      featuredNodeId: nextFeatured,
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
      activePlateIndex: 0,
      selectedNodeId: saved.disc.nodes[0]?.id ?? null,
    });
  },
}));
