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
import {
  buildSplicedEdgesForNodeRemoval,
  canReparentNode,
  normalizeOrphanRoots,
} from "@/lib/dag";
import {
  getNodesForPlate,
  resolveNodeDiscIndex,
} from "@/lib/discPlates";
import { isCaseColorId, isCoverStyleId, type CaseColorId, type CoverStyleId } from "@/lib/discTheme";
import {
  DEFAULT_EDGE_ICON,
  getDefaultIconForCategory,
  isEdgeIconId,
} from "@/lib/edgeIcon";
import {
  generatePrefixedId,
  isValidHandle,
  normalizeUsernameHandle,
} from "@/lib/handle";
import { localStorageDiscRepository } from "@/lib/repository/discRepository";
import { normalizeTrackPhrase } from "@/lib/trackPhrase";
import { PLACEHOLDER_YEAR } from "@/lib/trackYear";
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
  TrackPhraseRows,
} from "@/types/lacquer";

interface CutTrackPayload {
  candidate: CatalogCandidate;
  phrase?: TrackPhraseRows;
  note: string;
}

interface NodeEditPatch {
  title: string;
  artist: string;
  year: string;
  note: string;
  /** Set a 3x3 structured phrase matrix, pass null to clear, or omit to preserve existing */
  phrase?: TrackPhraseRows | null;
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
    options: {
      readOnly: boolean;
      discId?: string | null;
      isDraft?: boolean;
      preservePosition?: boolean;
    }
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
  addRootNode: (
    payload: CutTrackPayload,
    plateIndex?: DiscPlateIndex
  ) => ActionResult;
  addDerivedNode: (
    payload: CutTrackPayload,
    connection: ParentConnectionDraft
  ) => ActionResult;
  updateNodeMeta: (nodeId: string, patch: NodeEditPatch) => ActionResult;
  reparentNode: (nodeId: string, newParentId: string) => ActionResult;
  makeNodeRoot: (nodeId: string) => ActionResult;
  deleteNode: (nodeId: string) => ActionResult;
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
  const targetId = activeDiscId || generatePrefixedId("disc");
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
  plateIndex: DiscPlateIndex,
  extras?: {
    phrase?: TrackPhraseRows;
  }
): TrackNode {
  const artworkSourceId =
    candidate.sourceType === "youtube" &&
    candidate.artworkSourceId &&
    isValidItunesTrackId(candidate.artworkSourceId.trim())
      ? candidate.artworkSourceId.trim()
      : undefined;
  const normalizedPhrase = normalizeTrackPhrase(extras?.phrase);

  return {
    id,
    sourceType: candidate.sourceType,
    sourceId: candidate.sourceId,
    title: candidate.title.trim().slice(0, 200),
    artist: candidate.artist.trim().slice(0, 200),
    year: (candidate.year.trim() || PLACEHOLDER_YEAR).slice(0, 12),
    artworkUrl: sanitizeHttpsUrl(candidate.artworkUrl) ?? "",
    ...(artworkSourceId ? { artworkSourceId } : {}),
    previewUrl: sanitizeHttpsUrl(candidate.previewUrl),
    youtubeUrl: sanitizeHttpsUrl(candidate.youtubeUrl),
    externalUrl: sanitizeHttpsUrl(candidate.externalUrl),
    ...(plateIndex > 0 ? { discIndex: plateIndex } : {}),
    isRoot,
    ...(normalizedPhrase ? { phrase: normalizedPhrase } : {}),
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

  loadDiscForView: (
    disc,
    { readOnly, discId = null, isDraft = false, preservePosition = false }
  ) => {
    const prev = get();
    const firstNode =
      getNodesForPlate(disc.nodes, 0)[0] ?? disc.nodes[0] ?? null;
    const defaultPlate = firstNode ? resolveNodeDiscIndex(firstNode) : 0;

    if (preservePosition) {
      const keptPlate = prev.activePlateIndex;
      const plateNodes = getNodesForPlate(disc.nodes, keptPlate);
      const nextPlate = plateNodes.length > 0 ? keptPlate : defaultPlate;
      const nextPlateNodes =
        nextPlate === keptPlate
          ? plateNodes
          : getNodesForPlate(disc.nodes, nextPlate);
      const keptSelected =
        prev.selectedNodeId &&
        nextPlateNodes.some((n) => n.id === prev.selectedNodeId)
          ? prev.selectedNodeId
          : (nextPlateNodes[0]?.id ?? null);
      set({
        disc,
        activeDiscId: readOnly ? null : discId,
        isDraftUnsaved: Boolean(!readOnly && isDraft),
        activePlateIndex: nextPlate,
        selectedNodeId: keptSelected,
        isReadOnly: readOnly,
      });
      return;
    }

    set({
      disc,
      activeDiscId: readOnly ? null : discId,
      isDraftUnsaved: Boolean(!readOnly && isDraft),
      activePlateIndex: defaultPlate,
      selectedNodeId: firstNode?.id ?? null,
      isReadOnly: readOnly,
    });
  },

  forkDiscAsMine: (sourceDisc) => {
    const profile = localStorageDiscRepository.loadProfile();
    const newId = generatePrefixedId("disc");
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
          "ユーザー名は半角英数字と _ - のみ、1〜32文字の予約語以外で指定してください。",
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

  addRootNode: ({ candidate, phrase, note }, explicitPlateIndex) => {
    const { disc, activeDiscId, activePlateIndex, isReadOnly } = get();
    if (isReadOnly) return { ok: false, error: READ_ONLY_ERROR };

    const targetPlate = explicitPlateIndex ?? activePlateIndex;
    const plateNodes = getNodesForPlate(disc.nodes, targetPlate);

    if (plateNodes.length >= MAX_DISC_GROOVES) {
      return {
        ok: false,
        error: `DISC ${targetPlate + 1} は最大${MAX_DISC_GROOVES}曲までです。`,
      };
    }
    const rootCount = plateNodes.filter((n) => n.isRoot).length;
    if (rootCount >= MAX_ROOT_GROOVES) {
      return {
        ok: false,
        error: `DISC ${targetPlate + 1} の原点は最大${MAX_ROOT_GROOVES}曲までです。既存の曲から派生させてください。`,
      };
    }

    const newNode = createTrackNode(
      generatePrefixedId("node"),
      candidate,
      note,
      true,
      targetPlate,
      { phrase }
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

  addDerivedNode: ({ candidate, phrase, note }, connection) => {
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
        error: `DISC ${targetPlate + 1} は最大${MAX_DISC_GROOVES}曲までです。`,
      };
    }
    if (disc.edges.length >= MAX_DISC_EDGES) {
      return {
        ok: false,
        error: `接続は最大${MAX_DISC_EDGES}本までです。`,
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

    const nodeId = generatePrefixedId("node");
    const newEdge: LacquerEdge = {
      id: generatePrefixedId("edge"),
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
      targetPlate,
      { phrase }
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

      const nextPhrase =
        patch.phrase === undefined
          ? n.phrase
          : patch.phrase === null
            ? undefined
            : normalizeTrackPhrase(patch.phrase);

      const updated: TrackNode = {
        ...n,
        title: (patch.title.trim() || n.title).slice(0, 200),
        artist: (patch.artist.trim() || n.artist).slice(0, 200),
        year: (patch.year.trim() || n.year).slice(0, 12),
        artworkUrl: nextArtworkUrl,
        artworkSourceId: nextArtworkSourceId,
        note: patch.note.trim().slice(0, MAX_NOTE_LENGTH),
      };
      if (nextPhrase) {
        updated.phrase = nextPhrase;
      } else {
        delete updated.phrase;
      }
      return updated;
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

  reparentNode: (nodeId, newParentId) => {
    const { disc, activeDiscId, isReadOnly } = get();
    if (isReadOnly) return { ok: false, error: READ_ONLY_ERROR };

    const targetNode = disc.nodes.find((n) => n.id === nodeId);
    const parentNode = disc.nodes.find((n) => n.id === newParentId);
    if (!targetNode || !parentNode) {
      return { ok: false, error: "対象の曲が見つかりません。" };
    }
    if (resolveNodeDiscIndex(targetNode) !== resolveNodeDiscIndex(parentNode)) {
      return { ok: false, error: "異なるDISCの曲同士は接続できません。" };
    }

    const check = canReparentNode(disc.edges, nodeId, newParentId);
    if (!check.ok) {
      if (check.reason === "self") {
        return { ok: false, error: "同じ曲同士は接続できません。" };
      }
      if (check.reason === "already-parent") {
        return { ok: false, error: "すでに繋がっています。" };
      }
      return { ok: false, error: "配下の曲には移動できません。" };
    }

    const withoutIncoming = disc.edges.filter((e) => e.toNodeId !== nodeId);
    if (withoutIncoming.length + 1 > MAX_DISC_EDGES) {
      return {
        ok: false,
        error: `接続は最大${MAX_DISC_EDGES}本までです。`,
      };
    }

    const newEdge: LacquerEdge = {
      id: generatePrefixedId("edge"),
      fromNodeId: newParentId,
      toNodeId: nodeId,
      category: "structural",
      icon: DEFAULT_EDGE_ICON,
      note: "",
    };

    const nextEdges = [...withoutIncoming, newEdge];
    const nextNodes = normalizeOrphanRoots(
      disc.nodes.map((n) => (n.id === nodeId ? { ...n, isRoot: false } : n)),
      nextEdges
    );

    const saved = persistDisc(activeDiscId, {
      ...disc,
      nodes: nextNodes,
      edges: nextEdges,
    });
    set({
      disc: saved.disc,
      activeDiscId: saved.id,
      isDraftUnsaved: false,
      selectedNodeId: nodeId,
    });
    return { ok: true, nodeId };
  },

  makeNodeRoot: (nodeId) => {
    const { disc, activeDiscId, isReadOnly } = get();
    if (isReadOnly) return { ok: false, error: READ_ONLY_ERROR };

    const targetNode = disc.nodes.find((n) => n.id === nodeId);
    if (!targetNode) {
      return { ok: false, error: "対象の曲が見つかりません。" };
    }

    const remainingEdges = disc.edges.filter((e) => e.toNodeId !== nodeId);
    if (remainingEdges.length === disc.edges.length && targetNode.isRoot) {
      return { ok: true, nodeId };
    }

    const normalizedNodes = normalizeOrphanRoots(disc.nodes, remainingEdges);
    const targetPlate = resolveNodeDiscIndex(targetNode);
    const plateRootCount = getNodesForPlate(normalizedNodes, targetPlate).filter(
      (n) => n.isRoot
    ).length;
    if (plateRootCount > MAX_ROOT_GROOVES) {
      return {
        ok: false,
        error: `DISC ${targetPlate + 1} の原点は最大${MAX_ROOT_GROOVES}曲までです。`,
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
    return { ok: true, nodeId };
  },

  deleteNode: (nodeId) => {
    const { disc, activeDiscId, activePlateIndex, selectedNodeId, isReadOnly } =
      get();
    if (isReadOnly) return { ok: false, error: READ_ONLY_ERROR };

    const targetNode = disc.nodes.find((n) => n.id === nodeId);
    if (!targetNode) {
      return { ok: false, error: "対象の曲が見つかりません。" };
    }

    const targetPlate = resolveNodeDiscIndex(targetNode);
    const parentId =
      disc.edges.find((e) => e.toNodeId === nodeId)?.fromNodeId ?? null;
    const firstChildId =
      disc.edges.find((e) => e.fromNodeId === nodeId)?.toNodeId ?? null;

    const remainingNodes = disc.nodes.filter((n) => n.id !== nodeId);
    const splicedEdges = buildSplicedEdgesForNodeRemoval(
      disc.edges,
      nodeId,
      (fromNodeId, toNodeId) => ({
        id: generatePrefixedId("edge"),
        fromNodeId,
        toNodeId,
        category: "structural" as const,
        icon: DEFAULT_EDGE_ICON,
        note: "",
      })
    );

    if (splicedEdges.length > MAX_DISC_EDGES) {
      return {
        ok: false,
        error: `接続は最大${MAX_DISC_EDGES}本までです。`,
      };
    }

    const normalizedNodes = normalizeOrphanRoots(remainingNodes, splicedEdges);
    const plateRootCount = getNodesForPlate(
      normalizedNodes,
      targetPlate
    ).filter((n) => n.isRoot).length;
    if (plateRootCount > MAX_ROOT_GROOVES) {
      return {
        ok: false,
        error: `DISC ${targetPlate + 1} の原点が上限の${MAX_ROOT_GROOVES}曲を超えるため、先に下の曲を繋ぎ直してください。`,
      };
    }

    const samePlateNodes = getNodesForPlate(normalizedNodes, activePlateIndex);
    const preferredNextId =
      parentId && samePlateNodes.some((n) => n.id === parentId)
        ? parentId
        : firstChildId && samePlateNodes.some((n) => n.id === firstChildId)
          ? firstChildId
          : (samePlateNodes[0]?.id ?? null);

    const nextSelected =
      selectedNodeId === nodeId ? preferredNextId : selectedNodeId;

    const nextFeatured =
      disc.featuredNodeId === nodeId ? undefined : disc.featuredNodeId;

    const saved = persistDisc(activeDiscId, {
      ...disc,
      featuredNodeId: nextFeatured,
      nodes: normalizedNodes,
      edges: splicedEdges,
    });
    set({
      disc: saved.disc,
      activeDiscId: saved.id,
      isDraftUnsaved: false,
      selectedNodeId: nextSelected,
    });
    return { ok: true };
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
