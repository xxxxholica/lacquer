"use client";

import Link from "next/link";
import { Share2 } from "lucide-react";
import { UserAvatar } from "@/components/ui/UserAvatar";
import { DEFAULT_MY_USERNAME } from "@/constants/catalogDiscs";
import { MAX_DISC_GROOVES } from "@/constants/presets";
import { formatProfilePath } from "@/lib/handle";
import { useDiscStore } from "@/store/useDiscStore";

interface HeaderBarProps {
  onOpenShareModal: () => void;
  readOnly?: boolean;
  myUsername?: string;
  hasOwnDisc?: boolean;
}

export function HeaderBar({
  onOpenShareModal,
  readOnly = false,
  myUsername,
  hasOwnDisc = true,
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
        <UserAvatar
          username={disc.username}
          avatarUrl={disc.avatarUrl}
          sizeClass="w-5 h-5"
          decorative={true}
        />
        <h1 className="font-mono text-xs font-bold tracking-wider text-[#111111] whitespace-nowrap truncate">
          @{disc.username}
        </h1>
        {readOnly ? (
          <span className="hidden sm:inline-block px-1.5 py-0.5 border border-[#111111] bg-[#FAFAFA] font-mono text-[9px] tracking-widest text-[#666666] uppercase shrink-0">
            VIEW
          </span>
        ) : null}
      </div>

      {/* Right: Studio Shortcut (when readOnly), Track Counter, Share Icon */}
      <div className="flex items-center gap-2 shrink-0">
        {readOnly ? (
          <Link
            href={formatProfilePath(
              hasOwnDisc && myUsername ? myUsername : DEFAULT_MY_USERNAME
            )}
            className="px-2 py-1 border border-[#111111] bg-[#111111] text-white hover:bg-[#333333] font-mono text-[10px] tracking-wider whitespace-nowrap transition-colors"
          >
            {hasOwnDisc ? "自分の原盤" : "新規作成"}
          </Link>
        ) : null}

        <span className="font-mono text-[11px] tracking-wider text-[#666666] tabular-nums">
          <span className="text-[#111111] font-semibold">{countFormatted}</span>
          /{MAX_DISC_GROOVES}
        </span>

        <button
          type="button"
          onClick={onOpenShareModal}
          aria-label={readOnly ? "共有とコピー" : "原盤の設定と共有"}
          title={readOnly ? "共有・フォーク" : "設定・共有"}
          className="w-7 h-7 border border-[#111111] bg-white hover:bg-[#111111] hover:text-white inline-flex items-center justify-center transition-colors"
        >
          <Share2 className="w-3.5 h-3.5" />
        </button>
      </div>
    </header>
  );
}
