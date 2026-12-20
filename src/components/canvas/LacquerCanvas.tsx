"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import {
  Background,
  BackgroundVariant,
  ReactFlow,
  ReactFlowProvider,
  useReactFlow,
} from "@xyflow/react";
import { Plus, RotateCcw, X } from "lucide-react";
import {
  MAX_DISC_GROOVES,
  MAX_ROOT_GROOVES,
} from "@/constants/presets";
import { CanvasActionsProvider } from "@/components/canvas/CanvasContext";
import { LacquerAddRootNode } from "@/components/canvas/LacquerAddRootNode";
import { LacquerStepEdge } from "@/components/canvas/LacquerStepEdge";
import { LacquerTrackNode } from "@/components/canvas/LacquerTrackNode";
import { EdgeIconGlyph } from "@/components/ui/EdgeIconGlyph";
import { useIsDesktop } from "@/hooks/useIsDesktop";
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
  addRootSlot: LacquerAddRootNode,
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
  const { setViewport } = useReactFlow();
  const isDesktop = useIsDesktop();

  const discNodes = useDiscStore((s) => s.disc.nodes);
  const discEdges = useDiscStore((s) => s.disc.edges);
  const resetToSample = useDiscStore((s) => s.resetToSample);

  const transitionOverlay = usePlayerStore((s) => s.transitionOverlay);
  const dismissTransitionOverlay = usePlayerStore(
    (s) => s.dismissTransitionOverlay
  );
  const stopPlayback = usePlayerStore((s) => s.stopPlayback);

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

  const rootCount = discNodes.filter((n) => n.isRoot).length;
  const canAddRoot =
    rootCount < MAX_ROOT_GROOVES && discNodes.length < MAX_DISC_GROOVES;
  const reserveAddRootSlot = !readOnly && canAddRoot && discNodes.length > 0;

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
    isDesktop && containerSize.width > 0 && containerSize.height > 0
      ? Math.round((containerSize.width / containerSize.height) * 20) / 20
      : 1.4;

  const mobileMaxColumns = containerSize.width >= 520 ? 3 : 2;

  // Recompute ELK layout when disc topology or desktop/mobile orientation changes
  useEffect(() => {
    let cancelled = false;

    async function runLayout() {
      try {
        const result = await computeElkLayout(discNodes, discEdges, {
          direction: isDesktop ? "RIGHT" : "DOWN",
          aspectRatio: desktopAspect,
          reserveAddRootSlot,
          maxColumns: isDesktop ? undefined : mobileMaxColumns,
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
  }, [
    discNodes,
    discEdges,
    isDesktop,
    reserveAddRootSlot,
    desktopAspect,
    mobileMaxColumns,
  ]);

  const mobileScale = useMemo(() => {
    if (isDesktop || graphSize.width <= 0 || containerSize.width <= 0) {
      return 1;
    }
    return Math.min(
      1,
      Math.max(0.5, (containerSize.width - 8) / graphSize.width)
    );
  }, [isDesktop, graphSize.width, containerSize.width]);

  // Deterministic viewport sync: 1-screen centered fit on Desktop; width-fit vertical-only scroll on Mobile
  useEffect(() => {
    if (
      flowNodes.length === 0 ||
      graphSize.width <= 0 ||
      graphSize.height <= 0 ||
      containerSize.width <= 0 ||
      containerSize.height <= 0
    ) {
      return;
    }

    const expectedDirection = isDesktop ? "RIGHT" : "DOWN";
    const firstTrack = flowNodes.find(
      (n): n is LacquerFlowNode => n.type === "trackNode"
    );
    if (firstTrack && firstTrack.data.direction !== expectedDirection) {
      return;
    }

    const frame = requestAnimationFrame(() => {
      if (isDesktop) {
        const padX = 28;
        const padTop = 24;
        const padBottom = 24;
        const availW = Math.max(160, containerSize.width - padX * 2);
        const availH = Math.max(160, containerSize.height - padTop - padBottom);
        const desktopZoom = Math.min(
          1.0,
          Math.max(
            0.18,
            Math.min(availW / graphSize.width, availH / graphSize.height)
          )
        );
        const offsetX = (containerSize.width - graphSize.width * desktopZoom) / 2;
        const offsetY =
          padTop + (availH - graphSize.height * desktopZoom) / 2;
        setViewport(
          { x: offsetX, y: offsetY, zoom: desktopZoom },
          { duration: 0 }
        );
      } else {
        const scaledWidth = graphSize.width * mobileScale;
        const scaledHeight = graphSize.height * mobileScale;
        const offsetX = Math.max(4, (containerSize.width - scaledWidth) / 2);
        const offsetY =
          scaledHeight + 28 < containerSize.height
            ? (containerSize.height - scaledHeight) / 2
            : 10;
        setViewport(
          { x: offsetX, y: offsetY, zoom: mobileScale },
          { duration: 0 }
        );
      }
    });

    return () => cancelAnimationFrame(frame);
  }, [
    flowNodes,
    graphSize.width,
    graphSize.height,
    containerSize.width,
    containerSize.height,
    isDesktop,
    mobileScale,
    setViewport,
  ]);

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

  const mobileStageHeight =
    !isDesktop && graphSize.height > 0
      ? Math.max(
          containerSize.height,
          320,
          Math.ceil(graphSize.height * mobileScale + 32)
        )
      : undefined;

  return (
    <CanvasActionsProvider value={actionsValue}>
      <div
        ref={containerRef}
        className={
          isDesktop
            ? "relative w-full h-full bg-[#FAFAFA] overflow-hidden"
            : "lacquer-mobile-scroll relative w-full h-full bg-[#FAFAFA] overflow-y-auto overflow-x-hidden"
        }
      >
        {/* Graph Stage */}
        <div
          className={
            isDesktop ? "w-full h-full relative" : "w-full min-h-full relative"
          }
          style={
            !isDesktop
              ? {
                  height: mobileStageHeight
                    ? `${mobileStageHeight}px`
                    : "100%",
                }
              : undefined
          }
        >
          <ReactFlow
            nodes={flowNodes}
            edges={flowEdges}
            nodeTypes={nodeTypes}
            edgeTypes={edgeTypes}
            nodesDraggable={false}
            nodesConnectable={false}
            elementsSelectable={true}
            zoomOnScroll={false}
            zoomOnPinch={false}
            zoomOnDoubleClick={false}
            panOnDrag={false}
            panOnScroll={false}
            preventScrolling={isDesktop}
            minZoom={0.18}
            maxZoom={1.05}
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

        {/* Transition Reason Overlay when needle advances */}
        {transitionOverlay ? (
          <div className="pointer-events-none fixed lg:absolute top-14 lg:top-3 right-3 left-3 lg:left-auto lg:max-w-md z-30 flex justify-end">
            <div className="pointer-events-auto bg-[#111111] text-white border border-[#111111] px-3 py-2 w-full lg:w-auto">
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

        {/* Empty State Onboarding */}
        {discNodes.length === 0 ? (
          <div className="absolute inset-0 z-20 flex items-center justify-center p-4 pointer-events-none">
            <div className="pointer-events-auto max-w-md w-full bg-white border-2 border-[#111111] shadow-[6px_6px_0px_#111111] p-6">
              <h2 className="text-lg font-bold text-[#111111] mb-2">
                {readOnly ? "まだ楽曲が刻まれていません" : "原点の楽曲を刻む"}
              </h2>
              <p
                className={`text-[13px] text-[#444444] leading-relaxed ${
                  readOnly ? "" : "mb-5"
                }`}
              >
                {readOnly
                  ? "この原盤にはまだルーツ曲が登録されていません。"
                  : "1〜3曲のルーツ曲を起点に、最大12曲まで文脈を繋いで原盤をつくります。"}
              </p>
              {!readOnly ? (
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={onOpenAddRoot}
                    className="px-4 py-2.5 bg-[#111111] text-white text-xs font-bold tracking-wider flex items-center gap-2 hover:bg-[#333333]"
                  >
                    <Plus className="w-4 h-4" />
                    <span>原点を追加</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      stopPlayback();
                      resetToSample();
                    }}
                    className="px-4 py-2.5 border border-[#111111] bg-white text-[#111111] text-xs font-bold tracking-wider inline-flex items-center gap-2 hover:bg-[#FAFAFA] transition-colors"
                  >
                    <RotateCcw className="w-4 h-4" />
                    <span>サンプルを読み込む</span>
                  </button>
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
