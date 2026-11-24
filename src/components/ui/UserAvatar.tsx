"use client";

import { useState } from "react";
import {
  isAvatarPresetValue,
  sanitizeAvatarUrl,
  type AvatarPresetId,
} from "@/lib/urlSafety";

interface UserAvatarProps {
  username: string;
  avatarUrl?: string;
  sizeClass?: string;
  className?: string;
  monogramClassName?: string;
  decorative?: boolean;
  priority?: boolean;
}

function PresetGlyph({ id }: { id: AvatarPresetId }) {
  switch (id) {
    case "vinyl":
      return (
        <svg aria-hidden="true" viewBox="0 0 40 40" className="w-full h-full">
          <rect width="40" height="40" fill="#111111" />
          <circle cx="20" cy="20" r="15" fill="none" stroke="#FFFFFF" strokeWidth="1" strokeOpacity="0.65" />
          <circle cx="20" cy="20" r="10.5" fill="none" stroke="#FFFFFF" strokeWidth="1" strokeOpacity="0.45" />
          <circle cx="20" cy="20" r="5" fill="#FFFFFF" />
          <circle cx="20" cy="20" r="1.6" fill="#111111" />
        </svg>
      );
    case "wave":
      return (
        <svg aria-hidden="true" viewBox="0 0 40 40" className="w-full h-full">
          <rect width="40" height="40" fill="#FFFFFF" />
          <path d="M2 13 Q11 6 20 13 T38 13" fill="none" stroke="#111111" strokeWidth="1.8" />
          <path d="M2 20 Q11 13 20 20 T38 20" fill="none" stroke="#111111" strokeWidth="1.8" />
          <path d="M2 27 Q11 20 20 27 T38 27" fill="none" stroke="#111111" strokeWidth="1.8" />
        </svg>
      );
    case "grid":
      return (
        <svg aria-hidden="true" viewBox="0 0 40 40" className="w-full h-full">
          <rect width="40" height="40" fill="#FAFAFA" />
          <path
            d="M10 0 V40 M20 0 V40 M30 0 V40 M0 10 H40 M0 20 H40 M0 30 H40"
            stroke="#111111"
            strokeWidth="1"
            strokeOpacity="0.3"
          />
          <rect x="10" y="10" width="10" height="10" fill="#111111" />
          <rect x="20" y="20" width="10" height="10" fill="#111111" />
        </svg>
      );
    case "prism":
      return (
        <svg aria-hidden="true" viewBox="0 0 40 40" className="w-full h-full">
          <rect width="40" height="40" fill="#111111" />
          <polygon points="20,6 34,32 6,32" fill="none" stroke="#FFFFFF" strokeWidth="1.8" />
          <polygon points="20,14 27,28 13,28" fill="#FFFFFF" />
        </svg>
      );
    case "needle":
      return (
        <svg aria-hidden="true" viewBox="0 0 40 40" className="w-full h-full">
          <rect width="40" height="40" fill="#FFFFFF" />
          <circle cx="14" cy="26" r="10" fill="none" stroke="#111111" strokeWidth="1.5" />
          <circle cx="14" cy="26" r="2.2" fill="#111111" />
          <line x1="31" y1="7" x2="22" y2="23" stroke="#111111" strokeWidth="2.2" />
          <circle cx="31" cy="7" r="2.5" fill="#111111" />
        </svg>
      );
    case "ring":
      return (
        <svg aria-hidden="true" viewBox="0 0 40 40" className="w-full h-full">
          <rect width="40" height="40" fill="#111111" />
          <rect x="7" y="7" width="26" height="26" fill="none" stroke="#FFFFFF" strokeWidth="1.5" />
          <circle cx="20" cy="20" r="8" fill="none" stroke="#FFFFFF" strokeWidth="1.8" />
          <rect x="18" y="18" width="4" height="4" fill="#FFFFFF" />
        </svg>
      );
  }
}

function getMonogram(username: string): string {
  const cleaned = username.replace(/[^A-Za-z0-9]/g, "").toUpperCase();
  if (cleaned.length >= 2) return cleaned.slice(0, 2);
  if (cleaned.length === 1) return cleaned;
  return "LQ";
}

export function UserAvatar({
  username,
  avatarUrl,
  sizeClass = "w-9 h-9",
  className = "",
  monogramClassName = "",
  decorative = false,
  priority = false,
}: UserAvatarProps) {
  const [failedSrc, setFailedSrc] = useState<string | null>(null);

  const safeUrl = sanitizeAvatarUrl(avatarUrl);
  const monogram = getMonogram(username);

  return (
    <span
      className={`inline-flex items-center justify-center border border-[#111111] bg-white text-[#111111] overflow-hidden shrink-0 select-none ${sizeClass} ${className}`}
    >
      {safeUrl && isAvatarPresetValue(safeUrl) ? (
        <PresetGlyph id={safeUrl.slice(7) as AvatarPresetId} />
      ) : safeUrl && failedSrc !== safeUrl ? (
        <img
          src={safeUrl}
          alt={decorative ? "" : `@${username} のアイコン`}
          fetchPriority={priority ? "high" : undefined}
          loading={priority ? undefined : "lazy"}
          decoding="async"
          referrerPolicy="no-referrer"
          onError={() => setFailedSrc(safeUrl)}
          className="w-full h-full object-cover"
        />
      ) : (
        <span
          aria-hidden={decorative ? "true" : undefined}
          className={`w-full h-full flex items-center justify-center bg-[#111111] text-white font-mono font-bold tracking-wider ${
            monogramClassName || "text-[10px]"
          }`.trim()}
        >
          {monogram}
        </span>
      )}
    </span>
  );
}
