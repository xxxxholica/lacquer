"use client";

import Link from "next/link";
import { UserAvatar } from "@/components/ui/UserAvatar";
import { MAX_DISC_GROOVES } from "@/constants/presets";
import { formatProfilePath } from "@/lib/handle";
import { sanitizeHttpsUrl } from "@/lib/urlSafety";
import type { CatalogDiscEntry } from "@/types/lacquer";

interface CdJewelCaseCardProps {
  entry: CatalogDiscEntry;
  priority?: boolean;
}

const SPINDLE_TEETH_ANGLES = Array.from({ length: 12 }, (_, idx) => idx * 30);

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

export function CdJewelCaseCard({
  entry,
  priority = false,
}: CdJewelCaseCardProps) {
  const { disc, isOwner } = entry;
  const trackCountFormatted = String(disc.nodes.length).padStart(2, "0");

  const artworks: string[] = [];
  for (const node of disc.nodes) {
    const safe = sanitizeHttpsUrl(node.artworkUrl);
    if (safe && !artworks.includes(safe)) {
      artworks.push(safe);
    }
    if (artworks.length === 4) break;
  }

  const bioLine =
    disc.bio?.trim() ||
    (isOwner && disc.nodes.length === 0
      ? "まだ曲が刻まれていません — 原盤を編む"
      : `${disc.nodes.length}曲の系譜原盤`);

  return (
    <Link
      href={formatProfilePath(disc.username)}
      className="block group focus-visible:outline-none"
    >
      <article>
        {/* Outer Translucent Polycarbonate Jewel Case Shell */}
        <div className="relative aspect-[142/125] w-full p-[3px] lacquer-jewel-shell group-focus-visible:outline group-focus-visible:outline-2 group-focus-visible:outline-offset-4 group-focus-visible:outline-[#111111] flex overflow-hidden">
          {/* Left Ribbed Molded Plastic Spine + Hinge Knuckles */}
          <div
            aria-hidden="true"
            className="w-[13.5%] shrink-0 lacquer-jewel-spine border-r border-[#111111]/35 flex flex-col items-center justify-between py-1.5 px-1 relative"
          >
            <span className="w-full h-3 lacquer-jewel-hinge" />
            <span className="px-0.5 py-1 bg-white/85 border border-[#111111]/25 font-mono text-[8.5px] font-bold tracking-wider text-[#111111] [writing-mode:vertical-rl] rotate-180 tabular-nums">
              {trackCountFormatted}/{MAX_DISC_GROOVES}
            </span>
            <span className="w-full h-3 lacquer-jewel-hinge" />
          </div>

          {/* Right Recessed Booklet Cavity + Glossy Clear Acrylic Front Lid */}
          <div className="flex-1 min-w-0 relative lacquer-jewel-cavity bg-[#14161a] flex flex-col justify-end overflow-hidden">
            {/* Artwork Mosaic or Empty CD Tray Rosette */}
            <div className="absolute inset-0">
              {artworks.length === 0 ? (
                <EmptyMasterTray />
              ) : artworks.length === 1 ? (
                <img
                  src={artworks[0]}
                  alt=""
                  fetchPriority={priority ? "high" : undefined}
                  loading={priority ? undefined : "lazy"}
                  decoding="async"
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-cover grayscale contrast-105 group-hover:grayscale-0 transition-[filter] duration-300"
                />
              ) : (
                <div
                  className={`w-full h-full grid ${
                    artworks.length === 2
                      ? "grid-cols-2"
                      : "grid-cols-2 grid-rows-2"
                  } gap-[1px] bg-[#111111]`}
                >
                  {artworks.map((src, idx) => (
                    <img
                      key={src}
                      src={src}
                      alt=""
                      fetchPriority={
                        priority && idx === 0 ? "high" : undefined
                      }
                      loading={priority ? undefined : "lazy"}
                      decoding="async"
                      referrerPolicy="no-referrer"
                      className={`w-full h-full object-cover grayscale contrast-105 group-hover:grayscale-0 transition-[filter] duration-300 ${
                        artworks.length === 3 && idx === 0 ? "row-span-2" : ""
                      }`}
                    />
                  ))}
                </div>
              )}
            </div>

            {/* 4 Translucent Molded Booklet Retainer Tabs */}
            <span
              aria-hidden="true"
              className="pointer-events-none absolute top-0 left-[17%] w-5 h-[5px] z-20 lacquer-jewel-tab-top"
            />
            <span
              aria-hidden="true"
              className="pointer-events-none absolute top-0 right-[17%] w-5 h-[5px] z-20 lacquer-jewel-tab-top"
            />
            <span
              aria-hidden="true"
              className="pointer-events-none absolute bottom-0 left-[17%] w-5 h-[5px] z-20 lacquer-jewel-tab-bottom"
            />
            <span
              aria-hidden="true"
              className="pointer-events-none absolute bottom-0 right-[17%] w-5 h-[5px] z-20 lacquer-jewel-tab-bottom"
            />

            {/* Case Top-Right Badge */}
            <div className="absolute top-2.5 right-2.5 z-10">
              <span
                className={`px-1.5 py-0.5 border border-[#111111] font-mono text-[9px] font-bold tracking-widest uppercase ${
                  isOwner
                    ? "bg-[#111111] text-white"
                    : "bg-white/95 text-[#111111]"
                }`}
              >
                {isOwner ? "YOU" : "CURATED"}
              </span>
            </div>

            {/* User Icon & Handle Booklet Obi Strip INSIDE the Case */}
            <div className="relative z-10 mt-auto bg-white/94 border-t border-[#111111]/85 px-2.5 py-2 flex items-center gap-2.5">
              <UserAvatar
                username={disc.username}
                avatarUrl={disc.avatarUrl}
                sizeClass="w-9 h-9"
                decorative={true}
                priority={priority}
              />
              <div className="min-w-0 flex-1">
                <h3 className="font-mono text-xs font-bold text-[#111111] truncate">
                  @{disc.username}
                </h3>
                <p className="text-[11px] text-[#444444] leading-snug truncate mt-0.5">
                  {bioLine}
                </p>
              </div>
            </div>

            {/* Hinge-Crease Vertical Refraction Seam */}
            <div
              aria-hidden="true"
              className="pointer-events-none absolute left-0 inset-y-0 w-1.5 z-30 lacquer-jewel-seam"
            />

            {/* Primary Clear Polycarbonate Studio Reflection */}
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-0 z-30 lacquer-jewel-glare"
            />

            {/* Dynamic Specular Light Sweep on Hover / Focus */}
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-0 z-30 lacquer-jewel-sweep"
            />

            {/* Right Outer Thumb-Opening Catch-Light & Inner Edge Rim */}
            <div
              aria-hidden="true"
              className="pointer-events-none absolute right-0 top-1/2 -translate-y-1/2 w-[3px] h-10 z-30 lacquer-jewel-notch"
            />
            <div
              aria-hidden="true"
              className="pointer-events-none absolute right-0 inset-y-0 w-[3px] z-30 bg-gradient-to-l from-white/60 via-white/20 to-transparent"
            />
          </div>
        </div>
      </article>
    </Link>
  );
}
