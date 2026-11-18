"use client";

import { Share2 } from "lucide-react";
import { MAX_DISC_GROOVES } from "@/constants/presets";
import { useDiscStore } from "@/store/useDiscStore";

interface HeaderBarProps {
  onOpenShareModal: () => void;
}

export function HeaderBar({ onOpenShareModal }: HeaderBarProps) {
  const disc = useDiscStore((s) => s.disc);

  const count = disc.nodes.length;
  const countFormatted = String(count).padStart(2, "0");

  return (
    <header className="h-11 px-3 lg:px-4 bg-white border-b border-[#111111] flex items-center justify-between gap-3 shrink-0 z-30">
      {/* Left: Brand & Handle */}
      <div className="flex items-baseline gap-2 min-w-0">
        <h1 className="font-mono text-xs font-bold tracking-wider text-[#111111] whitespace-nowrap truncate">
          LACQUER / @{disc.username}
        </h1>
      </div>

      {/* Right: Track Counter, Share Icon */}
      <div className="flex items-center gap-2.5 shrink-0">
        <span className="font-mono text-[11px] tracking-wider text-[#666666] tabular-nums">
          <span className="text-[#111111] font-semibold">{countFormatted}</span>
          /{MAX_DISC_GROOVES}
        </span>

        <button
          type="button"
          onClick={onOpenShareModal}
          aria-label="原盤の設定と共有"
          title="設定・共有"
          className="w-7 h-7 border border-[#111111] bg-white hover:bg-[#111111] hover:text-white inline-flex items-center justify-center transition-colors"
        >
          <Share2 className="w-3.5 h-3.5" />
        </button>
      </div>
    </header>
  );
}
