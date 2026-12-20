"use client";

import { Disc3 } from "lucide-react";
import { sanitizeHttpsUrl } from "@/lib/urlSafety";
import { getYoutubeSquareCropClass } from "@/lib/youtube";

interface TrackArtworkProps {
  src?: string;
  alt?: string;
  sizeClass: string;
  iconClass?: string;
  imgClassName?: string;
  className?: string;
  lazy?: boolean;
}

/**
 * Monochrome-framed album jacket with an https URL safety check and Disc3 fallback.
 */
export function TrackArtwork({
  src,
  alt = "",
  sizeClass,
  iconClass = "w-5 h-5",
  imgClassName = "",
  className = "",
  lazy = false,
}: TrackArtworkProps) {
  const safeSrc = sanitizeHttpsUrl(src);
  const cropClass = getYoutubeSquareCropClass(safeSrc);

  return (
    <div
      className={`${sizeClass} border border-[#111111] bg-[#111111] shrink-0 overflow-hidden ${className}`.trim()}
    >
      {safeSrc ? (
        <img
          src={safeSrc}
          alt={alt}
          loading={lazy ? "lazy" : undefined}
          decoding={lazy ? "async" : undefined}
          referrerPolicy="no-referrer"
          className={`w-full h-full object-cover ${cropClass} ${imgClassName}`.trim()}
        />
      ) : (
        <div className="w-full h-full flex items-center justify-center text-white/60">
          <Disc3 className={iconClass} />
        </div>
      )}
    </div>
  );
}
