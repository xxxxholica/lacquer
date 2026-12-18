"use client";

import Link from "next/link";
import { Bookmark, BookmarkCheck } from "lucide-react";
import { UserAvatar } from "@/components/ui/UserAvatar";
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
  bio?: string;
  /** Viewing someone else's disc (no "write a disc note" prompt) */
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
  bio,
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

  const bioText = bio?.trim();
  const bioLine = bioText || (readOnly ? "" : "この盤のコメントを書く");

  const triggerClass = `group px-1.5 py-0.5 border inline-flex items-center gap-1.5 min-w-0 max-w-full text-left transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#111111] ${
    isProfileOpen
      ? "border-[#111111] bg-[#111111] text-white"
      : "border-transparent hover:border-[#111111] bg-white text-[#111111]"
  }`;

  const triggerContent = (
    <>
      <UserAvatar
        username={username}
        avatarUrl={avatarUrl}
        sizeClass="w-5 h-5"
        decorative={true}
      />
      <span className="font-mono text-xs font-bold tracking-wider whitespace-nowrap shrink-0">
        @{username}
      </span>
      {bioLine ? (
        <span
          className={`hidden md:block min-w-0 truncate text-[11px] ${
            isProfileOpen
              ? "text-white/75"
              : bioText
                ? "text-[#666666]"
                : "text-[#999999]"
          }`}
        >
          <span aria-hidden="true" className="mr-1.5">
            —
          </span>
          {bioLine}
        </span>
      ) : null}
    </>
  );

  const profileLabel = readOnly
    ? `@${username} のプロフィールを開く`
    : `@${username} のプロフィール・設定を開く`;

  return (
    <header className="h-11 px-3 lg:px-4 bg-white border-b border-[#111111] flex items-center justify-between gap-2.5 relative shrink-0 z-40">
      {/* Left: Brand + Profile trigger (@user — bio) */}
      <div className="flex items-center gap-2 min-w-0 flex-1">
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
          {onOpenProfile ? (
            <button
              type="button"
              onClick={onOpenProfile}
              aria-haspopup="dialog"
              aria-expanded={isProfileOpen}
              aria-label={profileLabel}
              title={bioText || undefined}
              className={triggerClass}
            >
              {triggerContent}
            </button>
          ) : (
            <Link
              href={profileLinkHref}
              aria-label={profileLabel}
              title={bioText || undefined}
              className={triggerClass}
            >
              {triggerContent}
            </Link>
          )}
        </h1>
      </div>

      {/* Right: Optional Save to SAVED + CD / QR view switch */}
      <div className="flex items-center gap-2 shrink-0">
        {onToggleSave ? (
          <>
            <button
              type="button"
              onClick={onToggleSave}
              title={
                isSaved
                  ? "SAVEDに保存済み（クリックで外す）"
                  : "このCDをSAVEDにローカル保存"
              }
              className={`h-7 min-w-7 px-2 border border-[#111111] inline-flex items-center justify-center gap-1.5 text-[11px] font-bold tracking-wider whitespace-nowrap transition-colors active:scale-[0.96] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#111111] ${
                isSaved
                  ? "bg-[#111111] text-white hover:bg-[#333333]"
                  : "bg-white text-[#111111] hover:bg-[#111111] hover:text-white"
              }`}
            >
              {isSaved ? (
                <BookmarkCheck className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              ) : (
                <Bookmark className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              )}
              <span>{isSaved ? "保存済み" : "保存"}</span>
            </button>
            <span role="status" aria-live="polite" className="sr-only">
              {saveStatusMessage}
            </span>
          </>
        ) : null}

        <nav
          aria-label="表示切り替え"
          className="inline-flex items-stretch border border-[#111111] shrink-0 font-mono text-[11px] font-bold tracking-wider"
        >
          {(
            [
              { view: "cd", href: cdPath, label: "CD", aria: "系譜マップ（CD）を表示" },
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
                className={`px-2.5 h-7 inline-flex items-center justify-center transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-[#111111] ${
                  i > 0 ? "border-l border-[#111111]" : ""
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
