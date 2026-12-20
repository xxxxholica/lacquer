"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Background,
  BackgroundVariant,
  ReactFlow,
  ReactFlowProvider,
  useReactFlow,
} from "@xyflow/react";
import { Maximize2, Minus, Plus, RotateCcw, X } from "lucide-react";
import {
  MAX_DISC_GROOVES,
  MAX_ROOT_GROOVES,
} from "@/constants/presets";
import { CanvasActionsProvider } from "@/components/canvas/CanvasContext";
import { LacquerStepEdge } from "@/components/canvas/LacquerStepEdge";
import { LacquerTrackNode } from "@/components/canvas/LacquerTrackNode";
import { DiscPlateSwitcher } from "@/components/disc/DiscPlateSwitcher";
import { EdgeIconGlyph } from "@/components/ui/EdgeIconGlyph";
import {
  getEdgesForPlate,
  getNodesForPlate,
} from "@/lib/discPlates";
import {
  computeElkLayout,
  type LacquerCanvasNode,
  type LacquerFlowEdge,
  type LacquerFlowNode,
} from "@/lib/layout/elkLayout";
import { useDiscStore } from "@/store/useDiscStore";
import { usePlayerStore } from "@/store/usePlayerStore";

const nodeTypes = {
  trackNode: LacquerTrackNode,
};

const edgeTypes = {
  lacquerStep: LacquerStepEdge,
};

interface LacquerCanvasProps {
  readOnly?: boolean;
  onSelectTrack: (nodeId: string) => void;
  onCutNextFromNode: (parentNodeId: string) => void;
  onEditNode: (nodeId: string) => void;
  onEditEdge: (edgeId: string) => void;
  onOpenAddRoot: () => void;
}

