"use client";

import { memo, useState } from "react";
import {
  EdgeLabelRenderer,
  getSmoothStepPath,
  Position,
  type EdgeProps,
} from "@xyflow/react";
import { useCanvasActions } from "@/components/canvas/CanvasContext";
import { EdgeIconGlyph } from "@/components/ui/EdgeIconGlyph";
import { getEdgeIconLabel, resolveEdgeIcon } from "@/lib/edgeIcon";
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
  const iconId = resolveEdgeIcon(edgeData);
  const iconLabel = getEdgeIconLabel(iconId);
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

  const isActive = isHighlightedNext || isConnectedToFocus || hovered;
  const strokeColor = isActive ? "#111111" : "#BBBBBB";
  const strokeWidth = isHighlightedNext
    ? 2.25
    : isConnectedToFocus || hovered
      ? 1.75
      : 1;

  const showNoteTooltip = hovered || isHighlightedNext;

  const handleEditEdge = (e: React.MouseEvent) => {
    if (readOnly) return;
    e.stopPropagation();
    onEditEdge(edgeData.id);
  };

  const accessibleLabel = readOnly
    ? [iconLabel, edgeData.note].filter(Boolean).join(" — ")
    : `繋がりを編集 (${iconLabel})`;
  const titleText = [iconLabel, edgeData.note].filter(Boolean).join(" — ");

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
        strokeLinecap="square"
        strokeLinejoin="miter"
        className="pointer-events-none transition-[stroke,stroke-width] duration-150"
      />
      <polygon
        points={arrowPoints}
        fill={strokeColor}
        className="pointer-events-none"
      />

      <EdgeLabelRenderer>
        <button
          type="button"
          onClick={readOnly ? undefined : handleEditEdge}
          onMouseEnter={() => setHovered(true)}
          onMouseLeave={() => setHovered(false)}
          onFocus={() => setHovered(true)}
          onBlur={() => setHovered(false)}
          aria-label={accessibleLabel}
          title={titleText}
          style={{
            transform: `translate(-50%, -50%) translate(${labelX}px, ${labelY}px)`,
          }}
          className={`nodrag nopan pointer-events-auto absolute z-20 w-9 h-9 [@media(pointer:coarse)]:w-11 [@media(pointer:coarse)]:h-11 flex items-center justify-center bg-transparent border-0 group focus:outline-none ${
            readOnly ? "cursor-default" : "cursor-pointer"
          }`}
        >
          <span
            className={`w-6 h-6 border flex items-center justify-center transition-colors duration-150 group-focus-visible:outline group-focus-visible:outline-2 group-focus-visible:outline-offset-2 group-focus-visible:outline-[#111111] ${
              hovered || isHighlightedNext
                ? "border-[#111111] bg-[#111111] text-white"
                : isConnectedToFocus
                  ? "border-[#111111] bg-white text-[#111111]"
                  : "border-[#BDBDBD] bg-white text-[#666666]"
            }`}
          >
            <EdgeIconGlyph icon={iconId} className="w-3.5 h-3.5" />
          </span>
        </button>

        {showNoteTooltip ? (
          <div
            style={{
              transform: `translate(-50%, calc(-100% - 16px)) translate(${labelX}px, ${labelY}px)`,
            }}
            className="nodrag nopan pointer-events-none absolute z-30"
          >
            <div
              className={`px-2.5 py-1.5 border border-[#111111] text-[11px] leading-snug max-w-[260px] ${
                isHighlightedNext
                  ? "bg-[#111111] text-white"
                  : "bg-white/95 text-[#111111]"
              }`}
            >
              <p
                className={`text-[10px] font-bold tracking-wider flex items-center gap-1 ${
                  edgeData.note ? "mb-0.5" : ""
                } ${isHighlightedNext ? "text-white/80" : "text-[#555555]"}`}
              >
                <EdgeIconGlyph icon={iconId} className="w-3 h-3 shrink-0" />
                <span>{iconLabel}</span>
              </p>
              {edgeData.note ? (
                <p className="truncate">{edgeData.note}</p>
              ) : null}
            </div>
          </div>
        ) : null}
      </EdgeLabelRenderer>
    </>
  );
}

export const LacquerStepEdge = memo(LacquerStepEdgeComponent);
