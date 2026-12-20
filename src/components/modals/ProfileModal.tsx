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
  ChevronRight,
  Disc3,
  GitFork,
  Link2,
  Pencil,
  QrCode,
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
  resolveNodeDiscIndex,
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
import {
  FEATURED_LABEL_IDS,
  FEATURED_LABEL_TEXT,
  getFeaturedLabelText,
  getFeaturedTrack,
  resolveFeaturedLabel,
} from "@/lib/featuredTrack";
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
}

/** Width-stable press-and-hold confirmation button with progress fill. */
function HoldActionButton({
  icon,
  label,
  ariaLabel,
  title,
  durationMs = HOLD_ACTION_MS,
  onConfirm,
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

  const cancelHold = () => {
    if (holdTimerRef.current !== null) {
      window.clearTimeout(holdTimerRef.current);
      holdTimerRef.current = null;
    }
    setIsHolding(false);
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
      onPointerUp={cancelHold}
      onPointerLeave={cancelHold}
      onPointerCancel={cancelHold}
      onKeyDown={(e) => {
        if ((e.key === "Enter" || e.key === " ") && !e.repeat) {
          e.preventDefault();
          startHold();
        }
      }}
      onKeyUp={(e) => {
        if (e.key === "Enter" || e.key === " ") {
          cancelHold();
        }
      }}
      onBlur={cancelHold}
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
  commitBeforeCloseRef,
  routeRef,
  isSaved = false,
  onToggleSave,
  discOverride,
  sharedPayload,
  showOpenLink,
}: Omit<ProfileModalProps, "open" | "onClose"> & {
  onBeforeNavigate: () => void;
  commitBeforeCloseRef: RefObject<(() => void) | null>;
}) {
  const storeDisc = useDiscStore((s) => s.disc);
  const storeSelectedNodeId = useDiscStore((s) => s.selectedNodeId);
  const disc = discOverride ?? storeDisc;
  const selectedNodeId = discOverride ? null : storeSelectedNodeId;
  const updateDiscMeta = useDiscStore((s) => s.updateDiscMeta);
  const setFeaturedTrack = useDiscStore((s) => s.setFeaturedTrack);
  const setFeaturedLabel = useDiscStore((s) => s.setFeaturedLabel);

  const storePlayingNodeId = usePlayerStore((s) => s.playingNodeId);
  const storeIsPlaying = usePlayerStore((s) => s.isPlaying);
  const playingNodeId = discOverride ? null : storePlayingNodeId;
  const isPlaying = discOverride ? false : storeIsPlaying;

  const [activeTab, setActiveTab] = useState<
    "track" | "pick" | "case" | "design"
  >("track");
  const [lastEditTab, setLastEditTab] = useState<"pick" | "case" | "design">(
    "pick"
  );
  const [isEditingUsername, setIsEditingUsername] = useState(false);
  const [urlCopied, setUrlCopied] = useState(false);
  const [copyError, setCopyError] = useState<string | null>(null);
  const copyTimerRef = useRef<number | null>(null);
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
    };
  }, []);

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
  const activeFeaturedLabel = resolveFeaturedLabel(disc.featuredLabel);
  const featuredLabelText = getFeaturedLabelText(disc);
  const safeFeaturedArtworkUrl = featuredTrack
    ? sanitizeHttpsUrl(featuredTrack.artworkUrl)
    : undefined;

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

  const handleSelectTab = (next: "track" | "pick" | "case" | "design") => {
    setActiveTab(next);
    if (next !== "track") {
      setLastEditTab(next);
    }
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
  const activeEditPanel = effectiveTab !== "track" ? effectiveTab : lastEditTab;
  const activeCaseColor = resolveCaseColor(disc.caseColor);
  const activeCoverStyle = resolveCoverStyle(disc.coverStyle);
  const discArtworks = extractDiscArtworks(
    disc.nodes,
    4,
    disc.featuredNodeId
  );
  const isPreviewVerticalObi = COVER_STYLE_SPECS[activeCoverStyle].usesVerticalObi;

  const handleSubmitMeta = (e: React.FormEvent) => {
    e.preventDefault();
    handleFinishEditUsername(true);
  };

  return (
    <div>
      {/* Top Profile Band: 2-Tier Identity Row + Full-Width Unified-Type Featured Track Strip */}
      <div className="p-3 sm:p-3.5 border-b border-[#E5E5E5] bg-white">
        {/* Tier 1: Compact Avatar (64px) aligned 1:1 with Username (28px) + Action Row (28px) */}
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
            {isEditingUsername && !readOnly ? (
              <form
                onSubmit={handleSubmitMeta}
                className="h-7 flex items-center gap-1.5"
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
              <div className="h-7 flex items-center gap-1.5 min-w-0">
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
                    : `共有URLをコピー (@${disc.username})`
                }
                title={
                  urlCopied
                    ? "共有URLをコピーしました"
                    : `共有URLをコピー (@${disc.username})`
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
                aria-label={`共有QRカードを開く (@${disc.username})`}
                title="共有QRカード（3D CD / PNG書き出し）"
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
                      ? "SAVEDに保存済み（クリックで外す）"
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
                />
              ) : null}
            </div>
          </div>
        </div>

        {/* Tier 2: Full-Width Fixed-Height (64px) Featured Track Strip — unified 11px type scale */}
        <div className="mt-2.5">
          {featuredTrack ? (
            <button
              type="button"
              onClick={() => onSelectTrack(featuredTrack.id)}
              aria-label={`${featuredLabelText}: ${featuredTrack.title} — ${featuredTrack.artist}`}
              title={`${featuredLabelText}: ${featuredTrack.title} — ${featuredTrack.artist}`}
              className="group w-full h-16 border border-[#D4D4D4] hover:border-[#111111] bg-[#FAFAFA] hover:bg-white flex items-stretch overflow-hidden text-left cursor-pointer transition-colors active:scale-[0.995] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#111111]"
            >
              <div className="w-[62px] h-full shrink-0 border-r border-[#111111] bg-[#111111] overflow-hidden flex items-center justify-center">
                {safeFeaturedArtworkUrl ? (
                  <img
                    src={safeFeaturedArtworkUrl}
                    alt=""
                    loading="lazy"
                    decoding="async"
                    referrerPolicy="no-referrer"
                    className={`w-full h-full object-cover ${getYoutubeSquareCropClass(safeFeaturedArtworkUrl)}`.trim()}
                  />
                ) : (
                  <Disc3
                    aria-hidden="true"
                    className="w-5 h-5 text-white/60"
                  />
                )}
              </div>

              <div className="min-w-0 flex-1 px-2.5 sm:px-3 flex flex-col justify-center gap-[2px]">
                <span className="self-start inline-flex items-center h-[16px] px-1.5 bg-[#111111] text-white text-[11px] font-bold tracking-wider leading-none">
                  {featuredLabelText}
                </span>
                <p className="text-[11px] font-bold text-[#111111] leading-[15px] truncate">
                  {featuredTrack.title}
                </p>
                <p className="text-[11px] font-normal text-[#666666] leading-[15px] truncate">
                  {featuredTrack.artist}
                </p>
              </div>

              <div className="shrink-0 pr-2.5 sm:pr-3 flex items-center">
                <ChevronRight
                  aria-hidden="true"
                  className="w-4 h-4 text-[#999999] group-hover:text-[#111111] transition-colors"
                />
              </div>
            </button>
          ) : (
            <div className="w-full h-16 border border-dashed border-[#CCCCCC] bg-[#FAFAFA] flex items-center gap-3 px-3">
              <div className="w-10 h-10 shrink-0 border border-dashed border-[#CCCCCC] bg-white flex items-center justify-center text-[#999999]">
                <Disc3 aria-hidden="true" className="w-4 h-4" />
              </div>
              <div className="min-w-0 flex-1 flex flex-col justify-center gap-[2px]">
                <span className="self-start inline-flex items-center h-[16px] px-1.5 bg-[#666666] text-white text-[11px] font-bold tracking-wider leading-none">
                  {featuredLabelText}
                </span>
                <p className="text-[11px] text-[#666666] leading-[15px] truncate">
                  まだ曲が登録されていません
                </p>
              </div>
            </div>
          )}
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
        ) : null}
      </div>

      {/* Middle Area: Unified TRACK / PICK / CASE / DESIGN Tabbed Stage */}
      <div className="p-3.5 sm:p-4 bg-[#FAFAFA]">
        <div className="h-6 mb-2.5 flex items-center justify-between gap-2">
          {!readOnly ? (
            <>
              <div
                role="tablist"
                aria-label="DISC表示切替"
                className="inline-flex items-stretch border border-[#111111] bg-white font-mono text-[10px] font-bold tracking-wider shrink-0"
              >
                {(
                  [
                    { id: "track", label: "TRACK" },
                    { id: "pick", label: "PICK" },
                    { id: "case", label: "CASE" },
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
                    className={`px-2 sm:px-2.5 h-6 inline-flex items-center justify-center transition-colors cursor-pointer ${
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
              <span className="font-mono text-[10px] text-[#666666] tabular-nums truncate">
                {effectiveTab === "track"
                  ? formatDiscSpineCountLabel(disc.nodes, MAX_DISC_GROOVES)
                  : effectiveTab === "pick"
                    ? featuredTrack
                      ? `♪ ${featuredTrack.title}`
                      : formatDiscSpineCountLabel(disc.nodes, MAX_DISC_GROOVES)
                    : effectiveTab === "case"
                      ? `${CASE_COLOR_SPECS[activeCaseColor].label}ケース × ${COVER_STYLE_SPECS[activeCoverStyle].label}`
                      : COVER_STYLE_SPECS[activeCoverStyle].description}
              </span>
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
              id={`${tabBaseId}-panel-${activeEditPanel}`}
              role="tabpanel"
              aria-labelledby={`${tabBaseId}-tab-${activeEditPanel}`}
              data-side="editor"
              data-active={effectiveTab !== "track"}
              aria-hidden={effectiveTab === "track" ? true : undefined}
              inert={effectiveTab === "track"}
              className="lacquer-panel-pane"
            >
              {activeEditPanel === "case" ? (
                <fieldset className="border-0 p-0 m-0">
                  <legend className="sr-only">ケースカラーを選択</legend>
                  <div className="grid grid-cols-3 sm:grid-cols-4 gap-2 sm:gap-2.5">
                    {CASE_COLOR_IDS.map((colorId) => {
                      const spec = CASE_COLOR_SPECS[colorId];
                      const selected = activeCaseColor === colorId;
                      return (
                        <button
                          key={colorId}
                          type="button"
                          aria-pressed={selected}
                          aria-label={`ケースカラー: ${spec.label}`}
                          title={`${spec.label}ケース`}
                          onClick={() => applyCaseTheme({ caseColor: colorId })}
                          className={`group relative aspect-square w-full flex flex-col overflow-hidden bg-white cursor-pointer transition-[border-color,transform] duration-150 active:scale-[0.97] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#111111] ${
                            selected
                              ? "border-2 border-[#111111]"
                              : "border border-[#CCCCCC] hover:border-[#111111]"
                          }`}
                        >
                          <div className="relative flex-1 min-h-0 w-full lacquer-grid-bg p-2 flex items-center justify-center">
                            {/* Mini colored jewel case tile preview */}
                            <div
                              data-case-color={colorId}
                              className="relative aspect-[142/125] w-full p-[2px] lacquer-jewel-shell flex overflow-hidden pointer-events-none select-none"
                            >
                              <div
                                aria-hidden="true"
                                className="w-[15%] shrink-0 lacquer-jewel-spine border-r border-[#111111]/35 flex flex-col items-center justify-between py-0.5 px-[1px]"
                              >
                                <span className="w-full h-1 lacquer-jewel-hinge" />
                                <span className="w-full h-1 lacquer-jewel-hinge" />
                              </div>
                              <div className="flex-1 min-w-0 relative lacquer-jewel-cavity bg-[#14161a] flex flex-col justify-end overflow-hidden">
                                <div className="absolute inset-0">
                                  <CdCoverArtwork
                                    artworks={discArtworks}
                                    coverStyle={activeCoverStyle}
                                    nodes={disc.nodes}
                                    username={previewUsername}
                                    grayscaleHover={false}
                                    compact={true}
                                  />
                                </div>
                                {isPreviewVerticalObi ? (
                                  <div className="absolute inset-y-0 left-0 z-10 w-[30%] bg-[#FAF7F0]/95 border-r border-[#111111]/80 flex flex-col items-center">
                                    <span
                                      className="w-full h-1 shrink-0"
                                      style={{
                                        backgroundColor:
                                          "var(--jewel-accent, #a63429)",
                                      }}
                                    />
                                  </div>
                                ) : (
                                  <div className="relative z-10 mt-auto h-[22%] bg-white/94 border-t border-[#111111]/80" />
                                )}
                                <div className="pointer-events-none absolute inset-0 z-20 lacquer-jewel-glare" />
                              </div>
                            </div>
                            {selected ? <SelectedTileBadge /> : null}
                          </div>
                          <span
                            className={`w-full px-1.5 py-1 text-[10px] font-bold text-center truncate border-t flex items-center justify-center gap-1 ${
                              selected
                                ? "bg-[#111111] text-white border-[#111111]"
                                : "bg-white text-[#111111] border-[#E5E5E5]"
                            }`}
                          >
                            <span
                              aria-hidden="true"
                              className="w-2 h-2 border border-current/40 shrink-0"
                              style={{ backgroundColor: spec.swatch }}
                            />
                            <span>{spec.label}</span>
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </fieldset>
              ) : activeEditPanel === "design" ? (
                <fieldset
                  data-case-color={activeCaseColor}
                  className="border-0 p-0 m-0"
                >
                  <legend className="sr-only">カバーデザインを選択</legend>
                  <div className="grid grid-cols-3 sm:grid-cols-4 gap-2 sm:gap-2.5">
                    {COVER_STYLE_IDS.map((styleId) => {
                      const spec = COVER_STYLE_SPECS[styleId];
                      const selected = activeCoverStyle === styleId;
                      return (
                        <button
                          key={styleId}
                          type="button"
                          aria-pressed={selected}
                          aria-label={`カバーデザイン: ${spec.label}`}
                          title={`${spec.label} — ${spec.description}`}
                          onClick={() =>
                            applyCaseTheme({ coverStyle: styleId })
                          }
                          className={`group relative aspect-square w-full flex flex-col overflow-hidden bg-white text-left cursor-pointer transition-[border-color,transform] duration-150 active:scale-[0.97] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#111111] ${
                            selected
                              ? "border-2 border-[#111111]"
                              : "border border-[#CCCCCC] hover:border-[#111111]"
                          }`}
                        >
                          <div className="relative flex-1 min-h-0 w-full overflow-hidden bg-[#14161a]">
                            <CdCoverArtwork
                              artworks={discArtworks}
                              coverStyle={styleId}
                              nodes={disc.nodes}
                              username={previewUsername}
                              grayscaleHover={false}
                              showThumbnailObi={true}
                            />
                            {selected ? <SelectedTileBadge /> : null}
                          </div>
                          <span
                            className={`w-full px-1.5 py-1 text-[10px] font-bold text-center truncate border-t ${
                              selected
                                ? "bg-[#111111] text-white border-[#111111]"
                                : "bg-white text-[#111111] border-[#E5E5E5]"
                            }`}
                          >
                            {spec.label}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </fieldset>
              ) : (
                <div className="flex flex-col gap-2.5">
                  <fieldset className="border-0 p-0 m-0">
                    <legend className="sr-only">見出しラベルを選択</legend>
                    <div className="grid grid-cols-2 sm:grid-cols-3 gap-1.5">
                      {FEATURED_LABEL_IDS.map((labelId) => {
                        const selected = activeFeaturedLabel === labelId;
                        return (
                          <button
                            key={labelId}
                            type="button"
                            aria-pressed={selected}
                            onClick={() => setFeaturedLabel(labelId)}
                            className={`h-7 px-2 border text-[11px] font-bold tracking-wider truncate cursor-pointer transition-colors active:scale-[0.98] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#111111] ${
                              selected
                                ? "border-[#111111] bg-[#111111] text-white"
                                : "border-[#D4D4D4] bg-white text-[#333333] hover:border-[#111111] hover:text-[#111111]"
                            }`}
                          >
                            {FEATURED_LABEL_TEXT[labelId]}
                          </button>
                        );
                      })}
                    </div>
                  </fieldset>

                  <fieldset className="border-0 p-0 m-0">
                    <legend className="sr-only">代表曲を選択</legend>
                    {disc.nodes.length === 0 ? (
                      <div className="border border-dashed border-[#CCCCCC] bg-white px-4 py-10 text-center text-xs text-[#666666]">
                        曲を追加すると、ジャケットと帯に載せる1曲を選べます。
                      </div>
                    ) : (
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 max-h-[320px] overflow-y-auto overscroll-contain lacquer-thin-scroll pr-1 sm:max-h-none sm:overflow-visible sm:pr-0">
                        {disc.nodes.map((node, idx) => {
                          const slotNumber = String(idx + 1).padStart(2, "0");
                          const safeArtworkUrl = sanitizeHttpsUrl(
                            node.artworkUrl
                          );
                          const selected = featuredTrack?.id === node.id;
                          return (
                            <button
                              key={node.id}
                              type="button"
                              aria-pressed={selected}
                              aria-label={`${slotNumber}: ${node.title} — ${node.artist}`}
                              title={`${node.title} — ${node.artist}`}
                              onClick={() => setFeaturedTrack(node.id)}
                              className={`group h-12 w-full border flex items-stretch overflow-hidden text-left cursor-pointer transition-colors active:scale-[0.99] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-[#111111] ${
                                selected
                                  ? "border-[#111111] bg-[#111111] text-white"
                                  : "border-[#D4D4D4] hover:border-[#111111] bg-white text-[#111111]"
                              }`}
                            >
                              <div
                                className={`w-[46px] h-full shrink-0 border-r bg-[#111111] overflow-hidden flex items-center justify-center ${
                                  selected
                                    ? "border-white/25"
                                    : "border-[#111111]"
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
                                  <Disc3
                                    aria-hidden="true"
                                    className="w-4 h-4 text-white/60"
                                  />
                                )}
                              </div>

                              <div className="min-w-0 flex-1 px-2.5 flex flex-col justify-center gap-[2px]">
                                <p
                                  className={`text-[11px] font-bold leading-[15px] truncate ${
                                    selected ? "text-white" : "text-[#111111]"
                                  }`}
                                >
                                  {node.title}
                                </p>
                                <p
                                  className={`text-[11px] font-normal leading-[15px] truncate ${
                                    selected
                                      ? "text-white/75"
                                      : "text-[#666666]"
                                  }`}
                                >
                                  {node.artist}
                                </p>
                              </div>

                              <div className="shrink-0 pr-2.5 flex items-center justify-center gap-1.5">
                                {getUsedDiscPlateIndices(disc.nodes).length > 1 ? (
                                  <span
                                    className={`font-mono text-[9px] font-bold px-1 py-0.5 border ${
                                      selected
                                        ? "border-white/40 text-white/85"
                                        : "border-[#CCCCCC] text-[#666666]"
                                    }`}
                                  >
                                    D{resolveNodeDiscIndex(node) + 1}
                                  </span>
                                ) : null}
                                {selected ? (
                                  <Check
                                    aria-hidden="true"
                                    className="w-3.5 h-3.5 text-white"
                                  />
                                ) : (
                                  <span className="font-mono text-[10px] tabular-nums text-[#999999] group-hover:text-[#111111]">
                                    {slotNumber}
                                  </span>
                                )}
                              </div>
                            </button>
                          );
                        })}
                      </div>
                    )}
                  </fieldset>
                </div>
              )}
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
                                title={`${node.title} — ${node.artist} (${node.year})`}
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
          commitBeforeCloseRef={commitBeforeCloseRef}
        />
      ) : null}
    </ModalDialog>
  );
}
