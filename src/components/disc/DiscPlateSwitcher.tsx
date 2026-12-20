"use client";

import { Plus } from "lucide-react";
import {
  DISC_PLATE_INDICES,
  getNodesForPlate,
  getPlateOriginTrack,
  getUsedDiscPlateIndices,
} from "@/lib/discPlates";
import { useDiscStore } from "@/store/useDiscStore";
import { usePlayerStore } from "@/store/usePlayerStore";
import type { DiscPlateIndex } from "@/types/lacquer";

interface DiscPlateSwitcherProps {
  readOnly?: boolean;
  className?: string;
}

/**
 * Minimal floating DISC 1 / DISC 2 / DISC 3 index tabs overlaid directly on
 * the correlation map canvas. Hidden in read-only single-disc mode.
 */
export function DiscPlateSwitcher({
  readOnly = false,
  className = "",
}: DiscPlateSwitcherProps) {
  const nodes = useDiscStore((s) => s.disc.nodes);
  const activePlateIndex = useDiscStore((s) => s.activePlateIndex);
  const setActivePlate = useDiscStore((s) => s.setActivePlate);
  const stopPlayback = usePlayerStore((s) => s.stopPlayback);

  const handleSelectPlate = (plateIndex: DiscPlateIndex) => {
    if (plateIndex !== activePlateIndex) {
      stopPlayback();
    }
    setActivePlate(plateIndex);
  };

  const usedPlates = getUsedDiscPlateIndices(nodes);
  const visiblePlates = DISC_PLATE_INDICES.filter(
    (idx) => usedPlates.includes(idx) || idx === activePlateIndex
  );

  // Next empty disc slot the author can open (up to 3 discs)
  const nextAvailablePlate: DiscPlateIndex | null =
    !readOnly && nodes.length > 0
      ? (DISC_PLATE_INDICES.find(
          (idx) =>
            !visiblePlates.includes(idx) &&
            getNodesForPlate(nodes, idx).length === 0
        ) ?? null)
      : null;

  // In read-only single-disc mode, keep the canvas completely uncluttered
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
      className={`inline-flex items-center gap-1 ${className}`.trim()}
    >
      {visiblePlates.map((plateIndex) => {
        const originTrack = getPlateOriginTrack(nodes, plateIndex);
        const isActive = plateIndex === activePlateIndex;

        return (
          <button
            key={plateIndex}
            type="button"
            role="tab"
            aria-selected={isActive}
            onClick={() => handleSelectPlate(plateIndex)}
            title={
              originTrack
                ? `DISC ${plateIndex + 1} — ${originTrack.title}`
                : `DISC ${plateIndex + 1}`
            }
            className={`h-7 px-2.5 border border-[#111111] font-mono text-[10.5px] font-bold tracking-wider whitespace-nowrap transition-colors cursor-pointer ${
              isActive
                ? "bg-[#111111] text-white"
                : "bg-white text-[#111111] hover:bg-[#F0F0F0]"
            }`}
          >
            DISC {plateIndex + 1}
          </button>
        );
      })}

      {nextAvailablePlate !== null ? (
        <button
          type="button"
          onClick={() => handleSelectPlate(nextAvailablePlate)}
          aria-label={`DISC ${nextAvailablePlate + 1} を追加`}
          title={`DISC ${nextAvailablePlate + 1} を追加`}
          className="w-7 h-7 aspect-square border border-dashed border-[#111111] hover:border-solid bg-white hover:bg-[#111111] text-[#111111] hover:text-white inline-flex items-center justify-center transition-colors cursor-pointer shrink-0"
        >
          <Plus className="w-3.5 h-3.5 shrink-0" />
        </button>
      ) : null}
    </div>
  );
}
