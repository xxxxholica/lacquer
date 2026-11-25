"use client";

import { sanitizeHttpsUrl } from "@/lib/urlSafety";
import type { TrackNode } from "@/types/lacquer";

const SPINDLE_TEETH_ANGLES = Array.from({ length: 12 }, (_, idx) => idx * 30);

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
      <svg
        aria-hidden="true"
        viewBox="0 0 120 120"
        className="w-20 h-20 opacity-85"
      >
        <circle
          cx="60"
          cy="60"
          r="52"
          fill="#14171c"
          stroke="rgba(255,255,255,0.16)"
          strokeWidth="1.2"
        />
        <circle
          cx="60"
          cy="60"
          r="46"
          fill="none"
          stroke="rgba(255,255,255,0.08)"
          strokeWidth="1"
          strokeDasharray="3 2"
        />
        <circle
          cx="60"
          cy="60"
          r="20"
          fill="#22262e"
          stroke="rgba(255,255,255,0.22)"
          strokeWidth="1.2"
        />
        {SPINDLE_TEETH_ANGLES.map((deg) => (
          <line
            key={deg}
            x1="60"
            y1="44"
            x2="60"
            y2="53"
            stroke="rgba(255,255,255,0.55)"
            strokeWidth="1.8"
            strokeLinecap="round"
            transform={`rotate(${deg} 60 60)`}
          />
        ))}
        <circle
          cx="60"
          cy="60"
          r="6.5"
          fill="#111317"
          stroke="rgba(255,255,255,0.35)"
          strokeWidth="1"
        />
      </svg>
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
