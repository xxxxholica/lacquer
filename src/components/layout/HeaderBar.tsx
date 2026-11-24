"use client";

import Link from "next/link";
import { UserAvatar } from "@/components/ui/UserAvatar";
import { MAX_DISC_GROOVES } from "@/constants/presets";
import { useDiscStore } from "@/store/useDiscStore";

interface HeaderBarProps {
  onSelectProfile?: () => void;
  isProfileOpen?: boolean;
}

export function HeaderBar({
  onSelectProfile,
  isProfileOpen = false,
}: HeaderBarProps) {
  const disc = useDiscStore((s) => s.disc);

  const count = disc.nodes.length;
  const countFormatted = String(count).padStart(2, "0");

  return (
    <header className="h-11 px-3 lg:px-4 bg-white border-b border-[#111111] flex items-center justify-between gap-2.5 shrink-0 z-30">
      {/* Left: Brand Link + User Avatar & Handle */}
      <div className="flex items-center gap-2 min-w-0">
        <Link
          href="/"
          className="font-mono text-xs font-bold tracking-wider text-[#111111] hover:underline whitespace-nowrap shrink-0"
        >
          LACQUER
        </Link>
        <span aria-hidden="true" className="font-mono text-xs text-[#888888] shrink-0">
          /
        </span>
        <h1 className="min-w-0 flex items-center">
          {onSelectProfile ? (
            <button
              type="button"
              onClick={onSelectProfile}
              aria-haspopup="dialog"
              aria-expanded={isProfileOpen}
              className={`px-1.5 py-0.5 border inline-flex items-center gap-1.5 min-w-0 font-mono text-xs font-bold tracking-wider cursor-pointer transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#111111] ${
                isProfileOpen
                  ? "border-[#111111] bg-[#111111] text-white"
                  : "border-transparent hover:border-[#111111] bg-white text-[#111111]"
              }`}
            >
              <UserAvatar
                username={disc.username}
                avatarUrl={disc.avatarUrl}
                sizeClass="w-5 h-5"
                decorative={true}
              />
              <span className="whitespace-nowrap truncate">@{disc.username}</span>
            </button>
          ) : (
            <span className="inline-flex items-center gap-1.5 min-w-0 font-mono text-xs font-bold tracking-wider text-[#111111]">
              <UserAvatar
                username={disc.username}
                avatarUrl={disc.avatarUrl}
                sizeClass="w-5 h-5"
                decorative={true}
              />
              <span className="whitespace-nowrap truncate">@{disc.username}</span>
            </span>
          )}
        </h1>
      </div>

      {/* Right: Track Counter */}
      <div className="flex items-center gap-2 shrink-0">
        <span className="font-mono text-[11px] tracking-wider text-[#666666] tabular-nums">
          <span className="text-[#111111] font-semibold">{countFormatted}</span>
          /{MAX_DISC_GROOVES}
        </span>
      </div>
    </header>
  );
}
