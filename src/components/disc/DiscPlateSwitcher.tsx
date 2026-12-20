"use client";

import { Disc3, Plus } from "lucide-react";
import { MAX_DISC_GROOVES } from "@/constants/presets";
import {
  DISC_PLATE_INDICES,
  getNodesForPlate,
  getPlateOriginTrack,
  getUsedDiscPlateIndices,
} from "@/lib/discPlates";
import { sanitizeHttpsUrl } from "@/lib/urlSafety";
import { getYoutubeSquareCropClass } from "@/lib/youtube";
import { useDiscStore } from "@/store/useDiscStore";
import type { DiscPlateIndex } from "@/types/lacquer";

interface DiscPlateSwitcherProps {
  readOnly?: boolean;
  compact?: boolean;
  className?: string;
}

/**
 * Compact DISC 1 / DISC 2 / DISC 3 plate switcher showing each plate's origin track.
 * Hidden in read-only mode when the disc only uses a single plate.
 */
export function DiscPlateSwitcher({
  readOnly = false,
  compact = false,
  className = "",
}: DiscPlateSwitcherProps) {
  const nodes = useDiscStore((s) => s.disc.nodes);
  const activePlateIndex = useDiscStore((s) => s.activePlateIndex);
  const setActivePlate = useDiscStore((s) => s.setActivePlate);

  const usedPlates = getUsedDiscPlateIndices(nodes);
  const visiblePlates = DISC_PLATE_INDICES.filter(
    (idx) => usedPlates.includes(idx) || idx === activePlateIndex
  );

  // Next empty disc slot the author can open (up to 3 discs)
  const nextAvailablePlate: DiscPlateIndex | null = !readOnly && nodes.length > 0
    ? (DISC_PLATE_INDICES.find(
        (idx) =>
          !visiblePlates.includes(idx) &&
          getNodesForPlate(nodes, idx).length === 0
      ) ?? null)
    : null;

  // In read-only single-disc mode, keep the UI completely uncluttered
  if (readOnly && visiblePlates.length <= 1) {
    return null;
  }

  // When a brand-new disc has 0 tracks on DISC 1, wait until the first track is added
  if (nodes.length === 0 && activePlateIndex === 0) {
    return null;
  }

  return (
    <div
      role="tablist"
      aria-label="DISC 切替"
      className={`inline-flex items-stretch flex-wrap gap-1 ${className}`.trim()}
    >
      {visiblePlates.map((plateIndex) => {
        const plateNodes = getNodesForPlate(nodes, plateIndex);
        const originTrack = getPlateOriginTrack(nodes, plateIndex);
        const safeArtwork = sanitizeHttpsUrl(originTrack?.artworkUrl);
        const isActive = plateIndex === activePlateIndex;

        return (
          <button
            key={plateIndex}
            type="button"
            role="tab"
            aria-selected={isActive}
            onClick={() => setActivePlate(plateIndex)}
            title={
              originTrack
                ? `DISC ${plateIndex + 1}: ${originTrack.title} — ${originTrack.artist} (${plateNodes.length}/${MAX_DISC_GROOVES})`
                : `DISC ${plateIndex + 1} (${plateNodes.length}/${MAX_DISC_GROOVES})`
            }
            className={`h-7 px-2 border inline-flex items-center gap-1.5 min-w-0 transition-colors cursor-pointer ${
              compact ? "max-w-[148px]" : "max-w-[196px]"
            } ${
              isActive
                ? "border-[#111111] bg-[#111111] text-white"
                : "border-[#111111]/60 bg-white/95 text-[#111111] hover:border-[#111111] hover:bg-white"
            }`}
          >
            <span className="font-mono text-[10px] font-bold tracking-wider shrink-0">
              D{plateIndex + 1}
            </span>
            {safeArtwork ? (
              <span className="w-4 h-4 border border-current/25 bg-[#111111] overflow-hidden shrink-0">
                <img
                  src={safeArtwork}
                  alt=""
                  loading="lazy"
                  decoding="async"
                  referrerPolicy="no-referrer"
                  className={`w-full h-full object-cover ${getYoutubeSquareCropClass(safeArtwork)}`.trim()}
                />
              </span>
            ) : (
              <Disc3 className="w-3 h-3 shrink-0 opacity-65" />
            )}
            <span className="text-[11px] font-bold truncate min-w-0">
              {originTrack ? originTrack.title : "未登録"}
            </span>
            <span
              className={`font-mono text-[9.5px] tabular-nums shrink-0 ${
                isActive ? "text-white/75" : "text-[#666666]"
              }`}
            >
              {plateNodes.length}/{MAX_DISC_GROOVES}
            </span>
          </button>
        );
      })}

      {nextAvailablePlate !== null ? (
        <button
          type="button"
          onClick={() => setActivePlate(nextAvailablePlate)}
          aria-label={`DISC ${nextAvailablePlate + 1} を追加`}
          title={`別の原曲から DISC ${nextAvailablePlate + 1} を作成`}
          className="h-7 px-2 border border-dashed border-[#111111]/70 hover:border-solid hover:border-[#111111] bg-white/90 hover:bg-[#111111] text-[#111111] hover:text-white font-mono text-[10px] font-bold tracking-wider inline-flex items-center gap-1 transition-colors cursor-pointer shrink-0"
        >
          <Plus className="w-3 h-3 shrink-0" />
          <span>DISC {nextAvailablePlate + 1}</span>
        </button>
      ) : null}
    </div>
  );
}
