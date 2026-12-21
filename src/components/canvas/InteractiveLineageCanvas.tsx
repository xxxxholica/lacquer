"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  AlertCircle,
  ArrowDownToLine,
  ArrowLeft,
  ArrowUpFromLine,
  Disc3,
  Maximize2,
  Minus,
  MousePointerClick,
  Move,
  Plus,
  RotateCcw,
  Volume2,
  X,
} from "lucide-react";
import { DiscPlateSwitcher } from "@/components/disc/DiscPlateSwitcher";
import { FullScreenTrackSearchOverlay } from "@/components/canvas/FullScreenTrackSearchOverlay";
import { MAX_DISC_GROOVES, MAX_ROOT_GROOVES } from "@/constants/presets";
import {
  buildSplicedEdgesForNodeRemoval,
  canReparentNode,
  normalizeOrphanRoots,
} from "@/lib/dag";
import {
  getEdgesForPlate,
  getNodesForPlate,
  getUsedDiscPlateIndices,
} from "@/lib/discPlates";
import { DEFAULT_EDGE_ICON } from "@/lib/edgeIcon";
import {
  computeMiniGraphLayout,
  type MiniGraphNodeLayout,
} from "@/lib/layout/miniGraphLayout";
import {
  candidateToStagedItem,
  createEmptyStagedByPlate,
  loadStagedByPlate,
  makeStagedTrackKey,
  saveStagedByPlate,
  trackNodeToStagedItem,
  type StagedByPlate,
  type StagedTrackItem,
} from "@/lib/stagedTracksStorage";
import { formatDisplayYear } from "@/lib/trackYear";
import { sanitizeHttpsUrl } from "@/lib/urlSafety";
import { getYoutubeSquareCropClass } from "@/lib/youtube";
import { useDiscStore } from "@/store/useDiscStore";
import { usePlayerStore } from "@/store/usePlayerStore";
import type { CatalogCandidate, DiscPlateIndex, TrackNode } from "@/types/lacquer";

interface InteractiveLineageCanvasProps {
  isDesktop: boolean;
  readOnly: boolean;
  searchOpen: boolean;
  addTargetParentId: string | null;
  onOpenSearch: (parentNodeId?: string | null) => void;
  onClearAddTargetParent: () => void;
  onCloseSearch: () => void;
  onSelectTrack: (nodeId: string) => void;
}

type DragSource = "staged" | "canvas";

type DropTarget =
  | { kind: "root" }
  | { kind: "connect-slot"; parentNodeId: string }
  | { kind: "node"; nodeId: string }
  | { kind: "tray" }
  | null;

interface ActiveDrag {
  source: DragSource;
  id: string;
  pointerId: number;
  startX: number;
  startY: number;
  x: number;
  y: number;
  moved: boolean;
}

interface DropEvaluation {
  valid: boolean;
  label: string;
}

const DESKTOP_CARD_WIDTH = 136;
const DESKTOP_CARD_HEIGHT = 174;

const MOBILE_CARD_WIDTH = 104;
const MOBILE_CARD_HEIGHT = 136;
const TRAY_UNDO_DURATION_MS = 9000;

interface DeletedStagedUndoState {
  plateIndex: DiscPlateIndex;
  item: StagedTrackItem;
  index: number;
}

function findDropTargetAtPoint(x: number, y: number): DropTarget {
  if (typeof document === "undefined") return null;
  const elements = document.elementsFromPoint(x, y);
  for (const el of elements) {
    if (!(el instanceof HTMLElement)) continue;
    const connectTarget = el.closest<HTMLElement>("[data-drop-connect-parent]");
    if (connectTarget?.dataset.dropConnectParent) {
      return {
        kind: "connect-slot",
        parentNodeId: connectTarget.dataset.dropConnectParent,
      };
    }
    const nodeTarget = el.closest<HTMLElement>("[data-drop-node-id]");
    if (nodeTarget?.dataset.dropNodeId) {
      return { kind: "node", nodeId: nodeTarget.dataset.dropNodeId };
    }
    if (el.closest("[data-drop-root='true']")) {
      return { kind: "root" };
    }
    if (el.closest("[data-drop-tray='true']")) {
      return { kind: "tray" };
    }
  }
  return null;
}

function truncateShort(text: string, maxChars = 14): string {
  const chars = Array.from(text);
  if (chars.length <= maxChars) return text;
  return `${chars.slice(0, maxChars).join("")}…`;
}

/**
 * Unified correlation map canvas shared by desktop (vinyl jacket cards) and
 * mobile (compact cards), anchored by a persistent bottom track tray for owner
 * mode ("tray <-> canvas") and a full-screen search overlay when adding tracks.
 */
