"use client";

import { useId, useMemo, useRef, useState, useSyncExternalStore } from "react";
import Link from "next/link";
import { ChevronDown, Disc3, Plus, QrCode, Settings } from "lucide-react";
import { UserAvatar } from "@/components/ui/UserAvatar";
import {
  formatCreatedDiscPath,
  formatCreatedQrPath,
  formatNewDiscPath,
} from "@/lib/handle";
import {
  getMyDiscStorageSnapshot,
  localStorageDiscRepository,
  MAX_CREATED_DISCS,
  subscribeToMyDiscStorage,
} from "@/lib/repository/discRepository";
import type { CatalogDiscEntry } from "@/types/lacquer";

interface AccountMenuProps {
  /** Open the latest created disc's profile modal in the current screen */
  onOpenProfile: (entry: CatalogDiscEntry) => void;
}

const ITEM_CLASS =
  "w-full text-left flex items-center gap-2 px-2.5 py-2.5 text-[11px] font-bold whitespace-nowrap tracking-wider hover:bg-[#111111] hover:text-white focus-visible:bg-[#111111] focus-visible:text-white focus-visible:outline-none transition-colors";

export function AccountMenu({ onOpenProfile }: AccountMenuProps) {
  const menuId = useId();
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const menuRef = useRef<HTMLElement | null>(null);
  const [menuOpen, setMenuOpen] = useState(false);
  const [menuWidth, setMenuWidth] = useState<number | undefined>(undefined);

  const storageSnapshot = useSyncExternalStore(
    subscribeToMyDiscStorage,
    getMyDiscStorageSnapshot,
    () => null
  );

  const createdDiscs = useMemo(() => {
    if (storageSnapshot === null) return [];
    void storageSnapshot;
    return localStorageDiscRepository.listCreatedDiscs();
  }, [storageSnapshot]);

  const primaryEntry = createdDiscs[0] ?? null;

  if (!primaryEntry) {
    return (
      <Link
        href={formatNewDiscPath()}
        className="inline-flex items-center justify-center gap-1.5 px-2.5 py-1 border border-[#111111] bg-[#111111] text-white hover:bg-[#333333] transition-colors font-mono text-[11px] font-bold tracking-wider shrink-0"
      >
        <Plus className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
        <span>新規作成</span>
      </Link>
    );
  }

  const myUsername = primaryEntry.disc.username;
  const canCreateMore = createdDiscs.length < MAX_CREATED_DISCS;

  return (
    <div className="relative shrink-0">
      <button
        type="button"
        ref={triggerRef}
        popoverTarget={menuId}
        aria-expanded={menuOpen}
        aria-label={`@${myUsername} のメニュー`}
        className={`inline-flex items-center gap-2 px-2.5 py-1 border border-[#111111] transition-colors font-mono text-[11px] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#111111] ${
          menuOpen
            ? "bg-[#111111] text-white"
            : "bg-white hover:bg-[#111111] hover:text-white"
        }`}
      >
        <UserAvatar
          username={myUsername}
          avatarUrl={primaryEntry.disc.avatarUrl}
          sizeClass="w-4 h-4"
          decorative={true}
        />
        <span className="min-w-0 truncate text-left">@{myUsername}</span>
        <ChevronDown
          aria-hidden="true"
          className={`w-3 h-3 shrink-0 transition-transform ${menuOpen ? "rotate-180" : ""}`}
        />
      </button>
      <nav
        ref={menuRef}
        id={menuId}
        popover="auto"
        aria-label="アカウントメニュー"
        onToggle={(e) => {
          const isOpen = (e.nativeEvent as ToggleEvent).newState === "open";
          if (isOpen) {
            setMenuWidth(triggerRef.current?.offsetWidth);
          }
          setMenuOpen(isOpen);
        }}
        style={{ width: menuWidth }}
        className="lacquer-account-menu fixed m-0 top-12 right-3 lg:right-4 left-auto bottom-auto min-w-max p-0 bg-white border border-[#111111] shadow-[3px_3px_0px_#111111] text-[#111111]"
      >
        <ul className="flex flex-col py-1">
          {canCreateMore ? (
            <li>
              <Link href={formatNewDiscPath()} className={ITEM_CLASS}>
                <Plus aria-hidden="true" className="w-3.5 h-3.5 shrink-0" />
                <span>新規作成</span>
              </Link>
            </li>
          ) : null}
          <li>
            <Link
              href={formatCreatedDiscPath(primaryEntry.id)}
              className={ITEM_CLASS}
            >
              <Disc3 aria-hidden="true" className="w-3.5 h-3.5 shrink-0" />
              <span>{createdDiscs.length > 1 ? "最新のCDを開く" : "CDを開く"}</span>
            </Link>
          </li>
          <li>
            <button
              type="button"
              aria-haspopup="dialog"
              onClick={() => {
                if (typeof menuRef.current?.hidePopover === "function") {
                  menuRef.current.hidePopover();
                }
                onOpenProfile({
                  id: primaryEntry.id,
                  kind: "created",
                  disc: primaryEntry.disc,
                  isOwner: true,
                  isCurated: false,
                });
              }}
              className={ITEM_CLASS}
            >
              <Settings aria-hidden="true" className="w-3.5 h-3.5 shrink-0" />
              <span>プロフィール</span>
            </button>
          </li>
          <li>
            <Link
              href={formatCreatedQrPath(primaryEntry.id)}
              className={ITEM_CLASS}
            >
              <QrCode aria-hidden="true" className="w-3.5 h-3.5 shrink-0" />
              <span>QRカード</span>
            </Link>
          </li>
        </ul>
      </nav>
    </div>
  );
}
