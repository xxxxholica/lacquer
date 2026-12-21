"use client";

import Link from "next/link";
import { ArrowLeft, Bookmark, BookmarkCheck, ChevronDown } from "lucide-react";
import { UserAvatar } from "@/components/ui/UserAvatar";
import { markSkipShelfIntro } from "@/lib/discIntroState";
import {
  formatDiscHref,
  formatDiscProfileHref,
  formatProfileModalPath,
  formatProfilePath,
  formatProfileQrPath,
  formatQrHref,
  formatSharedDiscPath,
  formatSharedDiscProfilePath,
  formatSharedQrPath,
  type DiscRouteRef,
} from "@/lib/handle";

type HeaderView = "cd" | "qr";

interface HeaderBarProps {
  username: string;
  avatarUrl?: string;
  /** Viewing someone else's disc */
  readOnly: boolean;
  activeView: HeaderView;
  /** Explicit route target for CD / QR / profile links */
  routeRef?: DiscRouteRef;
  /** Optional encoded payload when viewing a shared portable disc */
  sharedPayload?: string;
  /** Save / unsave control for shared or saved external discs */
  isSaved?: boolean;
  onToggleSave?: () => void;
  saveStatusMessage?: string;
  /** When omitted, the profile trigger navigates to the CD view and opens it there */
  onOpenProfile?: () => void;
  isProfileOpen?: boolean;
}

export function HeaderBar({
  username,
  avatarUrl,
  readOnly,
  activeView,
  routeRef,
  sharedPayload,
  isSaved = false,
  onToggleSave,
  saveStatusMessage = "",
  onOpenProfile,
  isProfileOpen = false,
}: HeaderBarProps) {
  const cdPath = routeRef
    ? formatDiscHref(routeRef)
    : sharedPayload
      ? formatSharedDiscPath(sharedPayload)
      : formatProfilePath(username);
  const qrPath = routeRef
    ? formatQrHref(routeRef)
    : sharedPayload
      ? formatSharedQrPath(sharedPayload)
      : formatProfileQrPath(username);
  const profileLinkHref = routeRef
    ? formatDiscProfileHref(routeRef)
    : sharedPayload
      ? formatSharedDiscProfilePath(sharedPayload)
      : formatProfileModalPath(username);

  const triggerClass = `group h-7 px-1.5 border border-[#111111] inline-flex items-center gap-1.5 min-w-0 max-w-full overflow-hidden text-left cursor-pointer transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#111111] ${
    isProfileOpen
      ? "bg-[#111111] text-white"
      : "bg-white text-[#111111] hover:bg-[#F5F5F5]"
  }`;

  const triggerContent = (
    <>
      <UserAvatar
        username={username}
        avatarUrl={avatarUrl}
        sizeClass="w-4 h-4 sm:w-5 sm:h-5"
        decorative={true}
      />
      <span className="font-mono text-xs font-bold tracking-wider truncate min-w-0">
        @{username}
      </span>
      <ChevronDown
        aria-hidden="true"
        className={`w-3 h-3 sm:w-3.5 sm:h-3.5 shrink-0 transition-transform ${
          isProfileOpen
            ? "rotate-180 text-white/80"
            : "text-[#666666] group-hover:text-[#111111]"
        }`}
      />
    </>
  );

  const profileLabel = readOnly
    ? `@${username} のCD情報を開く`
    : `@${username} のCD情報・装丁を開く`;

  return (
    <header className="h-11 px-3 lg:px-4 bg-white border-b border-[#111111] flex items-center justify-between gap-2 relative shrink-0 z-40">
      {/* Left: Square Back Trigger + Profile Trigger (@user) */}
      <div className="flex items-center gap-2 min-w-0 flex-1 overflow-hidden">
        <Link
          href="/shelf"
          onClick={markSkipShelfIntro}
          aria-label="CD棚へ戻る"
          title="CD棚へ戻る"
          className="w-7 h-7 aspect-square shrink-0 border border-[#111111] bg-white hover:bg-[#111111] text-[#111111] hover:text-white inline-flex items-center justify-center transition-colors active:scale-[0.96] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#111111]"
        >
          <ArrowLeft className="w-3.5 h-3.5" aria-hidden="true" />
        </Link>
        <h1 className="min-w-0 flex items-center overflow-hidden">
          {onOpenProfile ? (
            <button
              type="button"
              onClick={onOpenProfile}
              aria-haspopup="dialog"
              aria-expanded={isProfileOpen}
              aria-label={profileLabel}
              className={triggerClass}
            >
              {triggerContent}
            </button>
          ) : (
            <Link
              href={profileLinkHref}
              aria-label={profileLabel}
              className={triggerClass}
            >
              {triggerContent}
            </Link>
          )}
        </h1>
      </div>

      {/* Right: Optional Save to SAVED + CD / QR view switch */}
      <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
        {onToggleSave ? (
          <>
            <button
              type="button"
              onClick={onToggleSave}
              aria-label={
                isSaved
                  ? "保存済み・SAVEDから外す"
                  : "このCDをSAVEDに保存"
              }
              title={
                isSaved
                  ? "SAVEDから外す"
                  : "このCDをSAVEDにローカル保存"
              }
              className={`w-7 h-7 aspect-square shrink-0 border border-[#111111] inline-flex items-center justify-center cursor-pointer transition-colors active:scale-[0.96] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#111111] ${
                isSaved
                  ? "bg-[#111111] text-white hover:bg-[#333333]"
                  : "bg-white text-[#111111] hover:bg-[#F0F0F0]"
              }`}
            >
              {isSaved ? (
                <BookmarkCheck className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              ) : (
                <Bookmark className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              )}
            </button>
            <span role="status" aria-live="polite" className="sr-only">
              {saveStatusMessage}
            </span>
          </>
        ) : null}

        <nav
          aria-label="表示切り替え"
          className="inline-flex items-center shrink-0 font-mono text-[11px] font-bold tracking-wide"
        >
          {(
            [
              { view: "cd", href: cdPath, label: "CD", aria: "CDの系譜マップを表示" },
              { view: "qr", href: qrPath, label: "QR", aria: "共有QRカードを表示" },
            ] as const
          ).map(({ view, href, label, aria }, i) => {
            const active = activeView === view;
            return (
              <Link
                key={view}
                href={href}
                aria-label={aria}
                aria-current={active ? "page" : undefined}
                className={`w-7 h-7 aspect-square shrink-0 border border-[#111111] inline-flex items-center justify-center leading-none transition-colors focus-visible:relative focus-visible:z-10 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-[#111111] ${
                  i > 0 ? "-ml-px" : ""
                } ${
                  active
                    ? "bg-[#111111] text-white"
                    : "bg-white text-[#111111] hover:bg-[#F0F0F0]"
                }`}
              >
                {label}
              </Link>
            );
          })}
        </nav>
      </div>
    </header>
  );
}
