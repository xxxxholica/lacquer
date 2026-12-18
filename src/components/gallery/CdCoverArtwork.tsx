"use client";

import { useId } from "react";
import { CdSpindleSvg } from "@/components/ui/CdSpindleSvg";
import {
  resolveCoverStyle,
  type CoverStyleId,
} from "@/lib/discTheme";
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
      <CdSpindleSvg className="w-20 h-20 opacity-85" />
      <span className="mt-1 font-mono text-[9px] tracking-[0.22em] text-white/60 uppercase">
        EMPTY MASTER
      </span>
    </div>
  );
}

/** Washi paper + modernist Seigaiha (青海波) sumi waves + vermilion hanko seal */
function WashiWaveCoverSvg({ compact }: { compact?: boolean }) {
  const patternId = useId();
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 400 400"
      preserveAspectRatio="xMidYMid slice"
      className="w-full h-full block"
    >
      <defs>
        <pattern
          id={patternId}
          width="80"
          height="40"
          patternUnits="userSpaceOnUse"
        >
          {/* Back row shifted half-wave */}
          <g fill="none" stroke="#181818" strokeOpacity="0.22" strokeWidth="1.5">
            <circle cx="0" cy="40" r="34" />
            <circle cx="0" cy="40" r="24" />
            <circle cx="0" cy="40" r="14" />
            <circle cx="80" cy="40" r="34" />
            <circle cx="80" cy="40" r="24" />
            <circle cx="80" cy="40" r="14" />
          </g>
          {/* Foreground wave */}
          <circle cx="40" cy="40" r="37" fill="#F4F0E6" />
          <g fill="none" stroke="#181818" strokeOpacity="0.46" strokeWidth="1.6">
            <circle cx="40" cy="40" r="34" />
            <circle cx="40" cy="40" r="24" />
            <circle cx="40" cy="40" r="14" />
            <circle cx="40" cy="40" r="5" fill="#181818" fillOpacity="0.22" />
          </g>
        </pattern>
      </defs>

      <rect width="400" height="400" fill="#F4F0E6" />
      <rect width="400" height="400" fill={`url(#${patternId})`} />

      {/* Subtle sumi ink vignette band */}
      <rect
        x="22"
        y="22"
        width="356"
        height="356"
        fill="none"
        stroke="#161616"
        strokeWidth="2"
        strokeOpacity="0.82"
      />
      <rect
        x="30"
        y="30"
        width="340"
        height="340"
        fill="none"
        stroke="#161616"
        strokeWidth="0.75"
        strokeOpacity="0.35"
      />

      {/* Right vertical brush pillar + title box */}
      <rect x="306" y="42" width="48" height="202" fill="#F4F0E6" fillOpacity="0.92" stroke="#161616" strokeWidth="1.4" />
      <text
        x="330"
        y="66"
        textAnchor="middle"
        fill="#161616"
        fontSize={compact ? "18" : "16"}
        fontWeight="700"
        fontFamily="serif"
        style={{ writingMode: "vertical-rl", letterSpacing: "0.28em" }}
      >
        音譜標本盤
      </text>

      {/* Traditional vermilion hanko seal */}
      <rect x="315" y="204" width="30" height="30" fill="#A63429" />
      <rect x="318" y="207" width="24" height="24" fill="none" stroke="#F4F0E6" strokeWidth="1.2" />
      <text
        x="330"
        y="225"
        textAnchor="middle"
        fill="#F4F0E6"
        fontSize="15"
        fontWeight="700"
        fontFamily="serif"
      >
        漆
      </text>
    </svg>
  );
}

