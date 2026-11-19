"use client";

import { memo, useState } from "react";
import {
  EdgeLabelRenderer,
  getSmoothStepPath,
  Position,
  type EdgeProps,
} from "@xyflow/react";
import { Pencil } from "lucide-react";
import { useCanvasActions } from "@/components/canvas/CanvasContext";
import type { LacquerFlowEdge } from "@/lib/layout/elkLayout";
import { useDiscStore } from "@/store/useDiscStore";
import { usePlayerStore } from "@/store/usePlayerStore";

function buildElkOrthogonalPath(
  points: Array<{ x: number; y: number }>
): string {
  if (points.length === 0) return "";
  return points
    .map((pt, i) => `${i === 0 ? "M" : "L"} ${pt.x} ${pt.y}`)
    .join(" ");
}

function computeArrowPolygon(
  from: { x: number; y: number },
  to: { x: number; y: number }
): string {
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  const len = Math.hypot(dx, dy) || 1;
  const ux = dx / len;
  const uy = dy / len;
  const size = 6;
  const halfWidth = 3.5;

  const baseX = to.x - ux * size;
  const baseY = to.y - uy * size;
  const perpX = -uy * halfWidth;
  const perpY = ux * halfWidth;

  return `${to.x},${to.y} ${baseX + perpX},${baseY + perpY} ${baseX - perpX},${baseY - perpY}`;
}

