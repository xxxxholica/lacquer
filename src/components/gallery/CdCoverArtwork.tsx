"use client";

import { CdSpindleSvg } from "@/components/ui/CdSpindleSvg";
import {
  resolveCoverStyle,
  type CoverStyleId,
} from "@/lib/discTheme";
import { sanitizeHttpsUrl } from "@/lib/urlSafety";
import { getYoutubeSquareCropClass } from "@/lib/youtube";
import type { TrackNode } from "@/types/lacquer";

const CD_SPINDLE_ANGLES = Array.from({ length: 12 }, (_, idx) => idx * 30);

/**
 * Extract up to `limit` unique safe https artwork URLs from a disc's tracks.
 * When `featuredNodeId` is specified, that track's artwork is prioritized first
 * so single / obi / framed / translucent-CD covers follow the user's favorite track.
 */
export function extractDiscArtworks(
  nodes: readonly TrackNode[],
  limit = 4,
  featuredNodeId?: string
): string[] {
  const artworks: string[] = [];
  if (featuredNodeId) {
    const featured = nodes.find((node) => node.id === featuredNodeId);
    const safeFeatured = sanitizeHttpsUrl(featured?.artworkUrl);
    if (safeFeatured) {
      artworks.push(safeFeatured);
    }
  }
  for (const node of nodes) {
    if (artworks.length >= limit) break;
    const safe = sanitizeHttpsUrl(node.artworkUrl);
    if (safe && !artworks.includes(safe)) {
      artworks.push(safe);
    }
  }
  return artworks;
}

function EmptyMasterTray({ compact = false }: { compact?: boolean }) {
  return (
    <div className="w-full h-full bg-[#1a1d22] [container-type:size] flex items-center justify-center relative">
      <CdSpindleSvg
        className={
          compact
            ? "w-[64cqmin] h-[64cqmin] opacity-85"
            : "w-[46cqmin] h-[46cqmin] opacity-85"
        }
      />
    </div>
  );
}

/**
 * Showa Japanese paper-sleeve framed print:
 * Cream washi paper mat + double letterpress hairline border + tiny vermilion hanko seal
 * framing the disc's lead album artwork dead-center above the bottom obi.
 */