/** Japanese woodblock / vintage paperback monochrome moon & mountains */
function UkiyoMoonCoverSvg() {
  const lineIndices = Array.from({ length: 24 }, (_, idx) => idx);
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 400 400"
      preserveAspectRatio="xMidYMid slice"
      className="w-full h-full block"
    >
      <rect width="400" height="400" fill="#17191D" />

      {/* Woodblock sky carving lines */}
      {lineIndices.map((idx) => (
        <line
          key={idx}
          x1="20"
          y1={24 + idx * 10}
          x2="380"
          y2={24 + idx * 10}
          stroke="#F4EFE6"
          strokeOpacity={idx < 8 ? 0.08 : 0.04}
          strokeWidth="1"
        />
      ))}

      {/* Pale ivory full moon */}
      <circle cx="272" cy="112" r="54" fill="#F4EFE6" />
      <circle cx="272" cy="112" r="64" fill="none" stroke="#F4EFE6" strokeOpacity="0.22" strokeWidth="1" />

      {/* Drifting kasumi mist bands */}
      <rect x="44" y="138" width="144" height="10" fill="#F4EFE6" fillOpacity="0.16" />
      <rect x="198" y="156" width="152" height="8" fill="#F4EFE6" fillOpacity="0.24" />
      <rect x="70" y="176" width="110" height="6" fill="#F4EFE6" fillOpacity="0.12" />

      {/* Layered monochrome woodblock mountain ridges */}
      <path
        d="M0 245 Q75 182 152 222 T318 192 L400 228 L400 400 L0 400 Z"
        fill="#2A2D33"
      />
      <path
        d="M0 278 Q92 214 196 254 T400 232 L400 400 L0 400 Z"
        fill="#1E2025"
        stroke="#F4EFE6"
        strokeOpacity="0.24"
        strokeWidth="1.2"
      />
      <path
        d="M0 318 Q115 260 248 294 T400 274 L400 400 L0 400 Z"
        fill="#111215"
        stroke="#F4EFE6"
        strokeOpacity="0.32"
        strokeWidth="1.2"
      />

      {/* Double border woodblock framing */}
      <rect
        x="18"
        y="18"
        width="364"
        height="364"
        fill="none"
        stroke="#F4EFE6"
        strokeOpacity="0.72"
        strokeWidth="2"
      />
      <rect
        x="26"
        y="26"
        width="348"
        height="348"
        fill="none"
        stroke="#F4EFE6"
        strokeOpacity="0.25"
        strokeWidth="1"
      />

      {/* Tiny vermilion printmaker seal */}
      <rect x="42" y="42" width="22" height="22" fill="#A63429" />
      <text
        x="53"
        y="58"
        textAnchor="middle"
        fill="#F4EFE6"
        fontSize="12"
        fontWeight="700"
        fontFamily="serif"
      >
        月
      </text>
    </svg>
  );
}

/** Showa retro letterpress / jazz-kissa matchbox geometric typography jacket */
function ShowaGridCoverSvg({ trackCount }: { trackCount: number }) {
  const countStr = String(trackCount).padStart(2, "0");
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 400 400"
      preserveAspectRatio="xMidYMid slice"
      className="w-full h-full block"
    >
      <rect width="400" height="400" fill="#F3EEE4" />

      {/* Outer heavy letterpress border */}
      <rect
        x="20"
        y="20"
        width="360"
        height="360"
        fill="none"
        stroke="#141414"
        strokeWidth="5"
      />
      <rect
        x="30"
        y="30"
        width="340"
        height="340"
        fill="none"
        stroke="#141414"
        strokeWidth="1.2"
      />

      {/* Top retro typographic header bar */}
      <line x1="30" y1="84" x2="370" y2="84" stroke="#141414" strokeWidth="2" />
      <text
        x="48"
        y="65"
        fill="#141414"
        fontSize="20"
        fontWeight="700"
        fontFamily="ui-monospace, monospace"
        letterSpacing="4"
      >
        LACQUER
      </text>
      <text
        x="352"
        y="64"
        textAnchor="end"
        fill="#141414"
        fontSize="14"
        fontWeight="700"
        fontFamily="serif"
        letterSpacing="2"
      >
        音盤全集 {countStr}
      </text>

      {/* Mid-century Showa geometric emblem */}
      <g transform="translate(200, 196)">
        <circle cx="0" cy="0" r="82" fill="none" stroke="#141414" strokeWidth="2.5" />
        <path d="M-82 0 A82 82 0 0 1 82 0 Z" fill="#141414" />
        <path d="M-54 0 A54 54 0 0 1 54 0 Z" fill="#F3EEE4" />
        <circle cx="0" cy="0" r="22" fill="#A63429" />
        <line x1="-126" y1="0" x2="126" y2="0" stroke="#141414" strokeWidth="2" />
        <line x1="0" y1="-96" x2="0" y2="96" stroke="#141414" strokeWidth="1.4" />
        <rect x="-54" y="24" width="108" height="8" fill="#141414" />
        <rect x="-34" y="42" width="68" height="6" fill="#141414" />
        <rect x="-18" y="58" width="36" height="4" fill="#141414" />
      </g>

      {/* Bottom spec divider */}
      <line x1="30" y1="310" x2="370" y2="310" stroke="#141414" strokeWidth="1.5" />
      <text
        x="200"
        y="338"
        textAnchor="middle"
        fill="#141414"
        fontSize="11"
        fontWeight="700"
        fontFamily="ui-monospace, monospace"
        letterSpacing="4"
      >
        HIGH FIDELITY ARCHIVE
      </text>
    </svg>
  );
}

