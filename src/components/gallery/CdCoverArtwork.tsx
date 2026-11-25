"use client";

import { CdSpindleSvg } from "@/components/ui/CdSpindleSvg";
import { sanitizeHttpsUrl } from "@/lib/urlSafety";
import type { TrackNode } from "@/types/lacquer";

/**
 * Extract up to `limit` unique safe https artwork URLs from a disc's tracks.
 */
export function extractDiscArtworks(
  nodes: readonly TrackNode[],
  limit = 4
): string[] {
  const artworks: string[] = [];
  for (const node of nodes) {
    const safe = sanitizeHttpsUrl(node.artworkUrl);
    if (safe && !artworks.includes(safe)) {
      artworks.push(safe);
    }
    if (artworks.length === limit) break;
  }
  return artworks;
}

function EmptyMasterTray() {
  return (
    <div className="w-full h-full bg-[#1a1d22] flex flex-col items-center justify-center pb-12 px-4 text-center relative">
      {/* Recessed circular plastic CD tray well + 12-tooth center spindle rosette */}
      <CdSpindleSvg className="w-20 h-20 opacity-85" />
      <span className="mt-1 font-mono text-[9px] tracking-[0.22em] text-white/60 uppercase">
        EMPTY MASTER
      </span>
    </div>
  );
}

interface CdCoverArtworkProps {
  artworks: readonly string[];
  priority?: boolean;
  grayscaleHover?: boolean;
}

export function CdCoverArtwork({
  artworks,
  priority = false,
  grayscaleHover = true,
}: CdCoverArtworkProps) {
  const imageEffectClass = grayscaleHover
    ? "grayscale contrast-105 group-hover:grayscale-0 transition-[filter] duration-300"
    : "contrast-[1.03]";
  const draggableAttr = grayscaleHover ? undefined : false;

  if (artworks.length === 0) {
    return <EmptyMasterTray />;
  }

  if (artworks.length === 1) {
    return (
      <img
        src={artworks[0]}
        alt=""
        fetchPriority={priority ? "high" : undefined}
        loading={priority ? undefined : "lazy"}
        decoding="async"
        referrerPolicy="no-referrer"
        draggable={draggableAttr}
        className={`w-full h-full object-cover ${imageEffectClass}`}
      />
    );
  }

  return (
    <div
      className={`w-full h-full grid ${
        artworks.length === 2 ? "grid-cols-2" : "grid-cols-2 grid-rows-2"
      } gap-[1px] bg-[#111111]`}
    >
      {artworks.map((src, idx) => (
        <img
          key={src}
          src={src}
          alt=""
          fetchPriority={priority && idx === 0 ? "high" : undefined}
          loading={priority ? undefined : "lazy"}
          decoding="async"
          referrerPolicy="no-referrer"
          draggable={draggableAttr}
          className={`w-full h-full object-cover ${imageEffectClass} ${
            artworks.length === 3 && idx === 0 ? "row-span-2" : ""
          }`}
        />
      ))}
    </div>
  );
}
