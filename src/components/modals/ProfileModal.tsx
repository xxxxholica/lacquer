"use client";

import {
  useEffect,
  useId,
  useRef,
  useState,
  type ReactNode,
  type RefObject,
} from "react";
import Link from "next/link";
import {
  AlertCircle,
  Bookmark,
  BookmarkCheck,
  Check,
  Disc3,
  GitFork,
  Link2,
  Pencil,
  QrCode,
  X,
} from "lucide-react";
import {
  CdCoverArtwork,
  extractDiscArtworks,
} from "@/components/gallery/CdCoverArtwork";
import { ModalDialog } from "@/components/modals/ModalDialog";
import { UserAvatar } from "@/components/ui/UserAvatar";
import { MAX_DISC_GROOVES } from "@/constants/presets";
import {
  formatDiscSpineCountLabel,
  getNodesForPlate,
  getUsedDiscPlateIndices,
} from "@/lib/discPlates";
import {
  CASE_COLOR_IDS,
  CASE_COLOR_SPECS,
  COVER_STYLE_IDS,
  COVER_STYLE_SPECS,
  resolveCaseColor,
  resolveCoverStyle,
  type CaseColorId,
  type CoverStyleId,
} from "@/lib/discTheme";
import { getFeaturedTrack } from "@/lib/featuredTrack";
import {
  formatDiscHref,
  formatProfilePath,
  formatProfileQrPath,
  formatQrHref,
  formatSharedDiscPath,
  formatSharedQrPath,
  normalizeUsernameHandle,
  type DiscRouteRef,
} from "@/lib/handle";
import { encodePortableDiscPayload, toPortableDisc } from "@/lib/portableDisc";
import { createShortShareUrl } from "@/lib/shareApi";
import { sanitizeHttpsUrl } from "@/lib/urlSafety";
import { getYoutubeSquareCropClass } from "@/lib/youtube";
import { useDiscStore } from "@/store/useDiscStore";
import type { LacquerDisc } from "@/types/lacquer";
import { usePlayerStore } from "@/store/usePlayerStore";

interface ProfileModalProps {
  open: boolean;
  onClose: () => void;
  readOnly?: boolean;
  onSelectTrack: (nodeId: string) => void;
  onForkDisc?: () => void;
  onUsernameChanged?: (nextUsername: string) => void;
  /** Explicit route target for Open / QR links */
  routeRef?: DiscRouteRef;
  /** Save / unsave control for shared or saved external discs */
  isSaved?: boolean;
  onToggleSave?: () => void;
  /** Show this disc (view-only) instead of the editor store disc, e.g. on the home gallery */
  discOverride?: LacquerDisc;
  /** Optional encoded payload when viewing a shared portable disc */
  sharedPayload?: string;
  /** Show the black "開く" link to the CD page (used outside the CD view) */
  showOpenLink?: boolean;
}

const SLOT_INDICES = Array.from({ length: MAX_DISC_GROOVES }, (_, idx) => idx);
const HOLD_ACTION_MS = 900;

interface HoldActionButtonProps {
  icon: ReactNode;
  label: string;
  ariaLabel: string;
  title: string;
  durationMs?: number;
  onConfirm: () => void;
  onShortCancel?: () => void;
}

/** Width-stable press-and-hold confirmation button with progress fill. */
function HoldActionButton({
  icon,
  label,
  ariaLabel,
  title,
  durationMs = HOLD_ACTION_MS,
  onConfirm,
  onShortCancel,
}: HoldActionButtonProps) {
  const [isHolding, setIsHolding] = useState(false);
  const holdTimerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (holdTimerRef.current !== null) {
        window.clearTimeout(holdTimerRef.current);
      }
    };
  }, []);

  const cancelHold = (notifyShort = false) => {
    const wasPending = holdTimerRef.current !== null;
    if (holdTimerRef.current !== null) {
      window.clearTimeout(holdTimerRef.current);
      holdTimerRef.current = null;
    }
    setIsHolding(false);
    if (notifyShort && wasPending) {
      onShortCancel?.();
    }
  };

  const startHold = () => {
    if (holdTimerRef.current !== null) {
      window.clearTimeout(holdTimerRef.current);
    }
    setIsHolding(true);
    holdTimerRef.current = window.setTimeout(() => {
      holdTimerRef.current = null;
      setIsHolding(false);
      onConfirm();
    }, durationMs);
  };

  return (
    <button
      type="button"
      aria-label={ariaLabel}
      title={title}
      onPointerDown={(e) => {
        if (e.button !== 0) return;
        startHold();
      }}
      onPointerUp={() => cancelHold(true)}
      onPointerLeave={() => cancelHold(false)}
      onPointerCancel={() => cancelHold(false)}
      onKeyDown={(e) => {
        if ((e.key === "Enter" || e.key === " ") && !e.repeat) {
          e.preventDefault();
          startHold();
        }
      }}
      onKeyUp={(e) => {
        if (e.key === "Enter" || e.key === " ") {
          cancelHold(true);
        }
      }}
      onBlur={() => cancelHold(false)}
      onContextMenu={(e) => e.preventDefault()}
      className="relative isolate overflow-hidden touch-none select-none h-7 px-1.5 sm:px-2.5 border border-[#111111] bg-white hover:bg-[#F5F5F5] text-[10px] sm:text-[11px] font-medium tracking-wider whitespace-nowrap shrink-0 inline-flex items-center justify-center transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#111111]"
    >
      <span
        aria-hidden="true"
        className="absolute inset-0 bg-[#111111] origin-left pointer-events-none"
        style={{
          transform: isHolding ? "scaleX(1)" : "scaleX(0)",
          transition: isHolding
            ? `transform ${durationMs}ms linear`
            : "transform 150ms ease-out",
        }}
      />
      <span className="relative z-10 inline-flex items-center justify-center gap-1 sm:gap-1.5 text-white mix-blend-difference pointer-events-none">
        {icon}
        <span>{label}</span>
      </span>
    </button>
  );
}