function FramedPrintCover({
  coverSrc,
  imageEffectClass,
  priority,
  draggableAttr,
  compact,
  hasBottomObi,
}: {
  coverSrc?: string;
  imageEffectClass: string;
  priority?: boolean;
  draggableAttr?: boolean;
  compact: boolean;
  hasBottomObi: boolean;
}) {
  return (
    <div
      className={`w-full h-full bg-[#F4F0E6] relative flex flex-col ${
        hasBottomObi
          ? compact
            ? "px-1.5 pt-1.5 pb-[24%]"
            : "px-3 pt-2.5 pb-[23%]"
          : "p-1.5"
      }`}
    >
      {/* Pure washi paper mat + double letterpress hairline frame (zero filler text) */}
      <div className="w-full h-full border-[1.5px] border-[#181818]/85 p-[2px] flex flex-col bg-[#F4F0E6]">
        <div className="w-full h-full border border-[#181818]/28 flex items-center justify-center overflow-hidden relative">
          <span
            aria-hidden="true"
            className={`pointer-events-none absolute top-1.5 right-1.5 bg-[#A63429] ${
              compact ? "w-1.5 h-1.5" : "w-2 h-2"
            }`}
          />

          {/* Centered framed album artwork */}
          <div
            className={`w-full h-full flex items-center justify-center ${
              compact ? "p-1.5" : "p-3"
            }`}
          >
            <div className="h-full max-w-full aspect-square border border-[#181818]/80 bg-[#1A1D22] overflow-hidden shadow-[2px_2px_0px_rgba(24,24,24,0.12)] flex items-center justify-center">
              {coverSrc ? (
                <img
                  src={coverSrc}
                  alt=""
                  fetchPriority={priority ? "high" : undefined}
                  loading={priority ? undefined : "lazy"}
                  decoding="async"
                  referrerPolicy="no-referrer"
                  draggable={draggableAttr}
                  className={`w-full h-full object-cover ${getYoutubeSquareCropClass(coverSrc)} ${imageEffectClass}`}
                />
              ) : (
                <CdSpindleSvg className="w-[60%] h-[60%] opacity-70" />
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

/**
 * Translucent Jewel-Case Picture CD ("透かしCD"):
 * Recessed clear/graphite CD tray well with the 12cm metallic optical compact disc
 * shining through — silver mirror outer rim, silk-screened album artwork label with
 * optical sheen, transparent clamping ring, and 12-tooth center rosette spindle.
 */
function CdDiscCover({
  coverSrc,
  imageEffectClass,
  priority,
  draggableAttr,
  compact,
}: {
  coverSrc?: string;
  imageEffectClass: string;
  priority?: boolean;
  draggableAttr?: boolean;
  compact: boolean;
}) {
  return (
    <div
      className="w-full h-full [container-type:size] relative flex items-center justify-center overflow-hidden"
      style={{
        background:
          "radial-gradient(circle at 50% 50%, #2b303a 0%, #1d2128 60%, #13161b 100%)",
      }}
    >
      {/* Subtle molded jewel-case tray well & corner retention detents spanning the full cavity */}
      <svg
        aria-hidden="true"
        viewBox="0 0 400 400"
        preserveAspectRatio="xMidYMid meet"
        className="pointer-events-none absolute inset-0 w-full h-full"
      >
        <circle
          cx="200"
          cy="200"
          r="190"
          fill="none"
          stroke="rgba(255,255,255,0.14)"
          strokeWidth="1.5"
        />
        <circle
          cx="200"
          cy="200"
          r="196"
          fill="none"
          stroke="rgba(0,0,0,0.48)"
          strokeWidth="2"
        />
        {/* 4 small molded plastic tray clips around the full-size disc recess */}
        {[45, 135, 225, 315].map((deg) => (
          <rect
            key={deg}
            x="196"
            y="4"
            width="8"
            height="14"
            fill="rgba(255,255,255,0.13)"
            transform={`rotate(${deg} 200 200)`}
          />
        ))}
      </svg>

      {/* Full-scale 12cm Optical Compact Disc Plate (centered strictly concentric with tray well) */}
      <div
        className="relative w-[92cqmin] h-[92cqmin] aspect-square shrink-0 flex items-center justify-center"
        style={{
          borderRadius: "9999px",
          background:
            "conic-gradient(from 25deg, #c6ced8 0deg, #f8fafc 32deg, #98a3b3 74deg, #e2ecf7 115deg, #f5f7fa 154deg, #9aa5b4 205deg, #eef2f8 250deg, #dde4ed 298deg, #f8fafc 332deg, #c6ced8 360deg)",
          boxShadow:
            "inset 0 0 0 1.5px rgba(255,255,255,0.85), inset 0 0 0 3px rgba(15,23,42,0.16), 0 4px 12px rgba(0,0,0,0.48)",
        }}
      >
        {/* Ultra-subtle pearlescent CD diffraction tint on outer silver mirror rim */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0"
          style={{
            borderRadius: "9999px",
            background:
              "conic-gradient(from 110deg, rgba(191,219,254,0.22) 0deg, rgba(254,243,199,0.16) 70deg, rgba(233,213,255,0.20) 145deg, rgba(255,255,255,0.08) 210deg, rgba(186,230,253,0.22) 285deg, rgba(191,219,254,0.22) 360deg)",
          }}
        />

        {/* Silk-screened Picture-CD Album Artwork (inside metallic silver outer rim) */}
        <div
          className="relative w-[89%] h-[89%] overflow-hidden flex items-center justify-center"
          style={{
            borderRadius: "9999px",
            clipPath: "circle(50% at 50% 50%)",
            boxShadow:
              "0 0 0 1px rgba(255,255,255,0.65), 0 0 0 2px rgba(15,23,42,0.22)",
          }}
        >
          {coverSrc ? (
            <img
              src={coverSrc}
              alt=""
              fetchPriority={priority ? "high" : undefined}
              loading={priority ? undefined : "lazy"}
              decoding="async"
              referrerPolicy="no-referrer"
              draggable={draggableAttr}
              className={`w-full h-full object-cover opacity-90 ${getYoutubeSquareCropClass(coverSrc)} ${imageEffectClass}`}
            />
          ) : (
            <div
              className="w-full h-full"
              style={{
                borderRadius: "9999px",
                background:
                  "conic-gradient(from 40deg, #cfd6df, #f5f7fa, #9ea8b6, #eef2f7, #cfd6df)",
              }}
            />
          )}

          {/* Translucent optical-disc metallic specular reflection over printed artwork */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0"
            style={{
              borderRadius: "9999px",
              background:
                "conic-gradient(from -35deg, rgba(255,255,255,0.34) 0deg, rgba(255,255,255,0.04) 42deg, rgba(15,23,42,0.14) 95deg, rgba(255,255,255,0.02) 148deg, rgba(255,255,255,0.30) 182deg, rgba(255,255,255,0.04) 225deg, rgba(15,23,42,0.12) 285deg, rgba(255,255,255,0.34) 360deg)",
            }}
          />
        </div>

        {/* Authentic Transparent Inner Clamping Hub + Silver Mirror Ring + 12-Tooth Spindle */}
        <svg
          aria-hidden="true"
          viewBox="0 0 120 120"
          className="pointer-events-none absolute w-[36%] h-[36%]"
        >
          {/* Silver mirror stacking ring bordering the printed label */}
          <circle
            cx="60"
            cy="60"
            r="56"
            fill="rgba(226, 232, 240, 0.42)"
            stroke="rgba(255, 255, 255, 0.9)"
            strokeWidth="2.5"
          />
          <circle
            cx="60"
            cy="60"
            r="50"
            fill="rgba(20, 23, 28, 0.56)"
            stroke="rgba(255, 255, 255, 0.45)"
            strokeWidth="1.5"
          />
          {/* Inner polycarbonate clamping band */}
          <circle
            cx="60"
            cy="60"
            r="39"
            fill="none"
            stroke="rgba(255, 255, 255, 0.28)"
            strokeWidth="1.2"
            strokeDasharray="4 2.5"
          />
          {/* Center tray spindle housing + 12 gripping teeth */}
          <circle
            cx="60"
            cy="60"
            r="26"
            fill="#1e222a"
            stroke="rgba(255, 255, 255, 0.52)"
            strokeWidth="1.8"
          />
          {CD_SPINDLE_ANGLES.map((deg) => (
            <line
              key={deg}
              x1="60"
              y1="38"
              x2="60"
              y2="50"
              stroke="rgba(255, 255, 255, 0.78)"
              strokeWidth={compact ? "2.6" : "2.2"}
              strokeLinecap="round"
              transform={`rotate(${deg} 60 60)`}
            />
          ))}
          <circle
            cx="60"
            cy="60"
            r="8"
            fill="#111317"
            stroke="rgba(255, 255, 255, 0.45)"
            strokeWidth="1.4"
          />
        </svg>
      </div>
    </div>
  );
}

/** Compact Japanese vertical-obi preview used inside CoverStylePicker thumbnails (no filler text) */
function JpObiThumbnailOverlay() {
  return (
    <div
      aria-hidden="true"
      className="pointer-events-none absolute inset-y-0 left-0 w-[30%] bg-[#FAF7F0]/96 border-r border-[#111111] flex flex-col items-center justify-between pb-2"
    >
      <span
        className="w-full h-1.5 shrink-0"
        style={{ backgroundColor: "var(--jewel-accent, #a63429)" }}
      />
      <span className="flex items-center gap-1 my-auto">
        <span className="w-[1.5px] h-7 bg-[#111111]/45" />
        <span className="w-[2px] h-9 bg-[#111111]/80" />
      </span>
      <span className="w-3.5 h-3.5 border border-[#111111]/65 bg-white shrink-0" />
    </div>
  );
}

interface CdCoverArtworkProps {
  artworks: readonly string[];
  coverStyle?: CoverStyleId;
  nodes?: readonly TrackNode[];
  username?: string;
  priority?: boolean;
  grayscaleHover?: boolean;
  /** Render compact cover details for narrow live previews */
  compact?: boolean;
  /** Render square picker thumbnail ornaments without bottom-obi padding */
  showThumbnailObi?: boolean;
}

export function CdCoverArtwork({
  artworks,
  coverStyle,
  priority = false,
  grayscaleHover = true,
  compact = false,
  showThumbnailObi = false,
}: CdCoverArtworkProps) {
  const style = resolveCoverStyle(coverStyle);
  const isCompact = compact || showThumbnailObi;
  const hasBottomObi = !showThumbnailObi;
  const imageEffectClass = grayscaleHover
    ? "grayscale contrast-105 group-hover:grayscale-0 transition-[filter] duration-300"
    : "grayscale contrast-105";
  const draggableAttr = grayscaleHover ? undefined : false;

  if (style === "framed-print") {
    return (
      <FramedPrintCover
        coverSrc={artworks[0]}
        imageEffectClass={imageEffectClass}
        priority={priority}
        draggableAttr={draggableAttr}
        compact={isCompact}
        hasBottomObi={hasBottomObi}
      />
    );
  }

  if (style === "cd-disc") {
    return (
      <CdDiscCover
        coverSrc={artworks[0]}
        imageEffectClass={imageEffectClass}
        priority={priority}
        draggableAttr={draggableAttr}
        compact={isCompact}
      />
    );
  }

  if (style === "single" || style === "jp-obi") {
    const coverSrc = artworks[0];
    return (
      <div className="w-full h-full relative bg-[#16181c] overflow-hidden">
        {coverSrc ? (
          <img
            src={coverSrc}
            alt=""
            fetchPriority={priority ? "high" : undefined}
            loading={priority ? undefined : "lazy"}
            decoding="async"
            referrerPolicy="no-referrer"
            draggable={draggableAttr}
            className={`w-full h-full object-cover ${getYoutubeSquareCropClass(coverSrc)} ${imageEffectClass}`}
          />
        ) : (
          <EmptyMasterTray compact={isCompact} />
        )}
        {style === "jp-obi" && showThumbnailObi ? <JpObiThumbnailOverlay /> : null}
      </div>
    );
  }

  // Default: "collage" (1..4 track artwork mosaic)
  if (artworks.length === 0) {
    return <EmptyMasterTray compact={isCompact} />;
  }

  if (artworks.length === 1) {
    return (
      <div className="w-full h-full overflow-hidden">
        <img
          src={artworks[0]}
          alt=""
          fetchPriority={priority ? "high" : undefined}
          loading={priority ? undefined : "lazy"}
          decoding="async"
          referrerPolicy="no-referrer"
          draggable={draggableAttr}
          className={`w-full h-full object-cover ${getYoutubeSquareCropClass(artworks[0])} ${imageEffectClass}`}
        />
      </div>
    );
  }

  return (
    <div
      className={`w-full h-full grid ${
        artworks.length === 2 ? "grid-cols-2" : "grid-cols-2 grid-rows-2"
      } gap-[1px] bg-[#111111]`}
    >
      {artworks.map((src, idx) => (
        <div
          key={src}
          className={`w-full h-full overflow-hidden ${
            artworks.length === 3 && idx === 0 ? "row-span-2" : ""
          }`}
        >
          <img
            src={src}
            alt=""
            fetchPriority={priority && idx === 0 ? "high" : undefined}
            loading={priority ? undefined : "lazy"}
            decoding="async"
            referrerPolicy="no-referrer"
            draggable={draggableAttr}
            className={`w-full h-full object-cover ${getYoutubeSquareCropClass(src)} ${imageEffectClass}`}
          />
        </div>
      ))}
    </div>
  );
}
