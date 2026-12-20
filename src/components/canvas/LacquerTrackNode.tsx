"use client";

import { memo } from "react";
import { Handle, Position, type NodeProps } from "@xyflow/react";
import { Play, Pause, Plus, Pencil, Disc3 } from "lucide-react";
import { useCanvasActions } from "@/components/canvas/CanvasContext";
import type { LacquerFlowNode } from "@/lib/layout/elkLayout";
import { sanitizeHttpsUrl } from "@/lib/urlSafety";
import { getYoutubeSquareCropClass } from "@/lib/youtube";
import { useDiscStore } from "@/store/useDiscStore";
import { usePlayerStore } from "@/store/usePlayerStore";

function LacquerTrackNodeComponent({ data }: NodeProps<LacquerFlowNode>) {
  const { track, direction = "DOWN" } = data;
  const { readOnly, onSelectTrack, onCutNextFromNode, onEditNode } =
    useCanvasActions();

  const isSelected = useDiscStore((s) => s.selectedNodeId === track.id);

  const isThisNodePlaying = usePlayerStore(
    (s) => s.isPlaying && s.playingNodeId === track.id
  );
  const isCurrentDeckNode = usePlayerStore((s) => s.playingNodeId === track.id);
  const togglePlay = usePlayerStore((s) => s.togglePlay);

  const isFocused = isSelected || isThisNodePlaying;
  const safeArtworkUrl = sanitizeHttpsUrl(track.artworkUrl);
  const cropClass = getYoutubeSquareCropClass(safeArtworkUrl);

  return (
    <div
      onClick={() => onSelectTrack(track.id)}
      className={`group relative w-[136px] h-[174px] bg-white flex flex-col select-none cursor-pointer transition-colors duration-150 ${
        isFocused
          ? "border-2 border-[#111111]"
          : "border border-[#CCCCCC] hover:border-[#111111]"
      }`}
    >
      <Handle
        type="target"
        position={direction === "RIGHT" ? Position.Left : Position.Top}
        className="!opacity-0 !w-2 !h-2 !border-0 !bg-transparent !pointer-events-none"
      />

      {/* Vinyl Jacket: Grayscale unless selected or actively playing */}
      <div className="relative w-full h-[132px] border-b border-[#E5E5E5] bg-[#111111] overflow-hidden shrink-0">
        {safeArtworkUrl ? (
          <img
            src={safeArtworkUrl}
            alt={`${track.title} — ${track.artist}`}
            loading="lazy"
            decoding="async"
            referrerPolicy="no-referrer"
            className={`w-full h-full object-cover transition-[filter] duration-300 ${cropClass} ${
              isFocused
                ? "grayscale-0 contrast-100"
                : "grayscale contrast-105 group-hover:grayscale-[45%]"
            }`}
          />
        ) : (
          <div className="w-full h-full flex items-center justify-center text-white/60">
            <Disc3 className="w-7 h-7" />
          </div>
        )}

        {/* Edit Trigger (Top-Right) */}
        {!readOnly ? (
          <button
            type="button"
            aria-label={`${track.title} を編集`}
            title="楽曲を編集"
            onClick={(e) => {
              e.stopPropagation();
              onEditNode(track.id);
            }}
            className="nodrag nopan absolute top-1 right-1 w-7 h-7 flex items-center justify-center border border-[#111111] bg-white/95 text-[#111111] hover:bg-[#111111] hover:text-white transition-colors"
          >
            <Pencil className="w-3.5 h-3.5" />
          </button>
        ) : null}

        {/* Quick Play Trigger (Bottom-Right) */}
        <button
          type="button"
          aria-label={
            isThisNodePlaying
              ? `${track.title} を一時停止`
              : `${track.title} を再生`
          }
          title={isThisNodePlaying ? "一時停止" : "再生"}
          onClick={(e) => {
            e.stopPropagation();
            onSelectTrack(track.id);
            togglePlay(track.id);
          }}
          className={`nodrag nopan absolute bottom-1 right-1 w-7 h-7 flex items-center justify-center border border-[#111111] transition-colors ${
            isThisNodePlaying || isCurrentDeckNode
              ? "bg-[#111111] text-white hover:bg-[#333333]"
              : "bg-white/95 text-[#111111] hover:bg-[#111111] hover:text-white"
          }`}
        >
          {isThisNodePlaying ? (
            <Pause className="w-3.5 h-3.5" />
          ) : (
            <Play className="w-3.5 h-3.5 ml-0.5" />
          )}
        </button>

        {/* Add Next Groove Trigger (Bottom-Left) */}
        {!readOnly ? (
          <button
            type="button"
            aria-label={`${track.title} から次の曲を繋げる`}
            title="次の曲を繋げる"
            onClick={(e) => {
              e.stopPropagation();
              onCutNextFromNode(track.id);
            }}
            className="nodrag nopan absolute bottom-1 left-1 w-7 h-7 flex items-center justify-center border border-[#111111] bg-white/95 text-[#111111] hover:bg-[#111111] hover:text-white transition-colors"
          >
            <Plus className="w-3.5 h-3.5" />
          </button>
        ) : null}
      </div>

      {/* Minimal Track Caption */}
      <div className="flex-1 px-2 py-1 flex flex-col justify-center min-h-0 bg-white">
        <p
          className="text-[11px] font-bold leading-tight text-[#111111] truncate"
          title={track.title}
        >
          {track.title}
        </p>
        <p
          className="text-[10px] text-[#666666] leading-tight truncate mt-0.5"
          title={`${track.artist} (${track.year})`}
        >
          <span>{track.artist}</span>
          <span className="font-mono ml-1 text-[#888888]">({track.year})</span>
        </p>
      </div>

      <Handle
        type="source"
        position={direction === "RIGHT" ? Position.Right : Position.Bottom}
        className="!opacity-0 !w-2 !h-2 !border-0 !bg-transparent !pointer-events-none"
      />
    </div>
  );
}

export const LacquerTrackNode = memo(LacquerTrackNodeComponent);