function SelectedTileBadge() {
  return (
    <span className="absolute bottom-1 right-1 z-30 w-4 h-4 bg-[#111111] text-white border border-white flex items-center justify-center pointer-events-none">
      <Check className="w-2.5 h-2.5" />
    </span>
  );
}

function ProfileModalContent({
  readOnly,
  onSelectTrack,
  onForkDisc,
  onUsernameChanged,
  onBeforeNavigate,
  onRequestClose,
  commitBeforeCloseRef,
  routeRef,
  isSaved = false,
  onToggleSave,
  discOverride,
  sharedPayload,
  showOpenLink,
}: Omit<ProfileModalProps, "open" | "onClose"> & {
  onBeforeNavigate: () => void;
  onRequestClose: () => void;
  commitBeforeCloseRef: RefObject<(() => void) | null>;
}) {
  const storeDisc = useDiscStore((s) => s.disc);
  const storeSelectedNodeId = useDiscStore((s) => s.selectedNodeId);
  const disc = discOverride ?? storeDisc;
  const selectedNodeId = discOverride ? null : storeSelectedNodeId;
  const updateDiscMeta = useDiscStore((s) => s.updateDiscMeta);
  const setFeaturedTrack = useDiscStore((s) => s.setFeaturedTrack);

  const storePlayingNodeId = usePlayerStore((s) => s.playingNodeId);
  const storeIsPlaying = usePlayerStore((s) => s.isPlaying);
  const playingNodeId = discOverride ? null : storePlayingNodeId;
  const isPlaying = discOverride ? false : storeIsPlaying;

  const [activeTab, setActiveTab] = useState<"track" | "design">("track");
  const [isEditingUsername, setIsEditingUsername] = useState(false);
  const [urlCopied, setUrlCopied] = useState(false);
  const [copyError, setCopyError] = useState<string | null>(null);
  const [forkHint, setForkHint] = useState(false);
  const copyTimerRef = useRef<number | null>(null);
  const forkHintTimerRef = useRef<number | null>(null);
  const cancelUsernameEditRef = useRef(false);

  const [draftUsername, setDraftUsername] = useState(disc.username);
  const [metaError, setMetaError] = useState<string | null>(null);

  const usernameInputRef = useRef<HTMLInputElement | null>(null);
  const usernameId = useId();
  const tabBaseId = useId();

  useEffect(() => {
    return () => {
      if (copyTimerRef.current !== null) {
        window.clearTimeout(copyTimerRef.current);
      }
      if (forkHintTimerRef.current !== null) {
        window.clearTimeout(forkHintTimerRef.current);
      }
    };
  }, []);

  const showForkHoldHint = () => {
    setForkHint(true);
    if (forkHintTimerRef.current !== null) {
      window.clearTimeout(forkHintTimerRef.current);
    }
    forkHintTimerRef.current = window.setTimeout(() => {
      forkHintTimerRef.current = null;
      setForkHint(false);
    }, 3500);
  };

  useEffect(() => {
    if (isEditingUsername) {
      usernameInputRef.current?.focus();
      usernameInputRef.current?.select();
    }
  }, [isEditingUsername]);

  useEffect(() => {
    commitBeforeCloseRef.current = () => {
      if (readOnly || !isEditingUsername) return;
      if (draftUsername === disc.username) return;
      const result = updateDiscMeta({
        username: draftUsername,
        avatarUrl: disc.avatarUrl,
      });
      if (
        result.ok &&
        result.username &&
        result.username.toLowerCase() !== disc.username.toLowerCase()
      ) {
        onUsernameChanged?.(result.username);
      }
    };
    return () => {
      commitBeforeCloseRef.current = null;
    };
  }, [
    commitBeforeCloseRef,
    disc.avatarUrl,
    disc.username,
    draftUsername,
    isEditingUsername,
    onUsernameChanged,
    readOnly,
    updateDiscMeta,
  ]);

  const featuredTrack = getFeaturedTrack(disc);

  const openHref = routeRef
    ? formatDiscHref(routeRef)
    : sharedPayload
      ? formatSharedDiscPath(sharedPayload)
      : formatProfilePath(disc.username);
  const qrHref = routeRef
    ? formatQrHref(routeRef)
    : sharedPayload
      ? formatSharedQrPath(sharedPayload)
      : formatProfileQrPath(disc.username);
  const previewUsername =
    normalizeUsernameHandle(draftUsername) || disc.username;

  const handleCopyUrl = async () => {
    setCopyError(null);
    try {
      const portable = toPortableDisc(disc);
      let shareUrl: string;
      try {
        const shortRecord = await createShortShareUrl(portable);
        shareUrl = shortRecord.url;
      } catch {
        const payload =
          sharedPayload ?? (await encodePortableDiscPayload(portable));
        shareUrl = `${window.location.origin}${formatSharedDiscPath(payload)}`;
      }
      await navigator.clipboard.writeText(shareUrl);
      if (copyTimerRef.current !== null) {
        window.clearTimeout(copyTimerRef.current);
      }
      setUrlCopied(true);
      copyTimerRef.current = window.setTimeout(() => {
        copyTimerRef.current = null;
        setUrlCopied(false);
      }, 2000);
    } catch {
      setCopyError("共有URLのコピーに失敗しました。");
    }
  };

  const commitUsernameIfChanged = (focusOnError = true): boolean => {
    if (draftUsername === disc.username) {
      setMetaError(null);
      return true;
    }

    const previousUsername = disc.username;
    const result = updateDiscMeta({
      username: draftUsername,
      avatarUrl: disc.avatarUrl,
    });

    if (!result.ok) {
      setMetaError(result.error ?? "ユーザー名の保存に失敗しました。");
      if (focusOnError) {
        usernameInputRef.current?.focus();
      }
      return false;
    }

    setMetaError(null);
    if (result.username) {
      setDraftUsername(result.username);
    }
    if (
      result.username &&
      result.username.toLowerCase() !== previousUsername.toLowerCase()
    ) {
      onUsernameChanged?.(result.username);
    }
    return true;
  };

  const handleStartEditUsername = () => {
    if (readOnly) return;
    cancelUsernameEditRef.current = false;
    setDraftUsername(disc.username);
    setMetaError(null);
    setIsEditingUsername(true);
  };

  const handleCancelEditUsername = () => {
    cancelUsernameEditRef.current = true;
    setDraftUsername(disc.username);
    setMetaError(null);
    setIsEditingUsername(false);
  };

  const handleFinishEditUsername = (focusOnError = true) => {
    if (!commitUsernameIfChanged(focusOnError)) return;
    setIsEditingUsername(false);
  };

  const handleSelectTab = (next: "track" | "design") => {
    setActiveTab(next);
  };

  const applyCaseTheme = (patch: {
    caseColor?: CaseColorId;
    coverStyle?: CoverStyleId;
  }) => {
    setMetaError(null);
    updateDiscMeta({
      username: disc.username,
      avatarUrl: disc.avatarUrl,
      ...patch,
    });
  };

  const effectiveTab = readOnly ? "track" : activeTab;
  const activeCaseColor = resolveCaseColor(disc.caseColor);
  const activeCoverStyle = resolveCoverStyle(disc.coverStyle);
  const discArtworks = extractDiscArtworks(
    disc.nodes,
    4,
    disc.featuredNodeId
  );

  const handleSubmitMeta = (e: React.FormEvent) => {
    e.preventDefault();
    handleFinishEditUsername(true);
  };

  return (
    <div>
      {/* Top Profile Band */}
      <div className="p-3 sm:p-3.5 border-b border-[#E5E5E5] bg-white">
        {/* Compact Avatar (64px) aligned 1:1 with Username (28px) + Action Row (28px) */}
        <div className="flex gap-3 sm:gap-3.5 items-start">
          <UserAvatar
            username={
              isEditingUsername && !readOnly ? previewUsername : disc.username
            }
            avatarUrl={disc.avatarUrl}
            sizeClass="w-16 h-16"
            className="shrink-0"
            monogramClassName="text-xl"
            decorative={true}
          />

          <div className="min-w-0 flex-1 min-h-16 flex flex-col justify-between gap-2">
            <div className="h-7 flex items-center justify-between gap-2 min-w-0">
              {isEditingUsername && !readOnly ? (
                <form
                  onSubmit={handleSubmitMeta}
                  className="flex-1 min-w-0 h-7 flex items-center gap-1.5"
                >
                  <label htmlFor={usernameId} className="sr-only">
                    @ユーザー名
                  </label>
                  <div className="flex-1 min-w-0 h-7 flex items-center border border-[#111111] bg-white focus-within:outline focus-within:outline-2 focus-within:outline-[#111111] focus-within:outline-offset-[-1px]">
                    <span
                      aria-hidden="true"
                      className="pl-2 font-mono text-xs font-bold text-[#666666] select-none"
                    >
                      @
                    </span>
                    <input
                      ref={usernameInputRef}
                      id={usernameId}
                      name="username"
                      type="text"
                      maxLength={32}
                      required
                      aria-invalid={metaError ? "true" : undefined}
                      autoComplete="username"
                      autoCorrect="off"
                      autoCapitalize="none"
                      spellCheck={false}
                      value={draftUsername}
                      onChange={(e) => {
                        setDraftUsername(e.target.value);
                        setMetaError(null);
                      }}
                      onKeyDown={(e) => {
                        if (e.key === "Escape") {
                          e.preventDefault();
                          e.stopPropagation();
                          handleCancelEditUsername();
                        }
                      }}
                      onBlur={() => {
                        if (cancelUsernameEditRef.current) {
                          cancelUsernameEditRef.current = false;
                          return;
                        }
                        handleFinishEditUsername(false);
                      }}
                      className="w-full h-full px-1.5 bg-transparent font-mono text-xs leading-tight font-bold text-[#111111] focus:outline-none"
                    />
                  </div>
                  <button
                    type="submit"
                    onMouseDown={(e) => e.preventDefault()}
                    aria-label="ユーザー名を確定"
                    title="確定"
                    className="w-7 h-7 shrink-0 border border-[#111111] bg-[#111111] text-white hover:bg-[#333333] inline-flex items-center justify-center cursor-pointer transition-colors"
                  >
                    <Check className="w-3.5 h-3.5" />
                  </button>
                </form>
              ) : (
                <div className="flex-1 min-w-0 h-7 flex items-center gap-1.5">
                  <h3
                    title={`@${disc.username}`}
                    className="font-mono text-[15px] sm:text-base font-bold text-[#111111] leading-none truncate"
                  >
                    @{disc.username}
                  </h3>
                  {!readOnly ? (
                    <button
                      type="button"
                      onClick={handleStartEditUsername}
                      aria-label="ユーザー名を編集"
                      title="ユーザー名を編集"
                      className="w-6 h-6 shrink-0 border border-transparent hover:border-[#111111] text-[#666666] hover:text-[#111111] hover:bg-[#F5F5F5] inline-flex items-center justify-center cursor-pointer transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[#111111]"
                    >
                      <Pencil className="w-3.5 h-3.5" />
                    </button>
                  ) : null}
                </div>
              )}

              <button
                type="button"
                onClick={onRequestClose}
                aria-label="閉じる"
                className="w-7 h-7 shrink-0 border border-[#111111] bg-white hover:bg-[#111111] text-[#111111] hover:text-white flex items-center justify-center cursor-pointer transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#111111]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-1 sm:gap-1.5">
              {showOpenLink ? (
                <Link
                  href={openHref}
                  onClick={onBeforeNavigate}
                  aria-label={`@${disc.username} の原盤を開く`}
                  className="h-7 px-3 border border-[#111111] bg-[#111111] text-white hover:bg-[#333333] inline-flex items-center justify-center shrink-0 text-[11px] font-bold tracking-wider transition-colors active:scale-[0.95] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#111111]"
                >
                  開く
                </Link>
              ) : null}
              <button
                type="button"
                onClick={handleCopyUrl}
                aria-label={
                  urlCopied
                    ? "共有URLをコピーしました"
                    : `@${disc.username} の共有URLをコピー`
                }
                title={
                  urlCopied
                    ? "共有URLをコピーしました"
                    : "共有URLをコピー"
                }
                className={`w-7 h-7 border border-[#111111] inline-flex items-center justify-center shrink-0 transition-colors active:scale-[0.95] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#111111] ${
                  urlCopied
                    ? "bg-[#111111] text-white"
                    : "bg-white text-[#111111] hover:bg-[#111111] hover:text-white"
                }`}
              >
                {urlCopied ? (
                  <Check className="w-3.5 h-3.5" />
                ) : (
                  <Link2 className="w-3.5 h-3.5" />
                )}
              </button>

              <Link
                href={qrHref}
                onClick={onBeforeNavigate}
                aria-label={`@${disc.username} の共有QRカードを開く`}
                title="共有QRカードとPNG書き出し"
                className="w-7 h-7 border border-[#111111] bg-white text-[#111111] hover:bg-[#111111] hover:text-white inline-flex items-center justify-center shrink-0 transition-colors active:scale-[0.95] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#111111]"
              >
                <QrCode className="w-3.5 h-3.5" />
              </Link>

              {readOnly && onToggleSave ? (
                <button
                  type="button"
                  onClick={onToggleSave}
                  title={
                    isSaved
                      ? "SAVEDから外す"
                      : "このCDをSAVEDにローカル保存"
                  }
                  className={`h-7 px-2 sm:px-2.5 border border-[#111111] text-[10px] sm:text-[11px] font-medium tracking-wider whitespace-nowrap shrink-0 inline-flex items-center justify-center gap-1 sm:gap-1.5 transition-colors active:scale-[0.95] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#111111] ${
                    isSaved
                      ? "bg-[#111111] text-white hover:bg-[#333333]"
                      : "bg-white text-[#111111] hover:bg-[#111111] hover:text-white"
                  }`}
                >
                  {isSaved ? (
                    <BookmarkCheck
                      className="w-3 h-3 sm:w-3.5 sm:h-3.5 shrink-0"
                      aria-hidden="true"
                    />
                  ) : (
                    <Bookmark
                      className="w-3 h-3 sm:w-3.5 sm:h-3.5 shrink-0"
                      aria-hidden="true"
                    />
                  )}
                  <span>{isSaved ? "保存済み" : "保存"}</span>
                </button>
              ) : null}

              {readOnly && onForkDisc ? (
                <HoldActionButton
                  icon={
                    <GitFork className="w-3 h-3 sm:w-3.5 sm:h-3.5 shrink-0" />
                  }
                  label="フォークする"
                  ariaLabel="長押しでこの盤を新しいCDとしてフォーク"
                  title="長押しでCREATEDに新しいCDとしてコピー"
                  onConfirm={onForkDisc}
                  onShortCancel={showForkHoldHint}
                />
              ) : null}
            </div>
          </div>
        </div>

        <span role="status" aria-live="polite" className="sr-only">
          {urlCopied ? "ページURLをコピーしました" : ""}
        </span>

        {metaError || copyError ? (
          <p
            role="status"
            aria-live="polite"
            className="mt-2.5 px-2.5 py-1.5 bg-[#111111] text-white text-xs flex items-center gap-1.5"
          >
            <AlertCircle className="w-3.5 h-3.5 shrink-0" />
            <span>{metaError ?? copyError}</span>
          </p>
        ) : forkHint ? (
          <p
            role="status"
            aria-live="polite"
            className="mt-2 px-2.5 py-1.5 border border-[#111111] bg-[#FAFAFA] text-[#111111] text-[11px] font-bold"
          >
            長押しで自分のCDとしてコピーできます
          </p>
        ) : null}
      </div>

      {/* Middle Area: Unified TRACK / DESIGN Tabbed Stage */}
      <div className="p-3.5 sm:p-4 bg-[#FAFAFA]">
        <div className="h-7 mb-2.5 flex items-center justify-between gap-2">
          {!readOnly ? (
            <>
              <div
                role="tablist"
                aria-label="DISC表示切替"
                className="h-7 inline-grid grid-cols-2 border border-[#111111] bg-white font-mono text-[10px] font-bold tracking-wider shrink-0"
              >
                {(
                  [
                    { id: "track", label: "TRACK" },
                    { id: "design", label: "DESIGN" },
                  ] as const
                ).map((tab, idx) => (
                  <button
                    key={tab.id}
                    id={`${tabBaseId}-tab-${tab.id}`}
                    type="button"
                    role="tab"
                    aria-selected={effectiveTab === tab.id}
                    aria-controls={`${tabBaseId}-panel-${tab.id}`}
                    onClick={() => handleSelectTab(tab.id)}
                    className={`w-full px-3 sm:px-3.5 h-full inline-flex items-center justify-center transition-colors cursor-pointer ${
                      idx > 0 ? "border-l border-[#111111]" : ""
                    } ${
                      effectiveTab === tab.id
                        ? "bg-[#111111] text-white"
                        : "text-[#111111] hover:bg-[#F0F0F0]"
                    }`}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>
              {effectiveTab === "track" ? (
                <span className="font-mono text-[10px] text-[#666666] tabular-nums truncate">
                  {formatDiscSpineCountLabel(disc.nodes, MAX_DISC_GROOVES)}
                </span>
              ) : null}
            </>
          ) : (
            <h3 className="font-mono text-[10px] font-semibold uppercase tracking-widest text-[#666666] whitespace-nowrap shrink-0">
              TRACKS — {formatDiscSpineCountLabel(disc.nodes, MAX_DISC_GROOVES)}
            </h3>
          )}
        </div>

        <div className="lacquer-panel-stage">
          {!readOnly ? (
            <div
              id={`${tabBaseId}-panel-design`}
              role="tabpanel"
              aria-labelledby={`${tabBaseId}-tab-design`}
              data-side="editor"
              data-active={effectiveTab === "design"}
              aria-hidden={effectiveTab !== "design" ? true : undefined}
              inert={effectiveTab !== "design"}
              className="lacquer-panel-pane"
            >
              <div className="flex flex-col gap-3.5 sm:gap-2.5 min-w-0">
                {/* 1. Cover Style Previews (unified 1:1 module size) */}
                <div
                  role="group"
                  aria-label="カバーデザインを選択"
                  data-case-color={activeCaseColor}
                  className="min-w-0"
                >
                  <div className="flex items-center justify-between gap-2 mb-2">
                    <span className="text-[10.5px] font-bold text-[#666666] shrink-0">
                      カバー
                    </span>
                    <span className="text-[10.5px] font-bold text-[#111111] truncate">
                      {COVER_STYLE_SPECS[activeCoverStyle].label}
                    </span>
                  </div>
                  <div className="grid grid-cols-6 sm:grid-cols-7 gap-1.5">
                    {COVER_STYLE_IDS.map((styleId) => {
                      const spec = COVER_STYLE_SPECS[styleId];
                      const selected = activeCoverStyle === styleId;
                      return (
                        <button
                          key={styleId}
                          type="button"
                          aria-pressed={selected}
                          aria-label={`カバー: ${spec.label}`}
                          title={`${spec.label} — ${spec.description}`}
                          onClick={() =>
                            applyCaseTheme({ coverStyle: styleId })
                          }
                          className={`group relative aspect-square w-full p-[2px] lacquer-jewel-shell flex overflow-hidden cursor-pointer transition-[border-color,transform] duration-150 active:scale-[0.95] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#111111] ${
                            selected
                              ? "border-2 border-[#111111]"
                              : "border border-[#CCCCCC] hover:border-[#111111]"
                          }`}
                        >
                          <div
                            aria-hidden="true"
                            className="w-[15%] shrink-0 lacquer-jewel-spine border-r border-[#111111]/35 flex flex-col items-center justify-between py-1 px-[1px]"
                          >
                            <span className="w-full h-1 lacquer-jewel-hinge" />
                            <span className="w-full h-1 lacquer-jewel-hinge" />
                          </div>
                          <div className="relative flex-1 min-w-0 lacquer-jewel-cavity overflow-hidden bg-[#14161a]">
                            <CdCoverArtwork
                              artworks={discArtworks}
                              coverStyle={styleId}
                              nodes={disc.nodes}
                              username={previewUsername}
                              grayscaleHover={false}
                              compact={true}
                              showThumbnailObi={true}
                            />
                            <div className="pointer-events-none absolute inset-0 z-20 lacquer-jewel-glare" />
                          </div>
                          {selected ? <SelectedTileBadge /> : null}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* 2. Case Color Swatch Tiles (unified 1:1 module size) */}
                <div
                  role="group"
                  aria-label="ケースカラーを選択"
                  className="border-t border-[#E5E5E5] pt-3 sm:pt-2 min-w-0"
                >
                  <div className="flex items-center justify-between gap-2 mb-2">
                    <span className="text-[10.5px] font-bold text-[#666666] shrink-0">
                      ケースカラー
                    </span>
                    <span className="text-[10.5px] font-bold text-[#111111] truncate">
                      {CASE_COLOR_SPECS[activeCaseColor].label}
                    </span>
                  </div>
                  <div className="grid grid-cols-6 sm:grid-cols-7 gap-1.5">
                    {CASE_COLOR_IDS.map((colorId) => {
                      const spec = CASE_COLOR_SPECS[colorId];
                      const selected = activeCaseColor === colorId;
                      return (
                        <button
                          key={colorId}
                          type="button"
                          data-case-color={colorId}
                          aria-pressed={selected}
                          aria-label={`ケースカラー: ${spec.label}`}
                          title={`${spec.label}ケース`}
                          onClick={() => applyCaseTheme({ caseColor: colorId })}
                          className={`group relative aspect-square w-full p-[2px] lacquer-jewel-shell flex overflow-hidden cursor-pointer transition-[border-color,transform] duration-150 active:scale-[0.95] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#111111] ${
                            selected
                              ? "border-2 border-[#111111]"
                              : "border border-[#CCCCCC] hover:border-[#111111]"
                          }`}
                        >
                          <div
                            aria-hidden="true"
                            className="w-[22%] shrink-0 lacquer-jewel-spine border-r border-[#111111]/30 flex flex-col items-center justify-between py-1 px-[1px]"
                          >
                            <span className="w-full h-1 lacquer-jewel-hinge" />
                            <span className="w-full h-1 lacquer-jewel-hinge" />
                          </div>
                          <div
                            className="relative flex-1 min-w-0 overflow-hidden"
                            style={{ backgroundColor: spec.swatch }}
                          >
                            <div className="pointer-events-none absolute inset-0 lacquer-jewel-glare" />
                          </div>
                          {selected ? <SelectedTileBadge /> : null}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* 3. Lead Cover Jacket Picker (unified 1:1 module size) */}
                {disc.nodes.length > 0 ? (
                  <div
                    role="group"
                    aria-label="表紙のジャケットを選択"
                    className="border-t border-[#E5E5E5] pt-3 sm:pt-2 min-w-0"
                  >
                    <div className="flex items-center justify-between gap-2 mb-2">
                      <span className="text-[10.5px] font-bold text-[#666666] shrink-0">
                        表紙のジャケット
                      </span>
                      {featuredTrack ? (
                        <span className="text-[10.5px] font-bold text-[#111111] truncate">
                          {featuredTrack.title}
                        </span>
                      ) : null}
                    </div>
                    <div className="grid grid-cols-6 sm:grid-cols-7 gap-1.5">
                      {disc.nodes.map((node) => {
                        const safeArtworkUrl = sanitizeHttpsUrl(
                          node.artworkUrl
                        );
                        const selected = featuredTrack?.id === node.id;
                        return (
                          <button
                            key={node.id}
                            type="button"
                            aria-pressed={selected}
                            aria-label={`表紙のジャケット: ${node.title} — ${node.artist}`}
                            title={`${node.title} — ${node.artist}`}
                            onClick={() => setFeaturedTrack(node.id)}
                            className={`relative aspect-square w-full bg-[#111111] overflow-hidden cursor-pointer transition-[border-color,transform] duration-150 active:scale-[0.95] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-white ${
                              selected
                                ? "border-2 border-[#111111]"
                                : "border border-[#CCCCCC] hover:border-[#111111]"
                            }`}
                          >
                            {safeArtworkUrl ? (
                              <img
                                src={safeArtworkUrl}
                                alt=""
                                loading="lazy"
                                decoding="async"
                                referrerPolicy="no-referrer"
                                className={`w-full h-full object-cover ${getYoutubeSquareCropClass(safeArtworkUrl)}`.trim()}
                              />
                            ) : (
                              <span className="w-full h-full flex items-center justify-center text-white/60">
                                <Disc3
                                  aria-hidden="true"
                                  className="w-4 h-4"
                                />
                              </span>
                            )}
                            {selected ? <SelectedTileBadge /> : null}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                ) : null}
              </div>
            </div>
          ) : null}

          <div
            id={!readOnly ? `${tabBaseId}-panel-track` : undefined}
            role={!readOnly ? "tabpanel" : undefined}
            aria-labelledby={!readOnly ? `${tabBaseId}-tab-track` : undefined}
            data-side="tracks"
            data-active={effectiveTab === "track"}
            aria-hidden={effectiveTab !== "track" ? true : undefined}
            inert={effectiveTab !== "track"}
            className="lacquer-panel-pane"
          >
            {(() => {
              const usedPlates = getUsedDiscPlateIndices(disc.nodes);
              const showPlateHeaders = usedPlates.length > 1;
              return (
                <div className="flex flex-col gap-3.5">
                  {usedPlates.map((plateIndex) => {
                    const plateNodes = getNodesForPlate(disc.nodes, plateIndex);
                    const plateCountFormatted = String(
                      plateNodes.length
                    ).padStart(2, "0");
                    return (
                      <div key={plateIndex}>
                        {showPlateHeaders ? (
                          <div className="flex items-center justify-between gap-2 mb-1.5">
                            <span className="font-mono text-[10px] font-bold tracking-widest uppercase text-[#111111]">
                              DISC {plateIndex + 1}
                            </span>
                            <span className="font-mono text-[10px] text-[#666666] tabular-nums">
                              {plateCountFormatted} / {MAX_DISC_GROOVES}
                            </span>
                          </div>
                        ) : null}
                        <div className="grid grid-cols-3 sm:grid-cols-4 gap-2 sm:gap-2.5">
                          {SLOT_INDICES.map((slotIndex) => {
                            const node = plateNodes[slotIndex];
                            const slotNumber = String(slotIndex + 1).padStart(
                              2,
                              "0"
                            );

                            if (!node) {
                              return (
                                <div
                                  key={`empty-${plateIndex}-${slotNumber}`}
                                  aria-hidden="true"
                                  className="aspect-square w-full border border-dashed border-[#CCCCCC] bg-[#FAFAFA] flex items-center justify-center select-none"
                                >
                                  <span className="font-mono text-[10px] text-[#BBBBBB] tabular-nums">
                                    {slotNumber}
                                  </span>
                                </div>
                              );
                            }

                            const safeArtworkUrl = sanitizeHttpsUrl(
                              node.artworkUrl
                            );
                            const isActive =
                              selectedNodeId === node.id ||
                              (isPlaying && playingNodeId === node.id);

                            return (
                              <button
                                key={node.id}
                                type="button"
                                onClick={() => onSelectTrack(node.id)}
                                aria-label={`DISC ${plateIndex + 1} ${slotNumber}: ${node.title} — ${node.artist}`}
                                title={`${node.title} — ${node.artist} · ${node.year}`}
                                className={`group relative aspect-square w-full bg-[#111111] text-left overflow-hidden cursor-pointer active:scale-[0.98] transition-[border-color,transform] duration-150 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-white ${
                                  isActive
                                    ? "border-2 border-[#111111]"
                                    : "border border-[#CCCCCC] hover:border-[#111111]"
                                }`}
                              >
                                {safeArtworkUrl ? (
                                  <img
                                    src={safeArtworkUrl}
                                    alt=""
                                    loading="lazy"
                                    decoding="async"
                                    referrerPolicy="no-referrer"
                                    className={`w-full h-full object-cover ${getYoutubeSquareCropClass(safeArtworkUrl)}`.trim()}
                                  />
                                ) : (
                                  <div className="w-full h-full flex items-center justify-center text-white/60">
                                    <Disc3 className="w-6 h-6" />
                                  </div>
                                )}

                                {/* Slot Number Badge */}
                                <span
                                  className={`absolute top-1 left-1 px-1 py-0.5 font-mono text-[9px] leading-none tabular-nums border border-[#111111] ${
                                    isActive
                                      ? "bg-[#111111] text-white"
                                      : "bg-white/90 text-[#111111]"
                                  }`}
                                >
                                  {slotNumber}
                                </span>

                                {/* Bottom Gradient Caption */}
                                <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/90 via-black/65 to-transparent px-1.5 pt-4 pb-1.5">
                                  <p className="text-[10px] font-bold text-white leading-tight truncate">
                                    {node.title}
                                  </p>
                                  <p className="text-[9px] text-white/80 leading-tight truncate mt-0.5">
                                    {node.artist}
                                  </p>
                                </div>
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    );
                  })}
                </div>
              );
            })()}
          </div>
        </div>
      </div>
    </div>
  );
}

export function ProfileModal({
  open,
  onClose,
  readOnly = false,
  onSelectTrack,
  onForkDisc,
  onUsernameChanged,
  routeRef,
  isSaved,
  onToggleSave,
  discOverride,
  sharedPayload,
  showOpenLink,
}: ProfileModalProps) {
  const commitBeforeCloseRef = useRef<(() => void) | null>(null);

  const handleDialogClose = () => {
    commitBeforeCloseRef.current?.();
    onClose();
  };

  return (
    <ModalDialog
      open={open}
      onClose={handleDialogClose}
      title="DISC"
      hideHeader={true}
      maxWidthClass="max-w-xl"
    >
      {open ? (
        <ProfileModalContent
          readOnly={discOverride ? true : readOnly}
          discOverride={discOverride}
          routeRef={routeRef}
          isSaved={isSaved}
          onToggleSave={onToggleSave}
          sharedPayload={sharedPayload}
          showOpenLink={showOpenLink}
          onSelectTrack={onSelectTrack}
          onForkDisc={onForkDisc}
          onUsernameChanged={onUsernameChanged}
          onBeforeNavigate={handleDialogClose}
          onRequestClose={handleDialogClose}
          commitBeforeCloseRef={commitBeforeCloseRef}
        />
      ) : null}
    </ModalDialog>
  );
}