function LacquerStepEdgeComponent({
  source,
  target,
  sourceX,
  sourceY,
  targetX,
  targetY,
  data,
}: EdgeProps<LacquerFlowEdge>) {
  const [hovered, setHovered] = useState(false);
  const { readOnly, onEditEdge } = useCanvasActions();

  const selectedNodeId = useDiscStore((s) => s.selectedNodeId);

  const playingNodeId = usePlayerStore((s) => s.playingNodeId);
  const isHighlightedNext = usePlayerStore(
    (s) =>
      s.isPlaying &&
      s.playingNodeId === source &&
      s.duration > 0 &&
      s.duration - s.currentTime <= 5
  );

  const edgeData = data?.edge;
  if (!edgeData) return null;

  const direction = data?.direction ?? "DOWN";
  const isStructural = edgeData.category === "structural";
  const isConnectedToFocus =
    selectedNodeId === source ||
    selectedNodeId === target ||
    playingNodeId === source ||
    playingNodeId === target;

  let pathString = "";
  let labelX = data?.labelX ?? (sourceX + targetX) / 2;
  let labelY = data?.labelY ?? (sourceY + targetY) / 2;
  let arrowPoints = "";

  const section = data?.elkSection;
  if (section) {
    const pts = [
      section.startPoint,
      ...(section.bendPoints ?? []),
      section.endPoint,
    ];
    pathString = buildElkOrthogonalPath(pts);
    const prevPt = pts[pts.length - 2] ?? {
      x: section.endPoint.x,
      y: section.endPoint.y - 10,
    };
    arrowPoints = computeArrowPolygon(prevPt, section.endPoint);
  } else {
    const [fallbackPath, fx, fy] = getSmoothStepPath({
      sourceX,
      sourceY,
      sourcePosition: direction === "RIGHT" ? Position.Right : Position.Bottom,
      targetX,
      targetY,
      targetPosition: direction === "RIGHT" ? Position.Left : Position.Top,
      borderRadius: 0,
    });
    pathString = fallbackPath;
    labelX = fx;
    labelY = fy;
    arrowPoints = computeArrowPolygon(
      { x: targetX, y: targetY - 12 },
      { x: targetX, y: targetY }
    );
  }

  const strokeColor =
    isHighlightedNext || isConnectedToFocus || hovered ? "#111111" : "#BBBBBB";
  const strokeWidth = isHighlightedNext
    ? 2.25
    : isConnectedToFocus || hovered
      ? 1.75
      : 1;

  const showNoteTooltip = (hovered || isHighlightedNext) && Boolean(edgeData.note);

  const handleEditEdge = (e: React.MouseEvent) => {
    if (readOnly) return;
    e.stopPropagation();
    onEditEdge(edgeData.id);
  };

  return (
    <>
      <path
        d={pathString}
        fill="none"
        stroke="transparent"
        strokeWidth={16}
        className={readOnly ? "cursor-default" : "cursor-pointer"}
        onMouseEnter={() => setHovered(true)}
        onMouseLeave={() => setHovered(false)}
        onClick={readOnly ? undefined : handleEditEdge}
      />
      <path
        d={pathString}
        fill="none"
        stroke={strokeColor}
        strokeWidth={strokeWidth}
        strokeDasharray={isStructural ? undefined : "6 4"}
        strokeLinecap="square"
        strokeLinejoin="miter"
        className="pointer-events-none transition-[stroke,stroke-width] duration-150"
      />
      <polygon points={arrowPoints} fill={strokeColor} className="pointer-events-none" />

      <EdgeLabelRenderer>
        {!readOnly ? (
          <button
            type="button"
            onClick={handleEditEdge}
            onMouseEnter={() => setHovered(true)}
            onMouseLeave={() => setHovered(false)}
            aria-label="繋がりを編集"
            title={edgeData.note || "繋がりを編集"}
            style={{
              transform: `translate(-50%, -50%) translate(${labelX}px, ${labelY}px)`,
            }}
            className="nodrag nopan pointer-events-auto absolute z-20 w-8 h-8 [@media(pointer:coarse)]:w-11 [@media(pointer:coarse)]:h-11 flex items-center justify-center bg-transparent border-0 cursor-pointer group focus:outline-none"
          >
            <span
              className={`w-5 h-5 border flex items-center justify-center transition-colors group-focus-visible:outline group-focus-visible:outline-2 group-focus-visible:outline-offset-2 group-focus-visible:outline-[#111111] ${
                hovered || isHighlightedNext
                  ? "border-[#111111] bg-[#111111] text-white"
                  : isConnectedToFocus
                    ? "border-[#111111] bg-white text-[#111111]"
                    : "border-[#999999] bg-white text-[#555555]"
              }`}
            >
              <Pencil className="w-2.5 h-2.5" />
            </span>
          </button>
        ) : edgeData.note ? (
          <button
            type="button"
            onMouseEnter={() => setHovered(true)}
            onMouseLeave={() => setHovered(false)}
            onFocus={() => setHovered(true)}
            onBlur={() => setHovered(false)}
            aria-label={`繋がりのメモ: ${edgeData.note}`}
            title={edgeData.note}
            style={{
              transform: `translate(-50%, -50%) translate(${labelX}px, ${labelY}px)`,
            }}
            className="nodrag nopan pointer-events-auto absolute z-20 w-7 h-7 flex items-center justify-center bg-transparent border-0 cursor-default group focus:outline-none"
          >
            <span
              className={`w-2.5 h-2.5 border transition-colors group-focus-visible:outline group-focus-visible:outline-2 group-focus-visible:outline-offset-2 group-focus-visible:outline-[#111111] ${
                hovered || isHighlightedNext
                  ? "border-[#111111] bg-[#111111]"
                  : isConnectedToFocus
                    ? "border-[#111111] bg-white"
                    : "border-[#999999] bg-white"
              }`}
            />
          </button>
        ) : null}

        {showNoteTooltip ? (
          <div
            style={{
              transform: `translate(-50%, calc(-100% - 14px)) translate(${labelX}px, ${labelY}px)`,
            }}
            className="nodrag nopan pointer-events-none absolute z-30"
          >
            <div
              className={`px-2 py-1 border border-[#111111] text-[11px] leading-snug max-w-[240px] truncate ${
                isHighlightedNext
                  ? "bg-[#111111] text-white"
                  : "bg-white/95 text-[#111111]"
              }`}
            >
              {edgeData.note}
            </div>
          </div>
        ) : null}
      </EdgeLabelRenderer>
    </>
  );
}

export const LacquerStepEdge = memo(LacquerStepEdgeComponent);
