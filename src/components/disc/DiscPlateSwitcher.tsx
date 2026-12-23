"use client";

import { Plus } from "lucide-react";
import {
  DISC_PLATE_INDICES,
  getNodesForPlate,
  getPlateOriginTrack,
  getVisibleDiscPlateIndices,
} from "@/lib/discPlates";
import { useDiscStore } from "@/store/useDiscStore";
import { usePlayerStore } from "@/store/usePlayerStore";
import type { DiscPlateIndex } from "@/types/lacquer";

interface DiscPlateSwitcherProps {
  readOnly?: boolean;
  className?: string;
}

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

  const visiblePlates = getVisibleDiscPlateIndices(
    nodes,
    activePlateIndex,
    readOnly
  );

  const nextAvailablePlate: DiscPlateIndex | null =
    !readOnly && nodes.length > 0
      ? (DISC_PLATE_INDICES.find(
          (idx) =>
            !visiblePlates.includes(idx) &&
            getNodesForPlate(nodes, idx).length === 0
        ) ?? null)
      : null;

  // 閲覧専用かつ 1 枚構成では盤面を簡潔に保つため非表示
  if (readOnly && visiblePlates.length <= 1) {
    return null;
  }

  // 最初の 1 曲を追加する前は DISC 追加タブを隠す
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