export function InteractiveLineageCanvas({
  isDesktop,
  readOnly,
  searchOpen,
  addTargetParentId,
  onOpenSearch,
  onClearAddTargetParent,
  onCloseSearch,
  onSelectTrack,
}: InteractiveLineageCanvasProps) {
  const disc = useDiscStore((s) => s.disc);
  const activeDiscId = useDiscStore((s) => s.activeDiscId);
  const activePlateIndex = useDiscStore((s) => s.activePlateIndex);
  const selectedNodeId = useDiscStore((s) => s.selectedNodeId);
  const setActivePlate = useDiscStore((s) => s.setActivePlate);
  const addRootNode = useDiscStore((s) => s.addRootNode);
  const addDerivedNode = useDiscStore((s) => s.addDerivedNode);
  const reparentNode = useDiscStore((s) => s.reparentNode);
  const deleteNode = useDiscStore((s) => s.deleteNode);
  const makeNodeRoot = useDiscStore((s) => s.makeNodeRoot);
  const resetToSample = useDiscStore((s) => s.resetToSample);

  const playingNodeId = usePlayerStore((s) => s.playingNodeId);
  const isPlaying = usePlayerStore((s) => s.isPlaying);
  const stopPlayback = usePlayerStore((s) => s.stopPlayback);

  const canvasViewportRef = useRef<HTMLDivElement | null>(null);
  const [viewportSize, setViewportSize] = useState({ width: 0, height: 0 });
  const [desktopZoomMode, setDesktopZoomMode] = useState<
    | { kind: "read" }
    | { kind: "fit" }
    | { kind: "custom"; scale: number }
  >({ kind: "read" });

  const [stagedByPlate, setStagedByPlate] = useState<StagedByPlate>(() =>
    readOnly ? createEmptyStagedByPlate() : loadStagedByPlate(activeDiscId)
  );
  const [selectedStagedKey, setSelectedStagedKey] = useState<string | null>(
    null
  );
  const [hoveredStagedKey, setHoveredStagedKey] = useState<string | null>(null);
  const [activeDrag, setActiveDrag] = useState<ActiveDrag | null>(null);
  const [hoverTarget, setHoverTarget] = useState<DropTarget>(null);
  const [actionFeedback, setActionFeedback] = useState<string | null>(null);
  const [deletedStagedUndo, setDeletedStagedUndo] =
    useState<DeletedStagedUndoState | null>(null);
  const trayUndoTimerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (trayUndoTimerRef.current !== null) {
        window.clearTimeout(trayUndoTimerRef.current);
      }
    };
  }, []);

  useEffect(() => {
    if (readOnly || !activeDiscId) return;
    saveStagedByPlate(activeDiscId, stagedByPlate);
  }, [readOnly, activeDiscId, stagedByPlate]);

  useEffect(() => {
    const el = canvasViewportRef.current;
    if (!el || typeof ResizeObserver === "undefined") return;
    const update = () => {
      setViewportSize({ width: el.clientWidth, height: el.clientHeight });
    };
    update();
    const observer = new ResizeObserver(update);
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    if (!actionFeedback) return;
    const timer = window.setTimeout(() => setActionFeedback(null), 3500);
    return () => window.clearTimeout(timer);
  }, [actionFeedback]);

  const plateNodes = useMemo(
    () => getNodesForPlate(disc.nodes, activePlateIndex),
    [disc.nodes, activePlateIndex]
  );

  const plateEdges = useMemo(
    () => getEdgesForPlate(disc.nodes, disc.edges, activePlateIndex),
    [disc.nodes, disc.edges, activePlateIndex]
  );

  const usedPlates = useMemo(
    () => getUsedDiscPlateIndices(disc.nodes),
    [disc.nodes]
  );

  const nodeMap = useMemo(
    () => new Map(plateNodes.map((n) => [n.id, n])),
    [plateNodes]
  );

  const placedSourceKeys = useMemo(
    () =>
      new Set(
        plateNodes.map((n) => makeStagedTrackKey(n.sourceType, n.sourceId))
      ),
    [plateNodes]
  );

  const stagedTracks = useMemo(() => {
    if (readOnly) return [];
    return (stagedByPlate[activePlateIndex] ?? []).filter(
      (item) => !placedSourceKeys.has(item.key)
    );
  }, [readOnly, stagedByPlate, activePlateIndex, placedSourceKeys]);

  const stagedMap = useMemo(
    () => new Map(stagedTracks.map((item) => [item.key, item])),
    [stagedTracks]
  );

  const activeSelectedStagedKey =
    selectedStagedKey && stagedMap.has(selectedStagedKey)
      ? selectedStagedKey
      : null;

  const existingSourceKeys = useMemo(() => {
    const set = new Set<string>(placedSourceKeys);
    for (const item of stagedTracks) {
      set.add(item.key);
    }
    return set;
  }, [placedSourceKeys, stagedTracks]);

  const totalTrackCount = plateNodes.length + stagedTracks.length;
  const atTrackLimit = totalTrackCount >= MAX_DISC_GROOVES;

  const targetParentNode: TrackNode | null = useMemo(() => {
    if (!addTargetParentId) return null;
    return nodeMap.get(addTargetParentId) ?? null;
  }, [addTargetParentId, nodeMap]);

  const incomingCountMap = useMemo(() => {
    const map = new Map<string, number>();
    for (const edge of plateEdges) {
      map.set(edge.toNodeId, (map.get(edge.toNodeId) ?? 0) + 1);
    }
    return map;
  }, [plateEdges]);

  const outgoingCountMap = useMemo(() => {
    const map = new Map<string, number>();
    for (const edge of plateEdges) {
      map.set(edge.fromNodeId, (map.get(edge.fromNodeId) ?? 0) + 1);
    }
    return map;
  }, [plateEdges]);

  const rootCount = useMemo(
    () =>
      plateNodes.filter((n) => (incomingCountMap.get(n.id) ?? 0) === 0).length,
    [plateNodes, incomingCountMap]
  );

  const canAddRoot = rootCount < MAX_ROOT_GROOVES;

  const showInlineRootSlot =
    !readOnly &&
    plateNodes.length > 0 &&
    canAddRoot &&
    (stagedTracks.length > 0 ||
      (activeDrag?.moved === true &&
        activeDrag.source === "canvas" &&
        (incomingCountMap.get(activeDrag.id) ?? 0) > 0));

  const connectSlotParentIds = useMemo<string[]>(() => {
    if (
      readOnly ||
      plateNodes.length === 0 ||
      plateNodes.length >= MAX_DISC_GROOVES ||
      stagedTracks.length === 0
    ) {
      return [];
    }
    const leaves = plateNodes
      .filter((n) => (outgoingCountMap.get(n.id) ?? 0) === 0)
      .map((n) => n.id);
    return leaves.length > 0
      ? leaves
      : [plateNodes[plateNodes.length - 1].id];
  }, [readOnly, plateNodes, stagedTracks.length, outgoingCountMap]);

  const layout = useMemo(
    () =>
      computeMiniGraphLayout(plateNodes, plateEdges, {
        showRootSlot: showInlineRootSlot,
        connectParentIds: connectSlotParentIds,
        nodeWidth: isDesktop ? DESKTOP_CARD_WIDTH : MOBILE_CARD_WIDTH,
        nodeHeight: isDesktop ? DESKTOP_CARD_HEIGHT : MOBILE_CARD_HEIGHT,
        rootSlotWidth: isDesktop ? DESKTOP_CARD_WIDTH : MOBILE_CARD_WIDTH,
        rootSlotHeight: isDesktop ? DESKTOP_CARD_HEIGHT : MOBILE_CARD_HEIGHT,
        colGap: isDesktop ? 24 : 14,
        rowGap: isDesktop ? 48 : 34,
        padX: isDesktop ? 16 : 10,
        padY: isDesktop ? 20 : 18,
      }),
    [plateNodes, plateEdges, showInlineRootSlot, connectSlotParentIds, isDesktop]
  );

  // Floating plate switcher visibility (mirrors DiscPlateSwitcher render guard)
  const showPlateSwitcher =
    usedPlates.length > 1 ||
    (!readOnly && (disc.nodes.length > 0 || activePlateIndex > 0));

  // Keep cards at a readable size and let tall lineages scroll naturally vertically
  const readScale = useMemo(() => {
    if (viewportSize.width <= 0) return 1;
    const fitX = viewportSize.width / layout.width;
    const minScale = isDesktop ? 0.8 : 0.78;
    return Math.max(minScale, Math.min(1, fitX));
  }, [viewportSize.width, layout.width, isDesktop]);

  // Full-graph overview scale used only when desktop user explicitly toggles FIT
  const overviewScale = useMemo(() => {
    if (viewportSize.width <= 0 || viewportSize.height <= 0) return 1;
    const padY = 24 + (showPlateSwitcher ? 36 : 0);
    const fitX = viewportSize.width / layout.width;
    const fitY = (viewportSize.height - padY) / layout.height;
    return Math.max(0.38, Math.min(1, fitX, fitY));
  }, [
    viewportSize.width,
    viewportSize.height,
    layout.width,
    layout.height,
    showPlateSwitcher,
  ]);

  const scale = !isDesktop
    ? readScale
    : desktopZoomMode.kind === "fit"
      ? overviewScale
      : desktopZoomMode.kind === "custom"
        ? desktopZoomMode.scale
        : readScale;

  const clearTrayUndo = useCallback(() => {
    if (trayUndoTimerRef.current !== null) {
      window.clearTimeout(trayUndoTimerRef.current);
      trayUndoTimerRef.current = null;
    }
    setDeletedStagedUndo(null);
  }, []);

  const removeStagedTrack = useCallback(
    (key: string, options?: { allowUndo?: boolean }) => {
      const allowUndo = options?.allowUndo ?? false;
      const currentList = stagedByPlate[activePlateIndex] ?? [];
      const removedIndex = currentList.findIndex((item) => item.key === key);
      if (removedIndex < 0) return;

      const removedItem = currentList[removedIndex];
      setStagedByPlate((prev) => {
        const list = prev[activePlateIndex] ?? [];
        if (!list.some((item) => item.key === key)) return prev;
        return {
          ...prev,
          [activePlateIndex]: list.filter((item) => item.key !== key),
        };
      });
      setSelectedStagedKey((curr) => (curr === key ? null : curr));

      if (allowUndo) {
        if (trayUndoTimerRef.current !== null) {
          window.clearTimeout(trayUndoTimerRef.current);
        }
        setDeletedStagedUndo({
          plateIndex: activePlateIndex,
          item: removedItem,
          index: removedIndex,
        });
        trayUndoTimerRef.current = window.setTimeout(() => {
          trayUndoTimerRef.current = null;
          setDeletedStagedUndo(null);
        }, TRAY_UNDO_DURATION_MS);
      }
    },
    [activePlateIndex, stagedByPlate]
  );

  const handleUndoRemoveStagedTrack = useCallback(() => {
    if (!deletedStagedUndo) return;
    const { plateIndex, item, index } = deletedStagedUndo;
    clearTrayUndo();
    if (plateIndex === activePlateIndex && placedSourceKeys.has(item.key)) {
      return;
    }
    setStagedByPlate((prev) => {
      const list = prev[plateIndex] ?? [];
      if (list.some((existing) => existing.key === item.key)) return prev;
      const next = [...list];
      const clampedIndex = Math.max(0, Math.min(index, next.length));
      next.splice(clampedIndex, 0, item);
      return {
        ...prev,
        [plateIndex]: next,
      };
    });
  }, [deletedStagedUndo, clearTrayUndo, activePlateIndex, placedSourceKeys]);

  const handleAddFromSearch = useCallback(
    (candidate: CatalogCandidate): { ok: boolean; notice?: string } => {
      if (readOnly) return { ok: false };
      const item = candidateToStagedItem(candidate);

      if (targetParentNode) {
        const res = addDerivedNode(
          { candidate, note: "" },
          {
            fromNodeId: targetParentNode.id,
            icon: DEFAULT_EDGE_ICON,
            note: "",
          }
        );
        if (!res.ok) {
          return { ok: false, notice: res.error };
        }
        if (res.nodeId) {
          const addedNodeId = res.nodeId;
          window.requestAnimationFrame(() => {
            const viewport = canvasViewportRef.current;
            if (!viewport) return;
            const targetEl = Array.from(
              viewport.querySelectorAll<HTMLElement>("[data-drop-node-id]")
            ).find((el) => el.getAttribute("data-drop-node-id") === addedNodeId);
            targetEl?.scrollIntoView({
              block: "nearest",
              inline: "nearest",
              behavior: "smooth",
            });
          });
        }
        return {
          ok: true,
          notice: `${truncateShort(candidate.title, 18)} を追加しました`,
        };
      }

      setStagedByPlate((prev) => {
        const current = prev[activePlateIndex] ?? [];
        if (current.some((existing) => existing.key === item.key)) return prev;
        return {
          ...prev,
          [activePlateIndex]: [...current, item],
        };
      });
      return { ok: true };
    },
    [readOnly, targetParentNode, addDerivedNode, activePlateIndex]
  );

  const canReturnCanvasNodeToTray = (nodeId: string): boolean => {
    const remainingNodes = plateNodes.filter((n) => n.id !== nodeId);
    const splicedEdges = buildSplicedEdgesForNodeRemoval(
      plateEdges,
      nodeId,
      (fromNodeId, toNodeId) => ({
        id: `preview_${fromNodeId}_${toNodeId}`,
        fromNodeId,
        toNodeId,
        category: "structural" as const,
        icon: DEFAULT_EDGE_ICON,
        note: "",
      })
    );
    const nextRootCount = normalizeOrphanRoots(
      remainingNodes,
      splicedEdges
    ).filter((n) => n.isRoot).length;
    return nextRootCount <= MAX_ROOT_GROOVES;
  };

  const returnCanvasNodeToTray = (nodeId: string) => {
    const targetNode = nodeMap.get(nodeId);
    if (!targetNode) return;

    const stagedItem = trackNodeToStagedItem(targetNode);
    const wasPlaying = playingNodeId === nodeId;
    const res = deleteNode(nodeId);
    if (!res.ok) {
      setActionFeedback(
        res.error ??
          `戻すと原点が上限の${MAX_ROOT_GROOVES}曲を超えるため、先に下の曲を繋ぎ直してください。`
      );
      return;
    }

    if (wasPlaying) {
      stopPlayback();
    }
    setStagedByPlate((prev) => {
      const current = prev[activePlateIndex] ?? [];
      if (current.some((item) => item.key === stagedItem.key)) return prev;
      return {
        ...prev,
        [activePlateIndex]: [...current, stagedItem],
      };
    });
  };

  const evaluateDrop = (
    source: DragSource,
    sourceId: string,
    target: DropTarget
  ): DropEvaluation | null => {
    if (!target || readOnly) return null;

    if (source === "staged") {
      const staged = stagedMap.get(sourceId);
      if (!staged) return null;
      const title = staged.candidate.title;

      if (target.kind === "tray") return null;

      if (target.kind === "root") {
        if (!canAddRoot) {
          return {
            valid: false,
            label: `原点は最大${MAX_ROOT_GROOVES}曲までです`,
          };
        }
        return {
          valid: true,
          label: `${truncateShort(title)} を原点にする`,
        };
      }

      if (target.kind === "connect-slot") {
        const parentNode = nodeMap.get(target.parentNodeId);
        if (!parentNode) return null;
        return {
          valid: true,
          label: `${truncateShort(parentNode.title, 10)} ──▶ ${truncateShort(title, 10)}`,
        };
      }

      const targetNode = nodeMap.get(target.nodeId);
      if (!targetNode) return null;
      return {
        valid: true,
        label: `${truncateShort(targetNode.title, 10)} ──▶ ${truncateShort(title, 10)}`,
      };
    }

    // source === "canvas"
    const sourceNode = nodeMap.get(sourceId);
    if (!sourceNode) return null;

    if (target.kind === "tray") {
      if (!canReturnCanvasNodeToTray(sourceId)) {
        return {
          valid: false,
          label: "原点が上限を超えるため戻せません",
        };
      }
      return {
        valid: true,
        label: `${truncateShort(sourceNode.title)} をトレイに戻す`,
      };
    }

    if (target.kind === "root") {
      if ((incomingCountMap.get(sourceId) ?? 0) === 0) {
        return { valid: false, label: "すでに原点です" };
      }
      if (!canAddRoot) {
        return {
          valid: false,
          label: `原点は最大${MAX_ROOT_GROOVES}曲までです`,
        };
      }
      return {
        valid: true,
        label: `${truncateShort(sourceNode.title)} を原点にする`,
      };
    }

    if (target.kind === "connect-slot") {
      const parentNode = nodeMap.get(target.parentNodeId);
      if (!parentNode) return null;
      const check = canReparentNode(plateEdges, sourceId, target.parentNodeId);
      if (!check.ok) {
        if (check.reason === "self") return null;
        if (check.reason === "already-parent") {
          return { valid: false, label: "すでに繋がっています" };
        }
        return { valid: false, label: "配下の曲には移動できません" };
      }
      return {
        valid: true,
        label: `${truncateShort(parentNode.title, 10)} ──▶ ${truncateShort(sourceNode.title, 10)}`,
      };
    }

    const targetNode = nodeMap.get(target.nodeId);
    if (!targetNode) return null;

    const check = canReparentNode(plateEdges, sourceId, target.nodeId);
    if (!check.ok) {
      if (check.reason === "self") return null;
      if (check.reason === "already-parent") {
        return { valid: false, label: "すでに繋がっています" };
      }
      return { valid: false, label: "配下の曲には移動できません" };
    }
    return {
      valid: true,
      label: `${truncateShort(targetNode.title, 10)} ──▶ ${truncateShort(sourceNode.title, 10)}`,
    };
  };

  const placeStagedTrack = (staged: StagedTrackItem, parentNodeId?: string) => {
    const payload = {
      candidate: staged.candidate,
      phrase: staged.phrase,
      note: staged.note,
    };
    const res = parentNodeId
      ? addDerivedNode(payload, {
          fromNodeId: parentNodeId,
          icon: DEFAULT_EDGE_ICON,
          note: "",
        })
      : addRootNode(payload, activePlateIndex);
    if (!res.ok) {
      setActionFeedback(res.error ?? "追加に失敗しました。");
      return;
    }
    removeStagedTrack(staged.key);
  };

  const commitDrop = (
    source: DragSource,
    sourceId: string,
    target: DropTarget
  ) => {
    const verdict = evaluateDrop(source, sourceId, target);
    if (!verdict?.valid || !target) return;

    if (source === "staged") {
      const staged = stagedMap.get(sourceId);
      if (!staged) return;

      if (target.kind === "root") {
        placeStagedTrack(staged);
      } else if (target.kind === "connect-slot") {
        placeStagedTrack(staged, target.parentNodeId);
      } else if (target.kind === "node") {
        placeStagedTrack(staged, target.nodeId);
      }
      return;
    }

    // source === "canvas"
    if (target.kind === "tray") {
      returnCanvasNodeToTray(sourceId);
      return;
    }

    if (target.kind === "root") {
      const res = makeNodeRoot(sourceId);
      if (!res.ok) {
        setActionFeedback(res.error ?? "原点に変更できませんでした。");
      }
      return;
    }

    if (target.kind === "connect-slot") {
      const res = reparentNode(sourceId, target.parentNodeId);
      if (!res.ok) {
        setActionFeedback(res.error ?? "付け替えできませんでした。");
      }
      return;
    }

    const res = reparentNode(sourceId, target.nodeId);
    if (!res.ok) {
      setActionFeedback(res.error ?? "付け替えできませんでした。");
    }
  };

  const handleTapInteraction = (source: DragSource, id: string) => {
    if (source === "staged") {
      setSelectedStagedKey((curr) => (curr === id ? null : id));
      return;
    }

    // source === "canvas"
    if (!readOnly && activeSelectedStagedKey) {
      const staged = stagedMap.get(activeSelectedStagedKey);
      if (staged) {
        placeStagedTrack(staged, id);
        return;
      }
    }

    onSelectTrack(id);
  };

  const resolveSingleStagedCandidate = (): StagedTrackItem | null => {
    const candidateStaged = activeSelectedStagedKey
      ? stagedMap.get(activeSelectedStagedKey)
      : stagedTracks.length === 1
        ? stagedTracks[0]
        : null;
    if (!candidateStaged && stagedTracks.length > 1) {
      setActionFeedback("下のトレイから配置する曲を選んでください");
    }
    return candidateStaged ?? null;
  };

  const handleTapRootZone = () => {
    if (readOnly || !canAddRoot) return;
    const candidateStaged = resolveSingleStagedCandidate();
    if (candidateStaged) placeStagedTrack(candidateStaged);
  };

  const handleTapConnectSlot = (parentNodeId: string) => {
    if (readOnly) return;
    const candidateStaged = resolveSingleStagedCandidate();
    if (candidateStaged) placeStagedTrack(candidateStaged, parentNodeId);
  };

  // Keep latest handlers in a ref updated in an effect (React 19 ESLint rule)
  const latestHandlersRef = useRef({
    commitDrop,
    handleTapInteraction,
  });

  useEffect(() => {
    latestHandlersRef.current = { commitDrop, handleTapInteraction };
  });

  useEffect(() => {
    if (!activeDrag) return;
    const pointerId = activeDrag.pointerId;

    const onPointerMove = (e: PointerEvent) => {
      if (e.pointerId !== pointerId) return;
      const dist = Math.hypot(
        e.clientX - activeDrag.startX,
        e.clientY - activeDrag.startY
      );
      const moved = activeDrag.moved || dist > 6;
      setActiveDrag((prev) =>
        prev ? { ...prev, x: e.clientX, y: e.clientY, moved } : null
      );
      if (moved) {
        setHoverTarget(findDropTargetAtPoint(e.clientX, e.clientY));
      }
    };

    const onPointerUp = (e: PointerEvent) => {
      if (e.pointerId !== pointerId) return;
      const dist = Math.hypot(
        e.clientX - activeDrag.startX,
        e.clientY - activeDrag.startY
      );
      const moved = activeDrag.moved || dist > 6;
      const source = activeDrag.source;
      const id = activeDrag.id;

      setActiveDrag(null);
      setHoverTarget(null);

      if (moved) {
        const dropTarget = findDropTargetAtPoint(e.clientX, e.clientY);
        latestHandlersRef.current.commitDrop(source, id, dropTarget);
      } else {
        latestHandlersRef.current.handleTapInteraction(source, id);
      }
    };

    const onPointerCancel = (e: PointerEvent) => {
      if (e.pointerId !== pointerId) return;
      setActiveDrag(null);
      setHoverTarget(null);
    };

    window.addEventListener("pointermove", onPointerMove, { passive: true });
    window.addEventListener("pointerup", onPointerUp);
    window.addEventListener("pointercancel", onPointerCancel);
    return () => {
      window.removeEventListener("pointermove", onPointerMove);
      window.removeEventListener("pointerup", onPointerUp);
      window.removeEventListener("pointercancel", onPointerCancel);
    };
  }, [activeDrag]);

  // Auto-scroll the canvas viewport smoothly when dragging near its edges
  const dragPointerRef = useRef<{
    x: number;
    y: number;
    overTray: boolean;
  } | null>(null);

  useEffect(() => {
    dragPointerRef.current = activeDrag?.moved
      ? {
          x: activeDrag.x,
          y: activeDrag.y,
          overTray: hoverTarget?.kind === "tray",
        }
      : null;
  }, [activeDrag, hoverTarget]);

  const isDraggingMoved = Boolean(activeDrag?.moved);

  useEffect(() => {
    if (!isDraggingMoved) return;
    let rafId = 0;

    const tick = () => {
      const el = canvasViewportRef.current;
      const ptr = dragPointerRef.current;
      if (el && ptr) {
        const rect = el.getBoundingClientRect();
        const edgeZone = 56;
        const maxSpeed = 10;
        let dx = 0;
        let dy = 0;

        if (ptr.y >= rect.top && ptr.y < rect.top + edgeZone) {
          dy = -Math.ceil(
            ((rect.top + edgeZone - ptr.y) / edgeZone) * maxSpeed
          );
        } else if (
          !ptr.overTray &&
          ptr.y <= rect.bottom &&
          ptr.y > rect.bottom - edgeZone
        ) {
          dy = Math.ceil(
            ((ptr.y - (rect.bottom - edgeZone)) / edgeZone) * maxSpeed
          );
        }

        if (ptr.x >= rect.left && ptr.x < rect.left + edgeZone) {
          dx = -Math.ceil(
            ((rect.left + edgeZone - ptr.x) / edgeZone) * maxSpeed
          );
        } else if (ptr.x <= rect.right && ptr.x > rect.right - edgeZone) {
          dx = Math.ceil(
            ((ptr.x - (rect.right - edgeZone)) / edgeZone) * maxSpeed
          );
        }

        if (dx !== 0 || dy !== 0) {
          const prevLeft = el.scrollLeft;
          const prevTop = el.scrollTop;
          el.scrollLeft += dx;
          el.scrollTop += dy;
          if (el.scrollLeft !== prevLeft || el.scrollTop !== prevTop) {
            setHoverTarget(findDropTargetAtPoint(ptr.x, ptr.y));
          }
        }
      }
      rafId = window.requestAnimationFrame(tick);
    };

    rafId = window.requestAnimationFrame(tick);
    return () => window.cancelAnimationFrame(rafId);
  }, [isDraggingMoved]);

  const startPointerDrag = (
    e: React.PointerEvent<HTMLElement>,
    source: DragSource,
    id: string
  ) => {
    if (readOnly) return;
    if (e.button !== 0 && e.pointerType === "mouse") return;
    setActiveDrag({
      source,
      id,
      pointerId: e.pointerId,
      startX: e.clientX,
      startY: e.clientY,
      x: e.clientX,
      y: e.clientY,
      moved: false,
    });
  };

  const activeHoverVerdict = activeDrag?.moved
    ? evaluateDrop(activeDrag.source, activeDrag.id, hoverTarget)
    : null;

  const draggedPreview: { title: string; artworkUrl: string } | null =
    activeDrag?.moved
      ? activeDrag.source === "staged"
        ? (() => {
            const staged = stagedMap.get(activeDrag.id);
            return staged
              ? {
                  title: staged.candidate.title,
                  artworkUrl: staged.candidate.artworkUrl,
                }
              : null;
          })()
        : (() => {
            const node = nodeMap.get(activeDrag.id);
            return node
              ? { title: node.title, artworkUrl: node.artworkUrl }
              : null;
          })()
      : null;

  const selectedStagedItem = activeSelectedStagedKey
    ? (stagedMap.get(activeSelectedStagedKey) ?? null)
    : null;

  const isDraggingCanvas = Boolean(
    activeDrag?.moved && activeDrag.source === "canvas"
  );
  const isDraggingStaged = Boolean(
    activeDrag?.moved && activeDrag.source === "staged"
  );
  const isRootHovered = Boolean(
    activeDrag?.moved &&
      hoverTarget?.kind === "root" &&
      activeHoverVerdict?.valid
  );
  const isTrayHovered = Boolean(isDraggingCanvas && hoverTarget?.kind === "tray");
  const isTrayHoverInvalid = Boolean(
    isTrayHovered && activeHoverVerdict && !activeHoverVerdict.valid
  );

  const scaledWidth = Math.floor(layout.width * scale);
  const scaledHeight = Math.floor(layout.height * scale);
  const needsHorizontalScroll =
    plateNodes.length > 0 &&
    viewportSize.width > 0 &&
    scaledWidth > viewportSize.width;

  useEffect(() => {
    if (!needsHorizontalScroll && canvasViewportRef.current) {
      if (canvasViewportRef.current.scrollLeft !== 0) {
        canvasViewportRef.current.scrollLeft = 0;
      }
    }
  }, [needsHorizontalScroll]);

  const nodeHighlightState = (nodeLayout: MiniGraphNodeLayout) => {
    if (
      activeDrag?.moved &&
      activeDrag.source === "canvas" &&
      activeDrag.id === nodeLayout.id
    ) {
      return "dragging";
    }
    if (
      activeDrag?.moved &&
      hoverTarget?.kind === "node" &&
      hoverTarget.nodeId === nodeLayout.id
    ) {
      return activeHoverVerdict?.valid ? "drop-valid" : "drop-invalid";
    }
    if (
      activeDrag?.moved &&
      activeDrag.source === "canvas" &&
      activeDrag.id !== nodeLayout.id
    ) {
      const verdict = evaluateDrop("canvas", activeDrag.id, {
        kind: "node",
        nodeId: nodeLayout.id,
      });
      if (!verdict?.valid) return "muted";
    }
    return "idle";
  };

  return (
    <div className="h-full w-full flex flex-col overflow-hidden bg-[#FAFAFA] select-none">
      {/* Main Canvas Stage (Seamless full-bleed grid with floating DISC tabs) */}
      <div className="flex-1 min-h-0 relative flex flex-col overflow-hidden">
        {showPlateSwitcher ? (
          <div className="absolute top-2.5 left-2.5 sm:top-3 sm:left-3 z-20 pointer-events-auto">
            <DiscPlateSwitcher readOnly={readOnly} />
          </div>
        ) : null}

        {/* Brief Action Error Banner */}
        {actionFeedback ? (
          <div
            role="status"
            className="lacquer-popover-enter absolute top-2.5 left-1/2 -translate-x-1/2 z-40 max-w-[calc(100%-1.5rem)] bg-[#111111] text-white border border-[#111111] px-3 py-1.5 shadow-[3px_3px_0px_rgba(17,17,17,0.22)] flex items-center gap-2 text-xs"
          >
            <AlertCircle className="w-3.5 h-3.5 shrink-0" />
            <span className="truncate">{actionFeedback}</span>
            <button
              type="button"
              onClick={() => setActionFeedback(null)}
              aria-label="閉じる"
              className="w-4 h-4 flex items-center justify-center text-white/75 hover:text-white shrink-0 cursor-pointer"
            >
              <X className="w-3 h-3" />
            </button>
          </div>
        ) : null}

        {/* Interactive Correlation Map Viewport */}
        <div
          ref={canvasViewportRef}
          onScroll={(e) => {
            if (!needsHorizontalScroll && e.currentTarget.scrollLeft !== 0) {
              e.currentTarget.scrollLeft = 0;
            }
          }}
          onClick={(e) => {
            if (e.target === e.currentTarget && activeSelectedStagedKey) {
              setSelectedStagedKey(null);
            }
          }}
          className={`flex-1 min-h-0 relative lacquer-grid-bg lacquer-thin-scroll flex ${
            needsHorizontalScroll
              ? "overflow-auto overscroll-x-contain"
              : "overflow-x-hidden overflow-y-auto overscroll-x-none"
          }`}
        >
          {plateNodes.length === 0 && stagedTracks.length === 0 ? (
            /* Empty Canvas Onboarding */
            <div
              key={`plate-${activePlateIndex}-empty`}
              className="lacquer-view-enter m-auto p-4 w-full max-w-sm"
            >
              <div className="border-2 border-[#111111] bg-white p-6 text-center shadow-[4px_4px_0px_#111111]">
                <Disc3 className="w-8 h-8 mx-auto mb-3 text-[#111111]" />
                <p className="font-mono text-[10px] tracking-widest uppercase text-[#666666] mb-1">
                  DISC {activePlateIndex + 1}
                </p>
                <p className="text-sm font-bold text-[#111111] mb-1.5">
                  {readOnly
                    ? "まだ曲がありません"
                    : activePlateIndex > 0
                      ? `DISC ${activePlateIndex + 1} に曲を追加`
                      : "最初の1曲を刻もう"}
                </p>
                {!readOnly ? (
                  <p className="text-[11.5px] leading-relaxed text-[#666666] mb-4">
                    {activePlateIndex > 0
                      ? "別の流れやテーマをもう1枚のDISCに分けられます"
                      : "曲を追加して、影響の繋がりを並べます"}
                  </p>
                ) : null}
                {!readOnly ? (
                  <div className="flex flex-col gap-2">
                    <button
                      type="button"
                      onClick={() => onOpenSearch(null)}
                      className="w-full py-2.5 px-4 bg-[#111111] text-white text-xs font-bold tracking-wider hover:bg-[#333333] inline-flex items-center justify-center gap-1.5 cursor-pointer transition-colors"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>曲を追加</span>
                    </button>
                    {activePlateIndex === 0 && disc.nodes.length === 0 ? (
                      <button
                        type="button"
                        onClick={resetToSample}
                        className="w-full py-2 px-4 border border-[#111111] bg-white text-[#111111] text-xs font-bold hover:bg-[#FAFAFA] cursor-pointer transition-colors"
                      >
                        サンプルを読み込む
                      </button>
                    ) : activePlateIndex > 0 ? (
                      <button
                        type="button"
                        onClick={() => setActivePlate(0)}
                        className="w-full py-2 px-4 border border-[#CCCCCC] hover:border-[#111111] bg-white text-[#555555] hover:text-[#111111] text-xs inline-flex items-center justify-center gap-1 cursor-pointer transition-colors"
                      >
                        <ArrowLeft className="w-3.5 h-3.5" />
                        <span>DISC 1 に戻る</span>
                      </button>
                    ) : null}
                  </div>
                ) : null}
              </div>
            </div>
          ) : plateNodes.length === 0 && stagedTracks.length > 0 ? (
            /* Empty Canvas with Staged Tracks Ready for Same-Sized ROOT Drop */
            <div
              key={`plate-${activePlateIndex}-staged`}
              className="lacquer-view-enter m-auto p-4 flex items-center justify-center"
            >
              <button
                type="button"
                data-drop-root="true"
                onClick={handleTapRootZone}
                className={`border-2 border-dashed flex flex-col items-center justify-center gap-1.5 text-xs font-bold transition-colors cursor-pointer ${
                  isDesktop ? "w-[136px] h-[174px]" : "w-[104px] h-[136px]"
                } ${
                  isRootHovered || selectedStagedItem !== null
                    ? "border-solid border-[#111111] bg-[#111111] text-white shadow-[3px_3px_0px_#666666]"
                    : "border-[#999999] bg-white/95 text-[#666666] hover:border-[#111111] hover:text-[#111111]"
                }`}
              >
                <Plus className={isDesktop ? "w-5 h-5 shrink-0" : "w-4 h-4 shrink-0"} />
                <span>原点</span>
              </button>
            </div>
          ) : (
            /* Populated Layered DAG Correlation Map */
            <div
              key={`plate-${activePlateIndex}-populated`}
              className={`lacquer-view-enter m-auto pb-6 sm:pb-12 flex items-center justify-center ${
                showPlateSwitcher ? "pt-10 sm:pt-11" : "pt-2 sm:pt-4"
              }`}
            >
              <div
                style={{ width: scaledWidth, height: scaledHeight }}
                className="relative shrink-0 overflow-clip"
              >
                <div
                  style={{
                    width: layout.width,
                    height: layout.height,
                    transform: `scale(${scale})`,
                    transformOrigin: "top left",
                  }}
                  className="relative"
                >
                  {/* Pure Solid Orthogonal Arrows (focused edges painted on top of shared parent trunks) */}
                  <svg
                    width={layout.width}
                    height={layout.height}
                    className="absolute inset-0 pointer-events-none overflow-visible"
                  >
                    {[...layout.edges]
                      .sort((a, b) => {
                        const aFocused =
                          a.fromNodeId === selectedNodeId ||
                          a.toNodeId === selectedNodeId ||
                          (isPlaying &&
                            (a.fromNodeId === playingNodeId ||
                              a.toNodeId === playingNodeId))
                            ? 1
                            : 0;
                        const bFocused =
                          b.fromNodeId === selectedNodeId ||
                          b.toNodeId === selectedNodeId ||
                          (isPlaying &&
                            (b.fromNodeId === playingNodeId ||
                              b.toNodeId === playingNodeId))
                            ? 1
                            : 0;
                        return aFocused - bFocused;
                      })
                      .map((edge) => {
                        const isConnectedToFocus =
                          edge.fromNodeId === selectedNodeId ||
                          edge.toNodeId === selectedNodeId ||
                          (isPlaying &&
                            (edge.fromNodeId === playingNodeId ||
                              edge.toNodeId === playingNodeId));
                        const strokeColor = isConnectedToFocus
                          ? "#111111"
                          : "#888888";
                        const strokeWidth = isConnectedToFocus ? 1.9 : 1.5;

                        return (
                          <g key={edge.id}>
                            <path
                              d={edge.path}
                              fill="none"
                              stroke={strokeColor}
                              strokeWidth={strokeWidth}
                              strokeLinejoin="miter"
                            />
                            <polygon
                              points={`${edge.arrowX},${edge.arrowY} ${edge.arrowX - 4.5},${edge.arrowY - 7} ${edge.arrowX + 4.5},${edge.arrowY - 7}`}
                              fill={strokeColor}
                            />
                          </g>
                        );
                      })}

                    {/* Dashed Preview Arrows into Leaf "+ 繋ぐ" Slots */}
                    {layout.connectSlots.map((slot) => {
                      const isSlotHovered = Boolean(
                        activeDrag?.moved &&
                          hoverTarget?.kind === "connect-slot" &&
                          hoverTarget.parentNodeId === slot.parentNodeId &&
                          activeHoverVerdict?.valid
                      );
                      const isSlotInvalid = Boolean(
                        activeDrag?.moved &&
                          hoverTarget?.kind === "connect-slot" &&
                          hoverTarget.parentNodeId === slot.parentNodeId &&
                          activeHoverVerdict &&
                          !activeHoverVerdict.valid
                      );
                      const strokeColor = isSlotInvalid
                        ? "#DC2626"
                        : isSlotHovered
                          ? "#111111"
                          : "#999999";

                      return (
                        <g
                          key={`connect-edge-${slot.parentNodeId}`}
                          className="lacquer-fade-enter"
                        >
                          <path
                            d={slot.edge.path}
                            fill="none"
                            stroke={strokeColor}
                            strokeWidth={isSlotHovered ? 2 : 1.5}
                            strokeDasharray={isSlotHovered ? undefined : "4 3"}
                            strokeLinejoin="miter"
                          />
                          <polygon
                            points={`${slot.edge.arrowX},${slot.edge.arrowY} ${slot.edge.arrowX - 4.5},${slot.edge.arrowY - 7} ${slot.edge.arrowX + 4.5},${slot.edge.arrowY - 7}`}
                            fill={strokeColor}
                          />
                        </g>
                      );
                    })}
                  </svg>

                  {/* Same-Sized "+ 原点" Drop Slot */}
                  {layout.rootSlot ? (
                    <button
                      type="button"
                      data-drop-root="true"
                      onClick={handleTapRootZone}
                      style={{
                        width: layout.rootSlot.width,
                        height: layout.rootSlot.height,
                        transform: `translate3d(${layout.rootSlot.x}px, ${layout.rootSlot.y}px, 0)`,
                      }}
                      className={`lacquer-fade-enter absolute top-0 left-0 border-2 border-dashed flex flex-col items-center justify-center gap-1.5 text-xs font-bold transition-all duration-200 cursor-pointer ${
                        isRootHovered || selectedStagedItem !== null
                          ? "border-solid border-[#111111] bg-[#111111] text-white"
                          : "border-[#999999] bg-white/90 text-[#666666] hover:border-[#111111] hover:text-[#111111]"
                      }`}
                    >
                      <Plus
                        className={
                          isDesktop ? "w-5 h-5 shrink-0" : "w-4 h-4 shrink-0"
                        }
                      />
                      <span>原点</span>
                    </button>
                  ) : null}

                  {/* Same-Sized "+ 繋ぐ" Drop Slots Beneath All Open Leaf Tracks */}
                  {layout.connectSlots.map((slot) => {
                    const isSlotHovered = Boolean(
                      activeDrag?.moved &&
                        hoverTarget?.kind === "connect-slot" &&
                        hoverTarget.parentNodeId === slot.parentNodeId &&
                        activeHoverVerdict?.valid
                    );
                    const isSlotInvalid = Boolean(
                      activeDrag?.moved &&
                        hoverTarget?.kind === "connect-slot" &&
                        hoverTarget.parentNodeId === slot.parentNodeId &&
                        activeHoverVerdict &&
                        !activeHoverVerdict.valid
                    );

                    return (
                      <button
                        key={`connect-slot-${slot.parentNodeId}`}
                        type="button"
                        data-drop-connect-parent={slot.parentNodeId}
                        onClick={() => handleTapConnectSlot(slot.parentNodeId)}
                        style={{
                          width: slot.width,
                          height: slot.height,
                          transform: `translate3d(${slot.x}px, ${slot.y}px, 0)`,
                        }}
                        className={`lacquer-fade-enter absolute top-0 left-0 border-2 border-dashed flex flex-col items-center justify-center gap-1.5 text-xs font-bold transition-all duration-200 cursor-pointer ${
                          isSlotInvalid
                            ? "border-solid border-[#DC2626] bg-white text-[#DC2626]"
                            : isSlotHovered || selectedStagedItem !== null
                              ? "border-solid border-[#111111] bg-[#111111] text-white"
                              : "border-[#999999] bg-white/90 text-[#666666] hover:border-[#111111] hover:text-[#111111]"
                        }`}
                      >
                        <Plus
                          className={
                            isDesktop ? "w-5 h-5 shrink-0" : "w-4 h-4 shrink-0"
                          }
                        />
                        <span>繋ぐ</span>
                      </button>
                    );
                  })}

                  {/* Unified Vinyl Jacket Track Cards (Desktop 136×174 & Mobile 104×136) */}
                  {layout.nodes.map((nodeLayout) => {
                    const node = nodeMap.get(nodeLayout.id);
                    if (!node) return null;
                    const safeArt = sanitizeHttpsUrl(node.artworkUrl);
                    const cropClass = getYoutubeSquareCropClass(safeArt);
                    const displayYear = formatDisplayYear(node.year);
                    const isSelected = selectedNodeId === node.id;
                    const isThisPlaying =
                      isPlaying && playingNodeId === node.id;
                    const isFocused = isSelected || isThisPlaying;
                    const isBranchTapTarget = Boolean(
                      !readOnly &&
                        !atTrackLimit &&
                        selectedStagedItem !== null &&
                        !activeDrag?.moved
                    );
                    const dragState = nodeHighlightState(nodeLayout);

                    return (
                      <div
                        key={node.id}
                        role="button"
                        tabIndex={0}
                        data-drop-node-id={node.id}
                        aria-label={`${node.title} — ${node.artist}`}
                        onPointerDown={(e) =>
                          startPointerDrag(e, "canvas", node.id)
                        }
                        onClick={
                          readOnly ? () => onSelectTrack(node.id) : undefined
                        }
                        onKeyDown={(e) => {
                          if (e.key === "Enter" || e.key === " ") {
                            e.preventDefault();
                            onSelectTrack(node.id);
                          }
                        }}
                        style={{
                          width: nodeLayout.width,
                          height: nodeLayout.height,
                          transform: `translate3d(${nodeLayout.x}px, ${nodeLayout.y}px, 0)`,
                        }}
                        className={`group absolute top-0 left-0 z-20 flex flex-col bg-white transition-[transform,opacity,border-color,box-shadow] duration-250 ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none ${
                          readOnly
                            ? "cursor-pointer"
                            : "touch-none cursor-pointer active:cursor-grabbing"
                        } ${
                          dragState === "dragging"
                            ? "border-2 border-dashed border-[#111111] opacity-45"
                            : dragState === "drop-valid"
                              ? "border-2 border-[#111111] shadow-[4px_4px_0px_#111111] ring-2 ring-[#111111]"
                              : dragState === "drop-invalid"
                                ? "border-2 border-[#DC2626] opacity-75"
                                : dragState === "muted"
                                  ? "border border-[#CCCCCC] opacity-40"
                                  : isBranchTapTarget
                                    ? "border-2 border-dashed border-[#111111] shadow-[2px_2px_0px_rgba(17,17,17,0.16)]"
                                    : isFocused
                                      ? "border-2 border-[#111111] shadow-[3px_3px_0px_#111111]"
                                      : "border border-[#CCCCCC] hover:border-[#111111]"
                        }`}
                      >
                        {/* Square Vinyl Jacket */}
                        <div
                          className={`relative w-full border-b border-[#E5E5E5] bg-[#111111] overflow-hidden shrink-0 pointer-events-none ${
                            isDesktop ? "h-[132px]" : "h-[100px]"
                          }`}
                        >
                          {safeArt ? (
                            <img
                              src={safeArt}
                              alt=""
                              draggable={false}
                              loading="lazy"
                              decoding="async"
                              referrerPolicy="no-referrer"
                              className={`w-full h-full object-cover ${cropClass}`.trim()}
                            />
                          ) : (
                            <div className="w-full h-full flex items-center justify-center text-white/60">
                              <Disc3
                                className={isDesktop ? "w-7 h-7" : "w-6 h-6"}
                              />
                            </div>
                          )}

                          {/* ROOT Micro-Badge */}
                          {nodeLayout.isRoot ? (
                            <span className="absolute top-1 left-1 px-1 py-0.5 bg-[#111111] text-white font-mono text-[8px] font-bold tracking-wider uppercase leading-none">
                              ROOT
                            </span>
                          ) : null}

                          {/* Playing Indicator (Bottom-Right, read-only visual badge) */}
                          {isThisPlaying ? (
                            <span
                              aria-label="再生中"
                              className={`absolute bottom-1 right-1 flex items-center justify-center border border-[#111111] bg-[#111111] text-white ${
                                isDesktop ? "w-6 h-6" : "w-5 h-5"
                              }`}
                            >
                              <Volume2
                                className={
                                  isDesktop ? "w-3.5 h-3.5" : "w-3 h-3"
                                }
                              />
                            </span>
                          ) : null}

                          {/* Quick Branch "+" Trigger (Desktop owner hover/selected) */}
                          {isDesktop && !readOnly && !atTrackLimit ? (
                            <button
                              type="button"
                              aria-label={`${node.title} から次の曲を繋げる`}
                              title="次の曲を繋げる"
                              onPointerDown={(e) => e.stopPropagation()}
                              onClick={(e) => {
                                e.stopPropagation();
                                onOpenSearch(node.id);
                              }}
                              className={`pointer-events-auto absolute bottom-1 left-1 w-6 h-6 flex items-center justify-center border border-[#111111] bg-white/95 text-[#111111] hover:bg-[#111111] hover:text-white transition-all cursor-pointer ${
                                isSelected
                                  ? "opacity-100"
                                  : "opacity-0 group-hover:opacity-100 focus:opacity-100"
                              }`}
                            >
                              <Plus className="w-3.5 h-3.5" />
                            </button>
                          ) : null}
                        </div>

                        {/* Track Caption */}
                        <div
                          className={`flex-1 flex flex-col justify-center min-h-0 bg-white pointer-events-none ${
                            isDesktop ? "px-2 py-1" : "px-1.5 py-0.5"
                          }`}
                        >
                          <p
                            className={`font-bold leading-tight text-[#111111] truncate ${
                              isDesktop ? "text-[11px]" : "text-[10px]"
                            }`}
                            title={node.title}
                          >
                            {node.title}
                          </p>
                          <p
                            className={`text-[#666666] leading-tight mt-0.5 flex items-baseline gap-1 min-w-0 ${
                              isDesktop ? "text-[10px]" : "text-[9px]"
                            }`}
                            title={
                              displayYear
                                ? `${node.artist} · ${displayYear}`
                                : node.artist
                            }
                          >
                            <span className="truncate min-w-0">{node.artist}</span>
                            {isDesktop && displayYear ? (
                              <span className="font-mono text-[#888888] shrink-0">
                                · {displayYear}
                              </span>
                            ) : null}
                          </p>
                        </div>

                        {dragState === "drop-valid" ? (
                          <span
                            aria-hidden="true"
                            className="pointer-events-none absolute -bottom-3.5 left-1/2 -translate-x-1/2 z-30 px-1.5 py-0.5 bg-[#111111] text-white text-[9px] font-bold whitespace-nowrap leading-none"
                          >
                            ↓ ここに繋ぐ
                          </span>
                        ) : null}
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Floating Tray-Delete Undo Toast (above the bottom dock, without resizing the dock) */}
        {!readOnly &&
        deletedStagedUndo &&
        deletedStagedUndo.plateIndex === activePlateIndex &&
        !isDraggingCanvas &&
        !isDraggingStaged ? (
          <div
            role="status"
            aria-live="polite"
            className="lacquer-chip-enter absolute bottom-3 left-1/2 -translate-x-1/2 z-30 w-[min(calc(100%-1.5rem),22rem)] bg-[#111111] text-white border border-[#111111] shadow-[3px_3px_0px_rgba(17,24,39,0.28)] px-3 py-1.5 flex items-center justify-between gap-2 text-[11px]"
          >
            <span className="truncate min-w-0">
              {truncateShort(deletedStagedUndo.item.candidate.title, 18)} を削除しました
            </span>
            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                onClick={handleUndoRemoveStagedTrack}
                className="h-6 px-2 border border-white/80 bg-white text-[#111111] hover:bg-[#EFEFEF] text-[10.5px] font-bold inline-flex items-center gap-1 cursor-pointer transition-colors"
              >
                <RotateCcw className="w-3 h-3 shrink-0" aria-hidden="true" />
                <span>元に戻す</span>
              </button>
              <button
                type="button"
                onClick={clearTrayUndo}
                aria-label="通知を閉じる"
                className="w-5 h-5 inline-flex items-center justify-center text-white/75 hover:text-white cursor-pointer"
              >
                <X className="w-3.5 h-3.5" aria-hidden="true" />
              </button>
            </div>
          </div>
        ) : null}

        {/* Desktop Subtle Zoom Controls */}
        {isDesktop && plateNodes.length > 0 ? (
          <div className="absolute bottom-3 right-3 z-20 pointer-events-auto hidden lg:flex items-center border border-[#111111] bg-white shadow-[2px_2px_0px_#111111]">
            <button
              type="button"
              onClick={() =>
                setDesktopZoomMode({
                  kind: "custom",
                  scale: Math.max(0.4, Number((scale - 0.12).toFixed(2))),
                })
              }
              aria-label="縮小"
              title="縮小"
              className="w-7 h-7 flex items-center justify-center text-[#111111] hover:bg-[#111111] hover:text-white transition-colors cursor-pointer"
            >
              <Minus className="w-3 h-3" />
            </button>
            <button
              type="button"
              onClick={() =>
                setDesktopZoomMode((curr) =>
                  curr.kind === "fit" ? { kind: "read" } : { kind: "fit" }
                )
              }
              aria-label={
                desktopZoomMode.kind === "fit" ? "通常サイズへ戻す" : "全体表示"
              }
              aria-pressed={desktopZoomMode.kind === "fit"}
              title={
                desktopZoomMode.kind === "fit" ? "通常サイズへ戻す" : "全体表示"
              }
              className={`h-7 px-2 border-x border-[#E5E5E5] font-mono text-[10px] font-bold inline-flex items-center gap-1 transition-colors cursor-pointer ${
                desktopZoomMode.kind === "fit"
                  ? "bg-[#111111] text-white"
                  : "text-[#111111] hover:bg-[#111111] hover:text-white"
              }`}
            >
              <Maximize2 className="w-2.5 h-2.5" />
              <span>FIT</span>
            </button>
            <button
              type="button"
              onClick={() =>
                setDesktopZoomMode({
                  kind: "custom",
                  scale: Math.min(1.35, Number((scale + 0.12).toFixed(2))),
                })
              }
              aria-label="拡大"
              title="拡大"
              className="w-7 h-7 flex items-center justify-center text-[#111111] hover:bg-[#111111] hover:text-white transition-colors cursor-pointer"
            >
              <Plus className="w-3 h-3" />
            </button>
          </div>
        ) : null}
      </div>

      {/* Persistent Bottom Track Tray Dock (1:1 "+" Button + 1:1 Jacket Icon Queue + Return Drop Target) */}
      {!readOnly ? (
        <div
          data-drop-tray="true"
          className={`shrink-0 border-t-2 px-3 py-2.5 z-20 pb-[max(0.625rem,env(safe-area-inset-bottom))] sm:pb-2.5 transition-colors ${
            isTrayHoverInvalid
              ? "border-[#DC2626] bg-[#DC2626] text-white"
              : isTrayHovered
                ? "border-[#111111] bg-[#111111] text-white"
                : isDraggingCanvas
                  ? "border-[#111111] bg-[#EFEFEF] text-[#111111]"
                  : "border-[#111111] bg-white text-[#111111]"
          }`}
        >
          {/* Contextual 1-Line Guide (unified color, size, and leading icon across all states) */}
          {isDraggingCanvas ? (
            <div
              className={`mb-2 flex items-center gap-1.5 text-[11px] font-medium min-w-0 ${
                isTrayHovered || isTrayHoverInvalid
                  ? "text-white"
                  : "text-[#555555]"
              }`}
            >
              {isTrayHoverInvalid ? (
                <AlertCircle className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              ) : (
                <ArrowDownToLine className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              )}
              <span className="truncate">
                {isTrayHoverInvalid
                  ? "原点が上限を超えるため戻せません"
                  : isTrayHovered
                    ? "ここへドロップして戻す"
                    : plateNodes.length > 1
                      ? "別の曲へドロップで付け替え ・ ここへ戻す"
                      : "ここへドロップしてトレイに戻す"}
              </span>
            </div>
          ) : isDraggingStaged ? (
            <div className="mb-2 flex items-center gap-1.5 text-[11px] font-medium text-[#555555] min-w-0">
              <ArrowUpFromLine className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              <span className="truncate">
                {plateNodes.length === 0
                  ? "原点枠へドロップして配置"
                  : "原点枠や曲へドロップして配置"}
              </span>
            </div>
          ) : selectedStagedItem ? (
            <div className="mb-2 flex items-center justify-between gap-2 text-[11px] font-medium text-[#555555]">
              <span className="min-w-0 flex items-center gap-1.5">
                <MousePointerClick className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                <span className="truncate">
                  {plateNodes.length === 0
                    ? `原点枠を${isDesktop ? "クリック" : "タップ"}して配置 ・ ${truncateShort(selectedStagedItem.candidate.title, 18)}`
                    : `配置先の曲か枠を${isDesktop ? "クリック" : "タップ"} ・ ${truncateShort(selectedStagedItem.candidate.title, 18)}`}
                </span>
              </span>
              <div className="flex items-center gap-2.5 shrink-0">
                <button
                  type="button"
                  onClick={() =>
                    removeStagedTrack(selectedStagedItem.key, { allowUndo: true })
                  }
                  className="text-[11px] text-[#555555] hover:text-[#DC2626] underline cursor-pointer transition-colors"
                >
                  削除
                </button>
                <button
                  type="button"
                  onClick={() => setSelectedStagedKey(null)}
                  className="text-[11px] text-[#555555] hover:text-[#111111] underline cursor-pointer transition-colors"
                >
                  解除
                </button>
              </div>
            </div>
          ) : stagedTracks.length > 0 ? (
            <p className="mb-2 flex items-center gap-1.5 text-[11px] font-medium text-[#555555] min-w-0">
              <ArrowUpFromLine className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              <span className="truncate">
                {(() => {
                  const hoveredItem = hoveredStagedKey
                    ? stagedTracks.find((item) => item.key === hoveredStagedKey)
                    : null;
                  const selectAction = isDesktop ? "クリック" : "タップ";
                  if (hoveredItem) {
                    return `${truncateShort(hoveredItem.candidate.title, 22)} ・ ドラッグまたは${selectAction}で配置`;
                  }
                  return plateNodes.length === 0
                    ? `ドラッグ・${selectAction}で原点へ配置`
                    : `ドラッグ・${selectAction}で配置 ・ 盤面からここへ戻せます`;
                })()}
              </span>
            </p>
          ) : null}

          {/* 1:1 Square "+" Trigger + 1:1 Jacket Icon Tray */}
          <div className="flex items-start flex-wrap gap-2.5 min-w-0">
            <button
              type="button"
              disabled={atTrackLimit}
              onClick={() => onOpenSearch(null)}
              aria-label="曲を追加"
              title={atTrackLimit ? `${MAX_DISC_GROOVES}曲の上限に達しました` : "曲を追加"}
              className={`w-11 h-11 aspect-square shrink-0 border flex items-center justify-center transition-colors ${
                atTrackLimit
                  ? "border-[#CCCCCC] bg-[#F2F2F2] text-[#999999] cursor-not-allowed"
                  : isTrayHovered || isTrayHoverInvalid
                    ? "border-white/50 bg-white/15 text-white"
                    : "border-[#111111] bg-[#111111] text-white hover:bg-[#333333] cursor-pointer"
              }`}
            >
              <Plus className="w-5 h-5" />
            </button>

            {stagedTracks.length === 0 &&
            !isDraggingCanvas &&
            plateNodes.length > 0 ? (
              <p className="min-w-0 flex-1 self-center flex items-center gap-1.5 text-[11px] font-medium text-[#555555] leading-snug">
                <Move className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                <span className="min-w-0">
                  {atTrackLimit
                    ? `${MAX_DISC_GROOVES}曲の上限です ・ ドラッグで付け替えや戻しができます`
                    : plateNodes.length > 1
                      ? "ドラッグで付け替え ・ ここへ戻せます"
                      : "ドラッグでここへ戻せます"}
                </span>
              </p>
            ) : null}

            {stagedTracks.length > 0 ? (
              stagedTracks.map((item) => {
                const safeArt = sanitizeHttpsUrl(item.candidate.artworkUrl);
                const isDraggingThis =
                  activeDrag?.moved &&
                  activeDrag.source === "staged" &&
                  activeDrag.id === item.key;
                const isSelectedThis = activeSelectedStagedKey === item.key;

                return (
                  <div
                    key={item.key}
                    className="lacquer-chip-enter relative w-11 shrink-0 flex flex-col items-center"
                  >
                    <div
                      role="button"
                      tabIndex={0}
                      aria-label={`${item.candidate.title} — ${item.candidate.artist}`}
                      title={`${item.candidate.title} — ${item.candidate.artist}`}
                      onPointerDown={(e) => {
                        setHoveredStagedKey(null);
                        startPointerDrag(e, "staged", item.key);
                      }}
                      onPointerEnter={(e) => {
                        if (e.pointerType === "mouse") {
                          setHoveredStagedKey(item.key);
                        }
                      }}
                      onPointerLeave={() => {
                        setHoveredStagedKey((curr) =>
                          curr === item.key ? null : curr
                        );
                      }}
                      onKeyDown={(e) => {
                        if (e.key === "Enter" || e.key === " ") {
                          e.preventDefault();
                          setSelectedStagedKey((curr) =>
                            curr === item.key ? null : item.key
                          );
                        }
                      }}
                      className={`group touch-none relative w-11 h-11 aspect-square border transition-all cursor-grab active:cursor-grabbing ${
                        isDraggingThis
                          ? "border-dashed border-[#111111] bg-white/60 opacity-40"
                          : isSelectedThis
                            ? "border-2 border-[#111111] ring-2 ring-[#111111] ring-offset-1"
                            : isTrayHovered || isTrayHoverInvalid
                              ? "border-white/60 bg-[#111111]"
                              : "border-[#111111] bg-[#111111] shadow-[2px_2px_0px_#111111]"
                      }`}
                    >
                      <span className="block w-full h-full overflow-hidden pointer-events-none">
                        {safeArt ? (
                          <img
                            src={safeArt}
                            alt=""
                            draggable={false}
                            loading="lazy"
                            decoding="async"
                            referrerPolicy="no-referrer"
                            className={`w-full h-full object-cover ${getYoutubeSquareCropClass(safeArt)}`.trim()}
                          />
                        ) : (
                          <span className="w-full h-full flex items-center justify-center text-white/65">
                            <Disc3 className="w-5 h-5" />
                          </span>
                        )}
                      </span>
                    </div>

                    <span
                      aria-hidden="true"
                      className={`mt-1 w-full text-[9px] leading-tight truncate text-center ${
                        isTrayHovered || isTrayHoverInvalid
                          ? "text-white/90"
                          : isSelectedThis
                            ? "font-bold text-[#111111]"
                            : "text-[#555555]"
                      }`}
                    >
                      {item.candidate.title}
                    </span>

                    {/* Corner Remove Trigger (larger target + Undo toast; hidden on mobile unless selected to avoid thumb mis-taps) */}
                    <button
                      type="button"
                      onPointerDown={(e) => e.stopPropagation()}
                      onClick={(e) => {
                        e.stopPropagation();
                        removeStagedTrack(item.key, { allowUndo: true });
                      }}
                      aria-label={`${item.candidate.title} をトレイから削除`}
                      title="トレイから削除"
                      className={`absolute -top-1.5 -right-1.5 z-10 w-5 h-5 border border-[#111111] bg-white text-[#111111] hover:bg-[#111111] hover:text-white items-center justify-center cursor-pointer transition-colors ${
                        isDesktop || isSelectedThis ? "flex" : "hidden"
                      }`}
                    >
                      <X className="w-3 h-3" />
                    </button>
                  </div>
                );
              })
            ) : null}
          </div>
        </div>
      ) : null}

      {/* Full-Screen Search Overlay (Opened only while searching/adding) */}
      {!readOnly ? (
        <FullScreenTrackSearchOverlay
          open={searchOpen}
          plateIndex={activePlateIndex}
          existingSourceKeys={existingSourceKeys}
          stagedTracks={stagedTracks}
          totalTrackCount={totalTrackCount}
          targetParentNode={targetParentNode}
          onClearTargetParent={onClearAddTargetParent}
          onAddTrack={handleAddFromSearch}
          onRemoveStagedTrack={removeStagedTrack}
          onClose={onCloseSearch}
        />
      ) : null}

      {/* Fixed Drag Overlay: Floating Track Ghost + Live Verdict */}
      {activeDrag?.moved && draggedPreview ? (
        <div className="fixed inset-0 z-50 pointer-events-none">
          <div
            style={{
              transform: `translate3d(${activeDrag.x - 70}px, ${activeDrag.y - 24}px, 0)`,
            }}
            className="fixed top-0 left-0 flex flex-col items-center gap-1"
          >
            {activeHoverVerdict ? (
              <span
                className={`px-2 py-0.5 text-[10px] font-bold whitespace-nowrap shadow-[2px_2px_0px_#111111] border ${
                  activeHoverVerdict.valid
                    ? "border-[#111111] bg-[#111111] text-white"
                    : "border-[#DC2626] bg-[#DC2626] text-white"
                }`}
              >
                {activeHoverVerdict.label}
              </span>
            ) : null}

            <div className="w-[140px] h-10 px-1.5 border-2 border-[#111111] bg-white text-[#111111] shadow-[4px_4px_0px_#111111] flex items-center gap-1.5">
              <span className="w-7 h-7 border border-[#111111]/25 bg-[#111111] overflow-hidden shrink-0">
                {sanitizeHttpsUrl(draggedPreview.artworkUrl) ? (
                  <img
                    src={sanitizeHttpsUrl(draggedPreview.artworkUrl)}
                    alt=""
                    referrerPolicy="no-referrer"
                    className={`w-full h-full object-cover ${getYoutubeSquareCropClass(sanitizeHttpsUrl(draggedPreview.artworkUrl))}`.trim()}
                  />
                ) : null}
              </span>
              <span className="min-w-0 flex-1 text-[11px] font-bold truncate leading-none">
                {draggedPreview.title}
              </span>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}