function LacquerCanvasInner({
  readOnly = false,
  onSelectTrack,
  onCutNextFromNode,
  onEditNode,
  onEditEdge,
  onOpenAddRoot,
}: LacquerCanvasProps) {
  const { setViewport, zoomIn, zoomOut } = useReactFlow();

  const allNodes = useDiscStore((s) => s.disc.nodes);
  const allEdges = useDiscStore((s) => s.disc.edges);
  const activePlateIndex = useDiscStore((s) => s.activePlateIndex);
  const setActivePlate = useDiscStore((s) => s.setActivePlate);
  const resetToSample = useDiscStore((s) => s.resetToSample);

  const transitionOverlay = usePlayerStore((s) => s.transitionOverlay);
  const dismissTransitionOverlay = usePlayerStore(
    (s) => s.dismissTransitionOverlay
  );
  const stopPlayback = usePlayerStore((s) => s.stopPlayback);

  const plateNodes = useMemo(
    () => getNodesForPlate(allNodes, activePlateIndex),
    [allNodes, activePlateIndex]
  );
  const plateEdges = useMemo(
    () => getEdgesForPlate(allNodes, allEdges, activePlateIndex),
    [allNodes, allEdges, activePlateIndex]
  );

  const containerRef = useRef<HTMLDivElement | null>(null);
  const [containerSize, setContainerSize] = useState<{
    width: number;
    height: number;
  }>({ width: 0, height: 0 });

  const [flowNodes, setFlowNodes] = useState<LacquerCanvasNode[]>([]);
  const [flowEdges, setFlowEdges] = useState<LacquerFlowEdge[]>([]);
  const [graphSize, setGraphSize] = useState<{ width: number; height: number }>(
    { width: 0, height: 0 }
  );
  const [layoutError, setLayoutError] = useState<string | null>(null);

  const rootCount = plateNodes.filter((n) => n.isRoot).length;
  const canAddRoot =
    rootCount < MAX_ROOT_GROOVES && plateNodes.length < MAX_DISC_GROOVES;
  const showAddRootCornerButton =
    !readOnly && canAddRoot && plateNodes.length > 0;

  // Measure canvas container for automatic resize fitting
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;

    const updateSize = () => {
      setContainerSize((prev) =>
        prev.width === el.clientWidth && prev.height === el.clientHeight
          ? prev
          : { width: el.clientWidth, height: el.clientHeight }
      );
    };

    updateSize();
    const observer = new ResizeObserver(updateSize);
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  const desktopAspect =
    containerSize.width > 0 && containerSize.height > 0
      ? Math.round((containerSize.width / containerSize.height) * 20) / 20
      : 1.4;

  // Recompute ELK layout for the active disc plate (max 12 tracks -> crisp 1-screen fit)
  useEffect(() => {
    let cancelled = false;

    async function runLayout() {
      try {
        const result = await computeElkLayout(plateNodes, plateEdges, {
          direction: "RIGHT",
          aspectRatio: desktopAspect,
        });
        if (cancelled) return;
        setFlowNodes(result.nodes);
        setFlowEdges(result.edges);
        setGraphSize({ width: result.width, height: result.height });
        setLayoutError(null);
      } catch (err) {
        if (!cancelled) {
          setLayoutError(
            err instanceof Error ? err.message : "レイアウト計算に失敗しました"
          );
        }
      }
    }

    runLayout();
    return () => {
      cancelled = true;
    };
  }, [plateNodes, plateEdges, desktopAspect]);

  const applyFitViewport = useCallback(
    (duration = 0) => {
      if (
        graphSize.width <= 0 ||
        graphSize.height <= 0 ||
        containerSize.width <= 0 ||
        containerSize.height <= 0
      ) {
        return;
      }

      const padX = 28;
      const padTop = 44;
      const padBottom = 40;
      const availW = Math.max(160, containerSize.width - padX * 2);
      const availH = Math.max(160, containerSize.height - padTop - padBottom);
      const desktopZoom = Math.min(
        1.0,
        Math.max(
          0.25,
          Math.min(availW / graphSize.width, availH / graphSize.height)
        )
      );
      const offsetX = (containerSize.width - graphSize.width * desktopZoom) / 2;
      const offsetY =
        padTop + (availH - graphSize.height * desktopZoom) / 2;
      setViewport(
        { x: offsetX, y: offsetY, zoom: desktopZoom },
        { duration }
      );
    },
    [
      graphSize.width,
      graphSize.height,
      containerSize.width,
      containerSize.height,
      setViewport,
    ]
  );

  // Sync viewport to fit when active plate topology or container size changes
  useEffect(() => {
    if (flowNodes.length === 0) return;

    const firstTrack = flowNodes.find(
      (n): n is LacquerFlowNode => n.type === "trackNode"
    );
    if (firstTrack && firstTrack.data.direction !== "RIGHT") {
      return;
    }

    const frame = requestAnimationFrame(() => {
      applyFitViewport(0);
    });

    return () => cancelAnimationFrame(frame);
  }, [flowNodes, applyFitViewport]);

  // Auto-dismiss transition reason banner after 4.5s
  useEffect(() => {
    if (!transitionOverlay) return;
    const timer = window.setTimeout(() => {
      dismissTransitionOverlay();
    }, 4500);
    return () => window.clearTimeout(timer);
  }, [transitionOverlay, dismissTransitionOverlay]);

  const actionsValue = useMemo(
    () => ({
      readOnly,
      onSelectTrack,
      onCutNextFromNode,
      onEditNode,
      onEditEdge,
      onOpenAddRoot,
    }),
    [
      readOnly,
      onSelectTrack,
      onCutNextFromNode,
      onEditNode,
      onEditEdge,
      onOpenAddRoot,
    ]
  );

  return (
    <CanvasActionsProvider value={actionsValue}>
      <div
        ref={containerRef}
        className="relative w-full h-full bg-[#FAFAFA] overflow-hidden"
      >
        {/* Graph Stage */}
        <div className="w-full h-full relative">
          <ReactFlow
            nodes={flowNodes}
            edges={flowEdges}
            nodeTypes={nodeTypes}
            edgeTypes={edgeTypes}
            nodesDraggable={false}
            nodesConnectable={false}
            elementsSelectable={true}
            zoomOnScroll={true}
            zoomOnPinch={true}
            zoomOnDoubleClick={false}
            panOnDrag={true}
            panOnScroll={false}
            preventScrolling={true}
            minZoom={0.25}
            maxZoom={1.5}
            attributionPosition="bottom-left"
          >
            <Background
              variant={BackgroundVariant.Lines}
              gap={24}
              size={1}
              color="#E5E5E5"
            />
          </ReactFlow>
        </div>

        {/* Top-Left Bar: DISC 1..3 Plate Switcher + Discreet Add-Origin Trigger */}
        <div className="pointer-events-none absolute top-3 left-3 right-3 z-20 flex items-start justify-between gap-2">
          <div className="pointer-events-auto flex flex-wrap items-center gap-1.5 min-w-0">
            <DiscPlateSwitcher readOnly={readOnly} />
            {showAddRootCornerButton ? (
              <button
                type="button"
                onClick={onOpenAddRoot}
                aria-label={`DISC ${activePlateIndex + 1} に起点の楽曲を追加（現在 ${rootCount} / ${MAX_ROOT_GROOVES}）`}
                title={`このDISCに別の起点（ROOT）を追加（${rootCount}/${MAX_ROOT_GROOVES}）`}
                className="h-7 px-2 border border-[#111111]/60 hover:border-[#111111] bg-white/95 hover:bg-[#111111] text-[#111111] hover:text-white text-[11px] font-bold tracking-wider inline-flex items-center gap-1 transition-colors cursor-pointer shrink-0"
              >
                <Plus className="w-3.5 h-3.5 shrink-0" />
                <span>原点を追加</span>
                <span className="font-mono text-[10px] opacity-65 tabular-nums">
                  {rootCount}/{MAX_ROOT_GROOVES}
                </span>
              </button>
            ) : null}
          </div>
        </div>

        {/* Desktop Zoom & Fit Controls (Bottom-Right) */}
        {plateNodes.length > 0 ? (
          <div
            role="group"
            aria-label="キャンバス表示操作"
            className="absolute bottom-3 right-3 z-20 inline-flex items-stretch border border-[#111111] bg-white/95 divide-x divide-[#111111]"
          >
            <button
              type="button"
              onClick={() => zoomOut({ duration: 150 })}
              aria-label="縮小"
              title="縮小"
              className="w-7 h-7 inline-flex items-center justify-center text-[#111111] hover:bg-[#111111] hover:text-white transition-colors cursor-pointer"
            >
              <Minus className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => zoomIn({ duration: 150 })}
              aria-label="拡大"
              title="拡大"
              className="w-7 h-7 inline-flex items-center justify-center text-[#111111] hover:bg-[#111111] hover:text-white transition-colors cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => applyFitViewport(200)}
              aria-label="全体表示に戻す"
              title="全体表示に戻す"
              className="h-7 px-2 inline-flex items-center justify-center gap-1 font-mono text-[10px] font-bold tracking-wider text-[#111111] hover:bg-[#111111] hover:text-white transition-colors cursor-pointer"
            >
              <Maximize2 className="w-3 h-3 shrink-0" />
              <span>FIT</span>
            </button>
          </div>
        ) : null}

        {/* Transition Reason Overlay when needle advances */}
        {transitionOverlay ? (
          <div className="pointer-events-none absolute top-12 right-3 max-w-md z-30 flex justify-end">
            <div className="pointer-events-auto bg-[#111111] text-white border border-[#111111] px-3 py-2">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-[12px] font-medium leading-snug">
                    <span className="opacity-75">
                      {transitionOverlay.fromTitle}
                    </span>
                    <span className="mx-1.5 font-mono text-[11px] inline-flex items-center gap-1 align-middle">
                      {transitionOverlay.icon ? (
                        <>
                          <span>─</span>
                          <EdgeIconGlyph
                            icon={transitionOverlay.icon}
                            className="w-3 h-3 shrink-0"
                          />
                          <span>▶</span>
                        </>
                      ) : (
                        "──▶"
                      )}
                    </span>
                    <span className="font-bold">
                      {transitionOverlay.toTitle}
                    </span>
                  </p>
                  {transitionOverlay.note ? (
                    <p className="mt-1 text-[11px] text-white/80 leading-snug">
                      {transitionOverlay.note}
                    </p>
                  ) : null}
                </div>
                <button
                  type="button"
                  onClick={dismissTransitionOverlay}
                  aria-label="遷移表示を閉じる"
                  className="text-white/70 hover:text-white shrink-0 mt-0.5"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          </div>
        ) : null}

        {/* Empty State Onboarding (for empty DISC 1 or newly opened DISC 2 / 3) */}
        {plateNodes.length === 0 ? (
          <div className="absolute inset-0 z-10 flex items-center justify-center p-4 pointer-events-none">
            <div className="pointer-events-auto max-w-md w-full bg-white border-2 border-[#111111] shadow-[6px_6px_0px_#111111] p-6">
              <h2 className="text-lg font-bold text-[#111111] mb-2">
                {readOnly
                  ? "まだ楽曲が刻まれていません"
                  : activePlateIndex > 0
                    ? `DISC ${activePlateIndex + 1} の原点を刻む`
                    : "原点の楽曲を刻む"}
              </h2>
              <p
                className={`text-[13px] text-[#444444] leading-relaxed ${
                  readOnly ? "" : "mb-5"
                }`}
              >
                {readOnly
                  ? "この原盤にはまだルーツ曲が登録されていません。"
                  : activePlateIndex > 0
                    ? `別の原曲から最大${MAX_DISC_GROOVES}曲の系譜をもう1枚編めます（最大3枚組でまとめて共有可能）。`
                    : `原点の楽曲から最大${MAX_DISC_GROOVES}曲の系譜を1枚にまとめます。趣味が広い場合は最大3枚組（計36曲）まで増やせます。`}
              </p>
              {!readOnly ? (
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={onOpenAddRoot}
                    className="px-4 py-2.5 bg-[#111111] text-white text-xs font-bold tracking-wider flex items-center gap-2 hover:bg-[#333333] cursor-pointer"
                  >
                    <Plus className="w-4 h-4" />
                    <span>原点を追加</span>
                  </button>
                  {activePlateIndex === 0 && allNodes.length === 0 ? (
                    <button
                      type="button"
                      onClick={() => {
                        stopPlayback();
                        resetToSample();
                      }}
                      className="px-4 py-2.5 border border-[#111111] bg-white text-[#111111] text-xs font-bold tracking-wider inline-flex items-center gap-2 hover:bg-[#FAFAFA] transition-colors cursor-pointer"
                    >
                      <RotateCcw className="w-4 h-4" />
                      <span>サンプルを読み込む</span>
                    </button>
                  ) : activePlateIndex > 0 ? (
                    <button
                      type="button"
                      onClick={() => setActivePlate(0)}
                      className="px-4 py-2.5 border border-[#111111] bg-white text-[#111111] text-xs font-bold tracking-wider inline-flex items-center gap-2 hover:bg-[#FAFAFA] transition-colors cursor-pointer"
                    >
                      <span>DISC 1 に戻る</span>
                    </button>
                  ) : null}
                </div>
              ) : null}
            </div>
          </div>
        ) : null}

        {/* Layout Error Banner */}
        {layoutError ? (
          <div className="absolute bottom-16 left-3 z-20 bg-white border border-[#111111] px-3 py-1.5 font-mono text-[11px] text-[#111111]">
            LAYOUT ERROR: {layoutError}
          </div>
        ) : null}
      </div>
    </CanvasActionsProvider>
  );
}

export function LacquerCanvas(props: LacquerCanvasProps) {
  return (
    <ReactFlowProvider>
      <LacquerCanvasInner {...props} />
    </ReactFlowProvider>
  );
}
