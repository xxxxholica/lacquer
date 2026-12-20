"use client";

import Link from "next/link";
import { Trash2 } from "lucide-react";
import {
  CdCoverArtwork,
  extractDiscArtworks,
} from "@/components/gallery/CdCoverArtwork";
import { UserAvatar } from "@/components/ui/UserAvatar";
import { MAX_DISC_GROOVES } from "@/constants/presets";
import { formatDiscSpineCountLabel } from "@/lib/discPlates";
import {
  COVER_STYLE_SPECS,
  resolveCaseColor,
  resolveCoverStyle,
} from "@/lib/discTheme";
import { formatFeaturedTrackLine } from "@/lib/featuredTrack";
import {
  formatCreatedDiscPath,
  formatProfilePath,
  formatSavedDiscPath,
} from "@/lib/handle";
import type { CatalogDiscEntry } from "@/types/lacquer";

interface CdJewelCaseCardProps {
  entry: CatalogDiscEntry;
  priority?: boolean;
  onOpenProfile?: (entry: CatalogDiscEntry) => void;
  deleteMode?: boolean;
  onDelete?: (entry: CatalogDiscEntry) => void;
}

export function CdJewelCaseCard({
  entry,
  priority = false,
  onOpenProfile,
  deleteMode = false,
  onDelete,
}: CdJewelCaseCardProps) {
  const { disc, isOwner, kind, id } = entry;
  const spineCountLabel = formatDiscSpineCountLabel(
    disc.nodes,
    MAX_DISC_GROOVES
  );
  const artworks = extractDiscArtworks(disc.nodes, 4, disc.featuredNodeId);
  const caseColor = resolveCaseColor(disc.caseColor);
  const coverStyle = resolveCoverStyle(disc.coverStyle);
  const isVerticalObi = COVER_STYLE_SPECS[coverStyle].usesVerticalObi;

  const discHref =
    kind === "created"
      ? formatCreatedDiscPath(id)
      : kind === "saved"
        ? formatSavedDiscPath(id)
        : formatProfilePath(disc.username);

  const featuredLine = formatFeaturedTrackLine(disc);
  const subtitleLine =
    featuredLine ||
    (isOwner && disc.nodes.length === 0 ? "まだ曲が刻まれていません" : "");

  const verticalObiBody = (
    <>
      <span
        aria-hidden="true"
        className="w-full h-1.5 shrink-0"
        style={{ backgroundColor: "var(--jewel-accent, #a63429)" }}
      />
      <div className="flex-1 min-h-0 w-full px-1.5 pt-2.5 pb-2 flex flex-col items-center justify-between gap-2 overflow-hidden">
        <div className="flex-1 min-h-0 flex items-center justify-center gap-1 overflow-hidden">
          <span className="font-mono text-[10px] font-bold text-[#111111] [writing-mode:vertical-rl] max-h-full truncate">
            @{disc.username}
          </span>
          {subtitleLine ? (
            <span className="font-serif text-[9px] text-[#444444] [writing-mode:vertical-rl] max-h-full truncate">
              {featuredLine ? (
                <>
                  <span className="[text-orientation:upright]">♪</span>{" "}
                  {featuredLine}
                </>
              ) : (
                subtitleLine
              )}
            </span>
          ) : null}
        </div>
        <UserAvatar
          username={disc.username}
          avatarUrl={disc.avatarUrl}
          sizeClass="w-9 h-9"
          decorative={true}
          priority={priority}
        />
      </div>
    </>
  );

  return (
    <article className="block group relative isolate">
      {/* Outer Translucent Polycarbonate Jewel Case Shell */}
      <div
        data-case-color={caseColor}
        className={`relative aspect-[142/125] w-full p-[3px] lacquer-jewel-shell group-has-[a:focus-visible]:outline group-has-[a:focus-visible]:outline-2 group-has-[a:focus-visible]:outline-offset-4 group-has-[a:focus-visible]:outline-[#111111] flex overflow-hidden ${
          deleteMode ? "outline outline-2 outline-offset-2 outline-[#DC2626]" : ""
        }`}
      >
        {/* Left Ribbed Molded Plastic Spine + Hinge Knuckles */}
        <div
          aria-hidden="true"
          className="w-[13.5%] shrink-0 lacquer-jewel-spine border-r border-[#111111]/35 flex flex-col items-center justify-between py-1.5 px-1 relative"
        >
          <span className="w-full h-3 lacquer-jewel-hinge" />
          <span className="px-0.5 py-1 lacquer-jewel-badge font-mono text-[8.5px] font-bold tracking-wider [writing-mode:vertical-rl] rotate-180 tabular-nums">
            {spineCountLabel}
          </span>
          <span className="w-full h-3 lacquer-jewel-hinge" />
        </div>

        {/* Right Recessed Booklet Cavity + Glossy Clear Acrylic Front Lid */}
        <div className="flex-1 min-w-0 relative lacquer-jewel-cavity bg-[#14161a] flex flex-col justify-end overflow-hidden">
          {/* Whole-case link to the CD (suppressed during delete mode to avoid accidental navigation) */}
          {!deleteMode ? (
            <Link
              href={discHref}
              aria-label={`@${disc.username} の原盤を開く`}
              className="absolute inset-0 z-20 focus-visible:outline-none"
            />
          ) : null}

          {/* Cover Artwork / Monochrome Graphic Preset */}
          <div className="absolute inset-0">
            <CdCoverArtwork
              artworks={artworks}
              coverStyle={coverStyle}
              nodes={disc.nodes}
              username={disc.username}
              priority={priority}
              grayscaleHover={!deleteMode}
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

          {/* Booklet Obi Strip: Japanese Vertical Left Obi OR Standard Bottom Obi */}
          {isVerticalObi ? (
            deleteMode ? (
              <div className="absolute inset-y-0 left-0 z-40 w-[30%] bg-[#FAF7F0]/95 border-r border-[#111111]/85 flex flex-col items-center overflow-hidden">
                {verticalObiBody}
              </div>
            ) : (
              <button
                type="button"
                onClick={() => onOpenProfile?.(entry)}
                aria-haspopup="dialog"
                aria-label={`@${disc.username} のCD情報を開く`}
                className="absolute inset-y-0 left-0 z-40 w-[30%] bg-[#FAF7F0]/95 hover:bg-[#FAF7F0] border-r border-[#111111]/85 flex flex-col items-center overflow-hidden cursor-pointer transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-[#111111]"
              >
                {verticalObiBody}
              </button>
            )
          ) : deleteMode ? (
            <div className="relative z-40 mt-auto w-full text-left bg-white/94 border-t border-[#111111]/85 px-2.5 py-2 flex items-center gap-2.5">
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
                {subtitleLine ? (
                  <span className="block text-[11px] text-[#444444] leading-snug truncate mt-0.5">
                    {featuredLine ? `♪ ${featuredLine}` : subtitleLine}
                  </span>
                ) : null}
              </span>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => onOpenProfile?.(entry)}
              aria-haspopup="dialog"
              aria-label={`@${disc.username} のCD情報を開く`}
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
                {subtitleLine ? (
                  <span className="block text-[11px] text-[#444444] leading-snug truncate mt-0.5">
                    {featuredLine ? `♪ ${featuredLine}` : subtitleLine}
                  </span>
                ) : null}
              </span>
            </button>
          )}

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
          {!deleteMode ? (
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-0 z-30 lacquer-jewel-sweep"
            />
          ) : null}

          {/* Right Outer Thumb-Opening Catch-Light & Inner Edge Rim */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute right-0 top-1/2 -translate-y-1/2 w-[3px] h-10 z-30 lacquer-jewel-notch"
          />
          <div
            aria-hidden="true"
            className="pointer-events-none absolute right-0 inset-y-0 w-[3px] z-30 bg-gradient-to-l from-white/60 via-white/20 to-transparent"
          />

          {/* Delete Mode Action Overlay */}
          {deleteMode && onDelete ? (
            <div className="absolute inset-0 z-50 bg-[#111111]/20 flex items-start justify-end p-2.5">
              <button
                type="button"
                onClick={() => onDelete(entry)}
                aria-label={`@${disc.username} の原盤を削除`}
                title={`@${disc.username} の原盤を削除`}
                className="w-8 h-8 bg-[#DC2626] hover:bg-[#B91C1C] text-white border border-white shadow-[2px_2px_0px_rgba(17,24,39,0.4)] inline-flex items-center justify-center cursor-pointer transition-colors active:scale-[0.95] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
              >
                <Trash2 className="w-4 h-4 shrink-0" aria-hidden="true" />
              </button>
            </div>
          ) : null}
        </div>
      </div>
    </article>
  );
}
