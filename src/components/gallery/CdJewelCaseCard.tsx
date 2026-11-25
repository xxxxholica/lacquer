"use client";

import Link from "next/link";
import {
  CdCoverArtwork,
  extractDiscArtworks,
} from "@/components/gallery/CdCoverArtwork";
import { UserAvatar } from "@/components/ui/UserAvatar";
import { MAX_DISC_GROOVES } from "@/constants/presets";
import { formatProfilePath } from "@/lib/handle";
import type { CatalogDiscEntry } from "@/types/lacquer";

interface CdJewelCaseCardProps {
  entry: CatalogDiscEntry;
  priority?: boolean;
  onOpenProfile?: (entry: CatalogDiscEntry) => void;
}

export function CdJewelCaseCard({
  entry,
  priority = false,
  onOpenProfile,
}: CdJewelCaseCardProps) {
  const { disc, isOwner } = entry;
  const trackCountFormatted = String(disc.nodes.length).padStart(2, "0");
  const artworks = extractDiscArtworks(disc.nodes, 4);

  const bioLine =
    disc.bio?.trim() ||
    (isOwner && disc.nodes.length === 0
      ? "まだ曲が刻まれていません — 原盤を編む"
      : `${disc.nodes.length}曲の系譜原盤`);

  return (
    <article className="block group relative isolate">
        {/* Outer Translucent Polycarbonate Jewel Case Shell */}
        <div className="relative aspect-[142/125] w-full p-[3px] lacquer-jewel-shell group-has-[a:focus-visible]:outline group-has-[a:focus-visible]:outline-2 group-has-[a:focus-visible]:outline-offset-4 group-has-[a:focus-visible]:outline-[#111111] flex overflow-hidden">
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
            {/* Whole-case link to the CD (stretched; the obi strip sits above it) */}
            <Link
              href={formatProfilePath(disc.username)}
              aria-label={`@${disc.username} の原盤を開く`}
              className="absolute inset-0 z-20 focus-visible:outline-none"
            />

            {/* Artwork Mosaic or Empty CD Tray Rosette */}
            <div className="absolute inset-0">
              <CdCoverArtwork
                artworks={artworks}
                priority={priority}
                grayscaleHover={true}
              />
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

            {/* User Icon & Handle Booklet Obi Strip INSIDE the Case */}
            <button
              type="button"
              onClick={() => onOpenProfile?.(entry)}
              aria-haspopup="dialog"
              aria-label={`@${disc.username} のプロフィールを開く`}
              className="relative z-40 mt-auto w-full text-left bg-white/94 hover:bg-white border-t border-[#111111]/85 px-2.5 py-2 flex items-center gap-2.5 cursor-pointer transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-[#111111]"
            >
              <UserAvatar
                username={disc.username}
                avatarUrl={disc.avatarUrl}
                sizeClass="w-9 h-9"
                decorative={true}
                priority={priority}
              />
              <span className="min-w-0 flex-1">
                <span className="block font-mono text-xs font-bold text-[#111111] truncate">
                  @{disc.username}
                </span>
                <span className="block text-[11px] text-[#444444] leading-snug truncate mt-0.5">
                  {bioLine}
                </span>
              </span>
            </button>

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
  );
}