/** Matte black vinyl grooves + center label + tonearm needle */
function VinylGrooveCoverSvg({ trackCount }: { trackCount: number }) {
  const grooveRadii = [164, 152, 140, 128, 116, 104, 92, 80];
  const countStr = String(trackCount).padStart(2, "0");
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 400 400"
      preserveAspectRatio="xMidYMid slice"
      className="w-full h-full block"
    >
      <rect width="400" height="400" fill="#131417" />

      {/* Outer disc sheen */}
      <circle cx="200" cy="184" r="172" fill="#191B20" stroke="#FAFAFA" strokeOpacity="0.16" strokeWidth="1.5" />

      {/* Subtle diagonal specular wedges */}
      <path d="M200 184 L82 48 L138 20 Z" fill="#FFFFFF" fillOpacity="0.06" />
      <path d="M200 184 L318 320 L262 348 Z" fill="#FFFFFF" fillOpacity="0.05" />

      {/* Concentric microgrooves */}
      {grooveRadii.map((r, idx) => (
        <circle
          key={r}
          cx="200"
          cy="184"
          r={r}
          fill="none"
          stroke="#FFFFFF"
          strokeOpacity={idx % 2 === 0 ? 0.16 : 0.08}
          strokeWidth={idx === 0 ? 1.4 : 1}
        />
      ))}

      {/* Stark archival center label */}
      <circle cx="200" cy="184" r="62" fill="#F5F2EB" stroke="#111111" strokeWidth="2" />
      <circle cx="200" cy="184" r="54" fill="none" stroke="#111111" strokeWidth="0.9" strokeOpacity="0.45" />
      <text
        x="200"
        y="153"
        textAnchor="middle"
        fill="#111111"
        fontSize="10"
        fontWeight="700"
        fontFamily="ui-monospace, monospace"
        letterSpacing="2.5"
      >
        LACQUER
      </text>
      <text
        x="200"
        y="222"
        textAnchor="middle"
        fill="#444444"
        fontSize="9"
        fontWeight="700"
        fontFamily="ui-monospace, monospace"
        letterSpacing="1.8"
      >
        33⅓ · {countStr}/12
      </text>
      <circle cx="200" cy="184" r="10" fill="#131417" />

      {/* Minimalist tonearm silhouette */}
      <circle cx="338" cy="58" r="18" fill="#23262D" stroke="#F5F2EB" strokeOpacity="0.55" strokeWidth="1.5" />
      <line x1="334" y1="68" x2="278" y2="226" stroke="#F5F2EB" strokeWidth="3.2" strokeOpacity="0.78" />
      <rect
        x="266"
        y="220"
        width="16"
        height="26"
        transform="rotate(20 274 233)"
        fill="#F5F2EB"
      />
    </svg>
  );
}

/** Raw cardboard white promo sleeve with actual disc tracklist + vermilion 見本盤 stamp */
function PromoStampCoverSvg({
  nodes,
  username,
}: {
  nodes: readonly TrackNode[];
  username?: string;
}) {
  const previewRows = Array.from({ length: 8 }, (_, idx) => {
    const node = nodes[idx];
    const num = String(idx + 1).padStart(2, "0");
    if (!node) return `${num}  ───────────────`;
    const line = `${node.title} — ${node.artist}`;
    return `${num}  ${line.length > 26 ? `${line.slice(0, 25)}…` : line}`;
  });

  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 400 400"
      preserveAspectRatio="xMidYMid slice"
      className="w-full h-full block"
    >
      <rect width="400" height="400" fill="#F7F4ED" />

      {/* Archival sheet framing */}
      <rect x="20" y="20" width="360" height="360" fill="none" stroke="#181818" strokeWidth="1.8" />
      <line x1="20" y1="70" x2="380" y2="70" stroke="#181818" strokeWidth="1.2" />

      <text
        x="34"
        y="44"
        fill="#555555"
        fontSize="10"
        fontWeight="700"
        fontFamily="ui-monospace, monospace"
        letterSpacing="2.4"
      >
        MASTER PROMO COPY
      </text>
      <text
        x="34"
        y="61"
        fill="#141414"
        fontSize="12"
        fontWeight="700"
        fontFamily="ui-monospace, monospace"
      >
        {username ? `@${username}` : "LACQUER ARCHIVE"}
      </text>

      {/* Printed tracklist rows */}
      {previewRows.map((text, idx) => (
        <g key={idx}>
          <line
            x1="34"
            y1={104 + idx * 27}
            x2="366"
            y2={104 + idx * 27}
            stroke="#181818"
            strokeOpacity="0.14"
            strokeWidth="1"
          />
          <text
            x="36"
            y={98 + idx * 27}
            fill={nodes[idx] ? "#181818" : "#999999"}
            fontSize="11.5"
            fontWeight={nodes[idx] ? "600" : "400"}
            fontFamily="ui-monospace, monospace"
          >
            {text}
          </text>
        </g>
      ))}

      {/* Angled vermilion rubber stamp: 見本盤 / NOT FOR SALE */}
      <g transform="translate(274, 114) rotate(-14)" opacity="0.88">
        <rect
          x="-68"
          y="-28"
          width="136"
          height="56"
          fill="#F7F4ED"
          fillOpacity="0.65"
          stroke="#B42318"
          strokeWidth="3.2"
        />
        <rect
          x="-62"
          y="-22"
          width="124"
          height="44"
          fill="none"
          stroke="#B42318"
          strokeWidth="1"
        />
        <text
          x="0"
          y="2"
          textAnchor="middle"
          fill="#B42318"
          fontSize="21"
          fontWeight="700"
          fontFamily="serif"
          letterSpacing="5"
        >
          見本盤
        </text>
        <text
          x="0"
          y="16"
          textAnchor="middle"
          fill="#B42318"
          fontSize="8.5"
          fontWeight="700"
          fontFamily="ui-monospace, monospace"
          letterSpacing="1.6"
        >
          NOT FOR SALE
        </text>
      </g>
    </svg>
  );
}

/** Compact Japanese vertical-obi preview used inside CoverStylePicker thumbnails */
function JpObiThumbnailOverlay() {
  return (
    <div
      aria-hidden="true"
      className="pointer-events-none absolute inset-y-0 left-0 w-[34%] bg-[#FAF7F0]/96 border-r border-[#111111] flex flex-col items-center justify-between py-2 px-1"
    >
      <span className="w-full h-1 bg-[#A63429]" />
      <span className="font-serif text-[10px] font-bold tracking-[0.22em] text-[#111111] [writing-mode:vertical-rl]">
        日本盤帯
      </span>
      <span className="font-mono text-[7px] font-bold text-[#666666] tracking-wider">
        LP
      </span>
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
  /** Render the vertical obi ornament inside the artwork (for thumbnail pickers) */
  showThumbnailObi?: boolean;
}

export function CdCoverArtwork({
  artworks,
  coverStyle,
  nodes = [],
  username,
  priority = false,
  grayscaleHover = true,
  showThumbnailObi = false,
}: CdCoverArtworkProps) {
  const style = resolveCoverStyle(coverStyle);

  if (style === "washi-wave") {
    return <WashiWaveCoverSvg compact={showThumbnailObi} />;
  }
  if (style === "ukiyo-moon") {
    return <UkiyoMoonCoverSvg />;
  }
  if (style === "showa-grid") {
    return <ShowaGridCoverSvg trackCount={nodes.length} />;
  }
  if (style === "vinyl-groove") {
    return <VinylGrooveCoverSvg trackCount={nodes.length} />;
  }
  if (style === "promo-stamp") {
    return <PromoStampCoverSvg nodes={nodes} username={username} />;
  }

  const imageEffectClass = grayscaleHover
    ? "grayscale contrast-105 group-hover:grayscale-0 transition-[filter] duration-300"
    : "grayscale contrast-105";
  const draggableAttr = grayscaleHover ? undefined : false;

  if (style === "single" || style === "jp-obi") {
    const coverSrc = artworks[0];
    return (
      <div className="w-full h-full relative bg-[#16181c]">
        {coverSrc ? (
          <img
            src={coverSrc}
            alt=""
            fetchPriority={priority ? "high" : undefined}
            loading={priority ? undefined : "lazy"}
            decoding="async"
            referrerPolicy="no-referrer"
            draggable={draggableAttr}
            className={`w-full h-full object-cover ${imageEffectClass}`}
          />
        ) : style === "jp-obi" ? (
          <UkiyoMoonCoverSvg />
        ) : (
          <EmptyMasterTray />
        )}
        {style === "jp-obi" && showThumbnailObi ? <JpObiThumbnailOverlay /> : null}
      </div>
    );
  }

  // Default: "collage" (1..4 track artwork mosaic)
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
